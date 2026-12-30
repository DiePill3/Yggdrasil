// Gefechtskarte (N10): Spieler ziehen ihre eigene Figur, erkundete Felder wachsen (P24: berechnet der Server selbst).
// Jede Spieleraktion lädt die vollständige Karte und ändert darin nur das Eigene; was der Browser des Spielers nicht
// kennt, kann er so weder überschreiben noch löschen. Meldungen nennen nichts, was er nicht sieht.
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
import { mitSpielerfiguren } from './spielerfiguren.mjs'; // Kreis-Import ist unkritisch: nur zur Laufzeit benutzt
import { karteFuer, karteZuGross, mitErkundet, rasterVon, unterwegsErkundet } from './kartensicht.mjs';
import { wurfAuswerten } from './wuerfe.mjs';
import { bogenWerte, charakterbogen } from '../src/dnd5e.ts';
import { w20Mit } from '../src/wuerfel.ts';
import { HALTUNGEN, MAX_ERSCHOEPFUNG, HOEHE_GRENZE, ZUSTAND_IDS, dingIds, markeAendern, markenMischen } from '../src/marken.mjs';
import { flaechenMischen, spielerFlaecheAnwenden } from '../src/flaechen.mjs';
import { kuerzesterWeg, mauernMischen, sperrStrecken, spielerTuerAnwenden } from '../src/mauern.ts';
import { WandIndex } from '../src/sicht.ts';
import { hexSchluessel, hexZuPixel, imRaster, kartenLayout, pixelZuHex } from '../src/hex.ts';
import { stempelArt } from '../src/stempel.ts';
import { ohneNurDm } from '../src/sichtbarkeit.mjs';
import { ERKUNDET, aufStock, stockListe, stockVon, treppenBei, treppenDaten } from '../src/stockwerke.ts';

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

// ---------- Hilfen für Spieleraktionen ----------

/** Welt → Ende der letzten Änderung. Laden, Ändern und Speichern einer Karte laufen je Welt nacheinander, sonst ginge ein gleichzeitiger Zug verloren. */
const schlangen = new Map();
export function nacheinander(world, fn) {
  const p = (schlangen.get(world) ?? Promise.resolve()).then(fn, fn);
  schlangen.set(world, p.catch(() => {}));
  return p;
}

/** Die gezeigte Gefechtskarte; für alles andere (fremd, verborgen, kein Gefecht) dieselbe Meldung */
async function gezeigteKarte(world, eingabe) {
  const t = await tischLesen(world);
  const { dokumente } = await loadWorld(world);
  const dok = typeof eingabe?.dok === 'string' && eingabe.dok === t.gezeigt ? dokumente.find((d) => d.id === eingabe.dok) : undefined;
  if (!dok || dok.verborgen || dok.art !== 'gefechtskarte' || !istObjekt(dok.daten)) throw new HttpError(403, 'Diese Karte liegt nicht auf dem Spieltisch');
  return { dok, dokumente };
}

/** Eigene Figur auf der Karte. Eine fremde, die der Spieler nicht sieht, gibt es für ihn nicht. */
function eigeneFigur(dok, dokumente, spieler, id, verb) {
  const f = (Array.isArray(dok.daten.figuren) ? dok.daten.figuren : []).find((g) => istObjekt(g) && g.id === id);
  if (f && f.spieler === spieler.id) return f;
  if (!f || !karteFuer(dok, dokumente, spieler.id).figuren.some((g) => g.id === id)) throw new HttpError(404, 'Figur nicht gefunden');
  throw new HttpError(403, `Du darfst nur deine eigene Figur ${verb}`);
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
 * Spieler würfelt in der Kampfleiste die Initiative der eigenen Figur ({ dok, id, iniWuerfeln: true }, gewürfelt wird
 * hier; Rückgabe `wurf` fürs Protokoll) und/oder setzt ihre TP ({ dok, id, tp }).
 * Nur auf der gezeigten, nicht verborgenen Gefechtskarte mit laufendem Kampf. Hat die Figur einen 5e-Bogen,
 * landen die TP auch dort (Rückgabe `bogen` = gespeicherter Bogen, damit die Route ihn melden kann).
 */
export const spielerKampf = (world, spieler, eingabe) => nacheinander(world, () => kampfAktion(world, spieler, eingabe));
async function kampfAktion(world, spieler, eingabe) {
  const { dok, dokumente } = await gezeigteKarte(world, eingabe);
  const kampf = dok.daten.kampf;
  if (!istObjekt(kampf) || !Array.isArray(kampf.teilnehmer)) throw new HttpError(409, 'Auf dieser Karte läuft kein Kampf');
  const tn = kampf.teilnehmer.find((x) => istObjekt(x) && x.id === eingabe.id);
  const figur = eigeneFigur(dok, dokumente, spieler, eingabe.id, 'ändern');
  if (!tn) throw new HttpError(404, 'Deine Figur nimmt nicht am Kampf teil');
  const b = typeof figur.bogen === 'string' ? dokumente.find((d) => d.id === figur.bogen && d.art === 'charakterbogen5e') : undefined;
  const neu = { ...tn, t: Date.now() };
  const ganz = (v, min, max) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(max, Math.max(min, v))) : undefined);
  let wurf;
  if (eingabe.iniWuerfeln === true) {
    // Bonus wie im Browser (iniBonus in Kampfleiste.tsx): aus dem Bogen, sonst von Hand
    const bonus = b ? bogenWerte(charakterbogen(b.daten)).initiative : (ganz(tn.bonus, -50, 100) ?? 0);
    wurf = { ...wurfAuswerten(w20Mit(bonus)), titel: `Initiative – ${figur.name || 'Figur'}` };
    neu.ini = wurf.summe;
  }
  let bogen = null;
  if ('tp' in eingabe) {
    const tp = ganz(eingabe.tp, 0, 99999);
    if (tp === undefined) throw new HttpError(400, 'Ungültige Trefferpunkte');
    neu.tp = tp;
    if (b) {
      const daten = istObjekt(b.daten) ? b.daten : {};
      bogen = await saveDokument(world, { ...b, daten: { ...daten, tpAktuell: tp } });
      if (typeof daten.tpMax === 'number') neu.tpMax = daten.tpMax;
    }
  }
  const teilnehmer = kampf.teilnehmer.map((x) => (x === tn ? neu : x));
  await saveDokument(world, { ...dok, daten: { ...dok.daten, kampf: { ...kampf, teilnehmer } } });
  return { ok: true, bogen, wurf };
}

/**
 * Spieler ändert Marken der eigenen Figur (Schnellmenü, P3): { dok, id, zustaende?, erschoepfung?, hoehe?, haltung? };
 * `null` entfernt ein Feld. Nur auf der gezeigten, nicht verborgenen Gefechtskarte.
 */
export const spielerMarken = (world, spieler, eingabe) => nacheinander(world, () => markenAktion(world, spieler, eingabe));
async function markenAktion(world, spieler, eingabe) {
  const { dok, dokumente } = await gezeigteKarte(world, eingabe);
  const figur = eigeneFigur(dok, dokumente, spieler, eingabe.id, 'ändern');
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
export const spielerFlaeche = (world, spieler, eingabe) => nacheinander(world, () => flaecheAktion(world, spieler, eingabe));
async function flaecheAktion(world, spieler, eingabe) {
  const { dok, dokumente } = await gezeigteKarte(world, eingabe);
  // Eine fremde Fläche, die der Spieler nicht sieht, gibt es für ihn nicht
  const id = eingabe.loeschen ?? eingabe.flaeche?.id;
  const fremd = (Array.isArray(dok.daten.flaechen) ? dok.daten.flaechen : []).some((f) => istObjekt(f) && f.id === id && f.von !== spieler.id);
  if (fremd && !karteFuer(dok, dokumente, spieler.id).flaechen.some((f) => f.id === id)) throw new HttpError(404, 'Fläche nicht gefunden');
  const e = spielerFlaecheAnwenden(dok.daten, spieler.id, eingabe, Date.now());
  if (e.fehler) throw new HttpError(e.status, e.fehler);
  await saveDokument(world, { ...dok, daten: { ...dok.daten, flaechen: e.flaechen, flaechenWeg: e.flaechenWeg } });
  return { ok: true };
}

/**
 * Spieler öffnet/schließt eine Tür (P22): { dok, id, zustand: 'offen' | 'zu' }. Nur angrenzend mit eigener Figur, nie verschlossene
 * und keine „nur DM“-Türen; Regeln in `spielerTuerAnwenden` (src/mauern.ts).
 */
export const spielerTuer = (world, spieler, eingabe) => nacheinander(world, () => tuerAktion(world, spieler, eingabe));
async function tuerAktion(world, spieler, eingabe) {
  const { dok, dokumente } = await gezeigteKarte(world, eingabe);
  if (!karteFuer(dok, dokumente, spieler.id).mauern.some((m) => m.id === eingabe.id)) throw new HttpError(404, 'Tür nicht gefunden');
  // Stockwerke (P12): nur Figuren auf der Ebene der Tür zählen als angrenzend
  const liste = stockListe(dok.daten);
  const tuer = (Array.isArray(dok.daten.mauern) ? dok.daten.mauern : []).find((m) => istObjekt(m) && m.id === eingabe.id);
  const ebene = stockVon(tuer, liste);
  const figuren = (Array.isArray(dok.daten.figuren) ? dok.daten.figuren : []).filter((f) => stockVon(f, liste) === ebene);
  const e = spielerTuerAnwenden({ ...dok.daten, figuren }, spieler.id, eingabe, Date.now());
  if ('fehler' in e) throw new HttpError(e.status, e.fehler);
  await saveDokument(world, { ...dok, daten: mitErkundet({ ...mitErkundet(dok.daten, dokumente), mauern: e.mauern }, dokumente) });
  return { ok: true };
}

/** Was Spieler von den Sperren wissen: ohne „nur DM“ (auch bei Karten ohne Ebenen) */
export function fuerSpielerSperren(daten) {
  const d = ohneNurDm(daten);
  return { ...d, mauern: (Array.isArray(d.mauern) ? d.mauern : []).filter((m) => m?.nurDm !== true) };
}

/**
 * Weg einer Figur zu einem Feld (P22): Felder dazwischen (ohne Start und Ziel) oder null, wenn sie nicht hinkommt.
 * `daten` = die Ebene der Figur (P12: `aufStock`). Ziel muss über Nachbarfelder ohne Sperrsegment erreichbar sein –
 * „nur DM“-Mauern sperren nicht. Ziele außerhalb des Rasters prüft nur die gerade Linie.
 */
export function zugWeg(daten, von, nach) {
  const sicht = fuerSpielerSperren(daten);
  const idx = new WandIndex(sperrStrecken(sicht, stempelArt).bewegung);
  const raster = rasterVon(daten);
  const a = pixelZuHex(von, LAYOUT);
  const b = pixelZuHex(nach, LAYOUT);
  if (hexSchluessel(a) === hexSchluessel(b)) return [];
  if (!imRaster(a, raster.breite, raster.hoehe) || !imRaster(b, raster.breite, raster.hoehe)) return idx.frei(von, nach) ? [] : null;
  return kuerzesterWeg(a, b, idx, LAYOUT, raster)?.slice(1, -1) ?? null;
}
export const zugErlaubt = (daten, von, nach) => zugWeg(daten, von, nach) !== null;

/** Beim Speichern durch die Spielleitung (PUT dokumente): Stand auf dem Server einbeziehen, fehlende Spielerfiguren ergänzen (P35). */
export async function gefechtVorSpeichern(world, dokument) {
  if (dokument?.art !== 'gefechtskarte' || !istObjekt(dokument.daten)) return dokument;
  if (karteZuGross(dokument.daten)) throw new HttpError(413, 'Diese Gefechtskarte hat zu viele Mauern, Figuren, Lichter oder Stempel. Teile sie auf mehrere Karten auf.');
  const welt = await loadWorld(world);
  const { dokumente } = welt;
  const alt = dokument.id ? dokumente.find((d) => d.id === dokument.id) : undefined;
  // Vor dem Mischen: Eine wieder eingesetzte Figur behält so auch ihre Marken
  const neu = await mitSpielerfiguren(world, welt, dokument.daten, { alt: alt?.daten });
  // Nur für die Anzeige berechnete Felder gehören nicht in die Datei
  const { spielersicht: _s, stockAnsicht: _a, ...daten } = alt ? gefechtMischen(alt.daten, neu) : neu;
  return { ...dokument, daten: dokument.id || neu !== dokument.daten ? mitErkundet(daten, dokumente) : daten };
}

/** So viele Felder unterwegs zählen höchstens fürs Erkunden (gleichmäßig über den Weg verteilt) */
const MAX_UNTERWEGS = 10;
/** Für jeden gescheiterten Zug dieselbe Meldung: Ob dort eine Mauer steht, sieht der Spieler selbst – oder eben nicht */
const KEIN_WEG = 'Dorthin kommt deine Figur nicht';

/**
 * Spieler zieht seine Figur: { dok, figur: { id, x, y } } auf ihrer Ebene oder { dok, figur: { id, treppe } } über die
 * Treppe (P12), an der sie steht – wohin sie führt, weiß nur der Server. Was die Figur am Start, unterwegs und am Ziel
 * sieht, wird erkundet. Nur auf der gerade gezeigten, nicht verborgenen Gefechtskarte und nur die eigene Figur.
 */
export const spielerZug = (world, spieler, eingabe) => nacheinander(world, () => zugAktion(world, spieler, eingabe));
async function zugAktion(world, spieler, eingabe) {
  const { dok, dokumente } = await gezeigteKarte(world, eingabe);
  if (!istObjekt(eingabe.figur)) throw new HttpError(400, 'Figur fehlt');
  const f = eigeneFigur(dok, dokumente, spieler, eingabe.figur.id, 'ziehen');
  const liste = stockListe(dok.daten);
  const ebene = stockVon(f, liste);
  let { x, y } = eingabe.figur;
  let stock = ebene;
  let unterwegs = [];
  if (typeof eingabe.figur.treppe === 'string') {
    const treppen = treppenDaten(dok.daten.treppen, liste).filter((t) => t.nurDm !== true);
    const t = Number.isFinite(f.x) && Number.isFinite(f.y) ? treppenBei(treppen, ebene, f, LAYOUT).find((e) => e.treppe.id === eingabe.figur.treppe) : undefined;
    if (!t) throw new HttpError(409, KEIN_WEG);
    ({ x, y, stock } = t.nach);
  } else {
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new HttpError(400, 'Ungültige Position');
    if (Number.isFinite(f.x) && Number.isFinite(f.y)) {
      const weg = zugWeg(aufStock(dok.daten, ebene), { x: f.x, y: f.y }, { x, y });
      if (!weg) throw new HttpError(409, KEIN_WEG);
      unterwegs = weg;
    }
  }
  const runden = (v) => Math.round(Math.min(1e5, Math.max(-1e5, v)) * 10) / 10;
  const jetzt = Date.now();
  const mitLage = (daten, p, s) => ({
    ...daten,
    figuren: daten.figuren.map((g) => {
      if (g?.id !== f.id) return g;
      const { stock: _s, ...rest } = g;
      return { ...rest, x: runden(p.x), y: runden(p.y), t: jetzt, ...(s !== liste[0].id || typeof g.stock === 'string' ? { stock: s } : {}) };
    }),
  });
  let daten = mitErkundet(dok.daten, dokumente);
  const schritt = Math.max(1, Math.ceil(unterwegs.length / MAX_UNTERWEGS));
  const stellen = unterwegs.filter((_, i) => i % schritt === schritt - 1).map((h) => hexZuPixel(h, LAYOUT));
  daten = unterwegsErkundet(daten, dokumente, f.id, stellen, (d, p) => mitLage(d, p, ebene));
  await saveDokument(world, { ...dok, daten: mitErkundet(mitLage(daten, { x, y }, stock), dokumente) });
  return { ok: true };
}
