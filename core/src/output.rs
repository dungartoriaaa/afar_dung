use std::io::{self, BufWriter, Write};

use serde::Serialize;
use serde_json::value::RawValue;
use tokio::{
    sync::{mpsc, oneshot},
    time::{Duration, MissedTickBehavior, interval},
};

/// How often a helper writes an empty line to stdout, which the mod skips.
pub(crate) const READER_PROBE: Duration = Duration::from_secs(5);

pub(crate) type Writer = mpsc::Sender<Vec<u8>>;

pub(crate) fn start() -> (Writer, oneshot::Receiver<io::Result<()>>) {
    let (writer, mut entries) = mpsc::channel::<Vec<u8>>(16);
    let (finished, result) = oneshot::channel();
    // A stalled stdout pipe must not block heartbeats or runtime shutdown.
    std::thread::spawn(move || {
        let mut out = BufWriter::with_capacity(64 * 1024, io::stdout().lock());
        let mut run = || -> io::Result<()> {
            while let Some(first) = entries.blocking_recv() {
                out.write_all(&first)?;
                for _ in 1..64 {
                    let Ok(line) = entries.try_recv() else { break };
                    out.write_all(&line)?;
                }
                out.flush()?;
            }
            Ok(())
        };
        let _ = finished.send(run());
    });
    (writer, result)
}

/// Writes an empty line every READER_PROBE: once the session reading stdout
/// has ended, the write fails and the helper ends at once (the writer's
/// result), whatever the lease says. A session that is only busy leaves the
/// line in the pipe, and a full channel (stdout backed up) needs no probe.
/// Never returns; dropped with the helper's other tasks.
pub(crate) async fn watch_reader(writer: Writer) {
    let mut every = interval(READER_PROBE);
    every.set_missed_tick_behavior(MissedTickBehavior::Delay);
    loop {
        every.tick().await;
        let _ = writer.try_send(b"\n".to_vec());
    }
}

pub(crate) fn line(value: impl Serialize, capacity: usize) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(capacity);
    serde_json::to_writer(&mut bytes, &value).expect("serializable event");
    bytes.push(b'\n');
    bytes
}

#[derive(Serialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub(crate) enum Delivery<'a> {
    Frame { rseq: u64, envelope: &'a RawValue },
    Notice { rseq: u64, notice: &'a RawValue },
}
