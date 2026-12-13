//! `afar-core direct` end to end on 127.0.0.1 only: a phone made of a second
//! str0m instance opens a data channel to the helper, and the mod's side is
//! the loopback API and stdout. Nothing binds any other address and no STUN
//! server is asked, so no firewall is involved.

#[allow(dead_code)]
mod support;

use serde_json::{Value, json};
use std::{process::Stdio, time::Duration};
use str0m::{
    Candidate, Event, Input, Output, Rtc,
    change::{SdpAnswer, SdpPendingOffer},
    channel::ChannelId,
    net::{Protocol, Receive},
};
use support::{Api, ROOM, envelope};
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, BufReader, Lines},
    net::UdpSocket,
    process::{Child, ChildStdout, Command},
    time::{Instant, timeout},
};

struct Direct {
    child: Child,
    api: Api,
    lines: Lines<BufReader<ChildStdout>>,
}

impl Direct {
    async fn start() -> Self {
        let mut child = Command::new(env!("CARGO_BIN_EXE_afar-core"))
            .args([
                "direct",
                "--parent-pid",
                &std::process::id().to_string(),
                "--room",
                ROOM,
            ])
            .args(["--bind", "127.0.0.1", "--stun", "none"])
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true)
            .spawn()
            .unwrap();
        let mut lines = BufReader::new(child.stdout.take().unwrap()).lines();
        let ready = next(&mut lines).await;
        assert_eq!(
            (ready["type"].as_str(), ready["direct"].as_u64()),
            (Some("ready"), Some(1))
        );
        let api = Api::from_ready(&ready);
        Self { child, api, lines }
    }

    async fn event(&mut self, kind: &str) -> Value {
        let event = next(&mut self.lines).await;
        assert_eq!(event["type"], kind, "{event}");
        event
    }

    async fn call(&self, path: &str, body: Value) -> (u16, Value) {
        let (status, text) = self.api.request("POST", path, Some(&body)).await;
        (status, serde_json::from_str(&text).unwrap_or(Value::Null))
    }
}

async fn next(lines: &mut Lines<BufReader<ChildStdout>>) -> Value {
    // Longer than the helper's 15 s silence, the slowest event a test waits for.
    let line = timeout(Duration::from_secs(20), async {
        loop {
            let line = lines
                .next_line()
                .await
                .unwrap()
                .expect("helper stdout ended");
            // Skip the empty lines that tell the helper its reader is gone (output.rs).
            if !line.is_empty() {
                return line;
            }
        }
    })
    .await
    .expect("helper stdout deadline");
    serde_json::from_str(&line).unwrap()
}

/// The phone: a str0m offerer on its own loopback socket.
struct Phone {
    rtc: Rtc,
    socket: UdpSocket,
    channel: ChannelId,
    open: bool,
    closed: bool,
    received: Vec<String>,
}

impl Phone {
    async fn offer() -> (Self, String, SdpPendingOffer) {
        let socket = UdpSocket::bind("127.0.0.1:0").await.unwrap();
        let mut rtc = Rtc::builder().build(std::time::Instant::now());
        rtc.add_local_candidate(Candidate::host(socket.local_addr().unwrap(), "udp").unwrap());
        let mut change = rtc.sdp_api();
        let channel = change.add_channel("afar".into());
        let (offer, pending) = change.apply().unwrap();
        let phone = Self {
            rtc,
            socket,
            channel,
            open: false,
            closed: false,
            received: Vec::new(),
        };
        (phone, offer.to_sdp_string(), pending)
    }

    fn drain(&mut self) -> std::time::Instant {
        loop {
            match self.rtc.poll_output().unwrap() {
                Output::Timeout(at) => return at,
                Output::Transmit(t) => {
                    let _ = self.socket.try_send_to(&t.contents, t.destination);
                }
                Output::Event(Event::ChannelOpen(..)) => self.open = true,
                Output::Event(Event::ChannelClose(_)) => self.closed = true,
                Output::Event(Event::ChannelData(data)) => {
                    self.received.push(String::from_utf8(data.data).unwrap())
                }
                Output::Event(_) => {}
            }
        }
    }

    /// Runs the phone until `done` holds, or fails after five seconds.
    async fn until(&mut self, done: impl Fn(&Self) -> bool) {
        let end = Instant::now() + Duration::from_secs(5);
        let mut buf = vec![0; 2048];
        loop {
            let wake = self.drain();
            if done(self) {
                return;
            }
            assert!(Instant::now() < end, "phone condition deadline");
            let wake = Instant::from_std(wake).min(Instant::now() + Duration::from_millis(50));
            tokio::select! {
                read = self.socket.recv_from(&mut buf) => {
                    let (n, source) = read.unwrap();
                    let destination = self.socket.local_addr().unwrap();
                    let receive = Receive::new(Protocol::Udp, source, destination, &buf[..n]).unwrap();
                    self.rtc.handle_input(Input::Receive(std::time::Instant::now(), receive)).unwrap();
                }
                _ = tokio::time::sleep_until(wake) => {
                    self.rtc.handle_input(Input::Timeout(std::time::Instant::now())).unwrap();
                }
            }
        }
    }

    fn write(&mut self, text: &str) {
        assert!(
            self.rtc
                .channel(self.channel)
                .unwrap()
                .write(false, text.as_bytes())
                .unwrap()
        );
    }
}

#[tokio::test]
async fn a_phone_links_directly_and_envelopes_flow_both_ways() {
    let mut direct = Direct::start().await;
    let (mut phone, offer, pending) = Phone::offer().await;
    let (status, answer) = direct
        .call(
            "/v1/rtc/offer",
            json!({"peer":"phone1","linkId":"link-a","sdp":offer}),
        )
        .await;
    assert_eq!(status, 200, "{answer}");
    let answer = answer["sdp"].as_str().unwrap();
    assert!(
        answer.contains("127.0.0.1"),
        "only the loopback candidate is offered"
    );
    phone
        .rtc
        .sdp_api()
        .accept_answer(pending, SdpAnswer::from_sdp_string(answer).unwrap())
        .unwrap();
    let opened = Instant::now();
    phone.until(|p| p.open).await;
    let event = direct.event("link").await;
    assert_eq!(
        (event["peer"].as_str(), event["state"].as_str()),
        (Some("phone1"), Some("open"))
    );
    eprintln!("direct link open in {} ms", opened.elapsed().as_millis());

    // Phone to computer: the envelope reaches stdout unchanged; its ack marks reach the API.
    let inbound = envelope("phone1", "computer", 7);
    phone.write(&inbound.to_string());
    phone.write(r#"{"t":"ack","marks":[[0,3]]}"#);
    phone.until(|_| true).await;
    let frame = direct.event("frame").await;
    assert_eq!(
        (frame["peer"].as_str(), &frame["envelope"]),
        (Some("phone1"), &inbound)
    );
    let (_, peers) = direct.api.request("GET", "/v1/rtc/peers", None).await;
    let peers: Value = serde_json::from_str(&peers).unwrap();
    assert_eq!(peers["peers"][0]["state"], "open");
    assert_eq!(peers["peers"][0]["ack"], json!([[0, 3]]));

    // Computer to phone, with its marks; a wrong link or recipient is refused.
    let outbound = envelope("computer", "phone1", 9);
    let (status, sent) = direct
        .call(
            "/v1/rtc/send",
            json!({"peer":"phone1","linkId":"link-a","frames":[outbound]}),
        )
        .await;
    assert_eq!((status, &sent["ack"]), (200, &json!([[0, 3]])));
    let wrong_link = json!({"peer":"phone1","linkId":"link-b","frames":[outbound]});
    assert_eq!(direct.call("/v1/rtc/send", wrong_link).await.0, 409);
    let other =
        json!({"peer":"phone1","linkId":"link-a","frames":[envelope("computer","phone2",10)]});
    assert_eq!(direct.call("/v1/rtc/send", other).await.0, 400);
    let marks = json!({"peer":"phone1","linkId":"link-a","marks":[[4,4194310]]});
    assert_eq!(direct.call("/v1/rtc/ack", marks).await.0, 204);
    let started = Instant::now();
    phone
        .until(|p| p.received.iter().any(|m| m.contains("4194310")))
        .await;
    eprintln!("computer to phone in {} ms", started.elapsed().as_millis());
    let text = outbound.to_string();
    assert!(phone.received.contains(&text));
    assert!(
        phone
            .received
            .contains(&r#"{"t":"ack","marks":[[4,4194310]]}"#.to_owned())
    );

    // The computer closes the link: stdout says so, the phone hears goodbye, sends are refused.
    assert_eq!(
        direct
            .call("/v1/rtc/close", json!({"peer":"phone1"}))
            .await
            .0,
        204
    );
    let event = direct.event("link").await;
    assert_eq!(
        (event["state"].as_str(), event["reason"].as_str()),
        (Some("closed"), Some("closed by computer"))
    );
    phone
        .until(|p| {
            p.closed || !p.rtc.is_alive() || p.received.iter().any(|m| m == r#"{"t":"bye"}"#)
        })
        .await;
    let again = json!({"peer":"phone1","linkId":"link-a","frames":[outbound]});
    assert_eq!(direct.call("/v1/rtc/send", again).await.0, 409);

    assert_eq!(direct.api.post("/v1/shutdown", None).await, 204);
    let status = timeout(Duration::from_secs(5), direct.child.wait())
        .await
        .unwrap()
        .unwrap();
    assert!(status.success());
    let mut logs = String::new();
    direct
        .child
        .stderr
        .take()
        .unwrap()
        .read_to_string(&mut logs)
        .await
        .unwrap();
    assert!(
        !logs.contains(&direct.api.token) && !logs.contains("opaqueCiphertext"),
        "helper logged private data"
    );
}

#[tokio::test]
async fn a_new_offer_replaces_the_link_and_a_phone_that_goes_silent_is_dropped() {
    let mut direct = Direct::start().await;
    let (mut first, offer, pending) = Phone::offer().await;
    let (_, answer) = direct
        .call(
            "/v1/rtc/offer",
            json!({"peer":"p","linkId":"one","sdp":offer}),
        )
        .await;
    first
        .rtc
        .sdp_api()
        .accept_answer(
            pending,
            SdpAnswer::from_sdp_string(answer["sdp"].as_str().unwrap()).unwrap(),
        )
        .unwrap();
    first.until(|p| p.open).await;
    assert_eq!(direct.event("link").await["state"], "open");

    // The phone redials (a new page, or after a failed restart): the old link closes first.
    let (mut second, offer, pending) = Phone::offer().await;
    let (_, answer) = direct
        .call(
            "/v1/rtc/offer",
            json!({"peer":"p","linkId":"two","sdp":offer}),
        )
        .await;
    let closed = direct.event("link").await;
    assert_eq!(
        (closed["linkId"].as_str(), closed["reason"].as_str()),
        (Some("one"), Some("replaced"))
    );
    second
        .rtc
        .sdp_api()
        .accept_answer(
            pending,
            SdpAnswer::from_sdp_string(answer["sdp"].as_str().unwrap()).unwrap(),
        )
        .unwrap();
    second.until(|p| p.open).await;
    let open = direct.event("link").await;
    assert_eq!(
        (open["linkId"].as_str(), open["state"].as_str()),
        (Some("two"), Some("open"))
    );

    // A garbage offer is refused without touching the open link.
    let (status, _) = direct
        .call(
            "/v1/rtc/offer",
            json!({"peer":"p","linkId":"three","sdp":"v=0"}),
        )
        .await;
    assert_eq!(status, 400);
    // So is one that reads but that WebRTC refuses (no DTLS fingerprint): the open link stays.
    let (_, refused, _) = Phone::offer().await;
    let refused: String = refused
        .split("\r\n")
        .filter(|line| !line.starts_with("a=fingerprint"))
        .map(|line| format!("{line}\r\n"))
        .collect();
    let (status, _) = direct
        .call(
            "/v1/rtc/offer",
            json!({"peer":"p","linkId":"four","sdp":refused.trim_end()}),
        )
        .await;
    assert_eq!(status, 400);
    // A phone's later candidates: an mDNS name the helper cannot use does not hide the address after it.
    let candidates = [
        "candidate:1 1 udp 2122260223 0d5f3a2e-1111-2222-3333-444455556666.local 50001 typ host",
        "candidate:2 1 udp 1686052607 127.0.0.1 50002 typ srflx raddr 0.0.0.0 rport 0",
    ];
    let ice = json!({"peer":"p","linkId":"two","candidates":candidates});
    assert_eq!(direct.call("/v1/rtc/ice", ice).await.0, 204);
    let none = json!({"peer":"p","linkId":"two","candidates":["candidate:x"]});
    assert_eq!(direct.call("/v1/rtc/ice", none).await.0, 400);

    // Nothing from the phone (no frame, no heartbeat): quiet after 4 s, so the mod reads the
    // relay at its fast pace for a restart offer; dropped after 15 s, saying why.
    let silent = Instant::now();
    let quiet = timeout(Duration::from_secs(6), direct.event("link"))
        .await
        .unwrap();
    assert_eq!(
        (quiet["linkId"].as_str(), quiet["state"].as_str()),
        (Some("two"), Some("quiet"))
    );
    let closed = timeout(Duration::from_secs(16), direct.event("link"))
        .await
        .unwrap();
    assert_eq!(
        (closed["linkId"].as_str(), closed["reason"].as_str()),
        (Some("two"), Some("silent"))
    );
    assert!(silent.elapsed() >= Duration::from_secs(14));
}
