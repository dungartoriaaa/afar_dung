use std::{convert::Infallible, rc::Rc, time::Duration};

use bytes::Bytes;
use http_body_util::{BodyExt, Full, Limited};
use hyper::{
    HeaderMap, Method, Request, Response, StatusCode, body::Incoming, header, server::conn::http1,
    service::service_fn,
};
use hyper_util::rt::{TokioIo, TokioTimer};
use serde::Deserialize;
use serde_json::json;
use subtle::ConstantTimeEq;
use tokio::{net::TcpListener, task::JoinSet, time::timeout};

use crate::{
    State,
    queue::{MAX_BYTES, parse_batch},
};

pub(crate) fn authorized(headers: &HeaderMap, host: &str, bearer: &str) -> bool {
    fn single(headers: &HeaderMap, name: header::HeaderName) -> Option<&[u8]> {
        let mut values = headers.get_all(name).iter();
        let first = values.next()?;
        values.next().is_none().then_some(first.as_bytes())
    }
    !headers.contains_key(header::ORIGIN)
        && single(headers, header::HOST) == Some(host.as_bytes())
        && single(headers, header::AUTHORIZATION)
            .is_some_and(|value| bool::from(bearer.as_bytes().ct_eq(value)))
}

pub(crate) type Reply = Response<Full<Bytes>>;

pub(crate) fn status(code: StatusCode) -> Reply {
    Response::builder()
        .status(code)
        .body(Full::default())
        .unwrap()
}

async fn handle(request: Request<Incoming>, state: Rc<State>) -> Result<Reply, Infallible> {
    use StatusCode as S;
    if !authorized(request.headers(), &state.host, &state.bearer) {
        // Close before hyper drains an untrusted request body for keep-alive.
        let mut response = status(S::UNAUTHORIZED);
        response.headers_mut().insert(
            header::CONNECTION,
            header::HeaderValue::from_static("close"),
        );
        return Ok(response);
    }
    let path = request.uri().path();
    Ok(match (request.method(), path) {
        (&Method::GET, "/v1/health") => {
            let body = json!({"state":state.connection_state.get(),"queueLength":state.queue.borrow().len()});
            Response::builder()
                .header(header::CONTENT_TYPE, "application/json")
                .header(header::CACHE_CONTROL, "no-store")
                .body(Full::new(body.to_string().into()))
                .unwrap()
        }
        (&Method::POST, "/v1/shutdown") => {
            state.shutdown.send_replace(true);
            status(S::NO_CONTENT)
        }
        (&Method::POST, "/v1/heartbeat") => {
            state.heartbeat();
            status(S::NO_CONTENT)
        }
        (&Method::POST, "/v1/send" | "/v1/ack") => {
            let ack = path.ends_with("/ack");
            // Keep slow send bodies bounded independently of control requests.
            let _permit = if ack {
                None
            } else {
                match state.send_requests.try_acquire() {
                    Ok(permit) => Some(permit),
                    Err(_) => return Ok(status(S::TOO_MANY_REQUESTS)),
                }
            };
            let limit = if ack { 1024 } else { MAX_BYTES + 1024 * 1024 };
            let bytes = match timeout(
                Duration::from_secs(5),
                Limited::new(request.into_body(), limit).collect(),
            )
            .await
            {
                Ok(Ok(body)) => body.to_bytes(),
                Ok(Err(_)) => return Ok(status(S::PAYLOAD_TOO_LARGE)),
                Err(_) => return Ok(status(S::REQUEST_TIMEOUT)),
            };
            if ack {
                #[derive(Deserialize)]
                #[serde(deny_unknown_fields)]
                struct Ack {
                    rseq: u64,
                }
                match serde_json::from_slice::<Ack>(&bytes) {
                    Ok(ack) if state.acknowledge(ack.rseq) => status(S::NO_CONTENT),
                    _ => status(S::BAD_REQUEST),
                }
            } else {
                match parse_batch(&bytes, &state.room) {
                    Err(()) => status(S::BAD_REQUEST),
                    Ok(frames) => match state.enqueue(frames) {
                        Ok(()) => status(S::ACCEPTED),
                        Err(()) => status(S::TOO_MANY_REQUESTS),
                    },
                }
            }
        }
        _ => status(S::NOT_FOUND),
    })
}

pub(crate) async fn serve(listener: TcpListener, state: Rc<State>) -> std::io::Result<()> {
    let stop = state.shutdown.subscribe();
    serve_with(listener, stop, move |req| handle(req, Rc::clone(&state))).await
}

/// The loopback accept loop both modes share: at most 32 connections, short
/// header timeouts, and a graceful end once `stop` turns true.
pub(crate) async fn serve_with<F, R>(
    listener: TcpListener,
    mut stop: tokio::sync::watch::Receiver<bool>,
    handler: F,
) -> std::io::Result<()>
where
    F: Fn(Request<Incoming>) -> R + Clone + 'static,
    R: Future<Output = Result<Reply, Infallible>> + 'static,
{
    let mut clients = JoinSet::new();
    while !*stop.borrow() {
        tokio::select! {
            _ = stop.changed() => break,
            _ = clients.join_next(), if !clients.is_empty() => {},
            result = listener.accept(), if clients.len() < 32 => {
                let (stream, _) = result?;
                let handler = handler.clone();
                let mut end = stop.clone();
                clients.spawn_local(async move {
                    let conn = http1::Builder::new().max_buf_size(16 * 1024)
                        .timer(TokioTimer::new()).header_read_timeout(Duration::from_secs(3))
                        .serve_connection(TokioIo::new(stream), service_fn(handler));
                    tokio::pin!(conn);
                    tokio::select! {
                        _ = &mut conn => {},
                        _ = end.changed() => {
                            conn.as_mut().graceful_shutdown();
                            let _ = conn.await;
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
    fn auth_requires_exactly_one_host_and_bearer_and_no_origin() {
        let host = "127.0.0.1:4321";
        let bearer = "Bearer local";
        let mut valid = HeaderMap::new();
        valid.insert(header::HOST, host.parse().unwrap());
        valid.insert(header::AUTHORIZATION, bearer.parse().unwrap());
        assert!(authorized(&valid, host, bearer));
        for key in [header::HOST, header::AUTHORIZATION] {
            let mut h = valid.clone();
            h.remove(&key);
            assert!(!authorized(&h, host, bearer));
            let mut h = valid.clone();
            h.append(key.clone(), valid[&key].clone());
            assert!(!authorized(&h, host, bearer));
        }
        for (key, value) in [
            (header::HOST, "localhost:4321"),
            (header::ORIGIN, ""),
            (header::AUTHORIZATION, "Bearer locam"),
        ] {
            let mut h = valid.clone();
            h.insert(key, value.parse().unwrap());
            assert!(!authorized(&h, host, bearer));
        }
    }
}
