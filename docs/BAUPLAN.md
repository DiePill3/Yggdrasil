# Bauplan: Funktionsumfang nach dem Vorbild von vvd

Stand: 09.12.2026. Grundlage ist ein Rundgang durch die vvd-Desktop-App (Free-Plan).
Das Aussehen und alle Texte in Yggdrasil sind eigene; übernommen wird der **Funktionsumfang**.

Legende: ✅ fertig · 🚧 in Arbeit · ⬜ geplant · ➖ bewusst weggelassen (nur online sinnvoll)

---

## 1. Grundgerüst

| Funktion | vvd | Yggdrasil |
|---|---|---|
| Mehrere Welten, Welt wechseln | Weltauswahl oben links | ✅ |
| Seitenleiste mit Ordnern, aufklappbar | ja | ✅ |
| Dokumentsuche | ja | ✅ |
| Kontextmenü: Öffnen, Umbenennen, Duplizieren, In Ordner verschieben, Anheften, Vor Wiki verbergen, Löschen | ja | ✅ (auch Ordner umbenennen/verschieben/löschen) |
| Löschen = Archiv mit „Rückgängig“ | ja | ✅ Papierkorb mit eigener Ansicht · ✅ Rückgängig-Leiste |
| Mehrfachauswahl („Auswählen“) | ja | ✅ Strg-/Umschalt-Klick |
| Mehrere Dokumente nebeneinander (geteilte Ansicht), Tabs | ja | ✅ |
| Startseite mit Schnellzugriff auf die Werkzeuge | ja | ✅ angeheftet, zuletzt geöffnet |
| Seitenleiste ein-/ausklappbar (schmale Fenster) | – | ✅ |
| Import „von überall“ | ja | ✅ Markdown-Anleitung (Befehl), Obsidian-Vault als Ordner oder ZIP in der Oberfläche mit Vorschau (M1, P33) |
| Export für Obsidian (Vault-ZIP, alles oder nur für Spieler Sichtbares), verlustfrei zurück | – | ✅ P33 |
| Einführung: kurze Führung für Spielleitung und Spieler, „Erste Schritte“, Hilfe mit Tasten, Beispielwelt | – | ✅ P34 |
| Wiki-Ansicht (Lesemodus für Spieler) | ja | ✅ `#/wiki/<Welt>`, Suche, ohne verborgene Karten und GM-Abschnitte |
| Statischer HTML-Export des Wikis | – | ✅ nach `<Daten>/.export/<Welt>/` |
| Mitspieler einladen (Spieltisch, siehe Abschnitt 4) | ja | ✅ Einladungslink je Spieler, Spieltisch `#/spiel/<Welt>` (N1–N2) |
| Öffentlich veröffentlichen, Konten für alle | ja | ➖ (nur kleiner Kreis auf eigenem Server) |

## 2. Karten (Cards)

| Funktion | vvd | Yggdrasil |
|---|---|---|
| Typen: Charakter, Ökologie, Ereignis, Fraktion, Gegenstand, Ort, Überlieferung, Spezies | ja | ✅ |
| Untertypen (z. B. Charakter → Held, Bösewicht, Magier, Gottheit, Titan, Bürger, Rebell, Amtsträger, Überlebender, Jäger, Heiler) | ja | ✅ |
| Eigene Typen anlegen | ja | ✅ pro Welt (Name, Symbol, Untertypen) in `.typen.json` |
| Aliase (andere Namen) | ja | ✅ |
| Titelbild | ja | ✅ |
| Eigenschaften mit Art: Text, Zahl, Auswahl, Datum, Verweis auf Karte (alle oder nach Typ) | ja | ✅ |
| Abschnitte mit Überschrift und Hinweistext | ja | ✅ |
| Abschnitte nebeneinander (zweispaltig) | ja | ✅ |
| Abschnitte verschieben, löschen | ja | ✅ |
| Vorlagen anwenden, eigene Vorlage speichern | ja | ✅ |
| Eingebettete Blöcke in einer Karte: Text, Medien, Wertblock, Landkarte, Leinwand, Zeitstrahl, Beziehungsbaum, Notiz | ja | ✅ |
| Verlinkung im Text (`[[Name]]`), Rückverweise | ja | ✅ |
| Sichtbarkeit (Auge-Symbol: im Wiki zeigen/verbergen) | ja | ✅ |
| GM-Abschnitte (einzelne Abschnitte nur für die Spielleitung) | ja | ✅ `meta.gm` oder „[GM]“ im Titel |
| Versionsverlauf: frühere Fassungen vergleichen und wiederherstellen | – | ✅ P11 (Karten und Werkzeug-Dokumente, 🕘 an der Karte und „Verlauf …“ im Kontextmenü, zeilenweiser Vergleich, nur Spielleitung; 5-Minuten-Zusammenfassen, höchstens 50 je Eintrag) |
| Spoiler-Block: bei Spielern unscharf, per Klick aufgedeckt | – | ✅ P11 (`:::spoiler Titel` … `:::`, auch im statischen Export ohne JavaScript; keine Geheimhaltung) |
| Zufallstabellen: gewichtet oder mit Bereichen, verschachtelt, Ergebnis ins Wurfprotokoll, als Block in Karten | – | ✅ P10 (Werkzeug „📜 Zufallstabelle“: Gewichte oder feste Bereiche (W100 01–05), Formel W6/2W6/W100 oder automatisch; `[[Tabelle]]` und „weiter auf“ würfeln weiter, „2W6 Goldstücke“ wird ausgerechnet, Schleifenschutz; ×N, ohne Wiederholung, verdeckt; Import aus Text; fünf eigene Beispiele; Spieler würfeln auf freigegebenen Tabellen, der Server würfelt) |

### Eingebaute Vorlagen (eigene Formulierung)

Charakter, NSC, Bösewicht, Ort, Stadt, Fraktion, Gottheit / Religion, Kreatur, Spezies, Gegenstand,
Magiesystem, Kultur, Historisches Ereignis, Quest, Sitzung, Beziehung, Charakterbogen-Entwicklung.

## 3. Werkzeuge

| Werkzeug | vvd | Yggdrasil |
|---|---|---|
| **Zeitstrahl:** Ereignisse (Zeitpunkt) und Zeiträume (Epochen), zoombar, Hand-/Auswahlwerkzeug | ja | ✅ |
| Zeitstrahl-Einstellungen: Genauigkeit (Jahr/Monat/Tag), Datumsbereich, eigene Jahreszählung/Zeitalter, Monate, Tage & Wochen, Monde, Banner | ja | ✅ |
| Zeitstrahl-Kalenderansicht | ja | ✅ |
| **Beziehungsbaum:** Personen-Knoten (mit Karten verknüpft), Notizen, Text, Schlagworte, mehrere Blätter | ja | ✅ (Vorlagen Familie, Kampagne, Gilde, Militär, Königshof; eigene Beziehungsarten mit Farbe, Linienart, Richtung; automatisch anordnen) |
| Beziehungsarten mit Farbe und Linienstil; Vorlagen Familie / Unternehmen / Militär / Königshof / leer | ja | ✅ |
| **Leinwand:** unendliches Whiteboard mit Stift, Notizzetteln, Bildern, Karten-Kacheln, Formen, Pfeilen, Text, Rahmen | ja | ✅ (Formen Rechteck/Ellipse/Raute; Pfeile docken an Objekte an; Rahmen nehmen Inhalt mit; Bilder per Knopf, Ziehen oder Einfügen; Lasso- und Mehrfachauswahl, Größe ändern, Ebenen, Duplizieren, Rückgängig/Wiederholen) |
| **Bildkarte:** eigenes Bild hochladen, Orte (Pins) und Zonen markieren, mit Karten verknüpfen | ja | ✅ (Zoomen/Verschieben, Pins mit Symbol, Farbe, Beschriftung; Zonen als Polygone; Ebenen; Markierungsliste; „Auf Karte …“ in der Kartenansicht) |
| **Kartenmaler:** Gelände malen (Meer, Grasland, Acker, Wüste, Ödland, Wald, Nadelwald, Dschungel, Sumpf, Tundra, Gebirge), Pinselgröße in km, Flüsse, Wege, Pins, Regionen, Beschriftung, Ebenen, Maßstab, Größenvorgaben (Insel/Land/Kontinent/eigene) | ja (Beta) | ✅ (2D-Raster mit 11 Geländearten, Pinsel mit Größe in Zellen/km, Radierer, Füllen, zufällige Landmasse; Flüsse und Wege mit Namen; Pins mit Symbol, Farbe und Kartenverknüpfung; Regionen; Beschriftungen; Ebenen; Maßstabsleiste; Größenvorgaben Insel/Land/Kontinent/eigene; Rückgängig/Wiederholen; lauflängenkodiert gespeichert; Export als PNG) |
| 3D-Ansicht des Kartenmalers | ja | ✅ N8 (mit Ich-Perspektive) |
| Kartenmaler: Brücken automatisch, wo Wege Flüsse oder Wasser kreuzen | – | ✅ (berechnet, nicht gespeichert: Weg × Fluss und Wegstücke über Meer; Fahrbahn mit Bohlen und zwei Geländern, Breite aus dem Weg; über 3 km Wasser gestrichelte Fähre; im Ebenen-Panel abschaltbar; Editor, PNG-Export und Vorschau) |
| Kartenmaler: Flüsse und Wege als Teil des Geländes | – | ✅ P32 (natürlicher Verlauf mit wachsender Breite, Ufer, Strömung, Mündungen, Zuflüsse; Wege und Straßen mit Belag und Rand je Gelände, saubere Kreuzungen; Täler und Brücken in 3D; Editor, Vorschau, PNG, Spieltisch) |
| Kartenmaler: schärfere, weichere Darstellung und Ortsgrafiken (Burg, Stadt, Dorf, Dungeon …) | – | ✅ N12 (handgezeichneter Stil: Leinwand in Bildschirmauflösung, geglättete Küsten und Geländegrenzen, Küstenlinien im Wasser, Muster über die Zellgrenzen, Pergament; Pin-Art mit neun eigenen Ortsgrafiken, Größe nach Bedeutung; Editor, Vorschau, PNG, Spieltisch, 3D) |
| Verschachtelte Karten (Pin führt zur Karte von Dorf/Haus, Brotkrumen zurück) | – | ✅ (Pins und Zonen der Bildkarte, Pins und Regionen im Kartenmaler: „Führt zu Karte …“; Doppelklick geht hinein, mit kurzem Hineinzoomen; Brotkrumen „Land › Dorf › Haus“; am Spieltisch nur in freigegebene Karten; Umbenennen zieht die Verweise nach) |
| Stempel für Kartenbau (Wände, Türen, Möbel, Gegner …), eigene Grafiken | – | ✅ N7 (neues Werkzeug **Gefechtskarte**: Hexfeld-Raster, 1 Feld = 5 ft; 21 handgezeichnete Stempel in 8 Gruppen – Wand, Tür, Tisch, Stuhl, Kiste, Fass, Gegner-Marker, Blut; Setzen, Einrasten auf Feldmitte bzw. Wände/Türen auf Feldkanten, Drehen in 60°-Schritten, Skalieren, Messen in ft; eigene Stempel hochladen; Ebenen mit „nur DM“; PNG, PNG für Spieler, „Den Spielern zeigen“) |
| **Notizen:** schnelle Notizzettel | ja | ✅ (Raster/Liste, Farben und Farbfilter, Anheften, Suche, [[Links]] als Chips, Löschen mit Rückgängig) |
| **Welt-Graph:** alle Karten und Verknüpfungen als Netz | ja | ✅ (Kanten aus [[Links]], Verweis-Eigenschaften und Beziehungsbäumen; kraftbasiertes Layout ohne Zusatzbibliothek; Farben, Filter nach Typ/Ordner/Tag/Kantenart, Suche, Fokus auf Nachbarn mit Tiefe, Doppelklick öffnet Karte) |
| **5e Charakterbogen** | ja | ✅ |
| **5e Wertblock (Stat Block)** | ja | ✅ |
| Daggerheart-Charakterbogen und -Gegner, Call-of-Cthulhu-Bogen | ja | ⬜ (nach Bedarf) |
| Werkstatt für eigene Werkzeuge (Code) | ja | ➖ |

## 4. Spieltisch (DM- und Spielerseite)

Aus dem Gespräch vom 10.12.2026: ein Werkzeug mit zwei Seiten, für einen kleinen Kreis auf eigenem Server/NAS.
Offene Pakete: `AUFGABEN.md`, Technik des Erledigten: `TECHNIK.md`.

| Funktion | Yggdrasil |
|---|---|
| Im Netz erreichbar, DM-Anmeldung | ✅ `YGGDRASIL_HOST`, Passwort + Cookie (N1); abgelehnte Anfragen laufen nach Neuanmeldung weiter (L9); Anmeldungen überstehen Neustarts (P18) |
| Spieltisch auf Handy und Tablet: Reiter unten, große Tippflächen, Gefechtskarte mit Touch | ✅ P19 (unter 800 px bzw. Handy quer: Reiter Karte · Bogen · Würfeln · Protokoll · Mehr, Blätter statt schwebender Knöpfe, Bogen einspaltig, Würfeln mit großen Knöpfen, Dialoge als Vollbild, sichere Ränder, Tastatur verdeckt keine Eingaben; Gefechtskarte: ein Finger zieht Figur/Karte, zwei Finger zoomen, langer Druck Figur = Schnellmenü / frei = Ping, Doppeltipp = Zoom, Lineal und Zielmodus per Tippen; Questboard-Status per Auswahl; Tablet der Spielleitung ohne verdeckte Zoomleiste) |
| Übers Internet spielen ohne Router-Freigabe | ✅ P18 (Assistent 🌐 Internet: Cloudflare-Schnelltunnel starten/stoppen oder Tailscale/`tailscale serve`, Programme nur erkennen, Verbindungstest, Einladungsadresse; Pflicht-Passwort, Links mit Ablauf/Sperre, Bremse gegen Raten, Origin-/Host-Prüfung, sichere Cookies; eigener STUN/TURN für Ton teilen; Bandbreiten-Hinweise; Anleitung `docs/INTERNET.md`, Prüffälle `npm run pruefen:zugang`) |
| Betrieb auf NAS/Server mit Docker | ✅ P25 (Image für amd64/arm64 ohne Root, `compose.yaml` mit Healthcheck und optionalem Cloudflare-Tunnel, vertrauenswürdige Proxys `YGGDRASIL_PROXY`, sauberes Beenden, Schreiben ohne halbe Dateien, Protokoll ohne Geheimnisse; Anleitung `docs/NAS.md`, Prüffälle `npm run pruefen:zugang` und `pruefen:docker`; Image-Bau noch nicht am echten Gerät geprüft) |
| Benutzerkonten, Welten mit Besitzer und Mitspielleitung | ✅ P23 (freiwillig einschaltbar; Admin/Nutzer, Registrierung aus · nur mit Einladung · offen mit Freigabe, Passwort-Link vom Admin, eigene Daten als ZIP, Konto löschen, Welt teilen/übergeben; eine Routentabelle mit Rollen, fremde Welten 404; Prüffälle `npm run pruefen:konten`) |
| Automatische Sicherung mit Wiederherstellen je Welt | ✅ P26 (täglich mit Nachholen, zweites Ziel, Aufbewahrung nach Tagen/Wochen/Monaten, Prüfsummen, Warnung für Admins, Besitzer holen eigene Welten zurück, Ernstfall mit `npm run sicherung`) |
| Grenzen je Konto, Verwaltung, Welt löschen und zurückholen | ✅ P27 (Speicher, Welten, Spieler, Datei- und Dokumentgröße mit Ausnahmen je Konto, Mindestreserve des Datenträgers, Anfragebremse, Grenze für Live-Verbindungen, kein Aussperren durch Fehlversuche; Admin-Seite mit Suche und Protokoll; Prüffälle `npm run pruefen:grenzen`) |
| Impressum, Datenschutz, Nutzungsregeln, Inhalte melden, Welt sperren | ✅ P29 (Seiten vom Admin ausgefüllt, vorher bleibt die Registrierung zu; Liste der gespeicherten Daten; Zustimmung mit Fassung; Melden auch ohne Konto; Einsicht nur je Meldung und protokolliert; Sperre mit Begründung und Stellungnahme; Löschliste gegen das Wiederauftauchen aus Sicherungen; Prüffälle `npm run pruefen:rechtliches`) |
| Sicherheitsprüfung vor dem öffentlichen Betrieb | ✅ P28 (strenge Content-Security-Policy, Grenzen für Anfragen und Rechenzeit, Rechte nach langsamer Übertragung erneut geprüft, sicheres HTML; Bericht und Checkliste `docs/SICHERHEIT.md`) |
| Befehlspalette, Blockmenü, Erwähnungen, Text als Karte, Tabellenansicht | ✅ P30 (Strg+K mit Volltextsuche ohne Akzente, „/“ und „@“ im Karteneditor, markierten Text auslagern, Karten eines Typs als Tabelle mit gemeinsamem Ändern; Spieler finden nur Freigegebenes) |
| Spieler mit Einladungslink, Spieler sehen nur Freigegebenes | ✅ `.spieler.json`, Server-Filter, Spieltisch (N2); Regeln für Wiki und Server in einer Datei `src/sichtbarkeit.mjs` (L8) |
| DM zeigt den Spielern eine Karte (Bildkarte/Kartenmaler) | ✅ `.tisch.json`, „Den Spielern zeigen“ (N3.a–c), Spieltisch erfährt es sofort über den Live-Abgleich (P1) |
| Ebenen bzw. einzelne Pins „nur DM“ | ✅ `nurDm` an Ebenen und Einträgen, Server- und Wiki-Filter (N3.d) |
| Spieler sehen und pflegen ihren eigenen Charakterbogen, sehen eigene Gegenstände | ✅ „🧙 Mein Bogen“ (`~bogen`), Server lässt nur den zugeordneten Bogen speichern, Gegenstände mit „Besitzer“ (N4) |
| Würfeln (auch aus dem Bogen heraus, gemeinsames Protokoll optional) | ✅ 🎲-Leiste am Spieltisch und auf der Arbeitsfläche, Klick auf Werte im 5e-Bogen, gemeinsames Protokoll mit verdeckten Würfen der Spielleitung (N5); gewürfelt wird auf dem Server (P24) |
| Sicht der Spielfiguren: Wände blockieren, Licht und Dunkelsicht begrenzen, was Spieler sehen | ✅ N10 (Gefechtskarte: Figuren mit Spieler-Zuordnung, nur die eigene ziehbar (Server prüft); Dunkelsicht und getragenes Licht aus dem 5e-Bogen oder an der Figur; Lichtquellen Kerze/Fackel/Laterne/Zauber „Licht“ mit hell/dämmrig, an/aus; Grundhelligkeit hell/dämmrig/dunkel; Wände und geschlossene Türen versperren, Doppelklick öffnet Türen; Nebel am Spieltisch: schwarz, Erkundetes grau ohne Figuren und Gegner; DM: Sicht an/aus, „Ansicht wie Figur X“; verdeckt wird auf dem Server, P24 ✅) |
| Live-Abgleich: Figurenzüge, Würfe, gezeigte Karte und Änderungen erscheinen in anderen Tabs in unter 1 s | ✅ P1 (Server-Sent Events `…/ereignisse`, gefiltert nach denselben Sichtbarkeitsregeln, verdeckte Würfe nur an die Spielleitung; Wiederverbinden mit Backoff, sonst Rückfall auf 3-s-Abfrage) |
| Kampfverwaltung: Kampfleiste mit Initiative, Runde/Zug, aktiver Figur und TP; Spieler sehen die Reihenfolge ohne verborgene Gegner | ✅ P2 (seitliche Leiste auf der Gefechtskarte, Rechtsklick oder Mehrfachauswahl „in den Kampf“, Bonus aus 5e-Bogen/Wertblock, Würfe im Protokoll (NSC verdeckt), Gleichstand: Bonus, dann Zufall, Ziehen zum Umstellen, TP als Wert oder ±, mit dem Bogen synchron, Besiegte überspringen; Spieler würfeln und pflegen TP der eigenen Figur über eine geprüfte Route, Gegner nur als TP-Stufe) |
| Figuren-Schnellmenü: Zustände, TP-Balken, Höhe und Haltung direkt an der Figur | ✅ P3 (Rechtsklick auf Figur/Gegner-Marker mit den Kampf-Punkten aus P2; 15 Zustände + Erschöpfung als eigene Symbole, TP-Balken mit ± aus der Kampfleiste, Höhe in ft als Plakette, Haltung als Randfarbe; Spieler ändern nur die eigene Figur (Server prüft), sehen bei Gegnern nur grobe TP; live) |
| Gruppenkasse und Gruppeninventar: gemeinsame Münzen mit Buchungsliste, Aufteilen, Gegenstände an Figuren geben und zurück, Beute nach dem Kampf | ✅ P16 (Werkzeug „💰 Gruppenkasse“ und 💰-Feld neben 🎵/🎲; KP–PM mit 5e-Kursen, Wechselgeld, Aufteilen mit Rest, Bogen ↔ Kasse; Inventar aus Bibliothek oder frei mit Summen für Gewicht und Wert, Träger, Lagerort; Geben/Zurück über Gegenstand-Karten wie P13; Beute-Dialog auch in der Kampfleiste; Rechte ansehen/buchen/alles, Server prüft, Verlauf mit Namen, live; Block mit Vorschau; Prüffälle `npm run pruefen:gruppe`) |
| Standard-Gegenstände aus den 5e-Grundregeln (SRD 5.2.1): Spieler und DM wählen aus einer Bibliothek, es entsteht sofort eine Gegenstand-Karte | ✅ P13 (📚-Dialog in der Kopfleiste und im 5e-Bogen, 461 Einträge, Anzahl statt Doppelkarten, Server prüft Besitzer) |
| Bestiarium und Zauber aus dem SRD 5.2.1: suchen, filtern, Monster auf die Gefechtskarte ziehen (Gegner mit Wertblock), eigene Kopien | ✅ P8 (📚 Reiter „Monster“ und „Zauber“, 331 Kreaturen und 339 Zauber auf Deutsch, Palette „🐉 Bestiarium“ auf der Gefechtskarte, Wertblock wird wiederverwendet, Homebrew-Kopie als Karte, Zauber in den 5e-Bogen) |
| Sitzungen planen und nachbereiten, Rückblicke für Spieler, „Was die Gruppe weiß“ | ✅ P7 (Vorlage „Sitzung“ mit GM-Abschnitten Planung/Vorbereitete Szenen; 📅 Sitzungsübersicht mit Zeitachse, „Als gespielt markieren“, Rückblick schreiben, Freigegebenes je Sitzung; Rückblick-Buch am Spieltisch (Doppelseite, Klick/Pfeiltasten/Wischen, Inhaltsverzeichnis), im Wiki und Export als Seitenfolge; geplante Sitzungen sehen Spieler nicht) |
| Wurfkarten: Angriffe und Zauber aus Bogen/Wertblock würfeln, Ziele wählen, Rettungswürfe, „Schaden auf Ziel anwenden“ | ✅ P6 (🎲 an Angriffen/Zaubern im 5e-Bogen und an Aktionen im Wertblock; Vorteil/Nachteil, kritisch = doppelte Schadenswürfel, Zaubergrad mit Hochstufen aus den P8-Daten; Ziele aus Kampfleiste/Gefechtskarte mit Treffer gegen RK, Rettungswurf je Ziel (Gegner: DM mit Wertblock-Bonus, Spieler selbst), halber Schaden, Resistenz/Anfälligkeit/Immunität, Anwenden voll/halb/doppelt/Heilung mit Zurücknehmen, live in Bogen und Kampfleiste; Server würfelt und prüft Rechte; Prüffälle `npm run pruefen:wurfkarten`) |
| Zauber und Angriffe zielen: 🎲 bei offener Gefechtskarte startet den Zielmodus mit Fläche bzw. Reichweite aus den Daten | ✅ P15 (Flächenzauber legen die P4-Fläche in Datengröße – Kegel/Linie am Wirker drehbar, Kugel/Würfel/Zylinder an einem Punkt in Reichweite, Ausstrahlung um den Wirker –, Getroffene werden abwählbare Ziele, Fläche optional liegen lassen; Einzelziele nur in Reichweite (Berührung/Nahkampf angrenzend, Langwaffe 10 ft, Fern bis Reichweite, jenseits Normal Nachteil vorgeschlagen), Rest ausgegraut mit Abstand und Grund; Zielanzahl aus den Daten, Geschosse/Strahlen einzeln gewürfelt, auch mehrfach auf dasselbe Ziel; Filter nur Gegner/Verbündete, Haltung aus P3 farbig; Selbst-Zauber ohne Zielwahl; Esc bricht ab; Server prüft Spielerziele nach; Prüffälle `npm run pruefen:zielen`) |
| Mauern frei setzen: Linienzüge an Hexecken/-mitten oder frei, schräg und durch Felder; Türen, Fenster, unsichtbare und niedrige Mauern | ✅ P22 (🧱 Mauer-Werkzeug der Gefechtskarte: Klicken setzt Punkte, Doppelklick/Enter beendet, Esc bricht ab, Umschalt = frei; Raum (Rechteck) und Turm (Kreis); Punkte ziehen/einfügen/löschen, Segment teilen, löschen oder als Tür/Fenster abtrennen; Arten Mauer · Tür (offen/zu/verschlossen) · Fenster · unsichtbar · niedrig; Sicht, Licht, Figur ziehen, Lineal und Zielwahl beachten sie, Zauberflächen auf Wunsch; Spieler öffnen/schließen angrenzende Türen, der Server prüft Züge und Türen; alte Wand-/Türstempel gelten weiter und lassen sich umwandeln; Prüffälle `npm run pruefen:mauern`) |
| Schönere Kartengrafik 2D und 3D: Geländetexturen, Küsten mit Brandung, Relief, Bodenkacheln und Mauern mit Tiefe; 3D mit Tageszeit, Schatten, Wasser, Dunst, Bäumen und Felsen | ✅ P21 (Grafikstufe niedrig/mittel/hoch je Gerät, „niedrig“ = Darstellung wie vorher; Kartenmaler: kachelbare Geländetexturen, weiche Übergänge, Meerestiefe, Wellenzeichen, Brandung, Schummerung aus dem Höhenfeld, Schatten unter Wald/Gebirge, Schrift mit Lichthof, Pergamentgrund abschaltbar; Gefechtskarte: 🎨 Boden malen (Taste B) mit Stein, Pflaster, Holz, Erde, Gras, Höhle, Sand, Wasser, Pinsel 1/7/19 Felder, gemusterter Grundboden, Mauern mit Steinmuster und Schatten, Türen mit Blatt/Angeln/Schloss, Fenster mit Sprossen, weiche Schatten unter Figuren, Raster-Deckkraft einstellbar; 3D: Tageszeit-Regler mit Sonnenstand und Schatten, Dunst-Regler, bewegtes Wasser, instanzierte Bäume und Felsen, weichere Kamera und Kamerafahrt beim Zurücksetzen; alles eigene, im Code erzeugte Grafik) |
| Dächer und Stockwerke: mehrere Ebenen je Gefechtskarte mit eigenem Boden, Mauern, Licht und Nebel; Treppen, Leitern, Falltüren; Dächer, die beim Hineingehen verschwinden | ✅ P12 (Ebenenwahl oben links, Spieler nur auf Ebenen mit eigener Figur; 🏢 Stockwerke: Name, Höhe in ft, Boden je Ebene oder durchsichtig, „Ebene darüber“/„Keller“, untere Ebene blass durchscheinen lassen (aus/nur DM/alle); Werkzeuge Treppe (zwei Klicks über zwei Ebenen) und Dach (Pinsel 1/7 Felder, Ziegel/Schiefer/Stroh/Holz); Schnellmenü „Hoch/Runter“ auf Treppenfeldern, der Server prüft Spielerzüge; Sicht, Licht, erkundete Felder und Ziele je Ebene; Abstand über Ebenen = Ebenenhöhe + Flughöhe; Dächer verdecken für Spieler das Innere samt Figuren, Gegnern und Licht, bis eine eigene Figur darunter steht, Spielleitung sieht sie halb durchsichtig; alte Karten = eine Ebene „Erdgeschoss“; Prüffälle `npm run pruefen:ebenen`) |
| Lineal mit Wegpunkten und Zauberflächen (Kegel, Kugel, Linie, Würfel) auf dem Hexraster | ✅ P4 (📏 Lineal: Ziehen oder Klicken mit Wegpunkten, ft je Abschnitt und gesamt, live für alle, „Figur entlang des Wegs ziehen“ für die eigene bzw. als DM jede Figur; ✨ Flächen in ft mit Farbe, an Figur/Gegner anheftbar, bleiben liegen; getroffene Felder nach der Mittelpunkt-Regel; Spieler setzen/entfernen nur eigene Flächen (Server prüft), „nur DM“-Flächen; Prüffälle `npm run pruefen:flaechen`) |
| Musik und Geräusche: Wiedergabelisten der Spielleitung laufen bei allen Spielern mit, Lautstärke je Spieler | ✅ P9 (eigene Tondateien in `.audio`, 🎵-Feld neben dem 🎲: Listen, Abspielen/Pause/Weiter/Zurück/Stopp, Wiederholen Liste/Titel, Zufall, Überblenden, Lautstärke für alle; Spieler steigen an der laufenden Stelle ein, „Ton an“ bei Autoplay-Sperre, eigene Lautstärke und Stumm im Browser; Geräuschquellen auf der Gefechtskarte noch offen) |
| Karten-Feinheiten: Pins bündeln, Reisezeit, Gefechtskarte als Ziel, Geräuschquellen mit Reichweite | ✅ P31 (Bündel in 2D und 3D ohne Hinweis auf Verborgenes; Reisezeit mit Zwischenpunkten und eigenem Tempo; Geräusche leiser mit Abstand zur eigenen Figur, je Ebene, Spieler bekommen nur Hörbares ohne Ort und Dateinamen; `npm run pruefen:kartenfein`) |
| Spieler immer auf der Karte: eine Figur je Spieler auf jeder Gefechtskarte, die Gruppe als ein Marker auf der Weltkarte | ✅ P35 (der Server ergänzt fehlende Figuren ohne Doppelte, Startbereich wählbar, „Abwesend“ mit Rückweg an den Platz im Kampf; Gruppenmarker in 2D, 3D, Vorschau, PNG und auf Bildkarten, live, auf Wunsch von Spielern beweglich; `npm run pruefen:spielerfiguren`) |
| Ton der Spielleitung übertragen (Spotify, YouTube … aus einem Browser-Tab), nur die Spielleitung braucht ein Konto | ✅ P14 (🎵 Ton teilen im Musikfeld: Tab-Audio per WebRTC direkt an jeden Spieler, Signalisierung gezielt über `…/ton` und den Live-Kanal, ohne fremde Server; Probeton, Liste der Zuhörenden, „Freigabe beenden“; Spieler mit eigener Lautstärke/Stumm, Pegel, „Ton an“, automatische Neuverbindung; Prüffälle `npm run pruefen:ton`) |
| Questboard: Aufträge als Brett (Gerücht · Angenommen · Erledigt · Gescheitert), Ziele und Spuren einzeln freigeben | ✅ P17 (Quest = Karte Ereignis › Quest mit Auftraggeber, Ort, Belohnung, Status, Priorität, Angenommen/Erledigt in (Sitzung, beim Ziehen vorbelegt), Zielen zum Abhaken und Spuren mit Kartenverweisen; Werkzeug „📌 Questboard“ als Anschlagbrett mit Zetteln, Ziehen zwischen Spalten, Filter Ort/Auftraggeber/Sitzung, Suche, Sortierung; Spieler sehen nur freigegebene Quests/Ziele/Spuren (`sichtbarkeit.mjs`), setzen eigene Notiz und Stern (Server prüft); live; am Spieltisch „📌 Quests“, als Block `{{dok:…}}` mit Vorschau (auch Export), in „Was die Gruppe weiß“; Prüffälle `npm run pruefen:quests`) |
| Zeigen und Herholen: langer Klick = Ping für alle, Spielleitung holt alle Ansichten auf eine Stelle | ✅ P5 (Gefechtskarte, Kartenmaler, Bildkarte: langer Klick oder Alt+Klick im Hand-/Auswahlwerkzeug, pulsierender Ring in der Farbe des Absenders mit Namen, flüchtig; Randpfeil für Pings außerhalb des Ausschnitts, Klick springt hin; „📣 Alle hierher“ bzw. Umschalt+langer Klick der Spielleitung zieht Spieler auf Karte, Stelle und Zoom; Spieler nur auf sichtbaren Karten, Nebel bleibt zu; Drosselung; Prüffälle `npm run pruefen:zeigen`) |
| Spieler sehen die gezeigte Karte in der Editor-Darstellung (schreibgeschützt, nur Freigegebenes) | ✅ Kartenmaler/Bildkarte mit `nurLesen`, Doppelklick auf Pins, „PNG für Spieler“ (N11); Wiki und Export bleiben bei der SVG-Vorschau |
| Qualität und Oberfläche: einheitliche Gestaltung, Kontrast hell/dunkel, Tastatur und Fokus, Meldungen statt stiller Fehler, kleineres Startbündel, alle Prüfskripte in einem Befehl | ✅ P20 (`styles/gestaltung.css`, `useDialog`, `meldungen.ts`, Wurfprotokoll in `.wuerfe.json`, Codesplitting 485 → 432 kB, `npm run pruefen`; Fundliste in `docs/QUALITAET.md`) |

---

## Reihenfolge

1. **Karten 2.0** – Typen, Untertypen, Eigenschaften, Abschnitte, Vorlagen, Titelbild. ✅
2. **Arbeitsfläche** – Startseite, Kontextmenü, Rückgängig, geteilte Ansicht mit Tabs. ✅
3. **Zeitstrahl** mit eigenem Kalender. ✅
4. **Beziehungsbaum** ✅ und **Welt-Graph** ✅.
5. **Bildkarte** mit Pins und Zonen. ✅
6. **Leinwand** und **Notizen**. ✅
7. **5e Charakterbogen** und **Wertblock**. ✅
8. **Blöcke in Karten** (Werkzeuge in eine Karte einbetten). ✅
9. **Kartenmaler** (2D-Gelände). ✅
10. **Wiki-Ansicht**. ✅
11. **Spieltisch** – N1 → N2 → N3 → N4 → N5 ✅, danach Sicht der Spielfiguren (N10 ✅). N11 (Editor-Darstellung am Spieltisch) ✅. Live-Abgleich (P1) ✅. Standard-Gegenstände (P13) ✅. Sitzungszentrale (P7) ✅. Kampfverwaltung (P2) ✅. Figuren-Schnellmenü (P3) ✅. Musik (P9) ✅. Versionsverlauf und Spoiler (P11) ✅. Zufallstabellen (P10) ✅. Lineal und Zauberflächen (P4) ✅. Bestiarium und Zauber (P8) ✅. Ton teilen (P14) ✅. Wurfkarten (P6) ✅. Zielen (P15) ✅. Gruppenkasse (P16) ✅. Questboard (P17) ✅. Zeigen und Herholen (P5) ✅. Übers Internet spielen (P18) ✅. Mobilansicht (P19) ✅.
12. **Karten-Ausbau** – verschachtelte Karten (N6 ✅), Stempel (N7 ✅), 3D-Ansicht (N8 ✅), Brücken (N9), schönere Darstellung mit Ortsgrafiken (N12 ✅), Mauern frei setzen (P22 ✅), schönere Kartengrafik 2D/3D (P21 ✅), Dächer und Stockwerke (P12 ✅); unabhängig von 11.
