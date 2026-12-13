//! A member's WebSocket, as `Room.webSocketMessage` serves it: the first
//! message authenticates within 10 seconds, then each message is a send or an
//! ack, answered with receipts; the relay pushes one page of the inbox at a
//! time and the next once the member acknowledges it, and once a socket has
//! everything stored, new mail at once (held.rs).

use std::{
    cell::{Cell, RefCell},
    collections::VecDeque,
    rc::Rc,
    time::Duration,
};

use futures_util::{FutureExt, SinkExt, Stream, StreamExt};
use hyper::upgrade::OnUpgrade;
use hyper_util::rt::TokioIo;
use serde_json::{Value, json};
use tokio::{sync::mpsc, time::Instant};
use tokio_tungstenite::{
    WebSocketStream,
    tungstenite::{
        Error, Message,
        protocol::{CloseFrame, Role, WebSocketConfig},
    },
};

use super::{
    Relay, Shared,
    held::Need,
    room::HOST,
    wire::{Checked, UNAUTHORIZED, credentials, integer, object, require},
};

const AUTH_MS: u64 = 10_000;
/// When the timer and input are both ready, inspect at most this many queued frames.
const AUTH_QUEUED_FRAMES: usize = 8;
const MAX_MESSAGE: usize = 256 * 1024;
/// Bytes read from the network at a time. tungstenite's default reserves
/// 128 KiB per socket up front, most of a team relay's memory at a thousand
/// sockets; a larger message still arrives whole, in more reads.
const READ_BUFFER: usize = 8 * 1024;
const REPLACED: u16 = 4002;

enum Out {
    Text(String),
    Close(u16, &'static str),
}

struct SocketState {
    member: Option<String>,
    cursor: u64,
    pending: u64,
}

pub(crate) struct Socket {
    state: RefCell<SocketState>,
    out: mpsc::UnboundedSender<Out>,
    open: Cell<bool>,
    /// Sent everything stored: new mail goes to it at once.
    live: Cell<bool>,
    /// Receipts waiting for what they need (held.rs, `Need`), in order.
    receipts: RefCell<VecDeque<(Need, String)>>,
}

impl Socket {
    fn new(out: mpsc::UnboundedSender<Out>) -> Self {
        Self {
            state: RefCell::new(SocketState {
                member: None,
                cursor: 0,
                pending: 0,
            }),
            out,
            open: Cell::new(true),
            live: Cell::new(false),
            receipts: RefCell::new(VecDeque::new()),
        }
    }

    /// Sends a receipt once its need is met, after any receipt before it;
    /// true when it is the first to wait.
    pub fn receipt(&self, need: Need, durable: u64, text: String) -> bool {
        let mut waiting = self.receipts.borrow_mut();
        if waiting.is_empty() && need.is_met(durable) {
            drop(waiting);
            self.send(text);
            return false;
        }
        waiting.push_back((need, text));
        waiting.len() == 1
    }

    /// Sends the receipts whose needs are met, in order; true while some still wait.
    pub fn release(&self, durable: u64) -> bool {
        let mut waiting = self.receipts.borrow_mut();
        while waiting
            .front()
            .is_some_and(|(need, _)| need.is_met(durable))
        {
            if let Some((_, text)) = waiting.pop_front() {
                self.send(text);
            }
        }
        !waiting.is_empty()
    }

    pub fn is_live(&self) -> bool {
        self.live.get()
    }

    pub fn set_live(&self, live: bool) {
        self.live.set(live);
    }

    pub fn member(&self) -> Option<String> {
        self.state.borrow().member.clone()
    }

    pub fn is_open(&self) -> bool {
        self.open.get()
    }

    pub fn cursor(&self) -> u64 {
        self.state.borrow().cursor
    }

    pub fn pending(&self) -> u64 {
        self.state.borrow().pending
    }

    /// A frame up to `rseq` went out and waits for its ack.
    pub fn sent(&self, rseq: u64) {
        let mut state = self.state.borrow_mut();
        state.cursor = rseq;
        state.pending = rseq;
    }

    pub fn acknowledged(&self) {
        self.state.borrow_mut().pending = 0;
    }

    /// No longer anyone's: revoked or replaced.
    pub fn forget(&self) {
        let mut state = self.state.borrow_mut();
        state.member = None;
        self.live.set(false);
    }

    pub fn send(&self, text: String) {
        if self.is_open() {
            let _ = self.out.send(Out::Text(text));
        }
    }

    pub fn close(&self, code: u16, reason: &'static str) {
        if self.open.replace(false) {
            let _ = self.out.send(Out::Close(code, reason));
        }
    }
}

/// Serves one upgraded connection until either side closes it.
pub(crate) async fn run(upgrade: OnUpgrade, shared: Shared, room: String) {
    let Ok(upgraded) = upgrade.await else { return };
    // Larger than a message may be, so an oversized one is refused with 1009 here.
    let config = WebSocketConfig::default()
        .read_buffer_size(READ_BUFFER)
        .max_message_size(Some(4 * MAX_MESSAGE))
        .max_frame_size(Some(4 * MAX_MESSAGE));
    let stream =
        WebSocketStream::from_raw_socket(TokioIo::new(upgraded), Role::Server, Some(config)).await;
    let (mut sink, incoming) = stream.split();
    let (out, mut outgoing) = mpsc::unbounded_channel();
    let socket = Rc::new(Socket::new(out));
    shared.borrow_mut().attach(&room, Rc::clone(&socket));
    let writer = async {
        while let Some(item) = outgoing.recv().await {
            match item {
                Out::Text(text) => {
                    if sink.send(Message::Text(text.into())).await.is_err() {
                        break;
                    }
                }
                Out::Close(code, reason) => {
                    let frame = CloseFrame {
                        code: code.into(),
                        reason: reason.into(),
                    };
                    let _ = sink.send(Message::Close(Some(frame))).await;
                    break;
                }
            }
        }
    };
    let auth_until = Instant::now() + Duration::from_millis(AUTH_MS);
    let reader = read_messages(incoming, &shared, &room, &socket, auth_until);
    // A close goes out through the writer, which then ends the connection.
    tokio::pin!(writer);
    tokio::select! {
        () = &mut writer => {},
        () = reader => {
            if !socket.is_open() {
                writer.await;
            }
        }
    }
    let who = socket.member();
    socket.forget();
    shared.borrow_mut().detach(&room, &socket, who);
}

async fn read_messages(
    mut incoming: impl Stream<Item = tokio_tungstenite::tungstenite::Result<Message>> + Unpin,
    shared: &Shared,
    room: &str,
    socket: &Rc<Socket>,
    auth_until: Instant,
) {
    let deadline = tokio::time::sleep_until(auth_until);
    tokio::pin!(deadline);
    let mut queued = AUTH_QUEUED_FRAMES;
    while socket.is_open() {
        let awaiting_auth = socket.state.borrow().member.is_none();
        let message = if awaiting_auth && Instant::now() >= auth_until {
            // Give already readable auth a chance, including behind a control frame.
            // Once the deadline passes we never wait for another frame.
            let ready = if queued == 0 {
                None
            } else {
                queued -= 1;
                incoming.next().now_or_never()
            };
            let Some(message) = ready else {
                socket.close(4003, "auth-timeout");
                break;
            };
            message
        } else {
            tokio::select! {
                biased;
                () = &mut deadline, if awaiting_auth => continue,
                message = incoming.next() => message,
            }
        };
        match message {
            Some(Ok(Message::Text(text))) if socket.is_open() => {
                message_from(&mut shared.borrow_mut(), room, socket, text.as_str());
            }
            Some(Ok(Message::Binary(_))) | Some(Err(Error::Capacity(_))) => {
                socket.close(1009, "invalid-message");
            }
            Some(Ok(Message::Close(_))) | Some(Err(_)) | None => break,
            Some(Ok(_)) => {}
        }
    }
}

/// One text message, closing the socket the way the Worker does when it is refused.
fn message_from(relay: &mut Relay, room: &str, socket: &Rc<Socket>, raw: &str) {
    if raw.len() > MAX_MESSAGE {
        return socket.close(1009, "invalid-message");
    }
    let Ok(input) = serde_json::from_str::<Value>(raw) else {
        return socket.close(1008, "invalid-message");
    };
    let handled = if socket.member().is_none() {
        authenticate(relay, room, socket, &input)
    } else {
        receive(relay, room, socket, &input)
    };
    if let Err(refusal) = handled {
        let code = if refusal.status == 413 {
            1009
        } else if refusal.status >= 500 {
            1011
        } else {
            1008
        };
        let reason = match refusal.code {
            "unknown-recipient" => "unknown-recipient",
            _ if code == 1011 => "relay-error",
            _ => "invalid-message",
        };
        socket.close(code, reason);
    }
}

fn authenticate(relay: &mut Relay, room: &str, socket: &Rc<Socket>, input: &Value) -> Checked<()> {
    let data = object(input)?;
    require(
        data.get("t").and_then(Value::as_str) == Some("auth"),
        UNAUTHORIZED,
    )?;
    let (who, hash) = credentials(
        data.get("id").and_then(Value::as_str),
        data.get("token").and_then(Value::as_str),
    )?;
    relay.room(room)?.authorize(&who, &hash)?;
    let cursor = match data.get("after") {
        None | Some(Value::Null) => 0,
        after => integer(after)?,
    };
    // What another socket of this member holds unacknowledged is stored, so
    // this one reads it; done before it signs in, so it gets one page.
    relay.spill(room, &who);
    {
        let mut state = socket.state.borrow_mut();
        state.member = Some(who.clone());
        state.cursor = cursor;
    }
    // A newly authenticated computer takes the room over from its older socket.
    if who == HOST {
        relay.close_member(room, HOST, REPLACED, "replaced", Some(socket));
    }
    socket.send(json!({"t": "ready"}).to_string());
    relay.flush(room, socket);
    Ok(())
}

fn receive(relay: &mut Relay, room: &str, socket: &Rc<Socket>, input: &Value) -> Checked<()> {
    let who = socket.member().ok_or(UNAUTHORIZED)?;
    require(relay.room(room)?.is_member(&who), UNAUTHORIZED)?;
    for (receipt, need) in relay.receive(room, &who, input, true)? {
        relay.receipt(room, socket, need, receipt.to_string());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::relay::{LocalSecret, Store, now, wire::sha256};
    use futures_util::stream;

    #[tokio::test(start_paused = true)]
    async fn an_expired_reader_accepts_queued_auth_but_bounds_control_frames() {
        let dir = tempfile::tempdir().unwrap();
        let (store, rooms) = Store::open(dir.path(), now()).unwrap();
        let secret = LocalSecret::open(dir.path()).unwrap();
        let mut relay = Relay::new(store, rooms, vec![], 0, secret);
        let room = "abcdefabcdefabcdefabcdefabcdefab";
        relay.create_room(room.into(), sha256(&[0; 32])).unwrap();
        let shared = Rc::new(RefCell::new(relay));
        let auth_until = Instant::now();
        tokio::time::advance(Duration::from_secs(1)).await;

        let (out, mut outgoing) = mpsc::unbounded_channel();
        let socket = Rc::new(Socket::new(out));
        let mut controls = (0..=AUTH_QUEUED_FRAMES).map(|_| Ok(Message::Ping(Default::default())));
        read_messages(
            stream::iter(&mut controls),
            &shared,
            room,
            &socket,
            auth_until,
        )
        .await;
        assert_eq!(controls.count(), 1);
        assert!(matches!(
            outgoing.try_recv(),
            Ok(Out::Close(4003, "auth-timeout"))
        ));

        let (out, mut outgoing) = mpsc::unbounded_channel();
        let socket = Rc::new(Socket::new(out));
        let auth = json!({"t": "auth", "id": HOST, "token": "00".repeat(32)});
        let queued = [
            Ok(Message::Pong(Default::default())),
            Ok(Message::text(auth.to_string())),
        ];
        read_messages(stream::iter(queued), &shared, room, &socket, auth_until).await;
        assert_eq!(socket.member().as_deref(), Some(HOST));
        assert!(matches!(outgoing.try_recv(), Ok(Out::Text(text)) if text == r#"{"t":"ready"}"#));

        let (out, mut outgoing) = mpsc::unbounded_channel();
        let socket = Rc::new(Socket::new(out));
        let later = stream::once(async {
            tokio::time::sleep(Duration::from_secs(1)).await;
            Ok(Message::text(auth.to_string()))
        });
        let before = Instant::now();
        read_messages(Box::pin(later), &shared, room, &socket, auth_until).await;
        assert_eq!(Instant::now(), before);
        assert!(matches!(
            outgoing.try_recv(),
            Ok(Out::Close(4003, "auth-timeout"))
        ));
    }
}
