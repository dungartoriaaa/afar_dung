//! One phone's direct link: a str0m `Rtc` (data channel only) answering the
//! phone's offer, and the link's life around it. It opens when the phone's
//! channel `afar` opens, and closes on a `bye`, a channel close, 8 s without a
//! frame (the phone sends one at least every 2 s), 20 s without opening, or a
//! write that cannot be buffered. Closed is final: a new offer makes a new peer.

use std::{
    collections::VecDeque,
    net::SocketAddr,
    time::{Duration, Instant},
};

use serde_json::value::RawValue;
use str0m::{
    Candidate, Event, Input, Output, Rtc,
    change::SdpOffer,
    channel::ChannelId,
    net::{Protocol, Receive, Transmit},
};

use super::frames::{self, Frame, Joiner};

pub(crate) const CONNECT_TIMEOUT: Duration = Duration::from_secs(20);
pub(crate) const HEARTBEAT: Duration = Duration::from_secs(2);
/// Not heard from this long (a heartbeat missed; the phone's beats, checked
/// each second, come up to 3 s apart): the link is quiet, and the mod reads
/// the relay at its fast pace again, where an ICE restart's offer comes.
pub(crate) const QUIET: Duration = Duration::from_secs(4);
/// Not heard from this long: the link is gone. Longer than the phone's own 8 s,
/// so a restart offer that came through the relay still finds the link here.
pub(crate) const SILENCE: Duration = Duration::from_secs(15);
/// The channel's label, the one the phone opens.
pub(crate) const LABEL: &str = "afar";
/// Bytes SCTP may hold unacknowledged: at 30 ms that is about 30 MB/s.
const SCTP_BUFFER: usize = 1024 * 1024;
/// Bytes waiting for room in SCTP before the link counts as stuck and closes.
const PENDING_CAP: usize = 8 * 1024 * 1024;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum State {
    Connecting,
    Open,
    Closed,
}

/// What a peer tells the computer: opened (or heard again after going
/// quiet), quiet, closed and why, or an envelope.
#[derive(Debug, PartialEq, Eq)]
pub(crate) enum Note {
    Open,
    Quiet,
    Closed(&'static str),
    Envelope(String),
}

pub(crate) struct Peer {
    pub(crate) link: String,
    rtc: Rtc,
    channel: Option<ChannelId>,
    state: State,
    started: Instant,
    heard: Instant,
    quiet: bool,
    wrote: Instant,
    rtc_deadline: Instant,
    pending: VecDeque<Vec<u8>>,
    pending_bytes: usize,
    joiner: Joiner,
    next_part: u32,
    /// The phone's latest handled marks, as it sent them.
    pub(crate) ack: Option<Box<RawValue>>,
    notes: Vec<Note>,
}

/// Packets a mutation produced, to send from the socket each names.
pub(crate) type Transmits = Vec<Transmit>;

impl Peer {
    /// Answers a phone's offer with the local candidates; the answer goes back
    /// inside the end-to-end channel, so its DTLS fingerprint cannot be swapped.
    pub(crate) fn answer(
        link: String,
        offer: SdpOffer,
        candidates: &[Candidate],
        now: Instant,
        tx: &mut Transmits,
    ) -> Result<(Self, String), &'static str> {
        let mut rtc = Rtc::builder()
            .set_sctp_max_buffered_amount(SCTP_BUFFER)
            .build(now);
        for candidate in candidates {
            rtc.add_local_candidate(candidate.clone());
        }
        let answer = rtc
            .sdp_api()
            .accept_offer(offer)
            .map_err(|_| "offer refused")?;
        let mut peer = Self {
            link,
            rtc,
            channel: None,
            state: State::Connecting,
            started: now,
            heard: now,
            quiet: false,
            wrote: now,
            rtc_deadline: now,
            pending: VecDeque::new(),
            pending_bytes: 0,
            joiner: Joiner::default(),
            next_part: 0,
            ack: None,
            notes: Vec::new(),
        };
        peer.drain(now, tx);
        Ok((peer, answer.to_sdp_string()))
    }

    /// The phone's offer again on the same link: an ICE restart after it moved
    /// networks. The channel and what it holds stay.
    pub(crate) fn restart(
        &mut self,
        offer: SdpOffer,
        now: Instant,
        tx: &mut Transmits,
    ) -> Result<String, &'static str> {
        if self.state == State::Closed {
            return Err("link closed");
        }
        // The phone is alive: its restart offer counts as hearing from it.
        self.heard = now;
        let answer = self
            .rtc
            .sdp_api()
            .accept_offer(offer)
            .map_err(|_| "offer refused");
        self.drain(now, tx);
        Ok(answer?.to_sdp_string())
    }

    /// A candidate the phone found after its offer (trickle ICE).
    pub(crate) fn add_remote(
        &mut self,
        candidate: &str,
        now: Instant,
        tx: &mut Transmits,
    ) -> Result<(), &'static str> {
        let line = candidate.strip_prefix("a=").unwrap_or(candidate);
        let candidate = Candidate::from_sdp_string(line).map_err(|_| "invalid candidate")?;
        if self.state != State::Closed {
            self.rtc.add_remote_candidate(candidate);
            self.drain(now, tx);
        }
        Ok(())
    }

    pub(crate) fn state(&self) -> State {
        self.state
    }

    /// Whether a datagram from `source` to `destination` is this peer's.
    pub(crate) fn accepts(
        &self,
        source: SocketAddr,
        destination: SocketAddr,
        packet: &[u8],
    ) -> bool {
        self.state != State::Closed
            && Receive::new(Protocol::Udp, source, destination, packet)
                .is_ok_and(|r| self.rtc.accepts(&Input::Receive(Instant::now(), r)))
    }

    pub(crate) fn receive(
        &mut self,
        source: SocketAddr,
        destination: SocketAddr,
        packet: &[u8],
        now: Instant,
        tx: &mut Transmits,
    ) {
        let Ok(receive) = Receive::new(Protocol::Udp, source, destination, packet) else {
            return;
        };
        if self.rtc.handle_input(Input::Receive(now, receive)).is_err() {
            self.close("rtc error", now, tx);
            return;
        }
        self.drain(now, tx);
    }

    /// When this peer next needs `tick`.
    pub(crate) fn deadline(&self) -> Instant {
        match self.state {
            State::Closed => self.rtc_deadline,
            State::Connecting => self.rtc_deadline.min(self.started + CONNECT_TIMEOUT),
            State::Open => self
                .rtc_deadline
                .min(self.wrote + HEARTBEAT)
                .min(self.heard + if self.quiet { SILENCE } else { QUIET }),
        }
    }

    pub(crate) fn tick(&mut self, now: Instant, tx: &mut Transmits) {
        let late = match self.state {
            State::Connecting => now >= self.started + CONNECT_TIMEOUT,
            State::Open => now >= self.heard + SILENCE,
            State::Closed => false,
        };
        if late {
            let reason = if self.state == State::Open {
                "silent"
            } else {
                "timeout"
            };
            return self.close(reason, now, tx);
        }
        if self.state == State::Open && !self.quiet && now >= self.heard + QUIET {
            self.quiet = true;
            self.notes.push(Note::Quiet);
        }
        let beat = self.state == State::Open && now >= self.wrote + HEARTBEAT;
        if beat && !self.write(frames::HEARTBEAT.as_bytes().to_vec(), now) {
            return self.close("congested", now, tx);
        }
        if self.rtc.handle_input(Input::Timeout(now)).is_err() {
            return self.close("rtc error", now, tx);
        }
        self.drain(now, tx);
    }

    /// Writes envelopes in order. False when the link is not open, or was
    /// closed because it cannot keep up: the writer then sends them by the relay.
    pub(crate) fn send(&mut self, envelopes: &[&str], now: Instant, tx: &mut Transmits) -> bool {
        if self.state != State::Open {
            return false;
        }
        for envelope in envelopes {
            self.next_part = self.next_part.wrapping_add(1);
            for piece in frames::split(envelope, self.next_part) {
                if !self.write(piece.into_bytes(), now) {
                    self.close("congested", now, tx);
                    return false;
                }
            }
        }
        self.drain(now, tx);
        true
    }

    /// Passes the computer's handled marks to the phone.
    pub(crate) fn acknowledge(
        &mut self,
        marks: &RawValue,
        now: Instant,
        tx: &mut Transmits,
    ) -> bool {
        if self.state != State::Open {
            return false;
        }
        if !self.write(frames::ack(marks).into_bytes(), now) {
            self.close("congested", now, tx);
            return false;
        }
        self.drain(now, tx);
        true
    }

    /// Ends the link: a `bye` if the channel is up, then the DTLS and SCTP close.
    pub(crate) fn close(&mut self, reason: &'static str, now: Instant, tx: &mut Transmits) {
        if self.state == State::Closed {
            return;
        }
        if self.state == State::Open {
            self.pending.clear();
            self.pending_bytes = 0;
            let _ = self.write(frames::BYE.as_bytes().to_vec(), now);
        }
        self.state = State::Closed;
        self.notes.push(Note::Closed(reason));
        let _ = self.rtc.close();
        self.drain(now, tx);
    }

    /// What happened since the last call, in order.
    pub(crate) fn take_notes(&mut self) -> Vec<Note> {
        std::mem::take(&mut self.notes)
    }

    /// Queues one message behind earlier ones and writes what SCTP can take.
    fn write(&mut self, message: Vec<u8>, now: Instant) -> bool {
        if self.pending_bytes + message.len() > PENDING_CAP {
            return false;
        }
        self.pending_bytes += message.len();
        self.pending.push_back(message);
        self.wrote = now;
        self.flush()
    }

    /// Writes waiting messages while SCTP has room; false only on a broken channel.
    fn flush(&mut self) -> bool {
        let Some(id) = self.channel else { return true };
        let Some(mut channel) = self.rtc.channel(id) else {
            return false;
        };
        while let Some(message) = self.pending.front() {
            match channel.write(false, message) {
                Ok(true) => {
                    self.pending_bytes -= message.len();
                    self.pending.pop_front();
                }
                Ok(false) => break,
                Err(_) => return false,
            }
        }
        true
    }

    /// Runs the engine until it only waits for time, handling what it says.
    fn drain(&mut self, now: Instant, tx: &mut Transmits) {
        loop {
            let output = match self.rtc.poll_output() {
                Ok(output) => output,
                Err(_) => {
                    if self.state != State::Closed {
                        self.state = State::Closed;
                        self.notes.push(Note::Closed("rtc error"));
                    }
                    self.rtc.disconnect();
                    return;
                }
            };
            match output {
                Output::Timeout(at) => {
                    self.rtc_deadline = at;
                    if self.state == State::Closed && !self.rtc.is_alive() {
                        self.rtc_deadline = now + Duration::from_secs(3600);
                    }
                    return;
                }
                Output::Transmit(packet) => tx.push(packet),
                Output::Event(event) => self.event(event, now),
            }
        }
    }

    fn event(&mut self, event: Event, now: Instant) {
        match event {
            Event::ChannelOpen(id, label) if label == LABEL && self.state == State::Connecting => {
                self.channel = Some(id);
                self.state = State::Open;
                self.heard = now;
                self.notes.push(Note::Open);
                if let Some(mut channel) = self.rtc.channel(id) {
                    channel.set_buffered_amount_low_threshold(SCTP_BUFFER / 2);
                }
                if !self.flush() {
                    self.fail("congested");
                }
            }
            Event::ChannelData(data)
                if Some(data.id) == self.channel && self.state == State::Open =>
            {
                self.heard = now;
                if self.quiet {
                    self.quiet = false;
                    self.notes.push(Note::Open);
                }
                let frame = if data.binary {
                    Err(frames::Invalid)
                } else {
                    std::str::from_utf8(&data.data)
                        .map_err(|_| frames::Invalid)
                        .and_then(|text| self.joiner.push(text))
                };
                match frame {
                    Ok(Some(Frame::Envelope(json))) => self.notes.push(Note::Envelope(json)),
                    Ok(Some(Frame::Ack(marks))) => self.ack = Some(marks),
                    Ok(Some(Frame::Bye)) => self.fail("bye"),
                    Ok(Some(Frame::Heartbeat) | None) => {}
                    Err(_) => self.fail("invalid frame"),
                }
            }
            Event::ChannelClose(id) if Some(id) == self.channel => self.fail("channel closed"),
            Event::ChannelBufferedAmountLow(id) if Some(id) == self.channel && !self.flush() => {
                self.fail("congested")
            }
            _ => {}
        }
    }

    /// Closes from inside the drain loop, which goes on draining the close.
    fn fail(&mut self, reason: &'static str) {
        if self.state == State::Closed {
            return;
        }
        self.state = State::Closed;
        self.pending.clear();
        self.pending_bytes = 0;
        self.notes.push(Note::Closed(reason));
        let _ = self.rtc.close();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use str0m::channel::ChannelData;

    const PHONE: &str = "10.0.0.2:5000";
    const COMPUTER: &str = "10.0.0.1:6000";

    /// A phone made of a second str0m instance, wired to the peer in memory.
    struct Phone {
        rtc: Rtc,
        channel: ChannelId,
        received: Vec<String>,
        open: bool,
    }

    impl Phone {
        fn offer(now: Instant) -> (Self, String, str0m::change::SdpPendingOffer) {
            let mut rtc = Rtc::builder().build(now);
            rtc.add_local_candidate(Candidate::host(PHONE.parse().unwrap(), "udp").unwrap());
            let mut change = rtc.sdp_api();
            let channel = change.add_channel(LABEL.into());
            let (offer, pending) = change.apply().unwrap();
            let phone = Self {
                rtc,
                channel,
                received: Vec::new(),
                open: false,
            };
            (phone, offer.to_sdp_string(), pending)
        }

        fn write(&mut self, text: &str) {
            let mut channel = self.rtc.channel(self.channel).expect("phone channel");
            assert!(channel.write(false, text.as_bytes()).unwrap());
        }
    }

    /// Delivers packets both ways and moves time on until neither side has more to say.
    /// Each packet in is one mutation, drained before the next, as str0m requires.
    fn pump(
        phone: &mut Phone,
        peer: &mut Peer,
        tx: &mut Transmits,
        now: &mut Instant,
        steps: usize,
    ) {
        for _ in 0..steps {
            *now += Duration::from_millis(5);
            for packet in std::mem::take(tx) {
                let receive = Receive::new(
                    Protocol::Udp,
                    packet.source,
                    packet.destination,
                    &packet.contents,
                )
                .unwrap();
                phone
                    .rtc
                    .handle_input(Input::Receive(*now, receive))
                    .unwrap();
                drain_phone(phone, peer, tx, *now);
            }
            phone.rtc.handle_input(Input::Timeout(*now)).unwrap();
            drain_phone(phone, peer, tx, *now);
            if peer.deadline() <= *now {
                peer.tick(*now, tx);
            }
        }
    }

    fn drain_phone(phone: &mut Phone, peer: &mut Peer, tx: &mut Transmits, now: Instant) {
        loop {
            match phone.rtc.poll_output().unwrap() {
                Output::Timeout(_) => break,
                Output::Transmit(packet) => {
                    peer.receive(packet.source, packet.destination, &packet.contents, now, tx)
                }
                Output::Event(Event::ChannelOpen(..)) => phone.open = true,
                Output::Event(Event::ChannelData(ChannelData { data, .. })) => {
                    phone.received.push(String::from_utf8(data).unwrap())
                }
                Output::Event(_) => {}
            }
        }
    }

    fn connected() -> (Phone, Peer, Transmits, Instant) {
        let mut now = Instant::now();
        let (mut phone, offer, pending) = Phone::offer(now);
        let mut tx = Transmits::new();
        let local = [Candidate::host(COMPUTER.parse().unwrap(), "udp").unwrap()];
        let (mut peer, answer) =
            Peer::answer("link-1".into(), parse(&offer), &local, now, &mut tx).unwrap();
        assert!(
            answer.contains("a=fingerprint:"),
            "the answer carries the DTLS fingerprint"
        );
        let answer = str0m::change::SdpAnswer::from_sdp_string(&answer).unwrap();
        phone.rtc.sdp_api().accept_answer(pending, answer).unwrap();
        pump(&mut phone, &mut peer, &mut tx, &mut now, 400);
        assert!(phone.open, "the phone's channel opened");
        assert_eq!(peer.state(), State::Open);
        assert_eq!(peer.take_notes(), vec![Note::Open]);
        (phone, peer, tx, now)
    }

    fn parse(offer: &str) -> SdpOffer {
        SdpOffer::from_sdp_string(offer).unwrap()
    }

    fn envelope(ct: &str) -> String {
        format!(r#"{{"v":1,"room":"r","from":"computer","to":"p","seq":1,"iv":"i","ct":"{ct}"}}"#)
    }

    #[test]
    fn opens_and_carries_envelopes_and_marks_both_ways() {
        let (mut phone, mut peer, mut tx, mut now) = connected();
        phone.write(&envelope("from-phone"));
        phone.write(r#"{"t":"ack","marks":[[2,2097155]]}"#);
        pump(&mut phone, &mut peer, &mut tx, &mut now, 40);
        assert_eq!(
            peer.take_notes(),
            vec![Note::Envelope(envelope("from-phone"))]
        );
        assert_eq!(
            peer.ack.as_deref().map(RawValue::get),
            Some("[[2,2097155]]")
        );

        // A large envelope leaves in parts the phone joins back, a small one whole.
        let large = envelope(&"B".repeat(100_000));
        assert!(peer.send(&[large.as_str(), &envelope("small")], now, &mut tx));
        let marks: Box<RawValue> = serde_json::from_str("[[5,5242881]]").unwrap();
        assert!(peer.acknowledge(&marks, now, &mut tx));
        pump(&mut phone, &mut peer, &mut tx, &mut now, 80);
        let mut joiner = Joiner::default();
        let frames: Vec<Frame> = (phone.received.iter())
            .filter_map(|m| joiner.push(m).unwrap())
            .filter(|f| *f != Frame::Heartbeat)
            .collect();
        assert_eq!(frames[0], Frame::Envelope(large));
        assert_eq!(frames[1], Frame::Envelope(envelope("small")));
        assert!(matches!(&frames[2], Frame::Ack(m) if m.get() == "[[5,5242881]]"));
    }

    #[test]
    fn beats_every_two_seconds_goes_quiet_and_closes_when_the_phone_stays_silent() {
        let (mut phone, mut peer, mut tx, mut now) = connected();
        // A phone beating up to 3.5 s apart (its 2 s beat is checked each second) is not quiet.
        for _ in 0..4 {
            phone.write(frames::HEARTBEAT);
            pump(&mut phone, &mut peer, &mut tx, &mut now, 700);
        }
        assert!(peer.take_notes().is_empty(), "quiet between beats");
        phone.write(frames::HEARTBEAT);
        pump(&mut phone, &mut peer, &mut tx, &mut now, 1);
        phone.received.clear();
        // Nothing from the phone for 4 s: the peer says the link is quiet, and keeps it.
        pump(&mut phone, &mut peer, &mut tx, &mut now, 820);
        assert_eq!(peer.take_notes(), vec![Note::Quiet]);
        // Heard again: open again.
        phone.write(frames::HEARTBEAT);
        pump(&mut phone, &mut peer, &mut tx, &mut now, 2);
        assert_eq!(peer.take_notes(), vec![Note::Open]);
        // Then nothing for 14 s: still kept (a restart offer may be on its way), beating all along.
        pump(&mut phone, &mut peer, &mut tx, &mut now, 2800);
        assert_eq!(peer.state(), State::Open);
        assert_eq!(peer.take_notes(), vec![Note::Quiet]);
        let beats = phone
            .received
            .iter()
            .filter(|m| m.as_str() == frames::HEARTBEAT)
            .count();
        assert!((8..=10).contains(&beats), "{beats} heartbeats in 18 s");
        pump(&mut phone, &mut peer, &mut tx, &mut now, 300);
        assert_eq!(peer.state(), State::Closed);
        assert_eq!(peer.take_notes(), vec![Note::Closed("silent")]);
        assert!(
            !peer.send(&[&envelope("late")], now, &mut tx),
            "a closed link takes nothing"
        );
    }

    #[test]
    fn a_bye_or_garbage_from_the_phone_closes_the_link() {
        let (mut phone, mut peer, mut tx, mut now) = connected();
        phone.write(frames::BYE);
        pump(&mut phone, &mut peer, &mut tx, &mut now, 20);
        assert_eq!(peer.take_notes(), vec![Note::Closed("bye")]);

        let (mut phone, mut peer, mut tx, mut now) = connected();
        phone.write("not a frame");
        pump(&mut phone, &mut peer, &mut tx, &mut now, 20);
        assert_eq!(peer.take_notes(), vec![Note::Closed("invalid frame")]);
    }

    #[test]
    fn an_offer_never_answered_times_out() {
        let mut now = Instant::now();
        let (_phone, offer, _pending) = Phone::offer(now);
        let mut tx = Transmits::new();
        let local = [Candidate::host(COMPUTER.parse().unwrap(), "udp").unwrap()];
        let (mut peer, _) =
            Peer::answer("link-2".into(), parse(&offer), &local, now, &mut tx).unwrap();
        now += CONNECT_TIMEOUT;
        peer.tick(now, &mut tx);
        assert_eq!(peer.take_notes(), vec![Note::Closed("timeout")]);
    }

    #[test]
    fn an_ice_restart_keeps_the_channel_and_what_it_carries() {
        let (mut phone, mut peer, mut tx, mut now) = connected();
        let mut change = phone.rtc.sdp_api();
        change.ice_restart(false);
        let (offer, pending) = change.apply().unwrap();
        let answer = peer.restart(offer, now, &mut tx).unwrap();
        phone
            .rtc
            .sdp_api()
            .accept_answer(
                pending,
                str0m::change::SdpAnswer::from_sdp_string(&answer).unwrap(),
            )
            .unwrap();
        pump(&mut phone, &mut peer, &mut tx, &mut now, 200);
        phone.write(&envelope("after-restart"));
        pump(&mut phone, &mut peer, &mut tx, &mut now, 40);
        assert_eq!(peer.state(), State::Open);
        assert_eq!(
            peer.take_notes(),
            vec![Note::Envelope(envelope("after-restart"))]
        );
    }
}
