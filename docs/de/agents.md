# Afar mit einem KI-Agenten einrichten

<sub>[English](../agents.md) · [Tiếng Việt](../vi/agents.md) · [简体中文](../zh-CN/agents.md) · [日本語](../ja/agents.md) · [한국어](../ko/agents.md) · [Español](../es/agents.md) · [Português (Brasil)](../pt-BR/agents.md) · **Deutsch** · [Français](../fr/agents.md)</sub>

Für jeden Schritt der Einrichtung kannst du in eigenen Worten um Hilfe bitten. Claude Code installiert Afar und nutzt nach dem Laden die Werkzeuge des Plugins für die weiteren Schritte. Auch Codex, Cursor und andere Agenten mit Shell-Zugriff können die Installation übernehmen. Wo du selbst etwas tun musst, sagt dir der Agent Bescheid: Claude Code neu starten, den QR-Code mit dem Handy scannen, eine Frage am Computer beantworten, dich bei Cloudflare anmelden oder die Erweiterung im Entwicklermodus von Chrome laden.

Du brauchst Claude Code ab Version 2.1.287. Die Einrichtungswerkzeuge von Afar (`afar_status`, `afar_doctor`, `afar_pair_phone`, `afar_keep_on`, `afar_keep_off`, `browser_connect`, `afar_dashboard`) stehen ab Claude Code 2.1.328 im Terminal und in Claude Desktop bereit. In einer älteren Version kannst du jeden Schritt selbst über einen `/afar`-Befehl ausführen.

## 1. Installieren

Füge diesen Auftrag in Claude Code, Codex, Cursor oder einen anderen Agenten ein, der auf dem Computer Befehle ausführen kann:

```text
Install the Afar plugin for Claude Code on this computer.
Use PowerShell on Windows, and the default shell (zsh or bash) on macOS and Linux. The commands are the same on all three.
1. Run `claude --version`. It must be 2.1.287 or newer. If `claude` is not found or is older, stop and tell me.
2. Run `claude plugin marketplace add nk-batman21/afar`.
3. Run `claude plugin install afar@afar`.
4. Run `claude plugin list` and check that afar@afar is listed.
Do not start Claude Code sessions yourself (no `claude -p`): pairing needs me at an interactive session.
When afar@afar is listed, tell me to restart Claude Code, then to ask Claude "pair my phone" (or type /afar).
```

Wenn du Afar selbst installieren möchtest, führe dieselben Befehle aus:

**Windows (PowerShell)**

```powershell
claude --version
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
claude plugin list
```

Erkennt PowerShell `claude` nicht, ist Claude Code für das Terminal nicht installiert oder sein Ordner fehlt im PATH. Einige Installationen von Claude Desktop bringen keinen `claude`-Befehl mit. Gib in diesem Fall in einer Claude-Code-Sitzung `/plugin install afar --marketplace nk-batman21/afar` ein.

**macOS und Linux (Terminal)**

```bash
claude --version
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
claude plugin list
```

Auf einem Server mit SSH-Zugriff startest du Claude Code anschließend in `tmux` oder `screen`. So läuft die Sitzung weiter, wenn du das SSH-Fenster schließt.

## 2. Nach der Installation

Starte Claude Code neu. Du kannst eine neue Terminal-Sitzung öffnen oder den Reiter **Code** in Claude Desktop verwenden. Afar wird beim Sitzungsstart geladen. Bitte dann Claude um den gewünschten Schritt oder gib den Befehl selbst ein.

| Aufgabe | Auftrag an Claude | Befehl | Dein Schritt |
| --- | --- | --- | --- |
| Handy koppeln | „Kopple mein Handy.“ Claude ruft `afar_pair_phone` auf. Der Afar-Bereich mit dem QR-Code öffnet sich. Wenn mit diesem Computer noch nie ein Handy gekoppelt war, fragt Afar zuerst, wie das Handy ihn erreichen soll. Diese Wahl überlässt Claude dir. | `/afar` | Wähle beim ersten Mal die Verbindungsart. Die Eingabetaste übernimmt die Empfehlung. Scanne den QR-Code mit der Handykamera oder tippe in Afar auf **Code scannen**. Gib den sechsstelligen Code vom Handy am Computer ein. Claude sieht den Code nie. |
| Funktion prüfen | „Funktioniert Afar?“ Mit `afar_status` prüft Claude Handys, Erreichbarkeit bei geschlossenen Sitzungen, Relay und Chrome und zeigt offene Einrichtungsschritte. | `/afar status` | Keiner. |
| Fehler finden | „Mein Handy bekommt keine Benachrichtigungen.“ Claude ruft `afar_doctor` auf. Für jede Komponente erscheint eine Zeile mit OK oder einem Problem und der passenden Lösung. Die Prüfung erkennt auch Remote Control und SSH-Sitzungen außerhalb von tmux. Die Ausgabe enthält keine geheimen Zugangsdaten und lässt sich in ein Issue einfügen. | `/afar doctor` | Keiner. |
| Computer bei geschlossenen Sitzungen erreichbar halten | „Halte meinen Computer erreichbar, während ich weg bin.“ Claude ruft `afar_keep_on` auf. | `/afar keep-on` | Bestätige die Frage am Computer. Lass ihn eingeschaltet und am Strom. Afar verhindert den Ruhezustand nicht. „Schalte das aus“ (`afar_keep_off`, `/afar keep-off`) entfernt die Einrichtung. |
| Afar im Browser verwalten | „Öffne das Afar-Dashboard.“ Claude ruft `afar_dashboard` auf. | `/afar dashboard` | Dein Standardbrowser öffnet eine lokale Seite (nur 127.0.0.1, Einmal-Link für eine Minute). Änderungen, auch das Koppeln eines Handys, bestätigst du auf der Seite. Dort kannst du wie im Afar-Bereich ein Relay einrichten (Tailscale-Anmeldung per Link oder QR-Code), eine Sitzung aus einem anderen Konto übernehmen, die DevTools-Schalter der Chrome-Profile und die letzten Afar-Meldungen dieser Sitzung ansehen. Das Dashboard endet bei `/afar dashboard stop`, beim Schließen der Seite oder nach 15 Minuten Inaktivität. Claude erfährt nur, dass es geöffnet wurde. Claudes Browserwerkzeuge verweigern den Zugriff auf das Dashboard. |
| Claude mit deinem Chrome verbinden | „Verbinde mein Chrome.“ Claude ruft `browser_connect` auf. | `/afar chrome connect` | Eine weitere Bestätigung ist nicht nötig. Lade Afar Browser Link im gewünschten Chrome-Profil. Öffne `chrome://extensions`, aktiviere den **Entwicklermodus**, klicke auf **Entpackte Erweiterung laden** und wähle den von Afar genannten Ordner. |
| Ein eigenes Relay einrichten | „Richte mein eigenes Afar-Relay ein.“ | `/afar relay` | Für ein Cloudflare-Relay meldest du dich im Browser bei Cloudflare an. Auf dem eigenen Server führst du dort den angegebenen Befehl aus. Alle Varianten unter [Relays](relays.md) und [Eigenes Relay](deploy.md#dein-eigenes-relay). |
| Ohne eigenen Server arbeiten | Folge der [Anleitung ohne Server](no-server.md). Das Relay läuft auf diesem Computer und ist über Tailscale Funnel erreichbar. | | |
| Ohne externen Server und ohne Tailscale-App arbeiten | „Richte Afar ohne Server ein.“ Claude ruft `net_setup` auf. Das Relay läuft auf diesem Computer. Der in Afar integrierte Tailscale-Knoten macht es erreichbar. `net_status` zeigt den Fortschritt. | `/afar relay`, dann **On this computer, no server** | Bestätige die Frage und melde dich einmal im Browser bei Tailscale an. Der Afar-Bereich zeigt die Anmeldeseite als Link und QR-Code. Erlaube HTTPS und Funnel, falls Tailscale danach fragt. Details zur [integrierten Tailscale-Anbindung](../dev/no-server-embedded.md). |

Diese Aufträge kannst du nach dem Neustart in Claude Code einfügen:

```text
Pair my phone with Afar.
```

```text
I'm going home. Keep this computer reachable from my phone while I'm away.
```

```text
Connect my Chrome to Afar so you can use my browser, then check the link.
```

```text
Is Afar working? Tell me what is not set up yet.
```

## Wann die Werkzeuge nachfragen

- `afar_keep_on` und `afar_keep_off` öffnen am Computer den Fragedialog von Claude Code, bevor sie etwas hinzufügen oder entfernen. Vom Handy aus lassen sich diese Fragen nicht beantworten. `browser_connect` braucht keine weitere Rückfrage. Claude ruft es auf, wenn dein Auftrag Chrome benötigt. Vor dem Start prüft es das Hilfsprogramm anhand des hinterlegten SHA-256-Hashes. `afar_status` und `afar_doctor` lesen nur.
- Wenn Chrome verbunden ist, nutzt Claude `browser_act` für einen einzelnen Schritt. `browser_fill` füllt mehrere Textfelder eines Formulars auf einmal aus, ohne es abzusenden. Claude hat die Anweisung, Passwörter, Einmalcodes und Kartennummern nie einzutragen. Im vorsichtigen Modus blockiert Afar solche Felder selbst. `browser_upload` hängt eine Datei vom Computer an ein Dateifeld an. Vertrauliche Dateien wie `.env`-Dateien oder Schlüssel lädt es nie hoch. `browser_batch` führt bis zu zehn `browser_act`-Schritte nacheinander aus. Beim ersten Fehler oder nach einem Schritt, der deine Entscheidung braucht, hält es an. Standardmäßig stellt Afar keine eigenen Rückfragen. Claude entscheidet selbst und fragt im Chat nach, bevor es eine nicht beauftragte, unumkehrbare Aktion ausführt, etwa Senden, Bezahlen oder Löschen. Ist für das Profil der [vorsichtige Modus](chrome.md) aktiviert, fragt Afar am Computer oder auf einem gekoppelten Handy vor jeder neuen Website und vor Klicks nach, die nach Kauf, Zahlung, Versand, Veröffentlichung, Löschen, Absenden eines Formulars oder Ändern eines Kontos aussehen. Vor dem Hochladen nennt es auch den Dateinamen. Versucht die Seite anschließend selbst etwas zu übertragen, etwa ein Formular, eine Zahlung, einen Upload oder einen Download, fragt Afar erneut. Claude fragt für denselben Schritt im Chat nicht noch einmal nach. Lehnst du ab, versucht es keinen anderen Weg.
- Zum Koppeln brauchst du immer dein Handy. Claude erfährt nur, ob der QR-Code angezeigt wird. Der enthaltene Link und der Bestätigungscode bleiben verborgen.
- Die Berechtigungsregeln von Claude Code gelten weiterhin. Eine Sperrregel wie `mcp__afar__afar_keep_on` blockiert das jeweilige Tool.
- Kann niemand antworten, etwa bei `claude -p` oder wenn eine App Claude Code über das SDK steuert, lehnen die Werkzeuge mit Rückfrage den Aufruf ab. Sie nennen stattdessen den Befehl, den du selbst eingeben kannst. `afar_status` und `afar_doctor` liefern ihre Ergebnisse weiterhin.

## Agenten, die Afar nicht laden

Codex, Cursor und andere Agenten mit Shell-Zugriff können Afar wie oben beschrieben installieren und die Installation mit `claude plugin list` prüfen. Afars eigene Werkzeuge laufen innerhalb einer Claude-Code-Sitzung. Öffne für die weiteren Schritte Claude Code auf dem Computer, im Terminal oder in Claude Desktop. Bitte dort Claude um Hilfe oder nutze die Befehle aus der Tabelle. `claude -p "pair my phone"` koppelt kein Gerät, weil niemand den QR-Code scannen kann.
