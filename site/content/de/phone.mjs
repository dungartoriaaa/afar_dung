const GUIDE = "https://github.com/nk-batman21/afar/blob/main/docs/de";

export default {
  path: "/de/claude-code-vom-handy-steuern/",
  updated: "2026-12-14",
  title: "Claude Code vom Handy aus steuern | Afar",
  description: "Claude Code live verfolgen, Befehle freigeben, Fragen beantworten und Prompts senden. Ohne Anmeldung auf dem Handy, ohne VPN, Ende-zu-Ende-verschlüsselt.",
  sections: [
    {
      type: "hero",
      title: "Claude Code vom Handy aus steuern",
      lead: "Starte am Schreibtisch eine Aufgabe, geh los und antworte Claude vom Handy aus, während die Sitzung auf deinem Computer weiterläuft.",
      visual: { kind: "pair", phones: ["approve", "thread"] },
    },
    {
      type: "install",
      title: "Einmal einrichten",
      lead: "Afar ist ein Plugin für Claude Code. Es läuft in den Sitzungen, die du ohnehin startest, im Terminal, in Claude Desktop oder auf einem Server. Du brauchst Claude Code 2.1.287 oder neuer.",
    },
    {
      type: "facts",
      title: "Was du vom Handy aus machen kannst",
      items: [
        { title: "Zusehen", body: "Laufende Sitzungen auf jedem gekoppelten Computer, Antworten, während Claude sie schreibt, Tool-Schritte, Diffs, Checklisten, Hintergrundagenten und geänderte Dateien." },
        { title: "Entscheiden", body: "Einen Befehl zulassen oder ablehnen, Claudes Fragen beantworten, einen Plan freigeben. Die erste Antwort zählt, egal ob vom Handy oder vom Computer." },
        { title: "Prompts senden", body: "Nachrichten, Fotos, Dateien bis 25 MB und Slash-Befehle. Die Stopptaste beendet den Durchgang wie Esc im Terminal. Du kannst eine Nachricht auch sprechen: Dein eigener Computer macht daraus Text, ohne Sprachdienst." },
        { title: "Starten", body: "Neue Sitzungen in jedem Projekt, im Terminal oder in Claude Desktop. Ruhende Sitzungen in Claude Desktop wachen auf, wenn du ihnen schreibst." },
        { title: "Anpassen", body: "Modell und Aufwand ändern, zu „Planen“ wechseln, die Kontextnutzung sehen und zu jedem Limit deines Abos den Tag, an dem es zurückgesetzt wird." },
        { title: "Bescheid bekommen", body: "Eine Benachrichtigung, wenn Claude dich braucht oder fertig ist. Solange du am Computer arbeitest, bleibt das Handy still." },
      ],
    },
    {
      type: "feature",
      title: "Freigeben, ohne zurückzulaufen",
      body: [
        "Wenn Claude Code um Erlaubnis fragt, zeigt das Handy dieselbe Anfrage mit den Optionen von Claude Code, einschließlich „don't ask again“, wenn Claude Code eine Regel vorschlägt.",
        "Eine Option, die eine dauerhafte Regel speichert, musst du kurz gedrückt halten. So kann ein versehentliches Antippen keine Regel anlegen. Ein Fehler, eine Zeitüberschreitung oder eine abgebrochene Verbindung gibt nie etwas frei: Die Anfrage bleibt am Computer offen.",
      ],
      pictures: ["home", "approve"],
    },
    {
      type: "prose",
      title: "Wenn du den Computer verlässt",
      list: [
        "**Alle Fenster sind geschlossen.** Gib `/afar keep-on` ein, dann bleibt der Computer auch ohne offenes Claude-Code-Fenster erreichbar. `/afar keep-off` macht das rückgängig.",
        "**Der Computer schläft.** Claude Code pausiert mit ihm. Was du in der Zwischenzeit sendest, wartet verschlüsselt und kommt an, sobald er aufwacht. Halte den Computer für lange Läufe wach.",
        "**Das Handy verliert die Verbindung.** Es verbindet sich von selbst neu und lädt nach, was fehlt. Die meisten Nachrichten warten bis zu einem Tag, eine Entscheidung bis zu einer Woche.",
        "**Das Handy ist weg.** Entferne es am Computer im `/afar`-Bereich. Ist die App-Sperre an, verlangt Afar nach 5 Minuten Abwesenheit Face ID, Fingerabdruck oder Gerätecode.",
      ],
    },
    {
      type: "prose",
      title: "Was am Computer bleibt",
      body: "Afar nutzt nur, was Claude Code und Claude Desktop einem Plugin erlauben. Für manches brauchst du deshalb die Tastatur:",
      list: [
        "Eine laufende Terminalsitzung kannst du vom Handy aus nur auf „Planen“ umstellen. Eine Sitzung in Claude Desktop nimmt jeden Modus an, den Desktop anbietet (Claude Code 2.1.335 oder neuer). Einen Modus mit weniger Rückfragen musst du zusätzlich am Computer freigeben.",
        "Einstellungen, Plugins und MCP-Server änderst du nur am Computer. Auch `/login` läuft nur dort.",
        "Befehle, die im Terminal eine Ansicht öffnen, etwa `/usage` und `/stats`, stehen am Handy nicht zur Wahl. Das Handy hat eine eigene Nutzungsansicht.",
      ],
      after: `Alle Ansichten und alle Grenzen stehen in der [Anleitung zur Handy-App](${GUIDE}/phone-app.md).`,
    },
    {
      type: "faq",
      items: [
        { docs: "Wie bekomme ich eine Benachrichtigung, wenn Claude Code auf mich wartet oder fertig ist?" },
        { docs: "Kann ich Sitzungen von Claude Code in Claude Desktop vom Handy aus steuern?" },
        { docs: "Brauche ich für Afar ein bestimmtes Claude-Abo? Funktioniert es auch mit einem API-Schlüssel?" },
        { docs: "Kann ich am Handy eine Sitzung starten, Fotos senden oder Slash-Befehle verwenden?" },
        { docs: "Wie stoppe ich Claude vom Handy aus, wenn die Sitzung hängt?" },
        { docs: "Brauche ich ein VPN, offene Ports oder einen eigenen Server?" },
      ],
    },
    { type: "guides" },
  ],
};
