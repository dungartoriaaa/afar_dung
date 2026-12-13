//! `afar-core relay serve` as a process: a room, its phone and a waiting
//! message survive a restart, and the phone gets the message on its socket;
//! a journal tail lost to a power cut never gives a number out twice; rooms
//! are made only with the local secret, up to a cap. The protocol itself is
//! checked against the Worker's in relay/src/conformance.test.ts.

use std::{path::Path, process::Stdio, time::Duration};

use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader},
    net::TcpStream,
    process::{Child, Command},
    time::timeout,
};
use tokio_tungstenite::tungstenite::Message;

const COMPUTER: &str = "1111111111111111111111111111111111111111111111111111111111111111";
const PHONE: &str = "2222222222222222222222222222222222222222222222222222222222222222";
/// The relay's MAX_ROOMS (core/src/relay/mod.rs).
const ROOM_CAP: usize = 64;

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

async fn start(data: &Path) -> (Child, u16) {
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
        .stderr(Stdio::piped())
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

async fn request(
    port: u16,
    method: &str,
    path: &str,
    auth: Option<(&str, &str)>,
    body: Option<Value>,
) -> (u16, Value) {
    let headers = auth
        .map(|(id, token)| format!("X-Afar-Id: {id}\r\nAuthorization: Bearer {token}\r\n"))
        .unwrap_or_default();
    exchange(port, method, path, &headers, body).await
}

/// One HTTP/1.1 request straight to the loopback port, `headers` after `Host`.
async fn exchange(
    port: u16,
    method: &str,
    path: &str,
    headers: &str,
    body: Option<Value>,
) -> (u16, Value) {
    let headers = format!("Host: 127.0.0.1:{port}\r\n{headers}");
    let body = body.map(|b| b.to_string()).unwrap_or_default();
    timeout(Duration::from_secs(5), async {
        let mut stream = TcpStream::connect(("127.0.0.1", port)).await.unwrap();
        let text = format!(
            "{method} {path} HTTP/1.1\r\n{headers}Content-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
        );
        stream.write_all(text.as_bytes()).await.unwrap();
        let mut response = String::new();
        stream.read_to_string(&mut response).await.unwrap();
        let (head, body) = response.split_once("\r\n\r\n").unwrap();
        let status = head.split_whitespace().nth(1).unwrap().parse().unwrap();
        (status, serde_json::from_str(body).unwrap_or(Value::Null))
    })
    .await
    .expect("relay HTTP deadline")
}

/// The secret the relay keeps in its data folder for programs on this computer.
fn local_secret(data: &Path) -> String {
    std::fs::read_to_string(data.join("local-secret")).unwrap()
}

/// `POST /v1/rooms` with `headers`, as a program on this computer or a front end sends it.
async fn create_room(port: u16, headers: &str) -> (u16, Value) {
    let body = json!({"computerTokenHash": hash(COMPUTER)});
    exchange(port, "POST", "/v1/rooms", headers, Some(body)).await
}

async fn make_room(port: u16, data: &Path) -> String {
    let secret = format!("X-Afar-Local-Secret: {}\r\n", local_secret(data));
    let (status, created) = create_room(port, &secret).await;
    assert_eq!(status, 201);
    created["room"].as_str().unwrap().to_owned()
}

async fn stop(mut child: Child) -> String {
    child.kill().await.unwrap();
    let mut logs = String::new();
    child
        .stderr
        .take()
        .unwrap()
        .read_to_string(&mut logs)
        .await
        .unwrap();
    logs
}

#[tokio::test]
async fn a_room_and_its_waiting_message_survive_a_restart() {
    let sandbox = tempfile::tempdir().unwrap();
    let data = sandbox.path().join("data");
    let (child, port) = start(&data).await;
    let room = make_room(port, &data).await;
    let base = format!("/v1/rooms/{room}");
    let computer = Some(("computer", COMPUTER));
    let device = json!({"deviceId": "phone", "deviceTokenHash": hash(PHONE)});
    assert_eq!(
        request(
            port,
            "POST",
            &format!("{base}/devices"),
            computer,
            Some(device)
        )
        .await
        .0,
        201
    );
    let envelope = json!({"v": 1, "room": room, "from": "computer", "to": "phone", "seq": 4, "iv": "iv", "ct": "opaque", "k": "d"});
    let (status, receipt) = request(
        port,
        "POST",
        &format!("{base}/send"),
        computer,
        Some(envelope.clone()),
    )
    .await;
    assert_eq!(
        (status, receipt),
        (
            200,
            json!({"t": "stored", "from": "computer", "seq": 4, "rseq": 1})
        )
    );
    let logs = stop(child).await;

    let (child, port) = start(&data).await;
    let (status, page) = request(
        port,
        "GET",
        &format!("{base}/poll"),
        Some(("phone", PHONE)),
        None,
    )
    .await;
    assert_eq!(status, 200);
    assert_eq!(page["messages"], json!([{"rseq": 1, "envelope": envelope}]));
    let (mut socket, _) =
        tokio_tungstenite::connect_async(format!("ws://127.0.0.1:{port}{base}/ws"))
            .await
            .unwrap();
    socket
        .send(Message::Text(
            json!({"t": "auth", "id": "phone", "token": PHONE})
                .to_string()
                .into(),
        ))
        .await
        .unwrap();
    let mut frames = Vec::new();
    while frames.len() < 2 {
        match timeout(Duration::from_secs(5), socket.next())
            .await
            .unwrap()
            .unwrap()
            .unwrap()
        {
            Message::Text(text) => frames.push(serde_json::from_str::<Value>(&text).unwrap()),
            other => panic!("unexpected frame {other:?}"),
        }
    }
    assert_eq!(
        frames,
        [
            json!({"t": "ready"}),
            json!({"rseq": 1, "envelope": envelope})
        ]
    );
    // The computer's next message counts on past every number before the restart.
    // Over HTTP the receipt waits for the disk only, even for a phone that watches.
    let next = json!({"v": 1, "room": room, "from": "computer", "to": "phone", "seq": 5, "iv": "iv", "ct": "opaque"});
    let (_, receipt) = request(port, "POST", &format!("{base}/send"), computer, Some(next)).await;
    assert!(receipt["rseq"].as_u64().unwrap() > 1);
    let logs = logs + &stop(child).await;
    let local = local_secret(&data);
    for secret in [COMPUTER, PHONE, "opaque", room.as_str(), local.as_str()] {
        assert!(!logs.contains(secret), "the relay logged private data");
    }
}

fn envelope(room: &str, seq: u64) -> Value {
    json!({"v": 1, "room": room, "from": "computer", "to": "phone", "seq": seq, "iv": "iv", "ct": "opaque"})
}

#[tokio::test]
async fn a_journal_tail_lost_to_a_power_cut_never_gives_a_number_out_twice() {
    let sandbox = tempfile::tempdir().unwrap();
    let data = sandbox.path().join("data");
    let (child, port) = start(&data).await;
    let room = make_room(port, &data).await;
    let base = format!("/v1/rooms/{room}");
    let (computer, phone) = (Some(("computer", COMPUTER)), Some(("phone", PHONE)));
    let device = json!({"deviceId": "phone", "deviceTokenHash": hash(PHONE)});
    let devices = format!("{base}/devices");
    assert_eq!(
        request(port, "POST", &devices, computer, Some(device))
            .await
            .0,
        201
    );
    let log = data.join("rooms").join(format!("{room}.log"));
    let lines = || std::fs::read_to_string(&log).unwrap().lines().count();
    let after_setup = lines();
    let send = format!("{base}/send");
    for seq in 1..=5 {
        assert_eq!(
            request(port, "POST", &send, computer, Some(envelope(&room, seq)))
                .await
                .0,
            200
        );
    }
    let (_, page) = request(port, "GET", &format!("{base}/poll?after=0"), phone, None).await;
    let rseqs: Vec<u64> = page["messages"]
        .as_array()
        .unwrap()
        .iter()
        .map(|m| m["rseq"].as_u64().unwrap())
        .collect();
    assert_eq!(rseqs.len(), 5);
    let cursor = *rseqs.iter().max().unwrap();
    let ack = json!({"t": "ack", "rseq": cursor});
    assert_eq!(request(port, "POST", &send, phone, Some(ack)).await.0, 200);
    stop(child).await;

    // The power cut: the disk kept only the room and the first two sends.
    let text = std::fs::read_to_string(&log).unwrap();
    let kept: Vec<&str> = text.lines().take(after_setup + 2).collect();
    std::fs::write(&log, kept.join("\n") + "\n").unwrap();

    let (child, port) = start(&data).await;
    let (status, receipt) = request(port, "POST", &send, computer, Some(envelope(&room, 6))).await;
    assert_eq!(status, 200);
    assert!(
        receipt["rseq"].as_u64().unwrap() > cursor,
        "a number the phone acknowledged came again"
    );
    let (_, seen) = request(
        port,
        "GET",
        &format!("{base}/poll?after={cursor}"),
        phone,
        None,
    )
    .await;
    assert_eq!(seen["messages"][0]["envelope"], envelope(&room, 6));
    stop(child).await;
}

#[tokio::test]
async fn only_a_program_holding_the_local_secret_makes_rooms_and_no_more_than_the_cap() {
    let sandbox = tempfile::tempdir().unwrap();
    let data = sandbox.path().join("data");
    let (child, port) = start(&data).await;
    let secret = local_secret(&data);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = std::fs::metadata(data.join("local-secret"))
            .unwrap()
            .permissions()
            .mode();
        assert_eq!(mode & 0o777, 0o600);
    }
    let refused = (403, json!({"error": "local-only"}));
    // A front end that adds no proxy header (nginx's defaults, `ssh -R`, a TCP tunnel).
    assert_eq!(create_room(port, "").await, refused);
    let wrong = format!("X-Afar-Local-Secret: {}\r\n", "A".repeat(43));
    assert_eq!(create_room(port, &wrong).await, refused);
    // Through Funnel, even with the secret: the forwarded headers are the second barrier.
    let held = format!("X-Afar-Local-Secret: {secret}\r\n");
    let forwarded = "X-Forwarded-For: 203.0.113.7\r\n";
    assert_eq!(create_room(port, forwarded).await, refused);
    assert_eq!(
        create_room(port, &format!("{held}{forwarded}")).await,
        refused
    );
    let mut made = 0;
    let refusal = loop {
        let (status, body) = create_room(port, &held).await;
        if status != 201 {
            break (status, body);
        }
        made += 1;
        assert!(made <= ROOM_CAP, "rooms past the cap");
    };
    assert_eq!(made, ROOM_CAP);
    assert_eq!(refusal, (409, json!({"error": "room-cap"})));
    stop(child).await;
}

/// `app write` refuses unclear arguments, and writes the phone app this build
/// carries, or says it carries none (a build made before `web/dist` existed).
#[test]
fn app_write_writes_the_app_this_build_carries() {
    let bin = env!("CARGO_BIN_EXE_afar-core");
    let temp = tempfile::tempdir().unwrap();
    let unclear = std::process::Command::new(bin)
        .args(["app", "write"])
        .output()
        .unwrap();
    assert_eq!(unclear.status.code(), Some(2));
    let folder = temp.path().join("app");
    let written = std::process::Command::new(bin)
        .args(["app", "write"])
        .arg(&folder)
        .output()
        .unwrap();
    match written.status.code() {
        Some(0) => {
            let said: Value = serde_json::from_slice(&written.stdout).unwrap();
            assert_eq!(said["type"], "written");
            assert!(said["files"].as_u64().unwrap() > 3);
            for name in ["index.html", "app.json", "_headers", "sw.js"] {
                assert!(folder.join(name).is_file(), "{name}");
            }
        }
        Some(3) => assert!(!folder.exists()),
        other => panic!("app write exited with {other:?}"),
    }
}

/// SIGTERM, as systemd stops the service: the mail held in memory for a
/// watching phone is stored and its receipt sent before the socket is told
/// the relay restarts (1012), the process ends cleanly, and the message is
/// there after the restart.
#[cfg(unix)]
#[tokio::test]
async fn sigterm_stores_held_mail_answers_its_sender_and_closes_sockets_with_1012() {
    let sandbox = tempfile::tempdir().unwrap();
    let data = sandbox.path().join("data");
    let (mut child, port) = start(&data).await;
    let room = make_room(port, &data).await;
    let base = format!("/v1/rooms/{room}");
    let computer = Some(("computer", COMPUTER));
    let device = json!({"deviceId": "phone", "deviceTokenHash": hash(PHONE)});
    let devices = format!("{base}/devices");
    assert_eq!(
        request(port, "POST", &devices, computer, Some(device))
            .await
            .0,
        201
    );
    let (mut socket, _) =
        tokio_tungstenite::connect_async(format!("ws://127.0.0.1:{port}{base}/ws"))
            .await
            .unwrap();
    let auth = json!({"t": "auth", "id": "phone", "token": PHONE});
    socket
        .send(Message::Text(auth.to_string().into()))
        .await
        .unwrap();
    let mut next = async || match timeout(Duration::from_secs(5), socket.next())
        .await
        .unwrap()
    {
        Some(Ok(message)) => message,
        other => panic!("unexpected {other:?}"),
    };
    assert_eq!(next().await, Message::Text(r#"{"t":"ready"}"#.into()));
    // The computer sends on its socket, as the helper does.
    let (host, _) = tokio_tungstenite::connect_async(format!("ws://127.0.0.1:{port}{base}/ws"))
        .await
        .unwrap();
    let (mut host, mut from_host) = host.split();
    let auth = json!({"t": "auth", "id": "computer", "token": COMPUTER});
    host.send(Message::Text(auth.to_string().into()))
        .await
        .unwrap();
    let mut heard = async || match timeout(Duration::from_secs(5), from_host.next())
        .await
        .unwrap()
    {
        Some(Ok(Message::Text(text))) => serde_json::from_str::<Value>(&text).unwrap(),
        other => panic!("unexpected {other:?}"),
    };
    assert_eq!(heard().await, json!({"t": "ready"}));
    let sent = envelope(&room, 7);
    host.send(Message::Text(sent.to_string().into()))
        .await
        .unwrap();
    let Message::Text(frame) = next().await else {
        panic!("expected the message")
    };
    let rseq = serde_json::from_str::<Value>(&frame).unwrap()["rseq"]
        .as_u64()
        .unwrap();
    // Held for the phone, which has not acknowledged it: no receipt yet.
    assert!(timeout(Duration::from_millis(300), heard()).await.is_err());
    let pid = child.id().unwrap().to_string();
    assert!(
        std::process::Command::new("kill")
            .args(["-TERM", &pid])
            .status()
            .unwrap()
            .success()
    );
    // Stored and on the disk first, then the receipt, then the close.
    assert_eq!(
        heard().await,
        json!({"t": "stored", "from": "computer", "seq": 7, "rseq": rseq})
    );
    match next().await {
        Message::Close(Some(frame)) => assert_eq!(u16::from(frame.code), 1012),
        other => panic!("expected a close, got {other:?}"),
    }
    let exited = timeout(Duration::from_secs(5), child.wait())
        .await
        .unwrap()
        .unwrap();
    assert!(exited.success(), "{exited:?}");
    let (child, port) = start(&data).await;
    let (_, page) = request(
        port,
        "GET",
        &format!("{base}/poll"),
        Some(("phone", PHONE)),
        None,
    )
    .await;
    assert_eq!(page["messages"][0]["rseq"].as_u64(), Some(rseq));
    // Stopped cleanly: nothing was lost, so nothing is reported lost.
    let (_, after) = request(
        port,
        "GET",
        &format!("{base}/poll?after={rseq}"),
        Some(("phone", PHONE)),
        None,
    )
    .await;
    assert_eq!(after["notices"], json!([]));
    stop(child).await;
}
