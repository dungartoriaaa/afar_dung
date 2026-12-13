// Every statement about Remote Control links to the page of Claude Code's docs
// it comes from. Read them again before changing a row, then change `updated`
// and the date in the text.
const DOCS = "https://code.claude.com/docs/en";
const RC = `${DOCS}/remote-control`;

export default {
  path: "/de/alternative-zu-claude-code-remote-control/",
  updated: "2026-12-14",
  title: "Alternative zu Claude Code Remote Control | Afar",
  description: "Afar und Claude Code Remote Control im Vergleich: Anmeldung, Zugriff auf Sitzungen, was der Server lesen kann, Berechtigungsmodi und Einrichtung, mit Quellen.",
  sections: [
    {
      type: "hero",
      title: "Eine Alternative zu Claude Code Remote Control",
      lead: "Afar bringt Claude Code auf dein Handy, ohne dass du dich dort bei Claude anmeldest. Das Relay dazwischen kann deine Nachrichten nicht lesen.",
      visual: { kind: "pair", phones: ["home", "approve"] },
    },
    {
      type: "verdict",
      title: "Was zu dir passt",
      sides: [
        {
          title: "Nimm Remote Control, wenn",
          items: [
            `du ein Claude-Abo hast und nichts einrichten willst: Dafür reicht [ein Befehl](${RC}#start-a-remote-control-session) in Claude Code`,
            `du die App von Anthropic selbst möchtest, aus dem [App Store oder von Google Play](${DOCS}/mobile#get-the-app)`,
            `du in der [Erweiterung für VS Code](${RC}#start-a-remote-control-session) arbeitest`,
            `du eine Terminalsitzung [vom Handy aus](${DOCS}/mobile#limitations) auf Accept edits oder Auto umstellen willst`,
          ],
        },
        {
          title: "Nimm Afar, wenn",
          items: [
            `Claude Code bei dir mit einem API-Schlüssel läuft, was Remote Control [nicht unterstützt](${RC}#requirements)`,
            "du dich auf dem Handy lieber nicht bei Claude anmeldest",
            "du einen eigenen Server dazwischen willst, der nicht lesen kann, was er überträgt",
            "du Claude auch in deinem eigenen Chrome nutzen willst, ohne Konto in der Erweiterung",
          ],
        },
      ],
    },
    {
      type: "path",
      title: "Der größte Unterschied liegt in der Mitte",
      body: "Bei beiden bleiben Claude Code und deine Dateien auf deinem Computer, und beide schicken Nachrichten über einen Server. Der Unterschied ist, was auf diesem Server liegt.",
      phone: { title: "Dein Handy", body: "Mit jedem Computer per QR-Code und sechs Ziffern gekoppelt. Bei Claude ist es nicht angemeldet." },
      relay: { title: "Das Relay von Afar", body: "Leitet verschlüsselte Nachrichten weiter. Für ein Handy, das offline ist, bewahrt es sie verschlüsselt auf: die meisten bis zu einem Tag, eine offene Entscheidung bis zu einer Woche." },
      computer: { title: "Dein Computer", body: "Hier bleibt die Unterhaltung. Ältere Nachrichten werden beim Hochscrollen von dort geladen." },
      after: `Wenn du für mehr Privatsphäre zu Afar wechselst, schalte auch Remote Control aus, denn solange es verbunden ist, wird sein Transkript gespeichert. Die Einstellung heißt [\`disableRemoteControl\`](${RC}#connection-and-security).`,
    },
    {
      type: "compare",
      title: "Punkt für Punkt",
      body: "Was hier über Remote Control steht, stammt aus der Dokumentation von Claude Code, gelesen am 14. Dezember 2026, mit Link zur Quelle. Produkte ändern sich. Im Zweifel gilt die verlinkte Seite.",
      head: ["Frage", "Afar", "Remote Control"],
      rows: [
        ["Was brauche ich?", "Claude Code 2.1.287 oder neuer, mit der Anmeldung, die es schon nutzt. Afar rührt diese Anmeldung nie an.", `Ein Abo (Pro, Max, Ultra, Team oder Enterprise) und eine Anmeldung bei claude.ai. Nicht verfügbar mit einem API-Schlüssel, einem LLM-Gateway oder einem Anbieter wie Amazon Bedrock. [Voraussetzungen](${RC}#requirements)`],
        ["Was passiert auf dem Handy?", "Keine Anmeldung. Du scannst einen QR-Code und gibst dann sechs Ziffern am Computer ein. Afar läuft im Browser des Handys.", `Du öffnest die Claude-App oder claude.ai/code, [angemeldet](${DOCS}/mobile#get-the-app) mit demselben Konto und derselben Organisation wie Claude Code.`],
        ["Wer kann eine Sitzung öffnen?", "Nur die Handys und Browser, die du mit diesem Computer gekoppelt hast.", `Geräte, die mit deinem Konto angemeldet sind. [Trusted Devices](${RC}#trusted-devices), standardmäßig aus, beschränkt das auf Geräte, die du registriert hast.`],
        ["Was kann der Server lesen?", "Nichts von dem, was du schreibst oder siehst: Nachrichten sind Ende-zu-Ende-verschlüsselt. Das Relay sieht IP-Adressen, Zeitpunkte, Größen und welches Handy mit welchem Computer kommuniziert.", `Der Datenverkehr läuft per TLS über die API von Anthropic. Solange die Verbindung besteht, wird das Transkript [auf Servern von Anthropic gespeichert](${RC}#connection-and-security).`],
        ["Wem gehört der Server?", "Dir: dein Computer über Tailscale Funnel, dein Cloudflare-Konto oder dein eigener Server. Für einen kurzen Test gibt es ein gemeinsames Relay.", `Anthropic. Du musst [nichts selbst betreiben](${RC}#connection-and-security).`],
        ["Werden Ports geöffnet?", "Nein. Der Computer baut nur ausgehende Verbindungen auf.", `Nein. Der Computer baut [nur ausgehende Verbindungen](${RC}#connection-and-security) auf.`],
        ["Wo laufen die Sitzungen?", "Im Terminal oder in Claude Desktop, auf deinem Computer oder per SSH auf einem Server.", `Im Terminal, in Claude Desktop oder in [VS Code](${RC}#start-a-remote-control-session).`],
        ["Welche Modi kann ich vom Handy aus wählen?", "„Planen“ für eine Terminalsitzung. In Claude Desktop jeder Modus, den Desktop anbietet. Einen Modus mit weniger Rückfragen bestätigst du am Computer.", `Manual, Accept edits, Plan und Auto, aber [nicht Bypass permissions](${DOCS}/mobile#limitations).`],
        ["Was, wenn ich alle Fenster schließe?", "`/afar keep-on` hält den Computer auch ohne offenes Claude-Code-Fenster erreichbar.", `Die Sitzung [geht offline](${RC}#limitations), wenn ihr \`claude\`-Prozess endet, bis du sie zurückholst.`],
        ["Wie werde ich benachrichtigt?", "Das Handy meldet sich, wenn Claude dich braucht oder fertig ist. Auf dem iPhone brauchst du die App vom Home-Bildschirm und iOS 16.4 oder neuer.", `Per Push-Benachrichtigung der Claude-App, mit [zwei Schaltern](${RC}#mobile-push-notifications) in \`/config\`.`],
        ["Wer steckt dahinter?", "Ein unabhängiges Open-Source-Projekt, erstmals veröffentlicht im Dezember 2026.", `Anthropic. Es ist [eine Funktion von Claude Code](${RC}).`],
      ],
    },
    {
      type: "install",
      title: "Neben Remote Control ausprobieren",
      lead: "Afar ersetzt nichts in Claude Code, und du kannst beides nebeneinander nutzen. Du brauchst Claude Code 2.1.287 oder neuer.",
    },
    {
      type: "faq",
      items: [
        { docs: "Gibt es eine Alternative zu Claude Code Remote Control?" },
        { docs: "Brauche ich für Afar ein bestimmtes Claude-Abo? Funktioniert es auch mit einem API-Schlüssel?" },
        { docs: "Wie bestätige ich Berechtigungsanfragen von Claude Code auf dem Handy?" },
        { docs: "Was passiert mit meiner Sitzung in Claude Code, wenn mein Handy die Verbindung verliert?" },
        { docs: "Bekommt mein Handy meinen Code zu sehen?" },
        { docs: "Was wird getestet und wo?" },
      ],
    },
    { type: "guides" },
  ],
};
