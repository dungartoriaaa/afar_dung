//! Live delivery, as the Worker does it (relay/src/room.ts, 2026-12-08): a
//! message from the computer to a phone whose sockets have everything stored
//! is sent at once and kept only in memory until the phone acknowledges it,
//! so watching a session writes nothing to the disk. What a phone has not
//! acknowledged after `HOLD_MS`, when its socket closes or another signs in,
//! or past `HOLD_BYTES` in a room, is stored (room.rs, `spill`). Decisions and
//! everything a phone sends are always stored first.
//!
//! The sender's receipt for a held message waits for its `Promise`: the phone
//! acknowledging it, or the message stored and on the disk. A receipt is a
//! sender's licence to forget a message, so one is never sent for a message
//! that only memory holds; after a crash the sender sends again what has none.

use std::{cell::Cell, collections::HashMap, rc::Rc};

use super::room::Row;

pub(crate) const HOLD_MS: u64 = 5_000;
pub(crate) const HOLD_BYTES: u64 = 2 * 1024 * 1024;
/// A member's mark (room.rs) is cleared after this long with nothing held.
pub(crate) const QUIET_MS: u64 = 30_000;

/// When a held message's receipt may go: unsettled, or settled once the
/// store's durable count reaches the number it holds (0 for at once).
#[derive(Clone, Debug, Default)]
pub(crate) struct Promise(Rc<Cell<Option<u64>>>);

impl Promise {
    /// The durable count the receipt waits for, once settled.
    pub fn needs(&self) -> Option<u64> {
        self.0.get()
    }

    pub fn settle(&self, needs: u64) {
        if self.0.get().is_none() {
            self.0.set(Some(needs));
        }
    }
}

/// What a receipt waits for: lines of the store on the disk, and for a held
/// message its promise.
#[derive(Clone, Debug)]
pub(crate) struct Need {
    pub durable: u64,
    pub held: Option<Promise>,
}

impl Need {
    pub fn is_met(&self, durable: u64) -> bool {
        durable >= self.durable
            && self
                .held
                .as_ref()
                .is_none_or(|promise| promise.needs().is_some_and(|needs| needs <= durable))
    }
}

/// One message held for one member: its row as it would be stored, when, and
/// its receipt's promise.
pub(crate) struct Item {
    pub row: Row,
    pub at: u64,
    pub promise: Promise,
}

/// Every member's held messages in one room, oldest first.
#[derive(Default)]
pub(crate) struct Held {
    lists: HashMap<String, Vec<Item>>,
    bytes: u64,
    /// When each marked member last had nothing held.
    quiet: HashMap<String, u64>,
}

impl Held {
    pub fn push(&mut self, row: Row, now: u64) -> Promise {
        let promise = Promise::default();
        self.bytes += row.bytes;
        self.quiet.remove(&row.recipient);
        self.lists
            .entry(row.recipient.clone())
            .or_default()
            .push(Item {
                row,
                at: now,
                promise: promise.clone(),
            });
        promise
    }

    pub fn bytes(&self) -> u64 {
        self.bytes
    }

    pub fn is_empty(&self) -> bool {
        self.lists.is_empty() && self.quiet.is_empty()
    }

    /// Drops what `who` acknowledged through `through`, whose receipts may go
    /// at once; true when any did.
    pub fn release(&mut self, who: &str, through: u64, now: u64) -> bool {
        let Some(list) = self.lists.get_mut(who) else {
            return false;
        };
        let before = list.len();
        let mut gone = 0;
        for item in list.iter().take_while(|item| item.row.rseq <= through) {
            gone += item.row.bytes;
            item.promise.settle(0);
        }
        list.retain(|item| item.row.rseq > through);
        if list.len() == before {
            return false;
        }
        self.bytes -= gone;
        if list.is_empty() {
            self.lists.remove(who);
            self.quiet.insert(who.to_owned(), now);
        }
        true
    }

    /// Takes everything held for `who`, to be stored.
    pub fn take(&mut self, who: &str, now: u64) -> Vec<Item> {
        let list = self.lists.remove(who).unwrap_or_default();
        self.bytes -= list.iter().map(|item| item.row.bytes).sum::<u64>();
        if !list.is_empty() {
            self.quiet.insert(who.to_owned(), now);
        }
        list
    }

    /// Forgets `who` entirely (removed from the room): its mail goes nowhere,
    /// so its receipts go at once.
    pub fn forget(&mut self, who: &str) {
        for item in self.take(who, 0) {
            item.promise.settle(0);
        }
        self.quiet.remove(who);
    }

    /// Members whose oldest held message waited `HOLD_MS`.
    pub fn overdue(&self, now: u64) -> Vec<String> {
        self.lists
            .iter()
            .filter(|(_, list)| list.first().is_some_and(|item| item.at + HOLD_MS <= now))
            .map(|(who, _)| who.clone())
            .collect()
    }

    /// Every member with anything held.
    pub fn members(&self) -> Vec<String> {
        self.lists.keys().cloned().collect()
    }

    /// Members with nothing held for `QUIET_MS`, now unmarked.
    pub fn quiet(&mut self, now: u64) -> Vec<String> {
        let done: Vec<String> = self
            .quiet
            .iter()
            .filter(|(_, since)| **since + QUIET_MS <= now)
            .map(|(who, _)| who.clone())
            .collect();
        for who in &done {
            self.quiet.remove(who);
        }
        done
    }
}
