# Claude Code auf einem Server im Browser nutzen

<sub>[English](../server.md) · [Tiếng Việt](../vi/server.md) · [简体中文](../zh-CN/server.md) · [日本語](../ja/server.md) · [한국어](../ko/server.md) · [Español](../es/server.md) · [Português (Brasil)](../pt-BR/server.md) · **Deutsch** · [Français](../fr/server.md)</sub>

Jede Person bekommt einen eigenen Linux-Server und meldet sich dort direkt in Claude Code mit ihrem eigenen Claude-Konto an. Mit Afar bedienst du Claude Code auf diesem Server im Browser oder auf dem Handy, ähnlich wie in Claude Desktop. Das Terminal brauchst du nur zur Einrichtung. Deine Sitzungen laufen auf dem Server weiter, auch wenn du den Laptop zuklappst.

Nutze auf deinem Server dein eigenes Claude-Konto und teile deine Zugangsdaten mit niemandem. Afar bekommt weder Anmeldecodes noch Tokens oder Passwörter für Claude zu sehen, speichert sie nicht und gibt sie nicht weiter. Claude Code selbst bleibt unverändert.

Auch Claude Desktop kann über seine SSH-Umgebungen auf einen Server zugreifen. Für Afar reicht ein Browser. Das funktioniert auf jedem Betriebssystem, etwa auf einem Chromebook, einem Laptop mit eingeschränkten Installationsrechten oder einem Handy. Die Sitzungen laufen weiter, wenn der Laptop in den Ruhezustand wechselt.

## Schnellstart mit SSH und tmux

Wenn du Claude Code bereits per SSH auf einem Server nutzt, brauchst du nur das Plugin. Starte Claude Code in `tmux`, damit die Sitzung beim Schließen des SSH-Fensters weiterläuft:

```sh
tmux new -s afar
claude
```

Installiere dort Afar ([erste Schritte](getting-started.md)), gib `/afar` ein und scanne den QR-Code im Terminal. Alternativ kannst du mit `/afar pair link` einen Link erzeugen und ihn im Browser öffnen. Jetzt kannst du das SSH-Fenster schließen und die Sitzung weiter vom Handy aus steuern. Mit `tmux attach -t afar` kehrst du im Terminal zur Sitzung zurück.

Wer den Server ausschließlich im Browser nutzt, braucht Claude Code auch nach der Abmeldung oder einem Neustart. Dafür ist die folgende Einrichtung gedacht.

## Den Server einrichten

1. Setze einen Server mit Ubuntu 22.04, Ubuntu 24.04 oder Debian 12 auf. Richte für die Person, die ihn nutzen wird, ein eigenes Benutzerkonto ein (nicht root). 2 GB Arbeitsspeicher reichen für mehrere gleichzeitige Sitzungen.
2. Melde dich per SSH mit diesem Konto an oder führe in deinem eigenen Konto `sudo -iu <their user>` aus. Starte dann die Einrichtung:

   ```sh
   curl -fsSL https://raw.githubusercontent.com/nk-batman21/afar/main/scripts/afar-server.sh -o afar-server.sh && sh afar-server.sh
   ```

   Diese Adresse verweist auf den aktuellen Stand von `main`. Nutze sie nur zum Ausprobieren. Sobald Afar Versionen veröffentlicht, lade das Skript vom Tag der gewünschten Version herunter und gleiche es vor der Ausführung mit der veröffentlichten Prüfsumme ab. So läuft genau die veröffentlichte Fassung. Die Werte für `<tag>` und `<sha256>` findest du auf der Release-Seite:

   ```sh
   curl -fsSL https://raw.githubusercontent.com/nk-batman21/afar/<tag>/scripts/afar-server.sh -o afar-server.sh &&
     echo '<sha256>  afar-server.sh' | sha256sum -c - && sh afar-server.sh
   ```

   Hat dein Team ein eigenes Relay, ergänze `--relay https://relay.example.com` ([mehrere Server mit einem Relay](#mehrere-server-mit-einem-relay)).

   Das Skript lässt sich erneut ausführen. Es prüft jeden Schritt und ergänzt nur, was fehlt:
   1. Es installiert fehlende Pakete für `curl` und `tmux` mit apt und fragt bei Bedarf nach deinem sudo-Passwort.
   2. Es installiert Claude Code mit dem Installationsprogramm von Anthropic (`https://claude.ai/install.sh`).
   3. Es installiert das Afar-Plugin aus dessen Marketplace (`nk-batman21/afar`). Beim ersten Verbindungsaufbau eines Browsers kommt das Afar-Hilfsprogramm hinzu. Dabei wird es mit der vom Plugin festgelegten Version abgeglichen.
   4. Es hält Claude Code für Afar als systemd-Benutzerdienst `afar-host.service` im Hintergrund am Laufen. Das ist derselbe Dienst, den `/afar keep-on` anlegt. Das Skript aktiviert Linger, damit der Dienst beim Booten startet und nach der Abmeldung weiterläuft. Ohne systemd startet das Skript ihn sofort und ergänzt die crontab des Benutzers um eine Zeile mit `@reboot`.
   5. Es prüft, ob die Person bei Claude Code angemeldet ist. Falls nötig, öffnet es `claude`, damit sie sich einmal mit ihrem eigenen Konto anmeldet (siehe unten).
   6. Es gibt einen einmal gültigen Kopplungslink aus.
3. Schick der Person den Link in einer privaten Nachricht. Er lässt sich innerhalb von 10 Minuten einmal verwenden. Läuft er ab, erzeuge mit `sh afar-server.sh pair-link` in einem Terminal einen neuen. Bei einer SSH-Verbindung ohne Terminal (`ssh` ohne `-t`) weist das Skript auf das fehlende Terminal hin und gibt keinen Link aus. Auch `pair-link` lehnt die Anfrage dann ab.

Richte weitere Server mit demselben Befehl im jeweiligen Benutzerkonto ein. Nur für die Anmeldung brauchst du die Person selbst.

## Mehrere Server mit einem Relay

Ein Team kann alle Server mit demselben Afar-Relay unter seiner eigenen Domain verbinden ([eigenes Relay betreiben](deploy.md#dein-eigenes-relay)), etwa `https://relay.example.com`. Gib die Adresse bei der Einrichtung an:

```sh
sh afar-server.sh --relay https://relay.example.com
```

Alternativ kannst du `AFAR_RELAY_URL` setzen. Im internen Netz ist auch ein Relay über unverschlüsseltes HTTP möglich, etwa `--relay http://10.0.0.5:8787`. Sitzungen und Kopplung sind weiterhin Ende-zu-Ende-verschlüsselt, doch der Zugriffsschlüssel des Relays wird in diesem Netz im Klartext übertragen. Nutze HTTP deshalb nur in einem vertrauenswürdigen Netz.

Hat das Relay einen Zugriffsschlüssel (`RELAY_ACCESS_KEY`, [Zugriffsschlüssel einrichten](deploy.md#den-zugang-zum-team-relay-mit-einem-schlüssel-beschränken)), gib ihn ebenfalls an. Der Worker und `afar-core relay serve` prüfen ihn nur beim Anlegen eines Raums (`POST /v1/rooms` mit `Authorization: Bearer <key>`). In diesem Fall meldet `/v1/info` den Wert `"keyRequired": true`. Fehlt der Schlüssel, lautet die Fehlermeldung `relay-key-required`, bei einem falschen Schlüssel `relay-key-wrong`. Sendet eine Adresse wiederholt falsche Schlüssel, begrenzt das Relay die Versuche pro Stunde. Für die Kopplung, die Verbindung weiterer Handys und alle späteren Aufrufe genügen die Tokens des Raums. Räume, die vor dem Setzen des Schlüssels angelegt wurden, funktionieren weiter. Der Schlüssel hält Fremde davon ab, das Relay neu in Gebrauch zu nehmen. Computer, die dort bereits einen Raum haben, behalten ihren Zugang.

Speichere den Schlüssel in einer Datei, die nur du lesen kannst, und übergib `--relay-key-file <file>`. Du kannst auch vorher `AFAR_RELAY_KEY=<key>` in deiner Shell setzen. Mit `--relay-key <key>` geht es ebenfalls, allerdings können andere Benutzer des Servers die Befehlszeile in der Prozessliste lesen. Schlüssel mit Zeilenumbruch oder einem anderen Steuerzeichen weist das Skript zurück. Es setzt den Schlüssel nur in der Umgebung des Hintergrunddienstes. Dazu schreibt es ihn in eine Unit-Datei, die nur dieser Benutzer lesen kann. Ohne systemd nutzt es `~/.claude/afar-host/host.env` mit denselben Leserechten. In die crontab gelangt der Schlüssel nie. Das Skript gibt ihn weder aus noch als Befehlsargument weiter. Auch im Kopplungslink steht er nicht. Sitzungen, die Claude Code im Hintergrund auf Anfrage des Browsers öffnet, erhalten den Schlüssel nicht in ihrer Umgebung. Das Bash-Werkzeug von Claude hat dort keinen Zugriff darauf. Afar bewahrt ihn in seinem eigenen Speicher beim Token des Raums auf.

Das Skript prüft, ob die Adresse HTTPS verwendet. Unverschlüsseltes `http://` ist für Ziele zulässig, die nur in einem privaten Netz erreichbar sind: Loopback, IPv4 aus 10/8, 172.16/12, 192.168/16, 100.64/10 oder 169.254/16, IPv6 aus fc00::/7 oder fe80::/10, ein Hostname ohne Punkt oder ein Name mit der Endung .local, .lan, .internal, .intranet, .corp, .home.arpa oder .localhost. Außerdem muss `<relay>/v1/info` als Afar-Relay antworten. Schlägt eine Prüfung fehl, nennt das Skript sie in einer Zeile und bricht ab, bevor es Claude Code installiert oder den Dienst einrichtet.

Der Server nutzt dieses Relay von Anfang an. Es gibt keine Rückfrage und keinen Umzug vom gemeinsamen Relay. Liefert das Relay auch die App aus, öffnet der Kopplungslink sie unter dieser Domain. Ein späterer Aufruf ohne `--relay` behält das konfigurierte Relay samt Schlüssel bei. Der Befehl `/afar keep-on` schreibt denselben Dienst aus der Umgebung der aktuellen Sitzung neu. Führe ihn nur in einer Sitzung mit denselben Werten für `AFAR_RELAY_URL` und `AFAR_RELAY_KEY` aus oder starte anschließend dieses Skript erneut.

Von deinem eigenen Computer aus kannst du eine Liste von Servern und Benutzerkonten abarbeiten:

```sh
for target in alice@ba-server-1.example.com bob@qa-server-2.example.com; do
  ssh "$target" 'umask 077; cat > .afar-relay-key' < relay-key.txt
  ssh -t "$target" "curl -fsSL https://raw.githubusercontent.com/nk-batman21/afar/v0.1.0/scripts/afar-server.sh -o afar-server.sh &&
    echo '7b8c411227da89200df34c6b8f31e32b0349032a3a9d60d6aa0a173b6375d921  afar-server.sh' | sha256sum -c - &&
    sh afar-server.sh --relay https://relay.example.com --relay-key-file .afar-relay-key; rm -f .afar-relay-key"
done
```

Der Schlüssel gelangt über die verschlüsselte Standardeingabe von SSH in eine Datei, die nur der jeweilige Benutzer lesen kann. Auf keinem der beiden Computer steht er in der Befehlszeile.

Jeder Durchlauf gibt zum Schluss den Kopplungslink des Servers aus. Schick ihn der zugehörigen Person. Steht kein Terminal zur Verfügung (`ssh` ohne `-t`), zeigt das Skript die Anleitung zur Anmeldung an. Es startet keine Anmeldung und erzeugt keinen Link. Die Person kann sich später mit `claude` anmelden und in einem Terminal mit `sh afar-server.sh pair-link` einen frischen Link erzeugen.

## Im Büro per Relay, unterwegs per Tailscale

Ein Server kann gleichzeitig auf zwei Wegen erreichbar sein. Im Büro nutzen die Geräte das Firmen-Relay unter einer privaten Adresse. Von außerhalb ist derselbe Server ohne VPN per Tailscale Funnel unter `https://<name>.<tailnet>.ts.net` erreichbar. Du kannst das Relay über ein oder mehrere Tailscale-Konten veröffentlichen. Jedes Konto bildet eine Identität mit eigener Adresse. Alle Wege führen zu denselben Sitzungen. Kennt ein Gerät mehrere Wege und einer antwortet nicht mehr, wechselt es innerhalb weniger Sekunden zum nächsten ([Verbindungswege zum Relay](../dev/relay-paths.md)).

1. Speichere den Zugriffsschlüssel des Firmen-Relays in einer Datei, die nur du lesen kannst. Starte das Skript in einem Terminal (`ssh -t`) und gib das Relay sowie einmal `--tailscale` je Konto an:

   ```sh
   umask 077; printf '%s\n' '<access key>' > ~/.afar-relay-key
   sh afar-server.sh --relay http://10.0.0.5:8788 --relay-key-file ~/.afar-relay-key --tailscale afar --tailscale work
   ```

2. Für jede Identität gibt das Skript eine eigene Anmeldeseite für Tailscale aus. Öffne jede Seite selbst und melde dich mit dem zugehörigen Konto an. Ein kostenloses Konto reicht. Wer die Seite zuerst öffnet, erhält den Knoten. Gib sie deshalb niemals weiter. Wenn Tailscale danach fragt, aktiviere HTTPS und Funnel mit der angebotenen Schaltfläche. Afar setzt die Einrichtung selbst fort. Jede Adresse steht anschließend allen gekoppelten Geräten zur Verfügung.
3. Du kannst den Status jeder Identität prüfen und ihre Anmeldeseite erneut anzeigen lassen:

   ```sh
   sh afar-server.sh tailscale work      # in a session: /afar net list, /afar net add work, /afar net remove work
   ```

4. Erstelle für jedes Gerät einen eigenen Kopplungslink:

   ```sh
   sh afar-server.sh pair-link                # through the company relay, for devices in the office
   sh afar-server.sh pair-link --via work     # through the identity "work", for someone outside
   sh afar-server.sh pair-link --each         # one link per way in
   ```

   Ein Gerät erfährt bei der Kopplung auch die anderen Wege. So bleibt ein Büro-Laptop zu Hause verbunden.
5. Verwende außerhalb einer Sitzung `sh afar-server.sh path add http://10.0.0.6:8788 --relay-key-file <file>`, um später ein weiteres Relay hinzuzufügen. Mit `path remove <address>` entfernst du einen Weg, mit `path list` listest du die Wege auf. In einer Sitzung geht das Hinzufügen mit `/afar relay add <address>` oder im Afar-Bereich über **Add a path** in der Zeile **Relay**.

Du kannst das Skript erneut ausführen, ohne funktionierende Verbindungen zu ändern. Namen bestehen aus Kleinbuchstaben, Ziffern und Bindestrichen. Sie sind in der Adresse und in öffentlichen Zertifikatsprotokollen sichtbar. Verwende deshalb weder Personennamen noch den Namen des Servers. Jede Identität läuft als eigener systemd-Benutzerdienst, die erste als `afar-net.service`, jede weitere als `afar-net-<name>.service`. Alle veröffentlichen dasselbe Relay am Loopback-Port des Servers. Der Befehl `/afar doctor` zeigt die Identitäten, ihre Adressen und das Ablaufdatum ihrer Schlüssel.

## Aus dem Quellcode installieren

Kann der Server GitHub nicht erreichen oder möchtest du eine eigene Version bauen, erstelle die folgenden Dateien einmal und kopiere sie auf die Server:

- `afar-src.tar.gz`: Erstelle das Quellarchiv mit `git archive --format=tar.gz -o afar-src.tar.gz HEAD`. Es enthält bereits die gebaute Datei `plugin/hooks/register.js`.
- `afar-core` für Linux, einschließlich Handy-App und Erweiterung: Führe `pnpm -C packages/protocol build && pnpm -C web build && pnpm -C extension build` aus und danach `cargo build --release -p afar-core --target x86_64-unknown-linux-musl` oder wie beim Release `cargo zigbuild`.
- `afar-net` für Linux: Führe im Verzeichnis `net/` den Befehl `CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -tags ts_omit_logtail -ldflags "-s -w" -o afar-net .` aus.

Melde dich auf jedem Server mit dem Konto an, das ihn später nutzt. Lege die Dateien in einem Ordner dieses Kontos ab, in den niemand sonst schreiben kann, und starte die Einrichtung aus dem entpackten Quellcode:

```sh
mkdir -p ~/afar-pilot/src && cd ~/afar-pilot
tar -xzf afar-src.tar.gz -C src && chmod 755 afar-core afar-net
sh src/scripts/afar-server.sh --marketplace ~/afar-pilot/src --core-bin ~/afar-pilot/afar-core --net-bin ~/afar-pilot/afar-net \
  --relay http://10.0.0.5:8788 --relay-key-file ~/.afar-relay-key --tailscale afar
```

- `--marketplace <folder>` (oder `AFAR_SERVER_MARKETPLACE`) installiert das Plugin aus einem Ordner mit `.claude-plugin/marketplace.json`. Lass den Ordner an seinem Platz, denn Claude Code liest das Plugin direkt von dort. Zum Aktualisieren entpackst du ein neueres Archiv darüber oder in einen neuen Ordner und führst das Skript mit diesem Ordner erneut aus. Ist das Repository vom Server aus erreichbar, funktioniert auch `owner/repo`.
- Mit `--core-bin <path>` und `--net-bin <path>` (oder `AFAR_CORE_BIN` und `AFAR_NET_BIN`) gibst du Claude Code im Hintergrund die absoluten Pfade zum Afar-Hilfsprogramm und zum Tailscale-Knoten. Das Skript lehnt Programme ab, die dieser Benutzer nicht ausführen kann oder die andere verändern oder ersetzen könnten. Für diese Programme ist keine Referenz zur Prüfung hinterlegt. Auf einem Computer mit Bildschirm führt Afar das über `AFAR_CORE_BIN` angegebene Hilfsprogramm erst aus, wenn die Person im Afar-Bereich auf **Use it** drückt. Auf einem Server ohne diesen Bereich gilt die Angabe von `--core-bin` in der Befehlszeile des Skripts als Bestätigung. Das Skript bittet Claude Code im Hintergrund über dessen privaten Ordner (`~/.claude/afar-host/links`, wie bei `pair-link`), die Zustimmung zu speichern. Der Prozess übernimmt sie ausschließlich für den Pfad, den sein eigener Dienst angibt. Anschließend startet das Skript den Prozess einmal neu, damit er das Hilfsprogramm sofort nutzt. Stammt der Pfad nur aus der Umgebung, wird er zwar in den Dienst übernommen, die Ausführung gilt damit aber nicht als genehmigt. Die mit `--tailscale` eingerichteten Identitäten und das von ihnen auf dem Server veröffentlichte Relay verwenden die Programme unter den angegebenen Pfaden.
- Bei einem Durchlauf ohne diese Optionen bleiben die bisherigen Pfade im Dienst erhalten. Der Befehl `/afar keep-on` baut den Dienst aus der Sitzungsumgebung neu auf. Dabei gehen die Pfade verloren. Führe auf einem solchen Server stattdessen das Skript erneut aus.

## Den Server nutzen

1. **Melde dich einmal an.** Fordert das Skript dich dazu auf, starte `claude` auf dem Server. Bei Bedarf kann die Person, die ihn verwaltet, die SSH-Sitzung für dich öffnen. Folge den ersten Schritten, melde dich mit deinem eigenen Claude-Konto an und gib `/exit` ein. Die Anmeldung läuft direkt in Claude Code, ohne Beteiligung von Afar. Für eine spätere erneute Anmeldung reicht `claude auth login`.
2. **Öffne den Link** in dem Browser, den du nutzen möchtest (Chrome, Edge, Safari oder Firefox). Vergleiche den angezeigten Servernamen und den Schlüssel mit den Angaben aus der Einrichtung. Gib dem Browser einen Namen und wähle **Diesen Browser koppeln**.
3. **Starte eine Sitzung.** Wähle **Neue Sitzung**, suche einen Projektordner aus oder lege einen an und schreibe deine erste Nachricht. Fragt Claude Code vor dem Ausführen eines Befehls oder vor einer Dateiänderung nach, siehst du die Frage im Browser. Du kannst den Laptop jederzeit zuklappen. Die Sitzungen laufen auf dem Server weiter und du kannst sie auf jedem gekoppelten Handy oder Browser fortsetzen.

Möchtest du auch dein Handy nutzen, lass dir einen weiteren Link schicken und öffne ihn auf dem Handy. Jeder Link koppelt genau einen Browser oder ein Handy.

## Einen Browser entfernen

Öffne in der Browser-App die **Einstellungen**. Entferne unter **Mit *Servername* gekoppelte Geräte** den Browser, den du nicht mehr nutzt. Per Link gekoppelte Browser tragen den Hinweis **Per Link gekoppelt**. Diese Information erscheint auch unter `/afar` auf dem Server. Wer den Server verwaltet, kann dort `claude` starten, `/afar` eingeben und **Devices** öffnen.

## Wie der Kopplungslink geschützt ist

- **Der Link ist geheim.** Wer ihn vor Ablauf zuerst öffnet, kann einen Browser koppeln und damit Claude Code auf dem Server nutzen. Schick ihn deshalb nur als private Nachricht. Die Eingabe eines Codes auf dem Server entfällt.
- **Einmal verwendbar.** Das Relay akzeptiert nur eine erste Kontaktaufnahme. Nach dem ersten Browser beendet der Server die Kopplung. Beim zweiten Öffnen erscheint die Meldung, dass der Link schon verwendet wurde. Sieht die vorgesehene Person diesen Hinweis, ist der Link in fremde Hände geraten. Entferne den unbekannten Browser wie oben beschrieben und fordere einen neuen Link an.
- **Kurz gültig.** Nach 10 Minuten verschwindet der Link vom Relay und vom Server. Ein älteres Relay ohne eigene Unterstützung für Kopplungslinks erlaubt 5 Minuten. Auf dem Link stehen dann 4 Minuten.
- **Begrenzte Zahl von Versuchen.** Pro Server dürfen gleichzeitig zwei Links offen sein. Das Relay erlaubt pro Server bis zu drei Kopplungstickets beliebiger Art und begrenzt außerdem die Versuche je Adresse.
- **Öffnen allein koppelt kein Gerät.** Eine Linkvorschau im Chat oder ein Sicherheitsscanner, der die Seite lädt, sendet keine Kopplungsanfrage. Der Browser zeigt erst den Servernamen, den Schlüssel und das Relay an. Die Kopplung beginnt mit dem Druck auf die Schaltfläche. Das Geheimnis steht im `#`-Teil des Links, den Browser nie an den Server senden.
- **Nur das jeweilige Benutzerkonto kann einen Link anfordern, und nur im Terminal.** Der Befehl `pair-link` schreibt die Anfrage in einen Ordner, den nur dieser Benutzer öffnen kann (`~/.claude/afar-host/links`, Modus 700). Claude Code prüft das im Hintergrund, bevor es antwortet. Der Befehl verlangt für Ein- und Ausgabe ein Terminal. Ein Prozess dieses Benutzers ohne Terminal, etwa das Bash-Werkzeug von Claude, kann ihn also nicht einfach ausführen.
- **Jede Kopplung per Link ist sichtbar.** Prozesse unter demselben Benutzerkonto könnten Claude Code im Hintergrund dennoch um einen Link bitten, beispielsweise nach einer Prompt Injection in einer Sitzung. Deshalb schreibt jede Kopplung per Link eine Zeile nach `~/.claude/afar-host/paired-by-link.log` auf dem Server und einen Hinweis in die Sitzung, die den Link erstellt hat (`/afar pair link`). Alle bereits gekoppelten Handys und Browser zeigen „Ein neues Gerät wurde per Link gekoppelt: *Gerätename*“, bis du den Hinweis schließt. Wenn du den Namen nicht kennst, entferne das Gerät.
- Nach der Kopplung sind alle Daten Ende-zu-Ende-verschlüsselt, genau wie bei einem per QR-Code gekoppelten Handy ([Architektur](../dev/architecture.md#crypto-and-pairing)).

## Fehlerbehebung

| Was du siehst | Was du tun kannst |
| --- | --- |
| `Afar's background Claude Code did not answer` | Prüfe `systemctl --user status afar-host` und `journalctl --user -u afar-host -n 50`. Führe zur Reparatur erneut `sh afar-server.sh` aus. |
| Laut Browser ist der Link abgelaufen oder bereits verwendet | Fordere mit `sh afar-server.sh pair-link` einen neuen Link an. Hast du den vorherigen nicht selbst verwendet, entferne den unbekannten Browser. |
| Laut Browser stimmt der Schlüssel nicht überein | Der Link wurde geändert oder gehört zu einem anderen Server. Brich die Kopplung ab und lass dir einen neuen Link schicken. |
| Der Server erscheint im Browser als offline | Der Server ist ausgeschaltet oder der Claude-Code-Prozess im Hintergrund wurde beendet. Starte den Dienst mit `systemctl --user restart afar-host` neu. |
| Eine neue Sitzung startet nicht | Der Browser nennt den Grund. Melde dich bei Bedarf in Claude Code an (erst `claude`, dann `/login`), beantworte die Fragen beim ersten Start (`claude`) oder aktualisiere eine zu alte Version (`claude update`). |
| Nach einem Neustart antwortet nichts, bis sich jemand anmeldet | Aktiviere Linger mit `sudo loginctl enable-linger <user>`. |
| Sitzungen enden nach 30 Minuten Inaktivität | tmux fehlt, deshalb laufen die Sitzungen ohne Terminal. Installiere es mit `sudo apt-get install tmux`. |
| `could not start afar-host.service` bei `sudo -iu` | Für dieses Konto läuft noch kein Benutzerdienstmanager. Führe `sudo loginctl enable-linger <user>` aus und starte das Skript erneut. |

Zum Abschalten führst du in einer Claude-Code-Sitzung auf dem Server `/afar keep-off` aus. Das beendet Claude Code im Hintergrund und entfernt dessen Dienst. Bereits im Browser geöffnete Sitzungen laufen weiter. Der Dienst beendet nur seinen eigenen Prozess (`KillMode=process`). Ein Neustart unterbricht deshalb keine laufende Arbeit. Auch keep-off kannst du aus einer dieser Sitzungen aufrufen. Die Sitzungen laufen in tmux weiter. Mit `tmux ls` siehst du sie unter Namen wie `afar-...`, mit `tmux kill-session -t afar-...` beendest du eine davon. Sitzungen ohne Fenster enden nach 30 Minuten Inaktivität. Nach dem Abschalten sind die Sitzungen für Handys und Browser nicht mehr erreichbar.

Auf macOS-Servern verwendest du in einer Claude-Code-Sitzung `/afar keep-on` anstelle des Skripts. Der LaunchAgent startet beim Anmelden und nicht schon beim Booten. Andere Linux-Distributionen funktionieren, wenn `curl` und `tmux` bereits installiert sind. Das Skript installiert Pakete nur mit apt. Ohne systemd startet cron den Host. Der Aufruf von `/afar keep-off` lässt diese Zeile stehen. Entferne sie mit `crontab -e`.
