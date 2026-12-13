# Relays

<sub>[English](../relays.md) · [Tiếng Việt](../vi/relays.md) · [简体中文](../zh-CN/relays.md) · [日本語](../ja/relays.md) · [한국어](../ko/relays.md) · [Español](../es/relays.md) · [Português (Brasil)](../pt-BR/relays.md) · **Deutsch** · [Français](../fr/relays.md)</sub>

Für die Verbindung zwischen Handy und Computer musst du auf keinem der Geräte einen Port öffnen. Beide bauen eine ausgehende Verbindung zu einem **Relay** auf. Dieser kleine Server leitet verschlüsselte Nachrichten weiter und bewahrt sie für kurze Zeit in einem verschlüsselten Postfach auf, wenn ein Handy offline ist. Das Relay kann die Inhalte nicht lesen. Prompts, Ausgaben, Dateinamen und Sitzungstitel sind Ende-zu-Ende-verschlüsselt ([Datenschutz und Sicherheit](privacy-security.md)).

## Welches Relay passt?

| Relay | Geeignet für | Kosten | Anleitung |
| --- | --- | --- | --- |
| **Auf diesem Computer mit Tailscale Funnel** (empfohlen) | Eine Person, tägliche Nutzung ohne Server | Kostenloses Tailscale-Konto | [Relay ohne Server](no-server.md) |
| **Eigenes Cloudflare-Relay** | Ein Relay ohne eigenen Server oder Rechner im Dauerbetrieb | Kostenloser Cloudflare-Tarif | [Cloudflare einrichten](deploy.md#dein-cloudflare-konto-mit-afar-einrichten) |
| **Eigener Server** (`afar-core relay serve --team`), privat oder öffentlich | Teams, Büros oder einen Rechner im Dauerbetrieb | Eigener Server | [Selbst gehostetes Relay](self-hosted-relay.md) |
| **Docker** auf einem Computer oder Server | Rechner, auf denen bereits Dienste in Docker laufen | Eigener Rechner | [Docker einrichten](deploy.md#dein-server-oder-ein-ständig-laufender-computer) |
| **Gemeinsames Relay von Afar** (experimentell) | Zum kurzen Ausprobieren | Kostenlos, mit anderen geteilt | Keine Einrichtung nötig |

Für den täglichen Gebrauch empfehlen wir Tailscale Funnel auf deinem eigenen Computer. Das Relay ist kostenlos, gehört dir allein und startet bei jeder Anmeldung automatisch. Du hast zu Hause keinen Server? Afar kann ein Relay in deinem kostenlosen Cloudflare-Konto einrichten. Für ein Team bietet sich ein Relay auf einem Server an, den alle erreichen können.

**Dein Relay gehört dir allein.** Auf diesem Computer können nur lokale Programme Räume anlegen, die das lokale Geheimnis kennen. Richtet Afar ein Cloudflare-Relay ein, speichert es den zugehörigen Zugangsschlüssel auf deinem Computer. Auch ein Server-Relay mit `--team` braucht einen [Zugangsschlüssel](deploy.md#den-zugang-zum-team-relay-mit-einem-schlüssel-beschränken). Handys benötigen ihn nie. Er wird nur gebraucht, wenn ein Computer seinen Raum anlegt.

## Das gemeinsame Relay

Das gemeinsame Relay von Afar ist experimentell und für einen kurzen Test gedacht. Die Kopplung dauert etwa eine Minute, du musst nichts einrichten. Alle teilen sich einen kostenlosen Tarif. Das Relay kann deshalb langsam werden, seine Kapazitätsgrenze erreichen oder zeitweise ausfallen. Jeder Computer erhält ein Tageskontingent. Ist es aufgebraucht, pausiert die Live-Textanzeige auf Handys mit geöffneter App. Sitzungsstatus, Entscheidungen und deine Nachrichten kommen weiter an. Wechsle für den täglichen Gebrauch zu einem eigenen Relay. Deine Handys wechseln automatisch mit, ohne erneuten Scan.

## Relay auswählen oder wechseln

- Beim ersten Aufruf von `/afar` wählst du das Relay, bevor Afar den ersten QR-Code erstellt.
- Später kannst du über `/afar relay` oder die Zeile **Relay** im `/afar`-Bereich einen anderen Verbindungsweg wählen. Afar fragt nach, bevor es etwas ändert.
- Ein bereits laufendes eigenes Relay bindest du mit `/afar relay use <url>` ein. Afar prüft, ob unter der Adresse ein Afar-Relay antwortet, und fragt bei Bedarf nach dessen Zugangsschlüssel. Der Schlüssel bleibt auf diesem Computer gespeichert und wird nur an dieses Relay gesendet.
- `/afar relay reset` stellt die Standardeinstellung wieder her.

Bereits gekoppelte Handys wechseln automatisch mit. Ein neuer Scan ist nicht nötig.

## Mehrere Relays gleichzeitig

Dein Computer kann über mehrere Relays erreichbar sein, etwa im Büro über ein internes Relay und von unterwegs über Tailscale Funnel. `/afar relay add` fügt einen Verbindungsweg hinzu, `/afar relay remove` entfernt ihn. Antwortet das aktuell verwendete Relay nicht mehr, wechselt das Handy zum nächsten, das antwortet.

Auch bei intakter Verbindung misst das Handy die Antwortzeiten. Es wechselt, wenn mindestens zwei aktuelle Messungen zeigen, dass ein anderer Weg höchstens die halbe Antwortzeit braucht und der Unterschied mindestens 300 ms beträgt. Zu einem früheren Weg kehrt es zurück, sobald dessen Antwortzeit höchstens 100 ms über der des aktuellen Wegs liegt. Nach einem Wechsel wegen langer Antwortzeiten wartet das Handy vor einem erneuten Versuch zunächst zehn Minuten, danach jedes Mal länger. So springt es nicht ständig hin und her. Beim Wechsel bleiben die Anzeige, ausstehende Nachrichten und offene Entscheidungen erhalten. Läuft der Datenverkehr über die Direktverbindung, wechselt das Handy nicht wegen der Antwortzeit zu einem anderen Relay. Details für Entwickler: [Verbindungswege über Relays](../dev/relay-paths.md).

## Wenn der Computer ausgelastet ist

Auch bei knappem Arbeitsspeicher, hoher CPU-Last oder einer Claude-Code-Sitzung, die eine Minute oder länger nicht reagiert, soll die Verbindung zum Handy bestehen bleiben:

- Afars Hilfsprogramm beantwortet die Pings des Relays selbst und hält die Verbindung offen, während Claude Code hängt. Nachrichten vom Handy warten, bis Claude Code wieder reagiert. In Ende-zu-Ende-Tests mit 30 und 60 Sekunden langen Unterbrechungen ging keine Nachricht verloren oder kam doppelt an.
- Bleibt eine erwartete Antwort des Relays aus, hält das Handy die Verbindung offen und baut gleichzeitig eine zweite auf. Es nutzt die Verbindung, über die zuerst eine Antwort kommt. Erst wenn auch die zweite das Relay nicht erreicht, wird der Ausfall angezeigt.
- Unter Windows läuft das Relay auf diesem Computer mit höherer Priorität als normal, unter macOS als regulärer Dienst statt als Hintergrunddienst. Damit bleibt es auch erreichbar, wenn du den Computer anderweitig stark beanspruchst. Hast du das Relay schon vor dieser Änderung eingerichtet, gib am Computer einmal `/afar relay update` ein ([Aktualisieren](updating.md)).

## Dein Relay liefert auch die App aus

Dein eigenes Relay stellt auch die Handy-App bereit. Der Kopplungs-QR-Code öffnet Afar unter deiner Adresse, also deinem `*.ts.net`-Namen, deiner Cloudflare-Adresse oder deiner Domain. Afars gehostete App wird dafür nicht benötigt. Bereits gekoppelte Handys funktionieren weiter.

## Die Direktverbindung

Wenn das Netzwerk es zulässt, bauen Handy und Computer zusätzlich eine direkte, ebenfalls Ende-zu-Ende-verschlüsselte WebRTC-Verbindung auf. Solange sie genutzt wird, steht auf der Startseite **Direkt**. Bricht sie ab, schalten die Geräte automatisch auf das Relay zurück. Wie du die Funktion abschaltest, steht unter [Die Direktverbindung](direct-link.md).

## HTTP oder HTTPS

Für den Alltag empfiehlt sich HTTPS. Benachrichtigungen, das Hinzufügen zum Home-Bildschirm, das Scannen in der App und die App-Sperre per Face ID oder Fingerabdruck benötigen HTTPS. In einem privaten Netzwerk kannst du Afar für einen Pilotbetrieb auch über HTTP nutzen. Diese Funktionen entfallen dann ([Im Firmennetz](private-network.md)).
