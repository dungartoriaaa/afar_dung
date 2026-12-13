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

## Spracheingabe

Aus, bis du sie einschaltest. Dann lädt dein Computer ein Sprachmodell und das Programm dafür von GitHub, prüft beides gegen die in Afar festgelegten SHA-256-Werte und behält es bis `/afar voice off`. Aufnahmen gehen verschlüsselt an deinen Computer, werden dort zu Text und gleich danach gelöscht. Der Ton erreicht nie einen Sprachdienst.

## Benachrichtigungen

Benachrichtigungen gehen direkt vom Computer an den Push-Dienst deines Browsers. Sie laufen am Relay vorbei. Auf dem Sperrbildschirm steht nur ein neutraler Text, solange du keine Details aktivierst.

## Wenn dein Handy verloren geht

Aktiviere die App-Sperre. Nach fünf Minuten Abwesenheit verlangt Afar beim erneuten Öffnen Face ID, Fingerabdruck oder Gerätecode. Du kannst das Handy jederzeit am Computer im `/afar`-Bereich entfernen. Nach 30 Tagen ohne Nutzung wird ein Gerät automatisch entfernt.

## Weiterführende Informationen

- [SECURITY.md](../../SECURITY.md) beschreibt im Detail, welche Daten die einzelnen Komponenten sehen und wie du eine Sicherheitslücke vertraulich meldest.
- [PRIVACY.md](../../PRIVACY.md) enthält die Datenschutzerklärung, auch für die Chrome-Erweiterung und das Hilfsprogramm.
- [Bedrohungsmodell in der Architekturdokumentation](../dev/architecture.md#threat-model).
