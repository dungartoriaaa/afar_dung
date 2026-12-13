pub mod relay;

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use serde_json::Value;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;
use tempfile::TempDir;
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader, Lines},
    net::TcpStream,
    process::{Child, ChildStdout, Command},
    time::timeout,
};

pub const ROOM: &str = "test_room";
pub const ROOM_TOKEN: &str = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

pub fn sandbox() -> TempDir {
    let target = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("target")
        .join("test-data");
    std::fs::create_dir_all(&target).unwrap();
    tempfile::tempdir_in(target).unwrap()
}

pub fn data_dir(sandbox: &Path) -> PathBuf {
    let path = sandbox.join("data");
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        std::fs::DirBuilder::new()
            .mode(0o700)
            .create(&path)
            .unwrap();
    }
    #[cfg(not(unix))]
    std::fs::create_dir(&path).unwrap();
    path
}

pub fn helper_command(data: &Path, relay: &str, parent: u32) -> Command {
    let mut command = Command::new(env!("CARGO_BIN_EXE_afar-core"));
    command
        .arg("serve")
        .arg("--parent-pid")
        .arg(parent.to_string())
        .arg("--data")
        .arg(data)
        .arg("--relay")
        .arg(relay)
        .arg("--room")
        .arg(ROOM)
        .env("SSL_CERT_FILE", data.parent().unwrap().join("ca.pem"))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    command
}

pub async fn give_token(child: &mut Child) {
    child
        .stdin
        .take()
        .unwrap()
        .write_all(format!("{ROOM_TOKEN}\n").as_bytes())
        .await
        .unwrap();
}

pub struct Helper {
    pub child: Child,
    pub api: Api,
    pub lines: Lines<BufReader<ChildStdout>>,
}

impl Helper {
    pub async fn start(data: &Path, relay: &str) -> Self {
        Self::spawn(helper_command(data, relay, std::process::id())).await
    }

    pub async fn spawn(mut command: Command) -> Self {
        let mut child = command.kill_on_drop(true).spawn().unwrap();
        give_token(&mut child).await;
        let mut lines = BufReader::new(child.stdout.take().unwrap()).lines();
        let ready = next_line(&mut lines).await;
        assert_eq!(ready["type"], "ready");
        assert!(
            ready["helperVersion"]
                .as_str()
                .is_some_and(|v| !v.is_empty())
        );
        assert_eq!(ready["protocolVersion"], 1);
        let api = Api::from_ready(&ready);
        Self { child, api, lines }
    }

    pub async fn next(&mut self) -> Value {
        next_line(&mut self.lines).await
    }

    pub async fn until(&mut self, kind: &str) -> Value {
        timeout(Duration::from_secs(5), async {
            loop {
                let event = self.next().await;
                if event["type"] == kind {
                    return event;
                }
                assert_eq!(event["type"], "connection", "unexpected helper event");
            }
        })
        .await
        .expect("missing helper event")
    }

    pub async fn finish(mut self) {
        let status = timeout(Duration::from_secs(5), self.child.wait())
            .await
            .expect("helper did not exit")
            .unwrap();
        assert!(status.success(), "unexpected helper exit status {status}");
        let mut logs = String::new();
        self.child
            .stderr
            .take()
            .unwrap()
            .read_to_string(&mut logs)
            .await
            .unwrap();
        for secret in [&self.api.token, ROOM_TOKEN, "opaqueCiphertext", ROOM] {
            assert!(!logs.contains(secret), "helper logged private data");
        }
    }
}

async fn next_line(lines: &mut Lines<BufReader<ChildStdout>>) -> Value {
    timeout(Duration::from_secs(5), async {
        loop {
            let line = lines
                .next_line()
                .await
                .unwrap()
                .expect("helper stdout ended");
            // The empty lines that tell a helper its reader is gone (output.rs) carry nothing.
            if !line.is_empty() {
                return serde_json::from_str(&line)
                    .expect("stdout must contain exactly one JSON event per line");
            }
        }
    })
    .await
    .expect("helper stdout deadline")
}

pub struct Api {
    pub port: u16,
    pub token: String,
}

impl Api {
    pub fn from_ready(ready: &Value) -> Self {
        let port: u16 = ready["port"].as_u64().unwrap().try_into().unwrap();
        let token = ready["token"].as_str().unwrap().to_owned();
        assert_eq!(URL_SAFE_NO_PAD.decode(&token).unwrap().len(), 32);
        assert_ne!(token, ROOM_TOKEN);
        Self { port, token }
    }

    pub async fn request(&self, method: &str, path: &str, body: Option<&Value>) -> (u16, String) {
        let headers = format!(
            "Host: 127.0.0.1:{}\r\nAuthorization: Bearer {}\r\n",
            self.port, self.token
        );
        let body = body.map(Value::to_string).unwrap_or_default();
        self.raw(method, path, &headers, &body).await
    }

    pub async fn raw(&self, method: &str, path: &str, headers: &str, body: &str) -> (u16, String) {
        timeout(Duration::from_secs(4), async {
            let mut stream = TcpStream::connect(("127.0.0.1", self.port)).await.unwrap();
            let request = format!("{method} {path} HTTP/1.1\r\n{headers}Content-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",body.len());
            stream.write_all(request.as_bytes()).await.unwrap();
            let mut response = String::new();
            stream.read_to_string(&mut response).await.unwrap();
            let (head, body) = response.split_once("\r\n\r\n").unwrap();
            let status = head.split_whitespace().nth(1).unwrap().parse().unwrap();
            (status, body.to_owned())
        }).await.expect("helper HTTP deadline")
    }

    pub async fn post(&self, path: &str, body: Option<&Value>) -> u16 {
        self.request("POST", path, body).await.0
    }

    pub async fn health(&self) -> Value {
        let (status, body) = self.request("GET", "/v1/health", None).await;
        assert_eq!(status, 200);
        serde_json::from_str(&body).unwrap()
    }
}

pub fn envelope(from: &str, to: &str, seq: u64) -> Value {
    serde_json::json!({"v":1,"room":ROOM,"from":from,"to":to,"seq":seq,
        "iv":"AAAAAAAAAAAAAAAA","ct":format!("opaqueCiphertext{seq}")})
}
