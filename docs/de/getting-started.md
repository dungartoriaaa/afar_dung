# Erste Schritte

<sub>[English](../getting-started.md) · [Tiếng Việt](../vi/getting-started.md) · [简体中文](../zh-CN/getting-started.md) · [日本語](../ja/getting-started.md) · [한국어](../ko/getting-started.md) · [Español](../es/getting-started.md) · [Português (Brasil)](../pt-BR/getting-started.md) · **Deutsch** · [Français](../fr/getting-started.md)</sub>

Mit Afar kannst du deine Claude-Code-Sitzungen auf dem Handy, Tablet oder im Desktop-Browser verfolgen und steuern. In wenigen Minuten hast du Afar installiert und dein erstes Handy gekoppelt.

## Voraussetzungen

- Claude Code ab Version 2.1.287 im Terminal oder in Claude Desktop (`claude --version`). Claude Desktop bringt bereits eine neuere Version mit.
- Windows, macOS oder Linux.
- Ein Handy oder ein Browser, mit dem du einen QR-Code scannen oder einen Link öffnen kannst.

## 1. Afar installieren

```sh
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
```

Wenn vor der Installation schon Sitzungen offen waren, gib dort `/reload-plugins` ein oder öffne eine neue Sitzung.

Du kannst auch Claude bitten: „Installiere das Afar-Plugin aus nk-batman21/afar.“ Die Befehle für Codex, Cursor und die Installation direkt in der Shell findest du unter [Afar mit einem KI-Agenten einrichten](agents.md).

## 2. Verbindung zum Computer wählen

Gib `/afar` ein. Beim ersten Mal fragt der Afar-Bereich, wie dein Handy diesen Computer erreichen soll. Mit der **Eingabetaste** wählst du die empfohlene erste Option.

| Auswahl am Computer | Was passiert |
| --- | --- |
| **On this computer, no server (Tailscale Funnel)** | Empfohlen, wenn dein Netzwerk es zulässt. Melde dich bei Bedarf einmal bei Tailscale an. Den Rest übernimmt Afar ([Anleitung](no-server.md)). |
| **Your own free Cloudflare relay (about 2 minutes)** | Melde dich im Browser bei Cloudflare an. Afar richtet in deinem Konto ein Relay mit einem Zugangsschlüssel ein, damit nur deine Computer es nutzen können. Empfohlen, wenn Tailscale auf diesem Computer nicht eingerichtet ist. |
| **Your own server (an https address)** | Gib die Adresse deines [selbst gehosteten Relays](self-hosted-relay.md) und seinen Zugangsschlüssel ein. |
| **Afar's shared relay (experimental)** | Zum kurzen Ausprobieren, ohne Einrichtung. Da alle das Relay gemeinsam nutzen, kann es langsam oder zeitweise nicht erreichbar sein. |

Mit `/afar relay` kannst du später wechseln. Gekoppelte Handys folgen automatisch. Mehr unter [Relays](relays.md).

## 3. Handy koppeln

1. Scanne den QR-Code im Afar-Bereich mit der Handykamera. Wenn Afar auf dem Handy bereits geöffnet ist, tippe auf **Code scannen**.
2. Auf dem Handy erscheint ein sechsstelliger Code. Gib ihn am Computer im Afar-Bereich ein.
3. Auf dem Handy kannst du die App-Sperre und Benachrichtigungen aktivieren. Danach siehst du die Sitzungen auf diesem Computer.

Die Kopplung bleibt auch nach Neustarts und Updates bestehen.

### iPhone

Tippe in Safari auf **Teilen** und dann auf **Zum Home-Bildschirm**. Öffne Afar vom Home-Bildschirm aus und kopple das iPhone dort noch einmal. Diese App speichert ihre Kopplung separat. Für Benachrichtigungen brauchst du iOS 16.4 oder neuer und die App vom Home-Bildschirm.

### Desktop-Browser

Gib `/afar pair link` ein. Afar gibt einen Einmal-Link aus. Der erste Browser, der ihn innerhalb von zehn Minuten öffnet, wird ohne Codeeingabe gekoppelt. Auf einem breiten Bildschirm siehst du links deine Sitzungen und rechts einen Dateibereich ([Desktop-Ansicht](phone-app.md#im-desktop-browser)).

## 4. Afar ausprobieren

- Gib Claude Code eine Aufgabe und verfolge die Arbeit auf dem Handy.
- Bitte Claude, einen Befehl auszuführen, und gib ihn auf dem Handy frei.
- Starte über die Startseite auf dem Handy eine neue Sitzung.
- Sperre den Bildschirm des Computers und arbeite auf dem Handy weiter.

Lass Claude Desktop geöffnet, wenn du es nutzt. Eine ruhende Sitzung wird wieder aktiv, sobald du ihr vom Handy aus eine Nachricht schickst.

## Computer erreichbar halten

Solange Claude Code auf dem Computer geöffnet ist, kannst du ihn vom Handy aus erreichen. Soll er auch dann erreichbar bleiben, wenn alle Claude-Code-Fenster geschlossen sind, wähle **Turn on**, wenn Afar nach dem Koppeln fragt, oder gib später `/afar keep-on` ein. Afar richtet dafür einen Autostart für dein Benutzerkonto ein. Du brauchst keine Administratorrechte. Bei der Anmeldung startet Claude Code im Hintergrund, ohne einen Durchgang zu beginnen oder ein Modell aufzurufen. `/afar keep-off` entfernt den Eintrag. Wenn der Computer schläft, pausiert auch Claude Code.

## Wenn etwas nicht funktioniert

Gib `/afar doctor` ein. Der Befehl prüft Plugin, Hilfsprogramm und Relay und zeigt dir, wie du erkannte Probleme behebst. Häufige Fälle findest du unter [Fehlerbehebung](troubleshooting.md).

## Deinstallieren

1. Falls du `/afar keep-on` aktiviert hast, gib zuerst `/afar keep-off` ein.
2. Führe `claude plugin uninstall afar@afar` aus, dann `claude plugin marketplace remove afar`.
3. Lösche Afars Datenordner `~/.claude/plugins/data/afar-afar`, um auch die Kopplungen und Einstellungen zu entfernen.
