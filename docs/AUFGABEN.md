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
Paare, die sich keine Dateien teilen: P1+P10 · P2+P7 · P3+P9 · P4+P11 · P13+P5 · P8 (nach P13, nutzt dieselbe Bibliothek) · P6 · P12.

- **P1 Live-Abgleich (M).** Server-Sent Events `/api/welten/:w/ereignisse` statt 3-s-Abfragen (Tisch, Würfel, Figuren, Gefechtskarte). Rückfall auf Abfragen, wenn die Verbindung fällt. Grundlage für P2, P5, P6.
- **P2 Kampfverwaltung (M).** Neue Leiste auf der Gefechtskarte: Figuren/Gegner „in den Kampf“, Initiative würfeln (alle / nur NSC, Bonus aus 5e-Bogen/Wertblock), Runde und Zug vor/zurück, aktive Figur auf der Karte hervorgehoben, TP-Spalte, verborgen/besiegt. Spieler sehen die Reihenfolge ohne verborgene Gegner.
- **P3 Figuren-Schnellmenü (M).** Rechtsklick auf Figur: Zustände (5e-Liste: vergiftet, liegend, gepackt …) als Symbole an der Figur, TP-Balken mit ±-Eingabe, Höhe in ft, Haltung (freundlich/neutral/feindlich als Randfarbe). Spieler sehen bei Gegnern nur „unverletzt/angeschlagen/schwer verletzt“.
- **P4 Lineal und Zauberflächen (S–M).** Messen mit Zwischenpunkten und „Figur entlang des Wegs ziehen“; Flächen Kegel, Kugel/Kreis, Linie, Würfel in ft auf dem Hexraster, getroffene Felder markiert, an Figur anheftbar.
- **P5 Zeigen und Herholen (S, nach P1).** Langer Klick = Ping für alle; DM „Alle hierher“ zieht alle Ansichten auf eine Stelle.
- **P6 Wurfkarten (M, nach P1/P2).** Angriffe und Zauber aus dem 5e-Bogen/Wertblock erzeugen Karten im Wurfprotokoll (Treffer, Schaden, Rettungswurf) mit „Schaden auf Ziel anwenden“.
- **P7 Sitzungszentrale (M).** Sitzungen planen (Karten-Vorlage „Sitzung“ ausbauen), nach der Sitzung Rückblick schreiben; Spieler blättern die Rückblicke als Buch am Spieltisch; „Was die Gruppe weiß“ = freigegebene Karten nach Sitzung.
- **P13 Standard-Gegenstände (M).** Wunsch Sean-Paul. Bibliothek der 5e-Grundregeln (SRD, CC BY 4.0, Quellenangabe in README und Wiki-Fuß): Waffen, Rüstungen, Ausrüstung, Werkzeuge, Reittiere, magische Gegenstände. Daten als JSON unter `src/bibliothek/` (gemeinsame Grundlage für P8), Suche und Filter (Art, Seltenheit, Preis).
  - Spieler wählt am Spieltisch („🧙 Mein Bogen“ → „Gegenstand aus der Bibliothek“) ein Standard-Item → Server legt eine Gegenstand-Karte an (Typ Gegenstand, Werte als Eigenschaften: Preis, Gewicht, Schaden, RK, Eigenschaften, Seltenheit, Einstimmung), `Besitzer` = Figur des Spielers, für den DM sofort sichtbar, für den Spieler im Inventar.
  - DM wählt ein Standard-Item und einen Spieler → dieselbe Karte, beim Spieler im Inventar; ohne Spieler = freie Karte (z. B. Beute).
  - Gleiches Item mehrfach = Anzahl erhöhen statt doppelter Karten (je Besitzer). Bogen-Inventar und Karte bleiben verknüpft.
  - Server prüft: Spieler darf nur für die eigene Figur anlegen. Optional: DM-Einstellung „Spieler dürfen nur gewöhnliche Items selbst nehmen, magische nur DM“.
  - Entschieden (Sean-Paul, 2026-12-14): Regelstand **SRD 5.2 (2024)**; alles **auf Deutsch**, eigene Übersetzung (Namen, Beschreibungen, Eigenschaften), englischer Originalname als Alias für die Suche.
- **P8 Bestiarium und Zauber (M–L).** Bibliothek mit SRD-5.1-Inhalten (CC BY 4.0, Quelle nennen), Suche/Filter, auf die Gefechtskarte ziehen = Gegner mit Wertblock; eigene Kopien als Homebrew.
- **P9 Musik und Geräusche (S–M).** DM-Wiedergabeliste aus eigenen Audiodateien (`.audio`), läuft bei Spielern mit; Lautstärke je Spieler; optional Geräuschquelle auf der Karte mit Reichweite.
- **P10 Zufallstabellen (S).** Neues Werkzeug: gewichtete Tabellen (Beute, Begegnungen, Namen), verschachtelbar, Ergebnis ins Wurfprotokoll, als Block in Karten.
- **P11 Versionsverlauf und Spoiler (M).** Jede Speicherung einer Karte als Version (begrenzt), Vergleich und Wiederherstellen; Block `:::spoiler` erscheint bei Spielern unscharf und wird per Klick aufgedeckt.
- **P12 Dächer und Stockwerke (L).** Dachkacheln, die bei Figuren darunter ausblenden; mehrere Ebenen/Stockwerke je Gefechtskarte mit Treppen; Sicht je Stockwerk.

Kleinere Verbesserungen (je S, einzeln oder gebündelt): Befehlspalette Strg+K mit Volltextsuche ohne Akzente · „/“-Menü für Blöcke · @-Erwähnung mit Alias-Vorschlägen · markierten Text „als Karte anlegen“ · Pins im Kartenmaler beim Herauszoomen bündeln · Reisezeit zwischen zwei Punkten im Kartenmaler · Tabellenansicht für Karten eines Typs mit Massenbearbeitung · Gefechtskarte als Ziel verschachtelter Karten · `[[…]]` in Codeblöcken nicht verlinken (`src/links.ts`) · Spieler bleiben nach Server-Neustart angemeldet.
