export default {
  path: "/de/",
  updated: "2026-12-14",
  title: "Afar: Claude Code auf dem Handy und in deinem eigenen Chrome",
  description: "Kostenloses Open-Source-Plugin für Claude Code: Sitzungen am Handy verfolgen, Befehle freigeben, Prompts senden. Claude nutzt dein Chrome mit deinen Logins.",
  sections: [
    {
      type: "hero",
      title: "Claude Code auf deinem Handy. Claude in deinem Chrome.",
      lead: "Ein kostenloses Plugin für Claude Code. Gib Befehle frei und sende Prompts von überall, ohne Anmeldung auf dem Handy.",
      visual: { kind: "desk", desktop: "desktop", phone: "approve" },
    },
    { type: "install" },
    {
      type: "gallery",
      title: "Was du auf dem Handy siehst",
      items: [
        { picture: "home", title: "Alle Sitzungen", body: "Zuerst kommt, was dich braucht, dann die letzten Sitzungen und die Projekte." },
        { picture: "approve", title: "Befehle, die auf dein Ja warten", body: "Dieselben Optionen, die Claude Code am Computer anbietet. Die erste Antwort zählt." },
        { picture: "thread", title: "Claude bei der Arbeit", body: "Antworten erscheinen, während Claude sie schreibt. Änderungen siehst du als Diff." },
        { picture: "chromeSteps", title: "Schritte im Browser", body: "Das Profil, das Claude gewählt hat, jede Seite, jeder Klick und die Screenshots." },
      ],
      more: "Alles im Detail, auch was am Computer bleibt: [Claude Code vom Handy aus steuern](page:phone).",
    },
    {
      type: "showcase",
      title: "Claude arbeitet in dem Chrome, das du ohnehin nutzt",
      body: "Bitte Claude, eine Seite zu prüfen, einen Ablauf durchzuklicken oder ein Formular auszufüllen. Claude nutzt das Chrome-Profil, das du auswählst, mit den Websites, bei denen du schon angemeldet bist.",
      picture: "chromeAtWork",
      points: [
        { icon: "sign-in", title: "Keine neue Anmeldung", body: "Die Erweiterung hat kein eigenes Konto. Auf deinen Websites bleibst du angemeldet wie bisher." },
        { icon: "laptop", title: "Nur dieser Computer", body: "Die Erweiterung spricht nur mit Afar auf demselben Computer. Diese Verbindung läuft nicht über die Cloud." },
        { icon: "tabs", title: "Eine eigene Tabgruppe", body: "Claude verschiebt deine Tabs nie. Tippst du in einem Tab, den Claude gerade nutzt, wartet Claude, bis du ihn zurückgibst." },
        { icon: "password", title: "Passwörter gibst du ein", body: "Claude ist angewiesen, Passwörter, Einmalcodes und Kartennummern dir zu überlassen." },
      ],
      more: "Einrichtung, Grenzen und der Unterschied zur Erweiterung von Anthropic: [Afar und Claude in Chrome](page:chrome).",
    },
    {
      type: "feature",
      title: "Berufliches und privates Konto nebeneinander",
      body: [
        "Nutze mehrere Claude-Code-Konten auf einem Computer, jedes mit eigenem Ordner und eigener Anmeldung. Wähle eines aus, wenn du eine Sitzung startest, oder setze eine Unterhaltung auf dem anderen Konto fort.",
        "So funktioniert es: [mehrere Claude-Code-Konten](page:accounts).",
      ],
      pictures: ["accountStart", "accountPick"],
    },
    {
      type: "path",
      title: "Der Server in der Mitte kann deine Sitzungen nicht lesen",
      body: "Handy und Computer verbinden sich beide von sich aus mit einem Relay. Deshalb brauchst du weder offene Ports noch ein VPN. Nachrichten werden an einem Ende verschlüsselt und erst am anderen entschlüsselt.",
      phone: { title: "Dein Handy", body: "Einmal gekoppelt, per QR-Code und sechs Ziffern. Am Computer kannst du es jederzeit entfernen." },
      relay: { title: "Das Relay", body: "Sieht IP-Adressen, Zeitpunkte, Nachrichtengrößen und welches Handy mit welchem Computer kommuniziert. Prompts, Ausgaben, Dateinamen und Sitzungstitel sieht es nie." },
      computer: { title: "Dein Computer", body: "Claude Code läuft dort wie bisher. Afar liest deine Claude-Tokens und API-Schlüssel nie, sendet sie nie und leitet sie nie weiter." },
      after: "Das Relay kann dir allein gehören: auf deinem eigenen Computer über Tailscale Funnel (empfohlen), in deinem kostenlosen Cloudflare-Konto oder auf deinem eigenen Server. Das gemeinsame Relay von Afar ist experimentell und für einen kurzen Test gedacht. [Relays vergleichen](https://github.com/nk-batman21/afar/blob/main/docs/de/relays.md).",
    },
    { type: "guides", title: "Was hast du vor?" },
    {
      type: "faq",
      items: [
        { docs: "Was kostet es?" },
        { docs: "Brauche ich ein Konto?" },
        { docs: "Welche Versionen von Claude Code werden unterstützt?" },
        { docs: "Kann ich einen Computer tagelang laufen lassen und nur das Handy nutzen?" },
        { docs: "Muss ich die Afar-Befehle lernen?" },
        { docs: "Was wird getestet und wo?" },
      ],
    },
  ],
};
