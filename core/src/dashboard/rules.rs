//! The browser side's request rules as pure functions over headers, so each
//! one is testable without a socket.

use bytes::Bytes;
use http_body_util::Full;
use hyper::{
    HeaderMap, Response, StatusCode, Uri,
    header::{self, AsHeaderName, HeaderValue},
};
use serde_json::value::RawValue;
use subtle::ConstantTimeEq;

use crate::http::{Reply, status};

const OPEN_HEADER: &str = "x-afar-open";
const AUTO_HEADER: &str = "x-afar-auto";
const FETCH_SITE: &str = "sec-fetch-site";

/// Every browser response carries these: nothing is cached, framed, sniffed,
/// sent on as a referrer or loaded from anywhere but this origin.
const SECURITY: [(&str, &str); 7] = [
    ("cache-control", "no-store"),
    (
        "content-security-policy",
        "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; \
         connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    ),
    ("x-content-type-options", "nosniff"),
    ("referrer-policy", "no-referrer"),
    ("x-frame-options", "DENY"),
    ("cross-origin-opener-policy", "same-origin"),
    ("cross-origin-resource-policy", "same-origin"),
];

/// The open link was wrong, or came after its minute.
pub(super) const LINK_INVALID: &str =
    "This dashboard link is not valid or has expired. Run /afar dashboard again.";
/// The right link a second time: whoever holds the first session may have
/// read the link, so the helper stops and nobody keeps a session.
pub(super) const LINK_REUSED: &str = "This dashboard link was used twice, so the dashboard \
     stopped in case something else on this computer read it. Run /afar dashboard again.";
pub(super) const SIGN_IN_AGAIN: &str = "Open the dashboard again with /afar dashboard.";

pub(super) fn secure(mut reply: Reply) -> Reply {
    let headers = reply.headers_mut();
    for (name, value) in SECURITY {
        headers.insert(name, HeaderValue::from_static(value));
    }
    reply
}

/// Ends the connection, so hyper does not read an untrusted body for keep-alive.
pub(super) fn closing(mut reply: Reply) -> Reply {
    reply
        .headers_mut()
        .insert(header::CONNECTION, HeaderValue::from_static("close"));
    reply
}

pub(super) fn with_body(code: StatusCode, content_type: &'static str, body: Bytes) -> Reply {
    Response::builder()
        .status(code)
        .header(header::CONTENT_TYPE, content_type)
        .body(Full::new(body))
        .unwrap()
}

pub(super) fn json_error(code: StatusCode, message: &'static str) -> Reply {
    let body = serde_json::json!({ "error": message }).to_string();
    with_body(code, "application/json", body.into())
}

pub(super) fn forbidden() -> Reply {
    status(StatusCode::FORBIDDEN)
}

fn single(headers: &HeaderMap, name: impl AsHeaderName) -> Result<Option<&[u8]>, ()> {
    let mut values = headers.get_all(name).iter();
    let first = values.next();
    match values.next() {
        Some(_) => Err(()),
        None => Ok(first.map(HeaderValue::as_bytes)),
    }
}

pub(super) fn secret_eq(given: &[u8], expected: &str) -> bool {
    bool::from(given.ct_eq(expected.as_bytes()))
}

/// One `Host` naming the loopback port exactly: a page on any other name
/// (DNS rebinding included) never reaches a route.
pub(super) fn host_ok(headers: &HeaderMap, uri: &Uri, host: &str) -> bool {
    single(headers, header::HOST) == Ok(Some(host.as_bytes()))
        && uri.authority().is_none_or(|a| a.as_str() == host)
}

/// An `Origin` must name this origin exactly; a request that changes
/// something must carry one, as every browser sends on a POST.
pub(super) fn origin_ok(headers: &HeaderMap, origin: &str, required: bool) -> bool {
    match single(headers, header::ORIGIN) {
        Ok(None) => !required,
        Ok(Some(value)) => value == origin.as_bytes(),
        Err(()) => false,
    }
}

/// `none` is a person opening the link (and its redirect); everything else
/// must come from the page itself.
pub(super) fn fetch_site_ok(headers: &HeaderMap, navigation: bool) -> bool {
    match single(headers, FETCH_SITE) {
        Ok(None) => true,
        Ok(Some(b"same-origin")) => true,
        Ok(Some(b"none")) => navigation,
        _ => false,
    }
}

/// One `Authorization: Bearer <session>`, the page's own token; no cookie
/// ever stands in for it, so another port's page can never borrow it.
pub(super) fn bearer_ok(headers: &HeaderMap, session: &str) -> bool {
    matches!(
        single(headers, header::AUTHORIZATION),
        Ok(Some(given)) if given.strip_prefix(b"Bearer ").is_some_and(|g| secret_eq(g, session))
    )
}

/// Requests the page makes by itself (polling) do not keep it awake.
pub(super) fn automatic(headers: &HeaderMap) -> bool {
    matches!(single(headers, AUTO_HEADER), Ok(Some(b"1")))
}

/// The open link's token as the page sends it in `X-Afar-Open`.
pub(super) fn open_token(headers: &HeaderMap) -> Option<&[u8]> {
    let url_safe = |b: &u8| b.is_ascii_alphanumeric() || *b == b'-' || *b == b'_';
    match single(headers, OPEN_HEADER) {
        Ok(Some(value)) if !value.is_empty() && value.iter().all(url_safe) => Some(value),
        _ => None,
    }
}

/// `^[a-z][a-z0-9.-]{0,40}$`
pub(super) fn valid_op(op: &str) -> bool {
    let bytes = op.as_bytes();
    matches!(bytes.first(), Some(b'a'..=b'z'))
        && bytes.len() <= 41
        && bytes[1..]
            .iter()
            .all(|b| matches!(b, b'a'..=b'z' | b'0'..=b'9' | b'.' | b'-'))
}

pub(super) fn null() -> Box<RawValue> {
    RawValue::from_string("null".to_owned()).unwrap()
}

/// A POST body for the mod: empty means `null`; anything else must be JSON
/// labelled as JSON, which a cross-site form can never send.
pub(super) fn json_body(
    content_type: Option<&HeaderValue>,
    bytes: &[u8],
) -> Result<Box<RawValue>, StatusCode> {
    if bytes.is_empty() {
        return Ok(null());
    }
    let labelled = content_type
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.split(';').next())
        .is_some_and(|v| v.trim().eq_ignore_ascii_case("application/json"));
    if !labelled {
        return Err(StatusCode::UNSUPPORTED_MEDIA_TYPE);
    }
    serde_json::from_slice(bytes).map_err(|_| StatusCode::BAD_REQUEST)
}

#[cfg(test)]
mod tests {
    use super::*;

    const HOST: &str = "127.0.0.1:4321";

    fn headers(pairs: &[(&'static str, &str)]) -> HeaderMap {
        let mut map = HeaderMap::new();
        for (name, value) in pairs {
            map.append(*name, value.parse().unwrap());
        }
        map
    }

    #[test]
    fn host_must_be_one_exact_loopback_host() {
        let uri: Uri = "/".parse().unwrap();
        assert!(host_ok(&headers(&[("host", HOST)]), &uri, HOST));
        for bad in [
            headers(&[]),
            headers(&[("host", "localhost:4321")]),
            headers(&[("host", "127.0.0.1:4322")]),
            headers(&[("host", "127.0.0.1")]),
            headers(&[("host", HOST), ("host", HOST)]),
        ] {
            assert!(!host_ok(&bad, &uri, HOST), "{bad:?}");
        }
        let absolute: Uri = "http://evil.example/".parse().unwrap();
        assert!(!host_ok(&headers(&[("host", HOST)]), &absolute, HOST));
    }

    #[test]
    fn origin_exact_and_required_for_changes() {
        let origin = "http://127.0.0.1:4321";
        assert!(origin_ok(&headers(&[]), origin, false));
        assert!(
            !origin_ok(&headers(&[]), origin, true),
            "a POST must carry one"
        );
        for required in [false, true] {
            assert!(origin_ok(&headers(&[("origin", origin)]), origin, required));
            for bad in [
                "http://localhost:4321",
                "http://127.0.0.1:4322",
                "https://127.0.0.1:4321",
                "http://127.0.0.1:4321/",
                "null",
            ] {
                assert!(
                    !origin_ok(&headers(&[("origin", bad)]), origin, required),
                    "{bad}"
                );
            }
            assert!(!origin_ok(
                &headers(&[("origin", origin), ("origin", origin)]),
                origin,
                required
            ));
        }
    }

    #[test]
    fn fetch_site_none_only_for_navigation() {
        assert!(fetch_site_ok(&headers(&[]), false));
        assert!(fetch_site_ok(
            &headers(&[("sec-fetch-site", "same-origin")]),
            false
        ));
        assert!(fetch_site_ok(&headers(&[("sec-fetch-site", "none")]), true));
        assert!(!fetch_site_ok(
            &headers(&[("sec-fetch-site", "none")]),
            false
        ));
        for bad in ["cross-site", "same-site"] {
            assert!(!fetch_site_ok(&headers(&[("sec-fetch-site", bad)]), true));
        }
    }

    #[test]
    fn bearer_needs_one_exact_session_header() {
        let good = |pairs: &[(&'static str, &str)]| bearer_ok(&headers(pairs), "secret");
        assert!(good(&[("authorization", "Bearer secret")]));
        for bad in [
            &[][..],
            &[("authorization", "Bearer secreT")],
            &[("authorization", "bearer secret")],
            &[("authorization", "Bearer  secret")],
            &[("authorization", "secret")],
            &[("authorization", "Bearer ")],
            &[("cookie", "afar_dashboard=secret")],
            &[
                ("authorization", "Bearer secret"),
                ("authorization", "Bearer secret"),
            ],
        ] {
            assert!(!good(bad), "{bad:?}");
        }
    }

    #[test]
    fn open_token_is_one_url_safe_header() {
        let token =
            |pairs: &[(&'static str, &str)]| open_token(&headers(pairs)).map(<[u8]>::to_vec);
        assert_eq!(
            token(&[("x-afar-open", "abc_-9")]),
            Some(b"abc_-9".to_vec())
        );
        for bad in [
            &[][..],
            &[("x-afar-open", "")],
            &[("x-afar-open", "a b")],
            &[("x-afar-open", "a%20")],
            &[("x-afar-open", "a"), ("x-afar-open", "a")],
        ] {
            assert_eq!(token(bad), None, "{bad:?}");
        }
    }

    #[test]
    fn op_names() {
        let longest = format!("a{}", "b".repeat(40));
        let too_long = format!("{longest}b");
        for good in ["a", "devices.revoke", "x-1", longest.as_str()] {
            assert!(valid_op(good), "{good}");
        }
        for bad in [
            "",
            "A",
            "1a",
            ".a",
            "a/b",
            "a_b",
            "devices.Revoke",
            too_long.as_str(),
        ] {
            assert!(!valid_op(bad), "{bad}");
        }
    }

    #[test]
    fn bodies() {
        let json = HeaderValue::from_static("application/json; charset=utf-8");
        assert_eq!(json_body(None, b"").unwrap().get(), "null");
        assert_eq!(
            json_body(Some(&json), b"{\"a\":1}").unwrap().get(),
            "{\"a\":1}"
        );
        let text = HeaderValue::from_static("text/plain");
        assert_eq!(
            json_body(Some(&text), b"{}").unwrap_err(),
            StatusCode::UNSUPPORTED_MEDIA_TYPE
        );
        assert_eq!(
            json_body(None, b"{}").unwrap_err(),
            StatusCode::UNSUPPORTED_MEDIA_TYPE
        );
        assert_eq!(
            json_body(Some(&json), b"{").unwrap_err(),
            StatusCode::BAD_REQUEST
        );
    }

    #[test]
    fn secure_adds_every_header() {
        let reply = secure(status(StatusCode::NOT_FOUND));
        for (name, value) in SECURITY {
            assert_eq!(reply.headers()[name], value);
        }
    }
}
