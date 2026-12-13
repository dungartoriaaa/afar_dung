//! Who is asking, for per-address limits: the TCP peer, or the client a
//! trusted proxy in front names in X-Forwarded-For. Anyone can send that
//! header, so it counts only when the connection comes from a proxy the
//! relay was told to trust (`--trusted-proxy`), and then the rightmost entry
//! that is not one of those proxies is the client.

use std::net::{IpAddr, Ipv6Addr};

use hyper::HeaderMap;

/// The client behind `peer`.
pub(crate) fn client(peer: IpAddr, headers: &HeaderMap, trusted: &[IpAddr]) -> IpAddr {
    let peer = plain(peer);
    if !trusted.iter().any(|proxy| plain(*proxy) == peer) {
        return peer;
    }
    let mut hops = Vec::new();
    for value in headers.get_all("x-forwarded-for") {
        let Ok(text) = value.to_str() else {
            return peer;
        };
        hops.extend(text.split(',').map(str::trim));
    }
    for hop in hops.iter().rev() {
        // A hop that is not an address means the chain cannot be read: count the proxy.
        let Ok(address) = hop.parse::<IpAddr>().map(plain) else {
            return peer;
        };
        if !trusted.iter().any(|proxy| plain(*proxy) == address) {
            return address;
        }
    }
    peer
}

/// One IPv4 address, or a whole IPv6 /64, which one host usually holds
/// (relay/src/index.ts `sourceKey`).
pub(crate) fn source(address: IpAddr) -> IpAddr {
    match plain(address) {
        IpAddr::V6(v6) => {
            let mut segments = v6.segments();
            segments[4..].fill(0);
            IpAddr::V6(Ipv6Addr::from(segments))
        }
        v4 => v4,
    }
}

/// An IPv4 address as itself, also when a dual-stack socket maps it into IPv6.
fn plain(address: IpAddr) -> IpAddr {
    match address {
        IpAddr::V6(v6) => v6.to_ipv4_mapped().map_or(address, IpAddr::V4),
        v4 => v4,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ip(text: &str) -> IpAddr {
        text.parse().unwrap()
    }

    fn forwarded(values: &[&str]) -> HeaderMap {
        let mut headers = HeaderMap::new();
        for value in values {
            headers.append("x-forwarded-for", value.parse().unwrap());
        }
        headers
    }

    #[test]
    fn the_direct_peer_counts_unless_it_is_a_trusted_proxy() {
        let headers = forwarded(&["203.0.113.7"]);
        assert_eq!(
            client(ip("198.51.100.2"), &headers, &[]),
            ip("198.51.100.2")
        );
        assert_eq!(
            client(ip("198.51.100.2"), &headers, &[ip("127.0.0.1")]),
            ip("198.51.100.2")
        );
        assert_eq!(
            client(ip("127.0.0.1"), &headers, &[ip("127.0.0.1")]),
            ip("203.0.113.7")
        );
        assert_eq!(
            client(ip("::ffff:127.0.0.1"), &headers, &[ip("127.0.0.1")]),
            ip("203.0.113.7")
        );
    }

    #[test]
    fn the_rightmost_hop_that_is_not_a_trusted_proxy_is_the_client() {
        let trusted = [ip("127.0.0.1"), ip("10.0.0.2")];
        // A client can put anything on the left; only what the proxies appended counts.
        let headers = forwarded(&["1.2.3.4, 203.0.113.7", "10.0.0.2"]);
        assert_eq!(
            client(ip("127.0.0.1"), &headers, &trusted),
            ip("203.0.113.7")
        );
        assert_eq!(
            client(ip("127.0.0.1"), &forwarded(&["10.0.0.2"]), &trusted),
            ip("127.0.0.1")
        );
        assert_eq!(
            client(ip("127.0.0.1"), &HeaderMap::new(), &trusted),
            ip("127.0.0.1")
        );
        for unreadable in ["203.0.113.7, unknown", "203.0.113.7:4000"] {
            assert_eq!(
                client(ip("127.0.0.1"), &forwarded(&[unreadable]), &trusted),
                ip("127.0.0.1"),
                "{unreadable}"
            );
        }
    }

    #[test]
    fn an_ipv6_source_is_its_64() {
        assert_eq!(source(ip("2001:db8:1:2:3:4:5:6")), ip("2001:db8:1:2::"));
        assert_eq!(
            source(ip("2001:db8:1:2:ffff::1")),
            source(ip("2001:db8:1:2::9"))
        );
        assert_ne!(source(ip("2001:db8:1:3::1")), source(ip("2001:db8:1:2::1")));
        assert_eq!(source(ip("192.0.2.1")), ip("192.0.2.1"));
        assert_eq!(source(ip("::ffff:192.0.2.1")), ip("192.0.2.1"));
    }
}
