use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use hyper::Uri;
use std::{
    ffi::OsString,
    fs,
    io::BufRead,
    path::{Path, PathBuf},
};

pub(crate) struct Config {
    pub(crate) room: String,
    pub(crate) socket: String,
}

pub(crate) fn valid_id(id: &str) -> bool {
    (1..=128).contains(&id.len())
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))
}

impl Config {
    pub(crate) fn parse(mut args: impl Iterator<Item = OsString>) -> Result<Self, &'static str> {
        if args.next().as_deref() != Some("serve".as_ref()) {
            return Err("expected serve");
        }
        let (mut data, mut relay, mut room, mut parent) = (None, None, None, None);
        while let Some(flag) = args.next() {
            let value = args.next().ok_or("missing argument")?;
            match flag.to_str() {
                Some("--data") if data.is_none() => data = Some(PathBuf::from(value)),
                Some("--relay") if relay.is_none() => {
                    relay = Some(value.into_string().map_err(|_| "invalid relay URL")?)
                }
                Some("--room") if room.is_none() => {
                    room = Some(value.into_string().map_err(|_| "invalid room")?)
                }
                Some("--parent-pid") if parent.is_none() => {
                    parent = Some(
                        value
                            .to_str()
                            .and_then(|s| s.parse::<std::num::NonZeroU32>().ok())
                            .ok_or("invalid parent PID")?,
                    );
                }
                _ => return Err("unknown or repeated argument"),
            }
        }
        // A Desktop process can host multiple sessions. Their heartbeats own the lease.
        parent.ok_or("missing parent PID")?;
        let room = room.filter(|s| valid_id(s)).ok_or("invalid room")?;
        let relay = relay.ok_or("missing relay URL")?;
        let uri: Uri = relay.parse().map_err(|_| "invalid relay URL")?;
        let authority = uri.authority().ok_or("missing relay host")?;
        // Plain http only to a relay on this computer or a private network, the rule the mod
        // applies first (packages/protocol/src/private-http.ts), read from the address as written.
        let scheme = match uri.scheme_str() {
            Some("https") => "wss",
            Some("http") if relay.starts_with("http://") && is_private_host(authority.host()) => {
                "ws"
            }
            _ => return Err("expected an HTTPS relay base URL"),
        };
        if authority.as_str().contains('@') || uri.query().is_some() || relay.contains('#') {
            return Err("expected an HTTPS relay base URL");
        }
        let socket = format!(
            "{scheme}://{authority}{}/v1/rooms/{room}/ws",
            uri.path().trim_end_matches('/')
        );
        check_data(&data.ok_or("missing data directory")?)?;
        Ok(Self { room, socket })
    }
}

fn check_data(path: &Path) -> Result<(), &'static str> {
    let fail = "data directory is missing or insecure";
    let root = fs::symlink_metadata(path).map_err(|_| fail)?;
    if !root.is_dir() {
        return Err(fail);
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        let canonical = path.canonicalize().map_err(|_| fail)?;
        if canonical.starts_with("/tmp") || canonical.starts_with("/private/tmp") {
            return Err(fail);
        }
        let owner = rustix::process::geteuid().as_raw();
        let mut pending = vec![path.to_owned()];
        while let Some(item) = pending.pop() {
            let meta = fs::symlink_metadata(&item).map_err(|_| fail)?;
            if meta.uid() != owner
                || meta.mode() & 0o7777 != if meta.is_dir() { 0o700 } else { 0o600 }
            {
                return Err(fail);
            }
            if meta.is_dir() {
                for child in fs::read_dir(item).map_err(|_| fail)? {
                    pending.push(child.map_err(|_| fail)?.path());
                }
            } else if !meta.is_file() {
                return Err(fail);
            }
        }
    }
    Ok(())
}

/// Names no public DNS answers for (private-http.ts `PRIVATE_SUFFIXES`).
const PRIVATE_SUFFIXES: [&str; 7] = [
    ".local",
    ".lan",
    ".internal",
    ".intranet",
    ".corp",
    ".home.arpa",
    ".localhost",
];

/// One IPv4 part as written: 0 to 255, digits only, no leading zero.
fn octet(part: &str) -> Option<u8> {
    let plain = !part.is_empty() && part.len() <= 3 && part.bytes().all(|b| b.is_ascii_digit());
    (plain && (part == "0" || !part.starts_with('0')))
        .then(|| part.parse().ok())
        .flatten()
}

/// 127/8, 10/8, 172.16/12, 192.168/16, 100.64/10 and 169.254/16, in plain dotted decimal only.
fn is_private_v4(host: &str) -> bool {
    let parts: Vec<_> = host.split('.').map(octet).collect();
    let [Some(a), Some(b), Some(_), Some(_)] = parts[..] else {
        return false;
    };
    a == 127
        || a == 10
        || (a == 192 && b == 168)
        || (a == 169 && b == 254)
        || (a == 172 && (16..=31).contains(&b))
        || (a == 100 && (64..=127).contains(&b))
}

/// `[::1]`, and fc00::/7 and fe80::/10 with the first group written in full.
fn is_private_v6(host: &str) -> bool {
    let Some(inner) = host.strip_prefix('[').and_then(|h| h.strip_suffix(']')) else {
        return false;
    };
    if inner.is_empty() || !inner.bytes().all(|b| b.is_ascii_hexdigit() || b == b':') {
        return false;
    }
    let group = inner.split(':').next().unwrap_or("");
    let full = group.len() == 4;
    inner == "::1"
        || (full && (group.starts_with("fc") || group.starts_with("fd")))
        || (full
            && group.starts_with("fe")
            && matches!(group.as_bytes()[2], b'8' | b'9' | b'a' | b'b'))
}

fn is_private_name(host: &str) -> bool {
    let shaped = !host.is_empty()
        && host
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'.' || b == b'-');
    if !shaped || host.starts_with(['.', '-']) || host.ends_with(['.', '-']) || host.contains("..")
    {
        return false;
    }
    if host.contains('.') {
        return PRIVATE_SUFFIXES.iter().any(|suffix| host.ends_with(suffix));
    }
    // One label: a browser reads one of only digits, or 0x and hex digits, as an IPv4 address.
    let numeric = host.bytes().all(|b| b.is_ascii_digit())
        || host
            .strip_prefix("0x")
            .is_some_and(|rest| rest.bytes().all(|b| b.is_ascii_hexdigit()));
    !numeric
}

/// Whether plain http may reach `host`, as written: loopback, a private IPv4 or IPv6 range, a
/// single-label name, or a name under a suffix no public DNS serves (private-http.ts `isPrivateHost`).
pub(crate) fn is_private_host(host: &str) -> bool {
    let lower = host.to_ascii_lowercase();
    if lower.starts_with('[') {
        return is_private_v6(&lower);
    }
    if lower.bytes().all(|b| b.is_ascii_digit() || b == b'.') {
        return is_private_v4(&lower);
    }
    is_private_name(&lower)
}

pub(crate) fn read_token(reader: impl BufRead) -> Result<String, &'static str> {
    let mut line = String::new();
    reader
        .take(67)
        .read_line(&mut line)
        .map_err(|_| "invalid room token")?;
    let token = line.trim_end_matches(['\r', '\n']);
    let valid = (token.len() == 64 && token.bytes().all(|b| b.is_ascii_hexdigit()))
        || (token.len() == 43 && URL_SAFE_NO_PAD.decode(token).is_ok_and(|v| v.len() == 32));
    if !valid || line.len() == 67 {
        return Err("invalid room token");
    }
    Ok(token.to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parse(relay: &str, data: &Path) -> Result<Config, &'static str> {
        let args = [
            "serve",
            "--data",
            data.to_str().unwrap(),
            "--relay",
            relay,
            "--room",
            "room_1",
            "--parent-pid",
            "7",
        ];
        Config::parse(args.into_iter().map(OsString::from))
    }

    #[test]
    fn the_socket_is_tls_except_to_a_relay_on_this_computer_or_a_private_network() {
        let data = tempfile::tempdir().unwrap();
        let socket = |relay| parse(relay, data.path()).map(|c| c.socket);
        assert_eq!(
            socket("https://relay.example/base/"),
            Ok("wss://relay.example/base/v1/rooms/room_1/ws".into())
        );
        assert_eq!(
            socket("http://127.0.0.1:8787"),
            Ok("ws://127.0.0.1:8787/v1/rooms/room_1/ws".into())
        );
        assert_eq!(
            socket("http://localhost:8787"),
            Ok("ws://localhost:8787/v1/rooms/room_1/ws".into())
        );
        assert_eq!(
            socket("http://[::1]:8787"),
            Ok("ws://[::1]:8787/v1/rooms/room_1/ws".into())
        );
        // A company relay with no domain or certificate, as the mod allows it (docs/private-network.md).
        for (relay, expected) in [
            (
                "http://10.1.2.3:8788",
                "ws://10.1.2.3:8788/v1/rooms/room_1/ws",
            ),
            (
                "http://192.168.0.5:8788/",
                "ws://192.168.0.5:8788/v1/rooms/room_1/ws",
            ),
            ("http://172.20.0.9", "ws://172.20.0.9/v1/rooms/room_1/ws"),
            (
                "http://100.100.1.1:80",
                "ws://100.100.1.1:80/v1/rooms/room_1/ws",
            ),
            (
                "http://127.0.0.2:8787",
                "ws://127.0.0.2:8787/v1/rooms/room_1/ws",
            ),
            (
                "http://relay-box:8788",
                "ws://relay-box:8788/v1/rooms/room_1/ws",
            ),
            (
                "http://relay.corp:8788",
                "ws://relay.corp:8788/v1/rooms/room_1/ws",
            ),
            (
                "http://[fd12:3456::1]:8788",
                "ws://[fd12:3456::1]:8788/v1/rooms/room_1/ws",
            ),
        ] {
            assert_eq!(socket(relay), Ok(expected.into()), "{relay}");
        }
        for refused in [
            "http://relay.example",
            "http://8.8.8.8",
            "http://172.32.0.1",
            "http://010.0.0.1",
            "http://10.1",
            "http://0x0a000001",
            "http://12345",
            "http://[2001:db8::1]",
            "http://[fd::1]",
            "HTTP://10.0.0.1",
            "ftp://127.0.0.1",
            "https://a@relay.example",
            "https://relay.example?x=1",
            "https://relay.example#x",
        ] {
            assert!(socket(refused).is_err(), "{refused}");
        }
    }
}
