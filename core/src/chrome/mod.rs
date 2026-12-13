//! Local Chrome control: the native messaging host Chrome starts for each
//! profile's Afar extension, its per-user registration, and the extension
//! itself, bundled for Load unpacked. Contract: `docs/chrome-link.md`.

mod bin;
mod bundle;
mod discovery;
mod framing;
mod host;
mod link;
mod places;
mod profile;
mod register;
mod server;

use std::{
    ffi::OsString,
    fs, io,
    path::{Path, PathBuf},
    process::ExitCode,
};

use places::Roots;

/// Chrome extension IDs are 32 letters from `a` to `p`.
fn valid_extension_id(id: &str) -> bool {
    id.len() == 32 && id.bytes().all(|b| (b'a'..=b'p').contains(&b))
}

fn strings(args: impl Iterator<Item = OsString>) -> Result<Vec<String>, &'static str> {
    args.map(|arg| arg.into_string().map_err(|_| "arguments must be UTF-8"))
        .collect()
}

/// `<origin> [--parent-window=<n>]`, as Chrome passes them (Windows adds the
/// parent window). Returns the extension ID.
fn parse_origin(args: &[String]) -> Result<String, &'static str> {
    let (origin, rest) = args.split_first().ok_or("missing extension origin")?;
    let id = origin
        .strip_prefix("chrome-extension://")
        .and_then(|rest| rest.strip_suffix('/'))
        .filter(|id| valid_extension_id(id))
        .ok_or("invalid extension origin")?;
    let parent_window = |flag: &str| {
        flag.strip_prefix("--parent-window=")
            .is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()))
    };
    match rest {
        [] => Ok(id.to_owned()),
        [flag] if parent_window(flag) => Ok(id.to_owned()),
        _ => Err("unknown or repeated argument"),
    }
}

struct RegisterArgs {
    extension_ids: Vec<String>,
    unregister: bool,
    /// Where the summary goes as well as stdout, for a caller that cannot
    /// read stdout: a scheduled task has none.
    summary_file: Option<PathBuf>,
}

fn parse_register(args: &[String]) -> Result<RegisterArgs, &'static str> {
    let mut parsed = RegisterArgs {
        extension_ids: Vec::new(),
        unregister: false,
        summary_file: None,
    };
    let mut args = args.iter();
    while let Some(flag) = args.next() {
        match flag.as_str() {
            "--extension-id" => {
                let id = args.next().ok_or("missing argument")?;
                if !valid_extension_id(id) {
                    return Err("invalid extension ID");
                }
                if !parsed.extension_ids.contains(id) {
                    parsed.extension_ids.push(id.clone());
                }
            }
            "--unregister" if !parsed.unregister => parsed.unregister = true,
            "--summary-file" if parsed.summary_file.is_none() => {
                let path = PathBuf::from(args.next().ok_or("missing argument")?);
                // A task starts in System32: a relative name would land there.
                if !path.is_absolute() {
                    return Err("--summary-file must be an absolute path");
                }
                parsed.summary_file = Some(path);
            }
            _ => return Err("unknown or repeated argument"),
        }
    }
    if parsed.extension_ids.is_empty() && !parsed.unregister {
        return Err("missing --extension-id");
    }
    Ok(parsed)
}

/// True when the arguments ask for native host mode: `native-host <origin>`,
/// or the bare origin Chrome itself passes to the manifest's `path`.
pub(crate) fn is_native_host(first: Option<&std::ffi::OsStr>) -> bool {
    first
        .and_then(|arg| arg.to_str())
        .is_some_and(|arg| arg == "native-host" || arg.starts_with("chrome-extension://"))
}

/// Runs the native host and returns the process exit code. The caller exits
/// the process directly: stdin's blocking read cannot be cancelled, so a
/// normal runtime shutdown could hang after a signal.
pub(crate) async fn native_host(args: impl Iterator<Item = OsString>) -> i32 {
    let result = async {
        let mut args = strings(args)?;
        if args.first().is_some_and(|a| a == "native-host") {
            args.remove(0);
        }
        let extension_id = parse_origin(&args)?;
        let roots = Roots::from_env()?;
        let bundled = bundle::build_id(bundle::FILES);
        let local = tokio::task::LocalSet::new();
        local
            .run_until(host::run(
                &extension_id,
                tokio::io::stdin(),
                tokio::io::stdout(),
                &roots,
                server::HOLD,
                bundled.as_deref(),
                terminated(),
            ))
            .await
    }
    .await;
    match result {
        Ok(()) => 0,
        Err(message) => {
            eprintln!("afar-core native-host: {message}");
            1
        }
    }
}

/// Resolves on SIGTERM or SIGINT (Unix) or Ctrl-C (Windows), so the host can
/// remove its discovery file. Chrome sends SIGTERM when it closes a host.
async fn terminated() {
    #[cfg(unix)]
    {
        use tokio::signal::unix::{SignalKind, signal};
        match (
            signal(SignalKind::terminate()),
            signal(SignalKind::interrupt()),
        ) {
            (Ok(mut term), Ok(mut int)) => {
                tokio::select! {
                    _ = term.recv() => {},
                    _ = int.recv() => {},
                }
            }
            _ => std::future::pending().await,
        }
    }
    #[cfg(not(unix))]
    if tokio::signal::ctrl_c().await.is_err() {
        std::future::pending::<()>().await;
    }
}

/// Writes the bundled extension to the Afar folder, copies the helper at
/// `exe` to `<Afar folder>/bin/`, then registers the host at that copy: one
/// step, so the extension the person loads always matches the helper that
/// answers it. The summary's `extension` names the folder and `host` the copy.
fn register_with_extension(
    roots: &Roots,
    registry: &mut dyn register::Registry,
    exe: &std::path::Path,
    extension_ids: &[String],
    files: &[(&str, &[u8])],
) -> std::io::Result<serde_json::Value> {
    let extension = bundle::unpack(&roots.afar, files)?;
    let host = bin::install(&roots.afar, exe)?;
    let mut summary = register::register(roots, registry, &host, extension_ids)?;
    summary["extension"] = extension;
    summary["host"] = serde_json::json!({ "path": host.to_string_lossy() });
    Ok(summary)
}

/// `register-native-host --extension-id <id>... [--unregister]
/// [--summary-file <path>]`: prints a JSON summary of what it wrote or
/// removed, and writes it to the summary file too when one is named (a
/// failure as `{"error":"…"}`). Unregistering leaves the extension folder,
/// which Chrome may still have loaded.
pub(crate) fn register_native_host(args: impl Iterator<Item = OsString>) -> ExitCode {
    let args = match strings(args).and_then(|args| parse_register(&args)) {
        Ok(args) => args,
        Err(message) => return failed(message),
    };
    // Checked before anything is written, so a refused path changes nothing.
    if let Some(Err(error)) = args.summary_file.as_deref().map(check_summary_path) {
        return failed(&error.to_string());
    }
    let result = registration(&args);
    if finish(result, args.summary_file.as_deref()) {
        ExitCode::SUCCESS
    } else {
        ExitCode::FAILURE
    }
}

fn registration(args: &RegisterArgs) -> Result<serde_json::Value, String> {
    let roots = Roots::from_env()?;
    #[cfg(windows)]
    let mut registry = register::RegExe::from_env();
    #[cfg(not(windows))]
    let mut registry = register::NoRegistry;
    if args.unregister {
        return register::unregister(&roots, &mut registry).map_err(|e| e.to_string());
    }
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    register_with_extension(
        &roots,
        &mut registry,
        &exe,
        &args.extension_ids,
        bundle::FILES,
    )
    .map_err(|e| e.to_string())
}

fn failed(message: &str) -> ExitCode {
    eprintln!("afar-core register-native-host: {message}");
    ExitCode::FAILURE
}

/// `bundle-info`: which build of the extension this helper carries, so the mod
/// can compare it with the folder's `build.json`. Prints
/// `{"extension":{"bundled":true,"buildId":"<id>"}}` or
/// `{"extension":{"bundled":false}}` and writes nothing.
pub(crate) fn bundle_info(mut args: impl Iterator<Item = OsString>) -> ExitCode {
    if args.next().is_some() {
        eprintln!("afar-core bundle-info: takes no arguments");
        return ExitCode::FAILURE;
    }
    println!(
        "{}",
        serde_json::json!({ "extension": bundle::info(bundle::FILES) })
    );
    ExitCode::SUCCESS
}

/// Prints the summary (or the failure), and writes the same to the summary
/// file when one is named. True when it all succeeded.
fn finish(result: Result<serde_json::Value, String>, summary_file: Option<&Path>) -> bool {
    let mut is_written = true;
    if let Some(path) = summary_file {
        let recorded = match &result {
            Ok(summary) => summary.clone(),
            Err(message) => serde_json::json!({ "error": message }),
        };
        if let Err(error) = write_summary(path, &recorded) {
            eprintln!("afar-core register-native-host: summary file: {error}");
            is_written = false;
        }
    }
    match result {
        Ok(summary) => {
            println!("{summary}");
            is_written
        }
        Err(message) => {
            eprintln!("afar-core register-native-host: {message}");
            false
        }
    }
}

/// A summary file may be missing or a plain file; a link or junction in its
/// place is refused, so nothing is ever written through it to somewhere else.
fn check_summary_path(path: &Path) -> io::Result<()> {
    match fs::symlink_metadata(path) {
        Ok(meta) if bundle::is_link(&meta) || !meta.is_file() => Err(bundle::not_plain(path)),
        Ok(_) => Ok(()),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error),
    }
}

/// Writes the summary whole, through a temp file beside it: whoever waits for
/// the file never reads half of it.
fn write_summary(path: &Path, summary: &serde_json::Value) -> io::Result<()> {
    check_summary_path(path)?;
    discovery::write_atomic(path, summary.to_string().as_bytes(), 0o600)
}

#[cfg(test)]
mod tests {
    use super::*;

    const ID: &str = "abcdefghijklmnopabcdefghijklmnop";

    fn args(list: &[&str]) -> Vec<String> {
        list.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn parses_chromes_launch_arguments() {
        let origin = format!("chrome-extension://{ID}/");
        assert_eq!(parse_origin(&args(&[&origin])).unwrap(), ID);
        assert_eq!(
            parse_origin(&args(&[&origin, "--parent-window=1234"])).unwrap(),
            ID
        );
        for bad in [
            vec![],
            vec!["chrome-extension://abc/"],
            vec!["chrome-extension://ABCDEFGHIJKLMNOPABCDEFGHIJKLMNOP/"],
            vec!["chrome-extension://abcdefghijklmnopabcdefghijklmnoq/"],
            vec![ID],
            vec![&origin, "--parent-window="],
            vec![&origin, "--parent-window=12", "--parent-window=12"],
            vec![&origin, "--other"],
        ] {
            assert!(parse_origin(&args(&bad)).is_err(), "{bad:?}");
        }
        assert!(is_native_host(Some("native-host".as_ref())));
        assert!(is_native_host(Some(origin.as_ref())));
        assert!(!is_native_host(Some("serve".as_ref())));
        assert!(!is_native_host(None));
    }

    /// Registration on a computer with no browsers asks the registry nothing.
    struct NoKeys;

    impl register::Registry for NoKeys {
        fn set_default(&mut self, _: &str, _: &str) -> std::io::Result<()> {
            unreachable!()
        }
        fn exists(&mut self, _: &str) -> std::io::Result<bool> {
            unreachable!()
        }
        fn delete(&mut self, _: &str) -> std::io::Result<()> {
            unreachable!()
        }
    }

    #[test]
    fn registration_writes_the_extension_and_names_its_folder() {
        let temp = tempfile::tempdir().unwrap();
        let roots = Roots {
            os: places::Os::Linux,
            data: temp.path().join("config"),
            roaming: temp.path().join("config"),
            afar: temp.path().join("afar"),
        };
        let exe = temp.path().join("afar-core");
        fs::write(&exe, b"helper").unwrap();
        let ids = [ID.to_owned()];
        let files: &[(&str, &[u8])] = &[
            ("manifest.json", b"{}"),
            ("build.json", br#"{"buildId":"77194aba659867bc"}"#),
        ];
        let summary = register_with_extension(&roots, &mut NoKeys, &exe, &ids, files).unwrap();
        let folder = roots.afar.join("extension");
        assert_eq!(summary["action"], "register");
        assert_eq!(
            summary["extension"]["folder"],
            folder.to_string_lossy().as_ref()
        );
        assert_eq!(summary["extension"]["written"], 2);
        assert_eq!(summary["extension"]["buildId"], "77194aba659867bc");
        assert!(folder.join("manifest.json").is_file());
        let bare = register_with_extension(&roots, &mut NoKeys, &exe, &ids, &[]).unwrap();
        assert_eq!(bare["extension"], serde_json::json!({ "bundled": false }));
    }

    #[test]
    fn registration_points_every_manifest_at_the_helper_copy() {
        let temp = tempfile::tempdir().unwrap();
        let roots = Roots {
            os: places::Os::Linux,
            data: temp.path().join("config"),
            roaming: temp.path().join("config"),
            afar: temp.path().join("afar"),
        };
        let browser = places::join(&roots.data, "google-chrome");
        fs::create_dir_all(&browser).unwrap();
        let exe = temp.path().join("target").join("afar-core");
        fs::create_dir_all(exe.parent().unwrap()).unwrap();
        fs::write(&exe, b"helper build one").unwrap();
        let ids = [ID.to_owned()];
        let summary = register_with_extension(&roots, &mut NoKeys, &exe, &ids, &[]).unwrap();
        let copy = PathBuf::from(summary["host"]["path"].as_str().unwrap());
        assert_eq!(copy.parent().unwrap(), roots.afar.join("bin"));
        assert_eq!(fs::read(&copy).unwrap(), b"helper build one");
        assert_eq!(summary["path"], summary["host"]["path"]);
        let manifest = read(
            &browser
                .join("NativeMessagingHosts")
                .join("dev.afar.chrome.json"),
        );
        assert_eq!(manifest["path"], summary["host"]["path"]);

        // A rebuild moves the manifest to a new copy and the old one goes.
        fs::write(&exe, b"helper build two").unwrap();
        let summary = register_with_extension(&roots, &mut NoKeys, &exe, &ids, &[]).unwrap();
        let second = PathBuf::from(summary["host"]["path"].as_str().unwrap());
        assert_ne!(second, copy);
        assert!(!copy.exists());
        let manifest = read(
            &browser
                .join("NativeMessagingHosts")
                .join("dev.afar.chrome.json"),
        );
        assert_eq!(manifest["path"], summary["host"]["path"]);

        // Unregistering leaves the copy: Chrome may still run it.
        register::unregister(&roots, &mut NoKeys).unwrap();
        assert!(second.exists());
    }

    #[test]
    fn parses_registration_arguments() {
        let other = "ponmlkjihgfedcbaponmlkjihgfedcba";
        let parsed = parse_register(&args(&[
            "--extension-id",
            ID,
            "--extension-id",
            other,
            "--extension-id",
            ID,
        ]))
        .unwrap();
        assert_eq!(parsed.extension_ids, [ID, other]);
        assert!(!parsed.unregister);
        assert!(parse_register(&args(&["--unregister"])).unwrap().unregister);
        for bad in [
            vec![],
            vec!["--extension-id"],
            vec!["--extension-id", "nope"],
            vec!["--unregister", "--unregister"],
            vec!["--extension-id", ID, "--force"],
        ] {
            assert!(parse_register(&args(&bad)).is_err(), "{bad:?}");
        }
    }

    #[test]
    fn parses_a_summary_file_named_once_by_its_absolute_path() {
        let file = std::env::temp_dir().join("summary.json");
        let file = file.to_str().unwrap();
        let parsed =
            parse_register(&args(&["--extension-id", ID, "--summary-file", file])).unwrap();
        assert_eq!(parsed.summary_file.as_deref(), Some(Path::new(file)));
        let removing = parse_register(&args(&["--unregister", "--summary-file", file])).unwrap();
        assert!(removing.unregister && removing.summary_file.is_some());
        for bad in [
            vec!["--extension-id", ID, "--summary-file"],
            vec!["--extension-id", ID, "--summary-file", "summary.json"],
            vec![
                "--extension-id",
                ID,
                "--summary-file",
                file,
                "--summary-file",
                file,
            ],
        ] {
            assert!(parse_register(&args(&bad)).is_err(), "{bad:?}");
        }
    }

    fn read(path: &Path) -> serde_json::Value {
        serde_json::from_slice(&fs::read(path).unwrap()).unwrap()
    }

    #[test]
    fn the_summary_file_holds_what_stdout_gets_and_a_failure_says_why() {
        let temp = tempfile::tempdir().unwrap();
        let file = temp.path().join("summary.json");
        let summary = serde_json::json!({
            "action": "register",
            "extension": { "bundled": true, "folder": r"C:\Afar\extension", "written": 1 },
        });
        assert!(finish(Ok(summary.clone()), Some(&file)));
        assert_eq!(read(&file), summary);
        // The next run replaces it whole, with no temp file left beside it.
        assert!(!finish(
            Err("reg.exe could not write a key".into()),
            Some(&file)
        ));
        assert_eq!(
            read(&file),
            serde_json::json!({ "error": "reg.exe could not write a key" })
        );
        assert_eq!(fs::read_dir(temp.path()).unwrap().count(), 1);
        // A missing folder fails the run even when the work itself succeeded.
        let missing = temp.path().join("gone").join("summary.json");
        assert!(!finish(Ok(summary.clone()), Some(&missing)));
        assert!(finish(Ok(summary), None));
    }

    /// Puts a link at `link` the way a person or another program could: a
    /// symbolic link to a file on Unix, a junction to a folder on Windows
    /// (no admin needed). Returns the folder whatever is written through it lands in.
    fn link_elsewhere(base: &Path, link: &Path) -> PathBuf {
        let elsewhere = base.join("elsewhere");
        fs::create_dir_all(&elsewhere).unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(elsewhere.join("target.json"), link).unwrap();
        #[cfg(windows)]
        {
            let status = std::process::Command::new("cmd")
                .args(["/c", "mklink", "/J"])
                .arg(link)
                .arg(&elsewhere)
                .stdout(std::process::Stdio::null())
                .status()
                .unwrap();
            assert!(status.success(), "mklink /J failed");
        }
        elsewhere
    }

    #[test]
    fn refuses_a_link_a_junction_or_a_folder_in_place_of_the_summary_file() {
        let temp = tempfile::tempdir().unwrap();
        let link = temp.path().join("summary.json");
        let elsewhere = link_elsewhere(temp.path(), &link);
        assert_eq!(
            check_summary_path(&link).unwrap_err().kind(),
            io::ErrorKind::AlreadyExists
        );
        assert!(!finish(Ok(serde_json::json!({})), Some(&link)));
        assert_eq!(fs::read_dir(&elsewhere).unwrap().count(), 0);
        assert!(
            fs::symlink_metadata(&link).is_ok(),
            "the link is left as it was"
        );

        let folder = temp.path().join("folder.json");
        fs::create_dir(&folder).unwrap();
        assert!(check_summary_path(&folder).is_err());
        assert!(check_summary_path(&temp.path().join("new.json")).is_ok());
    }
}
