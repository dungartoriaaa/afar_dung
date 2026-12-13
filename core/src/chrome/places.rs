use std::path::{Path, PathBuf};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Os {
    Windows,
    Mac,
    Linux,
}

/// Every folder the Chrome link reads or writes. Built from the environment in
/// `from_env`; tests build it from temp folders so nothing real is touched.
pub(crate) struct Roots {
    pub os: Os,
    /// Where browsers keep their data: `%LOCALAPPDATA%`,
    /// `~/Library/Application Support` or `${XDG_CONFIG_HOME:-~/.config}`.
    pub data: PathBuf,
    /// Windows `%APPDATA%`, where Opera keeps its data. Unused elsewhere.
    pub roaming: PathBuf,
    /// The per-user Afar folder.
    pub afar: PathBuf,
}

pub(crate) struct Browser {
    /// Stable short name used in discovery files and summaries.
    pub id: &'static str,
    /// Chrome's "User Data" folder: profiles and `Local State` live here.
    pub user_data: PathBuf,
    /// `HKCU\Software\<vendor>` paths this browser reads hosts from (Windows).
    pub registry: &'static [&'static str],
}

enum Base {
    Local,
    Roaming,
}

struct Spec {
    id: &'static str,
    windows: (Base, &'static str),
    registry: &'static [&'static str],
    mac: &'static str,
    linux: &'static str,
}

// Unpatched Chromium on Windows reads the Google Chrome key, so Chromium gets
// both. Beta and Canary share Chrome's key. Spike S13a checks each location.
const SPECS: &[Spec] = &[
    Spec {
        id: "chrome",
        windows: (Base::Local, "Google/Chrome/User Data"),
        registry: &[r"Google\Chrome"],
        mac: "Google/Chrome",
        linux: "google-chrome",
    },
    Spec {
        id: "chrome-beta",
        windows: (Base::Local, "Google/Chrome Beta/User Data"),
        registry: &[r"Google\Chrome"],
        mac: "Google/Chrome Beta",
        linux: "google-chrome-beta",
    },
    Spec {
        id: "chrome-canary",
        windows: (Base::Local, "Google/Chrome SxS/User Data"),
        registry: &[r"Google\Chrome"],
        mac: "Google/Chrome Canary",
        linux: "google-chrome-canary",
    },
    Spec {
        id: "edge",
        windows: (Base::Local, "Microsoft/Edge/User Data"),
        registry: &[r"Microsoft\Edge"],
        mac: "Microsoft Edge",
        linux: "microsoft-edge",
    },
    Spec {
        id: "brave",
        windows: (Base::Local, "BraveSoftware/Brave-Browser/User Data"),
        registry: &[r"BraveSoftware\Brave-Browser"],
        mac: "BraveSoftware/Brave-Browser",
        linux: "BraveSoftware/Brave-Browser",
    },
    Spec {
        id: "chromium",
        windows: (Base::Local, "Chromium/User Data"),
        registry: &["Chromium", r"Google\Chrome"],
        mac: "Chromium",
        linux: "chromium",
    },
    Spec {
        id: "vivaldi",
        windows: (Base::Local, "Vivaldi/User Data"),
        registry: &["Vivaldi"],
        mac: "Vivaldi",
        linux: "vivaldi",
    },
    Spec {
        id: "opera",
        windows: (Base::Roaming, "Opera Software/Opera Stable"),
        registry: &["Opera Software"],
        mac: "com.operasoftware.Opera",
        linux: "opera",
    },
];

/// Joins a `/`-separated relative path so separators match the platform.
pub(crate) fn join(root: &Path, relative: &str) -> PathBuf {
    relative
        .split('/')
        .fold(root.to_owned(), |path, part| path.join(part))
}

impl Roots {
    /// Every known browser, installed or not, in a fixed order.
    pub fn browsers(&self) -> Vec<Browser> {
        SPECS
            .iter()
            .map(|spec| {
                let user_data = match (self.os, &spec.windows) {
                    (Os::Windows, (Base::Local, rel)) => join(&self.data, rel),
                    (Os::Windows, (Base::Roaming, rel)) => join(&self.roaming, rel),
                    (Os::Mac, _) => join(&self.data, spec.mac),
                    (Os::Linux, _) => join(&self.data, spec.linux),
                };
                Browser {
                    id: spec.id,
                    user_data,
                    registry: spec.registry,
                }
            })
            .collect()
    }

    /// Browsers whose user folder exists.
    pub fn installed(&self) -> Vec<Browser> {
        self.browsers()
            .into_iter()
            .filter(|browser| browser.user_data.is_dir())
            .collect()
    }

    pub fn from_env() -> Result<Self, &'static str> {
        let absolute = |name: &str| {
            std::env::var_os(name)
                .map(PathBuf::from)
                .filter(|path| path.is_absolute())
        };
        if cfg!(windows) {
            let data = absolute("LOCALAPPDATA").ok_or("LOCALAPPDATA is not set")?;
            let roaming = absolute("APPDATA").unwrap_or_else(|| data.clone());
            let afar = data.join("Afar");
            return Ok(Self {
                os: Os::Windows,
                data,
                roaming,
                afar,
            });
        }
        let home = absolute("HOME").ok_or("HOME is not set")?;
        if cfg!(target_os = "macos") {
            let data = join(&home, "Library/Application Support");
            return Ok(Self {
                os: Os::Mac,
                roaming: data.clone(),
                afar: data.join("Afar"),
                data,
            });
        }
        let data = absolute("XDG_CONFIG_HOME").unwrap_or_else(|| home.join(".config"));
        let state = absolute("XDG_STATE_HOME").unwrap_or_else(|| join(&home, ".local/state"));
        Ok(Self {
            os: Os::Linux,
            roaming: data.clone(),
            afar: state.join("afar"),
            data,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn roots(os: Os) -> Roots {
        Roots {
            os,
            data: PathBuf::from("data"),
            roaming: PathBuf::from("roaming"),
            afar: PathBuf::from("afar"),
        }
    }

    #[test]
    fn user_folders_follow_each_os() {
        let windows = roots(Os::Windows).browsers();
        assert_eq!(
            windows[0].user_data,
            join(Path::new("data"), "Google/Chrome/User Data")
        );
        let opera = windows.iter().find(|b| b.id == "opera").unwrap();
        assert_eq!(
            opera.user_data,
            join(Path::new("roaming"), "Opera Software/Opera Stable")
        );
        let mac = roots(Os::Mac).browsers();
        assert_eq!(mac[3].user_data, join(Path::new("data"), "Microsoft Edge"));
        let linux = roots(Os::Linux).browsers();
        assert_eq!(
            linux[4].user_data,
            join(Path::new("data"), "BraveSoftware/Brave-Browser")
        );
        let ids: Vec<_> = linux.iter().map(|b| b.id).collect();
        assert_eq!(
            ids,
            [
                "chrome",
                "chrome-beta",
                "chrome-canary",
                "edge",
                "brave",
                "chromium",
                "vivaldi",
                "opera"
            ]
        );
    }

    #[test]
    fn installed_means_the_user_folder_exists() {
        let temp = tempfile::tempdir().unwrap();
        let roots = Roots {
            data: temp.path().to_owned(),
            ..roots(Os::Linux)
        };
        assert!(roots.installed().is_empty());
        std::fs::create_dir_all(temp.path().join("vivaldi")).unwrap();
        let installed: Vec<_> = roots.installed().into_iter().map(|b| b.id).collect();
        assert_eq!(installed, ["vivaldi"]);
    }
}
