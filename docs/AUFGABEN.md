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
Paare, die sich keine Dateien teilen: P5 · P12 · P19 · P22 vor P21 (beide Gefechtskarte) · P20 zuletzt und allein. P5, P12, P21, P22 arbeiten alle an der Gefechtskarte – nacheinander.

- **P5 Zeigen und Herholen (S, nach P1).** Langer Klick = Ping für alle; DM „Alle hierher“ zieht alle Ansichten auf eine Stelle.
- **P12 Dächer und Stockwerke (L).** Dachkacheln, die bei Figuren darunter ausblenden; mehrere Ebenen/Stockwerke je Gefechtskarte mit Treppen; Sicht je Stockwerk.
- **P19 Mobilansicht (M–L).** Spieltisch und Spieleransicht auf Handy und Tablet: eigene Anordnung unter ~800 px (Reiter unten: Karte · Bogen · Würfeln · Protokoll · Musik), Gefechtskarte mit Touch (Ziehen, Zwei-Finger-Zoom, langer Druck = Schnellmenü/Ping), große Tippflächen, Bogen einspaltig, Würfeln mit großen Knöpfen, Dialoge als Vollbild. DM-Werkzeuge auf dem Tablet mindestens lesbar. Test mit Viewport-Emulation und Touch.
- **P20 Qualität und Oberfläche (M, laufend).** Durchgang durch alle Ansichten: einheitliche Abstände, Schriftgrößen, Farben und Symbole (gemeinsame CSS-Variablen), Hell/Dunkel sauber, Tastaturbedienung und Fokus, Ladezustände und verständliche Fehlermeldungen statt stiller Fehler, leere Zustände mit Hilfe, Tooltips. Technisch: große Komponenten aufteilen, doppelten Code zusammenführen, Konsolenwarnungen beseitigen, Ladezeit/Bundle prüfen (Codesplitting z. B. für 3D und Bibliothek), Prüfskripte in einem `npm run pruefen` bündeln. Ergebnis: Liste der Funde mit Vorher/Nachher-Screenshots.
- **P21 Kartengrafik 2D und 3D (M–L).** Schönere Darstellung im Kartenmaler und auf der Gefechtskarte: Geländetexturen mit weichen Übergängen, Küsten/Wasser mit Wellen, Schatten und Licht, Wald/Gebirge als Symbolgruppen im Stil aus N12, bessere Schrift für Ortsnamen, Gefechtskarte mit Bodenkacheln (Stein, Holz, Gras, Wasser) und Mauern mit Tiefe. 3D (N8): Materialien, Licht/Schatten nach Tageszeit, Wasser, Nebel, Bäume/Felsen als einfache Modelle, flüssige Kamera. Eigene Grafiken oder freie Quellen mit Lizenzangabe (wie N12, z. B. game-icons.net CC BY), nichts aus kostenpflichtigen Paketen. Leistung auf schwächeren Rechnern prüfen (Qualitätsstufe einstellbar).
- **P22 Mauern frei setzen (M).** Mauern, Türen und Fenster auf der Gefechtskarte nicht nur auf Hexkanten: frei gezeichnete Linienzüge, die an Hexecken, -mitten oder Rasterpunkte einrasten (Umschalttaste = frei), auch durch Felder hindurch und schräg; Bögen/Rundungen als Linienzug. Bestehende Kantenmauern bleiben gültig (Umstellung beim Laden). Sicht (N10, `src/sicht.ts`), Bewegung/Lineal (P4) und Flächen (P15) berücksichtigen beliebige Segmente; Türen öffnen/schließen/verschließen, Fenster lassen Sicht, aber keine Bewegung durch. Prüffälle für Sicht durch schräge Mauern.

Kleinere Verbesserungen (je S, einzeln oder gebündelt): Befehlspalette Strg+K mit Volltextsuche ohne Akzente · „/“-Menü für Blöcke · @-Erwähnung mit Alias-Vorschlägen · markierten Text „als Karte anlegen“ · Pins im Kartenmaler beim Herauszoomen bündeln · Reisezeit zwischen zwei Punkten im Kartenmaler · Tabellenansicht für Karten eines Typs mit Massenbearbeitung · Gefechtskarte als Ziel verschachtelter Karten · `[[…]]` in Codeblöcken nicht verlinken (`src/links.ts`) · Geräuschquelle auf der Gefechtskarte mit Reichweite in ft, leiser mit Abstand zur eigenen Figur (Rest von P9; Abspielen über `src/musik.ts`, Daten in der Gefechtskarte).
