# Mehrere Claude-Code-Konten

<sub>[English](../accounts.md) · [Tiếng Việt](../vi/accounts.md) · [简体中文](../zh-CN/accounts.md) · [日本語](../ja/accounts.md) · [한국어](../ko/accounts.md) · [Español](../es/accounts.md) · [Português (Brasil)](../pt-BR/accounts.md) · **Deutsch** · [Français](../fr/accounts.md)</sub>

Du kannst auf einem Computer mehrere Claude-Code-Konten nutzen, etwa ein privates und ein berufliches, und mit jedem davon Sitzungen öffnen. Jedes Konto hat einen eigenen Profilordner. So bleiben Anmeldungen und Einstellungen getrennt.

## Befehle

| Eingabe in Claude Code | Wirkung |
| --- | --- |
| `/afar account` | Zeigt deine Konten mit Bezeichnung, E-Mail-Adresse und Organisation. Das aktive Konto ist markiert. |
| `/afar account add Personal` | Legt ein Konto an und öffnet ein Terminal mit dem neuen Profil. Dort meldest du dich mit `/login` an. |
| `/afar account Personal` | Öffnet für dieses Projekt ein neues Terminal unter dem gewählten Konto. Die aktuelle Sitzung läuft weiter. |
| `/afar sessions` | Zeigt Unterhaltungen aus deinen anderen Konten, die du hier fortsetzen kannst. |

Auch der `/afar`-Bereich hat einen Reiter für Konten. Oder bitte Claude einfach: „Öffne dieses Projekt mit meinem privaten Konto.“

## Eine Sitzung übergeben

Mit `/afar sessions` siehst du die Unterhaltungen aus deinen anderen Konten. Wähle eine aus. Du hast zwei Möglichkeiten:

- **Copy** kopiert die Unterhaltung. Das Original bleibt erhalten.
- **Move** verschiebt sie. Afar prüft die Kopie, bevor es das Original entfernt, und behält eine Sicherung.

Bevor du eine Unterhaltung aus einem Organisationskonto verschiebst, fragt Afar nach. Anschließend setzt du die Unterhaltung unter dem aktuellen Konto fort.

Auf dem Handy findest du in den Sitzungsoptionen **Auf anderem Konto fortsetzen**. Der Computer öffnet dann im Projekt ein neues Terminal und setzt die Unterhaltung dort fort.

## Umgang mit Zugangsdaten

Afar liest, kopiert oder versendet deine Claude-Zugangsdaten nie. Für jedes Konto meldest du dich im zugehörigen Profilordner mit `/login` direkt in Claude Code an. Mehr dazu unter [Datenschutz und Sicherheit](privacy-security.md).

Für Entwickler: [Umgebungen und Konten](../dev/environments.md).
