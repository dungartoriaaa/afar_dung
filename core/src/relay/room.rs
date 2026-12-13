//! One room: its members, its mailbox and its pairing tickets, as
//! `relay/src/room.ts` and `mailbox.ts` keep them in a Durable Object. Every
//! method takes the time, so tests can move it. Each change to what is kept
//! on disk is recorded in `journal` for the store to append (store.rs).

use std::collections::{BTreeMap, HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use subtle::ConstantTimeEq;

use super::held::{HOLD_BYTES, Held, Item, Promise};
use super::store::RSEQ_BLOCK;
use super::wire::{
    Checked, FORBIDDEN, INVALID, NOT_FOUND, fail, id, integer, is_one, object, require,
};

pub(crate) const HOST: &str = "computer";
pub(crate) const DAY: u64 = 86_400_000;
/// Decisions (`k: "d"`) wait a week, anything else a day (mailbox.ts).
pub(crate) const DECISION_KEEP_MS: u64 = 7 * DAY;
const ITEM_CAP: usize = 2_000;
const BYTE_CAP: u64 = 20 * 1024 * 1024;
const PAGE: usize = 16;
/// The computer asks for 3 minutes for a QR and 10 for a pairing link (docs/server.md); the rest allows for its clock running fast.
const TICKET_MAX_MS: u64 = 720_000;
const OPEN_TICKETS: usize = 3;
const BATCH_MAX: usize = 2_000;

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Member {
    pub hash: [u8; 32],
    /// The last relay sequence given to this member's inbox.
    pub last: u64,
    /// The newest sequence lost to eviction and not yet acknowledged past.
    pub lost: u64,
    /// Marked on disk: it may have mail held only in memory (held.rs), so a
    /// relay that stops reports what it had not acknowledged as lost.
    pub live: bool,
    /// Numbers up to this are covered by a `last` on disk (memory only).
    pub reserved: u64,
}

/// A stored message or pairing hello, one queue row of the Worker.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub(crate) struct Row {
    pub arrival: u64,
    pub rseq: u64,
    pub recipient: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sender: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ticket: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub seq: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub iv: Option<String>,
    pub ct: String,
    pub expires: u64,
    pub bytes: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub k: Option<String>,
}

impl Row {
    /// Decisions and hellos go last when a mailbox overflows.
    fn is_kept(&self) -> bool {
        self.ticket.is_some() || self.k.is_some()
    }
}

/// One change to what is kept on disk; replaying them rebuilds the room.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub(crate) enum Op {
    /// A member as it is now (added, or its loss mark changed).
    #[serde(rename = "m")]
    Member {
        id: String,
        hash: String,
        last: u64,
        lost: u64,
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        live: bool,
    },
    /// A member removed, with every row to or from it.
    #[serde(rename = "x")]
    Unmember(String),
    /// A row stored; its recipient's `last` follows it.
    #[serde(rename = "q")]
    Put(Row),
    /// Rows removed, by arrival.
    #[serde(rename = "d")]
    Delete(Vec<u64>),
}

impl Op {
    /// Whether the change must be on the disk before the request answers. A
    /// delete lost to a power cut only brings back rows every cursor is past,
    /// which the next ACK or sweep deletes again; anything else could lose mail
    /// or bring back a revoked phone.
    pub fn must_sync(&self) -> bool {
        !matches!(self, Op::Delete(_))
    }
}

#[derive(Clone, Debug)]
struct Ticket {
    expires: u64,
    hello: bool,
    reply: Option<String>,
    consumed: bool,
}

/// An envelope as the Worker builds it, fields in its order (its size counts).
#[derive(Serialize)]
struct Envelope<'a> {
    v: u8,
    room: &'a str,
    from: &'a str,
    to: &'a str,
    seq: u64,
    iv: &'a str,
    ct: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    k: Option<&'a str>,
}

/// One message sent at once to a live member's sockets, as its frame's text.
pub(crate) struct Live {
    pub to: String,
    pub rseq: u64,
    pub text: String,
}

/// A receipt for the sender, and for a held message the promise it waits for.
pub(crate) struct Receipt {
    pub value: Value,
    pub held: Option<Promise>,
}

/// What a send did: receipts to answer with, whose stored inbox changed, and
/// what goes at once to live members. An ack says whether it let any held
/// message's receipt go.
pub(crate) enum Received {
    Ack(u64, bool),
    Stored {
        receipts: Vec<Receipt>,
        affected: HashSet<String>,
        live: Vec<Live>,
    },
}

/// A page of one inbox: eviction notices first, then up to 16 messages;
/// `more` when stored mail still follows it.
#[derive(Default)]
pub(crate) struct Page {
    pub notices: Vec<Value>,
    pub messages: Vec<Value>,
    pub more: bool,
}

impl Page {
    pub fn is_empty(&self) -> bool {
        self.notices.is_empty() && self.messages.is_empty()
    }

    pub fn to_json(&self) -> Value {
        json!({"notices": self.notices, "messages": self.messages})
    }

    /// Each frame with its relay sequence, in the order a socket sends them.
    pub fn frames(&self) -> impl Iterator<Item = &Value> {
        self.notices.iter().chain(&self.messages)
    }
}

pub(crate) struct Room {
    pub id: String,
    members: BTreeMap<String, Member>,
    queue: BTreeMap<u64, Row>,
    next_arrival: u64,
    count: usize,
    bytes: u64,
    tickets: HashMap<String, Ticket>,
    held: Held,
    pub journal: Vec<Op>,
}

/// A live frame as a socket sends it, the same JSON as `Room::message` gives.
#[derive(Serialize)]
struct Frame<'a> {
    rseq: u64,
    envelope: Envelope<'a>,
}

fn json_len(value: &impl Serialize) -> u64 {
    serde_json::to_vec(value).map_or(0, |v| v.len() as u64)
}

impl Room {
    /// An empty room loaded from disk; `apply` fills it.
    pub fn empty(id: String) -> Self {
        Self {
            id,
            members: BTreeMap::new(),
            queue: BTreeMap::new(),
            next_arrival: 1,
            count: 0,
            bytes: 0,
            tickets: HashMap::new(),
            held: Held::default(),
            journal: Vec::new(),
        }
    }

    /// A new room whose only member is the computer.
    pub fn create(id: String, computer: [u8; 32]) -> Self {
        let mut room = Self::empty(id);
        room.set_member(
            HOST,
            Member {
                hash: computer,
                last: 0,
                lost: 0,
                live: false,
                reserved: 0,
            },
        );
        room
    }

    pub fn members(&self) -> impl Iterator<Item = (&String, &Member)> {
        self.members.iter()
    }

    pub fn rows(&self) -> impl Iterator<Item = &Row> {
        self.queue.values()
    }

    pub fn next_arrival(&self) -> u64 {
        self.next_arrival
    }

    pub fn is_member(&self, who: &str) -> bool {
        self.members.contains_key(who)
    }

    fn set_member(&mut self, who: &str, member: Member) {
        self.journal.push(Op::Member {
            id: who.to_owned(),
            hash: super::wire::hex(&member.hash),
            last: member.last.max(member.reserved),
            lost: member.lost,
            live: member.live,
        });
        self.members.insert(who.to_owned(), member);
    }

    /// Rebuilds state from one recorded change, recording nothing.
    pub fn apply(&mut self, op: Op) {
        match op {
            Op::Member {
                id,
                hash,
                last,
                lost,
                live,
            } => {
                if let Some(hash) = super::wire::from_hex(&hash) {
                    // Never lower a count: a journal read over a newer snapshot,
                    // after a fold that failed half way, must not bring a number back.
                    let last = self.members.get(&id).map_or(last, |m| m.last.max(last));
                    let member = Member {
                        hash,
                        last,
                        lost,
                        live,
                        reserved: last,
                    };
                    self.members.insert(id, member);
                }
            }
            Op::Unmember(who) => self.drop_member(&who),
            Op::Put(row) => self.insert(row),
            Op::Delete(arrivals) => {
                for arrival in arrivals {
                    self.remove(arrival);
                }
            }
        }
    }

    /// Restores the arrival counter a snapshot kept.
    pub fn resume_arrivals(&mut self, next: u64) {
        self.next_arrival = self.next_arrival.max(next);
    }

    /// Moves every inbox's numbering `by` ahead, past any number given out in
    /// a journal tail the disk did not keep.
    pub fn skip_numbers(&mut self, by: u64) {
        for member in self.members.values_mut() {
            member.last = member.last.saturating_add(by);
            member.reserved = member.last;
        }
    }

    /// At start: a member still marked had mail only in memory when the relay
    /// stopped. Whatever it had not acknowledged is reported lost, and the
    /// phone asks for the present again, as after an eviction.
    pub fn report_unsaved(&mut self) {
        for member in self.members.values_mut() {
            if member.live {
                member.lost = member.lost.max(member.last);
                member.live = false;
            }
        }
    }

    /// Records every member as it is now, at start: the numbering skipped past
    /// must outlast the next crash too.
    pub fn record_members(&mut self) {
        let members: Vec<(String, Member)> = self
            .members
            .iter()
            .map(|(who, m)| (who.clone(), m.clone()))
            .collect();
        for (who, member) in members {
            self.set_member(&who, member);
        }
    }

    /// Takes over what the room this one replaces kept in memory only (its
    /// pairing tickets and held mail): a room read back from disk has none.
    pub fn keep_memory(&mut self, from: Room) {
        self.tickets = from.tickets;
        self.held = from.held;
    }

    fn insert(&mut self, row: Row) {
        if let Some(member) = self.members.get_mut(&row.recipient) {
            member.last = member.last.max(row.rseq);
        }
        self.next_arrival = self.next_arrival.max(row.arrival + 1);
        if let Some(old) = self.queue.insert(row.arrival, row.clone()) {
            self.count -= 1;
            self.bytes -= old.bytes;
        }
        self.count += 1;
        self.bytes += row.bytes;
    }

    fn remove(&mut self, arrival: u64) -> bool {
        let Some(row) = self.queue.remove(&arrival) else {
            return false;
        };
        self.count -= 1;
        self.bytes -= row.bytes;
        true
    }

    /// Removes rows matching `test` and records it; true when any went.
    fn delete_where(&mut self, test: impl Fn(&Row) -> bool) -> bool {
        let gone: Vec<u64> = self
            .queue
            .values()
            .filter(|r| test(r))
            .map(|r| r.arrival)
            .collect();
        for arrival in &gone {
            self.remove(*arrival);
        }
        let any = !gone.is_empty();
        if any {
            self.journal.push(Op::Delete(gone));
        }
        any
    }

    fn drop_member(&mut self, who: &str) {
        self.members.remove(who);
        let gone: Vec<u64> = self
            .queue
            .values()
            .filter(|r| r.recipient == who || r.sender.as_deref() == Some(who))
            .map(|r| r.arrival)
            .collect();
        for arrival in gone {
            self.remove(arrival);
        }
    }

    /// Compares two fixed-size digests even when the id is unknown.
    pub fn authorize(&self, who: &str, hash: &[u8; 32]) -> Checked<()> {
        let member = self.members.get(who);
        let stored = member.map_or([0; 32], |m| m.hash);
        let matches = bool::from(stored.ct_eq(hash));
        require(matches && member.is_some(), super::wire::UNAUTHORIZED)
    }

    pub fn add_device(&mut self, who: String, hash: [u8; 32]) -> Checked<()> {
        require(!self.members.contains_key(&who), fail(409, "device-exists"))?;
        self.set_member(
            &who,
            Member {
                hash,
                last: 0,
                lost: 0,
                live: false,
                reserved: 0,
            },
        );
        Ok(())
    }

    /// Removes a phone and every row to or from it.
    pub fn remove_device(&mut self, who: &str) {
        self.drop_member(who);
        self.held.forget(who);
        self.journal.push(Op::Unmember(who.to_owned()));
    }

    /// Drops expired rows and tickets; returns the ticket ids that went.
    pub fn expire(&mut self, now: u64) -> Vec<String> {
        self.delete_where(|r| r.expires <= now);
        let gone: Vec<String> = self
            .tickets
            .iter()
            .filter(|(_, t)| t.expires <= now)
            .map(|(key, _)| key.clone())
            .collect();
        for key in &gone {
            self.tickets.remove(key);
        }
        gone
    }

    fn add(&mut self, row: Row) -> u64 {
        let rseq = self.members.get(&row.recipient).map_or(0, |m| m.last) + 1;
        let row = Row {
            arrival: self.next_arrival,
            rseq,
            ..row
        };
        self.journal.push(Op::Put(row.clone()));
        self.insert(row);
        rseq
    }

    /// Numbers a message held in memory for a live member. Its number is
    /// covered on disk first, a block at a time, and the member marked, so a
    /// relay that stops never gives the number out again and tells the phone.
    fn hold(&mut self, row: Row, now: u64) -> (u64, Promise) {
        let Some(member) = self.members.get(&row.recipient).cloned() else {
            return (0, Promise::default());
        };
        let rseq = member.last + 1;
        if !member.live || rseq > member.reserved {
            let reserved = rseq.max(member.reserved) + RSEQ_BLOCK;
            self.set_member(
                &row.recipient,
                Member {
                    live: true,
                    reserved,
                    ..member
                },
            );
        }
        if let Some(member) = self.members.get_mut(&row.recipient) {
            member.last = rseq;
        }
        let promise = self.held.push(Row { rseq, ..row }, now);
        (rseq, promise)
    }

    /// Stores what is held for `who`, in order; returns each member that lost
    /// a row to the caps and the promises the store's next flush settles, or
    /// `None` when nothing was held.
    pub fn spill(&mut self, who: &str, now: u64) -> Option<(Vec<String>, Vec<Promise>)> {
        let items: Vec<Item> = self.held.take(who, now);
        if items.is_empty() {
            return None;
        }
        let mut promises = Vec::with_capacity(items.len());
        for Item { row, at, promise } in items {
            promises.push(promise);
            let row = Row {
                arrival: self.next_arrival,
                expires: at + DAY,
                ..row
            };
            self.journal.push(Op::Put(row.clone()));
            self.insert(row);
        }
        Some((self.evict_overflow(), promises))
    }

    /// Members whose held mail waited too long, to be stored; all of them
    /// past `HOLD_BYTES`.
    pub fn overdue(&self, now: u64) -> Vec<String> {
        if self.held_over_cap() {
            return self.held.members();
        }
        self.held.overdue(now)
    }

    /// Clears the marks of members with nothing held for a while.
    pub fn unmark_quiet(&mut self, now: u64) {
        for who in self.held.quiet(now) {
            if let Some(member) = self.members.get(&who).cloned()
                && member.live
            {
                self.set_member(
                    &who,
                    Member {
                        live: false,
                        ..member
                    },
                );
            }
        }
    }

    /// Clears every mark once nothing is held, as at a graceful stop: nothing
    /// was lost, so no phone is told it was.
    pub fn unmark_all(&mut self) {
        let marked: Vec<String> = self
            .members
            .iter()
            .filter(|(who, m)| m.live && self.held.members().iter().all(|h| h != *who))
            .map(|(who, _)| who.clone())
            .collect();
        for who in marked {
            if let Some(member) = self.members.get(&who).cloned() {
                self.set_member(
                    &who,
                    Member {
                        live: false,
                        ..member
                    },
                );
            }
        }
    }

    /// Whether held mail is past `HOLD_BYTES`: then all of it is stored.
    pub fn held_over_cap(&self) -> bool {
        self.held.bytes() > HOLD_BYTES
    }

    /// Whether anything is held or marked here, for the settle tick.
    pub fn is_holding(&self) -> bool {
        !self.held.is_empty()
    }

    /// Whether stored mail `recipient` can still get waits after `after`.
    pub fn waiting(&self, recipient: &str, after: u64, now: u64) -> bool {
        self.queue
            .values()
            .any(|r| r.recipient == recipient && r.rseq > after && r.expires > now)
    }

    /// Evicts the oldest ordinary rows, then hellos and decisions, while over
    /// either cap; returns each recipient that lost a row.
    pub fn evict_overflow(&mut self) -> Vec<String> {
        if self.count <= ITEM_CAP && self.bytes <= BYTE_CAP {
            return Vec::new();
        }
        let (mut count, mut used) = (self.count, self.bytes);
        let mut victims = Vec::new();
        let mut losses: BTreeMap<String, u64> = BTreeMap::new();
        let ordered = self
            .queue
            .values()
            .filter(|r| !r.is_kept())
            .chain(self.queue.values().filter(|r| r.is_kept()));
        for row in ordered {
            victims.push(row.arrival);
            let lost = losses.entry(row.recipient.clone()).or_insert(0);
            *lost = (*lost).max(row.rseq);
            used -= row.bytes;
            count -= 1;
            if count <= ITEM_CAP && used <= BYTE_CAP {
                break;
            }
        }
        for arrival in &victims {
            self.remove(*arrival);
        }
        self.journal.push(Op::Delete(victims));
        for (who, last) in &losses {
            if let Some(member) = self.members.get(who).cloned() {
                let lost = member.lost.max(*last);
                self.set_member(who, Member { lost, ..member });
            }
        }
        losses.into_keys().collect()
    }

    pub fn read(&self, recipient: &str, after: u64, now: u64) -> Page {
        let lost = self.members.get(recipient).map_or(0, |m| m.lost);
        let mut rows: Vec<&Row> = self
            .queue
            .values()
            .filter(|r| r.recipient == recipient && r.rseq > after && r.expires > now)
            .collect();
        rows.sort_by_key(|r| r.rseq);
        let mut more = rows.len() > PAGE;
        rows.truncate(PAGE);
        // A cumulative ACK of the loss must never delete an older retained decision or hello.
        let before_loss: Vec<&Row> = rows.iter().copied().filter(|r| r.rseq < lost).collect();
        more |= !before_loss.is_empty();
        let notices = if lost > after && before_loss.is_empty() {
            vec![json!({"t": "evicted", "rseq": lost})]
        } else {
            Vec::new()
        };
        let shown = if before_loss.is_empty() {
            rows
        } else {
            before_loss
        };
        let messages = shown.into_iter().map(|r| self.message(r)).collect();
        Page {
            notices,
            messages,
            more,
        }
    }

    fn message(&self, row: &Row) -> Value {
        match (&row.ticket, &row.sender) {
            (Some(ticket), _) => {
                json!({"rseq": row.rseq, "t": "hello", "ticketId": ticket, "sealed": row.ct})
            }
            (None, sender) => {
                let envelope = Envelope {
                    v: 1,
                    room: &self.id,
                    from: sender.as_deref().unwrap_or_default(),
                    to: &row.recipient,
                    seq: row.seq.unwrap_or_default(),
                    iv: row.iv.as_deref().unwrap_or_default(),
                    ct: &row.ct,
                    k: row.k.as_deref(),
                };
                json!({"rseq": row.rseq, "envelope": envelope})
            }
        }
    }

    /// Deletes what `recipient` acknowledged; true when that let a held
    /// message's receipt go.
    pub fn ack(&mut self, recipient: &str, through: u64, now: u64) -> bool {
        let released = self.held.release(recipient, through, now);
        self.delete_where(|r| r.recipient == recipient && r.rseq <= through);
        if let Some(member) = self.members.get(recipient).cloned()
            && member.lost > 0
            && member.lost <= through
        {
            self.set_member(recipient, Member { lost: 0, ..member });
        }
        released
    }

    fn envelope_row(&self, value: &Map<String, Value>, sender: &str, now: u64) -> Checked<Row> {
        require(
            is_one(value.get("v")) && value.get("room").and_then(Value::as_str) == Some(&self.id),
            INVALID,
        )?;
        require(
            value.get("from").and_then(Value::as_str) == Some(sender),
            FORBIDDEN,
        )?;
        let to = id(value.get("to"))?;
        require(sender != to && (sender == HOST || to == HOST), FORBIDDEN)?;
        let text = |key: &str| {
            value
                .get(key)
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
        };
        let (iv, ct) = (text("iv").ok_or(INVALID)?, text("ct").ok_or(INVALID)?);
        let k = match value.get("k") {
            None => None,
            Some(Value::String(k)) if k == "d" => Some(k.as_str()),
            Some(_) => return Err(INVALID),
        };
        let seq = integer(value.get("seq"))?;
        let entry = Envelope {
            v: 1,
            room: &self.id,
            from: sender,
            to: &to,
            seq,
            iv,
            ct,
            k,
        };
        let decision = k.is_some();
        Ok(Row {
            arrival: 0,
            rseq: 0,
            bytes: json_len(&entry),
            sender: Some(sender.to_owned()),
            ticket: None,
            seq: Some(seq),
            iv: Some(iv.to_owned()),
            ct: ct.to_owned(),
            expires: now + if decision { DECISION_KEEP_MS } else { DAY },
            k: k.map(str::to_owned),
            recipient: to,
        })
    }

    /// A send from `sender`: one envelope, a batch stored all or nothing, or an
    /// ack. Messages to a member in `live` go to its sockets at once: from the
    /// computer, other than decisions, they are held in memory (held.rs) when
    /// `may_hold`, which a sender on a socket allows: its receipt can wait for
    /// the phone. One over HTTP is answered once the disk has it.
    pub fn receive(
        &mut self,
        sender: &str,
        input: &Value,
        now: u64,
        live: &HashSet<String>,
        may_hold: bool,
    ) -> Checked<Received> {
        let single = if input.is_array() {
            None
        } else {
            Some(object(input)?)
        };
        if let Some(ack) = single.filter(|s| s.get("t").and_then(Value::as_str) == Some("ack")) {
            let through = integer(ack.get("rseq"))?;
            let released = self.ack(sender, through, now);
            return Ok(Received::Ack(through, released));
        }
        let batch: Vec<&Value> = match input.as_array() {
            Some(items) => items.iter().collect(),
            None => vec![input],
        };
        require(!batch.is_empty() && batch.len() <= BATCH_MAX, INVALID)?;
        self.expire(now);
        let rows = batch
            .into_iter()
            .map(|value| {
                let row = self.envelope_row(object(value)?, sender, now)?;
                require(
                    self.members.contains_key(&row.recipient),
                    fail(404, "unknown-recipient"),
                )?;
                Ok(row)
            })
            .collect::<Checked<Vec<Row>>>()?;
        let mut affected = HashSet::new();
        let mut frames = Vec::new();
        let receipts = rows
            .into_iter()
            .map(|row| {
                let seq = row.seq;
                let to = row.recipient.clone();
                if live.contains(&to) {
                    // `add` and `hold` both give the member's next number.
                    let next = self.members.get(&to).map_or(0, |m| m.last) + 1;
                    let text = self.frame_text(&row, next);
                    frames.push(Live {
                        to: to.clone(),
                        rseq: next,
                        text,
                    });
                }
                let holds = may_hold && live.contains(&to) && sender == HOST && row.k.is_none();
                let (rseq, held) = if holds {
                    let (rseq, promise) = self.hold(row, now);
                    (rseq, Some(promise))
                } else {
                    affected.insert(to);
                    (self.add(row), None)
                };
                let value = json!({"t": "stored", "from": sender, "seq": seq, "rseq": rseq});
                Receipt { value, held }
            })
            .collect();
        affected.extend(self.evict_overflow());
        Ok(Received::Stored {
            receipts,
            affected,
            live: frames,
        })
    }

    /// A row's frame numbered `rseq`, encoded once straight from the row.
    fn frame_text(&self, row: &Row, rseq: u64) -> String {
        let frame = Frame {
            rseq,
            envelope: Envelope {
                v: 1,
                room: &self.id,
                from: row.sender.as_deref().unwrap_or_default(),
                to: &row.recipient,
                seq: row.seq.unwrap_or_default(),
                iv: row.iv.as_deref().unwrap_or_default(),
                ct: &row.ct,
                k: row.k.as_deref(),
            },
        };
        serde_json::to_string(&frame).unwrap_or_default()
    }

    /// Opens a pairing ticket; `elsewhere` when another room holds its id.
    pub fn open_ticket(
        &mut self,
        key: String,
        expires: u64,
        now: u64,
        elsewhere: bool,
    ) -> Checked<()> {
        require(expires > now && expires <= now + TICKET_MAX_MS, INVALID)?;
        self.expire(now);
        require(
            !self.tickets.contains_key(&key) && !elsewhere,
            fail(409, "ticket-exists"),
        )?;
        let open = self.tickets.values().filter(|t| !t.consumed).count();
        require(open < OPEN_TICKETS, fail(409, "ticket-cap"))?;
        self.tickets.insert(
            key,
            Ticket {
                expires,
                hello: false,
                reply: None,
                consumed: false,
            },
        );
        Ok(())
    }

    fn ticket(&self, key: &str, is_read: bool, now: u64) -> Checked<&Ticket> {
        self.tickets
            .get(key)
            .filter(|t| t.expires > now && (!t.consumed || is_read))
            .ok_or(NOT_FOUND)
    }

    pub fn ticket_expires(&self, key: &str, now: u64) -> Checked<u64> {
        Ok(self.ticket(key, true, now)?.expires)
    }

    /// The phone's sealed hello, put in the computer's inbox; returns whose inbox changed.
    pub fn hello(&mut self, key: &str, sealed: Checked<String>, now: u64) -> Checked<Vec<String>> {
        let ticket = self.ticket(key, false, now)?;
        require(!ticket.hello, fail(409, "ticket-used"))?;
        let expires = ticket.expires;
        let sealed = sealed?;
        let bytes = json_len(&json!({"t": "hello", "ticketId": key, "sealed": sealed}));
        if let Some(ticket) = self.tickets.get_mut(key) {
            ticket.hello = true;
        }
        self.add(Row {
            arrival: 0,
            rseq: 0,
            recipient: HOST.to_owned(),
            sender: None,
            ticket: Some(key.to_owned()),
            seq: None,
            iv: None,
            ct: sealed,
            expires,
            bytes,
            k: None,
        });
        let mut affected = vec![HOST.to_owned()];
        affected.extend(self.evict_overflow());
        Ok(affected)
    }

    /// The computer's sealed reply, once the hello came and before any reply.
    pub fn post_reply(&mut self, key: &str, sealed: Checked<String>, now: u64) -> Checked<()> {
        let ticket = self.ticket(key, false, now)?;
        require(
            ticket.hello && ticket.reply.is_none(),
            fail(409, "ticket-state"),
        )?;
        let sealed = sealed?;
        if let Some(ticket) = self.tickets.get_mut(key) {
            ticket.reply = Some(sealed);
        }
        Ok(())
    }

    /// The reply for the phone, if there is one yet. It stays readable until the
    /// ticket expires for a phone whose first response was lost; reading frees the slot.
    pub fn take_reply(&mut self, key: &str, now: u64) -> Checked<Option<String>> {
        let Some(reply) = self.ticket(key, true, now)?.reply.clone() else {
            return Ok(None);
        };
        if let Some(ticket) = self.tickets.get_mut(key) {
            ticket.consumed = true;
        }
        self.delete_where(|r| r.ticket.as_deref() == Some(key));
        Ok(Some(reply))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: u64 = 1_000_000_000_000;
    const ROOM_ID: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

    fn room() -> Room {
        let mut room = Room::create(ROOM_ID.into(), [1; 32]);
        room.add_device("phone".into(), [2; 32]).unwrap();
        room.journal.clear();
        room
    }

    fn envelope(room: &str, seq: u64, to: &str) -> Value {
        let from = if to == HOST { "phone" } else { HOST };
        json!({"v": 1, "room": room, "seq": seq, "to": to, "from": from, "iv": "iv", "ct": "ct"})
    }

    fn stored(room: &mut Room, sender: &str, value: Value, now: u64) -> Vec<Value> {
        match room
            .receive(sender, &value, now, &HashSet::new(), true)
            .unwrap()
        {
            Received::Stored { receipts, .. } => receipts.into_iter().map(|r| r.value).collect(),
            Received::Ack(..) => panic!("expected a store"),
        }
    }

    fn live(who: &str) -> HashSet<String> {
        HashSet::from([who.to_owned()])
    }

    #[test]
    fn mail_for_a_live_phone_is_held_in_memory_until_acknowledged() {
        let mut room = room();
        let Received::Stored {
            receipts,
            affected,
            live: frames,
        } = room
            .receive(
                HOST,
                &envelope(ROOM_ID, 1, "phone"),
                NOW,
                &live("phone"),
                true,
            )
            .unwrap()
        else {
            panic!("expected a store")
        };
        assert!(affected.is_empty());
        assert_eq!(room.rows().count(), 0);
        let rseq = receipts[0].value["rseq"].as_u64().unwrap();
        // Its receipt waits for the phone: only memory holds it.
        let promise = receipts[0].held.clone().unwrap();
        assert_eq!(promise.needs(), None);
        assert_eq!((frames.len(), frames[0].rseq), (1, rseq));
        let frame: Value = serde_json::from_str(&frames[0].text).unwrap();
        assert_eq!(
            frame,
            json!({"rseq": rseq, "envelope": envelope(ROOM_ID, 1, "phone")})
        );
        // The number is covered on disk a block ahead, and the phone marked, once.
        let marks: Vec<&Op> = room
            .journal
            .iter()
            .filter(|op| matches!(op, Op::Member { live: true, .. }))
            .collect();
        assert_eq!(marks.len(), 1);
        assert!(matches!(marks[0], Op::Member { last, .. } if *last >= rseq + RSEQ_BLOCK));
        room.journal.clear();
        room.receive(
            HOST,
            &envelope(ROOM_ID, 2, "phone"),
            NOW,
            &live("phone"),
            true,
        )
        .unwrap();
        assert!(room.journal.is_empty(), "a held message writes nothing");
        assert!(room.ack("phone", rseq + 1, NOW));
        assert_eq!(promise.needs(), Some(0), "acknowledged: the receipt may go");
        assert!(room.journal.is_empty());
        assert_eq!(room.overdue(NOW + 60_000), Vec::<String>::new());
    }

    #[test]
    fn decisions_and_phone_mail_are_stored_even_when_live() {
        let mut room = room();
        let mut decision = envelope(ROOM_ID, 1, "phone");
        decision["k"] = json!("d");
        let Received::Stored { live: frames, .. } = room
            .receive(HOST, &decision, NOW, &live("phone"), true)
            .unwrap()
        else {
            panic!("expected a store")
        };
        assert_eq!(frames.len(), 1, "sent at once and stored");
        room.receive("phone", &envelope(ROOM_ID, 1, HOST), NOW, &live(HOST), true)
            .unwrap();
        assert_eq!(room.rows().count(), 2);
    }

    #[test]
    fn held_mail_not_acknowledged_in_time_is_stored_in_order() {
        let mut room = room();
        for seq in 1..=3 {
            room.receive(
                HOST,
                &envelope(ROOM_ID, seq, "phone"),
                NOW,
                &live("phone"),
                true,
            )
            .unwrap();
        }
        room.ack("phone", room.members["phone"].last - 2, NOW);
        assert_eq!(room.overdue(NOW + 1_000), Vec::<String>::new());
        assert_eq!(room.overdue(NOW + 5_000), ["phone"]);
        let (lost, promises) = room.spill("phone", NOW + 5_000).unwrap();
        assert!(lost.is_empty());
        assert_eq!(promises.len(), 2, "settled by the flush that stores them");
        assert!(promises.iter().all(|p| p.needs().is_none()));
        let seqs: Vec<Option<u64>> = room.rows().map(|r| r.seq).collect();
        assert_eq!(seqs, [Some(2), Some(3)]);
        assert!(room.spill("phone", NOW + 5_000).is_none());
        // Quiet for a while: the mark goes.
        room.journal.clear();
        room.unmark_quiet(NOW + 5_000 + super::super::held::QUIET_MS);
        assert!(matches!(room.journal[..], [Op::Member { live: false, .. }]));
    }

    #[test]
    fn a_member_marked_at_a_stop_is_told_what_it_may_have_lost() {
        let mut room = room();
        room.receive(
            HOST,
            &envelope(ROOM_ID, 1, "phone"),
            NOW,
            &live("phone"),
            true,
        )
        .unwrap();
        let mut restarted = Room::empty(ROOM_ID.into());
        for op in room.journal.drain(..) {
            restarted.apply(op);
        }
        restarted.report_unsaved();
        let lost = restarted.members["phone"].lost;
        assert!(lost >= 1);
        let page = restarted.read("phone", 0, NOW);
        assert_eq!(page.notices, [json!({"t": "evicted", "rseq": lost})]);
    }

    #[test]
    fn keeps_a_decision_for_a_week_and_anything_else_for_a_day() {
        let mut room = room();
        stored(&mut room, HOST, envelope(ROOM_ID, 1, "phone"), NOW);
        let mut decision = envelope(ROOM_ID, 2, "phone");
        decision["k"] = json!("d");
        stored(&mut room, HOST, decision.clone(), NOW);
        let expires: Vec<u64> = room.rows().map(|r| r.expires).collect();
        assert_eq!(expires, [NOW + DAY, NOW + 7 * DAY]);
        room.expire(NOW + 2 * DAY);
        let page = room.read("phone", 0, NOW + 2 * DAY);
        assert_eq!(page.messages, [json!({"rseq": 2, "envelope": decision})]);
    }

    #[test]
    fn reads_skip_expired_rows_before_the_sweep() {
        let mut room = room();
        stored(&mut room, HOST, envelope(ROOM_ID, 1, "phone"), NOW);
        assert!(room.read("phone", 0, NOW + DAY).is_empty());
    }

    #[test]
    fn evicts_ordinary_rows_before_hellos_and_decisions_and_reports_the_loss() {
        let mut room = room();
        room.open_ticket("t1".into(), NOW + 60_000, NOW, false)
            .unwrap();
        room.hello("t1", Ok("hello".into()), NOW).unwrap();
        let mut decision = envelope(ROOM_ID, 10, HOST);
        decision["k"] = json!("d");
        stored(&mut room, "phone", decision.clone(), NOW);
        let batch: Vec<Value> = (3..=2001).map(|seq| envelope(ROOM_ID, seq, HOST)).collect();
        for chunk in batch.chunks(1000) {
            stored(&mut room, "phone", Value::Array(chunk.to_vec()), NOW);
        }
        let page = room.read(HOST, 0, NOW);
        assert!(page.notices.is_empty());
        assert_eq!(page.messages[0]["t"], "hello");
        assert_eq!(page.messages[1], json!({"rseq": 2, "envelope": decision}));
        room.ack(HOST, 2, NOW);
        let page = room.read(HOST, 2, NOW);
        assert_eq!(page.notices, [json!({"t": "evicted", "rseq": 3})]);
        assert_eq!(page.messages[0]["rseq"], 4);
        room.ack(HOST, 3, NOW);
        assert!(room.read(HOST, 3, NOW).notices.is_empty());
    }

    #[test]
    fn stores_a_batch_all_or_nothing_and_counts_per_recipient() {
        let mut room = room();
        let bad = json!([envelope(ROOM_ID, 1, HOST), {"v": 1}]);
        assert_eq!(
            room.receive("phone", &bad, NOW, &HashSet::new(), true)
                .err(),
            Some(INVALID)
        );
        assert_eq!(room.rows().count(), 0);
        let receipts = stored(
            &mut room,
            "phone",
            json!([envelope(ROOM_ID, 8, HOST), envelope(ROOM_ID, 9, HOST)]),
            NOW,
        );
        assert_eq!(
            receipts,
            [
                json!({"t": "stored", "from": "phone", "seq": 8, "rseq": 1}),
                json!({"t": "stored", "from": "phone", "seq": 9, "rseq": 2}),
            ]
        );
        let first = stored(&mut room, HOST, envelope(ROOM_ID, 1, "phone"), NOW);
        assert_eq!(first[0]["rseq"], 1);
        let missing = envelope(ROOM_ID, 1, "missing");
        assert_eq!(
            room.receive(HOST, &missing, NOW, &HashSet::new(), true)
                .err(),
            Some(fail(404, "unknown-recipient"))
        );
        let mut forged = envelope(ROOM_ID, 1, "phone");
        forged["from"] = json!("phone");
        assert_eq!(
            room.receive(HOST, &forged, NOW, &HashSet::new(), true)
                .err(),
            Some(FORBIDDEN)
        );
    }

    #[test]
    fn tickets_expire_cap_and_keep_their_reply_until_expiry() {
        let mut room = room();
        assert_eq!(room.open_ticket("x".into(), NOW, NOW, false), Err(INVALID));
        assert_eq!(
            room.open_ticket("x".into(), NOW + 721_000, NOW, false),
            Err(INVALID)
        );
        room.open_ticket("t".into(), NOW + 60_000, NOW, false)
            .unwrap();
        assert_eq!(
            room.open_ticket("t".into(), NOW + 60_000, NOW, false),
            Err(fail(409, "ticket-exists"))
        );
        assert_eq!(
            room.open_ticket("u".into(), NOW + 60_000, NOW, true),
            Err(fail(409, "ticket-exists"))
        );
        room.open_ticket("u".into(), NOW + 60_000, NOW, false)
            .unwrap();
        room.open_ticket("v".into(), NOW + 60_000, NOW, false)
            .unwrap();
        assert_eq!(
            room.open_ticket("w".into(), NOW + 60_000, NOW, false),
            Err(fail(409, "ticket-cap"))
        );
        assert_eq!(
            room.post_reply("t", Ok("r".into()), NOW),
            Err(fail(409, "ticket-state"))
        );
        room.hello("t", Ok("h".into()), NOW).unwrap();
        assert_eq!(
            room.hello("t", Ok("h".into()), NOW),
            Err(fail(409, "ticket-used"))
        );
        assert_eq!(room.take_reply("t", NOW), Ok(None));
        room.post_reply("t", Ok("r".into()), NOW).unwrap();
        assert_eq!(room.take_reply("t", NOW), Ok(Some("r".into())));
        assert_eq!(room.take_reply("t", NOW), Ok(Some("r".into())));
        assert!(room.rows().all(|r| r.ticket.is_none()));
        assert_eq!(room.hello("t", Ok("late".into()), NOW), Err(NOT_FOUND));
        room.open_ticket("w".into(), NOW + 60_000, NOW, false)
            .unwrap();
        assert_eq!(room.take_reply("t", NOW + 60_000), Err(NOT_FOUND));
    }

    #[test]
    fn replaying_the_journal_rebuilds_the_room() {
        let mut room = room();
        stored(&mut room, HOST, envelope(ROOM_ID, 1, "phone"), NOW);
        stored(&mut room, "phone", envelope(ROOM_ID, 2, HOST), NOW);
        room.ack("phone", 1, NOW);
        room.add_device("tablet".into(), [3; 32]).unwrap();
        stored(&mut room, HOST, envelope(ROOM_ID, 3, "tablet"), NOW);
        room.remove_device("tablet");
        let mut copy = Room::create(room.id.clone(), [1; 32]);
        copy.add_device("phone".into(), [2; 32]).unwrap();
        for op in room.journal.drain(..) {
            copy.apply(op);
        }
        assert_eq!(copy.members.len(), 2);
        assert_eq!(
            copy.rows().collect::<Vec<_>>(),
            room.rows().collect::<Vec<_>>()
        );
        assert_eq!(copy.members["phone"].last, 1);
        assert_eq!(copy.next_arrival, room.next_arrival);
    }

    #[test]
    fn only_a_request_that_just_deletes_skips_the_flush() {
        let mut room = room();
        stored(&mut room, HOST, envelope(ROOM_ID, 1, "phone"), NOW);
        assert!(room.journal.iter().any(Op::must_sync));
        room.journal.clear();
        room.ack("phone", 1, NOW);
        assert!(!room.journal.is_empty());
        assert!(!room.journal.iter().any(Op::must_sync));
        room.remove_device("phone");
        assert!(room.journal.iter().any(Op::must_sync));
    }
}
