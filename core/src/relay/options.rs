//! `relay serve`'s flags and environment. A relay for one person listens on
//! 127.0.0.1 with small caps; `--team` raises them for a team's own server
//! and lets computers elsewhere make rooms (api.rs). Each cap can be set by a
//! flag or by the environment of a service manager; a flag wins.

use std::{
    ffi::OsString,
    net::{IpAddr, Ipv4Addr},
    path::PathBuf,
};

/// Caps for one person's computer: a room or a few, the phones of one person.
pub(crate) const PERSONAL: Caps = Caps {
    rooms: 64,
    connections: 256,
};
/// Caps for a team's server, checked against what each costs (docs/deploy.md,
/// "Team relay on your own server"): about 15 KB of memory per open socket and
/// one file descriptor each, one more per room for its journal.
pub(crate) const TEAM: Caps = Caps {
    rooms: 2_000,
    connections: 10_000,
};
/// Rooms one source address may make in an hour on a team relay, as the
/// Worker allows (relay/src/index.ts); with an access key, the key is the
/// barrier and this only stops a client looping on it.
pub(crate) const ROOMS_PER_HOUR: u32 = 12;
pub(crate) const ROOMS_PER_HOUR_WITH_KEY: u32 = 600;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct Caps {
    pub rooms: usize,
    pub connections: usize,
}

#[derive(Debug)]
pub(crate) struct Options {
    pub bind: IpAddr,
    pub port: u16,
    pub data: PathBuf,
    pub origins: Vec<String>,
    /// Computers elsewhere may make rooms here with the required access key.
    pub team: bool,
    pub caps: Caps,
    /// Rooms per source address an hour; `None` takes the default for the key.
    pub rooms_per_hour: Option<u32>,
    /// Proxies whose X-Forwarded-For names the client (peer.rs).
    pub trusted_proxies: Vec<IpAddr>,
}

const USAGE: &str = "expected: relay serve --port <port> --data <dir> --allow-origin <origin> \
[--bind <address>] [--team] [--max-rooms <n>] [--max-connections <n>] \
[--rooms-per-hour <n>] [--trusted-proxy <address>[,<address>]]";

/// A serialized http(s) origin, as `URL.origin` writes it: no path, no slash.
pub(crate) fn is_origin(text: &str) -> bool {
    let Some(rest) = text
        .strip_prefix("https://")
        .or_else(|| text.strip_prefix("http://"))
    else {
        return false;
    };
    let (host, port) = match rest.find(']') {
        Some(end) if rest.starts_with('[') => (
            &rest[..=end],
            rest[end + 1..]
                .strip_prefix(':')
                .map(Some)
                .unwrap_or_else(|| (end + 1 < rest.len()).then_some("")),
        ),
        _ => match rest.split_once(':') {
            Some((host, port)) => (host, Some(port)),
            None => (rest, None),
        },
    };
    let host_ok = if let Some(inner) = host.strip_prefix('[').and_then(|h| h.strip_suffix(']')) {
        !inner.is_empty()
            && inner
                .bytes()
                .all(|b| b.is_ascii_hexdigit() || b == b':' || b == b'.')
    } else {
        !host.is_empty()
            && host
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'.' || b == b'-')
    };
    let port_ok = port.is_none_or(|p| p.parse::<u16>().is_ok_and(|n| n > 0) && !p.starts_with('0'));
    host_ok && port_ok
}

fn count(text: &str, what: &'static str) -> Result<usize, &'static str> {
    text.trim()
        .parse::<usize>()
        .ok()
        .filter(|n| *n > 0)
        .ok_or(what)
}

fn addresses(text: &str) -> Result<Vec<IpAddr>, &'static str> {
    text.split(',')
        .map(|entry| entry.trim().parse::<IpAddr>())
        .collect::<Result<_, _>>()
        .map_err(|_| "--trusted-proxy takes IP addresses joined by commas")
}

/// Flags as given, before the environment fills what they leave out.
#[derive(Default)]
struct Given {
    bind: Option<IpAddr>,
    port: Option<u16>,
    data: Option<PathBuf>,
    origins: Vec<String>,
    team: bool,
    rooms: Option<usize>,
    connections: Option<usize>,
    rooms_per_hour: Option<u32>,
    proxies: Option<Vec<IpAddr>>,
}

fn flags(mut args: impl Iterator<Item = OsString>) -> Result<Given, &'static str> {
    if args.next().as_deref() != Some("serve".as_ref()) {
        return Err(USAGE);
    }
    let mut given = Given::default();
    while let Some(flag) = args.next() {
        if flag == "--team" && !given.team {
            given.team = true;
            continue;
        }
        let value = args.next().ok_or("missing argument")?;
        let text = value.to_str().ok_or("invalid argument")?;
        match flag.to_str() {
            Some("--port") if given.port.is_none() => {
                given.port = Some(text.parse::<u16>().map_err(|_| "invalid port")?);
            }
            Some("--data") if given.data.is_none() => given.data = Some(PathBuf::from(value)),
            Some("--bind") if given.bind.is_none() => {
                given.bind = Some(
                    text.parse()
                        .map_err(|_| "--bind takes an IP address such as 0.0.0.0")?,
                );
            }
            // One origin, or several joined by commas: phones installed from
            // an earlier relay's own address keep working here after a move.
            Some("--allow-origin") => {
                for origin in text.split(',') {
                    if !is_origin(origin) {
                        return Err(
                            "--allow-origin takes an origin such as https://app.example, with no path",
                        );
                    }
                    given.origins.push(origin.to_owned());
                }
            }
            Some("--max-rooms") if given.rooms.is_none() => {
                given.rooms = Some(count(text, "--max-rooms takes a positive number")?);
            }
            Some("--max-connections") if given.connections.is_none() => {
                given.connections = Some(count(text, "--max-connections takes a positive number")?);
            }
            Some("--rooms-per-hour") if given.rooms_per_hour.is_none() => {
                given.rooms_per_hour = Some(
                    text.parse()
                        .map_err(|_| "--rooms-per-hour takes a number")?,
                );
            }
            Some("--trusted-proxy") if given.proxies.is_none() => {
                given.proxies = Some(addresses(text)?);
            }
            _ => return Err("unknown or repeated argument"),
        }
    }
    Ok(given)
}

/// Reads the flags, then `RELAY_MAX_ROOMS`, `RELAY_MAX_CONNECTIONS`,
/// `RELAY_ROOMS_PER_HOUR` and `RELAY_TRUSTED_PROXY` from `env` for any the
/// flags leave out. A blank variable counts as unset.
pub(crate) fn parse(
    args: impl Iterator<Item = OsString>,
    env: impl Fn(&str) -> Option<String>,
) -> Result<Options, &'static str> {
    let given = flags(args)?;
    let env = |name: &str| env(name).filter(|v| !v.trim().is_empty());
    if given.origins.is_empty() {
        return Err("missing --allow-origin");
    }
    let preset = if given.team { TEAM } else { PERSONAL };
    let rooms = match (given.rooms, env("RELAY_MAX_ROOMS")) {
        (Some(n), _) => n,
        (None, Some(text)) => count(&text, "RELAY_MAX_ROOMS takes a positive number")?,
        (None, None) => preset.rooms,
    };
    let connections = match (given.connections, env("RELAY_MAX_CONNECTIONS")) {
        (Some(n), _) => n,
        (None, Some(text)) => count(&text, "RELAY_MAX_CONNECTIONS takes a positive number")?,
        (None, None) => preset.connections,
    };
    let rooms_per_hour = match (given.rooms_per_hour, env("RELAY_ROOMS_PER_HOUR")) {
        (Some(n), _) => Some(n),
        (None, Some(text)) => Some(
            text.trim()
                .parse()
                .map_err(|_| "RELAY_ROOMS_PER_HOUR takes a number")?,
        ),
        (None, None) => None,
    };
    let trusted_proxies = match (given.proxies, env("RELAY_TRUSTED_PROXY")) {
        (Some(list), _) => list,
        (None, Some(text)) => addresses(&text)?,
        (None, None) => Vec::new(),
    };
    Ok(Options {
        bind: given.bind.unwrap_or(IpAddr::V4(Ipv4Addr::LOCALHOST)),
        port: given.port.ok_or("missing --port")?,
        data: given.data.ok_or("missing --data")?,
        origins: given.origins,
        team: given.team,
        caps: Caps { rooms, connections },
        rooms_per_hour,
        trusted_proxies,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(list: &[&str]) -> impl Iterator<Item = OsString> {
        list.iter()
            .map(OsString::from)
            .collect::<Vec<_>>()
            .into_iter()
    }

    fn no_env(_: &str) -> Option<String> {
        None
    }

    const BASE: [&str; 7] = [
        "serve",
        "--port",
        "8788",
        "--data",
        "data",
        "--allow-origin",
        "https://app.example",
    ];

    fn with(extra: &[&str]) -> Vec<&'static str> {
        let mut list = BASE.to_vec();
        for item in extra {
            list.push(Box::leak(item.to_string().into_boxed_str()));
        }
        list
    }

    #[test]
    fn parses_serve_and_refuses_anything_unclear() {
        let options = parse(args(&BASE), no_env).unwrap();
        assert_eq!(
            (options.port, options.origins.as_slice()),
            (8788, ["https://app.example".to_owned()].as_slice())
        );
        let joined = parse(
            args(&[
                "serve",
                "--port",
                "1",
                "--data",
                "d",
                "--allow-origin",
                "https://app.example,https://old-relay.example",
                "--allow-origin",
                "https://third.example",
            ]),
            no_env,
        )
        .unwrap();
        assert_eq!(
            joined.origins,
            [
                "https://app.example",
                "https://old-relay.example",
                "https://third.example"
            ]
        );
        for bad in [
            &[
                "serve",
                "--port",
                "1",
                "--data",
                "d",
                "--allow-origin",
                "https://a.example,",
            ][..],
            &[
                "serve",
                "--port",
                "1",
                "--data",
                "d",
                "--allow-origin",
                "https://a.example, https://b.example",
            ],
            &["serve", "--port", "8788", "--data", "d"],
            &[
                "serve",
                "--port",
                "x",
                "--data",
                "d",
                "--allow-origin",
                "https://a.example",
            ],
            &[
                "serve",
                "--port",
                "1",
                "--data",
                "d",
                "--allow-origin",
                "https://a.example/",
            ],
            &["serve", "--port", "1", "--data", "d", "--allow-origin", "*"],
            &[
                "serve",
                "--port",
                "1",
                "--port",
                "2",
                "--data",
                "d",
                "--allow-origin",
                "https://a.example",
            ],
            &["run", "--port", "1"],
        ] {
            assert!(parse(args(bad), no_env).is_err(), "{bad:?}");
        }
        for good in [
            "http://127.0.0.1:5174",
            "http://10.1.2.3:8787",
            "https://afar-app.example.workers.dev",
            "http://[::1]:8080",
            "http://[::1]",
        ] {
            assert!(is_origin(good), "{good}");
        }
        for bad in [
            "https://Upper.example",
            "https://a.example:0",
            "ftp://a.example",
            "https://",
            "null",
            "https://a.example:80:1",
            "http://[::1]x",
        ] {
            assert!(!is_origin(bad), "{bad}");
        }
    }

    #[test]
    fn a_personal_relay_keeps_loopback_and_small_caps() {
        let options = parse(args(&BASE), no_env).unwrap();
        assert_eq!(options.bind, IpAddr::V4(Ipv4Addr::LOCALHOST));
        assert!(!options.team);
        assert_eq!(options.caps, PERSONAL);
        assert_eq!(options.rooms_per_hour, None);
        assert!(options.trusted_proxies.is_empty());
    }

    #[test]
    fn team_takes_its_preset_and_flags_beat_the_environment() {
        let team = parse(args(&with(&["--team", "--bind", "0.0.0.0"])), no_env).unwrap();
        assert!(team.team);
        assert_eq!(team.caps, TEAM);
        assert_eq!(team.bind, "0.0.0.0".parse::<IpAddr>().unwrap());
        let env = |name: &str| {
            match name {
                "RELAY_MAX_ROOMS" => Some("300"),
                "RELAY_MAX_CONNECTIONS" => Some(" 1500 "),
                "RELAY_ROOMS_PER_HOUR" => Some("40"),
                "RELAY_TRUSTED_PROXY" => Some("127.0.0.1, ::1"),
                _ => None,
            }
            .map(str::to_owned)
        };
        let from_env = parse(args(&with(&["--team"])), env).unwrap();
        assert_eq!(
            from_env.caps,
            Caps {
                rooms: 300,
                connections: 1_500
            }
        );
        assert_eq!(from_env.rooms_per_hour, Some(40));
        assert_eq!(
            from_env.trusted_proxies,
            [
                "127.0.0.1".parse::<IpAddr>().unwrap(),
                "::1".parse().unwrap()
            ]
        );
        let flagged = parse(
            args(&with(&[
                "--max-rooms",
                "10",
                "--max-connections",
                "20",
                "--rooms-per-hour",
                "0",
                "--trusted-proxy",
                "10.0.0.2",
            ])),
            env,
        )
        .unwrap();
        assert_eq!(
            flagged.caps,
            Caps {
                rooms: 10,
                connections: 20
            }
        );
        assert_eq!(flagged.rooms_per_hour, Some(0));
        assert_eq!(
            flagged.trusted_proxies,
            ["10.0.0.2".parse::<IpAddr>().unwrap()]
        );
        let blank = |_: &str| Some("  ".to_owned());
        assert_eq!(parse(args(&with(&["--team"])), blank).unwrap().caps, TEAM);
    }

    #[test]
    fn refuses_unclear_caps_addresses_and_repeats() {
        for extra in [
            &["--bind", "localhost"][..],
            &["--bind", "0.0.0.0", "--bind", "::"],
            &["--max-rooms", "0"],
            &["--max-rooms", "-1"],
            &["--max-connections", "many"],
            &["--rooms-per-hour", "x"],
            &["--trusted-proxy", "10.0.0.0/8"],
            &["--trusted-proxy", "127.0.0.1,"],
            &["--team", "--team"],
        ] {
            assert!(parse(args(&with(extra)), no_env).is_err(), "{extra:?}");
        }
        let bad_env = |name: &str| (name == "RELAY_MAX_ROOMS").then(|| "lots".to_owned());
        assert!(parse(args(&BASE), bad_env).is_err());
    }
}
