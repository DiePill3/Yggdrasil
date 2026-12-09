# Weltenbuch

Ein lokales, quelloffenes Worldbuilding-Werkzeug für Pen-&-Paper-Kampagnen.
Alle Daten bleiben auf deinem Rechner – als lesbare Markdown-Dateien in einem Ordner.

## Geplante Funktionen

**Stufe 1 – Grundversion**
- Cards für Personen, Orte, Gegenstände, Gruppen und Ereignisse
- Ordner, Tags und Verknüpfungen per `[[Name]]`
- Volltextsuche
- Import aus einem Markdown-Kompendium

**Stufe 2 – Werkzeuge**
- Timeline
- Karten mit eigenem Bild und Pins
- Beziehungsgraph

**Stufe 3 – Extras**
- 5e-Charakterbogen und Stat Blocks
- Canvas
- Export als HTML oder PDF

## Technik

- Vite + React + TypeScript, läuft lokal im Browser
- Daten: eine Markdown-Datei pro Card mit YAML-Frontmatter
- Später optional als Desktop-App (Tauri)

## Lizenz

MIT – siehe [LICENSE](LICENSE).
