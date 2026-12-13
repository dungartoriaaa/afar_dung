# Fehlerbehebung

<sub>[English](../troubleshooting.md) · [Tiếng Việt](../vi/troubleshooting.md) · [简体中文](../zh-CN/troubleshooting.md) · [日本語](../ja/troubleshooting.md) · [한국어](../ko/troubleshooting.md) · [Español](../es/troubleshooting.md) · [Português (Brasil)](../pt-BR/troubleshooting.md) · **Deutsch** · [Français](../fr/troubleshooting.md)</sub>

Gib zuerst `/afar doctor` in Claude Code ein. Der Befehl prüft Plugin, Hilfsprogramm und Relay und nennt für jedes erkannte Problem die passende Lösung.

## Installation und Kopplung

| Problem | Lösung |
| --- | --- |
| `Unknown command: /afar` | Die Sitzung lief schon vor der Installation von Afar. Gib `/reload-plugins` ein oder öffne eine neue Sitzung. Fehlt der Befehl weiterhin, prüfe mit `claude plugin list`, ob `afar@afar` aufgeführt ist. |
| Afar meldet, Claude Code sei zu alt | Aktualisiere Claude Code mit `claude update` auf Version 2.1.287 oder neuer. Für die Chrome-Steuerung brauchst du mindestens 2.1.328. |
| Die Handykamera öffnet den QR-Code nicht | Öffne Afar auf dem Handy und tippe auf **Code scannen**. Oder gib `/afar pair link` ein und öffne den Link. |
| Der sechsstellige Code wird abgelehnt | Nach drei falschen Eingaben, einem zweiten Scan oder drei Minuten endet der Kopplungsversuch. Mit `/afar` erhältst du einen neuen QR-Code. |
| Nach dem Hinzufügen zum Home-Bildschirm fragt das iPhone erneut nach der Kopplung | Die App auf dem Home-Bildschirm speichert ihre Kopplung separat. Kopple das iPhone dort noch einmal. |

## Verbindung

| Problem | Lösung |
| --- | --- |
| Das Handy meldet, der Computer sei offline | Claude Code muss auf dem Computer geöffnet sein, im Terminal oder in Claude Desktop. Mit `/afar keep-on` bleibt der Computer auch bei geschlossenen Fenstern erreichbar. |
| Der Computer schläft | Auch Claude Code pausiert. Deine Nachrichten warten verschlüsselt, bis der Computer wieder aufwacht. |
| Der Live-Text stockt, aber Entscheidungen kommen an | Dein Tageskontingent auf dem gemeinsamen Relay ist aufgebraucht. Dieses experimentelle Relay ist zum kurzen Ausprobieren gedacht. Wechsle mit `/afar relay` zu einem [eigenen Relay](relays.md). |
| **Nicht mehr gekoppelt** | Der Computer hat das Gerät entfernt oder die Kopplung wurde zurückgesetzt. Tippe auf **Neu koppeln** und scanne einen neuen Code. |
| Eine Claude-Desktop-Sitzung antwortet nicht | Lass Claude Desktop geöffnet. Eine ruhende Sitzung wacht auf, sobald du ihr eine Nachricht sendest. Geschieht das nicht, aktualisiere Claude Desktop. |
| Das Handy bleibt auf dem Relay und zeigt nie **Direkt** an | Das Netzwerk lässt keine Direktverbindung zu. Über das Relay kannst du Afar weiter wie gewohnt nutzen. Mehr unter [Die Direktverbindung](direct-link.md). |
| In der Statuszeile steht **Langsame Verbindung** | Der Computer braucht mehr als drei Sekunden für seine Antwort. Sind mehrere Relays eingerichtet, wechselt das Handy selbstständig zu einem schnelleren ([Mehrere Relays gleichzeitig](relays.md#mehrere-relays-gleichzeitig)). Läuft das Relay auf diesem Computer, gib dort nach dem Update einmal `/afar relay update` ein, damit es die höhere Priorität erhält. |

## Benachrichtigungen

| Problem | Lösung |
| --- | --- |
| Es kommen überhaupt keine Benachrichtigungen | Öffne die App über HTTPS. Ein reines HTTP-Relay kann keine Benachrichtigungen senden. |
| Auf dem iPhone fehlen Benachrichtigungen | Du brauchst mindestens iOS 16.4. Öffne Afar über den Home-Bildschirm und erlaube Benachrichtigungen in den App-Einstellungen. In einem Safari-Tab kommen sie nicht an. |
| Während der Arbeit am Computer kommen keine Benachrichtigungen | Das ist vorgesehen. Solange du am Computer aktiv bist, benachrichtigt Afar das Handy nicht. |

## Relays

| Problem | Lösung |
| --- | --- |
| `No Afar relay answers at ...` | Der Computer erreicht die Adresse nicht. Prüfe sie mit `curl <address>/v1/info`. |
| Das Relay fragt erneut nach dem Schlüssel | Es hat den von Afar gespeicherten Schlüssel abgelehnt. Gib auf Nachfrage den aktuellen Schlüssel ein oder wiederhole `/afar relay use <url>`. |
| Tailscale Funnel startet nicht | Melde dich bei Tailscale an und erlaube HTTPS und Funnel für dein Tailnet, wenn die Seite danach fragt ([Anleitung](no-server.md)). |
| Das selbst gehostete Relay funktioniert nicht | Siehe [Fehlerbehebung beim eigenen Relay](self-hosted-relay.md#fehlerbehebung). |

## Chrome

| Problem | Lösung |
| --- | --- |
| Das Popup der Erweiterung zeigt **Nicht verbunden** | Führe `/afar chrome connect` erneut aus. Prüfe, ob du die Erweiterung aus dem dort genannten Ordner geladen hast. |
| Claude nutzt das falsche Profil | Nenne das gewünschte Profil, etwa „Nutze mein Profil Work“. Claude wechselt dorthin und nutzt dieses Profil künftig als Standard auf dem Computer. |

## Weitere Hilfe

Öffne ein [Issue](https://github.com/nk-batman21/afar/issues) mit der Ausgabe von `/afar doctor`, deinem Betriebssystem, der Ausgabe von `claude --version` und der Angabe, ob du Claude Code im Terminal oder in Claude Desktop nutzt. Entferne vorher private Angaben. Sicherheitsprobleme meldest du vertraulich über [SECURITY.md](../../SECURITY.md).
