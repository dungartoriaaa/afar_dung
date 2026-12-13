//! The whole link on one computer, as the person runs it with the relay here:
//! `afar-core relay serve` on 127.0.0.1, the room's helper (`afar-core serve`)
//! dialled to it, and a phone's WebSocket. The session's engine stalls for
//! 30 s and then 60 s (no heartbeat, nobody reads the helper's stdout), as a
//! computer short of CPU or memory makes it: the phone keeps its socket and
//! gets the relay's receipts all along, the helper keeps its own, and when the
//! engine runs again everything the phone sent is there in order, once, and
//! the computer's answer reaches the phone at once. A relay that is killed is
//! still seen at once on both sides.

#[allow(dead_code)]
mod support;

use std::{path::Path, process::Stdio, time::Duration};

use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use support::{Api, data_dir, sandbox};
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader, Lines},
    net::TcpStream,
    process::{Child, ChildStdout, Command},
    sync::mpsc,
    time::{Instant, sleep, timeout},
};
use tokio_tungstenite::tungstenite::Message;

const COMPUTER: &str = "1111111111111111111111111111111111111111111111111111111111111111";
const PHONE: &str = "2222222222222222222222222222222222222222222222222222222222222222";

fn hash(token: &str) -> String {
    let bytes: Vec<u8> = (0..32)
        .map(|i| u8::from_str_radix(&token[i * 2..i * 2 + 2], 16).unwrap())
        .collect();
    ring::digest::digest(&ring::digest::SHA256, &bytes)
        .as_ref()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

async fn start_relay(data: &Path) -> (Child, u16) {
    let mut child = Command::new(env!("CARGO_BIN_EXE_afar-core"))
        .args([
            "relay",
            "serve",
            "--port",
            "0",
            "--allow-origin",
            "https://phone.example",
            "--data",
        ])
        .arg(data)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .unwrap();
    let mut lines = BufReader::new(child.stdout.take().unwrap()).lines();
    let line = timeout(Duration::from_secs(10), lines.next_line())
        .await
        .unwrap()
        .unwrap()
        .unwrap();
    let ready: Value = serde_json::from_str(&line).unwrap();
    assert_eq!(ready["type"], "ready");
    (child, ready["port"].as_u64().unwrap().try_into().unwrap())
}

/// One HTTP/1.1 request to the relay's loopback port.
async fn http(port: u16, method: &str, path: &str, headers: &str, body: Value) -> (u16, Value) {
    let body = body.to_string();
    let mut stream = TcpStream::connect(("127.0.0.1", port)).await.unwrap();
    let text = format!(
        "{method} {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n{headers}Content-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    stream.write_all(text.as_bytes()).await.unwrap();
    let mut response = String::new();
    stream.read_to_string(&mut response).await.unwrap();
    let (head, body) = response.split_once("\r\n\r\n").unwrap();
    let status = head.split_whitespace().nth(1).unwrap().parse().unwrap();
    (status, serde_json::from_str(body).unwrap_or(Value::Null))
}

/// A room made with the relay's local secret, and the phone registered in it.
async fn room_with_phone(port: u16, data: &Path) -> String {
    let secret = std::fs::read_to_string(data.join("local-secret")).unwrap();
    let (status, created) = http(
        port,
        "POST",
        "/v1/rooms",
        &format!("X-Afar-Local-Secret: {secret}\r\n"),
        json!({"computerTokenHash": hash(COMPUTER)}),
    )
    .await;
    assert_eq!(status, 201);
    let room = created["room"].as_str().unwrap().to_owned();
    let (status, _) = http(
        port,
        "POST",
        &format!("/v1/rooms/{room}/devices"),
        &format!("X-Afar-Id: computer\r\nAuthorization: Bearer {COMPUTER}\r\n"),
        json!({"deviceId": "phone", "deviceTokenHash": hash(PHONE)}),
    )
    .await;
    assert_eq!(status, 201);
    room
}

fn envelope(room: &str, from: &str, to: &str, seq: u64) -> Value {
    json!({"v": 1, "room": room, "from": from, "to": to, "seq": seq, "iv": "AAAAAAAAAAAAAAAA", "ct": format!("sealed{seq}")})
}

/// The helper as the hub runs it: what it writes, and its loopback API.
struct Helper {
    child: Child,
    api: Api,
    lines: Lines<BufReader<ChildStdout>>,
}

impl Helper {
    async fn start(data: &Path, port: u16, room: &str) -> Self {
        let mut child = Command::new(env!("CARGO_BIN_EXE_afar-core"))
            .args([
                "serve",
                "--parent-pid",
                &std::process::id().to_string(),
                "--data",
            ])
            .arg(data)
            .args([
                "--relay",
                &format!("http://127.0.0.1:{port}"),
                "--room",
                room,
            ])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true)
            .spawn()
            .unwrap();
        let mut stdin = child.stdin.take().unwrap();
        stdin
            .write_all(format!("{COMPUTER}\n").as_bytes())
            .await
            .unwrap();
        drop(stdin);
        let mut lines = BufReader::new(child.stdout.take().unwrap()).lines();
        let ready = next(&mut lines).await;
        assert_eq!(ready["type"], "ready");
        let api = Api::from_ready(&ready);
        Self { child, api, lines }
    }

    async fn next(&mut self) -> Value {
        next(&mut self.lines).await
    }
}

/// The next event, past the empty lines that tell the helper its reader is gone.
async fn next(lines: &mut Lines<BufReader<ChildStdout>>) -> Value {
    timeout(Duration::from_secs(5), async {
        loop {
            let line = lines
                .next_line()
                .await
                .unwrap()
                .expect("helper stdout ended");
            if !line.is_empty() {
                return serde_json::from_str(&line).unwrap();
            }
        }
    })
    .await
    .expect("helper stdout deadline")
}

/// The phone's socket, read all the time as a browser does; `None` on `heard` once it closed.
struct Phone {
    say: mpsc::UnboundedSender<Value>,
    heard: mpsc::UnboundedReceiver<Option<Value>>,
}

impl Phone {
    async fn connect(port: u16, room: &str) -> Self {
        let (mut socket, _) =
            tokio_tungstenite::connect_async(format!("ws://127.0.0.1:{port}/v1/rooms/{room}/ws"))
                .await
                .unwrap();
        let auth = json!({"t": "auth", "id": "phone", "token": PHONE, "after": 0});
        socket
            .send(Message::Text(auth.to_string().into()))
            .await
            .unwrap();
        let (say, mut said) = mpsc::unbounded_channel::<Value>();
        let (heard_tx, heard) = mpsc::unbounded_channel();
        tokio::spawn(async move {
            loop {
                tokio::select! {
                    message = socket.next() => match message {
                        Some(Ok(Message::Text(text))) => {
                            let _ = heard_tx.send(Some(serde_json::from_str(&text).unwrap()));
                        }
                        Some(Ok(Message::Close(_))) | Some(Err(_)) | None => {
                            let _ = heard_tx.send(None);
                            return;
                        }
                        Some(Ok(_)) => {}
                    },
                    out = said.recv() => match out {
                        Some(value) => {
                            if socket.send(Message::Text(value.to_string().into())).await.is_err() {
                                let _ = heard_tx.send(None);
                                return;
                            }
                        }
                        None => return,
                    },
                }
            }
        });
        let mut phone = Self { say, heard };
        assert_eq!(
            phone.hear(Duration::from_secs(5)).await,
            Some(json!({"t": "ready"}))
        );
        phone
    }

    async fn hear(&mut self, within: Duration) -> Option<Value> {
        timeout(within, self.heard.recv())
            .await
            .expect("the phone heard nothing")
            .unwrap()
    }
}

#[tokio::test]
async fn a_stalled_engine_keeps_the_phone_s_link_and_a_killed_relay_is_still_seen() {
    let directory = sandbox();
    let relay_data = directory.path().join("relay");
    let (mut relay, port) = start_relay(&relay_data).await;
    let room = room_with_phone(port, &relay_data).await;
    let mut helper = Helper::start(&data_dir(directory.path()), port, &room).await;
    assert_eq!(
        helper.next().await,
        json!({"type": "connection", "state": "reconnecting"})
    );
    assert_eq!(
        helper.next().await,
        json!({"type": "connection", "state": "live"})
    );
    let mut phone = Phone::connect(port, &room).await;

    let mut phone_seq = 0;
    let mut computer_seq = 0;
    let mut slowest_receipt = Duration::ZERO;
    for stall in [30, 60] {
        let stalled = Instant::now();
        let first = phone_seq + 1;
        // The engine is stalled: the phone writes at the stall's start, middle and end, and the relay answers each itself.
        for at in [1, stall / 2, stall - 1] {
            sleep(Duration::from_secs(at).saturating_sub(stalled.elapsed())).await;
            phone_seq += 1;
            let sent = Instant::now();
            phone
                .say
                .send(envelope(&room, "phone", "computer", phone_seq))
                .unwrap();
            let receipt = phone
                .hear(Duration::from_secs(5))
                .await
                .expect("the phone's socket closed during the stall");
            assert_eq!(
                (receipt["t"].as_str(), receipt["seq"].as_u64()),
                (Some("stored"), Some(phone_seq))
            );
            slowest_receipt = slowest_receipt.max(sent.elapsed());
        }
        sleep(Duration::from_secs(stall).saturating_sub(stalled.elapsed())).await;

        // The engine runs again: the phone's messages are all in stdout, in order, once, with no reconnect between.
        let resumed = Instant::now();
        let mut through = 0;
        for expected in first..=phone_seq {
            let event = helper.next().await;
            assert_eq!(
                event["type"], "frame",
                "no reconnect during a {stall} s stall: {event}"
            );
            assert_eq!(
                event["envelope"],
                envelope(&room, "phone", "computer", expected)
            );
            through = event["rseq"].as_u64().unwrap();
        }
        let read_in = resumed.elapsed();
        assert!((200..300).contains(&helper.api.post("/v1/heartbeat", None).await));
        assert!(
            (200..300).contains(
                &helper
                    .api
                    .post("/v1/ack", Some(&json!({"rseq": through})))
                    .await
            )
        );
        assert_eq!(helper.api.health().await["state"], "live");
        // And the computer's answer reaches the phone at once, once.
        computer_seq += 1;
        let answer = envelope(&room, "computer", "phone", computer_seq);
        let sent = Instant::now();
        assert_eq!(
            helper.api.post("/v1/send", Some(&json!([answer]))).await,
            202
        );
        let arrived = phone
            .hear(Duration::from_secs(5))
            .await
            .expect("the phone's socket closed");
        let answered_in = sent.elapsed();
        assert_eq!(arrived["envelope"], answer);
        phone
            .say
            .send(json!({"t": "ack", "rseq": arrived["rseq"]}))
            .unwrap();
        println!(
            "stall {stall} s: phone link kept (slowest relay receipt {} ms), {} phone messages read {} ms after the engine woke, none lost or doubled; the computer's answer on the phone {} ms after it was sent",
            slowest_receipt.as_millis(),
            phone_seq - first + 1,
            read_in.as_millis(),
            answered_in.as_millis()
        );
    }
    // Nothing more came: no duplicate on either side.
    assert!(
        timeout(Duration::from_millis(500), phone.heard.recv())
            .await
            .is_err()
    );
    assert!(
        timeout(Duration::from_millis(500), helper.lines.next_line())
            .await
            .map_or(true, |line| line.unwrap().unwrap().is_empty())
    );

    // A relay that dies is seen at once by the phone and by the helper.
    let killed = Instant::now();
    relay.kill().await.unwrap();
    assert_eq!(phone.hear(Duration::from_secs(5)).await, None);
    let phone_saw = killed.elapsed();
    let state = loop {
        let event = helper.next().await;
        if event["type"] == "connection" {
            break event["state"].as_str().unwrap().to_owned();
        }
    };
    assert_ne!(state, "live");
    println!(
        "relay killed: the phone saw its socket close after {} ms, the helper went {state} after {} ms",
        phone_saw.as_millis(),
        killed.elapsed().as_millis()
    );
    assert!((200..300).contains(&helper.api.post("/v1/shutdown", None).await));
    timeout(Duration::from_secs(5), helper.child.wait())
        .await
        .unwrap()
        .unwrap();
}
