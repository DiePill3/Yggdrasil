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

## P – Ausbau nach Vergleich mit Foundry VTT und vvd (Stand 2026-12-14)
Nur Funktionsidee übernehmen, Aussehen und Texte eigen. Reihenfolge = Nutzen für eine kleine 5e-Runde. Größe S/M/L.
P12 (Stockwerke, Dächer), P19 (Mobil), P20 (Qualität, Fundliste `QUALITAET.md`), P21 und P22 sind fertig – siehe `TECHNIK.md`.

### Öffentlicher Betrieb auf dem NAS (Entscheidung Sean-Paul, 2026-12-23: auch für Fremde)
P23 bis P29 sind fertig, siehe `TECHNIK.md` und `SICHERHEIT.md`. Offen ist nur, was der Betreiber selbst tun muss: Rechtstexte ausfüllen und prüfen lassen, Bau und Betrieb am eigenen NAS prüfen, Zurückholen einer Sicherung üben, Probelauf mit der eigenen Runde (Checkliste in `SICHERHEIT.md`). Der Betrieb am eigenen Rechner ohne Konten bleibt unverändert möglich.

### Wünsche vom 2026-12-28 (Sean-Paul)
Reihenfolge: P32 und P33 gleichzeitig, P34 danach (erklärt die fertige Oberfläche).

- **P32 · Flüsse und Wege als Teil der Karte (M):** Im Kartenmaler wirken Flüsse und Wege wie aufgemalte Linien. Sie sollen im Gelände liegen: Flüsse mit natürlichem Verlauf, Ufer, wechselnder Breite, Zuflüssen und sauberer Mündung in Wasser; Wege mit Rand, Belag und sauberen Kreuzungen, passend zum Untergrund. In 2D, 3D, Vorschau und Export; vorhandene Karten sehen ohne Zutun besser aus.
- **P33 · Obsidian sichtbar machen (M):** Import gibt es nur als Befehl, Export gar nicht erkennbar. Beides in der Oberfläche: Vault als Ordner oder ZIP einlesen (mit Vorschau), Welt als Vault-ZIP herunterladen. Muss auch auf dem NAS mit Benutzerkonten gehen.
- **P34 · Kleines Tutorial (M):** Kurze Einführung für neue Spielleitungen und Spieler, überspringbar und jederzeit wieder aufrufbar.
