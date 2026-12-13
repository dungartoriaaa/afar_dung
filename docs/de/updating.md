# Aktualisieren

<sub>[English](../updating.md) · [Tiếng Việt](../vi/updating.md) · [简体中文](../zh-CN/updating.md) · [日本語](../ja/updating.md) · [한국어](../ko/updating.md) · [Español](../es/updating.md) · [Português (Brasil)](../pt-BR/updating.md) · **Deutsch** · [Français](../fr/updating.md)</sub>

## Hinweise auf neue Versionen

Afar sucht einmal täglich nach einer neuen Version. Sobald eine verfügbar ist, erscheint ein Hinweis am Computer und in der Handy-App.

## Update starten

Du hast drei Möglichkeiten:

- Gib in Claude Code `/afar update` ein.
- Tippe in der Handy-App auf **Aktualisieren**.
- Bitte Claude: „Aktualisiere Afar.“

Afar führt dann diese Schritte aus:

1. Es aktualisiert das Plugin.
2. Es wartet bei jeder offenen Sitzung, bis Claude die aktuelle Antwort beendet hat, und lädt die Sitzung dann neu.
3. Es aktualisiert das Hilfsprogramm (`afar-core`) und das Relay, falls es auf diesem Computer läuft.

## Die Chrome-Erweiterung

Afar Browser Link wird im Entwicklermodus geladen. Deshalb aktualisiert Chrome die Erweiterung nicht selbst. Nach einem Afar-Update schreibt die nächste Claude-Code-Sitzung die neue Version in den bisherigen Ordner der Erweiterung und fordert sie auf, sich neu zu laden. Meldet Claude, dass die Erweiterung zu alt ist, um sich selbst neu zu laden, öffne in diesem Profil `chrome://extensions` und klicke bei **Afar Browser Link** einmal auf den Pfeil zum Neuladen.

## Was erhalten bleibt

Kopplungen, Sitzungen und Einstellungen bleiben erhalten. Gekoppelte Handys verbinden sich automatisch wieder. Du brauchst keinen neuen QR-Code.

## Nach diesem Update das lokale Relay neu starten

Läuft das Relay auf diesem Computer (Tailscale Funnel, [ohne Server](no-server.md)), gib nach dem Update einmal am Computer `/afar relay update` ein. Das Relay startet mit den neuen Prioritätseinstellungen neu. Unter Windows läuft es mit höherer Priorität als normal, unter macOS als regulärer Launch Agent. So bleibt die Verbindung zum Handy auch bei hoher Auslastung stabil. Auf Handys, auf denen Afar geöffnet ist, steht die Verbindung nach wenigen Sekunden wieder. Meldet Afar, dass das Relay bereits mit den aktuellen Programmen läuft, richte es über `/afar relay` erneut ein, um die neuen Einstellungen zu übernehmen. Diesen Schritt kannst nur du am Computer ausführen. Ein Handy, ein Plugin oder Claude kann ihn nicht anstoßen.

## Relay auf einem eigenen Server

Afar aktualisiert nur das Relay auf demselben Computer. Ein Relay auf einem anderen Server aktualisierst du dort. Lade die neue Version von `afar-core` herunter und starte das Relay neu ([selbst gehostetes Relay](self-hosted-relay.md#1-afar-core-herunterladen)). Oder führe das systemd-Skript erneut aus ([Team-Relay](deploy.md#team-relay-auf-deinem-server)). Es ersetzt nur die geänderten Bestandteile. Schlüssel und Räume bleiben erhalten.

## Wenn das Update nicht erscheint

- Führe `/afar doctor` aus. Du siehst die installierte Version und erfährst, welche Komponenten veraltet sind.
- War eine Sitzung beim Update geöffnet, kann dort bis zum Neuladen noch die alte Version laufen. Gib in der Sitzung `/reload-plugins` ein oder öffne eine neue Sitzung.
