# Chrome

<sub>[English](../chrome.md) · [Tiếng Việt](../vi/chrome.md) · [简体中文](../zh-CN/chrome.md) · [日本語](../ja/chrome.md) · [한국어](../ko/chrome.md) · [Español](../es/chrome.md) · [Português (Brasil)](../pt-BR/chrome.md) · **Deutsch** · [Français](../fr/chrome.md)</sub>

Claude Code kann auf deinem Computer in Chrome arbeiten, in dem Profil, das du auswählst, und mit deinen bestehenden Anmeldungen. Claude kann einen offenen Tab lesen, eine Folge von Klicks ausführen, ein Formular ausfüllen, Screenshots machen oder die Konsolenfehler und Netzwerkanfragen einer Seite prüfen. Gib deinen Auftrag am Computer oder auf dem Handy. Die einzelnen Schritte und Screenshots erscheinen in der Sitzung.

Du brauchst Claude Code ab Version 2.1.328, im Terminal oder in Claude Desktop.

<picture>
  <source srcset="../media/chrome/at-work.webp" type="image/webp">
  <img src="../media/chrome/at-work.png" width="100%" alt="Links Chrome mit der blauen Tabgruppe „Preise prüfen“ und Claudes zwei Tabs. Die Preisseite ist offen. Afar Browser Link meldet „Verbunden“. Rechts dieselbe Claude-Code-Sitzung in Afar mit dem gewählten Profil, der geöffneten Seite, dem Klick auf die Jahrespreise und zwei Screenshots.">
</picture>

## So sieht es aus

<table>
<tr>
<td width="33%" valign="top"><img src="../media/screens/phone-chrome.webp" alt="Eine Sitzung auf dem Handy: Claude hat das Chrome-Profil Work gewählt, example.com/pricing geöffnet, einen Screenshot gemacht, die Jahrespreise angeklickt und einen weiteren Screenshot gemacht."></td>
<td width="33%" valign="top"><img src="../media/chrome/popup.png" alt="Das Popup von Afar Browser Link zeigt „Verbunden“, den aktuellen Tab in Claudes Tabgruppe und die Tabgruppen der einzelnen Sitzungen. Darunter stehen „Voller DevTools-Zugriff“, „Vorsichtiger Modus“ und „Claude in diesem Browser stoppen“."></td>
<td width="33%" valign="top"><img src="../media/chrome/hand-over.png" alt="Das Popup in einem selbst geöffneten Tab: Sitzung „Checkout-Ablauf reparieren“ wählen und auf „Claude diesen Tab nutzen lassen“ klicken."></td>
</tr>
<tr>
<td valign="top"><b>Jeder Schritt in der Sitzung.</b> Auf dem Computer und auf dem Handy siehst du das gewählte Profil, jede besuchte Seite, jeden Klick, jedes Formular und die Screenshots.</td>
<td valign="top"><b>Das Popup der Erweiterung.</b> Hier siehst du Claudes Tabgruppen nach Sitzung, kannst den vollen DevTools-Zugriff und den vorsichtigen Modus umschalten oder Claude in diesem Browser sofort stoppen.</td>
<td valign="top"><b>Einen Tab übergeben.</b> Wähle in einem bereits offenen Tab die Sitzung aus und bestätige mit einem Klick. Der Tab gehört jetzt zur Gruppe dieser Sitzung.</td>
</tr>
</table>

## Einmal pro Chrome-Profil einrichten

1. Bitte Claude: „Verbinde mein Chrome“, oder gib `/afar chrome connect` ein. Dein Auftrag reicht als Bestätigung. Afar lädt das Hilfsprogramm herunter, vergleicht seinen SHA-256-Hash mit dem hinterlegten Wert und nennt dir den Ordner mit der Erweiterung Afar Browser Link:
   - Windows: `%LOCALAPPDATA%\Afar\extension`
   - macOS: `~/Library/Application Support/Afar/extension`
   - Linux: `~/.local/state/afar/extension`
2. Öffne im gewünschten Chrome-Profil `chrome://extensions` und aktiviere den **Entwicklermodus**.
3. Klicke auf **Entpackte Erweiterung laden** und wähle den angegebenen Ordner.
4. Probiere es aus: „Öffne example.com und lies mir den Seitentitel vor“ oder „Warum ist mein Tab auf localhost:3000 leer?“

## Wenn Afar aktualisiert wird

Chrome aktualisiert Erweiterungen, die im Entwicklermodus geladen wurden, nicht selbst. Das übernimmt Afar. Nach einem Afar-Update schreibt die nächste Claude-Code-Sitzung die neue Version in den bisherigen Ordner der Erweiterung und fordert sie auf, sich neu zu laden. Du brauchst dafür nichts zu tun. Meldet Claude, dass die Erweiterung zu alt ist, um sich selbst neu zu laden, öffne in diesem Profil `chrome://extensions` und klicke bei **Afar Browser Link** einmal auf den Pfeil zum Neuladen.

## Welches Profil Claude verwendet

Claude wählt das Profil ohne Rückfrage. Nennst du ein Profil („Nutze mein Profil Work“), hat es Vorrang. Sonst nutzt Claude das Standardprofil dieses Computers. Gibt es keines, nimmt Claude das verbundene Profil, zu dessen Tab du zuletzt gewechselt bist. Als letzte Möglichkeit wählt Claude das zuletzt verbundene Profil. Sind mehrere verbunden, erfährst du, welches Claude gewählt hat und wie du wechselst. Ein ausdrücklich genanntes Profil wird auf diesem Computer zum Standard für spätere Sitzungen. In derselben Sitzung kann Claude Tabs aus allen verbundenen Profilen nutzen, etwa in einem Profil eine Seite lesen und in einem anderen ein Formular ausfüllen.

## Was du selbst bestimmst

- **Standardmäßig entscheidet Claude.** Afar stellt keine zusätzlichen Rückfragen. Vor einem unumkehrbaren Schritt, den du nicht beauftragt hast, etwa Senden, Bezahlen oder Löschen, fragt Claude bei dir nach.
- **Vorsichtiger Modus.** Dieser Modus ist für jedes Chrome-Profil separat verfügbar und zunächst ausgeschaltet. Du aktivierst ihn am Computer mit `/afar chrome careful on`, im Dashboard oder im Popup der Erweiterung. Vom Handy aus ist das nicht möglich. Danach fragt Afar, bevor Claude eine neue Website öffnet oder auf etwas klickt, das Daten sendet, löscht oder ein Formular abschickt. Für diese Fälle kannst du **Always allow** wählen. Vor einer Zahlung oder einer Änderung an der Kontosicherheit fragt Afar jedes Mal.
- **Passwörter und Codes.** Afar weist Claude an, Felder für Passwörter, Einmalcodes oder Kartennummern nie auszufüllen. Claude nennt dir das Feld und überlässt die Eingabe dir oder deinem Passwortmanager. Im vorsichtigen Modus blockiert Afar diese Felder zusätzlich selbst.
- **Deine Tabs bleiben unter deiner Kontrolle.** Claudes Tabs bleiben bis zum Ende der Sitzung in einer eigenen Gruppe. Deine Tabs schließt Claude nur auf deinen Wunsch und verschiebt sie nie. Tippst du in einem Tab, den Claude gerade nutzt, wartet Claude, bis du den Tab über die Erweiterung zurückgibst.
- **Debugging-Werkzeuge** wie Konsole, Netzwerkanalyse und Seitenskripte brauchen die Option **Voller DevTools-Zugriff**. Du kannst sie im Popup der Erweiterung abschalten.
- **Deine Berechtigungsregeln gelten weiterhin.** Eine Sperrregel in den Einstellungen von Claude Code, etwa `mcp__afar__browser_eval` in `permissions.deny`, blockiert das jeweilige Tool. Sieht eine Regel eine Rückfrage vor, erscheint sie am Computer.
- **Nur lokal.** Claude erreicht ausschließlich Chrome auf diesem Computer. Die Verbindung läuft ohne Cloud-Dienst.

## Befehle

| Befehl | Wirkung |
| --- | --- |
| `/afar chrome connect` | Hilfsprogramm und Erweiterung einrichten oder die Verbindung wiederherstellen |
| `/afar chrome status` | Verbundenes Profil, vorsichtigen Modus und dauerhaft erlaubte Aktionen anzeigen |
| `/afar chrome careful on` / `off` | Vorsichtigen Modus für ein Profil ein- oder ausschalten |
| `/afar chrome stop` | Verbindung beenden. In der Erweiterung geht das mit **Claude in diesem Browser stoppen**. |
| `/afar chrome forget <site>` / `all` | Eine oder alle dauerhaften Freigaben des vorsichtigen Modus entfernen |

Technische Details findest du unter [Chrome-Anbindung](../dev/chrome-link.md) und [Architektur](../dev/architecture.md#local-chrome-control).
