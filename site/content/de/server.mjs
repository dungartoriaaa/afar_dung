const DOCS = "https://code.claude.com/docs/en";
const GUIDE = "https://github.com/nk-batman21/afar/blob/main/docs/de";

export default {
  path: "/de/claude-code-auf-einem-server/",
  updated: "2026-12-14",
  title: "Claude Code auf einem Server vom Handy aus steuern | Afar",
  description: "Claude Code per SSH auf einem Linux-Server starten und vom Handy oder Browser aus steuern. Sitzungen laufen ohne SSH weiter. Kein VPN, keine offenen Ports.",
  sections: [
    {
      type: "hero",
      title: "Claude Code auf einem Server vom Handy aus steuern",
      lead: "Starte Claude Code auf dem Server, schließ SSH und steuere die Sitzung vom Handy oder einem beliebigen Browser aus weiter.",
      visual: { kind: "shell", command: "ssh you@build-server\ntmux new -s afar\nclaude", phone: "server" },
    },
    {
      type: "prose",
      title: "Wozu das gut ist",
      body: [
        "Ein langer Lauf gehört auf einen Rechner, der an bleibt. Aber eine Berechtigungsanfrage in einem SSH-Fenster hält die Arbeit an, bis wieder jemand vor diesem Fenster sitzt.",
        "Mit Afar auf dem Server kommt die Anfrage auf dein Handy. Die Sitzung läuft auch bei zugeklapptem Laptop weiter, und du liest, antwortest und sendest den nächsten Prompt, wo immer du gerade bist.",
        "Der Server baut nur ausgehende Verbindungen auf. Deshalb bleibt er auch hinter NAT erreichbar, ohne offenen Port und ohne VPN.",
      ],
    },
    {
      type: "install",
      title: "Der schnelle Weg: SSH und tmux",
      lead: "Melde dich auf dem Server an und installiere Afar dort. Auf dem Server brauchst du Claude Code 2.1.287 oder neuer und `tmux`, damit die Sitzung nach dem Schließen des SSH-Fensters weiterläuft.",
      steps: [
        { title: "Claude Code in `tmux` starten", body: "Erst `tmux new -s afar`, dann `claude`. Später kommst du mit `tmux attach -t afar` zurück." },
        { title: "`/afar` eingeben", body: "Scanne den QR-Code im Terminal und gib die sechs Ziffern ein. Für einen Browser gibt `/afar pair link` stattdessen einen Einmal-Link aus." },
        { title: "SSH-Fenster schließen", body: "Die Sitzung läuft auf dem Server weiter, und du steuerst sie weiterhin vom Handy aus." },
      ],
      note: "Jede Person meldet sich auf dem Server mit ihrem eigenen Claude-Konto an. Afar bekommt diese Anmeldung nie zu sehen, speichert sie nicht und gibt sie nicht weiter.",
    },
    {
      type: "prose",
      title: "Ein Server, der immer bereit ist",
      body: "Für einen Server, den du nur im Browser oder auf dem Handy nutzt und auf dem Claude Code auch nach Abmeldung und Neustart weiterlaufen soll, gibt es ein Einrichtungsskript für Ubuntu 22.04, Ubuntu 24.04 und Debian 12. Führe es mit dem Konto der Person aus, die den Server nutzen wird, nicht als root:",
      docsCommand: ["docs/server.md", "sha256sum -c"],
      list: [
        "Es installiert `curl`, `tmux`, Claude Code und das Afar-Plugin, falls sie fehlen.",
        "Es hält Claude Code im Hintergrund am Laufen, als systemd-Benutzerdienst, der beim Booten startet.",
        "Es gibt einen Kopplungslink aus, der innerhalb von 10 Minuten genau einmal funktioniert.",
      ],
      after: `Du kannst es gefahrlos erneut ausführen: Ein zweiter Lauf ergänzt nur, was fehlt. Mehrere Server, ein Relay fürs Team und die Installation aus dem Quellcode beschreibt die [Server-Anleitung](${GUIDE}/server.md).`,
    },
    {
      type: "facts",
      title: "Andere Wege, und wann sie besser passen",
      body: "Claude Code hat eigene Lösungen für entfernte Rechner, und sie brauchen kein Plugin.",
      items: [
        { title: "Claude Desktop über SSH", body: `Claude Desktop kann [Sitzungen auf einem entfernten Rechner ausführen](${DOCS}/desktop#ssh-sessions), mit der App als Oberfläche. Gut, wenn du an einem Computer arbeitest, auf dem Claude Desktop installiert ist.` },
        { title: "Remote Control auf dem Server", body: `Starte \`claude\` [in tmux oder screen](${DOCS}/remote-control#limitations) und öffne die Sitzung in der Claude-App. Gut, wenn du ein Claude-Abo hast. Die Details stehen im [Vergleich](page:remote-control).` },
        { title: "Sitzungen in der Cloud", body: `Claude Code kann auch [in der Cloud laufen](${DOCS}/claude-code-on-the-web). Gut, wenn das Repository auf GitHub liegt und die Arbeit nichts von deinem eigenen Server braucht.` },
        { title: "Afar", body: "Gut, wenn du ein Handy oder einen beliebigen Browser als Bildschirm willst, ohne eine App zu installieren, und ein Relay, das dein eigenes sein kann." },
      ],
    },
    {
      type: "prose",
      title: "Für ein Team",
      body: "Ein Team kann seine Server mit einem einzigen eigenen Relay verbinden, unter einer Domain oder in einem privaten Netz. Jede Person hat weiterhin ihr eigenes Serverkonto und ihre eigene Claude-Anmeldung.",
      list: [
        "Ein Zugangsschlüssel bestimmt, welche Computer das Relay nutzen dürfen. Handys brauchen ihn nie.",
        "Das Relay überträgt nur verschlüsselte Nachrichten. Es kann keine Sitzung lesen.",
        "In einem privaten Netz reicht einfaches HTTP, aber Benachrichtigungen, das Hinzufügen zum Home-Bildschirm und die Sperre per Face ID oder Fingerabdruck brauchen HTTPS.",
      ],
      after: `Der erste Schritt: [ein eigenes Relay auf einem Server betreiben](${GUIDE}/self-hosted-relay.md).`,
    },
    {
      type: "faq",
      items: [
        { docs: "Kann ich Claude Code auf einem Server ohne Bildschirm per SSH starten und vom Handy aus bedienen?" },
        { docs: "Brauche ich ein VPN, offene Ports oder einen eigenen Server?" },
        { q: "Funktioniert es auf einem Server ohne systemd?", a: "Ja. Das Einrichtungsskript startet Claude Code dann selbst im Hintergrund und ergänzt die crontab der Person um eine Zeile mit `@reboot`. Pakete installiert das Skript nur mit apt. Auf anderen Linux-Distributionen installierst du `curl` und `tmux` deshalb vorher selbst." },
        { q: "Was, wenn jemand anderes den Kopplungslink öffnet?", a: "Wer ihn zuerst öffnet, koppelt einen Browser, der Claude Code auf diesem Server nutzen kann. Schick den Link deshalb nur in einer privaten Nachricht. Er funktioniert einmal, 10 Minuten lang. Jede Kopplung per Link wird auf dem Server protokolliert und auf den bereits gekoppelten Geräten angezeigt, und du kannst ein Gerät jederzeit entfernen." },
        { docs: "Was passiert mit meiner Sitzung in Claude Code, wenn mein Handy die Verbindung verliert?" },
      ],
    },
    { type: "guides" },
  ],
};
