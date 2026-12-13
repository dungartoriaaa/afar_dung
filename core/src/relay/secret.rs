//! The relay's local secret: a random key in `<data>/local-secret`, made at
//! first start and readable by this user only. A program on this computer
//! reads it and sends it to make a room (api.rs); a front end that adds no
//! proxy header (nginx's defaults, `ssh -R`, a TCP tunnel) cannot pass for one.

use std::{
    fs,
    io::{self, Write},
    path::Path,
};

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use hyper::header::HeaderValue;
use subtle::ConstantTimeEq;

use super::store::{open_options, private_dir, sync_dir};

pub(crate) const SECRET_FILE: &str = "local-secret";
/// The header it is sent in. It is not among the CORS headers, so no web page
/// can send it.
pub(crate) const SECRET_HEADER: &str = "x-afar-local-secret";

pub(crate) struct LocalSecret(String);

/// 32 random bytes in base64url, as written.
fn is_secret(text: &str) -> bool {
    text.len() == 43
        && text
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

impl LocalSecret {
    /// Reads the data folder's secret, or makes one when it is missing or was
    /// cut short by a crash; on Unix the file is set back to `0600` each start.
    pub fn open(data: &Path) -> io::Result<Self> {
        private_dir(data)?;
        let path = data.join(SECRET_FILE);
        let kept = match fs::read(&path) {
            Ok(bytes) => String::from_utf8(bytes).ok(),
            Err(error) if error.kind() == io::ErrorKind::NotFound => None,
            Err(error) => return Err(error),
        };
        if let Some(secret) = kept.as_deref().map(str::trim).filter(|s| is_secret(s)) {
            owner_only(&path)?;
            return Ok(Self(secret.to_owned()));
        }
        let mut bytes = [0u8; 32];
        getrandom::fill(&mut bytes).map_err(|_| io::Error::other("random source unavailable"))?;
        let secret = URL_SAFE_NO_PAD.encode(bytes);
        let fresh = data.join(format!("{SECRET_FILE}.new"));
        {
            let mut file = open_options()
                .create(true)
                .write(true)
                .truncate(true)
                .open(&fresh)?;
            file.write_all(secret.as_bytes())?;
            file.sync_all()?;
        }
        fs::rename(&fresh, &path)?;
        sync_dir(data)?;
        Ok(Self(secret))
    }

    /// Whether a request carries the secret, compared in constant time.
    pub fn admits(&self, offered: Option<&HeaderValue>) -> bool {
        offered.is_some_and(|value| bool::from(value.as_bytes().ct_eq(self.0.as_bytes())))
    }
}

#[cfg(unix)]
fn owner_only(path: &Path) -> io::Result<()> {
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(path, fs::Permissions::from_mode(0o600))
}

/// On Windows the file takes the folder's access list, which the mod makes
/// private to this user (plugin/src/own-relay/service.ts).
#[cfg(not(unix))]
fn owner_only(_: &Path) -> io::Result<()> {
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_secret_is_made_once_kept_private_and_replaced_when_cut_short() {
        let dir = tempfile::tempdir().unwrap();
        let data = dir.path().join("data");
        let first = LocalSecret::open(&data).unwrap();
        assert!(is_secret(&first.0));
        let path = data.join(SECRET_FILE);
        assert_eq!(fs::read_to_string(&path).unwrap(), first.0);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&path, fs::Permissions::from_mode(0o644)).unwrap();
        }
        assert_eq!(LocalSecret::open(&data).unwrap().0, first.0);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = fs::metadata(&path).unwrap().permissions().mode();
            assert_eq!(mode & 0o777, 0o600);
        }
        fs::write(&path, &first.0[..10]).unwrap();
        let fresh = LocalSecret::open(&data).unwrap();
        assert!(is_secret(&fresh.0));
        assert_ne!(fresh.0, first.0);
    }

    #[test]
    fn only_the_exact_secret_is_admitted() {
        let dir = tempfile::tempdir().unwrap();
        let secret = LocalSecret::open(dir.path()).unwrap();
        let header = |text: &str| HeaderValue::from_str(text).unwrap();
        assert!(secret.admits(Some(&header(&secret.0))));
        assert!(!secret.admits(None));
        assert!(!secret.admits(Some(&header(""))));
        assert!(!secret.admits(Some(&header(&secret.0[..42]))));
        assert!(!secret.admits(Some(&header(&format!("{} ", secret.0)))));
        assert!(!secret.admits(Some(&header(&"A".repeat(43)))));
    }
}
