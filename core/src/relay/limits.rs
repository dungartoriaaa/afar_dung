//! Attempts per source address in fixed windows, refused ones included, as
//! the Worker counts them (relay/src/index.ts `LIMITS`): rooms made by
//! computers elsewhere and pairing hellos, on a team relay (options.rs).

use std::{collections::HashMap, net::IpAddr};

use super::wire::{Checked, fail};

const HOUR_MS: u64 = 3_600_000;
const MINUTE_MS: u64 = 60_000;
/// Pairing hellos one source may send a minute: the Worker's 12, ten times
/// that with an access key, so a whole office behind one address can pair at once.
const HELLOS_PER_MINUTE: u32 = 12;
const HELLOS_PER_MINUTE_WITH_KEY: u32 = 120;

/// One limit: at most `hits` attempts per source in each fixed window; 0 is off.
pub(crate) struct Counter {
    window_ms: u64,
    hits: u32,
    current: u64,
    seen: HashMap<IpAddr, u32>,
}

impl Counter {
    pub fn new(window_ms: u64, hits: u32) -> Self {
        Self {
            window_ms,
            hits,
            current: 0,
            seen: HashMap::new(),
        }
    }

    /// Counts one attempt from `source`; refused past the window's hits.
    pub fn admit(&mut self, source: IpAddr, now: u64) -> Checked<()> {
        if self.hits == 0 {
            return Ok(());
        }
        let window = now / self.window_ms;
        if window != self.current {
            self.current = window;
            self.seen.clear();
        }
        let tries = self.seen.entry(source).or_insert(0);
        if *tries >= self.hits {
            return Err(fail(429, "rate-limited"));
        }
        *tries += 1;
        Ok(())
    }
}

/// The limits of one relay.
pub(crate) struct Limits {
    pub rooms: Counter,
    pub hellos: Counter,
}

impl Limits {
    /// `rooms_per_hour` as configured; the hello limit follows the access key.
    pub fn new(rooms_per_hour: u32, with_key: bool) -> Self {
        let hellos = if with_key {
            HELLOS_PER_MINUTE_WITH_KEY
        } else {
            HELLOS_PER_MINUTE
        };
        Self {
            rooms: Counter::new(HOUR_MS, rooms_per_hour),
            hellos: Counter::new(MINUTE_MS, hellos),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_source_gets_its_hits_per_window() {
        let mut counter = Counter::new(HOUR_MS, 3);
        let (a, b): (IpAddr, IpAddr) = ("192.0.2.1".parse().unwrap(), "192.0.2.2".parse().unwrap());
        let start = 10 * HOUR_MS;
        for _ in 0..3 {
            assert_eq!(counter.admit(a, start + 5), Ok(()));
        }
        assert_eq!(counter.admit(a, start + 6), Err(fail(429, "rate-limited")));
        assert_eq!(counter.admit(b, start + 6), Ok(()));
        assert_eq!(counter.admit(a, start + HOUR_MS), Ok(()));
    }

    #[test]
    fn zero_turns_a_limit_off() {
        let mut counter = Counter::new(MINUTE_MS, 0);
        let a: IpAddr = "192.0.2.1".parse().unwrap();
        for _ in 0..1_000 {
            assert_eq!(counter.admit(a, 0), Ok(()));
        }
    }

    #[test]
    fn an_access_key_raises_the_hello_limit() {
        let a: IpAddr = "192.0.2.1".parse().unwrap();
        let admitted = |mut limits: Limits| {
            (0..200)
                .filter(|_| limits.hellos.admit(a, 0).is_ok())
                .count()
        };
        assert_eq!(admitted(Limits::new(12, false)), 12);
        assert_eq!(admitted(Limits::new(12, true)), 120);
    }
}
