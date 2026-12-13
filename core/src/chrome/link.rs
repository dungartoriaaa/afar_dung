use std::{
    cell::{Cell, RefCell},
    collections::{HashMap, VecDeque},
    time::Duration,
};

use serde::{Deserialize, Serialize};
use serde_json::value::RawValue;
use tokio::{
    sync::{mpsc, oneshot, watch},
    time::timeout,
};

use super::framing::MAX_OUT;

const EVENTS_KEPT: usize = 200;

/// How a call ended, as the mod sees it in `POST /v1/call`.
#[derive(Debug)]
pub(crate) enum Outcome {
    Result(Option<Box<RawValue>>),
    Error(Box<RawValue>),
    /// No answer within the call's timeout.
    Timeout,
    /// The extension went away before answering.
    Disconnected,
    /// The call would not fit in one host-to-extension frame.
    TooLarge,
}

#[derive(Serialize)]
pub(crate) struct Event {
    pub n: u64,
    pub event: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub data: Option<Box<RawValue>>,
}

/// One message from the extension. A flat struct rather than a tagged enum,
/// because raw JSON values cannot be read through serde's buffered tags.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Incoming {
    #[serde(rename = "type")]
    pub kind: String,
    pub id: Option<u64>,
    pub result: Option<Box<RawValue>>,
    pub error: Option<Box<RawValue>>,
    pub event: Option<String>,
    pub data: Option<Box<RawValue>>,
    pub instance_id: Option<String>,
    pub extension_version: Option<String>,
    /// The hello's build id and method names, read loosely: one of the wrong
    /// shape counts as missing instead of failing the hello.
    pub build_id: Option<serde_json::Value>,
    pub methods: Option<serde_json::Value>,
}

/// The extension side of the host: outgoing calls waiting for answers and
/// the ring of recent events.
pub(crate) struct Link {
    to_extension: mpsc::Sender<Vec<u8>>,
    pending: RefCell<HashMap<u64, oneshot::Sender<Outcome>>>,
    next_id: Cell<u64>,
    events: RefCell<VecDeque<Event>>,
    latest: watch::Sender<u64>,
}

#[derive(Serialize)]
struct Call<'a> {
    #[serde(rename = "type")]
    kind: &'static str,
    id: u64,
    method: &'a str,
    params: &'a RawValue,
}

/// Forgets a pending call when its HTTP request goes away early.
struct Pending<'a>(&'a Link, u64);

impl Drop for Pending<'_> {
    fn drop(&mut self) {
        self.0.pending.borrow_mut().remove(&self.1);
    }
}

impl Link {
    pub fn new(to_extension: mpsc::Sender<Vec<u8>>) -> Self {
        Self {
            to_extension,
            pending: RefCell::default(),
            next_id: Cell::new(1),
            events: RefCell::default(),
            latest: watch::channel(0).0,
        }
    }

    pub async fn call(&self, method: &str, params: &RawValue, wait: Duration) -> Outcome {
        let id = self.next_id.replace(self.next_id.get() + 1);
        let frame = serde_json::to_vec(&Call {
            kind: "call",
            id,
            method,
            params,
        })
        .expect("serializable call");
        if frame.len() > MAX_OUT {
            return Outcome::TooLarge;
        }
        let (answer, answered) = oneshot::channel();
        self.pending.borrow_mut().insert(id, answer);
        let _forget = Pending(self, id);
        if self.to_extension.send(frame).await.is_err() {
            return Outcome::Disconnected;
        }
        match timeout(wait, answered).await {
            Ok(Ok(outcome)) => outcome,
            Ok(Err(_)) => Outcome::Disconnected,
            Err(_) => Outcome::Timeout,
        }
    }

    /// Applies one message from the extension after the hello. Unknown or
    /// late messages are dropped: the extension may be newer than the host.
    pub fn receive(&self, message: Incoming) {
        match (message.kind.as_str(), message.id, message.event) {
            ("result" | "error", Some(id), _) => {
                let Some(answer) = self.pending.borrow_mut().remove(&id) else {
                    return;
                };
                let outcome = match (message.kind.as_str(), message.error) {
                    ("error", Some(error)) => Outcome::Error(error),
                    ("error", None) => Outcome::Error(
                        RawValue::from_string(r#"{"code":"error"}"#.into()).expect("valid JSON"),
                    ),
                    _ => Outcome::Result(message.result),
                };
                let _ = answer.send(outcome);
            }
            ("event", _, Some(event)) if !event.is_empty() => self.push_event(event, message.data),
            _ => {}
        }
    }

    fn push_event(&self, event: String, data: Option<Box<RawValue>>) {
        let n = *self.latest.borrow() + 1;
        let mut events = self.events.borrow_mut();
        if events.len() == EVENTS_KEPT {
            events.pop_front();
        }
        events.push_back(Event { n, event, data });
        self.latest.send_replace(n);
    }

    /// Events after `after`, waiting up to `hold` for the first one. Returns
    /// the JSON body of `GET /v1/events`.
    pub async fn events_after(&self, after: u64, hold: Duration) -> Vec<u8> {
        let mut latest = self.latest.subscribe();
        let _ = timeout(hold, latest.wait_for(|n| *n > after)).await;
        #[derive(Serialize)]
        struct Page<'a> {
            events: Vec<&'a Event>,
            next: u64,
        }
        let events = self.events.borrow();
        let page = Page {
            events: events.iter().filter(|e| e.n > after).collect(),
            next: *self.latest.borrow(),
        };
        serde_json::to_vec(&page).expect("serializable events")
    }

    /// Answers every waiting call with `Disconnected`.
    pub fn disconnect(&self) {
        for (_, answer) in self.pending.borrow_mut().drain() {
            let _ = answer.send(Outcome::Disconnected);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::rc::Rc;
    use tokio::task::LocalSet;

    fn incoming(json: &str) -> Incoming {
        serde_json::from_str(json).unwrap()
    }

    fn raw(json: &str) -> Box<RawValue> {
        RawValue::from_string(json.into()).unwrap()
    }

    #[tokio::test]
    async fn relays_results_and_errors_by_id() {
        let (tx, mut rx) = mpsc::channel(4);
        let link = Rc::new(Link::new(tx));
        LocalSet::new()
            .run_until(async {
                let first = tokio::task::spawn_local({
                    let link = Rc::clone(&link);
                    async move {
                        link.call("tabs.list", &raw("{}"), Duration::from_secs(5))
                            .await
                    }
                });
                let second = tokio::task::spawn_local({
                    let link = Rc::clone(&link);
                    async move {
                        link.call("tabs.close", &raw(r#"{"tabId":3}"#), Duration::from_secs(5))
                            .await
                    }
                });
                let a: serde_json::Value =
                    serde_json::from_slice(&rx.recv().await.unwrap()).unwrap();
                let b: serde_json::Value =
                    serde_json::from_slice(&rx.recv().await.unwrap()).unwrap();
                assert_eq!(
                    a,
                    serde_json::json!({"type":"call","id":1,"method":"tabs.list","params":{}})
                );
                assert_eq!(b["id"], 2);
                assert_eq!(b["params"]["tabId"], 3);
                // Answers arrive out of order; an unknown id is ignored.
                link.receive(incoming(r#"{"type":"result","id":99,"result":1}"#));
                link.receive(incoming(
                    r#"{"type":"error","id":2,"error":{"code":"not-allowed","message":"no"}}"#,
                ));
                link.receive(incoming(r#"{"type":"result","id":1,"result":{"tabs":[]}}"#));
                match first.await.unwrap() {
                    Outcome::Result(Some(r)) => assert_eq!(r.get(), r#"{"tabs":[]}"#),
                    other => panic!("{other:?}"),
                }
                match second.await.unwrap() {
                    Outcome::Error(e) => {
                        assert_eq!(e.get(), r#"{"code":"not-allowed","message":"no"}"#)
                    }
                    other => panic!("{other:?}"),
                }
                assert!(link.pending.borrow().is_empty());
            })
            .await;
    }

    #[tokio::test]
    async fn times_out_refuses_large_calls_and_reports_disconnects() {
        let (tx, mut rx) = mpsc::channel(4);
        let link = Link::new(tx);
        assert!(matches!(
            link.call("tabs.list", &raw("{}"), Duration::from_millis(20))
                .await,
            Outcome::Timeout
        ));
        assert!(link.pending.borrow().is_empty());
        // A late answer for the timed-out call is dropped quietly.
        link.receive(incoming(r#"{"type":"result","id":1,"result":{}}"#));

        let big = raw(&format!("\"{}\"", "x".repeat(MAX_OUT)));
        assert!(matches!(
            link.call("cdp.send", &big, Duration::from_secs(1)).await,
            Outcome::TooLarge
        ));

        let empty = raw("{}");
        let waiting = link.call("tabs.list", &empty, Duration::from_secs(5));
        let disconnect = async {
            rx.recv().await.unwrap();
            rx.recv().await.unwrap();
            link.disconnect();
        };
        let (outcome, ()) = tokio::join!(waiting, disconnect);
        assert!(matches!(outcome, Outcome::Disconnected));
        drop(rx);
        assert!(matches!(
            link.call("tabs.list", &raw("{}"), Duration::from_secs(1))
                .await,
            Outcome::Disconnected
        ));
    }

    #[tokio::test]
    async fn keeps_the_last_200_events_and_holds_polls() {
        let link = Link::new(mpsc::channel(1).0);
        let body = link.events_after(0, Duration::from_millis(10)).await;
        assert_eq!(body, br#"{"events":[],"next":0}"#);
        for i in 0..205 {
            link.receive(incoming(&format!(
                r#"{{"type":"event","event":"tabClosed","data":{{"tabId":{i}}}}}"#
            )));
        }
        link.receive(incoming(r#"{"type":"event","event":"","data":{}}"#));
        let all: serde_json::Value =
            serde_json::from_slice(&link.events_after(0, Duration::ZERO).await).unwrap();
        let events = all["events"].as_array().unwrap();
        assert_eq!(events.len(), 200);
        assert_eq!(events[0]["n"], 6);
        assert_eq!(events[0]["data"]["tabId"], 5);
        assert_eq!(all["next"], 205);
        let tail: serde_json::Value =
            serde_json::from_slice(&link.events_after(203, Duration::ZERO).await).unwrap();
        assert_eq!(tail["events"].as_array().unwrap().len(), 2);

        let poll = link.events_after(205, Duration::from_secs(5));
        let push = async {
            tokio::task::yield_now().await;
            link.receive(incoming(r#"{"type":"event","event":"stop"}"#));
        };
        let (body, ()) = tokio::join!(poll, push);
        assert_eq!(body, br#"{"events":[{"n":206,"event":"stop"}],"next":206}"#);
    }
}
