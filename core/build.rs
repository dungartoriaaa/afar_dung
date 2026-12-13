//! Bundles two built folders into the helper, so it needs nothing else
//! downloaded: the Afar Browser Link extension (`extension/dist`), which
//! `register-native-host` writes out, and the phone app (`web/dist`), which
//! `relay serve` serves on the relay's own address and `app write` writes out
//! for a Cloudflare relay of the person's own. Without a built folder
//! (development and CI builds) its list is empty: the helper says the
//! extension is not bundled, and the relay shows its plain page instead of the
//! app. A release build sets `AFAR_REQUIRE_EXTENSION=1` and `AFAR_REQUIRE_APP=1`
//! so it can never ship without either.

use std::{
    env, fs,
    path::{Path, PathBuf},
};

fn main() {
    let manifest = PathBuf::from(env::var_os("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR"));
    let root = manifest.join("..");
    bundle(
        &root.join("extension"),
        "AFAR_REQUIRE_EXTENSION",
        "/// The built extension: each file's `/`-separated path and bytes.",
        "extension_files.rs",
    );
    bundle(
        &root.join("web"),
        "AFAR_REQUIRE_APP",
        "/// The built phone app: each file's `/`-separated path and bytes.",
        "app_files.rs",
    );
}

/// Writes `<OUT_DIR>/<out>` with a `FILES` list of `<project>/dist`.
fn bundle(project: &Path, require: &str, doc: &str, out: &str) {
    let dist = project.join("dist");
    println!("cargo:rerun-if-env-changed={require}");
    // Watching a missing path would rebuild the helper on every build, so a
    // build without `dist` watches the project's folder instead, where `dist`
    // appears once it is built.
    let mut files = Vec::new();
    if dist.is_dir() {
        println!("cargo:rerun-if-changed={}", dist.display());
        collect(&dist, "", &mut files);
    } else if project.is_dir() {
        println!("cargo:rerun-if-changed={}", project.display());
    }
    if files.is_empty() && env::var_os(require).is_some_and(|v| v == "1") {
        panic!("{require}=1 but {} holds no build", dist.display());
    }
    files.sort();
    let mut text = format!(
        "{doc}
"
    );
    text.push_str(
        "pub(crate) const FILES: &[(&str, &[u8])] = &[
",
    );
    for (relative, absolute) in &files {
        let absolute = absolute.to_str().expect("bundled paths must be UTF-8");
        text.push_str(&format!(
            "    ({relative:?}, include_bytes!({absolute:?})),
"
        ));
    }
    text.push_str(
        "];
",
    );
    let target = PathBuf::from(env::var_os("OUT_DIR").expect("OUT_DIR")).join(out);
    fs::write(target, text).expect("write the bundled file list");
}

/// Regular files under `folder`, depth first. Links are left out: the bundle
/// holds what the build wrote, nothing it points at.
fn collect(folder: &Path, prefix: &str, files: &mut Vec<(String, PathBuf)>) {
    for entry in fs::read_dir(folder).expect("read a dist folder") {
        let entry = entry.expect("read a dist folder");
        let name = entry
            .file_name()
            .into_string()
            .expect("bundled names must be UTF-8");
        let kind = entry.file_type().expect("read a dist folder");
        let relative = format!("{prefix}{name}");
        if kind.is_dir() {
            collect(&entry.path(), &format!("{relative}/"), files);
        } else if kind.is_file() {
            files.push((relative, entry.path()));
        }
    }
}
