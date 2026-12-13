//! The one STUN exchange the direct link needs (RFC 8489): a Binding request to
//! a public server, whose answer says the address this computer's socket has
//! on the internet (its server-reflexive candidate). Free public servers only;
//! nothing else is sent to them.

use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};

const MAGIC: [u8; 4] = [0x21, 0x12, 0xa4, 0x42];
const BINDING_REQUEST: [u8; 2] = [0x00, 0x01];
const BINDING_SUCCESS: [u8; 2] = [0x01, 0x01];
const MAPPED_ADDRESS: u16 = 0x0001;
const XOR_MAPPED_ADDRESS: u16 = 0x0020;

/// The servers asked when none are given: Cloudflare's, then Google's.
pub(crate) const DEFAULT_SERVERS: [&str; 2] =
    ["stun.cloudflare.com:3478", "stun.l.google.com:19302"];

/// A Binding request with no attributes.
pub(crate) fn request(transaction: [u8; 12]) -> [u8; 20] {
    let mut packet = [0; 20];
    packet[..2].copy_from_slice(&BINDING_REQUEST);
    packet[4..8].copy_from_slice(&MAGIC);
    packet[8..].copy_from_slice(&transaction);
    packet
}

/// True for anything shaped like a STUN message answering `transaction`.
pub(crate) fn answers(packet: &[u8], transaction: &[u8; 12]) -> bool {
    packet.len() >= 20 && packet[4..8] == MAGIC && packet[8..20] == transaction[..]
}

/// The address a Binding success reports, XOR-MAPPED-ADDRESS first.
pub(crate) fn mapped_address(packet: &[u8], transaction: &[u8; 12]) -> Option<SocketAddr> {
    if !answers(packet, transaction) || packet[..2] != BINDING_SUCCESS {
        return None;
    }
    let length = usize::from(u16::from_be_bytes([packet[2], packet[3]]));
    let body = packet.get(20..20 + length)?;
    let (mut plain, mut xored) = (None, None);
    let mut at = 0;
    while at + 4 <= body.len() {
        let kind = u16::from_be_bytes([body[at], body[at + 1]]);
        let size = usize::from(u16::from_be_bytes([body[at + 2], body[at + 3]]));
        let value = body.get(at + 4..at + 4 + size)?;
        match kind {
            XOR_MAPPED_ADDRESS => xored = address(value, Some(&packet[4..20])),
            MAPPED_ADDRESS => plain = address(value, None),
            _ => {}
        }
        at += 4 + size.div_ceil(4) * 4;
    }
    xored.or(plain)
}

/// One address attribute; `mask` is the cookie and transaction for the XOR form.
fn address(value: &[u8], mask: Option<&[u8]>) -> Option<SocketAddr> {
    let family = *value.get(1)?;
    let mut port = u16::from_be_bytes([*value.get(2)?, *value.get(3)?]);
    let mut ip = value.get(4..)?.to_vec();
    if let Some(mask) = mask {
        port ^= u16::from_be_bytes([mask[0], mask[1]]);
        for (byte, key) in ip.iter_mut().zip(mask) {
            *byte ^= key;
        }
    }
    let ip = match (family, ip.len()) {
        (1, 4) => IpAddr::V4(Ipv4Addr::new(ip[0], ip[1], ip[2], ip[3])),
        (2, 16) => IpAddr::V6(Ipv6Addr::from(<[u8; 16]>::try_from(ip).ok()?)),
        _ => return None,
    };
    Some(SocketAddr::new(ip, port))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn success(transaction: [u8; 12], attributes: &[u8]) -> Vec<u8> {
        let mut packet = vec![0x01, 0x01];
        packet.extend((attributes.len() as u16).to_be_bytes());
        packet.extend(MAGIC);
        packet.extend(transaction);
        packet.extend(attributes);
        packet
    }

    #[test]
    fn reads_the_xor_mapped_address_of_an_ipv4_answer() {
        let id = [7; 12];
        assert_eq!(&request(id)[..8], &[0, 1, 0, 0, 0x21, 0x12, 0xa4, 0x42]);
        // 203.0.113.9:54321, XORed with the cookie: port ^ 0x2112, address ^ 0x2112a442.
        let port = 54321u16 ^ 0x2112;
        let ip = [203 ^ 0x21, 0x12, 113 ^ 0xa4, 9 ^ 0x42];
        let mut attribute = vec![0x00, 0x20, 0x00, 0x08, 0x00, 0x01];
        attribute.extend(port.to_be_bytes());
        attribute.extend(ip);
        // An unknown attribute first, padded, is skipped.
        let mut attributes = vec![0x80, 0x22, 0x00, 0x03, b'a', b'b', b'c', 0];
        attributes.extend(&attribute);
        let packet = success(id, &attributes);
        assert_eq!(
            mapped_address(&packet, &id),
            Some("203.0.113.9:54321".parse().unwrap())
        );
        assert_eq!(
            mapped_address(&packet, &[8; 12]),
            None,
            "another transaction"
        );
    }

    #[test]
    fn reads_an_ipv6_answer_and_the_plain_form() {
        let id = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
        let target: Ipv6Addr = "2001:db8::42".parse().unwrap();
        let mut mask = MAGIC.to_vec();
        mask.extend(id);
        let ip: Vec<u8> = target
            .octets()
            .iter()
            .zip(&mask)
            .map(|(a, b)| a ^ b)
            .collect();
        let mut attribute = vec![0x00, 0x20, 0x00, 0x14, 0x00, 0x02];
        attribute.extend((443u16 ^ 0x2112).to_be_bytes());
        attribute.extend(ip);
        assert_eq!(
            mapped_address(&success(id, &attribute), &id),
            Some("[2001:db8::42]:443".parse().unwrap())
        );
        let plain = [
            0x00, 0x01, 0x00, 0x08, 0x00, 0x01, 0x13, 0x88, 198, 51, 100, 7,
        ];
        assert_eq!(
            mapped_address(&success(id, &plain), &id),
            Some("198.51.100.7:5000".parse().unwrap())
        );
    }

    #[test]
    fn refuses_truncated_or_foreign_packets() {
        let id = [9; 12];
        assert_eq!(mapped_address(&[0; 10], &id), None);
        let mut packet = success(id, &[0x00, 0x20, 0x00, 0x08, 0x00, 0x01]);
        assert_eq!(mapped_address(&packet, &id), None, "an attribute cut short");
        packet[0] = 0x00;
        assert_eq!(
            mapped_address(&packet, &id),
            None,
            "a request, not a success"
        );
    }
}
