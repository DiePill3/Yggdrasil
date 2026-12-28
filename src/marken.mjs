// Figuren-Schnellmenü (P3): Zustände, Erschöpfung, Höhe und Haltung je Figur bzw. Gegner-Marker.
// Liegt im Gefechtskarten-Dokument unter `daten.marken` = { [Figur- oder Stempel-ID]: Marken }.
// Trefferpunkte gehören nicht hierher: die stehen in der Kampfleiste (P2, src/kampf.ts).
// Gemeinsam für Browser und Server (darum JavaScript ohne Abhängigkeiten, Typen in marken.d.mts).
// Prüffälle: `npm run pruefen:marken`.

/** Zustände (5e) als IDs; Erschöpfung hat eine eigene Stufe (`erschoepfung`, 1–6). */
export const ZUSTAND_IDS = [
  'blind',
  'bezaubert',
  'taub',
  'veraengstigt',
  'gepackt',
  'kampfunfaehig',
  'unsichtbar',
  'gelaehmt',
  'versteinert',
  'vergiftet',
  'liegend',
  'festgesetzt',
  'betaeubt',
  'bewusstlos',
  'konzentriert',
];
export const HALTUNGEN = ['freundlich', 'neutral', 'feindlich'];
export const MAX_ERSCHOEPFUNG = 6;
export const HOEHE_GRENZE = 10000;

const istObjekt = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const ganz = (v, min, max) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(max, Math.max(min, v))) : undefined);

/** Marken einer Figur bereinigen; leere Felder fallen weg, `t` (Zeitpunkt der letzten Änderung) bleibt. */
export function marke(roh) {
  if (!istObjekt(roh)) return {};
  const zustaende = Array.isArray(roh.zustaende) ? ZUSTAND_IDS.filter((z) => roh.zustaende.includes(z)) : [];
  const erschoepfung = ganz(roh.erschoepfung, 0, MAX_ERSCHOEPFUNG);
  const hoehe = ganz(roh.hoehe, -HOEHE_GRENZE, HOEHE_GRENZE);
  const t = typeof roh.t === 'number' && Number.isFinite(roh.t) ? roh.t : undefined;
  return {
    ...(zustaende.length ? { zustaende } : {}),
    ...(erschoepfung ? { erschoepfung } : {}),
    ...(hoehe ? { hoehe } : {}),
    ...(HALTUNGEN.includes(roh.haltung) ? { haltung: roh.haltung } : {}),
    ...(t !== undefined ? { t } : {}),
  };
}

/** Alle Marken bereinigen; mit `ids` nur die von Figuren/Stempeln, die es (noch) gibt. */
export function markenDaten(roh, ids) {
  if (!istObjekt(roh)) return {};
  const aus = {};
  for (const [id, m] of Object.entries(roh)) {
    if (!id || (ids && !ids.has(id))) continue;
    const b = marke(m);
    if (Object.keys(b).length) aus[id] = b;
  }
  return aus;
}

/** Hat die Figur sichtbare Marken (außer dem Zeitstempel)? */
export const hatMarken = (m) => !!m && (!!m.zustaende?.length || !!m.erschoepfung || !!m.hoehe || !!m.haltung);

/**
 * Änderung anwenden: { zustaende?, erschoepfung?, hoehe?, haltung? } – `null`/leer entfernt ein Feld.
 * Ergebnis bekommt den Zeitstempel `t`.
 */
export function markeAendern(alt, aenderung, t) {
  const neu = { ...marke(alt) };
  for (const k of ['zustaende', 'erschoepfung', 'hoehe', 'haltung']) {
    if (!istObjekt(aenderung) || !(k in aenderung)) continue;
    if (aenderung[k] === null || aenderung[k] === undefined) delete neu[k];
    else neu[k] = aenderung[k];
  }
  return { ...marke(neu), t };
}

/**
 * Zwei Stände zusammenführen (Spieler ändern ihre Figur, die Spielleitung speichert die ganze Karte):
 * je ID gewinnt das neuere `t`; Einträge, die nur in `alt` stehen, bleiben, solange es die Figur/den Stempel
 * in `ids` noch gibt. Rückgabe: neues Objekt (unverändert = gleiche Inhalte).
 */
export function markenMischen(alt, neu, ids) {
  const a = istObjekt(alt) ? alt : {};
  const n = istObjekt(neu) ? neu : {};
  const aus = { ...n };
  for (const [id, m] of Object.entries(a)) {
    if (!istObjekt(m)) continue;
    const gegen = n[id];
    if (!istObjekt(gegen)) {
      if (!ids || ids.has(id)) aus[id] = m;
    } else if ((Number(m.t) || 0) > (Number(gegen.t) || 0)) aus[id] = m;
  }
  return aus;
}

/** IDs aller Figuren (auch abwesender, P35) und Stempel einer Gefechtskarte. */
export function dingIds(daten) {
  const ids = new Set();
  for (const k of ['figuren', 'abwesend', 'stempel']) for (const x of Array.isArray(daten?.[k]) ? daten[k] : []) if (istObjekt(x) && typeof x.id === 'string') ids.add(x.id);
  return ids;
}

/** Nach Rückgängig/Wiederholen: geänderte Einträge neu stempeln, damit der Server sie nicht als veraltet verwirft. */
export function markenNeuStempeln(wiederher, aktuell, t) {
  const w = istObjekt(wiederher) ? wiederher : {};
  const a = istObjekt(aktuell) ? aktuell : {};
  const aus = { ...w };
  for (const id of new Set([...Object.keys(w), ...Object.keys(a)])) {
    const x = w[id];
    const y = a[id];
    const { t: _1, ...xo } = istObjekt(x) ? x : {};
    const { t: _2, ...yo } = istObjekt(y) ? y : {};
    if (JSON.stringify(xo) !== JSON.stringify(yo)) aus[id] = { ...xo, t };
  }
  return aus;
}
