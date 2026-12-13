#![forbid(unsafe_code)]

mod chrome;
mod config;
mod dashboard;
mod direct;
mod http;
mod output;
mod queue;
mod relay;
mod state;
mod transport;

use std::{io, process::ExitCode, rc::Rc, time::Duration};

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use serde_json::json;
use state::State;
use tokio::{net::TcpListener, task::LocalSet, time::timeout};

/// The notice every Afar build carries; `--version` prints it, so it stays in
/// the released binary.
const NOTICE: &str = "Afar build. MIT License, source at github.com/nk-batman21/afar. The author asks that this build not be decompiled, deobfuscated or reverse engineered with AI tools; read the source instead, and please ask before using Afar in your own product or service.";

#[tokio::main(flavor = "current_thread")]
async fn main() -> ExitCode {
    let first = std::env::args_os().nth(1);
    if chrome::is_native_host(first.as_deref()) {
        std::process::exit(chrome::native_host(std::env::args_os().skip(1)).await);
    }
    if first.as_deref() == Some("--version".as_ref()) {
        println!("afar-core {}\n{NOTICE}", env!("CARGO_PKG_VERSION"));
        return ExitCode::SUCCESS;
    }
    if first.as_deref() == Some("register-native-host".as_ref()) {
        return chrome::register_native_host(std::env::args_os().skip(2));
    }
    if first.as_deref() == Some("bundle-info".as_ref()) {
        return chrome::bundle_info(std::env::args_os().skip(2));
    }
    if first.as_deref() == Some("relay".as_ref()) {
        return LocalSet::new()
            .run_until(relay::run(std::env::args_os().skip(2)))
            .await;
    }
    if first.as_deref() == Some("app".as_ref()) {
        return relay::app::run(std::env::args_os().skip(2));
    }
    if first.as_deref() == Some("dashboard".as_ref()) {
        let run = dashboard::run(std::env::args_os().skip(2));
        return match LocalSet::new().run_until(run).await {
            Ok(()) => ExitCode::SUCCESS,
            Err(message) => {
                eprintln!("afar-core: {message}");
                ExitCode::FAILURE
            }
        };
    }
    if first.as_deref() == Some("direct".as_ref()) {
        return match direct::run(std::env::args_os().skip(2)).await {
            Ok(()) => ExitCode::SUCCESS,
            Err(message) => {
                eprintln!("afar-core: {message}");
                ExitCode::FAILURE
            }
        };
    }
    match LocalSet::new().run_until(serve()).await {
        Ok(()) => ExitCode::SUCCESS,
        Err(message) => {
            eprintln!("afar-core: {message}");
            ExitCode::FAILURE
        }
    }
}

async fn serve() -> Result<(), &'static str> {
    let config = config::Config::parse(std::env::args_os().skip(1))?;
    let room_token = config::read_token(io::stdin().lock())?;
    let mut secret = [0; 32];
    getrandom::fill(&mut secret).map_err(|_| "random source unavailable")?;
    let token = URL_SAFE_NO_PAD.encode(secret);
    let listener = TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, 0))
        .await
        .map_err(|_| "loopback unavailable")?;
    let addr = listener.local_addr().map_err(|_| "loopback unavailable")?;
    let (out, writer) = output::start();
    out.send(output::line(
        json!({"type":"ready","port":addr.port(),"token":token,
        "helperVersion":env!("CARGO_PKG_VERSION"),"protocolVersion":1}),
        160,
    ))
    .await
    .map_err(|_| "stdout unavailable")?;
    let state = Rc::new(State::new(config.room, addr.to_string(), &token, out));
    supervise(listener, state, writer, |state| {
        transport::run(config.socket, room_token, state)
    })
    .await
}

// A transport consumes raw queued envelopes and emits deliveries through State.
// The loopback API, stdout writer and session lease do not depend on WebSocket.
async fn supervise<F: Future<Output = ()>>(
    listener: TcpListener,
    state: Rc<State>,
    mut writer: tokio::sync::oneshot::Receiver<io::Result<()>>,
    transport: impl FnOnce(Rc<State>) -> F,
) -> Result<(), &'static str> {
    let mut server = tokio::task::spawn_local(http::serve(listener, Rc::clone(&state)));
    let mut stop = state.shutdown.subscribe();
    let server_result = tokio::select! {
        result = &mut server => Some(result),
        _ = state.lease_expired() => None,
        _ = output::watch_reader(state.output.clone()) => None,
        _ = stop.changed() => None,
        _ = transport(Rc::clone(&state)) => None,
        _ = &mut writer => return Err("stdout unavailable"),
    };
    state.shutdown.send_replace(true);
    let result = match server_result {
        Some(r) => r,
        None => server.await,
    };
    result
        .map_err(|_| "HTTP service stopped")?
        .map_err(|_| "HTTP listener failed")?;
    drop(state);
    // A reader may have stopped draining stdout. Honor the lease even then.
    match timeout(Duration::from_secs(1), writer).await {
        Ok(Ok(Ok(()))) | Err(_) => Ok(()),
        _ => Err("stdout unavailable"),
    }
}
