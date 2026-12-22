// Gefechtskarte (N10): Spieler ziehen ihre eigene Figur, erkundete Felder wachsen.
// Figuren-Positionen und erkundete Felder können gleichzeitig vom Editor der Spielleitung und von Spielern kommen:
// beim Speichern gewinnt je Figur die neuere Bewegung (`t`), `erkundet` wird vereinigt (außer nach „Zurücksetzen“,
// erkennbar am höheren `erkundetStand`). Gegenstück im Browser: `vomServerMischen` in src/gefechtskarte.ts.
// Kampfleiste (P2): Spieler setzen Initiative und TP ihrer eigenen Figur (`spielerKampf`); beim Speichern der
// Spielleitung gewinnt je Teilnehmer der neuere Stand (`t`), Gegenstück: `kampfMischen` in src/kampf.ts.
// Figuren-Schnellmenü (P3): Marken (Zustände, Höhe, Haltung) je Figur, Spieler ändern nur ihre eigene (`spielerMarken`);
// beim Speichern gewinnt je Figur der neuere Stand (`markenMischen` in src/marken.mjs, auch im Browser).
// Zauberflächen (P4): Spieler setzen/entfernen eigene Flächen (`spielerFlaeche`); beim Speichern gewinnt je Fläche
// das neuere `t`, Entferntes bleibt über `flaechenWeg` weg (`flaechenMischen` in src/flaechen.mjs, auch im Browser).
import { HttpError, loadWorld, saveDokument, tischLesen } from './store.mjs';
import { HALTUNGEN, MAX_ERSCHOEPFUNG, HOEHE_GRENZE, ZUSTAND_IDS, dingIds, markeAendern, markenMischen } from '../src/marken.mjs';
import { flaechenMischen, spielerFlaecheAnwenden } from '../src/flaechen.mjs';
import { erreichbar, mauernMischen, sperrStrecken, spielerTuerAnwenden } from '../src/mauern.ts';
import { WandIndex } from '../src/sicht.ts';
import { hexSchluessel, imRaster, kartenLayout, pixelZuHex } from '../src/hex.ts';
import { stempelArt } from '../src/stempel.ts';
import { ohneNurDm } from '../src/sichtbarkeit.mjs';
import { ERKUNDET, aufStock, stockListe, stockVon, treppenDaten, treppenZugErlaubt } from '../src/stockwerke.ts';

const LAYOUT = kartenLayout(30); // wie src/gefechtskarte.ts (HEX_GROESSE)

// Stockwerke (P12): Felder der Grundebene „q,r“, sonst „<stock>|q,r“
const FELD = ERKUNDET;
const MAX_ERKUNDET = 20000;
const istObjekt = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

function vereinigen(alt, neu) {
  const menge = new Set(Array.isArray(alt) ? alt.filter((x) => typeof x === 'string') : []);
  for (const x of Array.isArray(neu) ? neu : []) {
    if (menge.size >= MAX_ERKUNDET) break;
    if (typeof x === 'string' && FELD.test(x)) menge.add(x);
  }
  return [...menge];
}

/** Daten einer gespeicherten Gefechtskarte mit neuen Daten der Spielleitung zusammenführen. */
export function gefechtMischen(alt, neu) {
  if (!istObjekt(alt) || !istObjekt(neu)) return neu;
  const altFiguren = new Map((Array.isArray(alt.figuren) ? alt.figuren : []).filter(istObjekt).map((f) => [f.id, f]));
  const figuren = Array.isArray(neu.figuren)
    ? neu.figuren.map((f) => {
        const a = istObjekt(f) ? altFiguren.get(f.id) : undefined;
        if (!a || (Number(a.t) || 0) <= (Number(f.t) || 0)) return f;
        // Position und Stockwerk (P12) kommen zusammen mit derselben Bewegung
        const { stock: _s, ...rest } = f;
        return { ...rest, x: a.x, y: a.y, t: a.t, ...(typeof a.stock === 'string' ? { stock: a.stock } : {}) };
      })
    : neu.figuren;
  const gleicherStand = (Number(alt.erkundetStand) || 0) === (Number(neu.erkundetStand) || 0);
  return { ...neu, figuren, ...(gleicherStand ? { erkundet: vereinigen(alt.erkundet, neu.erkundet) } : {}), ...kampfMischen(alt.kampf, neu.kampf),
    ...(istObjekt(alt.marken) || istObjekt(neu.marken) ? { marken: markenMischen(alt.marken, neu.marken, dingIds(neu)) } : {}),
    ...(Array.isArray(alt.flaechen) || Array.isArray(neu.flaechen) ? flaechenMischen(alt, neu) : {}),
    ...(Array.isArray(neu.mauern) ? { mauern: mauernMischen(alt.mauern, neu.mauern) } : {}) };
}

/** Kampfleiste: je Teilnehmer, den es in beiden Ständen gibt, gewinnen Initiative/TP mit dem neueren `t`. */
function kampfMischen(alt, neu) {
  if (!istObjekt(alt) || !istObjekt(neu) || !Array.isArray(alt.teilnehmer) || !Array.isArray(neu.teilnehmer)) return {};
  const altT = new Map(alt.teilnehmer.filter(istObjekt).map((t) => [t.id, t]));
  const teilnehmer = neu.teilnehmer.map((t) => {
    const a = istObjekt(t) ? altT.get(t.id) : undefined;
    if (!a || (Number(a.t) || 0) <= (Number(t.t) || 0)) return t;
    const { ini: _i, tp: _t, tpMax: _m, ...rest } = t;
    return { ...rest, ...('ini' in a ? { ini: a.ini } : {}), ...('tp' in a ? { tp: a.tp } : {}), ...('tpMax' in a ? { tpMax: a.tpMax } : {}), t: a.t };
  });
  return { kampf: { ...neu, teilnehmer } };
}

/**
 * Spieler setzt in der Kampfleiste Initiative und/oder TP der eigenen Figur: { dok, id, ini?, tp? }.
 * Nur auf der gezeigten, nicht verborgenen Gefechtskarte mit laufendem Kampf. Hat die Figur einen 5e-Bogen,
 * landen die TP auch dort (Rückgabe `bogen` = gespeicherter Bogen, damit die Route ihn melden kann).
 */
export async function spielerKampf(world, spieler, eingabe) {
  const t = await tischLesen(world);
  if (!eingabe || typeof eingabe.dok !== 'string' || eingabe.dok !== t.gezeigt) throw new HttpError(403, 'Diese Karte liegt nicht auf dem Spieltisch');
  const welt = await loadWorld(world);
  const dok = welt.dokumente.find((d) => d.id === eingabe.dok);
  if (!dok || dok.verborgen || dok.art !== 'gefechtskarte' || !istObjekt(dok.daten)) throw new HttpError(404, 'Gefechtskarte nicht gefunden');
  const kampf = dok.daten.kampf;
  if (!istObjekt(kampf) || !Array.isArray(kampf.teilnehmer)) throw new HttpError(409, 'Auf dieser Karte läuft kein Kampf');
  const tn = kampf.teilnehmer.find((x) => istObjekt(x) && x.id === eingabe.id);
  const figur = (Array.isArray(dok.daten.figuren) ? dok.daten.figuren : []).find((f) => istObjekt(f) && f.id === eingabe.id);
  if (!tn || tn.art === 'gegner' || !figur) throw new HttpError(404, 'Teilnehmer nicht gefunden');
  if (figur.spieler !== spieler.id) throw new HttpError(403, 'Du darfst nur Werte deiner eigenen Figur ändern');
  const neu = { ...tn, t: Date.now() };
  const ganz = (v, min, max) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(max, Math.max(min, v))) : undefined);
  if ('ini' in eingabe) {
    const ini = ganz(eingabe.ini, -50, 200);
    if (ini === undefined) throw new HttpError(400, 'Ungültige Initiative');
    neu.ini = ini;
  }
  let bogen = null;
  if ('tp' in eingabe) {
    const tp = ganz(eingabe.tp, 0, 99999);
    if (tp === undefined) throw new HttpError(400, 'Ungültige Trefferpunkte');
    neu.tp = tp;
    const b = typeof figur.bogen === 'string' ? welt.dokumente.find((d) => d.id === figur.bogen && d.art === 'charakterbogen5e') : undefined;
    if (b) {
      const daten = istObjekt(b.daten) ? b.daten : {};
      bogen = await saveDokument(world, { ...b, daten: { ...daten, tpAktuell: tp } });
      if (typeof daten.tpMax === 'number') neu.tpMax = daten.tpMax;
    }
  }
  const teilnehmer = kampf.teilnehmer.map((x) => (x === tn ? neu : x));
  await saveDokument(world, { ...dok, daten: { ...dok.daten, kampf: { ...kampf, teilnehmer } } });
  return { ok: true, bogen };
}

/**
 * Spieler ändert Marken der eigenen Figur (Schnellmenü, P3): { dok, id, zustaende?, erschoepfung?, hoehe?, haltung? };
 * `null` entfernt ein Feld. Nur auf der gezeigten, nicht verborgenen Gefechtskarte.
 */
export async function spielerMarken(world, spieler, eingabe) {
  const t = await tischLesen(world);
  if (!eingabe || typeof eingabe.dok !== 'string' || eingabe.dok !== t.gezeigt) throw new HttpError(403, 'Diese Karte liegt nicht auf dem Spieltisch');
  const dok = (await loadWorld(world)).dokumente.find((d) => d.id === eingabe.dok);
  if (!dok || dok.verborgen || dok.art !== 'gefechtskarte' || !istObjekt(dok.daten)) throw new HttpError(404, 'Gefechtskarte nicht gefunden');
  const figur = (Array.isArray(dok.daten.figuren) ? dok.daten.figuren : []).find((f) => istObjekt(f) && f.id === eingabe.id);
  if (!figur) throw new HttpError(404, 'Figur nicht gefunden');
  if (figur.spieler !== spieler.id) throw new HttpError(403, 'Du darfst nur deine eigene Figur ändern');
  const aenderung = {};
  if ('zustaende' in eingabe) {
    const z = eingabe.zustaende;
    if (z !== null && (!Array.isArray(z) || z.some((x) => !ZUSTAND_IDS.includes(x)))) throw new HttpError(400, 'Unbekannter Zustand');
    aenderung.zustaende = z;
  }
  const zahlFeld = (k, min, max, text) => {
    if (!(k in eingabe)) return;
    const v = eingabe[k];
    if (v !== null && !(typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max)) throw new HttpError(400, text);
    aenderung[k] = v === null ? null : Math.round(v);
  };
  zahlFeld('erschoepfung', 0, MAX_ERSCHOEPFUNG, 'Ungültige Erschöpfungsstufe');
  zahlFeld('hoehe', -HOEHE_GRENZE, HOEHE_GRENZE, 'Ungültige Höhe');
  if ('haltung' in eingabe) {
    if (eingabe.haltung !== null && !HALTUNGEN.includes(eingabe.haltung)) throw new HttpError(400, 'Unbekannte Haltung');
    aenderung.haltung = eingabe.haltung;
  }
  const marken = istObjekt(dok.daten.marken) ? dok.daten.marken : {};
  const neu = markeAendern(marken[figur.id], aenderung, Date.now());
  await saveDokument(world, { ...dok, daten: { ...dok.daten, marken: { ...marken, [figur.id]: neu } } });
  return { ok: true, marke: neu };
}

/**
 * Spieler setzt/ändert eine eigene Zauberfläche ({ dok, flaeche }) oder entfernt sie ({ dok, loeschen: id }).
 * Nur auf der gezeigten, nicht verborgenen Gefechtskarte; Regeln in `spielerFlaecheAnwenden` (src/flaechen.mjs).
 */
export async function spielerFlaeche(world, spieler, eingabe) {
  const t = await tischLesen(world);
  if (!eingabe || typeof eingabe.dok !== 'string' || eingabe.dok !== t.gezeigt) throw new HttpError(403, 'Diese Karte liegt nicht auf dem Spieltisch');
  const dok = (await loadWorld(world)).dokumente.find((d) => d.id === eingabe.dok);
  if (!dok || dok.verborgen || dok.art !== 'gefechtskarte' || !istObjekt(dok.daten)) throw new HttpError(404, 'Gefechtskarte nicht gefunden');
  const e = spielerFlaecheAnwenden(dok.daten, spieler.id, eingabe, Date.now());
  if (e.fehler) throw new HttpError(e.status, e.fehler);
  await saveDokument(world, { ...dok, daten: { ...dok.daten, flaechen: e.flaechen, flaechenWeg: e.flaechenWeg } });
  return { ok: true };
}

/**
 * Spieler öffnet/schließt eine Tür (P22): { dok, id, zustand: 'offen' | 'zu' }. Nur angrenzend mit eigener Figur, nie verschlossene
 * und keine „nur DM“-Türen; Regeln in `spielerTuerAnwenden` (src/mauern.ts).
 */
export async function spielerTuer(world, spieler, eingabe) {
  const t = await tischLesen(world);
  if (!eingabe || typeof eingabe.dok !== 'string' || eingabe.dok !== t.gezeigt) throw new HttpError(403, 'Diese Karte liegt nicht auf dem Spieltisch');
  const dok = (await loadWorld(world)).dokumente.find((d) => d.id === eingabe.dok);
  if (!dok || dok.verborgen || dok.art !== 'gefechtskarte' || !istObjekt(dok.daten)) throw new HttpError(404, 'Gefechtskarte nicht gefunden');
  // Stockwerke (P12): nur Figuren auf der Ebene der Tür zählen als angrenzend
  const liste = stockListe(dok.daten);
  const tuer = (Array.isArray(dok.daten.mauern) ? dok.daten.mauern : []).find((m) => istObjekt(m) && m.id === eingabe.id);
  const ebene = stockVon(tuer, liste);
  const figuren = (Array.isArray(dok.daten.figuren) ? dok.daten.figuren : []).filter((f) => stockVon(f, liste) === ebene);
  const e = spielerTuerAnwenden({ ...dok.daten, figuren }, spieler.id, eingabe, Date.now());
  if ('fehler' in e) throw new HttpError(e.status, e.fehler);
  await saveDokument(world, { ...dok, daten: { ...dok.daten, mauern: e.mauern } });
  return { ok: true };
}

/** Was Spieler von den Sperren wissen: ohne „nur DM“ (auch bei Karten ohne Ebenen) */
export function fuerSpielerSperren(daten) {
  const d = ohneNurDm(daten);
  return { ...d, mauern: (Array.isArray(d.mauern) ? d.mauern : []).filter((m) => m?.nurDm !== true) };
}

/**
 * Darf eine Figur von (x0, y0) nach (x, y)? (P22) `daten` = die Ebene der Figur (P12: `aufStock`). Ziel muss über Nachbarfelder ohne Sperrsegment erreichbar sein –
 * mit dem, was Spieler von der Karte wissen (ohne „nur DM“). Ziele außerhalb des Rasters prüft nur die gerade Linie.
 */
export function zugErlaubt(daten, von, nach) {
  const sicht = fuerSpielerSperren(daten);
  const idx = new WandIndex(sperrStrecken(sicht, stempelArt).bewegung);
  if (!idx.waende.length) return true;
  const raster = { breite: Number(daten.breite) || 24, hoehe: Number(daten.hoehe) || 16 };
  const a = pixelZuHex(von, LAYOUT);
  const b = pixelZuHex(nach, LAYOUT);
  if (hexSchluessel(a) === hexSchluessel(b)) return true;
  if (!imRaster(a, raster.breite, raster.hoehe) || !imRaster(b, raster.breite, raster.hoehe)) return idx.frei(von, nach);
  return erreichbar(a, idx, LAYOUT, raster).has(hexSchluessel(b));
}

/** Beim Speichern durch die Spielleitung (PUT dokumente): Stand auf dem Server einbeziehen. */
export async function gefechtVorSpeichern(world, dokument) {
  if (dokument?.art !== 'gefechtskarte' || !dokument.id) return dokument;
  const alt = (await loadWorld(world)).dokumente.find((d) => d.id === dokument.id);
  return alt ? { ...dokument, daten: gefechtMischen(alt.daten, dokument.daten) } : dokument;
}

/**
 * Spieler zieht eine Figur und/oder meldet erkundete Felder: { dok, figur?: { id, x, y, stock? }, erkundet?: [„q,r“ | „<stock>|q,r“] }.
 * Mit `stock` (P12) wechselt die Figur über eine Treppe auf eine andere Ebene.
 * Nur auf der gerade gezeigten, nicht verborgenen Gefechtskarte und nur die eigene Figur (Zuordnung `spieler`).
 */
export async function spielerZug(world, spieler, eingabe) {
  const t = await tischLesen(world);
  if (!eingabe || typeof eingabe.dok !== 'string' || eingabe.dok !== t.gezeigt) throw new HttpError(403, 'Diese Karte liegt nicht auf dem Spieltisch');
  const dok = (await loadWorld(world)).dokumente.find((d) => d.id === eingabe.dok);
  if (!dok || dok.verborgen || dok.art !== 'gefechtskarte' || !istObjekt(dok.daten)) throw new HttpError(404, 'Gefechtskarte nicht gefunden');
  const daten = { ...dok.daten };
  if (eingabe.figur) {
    const { id, x, y, stock } = eingabe.figur;
    const figuren = Array.isArray(daten.figuren) ? daten.figuren : [];
    const f = figuren.find((g) => istObjekt(g) && g.id === id);
    if (!f) throw new HttpError(404, 'Figur nicht gefunden');
    if (f.spieler !== spieler.id) throw new HttpError(403, 'Du darfst nur deine eigene Figur ziehen');
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new HttpError(400, 'Ungültige Position');
    // Stockwerke (P12): auf der eigenen Ebene gelten deren Mauern; eine andere Ebene nur über eine Treppe
    const liste = stockListe(daten);
    const von = stockVon(f, liste);
    const nach = stock === undefined ? von : stock;
    if (typeof nach !== 'string' || !liste.some((s) => s.id === nach)) throw new HttpError(400, 'Unbekanntes Stockwerk');
    if (nach !== von) {
      const treppen = treppenDaten(daten.treppen, liste).filter((t) => t.nurDm !== true);
      if (!Number.isFinite(f.x) || !Number.isFinite(f.y) || !treppenZugErlaubt(treppen, { stock: von, x: f.x, y: f.y }, { stock: nach, x, y }, LAYOUT))
        throw new HttpError(409, 'Hier führt keine Treppe dorthin');
    } else if (Number.isFinite(f.x) && Number.isFinite(f.y) && !zugErlaubt(aufStock(daten, von), { x: f.x, y: f.y }, { x, y })) throw new HttpError(409, 'Eine Mauer versperrt den Weg');
    const runden = (v) => Math.round(Math.min(1e5, Math.max(-1e5, v)) * 10) / 10;
    daten.figuren = figuren.map((g) => {
      if (g !== f) return g;
      const { stock: _s, ...rest } = g;
      return { ...rest, x: runden(x), y: runden(y), t: Date.now(), ...(nach !== liste[0].id || typeof g.stock === 'string' ? { stock: nach } : {}) };
    });
  }
  if (Array.isArray(eingabe.erkundet) && daten.sicht === true) daten.erkundet = vereinigen(daten.erkundet, eingabe.erkundet);
  await saveDokument(world, { ...dok, daten });
  return { ok: true };
}
