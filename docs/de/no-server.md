# Ohne Server: das Relay auf deinem Computer

<sub>[English](../no-server.md) · [Tiếng Việt](../vi/no-server.md) · [简体中文](../zh-CN/no-server.md) · [日本語](../ja/no-server.md) · [한국어](../ko/no-server.md) · [Español](../es/no-server.md) · [Português (Brasil)](../pt-BR/no-server.md) · **Deutsch** · [Français](../fr/no-server.md)</sub>

Am dauerhaftesten läuft Afar, wenn dein Computer selbst als Relay dient. Du brauchst weder einen Afar-Server noch ein Cloudflare-Konto oder einen eigenen Server. Auf dem Handy musst du nichts installieren. Ein kostenloses Tailscale-Konto, Tailscale auf dem Computer und ein paar Minuten für die einmalige Einrichtung reichen aus. Danach startet das Relay bei jeder Anmeldung automatisch.

Im Hintergrund läuft `afar-core relay serve` auf `127.0.0.1:8788`. Es stellt dieselbe API bereit wie das gemeinsame Afar-Relay ([core/README.md](../../core/README.md#home-relay)). [Tailscale Funnel](https://tailscale.com/kb/1223/funnel) gibt ihm eine feste öffentliche Adresse, `https://<machine>.<tailnet>.ts.net`, mit gültigem Zertifikat. So erreicht die Handy-App das Relay von überall wie jede andere HTTPS-Seite. Afar stellt gekoppelte Handys auf diese Adresse um, ohne dass du erneut einen Code scannen musst. Nachrichten bleiben wie bei jedem Relay Ende-zu-Ende-verschlüsselt. Ohne den Socket des Hilfsprogramms ist das auch der schnellste Weg: Afar fragt sein Relay auf `127.0.0.1` ab und sendet über dieselbe Adresse. Das Relay hält die Anfrage offen, bis eine Nachricht vom Handy eintrifft. So entfällt die Wartezeit auf einen Timer ebenso wie der Umweg über Funnel.

Das brauchst du:

- Ein kostenloses [Tailscale-Konto](https://login.tailscale.com/start) und Tailscale nur auf diesem Computer. Auf dem Handy brauchst du weder die Tailscale-App noch ein VPN.
- Einen eingeschalteten Computer, der nicht in den Ruhezustand wechselt. Wie bei jeder Variante laufen deine Sitzungen auf ihm.
- Claude Code mit Afar ([Erste Schritte](getting-started.md#1-afar-installieren)).

Du hast keine Tailscale-App? Afar kann das Relay über seinen integrierten Tailscale-Knoten veröffentlichen. Du meldest dich einmal im Browser an und installierst nichts. Wenn die App fehlt, verwendet **On this computer, no server** diesen Knoten. Siehe [no-server-embedded.md](../dev/no-server-embedded.md).

## Manuelle Einrichtung

### 1. Tailscale mit einem Befehl installieren

| System | Befehl | Anschließend anmelden |
| --- | --- | --- |
| Windows | `winget install --id Tailscale.Tailscale -e` ([Tailscale unter Windows](https://tailscale.com/kb/1022/install-windows)) | Klicke in der Taskleiste auf das Tailscale-Symbol, wähle **Log in** und melde dich im Browser an. |
| macOS | `brew install tailscale && sudo brew services start tailscale` ([Tailscale mit Homebrew installieren](https://github.com/tailscale/tailscale/wiki/Tailscaled-on-macOS)) | Führe `sudo tailscale up --operator=$USER` aus und melde dich im Browserfenster an, das sich öffnet. |
| Linux | `curl -fsSL https://tailscale.com/install.sh -o tailscale-install.sh && sh tailscale-install.sh` ([Tailscale unter Linux](https://tailscale.com/kb/1031/install-linux)) | Führe `sudo tailscale up --operator=$USER` aus und melde dich im Browserfenster an, das sich öffnet. |

In der [Übersicht der Mac-Varianten](https://tailscale.com/kb/1065/macos-variants) nennt Tailscale Funnel nur für das quelloffene `tailscaled` aus Homebrew. Für die Version aus dem App Store und die eigenständige App führt Tailscale Funnel nicht auf. Laut Tailscale ist die Homebrew-Variante weniger gründlich getestet. Nutzt du bereits die Tailscale-App und funktioniert Funnel damit, verwendet Afar sie unverändert. Mit `--operator=$USER` kann dein Benutzerkonto einen Port ohne `sudo` veröffentlichen ([CLI-Referenz](https://tailscale.com/kb/1080/cli)).

### 2. Afar die Einrichtung abschließen lassen

Gib in Claude Code `/afar relay` ein und wähle **On this computer, no server (Tailscale Funnel)**. Du kannst auch im Bereich `/afar` in der Zeile **Relay** auf **Make it unlimited** klicken (**Change**, wenn du bereits ein eigenes Relay nutzt) oder Claude bitten, das Relay auf diesem Computer zu starten. Noch kein Handy gekoppelt? Beim ersten Aufruf von `/afar` fragt Afar vor der Anzeige des QR-Codes, wie dein Handy den Computer erreichen soll. Wähle dieselbe Option. Wo sie verfügbar ist, wird sie empfohlen, und deine Auswahl gilt bereits als Zustimmung. Wenn du `/afar relay` verwendest, bestätige einmal. Afar erledigt dann Folgendes:

1. Afar prüft die Anmeldung bei Tailscale und liest die Adresse dieses Computers. Fehlt Tailscale, ist es abgemeldet oder angehalten, zeigt Afar den nötigen Schritt an: installieren, anmelden oder über das Tailscale-Symbol verbinden. Sobald die Verbindung steht, fährt Afar selbstständig fort.
2. Afar kopiert das Hilfsprogramm in einen privaten Ordner, startet dort das Relay und richtet den Start bei jeder Anmeldung ein. Unter Windows läuft dafür eine geplante Aufgabe außerhalb von Claude Desktop, die nach dem Beenden von Claude Code aktiv bleibt. Unter macOS nutzt Afar einen LaunchAgent, unter Linux einen systemd-Benutzerdienst mit aktiviertem Linger. Damit startet der Dienst unter Linux schon beim Systemstart vor der ersten Anmeldung.
3. Afar führt `tailscale funnel --bg 8788` aus. Die Einstellung bleibt nach einem Neustart erhalten.
4. Sobald die öffentliche Adresse antwortet, stellt Afar deine Handys darauf um. Sie wechseln, wenn du Afar zum nächsten Mal öffnest.

### 3. Funnel einmal freigeben

Beim ersten Mal gibt Tailscale eventuell einen Link aus, um Funnel für dein Tailnet zu aktivieren. Afar zeigt ihn an. Öffne den Link und bestätige die Freigabe. Das ist der einzige Schritt in der Tailscale-Verwaltung. Zugleich werden HTTPS-Zertifikate für dein Tailnet aktiviert. Afar fragt alle paar Sekunden nach und fährt von selbst fort, sobald Funnel aktiv ist. Ein neues Zertifikat kann eine Minute brauchen.

Hast du die Option beim ersten Aufruf von `/afar` gewählt, erscheint der QR-Code, sobald das Relay antwortet. Hast du das Relay vor dem Koppeln mit `/afar relay` eingerichtet, gib `/afar` ein und scanne den QR-Code. In beiden Fällen koppelt sich das Handy direkt über dein eigenes Relay.

## Einrichtung mit einem KI-Agenten

Füge diese Anleitung in Claude Code oder einen anderen Agenten mit Shellzugriff ein, etwa Codex oder Cursor. Sie nennt auch die Schritte, die du selbst übernehmen musst.

```text
Set up Afar's "no server" relay on this computer, following
https://github.com/nk-batman21/afar/blob/main/docs/no-server.md.

1. Find the OS. Check Tailscale with `tailscale status --json` (on Windows also
   "C:\Program Files\Tailscale\tailscale.exe"; on a Mac also /opt/homebrew/bin/tailscale).
2. If Tailscale is missing, tell me the one install command for this OS from the
   guide and run it once I agree. Do not add flags.
3. If BackendState is not "Running", stop and ask me to sign in: on Windows from the
   Tailscale icon in the taskbar, on macOS and Linux with `sudo tailscale up --operator=$USER`.
   I sign in myself; never type a password or code for me.
4. If Afar is not installed in Claude Code, run `claude plugin marketplace add nk-batman21/afar`
   then `claude plugin install afar@afar`, and tell me to restart Claude Code.
5. In Claude Code with Afar loaded, call the tool relay_setup_here. It asks me before it
   changes anything. In another agent, tell me to type /afar relay in Claude Code and choose
   "On this computer, no server (Tailscale Funnel)".
6. If it answers with a login.tailscale.com link, give me the link: I approve Funnel there
   once. Then call relay_setup_here again (or ask me to choose it again).
7. When it says "Afar now uses https://...ts.net", tell me to open Afar on my phone once
   so it switches. If no phone is paired yet, tell me to type /afar and scan the QR code.
```

Du meldest dich bei Tailscale an, gibst Funnel einmal frei, bestätigst die Rückfrage von Afar und scannst den QR-Code, falls noch kein Handy gekoppelt ist.

## Updates

Der Dienst führt Kopien von `afar-core` und beim integrierten Knoten auch von `afar-net` aus dem Ordner des Relays aus. Neue Downloads stören das laufende Programm daher nicht. Nach einem Afar-Update vergleicht die erste neu gestartete Claude-Code-Sitzung jede Kopie mit dem Programm, das Afar jetzt verwendet: der festgelegten Version oder dem unter `AFAR_CORE_BIN` bzw. `AFAR_NET_BIN` angegebenen Programm. Bei Abweichungen ersetzt sie die Kopie, startet den Dienst neu und behält die Räume in `data`. Im Verlauf erscheint **Updated the relay on this computer to afar-core &lt;version&gt;.** Die Zeile **Relay update** in `/afar doctor` zeigt das letzte Update. Das Update läuft im Hintergrund, ohne einen Sitzungsdurchlauf aufzuhalten. Ein Neuladen von Afar im laufenden Betrieb löst kein Update aus.

- **Nur eine Sitzung gleichzeitig.** Starten mehrere Sitzungen zusammen, übernimmt eine davon das Update. Sie reserviert den Vorgang in Afars Speicher und erneuert diese Reservierung, solange sie wartet. Endet sie mitten im Update, übernimmt fünf Minuten später eine andere Sitzung.
- **Ein Versuch pro Programm.** Lässt sich eine Kopie nicht ersetzen, startet die bisherige erneut. Afar versucht es erst wieder, wenn sich das Programm ändert, etwa beim nächsten Update oder durch einen neuen Build im Pfad von `AFAR_CORE_BIN`. Mit `/afar relay` lässt sich die Einrichtung sofort wiederholen.
- **Wenn nichts unterbrochen wird.** Der Neustart unterbricht auf dem Computer nichts. Handys mit geöffneter App verbinden sich innerhalb weniger Sekunden neu. Afar wartet, bis in keiner Sitzung der Hauptdurchlauf läuft (mit Live-Ausgabe an die Handys) und keine Entscheidung oder Frage offen ist. Hintergrundagenten und Hintergrundbefehle verzögern das Update nicht. Findet sich innerhalb von 30 Minuten kein solcher Zeitpunkt, genügt es, dass keine Entscheidung oder Frage offen ist. Die geöffneten Apps zeigen zuerst „Afar aktualisiert das Relay auf deinem Computer; in ein paar Sekunden geht es weiter“. Dann hält Afar das Relay an, kopiert das neue Programm und startet es. Unter Windows sind mitunter ein paar Sekunden lang weitere Kopierversuche nötig, bis das beendete Programm seine Datei freigibt. Endet die Sitzung vorher, übernimmt eine spätere.
- **Sofort am Computer.** Solange ein Update wartet, zeigt `/afar doctor` das in der Zeile **Relay update** an. Gib an diesem Computer `/afar relay update` ein, um es sofort auszuführen. Auch dann übernimmt nur eine Sitzung, und ein fehlgeschlagener Versuch wird wiederholt. Weder ein Handy noch ein Plugin noch Claude können den Befehl auslösen. Führe ihn einmal nach dem Update aus, das die Priorität des Relays erhöht hat (unter Windows höher als normal, unter macOS ein regulärer LaunchAgent). So startet das Relay mit der neuen Priorität ([Updates](updating.md#nach-diesem-update-das-lokale-relay-neu-starten)).
- **Kurze Pause, dann Prüfung.** Afar prüft das Relay sowohl am lokalen Port als auch über die öffentliche Adresse. Antwortet es innerhalb von etwa einer Minute, bestätigt das eine Zeile. Sonst meldet Afar zunächst, dass die Handys sich wieder verbinden, und gibt eine zweite Meldung aus, sobald das gelingt. Ist das Relay nach vier Minuten noch nicht erreichbar, zeigt Afar die Ursache und die Abhilfe an, auch in `/afar doctor`.
- **Programme, die Afar nicht prüft.** Ein über `AFAR_CORE_BIN` oder `AFAR_NET_BIN` angegebenes Programm läuft nur dann ohne Rückfrage, wenn es im bei der Einrichtung bestätigten Pfad liegt. Ein neuer Build an derselben Stelle erfordert keine neue Zustimmung, da Änderungen an dieser Datei ohnehin Zugriff auf das Konto erfordern. Die SHA-256-Prüfsumme jeder Kopie wird zur Information gespeichert. Bei einem neuen Pfad fragt Afar einmal am Computer nach. Das Handy kann die Frage anzeigen, beantworten kannst du sie nur am Computer. Bei einem Nein oder im keep-on-Hintergrunddienst, wo niemand antworten kann, bleibt die bisherige Kopie erhalten. Den Grund nennt `/afar doctor`.
- **Nur Afars eigener Dienst.** Ein Update erfolgt nur, wenn Afar das Relay auf diesem Computer eingerichtet hat und dessen Dienstdateien noch am ursprünglichen Ort liegen. Ein Docker-Relay bleibt unberührt.

## Eigene Domain: die App vom Computer laden

Läuft das Relay auf deinem Computer, lädt auch die Handy-App von deiner eigenen Adresse. Der QR-Code öffnet `https://<machine>.<tailnet>.ts.net/`. Das Hilfsprogramm, das das Relay betreibt, liefert auch die App aus. Du bist damit unabhängig von der von Afar gehosteten App und musst nichts einschalten.

1. Richte das Relay wie oben beschrieben ein, falls es noch nicht läuft.
2. Gib `/afar` ein und wähle **New code**, wenn bereits ein QR-Code angezeigt wird. Darunter steht **The app now loads from your own address:** `<machine>.<tailnet>.ts.net`.
3. Scanne den Code mit der Handykamera und kopple das Handy wie gewohnt. Um auf dem iPhone Benachrichtigungen zu erhalten, füge Afar von dieser Adresse zum Home-Bildschirm hinzu: **Teilen**, dann **Zum Home-Bildschirm**.

Zuvor über die gehostete Afar-App gekoppelte Handys haben das Relay automatisch gewechselt und funktionieren weiterhin. Die Installation über deine eigene Adresse ist optional. Öffne dazu die Adresse auf dem Handy, füge die App zum Home-Bildschirm hinzu und kopple sie mit einem neuen Code. Entferne anschließend unter **Devices** in `/afar` den alten Eintrag.

Fehlersuche:

- **Der QR-Code öffnet weiterhin `afar-app.afarhq.workers.dev`.** Das Hilfsprogramm, das das Relay ausführt, stammt aus der Zeit vor dieser Änderung. Öffne eine neue Claude-Code-Sitzung. Afar aktualisiert das Relay automatisch (siehe „Updates“). Alternativ richte es mit `/afar relay` erneut ein. Falls `AFAR_APP_ORIGIN` gesetzt ist, hat diese Variable Vorrang.
- **Die Seite öffnet sich, meldet aber, dass das Relay nicht erreichbar ist.** Prüfe, ob die Adresse von außen antwortet: `curl https://<machine>.<tailnet>.ts.net/v1/info` sollte `"app"` anzeigen. Ist Funnel aus, zeigt `/afar relay` den Link zur Aktivierung.
- **Leere Seite oder Zertifikatswarnung direkt nach der Einrichtung.** Ein neues Funnel-Zertifikat kann eine Minute brauchen. Lade die Seite neu.
- **Du wechselst später zu einem anderen Relay.** Die über diese Adresse installierten Apps funktionieren weiter, solange der Computer sie ausliefert. Sobald das lokale Relay abgeschaltet ist, verwenden die Handys ihre gespeicherte Kopie ohne Updates, bis du sie über die neue Adresse erneut koppelst.

## Grenzen

- **Der Computer muss eingeschaltet und wach bleiben.** Wie bei jeder Variante kann ein Computer im Ruhezustand weder Sitzungen ausführen noch dem Handy antworten. Entscheidungen warten auf dem Computer, bis er wieder wach ist.
- **Bedingungen von Funnel.** Funnel ist in allen Tailscale-Tarifen enthalten, auch im kostenlosen Personal-Tarif für nichtkommerzielle Nutzung ([Preise](https://tailscale.com/pricing)). Die Bandbreite ist begrenzt, und das Limit lässt sich nicht einstellen ([Funnel](https://tailscale.com/kb/1223/funnel)). Tailscale nennt keine konkrete Zahl. Afar überträgt wenig: einige MB verschlüsselten Text pro Stunde, in der du eine Sitzung verfolgst. Funnel funktioniert nur über TLS auf den Ports 443, 8443 oder 10000.
- **Teams.** Der kostenlose Tarif von Tailscale ist für den persönlichen Gebrauch bestimmt. Teams oder Unternehmen benötigen einen kostenpflichtigen Tailscale-Tarif oder ein anderes Relay, etwa im eigenen Cloudflare-Konto oder auf einem Server ([deploy.md](deploy.md#dein-eigenes-relay)).
- **Die Adresse ist öffentlich.** Durch das Funnel-Zertifikat erscheint `<machine>.<tailnet>.ts.net` in öffentlichen Certificate-Transparency-Protokollen ([HTTPS in Tailscale](https://tailscale.com/kb/1153/enabling-https)). Das Relay speichert nur verschlüsselte Daten und Token-Hashes. Räume können nur Programme auf diesem Computer anlegen, da sie das Geheimnis im Datenordner lesen können. Anfragen über Funnel oder einen anderen Zugang können das nicht. Wer nur die Adresse kennt, kann dort nichts speichern.
- **Ein Relay pro Computer.** Es bedient die Handys dieses Computers. Jeder weitere Computer verwendet sein eigenes Relay.
- **Kein TURN.** Das Relay gibt keine TURN-Zugangsdaten aus. Wie beim gemeinsamen Relay läuft sämtlicher Verkehr über das Relay.

## Relay abschalten

Gib `/afar relay off` ein oder bitte Claude, das Afar-Relay auf diesem Computer abzuschalten (Werkzeug `net_setup` mit `way: "off"`, nach Rückfrage). Solange deine Handys das Relay nutzen, lehnt Afar das ab. Andernfalls beendet Afar das Relay und seinen integrierten Tailscale-Knoten, entfernt deren automatischen Start bei der Anmeldung und löscht nur die von Afar angelegte Funnel-Weiterleitung. Dann fragt Afar, ob es den integrierten Knoten von Tailscale abmelden soll. Die Räume bleiben in `~/.claude/afar-relay/data`, bis du den Ordner löschst.

Wenn du deine Handys auf ein anderes Relay umstellst (über `/afar relay` und **Go back to the shared relay**, mit `/afar relay reset` oder durch Auswahl eines anderen Relays), schaltet sich das alte automatisch ab. Muss kein Handy den Wechsel noch empfangen, geschieht das sofort. Andernfalls wartet es, bis alle Handys Afar geöffnet und gewechselt haben, höchstens aber 7 Tage. Handys, die bis dahin Afar nicht geöffnet haben, müssen neu gekoppelt werden. `/afar relay off` wartet nicht.

Sobald deine Handys ein anderes Relay nutzen, kannst du das alte auch von Hand abschalten. Dabei bezeichnet `dir` den Unterordner `afar-relay` im Konfigurationsordner von Claude Code. Dieser liegt unter `~/.claude`, falls `CLAUDE_CONFIG_DIR` nicht gesetzt ist.

**Windows (PowerShell).** Beim Anhalten einer Aufgabe läuft das von ihr gestartete Programm weiter. Beende deshalb auch die betreffenden Prozesse:

```powershell
$dir = "$env:USERPROFILE\.claude\afar-relay"
foreach ($name in 'Afar net', 'Afar relay') {
  Stop-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
}
Get-Process afar-net, afar-core -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$dir\*" } | Stop-Process -Force
Remove-Item "$dir\net.pid", "$dir\relay.pid" -ErrorAction SilentlyContinue
```

**macOS.** Mit `launchctl bootout` allein bleibt die Datei des LaunchAgents erhalten, und das Relay startet bei der nächsten Anmeldung wieder:

```sh
for label in dev.afar.net dev.afar.relay; do
  launchctl bootout "gui/$(id -u)/$label" 2>/dev/null
  rm -f "$HOME/Library/LaunchAgents/$label.plist"
done
```

**Linux (systemd-Benutzerdienste):**

```sh
systemctl --user disable --now afar-net.service afar-relay.service
rm -f ~/.config/systemd/user/afar-net.service ~/.config/systemd/user/afar-relay.service
systemctl --user daemon-reload
```

Bei der Einrichtung wurde Linger (`loginctl enable-linger`) aktiviert, falls es noch nicht aktiv war. So laufen deine Dienste auch nach der Abmeldung. Schalte es mit `loginctl disable-linger "$USER"` aus, sofern du es nicht bereits vorher verwendet hast und kein anderer Dienst darauf angewiesen ist. Auch die keep-on-Funktion von Afar (`afar-host.service`) braucht es.

**Funnel mit der Tailscale-App.** `tailscale serve status` zeigt die von Afar eingerichtete Weiterleitung von `https://<machine>.<tailnet>.ts.net` an `http://127.0.0.1:8788`. Entferne nur diese Weiterleitung, die Afar mit `tailscale funnel --bg 8788` eingerichtet hat:

```sh
tailscale funnel --https=443 off
```

Vermeide `tailscale funnel reset`: Der Befehl löscht auch alle anderen Serve- und Funnel-Einstellungen dieses Computers ([CLI](https://tailscale.com/kb/1311/tailscale-funnel)). Beim integrierten Knoten gibt es nichts zu entfernen. Hältst du ihn an, endet auch sein Funnel.

**Integrierten Knoten abmelden.** Dieser Schritt ist optional. Danach musst du dich bei der nächsten Einrichtung erneut anmelden. Führe nach den obigen Schritten im Relay-Ordner `afar-net logout --state <dir>/net` aus, wie in [no-server-embedded.md](../dev/no-server-embedded.md#without-the-mod-codex-cursor-a-shell) beschrieben. Solange der Knoten noch läuft, lehnt der Befehl die Abmeldung ab.
