// Every picture the English pages show. Phone and desktop screens come from
// scripts/capture-screens.mjs, the Chrome ones from docs/media.
const screen = name => ({ light: `screens/${name}-en-light.webp`, dark: `screens/${name}-en-dark.webp` });

export default {
  desktop: { ...screen("desktop"), alt: "Afar in a desktop browser: sessions by project in a sidebar, and an open Claude Code session that asks to run npm run migrate:dev." },
  home: { ...screen("home"), isPhone: true, alt: "Afar's home screen on a phone: two sessions under Needs you, recent sessions below, then projects." },
  approve: { ...screen("approve"), isPhone: true, alt: "A phone asking Run this command? for npm run migrate:dev, with Yes, Yes and don't ask again, and No." },
  thread: { ...screen("thread"), isPhone: true, alt: "The same session after Yes: the migration ran, two of four tasks are done and Claude's reply is streaming in." },
  chromeSteps: { ...screen("chrome"), isPhone: true, alt: "A session on a phone: Claude chose the Chrome profile Work, opened example.com/pricing, took a screenshot and clicked Yearly." },
  server: { ...screen("server"), isPhone: true, alt: "Afar on a phone showing the sessions of a computer named build-server, two of them waiting for an answer." },
  accountStart: { ...screen("accountStart"), isPhone: true, alt: "Starting a session on a phone: Claude Desktop, Terminal under the account Work, Terminal under the account Personal, or VS Code." },
  accountPick: { ...screen("accountPick"), isPhone: true, alt: "Continue on another account: the session runs on Work, and Personal can be picked." },
  accountCopy: { ...screen("accountCopy"), isPhone: true, alt: "Copy or move: both accounts keep the conversation, or it is moved once the session has ended on the computer." },
  accountsDashboard: {
    light: "screens/dashboard-accounts-light.webp",
    dark: "screens/dashboard-accounts-dark.webp",
    narrow: "screens/dashboard-accounts-narrow-light.webp",
    narrowDark: "screens/dashboard-accounts-narrow-dark.webp",
    alt: "The Accounts page of Afar's dashboard: Claude Desktop, Personal and Work, each with its email, its folder and its live sessions, then Add account and Move sessions.",
  },
  chromeAtWork: {
    light: "media/chrome-at-work-1600.webp",
    large: "docs/media/chrome/at-work.webp",
    alt: "Chrome with a blue tab group named Check pricing that holds Claude's two tabs, and the Afar Browser Link popup saying Connected. Beside it, the same session on a phone lists each browser step.",
  },
  popup: { light: "docs/media/chrome/popup.png", alt: "The Afar Browser Link popup: Connected, Claude's tab groups by session, Full DevTools access, Careful mode, and Stop Claude in this browser." },
  handOver: { light: "docs/media/chrome/hand-over.png", alt: "The popup on a tab the person opened: pick the session Fix checkout flow, then Let Claude use this tab." },
};
