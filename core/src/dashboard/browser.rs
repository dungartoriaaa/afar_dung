//! The routes a browser on this computer uses: the page and its two assets,
//! which hold no secret, the one exchange of the open link for the page's
//! bearer, and `/api/*`, which goes to the mod.

use std::time::Instant;

use bytes::Bytes;
use hyper::{HeaderMap, Method, Request, StatusCode as S, Uri, body::Incoming, header};
use serde::Deserialize;
use serde_json::value::RawValue;

use super::{
    Shared, random_token, read_body,
    rules::{
        self, LINK_INVALID, LINK_REUSED, SIGN_IN_AGAIN, closing, forbidden, json_error, with_body,
    },
};
use crate::http::{Reply, status};

const INDEX: &str = include_str!("../../dashboard/index.html");
const APP_JS: &str = include_str!("../../dashboard/app.js");
const APP_CSS: &str = include_str!("../../dashboard/app.css");
/// The page's presence pings, answered here and never sent to the mod.
const CORE_OPS: [&str; 2] = ["alive", "bye"];
const BODY_LIMIT: usize = 64 * 1024;

/// What the header checks decided: a finished reply, or an `/api/*` request
/// that passed every check and still needs its body.
pub(super) enum Front {
    Done(Reply),
    Api { op: String, post: bool, at: Instant },
}

pub(super) fn front(
    shared: &Shared,
    method: &Method,
    uri: &Uri,
    headers: &HeaderMap,
    now: Instant,
) -> Front {
    use Front::Done;
    if !rules::host_ok(headers, uri, &shared.host) {
        return Done(closing(status(S::BAD_REQUEST)));
    }
    // No CORS at all: a preflight always fails.
    if *method == Method::OPTIONS {
        return Done(status(S::METHOD_NOT_ALLOWED));
    }
    let path = uri.path();
    let post = *method == Method::POST;
    let navigation = *method == Method::GET && path == "/";
    if !rules::origin_ok(headers, &shared.origin, post)
        || !rules::fetch_site_ok(headers, navigation)
    {
        return Done(forbidden());
    }
    if path == "/session" {
        return Done(if post {
            exchange(shared, headers, now)
        } else {
            status(S::NOT_FOUND)
        });
    }
    if let Some(op) = path.strip_prefix("/api/") {
        return api(shared, method, op, headers, now);
    }
    if *method != Method::GET {
        return Done(status(S::NOT_FOUND));
    }
    // The same bytes for anyone: the page's secret arrives in its fragment.
    let (content_type, text) = match path {
        "/" => ("text/html; charset=utf-8", INDEX),
        "/app.js" => ("text/javascript; charset=utf-8", APP_JS),
        "/app.css" => ("text/css; charset=utf-8", APP_CSS),
        _ => return Done(status(S::NOT_FOUND)),
    };
    Done(with_body(
        S::OK,
        content_type,
        Bytes::from_static(text.as_bytes()),
    ))
}

/// Trades the open link's token, sent by the page in `X-Afar-Open`, for the
/// page's bearer in a JSON body: once, within the link's minute.
fn exchange(shared: &Shared, headers: &HeaderMap, now: Instant) -> Reply {
    let given = rules::open_token(headers).unwrap_or_default();
    if !rules::secret_eq(given, &shared.open) {
        return json_error(S::FORBIDDEN, LINK_INVALID);
    }
    if shared.session.borrow().is_some() {
        // Whoever traded it first may not be the person: nobody keeps it.
        shared.stop("reused");
        return json_error(S::CONFLICT, LINK_REUSED);
    }
    if now >= shared.open_until {
        return json_error(S::FORBIDDEN, LINK_INVALID);
    }
    let Ok(session) = random_token() else {
        return status(S::INTERNAL_SERVER_ERROR);
    };
    let body = serde_json::json!({ "session": session }).to_string();
    *shared.session.borrow_mut() = Some(session);
    let mut live = shared.liveness.borrow_mut();
    live.browser(now);
    live.person(now);
    with_body(S::OK, "application/json", body.into())
}

fn api(shared: &Shared, method: &Method, op: &str, headers: &HeaderMap, now: Instant) -> Front {
    if !shared.visit(headers, now) {
        return Front::Done(json_error(S::UNAUTHORIZED, SIGN_IN_AGAIN));
    }
    let post = *method == Method::POST;
    let core = CORE_OPS.contains(&op);
    if !(post || *method == Method::GET) || !rules::valid_op(op) || (core && !post) {
        return Front::Done(status(S::NOT_FOUND));
    }
    if !core && !rules::automatic(headers) {
        shared.liveness.borrow_mut().person(now);
    }
    Front::Api {
        op: op.to_owned(),
        post,
        at: now,
    }
}

pub(super) async fn handle(request: Request<Incoming>, shared: &Shared) -> Reply {
    let front = front(
        shared,
        request.method(),
        request.uri(),
        request.headers(),
        Instant::now(),
    );
    let (op, post, at) = match front {
        Front::Done(reply) => return reply,
        Front::Api { op, post, at } => (op, post, at),
    };
    if !post {
        // A GET's query string and body are ignored: the op names the request.
        return shared
            .bridge
            .forward(&shared.out, "GET", &op, &rules::null())
            .await;
    }
    let content_type = request.headers().get(header::CONTENT_TYPE).cloned();
    let body = match read_body(request.into_body(), BODY_LIMIT)
        .await
        .and_then(|bytes| rules::json_body(content_type.as_ref(), &bytes))
    {
        Ok(body) => body,
        Err(code) => return status(code),
    };
    match op.as_str() {
        "alive" => alive(shared, &body, at),
        "bye" => {
            shared.liveness.borrow_mut().bye(at);
            status(S::NO_CONTENT)
        }
        _ => shared.bridge.forward(&shared.out, "POST", &op, &body).await,
    }
}

fn alive(shared: &Shared, body: &RawValue, at: Instant) -> Reply {
    #[derive(Deserialize)]
    #[serde(deny_unknown_fields)]
    struct Alive {
        active: bool,
    }
    match serde_json::from_str::<Alive>(body.get()) {
        Ok(alive) => {
            if alive.active {
                shared.liveness.borrow_mut().person(at);
            }
            status(S::NO_CONTENT)
        }
        Err(_) => status(S::BAD_REQUEST),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use futures_util::FutureExt;
    use http_body_util::BodyExt;
    use std::time::Duration;
    use tokio::sync::mpsc;

    const HOST: &str = "127.0.0.1:4321";
    const ORIGIN: &str = "http://127.0.0.1:4321";
    const OPEN: &str = "open_token-0";
    /// What the page itself sends with every POST.
    const PAGE: [(&str, &str); 2] = [("origin", ORIGIN), ("sec-fetch-site", "same-origin")];

    fn shared_at(now: Instant) -> Shared {
        Shared::new(4321, "control", OPEN.to_owned(), mpsc::channel(16).0, now)
    }

    fn shared() -> Shared {
        shared_at(Instant::now())
    }

    fn go_at(
        shared: &Shared,
        now: Instant,
        method: &str,
        target: &str,
        extra: &[(&'static str, &str)],
    ) -> Front {
        let mut headers = HeaderMap::new();
        if !extra.iter().any(|(name, _)| *name == "host") {
            headers.insert(header::HOST, HOST.parse().unwrap());
        }
        for (name, value) in extra {
            headers.append(*name, value.parse().unwrap());
        }
        let method = method.parse().unwrap();
        front(shared, &method, &target.parse().unwrap(), &headers, now)
    }

    fn go(shared: &Shared, method: &str, target: &str, extra: &[(&'static str, &str)]) -> Front {
        go_at(shared, Instant::now(), method, target, extra)
    }

    /// The reply as the browser sees it, checked for the headers every
    /// browser response carries and for the absence of any CORS header or
    /// cookie.
    fn done(front: Front) -> Reply {
        let Front::Done(reply) = front else {
            panic!("expected a finished reply")
        };
        let reply = rules::secure(reply);
        for (name, _) in reply.headers() {
            assert!(!name.as_str().starts_with("access-control-"), "{name}");
            assert_ne!(name, header::SET_COOKIE);
        }
        for name in [
            "cache-control",
            "content-security-policy",
            "x-content-type-options",
            "referrer-policy",
            "x-frame-options",
            "cross-origin-opener-policy",
            "cross-origin-resource-policy",
        ] {
            assert!(reply.headers().contains_key(name), "{name}");
        }
        reply
    }

    fn text(reply: Reply) -> String {
        let body = reply.into_body().collect().now_or_never().unwrap().unwrap();
        String::from_utf8(body.to_bytes().to_vec()).unwrap()
    }

    fn error(message: &str) -> String {
        serde_json::json!({ "error": message }).to_string()
    }

    fn trade_at(shared: &Shared, now: Instant, extra: &[(&'static str, &str)]) -> Reply {
        let mut all = vec![("x-afar-open", OPEN)];
        all.extend_from_slice(extra);
        done(go_at(shared, now, "POST", "/session", &all))
    }

    /// Trades the open link and returns the page's `Authorization` value.
    fn open(shared: &Shared) -> String {
        let reply = trade_at(shared, Instant::now(), &PAGE);
        assert_eq!(reply.status(), S::OK);
        assert_eq!(reply.headers()[header::CONTENT_TYPE], "application/json");
        let body: serde_json::Value = serde_json::from_str(&text(reply)).unwrap();
        format!("Bearer {}", body["session"].as_str().unwrap())
    }

    fn stopped(shared: &Shared) -> Option<&'static str> {
        (*shared.shutdown.borrow()).then(|| shared.stop_reason.get())
    }

    #[test]
    fn the_page_and_its_assets_hold_no_secret() {
        let shared = shared();
        let page = |shared: &Shared| {
            let reply = done(go(shared, "GET", "/", &[("sec-fetch-site", "none")]));
            assert_eq!(reply.status(), S::OK);
            assert_eq!(
                reply.headers()[header::CONTENT_TYPE],
                "text/html; charset=utf-8"
            );
            text(reply)
        };
        let before = page(&shared);
        assert_eq!(before, INDEX);
        open(&shared);
        assert_eq!(page(&shared), before, "the session never reaches the HTML");
        for (asset, kind) in [
            ("/app.js", "text/javascript; charset=utf-8"),
            ("/app.css", "text/css; charset=utf-8"),
        ] {
            let reply = done(go(&shared, "GET", asset, &[]));
            assert_eq!(
                (reply.status(), &reply.headers()[header::CONTENT_TYPE]),
                (S::OK, &header::HeaderValue::from_static(kind))
            );
        }
    }

    #[test]
    fn the_open_link_trades_once_for_a_bearer_in_the_body() {
        let shared = shared();
        let now = Instant::now();
        let wrong = done(go(
            &shared,
            "POST",
            "/session",
            &[("x-afar-open", "open_token-1"), PAGE[0], PAGE[1]],
        ));
        assert_eq!(wrong.status(), S::FORBIDDEN);
        assert_eq!(text(wrong), error(LINK_INVALID));
        assert_eq!(
            trade_at(&shared, now, &[]).status(),
            S::FORBIDDEN,
            "no Origin"
        );
        let other_port = [("origin", "http://127.0.0.1:9999")];
        assert_eq!(trade_at(&shared, now, &other_port).status(), S::FORBIDDEN);
        let cross = [PAGE[0], ("sec-fetch-site", "same-site")];
        assert_eq!(trade_at(&shared, now, &cross).status(), S::FORBIDDEN);
        let get = go(&shared, "GET", "/session", &[("x-afar-open", OPEN)]);
        assert_eq!(done(get).status(), S::NOT_FOUND);
        assert!(shared.session.borrow().is_none(), "still unused");

        let bearer = open(&shared);
        let session = bearer.strip_prefix("Bearer ").unwrap();
        assert_eq!(session.len(), 43, "32 random bytes");
        assert_ne!(session, OPEN);
        assert_eq!(stopped(&shared), None);
        assert_eq!(
            trade_at(&shared, now, &[("x-afar-open", "guess"), PAGE[0]]).status(),
            S::FORBIDDEN
        );
        assert_eq!(stopped(&shared), None, "a wrong token stops nothing");

        let again = trade_at(&shared, now, &PAGE);
        assert_eq!(again.status(), S::CONFLICT);
        assert_eq!(text(again), error(LINK_REUSED));
        assert_eq!(stopped(&shared), Some("reused"));
    }

    #[test]
    fn the_open_link_expires_after_its_minute() {
        let start = Instant::now();
        let shared = shared_at(start);
        let late = trade_at(&shared, start + Duration::from_secs(60), &PAGE);
        assert_eq!(late.status(), S::FORBIDDEN);
        assert_eq!(text(late), error(LINK_INVALID));
        assert!(shared.session.borrow().is_none());
        let just_in_time = trade_at(&shared, start + Duration::from_secs(59), &PAGE);
        assert_eq!(just_in_time.status(), S::OK);
    }

    #[test]
    fn every_api_call_needs_the_bearer() {
        let shared = shared();
        let refused = |shared: &Shared, extra: &[(&'static str, &str)]| {
            let reply = done(go(shared, "GET", "/api/devices", extra));
            assert_eq!(reply.status(), S::UNAUTHORIZED, "{extra:?}");
            assert_eq!(text(reply), error(SIGN_IN_AGAIN));
        };
        let open_bearer = format!("Bearer {OPEN}");
        refused(&shared, &[]);
        refused(&shared, &[("authorization", &open_bearer)]);
        let bearer = open(&shared);
        let session = bearer.strip_prefix("Bearer ").unwrap().to_owned();
        let cookie = format!("afar_dashboard={session}");
        for extra in [
            &[][..],
            &[("authorization", "Bearer control")],
            &[("authorization", &open_bearer)],
            &[("authorization", &session)],
            &[("cookie", &cookie)],
            &[("authorization", &bearer), ("authorization", &bearer)],
        ] {
            refused(&shared, extra);
        }
        let Front::Api { op, post, .. } = go(
            &shared,
            "GET",
            "/api/devices?x=1",
            &[("authorization", &bearer)],
        ) else {
            panic!("bridged")
        };
        assert_eq!((op.as_str(), post), ("devices", false));
    }

    #[test]
    fn every_change_needs_the_exact_origin() {
        let shared = shared();
        let bearer = open(&shared);
        let send = |method: &str, extra: &[(&'static str, &str)]| {
            let mut all = vec![("authorization", bearer.as_str())];
            all.extend_from_slice(extra);
            go(&shared, method, "/api/devices.revoke", &all)
        };
        for extra in [
            &[][..],
            &[("sec-fetch-site", "same-origin")],
            &[("origin", "http://127.0.0.1:9999")],
            &[("origin", "http://localhost:4321")],
            &[("origin", "null")],
        ] {
            assert_eq!(
                done(send("POST", extra)).status(),
                S::FORBIDDEN,
                "{extra:?}"
            );
        }
        let Front::Api { op, post, .. } = send("POST", &PAGE) else {
            panic!("bridged")
        };
        assert_eq!((op.as_str(), post), ("devices.revoke", true));
        assert!(
            matches!(send("GET", &[]), Front::Api { .. }),
            "a read needs none"
        );
        let foreign = [("origin", "http://127.0.0.1:9999")];
        assert_eq!(done(send("GET", &foreign)).status(), S::FORBIDDEN);
    }

    #[test]
    fn host_must_be_exact() {
        let shared = shared();
        for host in [
            vec![("host", "localhost:4321")],
            vec![("host", "127.0.0.1:4322")],
            vec![("host", HOST), ("host", HOST)],
        ] {
            let mut extra = host.clone();
            extra.extend_from_slice(&[("x-afar-open", OPEN), PAGE[0], PAGE[1]]);
            let reply = done(go(&shared, "POST", "/session", &extra));
            assert_eq!(reply.status(), S::BAD_REQUEST);
            assert_eq!(reply.headers()[header::CONNECTION], "close");
            assert_eq!(
                done(go(&shared, "GET", "/", &host)).status(),
                S::BAD_REQUEST
            );
        }
        assert!(
            shared.session.borrow().is_none(),
            "the token is still unused"
        );
    }

    #[test]
    fn foreign_fetch_sites_are_refused() {
        let shared = shared();
        let bearer = open(&shared);
        let page = |fetch_site: &str| {
            let extra = [("sec-fetch-site", fetch_site)];
            done(go(&shared, "GET", "/", &extra)).status()
        };
        assert_eq!(page("cross-site"), S::FORBIDDEN);
        assert_eq!(page("same-site"), S::FORBIDDEN);
        assert_eq!(page("none"), S::OK);
        assert_eq!(page("same-origin"), S::OK);
        let foreign = [("origin", "http://localhost:4321")];
        assert_eq!(
            done(go(&shared, "GET", "/", &foreign)).status(),
            S::FORBIDDEN
        );
        let none = [("sec-fetch-site", "none")];
        assert_eq!(
            done(go(&shared, "GET", "/app.js", &none)).status(),
            S::FORBIDDEN
        );
        for fetch_site in ["none", "same-site", "cross-site"] {
            let api = [
                ("authorization", bearer.as_str()),
                ("origin", ORIGIN),
                ("sec-fetch-site", fetch_site),
            ];
            let reply = done(go(&shared, "POST", "/api/x", &api));
            assert_eq!(reply.status(), S::FORBIDDEN, "{fetch_site}");
        }
    }

    #[test]
    fn options_and_unknown_routes() {
        let shared = shared();
        for target in ["/", "/session", "/api/devices", "/v2/anything"] {
            let reply = done(go(
                &shared,
                "OPTIONS",
                target,
                &[("origin", "https://evil.example")],
            ));
            assert_eq!(reply.status(), S::METHOD_NOT_ALLOWED);
        }
        let bearer = open(&shared);
        let extra = [("authorization", bearer.as_str()), PAGE[0]];
        for (method, target) in [
            ("GET", "/index.html"),
            ("POST", "/"),
            ("GET", "/api/"),
            ("GET", "/api/Devices"),
            ("GET", "/api/a/b"),
            ("GET", "/api/a_b"),
            ("PUT", "/api/devices"),
            ("GET", "/api/alive"),
            ("GET", "/api/bye"),
        ] {
            let reply = done(go(&shared, method, target, &extra));
            assert_eq!(reply.status(), S::NOT_FOUND, "{method} {target}");
        }
    }

    #[test]
    fn automatic_requests_do_not_count_as_a_person() {
        let start = Instant::now();
        let shared = shared_at(start);
        let bearer = open(&shared);
        let later = start + Duration::from_secs(600);
        let extra = [("authorization", bearer.as_str()), ("x-afar-auto", "1")];
        assert!(matches!(
            go_at(&shared, later, "GET", "/api/devices", &extra),
            Front::Api { .. }
        ));
        let check = start + Duration::from_secs(1000);
        shared.liveness.borrow_mut().heartbeat(check);
        shared.liveness.borrow_mut().browser(check);
        assert_eq!(shared.liveness.borrow().due(check), Some("idle"));
        assert!(matches!(
            go_at(&shared, later, "GET", "/api/devices", &extra[..1]),
            Front::Api { .. }
        ));
        assert_eq!(shared.liveness.borrow().due(check), None);
    }
}
