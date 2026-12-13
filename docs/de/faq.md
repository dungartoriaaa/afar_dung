# Häufige Fragen zu Claude Code auf dem Handy und im eigenen Chrome-Browser

<sub>[English](../faq.md) · [Tiếng Việt](../vi/faq.md) · [简体中文](../zh-CN/faq.md) · [日本語](../ja/faq.md) · [한국어](../ko/faq.md) · [Español](../es/faq.md) · [Português (Brasil)](../pt-BR/faq.md) · **Deutsch** · [Français](../fr/faq.md)</sub>

Wie lässt sich Claude Code unterwegs bedienen? Wie kann Claude im eigenen Browser arbeiten? Hier findest du Antworten für Afar und die passenden Anleitungen zum Nachlesen.

## Auf dem Handy

### Wie bestätige ich Berechtigungsanfragen von Claude Code auf dem Handy?

Installiere Afar und kopple dein Handy einmal mit dem Computer. Die Anleitung dazu findest du unter [Erste Schritte](getting-started.md). Bei jeder Anfrage siehst du auf dem Handy dieselben Optionen wie in Claude Code, einschließlich „Yes, and don't ask again for ...“, wenn Claude Code eine Regel für die Anfrage vorschlägt. Du kannst am Handy oder am Computer antworten. Die erste Antwort zählt. Bei einem Fehler oder einer Zeitüberschreitung wird nichts automatisch genehmigt. Auch Fragen von Claude kannst du am Handy beantworten und Pläne dort freigeben. Mehr dazu unter [Freigaben](phone-app.md#freigaben).

### Wie bekomme ich eine Benachrichtigung, wenn Claude Code auf mich wartet oder fertig ist?

Afar benachrichtigt dich auf dem gekoppelten Handy, wenn Claude eine Entscheidung braucht oder einen Durchgang beendet. Solange du am Computer arbeitest, bleibt das Handy still. Die Handy-App muss über HTTPS erreichbar sein. Auf dem iPhone brauchst du iOS 16.4 oder neuer. Füge die App zum Home-Bildschirm hinzu, öffne sie von dort aus und kopple dein iPhone einmal in der App. Mehr unter [Benachrichtigungen](phone-app.md#benachrichtigungen).

### Kann ich Sitzungen von Claude Code in Claude Desktop vom Handy aus steuern?

Ja. Afar läuft in den Sitzungen von Claude Code im Terminal und in Claude Desktop. Das Handy zeigt beide an. Solange Claude Desktop geöffnet ist, kannst du eine ruhende Sitzung mit einer Nachricht wieder aktivieren.

### Brauche ich für Afar ein bestimmtes Claude-Abo? Funktioniert es auch mit einem API-Schlüssel?

Afar ist kostenlos und hat kein eigenes Abo. Es greift weder auf die Anmeldedaten von Claude Code noch auf Tokens oder API-Schlüssel zu. Afar läuft direkt in Claude Code. Für einen Prompt vom Handy verwendet Claude Code daher dieselbe Anmeldung wie bei einer Eingabe am Computer.

### Gibt es eine Alternative zu Claude Code Remote Control?

Afar ist eine. Remote Control setzt ein Claude-Abo voraus, unterstützt keine API-Schlüssel und läuft über dein Claude-Konto. Deshalb erscheint eine Sitzung auf allen Geräten, die dort angemeldet sind ([Dokumentation von Claude Code](https://code.claude.com/docs/en/remote-control)). Afar koppelt dein Handy per QR-Code und 6-stelligem Code mit genau einem Computer, ohne Claude-Login auf dem Handy. Nachrichten sind Ende-zu-Ende-verschlüsselt und laufen über ein Relay, das du selbst betreiben kannst. Du kannst auch beides nutzen.

### Kann ich am Handy eine Sitzung starten, Fotos senden oder Slash-Befehle verwenden?

Ja. Unter **Neue Sitzung** wählst du Ordner, Modell und Berechtigungsmodus. Über die Plustaste hängst du ein Foto oder eine Datei an. Gib `/` ein, um die integrierten Befehle zu sehen, die sich am Handy verwenden lassen. Dazu kommen deine eigenen Befehle und Skills sowie die des Projekts. Mehr dazu in der [Anleitung zur Handy-App](phone-app.md).

### Kann ich am Handy einen Plan freigeben oder in den Planungsmodus wechseln?

Ja. Du kannst Claudes Plan am Handy freigeben. Möchtest du bei der Freigabe den Kontext leeren oder Ultraplan wählen, erledigst du das am Computer. Eine laufende Terminalsitzung kannst du am Handy auf **Planen** umstellen. Wenn du in Claude Desktop Claude Code 2.1.335 oder neuer verwendest, kannst du jeden Modus wählen, den Desktop für diese Sitzung anbietet. Wenn der neue Modus weniger Rückfragen stellt, bestätigst du den Wechsel erst am Handy und gibst ihn anschließend am Computer frei.

### Wie stoppe ich Claude vom Handy aus, wenn die Sitzung hängt?

Tippe auf die Stopptaste. Sie beendet den laufenden Durchgang wie Esc im Terminal. Befehle, die Claude im Hintergrund gestartet hat, laufen weiter. Unter [Agenten](phone-app.md#agenten) kannst du die Ausgabe jedes Befehls ansehen und ihn bei Bedarf stoppen.

### Wie bleibt Claude Code unterwegs erreichbar, wenn ich alle Fenster am Computer schließe?

Gib `/afar keep-on` ein oder bitte Claude: „Lass das weiterlaufen, während ich weg bin.“ Dann kannst du vom Handy aus Sitzungen starten oder fortsetzen, auch wenn alle Fenster von Claude Code geschlossen sind. Lass den Computer eingeschaltet und wach. Geht er in den Ruhezustand, pausiert Claude Code. Deine Nachrichten warten verschlüsselt, bis er wieder aufwacht. Mehr dazu unter [Den Computer erreichbar halten](getting-started.md#computer-erreichbar-halten).

### Was passiert mit meiner Sitzung in Claude Code, wenn mein Handy die Verbindung verliert?

Das Handy verbindet sich automatisch neu und lädt neue Nachrichten nach. Nachrichten, die an dein Handy gehen, während es offline ist, warten in einem verschlüsselten Postfach. Die meisten bleiben dort bis zu einem Tag, Anfragen, die auf deine Entscheidung warten, bis zu einer Woche. Die Unterhaltung bleibt auf dem Computer, sodass ältere Nachrichten beim Hochscrollen nachgeladen werden. Mehrere Handys und Browser können die Sitzungen auf demselben Computer gleichzeitig verfolgen. Mehr unter [Datenschutz und Sicherheit](privacy-security.md).

### Kann ich Claude Code auf einem Server ohne Bildschirm per SSH starten und vom Handy aus bedienen?

Ja. Installiere Afar auf dem Server und starte Claude Code in `tmux`. Gib `/afar` ein und scanne den QR-Code im Terminal oder kopple einen Browser per Link. Wenn du das SSH-Fenster schließt, läuft die Sitzung weiter und bleibt vom Handy aus bedienbar. Mehr unter [Server per SSH](server.md).

### Brauche ich ein VPN, offene Ports oder einen eigenen Server?

Nein. Der Computer baut nur ausgehende Verbindungen zu einem Relay auf. Das Relay leitet verschlüsselte Nachrichten weiter und kann sie nicht lesen. Du kannst ein eigenes Relay auf deinem Computer über Tailscale Funnel betreiben, in deinem Cloudflare-Konto oder auf deinem Server. In allen drei Fällen gehört es dir allein. Für einen kurzen Test gibt es das experimentelle gemeinsame Relay von Afar. Mehr unter [Relays](relays.md).

## Im eigenen Chrome-Browser

### Wie kann Claude Code mein Chrome-Profil mit den bestehenden Logins nutzen?

Bitte Claude: „Verbinde mein Chrome“, oder gib `/afar chrome connect` ein. Lade die Erweiterung Afar Browser Link in jedem gewünschten Profil einmal über den **Entwicklermodus**. Claude kann dann in diesem Profil auf den Websites arbeiten, bei denen du bereits angemeldet bist. Du musst dich dort nicht erneut anmelden und brauchst kein Konto für die Erweiterung. Mehr dazu unter [Chrome](chrome.md).

### Gibt es eine Alternative zu Claude in Chrome ohne zusätzlichen Login?

Ja, die Chrome-Steuerung von Afar. Claude in Chrome setzt ein Claude-Abo voraus, und die Erweiterung meldet sich mit demselben claude.ai-Konto an wie Claude Code ([Dokumentation von Claude Code](https://code.claude.com/docs/en/chrome)). Die Erweiterung von Afar hat kein Konto: Sie spricht nur mit Claude Code auf demselben Computer und nutzt das Chrome-Profil, das du nennst. Erforderlich ist Claude Code 2.1.328 oder neuer.

### Wie lege ich fest, welches Chrome-Profil Claude verwendet?

Nenne das Profil, etwa „Verwende mein Profil Arbeit“. Es wird auf diesem Computer zum Standard. Claude zeigt in der Sitzung an, welches Profil ausgewählt wurde.

### Können mehrere Claude-Sitzungen gleichzeitig Chrome nutzen, ohne dass ihre Tabs durcheinandergeraten?

Ja. Jede Sitzung bekommt eine eigene Tabgruppe. Claude verschiebt deine eigenen Tabs nicht und schließt sie nur auf deinen Wunsch. Wenn du in einem Tab tippst, den Claude gerade nutzt, wartet Claude, bis du den Tab wieder übergibst.

### Funktioniert Afar auch in Microsoft Edge oder Brave?

Getestet ist Afar in Google Chrome. Das Hilfsprogramm registriert sich auch für Microsoft Edge und Brave. Du kannst die Erweiterung dort mit denselben Schritten im Entwicklermodus laden. Tests in diesen beiden Browsern stehen noch aus.

### Wie verhindere ich riskante Aktionen von Claude in meinem Browser?

Claude ist angewiesen, dir die Eingabe von Passwörtern, Einmalcodes und Kartennummern zu überlassen. Aktiviere **Vorsichtiger Modus** für das Profil. Dann fragt Afar nach, bevor Claude eine neue Website öffnet oder auf eine Schaltfläche zum Bezahlen, Senden oder Löschen klickt, und lehnt Eingaben in solche Felder ab. Im Popup der Erweiterung kannst du Claude in diesem Browser sofort stoppen.

## Konten

### Wie nutze ich mehrere Konten für Claude Code auf einem Computer und wechsle zwischen ihnen?

Mit `/afar account add Personal` fügst du ein Konto hinzu. Anmeldung und Einstellungen bleiben für jedes Konto getrennt. `/afar account Personal` öffnet für dieses Konto ein Terminal im selben Projekt. Du kannst Claude auch bitten: „Öffne dieses Projekt mit meinem persönlichen Konto.“ Mehr dazu unter [Konten](accounts.md).

### Wie übertrage ich eine Unterhaltung auf ein anderes Konto für Claude Code?

Mit `/afar sessions` siehst du die Unterhaltungen deiner anderen Konten. Wähle eine aus, um sie in das aktuelle Konto zu kopieren oder zu verschieben. Auf dem Handy öffnest du die Sitzungsoptionen und wählst **Auf anderem Konto fortsetzen**.

## Du kommst nicht weiter?

Gib `/afar doctor` ein oder lies die [Fehlerbehebung](troubleshooting.md).
