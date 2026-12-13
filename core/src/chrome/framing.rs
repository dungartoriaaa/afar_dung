use std::io;

use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};

/// Chrome sends at most 64 MiB to a native host.
pub(crate) const MAX_IN: usize = 64 * 1024 * 1024;
/// Chrome drops the port when a host sends a message of 1 MiB or more.
pub(crate) const MAX_OUT: usize = 1024 * 1024 - 1;

/// Reads one native messaging frame: a 4-byte little-endian length, then that
/// many bytes. `Ok(None)` is a clean end of input between frames.
pub(crate) async fn read_frame(
    input: &mut (impl AsyncRead + Unpin),
) -> io::Result<Option<Vec<u8>>> {
    let mut header = [0; 4];
    let mut filled = 0;
    while filled < header.len() {
        match input.read(&mut header[filled..]).await? {
            0 if filled == 0 => return Ok(None),
            0 => return Err(io::ErrorKind::UnexpectedEof.into()),
            n => filled += n,
        }
    }
    let length = u32::from_le_bytes(header) as usize;
    if length > MAX_IN {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "frame over 64 MiB",
        ));
    }
    let mut body = vec![0; length];
    input.read_exact(&mut body).await?;
    Ok(Some(body))
}

pub(crate) async fn write_frame(
    output: &mut (impl AsyncWrite + Unpin),
    body: &[u8],
) -> io::Result<()> {
    if body.len() > MAX_OUT {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "frame of 1 MiB or more",
        ));
    }
    let length = u32::try_from(body.len()).expect("checked above");
    output.write_all(&length.to_le_bytes()).await?;
    output.write_all(body).await?;
    output.flush().await
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncWriteExt, duplex};

    #[tokio::test]
    async fn round_trips_frames_split_across_writes() {
        let (mut a, mut b) = duplex(16);
        let writer = tokio::spawn(async move {
            write_frame(&mut a, br#"{"type":"hello"}"#).await.unwrap();
            write_frame(&mut a, b"").await.unwrap();
        });
        assert_eq!(
            read_frame(&mut b).await.unwrap().unwrap(),
            br#"{"type":"hello"}"#
        );
        assert_eq!(read_frame(&mut b).await.unwrap().unwrap(), b"");
        writer.await.unwrap();
        assert!(read_frame(&mut b).await.unwrap().is_none());
    }

    #[tokio::test]
    async fn truncated_header_or_body_is_an_error() {
        for bytes in [&[1u8, 0][..], &[5, 0, 0, 0, b'{', b'}']] {
            let (mut a, mut b) = duplex(64);
            a.write_all(bytes).await.unwrap();
            drop(a);
            let error = read_frame(&mut b).await.unwrap_err();
            assert_eq!(error.kind(), io::ErrorKind::UnexpectedEof);
        }
    }

    #[tokio::test]
    async fn refuses_a_declared_length_over_64_mib() {
        let (mut a, mut b) = duplex(64);
        a.write_all(&(MAX_IN as u32 + 1).to_le_bytes())
            .await
            .unwrap();
        let error = read_frame(&mut b).await.unwrap_err();
        assert_eq!(error.kind(), io::ErrorKind::InvalidData);
    }

    #[tokio::test]
    async fn accepts_exactly_64_mib_and_keeps_outgoing_frames_under_1_mib() {
        let (mut a, mut b) = duplex(1 << 20);
        let writer = tokio::spawn(async move {
            a.write_all(&(MAX_IN as u32).to_le_bytes()).await.unwrap();
            a.write_all(&vec![b' '; MAX_IN]).await.unwrap();
        });
        assert_eq!(read_frame(&mut b).await.unwrap().unwrap().len(), MAX_IN);
        writer.await.unwrap();

        let mut sink = Vec::new();
        write_frame(&mut sink, &vec![b' '; MAX_OUT]).await.unwrap();
        assert_eq!(sink.len(), MAX_OUT + 4);
        let error = write_frame(&mut sink, &vec![b' '; MAX_OUT + 1])
            .await
            .unwrap_err();
        assert_eq!(error.kind(), io::ErrorKind::InvalidInput);
    }
}
