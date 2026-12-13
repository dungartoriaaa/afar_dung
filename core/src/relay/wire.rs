//! The relay's input rules, as `relay/src/http.ts` and `mailbox.ts` state them,
//! with the same status and error code for each refusal.

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use serde_json::{Map, Value};

/// A refused request: the HTTP status and the `error` code the Worker answers.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct Fail {
    pub status: u16,
    pub code: &'static str,
}

pub(crate) type Checked<T> = Result<T, Fail>;

pub(crate) const fn fail(status: u16, code: &'static str) -> Fail {
    Fail { status, code }
}

pub(crate) const INVALID: Fail = fail(400, "invalid-request");
pub(crate) const UNAUTHORIZED: Fail = fail(401, "unauthorized");
pub(crate) const FORBIDDEN: Fail = fail(403, "forbidden");
pub(crate) const NOT_FOUND: Fail = fail(404, "not-found");
pub(crate) const TOO_LARGE: Fail = fail(413, "too-large");

pub(crate) fn require(condition: bool, refusal: Fail) -> Checked<()> {
    if condition { Ok(()) } else { Err(refusal) }
}

/// JavaScript's `Number.MAX_SAFE_INTEGER`: the Worker refuses anything larger.
pub(crate) const MAX_SAFE: u64 = (1 << 53) - 1;

pub(crate) fn object(value: &Value) -> Checked<&Map<String, Value>> {
    value.as_object().ok_or(INVALID)
}

pub(crate) fn is_id(text: &str) -> bool {
    (1..=128).contains(&text.len())
        && text
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))
}

pub(crate) fn id(value: Option<&Value>) -> Checked<String> {
    match value.and_then(Value::as_str) {
        Some(text) if is_id(text) => Ok(text.to_owned()),
        _ => Err(INVALID),
    }
}

/// A safe non-negative integer; `1.0` counts, as JSON.parse gives JavaScript 1.
pub(crate) fn integer(value: Option<&Value>) -> Checked<u64> {
    let value = value.ok_or(INVALID)?;
    if let Some(n) = value.as_u64() {
        return if n <= MAX_SAFE { Ok(n) } else { Err(INVALID) };
    }
    match value.as_f64() {
        Some(n) if n >= 0.0 && n.fract() == 0.0 && n <= MAX_SAFE as f64 => Ok(n as u64),
        _ => Err(INVALID),
    }
}

/// Whether a JSON value is the number 1, as `value === 1` sees it.
pub(crate) fn is_one(value: Option<&Value>) -> bool {
    value.and_then(Value::as_f64) == Some(1.0)
}

/// Sealed pairing data: letters, digits, `_`, `.` and `-` only.
pub(crate) fn sealed(value: Option<&Value>) -> Checked<String> {
    match value.and_then(Value::as_str) {
        Some(text)
            if !text.is_empty()
                && text
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'.' | b'-')) =>
        {
            Ok(text.to_owned())
        }
        _ => Err(INVALID),
    }
}

/// 32 bytes given as 64 hex digits or canonical unpadded base64url.
pub(crate) fn hash_bytes(value: Option<&Value>) -> Checked<[u8; 32]> {
    decode_32(value.and_then(Value::as_str).ok_or(INVALID)?).ok_or(INVALID)
}

fn decode_32(text: &str) -> Option<[u8; 32]> {
    let bytes = if text.len() == 64 && text.bytes().all(|b| b.is_ascii_hexdigit()) {
        (0..32)
            .map(|i| u8::from_str_radix(&text[i * 2..i * 2 + 2], 16).ok())
            .collect::<Option<Vec<u8>>>()?
    } else if text.len() == 43
        && text
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))
        && "AEIMQUYcgkosw048".contains(&text[42..])
    {
        URL_SAFE_NO_PAD.decode(text).ok()?
    } else {
        return None;
    };
    bytes.try_into().ok()
}

pub(crate) fn sha256(bytes: &[u8]) -> [u8; 32] {
    let digest = ring::digest::digest(&ring::digest::SHA256, bytes);
    digest.as_ref().try_into().expect("SHA-256 is 32 bytes")
}

/// A member id and the SHA-256 of its token, or 401 for anything malformed.
pub(crate) fn credentials(who: Option<&str>, token: Option<&str>) -> Checked<(String, [u8; 32])> {
    let who = who.filter(|w| is_id(w)).ok_or(UNAUTHORIZED)?;
    let token = token.and_then(decode_32).ok_or(UNAUTHORIZED)?;
    Ok((who.to_owned(), sha256(&token)))
}

pub(crate) fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

pub(crate) fn from_hex(text: &str) -> Option<[u8; 32]> {
    decode_32(text).filter(|_| text.len() == 64)
}

/// One query value as `URL.searchParams` reads it here: digits only, `0` when absent.
pub(crate) fn param(query: Option<&str>, key: &str, max: u64) -> Checked<u64> {
    let raw = query
        .unwrap_or("")
        .split('&')
        .find_map(|pair| {
            let (name, value) = pair.split_once('=').unwrap_or((pair, ""));
            (name == key).then_some(value)
        })
        .unwrap_or("0");
    require(
        !raw.is_empty() && raw.bytes().all(|b| b.is_ascii_digit()),
        INVALID,
    )?;
    let n = raw.parse::<u64>().map_err(|_| INVALID)?;
    require(n <= MAX_SAFE && n <= max, INVALID)?;
    Ok(n)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn hashes_are_hex_or_canonical_base64url() {
        let hex64 = "ab".repeat(32);
        assert_eq!(hash_bytes(Some(&json!(hex64))).unwrap(), [0xab; 32]);
        let b64 = URL_SAFE_NO_PAD.encode([7u8; 32]);
        assert_eq!(hash_bytes(Some(&json!(b64))).unwrap(), [7; 32]);
        for bad in [
            json!("bad"),
            json!(1),
            json!("A".repeat(42) + "B"),
            json!("g".repeat(64)),
        ] {
            assert_eq!(hash_bytes(Some(&bad)), Err(INVALID));
        }
    }

    #[test]
    fn integers_and_params_follow_the_worker() {
        assert_eq!(integer(Some(&json!(3))), Ok(3));
        assert_eq!(integer(Some(&json!(3.0))), Ok(3));
        for bad in [json!(-1), json!(1.5), json!("1"), json!(MAX_SAFE + 1)] {
            assert_eq!(integer(Some(&bad)), Err(INVALID));
        }
        assert_eq!(param(None, "wait", 25), Ok(0));
        assert_eq!(param(Some("after=7&wait=25"), "wait", 25), Ok(25));
        assert_eq!(param(Some("wait=26"), "wait", 25), Err(INVALID));
        assert_eq!(param(Some("wait=-1"), "wait", 25), Err(INVALID));
        assert_eq!(param(Some("wait="), "wait", 25), Err(INVALID));
    }

    #[test]
    fn credentials_hash_the_token_bytes() {
        let token = "11".repeat(32);
        let (who, hash) = credentials(Some("phone"), Some(&token)).unwrap();
        assert_eq!((who.as_str(), hash), ("phone", sha256(&[0x11; 32])));
        assert_eq!(credentials(Some("bad id"), Some(&token)), Err(UNAUTHORIZED));
        assert_eq!(credentials(Some("phone"), Some("short")), Err(UNAUTHORIZED));
        assert_eq!(sealed(Some(&json!("a.b-c_9"))), Ok("a.b-c_9".into()));
        assert_eq!(sealed(Some(&json!("a b"))), Err(INVALID));
    }
}
