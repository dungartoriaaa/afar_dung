//! What travels on the data channel (docs/direct-link.md, "Frames"), the same
//! as `packages/protocol/src/direct.ts`: a sealed envelope as its own JSON
//! text, or a control frame with `t`. An envelope over one message's size goes
//! as parts that join in order, since the channel is ordered and reliable.

use std::borrow::Cow;

use serde::Deserialize;
use serde_json::value::RawValue;

/// The largest message Afar writes: 16 KiB passes every browser's SCTP stack.
pub(crate) const MESSAGE_BYTES: usize = 16 * 1024;
/// Envelope characters per part; JSON escaping of the few quotes stays inside the message.
const PART_CHARS: usize = 15_000;
/// A sealed envelope is at most 256 KiB (the relay's frame), so 18 parts; anything more is refused.
const MAX_PARTS: u32 = 64;
const MAX_JOINED: usize = 300 * 1024;

/// One whole frame read from the channel.
#[derive(Debug)]
pub(crate) enum Frame {
    Envelope(String),
    /// The receiver's handled sequence marks, kept as sent for the writers to read.
    Ack(Box<RawValue>),
    Heartbeat,
    Bye,
}

impl PartialEq for Frame {
    fn eq(&self, other: &Self) -> bool {
        match (self, other) {
            (Self::Envelope(a), Self::Envelope(b)) => a == b,
            (Self::Ack(a), Self::Ack(b)) => a.get() == b.get(),
            (Self::Heartbeat, Self::Heartbeat) | (Self::Bye, Self::Bye) => true,
            _ => false,
        }
    }
}

#[derive(Debug, PartialEq, Eq)]
pub(crate) struct Invalid;

#[derive(Deserialize)]
struct Probe<'a> {
    #[serde(borrow)]
    t: Option<Cow<'a, str>>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Control<'a> {
    #[serde(borrow)]
    t: Cow<'a, str>,
    id: Option<u32>,
    i: Option<u32>,
    n: Option<u32>,
    #[serde(borrow)]
    d: Option<Cow<'a, str>>,
    #[serde(borrow)]
    marks: Option<&'a RawValue>,
}

/// The messages that carry one envelope's JSON: itself when it fits, else parts.
pub(crate) fn split(json: &str, id: u32) -> Vec<String> {
    if json.len() <= MESSAGE_BYTES {
        return vec![json.to_owned()];
    }
    let mut pieces = Vec::new();
    let mut rest = json;
    while !rest.is_empty() {
        let mut end = rest.len().min(PART_CHARS);
        while !rest.is_char_boundary(end) {
            end -= 1;
        }
        pieces.push(&rest[..end]);
        rest = &rest[end..];
    }
    let n = pieces.len();
    pieces
        .into_iter()
        .enumerate()
        .map(|(i, d)| serde_json::json!({"t":"p","id":id,"i":i,"n":n,"d":d}).to_string())
        .collect()
}

pub(crate) const HEARTBEAT: &str = r#"{"t":"hb"}"#;
pub(crate) const BYE: &str = r#"{"t":"bye"}"#;

/// The control frame carrying the computer's handled marks to the phone.
pub(crate) fn ack(marks: &RawValue) -> String {
    format!(r#"{{"t":"ack","marks":{}}}"#, marks.get())
}

/// Marks are `[[block, seq], ...]`, at most 64 pairs of safe integers.
pub(crate) fn valid_marks(marks: &RawValue) -> bool {
    const MAX_SAFE: u64 = (1 << 53) - 1;
    serde_json::from_str::<Vec<(u64, u64)>>(marks.get()).is_ok_and(|pairs| {
        pairs.len() <= 64 && pairs.iter().all(|&(b, s)| b <= MAX_SAFE && s <= MAX_SAFE)
    })
}

/// Joins parts back into envelopes, one at a time, in channel order.
#[derive(Default)]
pub(crate) struct Joiner {
    open: Option<(u32, u32, String)>,
    next: u32,
}

impl Joiner {
    pub(crate) fn push(&mut self, text: &str) -> Result<Option<Frame>, Invalid> {
        let probe: Probe = serde_json::from_str(text).map_err(|_| Invalid)?;
        if probe.t.is_none() {
            // A whole envelope may not interrupt a part sequence.
            if self.open.is_some() {
                return Err(Invalid);
            }
            return Ok(Some(Frame::Envelope(text.to_owned())));
        }
        let control: Control = serde_json::from_str(text).map_err(|_| Invalid)?;
        match (control.t.as_ref(), &control) {
            (
                "hb",
                Control {
                    id: None,
                    i: None,
                    n: None,
                    d: None,
                    marks: None,
                    ..
                },
            ) => Ok(Some(Frame::Heartbeat)),
            (
                "bye",
                Control {
                    id: None,
                    i: None,
                    n: None,
                    d: None,
                    marks: None,
                    ..
                },
            ) => Ok(Some(Frame::Bye)),
            (
                "ack",
                Control {
                    id: None,
                    i: None,
                    n: None,
                    d: None,
                    marks: Some(marks),
                    ..
                },
            ) => {
                if !valid_marks(marks) {
                    return Err(Invalid);
                }
                Ok(Some(Frame::Ack((*marks).to_owned())))
            }
            (
                "p",
                Control {
                    id: Some(id),
                    i: Some(i),
                    n: Some(n),
                    d: Some(d),
                    marks: None,
                    ..
                },
            ) => self.part(*id, *i, *n, d),
            _ => Err(Invalid),
        }
    }

    fn part(&mut self, id: u32, i: u32, n: u32, d: &str) -> Result<Option<Frame>, Invalid> {
        if !(2..=MAX_PARTS).contains(&n) || i != self.next {
            return Err(Invalid);
        }
        match &mut self.open {
            None if i == 0 => self.open = Some((id, n, d.to_owned())),
            Some((open_id, open_n, joined)) if *open_id == id && *open_n == n && i > 0 => {
                if joined.len() + d.len() > MAX_JOINED {
                    return Err(Invalid);
                }
                joined.push_str(d);
            }
            _ => return Err(Invalid),
        }
        self.next = i + 1;
        if self.next < n {
            return Ok(None);
        }
        let (_, _, joined) = self.open.take().ok_or(Invalid)?;
        self.next = 0;
        Ok(Some(Frame::Envelope(joined)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn envelope(len: usize) -> String {
        format!(
            r#"{{"v":1,"room":"r","from":"computer","to":"p","seq":1,"iv":"i","ct":"{}"}}"#,
            "A".repeat(len)
        )
    }

    #[test]
    fn a_small_envelope_goes_whole_and_a_large_one_in_parts_that_join() {
        let small = envelope(100);
        assert_eq!(split(&small, 1), vec![small.clone()]);
        let large = envelope(200 * 1024);
        let parts = split(&large, 7);
        assert_eq!(parts.len(), large.len().div_ceil(PART_CHARS));
        assert!(
            parts.iter().all(|p| p.len() <= MESSAGE_BYTES),
            "every part fits one message"
        );
        let mut joiner = Joiner::default();
        let (last, rest) = parts.split_last().unwrap();
        for part in rest {
            assert_eq!(joiner.push(part), Ok(None));
        }
        assert_eq!(joiner.push(last), Ok(Some(Frame::Envelope(large))));
        // The joiner is ready for the next envelope.
        assert_eq!(joiner.push(&small), Ok(Some(Frame::Envelope(small))));
    }

    #[test]
    fn parts_out_of_order_or_interleaved_are_refused() {
        let parts = split(&envelope(40_000), 3);
        assert!(parts.len() >= 3);
        assert_eq!(Joiner::default().push(&parts[1]), Err(Invalid));
        let mut joiner = Joiner::default();
        joiner.push(&parts[0]).unwrap();
        assert_eq!(joiner.push(&envelope(10)), Err(Invalid));
        let mut joiner = Joiner::default();
        joiner.push(&parts[0]).unwrap();
        let other = split(&envelope(40_000), 4);
        assert_eq!(joiner.push(&other[1]), Err(Invalid));
    }

    #[test]
    fn control_frames_parse_and_strangers_are_refused() {
        let mut joiner = Joiner::default();
        assert_eq!(joiner.push(HEARTBEAT), Ok(Some(Frame::Heartbeat)));
        assert_eq!(joiner.push(BYE), Ok(Some(Frame::Bye)));
        let Ok(Some(Frame::Ack(marks))) =
            joiner.push(r#"{"t":"ack","marks":[[3,3145730],[4,4194304]]}"#)
        else {
            panic!("ack")
        };
        assert_eq!(marks.get(), "[[3,3145730],[4,4194304]]");
        assert_eq!(
            ack(&marks),
            r#"{"t":"ack","marks":[[3,3145730],[4,4194304]]}"#
        );
        for bad in [
            r#"{"t":"ack","marks":[[1,-2]]}"#,
            r#"{"t":"ack","marks":"x"}"#,
            r#"{"t":"hb","extra":1}"#,
            r#"{"t":"nope"}"#,
            r#"{"t":"p","id":1,"i":0,"n":1,"d":"x"}"#,
            "not json",
        ] {
            assert_eq!(Joiner::default().push(bad), Err(Invalid), "{bad}");
        }
    }
}
