//! When the dashboard helper ends, kept pure so the timing is testable.

use std::time::{Duration, Instant};

/// The mod beats every 5 s; four missed beats mean it is gone.
const LEASE: Duration = Duration::from_secs(20);
/// Nobody has used the page for this long.
const IDLE: Duration = Duration::from_secs(15 * 60);
/// The page pings every 20 s, so this much silence means its tab is gone.
const SILENCE: Duration = Duration::from_secs(90);
/// A reload says bye and loads again well within this.
const AFTER_BYE: Duration = Duration::from_secs(5);
/// The open link trades for a session only this long after the start.
pub(super) const LINK: Duration = Duration::from_secs(60);

pub(super) struct Liveness {
    started: Instant,
    heartbeat: Instant,
    person: Instant,
    /// The newest request from the opened page; None until the link is used.
    browser: Option<Instant>,
    bye: Option<Instant>,
}

impl Liveness {
    pub(super) fn new(now: Instant) -> Self {
        Self {
            started: now,
            heartbeat: now,
            person: now,
            browser: None,
            bye: None,
        }
    }

    pub(super) fn heartbeat(&mut self, now: Instant) {
        self.heartbeat = now;
    }

    pub(super) fn person(&mut self, at: Instant) {
        self.person = self.person.max(at);
    }

    pub(super) fn browser(&mut self, at: Instant) {
        self.browser = Some(self.browser.map_or(at, |b| b.max(at)));
    }

    /// Takes the time the bye arrived, so a reload that came in while its
    /// body was read still counts as newer.
    pub(super) fn bye(&mut self, at: Instant) {
        self.browser(at);
        self.bye = Some(at);
    }

    pub(super) fn due(&self, now: Instant) -> Option<&'static str> {
        let since = |at: Instant| now.saturating_duration_since(at);
        if since(self.heartbeat) >= LEASE {
            return Some("lease");
        }
        let newest = self.browser;
        // Nobody can open a page any more once the link has expired unused.
        if newest.is_none() && since(self.started) >= LINK {
            return Some("unused");
        }
        let left = self
            .bye
            .is_some_and(|bye| newest.is_none_or(|b| b <= bye) && since(bye) >= AFTER_BYE);
        if left || newest.is_some_and(|b| since(b) >= SILENCE) {
            return Some("closed");
        }
        (since(self.person) >= IDLE).then_some("idle")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn secs(s: u64) -> Duration {
        Duration::from_secs(s)
    }

    /// A liveness whose mod keeps beating up to `until`.
    fn beating(start: Instant, until: Duration) -> Liveness {
        let mut live = Liveness::new(start);
        live.heartbeat(start + until);
        live
    }

    #[test]
    fn lease_ends_without_heartbeats() {
        let t = Instant::now();
        let mut live = Liveness::new(t);
        assert_eq!(live.due(t + secs(19)), None);
        live.heartbeat(t + secs(15));
        assert_eq!(live.due(t + secs(34)), None);
        assert_eq!(live.due(t + secs(35)), Some("lease"));
    }

    #[test]
    fn an_unused_link_ends_the_helper_after_its_minute() {
        let t = Instant::now();
        let live = beating(t, secs(3600));
        assert_eq!(live.due(t + secs(59)), None);
        assert_eq!(live.due(t + secs(60)), Some("unused"));
        let mut opened = beating(t, secs(3600));
        opened.browser(t + secs(59));
        assert_eq!(opened.due(t + secs(61)), None);
    }

    #[test]
    fn idle_counts_from_start_and_person_activity() {
        let t = Instant::now();
        let mut live = beating(t, secs(3600));
        // The page keeps polling throughout.
        live.browser(t + secs(3600));
        assert_eq!(live.due(t + secs(899)), None);
        assert_eq!(live.due(t + secs(900)), Some("idle"));
        live.person(t + secs(600));
        assert_eq!(live.due(t + secs(1499)), None);
        assert_eq!(live.due(t + secs(1500)), Some("idle"));
    }

    #[test]
    fn closed_by_silence_only_after_the_exchange() {
        let t = Instant::now();
        let mut live = beating(t, secs(3600));
        assert_eq!(live.due(t + secs(59)), None, "no page yet");
        live.browser(t + secs(10));
        live.browser(t + secs(30));
        assert_eq!(live.due(t + secs(119)), None);
        assert_eq!(live.due(t + secs(120)), Some("closed"));
    }

    #[test]
    fn bye_then_reload_survives() {
        let t = Instant::now();
        let mut live = beating(t, secs(3600));
        live.browser(t + secs(1));
        live.bye(t + secs(10));
        live.browser(t + secs(10) + Duration::from_millis(300));
        assert_eq!(live.due(t + secs(20)), None);
    }

    #[test]
    fn reload_counted_before_its_bye_finished_still_survives() {
        let t = Instant::now();
        let mut live = beating(t, secs(3600));
        live.browser(t + secs(11));
        live.bye(t + secs(10));
        assert_eq!(live.due(t + secs(20)), None);
    }

    #[test]
    fn bye_then_silence_closes() {
        let t = Instant::now();
        let mut live = beating(t, secs(3600));
        live.browser(t + secs(1));
        live.bye(t + secs(10));
        assert_eq!(live.due(t + secs(14)), None);
        assert_eq!(live.due(t + secs(15)), Some("closed"));
    }
}
