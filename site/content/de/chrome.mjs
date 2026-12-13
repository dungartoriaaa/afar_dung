// Every statement about Claude in Chrome links to the page of Claude Code's docs
// it comes from. Read them again before changing a row, then change `updated`
// and the date in the text.
const DOCS = "https://code.claude.com/docs/en/chrome";
const GUIDE = "https://github.com/nk-batman21/afar/blob/main/docs/de";

export default {
  path: "/de/alternative-zu-claude-in-chrome/",
  updated: "2026-12-14",
  title: "Alternative zu Claude in Chrome für Claude Code | Afar",
  description: "Claude Code nutzt dein eigenes Chrome-Profil, ohne Konto in der Erweiterung. Afar und Claude in Chrome im Vergleich: Anmeldung, Einrichtung, Browser, Rechte.",
  sections: [
    {
      type: "hero",
      title: "Eine Alternative zu Claude in Chrome für Claude Code",
      lead: "Claude Code arbeitet in dem Chrome-Profil, das du nennst und in dem du bei deinen Websites schon angemeldet bist. Die Erweiterung hat kein Konto.",
      visual: { kind: "wide", name: "chromeAtWork" },
    },
    {
      type: "compare",
      title: "Punkt für Punkt",
      body: "Was hier über Claude in Chrome steht, stammt aus der Dokumentation von Claude Code, gelesen am 14. Dezember 2026, mit Link zur Quelle. Produkte ändern sich. Im Zweifel gilt die verlinkte Seite.",
      head: ["Frage", "Afar", "Claude in Chrome"],
      rows: [
        ["Was brauche ich?", "Claude Code 2.1.328 oder neuer, im Terminal oder in Claude Desktop, mit der Anmeldung, die es schon nutzt.", `Ein Abo direkt bei Anthropic und ein \`/login\`. Mit einem API-Schlüssel [lässt Claude Code es ausgeschaltet](${DOCS}#prerequisites).`],
        ["Gibt es ein Konto in der Erweiterung?", "Nein.", `Ja, dasselbe claude.ai-Konto und dieselbe [Organisation](${DOCS}#extension-signed-in-to-a-different-organization) wie in Claude Code.`],
        ["Wie erreicht Claude den Browser?", "Nur auf demselben Computer: Die Erweiterung spricht dort mit dem Hilfsprogramm von Afar.", `Claude Code muss [\`bridge.claudeusercontent.com\`](${DOCS}#common-error-messages) erreichen können.`],
        ["Wie bekomme ich die Erweiterung?", "Du lädst sie einmal pro Profil von Hand, im Entwicklermodus von Chrome. Danach hält Afar sie aktuell.", `Aus dem Chrome Web Store, mit [einer geführten Einrichtung](${DOCS}#install-the-extension-when-claude-asks).`],
        ["Welche Browser funktionieren?", "Getestet in Google Chrome. Das Hilfsprogramm registriert sich auch für Edge und Brave, dort ist Afar noch nicht getestet.", `Chrome und Edge. Es [verbindet sich auch](${DOCS}#prerequisites) in Brave, Arc, Vivaldi und Opera.`],
        ["Was ist mit mehreren Profilen?", "Nenne eines („Nutze mein Profil Work“), und es wird zum Standard. Eine Sitzung kann Tabs in jedem verbundenen Profil nutzen.", `Ist mehr als ein Browser verbunden, [wählst du, welcher](${DOCS}#get-started-in-the-cli). Mit \`/chrome\` wechselst du.`],
        ["Nutzt es meine bestehenden Anmeldungen?", "Ja, so wie sie in diesem Profil sind.", `Ja, es [teilt den Anmeldestatus des Browsers](${DOCS}).`],
        ["Wo landen Claudes Tabs?", "In einer Tabgruppe pro Sitzung. Du kannst auch einen Tab übergeben, den du schon offen hast.", `In [einer Tabgruppe](${DOCS}), die zur Sitzung gehört.`],
        ["Fragt es vorher?", "Standardmäßig entscheidet Claude. Der vorsichtige Modus, pro Profil einstellbar, fragt vor einer neuen Website und vor einem Klick, der etwas sendet, löscht oder bezahlt.", `Du erlaubst eine Website, [wenn Claude Code fragt](${DOCS}#manage-site-permissions), auf Wunsch gleich für die ganze Sitzung.`],
        ["Wer gibt Passwörter ein?", "Du. Claude ist angewiesen, Passwörter, Einmalcodes und Kartennummern dir zu überlassen. Im vorsichtigen Modus blockiert Afar diese Felder zusätzlich selbst.", `Du. Claude [hält an](${DOCS}), wenn eine Anmeldeseite oder ein CAPTCHA kommt, und bittet dich, das zu übernehmen.`],
        ["Was gibt es sonst noch?", "Jeder Schritt und jeder Screenshot erscheint auch auf deinem gekoppelten Handy.", `[GIF-Aufnahmen](${DOCS}#record-a-demo-gif) sowie [Kurzbefehle und geplante Aufgaben](${DOCS}#extension-signed-in-to-a-different-organization), die in der Erweiterung gespeichert sind.`],
      ],
    },
    {
      type: "verdict",
      title: "Was zu dir passt",
      sides: [
        {
          title: "Nimm Claude in Chrome, wenn",
          items: [
            `du ein Claude-Abo hast und aus dem [Chrome Web Store](${DOCS}#prerequisites) installieren willst`,
            `du [bei jeder neuen Website gefragt werden](${DOCS}#manage-site-permissions) willst, ohne etwas einzuschalten`,
            `du [Arc, Vivaldi oder Opera](${DOCS}#prerequisites) nutzt`,
            `du [GIF-Aufnahmen](${DOCS}#record-a-demo-gif) oder die geplanten Aufgaben der Erweiterung brauchst`,
          ],
        },
        {
          title: "Nimm Afar, wenn",
          items: [
            `Claude Code bei dir mit einem API-Schlüssel läuft, was Claude in Chrome [nicht unterstützt](${DOCS}#prerequisites)`,
            "du im Browser keine weitere Anmeldung willst",
            "du berufliche und private Chrome-Profile trennst und selbst sagen willst, welches Claude nutzt",
            "du die Schritte im Browser vom Handy aus verfolgen willst",
          ],
        },
      ],
    },
    {
      type: "prose",
      id: "connect",
      title: "Ein Chrome-Profil verbinden",
      body: "Installiere zuerst Afar ([zwei Befehle](#install)). Dann einmal pro Profil:",
      steps: [
        "Bitte Claude: „Verbinde mein Chrome“, oder gib `/afar chrome connect` ein. Afar lädt sein Hilfsprogramm herunter, vergleicht es mit einem fest hinterlegten SHA-256-Wert und nennt dir den Ordner mit der Erweiterung.",
        "Öffne in dem Profil, das Claude nutzen soll, `chrome://extensions` und aktiviere den **Entwicklermodus**.",
        "Klicke auf **Entpackte Erweiterung laden** und wähle diesen Ordner.",
        "Gib Claude einen Auftrag: „Öffne example.com und lies mir den Seitentitel vor“ oder „Warum ist mein Tab auf localhost:3000 leer?“",
      ],
      after: `Konsole, Netzwerk und Seitenskripte brauchen „Voller DevTools-Zugriff“, einen Schalter im Popup der Erweiterung, den du ausschalten kannst. Alles Weitere steht in der [Chrome-Anleitung](${GUIDE}/chrome.md).`,
    },
    {
      type: "feature",
      title: "Du siehst, was Claude tut, und kannst es stoppen",
      body: "Das Popup der Erweiterung zeigt Claudes Tabgruppe für jede Sitzung und hat eine Schaltfläche, die Claude in diesem Browser stoppt. In einem Tab, den du selbst geöffnet hast, wählst du eine Sitzung und übergibst ihn mit einem Klick.",
      list: [
        "Claude schließt deine eigenen Tabs nur auf deinen Wunsch und verschiebt sie nie.",
        "Tippst du in einem Tab, den Claude gerade nutzt, wartet Claude, bis du den Tab zurückgibst.",
        "Sperrregeln in den Einstellungen von Claude Code gelten auch für die Browser-Tools von Afar.",
      ],
      pictures: ["popup", "handOver"],
    },
    { type: "install" },
    {
      type: "faq",
      items: [
        { docs: "Gibt es eine Alternative zu Claude in Chrome ohne zusätzlichen Login?" },
        { docs: "Wie kann Claude Code mein Chrome-Profil mit den bestehenden Logins nutzen?" },
        { docs: "Wie lege ich fest, welches Chrome-Profil Claude verwendet?" },
        { docs: "Können mehrere Claude-Sitzungen gleichzeitig Chrome nutzen, ohne dass ihre Tabs durcheinandergeraten?" },
        { docs: "Funktioniert Afar auch in Microsoft Edge oder Brave?" },
        { q: "Wie verhindere ich riskante Aktionen von Claude in meinem Browser?", a: "Claude ist angewiesen, Passwörter, Einmalcodes und Kartennummern dir zu überlassen. Aktiviere **Vorsichtiger Modus** für das Profil. Dann blockiert Afar diese Felder zusätzlich selbst und fragt nach, bevor Claude eine neue Website öffnet oder auf eine Schaltfläche zum Bezahlen, Senden oder Löschen klickt. Im Popup der Erweiterung kannst du Claude in diesem Browser sofort stoppen." },
      ],
    },
    { type: "guides" },
  ],
};
