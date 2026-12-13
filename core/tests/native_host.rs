//! The native host and registration as Chrome and the mod see them: the real
//! binary, with every per-user folder pointed into a temp folder.

use serde_json::{Value, json};
use std::{
    path::{Path, PathBuf},
    process::Stdio,
    time::Duration,
};
use tempfile::TempDir;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpStream,
    process::{Child, ChildStdin, ChildStdout, Command},
    time::{sleep, timeout},
};

const EXTENSION: &str = "abcdefghijklmnopabcdefghijklmnop";
const INSTANCE: &str = "0b5d7c1e-2f3a-4b6c-8d9e-0f1a2b3c4d5e";

fn sandbox() -> TempDir {
    let target = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("target")
        .join("test-data");
    std::fs::create_dir_all(&target).unwrap();
    tempfile::tempdir_in(target).unwrap()
}

/// The binary with `%LOCALAPPDATA%`, `%APPDATA%`, `HOME` and the XDG folders
/// all inside `home`, so it never sees the real ones.
fn command(home: &Path) -> Command {
    let mut command = Command::new(env!("CARGO_BIN_EXE_afar-core"));
    command
        .env("LOCALAPPDATA", home.join("local"))
        .env("APPDATA", home.join("roaming"))
        .env("HOME", home)
        .env("XDG_CONFIG_HOME", home.join("config"))
        .env("XDG_STATE_HOME", home.join("state"))
        .kill_on_drop(true);
    command
}

fn afar_dir(home: &Path) -> PathBuf {
    if cfg!(windows) {
        home.join("local").join("Afar")
    } else if cfg!(target_os = "macos") {
        home.join("Library")
            .join("Application Support")
            .join("Afar")
    } else {
        home.join("state").join("afar")
    }
}

struct Host {
    child: Child,
    stdin: Option<ChildStdin>,
    stdout: ChildStdout,
    record: Value,
    discovery: PathBuf,
}

/// `afar-core bundle-info`: which build of the extension this binary carries.
async fn bundle_info(home: &Path) -> Value {
    let output = command(home).arg("bundle-info").output().await.unwrap();
    assert!(output.status.success(), "{output:?}");
    assert!(output.stderr.is_empty());
    serde_json::from_slice(&output.stdout).unwrap()
}

/// A hello from the extension this binary carries, so it asks for no reload.
async fn current_hello(home: &Path) -> Value {
    let mut hello = json!({"type":"hello","instanceId":INSTANCE,"extensionVersion":"0.1.0"});
    if let Some(id) = bundle_info(home).await["extension"]["buildId"].as_str() {
        hello["buildId"] = json!(id);
    }
    hello
}

impl Host {
    async fn start(home: &Path, args: &[&str], hello: &Value) -> Self {
        let mut child = command(home)
            .args(args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::inherit())
            .spawn()
            .unwrap();
        let mut stdin = child.stdin.take().unwrap();
        let stdout = child.stdout.take().unwrap();
        write_frame(&mut stdin, hello).await;
        let discovery = afar_dir(home)
            .join("chrome")
            .join(format!("{INSTANCE}.json"));
        let record = timeout(Duration::from_secs(10), async {
            loop {
                if let Some(record) = std::fs::read(&discovery)
                    .ok()
                    .and_then(|b| serde_json::from_slice(&b).ok())
                {
                    return record;
                }
                sleep(Duration::from_millis(20)).await;
            }
        })
        .await
        .expect("discovery file");
        Self {
            child,
            stdin: Some(stdin),
            stdout,
            record,
            discovery,
        }
    }

    fn auth(&self) -> (u16, String) {
        let port = self.record["port"].as_u64().unwrap() as u16;
        let token = self.record["token"].as_str().unwrap();
        (
            port,
            format!("Host: 127.0.0.1:{port}\r\nAuthorization: Bearer {token}\r\n"),
        )
    }

    async fn next(&mut self) -> Value {
        let mut header = [0; 4];
        timeout(Duration::from_secs(5), self.stdout.read_exact(&mut header))
            .await
            .unwrap()
            .unwrap();
        let mut body = vec![0; u32::from_le_bytes(header) as usize];
        self.stdout.read_exact(&mut body).await.unwrap();
        serde_json::from_slice(&body).unwrap()
    }

    async fn exits_cleanly(mut self) {
        let status = timeout(Duration::from_secs(10), self.child.wait())
            .await
            .unwrap()
            .unwrap();
        assert!(status.success(), "{status:?}");
        assert!(!self.discovery.exists());
    }
}

async fn write_frame(stdin: &mut ChildStdin, message: &Value) {
    let body = message.to_string();
    stdin
        .write_all(&(body.len() as u32).to_le_bytes())
        .await
        .unwrap();
    stdin.write_all(body.as_bytes()).await.unwrap();
    stdin.flush().await.unwrap();
}

async fn post(port: u16, headers: &str, body: &str) -> (u16, Value) {
    let mut stream = TcpStream::connect(("127.0.0.1", port)).await.unwrap();
    let request = format!(
        "POST /v1/call HTTP/1.1\r\n{headers}Content-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    stream.write_all(request.as_bytes()).await.unwrap();
    let mut response = String::new();
    stream.read_to_string(&mut response).await.unwrap();
    let status = response[9..12].parse().unwrap();
    let body = response.split_once("\r\n\r\n").unwrap().1;
    (status, serde_json::from_str(body).unwrap_or(Value::Null))
}

#[tokio::test]
async fn chrome_launch_relays_a_call_and_cleans_up_when_stdin_closes() {
    let home = sandbox();
    // Chrome passes the origin straight to the manifest's path; Windows adds
    // the parent window.
    let origin = format!("chrome-extension://{EXTENSION}/");
    let hello = current_hello(home.path()).await;
    let mut host = Host::start(home.path(), &[&origin, "--parent-window=0"], &hello).await;
    assert_eq!(host.record["extensionVersion"], "0.1.0");
    assert_eq!(host.record["pid"], host.child.id().unwrap());
    let (port, headers) = host.auth();
    let call = tokio::spawn(async move {
        post(
            port,
            &headers,
            r#"{"method":"tabs.navigate","params":{"tabId":1,"url":"https://example.com/"}}"#,
        )
        .await
    });
    let sent = host.next().await;
    assert_eq!(sent["type"], "call");
    assert_eq!(sent["method"], "tabs.navigate");
    assert_eq!(sent["params"]["url"], "https://example.com/");
    let stdin = host.stdin.as_mut().unwrap();
    write_frame(stdin, &json!({"type":"result","id":sent["id"],"result":{}})).await;
    assert_eq!(call.await.unwrap(), (200, json!({"result":{}})));
    host.stdin = None;
    host.exits_cleanly().await;
}

#[cfg(unix)]
#[tokio::test]
async fn sigterm_removes_the_discovery_file() {
    let home = sandbox();
    let origin = format!("chrome-extension://{EXTENSION}/");
    let hello = current_hello(home.path()).await;
    let host = Host::start(home.path(), &["native-host", &origin], &hello).await;
    let pid = host.child.id().unwrap().to_string();
    let status = std::process::Command::new("kill")
        .args(["-TERM", &pid])
        .status()
        .unwrap();
    assert!(status.success());
    host.exits_cleanly().await;
}

#[tokio::test]
async fn an_extension_of_another_build_is_asked_to_reload_once() {
    let home = sandbox();
    let bundled = bundle_info(home.path()).await["extension"]["buildId"].clone();
    let origin = format!("chrome-extension://{EXTENSION}/");
    let hello = json!({"type":"hello","instanceId":INSTANCE,"extensionVersion":"0.1.0",
        "buildId":"0123456789abcdef","methods":["tabs.list","extension.reload"]});
    let mut host = Host::start(home.path(), &[&origin], &hello).await;
    assert_eq!(host.record["buildId"], "0123456789abcdef");
    assert_eq!(
        host.record["methods"],
        json!(["tabs.list", "extension.reload"])
    );
    if bundled.is_string() {
        assert_eq!(
            host.next().await,
            json!({"type":"reload","buildId":bundled})
        );
    }
    // Then only calls: the reload came once.
    let (port, headers) = host.auth();
    let call = tokio::spawn(async move { post(port, &headers, r#"{"method":"tabs.list"}"#).await });
    let sent = host.next().await;
    assert_eq!(sent["method"], "tabs.list");
    let stdin = host.stdin.as_mut().unwrap();
    write_frame(stdin, &json!({"type":"result","id":sent["id"],"result":{}})).await;
    assert_eq!(call.await.unwrap(), (200, json!({"result":{}})));
    host.stdin = None;
    host.exits_cleanly().await;
}

#[tokio::test]
async fn bundle_info_names_the_build_and_writes_nothing() {
    let home = sandbox();
    let info = bundle_info(home.path()).await;
    let extension = info["extension"].as_object().unwrap();
    assert_eq!(info.as_object().unwrap().len(), 1);
    if extension["bundled"] == true {
        // A bundle built before build ids existed has none.
        if let Some(id) = extension.get("buildId").and_then(Value::as_str) {
            assert!(
                (3..=64).contains(&id.len())
                    && id
                        .bytes()
                        .all(|b| b.is_ascii_digit() || b.is_ascii_lowercase())
            );
        }
    } else {
        assert_eq!(info, json!({"extension":{"bundled":false}}));
    }
    assert_eq!(std::fs::read_dir(home.path()).unwrap().count(), 0);
    let output = command(home.path())
        .args(["bundle-info", "--extra"])
        .output()
        .await
        .unwrap();
    assert!(!output.status.success());
}

#[tokio::test]
async fn version_names_the_helper_and_carries_the_notice() {
    let home = sandbox();
    let output = command(home.path()).arg("--version").output().await.unwrap();
    assert!(output.status.success(), "{output:?}");
    let text = String::from_utf8(output.stdout).unwrap();
    assert!(text.starts_with(concat!("afar-core ", env!("CARGO_PKG_VERSION"), "\n")));
    assert!(text.contains("Afar build. MIT License"));
    assert_eq!(std::fs::read_dir(home.path()).unwrap().count(), 0);
}

async fn register(home: &Path, args: &[&str]) -> Value {
    let output = command(home)
        .arg("register-native-host")
        .args(args)
        .output()
        .await
        .unwrap();
    assert!(output.status.success(), "{output:?}");
    serde_json::from_slice(&output.stdout).unwrap()
}

#[tokio::test]
async fn registration_without_browsers_writes_no_manifest_or_key() {
    // No browser folders exist here, so no manifest and no registry key is
    // written: only the extension folder, when this build bundles one.
    let home = sandbox();
    let summary = register(home.path(), &["--extension-id", EXTENSION]).await;
    assert_eq!(summary["action"], "register");
    assert_eq!(summary["browsers"], json!([]));
    assert_eq!(summary["manifests"], json!([]));
    assert_eq!(summary["registryKeys"], json!([]));
    assert_eq!(
        summary["allowedOrigins"],
        json!([format!("chrome-extension://{EXTENSION}/")])
    );
    // The manifest's path is a copy of the helper in the Afar folder, named
    // after its bytes, so a rebuild of the binary never pulls it from Chrome.
    let afar = afar_dir(home.path());
    let path = PathBuf::from(summary["path"].as_str().unwrap());
    assert_eq!(summary["host"], json!({ "path": summary["path"] }));
    assert_eq!(path.parent().unwrap(), afar.join("bin"));
    let name = path.file_stem().unwrap().to_str().unwrap();
    let hash = name.strip_prefix("afar-core-").unwrap();
    assert!(hash.len() == 16 && hash.bytes().all(|b| b.is_ascii_hexdigit()));
    assert_eq!(
        std::fs::read(&path).unwrap(),
        std::fs::read(env!("CARGO_BIN_EXE_afar-core")).unwrap()
    );
    let mut names: Vec<_> = std::fs::read_dir(&afar)
        .unwrap()
        .map(|entry| entry.unwrap().file_name())
        .collect();
    names.sort();
    let info = bundle_info(home.path()).await;
    if summary["extension"]["bundled"] == true {
        let folder = afar.join("extension");
        assert_eq!(summary["extension"]["folder"], folder.to_str().unwrap());
        assert_eq!(
            summary["extension"]["buildId"],
            info["extension"]["buildId"]
        );
        assert!(folder.join("manifest.json").is_file());
        assert_eq!(names, ["bin", "extension"]);
    } else {
        assert_eq!(summary["extension"], json!({ "bundled": false }));
        assert_eq!(info, json!({"extension":{"bundled":false}}));
        assert_eq!(names, ["bin"]);
    }
    // The copy runs: Chrome starts it, and the mod may ask it about its bundle.
    let output = std::process::Command::new(&path)
        .arg("bundle-info")
        .output()
        .unwrap();
    assert_eq!(
        serde_json::from_slice::<Value>(&output.stdout).unwrap(),
        info
    );
}

#[cfg(unix)]
#[tokio::test]
async fn registration_round_trip_in_a_browser_folder() {
    let home = sandbox();
    let browser = if cfg!(target_os = "macos") {
        home.path()
            .join("Library")
            .join("Application Support")
            .join("Google")
            .join("Chrome")
    } else {
        home.path().join("config").join("google-chrome")
    };
    std::fs::create_dir_all(&browser).unwrap();
    let summary = register(home.path(), &["--extension-id", EXTENSION]).await;
    let manifest = browser
        .join("NativeMessagingHosts")
        .join("dev.afar.chrome.json");
    assert_eq!(summary["browsers"], json!(["chrome"]));
    assert_eq!(summary["manifests"], json!([manifest.to_str().unwrap()]));
    let written: Value = serde_json::from_slice(&std::fs::read(&manifest).unwrap()).unwrap();
    assert_eq!(written["path"], summary["path"]);
    let summary = register(home.path(), &["--unregister"]).await;
    assert_eq!(summary["manifests"], json!([manifest.to_str().unwrap()]));
    assert!(!manifest.exists());
}

#[tokio::test]
async fn registration_writes_its_summary_to_the_named_file_too() {
    // A scheduled task has no stdout: its caller reads this file instead.
    let home = sandbox();
    let file = home.path().join("summary.json");
    let summary = register(
        home.path(),
        &[
            "--extension-id",
            EXTENSION,
            "--summary-file",
            file.to_str().unwrap(),
        ],
    )
    .await;
    let written: Value = serde_json::from_slice(&std::fs::read(&file).unwrap()).unwrap();
    assert_eq!(written, summary);
    assert_eq!(written["action"], "register");
}

#[tokio::test]
async fn a_link_at_the_summary_file_is_refused_before_anything_is_written() {
    let home = sandbox();
    let elsewhere = home.path().join("elsewhere");
    std::fs::create_dir_all(&elsewhere).unwrap();
    let file = home.path().join("summary.json");
    #[cfg(unix)]
    std::os::unix::fs::symlink(elsewhere.join("target.json"), &file).unwrap();
    #[cfg(windows)]
    assert!(
        std::process::Command::new("cmd")
            .args(["/c", "mklink", "/J"])
            .arg(&file)
            .arg(&elsewhere)
            .stdout(Stdio::null())
            .status()
            .unwrap()
            .success()
    );
    let output = command(home.path())
        .args(["register-native-host", "--extension-id", EXTENSION])
        .arg("--summary-file")
        .arg(&file)
        .output()
        .await
        .unwrap();
    assert!(!output.status.success());
    assert!(String::from_utf8_lossy(&output.stderr).contains("is a link, a junction"));
    assert!(output.stdout.is_empty());
    assert!(!afar_dir(home.path()).exists());
    assert_eq!(std::fs::read_dir(&elsewhere).unwrap().count(), 0);
}
