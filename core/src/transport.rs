use std::{rc::Rc, sync::Arc, time::Duration};

use futures_util::{SinkExt, StreamExt};
use rustls::{ClientConfig, RootCertStore};
use serde::Deserialize;
use serde_json::{json, value::RawValue};
use tokio::{
    io::{AsyncRead, AsyncWrite},
    net::TcpStream,
    time::{Instant, sleep, sleep_until, timeout},
};
use tokio_tungstenite::{
    Connector, MaybeTlsStream, WebSocketStream, connect_async_tls_with_config,
    tungstenite::{
        Message, Utf8Bytes,
        protocol::{CloseFrame, WebSocketConfig},
    },
};

use crate::{
    State,
    config::valid_id,
    queue::{Envelope, MAX_FRAME, MAX_SEQ},
};

type Socket = WebSocketStream<MaybeTlsStream<TcpStream>>;

const IO_TIMEOUT: Duration = Duration::from_secs(10);
// A socket the relay has said nothing on for this long gets a WebSocket ping:
// after a sleep or a network change a connection can look open with nothing
// behind it, and phones' messages would wait unseen. Pings are control frames,
// which the Workers runtime answers without waking a hibernated Durable Object.
const KEEPALIVE: Duration = Duration::from_secs(30);
// No word from the relay this long after a ping: the socket is dead, and the helper dials again.
const PONG_WAIT: Duration = Duration::from_secs(10);
const REPLACED: u16 = 4002;
// The relay wraps a 256 KiB envelope in a delivery with a sequence number.
const MAX_DELIVERY: usize = MAX_FRAME + 256;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Disconnect {
    Retry,
    Replaced,
    Rejected,
    Policy,
    UnknownRecipient,
    InvalidFrame,
}

fn close_reason(frame: Option<CloseFrame>) -> Disconnect {
    match frame {
        Some(frame) if u16::from(frame.code) == REPLACED || frame.reason == "replaced" => {
            Disconnect::Replaced
        }
        Some(frame) if u16::from(frame.code) == 4001 => Disconnect::Rejected,
        Some(frame) if u16::from(frame.code) == 1008 && frame.reason == "unknown-recipient" => {
            Disconnect::UnknownRecipient
        }
        Some(frame) if u16::from(frame.code) == 1008 => Disconnect::Policy,
        _ => Disconnect::Retry,
    }
}

#[derive(Default)]
struct Backoff {
    failures: u32,
}

impl Backoff {
    fn next(&mut self, jitter: u32) -> Duration {
        // Bounded equal jitter avoids synchronized retries even at the cap.
        let ceiling = (500_u32 << self.failures.min(5)).min(10_000);
        let floor = ceiling / 2;
        self.failures = self.failures.saturating_add(1);
        Duration::from_millis((floor + jitter % (ceiling - floor + 1)).into())
    }
}

fn trust_roots() -> Option<Connector> {
    let mut roots = RootCertStore::empty();
    roots.add_parsable_certificates(rustls_native_certs::load_native_certs().certs);
    if roots.is_empty() {
        return None;
    }
    // Cargo enables ring as the sole rustls provider.
    let config = ClientConfig::builder()
        .with_root_certificates(roots)
        .with_no_client_auth();
    Some(Connector::Rustls(Arc::new(config)))
}

pub async fn run(ws_url: String, token: String, state: Rc<State>) {
    // A relay on this computer (ws://) needs no certificates.
    let tls = if ws_url.starts_with("ws://") {
        Some(Connector::Plain)
    } else {
        trust_roots()
    };
    let Some(tls) = tls else {
        state
            .error("relay-tls", "No trusted relay certificates are available.")
            .await;
        return;
    };
    let mut backoff = Backoff::default();
    loop {
        state.connection("reconnecting").await;
        let result = match timeout(
            IO_TIMEOUT,
            connect(&ws_url, &token, state.acked(), tls.clone()),
        )
        .await
        {
            Ok(Ok(mut socket)) => {
                backoff = Backoff::default();
                state.connection("live").await;
                live(&mut socket, &state.room, &state).await
            }
            // Before ready, T02 uses 1008 for a rejected room token. After
            // ready it can also mean that one recipient is no longer paired.
            Ok(Err(Disconnect::Policy | Disconnect::UnknownRecipient)) => Disconnect::Rejected,
            Ok(Err(reason)) => reason,
            Err(_) => Disconnect::Retry,
        };
        state.connection("offline").await;
        match result {
            Disconnect::Replaced => {
                state
                    .error("replaced", "Another helper took over this room.")
                    .await;
                return;
            }
            Disconnect::Rejected => {
                state
                    .error("relay-rejected", "The relay rejected this connection.")
                    .await;
                return;
            }
            Disconnect::InvalidFrame => {
                state
                    .error("relay-frame", "The relay sent an invalid frame.")
                    .await;
            }
            Disconnect::Policy | Disconnect::UnknownRecipient => {
                if result == Disconnect::UnknownRecipient {
                    // The relay processed single sends in order and closed on the first rejected one.
                    state.queue.borrow_mut().rejected_head();
                }
                state
                    .error("relay-message", "The relay rejected a message.")
                    .await;
            }
            Disconnect::Retry => {}
        }
        let mut random = [0; 4];
        // A system RNG failure still leaves retries bounded.
        let _ = getrandom::fill(&mut random);
        sleep(backoff.next(u32::from_ne_bytes(random))).await;
    }
}

async fn connect(url: &str, token: &str, after: u64, tls: Connector) -> Result<Socket, Disconnect> {
    let config = WebSocketConfig::default()
        .read_buffer_size(16 * 1024)
        .write_buffer_size(8 * 1024)
        .max_write_buffer_size(MAX_DELIVERY + 32 * 1024)
        .max_message_size(Some(MAX_DELIVERY))
        .max_frame_size(Some(MAX_DELIVERY));
    let (mut socket, _) = connect_async_tls_with_config(url, Some(config), true, Some(tls))
        .await
        .map_err(|_| Disconnect::Retry)?;
    let auth = json!({"t":"auth","id":"computer","token":token,"after":after});
    send(&mut socket, auth.to_string().into(), None).await?;
    loop {
        let message = socket.next().await;
        if let Some(text) = receive(&mut socket, message).await? {
            let frame = wire(&text)?;
            return if frame.t == Some("ready")
                && frame.rseq.is_none()
                && frame.envelope.is_none()
                && frame.ticket_id.is_none()
                && frame.sealed.is_none()
                && frame.from.is_none()
                && frame.seq.is_none()
            {
                Ok(socket)
            } else {
                Err(Disconnect::InvalidFrame)
            };
        }
    }
}

async fn send<S: AsyncRead + AsyncWrite + Unpin>(
    socket: &mut WebSocketStream<S>,
    text: Utf8Bytes,
    state: Option<&State>,
) -> Result<(), Disconnect> {
    if matches!(
        timeout(IO_TIMEOUT, socket.send(Message::Text(text))).await,
        Ok(Ok(()))
    ) {
        return Ok(());
    }
    // A failed write can race a peer's closing handshake. Give a buffered
    // Close frame a chance to identify a takeover. Consume preceding receipts
    // before attributing an unknown-recipient close to the first outstanding send.
    let closing = async {
        while let Some(Ok(message)) = socket.next().await {
            match message {
                Message::Close(frame) => return close_reason(frame),
                Message::Text(text) => {
                    if let Some(state) = state
                        && let Err(reason) = deliver(state, &state.room, &text).await
                    {
                        return reason;
                    }
                }
                _ => {}
            }
        }
        Disconnect::Retry
    };
    Err(timeout(Duration::from_millis(250), closing)
        .await
        .unwrap_or(Disconnect::Retry))
}

async fn receive<S: AsyncRead + AsyncWrite + Unpin>(
    socket: &mut WebSocketStream<S>,
    message: Option<Result<Message, tokio_tungstenite::tungstenite::Error>>,
) -> Result<Option<Utf8Bytes>, Disconnect> {
    match message {
        Some(Ok(Message::Text(text))) => Ok(Some(text)),
        Some(Ok(Message::Close(frame))) => Err(close_reason(frame)),
        Some(Ok(Message::Ping(_))) => {
            // Tungstenite queued the matching Pong while reading the Ping.
            timeout(IO_TIMEOUT, socket.flush())
                .await
                .map_err(|_| Disconnect::Retry)?
                .map_err(|_| Disconnect::Retry)?;
            Ok(None)
        }
        Some(Ok(Message::Pong(_))) => Ok(None),
        Some(Ok(_)) => Err(Disconnect::InvalidFrame),
        _ => Err(Disconnect::Retry),
    }
}

async fn live<S: AsyncRead + AsyncWrite + Unpin>(
    socket: &mut WebSocketStream<S>,
    room: &str,
    state: &State,
) -> Disconnect {
    state.queue.borrow_mut().reconnect();
    // Auth.after resumes delivery but does not release retained rows on T02.
    let mut ack_sent = 0;
    let mut inspect_queue = true;
    let mut heard = Instant::now();
    let mut pinged: Option<Instant> = None;
    loop {
        let ack = state.acked();
        if ack > ack_sent {
            if let Err(reason) = send(
                socket,
                json!({"t":"ack","rseq":ack}).to_string().into(),
                Some(state),
            )
            .await
            {
                return reason;
            }
            ack_sent = ack;
        }
        let deadline = pinged.map_or(heard + KEEPALIVE, |at| at + PONG_WAIT);
        tokio::select! {
            message = socket.next() => {
                heard = Instant::now();
                pinged = None;
                match receive(socket, message).await {
                    Ok(Some(text)) => {
                        if let Err(reason) = deliver(state, room, &text).await {
                            return reason;
                        }
                    }
                    Ok(None) => {}
                    Err(reason) => return reason,
                }
            },
            _ = sleep_until(deadline) => {
                if pinged.is_some() {
                    return Disconnect::Retry;
                }
                if !matches!(timeout(IO_TIMEOUT, socket.send(Message::Ping(Default::default()))).await, Ok(Ok(()))) {
                    return Disconnect::Retry;
                }
                pinged = Some(Instant::now());
            }
            _ = state.changed.notified() => inspect_queue = true,
            _ = std::future::ready(()), if inspect_queue => {
                let next = state.queue.borrow_mut().next_send();
                if let Some(bytes) = next {
                    let Ok(payload) = Utf8Bytes::try_from(bytes) else {
                        return Disconnect::InvalidFrame;
                    };
                    if let Err(reason) = send(socket, payload, Some(state)).await {
                        return reason;
                    }
                } else {
                    inspect_queue = false;
                }
            }
        }
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Wire<'a> {
    t: Option<&'a str>,
    rseq: Option<u64>,
    from: Option<&'a str>,
    seq: Option<u64>,
    #[serde(borrow)]
    envelope: Option<&'a RawValue>,
    ticket_id: Option<&'a str>,
    sealed: Option<&'a str>,
}

fn wire(text: &str) -> Result<Wire<'_>, Disconnect> {
    if text.contains(['\r', '\n']) {
        return Err(Disconnect::InvalidFrame);
    }
    serde_json::from_str(text).map_err(|_| Disconnect::InvalidFrame)
}

async fn deliver(state: &State, room: &str, text: &str) -> Result<(), Disconnect> {
    let frame = wire(text)?;
    let rseq = frame
        .rseq
        .filter(|r| (1..=MAX_SEQ).contains(r))
        .ok_or(Disconnect::InvalidFrame)?;
    if frame.t == Some("stored") {
        if frame.from != Some("computer")
            || frame.envelope.is_some()
            || frame.ticket_id.is_some()
            || frame.sealed.is_some()
        {
            return Err(Disconnect::InvalidFrame);
        }
        let seq = frame
            .seq
            .filter(|seq| *seq <= MAX_SEQ)
            .ok_or(Disconnect::InvalidFrame)?;
        return state
            .queue
            .borrow_mut()
            .stored(seq)
            .then_some(())
            .ok_or(Disconnect::InvalidFrame);
    }
    if frame.from.is_some() || frame.seq.is_some() {
        return Err(Disconnect::InvalidFrame);
    }
    if rseq <= state.acked() {
        return Ok(());
    }
    match (frame.t, frame.envelope, frame.ticket_id, frame.sealed) {
        (None, Some(raw), None, None) => {
            let envelope: Envelope<'_> =
                serde_json::from_str(raw.get()).map_err(|_| Disconnect::InvalidFrame)?;
            if !envelope.valid_for(room) || envelope.to != "computer" {
                return Err(Disconnect::InvalidFrame);
            }
            state.frame(rseq, raw).await;
            return Ok(());
        }
        (Some("hello"), None, Some(ticket), Some(sealed)) => {
            if !valid_id(ticket)
                || sealed.is_empty()
                || !sealed
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'))
            {
                return Err(Disconnect::InvalidFrame);
            }
        }
        (Some("evicted"), None, None, None) => {}
        _ => return Err(Disconnect::InvalidFrame),
    }
    state
        .notice(
            rseq,
            serde_json::from_str(text).map_err(|_| Disconnect::InvalidFrame)?,
        )
        .await;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn jittered_delays_grow_to_ten_seconds_and_stay_bounded() {
        let mut lowest = Backoff::default();
        let mut highest = Backoff::default();
        for ceiling in [500, 1000, 2000, 4000, 8000, 10_000, 10_000, 10_000] {
            assert_eq!(lowest.next(0).as_millis(), u128::from(ceiling / 2));
            assert_eq!(highest.next(ceiling / 2).as_millis(), u128::from(ceiling));
        }
        for random in [0, 1, 12345, u32::MAX] {
            assert!((5000..=10_000).contains(&highest.next(random).as_millis()));
        }
    }

    #[test]
    fn delivery_preserves_the_ciphertext_envelope_verbatim() {
        let raw = r#"{ "v":1, "ct":"sealed", "iv":"nonce", "seq":9, "room":"x", "from":"p","to":"computer" }"#;
        let text = format!(r#"{{"rseq":12,"envelope":{raw}}}"#);
        let frame = wire(&text).unwrap();
        assert_eq!(frame.rseq, Some(12));
        assert_eq!(frame.envelope.unwrap().get(), raw);
        assert!(wire("{\n\"t\":\"ready\"}").is_err());
    }

    async fn socket_pair() -> (
        WebSocketStream<tokio::io::DuplexStream>,
        WebSocketStream<tokio::io::DuplexStream>,
    ) {
        use tokio_tungstenite::tungstenite::protocol::Role;
        let (ours, theirs) = tokio::io::duplex(64 * 1024);
        (
            WebSocketStream::from_raw_socket(ours, Role::Client, None).await,
            WebSocketStream::from_raw_socket(theirs, Role::Server, None).await,
        )
    }

    #[tokio::test(start_paused = true)]
    async fn a_relay_that_answers_pings_keeps_the_socket_and_a_silent_one_loses_it() {
        let (output, _events) = tokio::sync::mpsc::channel(8);
        let state = State::new("room".into(), "local".into(), "token", output);
        let (mut ours, mut relay) = socket_pair().await;
        // The relay reads, so tungstenite answers each ping with a pong.
        let pings = tokio::task::LocalSet::new();
        let answered = pings
            .run_until(async {
                let reader = tokio::task::spawn_local(async move {
                    let mut count = 0;
                    while let Some(Ok(message)) = relay.next().await {
                        if matches!(message, Message::Ping(_)) {
                            count += 1;
                        }
                    }
                    count
                });
                let outcome = timeout(KEEPALIVE * 4, live(&mut ours, "room", &state)).await;
                assert!(outcome.is_err(), "a relay that answers keeps the socket");
                drop(ours);
                reader.await.unwrap()
            })
            .await;
        assert!(
            answered >= 3,
            "pinged {answered} times in two minutes of silence"
        );

        let (mut ours, _relay) = socket_pair().await;
        let started = Instant::now();
        assert_eq!(live(&mut ours, "room", &state).await, Disconnect::Retry);
        assert_eq!(started.elapsed(), KEEPALIVE + PONG_WAIT);
    }

    #[tokio::test]
    async fn forwards_ticket_and_eviction_notices_with_their_ack_cursor() {
        let (output, mut events) = tokio::sync::mpsc::channel(2);
        let state = State::new("room".into(), "local".into(), "token", output);
        for (rseq, text) in [
            (
                1,
                r#"{"rseq":1,"t":"hello","ticketId":"ticket","sealed":"op_a.que"}"#,
            ),
            (3, r#"{"t":"evicted","rseq":3}"#),
        ] {
            deliver(&state, "room", text).await.unwrap();
            let event: serde_json::Value =
                serde_json::from_slice(&events.recv().await.unwrap()).unwrap();
            let raw: serde_json::Value = serde_json::from_str(text).unwrap();
            assert_eq!(event, json!({"type":"notice","rseq":rseq,"notice":raw}));
            assert!(state.acknowledge(rseq));
        }
        let invalid =
            r#"{"t":"hello","rseq":4,"ticketId":"ticket","sealed":"cipher","extra":"unexpected"}"#;
        assert_eq!(
            deliver(&state, "room", invalid).await,
            Err(Disconnect::InvalidFrame)
        );
        assert!(!state.acknowledge(4));
    }
}
