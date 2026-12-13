//! The relay's rooms on disk, with no database: one snapshot and one journal
//! per room under `<data>/rooms/`. A request's changes (room.rs, `Op`) are
//! appended to the journal as one JSON line, and unless they only delete, the
//! request answers once the line is on the disk: a group sync flushes every
//! journal written meanwhile in one go, off the relay's thread (mod.rs,
//! `syncer`), so a busy relay pays one flush per batch, not per message.
//! At start and once the journal grows, the room
//! is written whole to a new snapshot, renamed into place, and the journal
//! starts again. A line cut short by a crash ends the journal, so a request's
//! changes come back all or not at all. Lines that only delete are buffered
//! and written with the next line that must reach the disk, at the sweep or
//! at shutdown: losing one brings back rows every cursor is past. Replaying a journal over the snapshot
//! made from it gives the same room, so a crash between the rename and the
//! truncation loses nothing. A room whose snapshot cannot be read is set aside
//! and the others are served. Tickets live in memory only: they last five
//! minutes, and a restart asks for a new scan.

use std::{
    collections::{BTreeMap, HashMap, HashSet, hash_map::Entry},
    fs::{self, File, OpenOptions},
    io::{self, BufWriter, Write},
    path::{Path, PathBuf},
    rc::Rc,
};

use tokio::sync::Notify;

use serde::{Deserialize, Serialize};

use super::room::{Op, Room, Row};
use super::wire::hex;

/// A journal past this many bytes is folded into a new snapshot.
const COMPACT_AT: u64 = 4 * 1024 * 1024;
/// Relay numbers skipped at each load, as the Worker skips what is left of its
/// reserved block when a room wakes (mailbox.ts). A client never shows a
/// number at or below its cursor, and its next ACK deletes it, so a number
/// given out in a journal tail the disk did not keep must never come again.
pub(crate) const RSEQ_BLOCK: u64 = 1_000;

#[derive(Serialize, Deserialize)]
struct SavedMember {
    hash: String,
    last: u64,
    lost: u64,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    live: bool,
}

#[derive(Serialize, Deserialize)]
struct Snapshot {
    next: u64,
    members: BTreeMap<String, SavedMember>,
    queue: Vec<Row>,
}

/// One journal line: a request's changes, or one change as journals written
/// before 2026-12-09 hold them.
#[derive(Deserialize)]
#[serde(untagged)]
enum Line {
    Changes(Vec<Op>),
    One(Op),
}

/// A room's open journal: buffered lines, its size, and whether it was
/// written since the last sweep (idle ones are closed, so a team relay's
/// open files follow its busy rooms, not all of them).
struct Journal {
    file: BufWriter<File>,
    size: u64,
    used: bool,
}

pub(crate) struct Store {
    root: PathBuf,
    journals: HashMap<String, Journal>,
    /// Rooms whose journal may end in a failed write. A line appended after it
    /// would never be replayed, so their next save writes them whole instead.
    torn: HashSet<String>,
    /// Journals written since the last group sync, and the sync's numbers:
    /// `written` counts lines that must reach the disk, `durable` how many have.
    dirty: HashSet<String>,
    written: u64,
    durable: u64,
    /// Woken when a line waits for the disk.
    pub wanted: Rc<Notify>,
}

fn is_room_id(name: &str) -> bool {
    name.len() == 32 && name.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

pub(super) fn private_dir(path: &Path) -> io::Result<()> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        fs::DirBuilder::new()
            .recursive(true)
            .mode(0o700)
            .create(path)
    }
    #[cfg(not(unix))]
    fs::create_dir_all(path)
}

pub(super) fn open_options() -> OpenOptions {
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        let mut options = OpenOptions::new();
        options.mode(0o600);
        options
    }
    #[cfg(not(unix))]
    OpenOptions::new()
}

/// Makes a rename inside `dir` durable before anything that relies on it. The
/// standard library cannot flush a folder on Windows; NTFS journals the rename.
pub(super) fn sync_dir(dir: &Path) -> io::Result<()> {
    #[cfg(unix)]
    File::open(dir)?.sync_all()?;
    #[cfg(not(unix))]
    let _ = dir;
    Ok(())
}

fn read_if_present(path: &Path) -> io::Result<Option<Vec<u8>>> {
    match fs::read(path) {
        Ok(bytes) => Ok(Some(bytes)),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

impl Store {
    /// Opens the data folder (made if missing) and loads every room in it; a
    /// room whose snapshot cannot be read is set aside.
    pub fn open(data: &Path, now: u64) -> io::Result<(Self, Vec<Room>)> {
        let root = data.join("rooms");
        private_dir(&root)?;
        let mut ids: Vec<String> = fs::read_dir(&root)?
            .filter_map(|entry| {
                let name = entry.ok()?.file_name().into_string().ok()?;
                let (stem, kind) = name.split_once('.')?;
                (is_room_id(stem) && (kind == "json" || kind == "log")).then(|| stem.to_owned())
            })
            .collect();
        ids.sort();
        ids.dedup();
        let mut store = Self {
            root,
            journals: HashMap::new(),
            torn: HashSet::new(),
            dirty: HashSet::new(),
            written: 0,
            durable: 0,
            wanted: Rc::new(Notify::new()),
        };
        let mut rooms = Vec::new();
        for id in ids {
            let (mut room, clean) = match store.read(&id) {
                Ok(read) => read,
                Err(error) if error.kind() == io::ErrorKind::InvalidData => {
                    store.set_aside(&id);
                    continue;
                }
                Err(error) => return Err(error),
            };
            room.expire(now);
            room.report_unsaved();
            if clean {
                // One line keeps the numbering skipped past and what the start
                // changed; every room's is flushed together below.
                room.record_members();
                let mut line = serde_json::to_vec(&room.journal).map_err(io::Error::other)?;
                line.push(b'\n');
                room.journal.clear();
                store.append(&id, &line, false)?;
            } else {
                // A line cut short ends the journal: nothing may follow it.
                room.journal.clear();
                store.compact(&room)?;
            }
            rooms.push(room);
        }
        store.sync_open_journals()?;
        Ok((store, rooms))
    }

    /// Flushes every open journal to the disk at once (`sync_files`): at
    /// start, one flush after another for each room would keep a relay with
    /// thousands of rooms down for minutes on a slow disk.
    fn sync_open_journals(&mut self) -> io::Result<()> {
        let mut files = Vec::with_capacity(self.journals.len());
        for journal in self.journals.values_mut() {
            journal.file.flush()?;
            files.push(journal.file.get_ref().try_clone()?);
        }
        sync_files(&files)
    }

    fn path(&self, id: &str, kind: &str) -> PathBuf {
        self.root.join(format!("{id}.{kind}"))
    }

    /// Reads a room back: its snapshot, its journal up to a line a crash cut
    /// short, then every inbox's numbering a block ahead (`RSEQ_BLOCK`). A
    /// snapshot that is not the relay's JSON fails as `InvalidData`.
    pub fn load(&self, id: &str) -> io::Result<Room> {
        self.read(id).map(|(room, _)| room)
    }

    /// `load`, and whether the journal ended cleanly, so a line may follow it.
    fn read(&self, id: &str) -> io::Result<(Room, bool)> {
        let mut clean = true;
        let mut room = Room::empty(id.to_owned());
        if let Some(bytes) = read_if_present(&self.path(id, "json"))? {
            let saved: Snapshot = serde_json::from_slice(&bytes)
                .map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error))?;
            for (who, member) in saved.members {
                room.apply(Op::Member {
                    id: who,
                    hash: member.hash,
                    last: member.last,
                    lost: member.lost,
                    live: member.live,
                });
            }
            for row in saved.queue {
                room.apply(Op::Put(row));
            }
            room.resume_arrivals(saved.next);
        }
        if let Some(bytes) = read_if_present(&self.path(id, "log"))? {
            clean = bytes.last().is_none_or(|&b| b == b'\n');
            for line in bytes.split(|&b| b == b'\n').filter(|line| !line.is_empty()) {
                // A line cut short ends the journal: no line follows a failed write.
                let Ok(line) = serde_json::from_slice::<Line>(line) else {
                    clean = false;
                    break;
                };
                match line {
                    Line::Changes(ops) => ops.into_iter().for_each(|op| room.apply(op)),
                    Line::One(op) => room.apply(op),
                }
            }
        }
        room.skip_numbers(RSEQ_BLOCK);
        Ok((room, clean))
    }

    /// Renames a room that cannot be read to `.bad`, so one damaged file never
    /// keeps the relay, and every other room, from starting.
    fn set_aside(&self, id: &str) {
        eprintln!(
            "afar-core relay: a room in the data folder could not be read; it was renamed to .bad and the other rooms are served"
        );
        for kind in ["json", "log"] {
            let _ = fs::rename(self.path(id, kind), self.path(id, &format!("{kind}.bad")));
        }
    }

    /// Appends what the room's last request changed as one line, on the disk
    /// before this returns unless it only deletes (`Op::must_sync`); the journal
    /// is folded into a snapshot once it is large. On an error the changes stay
    /// recorded, and the caller reads the room back (mod.rs, `restore`).
    pub fn save(&mut self, room: &mut Room) -> io::Result<()> {
        if room.journal.is_empty() {
            return Ok(());
        }
        if self.torn.contains(&room.id) {
            self.compact(room)?;
            self.torn.remove(&room.id);
            room.journal.clear();
            return Ok(());
        }
        let mut line = serde_json::to_vec(&room.journal).map_err(io::Error::other)?;
        line.push(b'\n');
        let sync = room.journal.iter().any(Op::must_sync);
        match self.append(&room.id, &line, sync) {
            Ok(size) => {
                room.journal.clear();
                // A fold that fails leaves the snapshot and journal as one room,
                // and these changes are in the journal already.
                if size > COMPACT_AT {
                    let _ = self.compact(room);
                }
                Ok(())
            }
            Err(error) => {
                self.journals.remove(&room.id);
                self.torn.insert(room.id.clone());
                Err(error)
            }
        }
    }

    /// Appends one line to a room's journal; returns the journal's size. A
    /// line that need not reach the disk yet stays in the buffer.
    fn append(&mut self, id: &str, line: &[u8], sync: bool) -> io::Result<u64> {
        let journal = match self.journals.entry(id.to_owned()) {
            Entry::Occupied(entry) => entry.into_mut(),
            Entry::Vacant(entry) => {
                let path = self.root.join(format!("{id}.log"));
                let file = open_options().create(true).append(true).open(path)?;
                let size = file.metadata()?.len();
                entry.insert(Journal {
                    file: BufWriter::new(file),
                    size,
                    used: true,
                })
            }
        };
        journal.used = true;
        journal.file.write_all(line)?;
        // To the system now; to the disk at the next group sync.
        if sync {
            journal.file.flush()?;
        }
        journal.size += line.len() as u64;
        let size = journal.size;
        if sync {
            self.dirty.insert(id.to_owned());
            self.written += 1;
            self.wanted.notify_one();
        }
        Ok(size)
    }

    /// How many lines that must reach the disk were written; a request that
    /// wrote one answers once `durable` reaches this.
    pub fn written(&self) -> u64 {
        self.written
    }

    pub fn durable(&self) -> u64 {
        self.durable
    }

    /// The journals to flush to the disk for every line written so far, and
    /// the count they make durable. A handle that cannot be shared is flushed here.
    pub fn begin_sync(&mut self) -> io::Result<Option<(Vec<File>, u64)>> {
        if self.durable >= self.written {
            return Ok(None);
        }
        let mut files = Vec::new();
        for id in std::mem::take(&mut self.dirty) {
            let Some(journal) = self.journals.get(&id) else {
                continue;
            };
            match journal.file.get_ref().try_clone() {
                Ok(file) => files.push(file),
                Err(_) => journal.file.get_ref().sync_data()?,
            }
        }
        Ok(Some((files, self.written)))
    }

    /// Records that a group sync up to `upto` reached the disk.
    pub fn synced(&mut self, upto: u64) {
        self.durable = self.durable.max(upto);
    }

    /// Flushes every journal to the disk now, at shutdown.
    pub fn sync_all(&mut self) -> io::Result<()> {
        for journal in self.journals.values_mut() {
            journal.file.flush()?;
            journal.file.get_ref().sync_data()?;
        }
        self.dirty.clear();
        self.durable = self.written;
        Ok(())
    }

    /// Writes every buffered line and closes the journals not written since
    /// the last call, except one a group sync still has to flush. A journal
    /// that fails is written whole at its room's next save, as after a failed
    /// append.
    pub fn flush(&mut self) {
        let mut failed = Vec::new();
        let dirty = &self.dirty;
        self.journals.retain(|id, journal| {
            if journal.file.flush().is_err() {
                failed.push(id.clone());
                return false;
            }
            std::mem::take(&mut journal.used) || dirty.contains(id)
        });
        self.torn.extend(failed);
    }

    /// Open journals, for the relay's count of open files.
    pub fn open_journals(&self) -> usize {
        self.journals.len()
    }

    /// Writes the room whole, renames it into place, then empties its journal.
    pub fn compact(&mut self, room: &Room) -> io::Result<()> {
        let snapshot = Snapshot {
            next: room.next_arrival(),
            members: room
                .members()
                .map(|(who, m)| {
                    (
                        who.clone(),
                        SavedMember {
                            hash: hex(&m.hash),
                            last: m.last.max(m.reserved),
                            lost: m.lost,
                            live: m.live,
                        },
                    )
                })
                .collect(),
            queue: room.rows().cloned().collect(),
        };
        let fresh = self.path(&room.id, "json.new");
        {
            let mut file = open_options()
                .create(true)
                .write(true)
                .truncate(true)
                .open(&fresh)?;
            serde_json::to_writer(&mut file, &snapshot).map_err(io::Error::other)?;
            file.sync_all()?;
        }
        fs::rename(&fresh, self.path(&room.id, "json"))?;
        // The new snapshot must outlast a power cut before the journal goes.
        sync_dir(&self.root)?;
        self.journals.remove(&room.id);
        // The snapshot holds what the journal waited to flush.
        self.dirty.remove(&room.id);
        let journal = open_options()
            .create(true)
            .write(true)
            .truncate(true)
            .open(self.path(&room.id, "log"))?;
        journal.sync_all()?;
        Ok(())
    }

    /// Makes every later write to a room's journal fail, as a full disk would.
    #[cfg(test)]
    pub(super) fn fail_writes(&mut self, id: &str) {
        let read_only = File::open(self.path(id, "log")).unwrap();
        let journal = Journal {
            file: BufWriter::new(read_only),
            size: 0,
            used: true,
        };
        self.journals.insert(id.to_owned(), journal);
    }
}

/// Flushes files to the disk side by side, up to 16 at once: a file system
/// commits flushes that wait together in one go (ext4's journal does), where
/// one after another each waits for its own commit.
pub(crate) fn sync_files(files: &[File]) -> io::Result<()> {
    if files.len() < 2 {
        return files.iter().try_for_each(File::sync_data);
    }
    let share = files.len().div_ceil(files.len().min(16));
    std::thread::scope(|scope| {
        let lanes: Vec<_> = files
            .chunks(share)
            .map(|chunk| scope.spawn(move || chunk.iter().try_for_each(File::sync_data)))
            .collect();
        lanes.into_iter().try_for_each(|lane| {
            lane.join()
                .unwrap_or_else(|_| Err(io::Error::other("a flush failed")))
        })
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::relay::room::HOST;
    use serde_json::json;

    const NOW: u64 = 1_000_000_000_000;

    fn send(room: &mut Room, seq: u64) {
        let value = json!({"v": 1, "room": room.id, "seq": seq, "to": "phone", "from": HOST, "iv": "iv", "ct": "ct"});
        room.receive(HOST, &value, NOW, &HashSet::new(), true)
            .unwrap();
    }

    fn log_of(dir: &Path, id: &str) -> PathBuf {
        dir.join("rooms").join(format!("{id}.log"))
    }

    #[test]
    fn a_room_survives_a_restart_and_a_torn_journal_line() {
        let dir = tempfile::tempdir().unwrap();
        let id = "b".repeat(32);
        {
            let (mut store, rooms) = Store::open(dir.path(), NOW).unwrap();
            assert!(rooms.is_empty());
            let mut room = Room::create(id.clone(), [1; 32]);
            room.add_device("phone".into(), [2; 32]).unwrap();
            send(&mut room, 1);
            send(&mut room, 2);
            room.ack("phone", 1, NOW);
            store.save(&mut room).unwrap();
        }
        let log = log_of(dir.path(), &id);
        let mut file = OpenOptions::new().append(true).open(&log).unwrap();
        file.write_all(br#"[{"q":{"arrival":9"#).unwrap();
        drop(file);
        let (mut store, mut rooms) = Store::open(dir.path(), NOW).unwrap();
        let mut room = rooms.pop().unwrap();
        assert_eq!(room.id, id);
        assert!(room.authorize("phone", &[2; 32]).is_ok());
        let page = room.read("phone", 0, NOW);
        assert_eq!(page.messages.len(), 1);
        assert_eq!(page.messages[0]["rseq"], 2);
        // The torn line is gone with the compaction at start, and new rows count on a block ahead.
        assert_eq!(fs::metadata(&log).unwrap().len(), 0);
        send(&mut room, 3);
        store.save(&mut room).unwrap();
        drop(store);
        let (_, mut rooms) = Store::open(dir.path(), NOW).unwrap();
        let room = rooms.pop().unwrap();
        let rseqs: Vec<u64> = room.rows().map(|r| r.rseq).collect();
        assert_eq!(rseqs, [2, 2 + RSEQ_BLOCK + 1]);
    }

    #[test]
    fn a_journal_tail_the_disk_lost_never_gives_a_number_out_twice() {
        let dir = tempfile::tempdir().unwrap();
        let id = "d".repeat(32);
        {
            let (mut store, _) = Store::open(dir.path(), NOW).unwrap();
            let mut room = Room::create(id.clone(), [1; 32]);
            room.add_device("phone".into(), [2; 32]).unwrap();
            store.save(&mut room).unwrap();
            for seq in 1..=5 {
                send(&mut room, seq);
                store.save(&mut room).unwrap();
            }
            // The phone saw 1 to 5 and acknowledged them all.
            room.ack("phone", 5, NOW);
            store.save(&mut room).unwrap();
        }
        // A power cut keeps only the room and the first two sends.
        let log = log_of(dir.path(), &id);
        let text = fs::read_to_string(&log).unwrap();
        let kept: Vec<&str> = text.lines().take(3).collect();
        fs::write(&log, kept.join("\n") + "\n").unwrap();
        let (_, mut rooms) = Store::open(dir.path(), NOW).unwrap();
        let mut room = rooms.pop().unwrap();
        send(&mut room, 6);
        let page = room.read("phone", 5, NOW);
        assert_eq!(page.messages.len(), 1);
        assert!(page.messages[0]["rseq"].as_u64().unwrap() > 5);
    }

    #[test]
    fn a_failed_write_keeps_the_changes_and_the_next_save_writes_the_room_whole() {
        let dir = tempfile::tempdir().unwrap();
        let id = "e".repeat(32);
        let (mut store, _) = Store::open(dir.path(), NOW).unwrap();
        let mut room = Room::create(id.clone(), [1; 32]);
        room.add_device("phone".into(), [2; 32]).unwrap();
        send(&mut room, 1);
        store.save(&mut room).unwrap();
        store.fail_writes(&id);
        send(&mut room, 2);
        assert!(store.save(&mut room).is_err());
        assert!(
            !room.journal.is_empty(),
            "the changes were dropped before they were written"
        );
        // What a write cut short by a full disk leaves at the end of the journal.
        let log = log_of(dir.path(), &id);
        let mut file = OpenOptions::new().append(true).open(&log).unwrap();
        file.write_all(br#"[{"q":{"arr"#).unwrap();
        drop(file);
        send(&mut room, 3);
        store.save(&mut room).unwrap();
        assert!(room.journal.is_empty());
        assert_eq!(fs::metadata(&log).unwrap().len(), 0);
        send(&mut room, 4);
        store.save(&mut room).unwrap();
        drop(store);
        let (_, rooms) = Store::open(dir.path(), NOW).unwrap();
        let seqs: Vec<Option<u64>> = rooms[0].rows().map(|r| r.seq).collect();
        assert_eq!(seqs, [Some(1), Some(2), Some(3), Some(4)]);
    }

    #[test]
    fn a_journal_read_over_a_newer_snapshot_never_gives_a_number_out_twice() {
        let dir = tempfile::tempdir().unwrap();
        let id = "f".repeat(32);
        let (mut store, _) = Store::open(dir.path(), NOW).unwrap();
        let mut room = Room::create(id.clone(), [1; 32]);
        room.add_device("phone".into(), [2; 32]).unwrap();
        send(&mut room, 1);
        store.save(&mut room).unwrap();
        let log = log_of(dir.path(), &id);
        let journal = fs::read(&log).unwrap();
        // Read back after a failed write, numbered on, then folded; the journal's
        // truncation did not reach the disk.
        let mut room = store.load(&id).unwrap();
        send(&mut room, 2);
        store.compact(&room).unwrap();
        fs::write(&log, &journal).unwrap();
        drop(store);
        let (_, mut rooms) = Store::open(dir.path(), NOW).unwrap();
        let mut room = rooms.pop().unwrap();
        send(&mut room, 3);
        let mut rseqs: Vec<u64> = room.rows().map(|r| r.rseq).collect();
        rseqs.dedup();
        assert_eq!(rseqs.len(), 3, "{rseqs:?}");
    }

    #[test]
    fn journals_written_one_change_per_line_still_load() {
        let dir = tempfile::tempdir().unwrap();
        let id = "a".repeat(32);
        let mut room = Room::create(id.clone(), [1; 32]);
        room.add_device("phone".into(), [2; 32]).unwrap();
        send(&mut room, 1);
        let mut lines = Vec::new();
        for op in room.journal.drain(..) {
            serde_json::to_writer(&mut lines, &op).unwrap();
            lines.push(b'\n');
        }
        fs::create_dir_all(dir.path().join("rooms")).unwrap();
        fs::write(log_of(dir.path(), &id), lines).unwrap();
        let (_, rooms) = Store::open(dir.path(), NOW).unwrap();
        assert!(rooms[0].authorize("phone", &[2; 32]).is_ok());
        assert_eq!(rooms[0].read("phone", 0, NOW).messages.len(), 1);
    }

    #[test]
    fn a_room_that_cannot_be_read_is_set_aside_and_the_others_are_served() {
        let dir = tempfile::tempdir().unwrap();
        let ids = ["1".repeat(32), "2".repeat(32), "3".repeat(32)];
        {
            let (mut store, _) = Store::open(dir.path(), NOW).unwrap();
            for id in &ids {
                let room = Room::create(id.clone(), [1; 32]);
                store.compact(&room).unwrap();
            }
        }
        let snapshot = |id: &str, kind: &str| dir.path().join("rooms").join(format!("{id}.{kind}"));
        fs::write(snapshot(&ids[0], "json"), "not json").unwrap();
        let whole = fs::read(snapshot(&ids[2], "json")).unwrap();
        fs::write(snapshot(&ids[2], "json"), &whole[..whole.len() / 2]).unwrap();
        let (_, rooms) = Store::open(dir.path(), NOW).unwrap();
        let loaded: Vec<&str> = rooms.iter().map(|r| r.id.as_str()).collect();
        assert_eq!(loaded, [ids[1].as_str()]);
        for id in [&ids[0], &ids[2]] {
            assert!(!snapshot(id, "json").exists());
            assert!(snapshot(id, "json.bad").exists());
            assert!(snapshot(id, "log.bad").exists());
        }
        // Set aside once: the next start finds only the room that reads.
        assert_eq!(Store::open(dir.path(), NOW).unwrap().1.len(), 1);
    }

    #[test]
    fn each_start_keeps_the_numbers_it_skipped_without_rewriting_the_room() {
        let dir = tempfile::tempdir().unwrap();
        let id = "9".repeat(32);
        {
            let (mut store, _) = Store::open(dir.path(), NOW).unwrap();
            let mut room = Room::create(id.clone(), [1; 32]);
            room.add_device("phone".into(), [2; 32]).unwrap();
            send(&mut room, 1);
            store.save(&mut room).unwrap();
        }
        let snapshot = dir.path().join("rooms").join(format!("{id}.json"));
        let next_number = |dir: &Path| {
            let (_, mut rooms) = Store::open(dir, NOW).unwrap();
            let mut room = rooms.pop().unwrap();
            send(&mut room, 9);
            room.rows().map(|r| r.rseq).max().unwrap()
        };
        // Started twice with nothing sent between: the second skips past the first's block.
        let first = next_number(dir.path());
        let second = next_number(dir.path());
        assert!(first > RSEQ_BLOCK);
        assert!(second > first + RSEQ_BLOCK - 1, "{first} then {second}");
        assert!(!snapshot.exists(), "no start rewrote the room");
    }

    #[test]
    fn a_group_of_files_is_flushed_side_by_side_and_an_empty_one_is_nothing() {
        let dir = tempfile::tempdir().unwrap();
        assert!(sync_files(&[]).is_ok());
        let files: Vec<File> = (0..40)
            .map(|n| {
                let mut file = File::create(dir.path().join(format!("{n}.log"))).unwrap();
                file.write_all(
                    b"line
",
                )
                .unwrap();
                file
            })
            .collect();
        assert!(sync_files(&files[..1]).is_ok());
        assert!(sync_files(&files).is_ok());
    }

    #[test]
    fn expired_rows_are_dropped_at_start() {
        let dir = tempfile::tempdir().unwrap();
        let (mut store, _) = Store::open(dir.path(), NOW).unwrap();
        let mut room = Room::create("c".repeat(32), [1; 32]);
        room.add_device("phone".into(), [2; 32]).unwrap();
        send(&mut room, 1);
        store.save(&mut room).unwrap();
        drop(store);
        let (_, rooms) = Store::open(dir.path(), NOW + super::super::room::DAY).unwrap();
        assert_eq!(rooms[0].rows().count(), 0);
    }
}
