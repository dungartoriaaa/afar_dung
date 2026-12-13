// Every statement about Remote Control and Claude in Chrome links to the page
// of Claude Code's docs it comes from. Read them again before changing one,
// then change `updated` and the dates in the text.
const DOCS = "https://code.claude.com/docs/en";
const ISSUES = "https://github.com/nk-batman21/afar/issues";

export default {
  path: "/de/claude-code-fernsteuern-mit-api-schluessel/",
  updated: "2026-12-14",
  title: "Claude Code mit API-Schlüssel fernsteuern | Afar",
  description: "Claude Code mit API-Schlüssel oder eigener ANTHROPIC_BASE_URL vom Handy aus verfolgen. Was eine Anmeldung bei claude.ai braucht, was nicht, was getestet ist.",
  sections: [
    {
      type: "hero",
      title: "Claude Code mit API-Schlüssel vom Handy aus steuern",
      lead: "Afar läuft in Claude Code und rührt dessen Anmeldung nicht an. Deshalb funktioniert es auch mit einem API-Schlüssel oder einer eigenen Basis-URL.",
      visual: { kind: "shell", command: "export ANTHROPIC_API_KEY=...\nclaude\n/afar", phone: "approve" },
    },
    {
      type: "prose",
      title: "Was eine Anmeldung bei claude.ai braucht",
      body: "Claude Code hat eine eigene Fernsteuerung und eine eigene Verbindung zu Chrome. Beide laufen über ein claude.ai-Konto, deshalb lassen sie sich nicht in jeder Umgebung nutzen.",
      list: [
        `**Remote Control** braucht ein Abo (Pro, Max, Ultra, Team oder Enterprise). API-Schlüssel werden nicht unterstützt. Es ist auch nicht verfügbar mit Amazon Bedrock, der Agent Platform von Google Cloud oder Microsoft Foundry, und auch nicht, wenn \`ANTHROPIC_BASE_URL\` auf einen anderen Host zeigt, etwa auf ein LLM-Gateway ([Voraussetzungen](${DOCS}/remote-control#requirements)).`,
        `**Claude in Chrome** braucht ein kostenpflichtiges Claude-Abo und eine Anmeldung mit \`/login\`. Mit einem API-Schlüssel bleibt es ausgeschaltet, und über die genannten Cloud-Anbieter ist es nicht verfügbar ([Voraussetzungen](${DOCS}/chrome#prerequisites)).`,
      ],
      after: "Wenn du ein Claude-Abo hast, reichen dir die beiden vielleicht schon. Wann das so ist, steht in den Vergleichen mit [Remote Control](page:remote-control) und [Claude in Chrome](page:chrome).",
    },
    {
      type: "facts",
      title: "Was Afar stattdessen braucht",
      items: [
        { title: "Claude Code, egal wie angemeldet", body: `Afar ist ein Plugin, das in Claude Code läuft, und solche Plugins [laufen, egal welcher Anbieter das Modell bereitstellt](${DOCS}/plugins/mods/overview#where-mods-run). Ein Prompt vom Handy läuft so, als hättest du ihn am Computer eingegeben.` },
        { title: "Ein Relay, das dein Handy erreicht", body: "Dein eigener Computer über Tailscale Funnel, dein eigenes Cloudflare-Konto oder dein eigener Server. Das Relay überträgt verschlüsselte Nachrichten und kann sie nicht lesen." },
        { title: "Keinen Zugriff auf deinen Schlüssel", body: "Afar liest API-Schlüssel nie, sendet sie nie und leitet sie nie weiter. Es ruft auch selbst nie ein Modell auf." },
      ],
    },
    {
      type: "prose",
      title: "Was getestet ist",
      list: [
        "**Eigene Basis-URL:** ausprobiert am 14. Dezember 2026 mit Claude Code 2.1.346 unter Linux. `ANTHROPIC_BASE_URL` und `ANTHROPIC_AUTH_TOKEN` zeigten auf einen Testserver, der den Anbieter ersetzte, mit einem Modellnamen, der nicht von Claude stammt. Afar ließ sich installieren, das Handy ließ sich koppeln, ein Prompt vom Handy wurde beantwortet, und ein Befehl, der auf Freigabe wartete, erschien auf dem Handy.",
        `**Amazon Bedrock, die Agent Platform von Google Cloud und Microsoft Foundry:** noch nicht getestet. Afar spricht nie mit dem Anbieter des Modells, daher sollte es genauso funktionieren. Falls nicht, [eröffne bitte ein Issue](${ISSUES}).`,
        "**Chrome:** Auch die Verbindung von Afar zu deinem Chrome kommt ohne Konto aus. Sie braucht Claude Code 2.1.328 oder neuer und die Erweiterung Afar Browser Link ([so funktioniert sie](page:chrome)).",
      ],
    },
    {
      type: "install",
      lead: "Führe sie in einer Shell aus, in der `claude` funktioniert, mit denselben Umgebungsvariablen wie bisher. Du brauchst Claude Code 2.1.287 oder neuer.",
    },
    {
      type: "feature",
      title: "Danach nutzt du es vom Handy aus",
      body: [
        "Verfolge jede Sitzung live, gib Befehle mit den Optionen von Claude Code frei oder lehne sie ab, beantworte Claudes Fragen, sende den nächsten Prompt oder stoppe Claude.",
        "Alles, was das Handy kann, steht unter [Claude Code vom Handy aus steuern](page:phone).",
      ],
      pictures: ["home", "thread"],
    },
    {
      type: "faq",
      items: [
        { docs: "Brauche ich für Afar ein bestimmtes Claude-Abo? Funktioniert es auch mit einem API-Schlüssel?" },
        { docs: "Gibt es eine Alternative zu Claude Code Remote Control?" },
        { q: "Sieht mein Gateway etwas von Afar?", a: "Nur die Anfragen, die Claude Code selbst stellt. Was zwischen Handy und Computer hin und her geht, läuft Ende-zu-Ende-verschlüsselt über das Relay, das du auswählst, und nie über den Anbieter des Modells." },
        { docs: "Brauche ich ein VPN, offene Ports oder einen eigenen Server?" },
        { docs: "Gibt es eine Alternative zu Claude in Chrome ohne zusätzlichen Login?" },
      ],
    },
    { type: "guides" },
  ],
};
