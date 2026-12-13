//! The phone app (`web/dist`), built into the helper by core/build.rs. The
//! relay serves it on its own address, so the pairing QR opens the app there
//! and nothing depends on Afar's hosted app (docs/architecture.md, "The app on
//! a relay of your own"); `afar-core app write` writes it out for a Cloudflare
//! relay of the person's own. relay/src/app.ts serves it by the same rules.

use std::{
    ffi::OsString,
    fs, io,
    path::{Path, PathBuf},
    process::ExitCode,
};

use serde_json::{Value, json};

include!(concat!(env!("OUT_DIR"), "/app_files.rs"));

pub(crate) type Files = &'static [(&'static str, &'static [u8])];

/// Built files under /assets/ carry a content hash; everything else is
/// checked again each time.
const IMMUTABLE: &str = "public, max-age=31536000, immutable";

/// The built app with the security headers its `_headers` file gives every
/// page (web/build/headers.ts writes both), and what its app.json says.
pub(crate) struct App {
    files: Files,
    security: Vec<(String, String)>,
    info: Value,
}

/// One answer: status, headers and body (left out for HEAD by hyper).
pub(crate) struct Served {
    pub status: u16,
    pub headers: Vec<(String, String)>,
    pub body: &'static [u8],
}

impl App {
    /// The app built into this helper, if it carries one.
    pub(crate) fn bundled() -> Option<App> {
        App::from(FILES)
    }

    /// An app needs its page, its app.json and a content security policy for
    /// every path: without one of them the relay keeps its plain page.
    pub(crate) fn from(files: Files) -> Option<App> {
        let file = |name: &str| files.iter().find(|(n, _)| *n == name).map(|(_, b)| *b);
        file("index.html")?;
        let read: Value = serde_json::from_slice(file("app.json")?).ok()?;
        let (Some(version), Some(build)) = (read["version"].as_str(), read["build"].as_str())
        else {
            return None;
        };
        let security = every_path_headers(std::str::from_utf8(file("_headers")?).ok()?);
        let has_policy = security
            .iter()
            .any(|(name, _)| name.eq_ignore_ascii_case("content-security-policy"));
        has_policy.then(|| App {
            files,
            security,
            info: json!({ "version": version, "build": build }),
        })
    }

    /// `{ version, build }`, the `app` field of /v1/info.
    pub(crate) fn info(&self) -> &Value {
        &self.info
    }

    /// The answer to a GET or HEAD outside /v1, a plain 404 for a file the
    /// app does not have. `gzip`: the browser takes a gzip body, sent from the
    /// `<name>.gz` copy the build made beside a text file (web/build/precompress.ts).
    pub(crate) fn serve(&self, path: &str, gzip: bool) -> Served {
        let found = file_for(path).and_then(|name| self.file(name).map(|bytes| (name, bytes)));
        let Some((name, body)) = found else {
            return Served {
                status: 404,
                headers: self.headers("text/plain; charset=utf-8", "no-cache"),
                body: b"Not found",
            };
        };
        let cache = if name.starts_with("assets/") {
            IMMUTABLE
        } else {
            "no-cache"
        };
        let mut headers = self.headers(content_type(name), cache);
        let Some(packed) = self.file(&format!("{name}.gz")) else {
            return Served {
                status: 200,
                headers,
                body,
            };
        };
        // Caches keep the two bodies apart.
        headers.push(("vary".into(), "accept-encoding".into()));
        if gzip {
            headers.push(("content-encoding".into(), "gzip".into()));
        }
        Served {
            status: 200,
            headers,
            body: if gzip { packed } else { body },
        }
    }

    fn file(&self, name: &str) -> Option<&'static [u8]> {
        self.files.iter().find(|(n, _)| *n == name).map(|(_, b)| *b)
    }

    fn headers(&self, kind: &str, cache: &str) -> Vec<(String, String)> {
        let mut headers = self.security.clone();
        headers.push(("content-type".into(), kind.into()));
        headers.push(("cache-control".into(), cache.into()));
        headers
    }
}

/// The bundle file a path names, without its leading slash: index.html for
/// `/` and for any path whose last segment has no dot (the app routes in the
/// browser: /settings, /s/<id>), else the file itself; none for a path it
/// never serves. `_headers` stays out.
fn file_for(path: &str) -> Option<&str> {
    let last = &path[path.rfind('/').map_or(0, |i| i + 1)..];
    if !last.contains('.') {
        return (path != "/_headers").then_some("index.html");
    }
    let name = path.strip_prefix('/')?;
    let plain = name.split('/').all(|part| {
        !part.is_empty()
            && part
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'))
    });
    plain.then_some(name)
}

fn content_type(name: &str) -> &'static str {
    match name.rsplit_once('.').map_or("", |(_, ext)| ext) {
        "html" => "text/html; charset=utf-8",
        "js" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json",
        "webmanifest" => "application/manifest+json",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "woff2" => "font/woff2",
        _ => "application/octet-stream",
    }
}

/// The headers of the `/*` rule in a `_headers` file: a path on a line of
/// its own, then its `Name: value` lines indented under it.
fn every_path_headers(text: &str) -> Vec<(String, String)> {
    let mut headers = Vec::new();
    let mut inside = false;
    for line in text.lines() {
        if line.trim().is_empty() {
            continue;
        }
        if !line.starts_with([' ', '\t']) {
            inside = line.trim() == "/*";
        } else if inside && let Some((name, value)) = line.trim().split_once(':') {
            headers.push((name.trim().to_ascii_lowercase(), value.trim().to_owned()));
        }
    }
    headers
}

/// `afar-core app write <folder>`: the app's files in `<folder>`, which then
/// holds exactly them, for a relay of the person's own on Cloudflare
/// (plugin/src/own-relay/cloudflare.ts). Prints `{"type":"written","files":N}`.
pub(crate) fn run(mut args: impl Iterator<Item = OsString>) -> ExitCode {
    let folder = match (args.next(), args.next(), args.next()) {
        (Some(verb), Some(folder), None) if verb == "write" => PathBuf::from(folder),
        _ => {
            eprintln!("afar-core app: expected: app write <folder>");
            return ExitCode::from(2);
        }
    };
    if App::bundled().is_none() {
        eprintln!("afar-core app: this build carries no phone app");
        return ExitCode::from(3);
    }
    match write(&folder, FILES) {
        Ok(count) => {
            println!("{}", json!({ "type": "written", "files": count }));
            ExitCode::SUCCESS
        }
        Err(error) => {
            eprintln!("afar-core app: {error}");
            ExitCode::FAILURE
        }
    }
}

/// Writes every file under `folder` and removes the files there that are not
/// the app's (an older build's hashed assets), so a deploy uploads exactly
/// this app. A folder holding something else than an app written before, or a
/// link anywhere in it, is refused and left as it is.
fn write(folder: &Path, files: Files) -> io::Result<usize> {
    let mut present = Vec::new();
    match fs::symlink_metadata(folder) {
        Ok(meta) if meta.is_dir() && !is_link(&meta) => {
            list(folder, "", &mut present)?;
            if !present.is_empty() && !present.iter().any(|name| name == "app.json") {
                return Err(refused(folder, "holds files that are not Afar's app"));
            }
        }
        Ok(_) => return Err(refused(folder, "is not a folder")),
        Err(error) if error.kind() == io::ErrorKind::NotFound => fs::create_dir_all(folder)?,
        Err(error) => return Err(error),
    }
    for (name, bytes) in files {
        let path = folder.join(name);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::write(path, bytes)?;
    }
    for name in present {
        if !files.iter().any(|(n, _)| *n == name) {
            fs::remove_file(folder.join(&name))?;
        }
    }
    Ok(files.len())
}

/// The `/`-separated names of the files under `folder`; a link is refused.
fn list(folder: &Path, prefix: &str, names: &mut Vec<String>) -> io::Result<()> {
    for entry in fs::read_dir(folder)? {
        let entry = entry?;
        let meta = fs::symlink_metadata(entry.path())?;
        let name = format!("{prefix}{}", entry.file_name().to_string_lossy());
        if is_link(&meta) {
            return Err(refused(&entry.path(), "is a link"));
        }
        if meta.is_dir() {
            list(&entry.path(), &format!("{name}/"), names)?;
        } else {
            names.push(name);
        }
    }
    Ok(())
}

/// A symbolic link, or on Windows any reparse point (a junction included).
fn is_link(meta: &fs::Metadata) -> bool {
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

fn refused(path: &Path, why: &str) -> io::Error {
    io::Error::new(
        io::ErrorKind::InvalidInput,
        format!("{} {why}, so nothing was written", path.display()),
    )
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    pub(crate) const HEADERS_FILE: &str = "/*\n  Content-Security-Policy: default-src 'self'; frame-ancestors 'none'\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n\n/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n\n/sw.js\n  Cache-Control: no-cache\n";

    pub(crate) const SAMPLE: Files = &[
        ("_headers", HEADERS_FILE.as_bytes()),
        (
            "app.json",
            b"{\"version\":\"1.2.3\",\"build\":\"abc1234\"}\n",
        ),
        ("assets/index-AbC123.js", b"console.log(1)"),
        ("assets/style-x.css", b"body{}"),
        ("index.html", b"<!doctype html><title>Afar</title>"),
        ("manifest.webmanifest", b"{}"),
        ("sw.js", b"self.addEventListener('fetch',()=>{})"),
    ];

    fn header<'a>(served: &'a Served, name: &str) -> Option<&'a str> {
        served
            .headers
            .iter()
            .find(|(n, _)| n == name)
            .map(|(_, v)| v.as_str())
    }

    #[test]
    fn needs_its_page_its_info_and_a_policy() {
        assert!(App::from(SAMPLE).is_some());
        for left_out in ["index.html", "app.json", "_headers"] {
            let files: Vec<_> = SAMPLE
                .iter()
                .filter(|(n, _)| *n != left_out)
                .copied()
                .collect();
            let files: Files = Box::leak(files.into_boxed_slice());
            assert!(App::from(files).is_none(), "{left_out}");
        }
        let no_policy: Files = Box::leak(
            vec![
                (
                    "_headers",
                    b"/*\n  Referrer-Policy: no-referrer\n".as_slice(),
                ),
                (
                    "app.json",
                    b"{\"version\":\"1\",\"build\":\"b\"}".as_slice(),
                ),
                ("index.html", b"x".as_slice()),
            ]
            .into_boxed_slice(),
        );
        assert!(App::from(no_policy).is_none());
        let app = App::from(SAMPLE).unwrap();
        assert_eq!(app.info(), &json!({"version": "1.2.3", "build": "abc1234"}));
    }

    #[test]
    fn serves_the_page_hashed_assets_and_falls_back_to_the_page() {
        let app = App::from(SAMPLE).unwrap();
        for path in ["/", "/settings", "/s/abc-123", "/index.html"] {
            let served = app.serve(path, false);
            assert_eq!((served.status, served.body), (200, SAMPLE[4].1), "{path}");
            assert_eq!(
                header(&served, "content-type"),
                Some("text/html; charset=utf-8")
            );
            assert_eq!(header(&served, "cache-control"), Some("no-cache"));
        }
        let asset = app.serve("/assets/index-AbC123.js", false);
        assert_eq!(
            (asset.status, asset.body),
            (200, b"console.log(1)".as_slice())
        );
        assert_eq!(
            header(&asset, "content-type"),
            Some("text/javascript; charset=utf-8")
        );
        assert_eq!(header(&asset, "cache-control"), Some(IMMUTABLE));
        let worker = app.serve("/sw.js", false);
        assert_eq!(header(&worker, "cache-control"), Some("no-cache"));
        assert_eq!(
            header(&app.serve("/manifest.webmanifest", false), "content-type"),
            Some("application/manifest+json")
        );
        assert_eq!(
            header(&app.serve("/assets/style-x.css", false), "content-type"),
            Some("text/css; charset=utf-8")
        );
    }

    #[test]
    fn sends_the_gzip_copy_to_a_browser_that_takes_it() {
        let packed: &[u8] = b"\x1f\x8b packed";
        let files: Files = Box::leak(
            [SAMPLE, &[("assets/index-AbC123.js.gz", packed)]]
                .concat()
                .into_boxed_slice(),
        );
        let app = App::from(files).unwrap();
        let gzip = app.serve("/assets/index-AbC123.js", true);
        assert_eq!(gzip.body, packed);
        assert_eq!(header(&gzip, "content-encoding"), Some("gzip"));
        assert_eq!(header(&gzip, "vary"), Some("accept-encoding"));
        assert_eq!(
            header(&gzip, "content-type"),
            Some("text/javascript; charset=utf-8")
        );
        assert_eq!(header(&gzip, "cache-control"), Some(IMMUTABLE));
        let plain = app.serve("/assets/index-AbC123.js", false);
        assert_eq!(plain.body, b"console.log(1)");
        assert_eq!(header(&plain, "content-encoding"), None);
        assert_eq!(header(&plain, "vary"), Some("accept-encoding"));
        // No copy: the file as it is, with nothing to vary on.
        let page = app.serve("/", true);
        assert_eq!(page.body, SAMPLE[4].1);
        assert_eq!(header(&page, "content-encoding"), None);
        assert_eq!(header(&page, "vary"), None);
    }

    #[test]
    fn answers_404_for_missing_files_its_rules_and_odd_paths() {
        let app = App::from(SAMPLE).unwrap();
        for path in [
            "/assets/missing.js",
            "/_headers",
            "/a%2e.js",
            "//x.js",
            "/assets/../app.js",
        ] {
            let served = app.serve(path, false);
            assert_eq!(served.status, 404, "{path}");
            assert_eq!(
                header(&served, "content-type"),
                Some("text/plain; charset=utf-8")
            );
        }
    }

    #[test]
    fn puts_the_security_headers_of_every_path_on_every_answer() {
        let app = App::from(SAMPLE).unwrap();
        for path in ["/", "/assets/index-AbC123.js", "/nothing.js"] {
            let served = app.serve(path, false);
            assert_eq!(
                header(&served, "content-security-policy"),
                Some("default-src 'self'; frame-ancestors 'none'")
            );
            assert_eq!(header(&served, "referrer-policy"), Some("no-referrer"));
            assert_eq!(header(&served, "x-content-type-options"), Some("nosniff"));
            // Only the `/*` rule: one cache header, the relay's own.
            assert_eq!(
                served
                    .headers
                    .iter()
                    .filter(|(n, _)| n == "cache-control")
                    .count(),
                1
            );
        }
    }

    #[test]
    fn writes_exactly_the_app_and_refuses_a_folder_of_something_else() {
        let temp = tempfile::tempdir().unwrap();
        let folder = temp.path().join("app");
        assert_eq!(write(&folder, SAMPLE).unwrap(), SAMPLE.len());
        fs::write(folder.join("assets").join("old-123.js"), b"old").unwrap();
        write(&folder, SAMPLE).unwrap();
        let mut names = Vec::new();
        list(&folder, "", &mut names).unwrap();
        names.sort();
        let mut expected: Vec<_> = SAMPLE.iter().map(|(n, _)| n.to_string()).collect();
        expected.sort();
        assert_eq!(names, expected);
        assert_eq!(fs::read(folder.join("index.html")).unwrap(), SAMPLE[4].1);

        let other = temp.path().join("other");
        fs::create_dir(&other).unwrap();
        fs::write(other.join("notes.txt"), b"mine").unwrap();
        assert!(write(&other, SAMPLE).is_err());
        assert_eq!(fs::read_dir(&other).unwrap().count(), 1);
    }
}
