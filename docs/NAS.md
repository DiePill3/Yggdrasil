# Yggdrasil auf dem NAS betreiben

> **Bevor du Fremde einlädst**, muss jeder Punkt erledigt sein. Die Software ist geprüft ([SICHERHEIT.md](SICHERHEIT.md)), dein Betrieb noch nicht:
>
> - [ ] Benutzerkonten sind eingeschaltet. Ohne sie sieht und ändert jeder mit dem Passwort **alle** Welten.
> - [ ] Impressum, Datenschutz und Nutzungsregeln sind ausgefüllt und von einer fachkundigen Person geprüft.
> - [ ] Der Betrieb am eigenen NAS ist mit einer Testwelt ausprobiert.
> - [ ] Die Sicherung läuft auf ein zweites Ziel, und das Zurückholen ist einmal geübt.
> - [ ] Die eigene Runde hat einen Probelauf gemacht.
>
> Die ausführliche Checkliste steht in [SICHERHEIT.md](SICHERHEIT.md#checkliste-vor-dem-öffnen).

Stand der Prüfung: Server, Proxy-Auswertung und Inhalt des Images sind ohne Docker getestet. Auf dem Entwicklungsrechner gab es
kein Docker – **der Bau des Images, `compose.yaml` und die Klickwege der NAS-Oberflächen sind nicht am echten Gerät geprüft.**

## Voraussetzungen

- NAS oder Server mit 64-Bit-Prozessor (Intel/AMD = `amd64` oder ARM = `arm64`). 32-Bit-ARM geht nicht.
- Docker mit Compose v2 (`docker compose version`), auf Synology „Container Manager“, auf QNAP „Container Station“.
- SSH-Zugang für die Befehle unten und etwa 2 GB freier Speicher während des Bauens.
- Für den Zugriff von außen: eine eigene Domain und entweder ein Reverse-Proxy mit Zertifikat **oder** ein Cloudflare-Konto.

## Einrichten

1. **Projekt aufs NAS holen**, z. B. nach `/volume1/docker/yggdrasil` (mit `git clone` oder als kopierter Ordner).
2. **Einstellungen anlegen:** `cp .env.beispiel .env`, dann `.env` ausfüllen und mit `chmod 600 .env` schützen.

   | Eintrag | Bedeutung |
   |---|---|
   | `YGGDRASIL_PASSWORT` | Passwort der Spielleitung, Pflicht bis zum Einschalten der Benutzerkonten. Lang wählen, in einfache Anführungszeichen setzen. |
   | `YGGDRASIL_ORDNER` | Ordner mit den Welten, z. B. `/volume1/yggdrasil` |
   | `YGGDRASIL_SICHERUNG_ORDNER` | Ordner für die tägliche Sicherung, möglichst auf einem anderen Volume (siehe „Sicherung“) |
   | `PUID`, `PGID` | Benutzer und Gruppe, denen beide Ordner gehören (siehe „Ordnerrechte“) |
   | `YGGDRASIL_PORT` | Port auf dem NAS, nur unter `127.0.0.1` erreichbar |
   | `YGGDRASIL_SPEICHER` | höchster Arbeitsspeicher für Yggdrasil, Vorgabe `1536m`, mindestens `1g`. Darüber beendet Docker nur Yggdrasil und startet es neu, statt das ganze NAS auszubremsen. |
   | `YGGDRASIL_PROXY` | nur mit eigenem Proxy-Netz nötig (siehe „Welchem Proxy wird vertraut?“) |
   | `CLOUDFLARE_TUNNEL_TOKEN` | nur für den Cloudflare-Tunnel |

3. **Ordner anlegen und Rechte setzen** (siehe unten). Vorhandene Welten: den Inhalt von `welten/` hineinkopieren,
   während Yggdrasil auf dem PC beendet ist.
4. **Bauen und starten:**

   ```sh
   docker compose up -d --build
   docker compose ps          # nach etwa 30 Sekunden: „healthy“
   docker compose logs -f
   ```

5. **Zugang von außen** einrichten: Reverse-Proxy oder Cloudflare-Tunnel, siehe unten.

Startet der Container ständig neu, steht der Grund in den Logs, meist ein fehlendes Passwort oder fehlende Schreibrechte.
Meldet der Bau einen Fehler bei `--platform=$BUILDPLATFORM`, ist Docker älter: `DOCKER_BUILDKIT=1 docker compose build`.

**Passwort als Hash statt in `.env`:** `YGGDRASIL_PASSWORT` leer lassen und einmal ausführen:

```sh
docker compose run --rm yggdrasil node server/zugang.mjs 'mein langes Passwort'
docker compose up -d
```

Der Hash liegt dann in `.zugang.json` im Datenordner. Der Befehl bleibt im Verlauf der Shell stehen.

## Benutzerkonten einschalten

Im Browser mit dem bisherigen Passwort anmelden, „🌐 Internet“ → Schritt „Schutz“ → Benutzerkonten. Oder auf dem NAS:

```sh
docker compose exec yggdrasil node server/konten-befehl.mjs einrichten <Anmeldename>
```

Der Befehl gibt einen einmaligen Link aus, mit dem du das Passwort setzt. Vorhandene Welten gehören danach diesem Admin-Konto, Spieler
bleiben angemeldet, das gemeinsame Passwort gilt nicht mehr und kann aus `.env` entfallen. Yggdrasil kopiert vorher seine
Verwaltungsdateien nach `.sicherung/`; eine Sicherung vorweg (siehe „Sicherung“) ist trotzdem ratsam.
Weitere Konten lädst du unter 👤 → „Verwaltung“ ein. Passwort des Admins vergessen: derselbe Befehl mit `passwort <Anmeldename>`; `liste` zeigt alle Konten.

**Auf einem anderen Rechner bauen** (schwaches NAS): dort `docker buildx build --platform linux/arm64 -t yggdrasil:aktuell --load .`
(bzw. `linux/amd64`), dann `docker save yggdrasil:aktuell | ssh nas docker load`, auf dem NAS `docker compose up -d --no-build`.

## Ordnerrechte

Der Container läuft nie als Root, sondern mit `PUID`/`PGID`. Diese Nummern müssen im Datenordner schreiben dürfen:

```sh
id meinbenutzer                          # zeigt uid und gid, auf Synology oft 1026 und 100
mkdir -p /volume1/yggdrasil /volume2/yggdrasil-sicherung
sudo chown -R 1026:100 /volume1/yggdrasil /volume2/yggdrasil-sicherung
sudo chmod 700 /volume1/yggdrasil /volume2/yggdrasil-sicherung
```

- Am besten ein eigener NAS-Benutzer ohne weitere Rechte. Den Ordner nicht im Netz freigeben: Darin liegen alle Kampagnen
  und in `.zugang.json` der Schlüssel der Anmeldungen.
- Fehlt der Ordner beim ersten Start, legt Docker ihn als Root an. Dann meldet Yggdrasil „darf im Datenordner nicht
  schreiben“ und nennt Benutzer und Gruppe; `chown` wie oben behebt das.
- Synology und QNAP verwalten Freigaben zusätzlich mit eigenen Zugriffslisten (ACL). Hilft `chown` nicht, dem Benutzer in der
  NAS-Oberfläche „Lesen/Schreiben“ auf den Ordner geben.
- Der Datenordner gehört auf ein lokales Laufwerk des NAS, nicht auf ein eingehängtes Netzlaufwerk.

## Weg A: Reverse-Proxy mit HTTPS

Der Browser spricht HTTPS mit dem Proxy, der Proxy HTTP mit `127.0.0.1:5178`. Im Router nur den HTTPS-Port (443) auf das NAS
leiten, **nie** 5178. Der Proxy muss vier Dinge können:

| Was | Warum |
|---|---|
| `Host` unverändert durchreichen, mit Port, falls nicht 443 | sonst lehnt Yggdrasil Änderungen ab („Anfrage von einer fremden Seite“) |
| `X-Forwarded-Proto: https` und `X-Forwarded-For` setzen | sicheres Cookie und eine Passwort-Bremse je Besucher |
| Antworten nicht puffern, Leerlauf mindestens 60 s | Live-Ereignisse; Yggdrasil meldet sich alle 25 s |
| Anfragen bis 200 MB, lange Sendezeit | Hochladen von Video und Ton |

**nginx** (auch „Erweitert“ in Nginx Proxy Manager, dort nur die Zeilen ab `client_max_body_size`):

```nginx
location / {
    proxy_pass http://127.0.0.1:5178;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    client_max_body_size 200m;
    proxy_request_buffering off;
    proxy_buffering off;
    proxy_read_timeout 1h;
    proxy_send_timeout 1h;
}
```

**Caddy** braucht nur `reverse_proxy 127.0.0.1:5178` und holt das Zertifikat selbst.

**Synology (DSM 7):** Systemsteuerung → Anmeldeportal → Erweitert → Reverse Proxy → Erstellen. Quelle: HTTPS, dein Hostname, Port 443;
Ziel: HTTP, `localhost`, 5178. Das Zertifikat unter Sicherheit → Zertifikat holen und dem Eintrag zuordnen. Unter „Benutzerdefinierter
Kopf“ `X-Forwarded-Proto` = `https` ergänzen, falls das Cookie kein `Secure` bekommt (Prüfung unten). Die Zeitlimits im Reiter
„Erweiterte Einstellungen“ auf 3600 Sekunden stellen. Synologys Weboberfläche belegt teils selbst 443; dann einen eigenen Hostnamen nehmen.

**QNAP (QTS 5):** Systemsteuerung → Netzwerk- und Dateidienste → Netzwerkzugriff → Reverse Proxy, Quelle und Ziel wie oben. Bietet deine
Version keine Zeitlimits an, Nginx Proxy Manager als Container nehmen.

### Prüfen, ob der Proxy alles richtig weitergibt

1. Vom Handy **ohne WLAN** einmal ein falsches Passwort eingeben. `docker compose logs yggdrasil` muss die öffentliche Adresse des Handys
   nennen. Steht dort `172.28.78.1`, setzt der Proxy kein `X-Forwarded-For`; steht dort eine andere interne Adresse, fehlt ein
   weiterer Proxy in `YGGDRASIL_PROXY`.
2. Nach der Anmeldung in den Entwicklerwerkzeugen unter Cookies: `wb_zugang` hat `Secure` und `HttpOnly`.
3. Spieltisch in zwei Fenstern öffnen und würfeln: Der Wurf erscheint sofort im anderen.

### Welchem Proxy wird vertraut?

`X-Forwarded-*` kann jeder Besucher erfinden. Yggdrasil glaubt diese Köpfe nur, wenn die Verbindung von einer Adresse aus
`YGGDRASIL_PROXY` kommt, und liest `X-Forwarded-For` von rechts: Vertrauenswürdige Stationen werden übersprungen, die erste andere
Adresse ist der Besucher. Loopback zählt immer. Einträge sind Adressen oder Netze (`172.28.78.1`, `10.0.0.0/24`, `fd00:78::/64`),
durch Komma getrennt. Tippfehler und „alle“ (`0.0.0.0/0`) verhindern den Start.

Voreingestellt sind `172.28.78.1` (das NAS, wie der Container es sieht) und `172.28.78.10` (`cloudflared`). Deshalb den Port in
`compose.yaml` bei `127.0.0.1` lassen: Offen im Netz könnte ein Gerät sonst je nach NAS ebenfalls als `172.28.78.1` erscheinen.
Ist das Netz `172.28.78.0/24` schon vergeben, alle Vorkommen in `compose.yaml` und `YGGDRASIL_PROXY` zusammen ändern.

**Proxy als Container** (z. B. Nginx Proxy Manager im Netz `proxynetz`): `compose.override.yaml` anlegen, Docker liest sie von selbst mit
(`!reset` braucht Compose ab 2.24, sonst die Zeile `ports` in `compose.yaml` löschen):

```yaml
services:
  yggdrasil:
    ports: !reset []
    networks:
      proxynetz: {}
networks:
  proxynetz:
    external: true
```

Das Ziel im Proxy ist dann `http://yggdrasil:5178`. In `.env` die Adresse des Proxys eintragen, `docker network inspect proxynetz` zeigt sie.
Trägst du das ganze Netz ein, vertraust du jedem Container darin.

## Weg B: fester Cloudflare-Tunnel

Keine Freigabe im Router; die Adresse bleibt gleich (anders als beim „Schnellen Tunnel“ des Assistenten in [INTERNET.md](INTERNET.md)).
Der Verkehr läuft über Cloudflare und wird dort entschlüsselt.

1. Im Cloudflare-Dashboard unter Zero Trust einen Tunnel vom Typ „Cloudflared“ anlegen. Aus dem angezeigten Befehl nur das Token kopieren.
2. Token in `.env` bei `CLOUDFLARE_TUNNEL_TOKEN` eintragen. Es öffnet den Tunnel in dein Netz, also wie ein Passwort behandeln.
3. Beim Tunnel einen öffentlichen Hostnamen anlegen, Dienst `HTTP`, Adresse `yggdrasil:5178`.
4. Starten: `docker compose --profile tunnel up -d`. `CLOUDFLARED_VERSION` in `.env` legt auf Wunsch eine feste Version fest.

- **Uploads:** Cloudflare begrenzt Anfragen im kostenlosen Tarif auf 100 MB. Größere Videos über das eigene Netz hochladen.
- **`YGGDRASIL_PROXY_CLOUDFLARE`** bleibt leer. Cloudflare hängt den Besucher auch an `X-Forwarded-For` an, das genügt. Mit `1` zählt
  zusätzlich `CF-Connecting-IP`; nur einschalten, wenn **jeder** Weg über Cloudflare führt. Ein gewöhnlicher Reverse-Proxy reicht einen
  erfundenen Kopf durch, und die Passwort-Bremse wäre umgangen.
- Im Assistenten „🌐 Internet“ meldet Yggdrasil im Container „cloudflared nicht gefunden“. Das ist richtig, er wird hier nicht gebraucht.

## Sicherung

Yggdrasil sichert jede Nacht um 3 Uhr den ganzen Datenordner: alle Welten mit Bildern, Ton, Versionen und Papierkorb, dazu Konten und
Zugangsschlüssel. War es zu der Zeit aus, holt es die Sicherung nach dem Start nach. Spielen geht dabei weiter. Unveränderte Dateien
liegen nur einmal im Ziel, eine neue Sicherung braucht also wenig Platz. Uhrzeit, Aufbewahrung (7 Tage, 4 Wochen, 6 Monate),
„Jetzt sichern“ und „Alle Stände prüfen“: 👤 → „Verwaltung“ → „💾 Sicherung“, ohne Benutzerkonten der Knopf „💾 Sicherung“ in der Kopfzeile.
Schlägt etwas fehl, ist die letzte Sicherung zu alt oder wird der Platz knapp, erscheint dort ein Warnknopf. Yggdrasil verschickt keine Mails.

> **Der Sicherungsordner enthält alles**, auch verborgene Karten, Passwort-Hashes und Anmeldeschlüssel, und ist nicht verschlüsselt.
> Nicht im Netz freigeben. Gelöschte Welten und Konten stehen darin, bis die letzte Sicherung mit ihnen abgelaufen ist.

### Ziele einrichten

**Hauptziel:** `YGGDRASIL_SICHERUNG_ORDNER` in `.env`, Rechte wie beim Datenordner. Ein anderes Volume oder eine USB-Platte hilft auch bei einem
Plattenschaden, ein Ordner daneben nur gegen Versehen. Legt Docker den fehlenden Ordner selbst an, gehört er Root und die Sicherung meldet
fehlende Rechte; dann `chown` nachholen.

**Zweites Ziel**, z. B. ein anderes NAS:

1. Die Freigabe des anderen Geräts am NAS einhängen (Synology: File Station → Werkzeuge → Remote-Ordner; sonst NFS oder SMB in `/etc/fstab`,
   bei NFS mit `soft,timeo=100`, damit ein ausgeschaltetes Gerät nichts blockiert). `PUID`/`PGID` müssen dort schreiben dürfen.
2. In `.env` `YGGDRASIL_SICHERUNG2_ORDNER` setzen, in `compose.yaml` die beiden Zeilen zu `/sicherung2` einkommentieren, `docker compose up -d`.
3. In „💾 Sicherung“ prüfen, ob beim zweiten Ziel der freie Platz des **anderen** Geräts steht, dann „Jetzt sichern“.

Wird das Laufwerk erst nach dem Container eingehängt, sieht der Container weiter den leeren Ordner: `docker compose restart yggdrasil`.
Yggdrasil legt im Ziel ein Kennzeichen ab. Fehlt es später, ist das Laufwerk nicht eingehängt; dann schreibt Yggdrasil nichts und warnt.
Beim allerersten Mal erkennt es nur, ob das zweite Ziel auf demselben Laufwerk liegt wie die Welten. Auf Btrfs (Synology) zählt jede
Freigabe als eigenes Laufwerk, dort ist der Blick auf den freien Platz die einzige Kontrolle. Neues, leeres Laufwerk: „Ziel einrichten“ wählen.

### Eine Welt zurückholen

Mit Benutzerkonten holt der Besitzer seine Welt selbst zurück (👤 oder ⚙️ der Welt), ein Admin jede Welt; sie geht dann an den Besitzer, nicht
an den Admin. Üblich ist eine neue Welt daneben. „Ersetzen“ verlangt den Namen der Welt und sichert den jetzigen Stand vorher 30 Tage lang.
In einem Terminal auf dem NAS:

```sh
docker compose exec yggdrasil node server/sicherung-befehl.mjs liste
docker compose exec yggdrasil node server/sicherung-befehl.mjs welt <Stand> "<Name der Welt>"
```

Gibt es das Konto des Besitzers nicht mehr, mit `--konto=<Anmeldename>` ein anderes angeben.

### Ernstfall: Datenordner weg oder kaputt

Auf einem neuen NAS zuerst wie unter „Einrichten“ Projekt, `.env` und den Sicherungsordner bereitstellen, dann ab Schritt 2.

1. Anhalten und den alten Ordner beiseitelegen, nicht löschen:

   ```sh
   docker compose stop yggdrasil
   sudo mv /volume1/yggdrasil /volume1/yggdrasil-kaputt
   ```

2. Einen neuen, leeren Ordner mit denselben Rechten anlegen (siehe „Ordnerrechte“).
3. Die letzte Sicherung zurückholen. Jede Datei wird dabei mit ihrer Prüfsumme verglichen:

   ```sh
   docker compose run --rm yggdrasil node server/sicherung-befehl.mjs liste
   docker compose run --rm yggdrasil node server/sicherung-befehl.mjs alles letzte
   ```

   Statt `letzte` geht jeder Stand aus der Liste. Vom zweiten Ziel: `--ziel=/sicherung2` anhängen. Ist ein Stand beschädigt, schreibt der
   Befehl nichts und nennt die Dateien; mit `--trotzdem` holt er alles außer diesen.
4. `docker compose up -d`, anmelden, ein paar Welten öffnen. Unter „💾 Sicherung“ gegebenenfalls „Ziel einrichten“, damit die Stände weitergeführt werden.
5. Alles, was nach dem Stand gespeichert wurde, fehlt. Den alten Ordner erst löschen, wenn alles stimmt.

**Gelöschtes bleibt gelöscht:** Am Sicherungsziel liegt eine Löschliste (`loeschliste.json`, nur Kennungen gelöschter Konten und Welten sowie
Sperren). `alles` übernimmt sie, und beim nächsten Start werden Konten und Welten, die nach dem Stand gelöscht wurden, wieder entfernt; das
Verwaltungsprotokoll nennt es. Sollen sie ausnahmsweise mit zurück, `--mit-geloeschten` anhängen. Fehlt die Liste am Ziel, etwa weil es beim
Löschen nicht erreichbar war, kennt Yggdrasil nur den Stand aus der Sicherung. Nach einer alten Sicherung gelten auch alte Passwörter,
Einladungen, Meldungen und Rechtstexte wieder: nachsehen und gegebenenfalls „Alle Geräte abmelden“.

Den Ernstfall einmal in Ruhe üben: `liste` und danach `alles letzte --nach=/tmp/probe` (bei großen Welten statt `/tmp` einen eingehängten Ordner nehmen).

**Ganz ohne Yggdrasil:** `yggdrasil-sicherung/staende/<Stand>/dateien.tsv` nennt je Zeile Prüfsumme, Größe, Zeit und Pfad; der Inhalt liegt unter
`yggdrasil-sicherung/inhalt/<erste zwei Zeichen>/<Prüfsumme>` als gewöhnliche Datei. Der genaue Aufbau und ein Skript stehen in der `LIESMICH.txt` daneben.

## Konten, Grenzen und Protokoll

Alles unter 👤 → „Verwaltung“, nur für Admins und nur mit Benutzerkonten. Admins sehen Namen, Größen und Besitzer der Welten, nicht deren Inhalt.

- **Grenzen:** Standard je Konto sind 1 GB Speicher, 10 Welten, 20 Spieler je Welt, 100 MB je Datei und 10 MB je Dokument. Für einzelne Konten unter
  „Konten“ → „Grenzen“ ändern. Admins sind ohne eigene Einstellung unbegrenzt. Wer die Grenze erreicht, kann weiter lesen, löschen und herunterladen.
  Vor dem Einladen ausrechnen: Zahl der Konten × Speicherplatz sollte auf das Volume passen, dazu die Sicherungen.
- **Reserve:** Sind auf dem Volume weniger als 2 GB frei (einstellbar), nimmt Yggdrasil keine neuen Dateien an. Kleine Änderungen gehen weiter.
  Liegen die Sicherungen auf demselben Volume, die Reserve größer wählen. Kontingente des NAS erkennt Yggdrasil nicht immer; maßgeblich ist, was der Container als frei sieht.
- **Gelöschte Welten** kann der Besitzer 30 Tage lang zurückholen. Sie liegen so lange in `.weltpapierkorb` im Datenordner und zählen zu seinem Speicher.
- **Fehlversuche und Bremse** zählen je Besucheradresse. Dafür muss `YGGDRASIL_PROXY` stimmen, sonst sehen alle Besucher aus wie einer.
- **Protokoll:** Vorgänge der Verwaltung und Angriffe, 90 Tage lang (7 bis 365 einstellbar), Adressen gekürzt. Es liegt in `.protokoll.jsonl` und damit auch in der Sicherung.

## Rechtliche Seiten, Meldungen, Sperren

Nur mit Benutzerkonten, unter 👤 → „Verwaltung“.

- **Rechtliches:** Impressum, Datenschutz und Nutzungsregeln selbst ausfüllen und veröffentlichen. Yggdrasil gibt nur eine Gliederung mit Fragen vor
  und zeigt, welche Daten es tatsächlich speichert. **Das ist keine Rechtsberatung; die Texte vor dem Betrieb rechtlich prüfen lassen.**
  Solange eine Seite fehlt oder Platzhalter enthält, kann sich niemand registrieren, auch nicht mit Einladung. Vorhandene Konten und
  Einladungslinks für Spieler gehen weiter. Ein Tunnel oder Proxy eines Anbieters gehört in die Datenschutzhinweise.
- **Neue Fassung:** Konten werden beim nächsten Öffnen um Zustimmung gebeten, nie am Spieltisch.
- **Meldungen:** kommen über „Inhalt melden“, auch von Besuchern ohne Konto. Es gibt keine Benachrichtigung per Mail: **regelmäßig nachsehen.**
  Einen gemeldeten Eintrag siehst du erst nach „Eintrag öffnen“, das wird protokolliert. Kontaktangaben löscht Yggdrasil 30 Tage nach
  Abschluss, spätestens nach 180 Tagen; abgeschlossene Meldungen nach einem Jahr.
- **Welt sperren:** Spieler und Mitspielleitungen sehen nur „nicht verfügbar“. Der Besitzer sieht deine Begründung, kann Stellung nehmen und die
  Welt herunterladen. Wer dieselben Dateien von Hand in eine neue Welt lädt, wird davon nicht aufgehalten; dann das Konto sperren.
- **Konto sperren:** Du wählst, ob seine Welten mitgesperrt werden. Ein gesperrtes Konto kann sich nicht anmelden und sieht den Grund daher nicht.

## Aktualisieren und zurückgehen

1. **Sichern:** `docker compose exec yggdrasil node server/sicherung-befehl.mjs jetzt` und warten, bis der Stand gemeldet wird.

2. **Alte Version benennen**, damit du zurück kannst: `docker tag yggdrasil:aktuell yggdrasil:vorher`
3. **Neue Version bauen:** `git pull`, dann `docker compose up -d --build`. Wer eigene Änderungen an `compose.yaml` hat, legt sie besser in
   `compose.override.yaml`.
4. **Prüfen:** `docker compose ps` („healthy“), anmelden, eine Welt öffnen.

**Zurück:** In `.env` `YGGDRASIL_VERSION=vorher` setzen, dann `docker compose up -d --no-build`. Hat die neue Version Daten schon
umgestellt, zusätzlich die Sicherung zurückholen (siehe „Ernstfall“); was seitdem gespeichert wurde, ist dann weg. Später die Zeile
`YGGDRASIL_VERSION` wieder entfernen.

Für neue Sicherheitskorrekturen von Node und Linux gelegentlich `docker compose build --pull` und `docker compose up -d`, für den Tunnel
`docker compose --profile tunnel pull cloudflared`.

## Beenden, Protokoll, Zustand

- **`docker compose stop`** beendet sauber: nichts Neues annehmen, Live-Verbindungen schließen, laufende Speicherungen fertig schreiben
  (höchstens 15 s). Browser verbinden sich nach dem Neustart selbst wieder.
- **Stromausfall:** Yggdrasil schreibt erst eine Zwischendatei und benennt sie dann um. Eine halb geschriebene Karte entsteht so auch bei
  einem harten Abbruch des Programms nicht. Die letzten Sekunden können bei Stromausfall fehlen; dagegen helfen USV und Sicherung.
- **Protokoll:** `docker compose logs` zeigt Start, Fehler und fehlgeschlagene Anmeldungen, höchstens 3 × 10 MB. Einladungsschlüssel, Cookies und
  Passwörter werden geschwärzt. Die Adressen der Besucher bei Fehlversuchen sind personenbezogene Daten und gehören in die Datenschutzhinweise.
- **Zustand:** `/api/gesund` antwortet `{"ok":true}`, solange Yggdrasil läuft und im Datenordner schreiben darf.

## Ohne Docker

Node ab 22.18, `npm ci`, `npm run build`, dann `node server/index.mjs` als Dienst mit `YGGDRASIL_PASSWORT` und `YGGDRASIL_DATA`. Läuft der Proxy auf
demselben Rechner, bei `127.0.0.1` bleiben; `YGGDRASIL_PROXY` ist dann unnötig.
Gesichert wird nach `<Datenordner>/.sicherung`; besser `YGGDRASIL_SICHERUNG` auf eine andere Platte setzen, auf Wunsch dazu `YGGDRASIL_SICHERUNG2`.
Die Befehle heißen hier `npm run sicherung -- liste` usw.
