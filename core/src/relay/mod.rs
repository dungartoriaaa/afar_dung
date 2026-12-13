//! `afar-core relay serve`: the relay's HTTP and WebSocket API (`relay/src`,
//! a Cloudflare Worker) on this computer, for a person who wants no server at
//! all (docs/no-server.md), or on a team's own server with `--team`
//! (docs/deploy.md). The same paths, JSON and refusals; rooms kept in a
//! folder (store.rs); no shared budget, so polls always say `ok`; no TURN.
//! By default it listens on 127.0.0.1 only: Tailscale Funnel or a tunnel is
//! what gives it the https address a phone needs, and rooms are made only by
//! a program on this computer that holds the local secret (secret.rs),
//! straight to the loopback port (api.rs, `is_local`), so a stranger cannot
//! store anything here. With `--team` it listens where `--bind` says, and
//! computers elsewhere make rooms too, within per-address limits (limits.rs)
//! and with the required access key. A helper built with the phone app
//! inside also serves the app on the relay's address (app.rs), so the pairing
//! QR can open it there. `RELAY_ACCESS_KEY` in its environment also asks for
//! that key to make a room (access.rs). Messages to a phone that is watching
//! go out at once and stay in memory until it acknowledges them (held.rs).

mod access;
mod api;
pub(crate) mod app;
mod held;
mod home;
mod limits;
mod options;
mod peer;
mod room;
mod secret;
mod socket;
mod store;
mod wire;

use std::{
    cell::RefCell,
    collections::{HashMap, HashSet},
    ffi::OsString,
    io::Write,
    net::{IpAddr, SocketAddr},
    process::ExitCode,
    rc::Rc,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use serde_json::{Value, json};
use tokio::{
    net::TcpListener,
    sync::{Notify, watch},
};

use access::AccessKey;
use app::App;
use held::Need;
use limits::Limits;
use options::{Caps, PERSONAL, ROOMS_PER_HOUR, ROOMS_PER_HOUR_WITH_KEY};
use room::{Page, Received, Room};
use secret::LocalSecret;
use socket::Socket;
use store::Store;
use wire::{Checked, fail};

pub(crate) type Shared = Rc<RefCell<Relay>>;

/// How often expired rows and tickets are swept, as the Worker's alarm would.
const SWEEP: Duration = Duration::from_secs(30);
/// How often held mail is checked for phones that did not acknowledge it.
const SETTLE: Duration = Duration::from_secs(1);
/// How long requests answering and sockets sending their close frames get at shutdown.
pub(crate) const CLOSING: Duration = Duration::from_millis(300);
/// Open files besides sockets and journals: the listener, the data folder,
/// standard streams and the runtime's own.
const OTHER_FILES: u64 = 64;
/// Connections the open files allowed keep before rooms give up any of theirs.
const KEPT_CONNECTIONS: usize = 256;
/// The fewest connections a relay serves with: fewer, and a computer and its
/// phones could hold every one while the rest wait with no answer.
const MIN_CONNECTIONS: usize = 16;
/// What macOS takes as the open files limit when it refuses the hard limit
/// (above `kern.maxfilesperproc`, or unlimited): `OPEN_MAX`.
#[cfg(unix)]
const OPEN_MAX: u64 = 10_240;

pub(crate) fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}

pub(crate) async fn run(args: impl Iterator<Item = OsString>) -> ExitCode {
    match serve(args).await {
        Ok(()) => ExitCode::SUCCESS,
        Err(message) => {
            eprintln!("afar-core relay: {message}");
            ExitCode::FAILURE
        }
    }
}

async fn serve(args: impl Iterator<Item = OsString>) -> Result<(), String> {
    let options = options::parse(args, |name| std::env::var(name).ok())?;
    let access_key = AccessKey::for_mode(options.team, std::env::var("RELAY_ACCESS_KEY"))?;
    let (store, rooms) = Store::open(&options.data, now())
        .map_err(|_| "the data folder could not be read or written")?;
    let secret = LocalSecret::open(&options.data)
        .map_err(|_| "the local secret in the data folder could not be read or written")?;
    let listener = TcpListener::bind((options.bind, options.port))
        .await
        .map_err(|_| "the address or port is in use or not allowed")?;
    let address = listener
        .local_addr()
        .map_err(|_| "the listener has no address")?;
    let caps = fit_open_files(options.caps)?;
    let ready = json!({"type": "ready", "port": address.port(), "address": address.ip().to_string(),
        "version": env!("CARGO_PKG_VERSION"), "maxRooms": caps.rooms, "maxConnections": caps.connections});
    // Nobody may be reading stdout (a login item): the relay runs on regardless.
    let _ = writeln!(std::io::stdout(), "{ready}").and_then(|()| std::io::stdout().flush());
    let mut relay = Relay::new(store, rooms, options.origins, address.port(), secret);
    relay.app = App::bundled();
    let default_rate = if access_key.is_some() {
        ROOMS_PER_HOUR_WITH_KEY
    } else {
        ROOMS_PER_HOUR
    };
    relay.limits = Limits::new(
        options.rooms_per_hour.unwrap_or(default_rate),
        access_key.is_some(),
    );
    relay.access_key = access_key;
    relay.team = options.team;
    relay.caps = caps;
    relay.trusted_proxies = options.trusted_proxies;
    let shared = Rc::new(RefCell::new(relay));
    tokio::task::spawn_local(sweep(Rc::clone(&shared)));
    tokio::task::spawn_local(settle(Rc::clone(&shared)));
    api::serve(listener, shared, stopped())
        .await
        .map_err(|_| "the listener failed".into())
}

/// Flushes journals to the disk in groups, off the relay's thread, and lets
/// the requests that wrote them answer (store.rs). A flush that fails stops
/// the relay: what the disk holds is no longer known, and a service manager
/// starts it again from the disk.
pub(crate) async fn syncer(shared: Shared) {
    let wanted = Rc::clone(&shared.borrow().store.wanted);
    loop {
        wanted.notified().await;
        loop {
            let batch = shared.borrow_mut().store.begin_sync();
            let (files, upto) = match batch {
                Ok(Some(batch)) => batch,
                Ok(None) => break,
                Err(_) => fail_to_disk(),
            };
            let flushed = tokio::task::spawn_blocking(move || store::sync_files(&files)).await;
            if !matches!(flushed, Ok(Ok(()))) {
                fail_to_disk();
            }
            shared.borrow_mut().durable(upto);
        }
    }
}

fn fail_to_disk() -> ! {
    eprintln!(
        "afar-core relay: the data folder could not be flushed to the disk; stopping so it starts again from the disk"
    );
    std::process::exit(1);
}

/// Waits until everything written so far is on the disk.
pub(crate) async fn stored(shared: &Shared) {
    let (needs, mut durable) = {
        let relay = shared.borrow();
        (relay.store.written(), relay.durable.subscribe())
    };
    let _ = durable.wait_for(|done| *done >= needs).await;
}

/// Waits until every receipt's need is met: its lines on the disk, and a
/// held message acknowledged by its phone or stored (held.rs).
pub(crate) async fn delivered(shared: &Shared, needs: &[Need]) {
    let (mut durable, mut settled) = {
        let relay = shared.borrow();
        (relay.durable.subscribe(), relay.settled.subscribe())
    };
    loop {
        let done = shared.borrow().store.durable();
        if needs.iter().all(|need| need.is_met(done)) {
            return;
        }
        tokio::select! {
            _ = durable.changed() => {}
            _ = settled.changed() => {}
        }
    }
}

/// Fits the caps to the files this process may open: the soft limit raised
/// to the hard one first (a shell's `ulimit -n` is often 1024 on Linux and
/// 256 on macOS), then rooms and connections within what it allows, with a
/// line saying what was lowered. Too few for a relay to serve is an error.
fn fit_open_files(caps: Caps) -> Result<Caps, String> {
    let limit = raise_open_files();
    let fitted = fit(caps, limit)?;
    if fitted != caps {
        eprintln!(
            "afar-core relay: {} open files allowed; rooms capped at {} and connections at {} (raise LimitNOFILE or ulimit -n)",
            limit.unwrap_or_default(),
            fitted.rooms,
            fitted.connections
        );
    }
    Ok(fitted)
}

/// Raises the soft open files limit to the hard one, or to `OPEN_MAX` where
/// macOS refuses that; answers the limit now, `None` for no limit.
#[cfg(unix)]
fn raise_open_files() -> Option<u64> {
    use rustix::process::{Resource, Rlimit, getrlimit, setrlimit};
    let limits = getrlimit(Resource::Nofile);
    let current = limits.current?;
    let hard = limits.maximum.unwrap_or(u64::MAX);
    for soft in [limits.maximum, Some(OPEN_MAX.min(hard))] {
        if soft.is_some_and(|soft| soft <= current) {
            continue;
        }
        let raised = Rlimit {
            current: soft,
            maximum: limits.maximum,
        };
        if setrlimit(Resource::Nofile, raised).is_ok() {
            break;
        }
    }
    getrlimit(Resource::Nofile).current
}

/// Windows has no soft open files limit to raise or fit.
#[cfg(not(unix))]
fn raise_open_files() -> Option<u64> {
    None
}

/// Rooms and connections within `limit` open files (`None`: no limit). Each
/// room may keep its journal open and each connection is a socket, so they
/// share what the relay's own files leave. Rooms give way first while
/// connections can keep `KEPT_CONNECTIONS`; a smaller budget is split, at
/// least a quarter to rooms. Fewer than `MIN_CONNECTIONS` is refused: one
/// computer and its phones could hold every slot, and the rest would wait
/// with no error.
fn fit(caps: Caps, limit: Option<u64>) -> Result<Caps, String> {
    let Some(limit) = limit else {
        return Ok(caps);
    };
    let budget = usize::try_from(limit.saturating_sub(OTHER_FILES)).unwrap_or(usize::MAX);
    if caps.rooms.saturating_add(caps.connections) <= budget {
        return Ok(caps);
    }
    let kept = caps
        .connections
        .min(KEPT_CONNECTIONS)
        .min(budget - budget / 4);
    let connections = budget.saturating_sub(caps.rooms).max(kept);
    if connections < MIN_CONNECTIONS {
        return Err(format!(
            "only {limit} open files allowed, too few for {MIN_CONNECTIONS} connections; \
             raise it with `ulimit -n 4096` before starting, or LimitNOFILE= in its systemd unit"
        ));
    }
    Ok(Caps {
        rooms: (budget - connections).min(caps.rooms),
        connections,
    })
}

/// Ctrl+C, or SIGTERM from a service manager.
async fn stopped() {
    #[cfg(unix)]
    {
        use tokio::signal::unix::{SignalKind, signal};
        if let Ok(mut term) = signal(SignalKind::terminate()) {
            tokio::select! {
                _ = term.recv() => {},
                _ = tokio::signal::ctrl_c() => {},
            }
            return;
        }
    }
    let _ = tokio::signal::ctrl_c().await;
}

async fn sweep(shared: Shared) {
    loop {
        tokio::time::sleep(SWEEP).await;
        shared.borrow_mut().sweep(now());
    }
}

async fn settle(shared: Shared) {
    loop {
        tokio::time::sleep(SETTLE).await;
        shared.borrow_mut().settle(now());
    }
}

pub(crate) struct Relay {
    rooms: HashMap<String, Room>,
    /// Which room holds each open pairing ticket (the Worker's global directory).
    directory: HashMap<String, String>,
    origins: Vec<String>,
    store: Store,
    sockets: HashMap<String, Vec<Rc<Socket>>>,
    waits: HashMap<String, Rc<Notify>>,
    port: u16,
    secret: LocalSecret,
    /// The phone app this relay serves on its own address, if it carries one.
    app: Option<App>,
    /// Set from `RELAY_ACCESS_KEY`: making a room then needs it too.
    access_key: Option<AccessKey>,
    /// `--team`: computers elsewhere make rooms here.
    team: bool,
    caps: Caps,
    limits: Limits,
    trusted_proxies: Vec<IpAddr>,
    /// Connections open now (api.rs), for the health answer.
    connections: usize,
    /// Lines on the disk (store.rs), for requests waiting to answer.
    durable: watch::Sender<u64>,
    /// Sockets with receipts waiting, by room.
    receipts_waiting: HashMap<String, Vec<Rc<Socket>>>,
    /// Counts held messages' receipts let go, for HTTP senders waiting on them.
    settled: watch::Sender<u64>,
}

impl Relay {
    fn new(
        store: Store,
        rooms: Vec<Room>,
        origins: Vec<String>,
        port: u16,
        secret: LocalSecret,
    ) -> Self {
        Self {
            rooms: rooms
                .into_iter()
                .map(|room| (room.id.clone(), room))
                .collect(),
            directory: HashMap::new(),
            origins,
            store,
            sockets: HashMap::new(),
            waits: HashMap::new(),
            port,
            secret,
            app: None,
            access_key: None,
            team: false,
            caps: PERSONAL,
            limits: Limits::new(ROOMS_PER_HOUR, false),
            trusted_proxies: Vec::new(),
            connections: 0,
            durable: watch::Sender::new(0),
            receipts_waiting: HashMap::new(),
            settled: watch::Sender::new(0),
        }
    }

    /// A group sync reached the disk: requests and receipts waiting for it go.
    fn durable(&mut self, upto: u64) {
        self.store.synced(upto);
        let durable = self.store.durable();
        self.durable.send_replace(durable);
        self.receipts_waiting.retain(|_, sockets| {
            sockets.retain(|socket| socket.release(durable));
            !sockets.is_empty()
        });
    }

    /// Held messages in `room` were acknowledged: their receipts may go.
    fn settled_in(&mut self, room: &str) {
        self.settled.send_modify(|n| *n += 1);
        let durable = self.store.durable();
        if let Some(sockets) = self.receipts_waiting.get_mut(room) {
            sockets.retain(|socket| socket.release(durable));
            if sockets.is_empty() {
                self.receipts_waiting.remove(room);
            }
        }
    }

    /// Sends a receipt on `socket` once `need` is met, after any before it.
    fn receipt(&mut self, room: &str, socket: &Rc<Socket>, need: Need, text: String) {
        if socket.receipt(need, self.store.durable(), text) {
            self.receipts_waiting
                .entry(room.to_owned())
                .or_default()
                .push(Rc::clone(socket));
        }
    }

    fn allows(&self, origin: &str) -> bool {
        self.origins.iter().any(|allowed| allowed == origin)
    }

    fn info(&self) -> Value {
        let mut info = json!({
            "afar": 1,
            "version": env!("CARGO_PKG_VERSION"),
            "origins": self.origins,
            "keyRequired": self.access_key.is_some(),
        });
        if let Some(app) = &self.app {
            info["app"] = app.info().clone();
        }
        info
    }

    /// For a health check: the relay answers and how full it is.
    fn health(&self) -> Value {
        json!({
            "ok": true,
            "version": env!("CARGO_PKG_VERSION"),
            "rooms": self.rooms.len(),
            "maxRooms": self.caps.rooms,
            "connections": self.connections,
            "maxConnections": self.caps.connections,
            "openJournals": self.store.open_journals(),
        })
    }

    /// The source address a per-address limit counts for this request.
    fn source(&self, peer: SocketAddr, headers: &hyper::HeaderMap) -> IpAddr {
        peer::source(peer::client(peer.ip(), headers, &self.trusted_proxies))
    }

    fn room(&mut self, id: &str) -> Checked<&mut Room> {
        self.rooms.get_mut(id).ok_or(wire::NOT_FOUND)
    }

    fn create_room(&mut self, id: String, computer: [u8; 32]) -> Checked<()> {
        wire::require(!self.rooms.contains_key(&id), fail(409, "room-exists"))?;
        wire::require(self.rooms.len() < self.caps.rooms, fail(409, "room-cap"))?;
        let mut room = Room::create(id.clone(), computer);
        self.store
            .save(&mut room)
            .map_err(|_| fail(500, "relay-error"))?;
        self.rooms.insert(id, room);
        Ok(())
    }

    /// Writes what the last change to a room recorded. When the write fails
    /// the request is refused and the room put back as the disk holds it, so
    /// nothing refused is shown or numbered on.
    fn save(&mut self, id: &str) -> Checked<()> {
        let Some(room) = self.rooms.get_mut(id) else {
            return Ok(());
        };
        if self.store.save(room).is_ok() {
            return Ok(());
        }
        eprintln!("afar-core relay: a room could not be written to the data folder");
        self.restore(id);
        Err(fail(500, "relay-error"))
    }

    /// Reads a room back from the data folder in place of the one in memory,
    /// keeping its pairing tickets and held mail, which are kept nowhere else.
    fn restore(&mut self, id: &str) {
        let Ok(mut room) = self.store.load(id) else {
            // Serving on from a room the disk no longer matches would number mail twice.
            eprintln!(
                "afar-core relay: a room could not be read back from the data folder; stopping so it starts again from the disk"
            );
            std::process::exit(1);
        };
        if let Some(old) = self.rooms.remove(id) {
            room.keep_memory(old);
        }
        self.rooms.insert(id.to_owned(), room);
    }

    fn waiter(&mut self, room: &str, key: &str) -> Rc<Notify> {
        Rc::clone(self.waits.entry(format!("{room}/{key}")).or_default())
    }

    fn wake(&self, room: &str, key: &str) {
        if let Some(waiting) = self.waits.get(&format!("{room}/{key}")) {
            waiting.notify_waiters();
        }
    }

    fn read(&self, room: &str, who: &str, after: u64) -> Page {
        self.rooms
            .get(room)
            .map_or_else(Page::default, |r| r.read(who, after, now()))
    }

    /// Sends a socket the next page of its inbox; one page in flight bounds
    /// reconnect buffering on slow phones. A socket sent everything stored is
    /// live: new mail goes to it at once.
    fn flush(&self, room: &str, socket: &Socket) {
        let Some(who) = socket.member() else { return };
        if !socket.is_open() {
            return;
        }
        let page = self.read(room, &who, socket.cursor());
        for frame in page.frames() {
            socket.send(frame.to_string());
            socket.sent(frame["rseq"].as_u64().unwrap_or_default());
        }
        socket.set_live(!page.more);
    }

    fn sockets(&self, room: &str) -> impl Iterator<Item = &Rc<Socket>> {
        self.sockets.get(room).into_iter().flatten()
    }

    /// Members whose every open socket was sent everything stored, with no
    /// stored mail waiting after them: their new mail can go at once.
    fn live_members(&self, room: &str) -> HashSet<String> {
        let mut cursors: HashMap<String, Option<u64>> = HashMap::new();
        for socket in self.sockets(room).filter(|s| s.is_open()) {
            let Some(who) = socket.member() else { continue };
            let entry = cursors.entry(who).or_insert(Some(u64::MAX));
            *entry = entry
                .filter(|_| socket.is_live())
                .map(|lowest| lowest.min(socket.cursor()));
        }
        let Some(stored) = self.rooms.get(room) else {
            return HashSet::new();
        };
        let now = now();
        cursors
            .into_iter()
            .filter_map(|(who, cursor)| {
                cursor
                    .filter(|after| !stored.waiting(&who, *after, now))
                    .map(|_| who)
            })
            .collect()
    }

    /// Wakes long polls and idle or live sockets of each member whose inbox changed.
    fn notify<'a>(&self, room: &str, affected: impl IntoIterator<Item = &'a String>) {
        for who in affected {
            self.wake(room, who);
            for socket in self.sockets(room) {
                if socket.member().as_deref() == Some(who.as_str())
                    && (socket.pending() == 0 || socket.is_live())
                {
                    self.flush(room, socket);
                }
            }
        }
    }

    /// Sends live frames to their members' sockets.
    fn deliver(&self, room: &str, frames: &[room::Live]) {
        for frame in frames {
            for socket in self.sockets(room) {
                if socket.is_open() && socket.member().as_deref() == Some(frame.to.as_str()) {
                    socket.send(frame.text.clone());
                    socket.sent(frame.rseq);
                }
            }
        }
    }

    /// One send or ack from a member, over HTTP or its socket; the receipts to
    /// answer, each with what it waits for.
    fn receive(
        &mut self,
        room: &str,
        sender: &str,
        input: &Value,
        over_socket: bool,
    ) -> Checked<Vec<(Value, Need)>> {
        let live = self.live_members(room);
        let received = self
            .room(room)?
            .receive(sender, input, now(), &live, over_socket)?;
        self.save(room)?;
        match received {
            Received::Ack(through, released) => {
                if released {
                    self.settled_in(room);
                }
                for socket in self.sockets(room) {
                    if socket.member().as_deref() == Some(sender) && through >= socket.pending() {
                        socket.acknowledged();
                        self.flush(room, socket);
                    }
                }
                Ok(Vec::new())
            }
            Received::Stored {
                receipts,
                affected,
                live,
            } => {
                self.deliver(room, &live);
                self.notify(room, &affected);
                if self.rooms.get(room).is_some_and(|r| r.held_over_cap()) {
                    self.spill_all(room);
                }
                let durable = self.store.written();
                Ok(receipts
                    .into_iter()
                    .map(|r| {
                        (
                            r.value,
                            Need {
                                durable,
                                held: r.held,
                            },
                        )
                    })
                    .collect())
            }
        }
    }

    /// Stores what is held for `who` and sends any stored mail its sockets
    /// lack; the held messages' receipts go once that is on the disk. A store
    /// that refuses the write stops the relay: senders with no receipt send again.
    fn spill(&mut self, room: &str, who: &str) {
        let Some((affected, promises)) = self
            .rooms
            .get_mut(room)
            .and_then(|holding| holding.spill(who, now()))
        else {
            return;
        };
        for socket in self.sockets(room) {
            if socket.member().as_deref() == Some(who) {
                socket.set_live(false);
            }
        }
        if self.save(room).is_err() {
            fail_to_disk();
        }
        let written = self.store.written();
        for promise in promises {
            promise.settle(written);
        }
        self.settled.send_modify(|n| *n += 1);
        self.notify(room, &affected);
    }

    fn spill_all(&mut self, room: &str) {
        let due = self
            .rooms
            .get(room)
            .map_or_else(Vec::new, |r| r.overdue(u64::MAX));
        for who in due {
            self.spill(room, &who);
        }
    }

    fn attach(&mut self, room: &str, socket: Rc<Socket>) {
        self.sockets
            .entry(room.to_owned())
            .or_default()
            .push(socket);
    }

    /// Forgets a closed socket; what was held for its member is stored, as it
    /// can no longer be acknowledged there.
    fn detach(&mut self, room: &str, socket: &Rc<Socket>, who: Option<String>) {
        if let Some(list) = self.sockets.get_mut(room) {
            list.retain(|s| !Rc::ptr_eq(s, socket));
            if list.is_empty() {
                self.sockets.remove(room);
            }
        }
        if let Some(who) = who {
            self.spill(room, &who);
        }
    }

    /// Closes every socket of `who` with `code`, leaving it unauthenticated.
    fn close_member(
        &self,
        room: &str,
        who: &str,
        code: u16,
        reason: &'static str,
        except: Option<&Rc<Socket>>,
    ) {
        for socket in self.sockets(room) {
            if socket.member().as_deref() == Some(who)
                && except.is_none_or(|e| !Rc::ptr_eq(e, socket))
            {
                socket.forget();
                socket.close(code, reason);
            }
        }
    }

    /// Stores held mail no phone acknowledged in time and clears quiet marks.
    fn settle(&mut self, now: u64) {
        let holding: Vec<String> = self
            .rooms
            .iter()
            .filter(|(_, room)| room.is_holding())
            .map(|(id, _)| id.clone())
            .collect();
        for id in holding {
            let due = self
                .rooms
                .get(&id)
                .map_or_else(Vec::new, |r| r.overdue(now));
            for who in due {
                self.spill(&id, &who);
            }
            if let Some(room) = self.rooms.get_mut(&id) {
                room.unmark_quiet(now);
            }
            let _ = self.save(&id);
        }
    }

    fn sweep(&mut self, now: u64) {
        let ids: Vec<String> = self.rooms.keys().cloned().collect();
        for id in ids {
            let gone = self
                .rooms
                .get_mut(&id)
                .map(|room| room.expire(now))
                .unwrap_or_default();
            for ticket in gone {
                self.directory.remove(&ticket);
            }
            let _ = self.save(&id);
        }
        self.store.flush();
        // A waiter nobody holds any more is dropped.
        self.waits
            .retain(|_, waiting| Rc::strong_count(waiting) > 1);
    }

    /// At a stop: held mail is stored and every journal flushed to the disk,
    /// the receipts that waited for it sent, then every socket told the relay
    /// restarts (1012), so phones and helpers dial again at once and the rooms
    /// come back as they were.
    fn shut_down(&mut self) {
        let ids: Vec<String> = self.rooms.keys().cloned().collect();
        for id in &ids {
            self.spill_all(id);
            if let Some(room) = self.rooms.get_mut(id) {
                room.unmark_all();
            }
            let _ = self.save(id);
        }
        self.store.flush();
        if self.store.sync_all().is_err() {
            eprintln!(
                "afar-core relay: the data folder could not be flushed to the disk at shutdown"
            );
        }
        let durable = self.store.durable();
        for sockets in self.receipts_waiting.values() {
            for socket in sockets {
                socket.release(durable);
            }
        }
        self.receipts_waiting.clear();
        for id in &ids {
            for socket in self.sockets(id) {
                socket.close(1012, "restarting");
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use room::HOST;

    const ROOM: &str = "abcdefabcdefabcdefabcdefabcdefab";

    fn open_relay(data: &std::path::Path) -> Relay {
        let (store, rooms) = Store::open(data, now()).unwrap();
        Relay::new(
            store,
            rooms,
            Vec::new(),
            0,
            LocalSecret::open(data).unwrap(),
        )
    }

    fn envelope(seq: u64) -> Value {
        json!({"v": 1, "room": ROOM, "seq": seq, "to": "phone", "from": HOST, "iv": "iv", "ct": "ct"})
    }

    #[test]
    fn a_failed_write_refuses_the_request_and_keeps_nothing_of_it() {
        let dir = tempfile::tempdir().unwrap();
        let mut relay = open_relay(dir.path());
        relay.create_room(ROOM.into(), [1; 32]).unwrap();
        relay
            .room(ROOM)
            .unwrap()
            .add_device("phone".into(), [2; 32])
            .unwrap();
        relay.save(ROOM).unwrap();
        relay.receive(ROOM, HOST, &envelope(1), true).unwrap();
        relay.store.fail_writes(ROOM);
        assert_eq!(
            relay.receive(ROOM, HOST, &envelope(2), true).err(),
            Some(fail(500, "relay-error"))
        );
        // Neither shown nor numbered on: the room is as the disk holds it.
        assert!(relay.read(ROOM, "phone", 1).is_empty());
        let receipts = relay.receive(ROOM, HOST, &envelope(3), true).unwrap();
        let rseq = receipts[0].0["rseq"].as_u64().unwrap();
        assert!(rseq > 1);
        let shown: Vec<Value> = relay.read(ROOM, "phone", 0).messages;
        let seqs: Vec<&Value> = shown.iter().map(|m| &m["envelope"]["seq"]).collect();
        assert_eq!(seqs, [1, 3]);
        drop(relay);
        let restarted = open_relay(dir.path());
        let page = restarted.read(ROOM, "phone", 0);
        assert_eq!(page.messages, shown);
    }

    #[test]
    fn a_stop_stores_held_mail_so_the_room_comes_back_whole() {
        let dir = tempfile::tempdir().unwrap();
        let mut relay = open_relay(dir.path());
        relay.create_room(ROOM.into(), [1; 32]).unwrap();
        relay
            .room(ROOM)
            .unwrap()
            .add_device("phone".into(), [2; 32])
            .unwrap();
        relay.save(ROOM).unwrap();
        // The phone watches: the message is held in memory, not stored.
        let live = HashSet::from(["phone".to_owned()]);
        relay
            .room(ROOM)
            .unwrap()
            .receive(HOST, &envelope(1), now(), &live, true)
            .unwrap();
        relay.save(ROOM).unwrap();
        assert!(relay.read(ROOM, "phone", 0).is_empty());
        relay.shut_down();
        drop(relay);
        let restarted = open_relay(dir.path());
        let page = restarted.read(ROOM, "phone", 0);
        assert_eq!(page.messages.len(), 1);
        assert_eq!(page.messages[0]["envelope"]["seq"], 1);
        let rseq = page.messages[0]["rseq"].as_u64().unwrap();
        // Nothing was lost, so nothing is reported lost once the phone reads past it.
        assert!(restarted.read(ROOM, "phone", rseq).is_empty());
    }

    const TEAM_CAPS: Caps = options::TEAM;

    #[test]
    fn caps_that_fit_the_open_files_allowed_stay_as_they_are() {
        assert_eq!(fit(TEAM_CAPS, None), Ok(TEAM_CAPS));
        assert_eq!(fit(TEAM_CAPS, Some(65_536)), Ok(TEAM_CAPS));
        assert_eq!(fit(PERSONAL, Some(64 + 256 + OTHER_FILES)), Ok(PERSONAL));
    }

    #[test]
    fn rooms_give_way_before_connections_drop_under_the_kept_number() {
        // A shell's 1024 under team mode once left a single connection.
        assert_eq!(
            fit(TEAM_CAPS, Some(1024)),
            Ok(Caps {
                rooms: 1024 - 64 - 256,
                connections: 256
            })
        );
        // Room for every room and more than the kept connections: only connections are lowered.
        assert_eq!(
            fit(TEAM_CAPS, Some(4096)),
            Ok(Caps {
                rooms: 2_000,
                connections: 4096 - 64 - 2_000
            })
        );
    }

    #[test]
    fn a_small_limit_is_split_and_too_small_a_one_is_refused() {
        // macOS's default 256 when it cannot be raised.
        assert_eq!(
            fit(PERSONAL, Some(256)),
            Ok(Caps {
                rooms: 48,
                connections: 144
            })
        );
        let tight = fit(TEAM_CAPS, Some(90)).unwrap();
        assert!(tight.connections >= MIN_CONNECTIONS && tight.rooms >= 1);
        assert!((tight.rooms + tight.connections) as u64 <= 90 - OTHER_FILES);
        let refused = fit(TEAM_CAPS, Some(80)).unwrap_err();
        assert!(refused.contains("ulimit -n") && refused.contains("LimitNOFILE"));
        assert!(fit(PERSONAL, Some(10)).is_err());
    }

    #[cfg(unix)]
    #[test]
    fn the_soft_open_files_limit_is_raised_toward_the_hard_one() {
        use rustix::process::{Resource, getrlimit};
        let before = getrlimit(Resource::Nofile);
        let now = raise_open_files();
        assert_eq!(now, getrlimit(Resource::Nofile).current);
        assert!(now.is_none_or(|now| before.current.is_some_and(|was| now >= was)));
    }

    #[test]
    fn rooms_stop_at_the_cap_with_a_clear_refusal() {
        let dir = tempfile::tempdir().unwrap();
        let mut relay = open_relay(dir.path());
        for n in 0..PERSONAL.rooms {
            relay.create_room(format!("{n:032x}"), [1; 32]).unwrap();
        }
        assert_eq!(
            relay.create_room(ROOM.into(), [1; 32]),
            Err(fail(409, "room-cap"))
        );
        assert_eq!(
            relay.create_room(format!("{:032x}", 0), [1; 32]),
            Err(fail(409, "room-exists"))
        );
    }
}
