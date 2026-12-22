// Zauberflächen (P4): Kegel, Kugel/Kreis, Linie und Würfel auf der Gefechtskarte, Größen in ft.
// Liegen im Gefechtskarten-Dokument unter `daten.flaechen` (Liste) und `daten.flaechenWeg` ({ id: Zeitpunkt des Entfernens }).
// Gemeinsam für Browser und Server (darum JavaScript ohne Abhängigkeiten, Typen in flaechen.d.mts):
// Bereinigen, Zusammenführen (Spieler setzen eigene Flächen, die Spielleitung speichert die ganze Karte) und Rechte.
// Welche Felder eine Fläche trifft, berechnet src/messen.ts. Prüffälle: `npm run pruefen:flaechen`.

export const FORMEN = ['kegel', 'kugel', 'linie', 'wuerfel'];
export const FLAECHEN_FARBEN = ['#e8590c', '#1c7ed6', '#2b8a3e', '#7048e8', '#c2255c', '#f2b705', '#0c8599', '#495057'];
/** Größte Ausdehnung in ft */
export const MAX_FT = 1000;
/** Höchstzahl Flächen je Karte und gemerkter Löschungen */
export const MAX_FLAECHEN = 200;
export const MAX_WEG = 300;
/** Höchstzahl Flächen, die ein Spieler auf einer Karte liegen haben darf */
export const MAX_JE_SPIELER = 20;

const istObjekt = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v, max = 80) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
const zahl = (v, min, max) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : undefined);
const FARBE = /^#[0-9a-f]{6}$/i;

/** Eine Fläche bereinigen; ohne gültige ID oder Form null. Größen auf ganze ft (mindestens 5). */
export function flaeche(roh) {
  if (!istObjekt(roh) || typeof roh.id !== 'string' || !/^[\w-]{1,40}$/.test(roh.id) || !FORMEN.includes(roh.form)) return null;
  const groesse = Math.round(zahl(roh.groesse, 5, MAX_FT) ?? 20);
  const breite = roh.form === 'linie' ? Math.round(zahl(roh.breite, 5, MAX_FT) ?? 5) : undefined;
  const winkel = zahl(roh.winkel, -1e6, 1e6) ?? 0;
  const t = zahl(roh.t, 0, 1e15);
  return {
    id: roh.id,
    form: roh.form,
    x: Math.round((zahl(roh.x, -1e5, 1e5) ?? 0) * 10) / 10,
    y: Math.round((zahl(roh.y, -1e5, 1e5) ?? 0) * 10) / 10,
    winkel: Math.round((((winkel % 360) + 360) % 360) * 10) / 10,
    groesse,
    ...(breite !== undefined ? { breite } : {}),
    farbe: typeof roh.farbe === 'string' && FARBE.test(roh.farbe) ? roh.farbe : FLAECHEN_FARBEN[0],
    ...(text(roh.figur, 40) ? { figur: text(roh.figur, 40) } : {}),
    ...(text(roh.name) ? { name: text(roh.name) } : {}),
    ...(text(roh.von, 40) ? { von: text(roh.von, 40) } : {}),
    ...(roh.nurDm === true ? { nurDm: true } : {}),
    ...(text(roh.stock, 40) ? { stock: text(roh.stock, 40) } : {}),
    ...(t !== undefined ? { t } : {}),
  };
}

/** Alle Flächen bereinigen (doppelte IDs fallen weg, höchstens MAX_FLAECHEN). */
export function flaechenDaten(roh) {
  if (!Array.isArray(roh)) return [];
  const ids = new Set();
  const aus = [];
  for (const r of roh) {
    const f = flaeche(r);
    if (!f || ids.has(f.id)) continue;
    ids.add(f.id);
    aus.push(f);
    if (aus.length >= MAX_FLAECHEN) break;
  }
  return aus;
}

/** Gemerkte Löschungen { id: t } bereinigen; nur die jüngsten MAX_WEG bleiben. */
export function wegDaten(roh) {
  if (!istObjekt(roh)) return {};
  const paare = Object.entries(roh).filter(([id, t]) => /^[\w-]{1,40}$/.test(id) && typeof t === 'number' && Number.isFinite(t));
  paare.sort((a, b) => b[1] - a[1]);
  return Object.fromEntries(paare.slice(0, MAX_WEG));
}

/**
 * Zwei Stände zusammenführen: je ID gewinnt das neuere `t` (bei Gleichstand `neu`); eine Fläche fällt weg, wenn
 * sie nach ihrer letzten Änderung entfernt wurde (`flaechenWeg[id] >= t`). Reihenfolge: erst `neu`, dann Neues aus `alt`.
 * Gegenstücke: server/gefecht.mjs (`gefechtMischen`) und src/gefechtskarte.ts (`vomServerMischen`).
 */
export function flaechenMischen(alt, neu) {
  const a = istObjekt(alt) ? alt : {};
  const n = istObjekt(neu) ? neu : {};
  const weg = { ...wegDaten(a.flaechenWeg) };
  for (const [id, t] of Object.entries(wegDaten(n.flaechenWeg))) if (!(weg[id] >= t)) weg[id] = t;
  const altListe = flaechenDaten(a.flaechen);
  const altMap = new Map(altListe.map((f) => [f.id, f]));
  const liste = [];
  const ids = new Set();
  for (const f of flaechenDaten(n.flaechen)) {
    const x = altMap.get(f.id);
    liste.push(x && (x.t ?? 0) > (f.t ?? 0) ? x : f);
    ids.add(f.id);
  }
  for (const f of altListe) if (!ids.has(f.id)) liste.push(f);
  const flaechen = liste.filter((f) => !(weg[f.id] >= (f.t ?? 0))).slice(0, MAX_FLAECHEN);
  return { flaechen, flaechenWeg: wegDaten(weg) };
}

/**
 * Nach Rückgängig/Wiederholen der Spielleitung: wiederhergestellte (geänderte oder zurückgeholte) Flächen bekommen
 * den Zeitstempel `t`, verschwundene einen Lösch-Eintrag – sonst brächte das Zusammenführen den alten Stand zurück.
 */
export function flaechenNachRueckgaengig(wiederher, aktuell, t) {
  const w = flaechenDaten(wiederher?.flaechen);
  const a = new Map(flaechenDaten(aktuell?.flaechen).map((f) => [f.id, f]));
  const ohneT = (f) => {
    const { t: _t, ...rest } = f;
    return JSON.stringify(rest);
  };
  const flaechen = w.map((f) => (a.has(f.id) && ohneT(a.get(f.id)) === ohneT(f) ? f : { ...f, t }));
  const weg = { ...wegDaten(aktuell?.flaechenWeg), ...wegDaten(wiederher?.flaechenWeg) };
  const da = new Set(w.map((f) => f.id));
  for (const id of a.keys()) if (!da.has(id)) weg[id] = t;
  for (const id of da) delete weg[id];
  return { flaechen, flaechenWeg: wegDaten(weg) };
}

/**
 * Spieler setzt oder entfernt eine eigene Fläche. `daten` = Gefechtskarten-Daten auf dem Server,
 * `eingabe` = { flaeche } oder { loeschen: id }. Rückgabe: { flaechen, flaechenWeg } oder { fehler, status }.
 * Regeln: nur eigene Flächen ändern/entfernen, angeheftet nur an eigene Figuren, kein „nur DM“, höchstens MAX_JE_SPIELER.
 */
export function spielerFlaecheAnwenden(daten, spielerId, eingabe, t) {
  const liste = flaechenDaten(daten?.flaechen);
  const weg = wegDaten(daten?.flaechenWeg);
  const figuren = Array.isArray(daten?.figuren) ? daten.figuren.filter(istObjekt) : [];
  if (istObjekt(eingabe) && typeof eingabe.loeschen === 'string') {
    const f = liste.find((x) => x.id === eingabe.loeschen);
    if (!f) return { fehler: 'Fläche nicht gefunden', status: 404 };
    if (f.von !== spielerId) return { fehler: 'Du darfst nur deine eigenen Flächen entfernen', status: 403 };
    return { flaechen: liste.filter((x) => x !== f), flaechenWeg: wegDaten({ ...weg, [f.id]: t }) };
  }
  const roh = istObjekt(eingabe) ? flaeche(eingabe.flaeche) : null;
  if (!roh) return { fehler: 'Ungültige Fläche', status: 400 };
  const alt = liste.find((x) => x.id === roh.id);
  if (alt && alt.von !== spielerId) return { fehler: 'Du darfst nur deine eigenen Flächen ändern', status: 403 };
  if (!alt && weg[roh.id] !== undefined) return { fehler: 'Diese Fläche wurde entfernt', status: 409 };
  if (roh.figur && !figuren.some((g) => g.id === roh.figur && g.spieler === spielerId))
    return { fehler: 'Flächen lassen sich nur an die eigene Figur heften', status: 403 };
  if (!alt && liste.filter((x) => x.von === spielerId).length >= MAX_JE_SPIELER) return { fehler: `Höchstens ${MAX_JE_SPIELER} eigene Flächen`, status: 409 };
  if (!alt && liste.length >= MAX_FLAECHEN) return { fehler: 'Zu viele Flächen auf dieser Karte', status: 409 };
  const { nurDm: _n, ...ohneDm } = roh;
  const neu = { ...ohneDm, von: spielerId, t };
  return { flaechen: alt ? liste.map((x) => (x === alt ? neu : x)) : [...liste, neu], flaechenWeg: weg };
}
