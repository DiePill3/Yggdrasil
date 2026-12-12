# Offene Aufgaben

Stand: [STAND.md](STAND.md) · Erledigtes: [TECHNIK.md](TECHNIK.md) · Funktionsstand: [BAUPLAN.md](BAUPLAN.md) · Aufbau: [../CLAUDE.md](../CLAUDE.md).

## Regeln
- Direkt auf `feat/grundversion`, nacheinander. Commit mit Co-Authored-By. Nicht pushen.
- Nur genannte Dateien lesen; CSS in eigene Datei unter `src/styles/`; geteilte Dateien (`App.tsx`, `types.ts`, `server/*.mjs`) nur knapp ergänzen.
- Neues Werkzeug: `DokArt`/`DOK_ARTEN` in `types.ts`, Komponente nachgeladen in `App.tsx`, Vorschau in `DokVorschau.tsx` (reines SVG, Export).
- Test: `PORT=519x WELTENBUCH_DATA=<Scratch> npm run dev`, nie mit `welten/`. Nur Geändertes im Browser prüfen.
- Fertig = `npx tsc --noEmit -p .` + `npm run build` fehlerfrei, getestet, BAUPLAN auf ✅, Eintrag hier löschen, Technik knapp in TECHNIK.md, Überblick in STAND.md nachziehen.
- Nur eigene Texte/Grafiken, nichts von vvd. *Entscheidung durch Sean-Paul* = vor dem Start fragen.
- Reihenfolge Spieltisch: N4 → N5; N10 braucht N3 + N7; N11 braucht N3. N6–N9, N12 unabhängig.

## Fehler
- **L8 Sichtbarkeitsregeln einmal im Code.** Heute doppelt: `src/wiki.ts` (`istVerborgen`, `istGmAbschnitt`, `wikiKarten`, `ohneNurDm`; nutzt `buildIndex` aus `links.ts`, `zerlege`/`zusammen` aus `abschnitte.ts`) und Abschrift in `server/spieler.mjs` (`index`, `istGm`, `zerlege`, `zusammen`, `ohneNurDm`, `weltFuerSpieler`). Ziel: ein Modul für Vite und Node ohne Build (z. B. `src/sichtbarkeit.mjs` + `.d.ts`; `tsconfig` hat kein `allowJs`) – Weg vorher festlegen. Prüfen, ob `schwaerzen` auch für Vorschauen/DM-Vorschau gilt (heute nur Server). Fertig: Wiki, Export, Spieltisch (Spieler + DM-Vorschau) und curl-JSON wie vorher.
- **L9 Anfrage nach Neuanmeldung wiederholen.** Nach 401 und erneuter Anmeldung bleibt die abgelehnte Anfrage hängen (Papierkorb „Lade …“, Leiste „Bitte anmelden“). Dateien: `src/api.ts`, `Anmelden.tsx`.

## Funktionen
- **M1 Importformate.** Vorbild `scripts/import-markdown.mjs` → `scripts/import-<format>.mjs`. Kandidat: Obsidian-Ordner (`.md`, `[[Links]]`, Bilder). Format: *Entscheidung durch Sean-Paul*.
- **M2 Daggerheart-Bogen und -Gegner**, **M3 Call-of-Cthulhu-Bogen** (nach Bedarf). Vorbild `Charakterbogen5e.tsx`, `Wertblock5e.tsx`, `Werkzeug5e.tsx`, `fuenfe.css`.

## N4 Eigener Charakterbogen und Gegenstände
- a: Spieltisch zeigt zugeordneten `charakterbogen5e` (`Spieltisch.tsx`).
- b: Spieler darf genau dieses Dokument speichern, Server prüft Zuordnung (`server/index.mjs`, `spieler.mjs`).
- c: Gegenstand-Karten mit Verweis „Besitzer“ auf die Charakter-Karte im Spieltisch listen (nur freigegebene); Freitext-Inventar bleibt. Ggf. Eigenschaft in `vorlagen.ts`.

## N5 Würfeln
- a: `src/wuerfel.ts`: `1w20+5`, `2W6`, `d`-Schreibweise, Vorteil/Nachteil.
- b: `Wuerfel.tsx` + `wuerfel.css`: Knöpfe w4–w100, Eingabe, letzte Würfe; Spieltisch und DM.
- c: Klick auf Fertigkeit/Rettungswurf/Angriff im 5e-Bogen würfelt mit Modifikator.
- d (optional): gemeinsames Wurfprotokoll über Server, DM verdeckt.

## N6 Verschachtelte Karten
- a: Feld `ziel?` (Dok-ID Bildkarte/Kartenmaler) an Pin und Zone (`bildkarte.ts`, `kartenmaler.ts`).
- b: Auswahl „Führt zu Karte …“ im Bearbeiten-Panel.
- c: Doppelklick öffnet Ziel, Brotkrumen „Land › Dorf › Haus“.
- d (optional): Hineinzoomen als Übergang. e: dasselbe im Spieltisch, wenn Ziel freigegeben.

## N7 Stempel (Wände, Türen, Möbel, Gegner …)
- a: Ort festlegen – Leinwand oder neues Werkzeug „Gefechtskarte“ mit Raster. *Entscheidung durch Sean-Paul.*
- b: `src/stempel.ts` mit eigenen SVGs (Wand, Tür, Tisch, Stuhl, Kiste, Fass, Gegner-Marker, Blutfleck), gruppiert.
- c: Palette, Setzen, Drehen, Skalieren, Einrasten. d: eigene Stempel hochladen (`bilder`). e: PNG-Export und „Den Spielern zeigen“.

## N8 3D-Ansicht Kartenmaler
Vorher Stand von Sean-Pauls Anfang prüfen. Ich-Perspektive nur optional.
- a: Höhe je Geländeart → Höhenfeld aus Raster (`kartenmaler.ts`).
- b: Bibliothek (z. B. three.js, nur im nachgeladenen Chunk). *Entscheidung durch Sean-Paul.*
- c: `Kartenmaler3D.tsx`: Gelände schräg von oben, drehen/zoomen, Umschalter 2D/3D. d: Flüsse, Wege, Pins, Beschriftungen. e (optional): Ich-Perspektive.

## N9 Brücken im Kartenmaler
Nur berechnet, nicht gespeichert.
- a: `bruecken(daten)` in `kartenmaler.ts`: Schnitt Weg × Fluss + Wegstücke über Meer-Zellen → `{x, y, winkel, laenge}`; nur sichtbare Ebenen.
- b: Brücke zeichnen (Fahrbahn quer, zwei Geländer, Breite aus Weg) in `Kartenmaler.tsx`.
- c: dasselbe in `pngExport` und `DokVorschau.tsx`. d (optional): abschaltbar; lange Wasserstrecken (> 3 km) als gestrichelte Fähre.

## N10 Sicht der Spielfiguren
Spieler sehen nur, was ihre Figur sieht. Reichweiten in ft; Vorgaben für Lichtquellen legt Sean-Paul fest. Dateien je nach N7.a.
- a: Figuren (Position, Größe, Bild/Farbe, Zuordnung zu Spieler); Spieler zieht nur eigene (Server prüft).
- b: Dunkelsicht und getragenes Licht je Figur (aus 5e-Bogen, sonst an der Figur).
- c: Grundhelligkeit der Karte + Lichtquellen (Radius hell/dämmrig, an/aus).
- d: Wände als Linien, Türen offen/zu (DM); Stempel Wand/Tür sind Blocker.
- e: `src/sicht.ts`: Strahlen gegen Wände ∩ (Licht ∪ Dunkelsicht), mit Prüffällen (dunkle Höhle ohne Licht = nichts; Fackel = Radius; Wand blockiert 120 ft Dunkelsicht).
- f: Spieltisch zeigt nur Sichtbares, Rest schwarz. g: DM schaltet Sicht je Karte, „Ansicht wie Figur X“.
- h (optional): Erkundetes grau merken. i (optional): Verdecken auf dem Server; bis dahin README-Hinweis, dass Entwicklerwerkzeuge alles zeigen.

## N11 Editor-Darstellung am Spieltisch
Heute: Spieltisch zeigt `DokVorschau` (flache SVG-Zellen) statt Canvas des Editors.
- a: `nurLesen` in `Kartenmaler.tsx`: ohne Werkzeugleisten/Panels/Titel/Rückgängig/PNG/Zeigen, ohne `useAutoSpeichern`; Zoomen, Verschieben, Maßstab bleiben.
- b: dasselbe in `Bildkarte.tsx`.
- c: Spieltisch nutzt diesen Modus (lazy) mit gefilterten `/tisch`-Daten (DM-Vorschau: `wikiDokument`); Ansicht bei neuem Stand behalten.
- d: Doppelklick auf Pin mit sichtbarer Karte öffnet sie im Spieltisch.
- e (optional): PNG-Export „wie für Spieler“ (`ohneNurDm`) – heute enthält das PNG auch „nur DM“.
Vorher klären: Wiki/Export auch in Editor-Darstellung? (Export ist JS-frei, Canvas ginge dort nicht.)

## N12 Kartenmaler schöner, Ortsgrafiken
Ist: Zellraster je 10 px (`ZELLE`) per `zellenZeichnen`, Zoom per CSS-Transform ohne `devicePixelRatio`; Pins = Kreis + Emoji (`PIN_SYMBOLE`).
Vorher festlegen (*Sean-Paul*): Stil (handgezeichnet oder flach), eigene Grafiken oder frei lizenzierte Sammlung.
- a: Canvas in Bildschirmauflösung (Zoom × `devicePixelRatio`) für den Ausschnitt neu zeichnen.
- b: Geländegrenzen/Küste als geglättete Konturen (`glatterPfad`), Muster über Zellgrenzen, leichte Schattierung; Raster-Speicherformat bleibt.
- c: Pin-Feld `art` (Stadt, Dorf, Festung, Dungeon, Hafen, Tempel, Turm, Ruine, Höhle), Auswahl im Panel, alte Pins per Emoji zuordnen.
- d: `src/ortsgrafiken.ts`: eigene SVGs je Ortsart, Größe nach Bedeutung, wächst mit Zoom.
- e: auch in Vorschau (reines SVG), `pngExport`, Spieltisch. f (optional): Ortsgrafiken als Pin-Art in der Bildkarte.
Berührt N7, N8, N9, N11.
