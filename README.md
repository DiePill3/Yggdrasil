# Weltenbuch

Ein lokales, quelloffenes Worldbuilding-Werkzeug für Pen-&-Paper-Kampagnen.
Alle Daten bleiben auf deinem Rechner – als lesbare Markdown-Dateien in einem Ordner.

## Starten

Voraussetzung: [Node.js](https://nodejs.org) (LTS).

```powershell
npm install
npm run dev
```

Dann im Browser <http://localhost:5178> öffnen. Der Server ist nur auf deinem eigenen Rechner erreichbar.

Für den Alltag ohne Entwicklungsmodus: einmal `npm run build`, danach `npm start`.

## Daten

Jede Welt ist ein Ordner unter `welten/`, jede Card eine Markdown-Datei:

```markdown
---
titel: Aldric Falkenstieg
typ: person            # person, ort, gegenstand, gruppe, ereignis, notiz
tags: [NSC, Handelshaus]
aliase: [Falkenstiel]
liegt_in: Lindewig
verknuepfungen: [Astrid Falkenstieg, Pip]
beziehungen:
  - art: verheiratet mit
    zu: Astrid Falkenstieg
---

Oberhaupt des Handelshauses in [[Lindewig]].
```

- Ordner in der App = Unterordner auf der Festplatte.
- Gelöschte Cards landen im Ordner `.papierkorb` der Welt.
- Ein anderer Speicherort geht über die Umgebungsvariable `WELTENBUCH_DATA`.
- `welten/` ist per `.gitignore` vom Repo ausgeschlossen, damit private Kampagnen nicht versehentlich veröffentlicht werden.

## Import

```powershell
npm run import -- meine-anleitung.md MeineWelt
```

Liest eine Card-Anleitung im Markdown-Format (Abschnitte mit `### Name`, `- **Tags:**`, Text-Codeblock, oder Tabellen mit den Spalten Titel, Tags, Text, Verknüpfungen, Liegt in, Besitzer, Datum; Beziehungen als Tabelle Von / Beziehung / Zu). Vorhandene Cards bleiben unberührt, außer mit `--ersetzen`. Details im Kopf von `scripts/import-markdown.mjs`.

## Funktionen

**Stufe 1 – Grundversion** ✅
- Cards für Personen, Orte, Gegenstände, Gruppen, Ereignisse und Notizen
- Ordner, Tags, andere Schreibweisen (Aliase)
- Verknüpfungen per `[[Name]]` im Text, als Liste und als benannte Beziehungen
- „Erwähnt in“: automatische Rückverweise
- Klick auf einen noch fehlenden Namen legt die Card an
- Volltextsuche und Typ-Filter
- Import aus einer Markdown-Anleitung

**Stufe 2 – Werkzeuge** (geplant)
- Timeline
- Karten mit eigenem Bild und Pins
- Beziehungsgraph

**Stufe 3 – Extras** (geplant)
- 5e-Charakterbogen und Stat Blocks
- Canvas
- Export als HTML oder PDF

## Technik

- Vite + React + TypeScript, läuft lokal im Browser
- Daten: eine Markdown-Datei pro Card mit YAML-Frontmatter
- Später optional als Desktop-App (Tauri)

## Lizenz

MIT – siehe [LICENSE](LICENSE).
