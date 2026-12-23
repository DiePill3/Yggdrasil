# Offene Aufgaben

Stand: [STAND.md](STAND.md) · Erledigtes: [TECHNIK.md](TECHNIK.md) · Funktionsstand: [BAUPLAN.md](BAUPLAN.md) · Aufbau: [../CLAUDE.md](../CLAUDE.md).

## Regeln
- Direkt auf `feat/grundversion`, nacheinander. Commit mit Co-Authored-By. Nicht pushen.
- Nur genannte Dateien lesen; CSS in eigene Datei unter `src/styles/`; geteilte Dateien (`App.tsx`, `types.ts`, `server/*.mjs`) nur knapp ergänzen.
- Neues Werkzeug: `DokArt`/`DOK_ARTEN` in `types.ts`, Komponente nachgeladen in `App.tsx`, Vorschau in `DokVorschau.tsx` (reines SVG, Export).
- Test: `PORT=519x YGGDRASIL_DATA=<Scratch> npm run dev`, nie mit `welten/`. Nur Geändertes im Browser prüfen.
- Fertig = `npx tsc --noEmit -p .` + `npm run build` fehlerfrei, getestet, BAUPLAN auf ✅, Eintrag hier löschen, Technik knapp in TECHNIK.md, Überblick in STAND.md nachziehen.
- Nur eigene Texte/Grafiken, nichts von vvd. *Entscheidung durch Sean-Paul* = vor dem Start fragen.
- Entschieden (N11): Wiki und statischer Export bleiben bei der SVG-Vorschau (`DokVorschau`), weil der Export ohne JavaScript funktionieren muss; nur der Spieltisch nutzt die Editor-Darstellung (`nurLesen`).

## Funktionen
- M2 Daggerheart, M3 Call of Cthulhu: vorerst nicht gebraucht (Sean-Paul, 2026-12-14).

## P – Ausbau nach Vergleich mit Foundry VTT und vvd (Stand 2026-12-14)
Nur Funktionsidee übernehmen, Aussehen und Texte eigen. Reihenfolge = Nutzen für eine kleine 5e-Runde. Größe S/M/L.
P12 (Stockwerke, Dächer), P19 (Mobil), P20 (Qualität, Fundliste `QUALITAET.md`), P21 und P22 sind fertig – siehe `TECHNIK.md`.

### Öffentlicher Betrieb auf dem NAS (Entscheidung Sean-Paul, 2026-12-23: auch für Fremde)
Fremde erst einladen, wenn P23–P29 fertig sind. Reihenfolge: P24 + P25 · P23 allein · P26 + P27 · P28 · P29. Der Betrieb am eigenen Rechner ohne Konten bleibt unverändert möglich.

- **P23 Benutzerkonten und Besitz an Welten (L).** Konten mit Name und Passwort (scrypt), Rollen Admin/Nutzer; jede Welt hat einen Besitzer, optional Mitspielleitungen. Jede Route prüft das Recht an der Welt; fremde Welten antworten wie nicht vorhanden (404), auch bei Bildern, Ton, Live-Ereignissen, Versionen, Papierkorb und Export. Registrierung einstellbar: aus · nur mit Einladung (Standard) · offen mit Freigabe durch Admin. Passwort ändern, Zurücksetzen über einen einmaligen Link vom Admin (kein Mailversand), Konto samt Welten löschen, eigene Daten herunterladen. Umstellung: vorhandene Welten gehen an das erste Admin-Konto. Einladungslinks der Spieler gelten weiter. Der Internet-Assistent (P18) ist nur für Admins.
- **P24 Verborgenes auf dem Server filtern (L).** Bisher verdeckt nur der Browser: Gegner im Nebel, unerkundete Bereiche, Räume unter Dächern und andere Ebenen stehen in den Entwicklerwerkzeugen. Der Server schickt Spielern künftig nur, was ihre Figuren sehen oder erkundet haben, auch in Live-Ereignissen, Kampfleiste, Zielwahl und Fehlermeldungen. Würfe laufen auf dem Server statt im Browser.
- **P25 Betrieb auf dem NAS (M).** Docker-Image und Compose-Datei (amd64 und arm64, ohne Root, Datenordner als Volume, Healthcheck), vertrauenswürdige Proxys einstellbar (`YGGDRASIL_PROXY`, sonst nur Loopback) für echte Besucheradresse, HTTPS-Erkennung und Origin-Prüfung, sauberes Beenden, Protokoll ohne Geheimnisse, Anleitung für NAS mit Reverse-Proxy und festem Cloudflare-Tunnel sowie für Updates.
- **P26 Automatische Sicherung (M, nach P23).** Zeitgesteuerte Sicherung aller Welten samt Bildern und Ton, Aufbewahrung nach Tagen/Wochen, zweiter Zielordner, Wiederherstellen je Welt in der App, Warnung bei Fehlschlag, Prüfung der Sicherung.
- **P27 Grenzen je Konto und Verwaltung (M, nach P23).** Speicherplatz, Zahl der Welten und Spieler je Konto, Anfragebremse, Grenze für Live-Verbindungen; Admin-Seite mit Konten, Verbrauch, Sperren und Protokoll.
- **P28 Sicherheitsprüfung (M, nach P23–P27).** Alle Routen mit fremdem Konto, Spieler und ohne Anmeldung durchtesten; gespeicherter Schadcode in Karten, Namen, Import und Dateien; Content-Security-Policy, Pfade, Abhängigkeiten. Funde beheben, Rest dokumentieren. Vor dem ersten fremden Nutzer Pflicht.
- **P29 Rechtliches und Melden (S–M, nach P23).** Seiten für Impressum, Datenschutz und Nutzungsregeln, vom Admin auszufüllen (Texte liefert und prüft Sean-Paul); Inhalte melden, Admin kann eine Welt sperren. Ohne ausgefüllte Seiten bleibt die Registrierung zu.

Kleinere Verbesserungen (je S, einzeln oder gebündelt): Befehlspalette Strg+K mit Volltextsuche ohne Akzente · „/“-Menü für Blöcke · @-Erwähnung mit Alias-Vorschlägen · markierten Text „als Karte anlegen“ · Pins im Kartenmaler beim Herauszoomen bündeln · Reisezeit zwischen zwei Punkten im Kartenmaler · Tabellenansicht für Karten eines Typs mit Massenbearbeitung · Gefechtskarte als Ziel verschachtelter Karten · ~~`[[…]]` in Codeblöcken nicht verlinken~~ (P20) · Geräuschquelle auf der Gefechtskarte mit Reichweite in ft, leiser mit Abstand zur eigenen Figur (Rest von P9; Abspielen über `src/musik.ts`, Daten in der Gefechtskarte).
