//! The direct link's loopback API for the mod, with `serve`'s rules: exact
//! `Host`, the bearer token compared in constant time, no `Origin`.
//! docs/direct-link.md, "Helper API", lists each route.

use std::{convert::Infallible, rc::Rc, time::Duration, time::Instant};

use bytes::Bytes;
use http_body_util::{BodyExt, Full, Limited};
use hyper::{Method, Request, Response, StatusCode, body::Incoming, header};
use serde::Deserialize;
use serde_json::{Value, json, value::RawValue};
use str0m::change::SdpOffer;
use tokio::{net::TcpListener, time::timeout};

use super::{
    Shared,
    frames::valid_marks,
    peer::{Peer, State, Transmits},
};
use crate::{
    config::valid_id,
    http::{Reply, authorized, serve_with, status},
    queue::{Envelope, MAX_BYTES, MAX_FRAME},
};

pub(super) async fn serve(listener: TcpListener, shared: Rc<Shared>) -> std::io::Result<()> {
    let stop = shared.shutdown.subscribe();
    serve_with(listener, stop, move |req| handle(req, Rc::clone(&shared))).await
}

fn reply(code: StatusCode, body: Value) -> Reply {
    Response::builder()
        .status(code)
        .header(header::CONTENT_TYPE, "application/json")
        .header(header::CACHE_CONTROL, "no-store")
        .body(Full::new(body.to_string().into()))
        .unwrap()
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Offer<'a> {
    peer: &'a str,
    link_id: &'a str,
    sdp: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Ice<'a> {
    peer: &'a str,
    link_id: &'a str,
    candidates: Vec<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Close<'a> {
    peer: &'a str,
    link_id: Option<&'a str>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Send<'a> {
    peer: &'a str,
    link_id: &'a str,
    #[serde(borrow)]
    frames: Vec<&'a RawValue>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Ack<'a> {
    peer: &'a str,
    link_id: &'a str,
    #[serde(borrow)]
    marks: &'a RawValue,
}

async fn handle(request: Request<Incoming>, shared: Rc<Shared>) -> Result<Reply, Infallible> {
    use StatusCode as S;
    if !authorized(request.headers(), &shared.host, &shared.bearer) {
        let mut response = status(S::UNAUTHORIZED);
        response.headers_mut().insert(
            header::CONNECTION,
            header::HeaderValue::from_static("close"),
        );
        return Ok(response);
    }
    let method = request.method().clone();
    let path = request.uri().path().to_owned();
    if method == Method::GET {
        return Ok(match path.as_str() {
            "/v1/health" => reply(
                S::OK,
                json!({"state":"live","links":shared.links.borrow().peers.len()}),
            ),
            "/v1/rtc/peers" => reply(S::OK, peers(&shared)),
            _ => status(S::NOT_FOUND),
        });
    }
    if method != Method::POST {
        return Ok(status(S::NOT_FOUND));
    }
    match path.as_str() {
        "/v1/heartbeat" => {
            shared.heartbeat.set(Instant::now());
            return Ok(status(S::NO_CONTENT));
        }
        "/v1/shutdown" => {
            shared.shutdown.send_replace(true);
            return Ok(status(S::NO_CONTENT));
        }
        "/v1/rtc/offer" | "/v1/rtc/ice" | "/v1/rtc/close" | "/v1/rtc/send" | "/v1/rtc/ack" => {}
        _ => return Ok(status(S::NOT_FOUND)),
    }
    let limit = if path == "/v1/rtc/send" {
        MAX_BYTES + 1024 * 1024
    } else {
        64 * 1024
    };
    let body = match timeout(
        Duration::from_secs(5),
        Limited::new(request.into_body(), limit).collect(),
    )
    .await
    {
        Ok(Ok(body)) => body.to_bytes(),
        Ok(Err(_)) => return Ok(status(S::PAYLOAD_TOO_LARGE)),
        Err(_) => return Ok(status(S::REQUEST_TIMEOUT)),
    };
    Ok(match path.as_str() {
        "/v1/rtc/offer" => offer(&shared, &body).await,
        "/v1/rtc/ice" => ice(&shared, &body),
        "/v1/rtc/close" => close(&shared, &body),
        "/v1/rtc/send" => send(&shared, &body),
        _ => ack(&shared, &body),
    })
}

fn peers(shared: &Shared) -> Value {
    let links = shared.links.borrow();
    let list: Vec<Value> = links
        .peers
        .iter()
        .map(|(id, peer)| {
            json!({"peer":id,"linkId":peer.link,"state":match peer.state() {
                State::Open => "open", State::Connecting => "connecting", State::Closed => "closed",
            },"ack":peer.ack.as_deref()})
        })
        .collect();
    json!({"peers": list})
}

fn ids_valid(peer: &str, link: &str) -> bool {
    valid_id(peer) && peer != "computer" && valid_id(link)
}

/// Answers an offer: the same link's offer again is an ICE restart, another
/// link's replaces the old one once it is accepted (the old one closes first,
/// so writers fall back). A refused offer leaves the open link alone.
async fn offer(shared: &Rc<Shared>, body: &Bytes) -> Reply {
    let Ok(offer) = serde_json::from_slice::<Offer>(body) else {
        return status(StatusCode::BAD_REQUEST);
    };
    if !ids_valid(offer.peer, offer.link_id) || offer.sdp.len() > 32 * 1024 {
        return status(StatusCode::BAD_REQUEST);
    }
    // Read before anything changes: a bad offer leaves the open link alone.
    let Ok(sdp) = SdpOffer::from_sdp_string(&offer.sdp) else {
        return reply(StatusCode::BAD_REQUEST, json!({"error": "invalid offer"}));
    };
    shared.gather().await;
    shared.gathered().await;
    let now = Instant::now();
    let mut links = shared.links.borrow_mut();
    let mut tx = Transmits::new();
    let restart = links
        .peers
        .get_mut(offer.peer)
        .filter(|p| p.link == offer.link_id && p.state() != State::Closed);
    let answer = match restart {
        Some(peer) => peer.restart(sdp, now, &mut tx),
        None => {
            let candidates = shared.candidates(&links);
            Peer::answer(offer.link_id.to_owned(), sdp, &candidates, now, &mut tx).map(
                |(peer, sdp)| {
                    if let Some(old) = links.peers.get_mut(offer.peer) {
                        old.close("replaced", now, &mut tx);
                    }
                    // The old link's close is said before the new one exists.
                    shared.settle(&mut links, std::mem::take(&mut tx));
                    links.peers.insert(offer.peer.to_owned(), peer);
                    sdp
                },
            )
        }
    };
    shared.settle(&mut links, tx);
    match answer {
        Ok(sdp) => reply(StatusCode::OK, json!({"sdp": sdp})),
        Err(reason) => reply(StatusCode::BAD_REQUEST, json!({"error": reason})),
    }
}

fn ice(shared: &Shared, body: &Bytes) -> Reply {
    let Ok(ice) = serde_json::from_slice::<Ice>(body) else {
        return status(StatusCode::BAD_REQUEST);
    };
    if !ids_valid(ice.peer, ice.link_id) || ice.candidates.len() > 32 {
        return status(StatusCode::BAD_REQUEST);
    }
    let mut links = shared.links.borrow_mut();
    let Some(peer) = links
        .peers
        .get_mut(ice.peer)
        .filter(|p| p.link == ice.link_id)
    else {
        return status(StatusCode::CONFLICT);
    };
    let mut tx = Transmits::new();
    let now = Instant::now();
    // Each on its own: a phone's mDNS name (`.local`), which the helper cannot
    // resolve, must not hide the addresses that follow it.
    let added = ice
        .candidates
        .iter()
        .filter(|c| peer.add_remote(c, now, &mut tx).is_ok())
        .count();
    shared.settle(&mut links, tx);
    status(if added > 0 || ice.candidates.is_empty() {
        StatusCode::NO_CONTENT
    } else {
        StatusCode::BAD_REQUEST
    })
}

fn close(shared: &Shared, body: &Bytes) -> Reply {
    let Ok(close) = serde_json::from_slice::<Close>(body) else {
        return status(StatusCode::BAD_REQUEST);
    };
    let mut links = shared.links.borrow_mut();
    let mut tx = Transmits::new();
    if let Some(peer) = links
        .peers
        .get_mut(close.peer)
        .filter(|p| close.link_id.is_none_or(|link| p.link == link))
    {
        peer.close("closed by computer", Instant::now(), &mut tx);
    }
    shared.settle(&mut links, tx);
    status(StatusCode::NO_CONTENT)
}

/// Writes the computer's envelopes for one phone, in order, on its open link.
/// 409 when that link is not open (any more): the writer sends them by the relay.
fn send(shared: &Shared, body: &Bytes) -> Reply {
    let Ok(send) = serde_json::from_slice::<Send>(body) else {
        return status(StatusCode::BAD_REQUEST);
    };
    if !ids_valid(send.peer, send.link_id) || send.frames.is_empty() {
        return status(StatusCode::BAD_REQUEST);
    }
    let valid = send.frames.iter().all(|raw| {
        raw.get().len() <= MAX_FRAME
            && serde_json::from_str::<Envelope>(raw.get()).is_ok_and(|e| {
                e.valid_for(&shared.room) && e.from == "computer" && e.to == send.peer
            })
    });
    if !valid {
        return status(StatusCode::BAD_REQUEST);
    }
    let mut links = shared.links.borrow_mut();
    let mut tx = Transmits::new();
    let written = match links
        .peers
        .get_mut(send.peer)
        .filter(|p| p.link == send.link_id)
    {
        Some(peer) => {
            let texts: Vec<&str> = send.frames.iter().map(|raw| raw.get()).collect();
            peer.send(&texts, Instant::now(), &mut tx)
                .then(|| peer.ack.clone())
        }
        None => None,
    };
    shared.settle(&mut links, tx);
    match written {
        Some(ack) => reply(StatusCode::OK, json!({"ack": ack})),
        None => reply(StatusCode::CONFLICT, json!({"open": false})),
    }
}

fn ack(shared: &Shared, body: &Bytes) -> Reply {
    let Ok(ack) = serde_json::from_slice::<Ack>(body) else {
        return status(StatusCode::BAD_REQUEST);
    };
    if !ids_valid(ack.peer, ack.link_id) || !valid_marks(ack.marks) {
        return status(StatusCode::BAD_REQUEST);
    }
    let mut links = shared.links.borrow_mut();
    let mut tx = Transmits::new();
    let sent = links
        .peers
        .get_mut(ack.peer)
        .filter(|p| p.link == ack.link_id)
        .is_some_and(|peer| peer.acknowledge(ack.marks, Instant::now(), &mut tx));
    shared.settle(&mut links, tx);
    status(if sent {
        StatusCode::NO_CONTENT
    } else {
        StatusCode::CONFLICT
    })
}
