// Every picture the German pages show. Phone and desktop screens come from
// scripts/capture-screens.mjs, the Chrome ones from docs/media.
const screen = name => ({ light: `screens/${name}-de-light.webp`, dark: `screens/${name}-de-dark.webp` });

export default {
  desktop: { ...screen("desktop"), alt: "Afar im Desktop-Browser: in der Seitenleiste die Sitzungen nach Projekt, daneben eine offene Claude-Code-Sitzung, die fragt, ob sie npm run migrate:dev ausführen darf." },
  home: { ...screen("home"), isPhone: true, alt: "Die Startseite von Afar auf dem Handy: zwei Sitzungen unter „Braucht dich“, darunter die letzten Sitzungen und dann die Projekte." },
  approve: { ...screen("approve"), isPhone: true, alt: "Ein Handy fragt „Befehl ausführen?“ zu npm run migrate:dev. Zur Wahl stehen „Yes“, „Yes, and don't ask again“ und „No“." },
  thread: { ...screen("thread"), isPhone: true, alt: "Dieselbe Sitzung nach „Yes“: Die Migration ist gelaufen, zwei von vier Aufgaben sind erledigt, und Claudes Antwort erscheint gerade." },
  chromeSteps: { ...screen("chrome"), isPhone: true, alt: "Eine Sitzung auf dem Handy: Claude hat das Chrome-Profil Work gewählt, example.com/pricing geöffnet, einen Screenshot gemacht und auf „Yearly“ geklickt." },
  server: { ...screen("server"), isPhone: true, alt: "Afar auf dem Handy mit den Sitzungen eines Computers namens build-server. Zwei davon warten auf eine Antwort." },
  accountStart: { ...screen("accountStart"), isPhone: true, alt: "Eine Sitzung auf dem Handy starten: Claude Desktop, Terminal unter dem Konto Work, Terminal unter dem Konto Personal oder VS Code." },
  accountPick: { ...screen("accountPick"), isPhone: true, alt: "„Auf anderem Konto fortsetzen“: Die Sitzung läuft auf Work, und Personal lässt sich auswählen." },
  accountCopy: { ...screen("accountCopy"), isPhone: true, alt: "„Kopieren oder verschieben?“: Entweder behalten beide Konten die Unterhaltung, oder sie wird verschoben, sobald die Sitzung am Computer beendet ist." },
  accountsDashboard: {
    light: "screens/dashboard-accounts-light.webp",
    dark: "screens/dashboard-accounts-dark.webp",
    narrow: "screens/dashboard-accounts-narrow-light.webp",
    narrowDark: "screens/dashboard-accounts-narrow-dark.webp",
    alt: "Die Seite „Accounts“ im Dashboard von Afar: Claude Desktop, Personal und Work, jeweils mit E-Mail-Adresse, Ordner und laufenden Sitzungen, darunter „Add account“ und „Move sessions“.",
  },
  chromeAtWork: {
    light: "media/chrome-at-work-1600.webp",
    large: "docs/media/chrome/at-work.webp",
    alt: "Chrome mit einer blauen Tabgruppe namens „Check pricing“, in der Claudes zwei Tabs liegen, und das Popup von Afar Browser Link mit dem Status „Verbunden“. Daneben listet dieselbe Sitzung auf dem Handy jeden Schritt im Browser auf.",
  },
  popup: { light: "docs/media/chrome/popup.png", alt: "Das Popup von Afar Browser Link: „Verbunden“, Claudes Tabgruppen nach Sitzung, „Voller DevTools-Zugriff“, „Vorsichtiger Modus“ und „Claude in diesem Browser stoppen“." },
  handOver: { light: "docs/media/chrome/hand-over.png", alt: "Das Popup in einem selbst geöffneten Tab: die Sitzung „Fix checkout flow“ wählen, dann auf „Claude diesen Tab nutzen lassen“ klicken." },
};
