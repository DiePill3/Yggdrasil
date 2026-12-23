# Yggdrasil auf dem NAS betreiben

> **Noch keine Fremden einladen.** Benutzerkonten (P23) und der Filter auf dem Server (P24) sind fertig. Es fehlen noch Sicherung,
> Grenzen je Konto, die Sicherheitsprüfung und die rechtlichen Seiten: die Aufgaben **P26–P29** in [AUFGABEN.md](AUFGABEN.md).
> Bis dahin nur Leute einladen, die du kennst. Ohne Benutzerkonten sieht und ändert jeder mit dem Passwort **alle** Welten.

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
   | `PUID`, `PGID` | Benutzer und Gruppe, denen der Ordner gehört (siehe „Ordnerrechte“) |
   | `YGGDRASIL_PORT` | Port auf dem NAS, nur unter `127.0.0.1` erreichbar |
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
Verwaltungsdateien nach `.sicherung/`; eine eigene Sicherung des Ordners (siehe „Aktualisieren“) ist trotzdem ratsam.
Weitere Konten lädst du unter 👤 → „Verwaltung“ ein. Passwort des Admins vergessen: derselbe Befehl mit `passwort <Anmeldename>`; `liste` zeigt alle Konten.

**Auf einem anderen Rechner bauen** (schwaches NAS): dort `docker buildx build --platform linux/arm64 -t yggdrasil:aktuell --load .`
(bzw. `linux/amd64`), dann `docker save yggdrasil:aktuell | ssh nas docker load`, auf dem NAS `docker compose up -d --no-build`.

## Ordnerrechte

Der Container läuft nie als Root, sondern mit `PUID`/`PGID`. Diese Nummern müssen im Datenordner schreiben dürfen:

```sh
id meinbenutzer                          # zeigt uid und gid, auf Synology oft 1026 und 100
mkdir -p /volume1/yggdrasil
sudo chown -R 1026:100 /volume1/yggdrasil
chmod 700 /volume1/yggdrasil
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

## Aktualisieren und zurückgehen

1. **Sichern** (eine eingebaute Sicherung kommt mit P26):

   ```sh
   docker compose stop yggdrasil
   sudo cp -a /volume1/yggdrasil "/volume1/yggdrasil-$(date +%F)"
   ```

2. **Alte Version benennen**, damit du zurück kannst: `docker tag yggdrasil:aktuell yggdrasil:vorher`
3. **Neue Version bauen:** `git pull`, dann `docker compose up -d --build`. Wer eigene Änderungen an `compose.yaml` hat, legt sie besser in
   `compose.override.yaml`.
4. **Prüfen:** `docker compose ps` („healthy“), anmelden, eine Welt öffnen.

**Zurück:** In `.env` `YGGDRASIL_VERSION=vorher` setzen, dann `docker compose up -d --no-build`. Hat die neue Version Daten schon
umgestellt, zusätzlich den gesicherten Ordner zurücklegen; was seitdem gespeichert wurde, ist dann weg. Später die Zeile
`YGGDRASIL_VERSION` wieder entfernen.

Für neue Sicherheitskorrekturen von Node und Linux gelegentlich `docker compose build --pull` und `docker compose up -d`, für den Tunnel
`docker compose --profile tunnel pull cloudflared`.

## Beenden, Protokoll, Zustand

- **`docker compose stop`** beendet sauber: nichts Neues annehmen, Live-Verbindungen schließen, laufende Speicherungen fertig schreiben
  (höchstens 15 s). Browser verbinden sich nach dem Neustart selbst wieder.
- **Stromausfall:** Yggdrasil schreibt erst eine Zwischendatei und benennt sie dann um. Eine halb geschriebene Karte entsteht so auch bei
  einem harten Abbruch des Programms nicht. Die letzten Sekunden können bei Stromausfall fehlen; dagegen helfen USV und Sicherung.
- **Protokoll:** `docker compose logs` zeigt Start, Fehler und fehlgeschlagene Anmeldungen, höchstens 3 × 10 MB. Einladungsschlüssel, Cookies und
  Passwörter werden geschwärzt. Die Adressen der Besucher bei Fehlversuchen sind personenbezogene Daten (Hinweis für P29).
- **Zustand:** `/api/gesund` antwortet `{"ok":true}`, solange Yggdrasil läuft und im Datenordner schreiben darf.

## Ohne Docker

Node ab 22.18, `npm ci`, `npm run build`, dann `node server/index.mjs` als Dienst mit `YGGDRASIL_PASSWORT` und `YGGDRASIL_DATA`. Läuft der Proxy auf
demselben Rechner, bei `127.0.0.1` bleiben; `YGGDRASIL_PROXY` ist dann unnötig.
