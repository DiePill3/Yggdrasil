# Offene Aufgaben

Stand: [STAND.md](STAND.md) · Erledigtes: [TECHNIK.md](TECHNIK.md) · Funktionsstand: [BAUPLAN.md](BAUPLAN.md) · Aufbau: [../CLAUDE.md](../CLAUDE.md).

## Regeln
- Direkt auf `feat/grundversion`, nacheinander. Commit mit Co-Authored-By. Nicht pushen.
- Nur genannte Dateien lesen; CSS in eigene Datei unter `src/styles/`; geteilte Dateien (`App.tsx`, `types.ts`, `server/*.mjs`) nur knapp ergänzen.
- Neues Werkzeug: `DokArt`/`DOK_ARTEN` in `types.ts`, Komponente nachgeladen in `App.tsx`, Vorschau in `DokVorschau.tsx` (reines SVG, Export).
- Test: `PORT=519x YGGDRASIL_DATA=<Scratch> npm run dev`, nie mit `welten/`. Nur Geändertes im Browser prüfen.
- Fertig = `npx tsc --noEmit -p .` + `npm run build` fehlerfrei, getestet, BAUPLAN auf ✅, Eintrag hier löschen, Technik knapp in TECHNIK.md, Überblick in STAND.md nachziehen.
- Nur eigene Texte/Grafiken, nichts von vvd. *Entscheidung durch Sean-Paul* = vor dem Start fragen.
- Reihenfolge Spieltisch: N10 baut auf N3 und N7 (fertig) auf. N8, N12 unabhängig.
- Entschieden (N11): Wiki und statischer Export bleiben bei der SVG-Vorschau (`DokVorschau`), weil der Export ohne JavaScript funktionieren muss; nur der Spieltisch nutzt die Editor-Darstellung (`nurLesen`).

## Funktionen
- **M1 Import Obsidian.** Vorbild `scripts/import-markdown.mjs` → `scripts/import-obsidian.mjs`: Obsidian-Ordner (`.md` mit Frontmatter, Unterordner → Ordner, `[[Links]]`/`[[Link|Text]]`, `![[Bild.png]]` → `.bilder`). Entschieden: Obsidian.
- M2 Daggerheart, M3 Call of Cthulhu: vorerst nicht gebraucht (Sean-Paul, 2026-12-14).

## N8 3D-Ansicht Kartenmaler
Kein eigener Anfang von Sean-Paul vorhanden. Ich-Perspektive nur optional.
- a: Höhe je Geländeart → Höhenfeld aus Raster (`kartenmaler.ts`).
- b: Entschieden: three.js, nur im nachgeladenen Chunk.
- c: `Kartenmaler3D.tsx`: Gelände schräg von oben, drehen/zoomen, Umschalter 2D/3D. d: Flüsse, Wege, Pins, Beschriftungen. e (optional): Ich-Perspektive.

## N10 Sicht der Spielfiguren
Spieler sehen nur, was ihre Figur sieht. Auf der Gefechtskarte (N7 ✅): Editor `src/components/Gefechtskarte.tsx` (Spieltisch mit `nurLesen`), Datenmodell `src/gefechtskarte.ts` (`figuren`, `lichter`, `grundlicht` werden schon durchgereicht), Darstellung `src/components/GefechtsSvg.tsx`, Hex-Mathematik `src/hex.ts` (`abstandFt`, `linie`, `umkreis`, `kante`/`naechsteKante`; Prüffälle `scripts/hex-pruefen.mjs`), Stempel `src/stempel.ts` (`blockiert: 'wand' | 'tuer'`, Tür-Feld `offen`). Technik: TECHNIK.md „Gefechtskarte (N7)“. Alle Einheiten in ft. Entschieden – 5e-Werte (hell/dämmrig): Kerze 5/10 ft, Fackel 20/40 ft, Laterne 30/60 ft, Zauber *Licht* 20/40 ft; Dunkelsicht 60 ft (manche Völker 120 ft); Grundhelligkeit je Karte hell/dämmrig/dunkel.
- a: Figuren (Position, Größe, Bild/Farbe, Zuordnung zu Spieler); Spieler zieht nur eigene (Server prüft).
- b: Dunkelsicht und getragenes Licht je Figur (aus 5e-Bogen, sonst an der Figur).
- c: Grundhelligkeit der Karte + Lichtquellen (Radius hell/dämmrig, an/aus).
- d: Wände als Linien, Türen offen/zu (DM); Stempel Wand/Tür sind Blocker (`stempelArt(s.art)?.blockiert`; Wand/Tür-Stempel liegen eingerastet mittig auf einer Feldkante, Länge ≈ Kante, Winkel = `drehung`).
- e: `src/sicht.ts`: Strahlen gegen Wände ∩ (Licht ∪ Dunkelsicht), mit Prüffällen (dunkle Höhle ohne Licht = nichts; Fackel = Radius; Wand blockiert 120 ft Dunkelsicht).
- f: Spieltisch zeigt nur Sichtbares, Rest schwarz. g: DM schaltet Sicht je Karte, „Ansicht wie Figur X“.
- h: Erkundetes grau merken (Pflicht). Im grauen Bereich nur Gelände und feste Stempel (Wände, Möbel), **keine Figuren und Gegner**: vom DM neu platzierte Monster sind unter dem Grau nicht sichtbar, erst bei aktueller Sicht.
- i: Entschieden: vorerst nur im Browser verdecken; README-Hinweis, dass Entwicklerwerkzeuge alles zeigen. Server-Verdecken später.

## N12 Kartenmaler schöner, Ortsgrafiken
Ist: Zellraster je 10 px (`ZELLE`) per `zellenZeichnen`, Zoom per CSS-Transform ohne `devicePixelRatio`; Pins = Kreis + Emoji (`PIN_SYMBOLE`).
Entschieden: Stil **handgezeichnet** (Fantasy-Landkarte). Grafiken: eigene SVGs; wenn sie im Browser nicht überzeugen, frei lizenzierte Sammlung (game-icons.net, CC BY 3.0, mit Namensnennung in README).
- a: Canvas in Bildschirmauflösung (Zoom × `devicePixelRatio`) für den Ausschnitt neu zeichnen.
- b: Geländegrenzen/Küste als geglättete Konturen (`glatterPfad`), Muster über Zellgrenzen, leichte Schattierung; Raster-Speicherformat bleibt.
- c: Pin-Feld `art` (Stadt, Dorf, Festung, Dungeon, Hafen, Tempel, Turm, Ruine, Höhle), Auswahl im Panel, alte Pins per Emoji zuordnen.
- d: `src/ortsgrafiken.ts`: eigene SVGs je Ortsart, Größe nach Bedeutung, wächst mit Zoom.
- e: auch in Vorschau (reines SVG), `pngExport`, Spieltisch. f (optional): Ortsgrafiken als Pin-Art in der Bildkarte.
Berührt N7, N8, den Spieltisch-Lesemodus (N11, `nurLesen`) sowie die Brücken (`Bruecken.tsx`, N9).
