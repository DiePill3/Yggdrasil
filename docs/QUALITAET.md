# Qualität und Oberfläche (P20)

Durchgang durch alle Ansichten im Dezember 2026: Arbeitsfläche, Karte lesen/bearbeiten, alle Werkzeuge
(Beziehungsbaum, Zeitstrahl, Bildkarte, Leinwand, Notizen, 5e-Bogen, Wertblock, Kartenmaler 2D/3D,
Gefechtskarte, Zufallstabelle, Gruppenkasse, Questboard), Spieltisch, Wiki, Export und alle Dialoge –
jeweils hell und dunkel, Desktop (1280 × 800, 1024 × 768) und Telefon (375 × 812).

Geprüft mit einer eigenen Testwelt (Obsidian-Beispiel aus `scripts/beispiele/obsidian-vault` plus je ein
Dokument pro Werkzeug) im Browser. Kontrast und fehlende Tooltips wurden mit einem kleinen Prüfskript im
Browser gemessen (Text unter 4,5 : 1, große Schrift unter 3 : 1; Symbolknöpfe ohne `title`/`aria-label`).
Vorher/Nachher-Bilder liegen bei den Sitzungsnotizen unter `P20-nachweise/`.

Schwere: **hoch** = Daten oder Bedienung gehen verloren · **mittel** = stört oder ist für manche nicht
lesbar/bedienbar · **niedrig** = Schönheitsfehler.

## Funde

| # | Fund | Schwere | Ort | Behoben |
|---|------|---------|-----|---------|
| 1 | Wurfprotokoll war nach Server-Neustart leer; Wurfkarten konnten danach nicht mehr aufgelöst werden | hoch | `server/wuerfe.mjs`, `server/wurfkarten.mjs` | ja – liegt jetzt in `<Welt>/.wuerfe.json` (verzögert geschrieben, Prüffälle `pruefen:wuerfe`) |
| 2 | Quest-Editor überschrieb beim Speichern Ziele/Spuren, die inzwischen auf dem Questboard abgehakt wurden | hoch | `CardEditor.tsx` | ja – unveränderte Ziele/Spuren werden aus dem aktuellen Stand übernommen |
| 3 | Fehler beim Laden/Speichern wurden still verschluckt (`.catch(() => {})`) | mittel | Spieltisch, Gefechtskarte, Bildkarte, Kampfleiste, `useAutoSpeichern` | ja – Meldungen unten rechts (`src/meldungen.ts`, `Meldungen.tsx`) |
| 4 | Esc schloss nur einzelne Dialoge, kein Fokusfang, Fokus ging nach dem Schließen verloren | mittel | alle Dialoge | ja – `useDialog` (Esc schließt den obersten, Tab bleibt im Dialog, Fokus kehrt zurück) |
| 5 | Kein sichtbarer Tastaturfokus | mittel | global | ja – `:focus-visible`-Rahmen in `--fokus` |
| 6 | Dunkel: weiße Schrift auf hellem Akzent (2,2 : 1) bei Hauptknöpfen, aktiven Reitern, „Weiter“ | mittel | viele CSS-Dateien | ja – `--auf-akzent` (dunkel: fast schwarz) |
| 7 | Hell: leise Schrift `--leise` 4,38 : 1, Münzfarbe SP zu blass | mittel | `styles.css`, `wiki.css`, `quests.css`, Gruppenkasse | ja – #6b6156, Münzfarben je Modus |
| 8 | Hell: aktiver Umschalter „Bearbeiten“ im Wertblock weiß auf Hellakzent (1,2 : 1), überdeckt von `.werkzeug-kopf button.aktiv` | mittel | `fuenfe.css` | ja |
| 9 | Klassen doppelt belegt (`gk-hinweis/-zeile/-klein` Gruppenkasse ↔ Gefechtskarte, `wk-leise/-zeile` Wurfkarte ↔ Wiki, `.link-knopf` doppelt) | mittel | `gruppe.css`, `wurfkarte.css`, `spieler.css` | ja – umbenannt in `gk-kasse-*`, `wkt-*` |
| 10 | Abstände, Schriftgrößen, Radien, Schatten als lose Zahlen in allen CSS-Dateien | niedrig | alle Stile | ja – gemeinsame Werte in `src/styles/gestaltung.css` (≈ 650 Stellen umgestellt) |
| 11 | 📌 stand für Notizen, Questboard und „angeheftet“; 🎲 für Würfel und Spieler | niedrig | `types.ts`, Kopfzeile | ja – Notizen 🗒️, Questboard 🧭, Spieler 👥 |
| 12 | Symbolknöpfe ohne Tooltip (✕ in Dialogen, TP −/+ im 5e-Bogen, „+ Welt“) | niedrig | mehrere | ja |
| 13 | Kopfzeile bei 1024 px zweizeilig, am Telefon vier Zeilen | niedrig | `App.tsx`, `arbeitsflaeche.css`, `mobil.css` | ja – Zähler/Beschriftungen ausgeblendet, Telefon drei Zeilen |
| 14 | 💰-Knopf rutschte am Telefon über die Reiterleiste | niedrig | `gruppe.css` | ja |
| 15 | Hot-Reload brauchte Port 24678; war er belegt, lud das Frontend nicht nach | mittel | `server/index.mjs` | ja – HMR läuft über den Server-Port |
| 16 | `[[…]]` in Codeblöcken und Inline-Code wurde verlinkt | niedrig | `links.ts`, `wiki.ts`, `graph.ts` | ja – `src/wikilinks.ts`, Prüffälle `pruefen:links` |
| 17 | Rückgängig: jeder Tastendruck im Ebenen-/Stockwerksnamen und jede Rasterbewegung ein eigener Schritt | niedrig | Gefechtskarte | ja – gleiche Änderung innerhalb von 2 s = ein Schritt |
| 18 | Figurenring fing Klicks ab (Ziehen begann daneben) | niedrig | `GefechtsSvg.tsx` | ja |
| 19 | Zauberwurf im 5e-Bogen bot Vorteil/Nachteil auch bei Rettungswurf-Zaubern an | niedrig | `Charakterbogen5e.tsx` | ja |
| 20 | Eigene Würfe zählten als „ungelesen“ | niedrig | `api.ts`, `Wuerfel.tsx` | ja |
| 21 | Tastenkürzel-Handler stürzte ab, wenn das Ereignis am Dokument statt an einem Element ausgelöst wurde | niedrig | `App.tsx` | ja |
| 22 | Startbündel 485 kB, Warnung „chunks larger than 500 kB“ | mittel | Build | ja – siehe unten |
| 23 | `Gefechtskarte.tsx` über 2 200 Zeilen | niedrig | Komponenten | teilweise – Sicht/Dächer als `useGefechtsSicht`, PNG-Export in `gefechtsPng.ts`; weiteres Aufteilen nur mit Prüffällen für Zeichnen/Ziehen |
| 24 | Prüfskripte nur einzeln aufrufbar | niedrig | `package.json` | ja – `npm run pruefen` (Gesamtausgabe, Exit-Code) |
| 25 | Notizen gelöschter Quests bleiben in `.quests.json` | niedrig | Questboard | nein – gewollt: Papierkorb kann die Quest wiederherstellen |
| 26 | Werte aus der Bibliothek in Gegenstandskarten werden nicht nachgezogen | niedrig | P16 | nein – bewusste Kopie, eigene Aufgabe |
| 27 | Gefechtskarten-Infofeld am Telefon schmal | niedrig | `gefechtskarte.css` | nein – bedienbar, Umbau gehört zu einer eigenen Mobilrunde |
| 28 | Kartenmaler und Bildkarte ohne Touch-Gesten; Tablet: Palette liegt über der Karte | niedrig | P19-Grenzen | nein – größerer Umbau, siehe `TECHNIK.md` |
| 29 | Kartenmaler 3D (593 kB, three.js) und Monsterdaten (529 kB) bleiben große Teile | niedrig | Build | nein – werden nur bei Bedarf geladen; Warnschwelle auf 650 kB gesetzt |

Keine Konsolenwarnungen von React in den durchgesehenen Ansichten; die beobachteten Fehler waren
Folgen von Hot-Reload während der Arbeit (Fund 15) und Fund 21.

## Bundle

| | vorher | nachher |
|---|---|---|
| Startbündel `index-*.js` | 484,82 kB (gzip 152,73) | 432,21 kB (gzip 138,16) |
| Start-CSS `index-*.css` | 50,53 kB (gzip 11,25) | 44,99 kB (gzip 9,72) |
| Build-Warnung > 500 kB | ja | nein |

Nachgeladen statt im Start: Karteneditor, Vorlagen-Dialog, Baum-Einrichten, Quest-Teil der Kartenansicht,
Typen-Dialog, Spieler-Dialog, Malkarten-Vorlage. Rest im Startbündel: react-dom ≈ 200 kB, marked ≈ 56 kB,
DOMPurify ≈ 30 kB.

## Prüfungen

`npx tsc --noEmit -p .`, `npm run build` und `npm run pruefen` (20 Prüfskripte, neu: `pruefen:wuerfe`,
`pruefen:links`) laufen grün.
