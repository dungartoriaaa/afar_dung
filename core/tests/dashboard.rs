//! `afar-core dashboard` end to end on 127.0.0.1: the browser is raw HTTP over
//! a TCP stream and the mod is stdout plus the control API.

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use serde_json::{Value, json};
use std::{process::Stdio, time::Duration};
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader, Lines},
    net::TcpStream,
    process::{ChildStdout, Command},
    time::timeout,
};

struct Response {
    status: u16,
    head: String,
    body: String,
}

impl Response {
    fn header(&self, name: &str) -> Option<&str> {
        self.head.lines().find_map(|line| {
            let (key, value) = line.split_once(':')?;
            key.eq_ignore_ascii_case(name).then(|| value.trim())
        })
    }
}

async fn http(port: u16, request: &str, body: &str) -> Response {
    timeout(Duration::from_secs(5), async {
        let mut stream = TcpStream::connect(("127.0.0.1", port)).await.unwrap();
        let head = format!(
            "{request}Host: 127.0.0.1:{port}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
        );
        stream.write_all(head.as_bytes()).await.unwrap();
        let mut response = String::new();
        stream.read_to_string(&mut response).await.unwrap();
        let (head, body) = response.split_once("\r\n\r\n").unwrap();
        let status = head.split_whitespace().nth(1).unwrap().parse().unwrap();
        let response = Response {
            status,
            head: head.to_owned(),
            body: body.to_owned(),
        };
        assert!(
            !response.head.to_ascii_lowercase().contains("access-control-"),
            "no CORS header: {}",
            response.head
        );
        response
    })
    .await
    .expect("dashboard HTTP deadline")
}

async fn next(lines: &mut Lines<BufReader<ChildStdout>>) -> Value {
    let line = timeout(Duration::from_secs(5), lines.next_line())
        .await
        .expect("dashboard stdout deadline")
        .unwrap()
        .expect("dashboard stdout ended");
    serde_json::from_str(&line).unwrap()
}

#[tokio::test]
async fn the_page_opens_once_and_its_api_goes_through_the_mod() {
    let mut child = Command::new(env!("CARGO_BIN_EXE_afar-core"))
        .args(["dashboard", "--parent-pid", &std::process::id().to_string()])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .unwrap();
    let mut lines = BufReader::new(child.stdout.take().unwrap()).lines();
    let ready = next(&mut lines).await;
    assert_eq!(
        (ready["type"].as_str(), ready["dashboard"].as_u64()),
        (Some("ready"), Some(2))
    );
    assert!(
        ready["helperVersion"]
            .as_str()
            .is_some_and(|v| !v.is_empty())
    );
    let port: u16 = ready["port"].as_u64().unwrap().try_into().unwrap();
    let token = ready["token"].as_str().unwrap().to_owned();
    let open = ready["open"].as_str().unwrap().to_owned();
    for secret in [&token, &open] {
        assert_eq!(URL_SAFE_NO_PAD.decode(secret).unwrap().len(), 32);
    }
    assert_ne!(token, open);
    let control = |path: &str| {
        format!(
            "POST {path} HTTP/1.1\r\nAuthorization: Bearer {token}\r\nContent-Type: application/json\r\n"
        )
    };

    // The mod's routes need its bearer; the open token is not one.
    assert_eq!(http(port, &control("/v1/heartbeat"), "").await.status, 204);
    let wrong = format!("POST /v1/heartbeat HTTP/1.1\r\nAuthorization: Bearer {open}\r\n");
    let refused = http(port, &wrong, "").await;
    assert_eq!(refused.status, 401);
    assert_eq!(refused.header("connection"), Some("close"));

    // The page holds no secret, and nothing ever sets a cookie.
    let page = http(port, "GET / HTTP/1.1\r\nSec-Fetch-Site: none\r\n", "").await;
    assert_eq!(page.status, 200);
    assert_eq!(page.header("cache-control"), Some("no-store"));
    assert_eq!(page.header("x-frame-options"), Some("DENY"));
    assert!(
        page.header("content-security-policy")
            .is_some_and(|v| v.starts_with("default-src 'none'"))
    );
    assert!(page.header("set-cookie").is_none());
    for secret in [&token, &open] {
        assert!(!page.body.contains(secret.as_str()));
    }

    // The probe's attack: a client outside any browser has no bearer, and
    // without an Origin it cannot trade the link either.
    let pair = "POST /api/pair.start HTTP/1.1\r\nContent-Type: application/json\r\n";
    assert_eq!(http(port, pair, "{}").await.status, 403, "no Origin");
    let origin = format!("Origin: http://127.0.0.1:{port}\r\n");
    let forged = format!("{pair}{origin}Cookie: afar_dashboard=x\r\n");
    assert_eq!(http(port, &forged, "{}").await.status, 401);
    let bare = format!("POST /session HTTP/1.1\r\nX-Afar-Open: {open}\r\n");
    assert_eq!(http(port, &bare, "").await.status, 403, "no Origin");

    // The page trades the link once for its bearer, in a JSON body.
    let trade = format!("{bare}{origin}Sec-Fetch-Site: same-origin\r\n");
    let exchange = http(port, &trade, "").await;
    assert_eq!(exchange.status, 200);
    assert!(exchange.header("set-cookie").is_none());
    let session = serde_json::from_str::<Value>(&exchange.body).unwrap()["session"]
        .as_str()
        .unwrap()
        .to_owned();
    assert_eq!(URL_SAFE_NO_PAD.decode(&session).unwrap().len(), 32);
    for other in [&token, &open] {
        assert_ne!(&session, other);
    }
    let bearer = format!("Authorization: Bearer {session}\r\n");
    let control_as_page =
        format!("GET /api/devices HTTP/1.1\r\n{origin}Authorization: Bearer {token}\r\n");
    assert_eq!(http(port, &control_as_page, "").await.status, 401);
    let page_as_control = format!("POST /v1/heartbeat HTTP/1.1\r\n{bearer}");
    assert_eq!(http(port, &page_as_control, "").await.status, 401);
    let unsigned = format!("{pair}{bearer}");
    assert_eq!(http(port, &unsigned, "{}").await.status, 403, "no Origin");

    // A bridged request: the mod reads it on stdout and answers by /v1/reply.
    let api = format!(
        "POST /api/devices.revoke HTTP/1.1\r\n{bearer}{origin}\
         Sec-Fetch-Site: same-origin\r\nContent-Type: application/json\r\n"
    );
    let browser = tokio::spawn(async move { http(port, &api, r#"{"device":"phone-1"}"#).await });
    let request = next(&mut lines).await;
    assert_eq!(request["type"], "request");
    assert_eq!(
        (&request["method"], &request["op"], &request["body"]),
        (
            &json!("POST"),
            &json!("devices.revoke"),
            &json!({"device":"phone-1"})
        )
    );
    let id = request["id"].as_u64().unwrap();
    let answer = json!({"id":id,"status":200,"body":{"revoked":true}}).to_string();
    assert_eq!(http(port, &control("/v1/reply"), &answer).await.status, 204);
    let answered = browser.await.unwrap();
    assert_eq!(answered.status, 200);
    assert_eq!(answered.header("content-type"), Some("application/json"));
    assert_eq!(
        serde_json::from_str::<Value>(&answered.body).unwrap(),
        json!({"revoked":true})
    );
    assert_eq!(
        http(port, &control("/v1/reply"), &answer).await.status,
        404,
        "answered once"
    );

    assert_eq!(http(port, &control("/v1/shutdown"), "").await.status, 204);
    let stopped = next(&mut lines).await;
    assert_eq!(stopped, json!({"type":"stopped","reason":"stop"}));
    let status = timeout(Duration::from_secs(5), child.wait())
        .await
        .expect("dashboard did not exit")
        .unwrap();
    assert!(status.success(), "{status}");
    let mut logs = String::new();
    child
        .stderr
        .take()
        .unwrap()
        .read_to_string(&mut logs)
        .await
        .unwrap();
    for secret in [&token, &open, &session] {
        assert!(!logs.contains(secret.as_str()), "a secret reached stderr");
    }
}

#[tokio::test]
async fn a_second_use_of_the_link_stops_the_helper() {
    let mut child = Command::new(env!("CARGO_BIN_EXE_afar-core"))
        .args(["dashboard", "--parent-pid", &std::process::id().to_string()])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .unwrap();
    let mut lines = BufReader::new(child.stdout.take().unwrap()).lines();
    let ready = next(&mut lines).await;
    let port: u16 = ready["port"].as_u64().unwrap().try_into().unwrap();
    let open = ready["open"].as_str().unwrap();
    let trade = format!(
        "POST /session HTTP/1.1\r\nX-Afar-Open: {open}\r\nOrigin: http://127.0.0.1:{port}\r\n"
    );
    let wrong = trade.replace(open, "guess");
    assert_eq!(http(port, &wrong, "").await.status, 403);
    // Whoever read the link first gets a session; the person's page, a
    // moment later, ends it for both.
    assert_eq!(http(port, &trade, "").await.status, 200);
    let again = http(port, &trade, "").await;
    assert_eq!(again.status, 409);
    assert!(again.body.contains("used twice"), "{}", again.body);
    let stopped = next(&mut lines).await;
    assert_eq!(stopped, json!({"type":"stopped","reason":"reused"}));
    let status = timeout(Duration::from_secs(5), child.wait())
        .await
        .expect("dashboard did not exit")
        .unwrap();
    assert!(status.success(), "{status}");
}
