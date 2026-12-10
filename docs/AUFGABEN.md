# Offene Aufgaben – Projektübersicht

Stand: Grundversion, Karten 2.0 und Beziehungsbaum sind fertig (Branch `feat/grundversion`).
Jede Aufgabe unten wird in einer eigenen Sitzung auf einem eigenen Branch gebaut.
Gesamtüberblick über alle Funktionen: [BAUPLAN.md](BAUPLAN.md). Projektaufbau: [../CLAUDE.md](../CLAUDE.md).

## Gemeinsame Regeln für alle Aufgaben-Sitzungen

- **Eigener Branch**, Basis `feat/grundversion`. Nicht mergen, nicht pushen – das Zusammenführen passiert danach gesammelt.
- **Konflikte klein halten:** Neues in eigene Dateien legen. CSS in eine eigene Datei
  (z. B. `src/styles/zeitstrahl.css`), die die Komponente selbst importiert – `src/styles.css` nur wenn unvermeidbar.
  In geteilten Dateien (`App.tsx`, `types.ts`, `Sidebar.tsx`, `NeueKarteDialog.tsx`, `server/*.mjs`) nur kurze, angehängte Ergänzungen.
- **Werkzeug-Dokumente** nutzen den vorhandenen Speicher: `DokArt` in `src/types.ts` und `DOK_ARTEN` erweitern,
  Daten in `dokument.daten`, Speichern über `onSpeichern` wie in `src/components/Beziehungsbaum.tsx`
  (Autospeichern, Titel im Kopf editierbar). Einhängen in `App.tsx` bei `ansicht.art === 'dok'`.
  Anlegen über den Dialog „Neue Karte“ → „Werkzeuge“ (erscheint dort automatisch aus `DOK_ARTEN`).
- **Testen** mit eigenem Port und eigener Testwelt, nie mit den echten Kampagnendaten:
  `PORT=518x WELTENBUCH_DATA=<scratch-ordner> npm run dev`. Vorher `npm install` (Worktrees haben kein `node_modules`).
- Fertig heißt: `npx tsc --noEmit -p .` und `npm run build` ohne Fehler, im Browser ausprobiert, eigene Zeilen in
  `docs/BAUPLAN.md` auf ✅ gesetzt, Commit mit Co-Authored-By-Zeile.
- Keine Texte, Vorlagen oder Marken von vvd übernehmen. UI und Bezeichner auf Deutsch.
- Gemeinsam vereinbarte Felder: `meta.verborgen?: boolean` (Karte nicht im Wiki), `meta.angeheftet?: boolean` (oben in der Seitenleiste).

## A · Arbeitsfläche  (Port 5181)
- Kontextmenü (Rechtsklick) auf Karten, Dokumente und Ordner in der Seitenleiste: Öffnen, In neuem Tab öffnen,
  Umbenennen, Duplizieren, In Ordner verschieben, Anheften (`meta.angeheftet`), Vor Wiki verbergen (`meta.verborgen`), Löschen.
- Ordner umbenennen und löschen (Server-Route nötig).
- Löschen mit „Rückgängig“-Leiste (Wiederherstellen aus `.papierkorb`, Server-Route nötig) und Papierkorb-Ansicht.
- Mehrfachauswahl (Strg/Umschalt-Klick) für Verschieben und Löschen.
- Tabs oben im Inhaltsbereich und geteilte Ansicht (zwei Dokumente nebeneinander).
- Startseite der Welt: zuletzt geöffnet, angeheftet, Schnellzugriff auf Werkzeuge.
- Schmale Fenster: Seitenleiste ein-/ausklappbar.

## B · Zeitstrahl  (Port 5182)
- Neues Werkzeug `zeitstrahl`. Einträge: Ereignis (Zeitpunkt) und Zeitraum (Epoche), optional mit Karte verknüpft
  (Ereignis-Karten mit Datum-Eigenschaft können übernommen werden), Farbe, Spur/Zeile.
- Zoombar und verschiebbar, Auswahl- und Handwerkzeug, Einträge ziehen.
- Einstellungen: Genauigkeit (Jahr/Monat/Tag), Datumsbereich, eigene Jahreszählung und Zeitalter, eigene Monate
  (Name, Tage), Wochentage, Monde (Zyklus), Banner/Epochen-Bänder.
- Kalenderansicht für einen Monat des eigenen Kalenders.
- Karten zeigen, auf welchem Zeitstrahl sie vorkommen.

## C · Welt-Graph  (Port 5183)
- Neue Ansicht (kein Dokument, z. B. Knopf in der Kopfzeile): alle Karten als Knoten, Kanten aus `[[Links]]`,
  Verweis-Eigenschaften und Beziehungsbäumen. Kraftbasiertes Layout ohne neue schwere Abhängigkeit.
- Farbe nach Kartentyp, Filter nach Typ/Ordner/Tag, Suche, Klick öffnet Karte, Fokus auf Nachbarn einer Karte.

## D · Bildkarte  (Port 5184)
- Neues Werkzeug `bildkarte`: eigenes Bild hochladen (vorhandene Route `bilder`), zoomen/verschieben.
- Pins (Symbol, Farbe, Beschriftung) und Zonen (Polygone, halbtransparent), jeweils mit Karte verknüpfbar.
- Ebenen ein-/ausblenden, Liste aller Markierungen, Klick öffnet Karte. Ort-Karten zeigen „Auf Karte …“.

## E · Leinwand und Notizen  (Port 5185)
- Neues Werkzeug `leinwand`: unendliches Whiteboard mit Stift, Notizzetteln, Text, Formen, Pfeilen/Verbindern,
  Rahmen, Bildern und Karten-Kacheln (Vorschau einer Karte). Auswahl, Verschieben, Größe ändern, Rückgängig.
- Werkzeug `notizen`: schnelle Notizzettel-Sammlung (Liste/Raster, Farben, anheften).

## F · 5e Charakterbogen und Wertblock  (Port 5186)
- Werkzeug `charakterbogen5e`: Attribute mit Modifikatoren, Übungsbonus, Rettungswürfe, Fertigkeiten, TP, RK,
  Initiative, Bewegung, Angriffe, Zauber (Plätze, Liste), Ausrüstung, Merkmale. Automatisch berechnete Werte.
- Werkzeug `wertblock5e`: klassischer Monster-Wertblock (Eigenschaften, Aktionen, Reaktionen, legendäre Aktionen),
  Ansicht im Wertblock-Stil plus Bearbeiten. Nur eigene Texte, keine SRD-Monster kopieren.
- Optional mit einer Charakter-Karte verknüpfen.

## G · Kartenmaler (2D)  (Port 5187)
- Werkzeug `kartenmaler`: Raster/Canvas, Gelände-Pinsel (Meer, Grasland, Acker, Wüste, Ödland, Wald, Nadelwald,
  Dschungel, Sumpf, Tundra, Gebirge), Pinselgröße, Radierer, Füllen.
- Flüsse und Wege als Linien, Pins und Regionen mit Beschriftung, Ebenen, Maßstab, Größenvorgaben (Insel/Land/Kontinent/eigene).
- Speicherung kompakt (z. B. lauflängenkodiertes Raster in `daten`). Export als PNG. Keine 3D-Ansicht.

## H · Wiki-Ansicht und Karten-Extras  (Port 5188)
- Lesemodus für Mitspieler: eigene Route (z. B. `#/wiki/<Welt>`), nur Karten ohne `meta.verborgen`, Navigation,
  Suche, keine Bearbeitungsknöpfe. Abschnitte einzeln verbergbar (z. B. Abschnittstitel mit Markierung „GM“).
- Auge-Symbol in der Kartenansicht zum Umschalten von `meta.verborgen`.
- Eigene Kartentypen pro Welt (Name, Symbol, Untertypen), gespeichert z. B. in `.typen.json`.
- Statischer HTML-Export des Wikis in einen Ordner.

## J · Blöcke in Karten einbetten  (später, nach A–G)
- In einer Karte Blöcke einfügen, die Werkzeug-Dokumente anzeigen (Zeitstrahl, Beziehungsbaum, Bildkarte,
  Leinwand, Wertblock …) sowie Medien- und Notizblöcke. Setzt voraus, dass die Werkzeuge zusammengeführt sind.

---

# Nacharbeiten nach dem Zusammenführen (Stand 10.12.2026)

A–H sind in `feat/grundversion` zusammengeführt. Typprüfung und Build laufen fehlerfrei, alle acht Werkzeuge
öffnen ohne Konsolenfehler, die Panax-Welt lädt (120 Karten). Offen sind diese kleinen Aufgaben.
Sie arbeiten **direkt auf `feat/grundversion` im Hauptordner** – deshalb **nacheinander** ausführen, nicht gleichzeitig.
Testen immer mit `PORT=519x WELTENBUCH_DATA=<Scratch-Ordner> npm run dev`, nie mit `welten/Panax` schreiben.

## K1 · Kleinfehler ✅
Erledigt: Fenstertitel folgt der Ansicht (App.tsx), leerer Beziehungsbaum öffnet den Einrichtungsdialog, alle Werkzeuge nutzen `useAutoSpeichern` mit dem normalisierten Anfangsstand als Vergleich – kein Speichern beim bloßen Öffnen.
- Nach dem Wiki (`#/wiki/<Welt>`) bleibt der Fenstertitel „<Welt> – Wiki“ stehen, auch in der normalen Ansicht → Titel zurücksetzen bzw. passend zur Ansicht setzen.
- Ein Beziehungsbaum ohne Beziehungsarten (z. B. leere `daten`) lässt sich nicht verbinden → in `baumDaten` Standardarten ergänzen oder Einrichtungsdialog anbieten.
- Prüfen, ob die anderen Werkzeuge beim Öffnen mit leeren `daten` sofort speichern, obwohl nichts geändert wurde („● ungespeichert“ direkt nach dem Öffnen) – nur speichern, wenn sich etwas geändert hat.

## K2 · Zeitstrahl fertig testen ✅
Erledigt: Einstellungsdialog, Kalenderansicht, Ziehen (Eintrag, Spurwechsel, Ende-Griff), Karten übernehmen und der Abschnitt „Im Zeitstrahl“ auf Karten im Browser getestet. Behoben: „+ Erstes Ereignis“ reagierte nicht (Fläche fing den Zeiger), Zahlenfelder ließen sich nicht leeren (z. B. „-200“ tippen), Kartendaten ohne Zeitalter-Kürzel lagen ein Jahr daneben (jetzt gilt das jüngste Zeitalter, „… vor AR“ wird gelesen), Achsenbeschriftung über Zeitaltergrenzen („200 AR“ vor „500 NZ“), letztes Zeitalter endete auf der Achse zu früh, Jahressprung im Kalender rechnete fest mit 12 Monaten, Kalender lag unter dem Seitenpanel, vertauschter Bereich/zu großer Wochenversatz beim Übernehmen.
Bekannt, nicht geändert: Dicht beieinander liegende Ereignisse in derselben Spur überdecken sich in der Beschriftung (hineinzoomen oder Spur wechseln).

Die Zeitstrahl-Sitzung hat Einstellungsdialog, Kalenderansicht, Ziehen von Einträgen und den Abschnitt auf den Karten nicht im Browser getestet. Durchtesten und Fehler beheben.

## K3 · Gesamttest der Arbeitsfläche mit allen Werkzeugen ✅
Erledigt: alle acht Werkzeuge über „Neue Karte → Werkzeuge“ angelegt, Kontextmenü (Umbenennen, Duplizieren, Verschieben, Löschen + Rückgängig, Papierkorb), Tabs und geteilte Ansicht, Welt-Graph mit Baum-Kanten, Wiki-Export (Links, GM-Abschnitt ausgeblendet) und Fensterbreiten 600/800/1300 px im Browser getestet. Behoben: dasselbe Dokument links und rechts in der geteilten Ansicht überschrieb sich gegenseitig (rechts steht jetzt ein Hinweis), Tabwechsel innerhalb von 0,7 s nach einer Änderung verwarf sie (`useAutoSpeichern` sichert beim Schließen sofort, gelöschte Dokumente ausgenommen), Kopfzeilen der Werkzeuge und die schwebende Werkzeugleiste liefen bei schmalen Flächen aus dem Bild (brechen jetzt um), App-Kopfzeile zwischen 760 und 1000 px ließ die Seite seitlich rollen, Rückgängig-Leiste blieb nach Wiederherstellen aus der Papierkorb-Ansicht stehen, Papierkorb zeigt das Symbol des Werkzeugs, Welt-Graph zeichnete Link+Baum-Kanten bei ausgeblendeten Links weiter als Link.
Bekannt, nicht geändert: Bei schmalen Fenstern verdecken Gelände- und Ebenen-Panel des Kartenmalers sowie das Ebenen-Panel der Bildkarte einen Großteil der Fläche. Neu hinzugefügte Personen im Beziehungsbaum landen übereinander.

Ursprüngliche Aufgabe: Durchspielen und Fehler beheben: jedes Werkzeug über „Neue Karte → Werkzeuge“ anlegen; Kontextmenü auf Dokumenten (Umbenennen, Duplizieren, Verschieben, Löschen + Rückgängig, Papierkorb); Werkzeuge in Tabs und in der geteilten Ansicht; Welt-Graph mit Beziehungsbaum-Kanten; Wiki-Export; schmales Fenster.

## K4 · Ladezeit: Werkzeuge nachladen ✅
Erledigt: Die acht Werkzeuge und der Welt-Graph (`App.tsx`) sowie der Wiki-Lesemodus (`main.tsx`) werden mit `React.lazy` + `Suspense` nachgeladen („Wird geladen …“ als Platzhalter). `wikiAdresse` liegt jetzt in `src/wiki.ts`, damit `main.tsx` die Wiki-Komponente nicht fest einbindet. Start-Chunk 593 kB → 426 kB (gzip 181 → 134 kB), die Build-Warnung ist weg; jedes Werkzeug ist ein eigener Chunk mit eigenem CSS. Im Build (`npm start`) getestet: alle acht Werkzeuge, Welt-Graph, Karte, Wiki (auch direkt per Adresse aufgerufen) laden ohne Konsolenfehler.
Bekannt, nicht geändert: Im Start-Chunk bleiben die Hilfsmodule der Werkzeuge (`baum.ts`, `zeitstrahl.ts`, `bildkarte.ts`, `kartenmaler.ts`), weil die Kartenansicht sie für „Im Zeitstrahl“, „Auf Karte …“ usw. braucht.

Ursprüngliche Aufgabe: Der Build warnt vor einem 590-kB-Bundle. Werkzeug-Komponenten, Welt-Graph und Wiki mit `React.lazy` + `Suspense` nachladen, so dass der Start-Chunk deutlich kleiner wird.

## K5 · README aktualisieren ✅
Erledigt: `README.md` beschreibt jetzt Start/Build (`dev`, `build`, `start`, `import`, `PORT`, `WELTENBUCH_DATA`), Arbeitsfläche, Karten, alle acht Werkzeuge, Welt-Graph, Wiki und Export, Tastenkürzel (aus den Tastatur-Handlern im Code) und die Datenablage (Kartenformat, `.wb.json`, `.papierkorb`, `.bilder`, `.vorlagen`, `.typen.json`, `.export`). Keine Kampagnendaten genannt.

Ursprüngliche Aufgabe: `README.md` beschreibt nur die Grundversion. Funktionen, Werkzeuge, Tastenkürzel, Datenablage (`.wb.json`, `.papierkorb`, `.bilder`, `.vorlagen`, `.typen.json`) und Start/Build ergänzen. Keine privaten Kampagnendaten nennen.

## J · Blöcke in Karten einbetten ✅
Erledigt: Blöcke als eigene Zeilen im Kartentext (`src/bloecke.ts`): `{{dok:<id>}}` für Werkzeug-Dokumente, `{{medien:<Datei oder URL>|<Unterschrift>}}` für Bild/Video/Ton/YouTube, `:::notiz|tipp|warnung|zitat <Titel>` … `:::` für Hinweiskästen; in ```-Codeblöcken wird nichts erkannt. Anzeige in `Bloecke.tsx` (Kartenansicht, Wiki, Export), schreibgeschützte Vorschauen aller acht Werkzeuge in `DokVorschau.tsx` (eigener, nachgeladener Chunk; reines SVG/HTML, damit auch der statische Export sie zeigt) mit „Öffnen ↗“ – bearbeitet wird nur im Werkzeug, so gibt es nie zwei Stände eines Dokuments. Editor: „+ Block“ unter jedem Abschnitt (`BlockEinfuegen.tsx`), fügt hinter der Zeile mit der Schreibmarke ein; Medien-Dialog lädt Bilder hoch oder nimmt eine Adresse. Umbenennen/Verschieben eines Dokuments oder seines Ordners passt die `{{dok:…}}`-Zeilen aller Karten an. Wiki/Export: vor dem Wiki verborgene Dokumente und fehlende Dokumente fallen weg, Namen verborgener Karten in Vorschauen werden zu „…“, eingebettete Bilder kommen mit in den Export.
Im Browser getestet (Testwelt, Port 5191): alle acht Vorschauen, Hinweise, Medien, fehlendes Dokument, Öffnen, Einfügen per Dialog (auch Enter im Dialog speichert die Karte nicht), Umbenennen von Dokument und Ordner, Wiki und Export.
Bekannt, nicht geändert: Vorschauen zeigen beim Beziehungsbaum nur das erste Blatt und bei Notizen höchstens neun Zettel; dicht liegende Zeitstrahl-Einträge überdecken sich in der Beschriftung. Videos und Ton lassen sich nicht hochladen (der Server nimmt nur Bilder an), nur per Adresse einbinden. Nach dem Schließen eines Block-Dialogs greift Strg+S erst wieder, wenn ein Feld im Editor den Fokus hat.
