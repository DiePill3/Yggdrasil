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
Fremde erst einladen, wenn P26–P29 fertig sind. P23 (Benutzerkonten) und P24 (Verborgenes auf dem Server filtern) sind fertig, siehe `TECHNIK.md`. P25 (Betrieb auf dem NAS, `NAS.md`) ist fertig, der Bau des Docker-Images aber noch nicht an einem Gerät mit Docker geprüft. Reihenfolge: P26 + P27 · P28 · P29. Der Betrieb am eigenen Rechner ohne Konten bleibt unverändert möglich.

- **P26 Automatische Sicherung (M).** Zeitgesteuerte Sicherung aller Welten samt Bildern und Ton, Aufbewahrung nach Tagen/Wochen, zweiter Zielordner, Wiederherstellen je Welt in der App, Warnung bei Fehlschlag, Prüfung der Sicherung.
- **P27 Grenzen je Konto und Verwaltung (M).** Speicherplatz, Zahl der Welten und Spieler je Konto, Anfragebremse, Grenze für Live-Verbindungen; Admin-Seite mit Konten, Verbrauch, Sperren und Protokoll. Grundlage: einfache Verwaltung aus P23 (`KontenVerwaltung.tsx`, `/api/verwaltung`). Dazu: Welt einzeln löschen; die gemeinsame Obergrenze der Fehlversuche von außen kann alle aussperren.
- **P28 Sicherheitsprüfung (M, nach P26 + P27).** Alle Routen mit fremdem Konto, Spieler und ohne Anmeldung durchtesten; gespeicherter Schadcode in Karten, Namen, Import und Dateien; Content-Security-Policy, Pfade, Abhängigkeiten. Funde beheben, Rest dokumentieren. Vor dem ersten fremden Nutzer Pflicht.
- **P29 Rechtliches und Melden (S–M).** Seiten für Impressum, Datenschutz und Nutzungsregeln, vom Admin auszufüllen (Texte liefert und prüft Sean-Paul); Inhalte melden, Admin kann eine Welt sperren. Ohne ausgefüllte Seiten bleibt die Registrierung zu.

Kleinere Verbesserungen (je S, einzeln oder gebündelt): Befehlspalette Strg+K mit Volltextsuche ohne Akzente · „/“-Menü für Blöcke · @-Erwähnung mit Alias-Vorschlägen · markierten Text „als Karte anlegen“ · Pins im Kartenmaler beim Herauszoomen bündeln · Reisezeit zwischen zwei Punkten im Kartenmaler · Tabellenansicht für Karten eines Typs mit Massenbearbeitung · Gefechtskarte als Ziel verschachtelter Karten · ~~`[[…]]` in Codeblöcken nicht verlinken~~ (P20) · Geräuschquelle auf der Gefechtskarte mit Reichweite in ft, leiser mit Abstand zur eigenen Figur (Rest von P9; Abspielen über `src/musik.ts`, Daten in der Gefechtskarte).
