//! The helper copy the native host manifests point at:
//! `<Afar folder>/bin/afar-core-<hash>[.exe]`. Chrome runs whatever path a
//! manifest names, for as long as the profile stays connected. A developer's
//! build path is replaced by the next build while Chrome runs it, and Windows
//! locks a running file against that build, so registration copies the
//! helper to a name made from its own bytes instead.

use std::{
    env::consts::EXE_SUFFIX,
    fs, io,
    path::{Path, PathBuf},
};

use ring::digest;

use super::{
    bundle::{is_link, not_plain, plain_folder},
    discovery::{private_dir, write_atomic},
};

const FOLDER: &str = "bin";
const PREFIX: &str = "afar-core-";
/// Hex characters of the SHA-256 in a copy's name.
const HASH_CHARS: usize = 16;

/// The copy's file name for these bytes.
fn copy_name(bytes: &[u8]) -> String {
    let hash = digest::digest(&digest::SHA256, bytes);
    let hex: String = hash.as_ref().iter().map(|b| format!("{b:02x}")).collect();
    format!("{PREFIX}{}{EXE_SUFFIX}", &hex[..HASH_CHARS])
}

/// A name `install` gives a copy, so nothing else in the folder is removed.
fn is_copy_name(name: &str) -> bool {
    name.strip_prefix(PREFIX)
        .and_then(|rest| rest.strip_suffix(EXE_SUFFIX))
        .is_some_and(|hash| {
            hash.len() == HASH_CHARS
                && hash
                    .bytes()
                    .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
        })
}

/// Copies the executable at `exe` into `<afar>/bin/` under the name of its
/// bytes and returns the copy's path. A copy already there with the same
/// bytes is kept. A link or junction in place of the folder or the copy is
/// refused, so nothing is written through it to somewhere else. Older copies
/// are removed where they can be.
pub(crate) fn install(afar: &Path, exe: &Path) -> io::Result<PathBuf> {
    let bytes = fs::read(exe)?;
    private_dir(afar)?;
    let folder = afar.join(FOLDER);
    plain_folder(&folder)?;
    private_dir(&folder)?;
    let name = copy_name(&bytes);
    let path = folder.join(&name);
    match fs::symlink_metadata(&path) {
        Ok(meta) if is_link(&meta) || !meta.is_file() => return Err(not_plain(&path)),
        Ok(_) if fs::read(&path)? == bytes => {}
        Ok(_) => write_atomic(&path, &bytes, 0o755)?,
        Err(error) if error.kind() == io::ErrorKind::NotFound => {
            write_atomic(&path, &bytes, 0o755)?
        }
        Err(error) => return Err(error),
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&path, fs::Permissions::from_mode(0o755))?;
    }
    remove_older(&folder, &name);
    Ok(path)
}

/// Removes every copy but `keep`, best effort: Windows refuses to remove one
/// Chrome still runs, and the next registration tries again.
fn remove_older(folder: &Path, keep: &str) {
    let Ok(entries) = fs::read_dir(folder) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name();
        let is_older = name
            .to_str()
            .is_some_and(|name| name != keep && is_copy_name(name));
        if is_older && entry.file_type().is_ok_and(|kind| kind.is_file()) {
            let _ = fs::remove_file(entry.path());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::chrome::bundle::tests::link_folder;
    use std::time::{Duration, SystemTime};

    fn helper(base: &Path, bytes: &[u8]) -> PathBuf {
        let exe = base.join("target").join(format!("afar-core{EXE_SUFFIX}"));
        fs::create_dir_all(exe.parent().unwrap()).unwrap();
        fs::write(&exe, bytes).unwrap();
        exe
    }

    fn names(folder: &Path) -> Vec<String> {
        let mut names: Vec<String> = fs::read_dir(folder)
            .unwrap()
            .map(|entry| entry.unwrap().file_name().into_string().unwrap())
            .collect();
        names.sort();
        names
    }

    #[test]
    fn copies_the_helper_under_the_name_of_its_bytes() {
        let temp = tempfile::tempdir().unwrap();
        let afar = temp.path().join("Afar");
        let exe = helper(temp.path(), b"helper build one");
        let copy = install(&afar, &exe).unwrap();
        // SHA-256 of "helper build one", first 16 hex characters.
        let hash = digest::digest(&digest::SHA256, b"helper build one");
        let hex: String = hash.as_ref()[..8]
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();
        assert_eq!(
            copy,
            afar.join("bin")
                .join(format!("afar-core-{hex}{EXE_SUFFIX}"))
        );
        assert_eq!(fs::read(&copy).unwrap(), b"helper build one");
        // No temp file is left beside it.
        assert_eq!(names(&afar.join("bin")).len(), 1);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = |p: &Path| fs::metadata(p).unwrap().permissions().mode() & 0o777;
            assert_eq!(mode(&copy), 0o755);
            assert_eq!(mode(&afar.join("bin")), 0o700);
        }
    }

    #[test]
    fn keeps_a_copy_that_matches_and_rewrites_one_that_does_not() {
        let temp = tempfile::tempdir().unwrap();
        let afar = temp.path().join("Afar");
        let exe = helper(temp.path(), b"helper build one");
        let copy = install(&afar, &exe).unwrap();
        let old = SystemTime::UNIX_EPOCH + Duration::from_secs(1_000_000);
        let mark = |path: &Path| {
            fs::File::options()
                .write(true)
                .open(path)
                .unwrap()
                .set_modified(old)
                .unwrap()
        };
        let modified = |path: &Path| fs::metadata(path).unwrap().modified().unwrap();
        mark(&copy);
        assert_eq!(install(&afar, &exe).unwrap(), copy);
        assert_eq!(modified(&copy), old, "a matching copy is left as it is");

        // Run from the copy itself, as a later registration may be.
        assert_eq!(install(&afar, &copy).unwrap(), copy);

        fs::write(&copy, b"changed since").unwrap();
        assert_eq!(install(&afar, &exe).unwrap(), copy);
        assert_eq!(fs::read(&copy).unwrap(), b"helper build one");
    }

    #[test]
    fn a_new_build_replaces_older_copies_and_leaves_other_files() {
        let temp = tempfile::tempdir().unwrap();
        let afar = temp.path().join("Afar");
        let first = install(&afar, &helper(temp.path(), b"helper build one")).unwrap();
        let bin = afar.join("bin");
        let others = [
            "notes.txt".to_owned(),
            format!("afar-core{EXE_SUFFIX}"),
            format!("afar-core-0123{EXE_SUFFIX}"),
            "afar-core-0123456789ABCDEF".to_owned(),
        ];
        for name in &others {
            fs::write(bin.join(name), "keep").unwrap();
        }
        let second = install(&afar, &helper(temp.path(), b"helper build two")).unwrap();
        assert_ne!(first, second);
        assert!(!first.exists());
        let mut expected = others.to_vec();
        expected.push(second.file_name().unwrap().to_str().unwrap().to_owned());
        expected.sort();
        assert_eq!(names(&bin), expected);
    }

    #[test]
    fn refuses_a_link_or_junction_in_place_of_the_folder_or_the_copy() {
        let temp = tempfile::tempdir().unwrap();
        let elsewhere = temp.path().join("elsewhere");
        fs::create_dir_all(&elsewhere).unwrap();
        let exe = helper(temp.path(), b"helper build one");

        let afar = temp.path().join("Afar");
        fs::create_dir_all(&afar).unwrap();
        link_folder(&elsewhere, &afar.join("bin"));
        let error = install(&afar, &exe).unwrap_err();
        assert_eq!(error.kind(), io::ErrorKind::AlreadyExists);
        assert_eq!(fs::read_dir(&elsewhere).unwrap().count(), 0);

        // A link where the copy goes: the name is known from the bytes.
        let afar = temp.path().join("Afar2");
        let bin = afar.join("bin");
        fs::create_dir_all(&bin).unwrap();
        link_folder(&elsewhere, &bin.join(copy_name(b"helper build one")));
        let error = install(&afar, &exe).unwrap_err();
        assert_eq!(error.kind(), io::ErrorKind::AlreadyExists);
        assert_eq!(fs::read_dir(&elsewhere).unwrap().count(), 0);

        // A file where the folder goes.
        let afar = temp.path().join("Afar3");
        fs::create_dir_all(&afar).unwrap();
        fs::write(afar.join("bin"), "not a folder").unwrap();
        assert!(install(&afar, &exe).is_err());
    }

    #[test]
    fn a_missing_helper_writes_nothing() {
        let temp = tempfile::tempdir().unwrap();
        let afar = temp.path().join("Afar");
        assert!(install(&afar, &temp.path().join("gone")).is_err());
        assert!(!afar.exists());
    }
}
