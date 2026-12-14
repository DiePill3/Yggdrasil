# Technik der umgesetzten Funktionen

Kurzfassung erledigter Pakete (früher in `AUFGABEN.md`). Funktionsstand: [BAUPLAN.md](BAUPLAN.md), offene Arbeit: [AUFGABEN.md](AUFGABEN.md).

## Arbeitsfläche, Laden, Speichern
- Werkzeug-Dokumente speichern über `useAutoSpeichern`: Vergleich mit normalisiertem Anfangsstand (kein Speichern beim Öffnen), sichert beim Schließen sofort (gelöschte Dokumente ausgenommen). Fenstertitel folgt der Ansicht.
- Geteilte Ansicht: dasselbe Dokument rechts zeigt nur einen Hinweis (kein gegenseitiges Überschreiben).
- Werkzeuge, Welt-Graph (`App.tsx`) und Wiki (`main.tsx`) per `React.lazy` + `Suspense`; `wikiAdresse` in `src/wiki.ts`. Hilfsmodule (`baum.ts`, `zeitstrahl.ts`, `bildkarte.ts`, `kartenmaler.ts`) bleiben im Start-Chunk, weil die Kartenansicht sie braucht.
- `useSchmal` (`components/useSchmal.ts`): ResizeObserver auf die Zeichenfläche, < 640 px = schmal; Kartenmaler- und Bildkarten-Panels klappen dann ein.

## Werkzeuge
- **Zeitstrahl:** Kartendaten ohne Zeitalter-Kürzel gelten im jüngsten Zeitalter, „… vor AR“ wird gelesen. `nachbarAbstaende` (`src/zeitstrahl.ts`) kürzt Beschriftungen bis zur nächsten Raute (< ~70 px nur Raute; Hover/Auswahl voll), gleiche Regel in der Vorschau.
- **Beziehungsbaum:** leerer Baum öffnet den Einrichtungsdialog. `freiePosition` (`src/baum.ts`) setzt neue Knoten ab Mitte der sichtbaren Fläche in Rasterringen an eine freie Stelle (24 px Luft); `knotenNeu` rechnet im State-Updater.
- **Kartenmaler/Bildkarte schmal:** Gelände-Palette → Farbleiste, Ebenen → Knopf „☰ Ebenen“; Bildkarten-Liste und Eigenschaften schmal nie gleichzeitig.

## Blöcke in Karten (`src/bloecke.ts`, `Bloecke.tsx`, `DokVorschau.tsx`, `BlockEinfuegen.tsx`)
- Zeilen `{{dok:<id>}}`, `{{medien:<Datei|URL>|<Unterschrift>}}`, `:::notiz|tipp|warnung|zitat <Titel>` … `:::`; in Codeblöcken ignoriert.
- Vorschauen reines SVG/HTML (auch im statischen Export), eigener Chunk, „Öffnen ↗“; bearbeitet wird nur im Werkzeug.
- Beziehungsbaum-Vorschau: Blatt-Reiter als CSS-Radioknöpfe (`.blk-blaetter`, Gruppenname per `useId`), funktionieren ohne JS. „+ n weitere“ bei Notizen und > 5 Angriffen im 5e-Bogen.
- Umbenennen/Verschieben von Dokument oder Ordner passt `{{dok:…}}` in allen Karten an. Wiki/Export: verborgene/fehlende Dokumente fallen weg, Namen verborgener Karten → „…“, Bilder kommen mit.
- Nach Block-Dialog: `onFertig` → `CardEditor` fokussiert das Abschnittsfeld (`feldRef`), Strg+S greift sofort.

## Medien
- Route `bilder`: Bilder als data:-URL; Video (MP4, WEBM, OGV, MOV) und Ton (MP3, OGG, OGA, WAV, M4A, FLAC) roh per `POST …/bilder?name=<Datei>` (`saveMedium`), Art nach Endung, gestreamt, max. 200 MB (`MEDIEN_MAX`, halbe Datei wird gelöscht).
- Auslieferung aus `.bilder` gestreamt mit `Accept-Ranges`/206/416 (`sendeMedium`).

## Zugang (N1, `server/zugang.mjs`)
- `YGGDRASIL_HOST` (Standard `127.0.0.1`). Passwort aus `YGGDRASIL_PASSWORT` oder `<Daten>/.zugang.json` (scrypt, `npm run passwort -- <PW>`).
- `GET/POST/DELETE /api/zugang`; Cookie `wb_zugang` = Inhalt + HMAC (Schlüssel aus Passwort), 30 Tage, HttpOnly, SameSite=Lax, `Secure` bei `X-Forwarded-Proto: https`. 10 Fehlversuche je Adresse → 15 min Sperre (429). Nicht lokaler Host ohne Passwort startet nicht.
- Oberfläche: `main.tsx` fragt `/api/zugang` vorab; `Anmelden.tsx` legt sich bei 401 (Event `yggdrasil:abgemeldet`) über die Fläche; `AbmeldenKnopf.tsx` nur mit Passwort.
- Neuanmeldung (L9): `mitAnmeldung` in `api.ts` – bei 401 (außer `/api/zugang`) Event einmal auslösen, auf gemeinsames Promise warten, Anfrage erneut senden (Schleife). `main.tsx` ruft nach erfolgreicher Anmeldung und neuem `zugang` `wiederAngemeldet()`. Rollenwechsel → wiederholte Anfrage endet regulär mit 403.

## Spieler (N2, `server/spieler.mjs`)
- `.spieler.json` `{id, name, schluessel, charakter?}`; Routen `GET/PUT/DELETE /api/welten/:w/spieler` (nur DM, `neuerSchluessel: true` macht alten Link ungültig).
- `sitzung(req)` → `{rolle:'dm'}` | `{rolle:'spieler', welt, spieler}` | null. Einladung `POST /api/zugang {welt, schluessel}`, Cookie mit Fingerabdruck des Schlüssels (neuer Link/Entfernen meldet ab). Ohne Passwort: jeder DM, außer per Einladungslink.
- `weltFuerSpieler`: verborgene Karten, GM-Abschnitte, `meta.gm`/`hinweise`, verborgene Dokumente, leere Ordner weg; `schwaerzen` macht Texte, die genau eine verborgene Karte benennen, zu „…“. Spieler nur `GET` auf eigene Welt, `typen`, benutzte Bilder; sonst 403.
- Oberfläche: `src/spiel.ts`, Schlüssel wird aus Adresse/Verlauf entfernt, Spieler werden zum Spieltisch umgeleitet. `Spieltisch.tsx` nutzt `WikiListe`/`WikiStart`/`WikiKarte`; `SpielerDialog.tsx` (Knopf „🎲 Spieler“).

## Karte zeigen (N3, `.tisch.json`)
- `{gezeigt, seit}` über `tischLesen`/`tischSchreiben`; `tischUmziehen` bei Umbenennen/Verschieben. `GET/PUT /api/welten/:w/tisch` (PUT nur DM, Spieler bekommen das gefilterte Dokument oder `gezeigt: null`).
- `ZeigenKnopf.tsx` in Bildkarte und Kartenmaler; Spieltisch `#/spiel/<Welt>/~karte` mit `ZoomFlaeche.tsx` um `DokVorschau`, Abfrage alle 3 s bei sichtbarem Tab.
- `nurDm?: boolean` an Ebenen und Einträgen; `ohneNurDm` entfernt sie vor dem Schwärzen (Server und Browser gleich). Kartenansicht der Spielleitung zeigt alles.

## Eigener Charakterbogen und Besitz (N4)
- `bogenFuerSpieler(welt, charakter)` in `server/spieler.mjs`: `charakter` = Dok-ID eines `charakterbogen5e` → dieser Bogen (auch verborgen, die Zuordnung ist ausdrücklich); = Karten-ID → erster nicht verborgener Bogen (nach ID), dessen `daten.karte` per `namensIndex` auf die Karte zeigt.
- Spieler-Routen: `GET …/bogen` → `{bogen}` ungefiltert (eigener Bogen, nicht geschwärzt); `PUT …/dokumente` nur mit `id` = eigener Bogen, sonst 403. Übernommen wird nur `daten` (Objekt, sonst 400); ID, Titel, Ordner, Merker und `daten.karte` bleiben vom Stand der Spielleitung. Danach Zwischenspeicher der gefilterten Welt leeren.
- `spielerUmziehen`: DM-`PUT cards`/`dokumente` mit neuer ID (Umbenennen/Verschieben) zieht `charakter` in `.spieler.json` mit.
- Oberfläche: `Spieltisch.tsx` lädt `Charakterbogen5e` lazy unter `#/spiel/<Welt>/~bogen` mit `spieler` (Titel fest, keine Karten-Verknüpfung, kein Papierkorb; `WerkzeugKopf` hat dafür `titelFest` und optionales `onLoeschen`). „Mein Charakter“ fällt auf `daten.karte` des Bogens zurück.
- Besitz: `besitzVon(karte, cards, resolve)` in `src/spiel.ts` – sichtbare Karten mit Verweis-Eigenschaft „Besitzer“ auf die Charakter-Karte (Vorlage „Gegenstand“ hat sie schon, `vorlagen.ts` unverändert); Liste über dem Bogen und unter der eigenen Charakter-Karte. Das Freitext-Inventar im Bogen bleibt.

## Würfeln (N5)
- `src/wuerfel.ts`: `wurfLesen(text, art)` → `{teile, art}` (Teile `w` mit Anzahl/Seiten oder `zahl`, je mit Vorzeichen); `w`/`d` und Groß/klein gleich, `w%` = w100, „−“ als Minus, Leerzeichen nur um `+`/`-`. Zusatz „vorteil|vt|vor“ bzw. „nachteil|nt|nach“ am Ende. Grenzen: 1–100 Würfel, 2–1000 Seiten, 20 Teile.
- `auswerten(a, zufall)` (Zufall austauschbar, Standard `crypto.getRandomValues`): Vorteil/Nachteil nur auf den ersten einzelnen W20 (`verworfen` hält den zweiten Wurf), `krit` bei natürlicher 20/1, wenn genau ein W20 im Ausdruck steht. `wurfText` → „[17 ~4~] + 5“; `wurfAmAnfang` holt „1W8+3“ aus „1W8+3 Hieb“; `w20Mit(mod)`.
- Anfragen anderer Komponenten: `wurfAnfordern({ausdruck, titel, art})` schickt das Window-Event `yggdrasil:wurf`; `Wuerfel.tsx` hört darauf. `artAusKlick`: Umschalt = Vorteil, Strg/Alt = Nachteil, sonst die Einstellung der Leiste.
- `Wuerfel.tsx` (lazy in `App.tsx` und `Spieltisch.tsx`, CSS `styles/wuerfel.css`): eigener Wurf erscheint sofort als `lokal-…` und wird nach der Server-Antwort ersetzt; Abfrage alle 3 s bei sichtbarem Tab; Zahl am 🎲-Knopf = Würfe seit dem letzten Öffnen (nach ID, nicht nach Uhrzeit). „verdeckt“ und „Protokoll leeren“ nur für die Spielleitung. Ohne Server bleiben Würfe lokal (Hinweis).
- 5e-Bogen: `Wurf` in `Charakterbogen5e.tsx` macht Attributsmodifikatoren, Rettungswürfe, Fertigkeiten, Initiative, Zauberangriff, Angriffsbonus und Schaden (falls `wurfAmAnfang` passt) zu Knöpfen (`fe-wuerfelbar` in `fuenfe.css`); Titel im Protokoll „<Name>: <Wurf>“. Der Wertblock würfelt noch nicht.
- `server/wuerfe.mjs`: `wuerfeRoute` für DM (`index.mjs`) und Spieler (`spieler.mjs`); Map Welt → letzte 100 Würfe, nur im Arbeitsspeicher. POST prüft Ausdruck und Summe (sonst 400), kürzt Texte, setzt `wer` (Spielername bzw. „Spielleitung“), `zeit`, `dm`; `verdeckt` nur von der Spielleitung. GET filtert `verdeckt` für Spieler, DELETE nur Spielleitung (Spieler 403).

## Sichtbarkeitsregeln an einer Stelle (L8, `src/sichtbarkeit.mjs`)
- Reines JavaScript ohne Abhängigkeiten plus `sichtbarkeit.d.mts`: Node importiert `../src/sichtbarkeit.mjs` direkt, Vite bündelt es, TypeScript liest die Typen aus der `.d.mts` (kein `allowJs`, kein Build-Schritt).
- Inhalt: `namensIndex` (= `buildIndex`), `zerlege`/`zusammen` (von `abschnitte.ts` weitergereicht), `istVerborgen`, `gmListe`, `istGmAbschnitt`, `sichtbareKarten`, `ohneNurDm`, `schwaerzen`, `sichtbaresDokument`, `sichtbareWelt`. Der Server ergänzt nur die Ordnerliste.
- Browser: `wikiKarten` = `sichtbareKarten` (entfernt jetzt auch `meta.gm`/`hinweise`), `wikiDokumente(dokumente, alle)` schwärzt wie der Server; Wiki, Export und Spieltisch (auch die Vorschau der Spielleitung) übergeben `WikiKarte` nur so gefilterte Dokumente.

## Verschachtelte Karten (N6, `src/verschachtelt.ts`)
- Feld `ziel?: string` (Dok-ID einer Bildkarte oder Kartenmaler-Karte) an Bildkarten-Pin/-Zone und Kartenmaler-Pin/-Region; die Lade-Funktionen reichen es unverändert durch. Auswahl `ZielWahl` (`components/Verschachtelt.tsx`) im Bearbeiten-Panel, Ziel geht beim Doppelklick vor der verknüpften Karte.
- Bildkarte und Kartenmaler fangen den Zeiger auf der Fläche ein (`setPointerCapture`), Doppelklicks kommen deshalb nur dort an: `onDoubleClick` der Fläche öffnet das gerade gewählte Objekt (Auswahlwerkzeug). Das reparierte nebenbei „Doppelklick öffnet verknüpfte Karte“ im Kartenmaler.
- Brotkrumen: `elternKette(dokumente, id)` sucht rückwärts die Karte, die per `ziel` hierher zeigt (erste gewinnt, Kreise brechen ab); `Brotkrumen` über der Fläche beider Editoren.
- Umbenennen/Verschieben: `zieleUmziehen` (`server/store.mjs`) neben `tischUmziehen` in `saveDokument` und `ordnerUmbenennen`; im Browser `zieleErsetzen` in `dokSpeichern` (`App.tsx`), weil Titeländerungen die ID ohne Neuladen ändern.
- Spieltisch: `DokVorschau` hat optional `ziel: {offen, oeffnen}` (Klasse `vk-ziel`, Doppelklick); `Spieltisch.tsx` hält einen Stapel `innen` (zurückgesetzt, wenn die Spielleitung eine andere Karte zeigt) und öffnet nur Ziele aus den freigegebenen Dokumenten (`doks`). `ZoomFlaeche` fängt den Zeiger erst ab 3 px Bewegung ein, damit Doppelklicks die Markierung erreichen.
- Hineinzoomen (N6.d): `hineinzoomenSetzen(x, y)` merkt den Klickpunkt 1,5 s; die neue Ansicht bekommt `vk-hinein` (CSS-Animation, `transform-origin` am Klickpunkt, aus bei `prefers-reduced-motion`). Im Editor ist der Ursprung nur ungefähr (Bildschirm- statt Elementkoordinaten).

## Brücken im Kartenmaler (N9, `bruecken()` in `src/kartenmaler.ts`)
- Nur berechnet, nie gespeichert; gespeichert wird allein der Schalter `brueckenAus?: boolean` (Ebenen-Panel „Brücken & Fähren zeigen“, mit Rückgängig).
- `pfadPunkte(punkte)` tastet die Kurve von `glatterPfad` ab (quadratische Bögen, 6 Schritte), damit Schnitte dort liegen, wo die Linie gezeichnet ist. Nur Linien sichtbarer Ebenen.
- Meer: jeder Weg wird in 0,2-Zellen-Schritten gegen das Raster geprüft (nur bei sichtbarem Gelände); zusammenhängende Meer-Strecken ergeben eine gerade Brücke von Ufer zu Ufer, über 3 km (`weite × kmProZelle`) eine Fähre entlang der abgetasteten Punkte.
- Fluss: Strecken-Schnitt Weg × Fluss; Länge = Flussbreite / |sin Kreuzungswinkel| (sin ≥ 0,35) + Rand. Treffer näher als 0,6 Zellen und solche auf einer Meer-Strecke fallen weg.
- `linienBreite(l)` (Fluss 4,5 px, Weg 3 px je Breite) nutzen Editor, Vorschau und Brücken gemeinsam; Fahrbahn = Wegbreite + 3 px.
- Zeichnen: `components/Bruecken.tsx` (`BrueckenSvg`, reines SVG). Im Editor je Ebene des Weges nach den Linien und ohne Zeiger-Ereignisse (Klick trifft Weg/Fluss darunter); der PNG-Export klont das SVG und hat sie damit auch; `DokVorschau` zeichnet sie nach allen Linien. Spieler bekommen gefilterte Daten, Brücken zu „nur DM“-Wegen/-Flüssen entstehen dort gar nicht.

## Editor-Darstellung am Spieltisch (N11)
- `nurLesen` an `Kartenmaler.tsx` und `Bildkarte.tsx`: Kopfzeile, Brotkrumen, Werkzeugleisten, Palette, Panels/Liste, Tastenkürzel und Fokus-Sprung fallen weg; Werkzeug fest „Hand“. Zoomen, Verschieben und Maßstab bleiben. `useAutoSpeichern(…, aus)` speichert dann nie.
- Neuer Stand: ein Effekt auf `p.dokument.daten` setzt `daten` neu; `sicht` bleibt, eingepasst wird nur bei anderer Größe bzw. anderem Bild. Der Spieltisch gibt die Werkzeuge per `key` = Dok-ID neu, wenn eine andere Karte gezeigt wird.
- `Spieltisch.tsx` lädt beide lazy, übergibt die gefilterten `/tisch`-Daten (DM-Vorschau: `wikiDokumente`), `doks` als Ziele und `resolve` der Wiki-Karten. Andere Werkzeug-Arten zeigt er weiter mit `DokVorschau` in `ZoomFlaeche`.
- Doppelklick (N11.d): die Fläche hat den Zeiger eingefangen, der Doppelklick kommt dort an. Kartenmaler sucht per `trefferBei` den obersten öffenbaren Pin (≤ 13 px) bzw. die Region (`imPolygon`), Bildkarte merkt sich die zuletzt angeklickte Markierung. Ziel geht vor Karte; „öffenbar“ heißt Ziel in `doks` oder `resolve(karte)` findet eine sichtbare Karte (geschwärzt „…“ nie). Hinein-Übergang zeichnet das Werkzeug selbst (`vk-hinein`).
- `masseOhneUebergang` (`verschachtelt.ts`): Einpassen misst mit `clientWidth/Height`, weil `getBoundingClientRect` während `vk-hinein` (scale .35) zu klein misst – betraf auch den Editor.
- „PNG für Spieler“ (N11.e, nur wenn es etwas zu verbergen gibt): `flushSync` zeichnet kurz `zeig` = `schwaerzen(ohneNurDm(daten ohne gelaende))`, klont das SVG und schaltet zurück, bevor der Browser malt. Brücken werden aus denselben Daten berechnet.

## Gefechtskarte (N7)
- `src/hex.ts`: Hexfelder mit **flacher Oberseite** – Ecke i bei 60°·i, Kanten in 0°/60°/120°-Richtung, damit eine waagerecht gezeichnete Wand nach Drehen in 60°-Schritten genau auf einer Kante liegt. Achsenkoordinaten `{q, r}` (s = −q−r), `HexLayout {groesse, x0, y0}` (groesse = Mitte→Ecke). `hexZuPixel`/`pixelZuHex` (Würfel-Runden `hexRunden`, ohne −0), `RICHTUNGEN` (Richtung i → Kantenmitte bei 30°+60°·i), `nachbar`/`nachbarn`, `abstand`/`abstandFt` (5 ft je Feld), `linie` (lerp mit 1e-6-Versatz, Länge = Abstand + 1), `umkreis`, `ecken`, `kante`/`kantenMitte`/`naechsteKante` (für Wände/Türen und N10), `hexPfad`. Rechteckige Karte „odd-q“: `versatzZuHex`/`hexZuVersatz`, `imRaster`, `kartenLayout` (Feld (0,0) beginnt bei Pixel 0), `kartenMasse`, `rasterFelder`.
- Prüffälle: `scripts/hex-pruefen.mjs` (`npm run pruefen:hex`, 17 Fälle) importiert `../src/hex.ts` direkt; deshalb nur löschbare Typ-Syntax in `hex.ts` (kein `enum`, keine Parameter-Eigenschaften).
- `src/gefechtskarte.ts`: `HEX_GROESSE` 30 px (Feldbreite ≈ 52 px bei Zoom 1), `LAYOUT`. Daten `{breite, hoehe (Felder), boden, raster, ebenen, stempel, eigene}`; Stempel `{id, art, x, y (Pixel), drehung (Grad), skala, ebene, name?, farbe?, offen?, nurDm?}`, eigene Vorlagen `{id, name, bild, b, h (Felder)}`, gesetzt als `art = "eigen:<id>"`. `gefechtsDaten` normalisiert (seit N10 auch `figuren`, `lichter`, `grundlicht`, `sicht`, `erkundet`) und reicht unbekannte Felder durch. Neue Dokumente starten mit `daten: {}`, damit `App.tsx` die Stempel nicht in den Start-Chunk zieht.
- `src/stempel.ts`: `STEMPEL` (21 Einträge, Gruppen `GRUPPEN`) mit Grundgröße in Feldern, `einrasten: 'mitte' | 'kante'`, Ziel-Ebene und `blockiert: 'wand' | 'tuer'` für N10; `svg(optionen)` liefert Markup um (0,0), 100 Einheiten = 1 Feld. Optionen: `farbe` (Gegner), `offen` (Tür), `beschriftet` (Gegner-Nummer statt Krallen-Zeichen). `stempelBildUrl` für die Palette.
- `components/GefechtsSvg.tsx`: `StempelSvg` (`translate · rotate · scale(FELD_PX·skala/100)`, Katalog per `dangerouslySetInnerHTML`, eigene als `<image>`; Name ≤ 3 Zeichen bei Gegnern in der Scheibe, sonst darunter), `RasterSvg` (ein Pfad für alle Felder), `GefechtsSvgInhalt` für Vorschau und Export.
- `Gefechtskarte.tsx`: Werkzeuge Auswahl/Hand/Messen/Setzen; Zeiger wird auf der Fläche eingefangen, Treffer über `closest('[data-stempel]')`. Einrasten: Feldmitte bzw. `naechsteKante` mit Kantenwinkel (eine um 180° gedrehte Tür bleibt umgedreht); Alt hält Einrasten aus. Tasten: R/Umschalt+R ±60°, +/− Größe (Stufen 25–400 %), Entf, Strg+D, Strg+Z/Y, Esc, V/H/M. Rückgängig über Schnappschüsse (60), beim Ziehen ein Schritt. Ebenen `boden`/`einrichtung`/`gegner`; `ohneNurDm` filtert sie ohne Sonderregel.
- PNG: `flushSync` rendert kurz ein verstecktes SVG (`.gk-export`) mit `GefechtsSvgInhalt` (bei „für Spieler“ mit `schwaerzen(ohneNurDm(daten))`), hochgeladene Stempel werden vorher als data:-URL eingesetzt; doppelte Auflösung, Maßstab 20 ft unten links.
- Spieltisch: `Spieltisch.tsx` lädt `Gefechtskarte` lazy mit `nurLesen` (Hand und Messen bleiben). `DokVorschau` hat `GefechtskartenVorschau` (reines SVG, in `GRAFISCH`).

## Sicht der Spielfiguren (N10, `src/sicht.ts`)
- `sicht.ts` (reines TS, importiert `./hex.ts` mit Endung – dafür `allowImportingTsExtensions` in tsconfig; Prüffälle `scripts/sicht-pruefen.mjs`, `npm run pruefen:sicht`, 13 Fälle): Rechnung **je Feld**. `waendeAusStempeln` macht aus Stempeln mit `blockiert` (Tür nur geschlossen) Strecken um (x, y), Länge `b · FELD_PX · skala`, Winkel `drehung` (Wände sind etwas länger als die Kante, Ecken schließen). `beleuchtung`: Grundlicht (hell 2 / dämmrig 1 / dunkel 0), sonst je Lichtquelle hell bis `hell` ft, dämmrig bis `daemmrig` ft (Feldabstand × 5 ft) – nur mit freiem Strahl Quelle → Feldmitte. `sichtFelder`: Feld sichtbar, wenn beleuchtet oder in Dunkelsicht-Reichweite **und** Strahl Auge → Feldmitte (sonst einer der sechs Punkte auf halbem Weg zu den Ecken) keine Wand kreuzt; Wert 2 = hell, 1 = dämmrig/nur Dunkelsicht (Dunkelsicht hebt dämmrig auf hell). `bogenSicht`: Dunkelsicht aus „Dunkelsicht N ft|m“ in Merkmalen/Übungen/Notizen, sonst nach Volk (Drow, Duergar, Tiefengnom 120; Zwerg, Elf, Gnom, Ork, Tiefling … 60); Licht aus „Licht: Fackel“ oder Ausrüstung „Fackel (brennt)“.
- Daten (`gefechtskarte.ts`): `figuren` `{id, name, x, y, groesse (Felder), farbe, bild?, spieler?, bogen?, dunkelsicht?, licht?, t?}` (fehlt `dunkelsicht`/`licht` → aus dem Bogen; `licht: 'keins'` schaltet ab), `lichter` `{id, art, x, y, hell, daemmrig, an, name?}`, `grundlicht`, `sicht`, `erkundet` („q,r“-Liste), `erkundetStand`. `figurSicht`, `sichtKarte` (Wände + eingeschaltete Lichter + getragenes Licht), `augeVon`.
- Wessen Sicht: Spieler = eigene Figuren (`spieler` = Spieler-ID aus `/api/zugang`, ohne eigene alle Figuren); Spieltisch-Vorschau = alle; Editor = „Ansicht wie“ (`''` alles, `'*'` alle Figuren, Figur-ID). Gegner-Stempel und fremde Figuren nur auf aktuell sichtbaren Feldern; Lichtquellen am Spieltisch nur sichtbar und an.
- Nebel (`NebelSvg` in `GefechtsSvg.tsx`): schwarzes Rechteck mit Luminanz-Maske (weiß = deckt; Hex-Pfade grau #9a für erkundet, #4a für dämmrig, schwarz für hell, je mit 1,2-px-Strich gegen Nähte) plus ein grauer `mix-blend-mode: saturation`-Rechteck über Erkundetem (entsättigt). Figuren liegen über dem Nebel, Stempel und Lichter darunter. `GefechtsSvgInhalt nebel` (Vorschau, „PNG für Spieler“) zeigt bei Sicht an nur Erkundetes, ohne Figuren und Gegner.
- Erkundet: Der Editor vereinigt laufend die Sicht aller Figuren in `erkundet` (ohne Rückgängig-Schritt, wird mitgespeichert); der Spieltisch meldet neu Gesehenes gesammelt (400 ms) per `PUT …/figur {dok, erkundet}`. „Zurücksetzen“ leert und zählt `erkundetStand` hoch.
- Ziehen: Spieler ziehen nur Figuren mit `spieler` = eigene ID (rastet immer auf Feldmitten ein); beim Loslassen `PUT …/figur {dok, figur: {id, x, y}}`. `server/gefecht.mjs` `spielerZug`: nur die gezeigte, nicht verborgene Gefechtskarte, nur eigene Figur (sonst 403), setzt `t = Date.now()`, vereinigt `erkundet` (Format „q,r“, höchstens 20 000). Gleichzeitiges Bearbeiten: `gefechtVorSpeichern` (bei `PUT …/dokumente` der Spielleitung) behält je Figur die Position mit dem neueren `t` und vereinigt `erkundet` bei gleichem Stand; der Editor fragt bei Figuren mit Spieler alle 3 s `…/tisch` ab und mischt mit `vomServerMischen` (dieselbe Regel). Türen: Doppelklick (Element per `elementFromPoint`, weil der Zeiger eingefangen ist) oder Häkchen im Panel.
- Verdeckt wird nur im Browser (Entscheidung i): Spieler bekommen die vollständigen Kartendaten; README weist darauf hin.

## Import Obsidian (M1, `scripts/import-obsidian.mjs`)
- Zwei Durchgänge: erst alle Notizen lesen (Dateiname = Titel, Unterordner = Ordner, Frontmatter per `parseCard`), dann Text umschreiben, damit Links auf später gelesene Notizen auflösbar sind. Punkt-Ordner (`.obsidian`, `.trash`) und `*.excalidraw.md` fallen weg.
- Linkziel wie in Obsidian: Pfad relativ zur Notiz → Pfad ab Vault → Dateiname → Alias (jeweils ohne Groß/Klein). Ergebnis ist immer `[[Titel]]` bzw. `[[Titel|Text]]`; Abschnitt (`#…`) und Block (`#^…`) gehen in den Anzeigetext („Titel › Abschnitt“), über einen Alias geschriebene Links behalten den Alias als Text. Tote Links werden zu reinem Text und stehen im Bericht.
- Typ: `typ`/`type` im Frontmatter, sonst erster passender Tag, sonst nächster passender Ordnername („05 Orte“ → `ort`); Wortliste `TYP_WOERTER` im Skript, Schlüssel wie `TYPEN` in `src/types.ts`. Übrige einfache Frontmatter-Felder werden Eigenschaften (Zahl, Datum `JJJJ-MM-TT`, sonst Text).
- Medien: `![[x.png|300]]`/`![](pfad)` → Datei nach `.bilder/obsidian-<slug>.<ext>` (Endungen aus `BILD_MIME`/`MEDIEN_MIME`); steht der Verweis allein in der Zeile, wird er ein `{{medien:…|Text}}`-Block, sonst `![Text](/api/welten/<Welt>/bilder/…)` (diese Form nimmt der Wiki-Export mit). `![[Notiz]]` wird ein Link.
- Callouts `> [!art][+-] Titel` → `:::notiz|tipp|warnung|zitat Titel … :::` (Zuordnung `CALLOUT`), `%%Kommentare%%` fallen weg. Codeblöcke und Inline-Code bleiben unberührt.
- Wie beim Markdown-Import: vorhandene Karten (gleicher Titel) bleiben, außer mit `--ersetzen`; Bilder werden bei jedem Lauf unter festem Namen neu kopiert.

## Bekannte Grenzen (bewusst so)
- `[[Links]]` auf verborgene Karten bleiben im sichtbaren Text als Name stehen (Wiki und Spieler).
- Link kopieren geht nur über HTTPS oder localhost, sonst zum Markieren im Dialog.
- Änderungen erscheinen bei Spielern nach bis zu ~6 s (3-s-Cache + 3-s-Abfrage). Nur eine Karte gleichzeitig zeigbar.
- Sicht (N10): verdeckt wird nur im Browser – in den Entwicklerwerkzeugen stehen alle Figuren, Gegner und die ganze Karte. Felder gelten als ganz sichtbar oder nicht (keine Schatten innerhalb eines Feldes); große Figuren schauen aus ihrer Mitte.
- Bearbeiten Spieler und Spielleitung denselben Bogen gleichzeitig, gewinnt der zuletzt gespeicherte Stand (kein Abgleich); eine offene Ansicht lädt fremde Änderungen erst beim nächsten Öffnen.
