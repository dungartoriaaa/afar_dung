//! What a person sees who opens the relay's address in a browser: that it is
//! up, and that phones use it through the app. Static: nothing about rooms,
//! load or secrets. `relay/src/home.ts` serves the same page.

/// Nothing on the page may load or run, and a link out carries no referrer.
pub(crate) const HEADERS: [(&str, &str); 5] = [
    ("content-type", "text/html; charset=utf-8"),
    (
        "content-security-policy",
        "default-src 'none'; style-src 'unsafe-inline'",
    ),
    ("x-content-type-options", "nosniff"),
    ("referrer-policy", "no-referrer"),
    ("cache-control", "no-store"),
];

const HEAD: &str = r#"<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Afar relay</title>
<style>
:root{--bg:#f7f6f3;--ink:#1c1b19;--muted:#6d6a64;--link:#0a6559}
@media (prefers-color-scheme:dark){:root{--bg:#141413;--ink:#eceae5;--muted:#9a978f;--link:#5fd3bf}}
body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--muted);font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:30rem;padding:2rem}
h1{margin:0 0 1rem;color:var(--ink);font-size:1.5rem;font-weight:600;letter-spacing:-0.01em}
p{margin:0 0 .5rem}
a{color:var(--link);text-underline-offset:.2em}
</style>
</head>
<body>
<main>
<h1>Afar relay</h1>
<p>This is an Afar relay. It is working.</p>
<p>Phones use it through the Afar app, so there is nothing to do here.</p>
"#;

const TAIL: &str = "</main>\n</body>\n</html>\n";

/// The page, linking the phone app's origin when there is one. `serve` takes
/// only plain origins (`is_origin`), so it goes into the page as it is.
pub(crate) fn page(app: Option<&str>) -> String {
    let link = app
        .map(|origin| format!("<p><a href=\"{origin}\">Open the Afar app</a></p>\n"))
        .unwrap_or_default();
    format!("{HEAD}{link}{TAIL}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn links_the_app_only_when_there_is_one_and_runs_nothing() {
        let linked = page(Some("https://app.example"));
        assert!(linked.contains("<title>Afar relay</title>"));
        assert!(linked.contains("This is an Afar relay. It is working."));
        assert!(linked.contains(r#"<p><a href="https://app.example">Open the Afar app</a></p>"#));
        let bare = page(None);
        assert!(!bare.contains("<a "));
        assert!(bare.contains("nothing to do here"));
        for text in [linked, bare] {
            assert!(!text.contains("<script") && !text.contains("src=") && !text.contains("url("));
        }
    }
}
