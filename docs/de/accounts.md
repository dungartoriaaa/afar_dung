# Mehrere Claude-Code-Konten

<sub>[English](../accounts.md) · [Tiếng Việt](../vi/accounts.md) · [简体中文](../zh-CN/accounts.md) · [日本語](../ja/accounts.md) · [한국어](../ko/accounts.md) · [Español](../es/accounts.md) · [Português (Brasil)](../pt-BR/accounts.md) · **Deutsch** · [Français](../fr/accounts.md)</sub>

Du kannst auf einem Computer mehrere Claude-Code-Konten nutzen, etwa ein privates und ein berufliches, und mit jedem davon Sitzungen öffnen. Jedes Konto hat einen eigenen Profilordner. So bleiben Anmeldungen und Einstellungen getrennt.

## Befehle

| Eingabe in Claude Code | Wirkung |
| --- | --- |
| `/afar account` | Zeigt deine Konten mit Bezeichnung, E-Mail-Adresse und Organisation. Das aktive Konto ist markiert. |
| `/afar account add Personal` | Legt ein Konto an und öffnet ein Terminal mit dem neuen Profil. Dort meldest du dich mit `/login` an. |
| `/afar account Personal` | Bringt dieses Gespräch zu diesem Konto: Es geht in einem neuen Terminal dieses Projekts weiter, und diese Sitzung endet, sobald es dort läuft. Bei einem noch nicht angemeldeten Konto öffnet sich zuerst ein Terminal für `/login`. |
| `/afar sessions` | Zeigt Unterhaltungen aus deinen anderen Konten, die du hier fortsetzen kannst. |

Auch der `/afar`-Bereich hat einen Reiter für Konten. Oder bitte Claude einfach: „Öffne dieses Projekt mit meinem privaten Konto.“

## Eine Sitzung übergeben

Mit `/afar sessions` siehst du die Unterhaltungen aus deinen anderen Konten. Wähle eine aus. Du hast zwei Möglichkeiten:

- **Copy** kopiert die Unterhaltung. Das Original bleibt erhalten.
- **Move** verschiebt sie. Afar prüft die Kopie, bevor es das Original entfernt, und behält eine Sicherung.

Bevor du eine Unterhaltung aus einem Organisationskonto verschiebst, fragt Afar nach. Anschließend setzt du die Unterhaltung unter dem aktuellen Konto fort.

Auf dem Handy findest du in den Sitzungsoptionen **Auf anderem Konto fortsetzen**. Der Computer öffnet dann im Projekt ein neues Terminal und setzt die Unterhaltung dort fort.

## Claude Desktop

Claude Desktop hält jeweils nur eine Anmeldung, in seinem Datenordner. In einer Claude-Desktop-Sitzung listet der Konten-Tab die Konten von Claude Desktop selbst:

- **Switch**: Claude Desktop schließt sich und öffnet sich mit dem anderen Konto neu, und dieses Gespräch öffnet sich dort wieder.
- **Add account**: Claude Desktop öffnet sich abgemeldet neu, damit du dich mit dem neuen Konto anmeldest. Das bisherige Konto bleibt erhalten.

Afar legt den Datenordner des aktuellen Kontos unter dessen Namen beiseite und setzt den Ordner des anderen Kontos an seine Stelle. Nichts wird gelöscht, und Afar öffnet nie die Anmeldung in diesen Ordnern. Ordner, die schon neben dem von Claude Desktop beiseitegelegt sind, etwa von einem eigenen Skript, erscheinen ebenfalls.

Ein kleines Fenster zeigt jeden Schritt. Es wartet, bis du Claude Desktop beendest (unter Windows mit Rechtsklick auf das Claude-Symbol neben der Uhr und Quit; unter macOS bittet Afar die App, sich zu beenden), benennt die beiden Ordner um und öffnet Claude Desktop neu. Mit Enter in diesem Fenster kommst du später zum vorherigen Konto zurück.

Das Gespräch öffnet sich von selbst wieder, wenn Claude Code in einem Terminal bei einem Claude-Konto angemeldet ist. Sonst starte eine Sitzung in Claude Desktop, gib `/resume` ein und wähle es aus. Hat dieses Konto Code in Claude Desktop schon benutzt, steht das Gespräch auch in seiner Seitenleiste.

Unter Linux kann Claude Desktop die Anmeldung im Schlüsselbund des Systems (GNOME Keyring oder KDE Wallet) statt im Ordner ablegen. Dann bleibt Claude Desktop nach dem Wechsel womöglich beim selben Konto.

## Umgang mit Zugangsdaten

Afar liest, kopiert oder versendet deine Claude-Zugangsdaten nie. Für jedes Konto meldest du dich im zugehörigen Profilordner mit `/login` direkt in Claude Code an. Mehr dazu unter [Datenschutz und Sicherheit](privacy-security.md).

Für Entwickler: [Umgebungen und Konten](../dev/environments.md).
