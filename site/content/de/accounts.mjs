const DOCS = "https://code.claude.com/docs/en";

export default {
  path: "/de/mehrere-claude-code-konten/",
  updated: "2026-12-14",
  title: "Mehrere Konten auf einem Rechner nutzen | Afar for Claude Code",
  description: "Berufliches und privates Claude-Code-Konto auf einem Computer, jedes mit eigenem Ordner und Login. Du wählst pro Sitzung, am Computer oder auf dem Handy.",
  sections: [
    {
      type: "hero",
      title: "Mehrere Claude-Code-Konten auf einem Computer",
      lead: "Halte Berufliches und Privates getrennt. Jedes Konto hat seinen eigenen Ordner und seine eigene Anmeldung, und du wählst für jede Sitzung eines aus.",
      visual: { kind: "wide", name: "accountsDashboard" },
    },
    {
      type: "facts",
      title: "Was du damit machen kannst",
      items: [
        { title: "Ein Konto hinzufügen", body: "Gib `/afar account add Personal` ein. Afar legt einen Profilordner an und öffnet ein Terminal mit diesem Profil. Dort meldest du dich mit `/login` an." },
        { title: "Ein Projekt damit öffnen", body: "`/afar account Personal` setzt ein übertragbares Gespräch in einem neuen Terminal unter diesem Konto fort. Erst dann endet die alte Sitzung. Melde dich bei Bedarf im neuen Terminal mit `/login` an." },
        { title: "Einfach darum bitten", body: "Sag Claude: „Öffne dieses Projekt mit meinem privaten Konto.“ Du musst dir keinen Befehl merken." },
        { title: "Alle Konten an einem Ort sehen", body: "`/afar dashboard` öffnet auf diesem Computer eine Seite mit allen Konten und ihren laufenden Sitzungen. Dort steht auch, welches Konto neue Sitzungen vom Handy nutzen." },
      ],
    },
    {
      type: "feature",
      title: "Das Konto auf dem Handy wählen",
      body: [
        "Wenn du eine Sitzung vom Handy aus startest, wählst du Claude Desktop oder ein Terminal unter einem deiner Konten. Die Sitzungsliste zeigt, auf welchem Konto jede Sitzung läuft.",
        "Konten hinzufügen und dich anmelden kannst du nur am Computer.",
      ],
      pictures: ["accountStart", "home"],
    },
    {
      type: "prose",
      title: "Wie die Konten getrennt bleiben",
      list: [
        "Jedes Konto hat einen eigenen Profilordner, zum Beispiel `~/.claude-profiles/personal`, mit eigener Anmeldung, eigenen Einstellungen und eigenen Unterhaltungen.",
        "Du meldest dich mit `/login` direkt in Claude Code an. Afar liest, kopiert oder versendet diese Zugangsdaten nie.",
        "Damit du die Konten unterscheiden kannst, zeigt Afar zu jedem die E-Mail-Adresse und die Organisation, die Claude Code dafür gespeichert hat.",
        "Wenn du ein Konto aus Afar entfernst, bleiben sein Ordner und seine Anmeldung erhalten.",
      ],
      after: "Gedacht ist das für deine eigenen Konten, etwa eines von deinem Arbeitgeber und eines, das du selbst bezahlst. Jedes behält sein eigenes Abo, seine eigenen Limits und seine eigenen Nutzungsbedingungen.",
    },
    {
      type: "feature",
      title: "Eine Unterhaltung auf dem anderen Konto fortsetzen",
      body: [
        "Mit dem falschen Konto angefangen? `/afar sessions` listet die Unterhaltungen deiner anderen Konten auf, und du holst eine davon hierher. Auf dem Handy öffnest du die Sitzungsoptionen und wählst **Auf anderem Konto fortsetzen**.",
      ],
      list: [
        "**Kopieren** lässt das Original, wo es ist.",
        "**Verschieben** entfernt das Original, sobald die Kopie geprüft ist, und behält ein Backup. Eine Sitzung, die noch läuft, lässt sich nur kopieren.",
        "Bevor eine Unterhaltung das Konto einer Organisation verlässt, fragt Afar dich.",
      ],
      pictures: ["accountPick", "accountCopy"],
    },
    {
      type: "prose",
      title: "Was Claude Code von sich aus kann",
      body: [
        `Claude Code kann Konten schon selbst getrennt halten: Setz \`CLAUDE_CONFIG_DIR\` beim Start auf einen anderen Ordner, dann hat dieser Ordner seine eigene Anmeldung ([Dokumentation von Claude Code](${DOCS}/authentication#log-in-with-multiple-accounts)). Wenn dir ein Alias in deiner Shell reicht, brauchst du Afar dafür nicht.`,
        "Afar baut auf denselben Ordnern auf. Dazu kommen die Liste der Konten, der Wechsel innerhalb eines Projekts, die Auswahl auf dem Handy und das Übertragen einer Unterhaltung von einem Konto auf ein anderes.",
      ],
    },
    {
      type: "install",
      lead: "Führe sie in einer Shell aus, in der `claude` funktioniert. Du brauchst Claude Code 2.1.287 oder neuer. Sobald Afar installiert ist, gib `/afar account` ein, um deine Konten zu sehen.",
    },
    {
      type: "faq",
      items: [
        { docs: "Wie nutze ich mehrere Konten für Claude Code auf einem Computer und wechsle zwischen ihnen?" },
        { docs: "Wie übertrage ich eine Unterhaltung auf ein anderes Konto für Claude Code?" },
        { q: "Muss ich mein Handy für jedes Konto einzeln koppeln?", a: "Nein. Konten, die du über Afar öffnest, gehören zum selben Computer. Deshalb reicht eine Kopplung für alle, und ihre Sitzungen stehen in einer gemeinsamen Liste. Ein Profil, das du selbst mit `CLAUDE_CONFIG_DIR` startest und in dem Afar installiert ist, zählt als eigener Computer und wird separat gekoppelt." },
        { q: "Kann ich vom Handy aus ein Konto hinzufügen?", a: "Nein. Die Anmeldung läuft in Claude Code selbst, mit `/login` am Computer. Danach kannst du das Konto für neue Sitzungen auf dem Handy wählen." },
        { docs: "Brauche ich für Afar ein bestimmtes Claude-Abo? Funktioniert es auch mit einem API-Schlüssel?" },
      ],
    },
    { type: "guides" },
  ],
};
