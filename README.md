# Yggdrasil

Ein lokales Worldbuilding-Werkzeug mit offenem Quellcode für Pen-&-Paper-Kampagnen.
Alle Daten bleiben auf deinem Rechner – als lesbare Markdown- und JSON-Dateien in einem Ordner.

## Starten

Voraussetzung: [Node.js](https://nodejs.org) (LTS, ab 22.18).

```powershell
npm install
npm run dev
```

Dann im Browser <http://localhost:5178> öffnen. Der Server lauscht standardmäßig nur auf `127.0.0.1` und ist damit nur auf deinem eigenen Rechner erreichbar (für den Betrieb im Netz siehe [Auf Server/NAS betreiben](#auf-servernas-betreiben)).

| Befehl | Zweck |
|---|---|
| `npm run dev` | Entwicklungsmodus: Server mit Vite-Middleware, das Frontend lädt bei Änderungen neu (Server-Änderungen brauchen einen Neustart) |
| `npm run build` | Typprüfung und Build nach `dist/` |
| `npm run pruefen` | Alle Prüfskripte nacheinander mit Gesamtergebnis (einzelne: `npm run pruefen -- sicht links`) |
| `npm start` | Für den Alltag: liefert den fertigen Build aus `dist/` aus (vorher einmal `npm run build`) |
| `npm run import -- <datei.md> <Welt> [--ersetzen]` | Markdown-Import, siehe unten |
| `npm run import:obsidian -- <Vault-Ordner> <Welt> [--ersetzen]` | Obsidian-Import, siehe unten |
| `npm run passwort -- <Passwort>` | Zugangspasswort setzen, siehe [Auf Server/NAS betreiben](#auf-servernas-betreiben) |
| `npm run konten -- einrichten\|passwort\|liste` | Benutzerkonten einschalten, Passwort-Link erzeugen, Konten anzeigen, siehe [Benutzerkonten](#benutzerkonten) |

Umgebungsvariablen:

- `PORT` – anderer Port als 5178.
- `YGGDRASIL_DATA` – anderer Datenordner als `welten/`.
- `YGGDRASIL_HOST` – Adresse, auf der der Server lauscht (Standard `127.0.0.1`).
- `YGGDRASIL_PASSWORT` – Zugangspasswort (statt `.zugang.json`).
- `YGGDRASIL_PROXY` – Adressen oder Netze vertrauenswürdiger Reverse-Proxys, durch Komma getrennt (Standard: nur dieser Rechner).
- `YGGDRASIL_PROXY_CLOUDFLARE=1` – zusätzlich `CF-Connecting-IP` von diesen Proxys glauben (nur, wenn jeder Weg über Cloudflare führt).

Die früheren Namen `WELTENBUCH_DATA`, `WELTENBUCH_HOST` und `WELTENBUCH_PASSWORT` (vor der Umbenennung in Yggdrasil) gelten weiter, wenn die neue Variable nicht gesetzt ist.

Beispiel (PowerShell) für eine Testwelt auf eigenem Port:

```powershell
$env:PORT = '5190'; $env:YGGDRASIL_DATA = 'C:\Temp\yggdrasil-test'; npm run dev
```

## Auf Server/NAS betreiben

Für eine kleine Runde kann Yggdrasil auf einem eigenen Server oder NAS laufen. Dafür den Build nutzen
(`npm run build`, dann `npm start`), nicht den Entwicklungsmodus.

**Mit Docker** (NAS von Synology, QNAP oder jeder Server, amd64 und arm64): `.env.beispiel` nach `.env` kopieren, ausfüllen,
`docker compose up -d --build`. Reverse-Proxy, fester Cloudflare-Tunnel, Ordnerrechte und Updates: [docs/NAS.md](docs/NAS.md).
**Vor dem Einladen von Fremden** die Checkliste in [docs/SICHERHEIT.md](docs/SICHERHEIT.md) abarbeiten. Ohne Docker:

1. **Passwort setzen.** Entweder einmalig als scrypt-Hash in `<Datenordner>/.zugang.json` speichern:

   ```powershell
   npm run passwort -- 'mein langes Passwort'
   ```

   oder beim Start über die Umgebungsvariable `YGGDRASIL_PASSWORT` übergeben (die Variable gewinnt über die Datei).
   Ein neues Passwort gilt nach einem Neustart und meldet die Spielleitung in allen Browsern ab (Spieler bleiben angemeldet).
   Anmeldungen überstehen einen Neustart des Servers.
2. **Host freigeben.** `YGGDRASIL_HOST=0.0.0.0` lauscht auf allen Netzwerkschnittstellen (`::` für IPv6).
   Ohne Passwort startet der Server dann nicht.

   ```powershell
   $env:YGGDRASIL_HOST = '0.0.0.0'; $env:YGGDRASIL_DATA = 'D:\yggdrasil-daten'; npm start
   ```

3. **Anmelden.** Der Browser zeigt die Anmeldeseite; nach der Anmeldung gilt sie 30 Tage (Cookie `wb_zugang`,
   HttpOnly, SameSite=Lax); „🔒 Abmelden“ in der Kopfzeile löscht es. Ohne gültiges Cookie lehnt der Server alle `/api`-Anfragen mit 401 ab.
   Nach zehn falschen Passwörtern von derselben Adresse sind weitere Versuche 15 Minuten lang gesperrt.

Ist ein Passwort gesetzt, gilt der Schutz immer – auch wenn der Server auf `127.0.0.1` lauscht. Nur ohne Passwort
und auf `127.0.0.1`/`localhost`/`::1` läuft er offen wie bisher.

**HTTPS über einen Reverse-Proxy.** Der Server selbst spricht nur HTTP. Über das Internet sollte er nur hinter einem
Reverse-Proxy mit Zertifikat erreichbar sein (z. B. Caddy, nginx oder der Reverse-Proxy des NAS), sonst gehen
Passwort und Cookie im Klartext durchs Netz. Dann den Server auf `127.0.0.1` lassen, ein Passwort setzen und den
Proxy auf `http://127.0.0.1:5178` zeigen lassen. Der Proxy sollte `X-Forwarded-Proto: https` mitschicken – dann
bekommt das Cookie zusätzlich das `Secure`-Merkmal. Beispiel für Caddy:

```
yggdrasil.example.org {
    reverse_proxy 127.0.0.1:5178
}
```

Läuft der Proxy auf demselben Rechner, liest der Server die Adresse des Besuchers aus `X-Forwarded-For`, und die Sperre nach
Fehlversuchen gilt je Besucher. Läuft er woanders (anderes Gerät, Docker-Netz), gehört seine Adresse in `YGGDRASIL_PROXY`,
sonst zählen diese Köpfe nicht. Für Uploads (Video/Ton bis 200 MB) muss der Proxy entsprechend große Anfragen zulassen.

**Übers Internet spielen (ohne Router-Freigabe).** Der Assistent „🌐 Internet“ in der Kopfzeile richtet einen von zwei Wegen ein:
einen **Cloudflare-Tunnel** (Spieler brauchen nur den Link, Yggdrasil ist dann öffentlich erreichbar) oder **Tailscale**
(jeder Spieler installiert die App, nichts ist öffentlich). Er erkennt, ob `cloudflared` bzw. Tailscale installiert ist
(lädt selbst nichts herunter), setzt das Pflicht-Passwort, startet/stoppt den Tunnel, testet die Erreichbarkeit und
stellt die Adresse ein, mit der die Einladungslinks beginnen. Dazu: Links mit Ablauf und Sperre, eigener TURN-Server für
„Ton teilen“, Hinweise zur Bandbreite. Ausführliche Anleitung: [docs/INTERNET.md](docs/INTERNET.md).

### Sicherung

Yggdrasil sichert jede Nacht alle Welten samt Bildern, Ton und Zugangsdaten, ohne weitere Einstellung nach `<Datenordner>/.sicherung/`. Das hilft
gegen Versehen, nicht gegen einen Plattenschaden: Mit `YGGDRASIL_SICHERUNG` und `YGGDRASIL_SICHERUNG2` legst du Ordner auf anderen Laufwerken fest
(`YGGDRASIL_SICHERUNG=aus` schaltet ab). Uhrzeit, Aufbewahrung und Zurückholen je Welt: „💾 Sicherung“ in der Kopfzeile, mit Benutzerkonten unter
👤 → „Verwaltung“. In der Konsole: `npm run sicherung -- liste`. Ernstfall-Anleitung: [docs/NAS.md](docs/NAS.md#sicherung).

### Benutzerkonten

Leiten mehrere Personen auf demselben Server, bekommt jede ein eigenes Konto und sieht nur ihre Welten. Am eigenen Rechner
allein sind Konten nicht nötig; ohne sie bleibt alles wie bisher.

- **Einschalten:** „🌐 Internet“ → Schritt „Schutz“ → Benutzerkonten, oder `npm run konten -- einrichten <Anmeldename>`. Das geht nur mit
  dem bisherigen Passwort oder direkt am Rechner. Das erste Konto ist Admin und übernimmt alle vorhandenen Welten. Vorher legt
  Yggdrasil eine Kopie der Verwaltungsdateien nach `<Datenordner>/.sicherung/`. Einladungslinks und angemeldete Spieler bleiben gültig,
  das gemeinsame Passwort gilt danach nicht mehr. Zurück geht es nur von Hand mit dieser Kopie.
- **Weitere Konten:** 👤 → „Verwaltung“ (nur Admins). Registrierung aus, nur mit Einladung (Standard) oder offen mit Freigabe.
  Dort lassen sich Konten auch sperren und Links zum Zurücksetzen des Passworts erzeugen (einmalig, 24 Stunden, kein Mailversand).
- **Welten:** Jede Welt gehört einem Konto. ⚙️ neben der Weltauswahl benennt um, lädt Mitspielleitungen ein (sie dürfen alles in der
  Welt außer umbenennen, übergeben und einladen) und übergibt die Welt. Admins sehen Name, Größe und Besitzer fremder Welten, öffnen sie aber nicht.
- **Eigenes Konto:** 👤 → Anzeigename, Passwort, andere Geräte abmelden, eigene Welten als ZIP herunterladen, Konto löschen.
- **Admin-Passwort vergessen:** `npm run konten -- passwort <Anmeldename>` gibt einen einmaligen Link aus.
- **Import:** Mit Konten brauchen die Importbefehle `--konto=<Anmeldename>` für eine neue Welt.

**Spieler einladen.** „🎲 Spieler“ in der Kopfzeile legt Spieler an. Jeder bekommt einen eigenen Einladungslink
(`#/spiel/<Welt>?s=<Schlüssel>`); wer ihn öffnet, ist als dieser Spieler angemeldet (Cookie wie oben, 30 Tage) und
landet am **Spieltisch** der Welt – kein Passwort nötig. Spieler können nur lesen (außer ihrem eigenen Charakterbogen) und sehen nur ihre Welt, ohne
verborgene Karten, GM-Abschnitte, verborgene Dokumente und Bilder, die nichts Sichtbares benutzt (dieselben Regeln wie
im Wiki, nur vom Server erzwungen). Im Dialog lässt sich jedem Spieler sein Charakter zuordnen – eine Karte („Mein Charakter“
am Spieltisch) oder ein 5e-Charakterbogen („🧙 Mein Bogen“, den der Spieler selbst pflegt; Titel und Verknüpfung bleiben
bei der Spielleitung). Bei einer Karte gilt der Bogen, dessen Feld „Karte“ auf sie zeigt. Karten mit der Eigenschaft
„Besitzer“ = eigener Charakter (z. B. nach der Vorlage „Gegenstand“) erscheinen dort als „Gegenstände im Besitz“. „↻“ erzeugt einen neuen Link und meldet den Spieler ab, „✕“ entfernt ihn. „Link gültig“ begrenzt, wie lange sich mit dem Link noch neu anmelden lässt; „🚫 Sperren“ meldet sofort ab. „Spieltisch-Vorschau“ zeigt der
Spielleitung, was Spieler sehen. Ohne Passwort ist jeder, der keinen Einladungslink geöffnet hat, Spielleitung –
Einladungen sind also erst mit Passwort im Netz sinnvoll.

**Karte zeigen.** „📣 Den Spielern zeigen“ in der Kopfzeile von Bildkarte, Kartenmaler und Gefechtskarte legt die Karte auf den
Spieltisch (immer nur eine; ein zweiter Klick nimmt sie wieder weg). Der Spieltisch fragt alle drei Sekunden nach, springt
bei einer neu gezeigten Karte von selbst dorthin und zeigt Änderungen nach wenigen Sekunden. Spieler sehen die Karte
schreibgeschützt, zoombar (Mausrad, Zwei-Finger-Geste, Knöpfe) und verschiebbar; Namen verborgener Karten stehen dort
als „…“. Ist die Karte vor dem Wiki verborgen, sehen Spieler sie nicht (⚠️ am Knopf).
Ebenen (🔓/🔒) und einzelne Einträge („🔒 Nur für die Spielleitung“) lassen sich als „nur DM“ markieren: Spieler, Wiki
und Export sehen sie nicht, im Werkzeug erscheinen sie halb durchsichtig. Der PNG-Export des Kartenmalers enthält sie.

**Spieler auf der Karte.** Auf jeder Gefechtskarte steht für jeden Spieler automatisch eine Figur, die er selbst zieht. Wo neue
Figuren erscheinen, legt „⚙️ Karte“ → Startbereich fest. Fehlt jemand, blendet „💤 Abwesend“ die Figur aus, bis sie unter
„👁 Sicht“ zurückgeholt wird. Auf Karten des Kartenmalers steht die ganze Gruppe als ein Marker, auf Bildkarten setzt ihn 👥+.

**Sicht der Spielfiguren.** Auf der Gefechtskarte setzt die Spielleitung Figuren (Palette „Figuren & Licht“) und ordnet sie
einem Spieler und optional einem 5e-Bogen zu (Dunkelsicht und getragenes Licht kommen aus dem Bogen – „Dunkelsicht 60 ft“
oder das Volk, „Licht: Fackel“ in Merkmalen/Notizen – oder werden an der Figur eingestellt). Dazu Lichtquellen (Kerze 5/10 ft,
Fackel 20/40 ft, Laterne 30/60 ft, Zauber „Licht“ 20/40 ft, an/aus) und unter „👁 Sicht“ die Grundhelligkeit. Ist die Sicht an,
sehen Spieler am Spieltisch nur, was ihre Figur sieht; Wände und geschlossene Türen versperren die Sicht (Doppelklick auf eine
Tür öffnet/schließt sie), Unbekanntes ist schwarz, schon Erkundetes grau – dort erscheinen keine Figuren und Gegner. Spieler
ziehen ihre eigene Figur selbst. „Ansicht wie“ zeigt der Spielleitung die Karte mit den Augen einer Figur.
Verdeckt wird auf dem Server: Spieler bekommen nur, was ihre Figuren sehen oder schon erkundet haben – auch in den
Entwicklerwerkzeugen des Browsers steht nicht mehr. Ausnahme: Hintergrundbilder von Bildkarten und im Kartenmaler sind ganze Dateien.
Was darauf verborgen bleiben soll, gehört nicht ins Bild.

**Würfeln.** Der 🎲-Knopf unten rechts (am Spieltisch und auf der Arbeitsfläche) öffnet die Würfelleiste: Knöpfe für
w4 bis w100, ein Feld für Ausdrücke wie `1w20+5`, `2W6+3`, `d8` oder `1w20+2 vorteil` und eine Wahl Nachteil/Normal/Vorteil
für W20-Würfe. Im 5e-Charakterbogen würfelt ein Klick auf Attributsmodifikator, Rettungswurf, Fertigkeit, Initiative,
Angriffsbonus oder Schaden mit dem passenden Modifikator (Umschalt = Vorteil, Strg = Nachteil). Alle Würfe landen in
einem gemeinsamen Protokoll, das alle am Tisch sehen; die Würfel fallen auf dem Server, Ergebnisse lassen sich im Browser nicht fälschen; die Spielleitung kann verdeckt würfeln und das Protokoll leeren.
Das Protokoll liegt je Welt in `.wuerfe.json` und übersteht einen Neustart des Servers.

**Musik.** Der 🎵-Knopf neben dem 🎲 öffnet die Musik. Die Spielleitung lädt eigene Tondateien hoch (MP3, OGG, WAV, M4A,
bis 100 MB je Datei), stellt Wiedergabelisten zusammen und spielt sie für alle ab – mit Pause, Weiter, Zurück,
Wiederholen (Liste oder Titel), Zufall, Überblenden und einer Lautstärke für alle. Am Spieltisch läuft die Musik mit,
auch wer später dazukommt, steigt an der laufenden Stelle ein. Weil Browser Ton erst nach einem Klick erlauben, erscheint
bei Bedarf „🔈 Ton an“. Jeder stellt seine eigene Lautstärke ein oder schaltet stumm; das merkt sich der Browser.
Weitergeschaltet wird vom Browser der Spielleitung – bleibt ihr Tab offen, läuft die Liste durch.

## Funktionen

### Einstieg
- Kurze Führung für neue Spielleitungen (8 Schritte) und für Spieler am Spieltisch (bis zu 5), einmal angeboten und jederzeit überspringbar.
- Liste „Erste Schritte“ auf der Startseite, die sich von selbst abhakt.
- Knopf „?“ (auch über `Strg+K`): Führung erneut starten, wichtigste Tasten der offenen Ansicht.
- Mit Benutzerkonto: kleine Beispielwelt zum Ausprobieren, in der Oberfläche wieder löschbar.

### Arbeitsfläche
- Mehrere Welten, Seitenleiste mit Ordnern und Dokumentsuche, ein-/ausklappbar für schmale Fenster.
- Startseite der Welt mit angehefteten und zuletzt geöffneten Einträgen und Schnellzugriff auf die Werkzeuge.
- Kontextmenü (Rechtsklick) auf Karten, Dokumente und Ordner: Öffnen, in neuem Tab öffnen, Umbenennen,
  Duplizieren, In Ordner verschieben, Anheften, Vor Wiki verbergen, Löschen.
- Mehrfachauswahl mit Strg-/Umschalt-Klick zum Verschieben und Löschen.
- Löschen mit „Rückgängig“-Leiste und Papierkorb-Ansicht zum Wiederherstellen.
- Tabs und geteilte Ansicht (zwei Dokumente nebeneinander).

### Karten
- Typen: Charakter, Ökologie, Ereignis, Fraktion, Gegenstand, Ort, Überlieferung, Spezies, Notiz – jeweils mit Untertypen.
- Eigene Kartentypen pro Welt (Name, Symbol, Untertypen).
- Titelbild, Tags, Aliase (andere Schreibweisen).
- Eigenschaften mit Art: Text, Zahl, Auswahl, Datum, Verweis auf Karte (alle oder nur ein Typ).
- Abschnitte (`## Überschrift`) mit Hinweistext, verschiebbar, löschbar, auf Wunsch halb breit nebeneinander.
- Eingebaute Vorlagen und eigene Vorlagen speichern.
- Verknüpfungen per `[[Name]]` im Text, als Liste und als benannte Beziehungen; „Erwähnt in“ zeigt Rückverweise.
  Klick auf einen noch fehlenden Namen legt die Karte an.
- Sichtbarkeit: Auge-Symbol blendet eine Karte im Wiki aus; einzelne Abschnitte lassen sich auf „nur Spielleitung“ stellen
  (oder per „[GM]“ im Titel bzw. „(GM)“ am Ende des Titels).
- Karten zeigen, in welchem Zeitstrahl und auf welcher Bildkarte sie vorkommen.
- Blöcke im Text (im Editor unter jedem Abschnitt „+ Block“):
  - **Werkzeug** – Vorschau eines Werkzeug-Dokuments (alle acht Werkzeuge) mit „Öffnen ↗“; bearbeitet wird im Werkzeug.
  - **Medien** – hochgeladenes Bild, Video oder Ton (Video/Ton bis 200 MB) oder Bild, Video, Ton bzw. YouTube-Video über eine Adresse, mit Bildunterschrift.
  - **Notiz, Tipp, Warnung, Zitat** – farbige Hinweiskästen mit Markdown und `[[Links]]`.
  Blöcke erscheinen auch im Wiki und im Export; vor dem Wiki verborgene Dokumente und Karten bleiben dort weg.

### Werkzeuge
Neue Werkzeug-Dokumente über „Neue Karte“ → „Werkzeuge“.

| Werkzeug | Kurzbeschreibung |
|---|---|
| 🌳 Beziehungsbaum | Personen-Knoten (mit Karten verknüpft), Notizen, mehrere Blätter, eigene Beziehungsarten mit Farbe, Linienart und Richtung, Vorlagen, automatisch anordnen |
| ⏳ Zeitstrahl | Ereignisse und Zeiträume in Spuren, zoombar; eigener Kalender (Genauigkeit, Zeitalter, Monate, Wochentage, Monde, Banner), Kalenderansicht, Ereignis-Karten übernehmen |
| 🗺️ Bildkarte | eigenes Bild hochladen, Pins und Zonen (Polygone) setzen und mit Karten verknüpfen, Ebenen, Markierungsliste |
| 🎨 Leinwand | unendliches Whiteboard mit Stift, Notizzetteln, Text, Formen, Pfeilen, Rahmen, Bildern und Karten-Kacheln; Rückgängig/Wiederholen |
| 📌 Notizen | schnelle Notizzettel als Raster oder Liste, Farben, Anheften, Suche, `[[Links]]` |
| 🧙 5e Charakterbogen | Attribute, Rettungswürfe, Fertigkeiten, Kampfwerte, Angriffe, Zauber, Ausrüstung, mit automatisch berechneten Werten |
| 🐉 5e Wertblock | Monster-Wertblock mit Ansicht und Bearbeiten |
| 🖌️ Kartenmaler | 2D-Gelände malen (11 Geländearten) im Stil einer handgezeichneten Fantasy-Landkarte, Flüsse, Wege, Orte mit Grafiken (Stadt, Dorf, Festung, Dungeon, Hafen, Tempel, Turm, Ruine, Höhle), Regionen, Beschriftungen, Ebenen, Maßstab, Größenvorgaben, 3D-Ansicht, Export als PNG |
| ⚔️ Gefechtskarte | Kampfkarte auf Hexfeldern (1 Feld = 5 ft) mit handgezeichneten Stempeln: Wände, Türen, Tische, Stühle, Kisten, Fässer, Gegner-Marker, Blut; eigene Stempel hochladen, Einrasten, Drehen in 60°-Schritten, Skalieren, Entfernungen in ft messen, Ebenen „nur DM“, Export als PNG, am Spieltisch zeigen; Spielfiguren mit Sicht (Licht, Dunkelsicht, Wände, Türen) – siehe „Sicht der Spielfiguren“ |

Dazu der **Welt-Graph** (Knopf in der Kopfzeile): alle Karten als Netz, Kanten aus `[[Links]]`, Verweis-Eigenschaften und
Beziehungsbäumen, mit Filtern, Suche und Fokus auf Nachbarn.

### Wiki für Mitspieler
- Lesemodus unter `#/wiki/<Welt>` (Knopf in der Kopfzeile öffnet ihn in einem neuen Tab): Navigation und Suche,
  ohne Bearbeitungsknöpfe, ohne verborgene Karten und ohne Spielleitungs-Abschnitte.
- **⇄ Import/Export** (Kopfzeile, Startseite, `Strg+K`): einen Vault aus Obsidian übernehmen, eine Welt für Obsidian, als Wiki-Seiten oder ganz als ZIP herunterladen, siehe [Obsidian](#obsidian).
- Statischer HTML-Export des Wikis nach `<Datenordner>/.export/<Welt>/`, mit den benutzten Bildern.

## Tastenkürzel

Die Kürzel wirken nicht, während in ein Eingabefeld getippt wird.

**Allgemein**

| Taste | Wirkung |
|---|---|
| `N` | Neue Karte (nicht in einem Werkzeug) |
| `E` | Angezeigte Karte bearbeiten |
| `Strg+S` | Karte im Bearbeiten-Modus speichern |
| `Strg+K` (Mac: `Cmd+K`) | Befehlspalette: Karten, Werkzeuge und Befehle, Suche in allen Texten |
| `/` im Kartentext | Block einfügen (am Zeilenanfang oder nach einem Leerzeichen) |
| `@` im Kartentext | Karte erwähnen, fügt einen `[[Link]]` ein |
| `Esc` | Bearbeiten abbrechen bzw. Auswahl in der Seitenleiste aufheben |
| `F2` | Gewähltes Element in der Seitenleiste umbenennen |
| `Entf` | Gewählte Elemente in der Seitenleiste löschen |
| Strg-Klick / Umschalt-Klick | Einzeln bzw. Bereich in der Seitenleiste auswählen |

**In den Werkzeugen** – `Entf`/`Rücktaste` löscht die Auswahl, `Esc` hebt sie auf.

| Werkzeug | Tasten |
|---|---|
| Beziehungsbaum | `V` Auswahl · `H` Hand · `C` Verbinden · `P` Person hinzufügen |
| Zeitstrahl | `V` Auswahl · `H` Hand |
| Bildkarte | `V` Auswahl · `H` Hand · `P` Pin · `Z` Zone · `Enter` schließt die Zone |
| Leinwand | `V` Auswahl · `H` Hand (oder Leertaste halten) · `P` Stift · `N` Notizzettel · `T` Text · `R` Rechteck · `O` Ellipse · `D` Raute · `A` Pfeil · `F` Rahmen · `I` Bild · `K` Karten-Kachel · `Enter` bearbeiten · Pfeiltasten verschieben (mit Umschalt weiter) · `Strg+Z`/`Strg+Y` Rückgängig/Wiederholen · `Strg+D` Duplizieren · `Strg+A` alles wählen · `Strg+C`/`Strg+X` Kopieren/Ausschneiden |
| Kartenmaler | `V` Auswahl · `H` Hand · `B` Pinsel · `E` Radierer · `G` Füllen · `F` Fluss · `W` Weg · `P` Pin · `R` Region · `T` Beschriftung · `Z` Reisezeit · `[`/`]` Pinselgröße · `Enter` schließt die Region · `Strg+Z`/`Strg+Y` Rückgängig/Wiederholen |
| Gefechtskarte | `V` Auswahl · `H` Hand · `M` Messen · `F` Zauberfläche · `W` Mauern · `B` Boden · `Bild↑`/`Bild↓` Stockwerk · `R`/`Umschalt+R` drehen (60°) · `+`/`−` Größe · `Alt` gedrückt = ohne Einrasten · `Strg+D` Kopie · `Entf` löschen · `Esc` Setzen beenden · `Strg+Z`/`Strg+Y` Rückgängig/Wiederholen |
| Notizen | `Strg+Enter` fügt die Notiz hinzu |
| Welt-Graph | `Esc` hebt den Fokus auf |

## Daten

Jede Welt ist ein Ordner im Datenordner (Standard `welten/`, sonst `YGGDRASIL_DATA`).
Ordner in der App sind Unterordner auf der Festplatte.

**Karten** sind Markdown-Dateien mit YAML-Kopf:

```markdown
---
titel: Aldric Falkenstieg
typ: charakter
untertyp: Bürger
tags: [NSC, Handelshaus]
aliase: [Falkenstiel]
eigenschaften:
  - name: Liegt in
    art: verweis
    wert: [Lindewig]
verknuepfungen: [Astrid Falkenstieg, Pip]
beziehungen:
  - art: verheiratet mit
    zu: Astrid Falkenstieg
---

Oberhaupt des Handelshauses in [[Lindewig]].

## Ziele

…
```

Karten aus älteren Versionen (Typen `person`/`gruppe`, Felder `liegt_in`, `besitzer`, `datum`) werden beim Laden umgestellt.

**Werkzeug-Dokumente** liegen als `<name>.wb.json` neben den Karten: `{ "art": …, "titel": …, "daten": … }`.

**Blöcke** stehen als eigene Zeilen im Kartentext (in ```-Codeblöcken wird nichts erkannt):

```markdown
{{dok:Werkzeuge/chronik}}
{{medien:1712345678-burg.png|Die Burg im Winter}}
:::warnung Vorsicht
Text mit **Markdown** und [[Links]].
:::
```

Wird ein eingebettetes Dokument umbenannt oder verschoben (auch mit seinem Ordner), passt Yggdrasil die `{{dok:…}}`-Zeilen der Karten an.

**Versteckte Dateien und Ordner einer Welt:**

| Pfad | Inhalt |
|---|---|
| `.papierkorb/` | gelöschte Karten, Dokumente und Ordner; der ursprüngliche Pfad steht in `.papierkorb/index.json` |
| `.bilder/` | hochgeladene Bilder (PNG, JPEG, WebP, GIF), Videos (MP4, WebM, OGV, MOV) und Ton (MP3, OGG, OGA, WAV, M4A, FLAC) |
| `.vorlagen/` | eigene Kartenvorlagen als JSON |
| `.typen.json` | eigene Kartentypen der Welt |
| `.spieler.json` | eingeladene Spieler: Name, Schlüssel des Einladungslinks, zugeordneter Charakter |
| `.tisch.json` | welche Karte (Bildkarte, Kartenmaler, Gefechtskarte) gerade am Spieltisch gezeigt wird |

Der Wiki-Export landet in `<Datenordner>/.export/<Welt>/`.

Im Datenordner selbst liegt gegebenenfalls `.zugang.json` mit dem Zugangspasswort (als scrypt-Hash). Mit Benutzerkonten kommen
`.konten.json` (Konten, Passwörter als scrypt-Hash) und je Welt `.welt.json` (Name, Besitzer, Mitspielleitungen) dazu.

`welten/` ist per `.gitignore` vom Repo ausgeschlossen, damit private Kampagnen nicht versehentlich veröffentlicht werden.

## Import

```powershell
npm run import -- meine-anleitung.md MeineWelt
```

Liest eine Karten-Anleitung im Markdown-Format (Abschnitte mit `### Name`, `- **Tags:**`, Text-Codeblock, oder Tabellen mit den Spalten Titel, Tags, Text, Verknüpfungen, Liegt in, Besitzer, Datum; Beziehungen als Tabelle Von / Beziehung / Zu). Vorhandene Karten bleiben unberührt, außer mit `--ersetzen`. Details im Kopf von `scripts/import-markdown.mjs`.

### Obsidian

**Übernehmen:** `⇄ Import/Export` → „Aus Obsidian übernehmen“ (auch beim Anlegen einer Welt). Den Ordner des Vaults auswählen oder ein ZIP davon (am Handy nur ZIP, höchstens 500 MB). Eine Vorschau zeigt, was ankommt, was nicht und welche Karten es schon gibt; danach wählst du eine neue oder eine vorhandene Welt und ob vorhandene Karten bleiben oder ersetzt werden. Der alte Text einer ersetzten Karte bleibt unter „Verlauf“. Abbrechen nimmt alles zurück.

**Herunterladen:** als Vault mit allem (für dich selbst, enthält auch Verborgenes) oder nur mit dem, was Spieler sehen dürfen. Karten werden Notizen, Bilder und Töne liegen im Ordner `Medien`. Karten, Zeitstrahlen, 5e-Bögen und andere Werkzeuge erscheinen als Textfassung. Übernimmst du den Vault später wieder, kommen Titel, Typ, Schlagwörter, Eigenschaften, Text, Links und Bilder unverändert an. Als vollständige Sicherung nimm „Ganze Welt als ZIP“.

**Nicht übernommen** werden Zeichnungen (Excalidraw, Canvas), PDF- und SVG-Dateien, Einstellungen und Erweiterungen, der Papierkorb des Vaults, Kommentare zwischen `%%` und Bilder, die keine Notiz benutzt.

Mit Benutzerkonten übernehmen Besitzer und Mitspielleitung; den Vault mit allem lädt nur der Besitzer herunter. Dasselbe geht als Befehl:

```powershell
npm run import:obsidian -- C:\Pfad\zu\MeinemVault MeineWelt
```

Übernimmt einen Obsidian-Vault: jede Notiz wird eine Karte (Dateiname = Titel), Unterordner werden Ordner. `tags` und `aliases` aus dem Frontmatter werden Tags und andere Namen, weitere einfache Felder Eigenschaften. Den Kartentyp leitet das Skript aus `typ`/`type`, Tags oder dem Ordnernamen ab (etwa „Orte“ → Ort, „Personen“ → Charakter). `[[Notiz]]`, `[[Notiz|Text]]` und `[[Notiz#Abschnitt]]` zeigen danach auf die importierte Karte; eingebettete Bilder (`![[bild.png]]`, `![](pfad)`) landen in der Bilderablage der Welt, Callouts wie `> [!note]` werden Hinweiskästen. `.obsidian/` und `.trash/` werden übersprungen. Am Ende steht ein Bericht mit Karten, Bildern, übersprungenen Dateien und toten Links. Vorhandene Karten bleiben unberührt, außer mit `--ersetzen`. Zum Ausprobieren liegt ein kleiner Vault unter `scripts/beispiele/obsidian-vault/`.

## Technik

- Vite + React + TypeScript im Browser, kleiner Node-Server (`server/`) für den Dateizugriff.
- Werkzeuge, Welt-Graph und Wiki werden erst beim Öffnen nachgeladen.
- Funktionsübersicht: [docs/BAUPLAN.md](docs/BAUPLAN.md), Entwicklungsstand: [docs/STAND.md](docs/STAND.md), offene Aufgaben: [docs/AUFGABEN.md](docs/AUFGABEN.md).

## Bibliothek und Quellenangabe

Die Bibliothek (📚 in der Kopfzeile, „Gegenstand aus der Bibliothek“ im 5e-Charakterbogen) enthält Gegenstände, Monster und Zauber aus dem
System Reference Document 5.2.1 in eigener deutscher Übersetzung (Daten: `src/bibliothek/`, Begriffe: `src/bibliothek/glossar.md`).
Für diese Inhalte gilt die Creative-Commons-Lizenz CC BY 4.0 mit folgender Quellenangabe:

> This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.

Wiki, Spieltisch und statischer Export zeigen diese Angabe im Fuß, sobald eine Karte aus der Bibliothek stammt.
Die Übersetzung ist eine Bearbeitung im Sinne der Lizenz; die MIT-/Commons-Clause-Lizenz unten gilt für den Programmcode, nicht für die SRD-Inhalte.

## Lizenz

MIT mit „Commons Clause“ – siehe [LICENSE](LICENSE). Nutzen, Ändern und kostenloses Weitergeben sind erlaubt, auch beruflich. **Verkaufen ist verboten**: weder die App selbst noch ein Produkt oder Dienst (z. B. Hosting oder Support gegen Geld), dessen Wert im Wesentlichen aus Yggdrasil stammt.
