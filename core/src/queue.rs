use std::{
    borrow::Cow,
    collections::{BTreeSet, VecDeque},
};

use bytes::Bytes;
use serde::Deserialize;
use serde_json::value::RawValue;

use crate::config::valid_id;

pub(crate) const MAX_FRAMES: usize = 2_000;
pub(crate) const MAX_BYTES: usize = 20 * 1024 * 1024;
pub(crate) const MAX_FRAME: usize = 256 * 1024;
pub(crate) const MAX_SEQ: u64 = (1 << 53) - 1;

pub(crate) struct Frame {
    raw: Bytes,
    seq: u64,
    delta_row: Option<Box<str>>,
}

fn decision_marker<'de, D: serde::Deserializer<'de>>(input: D) -> Result<bool, D::Error> {
    match Cow::<str>::deserialize(input)?.as_ref() {
        "d" => Ok(true),
        _ => Err(serde::de::Error::custom("invalid decision marker")),
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Envelope<'a> {
    v: u8,
    #[serde(borrow)]
    room: Cow<'a, str>,
    #[serde(borrow)]
    pub(crate) from: Cow<'a, str>,
    #[serde(borrow)]
    pub(crate) to: Cow<'a, str>,
    seq: u64,
    #[serde(default, rename = "k", deserialize_with = "decision_marker")]
    decision: bool,
    #[serde(borrow)]
    iv: Cow<'a, str>,
    #[serde(borrow)]
    ct: Cow<'a, str>,
}

impl Envelope<'_> {
    pub(crate) fn valid_for(&self, room: &str) -> bool {
        self.v == 1
            && self.room == room
            && self.from != self.to
            && valid_id(&self.from)
            && valid_id(&self.to)
            && self.seq <= MAX_SEQ
            && !self.iv.is_empty()
            && !self.ct.is_empty()
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Delta<'a> {
    #[serde(borrow)]
    envelope: &'a RawValue,
    delta_row: &'a str,
}

fn parse_frame(raw: &RawValue, room: &str, single: Option<&Bytes>) -> Result<Frame, ()> {
    let mut data = raw.get();
    // Only the encrypting mod knows which rows can be rebuilt. Its hint is local.
    let mut delta_row = None;
    let envelope = match serde_json::from_str::<Envelope>(data) {
        Ok(envelope) => envelope,
        Err(_) => {
            let delta: Delta = serde_json::from_str(data).map_err(|_| ())?;
            if !valid_id(delta.delta_row) {
                return Err(());
            }
            delta_row = Some(Box::from(delta.delta_row));
            data = delta.envelope.get();
            serde_json::from_str(data).map_err(|_| ())?
        }
    };
    if data.len() > MAX_FRAME || !envelope.valid_for(room) || envelope.from != "computer" {
        return Err(());
    }
    if envelope.decision && delta_row.is_some() {
        return Err(());
    }
    // Reuse a whole HTTP body. Copy individual batch entries so a surviving
    // item cannot pin the rest of its batch after other entries are drained.
    Ok(Frame {
        raw: single
            .filter(|b| b.len() == data.len())
            .cloned()
            .unwrap_or_else(|| Bytes::copy_from_slice(data.as_bytes())),
        seq: envelope.seq,
        delta_row,
    })
}

pub(crate) fn parse_batch(body: &Bytes, room: &str) -> Result<Vec<Frame>, ()> {
    let raw: &RawValue = serde_json::from_slice(body).map_err(|_| ())?;
    if !raw.get().starts_with('[') {
        return Ok(vec![parse_frame(raw, room, Some(body))?]);
    }
    struct Batch<'a>(&'a str);
    impl<'de> serde::de::Visitor<'de> for Batch<'_> {
        type Value = Vec<Frame>;
        fn expecting(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
            f.write_str("a batch of envelopes")
        }
        fn visit_seq<A: serde::de::SeqAccess<'de>>(
            self,
            mut seq: A,
        ) -> Result<Vec<Frame>, A::Error> {
            use serde::de::Error;
            let mut frames = Vec::new();
            while let Some(raw) = seq.next_element::<&RawValue>()? {
                if frames.len() == MAX_FRAMES {
                    return Err(A::Error::custom("batch too large"));
                }
                frames.push(
                    parse_frame(raw, self.0, None)
                        .map_err(|_| A::Error::custom("invalid envelope"))?,
                );
            }
            if frames.is_empty() {
                return Err(A::Error::custom("empty batch"));
            }
            Ok(frames)
        }
    }
    serde::Deserializer::deserialize_seq(
        &mut serde_json::Deserializer::from_str(raw.get()),
        Batch(room),
    )
    .map_err(|_| ())
}

#[derive(Default)]
pub(crate) struct Queue {
    items: VecDeque<Frame>,
    bytes: usize,
    // The prefix written (or being written) on this connection still needs receipts.
    in_flight: usize,
}

impl Queue {
    pub(crate) fn len(&self) -> usize {
        self.items.len()
    }

    pub(crate) fn push(&mut self, frames: Vec<Frame>) -> Result<BTreeSet<Box<str>>, ()> {
        let mut count = self.len() + frames.len();
        let mut size = self.bytes + frames.iter().map(|f| f.raw.len()).sum::<usize>();
        let mut gaps = BTreeSet::new();
        if count > MAX_FRAMES || size > MAX_BYTES {
            let mut drop_count = 0;
            for frame in self.items.iter().chain(&frames) {
                if frame.delta_row.is_some() {
                    count -= 1;
                    size -= frame.raw.len();
                    drop_count += 1;
                    if count <= MAX_FRAMES && size <= MAX_BYTES {
                        break;
                    }
                }
            }
            if count > MAX_FRAMES || size > MAX_BYTES {
                return Err(());
            }
            self.items.extend(frames);
            self.items.retain_mut(|frame| {
                if drop_count == 0 {
                    return true;
                }
                if let Some(row) = frame.delta_row.take() {
                    gaps.insert(row);
                    drop_count -= 1;
                    false
                } else {
                    true
                }
            });
        } else {
            self.items.extend(frames);
        }
        self.bytes = size;
        Ok(gaps)
    }

    pub(crate) fn next_send(&mut self) -> Option<Bytes> {
        let item = self.items.get_mut(self.in_flight)?;
        // Once attempted, even a recoverable delta must survive until receipt, including offline.
        item.delta_row = None;
        self.in_flight += 1;
        Some(item.raw.clone())
    }

    pub(crate) fn stored(&mut self, seq: u64) -> bool {
        let Some(index) = self
            .items
            .iter()
            .take(self.in_flight)
            .position(|f| f.seq == seq)
        else {
            return false;
        };
        self.remove_sent(index);
        true
    }

    fn remove_sent(&mut self, index: usize) {
        self.bytes -= self.items.remove(index).expect("in-flight frame").raw.len();
        self.in_flight -= 1;
    }

    pub(crate) fn rejected_head(&mut self) {
        if self.in_flight > 0 {
            self.remove_sent(0);
        }
    }

    pub(crate) fn reconnect(&mut self) {
        self.in_flight = 0;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn preserves_single_and_batched_wire_bytes() {
        let raw = r#"{ "ct":"\u0051", "seq":1, "v":1, "to":"phone", "room":"r", "from":"computer", "iv":"AQ" }"#;
        let body = Bytes::from_static(raw.as_bytes());
        let frames = parse_batch(&body, "r").unwrap();
        assert_eq!(frames[0].raw.as_ptr(), body.as_ptr());
        let batch = Bytes::from(format!(r#"[{raw},{{"envelope":{raw},"deltaRow":"row"}}]"#));
        let frames = parse_batch(&batch, "r").unwrap();
        assert!(frames.iter().all(|f| f.raw.as_ref() == raw.as_bytes()));
        assert_eq!(frames[1].delta_row.as_deref(), Some("row"));
    }
    fn frame(size: usize, row: Option<&str>) -> Frame {
        Frame {
            raw: Bytes::from(vec![0; size]),
            seq: 0,
            delta_row: row.map(Into::into),
        }
    }
    #[test]
    fn accepts_only_the_decision_string_as_a_class_marker() {
        let mut envelope = serde_json::json!({"v":1,"room":"r","from":"computer","to":"p","seq":1,"iv":"i","ct":"c"});
        for (marker, valid) in [
            (serde_json::json!("d"), true),
            (serde_json::json!(null), false),
            (serde_json::json!({"d":null}), false),
            (serde_json::json!("ordinary"), false),
        ] {
            envelope["k"] = marker;
            assert_eq!(
                parse_batch(&Bytes::from(envelope.to_string()), "r").is_ok(),
                valid
            );
        }
    }
    #[test]
    fn count_cap_protects_reserved_head_and_atomic_batches() {
        let mut q = Queue::default();
        q.push(vec![frame(1, Some("first")), frame(1, Some("second"))])
            .unwrap();
        q.next_send().unwrap();
        q.push((2..MAX_FRAMES).map(|_| frame(1, None)).collect())
            .unwrap();
        assert!(q.push(vec![frame(1, None), frame(1, None)]).is_err());
        assert_eq!(q.len(), MAX_FRAMES);
        assert_eq!(
            q.push(vec![frame(1, None)])
                .unwrap()
                .first()
                .unwrap()
                .as_ref(),
            "second"
        );
        assert!(q.stored(0));
        assert_eq!(q.len(), MAX_FRAMES - 1);
    }
    #[test]
    fn byte_cap_drops_oldest_delta_and_rejects_unrecoverable_overflow() {
        let mut q = Queue::default();
        q.push(vec![frame(10, Some("older")), frame(10, Some("newer"))])
            .unwrap();
        q.push(vec![frame(MAX_BYTES - 20, None)]).unwrap();
        assert_eq!(
            q.push(vec![frame(1, None)])
                .unwrap()
                .first()
                .unwrap()
                .as_ref(),
            "older"
        );
        assert!(q.push(vec![frame(20, None)]).is_err());
        assert_eq!(q.bytes, MAX_BYTES - 9);
    }
}
