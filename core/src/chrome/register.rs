use std::{
    fs, io,
    path::{Path, PathBuf},
};

use serde_json::{Value, json};

use super::{
    discovery::{private_dir, write_atomic},
    places::{Os, Roots},
};

pub(crate) const HOST_NAME: &str = "dev.afar.chrome";
const MANIFEST_FILE: &str = "dev.afar.chrome.json";

/// The per-user registry, behind a trait so tests never touch the real one.
pub(crate) trait Registry {
    /// Creates `key` if needed and sets its default value.
    fn set_default(&mut self, key: &str, value: &str) -> io::Result<()>;
    fn exists(&mut self, key: &str) -> io::Result<bool>;
    fn delete(&mut self, key: &str) -> io::Result<()>;
}

fn host_key(vendor: &str) -> String {
    format!(r"HKCU\Software\{vendor}\NativeMessagingHosts\{HOST_NAME}")
}

fn manifest(exe: &Path, extension_ids: &[String]) -> io::Result<Vec<u8>> {
    let path = exe.to_str().filter(|_| exe.is_absolute()).ok_or_else(|| {
        io::Error::new(
            io::ErrorKind::InvalidInput,
            "executable path must be absolute UTF-8",
        )
    })?;
    let origins: Vec<String> = extension_ids
        .iter()
        .map(|id| format!("chrome-extension://{id}/"))
        .collect();
    let manifest = json!({
        "name": HOST_NAME,
        "description": "Afar Browser Link native host",
        "path": path,
        "type": "stdio",
        "allowed_origins": origins,
    });
    Ok(serde_json::to_vec_pretty(&manifest)?)
}

fn shown(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

/// Registers the host for every installed browser, per user. Returns the JSON
/// summary of what was written.
pub(crate) fn register(
    roots: &Roots,
    registry: &mut dyn Registry,
    exe: &Path,
    extension_ids: &[String],
) -> io::Result<Value> {
    let bytes = manifest(exe, extension_ids)?;
    let installed = roots.installed();
    let (mut manifests, mut keys) = (Vec::new(), Vec::<String>::new());
    if roots.os == Os::Windows {
        if !installed.is_empty() {
            let path = roots.afar.join(MANIFEST_FILE);
            private_dir(&roots.afar)?;
            write_atomic(&path, &bytes, 0o644)?;
            let value = path.to_str().ok_or_else(|| {
                io::Error::new(io::ErrorKind::InvalidInput, "Afar folder is not UTF-8")
            })?;
            for key in installed
                .iter()
                .flat_map(|b| b.registry.iter().map(|v| host_key(v)))
            {
                if !keys.contains(&key) {
                    registry.set_default(&key, value)?;
                    keys.push(key);
                }
            }
            manifests.push(shown(&path));
        }
    } else {
        for browser in &installed {
            let folder = browser.user_data.join("NativeMessagingHosts");
            fs::create_dir_all(&folder)?;
            let path = folder.join(MANIFEST_FILE);
            write_atomic(&path, &bytes, 0o644)?;
            manifests.push(shown(&path));
        }
    }
    let browsers: Vec<&str> = installed.iter().map(|b| b.id).collect();
    let origins: Vec<String> = extension_ids
        .iter()
        .map(|id| format!("chrome-extension://{id}/"))
        .collect();
    Ok(json!({
        "action": "register",
        "name": HOST_NAME,
        "path": shown(exe),
        "allowedOrigins": origins,
        "browsers": browsers,
        "manifests": manifests,
        "registryKeys": keys,
    }))
}

/// Removes every manifest and registry key `register` could have written, for
/// all known browsers (one may have been uninstalled since).
pub(crate) fn unregister(roots: &Roots, registry: &mut dyn Registry) -> io::Result<Value> {
    let (mut manifests, mut keys) = (Vec::new(), Vec::<String>::new());
    let mut remove = |path: PathBuf| -> io::Result<()> {
        match fs::remove_file(&path) {
            Ok(()) => {
                manifests.push(shown(&path));
                Ok(())
            }
            Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
            Err(error) => Err(error),
        }
    };
    if roots.os == Os::Windows {
        for key in roots
            .browsers()
            .iter()
            .flat_map(|b| b.registry.iter().map(|v| host_key(v)))
        {
            if !keys.contains(&key) && registry.exists(&key)? {
                registry.delete(&key)?;
                keys.push(key);
            }
        }
        remove(roots.afar.join(MANIFEST_FILE))?;
    } else {
        for browser in roots.browsers() {
            remove(
                browser
                    .user_data
                    .join("NativeMessagingHosts")
                    .join(MANIFEST_FILE),
            )?;
        }
    }
    Ok(json!({
        "action": "unregister",
        "name": HOST_NAME,
        "manifests": manifests,
        "registryKeys": keys,
    }))
}

/// `reg.exe` started by absolute path with plain arguments, never a shell.
#[cfg(windows)]
pub(crate) struct RegExe(pub PathBuf);

#[cfg(windows)]
impl RegExe {
    pub fn from_env() -> Self {
        let root = std::env::var_os("SystemRoot")
            .map(PathBuf::from)
            .filter(|p| p.is_absolute())
            .unwrap_or_else(|| PathBuf::from(r"C:\Windows"));
        Self(root.join("System32").join("reg.exe"))
    }

    fn run(&self, args: &[&str]) -> io::Result<bool> {
        let status = std::process::Command::new(&self.0)
            .args(args)
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status()?;
        Ok(status.success())
    }
}

#[cfg(any(windows, test))]
fn add_args<'a>(key: &'a str, value: &'a str) -> [&'a str; 8] {
    ["add", key, "/ve", "/t", "REG_SZ", "/d", value, "/f"]
}

#[cfg(windows)]
impl Registry for RegExe {
    fn set_default(&mut self, key: &str, value: &str) -> io::Result<()> {
        if self.run(&add_args(key, value))? {
            Ok(())
        } else {
            Err(io::Error::other(format!("reg.exe could not write {key}")))
        }
    }
    fn exists(&mut self, key: &str) -> io::Result<bool> {
        self.run(&["query", key])
    }
    fn delete(&mut self, key: &str) -> io::Result<()> {
        if self.run(&["delete", key, "/f"])? {
            Ok(())
        } else {
            Err(io::Error::other(format!("reg.exe could not delete {key}")))
        }
    }
}

/// Stands in where there is no registry (macOS, Linux).
#[cfg(not(windows))]
pub(crate) struct NoRegistry;

#[cfg(not(windows))]
impl Registry for NoRegistry {
    fn set_default(&mut self, _: &str, _: &str) -> io::Result<()> {
        Err(io::ErrorKind::Unsupported.into())
    }
    fn exists(&mut self, _: &str) -> io::Result<bool> {
        Ok(false)
    }
    fn delete(&mut self, _: &str) -> io::Result<()> {
        Err(io::ErrorKind::Unsupported.into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::chrome::places::join;
    use std::collections::BTreeMap;

    #[derive(Default)]
    struct FakeRegistry(BTreeMap<String, String>);

    impl Registry for FakeRegistry {
        fn set_default(&mut self, key: &str, value: &str) -> io::Result<()> {
            self.0.insert(key.into(), value.into());
            Ok(())
        }
        fn exists(&mut self, key: &str) -> io::Result<bool> {
            Ok(self.0.contains_key(key))
        }
        fn delete(&mut self, key: &str) -> io::Result<()> {
            self.0.remove(key);
            Ok(())
        }
    }

    const IDS: [&str; 2] = [
        "abcdefghijklmnopabcdefghijklmnop",
        "ponmlkjihgfedcbaponmlkjihgfedcba",
    ];

    fn ids() -> Vec<String> {
        IDS.iter().map(|s| s.to_string()).collect()
    }

    fn roots(os: Os, base: &Path) -> Roots {
        Roots {
            os,
            data: base.join("data"),
            roaming: base.join("roaming"),
            afar: base.join("Afar"),
        }
    }

    fn exe(base: &Path) -> PathBuf {
        base.join("bin").join("afar-core")
    }

    fn read(path: &Path) -> Value {
        serde_json::from_slice(&fs::read(path).unwrap()).unwrap()
    }

    #[test]
    fn windows_writes_one_manifest_and_a_key_per_installed_browser() {
        let temp = tempfile::tempdir().unwrap();
        let roots = roots(Os::Windows, temp.path());
        for rel in ["Google/Chrome/User Data", "Chromium/User Data"] {
            fs::create_dir_all(join(&roots.data, rel)).unwrap();
        }
        fs::create_dir_all(join(&roots.roaming, "Opera Software/Opera Stable")).unwrap();
        let mut registry = FakeRegistry::default();
        registry
            .0
            .insert(r"HKCU\Software\Other".into(), "keep".into());
        let summary = register(&roots, &mut registry, &exe(temp.path()), &ids()).unwrap();

        let manifest_path = roots.afar.join(MANIFEST_FILE);
        let manifest = read(&manifest_path);
        assert_eq!(manifest["name"], "dev.afar.chrome");
        assert_eq!(manifest["type"], "stdio");
        assert_eq!(manifest["path"], shown(&exe(temp.path())));
        assert_eq!(
            manifest["allowed_origins"],
            json!(IDS.map(|id| format!("chrome-extension://{id}/")))
        );
        let keys = [
            r"HKCU\Software\Google\Chrome\NativeMessagingHosts\dev.afar.chrome",
            r"HKCU\Software\Chromium\NativeMessagingHosts\dev.afar.chrome",
            r"HKCU\Software\Opera Software\NativeMessagingHosts\dev.afar.chrome",
        ];
        for key in keys {
            assert_eq!(registry.0[key], shown(&manifest_path));
        }
        assert_eq!(registry.0.len(), 4);
        assert_eq!(summary["browsers"], json!(["chrome", "chromium", "opera"]));
        assert_eq!(summary["registryKeys"], json!(keys));
        assert_eq!(summary["manifests"], json!([shown(&manifest_path)]));

        let summary = unregister(&roots, &mut registry).unwrap();
        assert_eq!(summary["action"], "unregister");
        assert_eq!(summary["registryKeys"].as_array().unwrap().len(), 3);
        assert_eq!(summary["manifests"], json!([shown(&manifest_path)]));
        assert!(!manifest_path.exists());
        assert_eq!(
            registry.0.keys().collect::<Vec<_>>(),
            [r"HKCU\Software\Other"]
        );
        // Nothing left: a second unregister removes nothing and still succeeds.
        let again = unregister(&roots, &mut registry).unwrap();
        assert_eq!(again["manifests"], json!([]));
        assert_eq!(again["registryKeys"], json!([]));
    }

    #[test]
    fn windows_without_browsers_writes_nothing() {
        let temp = tempfile::tempdir().unwrap();
        let roots = roots(Os::Windows, temp.path());
        let mut registry = FakeRegistry::default();
        let summary = register(&roots, &mut registry, &exe(temp.path()), &ids()).unwrap();
        assert_eq!(summary["browsers"], json!([]));
        assert!(registry.0.is_empty());
        assert!(!roots.afar.exists());
    }

    #[test]
    fn macos_and_linux_write_a_manifest_in_each_browser_folder() {
        for (os, rels) in [
            (Os::Mac, ["Google/Chrome", "Microsoft Edge"]),
            (Os::Linux, ["google-chrome", "BraveSoftware/Brave-Browser"]),
        ] {
            let temp = tempfile::tempdir().unwrap();
            let roots = roots(os, temp.path());
            for rel in rels {
                fs::create_dir_all(join(&roots.data, rel)).unwrap();
            }
            // The browser's own hosts folder may already hold other hosts.
            let other = join(&roots.data, rels[0])
                .join("NativeMessagingHosts")
                .join("other.json");
            fs::create_dir_all(other.parent().unwrap()).unwrap();
            fs::write(&other, "{}").unwrap();
            let mut registry = FakeRegistry::default();
            let summary = register(&roots, &mut registry, &exe(temp.path()), &ids()[..1]).unwrap();
            let paths: Vec<PathBuf> = rels
                .iter()
                .map(|rel| {
                    join(&roots.data, rel)
                        .join("NativeMessagingHosts")
                        .join(MANIFEST_FILE)
                })
                .collect();
            for path in &paths {
                let manifest = read(path);
                assert_eq!(
                    manifest["allowed_origins"],
                    json!([format!("chrome-extension://{}/", IDS[0])])
                );
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    // Readable by the owner, writable by no one else (umask aside).
                    let mode = fs::metadata(path).unwrap().permissions().mode();
                    assert_eq!(mode & 0o622, 0o600);
                }
            }
            assert_eq!(
                summary["manifests"],
                json!(paths.iter().map(|p| shown(p)).collect::<Vec<_>>())
            );
            assert_eq!(summary["registryKeys"], json!([]));
            assert!(registry.0.is_empty());

            let summary = unregister(&roots, &mut registry).unwrap();
            assert_eq!(summary["manifests"].as_array().unwrap().len(), 2);
            assert!(paths.iter().all(|p| !p.exists()));
            assert!(other.exists());
        }
    }

    #[test]
    fn refuses_a_relative_executable_path() {
        let temp = tempfile::tempdir().unwrap();
        let roots = roots(Os::Linux, temp.path());
        let error = register(
            &roots,
            &mut FakeRegistry::default(),
            Path::new("afar-core"),
            &ids(),
        )
        .unwrap_err();
        assert_eq!(error.kind(), io::ErrorKind::InvalidInput);
    }

    #[test]
    fn reg_exe_gets_plain_arguments() {
        let key = host_key(r"Google\Chrome");
        assert_eq!(
            add_args(
                &key,
                r"C:\Users\someone\AppData\Local\Afar\dev.afar.chrome.json"
            ),
            [
                "add",
                r"HKCU\Software\Google\Chrome\NativeMessagingHosts\dev.afar.chrome",
                "/ve",
                "/t",
                "REG_SZ",
                "/d",
                r"C:\Users\someone\AppData\Local\Afar\dev.afar.chrome.json",
                "/f",
            ]
        );
    }
}
