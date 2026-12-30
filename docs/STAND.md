# Yggdrasil – Stand der Entwicklung

Stand: 12.12.2026, Branch `feat/grundversion` (Basis: Commit `e4079e2`, nach N3).
Diese Datei hält fest, **was fertig ist und wie es gebaut ist**. Bedienung, Tastenkürzel und Datenformat für Nutzer
stehen in der [README](../README.md), offene Arbeit in [AUFGABEN.md](AUFGABEN.md), der Funktionsvergleich mit
dem Vorbild in [BAUPLAN.md](BAUPLAN.md).

Technische Kurznotizen je erledigtem Paket (Funktionsnamen, Sonderfälle) stehen in [TECHNIK.md](TECHNIK.md).
Die ausführlichen Abschlussberichte bis N2 (was getestet, was behoben wurde) stehen in der früheren Fassung der
Aufgabenliste: `git show a76ae2b:docs/AUFGABEN.md`.

---

## 1. Überblick

| Bereich | Pakete | Stand |
|---|---|---|
| Grundversion: Welten, Ordner, Karten, Suche, Markdown-Import | – | ✅ |
| Karten 2.0: Typen, Untertypen, Eigenschaften, Abschnitte, Vorlagen, Titelbild | – | ✅ |
| Arbeitsfläche: Kontextmenü, Papierkorb, Mehrfachauswahl, Tabs, geteilte Ansicht, Startseite | A, K3 | ✅ |
| Elf Werkzeuge: Beziehungsbaum, Zeitstrahl, Bildkarte, Leinwand, Notizen, 5e-Bogen, 5e-Wertblock, Kartenmaler, Gefechtskarte, Zufallstabelle, Gruppenkasse | B, D–G, K1, K2, L1–L3, N7, P10, P16 | ✅ |
| Welt-Graph | C | ✅ |
| Wiki, GM-Abschnitte, Sichtbarkeit, eigene Kartentypen, HTML-Export | H | ✅ |
| Werkzeuge, Graph und Wiki nachladen | K4 | ✅ |
| README auf aktuellem Stand | K5, L7 | ✅ |
| Blöcke in Karten (Werkzeug-Vorschauen, Medien, Hinweiskästen) | J, L4–L6 | ✅ |
| Im Netz erreichbar, Passwortschutz, Abmelden | N1 | ✅ |
| Benutzerkonten, Besitz an Welten, Mitspielleitung | P23 | ✅ |
| Rollen Spielleitung/Spieler, Einladungslink, Spieltisch | N2 | ✅ |
| Karte für Spieler freigeben, Ebenen und Einträge „nur DM“ | N3 | ✅ |
| Sichtbarkeitsregeln nur einmal im Code | L8 | ✅ |
| Anfrage nach Neuanmeldung wiederholen | L9 | ✅ |
| Import eines Obsidian-Ordners (Befehl) | M1 | ✅ |
| Obsidian in der Oberfläche: Import mit Vorschau, Export als Vault | P33 | ✅ |
| Kleine Einführung für Spielleitung und Spieler, Hilfe-Knopf | P34 | ✅ |
| Daggerheart, Call of Cthulhu (vorerst nicht gebraucht) | M2, M3 | ⬜ |
| Eigener Charakterbogen und Gegenstände am Spieltisch | N4 | ✅ |
| Verschachtelte Karten (Land › Dorf › Haus), auch am Spieltisch | N6 | ✅ |
| Würfeln mit gemeinsamem Wurfprotokoll, auch aus dem 5e-Bogen | N5 | ✅ |
| Brücken und Fähren im Kartenmaler (berechnet) | N9 | ✅ |
| Editor-Darstellung am Spieltisch, PNG für Spieler | N11 | ✅ |
| Gefechtskarte mit Hexfeldern (5 ft) und Stempeln, auch am Spieltisch | N7 | ✅ |
| 3D-Ansicht des Kartenmalers (three.js, nachgeladen), auch am Spieltisch | N8 | ✅ |
| Sicht der Spielfiguren: Licht, Dunkelsicht, Wände/Türen, Nebel und Erkundetes am Spieltisch | N10 | ✅ |
| Kartenmaler schöner, Ortsgrafiken (handgezeichneter Stil, neun Ortsarten) | N12 | ✅ |
| Live-Abgleich (Server-Sent Events) für Spieltisch, Würfel, Gefechtskarte und Arbeitsfläche | P1 | ✅ |
| Sitzungszentrale: Sitzungen planen, Rückblick-Buch, „Was die Gruppe weiß“ | P7 | ✅ |
| Kampfleiste auf der Gefechtskarte: Initiative, Runde/Zug, aktive Figur, TP, verborgene Gegner | P2 | ✅ |
| Figuren-Schnellmenü: Zustände als Symbole, TP-Balken mit ±, Höhe in ft, Haltung als Randfarbe | P3 | ✅ |
| Musik: Wiedergabelisten der Spielleitung laufen bei Spielern mit, Lautstärke je Spieler | P9 | ✅ |
| Ton der Spielleitung übertragen: Ton eines Browser-Tabs (Spotify, YouTube …) per WebRTC an alle Spieler | P14 | ✅ |
| Versionsverlauf (vergleichen, wiederherstellen) und Spoiler-Block `:::spoiler` | P11 | ✅ |
| Zufallstabellen (Gewichte/Bereiche, verschachtelt, Würfelknopf im Block, Spieler würfeln mit) | P10 | ✅ |
| Wurfkarten: Angriffe/Zauber würfeln, Ziele, Rettungswürfe, Schaden auf Ziel anwenden | P6 | ✅ |
| Zauber und Angriffe zielen: Zielmodus auf der Gefechtskarte mit Fläche, Reichweite und Zielanzahl aus den Daten | P15 | ✅ |
| Mauern frei setzen: Linienzüge mit Türen, Fenstern, unsichtbaren und niedrigen Mauern; Sicht, Bewegung und Ziele beachten sie | P22 | ✅ |
| Schönere Kartengrafik 2D und 3D mit Grafikstufe; Bodenkacheln malen auf der Gefechtskarte | P21 | ✅ |
| Dächer und Stockwerke: Ebenen mit eigenem Boden/Mauern/Licht/Nebel, Treppen, Dächer, die beim Hineingehen verschwinden | P12 | ✅ |
| Gruppenkasse und Gruppeninventar: Münzen, Buchungen, Aufteilen, Gegenstände geben/zurück, Beute | P16 | ✅ |
| Questboard: Aufträge als Anschlagbrett, Ziele/Spuren einzeln freigeben, Notiz und Stern der Spieler | P17 | ✅ |
| Zeigen und Herholen: Ping per langem Klick für alle, „Alle hierher“ der Spielleitung | P5 | ✅ |
| Übers Internet spielen: Cloudflare-Tunnel oder Tailscale, Schutz beim öffentlichen Betrieb, TURN für Ton | P18 | ✅ |
| Mobilansicht: Spieltisch auf Handy und Tablet mit Reitern unten, Gefechtskarte mit Touch-Gesten, DM-Arbeitsfläche auf dem Tablet | P19 | ✅ |
| Qualität und Oberfläche: gemeinsame Gestaltungswerte, Kontrast hell/dunkel, Esc und Fokus in allen Dialogen, Meldungen statt stiller Fehler, kleineres Startbündel, `npm run pruefen` | P20 | ✅ |
| Betrieb auf dem NAS: Docker-Image und Compose, vertrauenswürdige Proxys, sauberes Beenden, Anleitung `docs/NAS.md` | P25 | ✅ (Image-Bau am echten Gerät noch ungeprüft) |
| Automatische Sicherung: täglich, zweites Ziel, Prüfung, Warnung, Wiederherstellen je Welt, Ernstfall per Befehl | P26 | ✅ (Netzlaufwerk und Docker noch ungeprüft) |
| Grenzen je Konto, Anfragebremse, Admin-Seite mit Protokoll, Welt einzeln löschen und zurückholen | P27 | ✅ |
| Impressum, Datenschutz, Nutzungsregeln, Zustimmung, Inhalte melden, Welt sperren, Löschliste | P29 | ✅ (Rechtstexte liefert der Betreiber) |
| Sicherheitsprüfung: Content-Security-Policy, Grenzen für Anfragen und Rechenzeit, sicheres HTML | P28 | ✅ (Bericht `SICHERHEIT.md`; Docker und NAS nicht am Gerät geprüft) |
| Schreiben und Finden: Befehlspalette Strg+K, „/“-Menü, @-Erwähnung, „als Karte anlegen“, Tabellenansicht mit gemeinsamem Ändern | P30 | ✅ |
| Karten-Feinheiten: Pins bündeln, Reisezeit, Gefechtskarte als Ziel, Geräuschquellen mit Reichweite | P31 | ✅ |
| Spieler immer auf der Karte: Figuren auf Gefechtskarten, Gruppenmarker auf Weltkarten | P35 | ✅ |

## 2. Aufbau

- **Server** (`server/`, Node ohne Build-Schritt): liefert die Oberfläche aus (im Dev-Modus über Vite-Middleware,
  sonst aus `dist/`) und speichert alles als Dateien. Keine Datenbank.
- **Oberfläche** (`src/`, React + TypeScript, Vite): läuft im Browser. Werkzeuge, Welt-Graph, Wiki, Spieltisch,
  Anmeldeseite und die Block-Vorschauen sind eigene, nachgeladene Chunks mit eigenem CSS.
- **Laufzeit-Abhängigkeiten:** `react`, `react-dom`, `marked`, `dompurify`, `yaml`, `three` (nur im Chunk der
  3D-Ansicht `Kartenmaler3D`, N8). Graph-Layout, Leinwand, Kartenmaler usw. kommen ohne Zusatzbibliotheken aus.

| Pfad | Inhalt |
|---|---|
| `server/index.mjs` | HTTP-Server: Start, Host-/Origin-Prüfung, Oberfläche ausliefern; die API übernimmt `routen.mjs` |
| `server/routen.mjs`, `server/antworten.mjs` | Tabelle aller API-Routen mit den erlaubten Rollen und die zentrale Prüfung davor (P23); Antworten und Medien mit Range-Anfragen |
| `server/{konten,besitz,passwort,kontorouten,zip,konten-befehl}.mjs` | Benutzerkonten, Besitz und Umstellung, scrypt, Konto-Routen, ZIP der eigenen Daten, `npm run konten` (P23) |
| `src/ich.ts`, `src/konten.ts`, `components/{KontoDialog,KontenVerwaltung,WeltDialog,KontoLinks,KontenEinrichten,KontoKnopf}.tsx`, `styles/konten.css` | Wer ist angemeldet, Weltnamen, Konto- und Verwaltungsseiten (P23) |
| `server/{verbrauch,weltspeicher}.mjs` | Speicherverbrauch und Grenzen je Konto, Mindestreserve des Datenträgers · Aufschlüsselung und Aufräumen einer Welt (P27) |
| `server/{bremse,vorgaenge,pflege,uhr,basis}.mjs` | Anfragebremse, Live-Plätze und Fehlversuche · Protokoll der Verwaltung `.protokoll.jsonl` · stündliches Aufräumen · stellbare Uhr für Prüfskripte · Datenordner und `HttpError` (P27) |
| `components/{WeltSpeicher,VerwaltungTeile}.tsx` | Verbrauchsbalken, Dateien aufräumen, Welt löschen · Grenzen, Datenträger und Protokoll der Verwaltung (P27) |
| `server/{rechtliches,meldungen,merkliste,datenliste,ablage}.mjs`, `src/rechtliches.mjs` | Rechtstexte mit Fassungen · Meldungen · Löschliste und Sperren · Liste der gespeicherten Daten · gemeinsame JSON-Ablage · Gliederung, Platzhalter, Fristen für Browser und Server (P29) |
| `src/recht.ts`, `components/{RechtSeite,RechtLinks,RechtVerwaltung,Melden,ZustimmenLeiste,WeltGesperrt}.tsx`, `styles/recht.css` | Oberfläche dazu (P29) |
| `server/{rumpf,kopfzeilen}.mjs`, `src/sicheresHtml.ts` | Anfragen mit Grenzen lesen · Kopfzeilen und Content-Security-Policy · einziger Weg von Text zu HTML (P28) |
| `server/store.mjs` | Dateispeicher: Welten, Karten (`normalizeMeta` stellt alte Karten um), Dokumente, Medien, Vorlagen, Typen, Export |
| `server/arbeitsflaeche.mjs` | Papierkorb (verschieben, auflisten, wiederherstellen, endgültig löschen), Ordner umbenennen/löschen |
| `server/zugang.mjs` | Passwort, Anmelde-Cookie (dauerhafter Schlüssel), Bremse/Sperre gegen Raten, Host-/Origin-Prüfung (`anfragePruefen`), `sitzung(req)`; als Skript: `npm run passwort` |
| `server/proxy.mjs` | Vertrauenswürdige Proxys (P25): `YGGDRASIL_PROXY`, Adresse des Besuchers aus `X-Forwarded-For` von rechts |
| `server/dateien.mjs` | Schreiben über Zwischendatei und Umbenennen (`schreibeDatei`), Prüfung des Datenordners (P25) – neue Speicherstellen nutzen diese Funktion |
| `server/beenden.mjs`, `server/protokoll.mjs` | Sauberes Beenden bei SIGTERM/SIGINT; Protokoll mit geschwärzten Geheimnissen (P25) |
| `server/{sicherung,sicherungslauf,sicherungsspeicher,sicherung-befehl,schreibsperre}.mjs` | Automatische Sicherung (P26): Ziele, Zeitplan, Routen · ein Lauf und Auslesen · Ablage je Ziel · `npm run sicherung` · Zähler laufender Speichervorgänge |
| `src/sicherung.ts`, `components/{SicherungKnopf,SicherungVerwaltung,EigeneSicherungen,SicherungTeile}.tsx`, `styles/sicherung.css` | Oberfläche der Sicherung: Betreiber-Dialog, eigene Welten zurückholen (Kontoseite und ⚙️ der Welt) |
| `Dockerfile`, `compose.yaml`, `.env.beispiel`, `.dockerignore` | Betrieb auf dem NAS (P25), Anleitung `docs/NAS.md` |
| `server/internet.mjs`, `components/InternetAssistent.tsx`, `styles/internet.css` | Übers Internet spielen (P18): cloudflared/Tailscale erkennen, Schnellen Tunnel starten/stoppen, Verbindungstest, Einstellungen `.internet.json` (Weg, Einladungsadresse, STUN/TURN), große Bilder; Assistent 🌐 Internet. Anleitung `docs/INTERNET.md`, Prüffälle `npm run pruefen:zugang` |
| `server/spieler.mjs` | Spieler je Welt, Einladungsschlüssel, Server-Filter `weltFuerSpieler` (Regeln aus `src/sichtbarkeit.mjs`) |
| `src/main.tsx` | Einstieg: prüft den Zugang, meldet per Einladungslink an, wählt Arbeitsfläche, Wiki oder Spieltisch |
| `src/App.tsx` | Arbeitsfläche: Zustand, Ansichten, Adresse, Tabs, geteilte Ansicht, Tastenkürzel |
| `src/types.ts` | Kartentypen, Eigenschaften, `Dokument`, `DokArt`, `DOK_ARTEN` |
| `src/api.ts` | Aufrufe der Server-Routen; meldet 401 als Event `yggdrasil:abgemeldet` und wiederholt die Anfrage nach der Anmeldung |
| `src/bloecke.ts` | Erkennen der Blöcke `{{dok:…}}`, `{{medien:…}}`, `:::notiz …`, `:::spoiler …` im Kartentext |
| `server/versionen.mjs`, `src/versionen.ts`, `src/components/Verlauf.tsx` | Versionsverlauf (P11): Ablage in `.versionen/` (Hooks in `saveCard`/`saveDokument`, Umziehen, Aufräumen), zeilenweiser Diff, Verlauf-Dialog; Prüffälle `npm run pruefen:versionen` (`scripts/versionen-pruefen.mjs`) |
| `src/sichtbarkeit.mjs` (+ `.d.mts`) | Sichtbarkeitsregeln für Wiki, Export, Spieltisch und Server (eine Datei, läuft in Vite und Node) |
| `src/wiki.ts`, `src/wikiExport.ts` | Wiki-Hilfen (Adresse, Markdown, Suche) auf Basis von `sichtbarkeit.mjs`, statischer Export |
| `src/spiel.ts` | Spieltisch-Adresse, Einladungslink |
| `src/live.ts`, `server/ereignisse.mjs` | Live-Abgleich (P1): eine Ereignis-Verbindung je Welt, `useLiveAbfrage` mit Rückfall auf 3-s-Abfrage; Verteilen und Filtern auf dem Server |
| `src/wuerfel.ts`, `components/Wuerfel.tsx`, `server/wuerfe.mjs` | Würfelausdrücke lesen und würfeln, 🎲-Würfelleiste, Wurfprotokoll (im Arbeitsspeicher, gesichert in `<Welt>/.wuerfe.json`) |
| `src/zufall.mjs` (+ `.d.mts`), `server/zufall.mjs`, `components/Zufallstabelle.tsx` | Zufallstabellen (P10): Bereiche/Gewichte, Würfeln mit Verschachtelung und Schleifenschutz, Import aus Text, Beispiele (für Browser und Server); Route `…/zufall`; Werkzeug. Prüffälle `npm run pruefen:zufall` |
| `src/wurfkarte.mjs` (+ `.d.mts`), `src/wurfkarten.ts`, `server/wurfkarten.mjs`, `components/Wurfkarte.tsx`, `styles/wurfkarte.css` | Wurfkarten (P6): Regeln (Kennwerte aus Bogen/Wertblock, Angriff, Krit, Rettungswurf, Hochstufen, Schaden mit Resistenzen, Rechte) für Browser und Server; Route `…/wurfkarten`; Dialog und Anzeige im Wurfprotokoll; Schnittstelle `wurfkarteMitZielen` für P15. Prüffälle `npm run pruefen:wurfkarten` |
| `src/zielen.ts`, `src/zielmodus.ts`, `components/Zielmodus.tsx`, `styles/zielen.css` | Zielen (P15): Regeln (Zielplan aus Zauber/Angriff/Wertblock-Aktion, Abstand in ft mit Körpergröße, Reichweite, Flächen und Getroffene, Haltung/Filter, Nachprüfung) für Browser und Server; Weiterleitung des 🎲 an eine offene Gefechtskarte (sonst P6-Dialog); Zielmodus als Ebene und Feld der Gefechtskarte. Prüffälle `npm run pruefen:zielen` |
| `src/gruppe.mjs` (+ `.d.mts`), `server/gruppe.mjs`, `components/{Gruppenkasse,GruppeKnopf,GruppeTeile,BeuteDialog}.tsx`, `styles/gruppe.css` | Gruppenkasse (P16): Regeln (Münzkurse, Umrechnen, Bezahlen mit Wechselgeld, Aufteilen mit Rest, Inventar, Rechte) für Browser und Server; Route `…/gruppe`; Werkzeug, 💰-Feld neben 🎵/🎲, Beute-Dialog (auch aus der Kampfleiste). Prüffälle `npm run pruefen:gruppe` |
| `src/quests.mjs` (+ `.d.mts`), `server/quests.mjs`, `src/questKarte.ts`, `src/kartenKontext.ts`, `components/Questboard.tsx`, `QuestTeil.tsx`, `styles/quests.css` | Questboard (P17): Quest erkennen/ändern, Brett filtern/sortieren, Notizen der Spieler (Browser und Server); Route `…/quests`; Werkzeug und Brett, Ziele/Spuren in Karten; Karten für Block-Vorschauen. Prüffälle `npm run pruefen:quests` |
| `server/zeigen.mjs`, `components/Zeigen.tsx`, `styles/ping.css` | Zeigen und Herholen (P5): Route `…/zeigen` (Rechte, Drosselung, Farbe je Spieler), Hook `useZeigen` für Gefechtskarte/Kartenmaler/Bildkarte (langer Klick, Ringe, Randpfeile, Herholen); Spieltisch springt bei „Alle hierher“ auf die Karte. Prüffälle `npm run pruefen:zeigen` |
| `src/bibliothek/` (`typen.ts`, `index.ts`, `daten.ts`, `gegenstaende/*.json`, `glossar.md`, `quelle.ts`, `gegenstandKarte.mjs`) | Bibliothek (P13): Datenmodell für Gegenstände, 461 SRD-Gegenstände in eigener deutscher Übersetzung (eigener Chunk, lädt erst beim Öffnen), Glossar, Quellenangabe, Karte aus Eintrag bauen (Browser und Server) |
| `src/bibliothek/{zauber,monster}/*.json`, `zauberDaten.ts`, `monsterDaten.ts`, `bestiarium.ts`; `components/BestiariumBereich.tsx`, `BestiariumPalette.tsx` | Bestiarium und Zauber (P8): 339 Zauber und 331 Kreaturen aus dem SRD 5.2.1 auf Deutsch (je ein eigener Chunk), Wertblock/Karte/Bogen-Zauber aus einem Eintrag bauen, Reiter „Monster“/„Zauber“ der Bibliothek, Palette „🐉 Bestiarium“ der Gefechtskarte |
| `components/BibliothekDialog.tsx`, `BibliothekKnopf.tsx`, `server/bibliothek.mjs` | 📚-Auswahl (Suche deutsch/englisch, Filter Kategorie/Seltenheit/Preis, Detail, Besitzer, Anzahl); Route legt die Karte an oder erhöht die Anzahl und meldet die Änderung live |
| `src/verschachtelt.ts`, `components/Verschachtelt.tsx` | Verschachtelte Karten: Ziele, Elternkette, Brotkrumen, Auswahl „Führt zu Karte …“, Hineinzoomen |
| `src/baum.ts`, `zeitstrahl.ts`, `bildkarte.ts`, `leinwand.ts`, `kartenmaler.ts`, `dnd5e.ts`, `graph.ts` | Datenmodell und Rechenlogik je Werkzeug |
| `src/vorlagen.ts`, `abschnitte.ts`, `links.ts`, `eigeneTypen.ts`, `arbeitsflaeche.ts` | Kartenvorlagen, `## `-Abschnitte, `[[Wikilinks]]`, eigene Typen, Arbeitsflächen-Hilfen |
| `src/hilfe.ts`, `fuehrung.ts`, `beispielwelt.ts`, `src/components/{Fuehrung,HilfeDialog,HilfeExtras,Einstieg}.tsx` | Einführung (P34): gemerkter Stand und Fortschritt; Schritte, Lage und Tastenkürzel als Daten; Beispielwelt; Anzeige. Prüffälle `npm run pruefen:hilfe` |
| `src/components/` | Oberfläche (Karten, Seitenleiste, Dialoge, Werkzeuge, `DokVorschau`, `Bloecke`, Wiki, Spieltisch, Anmelden) |
| `src/components/useAutoSpeichern.ts` | Autospeichern der Werkzeuge: nicht beim bloßen Öffnen, sofort beim Schließen |
| `src/components/ZeigenKnopf.tsx`, `ZoomFlaeche.tsx` | „Den Spielern zeigen“ in Bildkarte/Kartenmaler; zoom- und verschiebbare Fläche am Spieltisch (für andere Werkzeuge als Bildkarte/Kartenmaler) |
| `src/components/useSchmal.ts` | misst die Breite der Zeichenfläche, klappt Panels in schmalen Flächen ein |
| `src/hoehenfeld.ts`, `src/components/Kartenmaler3D.tsx` | 3D-Ansicht des Kartenmalers: Höhe je Geländeart → geglättetes Höhenfeld (Prüffälle `npm run pruefen:hoehe`); three.js-Ansicht, per Knopf „3D“ nachgeladen |
| `src/kartenlinien.ts`, `src/linienstil.ts`, `src/components/LinienSvg.tsx` | Flüsse und Wege des Kartenmalers (P32): Verlauf, Richtung, Mündungen, Zuflüsse, Brücken, Täler; Farbschichten; Zeichnung als SVG; Prüffälle `npm run pruefen:linien` |
| `src/components/Bruecken.tsx` | Brücken und Fähren des Kartenmalers als SVG (Editor, PNG, Vorschau) |
| `src/kartenstil.ts`, `src/ortsgrafiken.ts`, `src/components/KartenstilSvg.tsx` | Handgezeichneter Stil des Kartenmalers (N12): Raster → geglättete Geländeformen, Muster, Pergament auf der Leinwand (Editor, PNG) und als SVG (Vorschau); Ortsgrafiken je Pin-Art (Stadt, Dorf, Festung, Dungeon, Hafen, Tempel, Turm, Ruine, Höhle) |
| `src/hex.ts` | Hexfeld-Mathematik (Achsenkoordinaten, Feld ↔ Pixel, Nachbarn, Abstand in Feldern/ft, Linie, Kanten); Prüffälle `npm run pruefen:hex` |
| `src/gefechtskarte.ts`, `src/stempel.ts` | Datenmodell der Gefechtskarte; eigene SVG-Stempel nach Gruppen |
| `src/marken.mjs` (+ `.d.mts`), `src/zustaende.ts`, `src/components/FigurMenue.tsx`, `FigurMarken.tsx` | Figuren-Schnellmenü (P3): Marken je Figur (Zustände, Erschöpfung, Höhe, Haltung) für Browser und Server, eigene Zustands-Symbole, Menü und SVG-Überlagerung an der Figur |
| `server/ton.mjs`, `src/ton.ts`, `src/components/TonTeilen.tsx` | Ton teilen (P14): Freigabe im Speicher des Servers, Signalisierung Angebot/Antwort gezielt an einen Tab; Sender (eine `RTCPeerConnection` je Spieler) und Empfänger im Browser; Abschnitt im 🎵-Feld. Prüffälle `npm run pruefen:ton` |
| `server/musik.mjs`, `src/musik.ts`, `src/components/Musik.tsx` | Musik (P9): Tondateien in `.audio`, Listen und Wiedergabe-Stand in `.musik.json`; Abspielen mit zwei Decks (Überblenden) und Einstieg an der Stelle des Servers; 🎵-Feld neben dem 🎲 |
| `src/messen.ts`, `src/flaechen.mjs` (+ `.d.mts`), `src/components/GefechtsMessen.tsx` | Lineal und Zauberflächen (P4): getroffene Felder (Mittelpunkt-Regel) und Lineal-Abschnitte, Flächen-Daten/Abgleich/Spielerrechte für Browser und Server, SVG und Flächen-Panel |
| `src/kampf.ts`, `src/components/Kampfleiste.tsx` | Kampfverwaltung (P2): Teilnehmer, Sortierung/Gleichstand, Zugwechsel, TP-Eingabe; seitliche Kampfleiste für Spielleitung und Spieltisch |
| `src/components/Gefechtskarte.tsx`, `GefechtsSvg.tsx` | Editor der Gefechtskarte (auch `nurLesen`); Karte als reines SVG für Editor, PNG und Vorschau, dazu Figuren, Lichter und Nebel |
| `src/sicht.ts`, `src/components/GefechtsSichtPanels.tsx`, `server/gefecht.mjs` | Sicht der Spielfiguren (N10): Berechnung, Seitenleisten Sicht/Figur/Licht, Figur ziehen und Abgleich auf dem Server |
| `src/spielersicht.ts`, `server/kartensicht.mjs` | Serverfilter (P24): was Spieler von einer Gefechtskarte bekommen (Regeln gemeinsam mit dem Browser); Zwischenspeicher je Kartenstand auf dem Server |
| `src/pinbuendel.ts`, `src/reisezeit.ts`, `src/components/Reise.tsx`, `styles/reise.css` | Kartenmaler (P31): nahe Pins zu einer Zahl bündeln (2D und 3D), Reisezeit aus Strecke, Tempo und Stunden je Tag; Prüffälle `npm run pruefen:kartenfein` |
| `src/geraeusche.ts`, `src/klangkulisse.ts`, `src/components/GefechtsGeraeusche.tsx`, `styles/geraeusche.css` | Geräuschquellen der Gefechtskarte (P31): Lautstärke nach Abstand (Browser und Server), Abspielen mit sanften Übergängen, Panel, „Was höre ich“, Klang am Spieltisch |
| `src/spielerfiguren.ts`, `server/spielerfiguren.mjs` | Figuren der Spieler (P35): erkennen, ergänzen, freien Platz suchen, abwesend und zurück; der Server schreibt, der Browser mischt. Prüffälle `npm run pruefen:spielerfiguren` |
| `src/gruppenmarker.ts`, `src/gruppenzeichen.ts`, `src/components/Gruppenmarker.tsx`, `styles/gruppenmarker.css` | Gruppenmarker (P35): Daten, eigene Zeichnung für SVG, PNG und 3D, Ziehen, Panel |
| `src/mauern.ts`, `components/GefechtsMauern.tsx`, `styles/mauern.css` | Mauern frei setzen (P22): Datenmodell `GkMauer`, Arten, Sperrstrecken für Sicht/Bewegung (mit alten Stempeln), Einrasten, Raum/Turm, Segmente bearbeiten, Wegsuche `erreichbar`/`wegKuerzen`, Sichtlinie, Spieler-Türen, Mischen (Browser und Server); Zeichnen-Werkzeug als Hook der Gefechtskarte mit Seitenleiste. Wandraster `WandIndex` in `sicht.ts`. Prüffälle `npm run pruefen:mauern` |
| `src/grafik.ts`, `components/GrafikWahl.tsx` | Grafikstufe (P21) niedrig/mittel/hoch je Gerät (`localStorage` `yggdrasil-grafik`), Hook `useGrafikStufe`, Zeitmessung `gemessen` |
| `src/kartenrelief.ts`, `src/kartenstil.ts` | Kartenmaler-Grafik (P21): Küstenabstand, Meerestiefe, Schummerung, Geländetexturen, Wellenzeichen; `gelaendeMalen(…, stufe, pergament)` |
| `src/bodenkacheln.ts`, `components/GefechtsGrafik.tsx`, `styles/gefechtsgrafik.css` | Gefechtskarte (P21): Bodenarten und SVG-Muster, `BodenSvg`, Schatten, Defs je SVG (`GkGrafik`), Werkzeug „Boden malen“ |
| `components/kartenmaler3dSzene.ts` | 3D (P21): Tageslicht nach Uhrzeit, Wasser mit Wellen, instanzierte Bäume/Felsen, Körnung |
| `src/mobil.ts`, `components/MobilLeiste.tsx`, `components/KartenTouch.ts`, `styles/mobil.css` | Mobilansicht (P19): `useMobil` (unter 800 px breit bzw. Handy quer), `useGrob` (Finger), `useTastaturAbstand`; Reiterleiste und Blatt „Mehr“ des Spieltischs; Touch-Gesten der Gefechtskarte (`useKartenTouch`, `handlerVerbinden`); sichere Ränder, Blätter, Tippflächen, Dialoge als Vollbild, Tablet-Korrekturen |
| `src/stockwerke.ts`, `components/GefechtsStockwerke.tsx`, `styles/stockwerke.css` | Dächer und Stockwerke (P12): Datenmodell `GkStock`/`GkTreppe`/`GkDach`, Ansicht einer Ebene `aufStock` und Zurückschreiben `vonStock` (Browser und Server), Treppenregel, Dächer offen/verdeckt; Ebenenwahl, Dach- und Treppenwerkzeug, Seitenleiste „Stockwerke“. Prüffälle `npm run pruefen:ebenen` |
| `src/styles/gestaltung.css` | Gemeinsame Gestaltungswerte (P20): Farben hell/dunkel inkl. `--auf-akzent`, `--fokus`, Münzfarben, Abstände `--abstand-1…6`, Schriftgrößen `--schrift-*`, Radien `--radius-*`, Schatten `--schatten-*`; auch im Export |
| `components/Dialog.tsx` | `useDialog`/`DialogKasten` (P20): Esc schließt den obersten Dialog, Tab bleibt im Dialog, Fokus kehrt zurück |
| `src/meldungen.ts`, `components/Meldungen.tsx` | Meldungen unten rechts (P20): `melden`, `fehlerMelden` für `.catch` |
| `src/wikilinks.ts` | `[[…]]` finden und ersetzen, Codeblöcke und Inline-Code ausgenommen (P20) |
| `src/suche.ts`, `src/befehle.ts`, `components/Befehlspalette.tsx` | Suche ohne Akzente mit Ausschnitt, Befehlspalette (P30) |
| `src/schreiben.ts`, `src/textfeld.ts`, `components/{Schreibfeld,AlsKarteDialog}.tsx`, `styles/schreiben.css` | „/“- und @-Menü, Einfügen mit Strg+Z, „als Karte anlegen“ (P30) |
| `src/tabelle.ts`, `src/massenaenderung.mjs` (+ `.d.mts`), `server/massenaenderung.mjs`, `components/{Kartentabelle,KartenAendern}.tsx` | Tabellenansicht, mehrere Karten feldgenau ändern (P30) |
| `components/useGefechtsSicht.ts`, `components/gefechtsPng.ts` | Aus der Gefechtskarte gelöst (P20): Sicht/Dächer als Hook, PNG-Export |
| `scripts/pruefen.mjs` | `npm run pruefen`: alle `pruefen:*`-Skripte nacheinander, Gesamtausgabe und Exit-Code |
| `scripts/import-markdown.mjs` | Markdown-Import |
| `scripts/hoehenfeld-pruefen.mjs` | Prüffälle für `src/hoehenfeld.ts` |
| `scripts/hex-pruefen.mjs` | Prüffälle für `src/hex.ts` (Node lädt die `.ts`-Datei direkt) |
| `scripts/import-obsidian.mjs`, `scripts/beispiele/obsidian-vault/` | Befehl zum Import eines Obsidian-Ordners (Logik: `server/obsidian.mjs`); kleiner Beispiel-Vault zum Ausprobieren |
| `server/obsidian.mjs`, `obsidianexport.mjs`, `obsidianrouten.mjs`, `ziplesen.mjs` | Obsidian (P33): Notizen → Karten (auch für den Befehl), Welt → Vault, Routen und Zwischenablage, sicheres Lesen fremder ZIPs |
| `src/obsidian.ts`, `components/{Austausch,ObsidianImport}.tsx`, `styles/austausch.css` | Dialog „Import und Export“, „Neue Welt“, Import mit Vorschau und Fortschritt |

## 3. Adressen

| Adresse | Ansicht |
|---|---|
| `#/<Welt>` | Startseite der Welt |
| `#/impressum`, `#/datenschutz`, `#/regeln`, `#/melden` | rechtliche Seiten und Meldeformular, nur mit Benutzerkonten, ohne Anmeldung (P29) |
| `#/<Welt>/<Karten-ID>` | Karte |
| `#/<Welt>/~/<Dokument-ID>` | Werkzeug-Dokument |
| `#/<Welt>/~graph[/<Karten-ID>]` | Welt-Graph, optional mit Fokus |
| `#/<Welt>/~sitzungen` | Sitzungsübersicht der Spielleitung (P7) |
| `#/<Welt>/~tabelle[/<Typ>]` | Tabellenansicht der Karten eines Typs (P30) |
| `#/wiki/<Welt>/~rueckblicke`, `…/~wissen` | Wiki: Rückblicke als Seitenfolge, „Was die Gruppe weiß“ (P7) |
| `#/spiel/<Welt>/~buch`, `…/~wissen` | Spieltisch: Rückblick-Buch, „Was die Gruppe weiß“ (P7) |
| `#/spiel/<Welt>/~quests` | Spieltisch: Questboard (P17) |
| `#/wiki/<Welt>[/…]` | Wiki (Lesemodus) |
| `#/spiel/<Welt>/~karte` | Spieltisch: die Karte, die die Spielleitung gerade zeigt |
| `#/spiel/<Welt>[/<Karten-ID>]` | Spieltisch; mit `?s=<Schlüssel>` meldet der Link einen Spieler an, der Schlüssel wird sofort aus der Adresse entfernt |

## 4. API

Alle Routen unter `/api`. Mit Passwort braucht jede Anfrage ein gültiges Cookie, sonst 401.
Spieler dürfen nur lesen (siehe Abschnitt 5), alles andere beantwortet der Server mit 403.

| Route | Methoden | Zweck |
|---|---|---|
| `/api/gesund` | GET | offen: Healthcheck (P25), `{ok}`; 503, wenn der Datenordner nicht beschreibbar ist |
| `/api/zugang` | GET, POST, DELETE | Stand abfragen, anmelden (Passwort, `{name, passwort}` oder `{welt, schluessel}`), abmelden |
| `/api/konto/{link,registrieren,zuruecksetzen}` | POST | offen (P23): Link prüfen, Konto anlegen, Passwort neu setzen |
| `/api/konto/einrichten` | POST | nur Betreiber (P23): Konten einschalten |
| `/api/konto` | GET, POST | eigenes Konto mit Verbrauch, Grenzen und gelöschten Welten (P27); `{aktion: anzeige \| passwort \| alleAbmelden \| loeschen}`; `/daten` GET: ZIP; `/mitleitung` POST: Einladung annehmen; `/welten` POST `{aktion: zurueckholen \| endgueltig, id}`: gelöschte Welt (P27) |
| `/api/verwaltung` | GET, POST | nur Admins: Konten mit Verbrauch und Grenzen, Welten (Name, Größe, Besitzer), Einladungen, Datenträger; `{aktion: registrierung \| einladen \| widerrufen \| sperren \| entsperren \| freigeben \| admin \| zuruecksetzen \| loeschen \| zuordnen \| grenzen \| vorgaben}` |
| `/api/verwaltung/protokoll` | GET `?vor=&bereich=sicherheit` | nur Admins (P27): Vorgänge der Verwaltung und Sicherheit, neueste zuerst |
| `/api/rechtliches[/:seite]` | GET | offen (P29): welche Seiten es gibt, Text einer veröffentlichten Seite |
| `/api/meldungen` | POST | offen (P29): Inhalt melden → `{nummer}`; verrät nicht, ob es die Stelle gibt |
| `/api/verwaltung/rechtliches` | GET, POST | nur Admins (P29): Entwürfe, Fassungen, was fehlt, Datenliste; speichern und veröffentlichen |
| `/api/verwaltung/meldungen` | GET, POST; `/:nummer/bilder/:datei` GET | nur Admins (P29): Meldungen, bearbeiten, gemeldeten Eintrag öffnen (protokolliert) und dessen Bilder |
| `/api/sicherung` | GET, POST | nur Betreiber (P26): Ziele, Stände, Einstellungen, Warnungen, laufender Auftrag; sichern, prüfen, Ziel einrichten, Einstellungen, Welt zurückholen. Langes läuft als Auftrag im Hintergrund (202) |
| `/api/konto/sicherungen` | GET, POST | eigenes Konto (P26): nur eigene Welten und deren Stände; zurückholen als neue Welt oder ersetzen |
| `/api/internet` | GET, POST | nur Spielleitung, mit Konten nur Admins (P18): GET `[?neu=1]` Stand `{werkzeuge, tunnel, einstellungen, schutz, port, host, lokal, dev, einladungsBasis}`; GET `/dateien?welt=` große Bilder; POST `{aktion: passwort {passwort, alt?} \| starten \| stoppen \| testen {adresse} \| einstellungen {weg?, basis?, ice?} \| alleAbmelden}` |
| `/api/internet/echo/<n>` | GET | offen: Verbindungstest, antwortet nur auf einen gerade erzeugten Zufallswert |
| `/api/welten` | GET, POST | eigene und geteilte Welten `[{id, name, recht, …}]`, anlegen |
| `/api/welten/:w` | PATCH, DELETE `{name}` | nur Besitzer: umbenennen (P23), löschen mit eingetipptem Namen (P27) |
| `…/daten` | GET | nur Besitzer (P27): diese Welt als ZIP |
| `…/speicher` | GET | Spielleitung (P27): Größe nach Art, alle Medien mit Fundort; Verbrauch des Kontos nur für den Besitzer |
| `…/sperre` | GET, POST | nur Besitzer (P29): Grund einer Sperre, Stellungnahme. Alles andere außer `…/daten` antwortet in gesperrten Welten 423 |
| `…/leitung` | GET, POST, DELETE | Mitspielleitung (P23): anzeigen, einladen, übergeben, entfernen, verlassen |
| `/api/welten/:w` | GET | ganze Welt laden (für Spieler gefiltert) |
| `…/cards` | PUT, DELETE `?id=` | Karte speichern, in den Papierkorb |
| `…/cards` | POST | bis zu 100 Karten gemeinsam ändern, Ergebnis je Karte (P30, nur Spielleitung, eigene Bremse) |
| `…/dokumente` | PUT, DELETE `?id=` | Werkzeug-Dokument speichern, in den Papierkorb |
| `…/bilder` | POST, GET `/<Datei>`, DELETE `?datei=` (P27) | Bild (data-URL) oder Video/Ton (Rohdaten, `?name=`, bis 200 MB) hochladen; ausliefern mit Range |
| `…/ordner` | POST, PATCH, DELETE `?pfad=` | Ordner anlegen, umbenennen/verschieben, löschen |
| `…/papierkorb` | GET, POST, DELETE `?name=` | auflisten, wiederherstellen, endgültig löschen |
| `…/versionen` | DELETE (nur Besitzer, P27: ganzen Verlauf der Welt löschen), GET `?art=karte\|dokument&id=` (+ `&version=` oder `&aktuell=1`), POST `{art, id, version}` | Versionsverlauf (P11, nur Spielleitung, Spieler 403): Liste neueste zuerst, Rohtext einer Fassung bzw. der jetzigen Datei, Fassung wiederherstellen (legt selbst eine Version an, meldet `karte`/`dokument` wie PUT) |
| `…/vorlagen` | GET, PUT, DELETE `?id=` | eigene Kartenvorlagen |
| `…/typen` | GET, PUT | eigene Kartentypen |
| `…/spieler` | GET, PUT, DELETE `?id=` | Spieler verwalten (nur Spielleitung; `neuerSchluessel: true` macht den alten Link ungültig, `linkTage` setzt den Ablauf, `gesperrt` sperrt/gibt frei) |
| `…/tisch` | GET, PUT | gezeigte Karte: Spielleitung setzt sie, Spieler bekommen das gefilterte Dokument oder `gezeigt: null` |
| `…/figur` | PUT | nur Spieler (N10): eigene Figur auf der gezeigten Gefechtskarte ziehen `{dok, figur: {id, x, y, stock?}}` (P12: Ebenenwechsel nur über eine Treppe an Start und Ziel, sonst 409) oder über eine Treppe gehen `{dok, figur: {id, treppe}}` (P24: das Ziel kennt nur der Server). Erkundetes rechnet der Server, mitgeschicktes `erkundet` wird ignoriert |
| `…/karte` | POST | nur Spielleitung (P35): Karte `{dok}` beim Öffnen bereitstellen – ergänzt fehlende Figuren der Spieler, schreibt nur, wenn etwas fehlt; Antwort mit Dokument und Namen der Gruppe |
| `…/marker` | PUT | Gruppenmarker (P35) `{dok, x, y, name?, aus?, nurDm?, frei?}`; Spieler nur `x`/`y`, nur auf der gezeigten Karte und nur, wenn die Spielleitung es dort erlaubt |
| `…/marken` | PUT | nur Spieler (P3): Zustände, Erschöpfung, Höhe, Haltung der eigenen Figur auf der gezeigten Gefechtskarte `{dok, id, zustaende?, erschoepfung?, hoehe?, haltung?}`, `null` entfernt |
| `…/flaechen` | PUT | nur Spieler (P4): eigene Zauberfläche auf der gezeigten Gefechtskarte setzen/ändern `{dok, flaeche}` oder entfernen `{dok, loeschen: id}`; fremde Flächen, Anheften an fremde Figuren und „nur DM“ abgelehnt |
| `…/messung` | PUT | Lineal (P4), Spielleitung und Spieler: laufende Messung `{dok, punkte: [[q, r], …] \| null, figur?}` live an alle anderen (Ereignis `messung`), nicht gespeichert; Spieler nur auf der gezeigten Karte |
| `…/zeigen` | POST | Zeigen und Herholen (P5), Spielleitung und Spieler: `{art: 'ping', dok, x, y}` bzw. nur Spielleitung `{art: 'herholen', dok, x, y, k}` (Weltkoordinaten des Werkzeugs, Zoomstufe); live als Ereignis `zeigen`/`herholen`, nicht gespeichert. Name und Farbe setzt der Server; Spieler nur auf Karten, die sie sehen dürfen (sonst 403), Herholen geht nur an Spieler und nur für für sie sichtbare Karten; höchstens 4 Pings in 3 s bzw. 1 Herholen je Sekunde (sonst 429) |
| `…/kampf` | PUT | nur Spieler (P2): Initiative und/oder TP der eigenen Figur in der Kampfleiste der gezeigten Gefechtskarte `{dok, id, tp?}` oder `{dok, id, iniWuerfeln: true}` (P24: der Server würfelt, Antwort mit `wurf`); TP gehen auch in den 5e-Bogen der Figur |
| `…/tuer` | PUT | nur Spieler (P22): Tür der gezeigten Gefechtskarte öffnen oder schließen `{dok, id, zustand: offen\|zu}`; nur Türen, die an eine eigene Figur grenzen, nicht verschlossene und nicht „nur DM“ (sonst 403/409/404); der neuere Türzustand gewinnt beim Speichern der Spielleitung |
| `…/bogen` | GET | nur Spieler: der eigene 5e-Charakterbogen `{bogen}`; speichern per `PUT …/dokumente`, der Server prüft die Zuordnung |
| `…/wuerfe` | GET, POST, DELETE | Wurfprotokoll lesen (Spieler ohne verdeckte Würfe), würfeln (P24: der Server wertet den Ausdruck aus, ein mitgeschicktes Ergebnis zählt nicht), leeren (nur Spielleitung) |
| `…/zufall` | POST `{dok, anzahl?, ohneWiederholung?, verdeckt?, daten?}` | Zufallstabelle würfeln (P10): der Server würfelt, trägt je Wurf `{ergebnis, einzeln = Wurfweg}` ins Wurfprotokoll ein und antwortet `{ergebnisse, wuerfe}`. Spieler nur auf freigegebenen Tabellen (Verweise nur auf freigegebene), offen, ohne `daten`; verborgene Tabelle 404 |
| `…/wurfkarten` | POST, GET, PUT | Wurfkarten (P6): POST `{quelle: {art: bogen, dok, angriff\|zauber, grad?} \| {art: wertblock\|frei, aktion}, ziele?, dok?, art?, verdeckt?, wirker?, flaeche? {x, y, winkel}, teil? {nr, von, name}}` – der Server liest Werte aus dem gespeicherten Bogen bzw. den Zauberdaten, würfelt und trägt `{karte}` ins Wurfprotokoll ein; Spieler nur aus dem eigenen Bogen, offen, Wertblock/frei nur Spielleitung; Ziele von Spielern prüft er gegen Reichweite bzw. Fläche ab der eigenen Figur nach (P15), `teil` würfelt ein Geschoss/einen Strahl einzeln. POST `/<wurf-id>` `{aktion: ziele\|rettung\|anwenden\|zuruecknehmen, …}` ändert die Karte (meldet `wurf`); Anwenden ändert TP in Bogen und Kampfleiste (meldet `dokument`/`figur`). GET `/ziele?dok=` Zielkandidaten (Spieler: gezeigte Karte, gefiltert), GET/PUT `/einstellung` `{spielerGegner}` (PUT nur Spielleitung) |
| `…/gruppe` | GET, POST | Gruppenkasse (P16): GET `?dok=` liefert `{dok, gruppen, daten, figuren, recht, ich}` (Spieler: nur nicht verborgene Gruppen, Münzen und Besitz nur der eigenen Figur). POST `{op, dok?, …}`: `anlegen` (DM), `buchen` (einnahme/ausgabe), `umrechnen`, `zusammenfassen`, `aufteilen`, `einzahlen`/`auszahlen` (Bogen ↔ Kasse), `hinzu`, `beute`, `aendern`, `entfernen`, `geben`/`zurueck` (Gegenstand-Karte mit Besitzer wie P13), `einstellung` (DM); Rechte nach `daten.rechte`, je Welt nacheinander, Verlauf mit Namen, meldet `dokument`/`karte`. PUT `…/dokumente` übernimmt bei dieser Art nur Titel und Merker |
| `…/ereignisse` | GET | Live-Abgleich (P1): Server-Sent Events `{art, …, quelle}` mit `art` = `hallo`, `tisch`, `wurf`, `figur`, `karte`, `dokument`, `welt`, `musik`, `messung`, `ton`, `quests` (P17), `zeigen`/`herholen` (P5) sowie `tonsignal` (P14, nur an den einen Tab aus `?tab=`); für Spieler gefiltert (keine verdeckten Würfe, nichts zu verborgenen Karten/Dokumenten), ohne Zugang 401 |
| `…/musik` | GET, PUT, POST | Musik (P9): Stand lesen (Spieler nur Wiedergabe + laufender Titel, ohne Listen); PUT `{listen}` und POST `{aktion: spielen/pause/fortsetzen/stopp/weiter/zurueck/springen/ende/einstellung}` nur Spielleitung; meldet `musik` (P1) |
| `…/audio` | GET, POST, DELETE `?datei=` | Tondateien (MP3/OGG/WAV/M4A, Rohdaten `?name=`, bis 100 MB, Dateikopf geprüft) auflisten, hochladen, löschen – nur Spielleitung; GET `/<Datei>` mit Range, Spieler nur Titel der laufenden Liste und unter `/klang-…` Geräusche, die ihre Figuren auf der gezeigten Gefechtskarte gerade hören (P31, sonst 404) |
| `…/ton` | GET, POST | Ton teilen (P14), Spielleitung und Spieler: GET `{aktiv, id?, seit?, hoeren, hier}`; POST `{aktion: start\|stopp}` nur Spielleitung (meldet `ton` an alle), `{aktion: 'bereit', id}` nur Spieler, `{aktion: 'signal', id, an, daten: {typ: angebot\|antwort, sdp}}` – Spielleitung nur vom teilenden Tab an einen verbundenen Spieler-Tab, Spieler nur an den teilenden Tab (Ereignis `tonsignal`). Absender-Tab (Kopf `X-Tab`) muss live verbunden sein (sonst 409) |
| `…/bibliothek` | GET, PUT, POST | Einstellung „Spieler nur gewöhnliche Gegenstände“ lesen/setzen (PUT nur Spielleitung); Gegenstand anlegen `{id, variante?, basis?, anzahl?, besitzer?/spieler?}` → Karte im Ordner „Gegenstände“ oder Anzahl erhöht. Spieler: nur für die eigene Figur |
| `…/quests` | GET, POST | Questboard (P17): GET Notizen/Sterne (Spieler nur eigene `{notizen}`, Spielleitung `{alle, spieler}`); POST Spielleitung `{id, aenderung: {art: status\|prioritaet\|ziel\|spur\|alleFrei\|freigeben, …}}` ändert die Quest-Karte (meldet `karte`), Spieler `{quest, notiz?, stern?}` nur an sichtbaren Quests (meldet `quests`); Spieler-Änderungen an Quests 403 |
| `/api/import/obsidian`, `…/:id` | POST; GET, POST, DELETE | Vault hochladen; Vorschau, neue Welt daraus, verwerfen (P33) |
| `…/obsidian`, `…/obsidian/alles`, `…/obsidian/vorschau` | GET, POST; GET; GET | Vault für Spieler herunterladen, hochgeladenen Vault übernehmen; Vault mit allem (nur Besitzer); Vorschau (P33) |
| `…/export` | POST, GET | Wiki-Export schreiben; GET mit Konten als ZIP (P23) |

## 5. Zugang, Rollen und Spieltisch (N1–N4)

- **Ohne Passwort** lauscht der Server nur lokal (`127.0.0.1`), und jeder ist Spielleitung. Ein nicht lokaler Host
  (`YGGDRASIL_HOST`) ohne Passwort startet nicht.
- **Passwort** aus `YGGDRASIL_PASSWORT` oder `<Daten>/.zugang.json` (scrypt-Hash, `npm run passwort -- <Passwort>`).
  Sobald es gesetzt ist, gilt der Schutz immer, auch lokal hinter einem Reverse-Proxy.
- **Cookie** `wb_zugang`: Inhalt plus HMAC mit dauerhaftem Schlüssel `geheim` aus `.zugang.json` (Anmeldungen überstehen
  Neustarts; „Alle Geräte abmelden“ würfelt ihn neu), 30 Tage, HttpOnly, SameSite=Lax, `Secure` bei HTTPS (`X-Forwarded-Proto`
  nur vom eigenen Rechner oder aus `YGGDRASIL_PROXY`). DM-Cookies tragen einen Fingerabdruck des Passworts (neues Passwort meldet die Spielleitung ab).
  Bremse: jede falsche Anmeldung antwortet später, nach zehn Fehlversuchen je Adresse (hinter dem Tunnel die weitergereichte) 15 Minuten Sperre.
  Wird viel von außen geraten, haben unbekannte Adressen weniger Versuche; ganz gesperrt werden weder ein Konto noch alle Besucher (P27).
- **Übers Internet (P18):** Assistent 🌐 Internet (`docs/INTERNET.md`). Ohne Passwort nur direkte Anfragen mit Host
  localhost/127.0.0.1; ändernde Anfragen nur mit passendem `Origin`. Einladungslinks mit Ablauf (`linkBis`) und Sperre (`gesperrt`).
- **Hinter einem Proxy (P25):** Weiterleitungs-Köpfe gelten nur von Loopback und `YGGDRASIL_PROXY`, `CF-Connecting-IP` nur mit
  `YGGDRASIL_PROXY_CLOUDFLARE=1`. Im Container (`YGGDRASIL_CONTAINER=1`) und mit `YGGDRASIL_PROXY` startet der Server nie ohne Passwort.
- **Benutzerkonten (P23):** aktiv, sobald `.konten.json` existiert; dann gilt das gemeinsame Passwort nicht mehr. Jede Welt hat einen Besitzer und
  beliebig viele Mitspielleitungen (`.welt.json`). Vor jeder Welt-Route steht dieselbe Prüfung: nicht angemeldet 401, kein Recht an der Welt 404
  (wie nicht vorhanden), falsche Rolle 403. Sperre, Passwortwechsel und Entzug beenden auch offene Live-Verbindungen. Einzelheiten in `TECHNIK.md`.
- **Grenzen (P27, nur mit Benutzerkonten):** Speicherplatz, Welten, Spieler je Welt, Datei- und Dokumentgröße; Standard für alle, Ausnahmen je Konto, Admins ohne
  eigene Einstellung unbegrenzt. Eine Welt zählt beim Besitzer. An der Grenze bleiben Lesen, Löschen und Herunterladen möglich. Die Anfragebremse gilt nur für
  Zugriffe von außen, am eigenen Rechner ändert sich nichts.
- **Rechtliches und Melden (P29, nur mit Benutzerkonten):** Registrieren geht erst, wenn Impressum, Datenschutz und Nutzungsregeln ausgefüllt sind; das prüft der Server.
  Admins sehen einen Eintrag nur zu einer Meldung und erst nach ausdrücklichem Öffnen. Eine gesperrte Welt ist für Spieler und Mitspielleitungen
  nicht verfügbar; der Besitzer sieht den Grund, kann herunterladen und Stellung nehmen. Gelöschtes und Gesperrtes gilt auch nach einer Wiederherstellung.
- **Sicherung (P26):** Zielordner stehen nur in der Umgebung (`YGGDRASIL_SICHERUNG`, `YGGDRASIL_SICHERUNG2`). Besitzer holen nur eigene Welten zurück. Admins
  sehen Namen und Größen, eine zurückgeholte Welt geht an ihren Besitzer. Ein Stand ist unverschlüsselt und enthält auch Passwort-Hashes.
- **Spieler** stehen je Welt in `.spieler.json` (`{id, name, schluessel, charakter?}`). Der Einladungslink meldet
  an; das Cookie enthält einen Fingerabdruck des Schlüssels, sodass ein neuer Link oder das Entfernen sofort abmeldet.
- **Server-Filter** `weltFuerSpieler`: keine verborgenen Karten, keine GM-Abschnitte, keine verborgenen Dokumente,
  nur Ordner mit Sichtbarem; in Werkzeug-Daten wird jeder Text, der genau eine verborgene Karte benennt, zu „…“.
  Spieler sehen nur ihre Welt und nur Bilder, die etwas Sichtbares benutzt.
- **Oberfläche:** Spieler landen am Spieltisch (`Spieltisch.tsx`, baut auf den Wiki-Komponenten auf) mit
  „Mein Charakter“. Die Spielleitung verwaltet Spieler über „🎲 Spieler“ (`SpielerDialog.tsx`) und hat eine Spieltisch-Vorschau.
- **Karte zeigen (N3):** „Den Spielern zeigen“ in Bildkarte, Kartenmaler und Gefechtskarte schreibt `{gezeigt, seit}` nach
  `.tisch.json`; beim Umbenennen/Verschieben zieht der Eintrag mit. Der Spieltisch erfährt Wechsel und Änderungen über den Live-Abgleich (P1)
  und zeigt die Karte schreibgeschützt in der Darstellung des Editors: Kartenmaler, Bildkarte und Gefechtskarte mit `nurLesen` (N11), ohne
  Werkzeuge, Panels und Speichern; ein neuer Stand ersetzt die Daten, Zoom und Ausschnitt bleiben. Doppelklick auf einen
  Pin geht in eine freigegebene Ziel-Karte oder öffnet die verknüpfte, sichtbare Karte im Spieltisch. Ebenen und Einträge
  mit `nurDm` entfernt `ohneNurDm` vor dem Schwärzen. Wiki und statischer Export bleiben bei der SVG-Vorschau
  (`DokVorschau`), weil der Export ohne JavaScript auskommen muss.
- **Eigener Bogen (N4):** Ist einem Spieler ein 5e-Bogen zugeordnet (direkt oder über eine Charakter-Karte, auf die
  das Feld „Karte“ des Bogens zeigt), zeigt der Spieltisch „🧙 Mein Bogen“ (`#/spiel/<Welt>/~bogen`) zum Bearbeiten.
  Der Server speichert für Spieler nur genau diesen Bogen und nur dessen Werte; Titel und Verknüpfung bleiben bei der
  Spielleitung. Freigegebene Karten mit „Besitzer“ = eigener Charakter stehen als „Gegenstände im Besitz“ über dem Bogen
  und unter der eigenen Charakter-Karte. Umbenennen einer zugeordneten Karte oder eines Bogens zieht die Zuordnung mit.
- **Sicht der Spielfiguren (N10):** Auf der Gefechtskarte ordnet die Spielleitung Figuren Spielern zu; am Spieltisch
  sieht ein Spieler nur, was seine Figuren sehen (Licht ∪ Dunkelsicht, Wände und geschlossene Türen versperren), der Rest
  ist schwarz, schon Erkundetes grau ohne Figuren und Gegner. Er zieht nur die eigene Figur (`PUT …/figur`, Server prüft
  die Zuordnung). Verdeckt wird auf dem Server (P24, siehe unten). Speichert die Spielleitung, behält der Server neuere Spielerzüge.
- **Mauern (P22):** Frei gesetzte Mauern sperren Sicht und Bewegung auch für Spieler: Den Zug einer Figur (`PUT …/figur`)
  lehnt der Server ab, wenn kein Weg um Mauern, geschlossene Türen und Fenster herum führt (409). Türen öffnen und schließen
  Spieler nur, wenn eine eigene Figur daneben steht (`PUT …/tuer`); verschlossene Türen nur die Spielleitung. Mauern
  „nur DM“ sehen Spieler nicht und sie halten sie auch nicht auf (wie andere „nur DM“-Inhalte). Ziele hinter einer vollen
  Mauer sind nicht wählbar; der Server prüft das bei Spielerzielen nach.
- **Stockwerke und Dächer (P12):** Eine Gefechtskarte hat eine oder mehrere Ebenen; Figuren, Gegner, Stempel, Mauern,
  Lichter, Flächen und Dächer gehören zu genau einer davon (fehlt die Angabe: unterste angelegte Ebene). Spieler sehen die
  Ebene ihrer Figur und wechseln nur auf Ebenen mit eigener Figur; Sicht, Licht und Erkundetes gelten je Ebene. Die Ebene
  wechselt eine Spielerfigur nur über eine Treppe (nicht „nur DM“), deren eines Ende auf ihrem Feld und deren anderes auf
  dem Ziel liegt – der Server prüft das (`PUT …/figur` mit `stock`). Ein Dach verdeckt für Spieler das Innere samt Figuren,
  Gegnern und Lichtern, bis eine eigene Figur darunter steht; der Server liefert sie bis dahin nicht aus (P24).
- **Verborgenes bleibt auf dem Server (P24):** Der Server rechnet je Spieler mit denselben Regeln wie der Browser
  (`src/spielersicht.ts`), was die eigenen Figuren sehen oder die Gruppe erkundet hat, und schickt nur das: keine Gegner,
  Figuren, Flächen, Lichter, Stempel und Mauern außerhalb davon, nichts unter geschlossenen Dächern, keine Ebenen ohne
  eigene Figur. Im Grauen bleibt der Raum stehen, Gegner und Figuren darin fehlen. Das gilt für Spieltisch, Dokumente, Live-Ereignisse,
  Kampfleiste, Zielwahl, Wurfkarten und Fehlermeldungen. Erkundetes führt der Server selbst.
- **Geräuschquellen (P31):** Die Spielleitung setzt 🔊-Quellen mit Tondatei, Reichweite (ft), Lautstärke und an/aus. Spieler hören sie umso leiser,
  je weiter ihre nächste Figur entfernt ist, auf anderen Ebenen gar nicht; „Meine Lautstärke“ und Stumm aus dem 🎵-Feld gelten mit. Unsichtbare
  Quellen klingen, ohne dass Ort, Name oder Dateiname zum Browser gehen. Sperrt der Browser den Ton, erscheint „Ton an“. Die Spielleitung wählt
  mit 👂, ob sie alles, nichts oder das hört, was bei einer Figur ankommt.
- **Reisezeit und Bündel (P31):** 🧭 im Kartenmaler misst eine Strecke mit Zwischenpunkten und rechnet Tage und Stunden aus (auch für Spieler).
  Alte Karten ohne Maßstab fragen erst nach der Breite in km. Nahe Pins fassen sich beim Herauszoomen zu einer Zahl zusammen; bei Spielern zählt
  sie nur, was sie sehen dürfen.
- **Figuren der Spieler (P35):** Auf jeder Gefechtskarte steht für jeden Spieler genau eine Figur, sobald die Spielleitung die Karte anlegt,
  öffnet oder zeigt; kommt jemand dazu, auch auf der gezeigten Karte. Name, Bild und Bogen kommen vom verknüpften Charakter und ziehen nach,
  solange niemand sie von Hand geändert hat. Von Hand gesetzte Figuren werden erkannt, stehende nie verschoben. „⚙️ Karte“ → Startbereich
  legt fest, wo neue Figuren erscheinen. Gelöschte Figuren kommen wieder; „💤 Abwesend“ (Rechtsklick oder Figur-Panel) nimmt jemanden aus Karte,
  Sicht und Kampf, „👁 Sicht“ → Zurückholen bringt ihn samt Platz in der Initiative zurück. Gesperrte und entfernte Spieler werden abwesend, nicht gelöscht.
- **Gruppenmarker (P35):** Auf Karten des Kartenmalers steht die Gruppe als ein Marker, auf Bildkarten setzt ihn 👥+. Die Spielleitung zieht ihn mit Maus
  oder Finger, alle am Spieltisch sehen es live; Antippen zeigt die Namen. Im Panel: Name, „Spieler dürfen ihn bewegen“ (sonst nur die
  Spielleitung), „Nur für die Spielleitung“, Ausblenden, „Zur Gruppe springen“. 🧭 Reisezeit kann bei der Gruppe beginnen. Spieler sehen ihn nur auf der gezeigten Karte.
- **Kampfleiste (P2):** Die Spielleitung nimmt Figuren und Gegner-Marker in den Kampf (Rechtsklick oder ＋ mit Auswahl),
  würfelt Initiative (alle / nur NSC) und schaltet Züge weiter. Spieler sehen am Spieltisch Reihenfolge, Runde und die
  Figur am Zug (Ring auf der Karte), aber keine verborgenen Gegner und von Gegnern nur grobe TP-Stufen; gefiltert in
  `kampfFuerSpieler` (`sichtbarkeit.mjs`). Eigene Initiative und TP setzen sie über `PUT …/kampf` (Server prüft die Figur).
- **Figuren-Schnellmenü (P3):** Rechtsklick auf Figur oder Gegner-Marker öffnet ein Menü mit den Kampf-Punkten aus P2,
  TP mit ±-Eingabe (Daten der Kampfleiste), Zuständen, Erschöpfung, Höhe in ft und Haltung. An der Figur erscheinen
  Symbole, TP-Balken, Höhen-Plakette und Randfarbe. Spieler öffnen das Menü nur an ihrer eigenen Figur (`PUT …/marken`,
  Server prüft), sehen an Gegnern nur den groben TP-Balken und keine Marken an „nur DM“-Markern.
- **Würfeln (N5):** Der 🎲-Knopf unten rechts (Spieltisch und Arbeitsfläche) öffnet die Würfelleiste. Gewürfelt wird auf
  dem Server (P24): Der Browser schickt nur den Ausdruck an `…/wuerfe`; der Server würfelt, setzt Name und Zeit, hält die letzten 100 Würfe je Welt im
  Arbeitsspeicher und gibt Spielern verdeckte Würfe der Spielleitung nicht heraus. Neue Würfe kommen über den Live-Abgleich (P1).
- **Eine Stelle für die Regeln:** `src/sichtbarkeit.mjs` (reines JavaScript, Typen in `sichtbarkeit.d.mts`) nutzen
  der Server (`weltFuerSpieler`) und der Browser (`wikiKarten`, `wikiDokumente` in `src/wiki.ts`) gleichermaßen.
  Wiki, Export und die Spieltisch-Vorschau der Spielleitung schwärzen dadurch Namen verborgener Karten wie der Server.

## 6. Datenablage

```
<Daten>/                       Standard welten/, sonst YGGDRASIL_DATA (per .gitignore ausgeschlossen)
  .zugang.json                 Passwort-Hash (optional) und Signierschlüssel der Anmelde-Cookies
  .konten.json                 Benutzerkonten (P23): Passwort-Hashes, Einladungen, Einstellung der Registrierung
  .sicherung/konten-<Zeit>/    Kopie der Verwaltungsdateien vor dem Einschalten der Konten
  .sicherung/yggdrasil-sicherung/  Sicherungen (P26), solange YGGDRASIL_SICHERUNG nichts anderes sagt
  .sicherungsstand.json        Einstellungen und Ergebnisse der Sicherung (P26)
  .protokoll.jsonl             Vorgänge der Verwaltung und Sicherheit (P27), Standard 90 Tage
  .rechtliches.json            Impressum, Datenschutz, Nutzungsregeln mit Fassungen (P29)
  .meldungen.json              Meldungen (P29), Fristen in src/rechtliches.mjs
  .merkliste.json              gelöschte Konten und Welten, Sperren (P29); Kopie loeschliste.json am Sicherungsziel
  .weltpapierkorb/<Kennung>/   gelöschte Welten (P27), 30 Tage zurückholbar; Frist in .geloescht.json
  .internet.json               Übers Internet spielen (P18): Weg, Einladungsadresse, STUN/TURN-Server
  .export/<Welt>/              statischer Wiki-Export
  .import/<Kennung>/           hochgeladener Obsidian-Vault, höchstens eine Stunde nach der letzten Benutzung (P33)
  <Welt>/
    <ordner>/<slug>.md         Karte: YAML-Frontmatter + Markdown, Blöcke als eigene Zeilen
    <ordner>/<slug>.wb.json    Werkzeug-Dokument: { art, titel, daten, angeheftet?, verborgen? }
    .welt.json                 Name, Besitzer, Mitspielleitungen, offene Einladungen (P23)
    .papierkorb/               Gelöschtes + index.json mit dem ursprünglichen Pfad
    .versionen/karten/<id>~/<zeit>.md       frühere Fassungen einer Karte (P11), höchstens 50
    .versionen/dokumente/<id>~/<zeit>.json  frühere Fassungen eines Werkzeug-Dokuments
    .bilder/                   Bilder, Videos, Ton
    .audio/                    Tondateien für die Musik (P9)
    .musik.json                Wiedergabelisten, Wiedergabe-Stand, Anzeigenamen der Tondateien
    .vorlagen/<name>.json      eigene Kartenvorlagen
    .typen.json                eigene Kartentypen
    .spieler.json              eingeladene Spieler (mit Link-Ablauf `linkBis` und Sperre `gesperrt`, P18)
    .tisch.json                gerade gezeigte Karte am Spieltisch
    .bibliothek.json           Bibliothek-Einstellung (nurGewoehnlich)
    .wurfkarten.json           Wurfkarten-Einstellung (spielerGegner: Spieler wenden Schaden auf Gegner an)
    <slug>.wb.json mit art „gruppenkasse“  Gruppenkasse (P16): { kasse, inventar, verlauf, rechte, mitglieder } – Inhalt ändert nur …/gruppe
    .quests.json               Notizen und Sterne der Spieler an Quests (P17)
    .wuerfe.json               Wurfprotokoll (P20, übersteht Neustarts)
```

## 7. Was in den Paketen gebaut wurde (Kurzfassung)

- **A · Arbeitsfläche:** Kontextmenü auf Karten, Dokumenten, Ordnern; Ordner umbenennen/löschen; Papierkorb mit
  Rückgängig-Leiste und eigener Ansicht; Mehrfachauswahl; Tabs und geteilte Ansicht; Startseite; einklappbare Seitenleiste.
- **B · Zeitstrahl:** Ereignisse und Zeiträume in Spuren, Zoomen, Ziehen; eigener Kalender (Zeitalter, Monate,
  Wochentage, Monde, Banner); Kalenderansicht; Ereignis-Karten übernehmen; „Im Zeitstrahl“ auf Karten.
- **C · Welt-Graph:** Kanten aus Links, Verweisen und Beziehungsbäumen; eigenes kraftbasiertes Layout; Filter, Suche, Fokus.
- **D · Bildkarte:** Bild hochladen, Pins und Zonen mit Kartenverknüpfung, Ebenen, Markierungsliste, „Auf Karte …“.
- **E · Leinwand und Notizen:** Whiteboard mit Stift, Formen, andockenden Pfeilen, Rahmen, Bildern, Karten-Kacheln,
  Rückgängig; Notizzettel als Raster oder Liste mit Farben, Anheften, Suche.
- **F · 5e-Bögen:** Charakterbogen mit berechneten Werten, Monster-Wertblock; nur eigene Texte.
- **G · Kartenmaler:** 2D-Raster mit 11 Geländearten, Flüsse, Wege, Pins, Regionen, Ebenen, Maßstab; lauflängenkodiert; PNG-Export. Seit N12 im Stil einer handgezeichneten Fantasy-Landkarte, Pins mit Ortsgrafiken.
- **N9 · Brücken:** wo Wege Flüsse kreuzen oder über Meer führen, automatisch berechnet (nicht gespeichert); über 3 km Wasser als Fähre; abschaltbar; in Editor, PNG und Vorschau.
- **H · Wiki und Karten-Extras:** Lesemodus `#/wiki/<Welt>`, GM-Abschnitte, Auge-Symbol, eigene Kartentypen, HTML-Export.
- **K1–K3:** Fenstertitel, leerer Beziehungsbaum, kein Speichern beim Öffnen; Zeitstrahl und Arbeitsfläche im Browser durchgetestet und Fehler behoben.
- **K4:** `React.lazy` für Werkzeuge, Graph und Wiki; Start-Chunk von 593 kB auf 426 kB.
- **K5:** README beschreibt Funktionen, Tastenkürzel, Datenablage, Start und Build.
- **J · Blöcke:** `{{dok:<id>}}`, `{{medien:…|…}}` und `:::notiz|tipp|warnung|zitat`; schreibgeschützte Vorschauen
  aller neun Werkzeuge (`DokVorschau.tsx`, reines SVG/HTML, auch im Export); „+ Block“ im Editor; beim Umbenennen
  oder Verschieben eines Dokuments werden die `{{dok:…}}`-Zeilen angepasst.
- **L1–L7:** Zeitstrahl-Beschriftungen kürzen statt überlappen; Beziehungsbaum setzt neue Knoten an eine freie Stelle;
  Panels klappen in schmalen Flächen ein (`useSchmal`); Strg+S nach Block-Dialog; Vorschauen mit Blatt-Reitern;
  Video und Ton hochladen (bis 200 MB, gestreamt, Range); Doku aufgeräumt.
- **N1:** Host per `YGGDRASIL_HOST`, Passwortschutz, Anmeldeseite (`Anmelden.tsx`), „🔒 Abmelden“, README-Abschnitt „Auf Server/NAS betreiben“.
- **N2:** Spieler, Einladungslink, Server-Filter, Spieltisch, Spieler-Dialog, README-Abschnitt „Spieler einladen“.
- **N3:** Karte für Spieler freigeben (Route `tisch`, `ZeigenKnopf`, Spieltisch-Ansicht `~karte`, Abfrage alle 3 s), Ebenen und Einträge „nur DM“.
- **L9:** Nach 401 warten Anfragen auf die Neuanmeldung und gehen dann noch einmal raus (Papierkorb lädt weiter, Speichern geht nicht verloren).
- **L8:** Sichtbarkeitsregeln stehen nur noch in `src/sichtbarkeit.mjs` (Browser und Server); Wiki, Export und Spieltisch-Vorschau schwärzen Namen verborgener Karten wie der Server.
- **N4:** Spieler sehen und pflegen ihren zugeordneten 5e-Bogen am Spieltisch (Server prüft die Zuordnung), dazu Gegenstand-Karten mit „Besitzer“ = eigener Charakter.
- **N7 · Gefechtskarte:** Hexfeld-Raster (1 Feld = 5 ft, flache Oberseite), handgezeichnete Stempel (Wände, Türen, Tische, Stühle, Kisten, Fässer, Gegner-Marker, Blut) und eigene hochgeladene Stempel; Einrasten, Drehen in 60°-Schritten, Skalieren, Messen in ft, Ebenen mit „nur DM“, Rückgängig; PNG/PNG für Spieler; am Spieltisch mit Verschieben und Messen.
- **N10 · Sicht der Spielfiguren:** Figuren (Größe, Farbe/Bild, Spieler, 5e-Bogen), Lichtquellen nach 5e (Kerze 5/10, Fackel 20/40, Laterne 30/60, Zauber „Licht“ 20/40 ft, an/aus), Grundhelligkeit, Dunkelsicht 60/120 ft; `src/sicht.ts` mit Prüffällen (`npm run pruefen:sicht`); Nebel und Erkundetes am Spieltisch; DM-Schalter „Sicht an“ und „Ansicht wie“; Türen per Doppelklick.
- **N5:** Würfelausdrücke (`1w20+5`, `2W6`, `d8`, Vorteil/Nachteil), 🎲-Würfelleiste, Klick auf Werte im 5e-Bogen würfelt, gemeinsames Wurfprotokoll mit verdeckten Würfen der Spielleitung.
- **P7 · Sitzungszentrale:** Vorlage „Sitzung“ (Nummer, Datum, Datum im Spiel, Status Geplant/Gespielt, Anwesend, Orte, Enthüllt; GM-Abschnitte Planung und Vorbereitete Szenen, Rückblick für Spieler), neue Sitzung mit nächster Nummer vorausgefüllt; 📅 Sitzungsübersicht als Zeitachse mit „Neue Sitzung“, „Als gespielt markieren“, Rückblick direkt schreiben und dem, was je Sitzung freigegeben wurde (Liste „Enthüllt“ plus Freigabetag, den der Server setzt); Rückblick-Buch am Spieltisch (Doppelseite, Blättern per Klick, ← →, Wischen, Inhaltsverzeichnis), im Wiki und Export als Seitenfolge; „Was die Gruppe weiß“ nach Sitzung mit Suche. Geplante Sitzungen gelten für Spieler als verborgen (Regel in `sichtbarkeit.mjs`).
- **P2 · Kampfverwaltung:** Kampfleiste auf der Gefechtskarte (seitlich, einklappbar): Teilnehmer per Rechtsklick oder Mehrfachauswahl, Gegner-Marker optional mit Wertblock; Initiative für alle oder nur NSC mit Bonus aus Bogen/Wertblock (sonst von Hand), Würfe im Protokoll, NSC verdeckt; Sortierung mit Gleichstands-Regel, Umstellen per Ziehen; Runde/Zug vor und zurück, aktive Figur mit Ring und auf Wunsch zentriert; TP als Wert oder ±, mit dem 5e-Bogen synchron, TP 0 = besiegt (überspringbar); verborgene Gegner; „Kampf beenden“ räumt auf. Spieler würfeln und pflegen TP der eigenen Figur. Prüffälle: `npm run pruefen:kampf`.
- **P3 · Figuren-Schnellmenü:** Rechtsklick auf Figur/Gegner-Marker: Kampf-Punkte aus P2, TP mit ± (dieselben Daten wie die Kampfleiste, Bogen wird mitgeschrieben), 15 Zustände plus Erschöpfung (Stufe 1–6) mit eigenen Symbolen an der Figur, Höhe in ft als Plakette, Haltung freundlich/neutral/feindlich als Randfarbe. Spieler ändern nur die eigene Figur, sehen bei Gegnern nur grobe TP; live über P1. Prüffälle: `npm run pruefen:marken`.
- **P4 · Lineal und Zauberflächen:** 📏 misst mit Wegpunkten (Ziehen + Leertaste/Rechtsklick, oder Klick für Klick; Klick aufs letzte Feld/Enter beendet, Esc bricht ab), zeigt ft je Abschnitt und Σ gesamt; die Messung sehen alle live, sie verschwindet danach. „Figur entlang des Wegs ziehen“: beginnt die Messung auf der eigenen (DM: jeder) Figur, läuft sie den Weg Feld für Feld ab. ✨ Zauberflächen Kegel, Kugel/Kreis, Linie (Länge × Breite), Würfel in ft mit Farbe und Name, an Figur/Gegner-Marker anheftbar (wandern mit), bleiben liegen bis „Entfernen“; getroffene Felder nach der Mittelpunkt-Regel (`src/messen.ts`, Prüffälle `npm run pruefen:flaechen`). Spieler setzen/ändern/entfernen nur eigene Flächen, der DM alle; „nur DM“-Flächen sehen Spieler nicht.
- **P9 · Musik:** 🎵-Knopf neben dem 🎲 auf Arbeitsfläche und Spieltisch. Die Spielleitung lädt Tondateien hoch (MP3/OGG/WAV/M4A, bis 100 MB, landen gleich in der gewählten Liste), legt Wiedergabelisten an, ordnet Titel, spielt für alle ab (Pause, Weiter, Zurück, Stopp, Springen), wählt Wiederholen (einmal/Liste/Titel), Zufall, Überblenden (2–12 s) und eine Lautstärke für alle. Spieler hören live mit und steigen beim Laden an der laufenden Stelle ein; sperrt der Browser den Ton, erscheint „🔈 Ton an“ (jeder Klick auf der Seite schaltet frei). Eigene Lautstärke und Stumm je Browser (`localStorage`).
- **P13 · Standard-Gegenstände:** Bibliothek aus dem SRD 5.2.1 (CC BY 4.0, Quellenangabe in README, Wiki-Fuß und Export): 38 Waffen, 13 Rüstungen/Schilde, 84 Abenteuerausrüstung (mit Munition und Foki), 37 Werkzeuge, 12 Reittiere/Zubehör, 12 Fahrzeuge, 7 Ausrüstungspakete, 258 magische Gegenstände (461). Spieler nehmen Gegenstände über „🧙 Mein Bogen“, die Spielleitung über 📚 in der Kopfleiste oder im 5e-Bogen; gleiche Gegenstände beim gleichen Besitzer erhöhen die Anzahl. Prüfung der Daten: `npm run pruefen:bibliothek`.
- **P8 · Bestiarium und Zauber:** Die Bibliothek hat die Reiter „🐉 Monster“ (nur Spielleitung) und „✨ Zauber“: 331 Kreaturen (davon 96 Tiere) und 339 Zauber aus dem SRD 5.2.1 in eigener deutscher Übersetzung, englischer Name als Alias. Suche ohne Akzente auf Deutsch und Englisch; Filter HG, Kreaturtyp, Größe bzw. Grad, Schule, Klasse; Vorschau als Wertblock bzw. Zauberkarte. Auf der Gefechtskarte links „🐉 Bestiarium“: Kreatur ziehen oder anklicken setzt einen Gegner-Marker passender Größe mit Wertblock (ein verborgener Wertblock je Kreatur im Ordner „Bestiarium“, wird wiederverwendet); Initiative und TP gehen in die Kampfleiste. „Als Karte kopieren (Homebrew)“ legt eine verborgene Karte (Spezies › Monster mit eingebettetem Wertblock bzw. Überlieferung › Zauber) zum freien Bearbeiten an. „📚 Zauber aus der Bibliothek“ im 5e-Bogen (auch am Spieltisch) übernimmt einen Zauber in den Bogen. Der Wertblock hat jetzt ein Feld Initiative (leer = GE-Mod.).

- **P11 · Versionsverlauf und Spoiler:** Vor jedem Speichern einer Karte oder eines Werkzeug-Dokuments wird die vorige Fassung in `.versionen/` abgelegt (Speicherungen innerhalb von 5 Minuten zählen als eine, höchstens 50 je Eintrag); Papierkorb behält, Umbenennen/Verschieben nimmt mit, endgültiges Löschen räumt weg. 🕘 an der Karte bzw. „Verlauf …“ im Kontextmenü: Liste, zeilenweiser Vergleich zweier Fassungen, „Diese Fassung wiederherstellen“. Block `:::spoiler Titel` … `:::` (Editor: „🫣 Spoiler“): bei Spielern, im Wiki und im Export unscharf, Klick deckt nur im eigenen Browser auf; die Spielleitung sieht ihn offen mit Kennzeichnung. Prüffälle: `npm run pruefen:versionen`.
- **P14 · Ton teilen:** Im 🎵-Feld der Spielleitung „🎵 Ton teilen“: Browser-Tab wählen (Spotify, YouTube …) und „Tab-Audio teilen“ anhaken; nur der Ton geht per WebRTC direkt an jeden verbundenen Spieler, das Bild wird sofort verworfen. „🔔 Probeton“ prüft den Weg ohne fremden Tab. Die Spielleitung sieht, wer zuhört (verbindet/hört zu/getrennt), und beendet mit „Freigabe beenden“ (oder in der Browser-Leiste). Spieler hören mit der eigenen Lautstärke/Stumm des Musikfelds, sehen einen Empfangspegel und „🔈 Ton an“ bei Autoplay-Sperre; Nachzügler und Abbrüche verbinden sich selbst neu. Eine laufende Wiedergabeliste wird beim Teilen pausiert. Grenzen und Hinweis zu den Nutzungsbedingungen stehen im Feld. Prüffälle: `npm run pruefen:ton`.
- **P10 · Zufallstabellen:** Werkzeug „📜 Zufallstabelle“ mit Gewichten oder festen Bereichen (z. B. W100 01–05, Umschalten ohne Änderung der Verteilung), Würfelformel (W6, 2W6, W100 …) oder automatisch aus den Gewichten; Hinweise bei Lücken und Überschneidungen. Einträge verlinken Karten (`[[…]]`), würfeln über `[[Tabelle]]` oder „weiter auf“ auf anderen Tabellen weiter und rechnen Würfelausdrücke im Text aus („2W6 Goldstücke“); Schleifenschutz über Tiefe 6 und höchstens 60 Unterwürfe. Würfeln ×1–20, „ohne Wiederholung“, verdeckt (nur Spielleitung); Ergebnis mit Wurfweg im Werkzeug, im Wurfprotokoll und im Block `{{dok:…}}` (🎲-Knopf, im Export ausgeblendet). Import aus eingefügtem Text, fünf eigene Beispiele (Tavernennamen, Wetter, Zufallsbegegnung Wald, Kleine Beute, Schmuckstücke; verwiesene Beispiele werden mit angelegt). Spieler würfeln in freigegebenen Karten offen mit. Prüffälle: `npm run pruefen:zufall`.
- **P6 · Wurfkarten:** 🎲 an jedem Angriff und jedem Bibliotheks-Zauber im 5e-Bogen (auch am Spieltisch) und an Wertblock-Aktionen mit Angriff oder Rettungswurf. Der Dialog fragt Zaubergrad (Hochstufen aus den P8-Daten, Zaubertricks nach Stufe), Vorteil/Nachteil, Ziele (Teilnehmer der Kampfleiste bzw. Figuren und Gegner der Karte; die auf der Gefechtskarte gewählte Figur ist vorausgewählt) und – nur Spielleitung – verdeckt. Die Karte im Wurfprotokoll zeigt Angriff (natürliche 20 = kritisch, doppelte Schadenswürfel) bzw. SG mit Attribut, Schaden je Art oder Heilung, je Ziel Treffer/verfehlt gegen die RK, einen Knopf „Rettungswurf“ (Gegner würfelt die Spielleitung mit dem Bonus aus dem Wertblock, eigene Figuren die Spieler), geschafft/misslungen und den passenden Modus (halb, wo der Zauber es sagt). „💥 Schaden anwenden“ (voll/halb/doppelt/kein) bzw. „💚 Heilung anwenden“ rechnet Resistenz, Anfälligkeit und Immunität aus dem Wertblock ein, trifft zuerst temporäre TP, ändert Bogen und Kampfleiste live für alle, nennt bei Konzentration den SG und lässt sich zurücknehmen. Schaden auf Gegner wenden Spieler nur an, wenn die Spielleitung es in der Würfelleiste erlaubt. Prüffälle: `npm run pruefen:wurfkarten`.
- **P15 · Zielen:** Ist eine Gefechtskarte offen (Spielleitung: in der Arbeitsfläche; Spieler: die gezeigte Karte mit eigener Figur, der Spieltisch springt dorthin), startet 🎲 an Zauber oder Angriff den Zielmodus statt des Dialogs. Links oben erscheint ein Feld mit Wirker, Zaubergrad, Filter, gewählten Zielen, Vorteil/Nachteil, „Fläche danach liegen lassen“ und (Spielleitung) verdeckt; Enter würfelt, Esc bricht ab. Flächenzauber zeigen die P4-Fläche in der Größe aus den Zauberdaten: Kegel und Linie hängen am Wirker und drehen mit der Maus (30°-Schritte, Alt frei), Kugel/Würfel/Zylinder folgen dem Zeiger und lassen sich nur innerhalb der Reichweite festklicken, Ausstrahlungen liegen um den Wirker. Getroffene Figuren werden live markiert und als Ziele übernommen, Klick wählt ab oder wieder zu. Einzelziele: wählbar ist nur, wer in Reichweite liegt (Berührung/Nahkampf angrenzend, Langwaffe 10 ft, Fernkampf bis zur langen Reichweite mit Nachteil-Vorschlag), der Rest ist ausgegraut; Darüberfahren zeigt Abstand in ft, Haltung und Grund. Die Haltung aus P3 färbt die Ringe; Heilzauber filtern auf Verbündete. Zielanzahl aus den Daten und dem Grad (Magisches Geschoss 3, je Grad darüber eins mehr; Rechtsklick nimmt eins zurück), jedes Geschoss bzw. jeder Strahl wird als eigene Wurfkarte gewürfelt. Selbst-Zauber würfeln sofort ohne Zielwahl. Ohne offene Gefechtskarte bleibt der P6-Dialog. Prüffälle: `npm run pruefen:zielen`.
- **P16 · Gruppenkasse:** Werkzeug „💰 Gruppenkasse“ (eine je Welt genügt, weitere möglich, oben wählbar) und 💰-Knopf neben 🎵/🎲 – bei der Spielleitung und am Spieltisch, dort als Feld mit Reitern Kasse · Inventar · Verlauf. Kasse mit KP/SP/EP/GM/PM und Gesamtwert, Einnahme/Ausgabe mit „wofür“ (fehlt eine Sorte, wird gewechselt), Umrechnen zu 5e-Kursen und „alles in Gold“, Gold oder alle Münzen gleichmäßig auf angehakte Figuren (Rest bleibt in der Kasse), Ein- und Auszahlen zwischen Bogen und Kasse. Inventar mit Menge, Gewicht, Wert, Träger, Lagerort, Notiz und Summen; „🤝“ gibt an eine Figur (Gegenstand-Karte mit Besitzer, Bibliothek wie P13 mit Hochzählen), „↩ Gruppe“ nimmt zurück. „Beute in die Gruppe legen“ (Inventar und Kampfleiste, auch gleich nach „Kampf beenden“): mehrere Bibliotheks-Gegenstände, freie Gegenstände und Münzen in einem Schritt. Spieler: nur ansehen / buchen / alles (Einstellung der Spielleitung, Server prüft); Verlauf mit Namen; live für alle; Block `{{dok:…}}` mit Vorschau. Prüffälle: `npm run pruefen:gruppe`.
- **P18 · Übers Internet spielen:** Assistent „🌐 Internet“ (Kopfzeile, auch im Spieler-Dialog) mit Weg Cloudflare-Tunnel (nur Link nötig, öffentlich) oder Tailscale (App bei jedem Spieler, nicht öffentlich): erkennt die Programme nur (Installationsseite verlinkt), setzt das Pflicht-Passwort, startet/stoppt den Schnellen Tunnel und liest die https-Adresse, zeigt Tailnet-Name/IP und den Befehl für `tailscale serve`, testet die Erreichbarkeit, legt die Einladungsadresse für die Links fest. Schutz: Einladungslinks mit Ablauf und Sperre, Bremse gegen Raten (auch hinter dem Tunnel je Besucher), sichere Cookies, Origin-/Host-Prüfung, Weiterleitungs-Köpfe nur vom eigenen Rechner, Größenlimits, Vite im Dev-Modus ohne Projektdateien. Anmeldungen überstehen Neustarts, „Alle Geräte abmelden“. Eigener STUN/TURN-Server für Ton teilen mit Hinweis bei gescheiterter Verbindung; Bandbreiten-Hinweise mit Liste großer Bilder. Prüffälle: `npm run pruefen:zugang`.
- **P17 · Questboard:** Werkzeug „📌 Questboard“: Anschlagbrett aus Kork mit Zetteln in vier Spalten (Gerücht · Angenommen · Erledigt · Gescheitert). Quest = Karte Ereignis › Quest (Vorlage mit Auftraggeber, Ort, Belohnung, Status, Priorität, Angenommen/Erledigt in; Wahrheit und Enden als GM-Abschnitte), neu angelegt verborgen. Die Spielleitung zieht Zettel zwischen den Spalten (die laufende Sitzung wird eingetragen), filtert nach Ort, Auftraggeber, Sitzung, sucht und sortiert (Priorität, Titel, Fortschritt, Sterne); im Detail und in der Kartenansicht hakt sie Ziele ab, legt Ziele und Spuren (mit Kartenverweisen) an und gibt jedes einzeln oder alle frei. Spieler sehen am Spieltisch („📌 Quests“) nur Freigegebenes, setzen eine eigene Notiz und einen Stern (die Spielleitung sieht beides). Live für alle; als Block `{{dok:…}}` in Karten, im Wiki und Export; „Was die Gruppe weiß“ listet die Aufträge mit Fortschritt. Prüffälle: `npm run pruefen:quests`.
- **P20 · Qualität und Oberfläche:** Durchgang durch alle Ansichten (Fundliste in `docs/QUALITAET.md`). Gemeinsame Gestaltungswerte in `styles/gestaltung.css`, Kontrast hell/dunkel nach WCAG AA, sichtbarer Tastaturfokus, Esc/Tab in allen Dialogen (`useDialog`), Tooltips an Symbolknöpfen, eindeutige Symbole (Notizen 🗒️, Questboard 🧭, Spieler 👥), Fehler als Meldung statt still. Wurfprotokoll übersteht Neustarts; Quest-Editor überschreibt keine abgehakten Ziele mehr; `[[…]]` in Code wird nicht verlinkt; Rückgängig fasst Umbenennen zusammen. Startbündel 485 → 432 kB durch Nachladen; `npm run pruefen` bündelt alle Prüfskripte.
- **P22 · Mauern frei setzen:** Werkzeug 🧱 (Taste W) auf der Gefechtskarte: Punkte setzen rastet an Hexecken, Feldmitten und Kantenmitten ein (Umschalt = frei), Doppelklick/Enter/Rechtsklick beendet, Esc bricht ab; Formen Linienzug, Raum (Rechteck) und Turm (Kreis mit wählbarer Eckenzahl). Ausgewählte Linienzüge: Punkte ziehen, Doppelklick fügt einen Punkt ein, Rechtsklick auf einen Punkt löscht ihn; Segment teilen, löschen oder als Tür/Fenster abtrennen; Art, Ring, „nur DM“. Arten: Mauer (sperrt alles), Tür (offen/zu/verschlossen), Fenster (Sicht ja, Bewegung nein), unsichtbare Wand (nur Bewegung), niedrige Mauer (nichts, nur Zeichen). Doppelklick der Spielleitung bzw. Klick eines Spielers mit Figur daneben öffnet/schließt Türen. Figur ziehen und Lineal („entlang ziehen“) laufen um Mauern herum (Spielleitung: Alt = frei), Ziele hinter Mauern sind gesperrt, Zauberflächen werden auf Wunsch abgeschirmt („Mauern schirmen Zauberflächen ab“). Alte Wand-/Türstempel gelten weiter; „Stempel umwandeln“ macht Linienzüge daraus (rückgängig machbar).
- **P21 · Kartengrafik:** „Grafik“ (Ebenen-Feld im Kartenmaler, Karte-Feld der Gefechtskarte, ✨ in der 3D-Leiste) wählt je Gerät niedrig · mittel (Standard) · hoch; „niedrig“ zeichnet wie vorher. Kartenmaler: Gelände mit feinen Texturen und weichen Übergängen, Meer dunkler mit der Tiefe, Wellenzeichen und Brandung an den Küsten, Licht und Schatten aus dem Höhenfeld (Licht von Nordwesten), Schatten unter Wald- und Gebirgssymbolen, Ortsnamen in Buchschrift mit hellem Lichthof; „Pergamentgrund“ in den Ebenen schaltet Papierkörnung und -rand ab. Gefechtskarte: 🎨 „Boden malen“ (Taste B) – Stein, Kopfsteinpflaster, Holz, Erde, Gras, Höhle, Sand, Wasser oder Radierer, Pinsel 1, 7 oder 19 Felder, „alles löschen“; der Grundboden (Karte-Feld) zeigt dieselben Muster, die Raster-Deckkraft ist einstellbar. Mauern haben Steinmuster, Tiefe und Schatten, Türen ein Holzblatt mit Angeln (offen: aufgeschwenkt mit Bogen, verschlossen: dunkler mit Schloss), Fenster Glas mit Sprossen; Figuren und Gegner werfen weiche Schatten. Alles erscheint auch im PNG, in der Vorschau und am Spieltisch unter dem Nebel. 3D: Regler für Tageszeit (Sonnenstand, Farbe, Schatten; nachts Mondlicht) und Dunst, Wasser mit wandernden Wellen und Glanz, Bäume in Wäldern/Dschungel/Nadelwald und Felsen im Gebirge als einfache Modelle, weichere Kamera mit Zoom zum Mauszeiger, ⤢ fliegt zurück.
- **P12 · Dächer und Stockwerke:** Oben links neben der Werkzeugleiste wählt die Ebenenwahl das Stockwerk (Bild↑/Bild↓); 🏢 öffnet „Stockwerke“: Name und Höhe in ft je Ebene, Boden je Ebene (oder durchsichtig ∅), „Ebene darüber“/„Keller“, Ebene löschen (mit allem darauf), „Untere Ebene durchscheinen“ aus · nur Spielleitung · alle, Listen der Treppen (Art, Gegenende, 🔒 nur DM) und Dächer. Werkzeug Treppe: erster Klick setzt das untere Ende, die Ansicht springt zur Zielebene, zweiter Klick setzt das obere (Esc bricht ab); Arten Treppe, Leiter, Falltür. Werkzeug Dach: Pinsel 1 oder 7 Felder, Alt/⌫ radiert, Klick auf ein anderes Dach wählt es; Ziegel, Schiefer, Stroh, Holz. Auf einem Treppenfeld bietet das Schnellmenü „Hoch: …“/„Runter: …“, die Spielleitung zusätzlich „Auf „…“ stellen“. Spieler sehen Dächer von außen geschlossen (auch über dem Nebel, sobald ein Feld daneben gesehen ist); steht eine eigene Figur darunter, verschwindet das Dach. Die Spielleitung sieht Dächer halb durchsichtig. Reichweite und Abstand über Ebenen: Ebenenhöhe + Flughöhe (P3), gezählt wird der größere Wert aus waagerecht und senkrecht.
- **P19 · Mobilansicht:** Am Spieltisch unter 800 px Breite (Handy hoch und quer, Tablet hoch) eine eigene Anordnung: kompakte Kopfzeile, unten Reiter 🗺️ Karte · 🧙 Bogen · 🎲 Würfeln · 📜 Protokoll (Zahl neuer Würfe) · ☰ Mehr (Start, Mein Charakter, 🎵 Musik, 💰 Gruppe, 📌 Quests, 📖 Rückblicke, 🧠 Was wir wissen, Suche mit allen Einträgen, Abmelden). Würfeln, Protokoll, Musik, Gruppe und Mehr öffnen als Blatt über den Reitern (statt der schwebenden Knöpfe); Würfe aus dem Bogen erscheinen als kurze Meldung über den Reitern. Bogen einspaltig, Würfeln mit großen Knöpfen, Tippflächen ≥ 44 px, Eingaben 16 px (kein Zoom beim Fokus), sichere Ränder (Notch, Home-Leiste), kein waagerechtes Scrollen; Dialoge und das Figuren-Schnellmenü als Vollbild- bzw. Blatt von unten. Gefechtskarte mit dem Finger: ein Finger zieht die eigene Figur bzw. verschiebt die Karte (Werkzeuge wie mit der Maus), zwei Finger zoomen und verschieben, langer Druck öffnet auf einer Figur das Schnellmenü (Treppe, Zustände …) und setzt auf freiem Feld einen Ping, Doppeltipp zoomt auf die Stelle (Spielleitung: Tür öffnen/schließen); Lineal und Zielmodus per Tippen. Questboard mit dem Finger: Status unter jedem Zettel wählen. Tablet der Spielleitung: Zoomleiste und Feld-Info nicht mehr unter 💰🎵🎲, Palette ohne Querlauf.
- **P5 · Zeigen und Herholen:** Langer Klick (0,5 s ohne Bewegung) oder Alt+Klick im Hand-/Auswahlwerkzeug von Gefechtskarte, Kartenmaler und Bildkarte setzt einen Ping: pulsierender Ring in der Farbe des Absenders mit Namen, bei allen mit derselben Karte, nach 5 s weg, nicht gespeichert. Liegt er außerhalb des eigenen Ausschnitts, zeigt ein Pfeil am Rand die Richtung; Klick darauf springt hin. Die Spielleitung holt mit „📣 Alle hierher“ (Kopfzeile, Mitte des Ausschnitts) oder Umschalt+langem Klick (diese Stelle) alle Spieleransichten auf Stelle und Zoomstufe – auch von anderen Seiten des Spieltischs auf die gezeigte bzw. eine freigegebene verschachtelte Karte. Spieler pingen nur auf Karten, die sie sehen dürfen; Pings im Nebel (N10) erscheinen als Ring, ohne etwas darunter zu enthüllen. Prüffälle: `npm run pruefen:zeigen`.
- **P25 · Betrieb auf dem NAS:** Docker-Image (Node 26, ohne Root, nur Loopback-Port), Compose-Datei mit optionalem festem Cloudflare-Tunnel, einstellbare vertrauenswürdige Proxys, Healthcheck, sauberes Beenden, Schreiben ohne halbe Dateien, verständliche Fehler bei fehlenden Rechten, Protokoll ohne Geheimnisse; Anleitung `docs/NAS.md`.
- **P24 · Verborgenes auf dem Server filtern:** gemeinsame Sichtberechnung für Server und Browser, Karte und Live-Ereignisse je Spieler gefiltert, Erkundetes und alle Würfe auf dem Server, neutrale Fehlermeldungen; „PNG für Spieler“ nutzt denselben Filter. Prüffälle: `npm run pruefen:serverfilter`.
- **P23 · Benutzerkonten und Besitz an Welten:** freiwillig einschaltbar; Anmeldung mit Name und Passwort, Kontoseite 👤, Verwaltung für Admins, ⚙️ je Welt (umbenennen, Mitspielleitung, übergeben), Weltauswahl nach „Meine Welten“ und „Mit mir geteilt“, Einladungs- und Passwort-Links, Umstellung alter Datenordner, `npm run konten`. Prüffälle: `npm run pruefen:konten`.
- **P26 · Automatische Sicherung:** jede Nacht (Uhrzeit wählbar, verpasste Termine werden nachgeholt) alle Welten samt Medien, Konten und Zugang in bis zu zwei Ziele; Unverändertes belegt nur einmal Platz; Aufbewahrung 7 Tage, 4 Wochen, 6 Monate; jeder Stand wird mit Prüfsummen nachgelesen; Warnknopf bei Fehlschlag, alter Sicherung oder wenig Platz. Zurückholen je Welt als Kopie oder als Ersatz, der ganze Ordner mit `npm run sicherung -- alles`. Prüffälle: `npm run pruefen:sicherung`.
- **P27 · Grenzen und Verwaltung:** Grenzen je Konto mit Verbrauchsbalken unter 👤; ⚙️ der Welt → „Speicher“ zeigt, was wie viel belegt, und räumt unbenutzte Bilder, Papierkorb und frühere Fassungen auf; „Welt löschen“ mit Download, eingetipptem Namen und 30 Tagen zum Zurückholen. Verwaltung mit den Bereichen Konten (Suche, Verbrauch, letzte Anmeldung, Grenzen, Sperren), Einladungen, Grenzen (Standard, Reserve des Datenträgers), Welten, Sicherung, Protokoll. Dazu Anfragebremse, Grenze für Live-Verbindungen und ein Schutz gegen das Aussperren. Prüffälle: `npm run pruefen:grenzen`.
- **P29 · Rechtliches und Melden:** Admins füllen Impressum, Datenschutz und Nutzungsregeln in der Verwaltung aus (Gliederung mit Fragen, Vorschau, Fassung, sachliche Liste der gespeicherten Daten); bis dahin bleibt die Registrierung zu. Zustimmung mit Fassung und Zeitpunkt, bei neuer Fassung eine Leiste außerhalb des Spieltischs. „Inhalt melden“ für alle, auch Besucher, mit Eingangsnummer und freiwilligem Kontakt. Bereich „Meldungen“ mit Status, Entscheidung, Notiz und protokollierter Einsicht. Welt sperren mit Begründung, Stellungnahme und Download; Konto sperren wahlweise mit Welten. Beim Löschen steht, wie lange Daten in Sicherungen bleiben; eine Löschliste verhindert, dass Gelöschtes zurückkehrt.
- **P28 · Sicherheitsprüfung:** alle Rollen und Routen, Sperren, gespeicherter Schadcode, Kopfzeilen, Überlast; Funde behoben, Rest und Checkliste in `SICHERHEIT.md`, Prüffälle `npm run pruefen:sicherheit`.
- **P30 · Schreiben und Finden:** `Strg+K` (Mac: Cmd+K, Knopf 🔎; am Handy unter „Mehr“) öffnet Karten und Werkzeuge, führt Befehle aus und durchsucht alle Texte ohne Rücksicht auf Akzente, Umlaute und Groß-/Kleinschreibung. Im Karteneditor öffnet `/` am Zeilenanfang oder nach einem Leerzeichen die Blöcke, `@` schlägt Karten nach Titel und anderem Namen vor. Markierter Text wird über „📇 Markierten Text als Karte anlegen“ zur neuen Karte und durch einen Link ersetzt; aus GM-Abschnitten bleibt sie verborgen. „▦ Tabelle“ zeigt die Karten eines Typs mit wählbaren Spalten, Sortieren und Filtern; ausgewählte Karten lassen sich nach einer Vorschau gemeinsam ändern. Prüffälle `npm run pruefen:schreiben`.
- **P31 · Karten-Feinheiten:** Pins bündeln (2D/3D), Reisezeit, Gefechtskarte als Ziel verschachtelter Karten samt Rückweg, Geräuschquellen mit Reichweite; Prüffälle `npm run pruefen:kartenfein`.
- **P32 · Flüsse und Wege:** liegen im Gelände statt darauf. Flüsse schlängeln sich leicht, werden zur Mündung hin breiter, haben Ufer und Strömung, laufen in Meer und Seen aus und nehmen Zuflüsse auf; die Richtung wird erkannt. Wege haben Belag und Rand je nach Gelände, breite werden zur gepflasterten Straße; Kreuzungen und Abzweige gehen ineinander über. In 3D mit Tälern und Brücken. Bestehende Karten brauchen keine Änderung; Prüffälle `npm run pruefen:linien`.
- **P33 · Obsidian sichtbar:** „⇄ Import/Export“ (Kopfzeile, Startseite, ⚙️ Welt, `Strg+K`, „Neue Welt“) bündelt vier Wege mit je einem Satz: aus Obsidian übernehmen, für Obsidian herunterladen (alles oder nur für Spieler Sichtbares), Wiki-Seiten, ganze Welt als ZIP. Import aus Ordner oder ZIP mit Vorschau, neuer oder vorhandener Welt, behalten oder ersetzen, Fortschritt, Abbrechen ohne Rest, Bericht. Prüffälle: `npm run pruefen:obsidian`.
- **P34 · Einführung:** Die Startseite bietet neuen Spielleitungen einmal eine Führung an (Welt, Karten, Suche, Werkzeuge, Spieler, Sichtbarkeit, Import/Export, Hilfe) und zeigt „Erste Schritte“, die sich nach dem Inhalt der Welt abhaken. Spieler bekommen am Spieltisch eine Zeile „Neu am Spieltisch?“ mit bis zu 5 Schritten; das Spiel läuft dabei weiter. Beides steht unter „?“ und in der Befehlspalette, dort auch die Tasten der offenen Ansicht. Mit Benutzerkonto gibt es eine Beispielwelt.
- **P35 · Spieler immer auf der Karte:** Figuren der Spieler auf jeder Gefechtskarte, Startbereich, „Abwesend“; die Gruppe als ein Marker auf Kartenmaler- und Bildkarten. Dabei geschlossen: Einträge mit „nur DM“ gingen an Spieler, wenn einer Karte die Ebenenliste fehlte. Prüffälle `npm run pruefen:spielerfiguren`.

## 8. Bekannte Einschränkungen

- Schreiben und Finden (P30): Wer eine Karte im Editor offen hat, überschreibt beim Speichern weiterhin die ganze Karte, auch eine gemeinsame Änderung aus der Tabelle (die Fassung bleibt im Verlauf). Strg+Z holt nach „als Karte anlegen“ nur den Text zurück, die neue Karte bleibt. Gemeinsames Ändern hat kein gemeinsames Rückgängig, jede Karte wird über ihren Verlauf zurückgeholt.
- Sicherung (P26): nicht an einem echten Netzlaufwerk, unter Linux oder in Docker geprüft. Sicherungen sind nicht verschlüsselt und Warnungen erscheinen nur in der App. Ist beim Ersetzen ein Browser noch in der Welt offen, kann er alte Fassungen darüber speichern. Gelöschtes bleibt bis zum Ablauf der Stände erhalten.
- Grenzen (P27): Verbrauch zählt in ganzen 4-kB-Blöcken und liegt über der reinen Dateigröße. Kleine Verwaltungsdateien (Spieler, Tisch, Notizen) dürfen immer geschrieben werden, Änderungen an Vorhandenem bis 5 % (höchstens 5 MB) über die Grenze. Von Hand in den Datenordner Kopiertes zählt erst nach der nächsten Messung (etwa 10 Minuten). Wiki-Exporte zählen nicht und verschwinden mit Konten nach einem Tag. Wer hinter derselben Adresse wie ein Angreifer sitzt und das Gerät noch nie benutzt hat, wartet bis zu 15 Minuten. Zähler der Bremse stehen im Arbeitsspeicher und beginnen nach einem Neustart neu.
- Rechtliches (P29): Meldungen erscheinen nur in der App, nicht per Mail. Eine Weltsperre hält niemanden davon ab, dieselben Dateien von Hand in eine neue Welt zu laden. Laufende Uploads bricht sie nicht ab. Ein gesperrtes Konto sieht den Grund nicht, weil es sich nicht anmelden kann. Nach dem Zurückholen einer alten Sicherung gelten alte Anmeldungen, Einladungen, Meldungen und Rechtstexte wieder. Weltordner dürfen nicht `impressum`, `datenschutz`, `regeln` oder `melden` heißen (neue Welten bekommen ohnehin eine Kennung).
- Betrieb auf dem NAS (P25): Bau des Images, `compose.yaml`, NAS-Oberflächen und fester Tunnel sind nicht am echten Gerät geprüft (kein Docker auf dem Entwicklungsrechner).
- Benutzerkonten (P23): Ein Browser hat nur eine Anmeldung – öffnet eine Spielleitung einen Spieler-Einladungslink, ist sie danach dieser Spieler. Wird ein Konto ohne seine Welten gesperrt, spielen Spieler und Mitspielleitungen dort weiter. Zurück zum gemeinsamen Passwort geht es nur von Hand.
- Gruppenkasse (P16): Mitglieder sind 5e-Bögen (ohne Bogen keine Münzen und kein „Geben“); das Freitext-Inventar im Bogen kennt die Gruppenkasse nicht; „zurück in die Gruppe“ einer Bibliothekskarte nimmt Name, Gewicht und Wert aus der Bibliothek; die Verknüpfung Zeile ↔ Karte hängt an der Karten-ID (Umbenennen der Karte löst sie, die Zeile bleibt).
- `[[Links]]` auf verborgene Karten bleiben im Text für Spieler als Name stehen (wie im Wiki).
- „Was die Gruppe weiß“ ordnet Karten nur über „Enthüllt“ oder den Freigabetag zu; Karten, die vor P7 freigegeben oder gleich sichtbar angelegt wurden, stehen unter „Schon vorher bekannt“.
- Der Einladungslink lässt sich nur über HTTPS oder auf localhost in die Zwischenablage kopieren.
- Übers Internet (P18): Der Schnelle Tunnel hat eine wechselnde Adresse (Links nach jedem Start neu verschicken); benannte Tunnel und `tailscale serve` richtet der Assistent nicht ein; der Verbindungstest läuft vom eigenen Rechner aus. Echte Tunnel wurden beim Bau nicht geöffnet (Test mit Ersatzprogramm).
- Zufallstabellen (P10): Verweise auf verborgene Tabellen würfeln bei Spielern nicht weiter (der Name bleibt im Text stehen); im Wiki der Spielleitung und im Export würfelt der Block nicht (keine Würfelleiste).
- Spoiler (P11) sind keine Geheimhaltung: Der Inhalt geht an Spieler raus und lässt sich aufdecken (Geheimes in GM-Abschnitte). Versionsverlauf: Speicherungen innerhalb von 5 Minuten ergeben eine Version (Zwischenstände dieser Spanne fehlen); legt man nach dem Löschen eine gleichnamige Karte an, erbt sie den Verlauf der gelöschten.
- Wurfkarten (P6): Der Server liest den gespeicherten Bogen (ein gerade angelegter Angriff braucht erst das Autospeichern); Zauber ohne Bibliotheks-Eintrag haben keinen Würfelknopf; ohne Gefechtskarte ergeben mehrere Strahlen/Geschosse einen gemeinsamen Schadenswurf; Abwehr (Resistenz usw.) nur aus Wertblöcken.
- Zielen (P15): Der Server prüft Reichweite/Fläche nur bei Spielern mit eigener Figur auf der Karte (Spielleitung frei); Bogen-Angriffe ohne Reichweitenangabe gelten als Nahkampf 5 ft (Fernwaffen aus der Waffenliste bzw. am Namen erkannt); große Figuren nach einer Näherung über den Körperradius; Verbündete/Gegner nur als Vorschlag (Filter abschaltbar); Zauber ohne Würfe (z. B. Segnen) ergeben „nichts zu würfeln“.
- Mauern (P22): Mauern „nur DM“ wirken für Spieler nicht (weder Sicht noch Bewegung); große Figuren laufen und schauen aus ihrem Mittelfeld; abgelehnte Türklicks am Spieltisch erscheinen nur als kurzer Hinweis auf der Karte; Zauberflächen ignorieren Mauern, bis die Einstellung an ist; auf Grafikstufe „niedrig“ bleiben Mauern einfache Striche.
- Kartengrafik (P21): Die Wiki-/Export-Vorschau des Kartenmalers (SVG) hat weder Texturen noch Relief; die Grafikstufe gilt je Gerät, nicht je Welt; 3D malt ab Stufe mittel laufend (≤ 30 Bilder/s fürs Wasser, nicht im verdeckten Tab); Bodenkacheln sind ganze Hexfelder (weicher Saum, keine freien Formen); die Texturen sind im Code erzeugt (keine Bilddateien), sehen also gezeichnet, nicht fotografisch aus.
- Stockwerke (P12): Durch Fenster oder Löcher sieht man nicht auf andere Ebenen (Durchscheinen zeigt die untere Ebene nur blass und ohne Figuren); Ziele auf anderen Ebenen sind nicht wählbar; ein Dach öffnet sich nur, wenn eine eigene Figur darunter steht (nicht beim Hineinsehen durch die Tür); Wiki-Vorschau und PNG zeigen die unterste bzw. die gerade gewählte Ebene.
- Die Hilfsmodule der Werkzeuge bleiben im Start-Chunk, weil die Kartenansicht sie braucht.
- Bearbeiten Spieler und Spielleitung denselben Bogen gleichzeitig, gewinnt der zuletzt gespeicherte Stand.
- Es lässt sich nur eine Karte gleichzeitig zeigen. Steht der Live-Abgleich nicht (Proxy puffert Ereignisse, Verbindung weg), erscheinen Änderungen erst über die 3-s-Abfrage.
- Serverfilter (P24): Hintergrundbilder (Bildkarte, Kartenmaler) gehen als ganze Datei an Spieler; Türzustände im Grauen sind aktuell, nicht der gemerkte Stand; Erkundetes teilt sich die Gruppe; wer keine eigene Figur hat, sieht, was die Gruppe sieht; ein abgelehnter Zug ins Dunkle verrät, dass dort etwas im Weg ist; Mitspielerfiguren stehen auch außer Sicht mit Namen in der Kampfleiste; Namen in offenen Würfen der Spielleitung ohne Marker auf der Karte gehen an alle (🔒 verdeckt würfeln).
- Wiki und statischer Export zeigen Karten als SVG-Vorschau, nicht in der Darstellung des Editors. „🖼️ PNG“ in Kartenmaler und Gefechtskarte enthält auch „nur DM“-Inhalte; „PNG für Spieler“ lässt sie weg.
- Ton teilen (P14): Tab-Ton nur in Chrome/Edge (Firefox eingeschränkt, Safari nicht); Freigabe je Sitzung neu bestätigen; ohne STUN/TURN nur im eigenen Netz; kurze Verzögerung; kein Teilen über HTTP auf einer Netzadresse (`getDisplayMedia` braucht HTTPS oder localhost – die Spielleitung öffnet Yggdrasil am Server-Rechner über localhost). Lädt die Spielleitung neu, endet die Freigabe nach 15 s.
- Geräuschquellen (P31): Mauern und Dächer dämpfen nicht; in der Tondatei gespeicherte Angaben (ID3) bleiben lesbar; Schleifen laufen nicht im Gleichtakt; die Spielervorschau der Spielleitung bleibt stumm. Eine über einen Pin geöffnete Gefechtskarte können Spieler nur ansehen.
- Spielerfiguren (P35): Ist die Karte ganz voll, stehen neue Figuren notfalls auf anderen. Spieler sehen den Gruppenmarker nur auf der gezeigten Karte, nicht in eingebetteten Vorschauen oder im Wiki. Touch nur im Browser nachgestellt.
- Obsidian (P33): Zeichnungen (Excalidraw, Canvas), PDF und SVG werden nicht übernommen; Werkzeuge gibt es im Vault nur als Textfassung, Musik, Spieler, Würfe, Vorlagen und frühere Fassungen gar nicht. In einem Vault gelöschte Notizen löschen beim Import keine Karten.
- Musik (P9): Weitergeschaltet wird am Titelende vom Browser der Spielleitung. Ist kein Tab der Spielleitung offen, endet die Musik nach dem laufenden Titel (Wiederholen „Titel“ läuft weiter). Mehrere offene Tabs der Spielleitung spielen jeweils mit. Geräuschquellen auf der Gefechtskarte (leiser mit Abstand) gibt es noch nicht.
- Mobil (P19): nur mit Viewport- und Touch-Emulation im Browser getestet, nicht auf echten Geräten (iOS-Safari, Android-Chrome); die Arbeitsfläche der Spielleitung ist auf dem Handy nicht eigens angeordnet (Tablet: bedienbar, Palette liegt über der Karte); Wiki (#/wiki) und Kartenmaler/Bildkarte haben keine eigenen Touch-Gesten über die vorhandenen hinaus.
- Questboard (P17): Zettel lassen sich nur mit der Maus ziehen (mit dem Finger: Status am Zettel bzw. im Detail); ein gleichzeitig offener Karten-Editor schreibt seinen Stand der Ziele nur zurück, wenn darin Ziele geändert wurden.
- Zeigen (P5): langer Klick nur im Hand- und Auswahlwerkzeug (in Mal-/Setzwerkzeugen nicht, damit nichts doppelt passiert); auf der Gefechtskarte gilt mit dem Finger: langer Druck auf Figur = Schnellmenü, frei = Ping (P19); auf Kartenmaler und Bildkarte kann ein Kontextmenü des Browsers gewinnen; Bildkarten ohne Bild haben keinen Ping; im 3D-Kartenmaler kein Ping; „Alle hierher“ übernimmt die Zoomstufe, nicht die Fenstergröße (andere Bildschirme sehen mehr oder weniger um die Stelle).
- Bewusst weggelassen: Konten im eigentlichen Sinn, Veröffentlichen über einen Dienst, Werkstatt für eigene Werkzeuge.
