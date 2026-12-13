use std::{convert::Infallible, rc::Rc, time::Duration};

use bytes::Bytes;
use http_body_util::{BodyExt, Full, Limited};
use hyper::{
    Method, Request, Response, StatusCode, body::Incoming, header, server::conn::http1,
    service::service_fn,
};
use hyper_util::rt::{TokioIo, TokioTimer};
use serde::Deserialize;
use serde_json::{json, value::RawValue};
use tokio::{net::TcpListener, sync::watch, task::JoinSet, time::timeout};

use super::{
    discovery::Identity,
    framing::MAX_OUT,
    link::{Link, Outcome},
};
use crate::http::authorized;

const DEFAULT_CALL: Duration = Duration::from_secs(30);
const MAX_CALL: Duration = Duration::from_secs(60);
/// How long `GET /v1/events` waits for a first event.
pub(crate) const HOLD: Duration = Duration::from_secs(25);

pub(crate) struct Api {
    pub link: Rc<Link>,
    pub identity: Identity,
    pub host: String,
    pub bearer: String,
    pub hold: Duration,
}

type Reply = Response<Full<Bytes>>;

fn reply(code: StatusCode, body: impl Into<Bytes>) -> Reply {
    Response::builder()
        .status(code)
        .header(header::CONTENT_TYPE, "application/json")
        .header(header::CACHE_CONTROL, "no-store")
        .body(Full::new(body.into()))
        .unwrap()
}

fn empty(code: StatusCode) -> Reply {
    Response::builder()
        .status(code)
        .body(Full::default())
        .unwrap()
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct CallRequest {
    method: String,
    params: Option<Box<RawValue>>,
    timeout_ms: Option<u64>,
}

async fn handle(request: Request<Incoming>, api: Rc<Api>) -> Result<Reply, Infallible> {
    use StatusCode as S;
    if !authorized(request.headers(), &api.host, &api.bearer) {
        // Close before hyper drains an untrusted request body for keep-alive.
        let mut response = empty(S::UNAUTHORIZED);
        response.headers_mut().insert(
            header::CONNECTION,
            header::HeaderValue::from_static("close"),
        );
        return Ok(response);
    }
    Ok(match (request.method(), request.uri().path()) {
        (&Method::GET, "/v1/info") => {
            let mut info = serde_json::to_value(&api.identity).expect("serializable identity");
            info["connected"] = json!(true);
            reply(S::OK, info.to_string())
        }
        (&Method::GET, "/v1/events") => match after(request.uri().query()) {
            Some(after) => reply(S::OK, api.link.events_after(after, api.hold).await),
            None => empty(S::BAD_REQUEST),
        },
        (&Method::POST, "/v1/call") => call(request, &api).await,
        _ => empty(S::NOT_FOUND),
    })
}

/// `after=<n>` from the query; missing means from the start.
fn after(query: Option<&str>) -> Option<u64> {
    let mut found = 0;
    for pair in query.unwrap_or("").split('&').filter(|p| !p.is_empty()) {
        let value = pair.strip_prefix("after=")?;
        if !value.bytes().all(|b| b.is_ascii_digit()) {
            return None;
        }
        found = value.parse().ok()?;
    }
    Some(found)
}

async fn call(request: Request<Incoming>, api: &Api) -> Reply {
    use StatusCode as S;
    // A call becomes one host-to-extension frame, so its body cannot be bigger.
    let body = match timeout(
        Duration::from_secs(5),
        Limited::new(request.into_body(), MAX_OUT).collect(),
    )
    .await
    {
        Ok(Ok(body)) => body.to_bytes(),
        Ok(Err(_)) => return empty(S::PAYLOAD_TOO_LARGE),
        Err(_) => return empty(S::REQUEST_TIMEOUT),
    };
    let Ok(call) = serde_json::from_slice::<CallRequest>(&body) else {
        return empty(S::BAD_REQUEST);
    };
    if call.method.is_empty() {
        return empty(S::BAD_REQUEST);
    }
    let wait = call
        .timeout_ms
        .map_or(DEFAULT_CALL, Duration::from_millis)
        .min(MAX_CALL);
    let params = call
        .params
        .unwrap_or_else(|| RawValue::from_string("{}".into()).expect("valid JSON"));
    let error = |code: &str| json!({"error": {"code": code}}).to_string();
    match api.link.call(&call.method, &params, wait).await {
        Outcome::Result(result) => {
            let result = result.as_deref().map_or("null", RawValue::get);
            reply(S::OK, format!(r#"{{"result":{result}}}"#))
        }
        Outcome::Error(error) => reply(S::OK, format!(r#"{{"error":{}}}"#, error.get())),
        Outcome::Timeout => reply(S::OK, error("timeout")),
        Outcome::Disconnected => reply(S::OK, error("disconnected")),
        Outcome::TooLarge => reply(S::PAYLOAD_TOO_LARGE, error("too-large")),
    }
}

/// Serves the loopback API until `stop` turns true.
pub(crate) async fn serve(
    listener: TcpListener,
    api: Rc<Api>,
    mut stop: watch::Receiver<bool>,
) -> std::io::Result<()> {
    let mut clients = JoinSet::new();
    while !*stop.borrow() {
        tokio::select! {
            _ = stop.changed() => break,
            _ = clients.join_next(), if !clients.is_empty() => {},
            result = listener.accept(), if clients.len() < 32 => {
                let (stream, _) = result?;
                let api = Rc::clone(&api);
                let mut end = stop.clone();
                clients.spawn_local(async move {
                    let conn = http1::Builder::new().max_buf_size(16 * 1024)
                        .timer(TokioTimer::new()).header_read_timeout(Duration::from_secs(3))
                        .serve_connection(TokioIo::new(stream), service_fn(move |req| handle(req, Rc::clone(&api))));
                    tokio::pin!(conn);
                    tokio::select! {
                        _ = &mut conn => {},
                        _ = end.changed() => {
                            conn.as_mut().graceful_shutdown();
                            let _ = timeout(Duration::from_millis(500), conn).await;
                        }
                    }
                });
            }
        }
    }
    let _ = timeout(Duration::from_millis(500), async {
        while clients.join_next().await.is_some() {}
    })
    .await;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_events_cursor() {
        assert_eq!(after(None), Some(0));
        assert_eq!(after(Some("after=12")), Some(12));
        assert_eq!(after(Some("after=-1")), None);
        assert_eq!(after(Some("after=+1")), None);
        assert_eq!(after(Some("after=1&x=2")), None);
        assert_eq!(after(Some("after=99999999999999999999999")), None);
    }
}
