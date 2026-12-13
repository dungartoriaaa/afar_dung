# Die Direktverbindung

<sub>[English](../direct-link.md) · [Tiếng Việt](../vi/direct-link.md) · [简体中文](../zh-CN/direct-link.md) · [日本語](../ja/direct-link.md) · [한국어](../ko/direct-link.md) · [Español](../es/direct-link.md) · [Português (Brasil)](../pt-BR/direct-link.md) · **Deutsch** · [Français](../fr/direct-link.md)</sub>

Wenn das Netzwerk es zulässt, tauschen Handy und Computer ihre Nachrichten direkt über einen WebRTC-Datenkanal aus. Die Direktverbindung ist standardmäßig eingeschaltet und kostenlos. Du brauchst weder ein Konto noch einen Server oder eine Portfreigabe. Fällt die Verbindung aus, wechselt Afar selbstständig zum Relay zurück. Diese Anleitung richtet sich an alle, die Afar nutzen, und an Agenten, die daran arbeiten.

## So funktioniert die Direktverbindung

- **Dieselben Nachrichten auf kürzerem Weg.** Durch den Kanal laufen dieselben Ende-zu-Ende-verschlüsselten Nachrichtenpakete wie über das Relay. Das Relay stellt den Kontakt zwischen den Geräten her und hält das Postfach bereit, wenn die App auf dem Handy geschlossen ist.
- **Kein zusätzlicher Server.** Das Handy bietet die Verbindung über den verschlüsselten Kanal der Kopplung an. Dazu gibt es die neuen Nachrichtentypen `rtc.offer`, `rtc.answer`, `rtc.ice` und `rtc.bye`. Das Relay braucht keine Anpassung. Es funktioniert mit dem gemeinsamen Relay, einem eigenen Relay und dem Relay auf diesem Computer (`afar-core relay serve`). Jede Seite ermittelt ihre lokalen Adressen (Host-Kandidaten). Ihre öffentliche Adresse erfährt sie von einem kostenlosen öffentlichen STUN-Server: `stun.cloudflare.com:3478` oder ersatzweise Googles `stun.l.google.com:19302`.
- **Beide Seiten senden zuerst.** Weder eine Portfreigabe am Router noch ein VPN ist nötig. Mit ICE senden beide Seiten Prüfpakete an die Gegenseite. Bei den meisten Routern zu Hause und im Büro öffnet das einen Rückweg.
- **Auf dem Computer** startet die Sitzung, der die Relay-Verbindung gerade zugeteilt ist, beim ersten Angebot `afar-core direct`. Das ist ein Betriebsmodus desselben Hilfsprogramms. Dem Mod stehen keine eigenen Sockets zur Verfügung. Er reicht Angebote an das Hilfsprogramm weiter und liest die Nachrichtenpakete des Handys aus seiner Ausgabe. Endet die Sitzung, die seine Ausgabe liest, schließt sich die Standardausgabe und das Hilfsprogramm beendet sich sofort. Es beendet sich auch, wenn zwei Minuten lang keine Sitzung Kontakt aufnimmt. Ist der Prozess einer Sitzung eine Minute lang beschäftigt, bleiben ihre Verbindungen also bestehen.

## Wechsel zwischen Direktverbindung und Relay

Am Anfang läuft alles über das Relay. Sobald die Direktverbindung steht, verwendet Afar sie. Fällt sie aus, wechselt Afar zurück. Dabei geht keine Nachricht verloren und keine wird doppelt zugestellt.

- Der Sender vergibt Sequenznummern. Der Empfänger merkt sich für jeden Block die höchste bereits empfangene Nummer. Trifft eine Nachricht nach einer neueren aus demselben Block ein, verwirft er sie. Deshalb muss die Reihenfolge auch beim Wechsel zwischen beiden Wegen erhalten bleiben.
- **Zur Direktverbindung wechseln.** Während die Verbindung aufgebaut wird oder schon offen ist, hält der Sender Kopien seiner über das Relay versandten Nachrichten vor, bis der Empfänger sie über die Direktverbindung bestätigt. Beim Verbindungsaufbau sendet er zuerst diese unbestätigten Nachrichten in der ursprünglichen Reihenfolge, dann die neuen. Später eintreffende Kopien vom Relay werden als Duplikate verworfen. Der Puffer fasst höchstens 512 Nachrichten und 256 KiB. Fallen ältere Nachrichten aus dem Puffer, wartet der Sender vor dem Wechsel auf die Bestätigung oder auf den Ablauf von 60 Sekunden. Ist die Direktverbindung ausgeschaltet oder kein Verbindungsaufbau absehbar, legt er keine Kopien an.
- **Zurück zum Relay.** Auch direkt versandte Nachrichten hält der Sender bis zur Bestätigung vor. Schließt sich die Verbindung, bleibt sie 8 Sekunden lang still, nimmt sie Nachrichten an, ohne 10 Sekunden lang eine davon zu bestätigen, oder schlägt ein Schreibvorgang fehl, sendet er genau die unbestätigten Nachrichten erneut über das Relay. Sie kommen in der ursprünglichen Reihenfolge vor den neuen Nachrichten dran. Eine ausgefallene Verbindung wird nie wiederverwendet. Die nächste erhält eine neue ID.
- **Der Sender braucht dafür keine neue Nachricht.** Stehen noch Bestätigungen für direkt versandte Nachrichten aus, prüft der Computer alle 2 Sekunden den Zustand der Verbindung. So kann er die Nachrichten sofort dem Relay übergeben, wenn die Direktverbindung abbricht oder hängt. Bevor er sie als blockiert einstuft, liest er die letzten Bestätigungen des Handys aus dem Hilfsprogramm. Auch bei einer Pause zwischen Nachrichten bleibt die Verbindung deshalb erhalten. Kommt auf dem Handy die Relay-Verbindung zurück, bleiben noch unbestätigte Direktnachrichten der Direktverbindung zugeordnet.
- **Netzwechsel.** Wechselt das Handy vom WLAN ins Mobilfunknetz oder ändert sich eine Adresse, startet ICE auf derselben Verbindung neu. Gibt es einen neuen Weg, bleibt der Kanal erhalten. Beide Seiten werten den Neustart als Lebenszeichen der Gegenseite. Nach 4 Sekunden ohne Nachricht vom Handy meldet das Hilfsprogramm die Verbindung als inaktiv. Der Computer fragt das Relay wieder häufiger ab und erhält so das neue Angebot des Handys rechtzeitig. Nach 15 Sekunden ohne Nachricht schließt das Hilfsprogramm die Verbindung, das Handy gibt nach 8 Sekunden auf. **Verschwindet die Seite aus dem Vordergrund**, etwa bei gesperrtem Bildschirm, beim App-Wechsel oder im iOS-Hintergrund, sendet das Handy sofort eine Abschlussnachricht und schließt die Verbindung. Push-Benachrichtigungen übernehmen wie zuvor. Öffnest du die App wieder und hatte das Handy in den letzten 15 Minuten Kontakt zum Computer, startet es den nächsten Verbindungsversuch, sobald das Relay wieder erreichbar ist. Auf die Antwort auf seinen Ping wartet es nicht.
- **Verbindungsaufbau.** Das Handy sendet sein Angebot mit dem ersten Kandidaten, den das Hilfsprogramm erreichen kann, spätestens jedoch 1,5 Sekunden nach Beginn des Versuchs. Dafür kommen STUN- oder TURN-Kandidaten infrage. Die Host-Kandidaten des Handys sind mDNS-Namen, die das Hilfsprogramm überspringt. Weitere Kandidaten folgen als `rtc.ice`. Für einen ICE-Neustart gesammelte Kandidaten stehen im Angebot dieses Neustarts und werden nie vorab gesendet. Das Hilfsprogramm antwortet, sobald die IPv4-STUN-Antwort vorliegt, alle Adressfamilien geantwortet haben oder 1,2 Sekunden vergangen sind. Eine IPv6-Antwort allein beendet die Warteschleife bei einem Computer mit beiden Adressfamilien nicht. So kann das Hilfsprogramm auch seine öffentliche IPv4-Adresse anbieten.
- **Weitere Versuche.** Nach einem Fehlschlag wartet das Handy zunächst 10 Sekunden, danach 1, 5 und 30 Minuten. Meldet der Computer, dass die Direktverbindung ausgeschaltet ist oder das Hilfsprogramm fehlt, fragt das Handy nach 10 Minuten erneut. Steht nur die Freigabe des Hilfsprogramms aus (AFAR_CORE_BIN verweist auf ein Programm, das noch niemand in `/afar` bestätigt hat), wartet das Handy eine Minute. Die Verbindung steht dann etwa eine Minute nach der Auswahl von **Use it**. Das Handy versucht die Verbindung nur, wenn der Computer sich innerhalb der letzten Minute gemeldet hat.
- **Das Postfach bleibt auf dem Relay.** Nachrichten für eine geschlossene Handy-App, bis zu einer Woche ausstehende Entscheidungen sowie alle Angebote und Antworten laufen weiterhin über das Relay. Entscheidungen zu Berechtigungen nehmen auch bei offener Direktverbindung immer diesen Weg. So bleiben sie im Postfach und behalten ihren Platz zwischen den übrigen Sitzungsaktualisierungen.
- **Der Computer fragt das Relay seltener ab.** Solange alle Handys mit offener App eine aktive Direktverbindung haben, bleibt der Mod beim längeren Abfrageintervall: alle 15 Sekunden während einer laufenden Aufgabe, statt alle 3 Sekunden. Sobald eine Verbindung still wird oder schließt, wechselt der Mod zum kurzen Intervall zurück. Öffnet sich eine Direktverbindung, liest der Mod das Relay sofort aus. Ist das Hilfsprogramm wie üblich über einen Socket mit dem Relay verbunden oder läuft das Relay auf diesem Computer, entfallen die regelmäßigen Abfragen ganz. Das Angebot des Handys trifft ein, sobald es gesendet wird.
- **Große Nachrichten.** Der Kanal überträgt sie in Stücken von bis zu 16 KiB. Der Text eines Nachrichtenpakets wird in höchstens 64 Teile zu je 15.000 Zeichen zerlegt und auf der Gegenseite der Reihe nach zusammengesetzt. Diese Größe unterstützen die Datenkanäle aller Browser.

Die gemeinsame Regel steht in `DirectPath` in `packages/protocol/src/direct.ts`. Beide Sender verwenden sie: die Direktverbindung des Handys (`web/src/remote/direct.ts`) und der Postausgang jeder Sitzung auf dem Computer (`plugin/src/bridge/outbox.ts`).

## Datenschutz

- **Das Relay sieht nur verschlüsselte Signalisierungsnachrichten.** Angebote, Antworten und Kandidaten werden wie jede andere Nachricht mit dem Kopplungsschlüssel verschlüsselt. Das Relay sieht nur Größe und Zeitpunkt und kann sie nicht von anderen Nachrichten unterscheiden.
- **Niemand kann sich dazwischenschalten.** Der DTLS-Fingerabdruck, der den Datenkanal absichert, wird ausschließlich über den Ende-zu-Ende-authentisierten Kanal ausgetauscht. Das Relay kann sich deshalb nicht zwischen Handy und Computer schalten.
- **Doppelte Verschlüsselung.** Der Datenkanal ist mit DTLS verschlüsselt. Jedes Nachrichtenpaket darin bleibt wie auf dem Relay mit dem Kopplungsschlüssel verschlüsselt.
- **Was sich ändert.** Handy und Computer erfahren aus den Kandidaten die lokalen und öffentlichen IP-Adressen der Gegenseite. Zuvor sah sie nur das Relay. Fragt ein Gerät beim STUN-Server nach seiner öffentlichen Adresse, sieht dieser ausschließlich diese Adresse. Ist TURN eingeschaltet, transportiert der TURN-Server den verschlüsselten Verkehr.
- Schaltest du die Direktverbindung auf einer Seite aus, entfällt das alles.

## Windows-Firewall

Beim ersten Verbindungsversuch eines Handys öffnet das Hilfsprogramm einen UDP-Port auf der Netzwerkadresse des Computers. Windows zeigt für `afar-core` unter Umständen die Meldung **Windows Defender Firewall has blocked some features of this app** mit den Optionen **Zulassen** und **Abbrechen** an. Afar funktioniert mit beiden:

- Mit **Zulassen** gelangen die ersten Pakete des Handys direkt zum Hilfsprogramm.
- Mit **Abbrechen** oder beim Schließen des Fensters blockiert Windows weiterhin unaufgeforderten eingehenden Verkehr. Die ausgehenden Prüfpakete des Hilfsprogramms öffnen jedoch den Rückweg für die Antworten des Handys. Daher kommt die Verbindung in den meisten Netzen trotzdem zustande. Wo das nicht gelingt, läuft der gesamte Verkehr wie bisher über das Relay.

Windows merkt sich die Antwort für diese Datei und fragt nicht erneut. Afar verlangt keine Administratorrechte und legt selbst keine Firewallregeln an. Auf einem Mac mit aktivierter Programm-Firewall kann eine ähnliche Frage erscheinen. Die Antworten haben dieselbe Wirkung. Auf einem Mac wurde das noch nicht überprüft.

## Direktverbindung ausschalten

- **Auf dem Handy** schaltest du unter **Einstellungen** > **Verbindung** die Option **Direkte Verbindung** aus. Das Handy schließt die Verbindung und versucht nicht mehr, eine aufzubauen.
- **Auf dem Computer** gibst du `/afar direct off` ein. Anfragen der Handys werden abgelehnt. Sie fragen nach 10 Minuten erneut. Das Hilfsprogramm beendet sich innerhalb weniger Sekunden und sendet auf seinen Verbindungen eine Abschlussnachricht. Die Handys wechseln sofort zum Relay. Mit `/afar direct on` schaltest du die Direktverbindung wieder ein.

## Aktiven Verbindungsweg erkennen

- **Auf dem Handy** steht in der Verbindungsanzeige je nach App-Sprache „Live · Direkt“ oder „Live · Über Relay“. Fehlt die Freigabe für das Hilfsprogramm, zeigt die App auch, wo du sie erteilst: Wähle am Computer in `/afar` den Eintrag **Use it**.
- **Auf dem Computer** enthält `/afar status` eine Zeile zu **Direct**, zum Beispiel **Direct: on. iPhone direct, Pixel via relay now.** Sie zeigt auch, ob die Direktverbindung ausgeschaltet ist oder warum sie hier nicht möglich ist, etwa wenn das Hilfsprogramm fehlt. Dann läuft alles über das Relay.

## TURN (optional)

Wenn das Netzwerk keinen direkten Weg zulässt, leitet TURN die verschlüsselten Pakete des Kanals über einen Server weiter. TURN ist standardmäßig ausgeschaltet und benötigt keinen zusätzlichen Server von Afar. Mit **TURN-Server verwenden** unter **Einstellungen** > **Verbindung**, direkt unter **Direkte Verbindung**, fordert das Handy kurzlebige TURN-Zugangsdaten vom Relay an. Das Relay erzeugt sie mit seinem eigenen Cloudflare-TURN-Schlüssel, sofern einer eingerichtet ist. Das Handy wartet höchstens 5 Sekunden auf die Zugangsdaten und startet einen einzigen Verbindungsversuch. Das Relay gibt sie nur aus, wenn der Computer über WebSocket mit ihm verbunden ist. Andernfalls antwortet es mit `computer-offline`. Solange das Hilfsprogramm läuft, hält es diesen WebSocket offen ([Architektur](../dev/architecture.md#connection-modes)). Das Handy kann dann Zugangsdaten beziehen. Fragt der Computer das Relay nur regelmäßig ab (ohne Hilfsprogramm), erhält das Handy keine Zugangsdaten und fährt ohne TURN fort. Dasselbe gilt für das Relay auf diesem Computer: Es bietet keinen TURN-Dienst an und antwortet mit `turn-unavailable`. Der Verkehr läuft wie gewohnt über das Relay.

## Messergebnisse

Für den Praxistest auf einem Windows-Computer lief der echte Code der Handy-App (`web/src/remote/direct.ts`) in Chromium ohne grafische Oberfläche. Gegenstelle war ein Release-Build von `afar-core direct`. Alle Sockets verwendeten 127.0.0.1. Ein Relay-Ersatz im selben Prozess übernahm die Signalisierung. Es wurde nichts bereitgestellt. Der Test prüfte in beiden Richtungen, dass jede Nachricht genau einmal und in der richtigen Reihenfolge ankam.

| | Gleichmäßiger Verkehr (in jeder Richtung alle 200 ms eine Nachricht, 30 s lang) | Lasttest (in jeder Richtung etwa alle 30 ms eine Nachricht und 11 Nachrichten mit je 150 KB, während der Übertragung Verbindung geschlossen und Hilfsprogramm beendet) |
| --- | --- | --- |
| Nachrichten je Richtung | 154, alle genau einmal und in der richtigen Reihenfolge | 1.649, alle genau einmal und in der richtigen Reihenfolge |
| Direkt versandt | 147 von 154 (die übrigen 7 vor dem Verbindungsaufbau) | 580 in einer Richtung, 579 in der anderen, alle bei offener Direktverbindung versandten Nachrichten |
| Verbindung offen nach | 1,9 s | 2,0 s |
| Hin- und Rücklaufzeit auf der Direktverbindung (Loopback) | Median 2,0 ms, 95. Perzentil 3,6 ms | Median 1,6 ms, 95. Perzentil 2,4 ms |
| Nachrichten über das Relay | 18 statt 370 (95 % weniger) | 2.478 statt 3.800 (35 % weniger, die Direktverbindung war absichtlich rund 32 der 50 Sekunden unterbrochen) |
| Computer schließt die Verbindung | | Nach 31 ms auf dem Relay, nach 10,7 s wieder direkt (Wartezeit bis zum ersten neuen Versuch) |
| Hilfsprogramm beendet | | Nach 10,1 s auf dem Relay (das Handy erkannte den Ausfall und wartete zunächst die gesamten 8 Sekunden für den ICE-Neustart), nach 21 s wieder direkt |

Ein weiterer Test im Review prüfte den Betrieb mit längeren Pausen. Nur der Computer sendete: 50 Sekunden lang alle 12 Sekunden eine Nachricht, mit jeder zweiten eine Berechtigungsentscheidung. Alle 5 Nachrichten kamen genau einmal und in der richtigen Reihenfolge an, 4 über die Direktverbindung. Beide Entscheidungen gingen über das Relay. Die Verbindung blieb in allen Pausen offen und wurde nie als inaktiv gemeldet. Mit eingeschalteten mDNS-Namen in Chromium (beide angebotenen Kandidaten endeten auf `.local`) ergab der Test mit gleichmäßigem Verkehr dieselben Ergebnisse. Die Verbindung stand nach 1,9 s.

Was bedeutet das für das kostenlose Tageskontingent des Relays? Nachrichten, die das Relay live an eine geöffnete Handy-App sendet, speichert es nicht mehr. Ohne Direktverbindung verbraucht eine Stunde Live-Ansicht etwa 7.000 bis 10.000 Einheiten. Fast alle entfallen auf Anfragen: Der Computer sendet während des Streamings einmal pro Sekunde und fragt bei geöffneter Handy-App alle 3 Sekunden das Relay ab. Steht die Direktverbindung, gehen Nachrichten für das Handy vom Mod an das Hilfsprogramm auf dem Computer. Das Relay wird nur alle 15 Sekunden abgefragt. Das senkt die Zahl der Abfragen pro Stunde von 1.200 auf 240 und ihren Verbrauch von 2.400 auf 480 Einheiten. Hinzu kommen pro Verbindungsaufbau je ein Angebot und eine Antwort sowie der Verkehr über das Relay, solange keine Direktverbindung besteht. Insgesamt ergibt das rund 500 Einheiten pro Stunde Live-Ansicht. Die Schätzung beruht auf dem Code und den im Versuch gemessenen Anteilen. Eine Messung an einem echten Relay steht aus.

## Für Agenten und Entwickler

**Code**

| Bestandteil | Ort |
| --- | --- |
| Gemeinsame Regel, Frames, Bestätigungen und Konstanten | `packages/protocol/src/direct.ts` und die Leser für `rtc.*` in `packages/protocol/src/messages.ts` |
| Handy-Verbindung und Einstellungen | `web/src/remote/direct.ts` und `web/src/remote/direct-prefs.ts`, eingebunden in `web/src/remote/live.ts`. Einstellungen in `web/src/screens/Settings.tsx` |
| Hilfsprogramm | `core/src/direct/` (`mod.rs` für Sockets, STUN und Ausgabe, `api.rs` für die Loopback-API, `peer.rs` für die Verbindung eines Handys über str0m, `frames.rs` und `stun.rs`) |
| Mod | `plugin/src/bridge/direct.ts` (Start des Hilfsprogramms, Beantwortung der Angebote und API), `plugin/src/bridge/outbox.ts` (Verbindungsweg je Sender), `plugin/src/mirror/transport.ts` (Signalisierung und Frames) und `plugin/src/route.ts` (`/afar status` und `/afar direct`) |

**Übertragungsformat.** Die Signalisierung verwendet gewöhnliche verschlüsselte Nachrichten: `rtc.offer {linkId, sdp}`, `rtc.answer {linkId, sdp}`, `rtc.ice {linkId, candidates}` (1 bis 32 Kandidatenzeilen) und `rtc.bye {linkId?, reason, detail?}`. Mögliche Gründe sind `off`, `unavailable`, `failed` und `closed`. Wartet das Hilfsprogramm auf seine Freigabe, kommt bei `unavailable` noch `detail: unaccepted` hinzu (ein Handy, das dieses Detail nicht kennt, wartet weiterhin 10 Minuten). Die Signalisierung verwendet eigene Sequenzblöcke und läuft stets über das Relay. Der Kanal heißt `afar` und garantiert zuverlässige, geordnete Zustellung. Jede Nachricht auf dem Kanal hat eines dieser Formate:

- Das JSON eines verschlüsselten Nachrichtenpakets.
- `{"t":"ack","marks":[[block,seq],...]}` mit den neuesten 32 Blöcken des Empfängers.
- `{"t":"hb"}`, mindestens einmal alle 2 Sekunden gesendet.
- `{"t":"bye"}`.
- Ein Teilstück `{"t":"p","id","i","n","d"}`.

**Hilfsprogramm.** `afar-core direct --room <id> --parent-pid <pid> [--bind <ip>]... [--stun none|host:port]`. Das Hilfsprogramm bindet einen UDP-Port an die Adresse der Standardroute (IPv4 und IPv6) oder nur an die mit `--bind` angegebenen Adressen. Seine erste Ausgabezeile lautet `{"type":"ready","port","token","helperVersion","direct":1}`. Danach schreibt es `{"type":"link","peer","linkId","state":"open"|"quiet"|"closed","reason"}` und `{"type":"frame","peer","envelope"}` sowie alle 5 Sekunden eine Leerzeile, die Leser überspringen. Scheitert das Schreiben dieser Leerzeile, ist die lesende Sitzung beendet und das Hilfsprogramm beendet sich sofort. Nach 4 Sekunden ohne Nachricht vom Handy gilt die Verbindung als inaktiv. Das Handy sendet seine Lebenszeichen in Abständen von höchstens 3 Sekunden. Meldet es sich wieder, gilt die Verbindung erneut als offen. Nach 15 Sekunden Stille schließt sie sich. Die Loopback-API (Bearer-Token, nur auf 127.0.0.1) bietet folgende Endpunkte:

- `POST /v1/rtc/offer`, `/v1/rtc/ice`, `/v1/rtc/close`. Ein abgelehntes Angebot lässt die bestehende Verbindung unberührt. `ice` überspringt unbrauchbare Kandidatenzeilen, etwa die `.local`-Namen eines Handys. Nur wenn keine einzige Zeile verwendbar ist, lautet die Antwort 400.
- `POST /v1/rtc/send` liefert die letzten Sequenzmarken des Handys oder 409, wenn die Verbindung nicht offen ist.
- `POST /v1/rtc/ack`.
- `GET /v1/rtc/peers`.
- `POST /v1/heartbeat` (alle 5 Sekunden, nach zwei Minuten ohne Lebenszeichen beendet sich das Hilfsprogramm, ein einzelner Fehlschlag reicht dafür nicht) und `/v1/shutdown`.

**Warum str0m?** Das Hilfsprogramm verwendet [str0m](https://github.com/algesten/str0m) 0.26 (ohne eigene Ein- und Ausgabe, Datenkanäle über SCTP, ICE mit Neustarts). Unter Windows (CNG) und macOS nutzt es die Kryptografiefunktionen des Betriebssystems. Unter Linux kommt das vollständig in Rust geschriebene Backend von str0m zum Einsatz. Mit cargo-zigbuild lassen sich musl-Builds plattformübergreifend ohne C-Toolchain erstellen. Das Design ohne eigene Ein- und Ausgabe passt zum Betrieb des Hilfsprogramms in einem einzigen Thread. Unser Crate kann `#![forbid(unsafe_code)]` beibehalten und die Verbindung im Speicher mit einer zweiten str0m-Gegenstelle testen. webrtc-rs würde eine eigene asynchrone Laufzeitumgebung und Medienfunktionen mitbringen, die wir nicht brauchen. str0m vergrößert das Windows-Hilfsprogramm um etwa 2,1 MB. Insgesamt sind es 4,6 MB, wenn str0m und seine SCTP- und DTLS-Crates auf Größe optimiert gebaut werden. Die reine Rust-Kryptografie benötigt rund 1,5 MB zusätzlich. Mit diesem Backend ist das Windows-Hilfsprogramm 6,1 MB groß. Für Linux ist daher eine Größe nahe dem Zielwert von 6 MB zu erwarten. Unter Linux wurde sie noch nicht gemessen.

**Tests**

- `cargo test -p afar-core`: Frames, STUN, Verbindung zu einem im Speicher simulierten Handy (Aufbau, Lebenszeichen und Stille, Abschluss, Zeitüberschreitung und ICE-Neustart) sowie der Prozess über Loopback (`core/tests/direct.rs`).
- `packages/protocol/test/direct.test.ts`: Frames und Wechsel des Verbindungswegs.
- `web/src/remote/direct.test.ts`: Handy-Verbindung mit einer simulierten RTCPeerConnection.
- `plugin/tests/direct-link.test.ts`: Angebote, Ausschalten, Frames, Relay-Rückfall des Postausgangs, erneutes Senden, erneute Prüfung und Pause, Entscheidungen über das Relay, ein Direktverbindungs-Frame beim Relay-Wechsel sowie inaktive Verbindungen.

Der beschriebene Praxistest lief außerhalb des Repositorys. Ein Node-Skript startete das Hilfsprogramm mit `--bind 127.0.0.1 --stun none`, bündelte den Handy-Code in einer Seite, die per abgefangener Anfrage ausgeliefert wurde, und steuerte Chromium ohne grafische Oberfläche mit `--allow-loopback-in-peer-connection`.
