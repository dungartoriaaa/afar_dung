use std::{rc::Rc, time::Duration};

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use serde_json::{Value, json};
use tokio::{
    io::{AsyncRead, AsyncWrite},
    net::TcpListener,
    sync::{mpsc, watch},
    task::spawn_local,
};

use super::{
    bundle::valid_build_id,
    discovery::{Discovery, Identity},
    framing::{read_frame, write_frame},
    link::{Incoming, Link},
    places::Roots,
    profile,
    server::{self, Api},
};
use crate::config::valid_id;

/// The instance ID is searched for as raw bytes in profile storage and names
/// the discovery file, so it must be long enough to be unique and path-safe.
fn valid_instance(id: &str) -> bool {
    id.len() >= 16 && valid_id(id)
}

/// The most method names a hello passes on.
const METHODS_KEPT: usize = 200;

/// `^[a-z][a-zA-Z0-9.]{0,63}$`, the shape of every method the extension serves.
fn valid_method(name: &str) -> bool {
    let mut bytes = name.bytes();
    name.len() <= 64
        && bytes.next().is_some_and(|b| b.is_ascii_lowercase())
        && bytes.all(|b| b.is_ascii_alphanumeric() || b == b'.')
}

/// The hello's method names: up to 200 that look like method names, the rest
/// dropped. `None` when the hello has no list, as from an older extension.
fn method_names(methods: Option<&Value>) -> Option<Vec<String>> {
    let names = methods?.as_array()?.iter().filter_map(Value::as_str);
    Some(
        names
            .filter(|name| valid_method(name))
            .take(METHODS_KEPT)
            .map(str::to_owned)
            .collect(),
    )
}

/// `{"type":"reload","buildId":"<bundled>"}` when this helper carries another
/// build of the extension than the one that said hello (or one too old to
/// say), so Chrome runs the files the helper wrote out.
fn reload_frame(bundled: Option<&str>, hello: Option<&str>) -> Option<Vec<u8>> {
    let bundled = bundled.filter(|bundled| hello != Some(*bundled))?;
    Some(
        json!({ "type": "reload", "buildId": bundled })
            .to_string()
            .into_bytes(),
    )
}

fn identity(hello: Incoming, extension_id: &str, roots: &Roots) -> Result<Identity, &'static str> {
    let instance_id = hello
        .instance_id
        .filter(|id| hello.kind == "hello" && valid_instance(id))
        .ok_or("expected a hello with a valid instanceId")?;
    let found = profile::find(&roots.installed(), extension_id, &instance_id);
    Ok(Identity {
        browser: found.as_ref().map(|p| p.browser),
        profile_dir: found.as_ref().map(|p| p.dir.clone()),
        profile_name: found.as_ref().and_then(|p| p.name.clone()),
        email: found.as_ref().and_then(|p| p.email.clone()),
        profile_color: found.and_then(|p| p.color),
        extension_version: hello
            .extension_version
            .filter(|v| !v.is_empty() && v.len() <= 64),
        build_id: hello
            .build_id
            .as_ref()
            .and_then(Value::as_str)
            .filter(|id| valid_build_id(id))
            .map(str::to_owned),
        methods: method_names(hello.methods.as_ref()),
        instance_id,
    })
}

/// Runs one native host: reads the hello from `input`, asks the extension to
/// reload once when it is another build than `bundled` (the one this helper
/// carries), publishes the loopback API through a discovery file, relays
/// calls and events until the extension closes `input` or `stop` resolves,
/// then removes the discovery file.
pub(crate) async fn run(
    extension_id: &str,
    mut input: impl AsyncRead + Unpin + 'static,
    mut output: impl AsyncWrite + Unpin + 'static,
    roots: &Roots,
    hold: Duration,
    bundled: Option<&str>,
    stop: impl Future<Output = ()>,
) -> Result<(), &'static str> {
    let unreadable = "unreadable frame from the extension";
    let Some(hello) = read_frame(&mut input).await.map_err(|_| unreadable)? else {
        return Ok(());
    };
    let hello = serde_json::from_slice(&hello).map_err(|_| unreadable)?;
    let identity = identity(hello, extension_id, roots)?;

    let listener = TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, 0))
        .await
        .map_err(|_| "loopback unavailable")?;
    let port = listener
        .local_addr()
        .map_err(|_| "loopback unavailable")?
        .port();
    let mut secret = [0; 32];
    getrandom::fill(&mut secret).map_err(|_| "random source unavailable")?;
    let token = URL_SAFE_NO_PAD.encode(secret);

    let (to_extension, mut outgoing) = mpsc::channel::<Vec<u8>>(16);
    let mut writer = spawn_local(async move {
        while let Some(frame) = outgoing.recv().await {
            if write_frame(&mut output, &frame).await.is_err() {
                break;
            }
        }
    });
    if let Some(frame) = reload_frame(bundled, identity.build_id.as_deref()) {
        // The channel is empty, so this never waits; a closed one shows below.
        let _ = to_extension.send(frame).await;
    }
    // Reading runs in its own task so a frame is never cut short by select!.
    let (frames_in, mut frames) = mpsc::channel(16);
    spawn_local(async move {
        loop {
            let frame = read_frame(&mut input).await;
            let end = !matches!(frame, Ok(Some(_)));
            if frames_in.send(frame).await.is_err() || end {
                break;
            }
        }
    });

    let link = Rc::new(Link::new(to_extension));
    let (stopping, stopped) = watch::channel(false);
    let api = Rc::new(Api {
        link: Rc::clone(&link),
        host: format!("127.0.0.1:{port}"),
        bearer: format!("Bearer {token}"),
        hold,
        identity,
    });
    let discovery = Discovery::write(&roots.afar, &api.identity, port, &token)
        .map_err(|_| "could not write the discovery file")?;
    let mut server = spawn_local(server::serve(listener, api, stopped));

    tokio::pin!(stop);
    let outcome = loop {
        tokio::select! {
            frame = frames.recv() => match frame {
                Some(Ok(Some(bytes))) => {
                    if let Ok(message) = serde_json::from_slice::<Incoming>(&bytes) {
                        link.receive(message);
                    }
                }
                Some(Ok(None)) | None => break Ok(()),
                Some(Err(_)) => break Err(unreadable),
            },
            _ = &mut writer => break Err("extension stopped reading"),
            served = &mut server => break served.ok().and_then(Result::ok).ok_or("loopback API failed"),
            () = &mut stop => break Ok(()),
        }
    };
    link.disconnect();
    stopping.send_replace(true);
    if !server.is_finished() {
        let _ = server.await;
    }
    drop(discovery);
    outcome
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::chrome::{
        framing::{MAX_OUT, write_frame},
        profile::tests::{EXTENSION, INSTANCE, chrome_user_data, fake_profile, roots},
    };
    use serde_json::{Value, json};
    use std::path::{Path, PathBuf};
    use tokio::{
        io::{AsyncReadExt, AsyncWriteExt, DuplexStream, duplex},
        net::TcpStream,
        task::{JoinHandle, LocalSet},
        time::{sleep, timeout},
    };

    struct Fake {
        to_host: DuplexStream,
        from_host: DuplexStream,
        host: JoinHandle<Result<(), &'static str>>,
        record: Value,
        path: PathBuf,
    }

    impl Fake {
        async fn send(&mut self, message: Value) {
            write_frame(&mut self.to_host, message.to_string().as_bytes())
                .await
                .unwrap();
        }
        async fn next(&mut self) -> Value {
            let frame = timeout(Duration::from_secs(5), read_frame(&mut self.from_host))
                .await
                .unwrap()
                .unwrap()
                .unwrap();
            serde_json::from_slice(&frame).unwrap()
        }
        fn port(&self) -> u16 {
            self.record["port"].as_u64().unwrap() as u16
        }
        fn auth(&self) -> String {
            format!(
                "Host: 127.0.0.1:{}\r\nAuthorization: Bearer {}\r\n",
                self.port(),
                self.record["token"].as_str().unwrap()
            )
        }
        async fn get(&self, path: &str) -> (u16, Value) {
            http(self.port(), "GET", path, &self.auth(), "").await
        }
        async fn post(&self, path: &str, body: &str) -> (u16, Value) {
            http(self.port(), "POST", path, &self.auth(), body).await
        }
    }

    /// Starts a host on in-memory pipes, says hello and waits for its
    /// discovery file.
    async fn start(data: &Path, stop: impl Future<Output = ()> + 'static) -> Fake {
        let hello = json!({"type":"hello","instanceId":INSTANCE,"extensionVersion":"0.1.0","userAgent":"Test"});
        start_with(data, stop, hello, None).await
    }

    /// The same with a given hello, from a helper carrying build `bundled`.
    async fn start_with(
        data: &Path,
        stop: impl Future<Output = ()> + 'static,
        hello: Value,
        bundled: Option<&'static str>,
    ) -> Fake {
        let (mut to_host, host_in) = duplex(1 << 16);
        let (host_out, from_host) = duplex(1 << 16);
        let roots = roots(data);
        let afar = roots.afar.clone();
        let host = spawn_local(async move {
            run(
                EXTENSION,
                host_in,
                host_out,
                &roots,
                Duration::from_millis(300),
                bundled,
                stop,
            )
            .await
        });
        write_frame(&mut to_host, hello.to_string().as_bytes())
            .await
            .unwrap();
        let path = afar.join("chrome").join(format!("{INSTANCE}.json"));
        let record = timeout(Duration::from_secs(5), async {
            loop {
                if let Some(record) = std::fs::read(&path)
                    .ok()
                    .and_then(|b| serde_json::from_slice::<Value>(&b).ok())
                {
                    return record;
                }
                sleep(Duration::from_millis(10)).await;
            }
        })
        .await
        .unwrap();
        Fake {
            to_host,
            from_host,
            host,
            record,
            path,
        }
    }

    async fn http(port: u16, method: &str, path: &str, headers: &str, body: &str) -> (u16, Value) {
        let mut stream = TcpStream::connect(("127.0.0.1", port)).await.unwrap();
        let request = format!(
            "{method} {path} HTTP/1.1\r\n{headers}Content-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
        );
        stream.write_all(request.as_bytes()).await.unwrap();
        let mut response = String::new();
        timeout(
            Duration::from_secs(10),
            stream.read_to_string(&mut response),
        )
        .await
        .unwrap()
        .unwrap();
        let status = response[9..12].parse().unwrap();
        let body = response.split_once("\r\n\r\n").unwrap().1;
        (status, serde_json::from_str(body).unwrap_or(Value::Null))
    }

    fn local(test: impl Future<Output = ()>) {
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap();
        runtime.block_on(LocalSet::new().run_until(test));
    }

    #[test]
    fn hello_publishes_the_profile_and_closing_stdin_removes_it() {
        local(async {
            let temp = tempfile::tempdir().unwrap();
            let user_data = chrome_user_data(temp.path());
            fake_profile(&user_data, "Profile 2", INSTANCE);
            std::fs::write(
                user_data.join("Local State"),
                json!({"profile":{"info_cache":{"Profile 2":{"name":"Work","user_name":"person@example.com"}}}}).to_string(),
            )
            .unwrap();
            let fake = start(temp.path(), std::future::pending()).await;
            assert_eq!(fake.record["v"], 1);
            assert_eq!(fake.record["browser"], "chrome");
            assert_eq!(fake.record["profileDir"], "Profile 2");
            assert_eq!(fake.record["profileName"], "Work");
            assert_eq!(fake.record["email"], "person@example.com");
            assert_eq!(fake.record["extensionVersion"], "0.1.0");
            assert_eq!(fake.record["token"].as_str().unwrap().len(), 43);
            let (status, info) = fake.get("/v1/info").await;
            assert_eq!(status, 200);
            assert_eq!(
                info,
                json!({"instanceId":INSTANCE,"browser":"chrome","profileDir":"Profile 2","profileName":"Work",
                    "email":"person@example.com","extensionVersion":"0.1.0","connected":true})
            );
            let Fake {
                to_host,
                host,
                path,
                ..
            } = fake;
            drop(to_host);
            assert_eq!(
                timeout(Duration::from_secs(5), host)
                    .await
                    .unwrap()
                    .unwrap(),
                Ok(())
            );
            assert!(!path.exists());
        });
    }

    #[test]
    fn requests_need_the_token_the_exact_host_and_no_origin() {
        local(async {
            let temp = tempfile::tempdir().unwrap();
            let fake = start(temp.path(), std::future::pending()).await;
            // The profile is unknown here: those fields are left out.
            assert!(fake.record.get("browser").is_none());
            let port = fake.port();
            let token = fake.record["token"].as_str().unwrap().to_owned();
            let host = format!("Host: 127.0.0.1:{port}\r\n");
            for headers in [
                host.clone(),
                format!("{host}Authorization: Bearer wrong\r\n"),
                format!("{host}Authorization: {token}\r\n"),
                format!("Host: localhost:{port}\r\nAuthorization: Bearer {token}\r\n"),
                format!("{host}Authorization: Bearer {token}\r\nOrigin: null\r\n"),
                format!(
                    "{host}Authorization: Bearer {token}\r\nOrigin: chrome-extension://{EXTENSION}\r\n"
                ),
            ] {
                assert_eq!(
                    http(port, "GET", "/v1/info", &headers, "").await.0,
                    401,
                    "{headers}"
                );
                assert_eq!(http(port, "POST", "/v1/call", &headers, "{}").await.0, 401);
            }
            assert_eq!(fake.get("/v1/info").await.0, 200);
            assert_eq!(fake.get("/v1/nope").await.0, 404);
        });
    }

    #[test]
    fn relays_calls_to_the_extension_and_times_them_out() {
        local(async {
            let temp = tempfile::tempdir().unwrap();
            let mut fake = start(temp.path(), std::future::pending()).await;
            let port = fake.port();
            let auth = fake.auth();
            let call = spawn_local({
                let auth = auth.clone();
                async move {
                    http(
                        port,
                        "POST",
                        "/v1/call",
                        &auth,
                        r#"{"method":"tabs.list","params":{}}"#,
                    )
                    .await
                }
            });
            let sent = fake.next().await;
            assert_eq!(
                sent,
                json!({"type":"call","id":1,"method":"tabs.list","params":{}})
            );
            fake.send(json!({"type":"result","id":1,"result":{"tabs":[{"tabId":4}]}}))
                .await;
            assert_eq!(
                call.await.unwrap(),
                (200, json!({"result":{"tabs":[{"tabId":4}]}}))
            );

            let refused = spawn_local({
                let auth = auth.clone();
                async move {
                    http(
                        port,
                        "POST",
                        "/v1/call",
                        &auth,
                        r#"{"method":"cdp.send","params":{"tabId":4}}"#,
                    )
                    .await
                }
            });
            let sent = fake.next().await;
            fake.send(json!({"type":"error","id":sent["id"],"error":{"code":"not-allowed","message":"Not in the group"}}))
                .await;
            assert_eq!(
                refused.await.unwrap(),
                (
                    200,
                    json!({"error":{"code":"not-allowed","message":"Not in the group"}})
                )
            );

            let (status, body) = fake
                .post("/v1/call", r#"{"method":"tabs.list","timeoutMs":50}"#)
                .await;
            assert_eq!((status, body), (200, json!({"error":{"code":"timeout"}})));
            // Params default to an empty object.
            assert_eq!(fake.next().await["params"], json!({}));

            for bad in [
                "",
                "{}",
                r#"{"method":""}"#,
                r#"{"method":"x","extra":1}"#,
                "[1]",
            ] {
                assert_eq!(fake.post("/v1/call", bad).await.0, 400, "{bad}");
            }
            // The body fits, but the call frame around it would reach 1 MiB.
            let huge = format!(
                r#"{{"method":"x","params":"{}"}}"#,
                "a".repeat(MAX_OUT - 30)
            );
            let (status, body) = fake.post("/v1/call", &huge).await;
            assert_eq!((status, body), (413, json!({"error":{"code":"too-large"}})));
        });
    }

    #[test]
    fn pending_calls_end_when_the_extension_disconnects() {
        local(async {
            let temp = tempfile::tempdir().unwrap();
            let mut fake = start(temp.path(), std::future::pending()).await;
            let (port, auth) = (fake.port(), fake.auth());
            let call = spawn_local(async move {
                http(port, "POST", "/v1/call", &auth, r#"{"method":"tabs.list"}"#).await
            });
            fake.next().await;
            let Fake {
                to_host,
                host,
                path,
                ..
            } = fake;
            drop(to_host);
            assert_eq!(
                call.await.unwrap(),
                (200, json!({"error":{"code":"disconnected"}}))
            );
            assert_eq!(host.await.unwrap(), Ok(()));
            assert!(!path.exists());
        });
    }

    #[test]
    fn events_long_poll_returns_on_the_next_event() {
        local(async {
            let temp = tempfile::tempdir().unwrap();
            let mut fake = start(temp.path(), std::future::pending()).await;
            // Nothing yet: held for the hold time, then an empty page.
            assert_eq!(
                fake.get("/v1/events?after=0").await,
                (200, json!({"events":[],"next":0}))
            );
            let (port, auth) = (fake.port(), fake.auth());
            let poll =
                spawn_local(
                    async move { http(port, "GET", "/v1/events?after=0", &auth, "").await },
                );
            sleep(Duration::from_millis(50)).await;
            fake.send(json!({"type":"event","event":"handover","data":{"tabId":9}}))
                .await;
            assert_eq!(
                poll.await.unwrap(),
                (
                    200,
                    json!({"events":[{"n":1,"event":"handover","data":{"tabId":9}}],"next":1})
                )
            );
            // Unknown and malformed messages are ignored, not fatal.
            write_frame(&mut fake.to_host, b"not json").await.unwrap();
            fake.send(json!({"type":"future-thing"})).await;
            fake.send(json!({"type":"event","event":"stop"})).await;
            sleep(Duration::from_millis(50)).await;
            assert_eq!(
                fake.get("/v1/events?after=1").await,
                (200, json!({"events":[{"n":2,"event":"stop"}],"next":2}))
            );
            assert_eq!(fake.get("/v1/events?after=x").await.0, 400);
        });
    }

    #[test]
    fn stop_signal_and_bad_input_end_the_host() {
        local(async {
            let temp = tempfile::tempdir().unwrap();
            let (stop, stopped) = tokio::sync::oneshot::channel::<()>();
            let fake = start(temp.path(), async {
                let _ = stopped.await;
            })
            .await;
            stop.send(()).unwrap();
            assert_eq!(
                timeout(Duration::from_secs(5), fake.host)
                    .await
                    .unwrap()
                    .unwrap(),
                Ok(())
            );
            assert!(!fake.path.exists());

            // A frame over 64 MiB after the hello ends the host with an error.
            let mut fake = start(temp.path(), std::future::pending()).await;
            fake.to_host
                .write_all(&(64u32 * 1024 * 1024 + 1).to_le_bytes())
                .await
                .unwrap();
            assert!(
                timeout(Duration::from_secs(5), fake.host)
                    .await
                    .unwrap()
                    .unwrap()
                    .is_err()
            );
            assert!(!fake.path.exists());
        });
    }

    #[test]
    fn refuses_a_missing_or_unsafe_hello() {
        local(async {
            let temp = tempfile::tempdir().unwrap();
            let roots = roots(temp.path());
            for hello in [
                json!({"type":"event","event":"stop"}),
                json!({"type":"hello"}),
                json!({"type":"hello","instanceId":"short"}),
                json!({"type":"hello","instanceId":"../../escape-the-folder-0000"}),
            ] {
                let (mut to_host, host_in) = duplex(1024);
                write_frame(&mut to_host, hello.to_string().as_bytes())
                    .await
                    .unwrap();
                let result = run(
                    EXTENSION,
                    host_in,
                    tokio::io::sink(),
                    &roots,
                    Duration::ZERO,
                    Some("77194aba659867bc"),
                    std::future::pending(),
                )
                .await;
                assert!(result.is_err(), "{hello}");
            }
            // Closed before any hello: a clean exit.
            let (to_host, host_in) = duplex(64);
            drop(to_host);
            let result = run(
                EXTENSION,
                host_in,
                tokio::io::sink(),
                &roots,
                Duration::ZERO,
                None,
                std::future::pending(),
            )
            .await;
            assert_eq!(result, Ok(()));
            assert!(!roots.afar.exists());
        });
    }

    const BUILD: &str = "77194aba659867bc";

    fn hello_with(extra: Value) -> Value {
        let mut hello = json!({"type":"hello","instanceId":INSTANCE,"extensionVersion":"0.1.0"});
        for (key, value) in extra.as_object().unwrap() {
            hello[key] = value.clone();
        }
        hello
    }

    /// The next frame to the extension is this call, so nothing came before it.
    async fn next_is_a_call(fake: &mut Fake) {
        let (port, auth) = (fake.port(), fake.auth());
        let call = spawn_local(async move {
            http(port, "POST", "/v1/call", &auth, r#"{"method":"tabs.list"}"#).await
        });
        let sent = fake.next().await;
        assert_eq!(sent["type"], "call");
        fake.send(json!({"type":"result","id":sent["id"],"result":{}}))
            .await;
        assert_eq!(call.await.unwrap(), (200, json!({"result":{}})));
    }

    #[test]
    fn the_build_and_methods_of_the_hello_reach_discovery_and_info() {
        local(async {
            let temp = tempfile::tempdir().unwrap();
            let long = format!("a{}", "b".repeat(64));
            let hello = hello_with(json!({
                "buildId": BUILD,
                "methods": ["extension.reload", "fetch.held", "tabs.list", "Tabs.list", "1x", "a-b", long, 7, null],
            }));
            let mut fake =
                start_with(temp.path(), std::future::pending(), hello, Some(BUILD)).await;
            let methods = json!(["extension.reload", "fetch.held", "tabs.list"]);
            assert_eq!(fake.record["buildId"], BUILD);
            assert_eq!(fake.record["methods"], methods);
            let (status, info) = fake.get("/v1/info").await;
            assert_eq!(status, 200);
            assert_eq!(info["buildId"], BUILD);
            assert_eq!(info["methods"], methods);
            // The same build as this helper's: no reload.
            next_is_a_call(&mut fake).await;
        });
    }

    #[test]
    fn asks_another_build_to_reload_once() {
        local(async {
            let temp = tempfile::tempdir().unwrap();
            let hello = hello_with(json!({"buildId": "0123456789abcdef", "methods": []}));
            let mut fake =
                start_with(temp.path(), std::future::pending(), hello, Some(BUILD)).await;
            assert_eq!(fake.next().await, json!({"type":"reload","buildId":BUILD}));
            assert_eq!(fake.record["buildId"], "0123456789abcdef");
            assert_eq!(fake.record["methods"], json!([]));
            next_is_a_call(&mut fake).await;
        });
    }

    #[test]
    fn an_older_extension_gets_a_reload_and_its_record_stays_as_before() {
        local(async {
            let temp = tempfile::tempdir().unwrap();
            for extra in [
                json!({}),
                json!({"buildId": "AB12", "methods": "tabs.list"}),
                json!({"buildId": 7, "methods": {"tabs.list": true}}),
                json!({"buildId": "x".repeat(65)}),
                json!({"buildId": "../escape"}),
            ] {
                let hello = hello_with(extra.clone());
                let mut fake =
                    start_with(temp.path(), std::future::pending(), hello, Some(BUILD)).await;
                assert_eq!(
                    fake.next().await,
                    json!({"type":"reload","buildId":BUILD}),
                    "{extra}"
                );
                assert!(fake.record.get("buildId").is_none(), "{extra}");
                assert!(fake.record.get("methods").is_none(), "{extra}");
                let (_, info) = fake.get("/v1/info").await;
                assert!(info.get("buildId").is_none() && info.get("methods").is_none());
                next_is_a_call(&mut fake).await;
                drop(fake.to_host);
                assert_eq!(fake.host.await.unwrap(), Ok(()));
            }
        });
    }

    #[test]
    fn a_helper_without_the_extension_asks_for_no_reload() {
        local(async {
            let temp = tempfile::tempdir().unwrap();
            let hello = hello_with(json!({"buildId": BUILD}));
            let mut fake = start_with(temp.path(), std::future::pending(), hello, None).await;
            next_is_a_call(&mut fake).await;
        });
    }

    #[test]
    fn keeps_at_most_200_method_names() {
        let many: Vec<String> = (0..250).map(|n| format!("m{n}")).collect();
        let kept = method_names(Some(&json!(many))).unwrap();
        assert_eq!(kept.len(), 200);
        assert_eq!(kept[..], many[..200]);
        assert_eq!(method_names(None), None);
        assert_eq!(method_names(Some(&json!("tabs.list"))), None);
        assert!(valid_method(&format!("a{}", "B.9".repeat(21))));
        assert!(!valid_method(&format!("a{}", "b".repeat(64))));
        assert!(!valid_method(""));
    }
}
