<div align="center">

<img src="../../design/brand/afar-app-icon.svg" width="84" alt="Afar-Symbol">

# Afar

### Claude Code auf deinem Handy. Claude in deinem Chrome.

Verfolge deine Sitzungen live, gib Tool-Aufrufe frei und sende von überall Prompts.<br>
Lass Claude in den Chrome-Profilen arbeiten, in denen du bereits angemeldet bist.<br>
Keine zusätzliche Anmeldung auf dem Handy oder in Chrome. Ende-zu-Ende-verschlüsselt, kostenlos und Open Source.

[![Lizenz: MIT](https://img.shields.io/badge/license-MIT-0E7C6F)](../../LICENSE)
[![Claude Code 2.1.287+](https://img.shields.io/badge/Claude%20Code-2.1.287%2B-0E7C6F)](#faq)
[![Windows | macOS | Linux](https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Linux-0E7C6F)](#erste-schritte)
[![9 Sprachen](https://img.shields.io/badge/app-9%20languages-0E7C6F)](../de/phone-app.md)

<sub>[English](../../README.md) · [Tiếng Việt](README.vi.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · **Deutsch** · [Français](README.fr.md)</sub>

<br>

<picture>
  <source media="(max-width: 600px)" srcset="https://raw.githubusercontent.com/nk-batman21/afar/media/hero-tall.webp">
  <source srcset="../../docs/media/screens/hero.webp" type="image/webp">
  <img src="../../docs/media/screens/hero.png" width="100%" alt="Afar im Desktop-Browser und auf dem Handy. Beide zeigen dieselbe Sitzung von Claude Code auf DEV-LAPTOP mit zwei von vier erledigten Punkten auf der Checkliste, der bearbeiteten Datei src/cart.ts und der Frage „Befehl ausführen?“ zu npm run migrate:dev. Zur Wahl stehen Ja, Ja und nicht erneut fragen sowie Nein.">
</picture>

**[Erste Schritte](#erste-schritte)** · [Fernsteuerung](#fernsteuerung-vom-handy) · [Chrome](#claude-in-deinem-chrome) · [Datenschutz](#datenschutz-und-sicherheit) · [Dokumentation](../de/README.md) · [FAQ](#faq) · [Website](https://nk-batman21.github.io/afar/de/)

</div>

<br>

## Warum Afar

- **Direkt in deinen Sitzungen.** Eine eigene App musst du dafür nicht starten. Afar ist ein Plugin für Claude Code und läuft in den Sitzungen, die du ohnehin startest, ob im Terminal, in Claude Desktop oder per SSH auf einem Server.
- **Keine zusätzliche Anmeldung auf dem Handy oder in Chrome.** Du brauchst kein Afar-Konto. Auf dem Handy genügt die Kopplung mit deinem Computer, und Claude Code bleibt wie gewohnt angemeldet. Claude nutzt dein Chrome-Profil. Auf Websites, bei denen du schon angemeldet bist, musst du dich deshalb nicht erneut anmelden. Die Erweiterung hat kein eigenes Konto.
- **Mit deinem Computer gekoppelt.** Scanne einen QR-Code und gib sechs Ziffern am Computer ein. Nur die von dir freigegebenen Handys und Browser sehen die Sitzungen dieses Computers.
- **Ende-zu-Ende-verschlüsselt.** Dein Computer verschlüsselt Prompts, Ausgaben, Dateinamen und Sitzungstitel. Das Relay leitet die verschlüsselten Daten weiter.
- **Keine offenen Ports, kein VPN.** Der Computer baut nur ausgehende Verbindungen auf. So bleibt auch ein Laptop zu Hause oder ein Server hinter NAT erreichbar.
- **Dein Browser auf deinem Computer.** Claude arbeitet in deinen eigenen Chrome-Profilen auf diesem Computer, in einer eigenen Tabgruppe und ohne Vermittlung über die Cloud.

## Fernsteuerung vom Handy

Starte am Schreibtisch eine längere Aufgabe und steuere sie unterwegs vom Handy aus weiter. Auf dem Handy siehst du live, was im Terminal passiert, und kannst Rückfragen von Claude Code mit denselben Optionen beantworten.

<p align="center">
  <img src="https://raw.githubusercontent.com/nk-batman21/afar/media/hero-wide.webp" width="100%" alt="Kurze Animation: Claude arbeitet am Computer weiter, während auf dem Handy dieselbe Sitzung live mitläuft. Ein Befehl wartet auf Freigabe und wird am Handy bestätigt.">
</p>

<table>
<tr>
<td width="33%" valign="top"><img src="../../docs/media/screens/phone-home.webp" alt="Die Startseite auf DEV-LAPTOP zeigt zwei Sitzungen unter Braucht dich und fünf unter Zuletzt. Das Projekt site ist aufgeklappt. Unten steht das Eingabefeld für eine neue Sitzung."><br><b>Jede Sitzung live verfolgen.</b> Auf jedem gekoppelten Computer stehen zuerst die Sitzungen, die dich brauchen, danach die letzten Sitzungen nach Projekt.</td>
<td width="33%" valign="top"><img src="../../docs/media/screens/phone-thread.webp" alt="Eine laufende Sitzung mit einem Plan, einem Codeblock, einer bearbeiteten Datei mit +6 -4, einer ausgeführten Migration, zwei von vier erledigten Punkten auf der Checkliste und Claudes gerade eintreffender Antwort."><br><b>Claude bei der Arbeit zusehen.</b> Antworten erscheinen, während Claude sie schreibt. Du siehst, was in jedem Schritt passiert, und bei Änderungen auch den Diff.</td>
<td width="33%" valign="top"><img src="../../docs/media/screens/phone-approve.webp" alt="Für npm run migrate:dev ist eine Freigabe nötig. Tippe auf Ja, um den Befehl einmal zu erlauben. Halte die zweite Option gedrückt, um die Regel für dieses Projekt zu speichern, oder wähle Nein."><br><b>Von überall freigeben.</b> Du bekommst dieselben Optionen im selben Wortlaut wie in der Abfrage von Claude Code. Wer zuerst antwortet, entscheidet, egal ob am Handy oder am Computer.</td>
</tr>
<tr>
<td valign="top"><img src="../../docs/media/screens/phone-composer.webp" alt="Das Plus-Menü im Eingabefeld enthält Foto hinzufügen, Datei hinzufügen (Speicherort: uploads/ im Projektordner) und Slash-Befehle."><br><b>Mehr als Text senden.</b> Fotos und Dateien bis 25 MB landen in <code>uploads/</code> im Projekt. Gib <code>/</code> ein, um die Befehle anzuzeigen.</td>
<td valign="top"><img src="../../docs/media/screens/phone-model.webp" alt="Das Modellmenü zeigt Standard (empfohlen) mit Opus 5.5, das ausgewählte Opus 5.5, Fable 5.2, Sonnet 5.5 und Haiku 5.5. Unter Weitere Modelle stehen Opus 5.5 1M und Opus im Planmodus."><br><b>Dieselben Einstellungen.</b> Modell, Aufwand und Berechtigungsmodus, die Kontextnutzung und jedes Limit deines Tarifs mit dem Tag, an dem es zurückgesetzt wird.</td>
<td valign="top"><img src="../../docs/media/screens/phone-new-session.webp" alt="Die Ansicht Wo starten auf DEV-LAPTOP mit den Optionen zum Wählen eines Ordners und Neuer Ordner sowie einer Liste von Projekten mit ihren Pfaden."><br><b>Neue Sitzungen starten.</b> Wähle ein Projekt oder einen Ordner und einen Modus. Hänge bei Bedarf Dateien an die erste Nachricht an. Inaktive Sitzungen in Claude Desktop werden reaktiviert, sobald du tippst.</td>
</tr>
</table>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../../docs/media/screens/desktop-dark.webp">
  <img src="../../docs/media/screens/desktop-light.webp" width="100%" alt="Afar im Desktop-Browser. Links stehen die Sitzungen nach Projekt gruppiert. In der Mitte wartet ein Befehl in der geöffneten Sitzung auf Freigabe. Rechts zeigt der Bereich Umgebung Kontext und Limits, die Checkliste, geänderte Dateien und Aktionen für die Sitzung.">
</picture>

<p align="center"><sub>Auf einem großen Bildschirm bietet Afar eine Desktop-Ansicht mit Sitzungen in der Seitenleiste, der Unterhaltung in der Mitte sowie Umgebung und Dateien rechts.</sub></p>

### Was du damit machen kannst

| | |
| --- | --- |
| **Zusehen** | Live-Sitzungsliste pro Computer, laufend eintreffende Antworten, Tool-Schritte, Diffs, Checklisten, Hintergrundagenten und -befehle sowie geänderte Dateien. Ältere Nachrichten werden beim Hochscrollen nachgeladen. |
| **Entscheiden** | Aufrufe mit denselben Optionen wie in Claude Code zulassen oder ablehnen, einschließlich der Option, künftig nicht erneut zu fragen. Beantworte Claudes Fragen oder gib einen Plan frei. Fehler und Zeitüberschreitungen führen nie zu einer Freigabe. |
| **Prompts senden** | Nachrichten, Fotos, Dateien und Slash-Befehle. Mit **Aktuelle Antwort stoppen** beendest du den laufenden Durchgang wie mit Esc im Terminal. Wenn du eine Nachricht sendest, während Claude arbeitet, kommt sie wie eine im Terminal eingegebene Nachricht in die Warteschlange. Du kannst eine Nachricht auch sprechen, dein eigener Computer macht daraus Text, und dir eine Antwort vorlesen lassen. |
| **Starten und verwalten** | Starte neue Sitzungen in einem beliebigen Projekt, im Terminal oder in Claude Desktop. Du kannst Sitzungen anheften, umbenennen, archivieren, wiederherstellen und löschen. |
| **Auf dem Laufenden bleiben** | Push-Mitteilungen, wenn Claude dich braucht oder fertig ist. App-Sperre mit Face ID, Fingerabdruck oder Gerätecode. |

Alle Ansichten erklärt der [Leitfaden zur Handy-App](../de/phone-app.md).

### Was am Computer bleibt

Afar nutzt nur die Funktionen, die Claude Code und Claude Desktop für Plugins bereitstellen.

- **Modus einer laufenden Terminal-Sitzung.** Vom Handy aus kannst du nur zu **Planen** wechseln. Eine Sitzung in Claude Desktop unterstützt alle Modi, die Desktop anbietet (ab Claude Code 2.1.335). Beim Wechsel in einen Modus mit weniger Rückfragen bittet Desktop am Computer um Bestätigung.
- **Modi für neue Sitzungen.** Bei Terminal-Sitzungen stehen **Auto** und **Berechtigungen umgehen** erst zur Wahl, nachdem du sie einmal in Claude Code bestätigt hast. Claude Desktop startet vom Handy aus Sitzungen höchstens im Modus der Sitzung, in der Afar läuft. **Nicht fragen** steht dabei nie zur Wahl.
- **Einstellungen, Plugins, MCP-Server und Anmeldung.** Befehle, die diese ändern, und der Befehl `/login` laufen nur am Computer. Auch das Leeren des Kontexts und die Verwendung von Ultraplan bei der Planfreigabe sind nur am Computer möglich.
- **Befehle, die eine Ansicht im Terminal öffnen**, etwa `/usage`, `/cost` und `/stats`, stehen am Handy nicht zur Wahl. Auf dem Handy gibt es eine eigene Nutzungsansicht. Gib nur `/plan` ein, um in den Planmodus zu wechseln.
- **Eine Nachricht aus der Warteschlange zurückholen.** Ab Claude Code 2.1.335 geht eine Nachricht, die du während eines laufenden Durchgangs sendest, sofort bei Claude Code ein. **Bearbeiten** und **Entfernen** erscheinen daher nur, solange Afar die Nachricht auf dem Computer noch zurückhält.
- **Sitzungen im Terminal archivieren.** Das Archiv gibt es nur in Claude Desktop. Um eine Sitzung zu löschen, die gerade arbeitet, musst du sie zuerst am Computer beenden.
- **Den vorsichtigen Modus für Chrome** kannst du nur am Computer ein- oder ausschalten.

## Claude in deinem Chrome

Bitte Claude, eine Seite zu prüfen, einen Ablauf durchzuklicken oder ein Formular auszufüllen. Claude arbeitet auf deinem Computer in dem Chrome-Profil, das du auswählst, mit deinen vorhandenen Anmeldungen und einer eigenen Tabgruppe. Jeder Schritt und jeder Screenshot erscheint in der Sitzung, am Computer wie auf dem Handy.

<picture>
  <source srcset="../../docs/media/chrome/at-work.webp" type="image/webp">
  <img src="../../docs/media/chrome/at-work.png" width="100%" alt="Links zeigt Chrome eine blaue Tabgruppe namens Preise prüfen mit zwei Tabs von Claude, der geöffneten Preisseite und dem geöffneten Popup von Afar Browser Link mit dem Status Verbunden. Rechts zeigt Afar jeden Browser-Schritt aus derselben Sitzung von Claude Code: das gewählte Profil, die aufgerufene Seite, den Klick auf Jährlich und zwei Screenshots.">
</picture>

<table>
<tr>
<td width="33%" valign="top"><img src="../../docs/media/screens/phone-chrome.webp" alt="Eine Sitzung auf dem Handy zeigt, wie Claude das Chrome-Profil Work wählt, example.com/pricing öffnet, einen Screenshot erstellt, auf Jährlich klickt und einen weiteren Screenshot erstellt."></td>
<td width="33%" valign="top"><img src="../../docs/media/chrome/popup.png" alt="Das Popup von Afar Browser Link zeigt Verbunden, In Claudes Tabgruppe, Claudes Tabgruppen nach Sitzung, die Schalter Voller DevTools-Zugriff und Vorsichtiger Modus sowie Claude in diesem Browser stoppen."></td>
<td width="33%" valign="top"><img src="../../docs/media/chrome/hand-over.png" alt="Das Popup in einem selbst geöffneten Tab. Wähle die Sitzung Checkout-Ablauf reparieren und klicke auf Claude diesen Tab nutzen lassen."></td>
</tr>
<tr>
<td valign="top"><b>Jeder Schritt in der Sitzung.</b> Du siehst das gewählte Profil, die aufgerufenen Seiten, Klicks, Formulare und Screenshots.</td>
<td valign="top"><b>Alles im Popup der Erweiterung.</b> Claudes Tabgruppe pro Sitzung, die Schalter Voller DevTools-Zugriff und Vorsichtiger Modus sowie die Schaltfläche Claude in diesem Browser stoppen.</td>
<td valign="top"><b>Einen Tab übergeben.</b> Wähle in einem bereits geöffneten Tab die Sitzung aus und übergib ihn mit einem Klick. Der Tab wird der Tabgruppe dieser Sitzung hinzugefügt.</td>
</tr>
</table>

- **Keine zusätzliche Anmeldung.** Die Sitzungen, die du in diesem Profil auf deinen Websites geöffnet hast, bleiben aktiv. Die Erweiterung hat kein eigenes Konto und verlangt keine Anmeldung.
- **Claude wählt das Profil und sagt dir, welches.** Nenne ein Profil („Nutze mein Profil Work“), um es auf diesem Computer als Standard festzulegen.
- **Deine Tabs bleiben deine.** Claude nutzt seine eigene Tabgruppe und verschiebt deine Tabs nie. Wenn du in einem Tab tippst, den Claude gerade nutzt, wartet es, bis du ihm den Tab zurückgibst.
- **Du behältst die Kontrolle.** Passwörter, Codes und Kartennummern gibst du selbst ein. Wenn du den standardmäßig ausgeschalteten vorsichtigen Modus aktivierst, fragt er vor dem Aufrufen einer neuen Website und vor Klicks nach, die etwas senden, löschen oder eine Zahlung auslösen.
- **Alles läuft lokal.** Die Erweiterung kommuniziert nur mit Afar auf demselben Computer. Die Verbindung läuft weder über einen Server noch über die Cloud.

Einrichtung und alle Regeln findest du in [Chrome](../de/chrome.md).

## Erste Schritte

### Installieren

Du brauchst Claude Code 2.1.287 oder neuer (`claude --version`). Claude Desktop bringt bereits eine neuere Version mit.

```sh
claude plugin marketplace add nk-batman21/afar
claude plugin install afar@afar
```

Öffne eine neue Sitzung in Claude Code oder gib in einer bereits geöffneten Sitzung `/reload-plugins` ein. Du kannst Claude auch einfach bitten: „Installiere das Afar-Plugin aus nk-batman21/afar“. Wenn du einen anderen Agenten oder eine andere Shell nutzt, lies [Afar mit einem KI-Agenten einrichten](../de/agents.md) oder verweise den Agenten auf [llms.txt](../../llms.txt).

### Handy koppeln

Gib `/afar` ein. Beim ersten Mal fragt Afar, wie dein Handy diesen Computer erreichen soll. Drück **Enter** für die empfohlene Variante ([welche ist das?](#wie-dein-handy-deinen-computer-erreicht)). Scanne den QR-Code mit dem Handy und gib dann den sechsstelligen Code vom Handy am Computer ein.

Füge Afar auf dem iPhone zum Home-Bildschirm hinzu (Teilen, **Zum Home-Bildschirm**) und kopple es von dort aus. Mitteilungen funktionieren auf dem iPhone nur in der App vom Home-Bildschirm. Für einen Desktop-Browser gibt `/afar pair link` einen Link zur einmaligen Verwendung aus.

### Chrome verbinden

Optional kannst du Claude bitten: „Verbinde mein Chrome“. Claude richtet das Hilfsprogramm ein und zeigt dir, welchen Ordner du einmal pro Profil in `chrome://extensions` laden musst ([Anleitung](../de/chrome.md#einmal-pro-chrome-profil-einrichten)).

Falls etwas hakt, gib `/afar doctor` ein. Der Befehl prüft die Installation, das Hilfsprogramm und das Relay und sagt dir, was du beheben kannst. Mehr dazu unter [Erste Schritte](../de/getting-started.md).

## Wie dein Handy deinen Computer erreicht

Handy und Computer verbinden sich über ein Relay, das nur verschlüsselte Nachrichten sieht. Wenn das Netz es zulässt, bauen sie eine direkte verschlüsselte Verbindung auf und umgehen das Relay ([Direktverbindung](../de/direct-link.md)).

| Relay | Geeignet für | Einrichtung |
| --- | --- | --- |
| **Auf diesem Computer mit Tailscale Funnel** (empfohlen) | Tägliche Nutzung ohne eigenen Server | `/afar relay`. Melde dich einmal kostenlos bei Tailscale an. Afar erledigt den Rest ([Anleitung](../de/no-server.md)) |
| **Dein eigenes Cloudflare-Relay** | Kostenloser Tarif ohne eigenen Server | Gib `/afar relay` ein, wähle Cloudflare und melde dich einmal an ([Anleitung](../de/deploy.md#dein-cloudflare-konto-mit-afar-einrichten)) |
| **Dein eigener Server**, privat oder öffentlich | Ein Team oder ein Computer, der ständig läuft | `afar-core relay serve --team` mit einem Zugangsschlüssel, per HTTP im LAN oder per HTTPS hinter Caddy ([Schritt für Schritt](../de/self-hosted-relay.md)) |
| **Das gemeinsame Relay von Afar** (experimentell) | Zum kurzen Ausprobieren | Keine Einrichtung nötig. Da alle das Relay gemeinsam nutzen, kann es langsam oder zeitweise nicht erreichbar sein |

Auf deinem eigenen Relay können nur deine Computer Räume anlegen. Auf diesem Computer schützt ein lokales Geheimnis den Zugang, bei Cloudflare und auf deinem Server ein Zugangsschlüssel.

Mehr dazu unter [Relays](../de/relays.md).

## Datenschutz und Sicherheit

- **Das Relay kann deine Sitzungen nicht lesen.** Es sieht IP-Adressen, Zeitpunkte, Nachrichtengrößen und welches Handy mit welchem Computer kommuniziert. Die Inhalte bleiben verschlüsselt.
- **Afar speichert wenig.** Ein verschlüsseltes Postfach hält Nachrichten für ein Handy vor, das offline ist. Die meisten bleiben einen Tag erhalten, offene Entscheidungen eine Woche.
- **Du gibst jedes Gerät frei.** Zum Koppeln brauchst du den QR-Code und musst den sechsstelligen Code am Computer eingeben. Du kannst ein Handy jederzeit von beiden Seiten entkoppeln.
- **Keine Claude-Zugangsdaten.** Afar liest deine OAuth-Tokens und API-Schlüssel nie, sendet sie nie und leitet sie nie weiter. Es ruft auch selbst kein Modell auf.
- **Das Handy bietet nur an, was der Computer anbietet.** Um die Option zum dauerhaften Speichern einer Freigaberegel zu wählen, musst du sie kurz gedrückt halten. Den Wechsel in einen Modus mit weniger Rückfragen bestätigst du am Computer.

Alle Details findest du in [Datenschutz und Sicherheit](../de/privacy-security.md). Wie du eine Sicherheitslücke meldest, steht in [SECURITY.md](../../SECURITY.md).

## Aktualisieren

Afar sucht einmal täglich nach einer neuen Version. Sobald eine verfügbar ist, erscheint ein Hinweis am Computer und in der Handy-App. Gib `/afar update` ein, tippe auf dem Handy auf **Aktualisieren** oder bitte Claude: „Aktualisiere Afar.“ Afar aktualisiert das Plugin und lädt jede offene Sitzung neu, sobald sie nichts mehr verarbeitet. Auch das Hilfsprogramm, das Relay auf diesem Computer und die Chrome-Erweiterung werden aktualisiert. Deine Kopplungen, Sitzungen und Einstellungen bleiben erhalten. Mehr dazu unter [Aktualisieren](../de/updating.md).

## Befehle

| Befehl | Funktion |
| --- | --- |
| `/afar` | Öffnet den Afar-Bereich mit QR-Code und Kopplungscode, Geräten, Einrichtung und Konten |
| `/afar pair link` | Erstellt einen einmalig nutzbaren Kopplungslink für einen Browser |
| `/afar doctor` | Prüft alles und sagt dir, was zu beheben ist |
| `/afar relay` | Wählt oder wechselt das Relay. Mit `/afar relay update` aktualisierst du das Relay auf diesem Computer sofort |
| `/afar keep-on` / `keep-off` | Steuert, ob dieser Computer erreichbar bleibt, wenn alle Fenster von Claude Code geschlossen sind |
| `/afar chrome connect` | Lässt Claude deine Chrome-Profile nutzen |
| `/afar account` | Konten in Claude Code auflisten, hinzufügen und wechseln |
| `/afar hide` / `show` | Blendet eine Sitzung auf deinen Handys aus oder wieder ein |
| `/afar update` | Aktualisiert Afar sofort |
| `/afar voice on` | Spracheingabe in der Handy-App, auf diesem Computer in Text umgewandelt; `/afar voice off` entfernt sie |

Du musst diese Befehle selten eintippen. Sag einfach „Kopple mein Handy“, „Verbinde mein Chrome“ oder „Lass das weiterlaufen, während ich weg bin“.

## FAQ

### Was kostet es?

Nichts. Afar steht unter der MIT-Lizenz und ruft selbst keine Modelle auf. Ein Prompt vom Handy nutzt Claude genauso, als hättest du ihn am Computer eingegeben.

### Brauche ich ein Konto?

Du brauchst kein Afar-Konto und musst dich weder auf dem Handy noch in der Chrome-Erweiterung anmelden. Claude Code bleibt wie bisher angemeldet. Claude nutzt dein Chrome-Profil, in dem du bei deinen Websites bereits angemeldet bist. Ein Tailscale- oder Cloudflare-Konto brauchst du nur, wenn du das jeweilige Relay wählst.

### Welche Versionen von Claude Code werden unterstützt?

2.1.287 oder neuer, im Terminal und in Claude Desktop. Die Chrome-Steuerung braucht 2.1.328 oder neuer. Um den Modus einer Sitzung in Claude Desktop vom Handy aus zu wechseln oder **Jetzt senden** zu verwenden, brauchst du 2.1.335 oder neuer.

### Was unterscheidet Afar von Remote Control?

Remote Control von Claude Code läuft über dein Claude-Konto und zeigt Sitzungen auf jedem Gerät, auf dem du damit angemeldet bist. Afar koppelt jeden Computer mit den Geräten, die du freigibst, und lässt dich Chrome auf diesem Computer steuern. Auf dem Handy brauchst du dafür keine Anmeldung.

### Was passiert, wenn mein Computer im Ruhezustand ist?

Dann pausiert auch Claude Code. Nachrichten, die du in der Zwischenzeit sendest, warten verschlüsselt und kommen an, sobald der Computer wieder läuft.

### Kann ich einen Computer tagelang laufen lassen und nur das Handy nutzen?

Ja. Gib `/afar keep-on` ein, damit der Computer auch bei geschlossenen Fenstern von Claude Code erreichbar bleibt. Lass ihn wach und steuere ihn vom Handy aus. Starte Claude Code auf einem Server in `tmux`. Siehe [Server per SSH](../de/server.md).

### Muss ich die Afar-Befehle lernen?

Nein. Afar bringt Skills mit. Du kannst einfach sagen: „Kopple mein Handy“, „Verbinde mein Chrome“ oder „Ich gehe nach Hause. Lass das weiterlaufen.“ Claude fragt dich am Computer, bevor es eine Einstellung wie das Relay ändert. Du übernimmst nur die Schritte, die deine Mitwirkung brauchen, etwa den QR-Code zu scannen oder die Chrome-Erweiterung hinzuzufügen.

### Bekommt mein Handy meinen Code zu sehen?

Das Handy zeigt, was in der Sitzung erscheint. Dazu gehören Antworten, Tool-Schritte mit ihren Ausgaben, Diffs, Bilder und die Projektdateien im Dateibereich. Alles ist Ende-zu-Ende-verschlüsselt.

### Was wird getestet und wo?

Die Plugin-Tests laufen mit Claude Code 2.1.287 und 2.1.335. Dazu kommen die Testsuiten für Handy-App, Protokoll, Relay, Hilfsprogramm und Erweiterung. Die Handy-App wird in Headless-Chromium und Headless-WebKit bei Handy- und Desktop-Breite in allen neun Sprachen geprüft. Live-Sitzungen wurden unter Linux mit Claude Code 2.1.341 über ein selbst gehostetes Relay geprüft. Die Sitzungswerkzeuge von Claude Desktop werden mit nachgebildeten Schnittstellen geprüft. Für die jüngsten Änderungen stehen Tests auf einem physischen iPhone und unter macOS noch aus.

Weitere Antworten findest du unter [Häufige Fragen](../de/faq.md). Bei Problemen hilft [Fehlerbehebung](../de/troubleshooting.md) oder der Befehl `/afar doctor`.

## Dokumentation

- **Anleitungen** · [Erste Schritte](../de/getting-started.md) · [Handy-App](../de/phone-app.md) · [Chrome](../de/chrome.md) · [Relays](../de/relays.md) · [Konten](../de/accounts.md) · [Server per SSH](../de/server.md) · [Aktualisieren](../de/updating.md) · [Häufige Fragen](../de/faq.md) · [Fehlerbehebung](../de/troubleshooting.md) · [Datenschutz und Sicherheit](../de/privacy-security.md)
- **Für Entwickler** · [Architektur](../dev/architecture.md) · [Protokoll](../dev/architecture.md#protocol) · [Tests](../dev/testing.md) · [Releases](../dev/releasing.md)
- **Alle Anleitungen in neun Sprachen** · [Dokumentationsübersicht](../de/README.md)

## Mitwirken

Fehlermeldungen, Korrekturen und Tests helfen am meisten. Öffne für eine neue Funktion zuerst ein Issue, denn der Funktionsumfang von Afar bleibt bewusst klein. Melde Sicherheitsprobleme über [SECURITY.md](../../SECURITY.md).

```sh
pnpm install
pnpm typecheck
pnpm test
```

Lies [CONTRIBUTING.md](../../CONTRIBUTING.md) und [Tests](../dev/testing.md), bevor du einen Pull Request öffnest.

## Lizenz

[MIT](../../LICENSE). Afar ist ein unabhängiges Projekt. Anthropic war weder an der Entwicklung beteiligt noch unterstützt Anthropic das Projekt.

Die folgenden beiden Bitten des Autors sind keine Lizenzbedingungen. Frag ihn bitte, bevor du Afar in einem eigenen Produkt oder Dienst einsetzt. Lies den vollständigen Quellcode hier im Repository und verzichte darauf, die Builds von Afar mit KI-Tools zu dekompilieren oder per Reverse Engineering zu analysieren.
