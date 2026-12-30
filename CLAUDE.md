# Yggdrasil – Hinweise für Claude

Lokales Worldbuilding-Werkzeug mit offenem Quellcode (Vorbild: vvd.world), Lizenz MIT + Commons Clause (Verkaufen verboten). UI und Code-Bezeichner auf Deutsch.

## Befehle
- Node liegt unter `C:\Program Files\nodejs` – in Bash vorher `export PATH="/c/Program Files/nodejs:$PATH"`.
- `npm run dev` – Server + Vite-Middleware auf http://127.0.0.1:5178 (Server-Änderungen brauchen Neustart, Frontend lädt heiß nach).
- `npx tsc --noEmit -p .` – Typprüfung · `npm run build` – Typprüfung + Build nach `dist/`.
- `npm run pruefen` – alle Prüfskripte (`pruefen:*`) mit Gesamtergebnis; einzelne: `npm run pruefen -- sicht links`.
- `npm run import -- <datei.md> <Welt> [--ersetzen]` – Markdown-Import.
- `npm run import:obsidian -- <vault-ordner> <Welt> [--ersetzen]` – Obsidian-Import.
- `npm run sicherung -- liste|jetzt|pruefen|welt|alles` – Sicherung und Zurückholen (`docs/NAS.md`).

## Aufbau
- `server/index.mjs` – HTTP-Server. **Alle API-Routen stehen in der Tabelle `server/routen.mjs`** (P23): je Methode und Pfad die erlaubten Rollen (`dm|besitzer|spieler`), alles andere wird abgelehnt. Neue Route = Zeile dort + Fall in `scripts/konten-pruefen.mjs`, sonst scheitert `npm run pruefen:konten`.
- `server/konten.mjs`, `server/besitz.mjs`, `server/kontorouten.mjs` – Benutzerkonten, Besitz an Welten, Umstellung; Oberfläche: `src/ich.ts`, `src/konten.ts`, `components/{KontoDialog,KontenVerwaltung,WeltDialog}.tsx`. Ordnername = feste Kennung der Welt, zum Anzeigen `weltName(welt)`.
- `server/store.mjs` – Dateispeicher. Karten: `welten/<Welt>/<ordner>/<slug>.md` (YAML-Frontmatter + Markdown).
  Werkzeug-Dokumente: `<slug>.wb.json` `{art, titel, daten}`. Versteckt: `.papierkorb`, `.bilder`, `.vorlagen`.
  `normalizeMeta` stellt alte Karten beim Laden um.
- `server/dateien.mjs` – `schreibeDatei` für alles, was dauerhaft gespeichert wird (Zwischendatei + Umbenennen); `server/proxy.mjs` – vertrauenswürdige Proxys; Docker/NAS: `docs/NAS.md`, neue Server-Abhängigkeiten auch ins `Dockerfile` (`npm run pruefen:docker`).
- `server/verbrauch.mjs`, `server/bremse.mjs`, `server/vorgaenge.mjs` – Grenzen je Konto, Anfragebremse, Verwaltungsprotokoll (P27). In Welten nur über `schreibeDatei`/`stromSpeichern` schreiben, sonst zählt es nicht; teure Routen bekommen in `ROUTEN` eine Bremse. Prüffälle `npm run pruefen:grenzen`.
- `server/sicherung*.mjs`, `server/schreibsperre.mjs` – automatische Sicherung (P26); nimmt alles im Datenordner außer `AUSNAHMEN` in `sicherungslauf.mjs`. Prüffälle `npm run pruefen:sicherung`.
- `server/{rechtliches,meldungen,merkliste,datenliste}.mjs`, `src/rechtliches.mjs` (+ `.d.mts`), `src/recht.ts` – Impressum, Datenschutz, Regeln, Melden, Sperren, Löschliste (P29). Neu gespeicherte Daten, Cookies oder `localStorage` in `datenliste.mjs` eintragen; gesperrte Welten antworten 423, Ausnahmen nur mit `TROTZ_SPERRE` in `ROUTEN`. Prüffälle `npm run pruefen:rechtliches`.
- `server/{rumpf,kopfzeilen}.mjs`, `src/sicheresHtml.ts` – Anfragen lesen, Kopfzeilen/Content-Security-Policy, Text zu HTML (P28); nur diese Wege nutzen, Welten mit `weltDa` prüfen. Bericht `docs/SICHERHEIT.md`, Prüffälle `npm run pruefen:sicherheit`.
- `src/types.ts` – Kartentypen (`TYPEN`), Eigenschaften, `Dokument`/`DOK_ARTEN`.
- `src/App.tsx` – Zustand, Ansichten (`leer|card|bearbeiten|dok`), Adresse `#/<Welt>/<id>` bzw. `#/<Welt>/~/<dok-id>`.
- `src/components/` – CardView, CardEditor, Sidebar, Dialoge, Beziehungsbaum (+ BaumEinrichten).
- `src/baum.ts` – Datenmodell Beziehungsbaum, Vorlagen, Auto-Anordnen, `bezuegeFuerKarte`.
- `src/vorlagen.ts`, `src/abschnitte.ts`, `src/links.ts` – Kartenvorlagen, `## `-Abschnitte, `[[Wikilinks]]`.
- `src/suche.ts`, `src/schreiben.ts`, `src/tabelle.ts`, `src/massenaenderung.mjs` + `server/massenaenderung.mjs` – Befehlspalette, „/“- und @-Menü, Tabellenansicht (P30). Karten im Server nur in `kartenNacheinander` (`store.mjs`) lesen-und-schreiben, nie verschachtelt; Prüffälle `npm run pruefen:schreiben`.
- `src/hilfe.ts`, `src/fuehrung.ts`, `src/beispielwelt.ts`, `components/{Fuehrung,HilfeDialog,Einstieg}.tsx` – Einführung und Hilfe (P34); Ziele sind `data-hilfe`-Attribute, neue Tastenkürzel auch in `KUERZEL` eintragen. Prüffälle `npm run pruefen:hilfe`.
- `server/{obsidian,obsidianexport,obsidianrouten,ziplesen}.mjs`, `src/obsidian.ts`, `components/{Austausch,ObsidianImport}.tsx` – Import und Export für Obsidian (P33); neue Kartenangaben überstehen den Rückweg von selbst (`rest`), neue Werkzeuge brauchen eine Textfassung in `WERKZEUG_TEXT`. Prüffälle `npm run pruefen:obsidian`.
- `src/sicht.ts` – Sicht der Spielfiguren auf der Gefechtskarte (Licht, Dunkelsicht, Wände); Prüffälle `npm run pruefen:sicht`.
- `src/spielersicht.ts` + `server/kartensicht.mjs` – was Spieler von einer Gefechtskarte bekommen (P24, Positivliste). Neue Kartendaten dort eintragen, sonst erreichen sie Spieler nicht; Prüffälle `npm run pruefen:serverfilter`.
- `src/{pinbuendel,reisezeit,geraeusche,klangkulisse}.ts` – Pins bündeln, Reisezeit, Geräuschquellen der Gefechtskarte (P31); Spieler bekommen Klänge nur als Kennung (`server/kartensicht.mjs`). Prüffälle `npm run pruefen:kartenfein`.
- `src/kartenlinien.ts` (Verlauf, Mündungen, Brücken, Täler), `src/linienstil.ts` (Farbschichten), `components/LinienSvg.tsx` – Flüsse und Wege des Kartenmalers (P32), eine Geometrie für Editor, Vorschau, PNG und 3D; für Spieler nur mit gefilterten Daten rechnen. Prüffälle `npm run pruefen:linien`.
- `src/spielerfiguren.ts` + `server/spielerfiguren.mjs`, `src/gruppenmarker.ts` + `components/Gruppenmarker.tsx` – Figuren der Spieler auf jeder Gefechtskarte, Gruppenmarker auf Weltkarten (P35). Ergänzen und Marker ändern nur auf dem Server; Prüffälle `npm run pruefen:spielerfiguren`.
- `src/sichtbarkeit.mjs` (+ `.d.mts`) – Sichtbarkeitsregeln (verborgen, GM-Abschnitte, „nur DM“, Schwärzen) für Browser und Server; nur hier ändern.
- `src/wurfkarte.mjs` (+ `.d.mts`) – 5e-Regeln der Wurfkarten (Angriff, Krit, Rettungswurf, Schaden mit Resistenzen, Rechte) für Browser und Server; Prüffälle `npm run pruefen:wurfkarten`.
- `src/bloecke.ts` + `components/Bloecke.tsx`, `DokVorschau.tsx`, `BlockEinfuegen.tsx` – Blöcke im Kartentext
  (`{{dok:…}}`, `{{medien:…}}`, `:::notiz … :::`). Neues Werkzeug → auch eine Vorschau in `DokVorschau.tsx` ergänzen.
- `src/mobil.ts`, `components/MobilLeiste.tsx`, `components/KartenTouch.ts`, `styles/mobil.css` – Mobilansicht (P19): Reiter am Spieltisch, Touch-Gesten der Gefechtskarte, Tippflächen.
- `src/styles/gestaltung.css` – gemeinsame Gestaltungswerte (Farben hell/dunkel, `--auf-akzent`, Abstände, Schriftgrößen, Radien, Schatten) – neue Stile nutzen diese.
- `components/Dialog.tsx` – `useDialog` für jeden Dialog (Esc, Fokusfang); `src/meldungen.ts` – `melden`/`fehlerMelden` statt stiller `.catch`.
- `docs/BAUPLAN.md` – Funktionsliste mit Status und Reihenfolge der Ausbaustufen.
- `docs/QUALITAET.md` – Fundliste des Qualitätsdurchgangs (P20).
- `docs/STAND.md` – was fertig ist und wie es gebaut ist (Aufbau, Adressen, API, Zugang/Rollen, Datenablage).
- `docs/AUFGABEN.md` – nur offene Aufgaben (L, M, N) mit Arbeitsregeln; Erledigtes wandert nach `docs/TECHNIK.md`.

## Regeln
- Private Kampagnendaten (`welten/`, `transkripte/`, `sitzungen/`, `*_Kompendium.md`, `vvd_Eingabe.md`) nie committen – stehen in `.gitignore`.
- Keine Texte, Vorlagen oder Marken von vvd übernehmen; eigene deutsche Formulierungen.
- Commits auf `feat/grundversion`, mit Co-Authored-By-Zeile.
- Neues Werkzeug (Zeitstrahl, Leinwand …): `DokArt` in `types.ts` erweitern, Komponente unter `src/components/`, in `App.tsx` bei `ansicht.art === 'dok'` einhängen.
