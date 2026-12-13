use std::{
    cell::{Cell, RefCell},
    time::Duration,
};

use serde_json::{json, value::RawValue};
use tokio::{
    sync::{Notify, Semaphore, watch},
    time::{Instant, sleep_until},
};

use crate::{
    output::{Delivery, Writer, line},
    queue::{Frame, Queue},
};

/// How long the hub's heartbeats may stop before this helper counts as
/// nobody's. A session's engine runs the heartbeat in its JavaScript, which a
/// long tool call or a computer short of CPU or memory can hold up for a
/// minute or more: the helper keeps the room's socket all that time, answering
/// the relay itself, and what arrives waits in stdout's pipe for the engine to
/// read. The session ending is seen at once instead, by the pipe
/// (output::watch_reader), so this only ends a helper a live session forgot.
pub(crate) const LEASE: Duration = Duration::from_secs(120);

/// The lease, which a debug build's tests may shorten (AFAR_TEST_LEASE_MS); a release build always uses LEASE.
pub(crate) fn lease() -> Duration {
    #[cfg(debug_assertions)]
    if let Some(ms) = std::env::var("AFAR_TEST_LEASE_MS")
        .ok()
        .and_then(|value| value.parse().ok())
    {
        return Duration::from_millis(ms);
    }
    LEASE
}

pub(crate) struct State {
    pub room: String,
    pub host: String,
    pub bearer: String,
    pub output: Writer,
    pub changed: Notify,
    pub send_requests: Semaphore,
    pub shutdown: watch::Sender<bool>,
    pub connection_state: Cell<&'static str>,
    pub queue: RefCell<Queue>,
    heartbeat: Cell<Instant>,
    lease: Duration,
    delivered: Cell<u64>,
    ack: Cell<u64>,
}

impl State {
    pub fn new(room: String, host: String, token: &str, output: Writer) -> Self {
        Self {
            room,
            host,
            bearer: format!("Bearer {token}"),
            output,
            changed: Notify::new(),
            send_requests: Semaphore::new(2),
            shutdown: watch::channel(false).0,
            connection_state: Cell::new("offline"),
            queue: RefCell::default(),
            heartbeat: Cell::new(Instant::now()),
            lease: lease(),
            delivered: Cell::new(0),
            ack: Cell::new(0),
        }
    }
    pub fn heartbeat(&self) {
        self.heartbeat.set(Instant::now());
    }
    pub async fn lease_expired(&self) {
        loop {
            sleep_until(self.heartbeat.get() + self.lease).await;
            if self.heartbeat.get().elapsed() >= self.lease {
                return;
            }
        }
    }
    pub fn acked(&self) -> u64 {
        self.ack.get()
    }
    pub fn acknowledge(&self, rseq: u64) -> bool {
        if rseq > self.delivered.get() {
            return false;
        }
        if rseq > self.acked() {
            self.ack.set(rseq);
            self.changed.notify_one();
        }
        true
    }
    pub fn enqueue(&self, frames: Vec<Frame>) -> Result<(), ()> {
        // If stdout is backed up, leave the entire batch with its caller.
        let slot = self.output.try_reserve().map_err(|_| ())?;
        let gaps = self.queue.borrow_mut().push(frames)?;
        if !gaps.is_empty() {
            let mut events = line(json!({"type":"gap","rows":gaps}), 128);
            events.extend(line(
                json!({"type":"error","code":"queue-cap","message":"Text deltas were evicted."}),
                96,
            ));
            slot.send(events);
        }
        self.changed.notify_one();
        Ok(())
    }

    pub async fn connection(&self, state: &'static str) {
        if self.connection_state.replace(state) != state {
            let _ = self
                .output
                .send(line(json!({"type":"connection","state":state}), 64))
                .await;
        }
    }
    pub async fn error(&self, code: &'static str, message: &'static str) {
        let _ = self
            .output
            .send(line(
                json!({"type":"error","code":code,"message":message}),
                128,
            ))
            .await;
    }
    pub async fn frame(&self, rseq: u64, envelope: &RawValue) {
        self.deliver(
            rseq,
            Delivery::Frame { rseq, envelope },
            envelope.get().len(),
        )
        .await;
    }
    pub async fn notice(&self, rseq: u64, notice: &RawValue) {
        self.deliver(rseq, Delivery::Notice { rseq, notice }, notice.get().len())
            .await;
    }
    async fn deliver(&self, rseq: u64, delivery: Delivery<'_>, size: usize) {
        // Already emitted to this process's one ordered stdout stream. The mod
        // can still ack it while the new socket is replaying its first page.
        if rseq > self.delivered.get() && self.output.send(line(delivery, size + 64)).await.is_ok()
        {
            self.delivered.set(rseq);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test(start_paused = true)]
    async fn a_minute_without_heartbeats_keeps_the_helper_and_the_lease_still_ends_it() {
        let (output, _events) = tokio::sync::mpsc::channel(1);
        let state = State::new("room".into(), "local".into(), "token", output);
        let started = Instant::now();
        assert!(
            tokio::time::timeout(Duration::from_secs(61), state.lease_expired())
                .await
                .is_err(),
            "a stalled engine's helper stays"
        );
        // A heartbeat after the stall starts the lease again.
        state.heartbeat();
        let beat = Instant::now();
        state.lease_expired().await;
        assert_eq!(beat.elapsed(), LEASE);
        assert!(started.elapsed() > LEASE + Duration::from_secs(60));
    }
}
