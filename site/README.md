# Landing pages

The pages at <https://nk-batman21.github.io/afar/>, in the nine languages of the phone app. They are static files: each page carries its own styles and can be read without JavaScript.

```sh
pnpm --filter @afar/site preview   # builds, then serves http://127.0.0.1:4321/afar/
pnpm --filter @afar/site test      # builds into a temporary folder and checks every page
pnpm --filter @afar/site build     # writes site/dist
pnpm --filter @afar/site notify    # after publishing: tells Bing and other IndexNow search engines which pages changed
```

A push to `main` that touches the site publishes it ([site.yml](../.github/workflows/site.yml)).

| Path | What it holds |
| --- | --- |
| `content/<lang>/` | The copy: one file per page, `ui.mjs` for shared words, `pictures.mjs` for pictures and their descriptions |
| `src/` | The page shell, the sections a page is made of, and the readers for docs and pictures |
| `client/` | The small scripts in the pages: copy buttons, the choice of language, and the viewer that opens a picture whole |
| `styles/site.css` | All styles, with the phone app's colours |
| `media/` | The preview picture and a smaller copy of the Chrome picture |
| `verification.json` | The codes Google Search Console and Bing Webmaster Tools give to prove the site is ours. Empty means no tag |

The screens of the app in demo mode are not on `main` here, because installing the plugin downloads that branch. They are in `site/screens` on the [`media` branch](https://github.com/nk-batman21/afar/tree/media), and the first build copies them to `site/.screens`. Delete that folder to fetch them again. `pnpm --filter @afar/site capture` (the phone app) and `capture:dashboard` (the Accounts page on the computer) take new ones into `site/media/screens`, which a build uses first.

## Which language a visitor gets

Search engines send people to the page in their language, from the `hreflang` links every page and the sitemap carry. Someone who opens an English page directly, from a link or by typing the address, is taken once to the language their browser prefers, with the same matching as the phone app (`web/src/i18n/locales.ts`). Nothing looks up where they are. The menu in the header always offers all nine, and a language picked there is remembered in that browser.

## Rules for the copy

- Say only what the docs say. A question marked `docs` is answered with the text of `docs/faq.md` or the README, and the server command comes from `docs/server.md`; a heading that moved fails the build.
- A statement about Claude Code's own features links to the page of code.claude.com it comes from. Read that page again before you change the sentence, then change `updated` and the date in the text.
- Change every language together. Page addresses stay as they are: search engines and other sites link to them.
- No long dashes, no ratings, no numbers we cannot show.

## Adding a language

The site has the languages of the phone app, and a test keeps it that way. After adding one there and in `docs/`, copy `content/en` to `content/<code>`, translate it, give every page a `path` under `/<code>/`, add the code to `LANGS` in `src/config.mjs` and to `LOCALES` in `scripts/capture-screens.mjs`, and take its screens with `pnpm --filter @afar/site capture`.
