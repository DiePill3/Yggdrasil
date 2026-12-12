# Offene Aufgaben – Projektübersicht

Stand 12.12.2026. Fertig und in `feat/grundversion`: A–H (Arbeitsfläche, Zeitstrahl, Welt-Graph, Bildkarte,
Leinwand und Notizen, 5e-Bögen, Kartenmaler, Wiki), K1–K5 (Nacharbeiten, Nachladen, README), J (Blöcke in Karten),
L1–L7 (Fehler und Doku), N1 (im Netz erreichbar mit Passwort) und N2 (Rollen Spielleitung/Spieler, Spieltisch).
Was davon wie gebaut ist, steht in [STAND.md](STAND.md). Funktionsübersicht: [BAUPLAN.md](BAUPLAN.md),
Bedienung: [../README.md](../README.md), Projektaufbau: [../CLAUDE.md](../CLAUDE.md).

## Gemeinsame Regeln

- Direkt auf `feat/grundversion` im Hauptordner, **nacheinander**, nicht gleichzeitig. Vorher `git pull`.
- **Spar-Regeln:** Jede Sitzung liest nur die genannten Dateien, testet nur das Geänderte im Browser, kein Gesamttest.
- **Konflikte klein halten:** Neues in eigene Dateien, CSS in eine eigene Datei unter `src/styles/`, die die Komponente
  selbst importiert. In geteilten Dateien (`App.tsx`, `types.ts`, `server/*.mjs`) nur kurze Ergänzungen.
- **Neues Werkzeug:** `DokArt`/`DOK_ARTEN` in `src/types.ts`, Komponente unter `src/components/` (nachgeladen in `App.tsx`),
  Speichern über `useAutoSpeichern`, Vorschau in `DokVorschau.tsx`.
- **Testen** mit eigenem Port und Testwelt, nie mit echten Kampagnendaten:
  `PORT=519x WELTENBUCH_DATA=<Scratch-Ordner> npm run dev`.
- **Fertig heißt:** `npx tsc --noEmit -p .` und `npm run build` ohne Fehler, im Browser ausprobiert, Zeile in
  `BAUPLAN.md` auf ✅, Kurzbericht in [STAND.md](STAND.md) ergänzen, Aufgabe hier entfernen, Commit mit Co-Authored-By-Zeile.
- Keine Texte, Vorlagen oder Marken von vvd übernehmen. UI und Bezeichner auf Deutsch.
- Reihenfolge Spieltisch: **N3 → N4 → N5**. N6–N9 hängen nicht davon ab. **N10** braucht N3 und N7.
  Teilaufgaben (`N3.a`, `N3.b` …) passen je in eine kurze Sitzung („Übernimm N3.b“).

---

## Fehler und Aufräumen

### L8 · Sichtbarkeitsregeln nur einmal im Code
Seit N2 stehen die Regeln, was Mitspieler sehen, zweimal im Code: in `src/wiki.ts` (`istVerborgen`, `istGmAbschnitt`,
`wikiKarten`, dazu `buildIndex` aus `src/links.ts` und `zerlege`/`zusammen` aus `src/abschnitte.ts`) für Wiki, Export
und Spieltisch-Vorschau, und als Abschrift in `server/spieler.mjs` (`index`, `istGm`, `zerlege`, `zusammen`,
`weltFuerSpieler`) für den Server-Filter. Eine geänderte Regel (z. B. eine neue GM-Markierung) muss heute an beiden
Stellen nachgezogen werden, sonst sehen Spieler am Spieltisch etwas anderes als im Wiki.
Ziel: Die Regeln stehen in genau einer Datei, die Browser (Vite) und Server (Node, ohne Build-Schritt) beide laden.
Ein Weg: gemeinsames Modul in reinem JavaScript (z. B. `src/sichtbarkeit.mjs` mit JSDoc-Typen oder einer `.d.ts`
daneben), das `src/wiki.ts` und `server/spieler.mjs` importieren; `tsconfig.json` hat heute kein `allowJs`, `include`
umfasst nur `src`. Welcher Weg, vor dem Start festlegen. Die Schwärzung von Werkzeug-Daten (`schwaerzen`) gibt es nur
auf dem Server – prüfen, ob die Vorschauen (`wikiName`) dieselbe Regel nutzen sollen.
Dateien: `src/wiki.ts`, `src/links.ts`, `src/abschnitte.ts`, `server/spieler.mjs`, ggf. `tsconfig.json`.
Fertig heißt: keine zweite Fassung der Regeln mehr; Wiki, Export und Spieltisch (als Spieler über den Einladungslink
und als DM-Vorschau) zeigen mit einer Testwelt mit verborgenen Karten, `[GM]`-/`meta.gm`-Abschnitten und verborgenen
Dokumenten dasselbe wie vorher; curl-Abfrage der Welt als Spieler liefert dasselbe JSON wie vorher.

## Funktionen (laut BAUPLAN noch ⬜)

### M1 · Weitere Importformate
Dateien: `scripts/import-markdown.mjs` als Vorbild, neue Datei `scripts/import-<format>.mjs`.
Welche Formate, ist noch offen – vor dem Start festlegen.

### M2 · Daggerheart-Charakterbogen und -Gegner
Vorbild: `src/components/Charakterbogen5e.tsx`, `Wertblock5e.tsx`, `Werkzeug5e.tsx`, `src/styles/fuenfe.css`.
Neue `DokArt`s in `types.ts`, Komponenten, Einhängen in `App.tsx`, Vorschau in `DokVorschau.tsx`. Nur eigene Texte.
Laut BAUPLAN „nach Bedarf“.

### M3 · Call-of-Cthulhu-Bogen
Wie M2, eigenes Paket. Laut BAUPLAN „nach Bedarf“.

---

# Spieltisch und Karten-Ausbau (aus dem Gespräch „D&D Talk“ vom 10.12.2026)

Ziel laut Gespräch: ein Werkzeug mit zwei Seiten. Der DM sieht alles, eingeladene Spieler sehen nur das Freigegebene
(eigener Bogen, gezeigte Karte, eigene Gegenstände) und können würfeln. Gedacht für wenige Leute, gehostet auf eigenem Server/NAS.
Warnung aus dem Gespräch: Ein starres Item-/Charaktersystem zerbricht an Homebrew. Deshalb Freitext erlaubt lassen
und Spieler nicht zum Tool zwingen (Papier/iPad bleibt möglich).
N1 und N2 sind fertig (siehe [STAND.md](STAND.md)).

## N3 · Karte für Spieler freigeben (statt Owlbear Rodeo)
- **N3.a** „Den Spielern zeigen“ in Bildkarte und Kartenmaler: schreibt die gezeigte Dok-ID in `<Welt>/.tisch.json`.
  Route `/api/welten/:w/tisch` (DM schreibt, Spieler lesen). Dateien: `server/index.mjs`, `server/store.mjs`, Kopfzeile in `Bildkarte.tsx`/`Kartenmaler.tsx`.
- **N3.b** Spieltisch zeigt die gezeigte Karte schreibgeschützt (Vorschau aus `DokVorschau.tsx` mit Zoom/Verschieben);
  Namen verborgener Karten als „…“ wie im Wiki. Datei: `Spieltisch.tsx`.
- **N3.c** Aktualisierung bei den Spielern durch Abfragen alle paar Sekunden (keine WebSockets). Datei: `Spieltisch.tsx`.
- **N3.d** Optional: Ebenen bzw. einzelne Pins als „nur DM“ markieren und für Spieler ausblenden. Dateien: `src/bildkarte.ts`, `src/kartenmaler.ts`, `DokVorschau.tsx`.

## N4 · Eigener Charakterbogen und eigene Gegenstände
- **N4.a** Spieltisch zeigt den zugeordneten `charakterbogen5e` des Spielers. Dateien: `Spieltisch.tsx`, `Charakterbogen5e.tsx` (nur einbinden).
- **N4.b** Spieler darf genau dieses eine Dokument speichern; der Server prüft die Zuordnung. Datei: `server/index.mjs`.
- **N4.c** Eigene Gegenstände: Gegenstand-Karten mit Verweis-Eigenschaft „Besitzer“ auf die Charakter-Karte werden im Spieltisch
  gelistet (nur freigegebene). Freitext-Inventar im Bogen bleibt die einfache Alternative. Dateien: `Spieltisch.tsx`, ggf. `src/vorlagen.ts` (Eigenschaft „Besitzer“ in der Gegenstand-Vorlage).

## N5 · Würfeln
- **N5.a** Würfelausdrücke auswerten (`1w20+5`, `2W6`, auch `d`-Schreibweise, Vorteil/Nachteil). Neue Datei `src/wuerfel.ts`.
- **N5.b** Würfelleiste (Knöpfe w4–w100, Eingabefeld, letzte Würfe) im Spieltisch und beim DM. Neue `src/components/Wuerfel.tsx`, `src/styles/wuerfel.css`.
- **N5.c** Im 5e-Bogen auf Fertigkeit/Rettungswurf/Angriff klicken würfelt mit dem Modifikator. Datei: `Charakterbogen5e.tsx`.
- **N5.d** Optional: gemeinsames Wurfprotokoll über den Server (alle sehen alle Würfe, DM kann verdeckt würfeln). Dateien: `server/index.mjs`, `Wuerfel.tsx`.

## N6 · Verschachtelte Karten (vom Land ins Dorf ins Haus)
Pins haben schon `karte?` (Verweis auf eine Karte, `src/bildkarte.ts`, `src/kartenmaler.ts`). Neu ist ein Verweis auf eine andere Landkarte.
- **N6.a** Feld `ziel?: string` (Dok-ID einer Bildkarte oder eines Kartenmalers) an Pin und Zone. Dateien: `src/bildkarte.ts`, `src/kartenmaler.ts`.
- **N6.b** Auswahl „Führt zu Karte …“ im Pin-/Zonen-Bearbeiten. Dateien: `Bildkarte.tsx`, `Kartenmaler.tsx`.
- **N6.c** Doppelklick auf so einen Pin öffnet die Zielkarte; Brotkrumen-Leiste „Land › Dorf › Haus“ zum Zurückspringen. Dateien: `Bildkarte.tsx`, `Kartenmaler.tsx`, ggf. `App.tsx`.
- **N6.d** Optional: weicher Übergang (erst in den Pin hineinzoomen, dann wechseln). Gleiche Dateien.
- **N6.e** Dasselbe im Spieltisch (N3.b), wenn die Zielkarte freigegeben ist. Datei: `Spieltisch.tsx`.

## N7 · Stempel für Kartenbau (Wände, Türen, Möbel, Gegner, Kisten …)
Vorbild laut Gespräch: Inkarnate. Nur eigene Grafiken, keine fremden Stempel übernehmen.
- **N7.a** Entscheiden, wo Stempel hingehören: in die Leinwand (hat schon Bilder, Drehen fehlt ggf.) oder ein neues Werkzeug „Gefechtskarte“ mit Raster. *Entscheidung durch Sean-Paul.*
- **N7.b** Stempel-Sammlung mit eigenen einfachen SVGs (Wand, Tür, Tisch, Stuhl, Kiste, Fass, Gegner-Marker, Blutfleck), nach Gruppen. Neue Datei `src/stempel.ts`.
- **N7.c** Stempel-Palette, Setzen, Drehen, Skalieren, Einrasten am Raster. Dateien je nach N7.a.
- **N7.d** Eigene Stempel hochladen (vorhandene Route `bilder`). Dateien je nach N7.a.
- **N7.e** Export als PNG und „Den Spielern zeigen“ (N3.a). Dateien je nach N7.a.

## N8 · 3D-Ansicht des Kartenmalers
Laut Gespräch hat Sean-Paul damit begonnen → vor dem Start den Stand prüfen. Marc rät von der Ich-Perspektive ab („dann hast du ein Videospiel gebaut“).
- **N8.a** Höhe je Geländeart festlegen (Meer tief, Gebirge hoch …) und aus dem vorhandenen Raster ein Höhenfeld berechnen. Datei: `src/kartenmaler.ts`.
- **N8.b** 3D-Bibliothek wählen (z. B. three.js, neue Abhängigkeit) – nur im nachgeladenen Chunk. *Entscheidung durch Sean-Paul.*
- **N8.c** 3D-Ansicht: Gelände als Fläche, schräg von oben, drehen und zoomen, Umschalter 2D/3D. Neue Datei `src/components/Kartenmaler3D.tsx`.
- **N8.d** Flüsse, Wege, Pins und Beschriftungen in 3D. Gleiche Datei.
- **N8.e** Optional: Ich-Perspektive (umsehen von einem Punkt aus). Gleiche Datei.

## N9 · Kartenmaler: Brücken automatisch einzeichnen
Wo ein Weg (`Linie.art === 'weg'`) einen Fluss (`'fluss'`) kreuzt oder über Wasser-Gelände (Meer) führt, eine Brücke zeichnen.
Brücken werden nur berechnet, nicht gespeichert – so bleiben sie nach dem Verschieben von Wegen/Flüssen richtig.
- **N9.a** Reine Rechenfunktion `bruecken(daten)` in `src/kartenmaler.ts`: Schnittpunkte Weg × Fluss (Strecken-Schnitt der
  `punkte`) plus Wegabschnitte über Meer-Zellen (Raster entlang der Strecke abtasten, zusammenhängende Wasserstücke zusammenfassen).
  Ergebnis: Liste `{x, y, winkel, laenge}` in Zellen. Nur Linien auf sichtbaren Ebenen.
- **N9.b** Brücke zeichnen (eigenes einfaches Symbol: Fahrbahn quer zum Wasser mit zwei Geländern), Breite aus der Wegbreite.
  Datei: `src/components/Kartenmaler.tsx` (Linien-Darstellung um Zeile 494).
- **N9.c** Dasselbe im PNG-Export (`pngExport`, um Zeile 409) und in der Vorschau `src/components/DokVorschau.tsx` (Linien um Zeile 425).
- **N9.d** Optional: Brücken in den Einstellungen abschaltbar; sehr lange Wasserstrecken (z. B. über 3 km) als Fährverbindung
  (gestrichelt) statt Brücke zeichnen.

## N10 · Sicht der Spielfiguren (Wände, Licht, Dunkelsicht)
Auf einer Gefechts-/Erkundungskarte sehen Spieler nur, was ihre Figur wirklich sieht. Beispiele: In einer Höhle sieht ein
Mensch ohne Dunkelsicht nichts, außer er trägt eine Lichtquelle oder es hängen dort Fackeln; ein Elf mit Dunkelsicht 120 ft
sieht in diesem Umkreis, außer Wände blockieren. Setzt voraus: N3 (Karte zeigen) und N7.a (wo Gefechtskarten liegen).
Alle Reichweiten frei einstellbar in ft; Vorgabewerte für Lichtquellen legt Sean-Paul fest.
- **N10.a** Spielfiguren auf der Gefechtskarte: Position, Größe, Bild/Farbe, Zuordnung zu Spieler bzw. Charakter (`.spieler.json`).
  Spieler dürfen nur die eigene Figur ziehen (Server prüft). Dateien je nach N7.a, `server/index.mjs`.
- **N10.b** Sichtwerte je Figur: Dunkelsicht-Reichweite (0 = keine), getragene Lichtquelle (Radius hell / dämmrig).
  Aus dem 5e-Bogen übernehmen, falls dort eingetragen, sonst an der Figur einstellen. Dateien: Figur-Datenmodell, ggf. `Charakterbogen5e.tsx`.
- **N10.c** Licht der Karte: Grundhelligkeit (hell / dämmrig / dunkel) und platzierbare Lichtquellen (Fackel, Laterne, Lagerfeuer …,
  Radius hell / dämmrig, an/aus). Dateien je nach N7.a.
- **N10.d** Sichtblocker: Wände als Linien zeichnen, Türen als Wandstück mit Zustand offen/zu (DM schaltet um).
  Stempel „Wand“/„Tür“ aus N7.b sollen automatisch Blocker sein. Dateien je nach N7.a, `src/stempel.ts`.
- **N10.e** Sichtberechnung als reine Funktion in neuer Datei `src/sicht.ts`: Sichtfeld der Figur per Strahlen gegen die Wandstrecken,
  geschnitten mit „beleuchtet (Lichtquellen + Grundhelligkeit)“ ∪ „Dunkelsicht-Umkreis“. Ohne Oberfläche, mit kleinen Prüffällen
  (Mensch ohne Licht in dunkler Höhle = nichts; mit Fackel = Fackelradius; Elf 120 ft hinter Wand = blockiert).
- **N10.f** Spieltisch zeigt nur den sichtbaren Bereich der eigenen Figur(en), der Rest ist schwarz; Figuren anderer nur, wenn sichtbar.
  Datei: `Spieltisch.tsx`.
- **N10.g** DM-Werkzeug: Sicht ein/aus je Karte und Umschalter „Ansicht wie Figur X“ zur Kontrolle. Dateien je nach N7.a.
- **N10.h** Optional: Erkundetes merken (schon gesehene Bereiche grau statt schwarz), gespeichert je Karte und Spieler.
- **N10.i** Optional: Verdecken auf dem Server statt nur im Browser. Bis dahin gilt: Wer die Entwicklerwerkzeuge öffnet, kann die
  ganze Karte sehen – für eine Runde unter Freunden reicht das, das gehört aber ausdrücklich in die README.

Dazu passend für **M1**: Marc pflegt seine Welt in Obsidian. Ein Obsidian-Import (Ordner mit `.md`, `[[Links]]`, Bilder) wäre ein Kandidat – ob er ihn will, wurde nicht gesagt.

---

## Bekannte kleine Mängel (noch keine eigene Aufgabe)
- **Anmeldung (N1):** Nach erneuter Anmeldung wird die abgelehnte Anfrage nicht wiederholt (z. B. Papierkorb bleibt bei
  „Lade …“, Fehlerleiste „Bitte anmelden“ bis zum Wegklicken).
- **Spieltisch (N2):** `[[Links]]` auf verborgene Karten bleiben im sichtbaren Text als Name stehen (wie im Wiki).
  Die Zwischenablage für den Einladungslink geht nur über HTTPS oder auf localhost.
- **Ladezeit (K4):** Die Hilfsmodule der Werkzeuge (`baum.ts`, `zeitstrahl.ts`, `bildkarte.ts`, `kartenmaler.ts`) bleiben
  im Start-Chunk, weil die Kartenansicht sie für „Im Zeitstrahl“, „Auf Karte …“ usw. braucht.
