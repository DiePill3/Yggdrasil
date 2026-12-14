# Offene Aufgaben

Stand: [STAND.md](STAND.md) · Erledigtes: [TECHNIK.md](TECHNIK.md) · Funktionsstand: [BAUPLAN.md](BAUPLAN.md) · Aufbau: [../CLAUDE.md](../CLAUDE.md).

## Regeln
- Direkt auf `feat/grundversion`, nacheinander. Commit mit Co-Authored-By. Nicht pushen.
- Nur genannte Dateien lesen; CSS in eigene Datei unter `src/styles/`; geteilte Dateien (`App.tsx`, `types.ts`, `server/*.mjs`) nur knapp ergänzen.
- Neues Werkzeug: `DokArt`/`DOK_ARTEN` in `types.ts`, Komponente nachgeladen in `App.tsx`, Vorschau in `DokVorschau.tsx` (reines SVG, Export).
- Test: `PORT=519x YGGDRASIL_DATA=<Scratch> npm run dev`, nie mit `welten/`. Nur Geändertes im Browser prüfen.
- Fertig = `npx tsc --noEmit -p .` + `npm run build` fehlerfrei, getestet, BAUPLAN auf ✅, Eintrag hier löschen, Technik knapp in TECHNIK.md, Überblick in STAND.md nachziehen.
- Nur eigene Texte/Grafiken, nichts von vvd. *Entscheidung durch Sean-Paul* = vor dem Start fragen.
- N8, N12 unabhängig voneinander.
- Entschieden (N11): Wiki und statischer Export bleiben bei der SVG-Vorschau (`DokVorschau`), weil der Export ohne JavaScript funktionieren muss; nur der Spieltisch nutzt die Editor-Darstellung (`nurLesen`).

## Funktionen
- M2 Daggerheart, M3 Call of Cthulhu: vorerst nicht gebraucht (Sean-Paul, 2026-12-14).

## N8 3D-Ansicht Kartenmaler
Kein eigener Anfang von Sean-Paul vorhanden. Ich-Perspektive nur optional.
- a: Höhe je Geländeart → Höhenfeld aus Raster (`kartenmaler.ts`).
- b: Entschieden: three.js, nur im nachgeladenen Chunk.
- c: `Kartenmaler3D.tsx`: Gelände schräg von oben, drehen/zoomen, Umschalter 2D/3D. d: Flüsse, Wege, Pins, Beschriftungen. e (optional): Ich-Perspektive.

## N12 Kartenmaler schöner, Ortsgrafiken
Ist: Zellraster je 10 px (`ZELLE`) per `zellenZeichnen`, Zoom per CSS-Transform ohne `devicePixelRatio`; Pins = Kreis + Emoji (`PIN_SYMBOLE`).
Entschieden: Stil **handgezeichnet** (Fantasy-Landkarte). Grafiken: eigene SVGs; wenn sie im Browser nicht überzeugen, frei lizenzierte Sammlung (game-icons.net, CC BY 3.0, mit Namensnennung in README).
- a: Canvas in Bildschirmauflösung (Zoom × `devicePixelRatio`) für den Ausschnitt neu zeichnen.
- b: Geländegrenzen/Küste als geglättete Konturen (`glatterPfad`), Muster über Zellgrenzen, leichte Schattierung; Raster-Speicherformat bleibt.
- c: Pin-Feld `art` (Stadt, Dorf, Festung, Dungeon, Hafen, Tempel, Turm, Ruine, Höhle), Auswahl im Panel, alte Pins per Emoji zuordnen.
- d: `src/ortsgrafiken.ts`: eigene SVGs je Ortsart, Größe nach Bedeutung, wächst mit Zoom.
- e: auch in Vorschau (reines SVG), `pngExport`, Spieltisch. f (optional): Ortsgrafiken als Pin-Art in der Bildkarte.
Berührt N7, N8, den Spieltisch-Lesemodus (N11, `nurLesen`) sowie die Brücken (`Bruecken.tsx`, N9).
