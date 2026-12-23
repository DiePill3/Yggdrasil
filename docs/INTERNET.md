# Übers Internet spielen

Mitspieler außerhalb des eigenen Netzes einladen, ohne etwas im Router freizugeben. Yggdrasil bietet zwei Wege an;
eingerichtet wird beides im Assistenten **🌐 Internet** in der Kopfzeile (auch im Dialog 🎲 Spieler über „🌐 Übers Internet …“).
Nur die Spielleitung sieht den Assistenten.

## Welcher Weg?

| | Cloudflare-Tunnel | Tailscale |
|---|---|---|
| Was Spieler brauchen | nur den Einladungslink | die Tailscale-App und eine Einladung in dein Tailnet |
| Öffentlich erreichbar? | **ja** – jeder mit der Adresse sieht die Anmeldeseite | nein, nur Geräte im Tailnet |
| HTTPS | immer | mit `tailscale serve` |
| Adresse | zufällig, neu bei jedem Start | bleibt gleich |
| Konto | keins nötig („Schneller Tunnel“) | Tailscale-Konto |
| Programm auf dem Spielleitungs-Rechner | `cloudflared` | Tailscale |

Yggdrasil installiert und lädt nichts selbst herunter. Der Assistent prüft nur, ob `cloudflared` bzw. `tailscale` da ist
(Aufruf mit `--version`), und verlinkt sonst die offizielle Installationsseite:
[cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) ·
[Tailscale](https://tailscale.com/download).

Für Spielabende besser den Build nutzen (`npm run build`, dann `npm start`) statt `npm run dev`.

## Schritt für Schritt

1. **Weg wählen.** Der Assistent zeigt Vor- und Nachteile und ob das Programm gefunden wurde („Neu prüfen“ nach der Installation).
2. **Passwort setzen.** Pflicht für beide Wege: Ohne Passwort ist jeder Besucher Spielleitung. Der Assistent speichert es als
   scrypt-Hash in `<Daten>/.zugang.json` (mindestens 8 Zeichen; ändern nur mit dem bisherigen Passwort). Der Tab bleibt angemeldet,
   Spieler bleiben angemeldet. Kommt das Passwort aus `YGGDRASIL_PASSWORT`, lässt es sich nur dort ändern.
   Leiten mehrere Personen auf diesem Server, schaltest du hier stattdessen **Benutzerkonten** ein (README „Benutzerkonten“).
   Danach ist der Assistent nur noch für Admins sichtbar.
3. **Verbinden.**
   - *Cloudflare:* „▶ Tunnel starten“ ruft `cloudflared tunnel --no-autoupdate --url http://127.0.0.1:<Port>` auf und liest die
     Adresse `https://….trycloudflare.com` aus der Ausgabe. Der Tunnel läuft, bis du „Tunnel stoppen“ drückst oder Yggdrasil beendest.
     Die Adresse ändert sich bei jedem Start – Einladungslinks danach neu verschicken.
   - *Tailscale:* Der Assistent zeigt Tailnet-Namen (MagicDNS) und IP. Empfohlen ist HTTPS über `tailscale serve --bg <Port>`
     (einmal in einem Terminal; HTTPS-Zertifikate müssen in der Tailscale-Verwaltung erlaubt sein). Dann
     `https://<rechner>.<tailnet>.ts.net` als Einladungsadresse wählen und speichern. Ohne `serve` müsste Yggdrasil im Netz
     lauschen (`YGGDRASIL_HOST=0.0.0.0`, README „Auf Server/NAS betreiben“).
4. **Testen.** „🔎 Von außen erreichbar?“ ruft die Einladungsadresse von diesem Rechner aus auf und prüft, ob genau dieser
   Yggdrasil antwortet (mit einem Zufallswert) und ob HTTPS ankommt.
5. **Einladen.** Im Dialog 🎲 Spieler beginnen die Links jetzt mit der Einladungsadresse. Läuft der Tunnel, bekommen neue Links
   7 Tage Gültigkeit voreingestellt.

## Schutz beim öffentlichen Betrieb

- **Passwort** für die Spielleitung (siehe oben). Ohne Passwort beantwortet Yggdrasil Anfragen über einen Tunnel/Proxy und mit
  fremdem Host-Namen gar nicht (403) – auch nicht, wenn jemand einen Tunnel von Hand startet.
- **Benutzerkonten (P23, freiwillig):** Jedes Konto sieht nur eigene und mit ihm geteilte Welten; fremde antworten wie nicht vorhanden.
- **Einladungslinks mit Ablauf und Sperre:** je Spieler „Link gültig: unbegrenzt / 1 Tag / 7 Tage / 30 Tage“ (ab jetzt).
  Abgelaufen heißt: mit dem Link meldet sich niemand mehr neu an; wer schon angemeldet ist, bleibt es. „🚫 Sperren“ meldet
  sofort ab und lehnt den Link ab, bis „✓ Freigeben“ oder ein neuer Link (↻). „✕“ entfernt den Spieler.
- **Bremse gegen Raten:** Jede falsche Anmeldung dauert länger (0,4 s, 0,8 s, 1,6 s … höchstens 8 s); nach 10 Fehlversuchen in
  15 Minuten ist die Adresse gesperrt. Hinter dem Tunnel zählt die echte Adresse des Besuchers, nicht die des Tunnels.
  Wird von vielen Adressen geraten, sinkt die Zahl der Versuche für unbekannte Adressen; alle zugleich sperrt das nicht aus. Die Spielleitung am Rechner selbst wird nie mitgesperrt.
- **Anfragebremse (P27):** Zu viele Anfragen in kurzer Zeit bekommen 429 und die Bitte zu warten; die Oberfläche wartet selbst. Ein
  Spielabend mit 20 Geräten hinter einer Adresse bleibt weit darunter. Mit Benutzerkonten gelten dazu Grenzen je Konto ([NAS.md](NAS.md)).
- **Cookies:** HttpOnly, SameSite=Lax, über HTTPS mit `Secure`, 30 Tage. Anmeldungen überstehen einen Neustart.
  „Alle Geräte abmelden“ (Schritt 2) macht alle Anmeldungen ungültig, außer der des eigenen Tabs.
- **Fremde Seiten:** Ändernde Anfragen (POST/PUT/PATCH/DELETE) nur, wenn `Origin` zur eigenen Adresse passt; dazu
  eine strenge Content-Security-Policy (keine eingebetteten Skripte, kein Einbetten in fremde Seiten), `nosniff`,
  `Referrer-Policy: same-origin` und HSTS, sobald HTTPS genutzt wird (P28, [SICHERHEIT.md](SICHERHEIT.md)).
- **Weitergeleitete Köpfe** (`X-Forwarded-For/-Proto/-Host`) gelten nur, wenn die Verbindung von diesem Rechner kommt (dort läuft
  cloudflared bzw. `tailscale serve`) oder von einem Proxy aus `YGGDRASIL_PROXY`. `CF-Connecting-IP` zählt nur mit
  `YGGDRASIL_PROXY_CLOUDFLARE=1` (Einzelheiten: [NAS.md](NAS.md)).
- **Größenlimits:** Anmeldung 16 kB, Assistent 64 kB, JSON 256 kB, Karten und Werkzeuge 10 MB, Bilder 30 MB, Video/Ton 200 MB bzw. 100 MB (Musik), jeweils schon beim
  Empfang abgebrochen. Spieler dürfen nichts hochladen.
- **Entwicklungsmodus:** Vite liefert dort nur Oberflächen-Dateien aus (`/src`, `/node_modules`, `/@vite` …), nichts aus
  `welten/` oder anderen Projektdateien.

## Ton teilen über das Internet (TURN/STUN)

Ton teilen (🎵) geht direkt von Browser zu Browser. Über das Internet scheitert das oft an Routern; Yggdrasil zeigt dann einen
Hinweis. Abhilfe ist ein eigener STUN-/TURN-Server (z. B. coturn auf einem kleinen Server), eingetragen im Reiter
„Ton (TURN)“: Adresse (`stun:`, `turn:` oder `turns:`), bei TURN Benutzer und Kennwort. Yggdrasil baut keinen fremden Dienst
fest ein. Spieler bekommen die Angaben mit dem Ton-Stand – das TURN-Kennwort ist also für sie sichtbar; eigene Zugangsdaten
nur für diesen Zweck verwenden. Gilt ab dem nächsten „Ton teilen“.

## Bandbreite

Jedes Bild lädt jeder Spieler über deinen Upload. Der Reiter „Bandbreite“ listet die Bilder der Welt ab 2 MB. Faustregeln:
Karten auf 2000–3000 Pixel Breite verkleinern und als JPG/WebP speichern (oft unter 1 MB), Videos sparsam, Ton teilen braucht
etwa 160 kbit/s je Spieler. Bilder landen im Browser-Zwischenspeicher und kosten beim zweiten Mal nichts.

## Grenzen

- Der Schnelle Tunnel von Cloudflare ist zum Ausprobieren gedacht (ohne Verfügbarkeitszusage); für feste Adressen braucht es
  einen benannten Tunnel mit Cloudflare-Konto – das richtet der Assistent nicht ein, siehe [NAS.md](NAS.md).
- `tailscale serve` startet der Assistent nicht selbst, er zeigt nur den Befehl.
- Der Verbindungstest läuft vom eigenen Rechner aus; ob ein bestimmter Spieler durch seine Firewall kommt, zeigt erst dessen Browser.
