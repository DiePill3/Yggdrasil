# Offene Aufgaben

Stand: [STAND.md](STAND.md) · Erledigtes: [TECHNIK.md](TECHNIK.md) · Funktionsstand: [BAUPLAN.md](BAUPLAN.md) · Aufbau: [../CLAUDE.md](../CLAUDE.md).

## Regeln
- Direkt auf `feat/grundversion`, nacheinander. Commit mit Co-Authored-By. Nicht pushen.
- Nur genannte Dateien lesen; CSS in eigene Datei unter `src/styles/`; geteilte Dateien (`App.tsx`, `types.ts`, `server/*.mjs`) nur knapp ergänzen.
- Neues Werkzeug: `DokArt`/`DOK_ARTEN` in `types.ts`, Komponente nachgeladen in `App.tsx`, Vorschau in `DokVorschau.tsx` (reines SVG, Export).
- Test: `PORT=519x YGGDRASIL_DATA=<Scratch> npm run dev`, nie mit `welten/`. Nur Geändertes im Browser prüfen.
- Fertig = `npx tsc --noEmit -p .` + `npm run build` fehlerfrei, getestet, BAUPLAN auf ✅, Eintrag hier löschen, Technik knapp in TECHNIK.md, Überblick in STAND.md nachziehen.
- Nur eigene Texte/Grafiken, nichts von vvd. *Entscheidung durch Sean-Paul* = vor dem Start fragen.
- Entschieden (N11): Wiki und statischer Export bleiben bei der SVG-Vorschau (`DokVorschau`), weil der Export ohne JavaScript funktionieren muss; nur der Spieltisch nutzt die Editor-Darstellung (`nurLesen`).

## Funktionen
- M2 Daggerheart, M3 Call of Cthulhu: vorerst nicht gebraucht (Sean-Paul, 2026-12-14).
