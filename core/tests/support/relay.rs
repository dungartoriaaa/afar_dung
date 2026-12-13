use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use rcgen::{CertifiedKey, generate_simple_self_signed};
use serde_json::{Value, json};
use tokio::net::{TcpListener, TcpStream};
use tokio::time::timeout;
use tokio_rustls::rustls::{ServerConfig, pki_types::PrivatePkcs8KeyDer};
use tokio_rustls::{TlsAcceptor, server::TlsStream};
use tokio_tungstenite::tungstenite::{
    Message,
    handshake::server::{Request, Response},
};
use tokio_tungstenite::{WebSocketStream, accept_hdr_async};

use super::{ROOM, ROOM_TOKEN};

pub struct Relay {
    pub listener: TcpListener,
    tls: TlsAcceptor,
}

pub type Socket = WebSocketStream<TlsStream<TcpStream>>;

impl Relay {
    pub async fn new(root: &Path) -> Self {
        let CertifiedKey { cert, key_pair } =
            generate_simple_self_signed(vec!["127.0.0.1".into()]).unwrap();
        std::fs::write(root.join("ca.pem"), cert.pem()).unwrap();
        let config = ServerConfig::builder()
            .with_no_client_auth()
            .with_single_cert(
                vec![cert.der().clone()],
                PrivatePkcs8KeyDer::from(key_pair.serialize_der()).into(),
            )
            .unwrap();
        Self {
            listener: TcpListener::bind("127.0.0.1:0").await.unwrap(),
            tls: TlsAcceptor::from(Arc::new(config)),
        }
    }

    pub fn url(&self) -> String {
        format!("https://{}", self.listener.local_addr().unwrap())
    }

    pub async fn accept(&self, after: u64) -> Socket {
        timeout(Duration::from_secs(5), async {
            let (tcp, _) = self.listener.accept().await.unwrap();
            let tls = self.tls.accept(tcp).await.unwrap();
            let mut socket = accept_hdr_async(tls, |req: &Request, response: Response| {
                assert_eq!(req.uri().path(), format!("/v1/rooms/{ROOM}/ws"));
                assert!(req.uri().query().is_none());
                assert!(!req.headers().contains_key("authorization"));
                Ok(response)
            })
            .await
            .unwrap();
            let auth = receive(&mut socket).await;
            assert_eq!(auth["t"], "auth");
            assert_eq!(auth["id"], "computer");
            assert!(auth["token"] == ROOM_TOKEN, "incorrect room token");
            assert_eq!(auth["after"].as_u64().unwrap_or(0), after);
            send(&mut socket, &json!({"t":"ready"})).await;
            socket
        })
        .await
        .expect("helper did not authenticate to the TLS relay")
    }
}

pub async fn receive(socket: &mut Socket) -> Value {
    timeout(Duration::from_secs(5), async {
        loop {
            match socket.next().await.expect("socket closed").unwrap() {
                Message::Text(text) => return serde_json::from_str(&text).unwrap(),
                Message::Ping(_) | Message::Pong(_) => continue,
                _ => panic!("expected relay JSON text"),
            }
        }
    })
    .await
    .expect("missing outbound relay message")
}

pub async fn send(socket: &mut Socket, value: &Value) {
    socket
        .send(Message::Text(value.to_string().into()))
        .await
        .unwrap();
}

pub async fn stored(socket: &mut Socket, envelope: &Value, rseq: u64) {
    send(
        socket,
        &json!({"t":"stored","from":envelope["from"],"seq":envelope["seq"],"rseq":rseq}),
    )
    .await;
}
