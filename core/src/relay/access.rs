//! The relay's access key, `RELAY_ACCESS_KEY`, as `relay/src/index.ts` takes
//! it: when set, a room is made only with `Authorization: Bearer <key>`, on top
//! of the loopback and local secret rules (api.rs). It is read from the
//! environment rather than a flag, which other users of the machine could read
//! in its process list. Pairing and every member call keep their own tokens.

use std::{collections::HashMap, env::VarError, net::IpAddr};

use hyper::header::HeaderValue;
use subtle::ConstantTimeEq;

use super::wire::{Checked, fail, require, sha256};

/// Wrong keys one address may send in a fixed hour, the Worker's room limit.
const WRONG_KEYS: u32 = 12;
const WINDOW_MS: u64 = 3_600_000;

pub(crate) struct AccessKey {
    digest: [u8; 32],
    /// Wrong keys by source address in the current hour.
    wrong: HashMap<IpAddr, (u64, u32)>,
}

impl AccessKey {
    /// The key in `value`; blank is treated as absent.
    pub fn new(value: &str) -> Option<Self> {
        let key = value.trim();
        (!key.is_empty()).then(|| Self {
            digest: sha256(key.as_bytes()),
            wrong: HashMap::new(),
        })
    }

    /// Validate the environment before touching the data folder or listening.
    pub fn for_mode(
        team: bool,
        value: Result<String, VarError>,
    ) -> Result<Option<Self>, &'static str> {
        let key = match value {
            Ok(value) => Self::new(&value),
            Err(VarError::NotPresent) => None,
            Err(VarError::NotUnicode(_)) => return Err("RELAY_ACCESS_KEY is not valid text"),
        };
        if team && key.is_none() {
            return Err(
                "--team requires RELAY_ACCESS_KEY. Generate a key with openssl rand -base64 32 and set RELAY_ACCESS_KEY to its value.",
            );
        }
        Ok(key)
    }

    /// Admits a creation that sends the key. Both sides are hashed and compared
    /// in constant time; a source address (peer.rs) past its wrong keys this
    /// hour is refused before its next try is compared.
    pub fn check(&mut self, offered: Option<&HeaderValue>, from: IpAddr, now: u64) -> Checked<()> {
        let offered = bearer(offered).ok_or(fail(401, "relay-key-required"))?;
        let window = now / WINDOW_MS;
        self.wrong.retain(|_, (at, _)| *at == window);
        let tries = self.wrong.get(&from).map_or(0, |(_, n)| *n);
        require(tries < WRONG_KEYS, fail(429, "rate-limited"))?;
        if bool::from(sha256(offered).ct_eq(&self.digest)) {
            return Ok(());
        }
        self.wrong.insert(from, (window, tries + 1));
        Err(fail(401, "relay-key-wrong"))
    }
}

/// What follows `Bearer ` in `Authorization`, if anything does.
fn bearer(value: Option<&HeaderValue>) -> Option<&[u8]> {
    let bytes = value?.as_bytes();
    let rest = bytes.get(7..).filter(|rest| !rest.is_empty())?;
    bytes[..7].eq_ignore_ascii_case(b"bearer ").then_some(rest)
}

#[cfg(test)]
mod tests {
    use super::*;

    const KEY: &str = "team-key-0123456789abcdefghijklmnopqrstuv";

    fn header(text: &str) -> HeaderValue {
        HeaderValue::from_str(text).unwrap()
    }

    #[test]
    fn a_blank_key_is_none() {
        assert!(AccessKey::new("").is_none());
        assert!(AccessKey::new("  \n").is_none());
        assert!(AccessKey::new(&format!(" {KEY}\n")).is_some());
    }

    #[test]
    fn team_startup_requires_a_key_and_personal_startup_accepts_one() {
        for value in [
            Err(VarError::NotPresent),
            Ok(String::new()),
            Ok(" \n".into()),
        ] {
            let problem = AccessKey::for_mode(true, value.clone()).err().unwrap();
            assert!(problem.contains("set RELAY_ACCESS_KEY"));
            assert!(problem.contains("openssl rand -base64 32"));
            assert_eq!(problem.lines().count(), 1);
            assert!(AccessKey::for_mode(false, value).unwrap().is_none());
        }
        for team in [true, false] {
            assert!(AccessKey::for_mode(team, Ok(KEY.into())).unwrap().is_some());
        }
    }

    #[test]
    fn admits_only_the_exact_key_and_names_each_refusal() {
        let mut key = AccessKey::new(&format!("{KEY}\n")).unwrap();
        let here: IpAddr = "127.0.0.1".parse().unwrap();
        assert_eq!(
            key.check(None, here, 0),
            Err(fail(401, "relay-key-required"))
        );
        assert_eq!(
            key.check(Some(&header("Bearer ")), here, 0),
            Err(fail(401, "relay-key-required"))
        );
        assert_eq!(
            key.check(Some(&header(KEY)), here, 0),
            Err(fail(401, "relay-key-required"))
        );
        for wrong in [&KEY[1..], &format!("{KEY}x"), &KEY.to_uppercase(), "x"] {
            assert_eq!(
                key.check(Some(&header(&format!("Bearer {wrong}"))), here, 0),
                Err(fail(401, "relay-key-wrong")),
                "{wrong}"
            );
        }
        assert_eq!(
            key.check(Some(&header(&format!("Bearer {KEY}"))), here, 0),
            Ok(())
        );
        assert_eq!(
            key.check(Some(&header(&format!("bearer {KEY}"))), here, 0),
            Ok(())
        );
    }

    #[test]
    fn wrong_keys_stop_one_address_for_the_rest_of_the_hour() {
        let mut key = AccessKey::new(KEY).unwrap();
        let guesser: IpAddr = "127.0.0.1".parse().unwrap();
        let other: IpAddr = "::1".parse().unwrap();
        let right = header(&format!("Bearer {KEY}"));
        let start = 5 * WINDOW_MS;
        for n in 0..WRONG_KEYS {
            let guess = header(&format!("Bearer guess-{n}"));
            assert_eq!(
                key.check(Some(&guess), guesser, start + 1),
                Err(fail(401, "relay-key-wrong"))
            );
        }
        assert_eq!(
            key.check(Some(&right), guesser, start + 2),
            Err(fail(429, "rate-limited"))
        );
        assert_eq!(key.check(Some(&right), other, start + 2), Ok(()));
        assert_eq!(key.check(Some(&right), guesser, start + WINDOW_MS), Ok(()));
    }
}
