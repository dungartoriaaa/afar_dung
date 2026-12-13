//! `afar-core dashboard`: a page in a browser on this computer. The mod has no
//! sockets, so it starts this, reads its stdout and answers through a loopback
//! control API. Each `/api/*` request from the page goes out on stdout and
//! comes back with the mod's answer; core keeps no Afar state of its own.
//!
//! One listener on 127.0.0.1 serves both sides: a request carrying the control
//! bearer is the mod's, anything else is held to the browser rules. The page
//! holds its own bearer in memory, traded once for the link's token, which
//! travels in the URL fragment: no cookie, so no other port can borrow it.

mod bridge;
mod browser;
mod liveness;
mod rules;

use std::{
    cell::{Cell, RefCell},
    convert::Infallible,
    ffi::OsString,
    net::Ipv4Addr,
    rc::Rc,
    time::{Duration, Instant},
};

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use bytes::Bytes;
use http_body_util::{BodyExt, Limited};
use hyper::{HeaderMap, Method, Request, StatusCode, body::Incoming};
use serde_json::json;
use tokio::{net::TcpListener, sync::watch, time::timeout};

use crate::{
    http::{Reply, authorized, serve_with, status},
    output::{self, Writer, line},
};
use bridge::{Answer, Bridge};
use liveness::Liveness;

/// The mod's answers may carry a full page of devices or sessions.
const REPLY_LIMIT: usize = 2 * 1024 * 1024;

/// Everything the routes and the lifetime loop share; one thread, no locks.
struct Shared {
    host: String,
    origin: String,
    bearer: String,
    open: String,
    /// The open link trades for a session until then, once.
    open_until: Instant,
    /// The page's bearer, set by that one exchange; never cleared.
    session: RefCell<Option<String>>,
    /// Why the helper ends when a route, not the loop, stops it.
    stop_reason: Cell<&'static str>,
    liveness: RefCell<Liveness>,
    bridge: Bridge,
    out: Writer,
    shutdown: watch::Sender<bool>,
}

impl Shared {
    fn new(port: u16, control: &str, open: String, out: Writer, now: Instant) -> Self {
        let host = format!("127.0.0.1:{port}");
        Self {
            origin: format!("http://{host}"),
            host,
            bearer: format!("Bearer {control}"),
            open,
            open_until: now + liveness::LINK,
            session: RefCell::new(None),
            stop_reason: Cell::new("stop"),
            liveness: RefCell::new(Liveness::new(now)),
            bridge: Bridge::default(),
            out,
            shutdown: watch::channel(false).0,
        }
    }

    /// Whether the request carries the page's bearer, which also counts as
    /// the page still being open.
    fn visit(&self, headers: &HeaderMap, now: Instant) -> bool {
        let known = self
            .session
            .borrow()
            .as_deref()
            .is_some_and(|session| rules::bearer_ok(headers, session));
        if known {
            self.liveness.borrow_mut().browser(now);
        }
        known
    }

    fn stop(&self, reason: &'static str) {
        self.stop_reason.set(reason);
        self.shutdown.send_replace(true);
    }
}

/// Only `--parent-pid` (the mod's); like `direct`, the lease decides when to exit.
fn parse_args(mut args: impl Iterator<Item = OsString>) -> Result<(), &'static str> {
    let mut parent = None;
    while let Some(flag) = args.next() {
        let value = args.next().ok_or("missing argument")?;
        let value = value.into_string().map_err(|_| "invalid argument")?;
        match flag.to_str() {
            Some("--parent-pid") if parent.is_none() => {
                parent = Some(
                    value
                        .parse::<std::num::NonZeroU32>()
                        .map_err(|_| "invalid parent PID")?,
                )
            }
            _ => return Err("unknown or repeated argument"),
        }
    }
    parent.map(|_| ()).ok_or("missing parent PID")
}

fn random_token() -> Result<String, &'static str> {
    let mut secret = [0; 32];
    getrandom::fill(&mut secret).map_err(|_| "random source unavailable")?;
    Ok(URL_SAFE_NO_PAD.encode(secret))
}

async fn read_body(body: Incoming, limit: usize) -> Result<Bytes, StatusCode> {
    match timeout(Duration::from_secs(5), Limited::new(body, limit).collect()).await {
        Ok(Ok(body)) => Ok(body.to_bytes()),
        Ok(Err(_)) => Err(StatusCode::PAYLOAD_TOO_LARGE),
        Err(_) => Err(StatusCode::REQUEST_TIMEOUT),
    }
}

async fn handle(request: Request<Incoming>, shared: Rc<Shared>) -> Result<Reply, Infallible> {
    let reply = if authorized(request.headers(), &shared.host, &shared.bearer) {
        control(request, &shared).await
    } else if request.uri().path().starts_with("/v1/") {
        rules::closing(status(StatusCode::UNAUTHORIZED))
    } else {
        browser::handle(request, &shared).await
    };
    Ok(rules::secure(reply))
}

/// The mod's routes: heartbeat, the answer to a bridged request, shutdown.
async fn control(request: Request<Incoming>, shared: &Shared) -> Reply {
    use StatusCode as S;
    match (request.method(), request.uri().path()) {
        (&Method::POST, "/v1/heartbeat") => {
            shared.liveness.borrow_mut().heartbeat(Instant::now());
            status(S::NO_CONTENT)
        }
        (&Method::POST, "/v1/shutdown") => {
            shared.stop("stop");
            status(S::NO_CONTENT)
        }
        (&Method::POST, "/v1/reply") => match read_body(request.into_body(), REPLY_LIMIT).await {
            Err(code) => status(code),
            Ok(bytes) => match serde_json::from_slice::<Answer>(&bytes) {
                Err(_) => status(S::BAD_REQUEST),
                Ok(answer) => status(if shared.bridge.answer(answer) {
                    S::NO_CONTENT
                } else {
                    S::NOT_FOUND
                }),
            },
        },
        _ => status(S::NOT_FOUND),
    }
}

pub(crate) async fn run(args: impl Iterator<Item = OsString>) -> Result<(), &'static str> {
    parse_args(args)?;
    let control = random_token()?;
    let open = random_token()?;
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))
        .await
        .map_err(|_| "loopback unavailable")?;
    let port = listener
        .local_addr()
        .map_err(|_| "loopback unavailable")?
        .port();
    let (out, mut writer) = output::start();
    out.send(line(
        json!({"type":"ready","dashboard":2,"port":port,"token":control,"open":open,
            "helperVersion":env!("CARGO_PKG_VERSION")}),
        200,
    ))
    .await
    .map_err(|_| "stdout unavailable")?;
    let shared = Rc::new(Shared::new(port, &control, open, out, Instant::now()));
    let routes = Rc::clone(&shared);
    let mut server = tokio::task::spawn_local(serve_with(
        listener,
        shared.shutdown.subscribe(),
        move |request| handle(request, Rc::clone(&routes)),
    ));
    let mut stop = shared.shutdown.subscribe();
    let mut tick = tokio::time::interval(Duration::from_secs(1));
    let reason = loop {
        tokio::select! {
            // A stop also ends the server, so it must win over the server branch.
            biased;
            _ = stop.changed() => break shared.stop_reason.get(),
            _ = &mut writer => return Err("stdout unavailable"),
            _ = tick.tick() => {
                if let Some(reason) = shared.liveness.borrow().due(Instant::now()) {
                    break reason;
                }
            }
            _ = &mut server => return Err("HTTP listener failed"),
        }
    };
    shared.shutdown.send_replace(true);
    let _ = server.await;
    // Best effort: a reader that stopped draining stdout must not keep us alive.
    let stopped = line(json!({"type":"stopped","reason":reason}), 48);
    let _ = timeout(Duration::from_secs(1), shared.out.send(stopped)).await;
    drop(shared);
    match timeout(Duration::from_secs(1), writer).await {
        Ok(Ok(Ok(()))) | Err(_) => Ok(()),
        _ => Err("stdout unavailable"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(list: &[&str]) -> Result<(), &'static str> {
        parse_args(list.iter().map(OsString::from))
    }

    #[test]
    fn only_a_nonzero_parent_pid_is_accepted() {
        assert_eq!(args(&["--parent-pid", "42"]), Ok(()));
        assert_eq!(args(&[]), Err("missing parent PID"));
        assert_eq!(args(&["--parent-pid", "0"]), Err("invalid parent PID"));
        assert_eq!(args(&["--parent-pid"]), Err("missing argument"));
        for bad in [
            &["--parent-pid", "1", "--parent-pid", "2"][..],
            &["--room", "r", "--parent-pid", "1"],
            &["--parent-pid", "1", "extra", "x"],
        ] {
            assert_eq!(args(bad), Err("unknown or repeated argument"), "{bad:?}");
        }
    }
}
