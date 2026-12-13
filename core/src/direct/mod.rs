//! `afar-core direct`: the computer's end of the direct link to each phone
//! (docs/direct-link.md). The mod has no sockets, so the session holding the
//! relay lease starts this, hands it each phone's offer (which came sealed
//! through the relay) and reads the phone's envelopes from stdout. Every frame
//! on the link is still an end-to-end envelope; this process never sees a key.
//!
//! One UDP socket per address family carries every phone, demultiplexed by
//! ICE. Its candidates are the computer's address on its default route and,
//! from a free public STUN server, that address as the internet sees it. TURN
//! is the phone's to add; nothing here listens on a fixed port.

mod api;
mod frames;
mod peer;
mod stun;

use std::{
    cell::{Cell, RefCell},
    collections::{HashMap, VecDeque},
    ffi::OsString,
    net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr},
    rc::Rc,
    time::{Duration, Instant},
};

use serde_json::{json, value::RawValue};
use str0m::Candidate;
use tokio::{
    net::{TcpListener, UdpSocket},
    sync::{Notify, watch},
    task::LocalSet,
    time::sleep_until,
};

use crate::{
    config::valid_id,
    output::{self, Writer, line},
    queue::{Envelope, MAX_FRAME},
};
use peer::{Note, Peer, Transmits};

/// How long an offer waits for the STUN answer before it is answered without it.
const GATHER_WAIT: Duration = Duration::from_millis(1200);
/// A STUN answer older than this is asked for again at the next offer.
const GATHER_FRESH: Duration = Duration::from_secs(60);
/// Phone envelopes waiting for stdout before the links count as stuck.
const LINES_CAP: usize = 16 * 1024 * 1024;

pub(crate) struct Config {
    room: String,
    bind: Vec<IpAddr>,
    stun: Vec<String>,
}

impl Config {
    pub(crate) fn parse(mut args: impl Iterator<Item = OsString>) -> Result<Self, &'static str> {
        let (mut room, mut parent, mut bind, mut stun, mut no_stun) =
            (None, None, Vec::new(), Vec::new(), false);
        while let Some(flag) = args.next() {
            let value = args.next().ok_or("missing argument")?;
            let value = value.into_string().map_err(|_| "invalid argument")?;
            match flag.to_str() {
                Some("--room") if room.is_none() => room = Some(value),
                Some("--parent-pid") if parent.is_none() => {
                    parent = Some(
                        value
                            .parse::<std::num::NonZeroU32>()
                            .map_err(|_| "invalid parent PID")?,
                    )
                }
                // Tests bind 127.0.0.1 only: no other address, no STUN, no firewall prompt.
                Some("--bind") => bind.push(value.parse().map_err(|_| "invalid bind address")?),
                Some("--stun") if value == "none" => no_stun = true,
                Some("--stun") if value.contains(':') && !value.contains('/') => stun.push(value),
                _ => return Err("unknown or repeated argument"),
            }
        }
        parent.ok_or("missing parent PID")?;
        let room = room.filter(|r| valid_id(r)).ok_or("invalid room")?;
        if no_stun {
            stun.clear();
        } else if stun.is_empty() {
            stun = stun::DEFAULT_SERVERS
                .iter()
                .map(|s| (*s).to_owned())
                .collect();
        }
        Ok(Self { room, bind, stun })
    }
}

/// The local address on the default route, found by connecting a UDP socket
/// (which sends nothing). None without a route, as on a computer offline.
fn route_address(v6: bool) -> Option<IpAddr> {
    let (any, probe): (SocketAddr, SocketAddr) = if v6 {
        (
            (Ipv6Addr::UNSPECIFIED, 0).into(),
            "[2001:4860:4860::8888]:443".parse().ok()?,
        )
    } else {
        (
            (Ipv4Addr::UNSPECIFIED, 0).into(),
            "8.8.8.8:443".parse().ok()?,
        )
    };
    let socket = std::net::UdpSocket::bind(any).ok()?;
    socket.connect(probe).ok()?;
    let ip = socket.local_addr().ok()?.ip();
    let link_local = matches!(ip, IpAddr::V6(v6) if v6.segments()[0] & 0xffc0 == 0xfe80);
    (!ip.is_loopback() && !ip.is_unspecified() && !link_local).then_some(ip)
}

/// Everything the loop and the loopback API share; one thread, no locks.
pub(crate) struct Shared {
    room: String,
    sockets: Vec<UdpSocket>,
    hosts: Vec<SocketAddr>,
    stun: Vec<String>,
    pub(crate) host: String,
    pub(crate) bearer: String,
    pub(crate) shutdown: watch::Sender<bool>,
    heartbeat: Cell<Instant>,
    wake: Notify,
    gathered: Notify,
    links: RefCell<Links>,
}

#[derive(Default)]
struct Links {
    peers: HashMap<String, Peer>,
    reflexive: Vec<(SocketAddr, SocketAddr)>,
    probes: Vec<(usize, [u8; 12])>,
    gathering: Option<Instant>,
    gathered_at: Option<Instant>,
    lines: VecDeque<Vec<u8>>,
    line_bytes: usize,
}

impl Shared {
    fn candidates(&self, links: &Links) -> Vec<Candidate> {
        let mut all: Vec<Candidate> = self
            .hosts
            .iter()
            .filter_map(|a| Candidate::host(*a, "udp").ok())
            .collect();
        all.extend(
            links
                .reflexive
                .iter()
                .filter(|(mapped, base)| mapped != base)
                .filter_map(|(mapped, base)| {
                    Candidate::server_reflexive(*mapped, *base, "udp").ok()
                }),
        );
        all
    }

    /// Sends what a mutation produced and turns the peers' notes into stdout lines.
    fn settle(&self, links: &mut Links, tx: Transmits) {
        for packet in tx {
            let socket = self
                .hosts
                .iter()
                .position(|h| *h == packet.source)
                .or_else(|| {
                    self.hosts
                        .iter()
                        .position(|h| h.is_ipv4() == packet.destination.is_ipv4())
                });
            if let Some(socket) = socket.and_then(|i| self.sockets.get(i)) {
                // A full socket buffer drops the datagram, as the network may; SCTP sends again.
                let _ = socket.try_send_to(&packet.contents, packet.destination);
            }
        }
        let mut closed = Vec::new();
        let mut events = Vec::new();
        let mut invalid = Vec::new();
        for (id, peer) in links.peers.iter_mut() {
            for note in peer.take_notes() {
                match note {
                    Note::Open => events.push(
                        json!({"type":"link","peer":id,"linkId":peer.link,"state":"open"})
                            .to_string(),
                    ),
                    Note::Quiet => events.push(
                        json!({"type":"link","peer":id,"linkId":peer.link,"state":"quiet"})
                            .to_string(),
                    ),
                    Note::Closed(reason) => {
                        events.push(
                            json!({"type":"link","peer":id,"linkId":peer.link,"state":"closed","reason":reason}).to_string(),
                        );
                        closed.push(id.clone());
                    }
                    Note::Envelope(text) => match self.inbound(id, &text) {
                        Some(event) => events.push(event),
                        None => invalid.push(id.clone()),
                    },
                }
            }
        }
        for id in closed {
            links.peers.remove(&id);
        }
        for event in events {
            links.line_bytes += event.len() + 1;
            let mut bytes = event.into_bytes();
            bytes.push(b'\n');
            links.lines.push_back(bytes);
        }
        let stuck = links.line_bytes > LINES_CAP;
        let ids: Vec<String> = if stuck {
            links.peers.keys().cloned().collect()
        } else {
            invalid
        };
        if !ids.is_empty() {
            let mut tx = Transmits::new();
            let now = Instant::now();
            for id in ids {
                if let Some(peer) = links.peers.get_mut(&id) {
                    peer.close(
                        if stuck {
                            "stdout stalled"
                        } else {
                            "invalid envelope"
                        },
                        now,
                        &mut tx,
                    );
                }
            }
            self.settle(links, tx);
        }
        self.wake.notify_one();
    }

    /// A phone's envelope as a stdout line, if it is one this phone may send here.
    fn inbound(&self, peer: &str, text: &str) -> Option<String> {
        let envelope: Envelope = serde_json::from_str(text).ok()?;
        if text.len() > MAX_FRAME
            || !envelope.valid_for(&self.room)
            || envelope.from != peer
            || envelope.to != "computer"
        {
            return None;
        }
        let raw: &RawValue = serde_json::from_str(text).ok()?;
        Some(json!({"type":"frame","peer":peer,"envelope":raw}).to_string())
    }

    /// Asks the STUN servers again unless an answer is fresh or a question is out.
    async fn gather(self: &Rc<Self>) {
        if self.stun.is_empty() {
            return;
        }
        {
            let links = self.links.borrow();
            let fresh = links
                .gathered_at
                .is_some_and(|at| at.elapsed() < GATHER_FRESH);
            let asking = links.gathering.is_some_and(|at| at.elapsed() < GATHER_WAIT);
            if fresh || asking {
                return;
            }
        }
        self.links.borrow_mut().gathering = Some(Instant::now());
        for server in &self.stun {
            let Ok(found) = tokio::net::lookup_host(server.as_str()).await else {
                continue;
            };
            let found: Vec<SocketAddr> = found.collect();
            for (index, socket) in self.sockets.iter().enumerate() {
                let Some(target) = found
                    .iter()
                    .find(|a| a.is_ipv4() == self.hosts[index].is_ipv4())
                else {
                    continue;
                };
                let mut transaction = [0; 12];
                if getrandom::fill(&mut transaction).is_err() {
                    continue;
                }
                self.links.borrow_mut().probes.push((index, transaction));
                let _ = socket.try_send_to(&stun::request(transaction), *target);
            }
            // The first server usually answers in one round trip; the next is the backup.
            tokio::select! {
                _ = self.gathered.notified() => break,
                _ = tokio::time::sleep(GATHER_WAIT / 2) => {}
            }
        }
        let mut links = self.links.borrow_mut();
        links.gathering = None;
        links.probes.clear();
        links.gathered_at = Some(Instant::now());
    }

    /// Waits for a STUN question out now, up to GATHER_WAIT from when it was asked.
    async fn gathered(self: &Rc<Self>) {
        let Some(asked) = self.links.borrow().gathering else {
            return;
        };
        let wait = GATHER_WAIT.saturating_sub(asked.elapsed());
        let _ = tokio::time::timeout(wait, self.gathered.notified()).await;
    }

    fn receive(&self, index: usize, source: SocketAddr, packet: &[u8]) {
        let destination = self.hosts[index];
        let now = Instant::now();
        let mut links = self.links.borrow_mut();
        if let Some(position) = links
            .probes
            .iter()
            .position(|(i, t)| *i == index && stun::answers(packet, t))
        {
            let (_, transaction) = links.probes.remove(position);
            if let Some(mapped) = stun::mapped_address(packet, &transaction) {
                links.reflexive.retain(|(_, base)| *base != destination);
                links.reflexive.push((mapped, destination));
                let is_other_out = links.probes.iter().any(|(i, _)| *i != index);
                if !is_other_out {
                    links.probes.clear();
                }
                // The wait ends at the IPv4 answer, the one a phone on another network needs most, or once every
                // family answered. An IPv6 answer first must not end it: the gather would drop the IPv4 question
                // still out, and offers for the next GATHER_FRESH would carry no public IPv4 address.
                if !is_other_out || destination.is_ipv4() {
                    self.gathered.notify_waiters();
                }
            }
            return;
        }
        let mut tx = Transmits::new();
        if let Some(peer) = links
            .peers
            .values_mut()
            .find(|p| p.accepts(source, destination, packet))
        {
            peer.receive(source, destination, packet, now, &mut tx);
        }
        self.settle(&mut links, tx);
    }

    fn tick(&self) {
        let now = Instant::now();
        let mut links = self.links.borrow_mut();
        let mut tx = Transmits::new();
        for peer in links.peers.values_mut() {
            if peer.deadline() <= now {
                peer.tick(now, &mut tx);
            }
        }
        self.settle(&mut links, tx);
    }

    fn deadline(&self) -> Instant {
        let links = self.links.borrow();
        let idle = Instant::now() + Duration::from_secs(5);
        links
            .peers
            .values()
            .map(Peer::deadline)
            .min()
            .unwrap_or(idle)
            .min(idle)
    }

    async fn lease_expired(&self) {
        loop {
            // The same lease as the room's helper (state.rs): a busy session keeps its links.
            let lease = crate::state::lease();
            sleep_until((self.heartbeat.get() + lease).into()).await;
            if self.heartbeat.get().elapsed() >= lease {
                return;
            }
        }
    }
}

/// Reads both sockets, runs the peers' timers and writes their lines to stdout.
async fn drive(shared: Rc<Shared>, out: Writer) {
    let mut first = vec![0; 2048];
    let mut second = vec![0; 2048];
    loop {
        loop {
            let next = {
                let mut links = shared.links.borrow_mut();
                let line = links.lines.pop_front();
                if let Some(line) = &line {
                    links.line_bytes -= line.len();
                }
                line
            };
            let Some(next) = next else { break };
            if out.send(next).await.is_err() {
                return;
            }
        }
        let deadline = shared.deadline();
        tokio::select! {
            received = shared.sockets[0].recv_from(&mut first) => {
                if let Ok((n, source)) = received {
                    shared.receive(0, source, &first[..n]);
                }
            }
            received = async {
                match shared.sockets.get(1) {
                    Some(socket) => socket.recv_from(&mut second).await,
                    None => std::future::pending().await,
                }
            } => {
                if let Ok((n, source)) = received {
                    shared.receive(1, source, &second[..n]);
                }
            }
            _ = sleep_until(deadline.into()) => shared.tick(),
            _ = shared.wake.notified() => {}
        }
    }
}

async fn bind(config: &Config) -> Result<(Vec<UdpSocket>, Vec<SocketAddr>), &'static str> {
    let addresses: Vec<IpAddr> = if config.bind.is_empty() {
        [route_address(false), route_address(true)]
            .into_iter()
            .flatten()
            .collect()
    } else {
        config.bind.clone()
    };
    let mut sockets = Vec::new();
    let mut hosts = Vec::new();
    for ip in addresses.into_iter().take(2) {
        // An ephemeral port on one address: outbound checks open the way back
        // even where the firewall keeps inbound closed.
        let Ok(socket) = UdpSocket::bind((ip, 0)).await else {
            continue;
        };
        let Ok(local) = socket.local_addr() else {
            continue;
        };
        sockets.push(socket);
        hosts.push(local);
    }
    if sockets.is_empty() {
        return Err("no network address for the direct link");
    }
    Ok((sockets, hosts))
}

pub(crate) async fn run(args: impl Iterator<Item = OsString>) -> Result<(), &'static str> {
    let config = Config::parse(args)?;
    let (sockets, hosts) = bind(&config).await?;
    let mut secret = [0; 32];
    getrandom::fill(&mut secret).map_err(|_| "random source unavailable")?;
    use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
    let token = URL_SAFE_NO_PAD.encode(secret);
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))
        .await
        .map_err(|_| "loopback unavailable")?;
    let addr = listener.local_addr().map_err(|_| "loopback unavailable")?;
    let (out, mut writer) = output::start();
    out.send(line(
        json!({"type":"ready","port":addr.port(),"token":token,
            "helperVersion":env!("CARGO_PKG_VERSION"),"direct":1}),
        160,
    ))
    .await
    .map_err(|_| "stdout unavailable")?;
    let shared = Rc::new(Shared {
        room: config.room,
        sockets,
        hosts,
        stun: config.stun,
        host: addr.to_string(),
        bearer: format!("Bearer {token}"),
        shutdown: watch::channel(false).0,
        heartbeat: Cell::new(Instant::now()),
        wake: Notify::new(),
        gathered: Notify::new(),
        links: RefCell::default(),
    });
    LocalSet::new()
        .run_until(async {
            let server = tokio::task::spawn_local(api::serve(listener, Rc::clone(&shared)));
            let gather = Rc::clone(&shared);
            tokio::task::spawn_local(async move { gather.gather().await });
            let mut stop = shared.shutdown.subscribe();
            let probe = out.clone();
            let result = tokio::select! {
                _ = drive(Rc::clone(&shared), out) => Err("stdout unavailable"),
                _ = shared.lease_expired() => Ok(()),
                _ = output::watch_reader(probe) => Ok(()),
                _ = stop.changed() => Ok(()),
                _ = &mut writer => Err("stdout unavailable"),
            };
            // Say goodbye on every open link, so phones fall back at once.
            {
                let mut links = shared.links.borrow_mut();
                let mut tx = Transmits::new();
                let now = Instant::now();
                for peer in links.peers.values_mut() {
                    peer.close("stopped", now, &mut tx);
                }
                shared.settle(&mut links, tx);
            }
            shared.shutdown.send_replace(true);
            let _ = server.await;
            result
        })
        .await
}
