use std::{fs, io::Read, path::Path};

use serde_json::Value;

use super::places::Browser;

/// Extension storage files are small; anything bigger is not worth scanning.
const MAX_SCANNED_FILE: u64 = 8 * 1024 * 1024;
const MAX_LOCAL_STATE: u64 = 16 * 1024 * 1024;

#[derive(Debug, Default, PartialEq, Eq)]
pub(crate) struct Profile {
    pub browser: &'static str,
    pub dir: String,
    pub name: Option<String>,
    pub email: Option<String>,
    /// `#rrggbb` from `profile_highlight_color`.
    pub color: Option<String>,
}

/// Finds the one profile whose extension storage holds `instance_id`.
///
/// Chrome keeps `chrome.storage.local` in a LevelDB folder per profile. Both
/// the folder layout and `Local State` are internal formats, so every miss is
/// normal and leaves the profile unknown. Two matches (a copied profile) are
/// treated as unknown too, so Afar never shows the wrong name.
pub(crate) fn find(browsers: &[Browser], extension_id: &str, instance_id: &str) -> Option<Profile> {
    let mut matches = Vec::new();
    for browser in browsers {
        let Ok(entries) = fs::read_dir(&browser.user_data) else {
            continue;
        };
        for entry in entries.flatten() {
            let Ok(dir) = entry.file_name().into_string() else {
                continue;
            };
            if !entry.file_type().is_ok_and(|t| t.is_dir()) {
                continue;
            }
            let storage = entry
                .path()
                .join("Local Extension Settings")
                .join(extension_id);
            if holds(&storage, instance_id.as_bytes()) {
                matches.push((browser, dir));
            }
        }
    }
    let [(browser, dir)] = <[_; 1]>::try_from(matches).ok()?;
    let mut profile = Profile {
        browser: browser.id,
        ..Profile::default()
    };
    if let Some(info) = info_cache(&browser.user_data, &dir) {
        let text = |key: &str| {
            info.get(key)
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
                .map(str::to_owned)
        };
        profile.name = text("name");
        profile.email = text("user_name");
        // Chrome stores an ARGB SkColor as a signed integer; keep the RGB part.
        profile.color = info
            .get("profile_highlight_color")
            .and_then(Value::as_i64)
            .map(|argb| format!("#{:06x}", argb as u64 & 0xff_ffff));
    }
    profile.dir = dir;
    Some(profile)
}

fn holds(folder: &Path, needle: &[u8]) -> bool {
    let Ok(entries) = fs::read_dir(folder) else {
        return false;
    };
    entries.flatten().any(|entry| {
        entry.file_type().is_ok_and(|t| t.is_file())
            && read_capped(&entry.path(), MAX_SCANNED_FILE)
                .is_some_and(|bytes| bytes.windows(needle.len()).any(|w| w == needle))
    })
}

fn read_capped(path: &Path, cap: u64) -> Option<Vec<u8>> {
    let file = fs::File::open(path).ok()?;
    if file.metadata().ok()?.len() > cap {
        return None;
    }
    let mut bytes = Vec::new();
    file.take(cap).read_to_end(&mut bytes).ok()?;
    Some(bytes)
}

fn info_cache(user_data: &Path, dir: &str) -> Option<Value> {
    let bytes = read_capped(&user_data.join("Local State"), MAX_LOCAL_STATE)?;
    let mut state: Value = serde_json::from_slice(&bytes).ok()?;
    Some(
        state
            .pointer_mut("/profile/info_cache")?
            .get_mut(dir)?
            .take(),
    )
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::chrome::places::{Os, Roots};
    use serde_json::json;
    use std::path::PathBuf;

    pub(crate) const EXTENSION: &str = "abcdefghijklmnopabcdefghijklmnop";
    pub(crate) const INSTANCE: &str = "7f1c2a4e-9b3d-4c5e-8f60-1a2b3c4d5e6f";

    pub(crate) fn roots(data: &Path) -> Roots {
        Roots {
            os: Os::Linux,
            data: data.to_owned(),
            roaming: data.to_owned(),
            afar: data.join("afar"),
        }
    }

    /// A profile folder with a LevelDB-like log holding `instance`.
    pub(crate) fn fake_profile(user_data: &Path, dir: &str, instance: &str) {
        let storage = user_data
            .join(dir)
            .join("Local Extension Settings")
            .join(EXTENSION);
        fs::create_dir_all(&storage).unwrap();
        let mut log = b"\x00\x01binary\xffinstanceId\x00\"".to_vec();
        log.extend_from_slice(instance.as_bytes());
        log.extend_from_slice(b"\"\x00tail");
        fs::write(storage.join("000003.log"), log).unwrap();
        fs::write(storage.join("CURRENT"), "MANIFEST-000001\n").unwrap();
    }

    pub(crate) fn chrome_user_data(data: &Path) -> PathBuf {
        data.join("google-chrome")
    }

    #[test]
    fn finds_the_profile_and_reads_its_attributes() {
        let temp = tempfile::tempdir().unwrap();
        let user_data = chrome_user_data(temp.path());
        fake_profile(&user_data, "Default", "some-other-instance-id-0000");
        fake_profile(&user_data, "Profile 1", INSTANCE);
        let state = json!({"profile":{"info_cache":{
            "Default":{"name":"Personal"},
            "Profile 1":{"name":"Work","user_name":"person@example.com","profile_highlight_color":-12295425}
        }}});
        fs::write(user_data.join("Local State"), state.to_string()).unwrap();
        let roots = roots(temp.path());
        let profile = find(&roots.installed(), EXTENSION, INSTANCE).unwrap();
        assert_eq!(
            profile,
            Profile {
                browser: "chrome",
                dir: "Profile 1".into(),
                name: Some("Work".into()),
                email: Some("person@example.com".into()),
                color: Some("#4462ff".into()),
            }
        );
    }

    #[test]
    fn missing_pieces_are_normal() {
        let temp = tempfile::tempdir().unwrap();
        let roots = roots(temp.path());
        assert_eq!(find(&roots.browsers(), EXTENSION, INSTANCE), None);

        // Found, but no Local State, then a Local State without this profile.
        let brave = temp.path().join("BraveSoftware/Brave-Browser");
        fake_profile(&brave, "Profile 3", INSTANCE);
        let bare = Profile {
            browser: "brave",
            dir: "Profile 3".into(),
            ..Profile::default()
        };
        assert_eq!(
            find(&roots.installed(), EXTENSION, INSTANCE).as_ref(),
            Some(&bare)
        );
        fs::write(
            brave.join("Local State"),
            r#"{"profile":{"info_cache":{}}}"#,
        )
        .unwrap();
        assert_eq!(
            find(&roots.installed(), EXTENSION, INSTANCE).as_ref(),
            Some(&bare)
        );
        fs::write(brave.join("Local State"), "not json").unwrap();
        assert_eq!(find(&roots.installed(), EXTENSION, INSTANCE), Some(bare));

        // Another extension's storage does not count.
        assert_eq!(
            find(
                &roots.installed(),
                "ponmlkjihgfedcbaponmlkjihgfedcba",
                INSTANCE
            ),
            None
        );
    }

    #[test]
    fn two_profiles_holding_the_same_id_stay_unknown() {
        let temp = tempfile::tempdir().unwrap();
        let roots = roots(temp.path());
        fake_profile(&chrome_user_data(temp.path()), "Default", INSTANCE);
        fake_profile(&temp.path().join("chromium"), "Default", INSTANCE);
        assert_eq!(find(&roots.installed(), EXTENSION, INSTANCE), None);
    }
}
