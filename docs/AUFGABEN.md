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
Paare, die sich keine Dateien teilen: P10 · P2+P7 · P3+P9 · P4+P11 · P5 · P8 (nutzt die Bibliothek aus P13, `src/bibliothek/`) · P6 · P12 · P14 (nach P9) · P15 (nach P4, P6, P8).

- **P4 Lineal und Zauberflächen (S–M).** Messen mit Zwischenpunkten und „Figur entlang des Wegs ziehen“; Flächen Kegel, Kugel/Kreis, Linie, Würfel in ft auf dem Hexraster, getroffene Felder markiert, an Figur anheftbar.
- **P5 Zeigen und Herholen (S, nach P1).** Langer Klick = Ping für alle; DM „Alle hierher“ zieht alle Ansichten auf eine Stelle.
- **P6 Wurfkarten (M, nach P1/P2).** Angriffe und Zauber aus dem 5e-Bogen/Wertblock erzeugen Karten im Wurfprotokoll (Treffer, Schaden, Rettungswurf) mit „Schaden auf Ziel anwenden“.
- **P8 Bestiarium und Zauber (M–L).** Bibliothek mit SRD-5.2.1-Inhalten auf Deutsch wie P13 (CC BY 4.0, Quelle nennen, englischer Name als Alias), Suche/Filter, auf die Gefechtskarte ziehen = Gegner mit Wertblock; eigene Kopien als Homebrew.
- **P10 Zufallstabellen (S).** Neues Werkzeug: gewichtete Tabellen (Beute, Begegnungen, Namen), verschachtelbar, Ergebnis ins Wurfprotokoll, als Block in Karten.
- **P11 Versionsverlauf und Spoiler (M).** Jede Speicherung einer Karte als Version (begrenzt), Vergleich und Wiederherstellen; Block `:::spoiler` erscheint bei Spielern unscharf und wird per Klick aufgedeckt.
- **P12 Dächer und Stockwerke (L).** Dachkacheln, die bei Figuren darunter ausblenden; mehrere Ebenen/Stockwerke je Gefechtskarte mit Treppen; Sicht je Stockwerk.
- **P14 Ton der Spielleitung übertragen (M, nach P9).** Nur die Spielleitung braucht ein Konto: Sie spielt Musik in einem eigenen Browser-Tab (Spotify, YouTube oder anderes) und teilt den Ton dieses Tabs über „🎵 Ton teilen“ (Bildschirmfreigabe des Browsers mit Tab-Audio, nur Ton wird verwendet). Der Ton geht per WebRTC direkt an die verbundenen Spieler; Verbindungsaufbau (Angebot/Antwort/ICE) über die P1-Ereignisse bzw. eine kleine Server-Route, im lokalen Netz ohne fremde Server. Spieler hören mit eigener Lautstärke und Stumm wie bei P9, „Ton an“ bei Autoplay-Sperre; wer später dazukommt, wird automatisch verbunden. Anzeige bei der Spielleitung, wer verbunden ist, und „Freigabe beenden“. Grenzen in der Oberfläche nennen: Tab-Audio können Chrome/Edge (Firefox nur eingeschränkt), Freigabe muss je Sitzung neu bestätigt werden, kurze Verzögerung. Kein Herunterladen oder Speichern der Inhalte. Hinweis für die Spielleitung: Streamingdienste erlauben in ihren Bedingungen meist nur privates Hören – Nutzung in der privaten Runde liegt in ihrer Verantwortung.
- **P15 Zauber und Angriffe zielen (M, nach P4, P6 und P8).** Wählt man im 5e-Bogen/Wertblock einen Zauber oder Angriff, geht die Gefechtskarte direkt in den passenden Zielmodus: Flächenzauber legen die Fläche aus P4 (Kegel und Linie am Wirker angesetzt, Kugel/Würfel an einem Punkt innerhalb der Reichweite) mit der Größe aus den Zauberdaten; getroffene Figuren werden als Ziele übernommen. Zauber und Angriffe mit Einzelzielen lassen nur Figuren in Reichweite wählbar: „Berührung“ und Nahkampf nur angrenzende Figuren (5 ft, bei Reichweite 10 ft entsprechend), Fernkampf/Fernzauber bis zur Reichweite in ft, Ziele außerhalb ausgegraut; Zielanzahl aus den Daten (z. B. 3 Geschosse). Verbündete und Gegner über die Haltung aus P3 unterscheidbar, Filter „nur Gegner / nur Verbündete“ wo der Zauber es verlangt. Ergebnis geht als Wurfkarte (P6) mit den gewählten Zielen ins Wurfprotokoll. „Selbst“-Zauber ohne Zielwahl. Prüffälle für Reichweite auf dem Hexraster.

Kleinere Verbesserungen (je S, einzeln oder gebündelt): Befehlspalette Strg+K mit Volltextsuche ohne Akzente · „/“-Menü für Blöcke · @-Erwähnung mit Alias-Vorschlägen · markierten Text „als Karte anlegen“ · Pins im Kartenmaler beim Herauszoomen bündeln · Reisezeit zwischen zwei Punkten im Kartenmaler · Tabellenansicht für Karten eines Typs mit Massenbearbeitung · Gefechtskarte als Ziel verschachtelter Karten · `[[…]]` in Codeblöcken nicht verlinken (`src/links.ts`) · Spieler bleiben nach Server-Neustart angemeldet · Geräuschquelle auf der Gefechtskarte mit Reichweite in ft, leiser mit Abstand zur eigenen Figur (Rest von P9; Abspielen über `src/musik.ts`, Daten in der Gefechtskarte).
