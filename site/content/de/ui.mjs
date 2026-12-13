// Words every German page shares.
export default {
  language: "Deutsch",
  ogLocale: "de_DE",
  about: "Afar ist ein kostenloses Open-Source-Plugin für Claude Code. Damit verfolgst und steuerst du deine Claude-Code-Sitzungen vom Handy oder einem anderen Browser aus und lässt Claude in deinem eigenen Chrome arbeiten, mit deinen bestehenden Anmeldungen.",
  socialAlt: "Claude Code vom Handy aus steuern. Eine Claude-Code-Sitzung im Terminal und dieselbe Sitzung auf einem Handy.",
  keepTogether: ["Claude Code", "Remote Control", "Claude in Chrome"],
  skip: "Zum Inhalt springen",
  actions: { install: "Installieren", github: "Auf GitHub ansehen" },
  code: { copy: "Kopieren", copied: "Kopiert" },
  viewer: { label: "Bild", enlarge: "Vergrößern", close: "Schließen" },
  nav: {
    label: "Seiten",
    language: "Sprache",
    phone: "Vom Handy aus",
    server: "Auf einem Server",
    accounts: "Konten",
    "api-key": "API-Schlüssel",
    "remote-control": "vs. Remote Control",
    chrome: "vs. Claude in Chrome",
  },
  install: {
    title: "Mit zwei Befehlen installiert",
    lead: "Führe sie in einer Shell aus, in der `claude` funktioniert, unter Windows, macOS oder Linux. Du brauchst Claude Code 2.1.287 oder neuer (`claude --version`). Claude Desktop bringt bereits eine neuere Version mit.",
    command: "claude plugin marketplace add nk-batman21/afar\nclaude plugin install afar@afar",
    steps: [
      { title: "`/afar` eingeben", body: "Das geht in jeder neuen Claude-Code-Sitzung. In einer Sitzung, die schon offen ist, gib vorher `/reload-plugins` ein. Afar fragt, wie dein Handy diesen Computer erreichen soll: Drück Enter für die empfohlene Option." },
      { title: "QR-Code scannen", body: "Nimm dafür die Kamera deines Handys. Afar öffnet sich im Browser des Handys, ohne App Store und ohne Anmeldung." },
      { title: "Sechs Ziffern eingeben", body: "Das Handy zeigt einen Code, den du am Computer eingibst. Du koppelst nur einmal: Die Kopplung bleibt auch nach Neustarts und Updates bestehen." },
    ],
    note: "Füge Afar auf dem iPhone zum Home-Bildschirm hinzu und kopple es von dort aus. Benachrichtigungen funktionieren auf dem iPhone nur in der App vom Home-Bildschirm. Die vollständige Anleitung steht unter [Erste Schritte](https://github.com/nk-batman21/afar/blob/main/docs/de/getting-started.md).",
  },
  guides: {
    title: "Mehr über Afar",
    items: {
      phone: "Claude Code vom Handy aus steuern",
      server: "Claude Code auf einem Server vom Handy aus steuern",
      accounts: "Mehrere Claude-Code-Konten auf einem Computer nutzen",
      "api-key": "Claude Code mit API-Schlüssel vom Handy aus steuern",
      "remote-control": "Afar und Claude Code Remote Control im Vergleich",
      chrome: "Afar und Claude in Chrome im Vergleich",
    },
  },
  faq: {
    title: "Häufige Fragen",
    more: "Weitere Antworten stehen in der [Dokumentation](https://github.com/nk-batman21/afar/blob/main/docs/de/faq.md). Wenn etwas nicht funktioniert, gib `/afar doctor` ein: Der Befehl prüft die Einrichtung und sagt dir, was zu beheben ist.",
  },
  footer: {
    license: "Afar ist kostenlos und Open Source unter der MIT-Lizenz.",
    independent: "Ein unabhängiges Projekt, von Anthropic weder entwickelt noch unterstützt.",
    label: "Weitere Links",
    links: [
      { label: "Dokumentation", href: "https://github.com/nk-batman21/afar/blob/main/docs/de/README.md" },
      { label: "Datenschutz und Sicherheit", href: "https://github.com/nk-batman21/afar/blob/main/docs/de/privacy-security.md" },
      { label: "Problem melden", href: "https://github.com/nk-batman21/afar/issues" },
      { label: "GitHub", href: "https://github.com/nk-batman21/afar" },
    ],
  },
};
