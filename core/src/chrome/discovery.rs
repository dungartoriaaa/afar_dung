use std::{
    fs, io,
    path::{Path, PathBuf},
};

use serde::Serialize;

/// What the host knows about itself and its profile. Missing profile fields
/// are left out of every JSON answer.
#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Identity {
    pub instance_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub browser: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub profile_dir: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub profile_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub email: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub profile_color: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub extension_version: Option<String>,
    /// Which build of the extension said hello; an older extension sends none.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub build_id: Option<String>,
    /// The methods that extension serves, as its hello listed them.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub methods: Option<Vec<String>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Record<'a> {
    v: u8,
    #[serde(flatten)]
    identity: &'a Identity,
    pid: u32,
    port: u16,
    token: &'a str,
    started_at: u128,
}

/// The discovery file of a running host. Removed on drop, but only while it
/// still holds this host's token: a newer host for the same profile may have
/// replaced it.
pub(crate) struct Discovery {
    path: PathBuf,
    token: String,
}

impl Discovery {
    pub fn write(afar: &Path, identity: &Identity, port: u16, token: &str) -> io::Result<Self> {
        let folder = afar.join("chrome");
        private_dir(afar)?;
        private_dir(&folder)?;
        let started_at = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_or(0, |d| d.as_millis());
        let record = Record {
            v: 1,
            identity,
            pid: std::process::id(),
            port,
            token,
            started_at,
        };
        let path = folder.join(format!("{}.json", identity.instance_id));
        write_atomic(&path, &serde_json::to_vec(&record)?, 0o600)?;
        Ok(Self {
            path,
            token: token.to_owned(),
        })
    }

    #[cfg(test)]
    pub fn path(&self) -> &Path {
        &self.path
    }
}

impl Drop for Discovery {
    fn drop(&mut self) {
        let ours = fs::read(&self.path)
            .ok()
            .and_then(|bytes| serde_json::from_slice::<serde_json::Value>(&bytes).ok())
            .is_some_and(|record| record["token"] == self.token.as_str());
        if ours {
            let _ = fs::remove_file(&self.path);
        }
    }
}

/// Creates `path` (and parents) owner-only. On Unix an existing folder must be
/// a real directory owned by this user and is tightened to `0700`. On Windows
/// `%LOCALAPPDATA%` already limits access to the user; an explicit owner-only
/// ACL is a later step.
pub(crate) fn private_dir(path: &Path) -> io::Result<()> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::{DirBuilderExt, MetadataExt, PermissionsExt};
        fs::DirBuilder::new()
            .recursive(true)
            .mode(0o700)
            .create(path)?;
        let meta = fs::symlink_metadata(path)?;
        if !meta.is_dir() || meta.uid() != rustix::process::geteuid().as_raw() {
            return Err(io::Error::new(
                io::ErrorKind::PermissionDenied,
                "folder is not private",
            ));
        }
        if meta.mode() & 0o7777 != 0o700 {
            fs::set_permissions(path, fs::Permissions::from_mode(0o700))?;
        }
        Ok(())
    }
    #[cfg(not(unix))]
    fs::create_dir_all(path)
}

/// Writes through a temp file in the same folder and renames it into place,
/// so readers never see a half-written file. `mode` applies on Unix.
pub(crate) fn write_atomic(path: &Path, bytes: &[u8], mode: u32) -> io::Result<()> {
    use std::io::Write;
    let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("file");
    let temp = path.with_file_name(format!(".{name}.{}.tmp", std::process::id()));
    let _ = fs::remove_file(&temp);
    let mut options = fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, mode);
    #[cfg(not(unix))]
    let _ = mode;
    let result = options.open(&temp).and_then(|mut file| {
        file.write_all(bytes)?;
        file.sync_all()
    });
    match result.and_then(|()| fs::rename(&temp, path)) {
        Ok(()) => Ok(()),
        Err(error) => {
            let _ = fs::remove_file(&temp);
            Err(error)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn identity() -> Identity {
        Identity {
            instance_id: "instance-0001".into(),
            browser: Some("chrome"),
            profile_name: Some("Work".into()),
            ..Identity::default()
        }
    }

    #[test]
    fn writes_a_private_file_and_removes_it_on_drop() {
        let temp = tempfile::tempdir().unwrap();
        let afar = temp.path().join("Afar");
        let discovery = Discovery::write(&afar, &identity(), 4321, "secret").unwrap();
        let path = discovery.path().to_owned();
        assert_eq!(path, afar.join("chrome").join("instance-0001.json"));
        let record: serde_json::Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
        assert_eq!(record["v"], 1);
        assert_eq!(record["port"], 4321);
        assert_eq!(record["token"], "secret");
        assert_eq!(record["browser"], "chrome");
        assert_eq!(record["profileName"], "Work");
        assert_eq!(record["pid"], std::process::id());
        assert!(record["startedAt"].as_u64().unwrap() > 0);
        assert!(record.get("email").is_none() && record.get("profileDir").is_none());
        // Only the final file is left behind, no temp file.
        assert_eq!(fs::read_dir(afar.join("chrome")).unwrap().count(), 1);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = |p: &Path| fs::metadata(p).unwrap().permissions().mode() & 0o777;
            assert_eq!(mode(&path), 0o600);
            assert_eq!(mode(&afar), 0o700);
            assert_eq!(mode(&afar.join("chrome")), 0o700);
        }
        drop(discovery);
        assert!(!path.exists());
    }

    #[test]
    fn a_newer_host_keeps_its_file_when_the_old_one_exits() {
        let temp = tempfile::tempdir().unwrap();
        let old = Discovery::write(temp.path(), &identity(), 1, "old").unwrap();
        let new = Discovery::write(temp.path(), &identity(), 2, "new").unwrap();
        drop(old);
        assert!(new.path().exists());
        drop(new);
        assert!(
            !temp
                .path()
                .join("chrome")
                .join("instance-0001.json")
                .exists()
        );
    }

    #[cfg(unix)]
    #[test]
    fn tightens_a_loose_folder_and_refuses_a_symlink() {
        use std::os::unix::fs::PermissionsExt;
        let temp = tempfile::tempdir().unwrap();
        let loose = temp.path().join("loose");
        fs::create_dir(&loose).unwrap();
        fs::set_permissions(&loose, fs::Permissions::from_mode(0o755)).unwrap();
        private_dir(&loose).unwrap();
        assert_eq!(
            fs::metadata(&loose).unwrap().permissions().mode() & 0o777,
            0o700
        );
        let link = temp.path().join("link");
        std::os::unix::fs::symlink(&loose, &link).unwrap();
        assert!(private_dir(&link).is_err());
    }
}
