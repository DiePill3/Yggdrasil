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
Bekannt, nicht geändert: ~~Dicht beieinander liegende Ereignisse in derselben Spur überdecken sich in der Beschriftung (hineinzoomen oder Spur wechseln).~~ (behoben in L1)

Ursprüngliche Aufgabe: Die Zeitstrahl-Sitzung hat Einstellungsdialog, Kalenderansicht, Ziehen von Einträgen und den Abschnitt auf den Karten nicht im Browser getestet. Durchtesten und Fehler beheben.

## K3 · Gesamttest der Arbeitsfläche mit allen Werkzeugen ✅
Erledigt: alle acht Werkzeuge über „Neue Karte → Werkzeuge“ angelegt, Kontextmenü (Umbenennen, Duplizieren, Verschieben, Löschen + Rückgängig, Papierkorb), Tabs und geteilte Ansicht, Welt-Graph mit Baum-Kanten, Wiki-Export (Links, GM-Abschnitt ausgeblendet) und Fensterbreiten 600/800/1300 px im Browser getestet. Behoben: dasselbe Dokument links und rechts in der geteilten Ansicht überschrieb sich gegenseitig (rechts steht jetzt ein Hinweis), Tabwechsel innerhalb von 0,7 s nach einer Änderung verwarf sie (`useAutoSpeichern` sichert beim Schließen sofort, gelöschte Dokumente ausgenommen), Kopfzeilen der Werkzeuge und die schwebende Werkzeugleiste liefen bei schmalen Flächen aus dem Bild (brechen jetzt um), App-Kopfzeile zwischen 760 und 1000 px ließ die Seite seitlich rollen, Rückgängig-Leiste blieb nach Wiederherstellen aus der Papierkorb-Ansicht stehen, Papierkorb zeigt das Symbol des Werkzeugs, Welt-Graph zeichnete Link+Baum-Kanten bei ausgeblendeten Links weiter als Link.
Bekannt, nicht geändert: ~~Bei schmalen Fenstern verdecken Gelände- und Ebenen-Panel des Kartenmalers sowie das Ebenen-Panel der Bildkarte einen Großteil der Fläche.~~ (behoben in L3) ~~Neu hinzugefügte Personen im Beziehungsbaum landen übereinander.~~ (behoben in L2)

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
Bekannt, nicht geändert: ~~Vorschauen zeigen beim Beziehungsbaum nur das erste Blatt und bei Notizen höchstens neun Zettel~~ (behoben in L5); ~~dicht liegende Zeitstrahl-Einträge überdecken sich in der Beschriftung.~~ (behoben in L1) ~~Videos und Ton lassen sich nicht hochladen (der Server nimmt nur Bilder an), nur per Adresse einbinden.~~ (behoben in L6) ~~Nach dem Schließen eines Block-Dialogs greift Strg+S erst wieder, wenn ein Feld im Editor den Fokus hat.~~ (behoben in L4)

---

# Nächste Pakete (Stand 10.12.2026)

Gesammelt aus allen „Bekannt, nicht geändert“-Hinweisen oben und den ⬜-Zeilen in `BAUPLAN.md`.
**Spar-Regeln:** Jede Sitzung liest nur die genannten Dateien (nicht CLAUDE.md-Aufbau erneut erkunden), testet nur
das Geänderte im Browser, kein Gesamttest. Nacheinander auf `feat/grundversion`, Testdaten wie oben (Port 519x, Scratch-Ordner).
Pakete mit gleichen Dateien stehen nebeneinander, damit eine Sitzung sie bei Bedarf zusammen erledigen kann.

## Fehler

### L1 · Zeitstrahl: überlappende Beschriftungen ✅
Erledigt: `nachbarAbstaende` in `src/zeitstrahl.ts` liefert je Ereignis den Abstand zum Nachbarn in derselben Spur.
Werkzeug: Beschriftung wird bis zur nächsten Raute gekürzt (…), unter ~70 px bleibt nur die Raute; bei Hover und Auswahl
voll und deckend. Vorschau: dieselbe Kürzung (mit „…“); am rechten Rand links vom Punkt, ohne den Vorgänger zu überdecken;
Zeitraum-Balken liegen in Spuren mit Ereignissen darunter statt darüber. Im Browser getestet (Testwelt, Port 5192).
Ursprüngliche Aufgabe: Dateien: `src/components/ZeitstrahlTeile.tsx` (ggf. `Zeitstrahl.tsx`), `src/components/DokVorschau.tsx` (Zeitstrahl-Teil).
Dicht liegende Ereignisse in derselben Spur überdecken sich in der Beschriftung – Beschriftungen bei Kollision versetzen
oder kürzen. Dieselbe Regel in der Vorschau anwenden.

### L2 · Beziehungsbaum: neue Personen landen übereinander ✅
Erledigt: `freiePosition` in `src/baum.ts` sucht ab der Mitte der sichtbaren Fläche in Rasterringen die nächste Stelle,
die keinen Knoten berührt (24 px Luft, waagerecht bevorzugt, rechts vor links). `knotenNeu` in `Beziehungsbaum.tsx`
bestimmt die Stelle im State-Updater, so sehen sich auch schnell hintereinander Hinzugefügte; gilt für Personen, Notizen
und Text. Der alte 24-px-Versatz (Zähler je Dialog) ist weg. Im Browser getestet (Testwelt, Port 5193): sechs Personen
in zwei Dialogrunden plus Notiz und Text, keine Überlappung.
Ursprüngliche Aufgabe: Dateien: `src/components/Beziehungsbaum.tsx`, `src/baum.ts`.
Neue Person an eine freie Stelle setzen (z. B. neben die letzte bzw. in die Mitte der sichtbaren Fläche mit Versatz).

### L3 · Schmale Fenster: Panels verdecken Kartenmaler und Bildkarte ✅
Erledigt: `useSchmal` (`src/components/useSchmal.ts`) misst per ResizeObserver die Breite der Zeichenfläche (nicht des
Fensters, die Seitenleiste zählt mit); unter 640 px gilt sie als schmal, bei jedem Wechsel werden die Panels passend
ein- bzw. ausgeklappt. Kartenmaler: Gelände-Palette klappt zur schmalen Farbleiste (Farbfelder + „Ø n“) ein, Ebenen-Panel
zum Knopf „☰ Ebenen“; beide haben eigene Ein-/Ausklapp-Knöpfe, eine Auswahl öffnet das Eigenschaften-Panel immer.
Bildkarte: Liste startet schmal eingeklappt (Knopf ☰ oben links, « in der Liste), Liste und Eigenschaften-Panel erscheinen
schmal nie gleichzeitig, beide etwas schmaler. Im Browser getestet (Testwelt, Port 5194, 800 und 1280 px Breite).
Ursprüngliche Aufgabe: Dateien: `src/styles/kartenmaler.css`, `src/styles/bildkarte.css` (+ Einklapp-Knopf in `Kartenmaler.tsx`/`Bildkarte.tsx`).
Gelände-/Ebenen-Panel unter ~800 px einklappbar machen oder als schmale Leiste zeigen.

### L4 · Strg+S nach Block-Dialog ✅
Erledigt: Ursache war, dass Strg+S am `onKeyDown` des Editor-Formulars hängt und nach dem Schließen eines Dialogs der
Fokus auf `body` lag. `BlockEinfuegen` meldet jetzt `onFertig` beim Schließen (✕, Abbrechen, Escape, Klick daneben);
`CardEditor` merkt sich die Textfelder der Abschnitte (`feldRef` an `AutoText`) und fokussiert das Feld des Abschnitts.
Nach dem Einfügen (auch Hinweis-Kästen ohne Dialog) steht die Schreibmarke direkt hinter dem neuen Block. Im Browser
getestet (Testwelt, Port 5195): Medien-Dialog mit Escape geschlossen → Fokus im Textfeld, Editor bleibt offen;
Medien eingefügt → Strg+S speichert sofort, Block steht in der Datei.
Ursprüngliche Aufgabe: Dateien: `src/components/BlockEinfuegen.tsx`, `src/components/CardEditor.tsx`.
Nach dem Schließen eines Block-Dialogs den Fokus in den Editor zurückgeben, damit Strg+S sofort greift.

### L5 · Vorschauen vollständiger ✅
Erledigt: Beziehungsbaum-Vorschau mit mehreren Blättern zeigt Reiter (Blattname + Anzahl Knoten), gestartet wird mit
dem ersten nicht leeren Blatt; leere Blätter melden das. Die Reiter sind Radio-Knöpfe mit CSS (`.blk-blaetter` in
`bloecke.css`), funktionieren also auch im statischen Wiki-Export ohne JavaScript; die Gruppe heißt je Vorschau
eindeutig (`useId`). Notizen zeigten „+ n weitere“ schon; zusätzlich zeigt der 5e-Charakterbogen „+ n weitere“ bei mehr
als fünf Angriffen. Im Browser getestet (Testwelt, Port 5196): Blattwechsel, leeres Blatt, 12 Zettel → „+ 3 weitere“,
statisches Markup enthält Reiter mit vorgewähltem Blatt.
Ursprüngliche Aufgabe: Datei: `src/components/DokVorschau.tsx`.
Beziehungsbaum-Vorschau: Blatt-Auswahl oder Hinweis „+ n weitere Blätter“. Notizen-Vorschau: Hinweis „+ n weitere“ statt stillem Abschneiden.

### L6 · Video und Ton hochladen ✅
Erledigt: Route `bilder` nimmt Video (MP4, WEBM, OGV, MOV) und Ton (MP3, OGG, OGA, WAV, M4A, FLAC) als Rohdaten an
(`POST …/bilder?name=<Datei>`, `saveMedium` in `server/store.mjs`): Art nach Endung (Browser melden etwa bei WAV/M4A
uneinheitliche MIME-Typen), Datenstrom direkt auf die Platte, höchstens 200 MB (`MEDIEN_MAX`, Abbruch per
Content-Length oder beim Mitzählen, halbe Datei wird gelöscht). Bilder gehen unverändert als data:-URL. Ausliefern
für alle Dateien aus `.bilder` jetzt gestreamt mit `Accept-Ranges`/206/416 (`sendeMedium`), damit Spulen geht;
`readImage` ist entfallen. Medien-Dialog: „📁 Datei hochladen“ nimmt Bild, Video und Ton, prüft Endung und Größe
vorher, dieselbe Datei lässt sich erneut wählen. Dateien liegen weiter in `.bilder` und kommen so auch in den Wiki-Export.
Getestet (Testwelt, Port 5197): Upload per curl (WAV, falsche Endung, leere Datei, `../` im Namen, 300 MB laut Kopf,
210 MB gestreamt ohne Länge), Range/HEAD/416, Bild-Upload wie bisher; im Browser WebM und WAV über den Dialog
hochgeladen, gespeichert, abgespielt und gespult.
Ursprüngliche Aufgabe: Dateien: `server/index.mjs`, `server/store.mjs` (Route `bilder`), Medien-Dialog in `src/components/BlockEinfuegen.tsx`.
Upload auch für gängige Video-/Tonformate zulassen (Größenbegrenzung), Medien-Dialog nimmt sie an.

### L7 · Doku aufräumen (sehr klein) ✅
Erledigt: In `BAUPLAN.md` → „Reihenfolge“ tragen 2, 3, 7, 8 und 9 jetzt ✅. Der alte Auftragssatz bei K2 ist als
„Ursprüngliche Aufgabe:“ gekennzeichnet. Die „Bekannt, nicht geändert“-Hinweise bei K2, K3 und J, die L1–L3 behoben
haben, sind durchgestrichen mit Verweis auf das Paket (wie schon bei L4–L6).
Ursprüngliche Aufgabe: Dateien: `docs/BAUPLAN.md`, `docs/AUFGABEN.md`.
In „Reihenfolge“ fehlen ✅ bei 2, 3, 7, 8, 9, obwohl die Tabellen sie als fertig führen. Bei K2 steht noch der alte
Auftragssatz („… nicht im Browser getestet“) ohne „Ursprüngliche Aufgabe:“-Kennzeichnung. Erledigte L-Pakete hier abhaken.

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
Seit N3.d gehört auch `ohneNurDm` (Werkzeug-Daten „nur DM“) dazu.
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

**Teilaufgaben** (`N1.a`, `N1.b` …) sind so geschnitten, dass jede allein in einer kurzen Sitzung passt:
„Übernimm N2.b“. Jede nennt ihre Dateien und baut nur auf den davor genannten Teilaufgaben auf.
Reihenfolge: **N1 → N2 → N3 → N4 → N5**. N6–N9 hängen nicht davon ab. **N10** braucht N3 und N7. **N11** braucht N3.

## N1 · Im Netz erreichbar und geschützt ✅
Erledigt: `WELTENBUCH_HOST` (Standard `127.0.0.1`). `server/zugang.mjs`: Passwort aus `WELTENBUCH_PASSWORT` oder
`<Daten>/.zugang.json` (scrypt-Hash, `npm run passwort -- <Passwort>`; Klartext geht auch). Routen `GET/POST/DELETE /api/zugang`
(Stand, Anmelden, Abmelden); Cookie `wb_zugang` = Inhalt `{r:'dm', bis}` + HMAC, Schlüssel aus dem Passwort (neues Passwort
meldet alle ab), 30 Tage, HttpOnly, SameSite=Lax, `Secure` bei `X-Forwarded-Proto: https`; zehn Fehlversuche je Adresse →
15 Minuten Sperre (429). Schutz gilt, sobald ein Passwort gesetzt ist (auch auf `127.0.0.1` hinter einem Reverse-Proxy);
ein nicht lokaler Host ohne Passwort startet nicht. Für N2 liegt die Rolle schon im Cookie (`rolle(req)` in `zugang.mjs`).
Oberfläche: `main.tsx` fragt `/api/zugang` vor dem ersten Laden; `Anmelden.tsx` (nachgeladen, eigenes CSS) legt sich bei
einem späteren 401 (Event `weltenbuch:abgemeldet` aus `api.ts`) über die Arbeitsfläche, offene Änderungen bleiben erhalten.
README-Abschnitt „Auf Server/NAS betreiben“. Getestet (Testwelt, Port 5198/5199): curl (401 ohne/mit verfälschtem Cookie,
Anmelden, Abmelden, Sperre, Bilder geschützt, lokal ohne Passwort offen, Start ohne Passwort im Netz verweigert), im Browser
Anmelden mit falschem und richtigem Passwort sowie Ablauf während der Arbeit.
Bekannt, nicht geändert: ~~Kein Abmelden-Knopf in der Oberfläche.~~ (nachgereicht: „🔒 Abmelden“ in der Kopfzeile, `AbmeldenKnopf.tsx`, nur mit Passwort sichtbar, lädt danach neu) Nach erneuter Anmeldung wird die
abgelehnte Anfrage nicht wiederholt (z. B. Papierkorb bleibt bei „Lade …“, Fehlerleiste „Bitte anmelden“ bis zum Wegklicken).
Ursprüngliche Aufgabe: Heute lauscht der Server fest auf `127.0.0.1` (`server/index.mjs`, Zeile 32) und hat keinen Zugangsschutz.
- **N1.a** Host per Umgebungsvariable `WELTENBUCH_HOST` (Standard bleibt `127.0.0.1`). Datei: `server/index.mjs`.
- **N1.b** DM-Zugang: Passwort aus Umgebungsvariable oder `<Daten>/.zugang.json`, Anmeldung setzt ein Cookie. Ohne gültiges
  Cookie lehnt der Server alle `/api`-Routen ab, solange der Host nicht `127.0.0.1` ist. Dateien: `server/index.mjs`, neue `server/zugang.mjs`.
- **N1.c** Anmeldeseite (kleine eigene Komponente, nachgeladen). Dateien: `src/main.tsx`, neue `src/components/Anmelden.tsx`.
- **N1.d** README-Abschnitt „Auf Server/NAS betreiben“ (Host, Passwort, HTTPS über Reverse-Proxy). Datei: `README.md`.

## N2 · Rollen DM und Spieler ✅
Erledigt: `server/spieler.mjs` (neu) hält die Spieler je Welt in `.spieler.json` (`{id, name, schluessel, charakter?}`,
Schlüssel 24 Zufallsbytes) mit Routen `GET/PUT/DELETE /api/welten/:w/spieler` (nur DM; `PUT` mit `neuerSchluessel: true`
macht den alten Link ungültig). `zugang.mjs`: `sitzung(req)` ersetzt `rolle(req)` und liefert `{rolle:'dm'}`,
`{rolle:'spieler', welt, spieler}` oder null; `POST /api/zugang {welt, schluessel}` meldet per Einladungslink an (Cookie
`{r:'spieler', w, s, k}`, `k` = Fingerabdruck des Schlüssels – neuer Link oder Entfernen meldet sofort ab; Fehlversuche
zählen wie beim Passwort). Ohne Passwort ist weiterhin jeder DM, außer er hat einen Einladungslink geöffnet (Schlüssel
fürs Cookie dann zufällig je Serverstart). Server-Filter `weltFuerSpieler`: Wiki-Regeln aus `src/wiki.ts` nach `.mjs`
übertragen (verborgene Karten, GM-Abschnitte, `meta.gm`/`hinweise`, Verweise auf Verborgenes, verborgene Dokumente,
Ordner nur mit Sichtbarem), in Werkzeug-Daten wird jeder Text, der genau eine verborgene Karte benennt, zu „…“.
Spieler dürfen nur `GET` auf Weltliste (nur ihre), Welt, `typen` und Bilder, die etwas Sichtbares benutzt – alles
andere 403. Oberfläche: `src/spiel.ts` (Adresse, Einladungslink), `main.tsx` meldet beim Start mit dem Link an und
entfernt den Schlüssel sofort aus Adresse/Verlauf (auch beim Einfügen in einen offenen Tab), Spieler werden von der
Arbeitsfläche zum Spieltisch umgeleitet (Wiki der eigenen Welt bleibt erlaubt); `Anmelden.tsx` nennt am Spieltisch den
Einladungslink. `Spieltisch.tsx` (eigener Chunk, `spieltisch.css`) nutzt `WikiListe`/`WikiStart`/`WikiKarte`, zeigt
Name, „Mein Charakter“ (bei Karten) und Abmelden; für die Spielleitung als Vorschau. `SpielerDialog.tsx` +
`spieler.css`: anlegen (Link wird gleich kopiert bzw. zum Markieren gezeigt), umbenennen, Charakter (Charakter-Karten und
5e-Bögen, Verborgenes markiert), neuer Link, entfernen, Spieltisch-Vorschau; Knopf „🎲 Spieler“ in `App.tsx`.
README-Abschnitt „Spieler einladen“. Getestet (Testwelt, Port 5190 mit / 5191 ohne Passwort): curl (Filter, 403 auf
Schreib- und DM-Routen, fremde Welt, Bilder verborgener Karten 404, falscher Schlüssel, neuer Link/Entfernen meldet ab,
ohne Passwort), im Browser Dialog, Vorschau, Einladungslink, Umleitung, Abmelden, ungültiger Link.
Bekannt, nicht geändert: `[[Links]]` auf verborgene Karten bleiben im sichtbaren Text als Name stehen (wie im Wiki).
Ist ein Charakterbogen (Dokument) zugeordnet, zeigt der Spieltisch ihn noch nicht (N4.a). Die Zwischenablage geht nur
über HTTPS oder auf localhost – sonst bleibt der Link zum Markieren im Dialog stehen.
Ursprüngliche Aufgabe:
- **N2.a** Spieler pro Welt in `.spieler.json`: `{id, name, schluessel, charakter?}` (`charakter` = Karten- oder Dok-ID).
  Server-Routen `/api/welten/:w/spieler` (nur DM). Dateien: `server/store.mjs`, `server/index.mjs`, `src/types.ts`.
- **N2.b** Einladungslink `#/spiel/<Welt>?s=<schluessel>` meldet einen Spieler an (Cookie mit Rolle „spieler“). Datei: `server/zugang.mjs`.
- **N2.c** Server-Filter für Spieler: nur lesen, nur Karten ohne `meta.verborgen`, GM-Abschnitte entfernt (Regeln aus dem Wiki
  wiederverwenden), alle Schreibrouten gesperrt außer denen aus N4. Dateien: `server/index.mjs`, ggf. `server/store.mjs`.
- **N2.d** Spieler-Verwaltung im DM: Dialog „Spieler“ (anlegen, Link kopieren, Charakter zuordnen, entfernen).
  Dateien: neue `src/components/SpielerDialog.tsx`, Knopf in `App.tsx`.
- **N2.e** Spieleroberfläche `#/spiel/<Welt>` als eigener nachgeladener Chunk; baut auf den Wiki-Komponenten auf
  (`Wiki.tsx`, `WikiKarte.tsx`), ohne Bearbeitungsknöpfe. Dateien: `src/main.tsx`, neue `src/components/Spieltisch.tsx`, `src/styles/spieltisch.css`.

## N3 · Karte für Spieler freigeben (statt Owlbear Rodeo) ✅
Erledigt (a–c): `store.mjs` hält die gezeigte Karte in `<Welt>/.tisch.json` (`{gezeigt, seit}`, `tischLesen`/`tischSchreiben`);
Umbenennen/Verschieben eines Dokuments (`saveDokument`) oder Ordners (`ordnerUmbenennen`) zieht die ID mit (`tischUmziehen`).
Route `GET/PUT /api/welten/:w/tisch`: DM schreibt (unbekanntes Dokument 404), `GET` liefert das Dokument gleich mit;
Spieler bekommen es aus der gefilterten Welt (`spielerAnfrage`), also nur, wenn es nicht verborgen ist, mit „…“ für
verborgene Karten – sonst `gezeigt: null`; `PUT` als Spieler 403. Oberfläche: `ZeigenKnopf.tsx` (+ `zeigen.css`)
„📣 Den Spielern zeigen“ / „Wird gezeigt“ (+ ↗ Vorschau) in den Kopfzeilen von Bildkarte und Kartenmaler, ⚠️ bei vor
dem Wiki verborgenen Dokumenten. Spieltisch: Adresse `#/spiel/<Welt>/~karte`, Knopf „🗺️ Gezeigte Karte“ in der Kopfzeile
und Hinweis auf der Startseite; `ZoomFlaeche.tsx` (Mausrad/Zwei-Finger um den Zeiger, Ziehen, Doppelklick bzw. ⟲ setzt
zurück, je Karte neu) um `DokVorschau`. Abfrage alle 3 s per `setTimeout`, nur bei sichtbarem Tab; neu gezeigte Karte →
Spieltisch springt dorthin; in der DM-Vorschau zählt eine verborgene Karte wie nicht gezeigt. Nebenbei: Bildkarten-Vorschau
nannte bei Pins/Zonen ohne Beschriftung den Namen einer verborgenen Karte (auch im Wiki) – jetzt „…“.
Getestet (Testwelt, Port 5189, ohne Passwort): curl als DM und Spieler (Filter, verborgenes Dokument, 403, 404, `../`,
Umbenennen und Ordnerwechsel), im Browser Knopf in beiden Werkzeugen, Spieltisch als Spieler (Zoom, Ziehen, Wechsel der
Karte, geänderter Pin nach wenigen Sekunden, Ausblenden) und als DM-Vorschau.
Erledigt (d): Feld `nurDm?: boolean` an Ebenen und allen Einträgen (Bildkarte: Pin, Zone; Kartenmaler: Linie, Pin, Region,
Beschriftung). Regel `ohneNurDm` (in `src/wiki.ts`, Abschrift in `server/spieler.mjs`): „nur DM“-Ebenen fallen weg, ebenso
jeder Eintrag mit `nurDm` oder auf so einer Ebene (ohne gültige Ebene zählt die erste). Server: in `weltFuerSpieler` vor
dem Schwärzen, gilt also für Welt und Spieltisch. Browser: `wikiDokument` in `WikiKarte` (Wiki, Export, Spieltisch-Karten)
und für die gezeigte Karte im Spieltisch; die Kartenansicht der Spielleitung zeigt alles. Werkzeuge: 🔓/🔒 je Ebene
(Bildkarte in der Markierungsliste, Kartenmaler im Ebenen-Panel), Haken „🔒 Nur für die Spielleitung“ im Eigenschaften-Panel,
„nur DM“ erscheint halb durchsichtig (Bildkarte zusätzlich gestrichelt), 🔒 in Liste und Ebenen-Auswahl.
Getestet (Testwelt, Port 5189): curl-Weltabfrage als Spieler enthält keinen „nur DM“-Namen und kein `nurDm`, Schalter an
Ebene und Pin speichern und wirken beim Spieler, DM-Vorschau des Spieltischs und Wiki blenden aus, Kartenansicht zeigt alles.
Bekannt, nicht geändert (d): Der PNG-Export des Kartenmalers enthält auch „nur DM“. Die Regel steht zweimal im Code (siehe L8).
Bekannt, nicht geändert: Wegen des 3-s-Zwischenspeichers der Spielerwelt erscheint eine Änderung bei Spielern nach bis zu
etwa 6 s. Eine Beschriftung, die zufällig genau wie eine verborgene Karte heißt, wird nur bei Spielern (Server) zu „…“,
nicht in der DM-Vorschau (siehe L8). Gezeigt werden kann nur eine Karte gleichzeitig.
Ursprüngliche Aufgabe:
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

## N11 · Spieler sehen die Karte in der Editor-Darstellung
Wunsch von Sean-Paul (10.12.2026). Heute zeigt der Spieltisch die gezeigte Karte als vereinfachte Vorschau aus
`DokVorschau.tsx` (Kartenmaler: flache SVG-Farbfelder je Zelle; der Editor zeichnet das Gelände dagegen per Canvas mit
`zellenZeichnen` aus `src/kartenmaler.ts`, schattiert und mit Küstenlinie). Es wird kein PNG übertragen – die Daten kommen
schon heute gefiltert vom Server (N3, „nur DM“ aus N3.d entfernt). Ziel: Spieler sehen dieselbe Darstellung wie die
Spielleitung im Werkzeug, nur schreibgeschützt und nur mit den freigegebenen Teilen.
- **N11.a** Nur-Lesen-Modus im Kartenmaler: Prop (z. B. `nurLesen`), dann ohne Werkzeugleiste, Gelände-Palette, Ebenen- und
  Eigenschaften-Panel, Rückgängig, Titelfeld, PNG/Zeigen/Löschen; kein `useAutoSpeichern` (Spieler dürfen nicht speichern,
  der Server lehnt es mit 403 ab). Verschieben und Zoomen, Maßstab bleiben. Datei: `src/components/Kartenmaler.tsx`.
- **N11.b** Dasselbe für die Bildkarte (Bild, Pins, Zonen in Editor-Optik, ohne Liste/Panel/Werkzeuge). Datei: `src/components/Bildkarte.tsx`.
- **N11.c** Spieltisch nutzt bei Bildkarte und Kartenmaler diesen Modus statt `DokVorschau` + `ZoomFlaeche`, mit den
  gefilterten Daten aus `/tisch` (Spieler: vom Server, DM-Vorschau: `wikiDokument`). Die Werkzeuge als nachgeladene Chunks
  (`React.lazy`), damit der Spieltisch klein bleibt. Kommt neuer Stand per Abfrage, Ansicht (Zoom/Ausschnitt) behalten.
  Datei: `src/components/Spieltisch.tsx`.
- **N11.d** Doppelklick auf einen Pin mit verknüpfter Karte öffnet sie im Spieltisch, wenn sie für Spieler sichtbar ist
  (Namen verborgener Karten sind dort schon „…“). Gleiche Dateien.
- **N11.e** Optional: Der PNG-Export des Kartenmalers bekommt die Wahl „wie für Spieler“ (ohne „nur DM“, Regel `ohneNurDm`).
  Datei: `src/components/Kartenmaler.tsx`.
Vor dem Start klären: Sollen Wiki und statischer Export ebenfalls die Editor-Darstellung bekommen? Die Vorschauen dort
sind bewusst reines SVG ohne JavaScript (Export, siehe J) – der Canvas des Editors ginge im Export so nicht.

## N12 · Kartenmaler: schönere Darstellung und Ortsgrafiken
Wunsch von Sean-Paul (10.12.2026): Die Darstellung ist zu „pixelig“; Orte wie Städte, Dörfer, Festungen und Dungeons sollen
passende Grafiken bekommen (Festung → Burg, Stadt → viele schöne Häuser, Dorf → ein paar Bauernhöfe …).
Ist-Stand laut Code: Das Gelände ist ein Zellraster, je Zelle ein Quadrat in fester Farbe (4 Farbtöne, Muster wie Bäume oder
Bergstriche nur innerhalb der Zelle), gezeichnet von `zellenZeichnen` (`src/kartenmaler.ts`) auf eine Canvas mit fester
Größe Breite × Höhe × `ZELLE` (10 px); Zoomen vergrößert diese Canvas per CSS-Transform, ohne `devicePixelRatio`. Pins sind
ein Kreis mit frei gewähltem Emoji (`PIN_SYMBOLE`), ohne Angabe, was für ein Ort es ist.
- **N12.a** Schärfe: Canvas in Bildschirmauflösung (Zoom × `devicePixelRatio`) für den sichtbaren Ausschnitt neu zeichnen
  statt das 10-px-Bild hochzuskalieren. Dateien: `src/components/Kartenmaler.tsx`, `src/kartenmaler.ts`.
- **N12.b** Weiche Formen: Grenzen zwischen Geländearten und die Küste als geglättete Konturen statt Zellkanten
  (z. B. Konturen aus dem Raster berechnen und mit `glatterPfad` zeichnen), Muster (Wald, Gebirge, Sumpf …) als kleine
  Symbole über Zellgrenzen hinweg, leichte Schattierung. Speicherformat (`gelaende` als Raster) bleibt. Datei: `src/kartenmaler.ts`.
- **N12.c** Ortsart am Pin: neues Feld `art` (z. B. Stadt, Dorf, Festung, Dungeon, Hafen, Tempel, Turm, Ruine, Höhle),
  Auswahl im Pin-Panel; vorhandene Pins anhand ihres Emojis zuordnen (🏰 → Festung, 🏘️ → Dorf/Stadt …), Emoji bleibt für
  „eigener Pin“. Dateien: `src/kartenmaler.ts`, `src/components/Kartenmaler.tsx`.
- **N12.d** Eigene SVG-Grafiken je Ortsart: Festung als Burg mit Türmen und Mauer, Stadt als Gruppe von Häusern mit
  Dächern (ggf. Stadtmauer), Dorf als wenige Bauernhöfe mit Feldern, Dungeon als Höhleneingang/Treppe, usw. Größe nach
  Bedeutung, wächst mit dem Zoom; Name darunter wie bisher. Nur eigene Grafiken, keine fremden Assets. Neue Datei z. B. `src/ortsgrafiken.ts`.
- **N12.e** Dieselbe Darstellung in Vorschau (`DokVorschau.tsx`), PNG-Export (`pngExport`) und Spieltisch (über N11 bzw.
  die Vorschau). Die Vorschau muss reines SVG bleiben (statischer Export).
- **N12.f** Optional: Die Ortsgrafiken auch als Pin-Art in der Bildkarte. Dateien: `src/bildkarte.ts`, `Bildkarte.tsx`, `DokVorschau.tsx`.
Vor dem Start festlegen (*Entscheidung durch Sean-Paul*): Stil (z. B. handgezeichnete Fantasy-Karte oder schlicht und
flach), und ob die Grafiken selbst gezeichnet werden oder aus einer frei lizenzierten Sammlung kommen (Lizenz prüfen).
Berührt N7 (Stempel-SVGs), N8 (3D-Ansicht, gleiche Geländedaten), N9 (Brücken über die Linien) und N11 (Spieltisch).

Dazu passend für **M1**: Marc pflegt seine Welt in Obsidian. Ein Obsidian-Import (Ordner mit `.md`, `[[Links]]`, Bilder) wäre ein Kandidat – ob er ihn will, wurde nicht gesagt.
