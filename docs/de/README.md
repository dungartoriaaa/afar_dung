# Afar-Dokumentation

<sub>[English](../README.md) · [Tiếng Việt](../vi/README.md) · [简体中文](../zh-CN/README.md) · [日本語](../ja/README.md) · [한국어](../ko/README.md) · [Español](../es/README.md) · [Português (Brasil)](../pt-BR/README.md) · **Deutsch** · [Français](../fr/README.md)</sub>

Unter [Erste Schritte](getting-started.md) erfährst du, wie du Afar einrichtest. Hier findest du die Anleitungen zu den einzelnen Themen.

## Anleitungen

| Anleitung | Worum es geht |
| --- | --- |
| [Erste Schritte](getting-started.md) | Afar installieren, das erste Handy oder den ersten Browser koppeln, Afar deinstallieren |
| [Die Handy-App](phone-app.md) | Sitzungen verfolgen und starten, Freigaben erteilen, Prompts und Dateien senden, Afar auf dem Desktop nutzen |
| [Relays](relays.md) | Eine Verbindung zwischen Handy und Computer wählen, das Relay wechseln und die jeweiligen Grenzen kennenlernen |
| [Relay auf diesem Computer mit Tailscale Funnel](no-server.md) | Das empfohlene Relay ohne eigenen Server betreiben |
| [Selbst gehostetes Relay](self-hosted-relay.md) | Schritt für Schritt `afar-core relay serve` auf deinem Linux-Server einrichten |
| [Eigenes Relay mit Cloudflare oder Docker](deploy.md#dein-eigenes-relay) | Ein Relay in deinem Cloudflare-Konto bereitstellen oder das Docker-Image ausführen |
| [Im Firmennetz](private-network.md) | Ein Relay unter einer privaten Adresse über unverschlüsseltes HTTP erreichen |
| [Die Direktverbindung](direct-link.md) | Erkennen, wann das Handy das Relay umgeht, und die Direktverbindung abschalten |
| [Chrome](chrome.md) | Claude mit deinen eigenen Chrome-Profilen arbeiten lassen |
| [Konten](accounts.md) | Mehrere Claude-Code-Konten nutzen und eine Sitzung an ein anderes Konto übergeben |
| [Server per SSH](server.md) | Claude Code auf einem Linux-Server ohne grafische Oberfläche ausführen und vom Handy oder Browser aus bedienen |
| [Afar mit einem KI-Agenten einrichten](agents.md) | Die Installation und Einrichtung Claude, Codex oder einem anderen Agenten überlassen |
| [Aktualisieren](updating.md) | Eine neue Version installieren und erfahren, welche Daten erhalten bleiben |
| [Häufige Fragen](faq.md) | Antworten zu Freigaben und Benachrichtigungen am Handy, laufenden Sitzungen bei geschlossenen Fenstern, Chrome-Profilen und der Nutzung mehrerer Konten |
| [Fehlerbehebung](troubleshooting.md) | Häufige Probleme lösen |
| [Datenschutz und Sicherheit](privacy-security.md) | Nachlesen, was verschlüsselt ist, was das Relay sieht und was ein gekoppeltes Handy darf |

Wie du eine Sicherheitslücke meldest, steht in [SECURITY.md](../../SECURITY.md). Die Datenschutzerklärung findest du in [PRIVACY.md](../../PRIVACY.md).

## Für Entwickler

Die Dokumentation unter `docs/dev/` ist auf Englisch.

| Seite | Inhalt |
| --- | --- |
| [Einstieg für Entwickler](../dev/README.md) | Aufbau des Repositorys und erste Schritte |
| [Architektur](../dev/architecture.md) | Mod, Hilfsprogramm, Relay, Handy-App, Streaming und Bedrohungsmodell |
| [Protokoll](../dev/architecture.md#protocol) | Räume, Postfächer, Nachrichtenhülle und Nachrichtentypen. Der Code liegt unter [`packages/protocol`](../../packages/protocol/README.md). |
| [Verbindungswege über Relays](../dev/relay-paths.md) | Einen Computer über mehrere Relays erreichen |
| [Chrome-Anbindung](../dev/chrome-link.md) | Protokoll zwischen Hilfsprogramm und Browsererweiterung |
| [Umgebungen und Konten](../dev/environments.md) | Mehrere Claude-Code-Umgebungen und -Konten auf einem Computer |
| [Tests](../dev/testing.md) | Testsuiten und Befehle zum Ausführen |
| [Releases](../dev/releasing.md) | Versionierung, Veröffentlichung von Hilfsprogramm und Erweiterung sowie Deployment |
| [Gemeinsames Relay und Handy-App bereitstellen](deploy.md#gemeinsames-relay-und-handy-app-warten) | Anleitung für Maintainer zum Bereitstellen des gehosteten Relays und der Handy-App |
