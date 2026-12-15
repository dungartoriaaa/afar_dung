# Datenschutz und Sicherheit

<sub>[English](../privacy-security.md) · [Tiếng Việt](../vi/privacy-security.md) · [简体中文](../zh-CN/privacy-security.md) · [日本語](../ja/privacy-security.md) · [한국어](../ko/privacy-security.md) · [Español](../es/privacy-security.md) · [Português (Brasil)](../pt-BR/privacy-security.md) · **Deutsch** · [Français](../fr/privacy-security.md)</sub>

Das Relay zwischen deinen Geräten kann deine Sitzungen nicht lesen. Das Handy darf nur das, was du in der Sitzung auch an der Tastatur tun könntest. Deine Claude-Zugangsdaten bleiben in Claude Code.

## Ende-zu-Ende-Verschlüsselung

Jede Nachricht zwischen dem Computer und einem gekoppelten Gerät wird vor dem Versand verschlüsselt und erst auf dem anderen Gerät entschlüsselt. Das Relay sieht weder Prompts noch Claudes Ausgaben, Dateinamen, Sitzungstitel oder Bilder. Wenn du das gemeinsame Relay von Afar nutzt, lädt die Handy-App ihre statischen Dateien von einer separaten Adresse. Das gemeinsame Relay kann deshalb keinen Code an dein Handy senden. Ein eigenes Relay liefert auch die App aus, und zwar aus der Afar-Version, mit der du es eingerichtet hast.

## Was das Relay sieht

- IP-Adressen, Übertragungszeitpunkte und Nachrichtengrößen.
- Welches Gerät mit welchem Computer kommuniziert.
- Verschlüsselte Nachrichten, die auf ein Gerät warten, das gerade offline ist. Sie bleiben bis zum Abruf gespeichert, die meisten höchstens einen Tag, eine ausstehende Entscheidung höchstens eine Woche. Der Speicherplatz ist pro Computer begrenzt.

Das Relay sieht weder Schlüssel noch Klartext. Möchtest du auch das Relay selbst kontrollieren, kannst du ein [eigenes Relay betreiben](relays.md).

## Du bestätigst die Kopplung

Der Scan des QR-Codes startet einen Schlüsselaustausch. Aus dem Ergebnis leitet das Handy einen sechsstelligen Code ab. Du gibst ihn am Computer ein. Ein Gerät, das sich dazwischenschaltet, käme auf einen anderen Code. Nach drei falschen Eingaben, einem zweiten Scan oder drei Minuten endet der Versuch. Ein Kopplungslink von `/afar pair link` lässt sich innerhalb von zehn Minuten genau einmal verwenden.

## Was ein gekoppeltes Gerät darf

- Innerhalb der aktuellen Sitzungsberechtigungen kannst du tun, was auch an der Tastatur möglich ist: die Unterhaltung lesen, Prompts und Dateien senden, Freigaben erteilen oder ablehnen, Fragen beantworten sowie Modell und Aufwand ändern.
- **Freigaben.** Das Handy zeigt dieselben Antworten wie die Abfrage von Claude Code für diesen Aufruf. Schlägt Claude Code vor, künftig nicht mehr nachzufragen, übernimmt das Handy den genauen Wortlaut und wendet genau diese Regel an. Eine Auswahl, die eine dauerhafte Regel in den Einstellungen von Claude Code speichert, musst du kurz gedrückt halten.
- **Berechtigungsmodi.** Das Handy bietet nur die Modi an, die auch am Computer zur Auswahl stehen. Beim Wechsel in einen Modus mit weniger Rückfragen wartet Claude Desktop auf die Bestätigung am Computer. Eine laufende Terminal-Sitzung kannst du vom Handy aus nur auf **Planen** umstellen. Beim Start einer neuen Sitzung sind Modi, die der Computer vom Handy aus nicht starten kann, ausgegraut. Der Grund steht dabei.
- Andere Änderungen an Einstellungen, Berechtigungsregeln, Plugins oder MCP-Servern von Claude Code sind vom Handy aus nicht möglich.

## Ein Fehler erteilt keine Freigabe

Bei einem Fehler, einer Zeitüberschreitung oder einem Verbindungsabbruch bleibt die Abfrage von Claude Code am Computer offen. Die Entscheidung kann sich dadurch verzögern. Eine automatische Freigabe gibt es nicht.

## Deine Claude-Zugangsdaten

Afar liest, versendet oder vermittelt weder OAuth-Tokens noch API-Schlüssel und ruft selbst kein Modell auf. Ein Prompt vom Handy wird in Claude Code genauso verarbeitet, als hättest du ihn am Computer eingegeben.

## Benachrichtigungen

Benachrichtigungen gehen direkt vom Computer an den Push-Dienst deines Browsers. Sie laufen am Relay vorbei. Auf dem Sperrbildschirm steht nur ein neutraler Text, solange du keine Details aktivierst.

## Wenn dein Handy verloren geht

Aktiviere die App-Sperre. Nach fünf Minuten Abwesenheit verlangt Afar beim erneuten Öffnen Face ID, Fingerabdruck oder Gerätecode. Du kannst das Handy jederzeit am Computer im `/afar`-Bereich entfernen. Nach 30 Tagen ohne Nutzung wird ein Gerät automatisch entfernt.

## Was Afar herunterlädt

Bei der Installation holt Claude Code dieses Repository von GitHub, wie bei jedem Plugin, und nichts von anderswo. Seine `hooks/register.js` wird aus `plugin/src` gebaut, und die CI schlägt fehl, wenn beides nicht übereinstimmt. Danach lädt Afar nur Folgendes, jeweils in einer festen Version:

| Was | Wann | Wie es geprüft wird |
| --- | --- | --- |
| afar-core, das Hilfsprogramm für Chrome und das Relay auf diesem Computer | Wenn Afar es zum ersten Mal braucht | Aus dem Release `core-v0.1.0` dieses Repositorys. Die SHA-256 jedes Builds ist im Plugin festgelegt (`plugin/src/browser/core-release.ts`) und wird vor dem ersten Start und bei jedem Start geprüft; eine Datei, die nicht passt, läuft nie |
| afar-net, der in Afar eingebaute Tailscale-Knoten | Nur wenn du ihn für ein Relay ohne Server wählst | Dasselbe Release, mit eigener festgelegter SHA-256 |
| Wrangler 4.164.0 | Nur wenn du dein eigenes Relay auf Cloudflare veröffentlichst | Genau diese Version über `npx --ignore-scripts`, sodass kein Installationsskript eines Pakets läuft |

Einmal am Tag und wenn du `/afar` öffnest, liest Afar außerdem die neueste Versionsnummer aus diesem Repository auf GitHub, um dich auf ein Update hinzuweisen. Die Anfrage enthält nichts über dich oder deine Sitzungen.

Afar installiert Tailscale, Node oder Claude Code nie selbst. Fehlt etwas, zeigt es den offiziellen Installationsbefehl des Anbieters, etwa das Tailscale-Skript unter Linux, und du entscheidest, ob du ihn ausführst.

## Weiterführende Informationen

- [SECURITY.md](../../SECURITY.md) beschreibt im Detail, welche Daten die einzelnen Komponenten sehen und wie du eine Sicherheitslücke vertraulich meldest.
- [PRIVACY.md](../../PRIVACY.md) enthält die Datenschutzerklärung, auch für die Chrome-Erweiterung und das Hilfsprogramm.
- [Bedrohungsmodell in der Architekturdokumentation](../dev/architecture.md#threat-model).
