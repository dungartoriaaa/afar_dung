use std::{fs, io, path::Path};

use serde_json::{Value, json};

use super::discovery::{private_dir, write_atomic};

// The Afar Browser Link extension, bundled at build time (core/build.rs) and
// written out to `<Afar folder>/extension/`, the folder the person picks in
// Chrome's Load unpacked until the store listing exists.
include!(concat!(env!("OUT_DIR"), "/extension_files.rs"));

const FOLDER: &str = "extension";
/// Written by `extension/scripts/build.mjs`: `{"buildId":"<id>"}`.
const BUILD_FILE: &str = "build.json";

/// A build id as the extension and its build script make it.
pub(super) fn valid_build_id(id: &str) -> bool {
    (3..=64).contains(&id.len())
        && id
            .bytes()
            .all(|b| b.is_ascii_digit() || b.is_ascii_lowercase())
}

/// The build id of the extension in `files`, from its `build.json`. `None`
/// for a build without the extension, or one whose file is missing or
/// unreadable.
pub(crate) fn build_id(files: &[(&str, &[u8])]) -> Option<String> {
    let (_, bytes) = files.iter().find(|(path, _)| *path == BUILD_FILE)?;
    let file: Value = serde_json::from_slice(bytes).ok()?;
    let id = file.get("buildId")?.as_str()?;
    valid_build_id(id).then(|| id.to_owned())
}

/// `afar-core bundle-info`'s `extension` entry: whether this build carries
/// the extension, and which build of it.
pub(crate) fn info(files: &[(&str, &[u8])]) -> Value {
    let mut info = json!({ "bundled": !files.is_empty() });
    if let Some(id) = build_id(files) {
        info["buildId"] = json!(id);
    }
    info
}

/// Writes `files` to `<afar>/extension/` and answers the summary's
/// `extension` entry: the folder, how many files changed and the build id, or
/// `{"bundled":false}` for a build without the extension, which writes nothing.
pub(crate) fn unpack(afar: &Path, files: &[(&str, &[u8])]) -> io::Result<Value> {
    if files.is_empty() {
        return Ok(json!({ "bundled": false }));
    }
    private_dir(afar)?;
    let folder = afar.join(FOLDER);
    let mut written = 0;
    for (relative, bytes) in files {
        if write_if_changed(&folder, relative, bytes)? {
            written += 1;
        }
    }
    let mut summary = info(files);
    summary["folder"] = json!(folder.to_string_lossy());
    summary["written"] = json!(written);
    Ok(summary)
}

/// Writes one file under `folder` unless it already holds these bytes. True
/// when it wrote.
fn write_if_changed(folder: &Path, relative: &str, bytes: &[u8]) -> io::Result<bool> {
    let parts: Vec<&str> = relative.split('/').collect();
    let normal = |part: &&str| {
        !part.is_empty() && *part != "." && *part != ".." && !part.contains(['\\', ':'])
    };
    if !parts.iter().all(normal) {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            format!("bad bundled path {relative}"),
        ));
    }
    let (name, parents) = parts.split_last().expect("split always yields a part");
    let mut path = folder.to_owned();
    plain_folder(&path)?;
    for part in parents {
        path.push(part);
        plain_folder(&path)?;
    }
    path.push(name);
    match fs::symlink_metadata(&path) {
        Ok(meta) if is_link(&meta) || !meta.is_file() => return Err(not_plain(&path)),
        Ok(_) if fs::read(&path)? == *bytes => return Ok(false),
        Ok(_) => {}
        Err(error) if error.kind() == io::ErrorKind::NotFound => {}
        Err(error) => return Err(error),
    }
    write_atomic(&path, bytes, 0o644)?;
    Ok(true)
}

/// Makes `path` a folder, or checks that it is one. A link or junction in its
/// place is refused, so nothing is ever written through it to somewhere else.
pub(super) fn plain_folder(path: &Path) -> io::Result<()> {
    match fs::symlink_metadata(path) {
        Ok(meta) if !is_link(&meta) && meta.is_dir() => Ok(()),
        Ok(_) => Err(not_plain(path)),
        Err(error) if error.kind() == io::ErrorKind::NotFound => fs::create_dir(path),
        Err(error) => Err(error),
    }
}

/// A symbolic link, or on Windows any reparse point (a junction included).
pub(super) fn is_link(meta: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
        if meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
            return true;
        }
    }
    meta.file_type().is_symlink()
}

pub(super) fn not_plain(path: &Path) -> io::Error {
    io::Error::new(
        io::ErrorKind::AlreadyExists,
        format!(
            "{} is a link, a junction or the wrong kind of entry; remove it and try again",
            path.display()
        ),
    )
}

#[cfg(test)]
pub(super) mod tests {
    use super::*;
    use std::path::PathBuf;

    const SAMPLE: &[(&str, &[u8])] = &[
        ("manifest.json", b"{\"manifest_version\":3}"),
        ("background.js", b"console.log(1)"),
        ("_locales/en/messages.json", b"{}"),
        ("icons/16.png", b"\x89PNG"),
    ];

    fn extension(afar: &Path) -> PathBuf {
        afar.join("extension")
    }

    #[test]
    fn writes_every_file_and_names_the_folder() {
        let temp = tempfile::tempdir().unwrap();
        let afar = temp.path().join("Afar");
        let summary = unpack(&afar, SAMPLE).unwrap();
        let folder = extension(&afar);
        assert_eq!(summary["bundled"], true);
        assert_eq!(summary["folder"], folder.to_string_lossy().as_ref());
        assert_eq!(summary["written"], 4);
        for (relative, bytes) in SAMPLE {
            assert_eq!(fs::read(folder.join(relative)).unwrap(), *bytes);
        }
        // No temp file is left beside them.
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 4);
    }

    #[test]
    fn rewrites_only_files_whose_bytes_differ() {
        let temp = tempfile::tempdir().unwrap();
        let afar = temp.path().join("Afar");
        unpack(&afar, SAMPLE).unwrap();
        assert_eq!(unpack(&afar, SAMPLE).unwrap()["written"], 0);
        let folder = extension(&afar);
        fs::write(folder.join("background.js"), "tampered").unwrap();
        fs::remove_file(folder.join("icons").join("16.png")).unwrap();
        // A file the bundle does not name is left alone.
        fs::write(folder.join("notes.txt"), "mine").unwrap();
        assert_eq!(unpack(&afar, SAMPLE).unwrap()["written"], 2);
        assert_eq!(
            fs::read(folder.join("background.js")).unwrap(),
            b"console.log(1)"
        );
        assert_eq!(
            fs::read(folder.join("icons").join("16.png")).unwrap(),
            b"\x89PNG"
        );
        assert_eq!(fs::read(folder.join("notes.txt")).unwrap(), b"mine");
    }

    #[test]
    fn names_the_build_from_its_build_file() {
        let with = |file: &'static [u8]| -> Vec<(&'static str, &'static [u8])> {
            let mut files = SAMPLE.to_vec();
            files.push(("build.json", file));
            files
        };
        let files = with(br#"{"buildId":"77194aba659867bc"}"#);
        assert_eq!(build_id(&files).as_deref(), Some("77194aba659867bc"));
        assert_eq!(
            info(&files),
            json!({ "bundled": true, "buildId": "77194aba659867bc" })
        );
        let temp = tempfile::tempdir().unwrap();
        let summary = unpack(&temp.path().join("Afar"), &files).unwrap();
        assert_eq!(summary["buildId"], "77194aba659867bc");
        assert_eq!(summary["written"], 5);

        // No file, an unreadable one or an id the extension would never send.
        assert_eq!(build_id(SAMPLE), None);
        assert_eq!(info(SAMPLE), json!({ "bundled": true }));
        assert_eq!(info(&[]), json!({ "bundled": false }));
        for bad in [
            &b"not json"[..],
            br#"{"buildId":7}"#,
            br#"{"buildId":"AB12"}"#,
            br#"{"buildId":"ab"}"#,
            br#"{"buildId":"../../x"}"#,
            br#"["77194aba659867bc"]"#,
        ] {
            assert_eq!(
                build_id(&with(bad)),
                None,
                "{}",
                String::from_utf8_lossy(bad)
            );
        }
        assert!(valid_build_id(&"a".repeat(64)) && !valid_build_id(&"a".repeat(65)));
    }

    #[test]
    fn a_build_without_the_extension_writes_nothing() {
        let temp = tempfile::tempdir().unwrap();
        let afar = temp.path().join("Afar");
        assert_eq!(unpack(&afar, &[]).unwrap(), json!({ "bundled": false }));
        assert!(!afar.exists());
    }

    #[test]
    fn refuses_a_file_where_a_folder_belongs_and_a_folder_where_a_file_belongs() {
        let temp = tempfile::tempdir().unwrap();
        let afar = temp.path().join("Afar");
        fs::create_dir_all(&afar).unwrap();
        fs::write(extension(&afar), "not a folder").unwrap();
        assert_eq!(
            unpack(&afar, SAMPLE).unwrap_err().kind(),
            io::ErrorKind::AlreadyExists
        );
        fs::remove_file(extension(&afar)).unwrap();
        fs::create_dir_all(extension(&afar).join("manifest.json")).unwrap();
        assert!(unpack(&afar, SAMPLE).is_err());
    }

    #[test]
    fn refuses_paths_that_leave_the_folder() {
        let temp = tempfile::tempdir().unwrap();
        for bad in [
            "../escape.js",
            "a//b.js",
            "/root.js",
            "a\\b.js",
            "C:x.js",
            "./a.js",
        ] {
            let files: &[(&str, &[u8])] = &[(bad, b"x")];
            let error = unpack(temp.path(), files).unwrap_err();
            assert_eq!(error.kind(), io::ErrorKind::InvalidInput, "{bad}");
        }
        assert!(!temp.path().join("escape.js").exists());
    }

    /// Points `link` at `target` the way a person or another program could:
    /// a symbolic link on Unix, a junction on Windows (no admin needed).
    pub(in crate::chrome) fn link_folder(target: &Path, link: &Path) {
        #[cfg(unix)]
        std::os::unix::fs::symlink(target, link).unwrap();
        #[cfg(windows)]
        {
            let status = std::process::Command::new("cmd")
                .args(["/c", "mklink", "/J"])
                .arg(link)
                .arg(target)
                .stdout(std::process::Stdio::null())
                .status()
                .unwrap();
            assert!(status.success(), "mklink /J failed");
        }
    }

    #[test]
    fn refuses_a_link_or_junction_in_place_of_the_folder_or_inside_it() {
        let temp = tempfile::tempdir().unwrap();
        let afar = temp.path().join("Afar");
        let elsewhere = temp.path().join("elsewhere");
        fs::create_dir_all(&afar).unwrap();
        fs::create_dir_all(&elsewhere).unwrap();
        link_folder(&elsewhere, &extension(&afar));
        assert_eq!(
            unpack(&afar, SAMPLE).unwrap_err().kind(),
            io::ErrorKind::AlreadyExists
        );
        assert_eq!(fs::read_dir(&elsewhere).unwrap().count(), 0);

        // The same for a folder inside it.
        let afar = temp.path().join("Afar2");
        fs::create_dir_all(extension(&afar)).unwrap();
        link_folder(&elsewhere, &extension(&afar).join("icons"));
        assert!(unpack(&afar, SAMPLE).is_err());
        assert_eq!(fs::read_dir(&elsewhere).unwrap().count(), 0);
    }
}
