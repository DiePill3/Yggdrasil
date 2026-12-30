# Sicherheit

Ergebnis der Sicherheitsprüfung P28 (Dezember 2026), verbleibende Risiken und Checkliste für alle, die Yggdrasil
öffentlich betreiben. Technische Einzelheiten: [TECHNIK.md](TECHNIK.md), Betrieb: [NAS.md](NAS.md).

Es war eine eigene Prüfung mit Blick in den Code und Tests an einer lokalen Testinstanz, **kein externes Gutachten**.
Ein zweiter Durchgang ohne Kenntnis der ersten Ergebnisse fand weitere Lücken; auch diese sind behoben. Die Prüfung senkt
das Risiko, beweist aber nicht, dass es keine Lücken gibt.

## Was geprüft wurde

- **Rechte:** jede Route ohne Anmeldung, als Spieler, Mitspielleitung, fremdes und gesperrtes Konto; Kennungen im Rumpf;
  abgewandelte Weltnamen; Rechteentzug, während eine Anfrage läuft; Wettläufe bei Einladungen und Konten; letzter Admin.
- **Sperren und Melden:** Umgehen einer Sperre über Sicherung, Papierkorb, Übergabe und bestehende Verbindungen.
- **Gespeicherter Schadcode:** Kartentexte, Notizblöcke, Links, Titel, Farben, Rechtstexte, Import (Markdown, Obsidian, auch als hochgeladenes ZIP, P33),
  Export, hochgeladene Dateien. Mit harmlosen Testmarken im Browser nachgewiesen.
- **Kopfzeilen, fremde Seiten, Proxys, Pfade, ZIP-Namen, Fehlermeldungen, Protokolle.**
- **Überlast:** große und langsame Anfragen, Passwortprüfung, Sichtberechnung, reguläre Ausdrücke, verschachtelte Daten.
- **Docker-Vorgaben** (nur gelesen, siehe unten) und **Abhängigkeiten** (`npm audit`: keine bekannten Schwachstellen).

`npm run pruefen:sicherheit` hält die Funde als Prüffälle fest und läuft bei `npm run pruefen` mit.

## Behobene Funde

### Ernst

| Fund | Behebung |
|---|---|
| Eine gesperrte Welt ließ sich über eine abweichende Schreibweise ihrer Kennung weiter öffnen. | Nur die genaue Schreibweise gilt; alles andere antwortet wie eine Welt, die es nicht gibt. |
| Eine Gefechtskarte mit übergroßen Werten konnte den Server lange blockieren oder abstürzen lassen. | Grenzen beim Speichern, sparsamere Berechnung und ein Rechenzeitkonto je Welt. |
| Ein einzelner Figurenzug auf einer Karte mit unsinnigen Maßen konnte den Server abstürzen lassen; ähnlich beim Zielen. | Maße und Größen gelten nur in den Grenzen, die auch der Browser setzt. |
| Kleine, präparierte Anfragen (auch von Spielern) oder viele große Vorlagen konnten den Arbeitsspeicher füllen. | Der Bedarf wird vor dem Einlesen geschätzt und ist je Anfrage, je Person und insgesamt begrenzt; Vorlagen haben eine gemeinsame Grenze. |
| Eine Karte mit sehr vielen Angaben konnte den Server beim Öffnen viele Sekunden anhalten. | Schnelleres Einlesen und eine engere Grenze für Angaben. |
| Über eine präparierte Farbe in einer Gefechtskarte konnte Schadcode im Browser anderer Teilnehmer laufen. | Farben werden geprüft; zusätzlich verbietet die neue Richtlinie eingebettete Skripte. |

### Mittel

- Entzogene Rechte galten bei einer langsam übertragenen Anfrage noch bis zu deren Ende. Jetzt wird nach dem Lesen erneut geprüft.
- Spieler konnten Bilder abrufen, deren Dateinamen sie kannten, obwohl die Spielleitung sie nicht freigegeben hatte.
- Nahm ein Spieler einen Gegenstand ein zweites Mal aus der Bibliothek, enthielt die Antwort auch Hinweise und Abschnitte
  der Spielleitung zu dieser Karte.
- Über die Gruppenkasse konnten Spieler Besitzer und Anzahl fremder, auch verborgener Karten ändern und Bilder freigeben.
- Ein Wiki-Export verdoppelte den Platz aller Bilder, ohne auf freien Speicher zu achten.
- Große JSON-Anfragen hatten keine gemeinsame Speicher- und Zeitgrenze.
- Viele gleichzeitige Passwortprüfungen konnten den Server für alle anhalten.
- Beim Tonteilen ließ sich eine fremde Tab-Kennung angeben. Kennungen sind jetzt an die Person gebunden.
- Es gab keine Content-Security-Policy. Kartentexte durften Formulare und überdeckende Elemente enthalten.
- Einige Suchmuster wurden bei präpariertem Text sehr langsam.

### Gering

- Interne Fehlertexte gelangten nach außen.
- Anfragen von Nachbar-Subdomains wurden nicht streng genug geprüft.
- Zwei gleichzeitige Klicks konnten denselben Schaden doppelt anwenden.
- Dem Container fehlten Grenzen für Arbeitsspeicher und Prozesse.
- Die Pfadprüfung für Oberflächendateien und die Dateirechte der Spielerliste waren zu locker.

## Verbleibende Risiken

- **Betreiber und Admins sehen alles.** Welten liegen unverschlüsselt im Datenordner. Admins können Passwörter zurücksetzen und
  so in ein Konto kommen (protokolliert). Das gehört in die Datenschutzhinweise.
- **Fremde Bilder und Medien** aus dem Netz sind in Karten erlaubt. Der fremde Anbieter sieht dabei die Adresse der Betrachtenden.
- **Einladungslinks sind Schlüssel.** Wer den Link hat, ist dieser Spieler. Eine entfernte Mitspielleitung kann Links noch kennen:
  danach die Links der Spieler erneuern (↻).
- **Teilnehmer einer Welt vertrauen einander.** Mitspielleitungen dürfen fast alles ändern. Ein Spieler kann beim
  Neuverbinden die Live-Verbindung eines anderen stören, aber nicht mitlesen.
- **Überlast:** Einzelne Konten sind begrenzt. Viele Konten oder Adressen zusammen können ein kleines NAS trotzdem ausbremsen.
  Dagegen hilft nur Schutz davor, etwa beim Tunnelanbieter, und eine Registrierung nur mit Einladung.
- **Wiki-Exporte** zählen nicht zum Speicherplatz des Kontos. Sie sind in der Seitenzahl begrenzt und verschwinden nach einem Tag.
- **Meldungen** sind auf 500 begrenzt. Jemand könnte dieses Kontingent mit Unsinn füllen; Admins sollten regelmäßig nachsehen.
- **Sperren** treffen Kopien nur beim selben Besitzer. Dieselben Inhalte von Hand neu anzulegen verhindert niemand.
- **Verbindungstest:** Die Betreiberperson kann den Server im Assistenten eine beliebige Adresse aufrufen lassen.
- **Schaden anwenden:** Bricht der Server genau dabei ab, kann ein Wurf nur teilweise eingetragen sein.
- **Sicherungen** sind nicht verschlüsselt.

**Nicht geprüft:** Docker-Image, Compose und Tunnel am echten Gerät; Linux-Dateisysteme; eingebettete YouTube-Videos gegen den
echten Dienst; „Ton teilen“ mit einem echten Tab über das Internet (geprüft ist der Probeton zwischen zwei lokalen Tabs).

## Checkliste vor dem Öffnen

- [ ] Benutzerkonten eingeschaltet, Registrierung auf „nur mit Einladung“, Admin-Passwort lang und nur hier benutzt.
- [ ] Impressum, Datenschutz und Nutzungsregeln ausgefüllt und **von einer fachkundigen Person geprüft**.
- [ ] Am eigenen Gerät mit einer Testwelt ausprobiert: Anmelden, Spieler einladen, Karte zeigen, Neustart.
- [ ] Zugriff nur über HTTPS. Der Port ist nur unter `127.0.0.1` erreichbar, keine Router-Freigabe daran vorbei.
- [ ] Proxy-Prüfung aus [NAS.md](NAS.md) gemacht: Der Server sieht die echte Adresse der Besucher.
- [ ] Beim Tunnelanbieter Zusätze ausgeschaltet, die Skripte in Seiten einfügen (bei Cloudflare Rocket Loader,
      E-Mail-Verschleierung, automatisches Web Analytics). Die Richtlinie blockiert sie sonst und meldet Fehler.
- [ ] `cloudflared` in `compose.yaml` auf eine feste Fassung gesetzt und in die Aktualisierungen aufgenommen.
- [ ] `YGGDRASIL_SPEICHER` in `.env` passt zum Gerät (Vorgabe 1536 MB) und Container Manager zeigt keine Warnung dazu.
- [ ] `.env` mit `chmod 600` geschützt, Datenordner nur für den Benutzer aus `PUID` lesbar.
- [ ] Sicherung auf ein zweites Ziel eingerichtet und das Zurückholen **einmal geübt**.
- [ ] Probelauf mit der eigenen Runde, danach Protokoll und Meldungen durchgesehen.
- [ ] Festgelegt, wer Meldungen liest und Aktualisierungen einspielt.

Nach jeder Aktualisierung `npm audit` und `npm run pruefen` laufen lassen.

## Lücken melden

Bitte **keine Einzelheiten in ein öffentliches Issue schreiben.** Nutze im GitHub-Repository unter „Security“ die private
Meldung („Report a vulnerability“), sofern sie eingeschaltet ist. Fehlt sie, öffne ein Issue ohne Einzelheiten und bitte um
einen vertraulichen Weg. Hilfreich sind Fassung, betroffene Stelle, Schritte an einer **eigenen** Testinstanz und mögliche Folgen.
Teste nie an fremden Instanzen. Probleme mit Inhalten einer Instanz gehören stattdessen in deren Meldeformular.

Für Betreiber des Repositorys: Die private Meldung wird unter Settings → Security eingeschaltet („Private vulnerability reporting“).
