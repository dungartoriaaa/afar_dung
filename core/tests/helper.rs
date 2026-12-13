mod support;

#[path = "support/soak.rs"]
mod soak;

use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use std::{path::Path, process::Stdio, time::Duration};
use support::{
    Api, Helper, data_dir, envelope, give_token, helper_command,
    relay::{Relay, receive, send, stored},
    sandbox,
};
use tokio::{
    io::AsyncBufReadExt,
    net::TcpListener,
    process::Command,
    time::{Instant, sleep, timeout},
};
use tokio_tungstenite::tungstenite::{Message, protocol::CloseFrame};

#[tokio::test]
async fn local_api_and_relay_resume_after_restart() {
    let directory = sandbox();
    let mut relay = Relay::new(directory.path()).await;
    let mut helper = Helper::start(&data_dir(directory.path()), &relay.url()).await;
    let mut socket = relay.accept(0).await;
    loop {
        let event = helper.next().await;
        assert_eq!(event["type"], "connection");
        if event["state"] == "live" {
            break;
        }
    }
    assert_eq!(helper.api.health().await["state"], "live");
    let host = format!("Host: 127.0.0.1:{}\r\n", helper.api.port);
    for headers in [
        host.clone(),
        format!("{host}Authorization: Bearer wrong\r\n"),
        format!(
            "Host: localhost:{}\r\nAuthorization: Bearer {}\r\n",
            helper.api.port, helper.api.token
        ),
        format!(
            "{host}Authorization: Bearer {}\r\nOrigin: null\r\n",
            helper.api.token
        ),
    ] {
        assert_eq!(
            helper.api.raw("POST", "/v1/shutdown", &headers, "").await.0,
            401
        );
    }

    let outbound = envelope("computer", "phone", 1);
    assert_eq!(helper.api.post("/v1/send", Some(&outbound)).await, 202);
    assert_eq!(receive(&mut socket).await, outbound);
    stored(&mut socket, &outbound, 1).await;
    // Whitespace and key order inside the relay envelope must survive stdout, not just parsed equality.
    let raw = r#"{ "to":"computer", "from":"phone", "room":"test_room", "v":1, "seq":10, "iv":"nonce", "ct":"opaqueCiphertext10" }"#;
    socket
        .send(Message::Text(
            format!(r#"{{"rseq":1,"envelope":{raw}}}"#).into(),
        ))
        .await
        .unwrap();
    let line = timeout(Duration::from_secs(5), helper.lines.next_line())
        .await
        .unwrap()
        .unwrap()
        .unwrap();
    assert!(line.contains(raw), "helper changed the envelope bytes");
    let first: Value = serde_json::from_str(&line).unwrap();
    assert_eq!(
        (first["type"].as_str(), first["rseq"].as_u64()),
        (Some("frame"), Some(1))
    );
    assert!((200..300).contains(&helper.api.post("/v1/ack", Some(&json!({"rseq":1}))).await));
    assert_eq!(receive(&mut socket).await, json!({"t":"ack","rseq":1}));

    let unacked = json!({"rseq":2,"envelope":envelope("phone","computer",11)});
    send(&mut socket, &unacked).await;
    assert_eq!(helper.until("frame").await["rseq"], 2);
    // All three writes arrive, but only the middle envelope gets a persistence receipt.
    let mut attempted: Vec<_> = (2..=4)
        .map(|seq| envelope("computer", "phone", seq))
        .collect();
    attempted[0]["k"] = json!("d");
    assert_eq!(
        helper.api.post("/v1/send", Some(&json!(attempted))).await,
        202
    );
    for frame in &attempted {
        assert_eq!(receive(&mut socket).await, *frame);
    }
    stored(&mut socket, &attempted[1], 2).await;
    let address = relay.listener.local_addr().unwrap();
    drop(relay.listener);
    drop(socket);
    loop {
        let event = helper.next().await;
        assert_eq!(event["type"], "connection");
        if event["state"] == "offline" {
            break;
        }
    }
    let batch = vec![
        envelope("computer", "phone", 5),
        envelope("computer", "phone", 6),
    ];
    assert_eq!(helper.api.post("/v1/send", Some(&json!(batch))).await, 202);
    assert_eq!(helper.api.health().await["queueLength"], 4);

    relay.listener = TcpListener::bind(address).await.unwrap();
    let restored = Instant::now();
    let mut socket = timeout(Duration::from_secs(3), relay.accept(1))
        .await
        .expect("reconnect exceeded three seconds");
    eprintln!(
        "authenticated reconnect {} ms",
        restored.elapsed().as_millis()
    );
    assert_eq!(receive(&mut socket).await, json!({"t":"ack","rseq":1}));
    for (index, expected) in [&attempted[0], &attempted[2]]
        .into_iter()
        .chain(&batch)
        .enumerate()
    {
        assert_eq!(&receive(&mut socket).await, expected);
        stored(&mut socket, expected, index as u64 + 3).await;
    }
    // The relay can replay a retained row, but the same stdout consumer already received it.
    send(
        &mut socket,
        &json!({"rseq":1,"envelope":envelope("phone","computer",10)}),
    )
    .await;
    send(&mut socket, &unacked).await;
    send(
        &mut socket,
        &json!({"rseq":3,"envelope":envelope("phone","computer",12)}),
    )
    .await;
    let event = helper.until("frame").await;
    assert_eq!(event["rseq"], 3);
    assert_eq!(event["envelope"], envelope("phone", "computer", 12));
    assert!((200..300).contains(&helper.api.post("/v1/ack", Some(&json!({"rseq":3}))).await));
    assert_eq!(receive(&mut socket).await, json!({"t":"ack","rseq":3}));
    assert_eq!(helper.api.health().await["queueLength"], 0);
    assert!((200..300).contains(&helper.api.post("/v1/shutdown", None).await));
    helper.finish().await;
}

#[tokio::test]
async fn rejected_live_message_resumes_the_same_room() {
    let directory = sandbox();
    let relay = Relay::new(directory.path()).await;
    let mut helper = Helper::start(&data_dir(directory.path()), &relay.url()).await;
    let mut socket = relay.accept(0).await;
    send(
        &mut socket,
        &json!({"rseq":1,"envelope":envelope("phone","computer",5)}),
    )
    .await;
    assert_eq!(helper.until("frame").await["rseq"], 1);
    assert!((200..300).contains(&helper.api.post("/v1/ack", Some(&json!({"rseq":1}))).await));
    assert_eq!(receive(&mut socket).await, json!({"t":"ack","rseq":1}));

    // T02 closes an authenticated socket when an envelope targets an unpaired recipient.
    let previous = envelope("computer", "phone", 6);
    let raw = r#"{ "v":1, "seq":7, "to":"unpaired", "room":"test_room", "from":"computer", "ct":"opaqueCiphertext7", "iv":"nonce" }"#;
    let next = envelope("computer", "phone", 8);
    let headers = format!(
        "Host: 127.0.0.1:{}\r\nAuthorization: Bearer {}\r\n",
        helper.api.port, helper.api.token
    );
    assert_eq!(
        helper
            .api
            .raw(
                "POST",
                "/v1/send",
                &headers,
                &format!("[{previous},{raw},{next}]")
            )
            .await
            .0,
        202
    );
    assert_eq!(receive(&mut socket).await, previous);
    let frame = timeout(Duration::from_secs(5), socket.next())
        .await
        .unwrap()
        .unwrap()
        .unwrap();
    assert_eq!(
        frame,
        Message::Text(raw.into()),
        "helper changed the outbound envelope bytes"
    );
    assert_eq!(receive(&mut socket).await, next);
    stored(&mut socket, &previous, 1).await;
    socket
        .close(Some(CloseFrame {
            code: 1008.into(),
            reason: "unknown-recipient".into(),
        }))
        .await
        .unwrap();
    assert_eq!(helper.until("error").await["code"], "relay-message");

    let mut socket = timeout(Duration::from_secs(3), relay.accept(1))
        .await
        .unwrap();
    assert_eq!(receive(&mut socket).await, json!({"t":"ack","rseq":1}));
    assert_eq!(receive(&mut socket).await, next);
    assert!((200..300).contains(&helper.api.post("/v1/shutdown", None).await));
    helper.finish().await;
}

#[tokio::test]
async fn pending_uploads_leave_the_heartbeat_route_available() {
    use tokio::{
        io::{AsyncReadExt, AsyncWriteExt},
        net::TcpStream,
    };
    let directory = sandbox();
    let relay = Relay::new(directory.path()).await;
    let helper = Helper::start(&data_dir(directory.path()), &relay.url()).await;
    let mut uploads = Vec::new();
    for seq in 1..=2 {
        let body = envelope("computer", "phone", seq).to_string();
        let mut stream = TcpStream::connect(("127.0.0.1", helper.api.port))
            .await
            .unwrap();
        let headers = format!(
            "POST /v1/send HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nAuthorization: Bearer {}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nExpect: 100-continue\r\nConnection: close\r\n\r\n",
            helper.api.port,
            helper.api.token,
            body.len()
        );
        stream.write_all(headers.as_bytes()).await.unwrap();
        // The interim response confirms this authorized upload holds a slot.
        const CONTINUE: &[u8] = b"HTTP/1.1 100 Continue\r\n\r\n";
        let mut interim = [0; CONTINUE.len()];
        timeout(Duration::from_secs(2), stream.read_exact(&mut interim))
            .await
            .unwrap()
            .unwrap();
        assert_eq!(interim, CONTINUE);
        uploads.push((stream, body));
    }
    let third = envelope("computer", "phone", 3);
    assert_eq!(helper.api.post("/v1/send", Some(&third)).await, 429);
    assert!((200..300).contains(&helper.api.post("/v1/heartbeat", None).await));
    for (mut stream, body) in uploads {
        stream.write_all(body.as_bytes()).await.unwrap();
        let mut response = String::new();
        timeout(Duration::from_secs(3), stream.read_to_string(&mut response))
            .await
            .unwrap()
            .unwrap();
        assert!(response.starts_with("HTTP/1.1 202 "));
    }
    assert_eq!(helper.api.post("/v1/send", Some(&third)).await, 202);
    assert_eq!(helper.api.health().await["queueLength"], 3);
    assert!((200..300).contains(&helper.api.post("/v1/shutdown", None).await));
    helper.finish().await;
}

#[tokio::test]
async fn offline_queue_drops_only_classified_deltas() {
    let directory = sandbox();
    let relay = Relay::new(directory.path()).await;
    let mut helper = Helper::start(&data_dir(directory.path()), &relay.url()).await;
    // Delay the TLS handshake until after the queue fills, keeping the test independent of reconnect timing.
    let mut batch: Vec<_> = (1..=2000)
        .map(|seq| envelope("computer", "phone", seq))
        .collect();
    batch[1] = json!({"envelope":batch[1],"deltaRow":"row_a"});
    assert_eq!(helper.api.post("/v1/send", Some(&json!(batch))).await, 202);
    assert_eq!(
        helper
            .api
            .post("/v1/send", Some(&envelope("computer", "phone", 2001)))
            .await,
        202
    );
    assert_eq!(helper.until("gap").await["rows"], json!(["row_a"]));
    assert_eq!(helper.until("error").await["code"], "queue-cap");
    assert_eq!(
        helper
            .api
            .post("/v1/send", Some(&envelope("computer", "phone", 2002)))
            .await,
        429
    );
    assert_eq!(helper.api.health().await["queueLength"], 2000);
    let mut socket = relay.accept(0).await;
    for seq in (1..=2001).filter(|&seq| seq != 2) {
        assert_eq!(
            receive(&mut socket).await,
            envelope("computer", "phone", seq)
        );
    }
    assert!((200..300).contains(&helper.api.post("/v1/shutdown", None).await));
    helper.finish().await;
}

#[tokio::test]
async fn replaced_socket_terminates_the_helper() {
    let directory = sandbox();
    let relay = Relay::new(directory.path()).await;
    let mut helper = Helper::start(&data_dir(directory.path()), &relay.url()).await;
    let mut socket = relay.accept(0).await;
    socket
        .close(Some(CloseFrame {
            code: 4002.into(),
            reason: "replaced".into(),
        }))
        .await
        .unwrap();
    assert_eq!(helper.until("error").await["code"], "replaced");
    helper.finish().await;
}

/// The lease the two tests below ran with before it grew to two minutes (src/state.rs, LEASE).
const SHORT_LEASE_MS: &str = "20000";

/// A relay that reads its socket all the time, as the real one does, so the
/// helper's keepalive pings are answered while the session is stalled; what
/// the helper sends arrives on `heard`, and `say` sends to the helper.
fn reading_relay(
    mut socket: support::relay::Socket,
) -> (
    tokio::sync::mpsc::UnboundedSender<Value>,
    tokio::sync::mpsc::UnboundedReceiver<Value>,
    tokio::task::JoinHandle<()>,
) {
    let (say, mut said) = tokio::sync::mpsc::unbounded_channel::<Value>();
    let (heard_tx, heard) = tokio::sync::mpsc::unbounded_channel();
    let task = tokio::spawn(async move {
        loop {
            tokio::select! {
                message = socket.next() => match message {
                    Some(Ok(Message::Text(text))) => {
                        let _ = heard_tx.send(serde_json::from_str::<Value>(&text).unwrap());
                    }
                    Some(Ok(_)) => {}
                    _ => return,
                },
                out = said.recv() => match out {
                    Some(value) => send(&mut socket, &value).await,
                    None => return,
                },
            }
        }
    });
    (say, heard, task)
}

/// The session's engine stalls (a long tool call, a computer out of CPU or
/// memory): no heartbeat, and nobody reads stdout, for 30 s and then 60 s.
/// The helper keeps the relay's socket the whole time, with no reconnect; what
/// the phone sent meanwhile is all in stdout, in order and once, the moment the
/// engine reads again; and the computer's answer goes out at once.
#[tokio::test]
async fn a_stalled_session_keeps_the_room_socket_and_loses_nothing() {
    let directory = sandbox();
    let relay = Relay::new(directory.path()).await;
    let mut helper = Helper::start(&data_dir(directory.path()), &relay.url()).await;
    let socket = relay.accept(0).await;
    assert_eq!(helper.until("connection").await["state"], "reconnecting");
    assert_eq!(helper.until("connection").await["state"], "live");
    let (say, mut heard, _relay_task) = reading_relay(socket);
    let mut rseq = 0;
    for stall in [30, 60] {
        let stalled = Instant::now();
        let first = rseq + 1;
        // The phone writes three times during the stall: at its start, in its middle and at its end.
        for at in [1, stall / 2, stall - 1] {
            sleep(Duration::from_secs(at).saturating_sub(stalled.elapsed())).await;
            rseq += 1;
            say.send(json!({"rseq": rseq, "envelope": envelope("phone", "computer", rseq)}))
                .unwrap();
        }
        sleep(Duration::from_secs(stall).saturating_sub(stalled.elapsed())).await;
        // The engine runs again: everything is already waiting, in order, once.
        let resumed = Instant::now();
        for expected in first..=rseq {
            let event = helper.next().await;
            assert_eq!(
                event["type"], "frame",
                "no reconnect during a {stall} s stall: {event}"
            );
            assert_eq!(event["rseq"], expected);
            assert_eq!(event["envelope"], envelope("phone", "computer", expected));
        }
        let recovered = resumed.elapsed();
        assert!((200..300).contains(&helper.api.post("/v1/heartbeat", None).await));
        assert!(
            (200..300).contains(
                &helper
                    .api
                    .post("/v1/ack", Some(&json!({"rseq": rseq})))
                    .await
            )
        );
        let answer = envelope("computer", "phone", rseq);
        assert_eq!(
            helper.api.post("/v1/send", Some(&json!([answer]))).await,
            202
        );
        let sent = Instant::now();
        let mut got = Vec::new();
        while got.len() < 2 {
            got.push(
                timeout(Duration::from_secs(5), heard.recv())
                    .await
                    .unwrap()
                    .unwrap(),
            );
        }
        assert_eq!(got[0], json!({"t": "ack", "rseq": rseq}));
        assert_eq!(got[1], answer);
        println!(
            "stall {stall} s: {} frames in stdout {} ms after the engine woke; answer at the relay {} ms after it was sent",
            rseq - first + 1,
            recovered.as_millis(),
            sent.elapsed().as_millis()
        );
        assert_eq!(helper.api.health().await["state"], "live");
    }
    // One socket the whole time: the helper never dialled again.
    assert!(
        timeout(Duration::from_millis(500), relay.listener.accept())
            .await
            .is_err()
    );
    assert!((200..300).contains(&helper.api.post("/v1/shutdown", None).await));
    helper.finish().await;
}

/// The session that reads the helper's stdout has ended: the helper sees its
/// pipe closed at the next empty line and ends within seconds, long before the
/// lease would end it.
#[tokio::test]
async fn a_helper_whose_reader_is_gone_ends_at_once() {
    let directory = sandbox();
    let relay = Relay::new(directory.path()).await;
    let helper = Helper::start(&data_dir(directory.path()), &relay.url()).await;
    let _socket = relay.accept(0).await;
    let Helper {
        mut child, lines, ..
    } = helper;
    let gone = Instant::now();
    drop(lines);
    timeout(Duration::from_secs(8), child.wait())
        .await
        .expect("a helper nobody reads did not end")
        .unwrap();
    println!(
        "ended {} ms after its reader went",
        gone.elapsed().as_millis()
    );
}

// Run this test in its own process so the helper outlives its real spawning parent.
#[tokio::test]
#[ignore = "spawned by heartbeat_survives_the_original_parent"]
async fn spawning_parent() {
    let Some(data) = std::env::var_os("AFAR_TEST_PARENT_DATA") else {
        return;
    };
    let relay = std::env::var("AFAR_TEST_PARENT_RELAY").unwrap();
    let mut child = helper_command(Path::new(&data), &relay, std::process::id())
        .stdout(Stdio::inherit())
        .stderr(Stdio::inherit())
        .spawn()
        .unwrap();
    give_token(&mut child).await;
    // Dropping a Tokio child normally leaves it running. Returning terminates the actual spawning process.
}

#[tokio::test]
async fn heartbeat_survives_the_original_parent() {
    use tokio::io::{AsyncReadExt, BufReader};
    let directory = sandbox();
    let relay = Relay::new(directory.path()).await;
    let data = data_dir(directory.path());
    let mut parent = Command::new(std::env::current_exe().unwrap())
        .args(["--ignored", "--exact", "spawning_parent", "--nocapture"])
        .env("AFAR_TEST_LEASE_MS", SHORT_LEASE_MS)
        .env("AFAR_TEST_PARENT_DATA", data)
        .env("AFAR_TEST_PARENT_RELAY", relay.url())
        .stdout(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .unwrap();
    let mut stdout = BufReader::new(parent.stdout.take().unwrap());
    assert!(
        timeout(Duration::from_secs(5), parent.wait())
            .await
            .unwrap()
            .unwrap()
            .success()
    );
    let api = timeout(Duration::from_secs(5), async {
        let mut line = String::new();
        loop {
            line.clear();
            assert!(stdout.read_line(&mut line).await.unwrap() > 0);
            // The fixture and helper share stdout. Ignore Rust's test-harness messages.
            if let Some(start) = line.find('{') {
                let mut values =
                    serde_json::Deserializer::from_str(&line[start..]).into_iter::<Value>();
                if let Some(Ok(ready)) = values.next()
                    && ready["type"] == "ready"
                {
                    break Api::from_ready(&ready);
                }
            }
        }
    })
    .await
    .unwrap();
    let _socket = relay.accept(0).await;
    for _ in 0..5 {
        sleep(Duration::from_secs(5)).await;
        assert!((200..300).contains(&api.post("/v1/heartbeat", None).await));
    }
    assert_eq!(api.health().await["state"], "live");
    let last_heartbeat = Instant::now();
    // EOF is observable only when both the spawning process and its helper have closed stdout.
    timeout(Duration::from_secs(23), stdout.read_to_end(&mut Vec::new()))
        .await
        .expect("orphan helper did not exit after final heartbeat")
        .unwrap();
    assert!(last_heartbeat.elapsed() >= Duration::from_secs(19));
}

#[tokio::test]
async fn idle_helper_exits_even_with_a_live_parent_and_relay() {
    let directory = sandbox();
    let relay = Relay::new(directory.path()).await;
    let start = Instant::now();
    let mut command = helper_command(
        &data_dir(directory.path()),
        &relay.url(),
        std::process::id(),
    );
    command.env("AFAR_TEST_LEASE_MS", SHORT_LEASE_MS);
    let mut helper = Helper::spawn(command).await;
    let _socket = relay.accept(0).await;
    let status = timeout(Duration::from_secs(23), helper.child.wait())
        .await
        .expect("idle helper did not exit")
        .unwrap();
    assert!(status.success());
    assert!(start.elapsed() >= Duration::from_secs(19));
}

#[cfg(unix)]
#[tokio::test]
async fn insecure_unix_modes_fail_before_ready() {
    use std::os::unix::fs::PermissionsExt;
    for (directory_mode, file_mode) in [(0o755, 0o600), (0o700, 0o644)] {
        let directory = sandbox();
        let data = data_dir(directory.path());
        let discovery = data.join("discovery.json");
        std::fs::write(&discovery, "{}").unwrap();
        std::fs::set_permissions(&data, std::fs::Permissions::from_mode(directory_mode)).unwrap();
        std::fs::set_permissions(&discovery, std::fs::Permissions::from_mode(file_mode)).unwrap();
        let token = directory.path().join("stdin");
        std::fs::write(&token, format!("{}\n", support::ROOM_TOKEN)).unwrap();
        let mut command = helper_command(&data, "https://127.0.0.1:1", std::process::id());
        let result = timeout(
            Duration::from_secs(3),
            command
                .stdin(std::fs::File::open(token).unwrap())
                .kill_on_drop(true)
                .output(),
        )
        .await
        .expect("helper accepted an insecure data directory")
        .unwrap();
        assert!(!result.status.success());
        assert!(result.stdout.is_empty());
    }
}
