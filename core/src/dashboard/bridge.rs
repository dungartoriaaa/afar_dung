//! Hands a browser's `/api/*` request to the mod over stdout and waits for
//! the mod's answer on `/v1/reply`. Core keeps no Afar state of its own.

use std::{
    cell::{Cell, RefCell},
    collections::HashMap,
    time::Duration,
};

use bytes::Bytes;
use hyper::StatusCode;
use serde::{Deserialize, Serialize};
use serde_json::value::RawValue;
use tokio::{sync::oneshot, time::timeout};

use super::rules::{json_error, with_body};
use crate::{
    http::{Reply, status},
    output::{Writer, line},
};

const MAX_PENDING: usize = 32;
const WAIT: Duration = Duration::from_secs(60);

/// The mod's answer, as `/v1/reply` carries it.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Answer {
    id: u64,
    status: u16,
    body: Box<RawValue>,
}

impl Answer {
    fn into_reply(self) -> Reply {
        let code = StatusCode::from_u16(self.status.clamp(200, 599)).unwrap();
        // These statuses carry no body on the wire.
        if matches!(code.as_u16(), 204 | 205 | 304) {
            return status(code);
        }
        let body = Bytes::from(self.body.get().to_owned());
        with_body(code, "application/json", body)
    }
}

#[derive(Serialize)]
struct Request<'a> {
    #[serde(rename = "type")]
    kind: &'static str,
    id: u64,
    method: &'static str,
    op: &'a str,
    body: &'a RawValue,
}

#[derive(Default)]
pub(super) struct Bridge {
    last: Cell<u64>,
    pending: RefCell<HashMap<u64, oneshot::Sender<Answer>>>,
}

/// Forgets a request however its wait ends: answered, timed out, or dropped
/// because the browser went away.
struct Waiting<'a> {
    bridge: &'a Bridge,
    id: u64,
}

impl Drop for Waiting<'_> {
    fn drop(&mut self) {
        self.bridge.pending.borrow_mut().remove(&self.id);
    }
}

impl Bridge {
    fn open(&self) -> Option<(Waiting<'_>, oneshot::Receiver<Answer>)> {
        let mut pending = self.pending.borrow_mut();
        if pending.len() >= MAX_PENDING {
            return None;
        }
        let id = self.last.get() + 1;
        self.last.set(id);
        let (sender, receiver) = oneshot::channel();
        pending.insert(id, sender);
        Some((Waiting { bridge: self, id }, receiver))
    }

    /// False when nobody waits for this id (unknown, answered or expired).
    pub(super) fn answer(&self, answer: Answer) -> bool {
        let sender = self.pending.borrow_mut().remove(&answer.id);
        sender.is_some_and(|s| s.send(answer).is_ok())
    }

    pub(super) async fn forward(
        &self,
        out: &Writer,
        method: &'static str,
        op: &str,
        body: &RawValue,
    ) -> Reply {
        let Some((waiting, receiver)) = self.open() else {
            return json_error(StatusCode::SERVICE_UNAVAILABLE, "Afar is busy. Try again.");
        };
        let request = Request {
            kind: "request",
            id: waiting.id,
            method,
            op,
            body,
        };
        let request = line(request, 96 + op.len() + body.get().len());
        let answered = timeout(WAIT, async {
            out.send(request).await.ok()?;
            receiver.await.ok()
        })
        .await;
        drop(waiting);
        match answered {
            Ok(Some(answer)) => answer.into_reply(),
            _ => json_error(StatusCode::GATEWAY_TIMEOUT, "Afar did not answer in time."),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use futures_util::FutureExt;
    use http_body_util::BodyExt;
    use serde_json::{Value, json};
    use tokio::sync::mpsc;

    fn answer(id: u64, status: u16, body: Value) -> Answer {
        serde_json::from_value(json!({"id":id,"status":status,"body":body})).unwrap()
    }

    fn text(reply: Reply) -> String {
        let body = reply.into_body().collect().now_or_never().unwrap().unwrap();
        String::from_utf8(body.to_bytes().to_vec()).unwrap()
    }

    #[tokio::test]
    async fn a_request_goes_out_and_its_answer_comes_back_once() {
        let bridge = Bridge::default();
        let (out, mut lines) = mpsc::channel(16);
        let body = RawValue::from_string("{\"device\":\"d1\"}".into()).unwrap();
        let waiting = bridge.forward(&out, "POST", "devices.revoke", &body);
        tokio::pin!(waiting);
        assert!((&mut waiting).now_or_never().is_none());
        let sent: Value = serde_json::from_slice(&lines.recv().await.unwrap()).unwrap();
        assert_eq!(
            sent,
            json!({"type":"request","id":1,"method":"POST","op":"devices.revoke","body":{"device":"d1"}})
        );
        assert!(!bridge.answer(answer(2, 200, json!(null))), "unknown id");
        assert!(bridge.answer(answer(1, 999, json!({"ok":true}))));
        let reply = waiting.await;
        assert_eq!(reply.status(), 599, "clamped");
        assert_eq!(text(reply), "{\"ok\":true}");
        assert!(
            !bridge.answer(answer(1, 200, json!(null))),
            "already answered"
        );
        assert!(bridge.pending.borrow().is_empty());
    }

    #[tokio::test(start_paused = true)]
    async fn an_unanswered_request_times_out_and_is_forgotten() {
        let bridge = Bridge::default();
        let (out, _lines) = mpsc::channel(16);
        let body = RawValue::from_string("null".into()).unwrap();
        let reply = bridge.forward(&out, "GET", "devices", &body).await;
        assert_eq!(reply.status(), StatusCode::GATEWAY_TIMEOUT);
        assert!(bridge.pending.borrow().is_empty());
        assert!(!bridge.answer(answer(1, 200, json!(null))), "expired");
    }

    #[test]
    fn at_most_32_wait_at_once() {
        let bridge = Bridge::default();
        let held: Vec<_> = (0..MAX_PENDING).map(|_| bridge.open().unwrap()).collect();
        assert!(bridge.open().is_none());
        drop(held);
        assert!(bridge.open().is_some());
        let (out, _lines) = mpsc::channel(16);
        let body = RawValue::from_string("null".into()).unwrap();
        let _held: Vec<_> = (0..MAX_PENDING).map(|_| bridge.open().unwrap()).collect();
        let reply = bridge
            .forward(&out, "GET", "devices", &body)
            .now_or_never()
            .unwrap();
        assert_eq!(reply.status(), StatusCode::SERVICE_UNAVAILABLE);
    }

    #[test]
    fn empty_statuses_drop_the_body() {
        let reply = answer(1, 204, json!({"ignored":true})).into_reply();
        assert_eq!(reply.status(), StatusCode::NO_CONTENT);
        assert_eq!(text(reply), "");
        assert_eq!(answer(1, 100, json!(1)).into_reply().status(), 200);
    }
}
