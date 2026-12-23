// Wurfkarten (P6): Angriffe und Zauber aus dem 5e-Bogen bzw. Wertblock. Der Server würfelt, prüft die Rechte und
// trägt die Karte ins Wurfprotokoll ein (wuerfe.mjs, Feld `karte`); Rettungswürfe und „Schaden anwenden“ ändern die
// Karte und die TP auf der Gefechtskarte (Kampfleiste P2) bzw. im 5e-Bogen. Regeln: src/wurfkarte.mjs.
//
// Routen unter …/wurfkarten (Spielleitung und Spieler):
//   GET  ziele[?dok=]   mögliche Ziele (Kampfleiste bzw. Figuren/Gegner der gezeigten Gefechtskarte)
//   GET  einstellung    { spielerGegner }   ·   PUT einstellung (nur Spielleitung)
//   POST                neue Karte { quelle, art?, ziele?, dok?, verdeckt? } (siehe karteErzeugen)
//   POST <id>           { aktion: 'rettung'|'anwenden'|'zuruecknehmen'|'ziele', ziel?, modus?, art?, ziele? }
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { schreibeDatei } from './dateien.mjs';
import { fileURLToPath } from 'node:url';
import { HttpError, exists, loadWorld, saveDokument, tischLesen, worldDir } from './store.mjs';
import { wurfEintragen, wurfFinden, wurfGeaendert, fuerSpieler, zielSichtbarFuer, laden as wuerfeLaden } from './wuerfe.mjs';
import { aenderungMelden, figurMelden } from './ereignisse.mjs';
import { bogenFuerSpieler, spielerListe } from './spieler.mjs'; // Kreis-Import ist hier unkritisch: nur zur Laufzeit benutzt
import { karteFuer, rasterVon } from './kartensicht.mjs';
import {
  MODI,
  aktionPruefen,
  aktionWuerfeln,
  blockKennwerte,
  bogenKennwerte,
  darfAnwenden,
  darfErzeugen,
  darfRettung,
  konzentrationSg,
  rettungWuerfeln,
  schadenBerechnen,
  tpNach,
  trifft,
  zauberAktion,
  zielKandidaten,
} from '../src/wurfkarte.mjs';
import { angriffPlan, kartenDinge, zauberPlan, zieleNachpruefen } from '../src/zielen.ts';
import { kartenLayout } from '../src/hex.ts';
import { sichtlinie, sperrStrecken } from '../src/mauern.ts';
import { fuerSpielerSperren, nacheinander } from './gefecht.mjs';
import { WandIndex } from '../src/sicht.ts';
import { aufStock, stockListe, stockVon } from '../src/stockwerke.ts';
import { stempelArt } from '../src/stempel.ts';

const zufall = () => crypto.randomInt(0, 2 ** 32) / 2 ** 32;
const istObjekt = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const WURFART = (v) => (v === 'vorteil' || v === 'nachteil' ? v : 'normal');

// ---------- Zauberdaten der Bibliothek (P8) ----------

const ZAUBER_ORDNER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/bibliothek/zauber');
let zauberKatalog = null;
async function bibZauber(id) {
  if (!zauberKatalog) {
    const map = new Map();
    for (const datei of (await fs.readdir(ZAUBER_ORDNER)).filter((d) => d.endsWith('.json')).sort()) {
      for (const z of JSON.parse(await fs.readFile(path.join(ZAUBER_ORDNER, datei), 'utf8'))) map.set(z.id, z);
    }
    zauberKatalog = map;
  }
  return zauberKatalog.get(id);
}

// Waffenliste der Bibliothek (P13) für die Reichweite von Bogen-Angriffen (P15)
const WAFFEN_DATEI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/bibliothek/gegenstaende/waffen-ruestungen.json');
let waffenListe = null;
async function waffen() {
  if (!waffenListe) {
    try {
      waffenListe = JSON.parse(await fs.readFile(WAFFEN_DATEI, 'utf8')).filter((g) => g?.kategorie === 'waffe');
    } catch {
      waffenListe = [];
    }
  }
  return waffenListe;
}

// ---------- Einstellung der Spielleitung ----------

const EINSTELLUNG = '.wurfkarten.json';
export async function wkEinstellung(world) {
  try {
    const j = JSON.parse(await fs.readFile(path.join(worldDir(world), EINSTELLUNG), 'utf8'));
    return { spielerGegner: j?.spielerGegner === true };
  } catch {
    return { spielerGegner: false };
  }
}

// ---------- Hilfen ----------

const sitzungsWer = (sitzung) => (sitzung.rolle === 'dm' ? 'Spielleitung' : sitzung.spieler.name);

/** Gefechtskarte für Ziele: Spielleitung beliebig (sonst die gezeigte), Spieler nur die gezeigte, nicht verborgene. */
async function gefechtskarte(world, welt, sitzung, wunsch) {
  const dm = sitzung.rolle === 'dm';
  const gezeigt = (await tischLesen(world)).gezeigt;
  const id = dm && typeof wunsch === 'string' && wunsch ? wunsch : gezeigt;
  if (!id) return null;
  const dok = welt.dokumente.find((d) => d.id === id && d.art === 'gefechtskarte');
  if (!dok || !istObjekt(dok.daten)) return null;
  if (!dm && (dok.verborgen || id !== gezeigt)) return null;
  return dok;
}

/** Wer sieht was (P24)? → (id) => Spieler-IDs, die diese Figur bzw. diesen Gegner gerade auf der Karte sehen */
async function gesehenVon(world, welt, dok) {
  if (dok.verborgen) return () => [];
  const je = (await spielerListe(world)).map((s) => {
    const k = karteFuer(dok, welt.dokumente, s.id);
    return [s.id, new Set([...k.figuren, ...k.stempel].map((x) => x.id))];
  });
  return (id) => je.filter(([, ids]) => ids.has(id)).map(([s]) => s);
}

async function zieleAufloesen(world, welt, dok, ids, ergebnis) {
  if (!dok || !Array.isArray(ids) || !ids.length) return [];
  const daten = dok.daten;
  const alle = zielKandidaten(daten);
  const sieht = await gesehenVon(world, welt, dok);
  const figuren = Array.isArray(daten.figuren) ? daten.figuren : [];
  const stempel = Array.isArray(daten.stempel) ? daten.stempel : [];
  const marken = istObjekt(daten.marken) ? daten.marken : {};
  const doks = (id, art) => welt.dokumente.find((d) => d.id === id && d.art === art);
  const ziele = [];
  for (const id of [...new Set(ids)].slice(0, 30)) {
    const k = alle.find((z) => z.id === id);
    if (!k) continue;
    let rk;
    let abwehr;
    if (k.art === 'figur') {
      const b = doks(figuren.find((f) => f?.id === id)?.bogen, 'charakterbogen5e');
      if (b) rk = bogenKennwerte(b.daten).rk;
    } else {
      const w = doks(stempel.find((s) => s?.id === id)?.wertblock, 'wertblock5e');
      if (w) {
        const kw = blockKennwerte(w.daten);
        rk = kw.rk;
        if (kw.abwehr.resistenz.length || kw.abwehr.anfaellig.length || kw.abwehr.immun.length) abwehr = kw.abwehr;
      }
    }
    const t = trifft(ergebnis.angriff, rk);
    const konz = Array.isArray(marken[id]?.zustaende) && marken[id].zustaende.includes('konzentriert');
    ziele.push({
      ...k,
      gesehen: sieht(id),
      ...(t !== undefined ? { trifft: t } : {}),
      ...(abwehr ? { abwehr } : {}),
      ...(konz ? { konzentriert: true } : {}),
    });
  }
  return ziele;
}

/** Aktion aus der Quelle bauen (Spieler: nur der eigene Bogen; die Werte rechnet der Server selbst nach) */
async function aktionAusQuelle(welt, quelle, dm, teil = false) {
  if (!istObjekt(quelle)) throw new HttpError(400, 'Quelle fehlt');
  if (quelle.art === 'bogen') {
    const bogen = welt.dokumente.find((d) => d.id === quelle.dok && d.art === 'charakterbogen5e');
    if (!bogen) throw new HttpError(404, 'Charakterbogen nicht gefunden');
    const kw = bogenKennwerte(bogen.daten);
    if (typeof quelle.angriff === 'string') {
      const a = kw.angriff(quelle.angriff);
      if (!a) throw new HttpError(404, 'Angriff nicht gefunden');
      return aktionPruefen({ ...a, name: kw.name ? `${kw.name}: ${a.name}` : a.name }) ?? leer();
    }
    if (typeof quelle.zauber === 'string') {
      const z = kw.zauberEintrag(quelle.zauber);
      if (!z) throw new HttpError(404, 'Zauber nicht gefunden');
      const bib = typeof z.bibliothek === 'string' ? await bibZauber(z.bibliothek) : undefined;
      if (!bib) throw new HttpError(422, 'Dieser Zauber hat keine Bibliotheksdaten – bitte von Hand würfeln.');
      // Getrennt gewürfelte Strahlen (P15): mehr Strahlen statt mehr Schaden mit der Stufe
      const stufe = teil && bib.skalierung?.art === 'stufe' && zauberPlan(bib).mehrfach ? 1 : kw.stufe;
      const a = zauberAktion(bib, { grad: Number(quelle.grad), stufe, sg: kw.zauberSg, angriff: kw.zauberAngriff, mod: kw.zauberMod });
      if (!a) throw new HttpError(422, 'Bei diesem Zauber gibt es nichts zu würfeln.');
      return { ...a, name: kw.name ? `${kw.name}: ${a.name}` : a.name };
    }
    throw new HttpError(400, 'Angriff oder Zauber fehlt');
  }
  // Wertblock und freie Aktionen (auch für P15) nur die Spielleitung; die Werte stammen aus dem Browser
  if (!dm) throw new HttpError(403, 'Du darfst nur mit deinem eigenen Charakterbogen würfeln');
  return aktionPruefen(quelle.aktion) ?? leer();
}
/**
 * Zielplan (P15) für die Nachprüfung der Ziele eines Spielers: nur Quellen aus dem eigenen Bogen.
 * null = nicht prüfbar (z. B. Zauber ohne Bibliotheksdaten).
 */
export async function planAusQuelle(welt, quelle) {
  if (!istObjekt(quelle) || quelle.art !== 'bogen') return null;
  const bogen = welt.dokumente.find((d) => d.id === quelle.dok && d.art === 'charakterbogen5e');
  if (!bogen) return null;
  const kw = bogenKennwerte(bogen.daten);
  if (typeof quelle.angriff === 'string') {
    const a = (Array.isArray(bogen.daten?.angriffe) ? bogen.daten.angriffe : []).find((x) => x?.id === quelle.angriff);
    return a ? angriffPlan({ name: String(a.name ?? ''), notiz: String(a.notiz ?? '') }, await waffen()) : null;
  }
  const z = typeof quelle.zauber === 'string' ? kw.zauberEintrag(quelle.zauber) : null;
  const bib = z && typeof z.bibliothek === 'string' ? await bibZauber(z.bibliothek) : undefined;
  return bib ? zauberPlan(bib, { grad: Number(quelle.grad), stufe: kw.stufe }) : null;
}

const LAYOUT = kartenLayout(30); // wie src/gefechtskarte.ts (HEX_GROESSE)

/**
 * Ziele eines Spielers nachprüfen (P15): Wirker ist die eigene Figur (angegeben oder die mit dem Bogen verknüpfte),
 * Ziele außerhalb der Reichweite bzw. der Fläche fallen weg. Ohne eigene Figur auf der Karte bleibt alles.
 */
export function spielerZielePruefen({ daten, plan, spielerId, bogenId, ziele, wirker, flaeche }) {
  if (!plan || !Array.isArray(ziele) || !ziele.length) return Array.isArray(ziele) ? ziele : [];
  const figuren = (Array.isArray(daten?.figuren) ? daten.figuren : []).filter((f) => istObjekt(f) && f.spieler === spielerId);
  const eigen = figuren.find((f) => f.id === wirker) ?? figuren.find((f) => f.bogen === bogenId) ?? figuren[0];
  if (!eigen) return ziele;
  const raster = Number.isFinite(daten?.breite) && Number.isFinite(daten?.hoehe) ? rasterVon(daten) : undefined;
  const angabe = { wirker: eigen.id, ...(istObjekt(flaeche) ? { flaeche: { x: Number(flaeche.x), y: Number(flaeche.y), winkel: Number(flaeche.winkel) || 0 } } : {}) };
  // Mauern (P22): Ziele hinter voller Deckung fallen weg, Flächen nur mit Sichtlinie, wenn die Karte das so einstellt
  // Stockwerke (P12): Mauern der Ebene des Wirkers; durch Decken und Böden hindurch gibt es keine Sichtlinie
  const ebene = stockVon(eigen, stockListe(daten));
  const idx = new WandIndex(sperrStrecken(fuerSpielerSperren(aufStock(daten, ebene)), stempelArt).sicht);
  const sicht = idx.waende.length ? { frei: (von, h) => sichtlinie(von, h, LAYOUT, idx), flaechen: daten?.mauernFlaechen === true } : undefined;
  const dinge = kartenDinge(daten).filter((d) => d.stock === ebene);
  return zieleNachpruefen(plan, dinge, ziele, angabe, LAYOUT, raster, sicht).ziele;
}

const leer = () => {
  throw new HttpError(422, 'Hier gibt es nichts zu würfeln.');
};

/** Kopfzeile im Protokoll: Angriffswurf, sonst erster Schaden bzw. Heilung */
function kopf(ergebnis) {
  const a = ergebnis.angriff;
  if (a) {
    const bonus = a.bonus ? `${a.bonus > 0 ? '+' : '-'}${Math.abs(a.bonus)}` : '';
    const einzeln = `[${a.wurf}${a.verworfen ? ` ~${a.verworfen}~` : ''}]${a.bonus ? ` ${a.bonus > 0 ? '+' : '−'} ${Math.abs(a.bonus)}` : ''}`;
    return { ausdruck: `1w20${bonus}`, einzeln, summe: a.summe, art: a.art, ...(a.krit ? { krit: a.krit } : {}) };
  }
  const s = ergebnis.schaden[0] ?? ergebnis.heilung;
  if (s) return { ausdruck: s.ausdruck, einzeln: s.einzeln, summe: s.summe };
  return { ausdruck: '–', einzeln: '', summe: 0 };
}

// ---------- Karte erzeugen ----------

/**
 * Neue Wurfkarte: { quelle, art?, ziele?: [id], dok?, verdeckt? }.
 * quelle = { art: 'bogen', dok, angriff: id } | { art: 'bogen', dok, zauber: id, grad? }
 *        | { art: 'wertblock', dok, aktion } | { art: 'frei', aktion }   (Wertblock/frei nur Spielleitung)
 */
export async function karteErzeugen(req, world, sitzung, body) {
  const dm = sitzung.rolle === 'dm';
  const welt = await loadWorld(world);
  const quelle = istObjekt(body?.quelle) ? body.quelle : undefined;
  const eigenerBogen = dm ? null : (bogenFuerSpieler(welt, sitzung.spieler.charakter)?.id ?? null);
  if (!darfErzeugen({ dm, eigenerBogen }, quelle)) throw new HttpError(403, 'Du darfst nur für deine eigene Figur würfeln');
  // Geschosse/Strahlen getrennt (P15): { nr, von, name } → eigener Wurf je Teil
  const t = istObjekt(body.teil) ? body.teil : null;
  const teil = t && Number.isInteger(t.nr) && Number.isInteger(t.von) && t.nr >= 1 && t.nr <= t.von && t.von <= 20 ? t : null;
  const aktion = await aktionAusQuelle(welt, quelle, dm, !!teil);
  const ergebnis = aktionWuerfeln(aktion, { art: WURFART(body.art), zufall });
  const dok = await gefechtskarte(world, welt, sitzung, body.dok);
  // Spieler: Reichweite bzw. Fläche vom eigenen Wirker aus nachprüfen (P15)
  const zielIds = dm || !dok
    ? body.ziele
    : spielerZielePruefen({
        daten: dok.daten,
        plan: await planAusQuelle(welt, quelle),
        spielerId: sitzung.spieler.id,
        bogenId: eigenerBogen,
        ziele: Array.isArray(body.ziele) ? body.ziele.filter((x) => typeof x === 'string') : [],
        wirker: body.wirker,
        flaeche: body.flaeche,
      });
  const ziele = (await zieleAufloesen(world, welt, dok, zielIds, ergebnis)).filter((z) => dm || zielSichtbarFuer(z, sitzung.spieler.id));
  const wirkerGesehen = dm && dok ? await wirkerSicht(world, welt, dok, quelle, body.wirker) : undefined;
  const grad =
    (aktion.grad !== undefined && aktion.grundgrad !== undefined && aktion.grad > aktion.grundgrad ? ` (Grad ${aktion.grad})` : '') +
    (teil ? ` · ${typeof teil.name === 'string' && teil.name ? teil.name.slice(0, 20) : 'Teil'} ${teil.nr}/${teil.von}` : '');
  const karte = {
    ...ergebnis,
    name: `${aktion.name}${teil ? grad.replace(/^ \(Grad \d+\)/, '') : ''}`,
    aktion: aktion.art,
    quelle: { art: ['bogen', 'wertblock'].includes(quelle.art) ? quelle.art : 'frei', ...(typeof quelle.dok === 'string' ? { dok: quelle.dok } : {}) },
    ...(aktion.grad !== undefined ? { grad: aktion.grad } : {}),
    ...(aktion.grundgrad !== undefined ? { grundgrad: aktion.grundgrad } : {}),
    ...(aktion.ziele && !teil ? { zieleMax: aktion.ziele } : {}),
    ...(aktion.hinweis ? { hinweis: aktion.hinweis } : {}),
    ...(dok ? { dok: dok.id } : {}),
    ...(dok?.verborgen ? { dokGeheim: true } : {}),
    ...(wirkerGesehen ? { wirkerGesehen } : {}),
    von: dm ? 'dm' : sitzung.spieler.id,
    ziele,
  };
  return wurfEintragen(req, world, sitzung, { ...kopf(ergebnis), titel: `${aktion.name}${grad}`, karte, verdeckt: dm && body.verdeckt === true });
}

/**
 * Wurf der Spielleitung für einen Gegner auf der Karte: Spieler-IDs, die ihn sehen (den angegebenen Wirker, sonst
 * alle Marker mit diesem Wertblock). undefined = kein Marker dazu auf der Karte, dann gibt es nichts zu verbergen.
 */
async function wirkerSicht(world, welt, dok, quelle, wirker) {
  const d = dok.daten;
  const dinge = [...(Array.isArray(d.figuren) ? d.figuren : []), ...(Array.isArray(d.stempel) ? d.stempel : [])].filter(istObjekt);
  const genau = dinge.filter((x) => typeof wirker === 'string' && x.id === wirker);
  const gemeint = genau.length ? genau : quelle.art === 'wertblock' && quelle.dok ? dinge.filter((x) => x.wertblock === quelle.dok) : [];
  if (!gemeint.length) return undefined;
  const sieht = await gesehenVon(world, welt, dok);
  return [...new Set(gemeint.flatMap((x) => sieht(x.id)))];
}

/** Ziele einer Karte neu setzen (Ersteller oder Spielleitung); schon angewendete bleiben. */
async function zieleSetzen(world, sitzung, wurf, ids) {
  const dm = sitzung.rolle === 'dm';
  if (!dm && wurf.karte.von !== sitzung.spieler.id) throw new HttpError(403, 'Nur wer gewürfelt hat, wählt die Ziele');
  const welt = await loadWorld(world);
  const dok = await gefechtskarte(world, welt, sitzung, wurf.karte.dok);
  if (!dok) throw new HttpError(409, 'Keine Gefechtskarte für Ziele');
  const sichtbar = (z) => dm || zielSichtbarFuer(z, sitzung.spieler.id);
  const behalten = wurf.karte.ziele.filter((z) => (Array.isArray(ids) && ids.includes(z.id)) || z.angewendet || !sichtbar(z));
  const neu = (await zieleAufloesen(world, welt, dok, (Array.isArray(ids) ? ids : []).filter((id) => !behalten.some((z) => z.id === id)), wurf.karte)).filter(sichtbar);
  wurf.karte = { ...wurf.karte, dok: dok.id, ziele: [...behalten, ...neu] };
}

// ---------- Rettungswurf und Schaden ----------

async function rettungWuerfelnFuer(world, sitzung, wurf, ziel, body) {
  const k = wurf.karte;
  if (!k.rettung) throw new HttpError(409, 'Diese Karte hat keinen Rettungswurf');
  if (!darfRettung({ dm: sitzung.rolle === 'dm', spielerId: sitzung.spieler?.id }, ziel)) {
    throw new HttpError(403, ziel.art === 'gegner' ? 'Den Rettungswurf eines Gegners würfelt die Spielleitung' : 'Nur der Spieler der Figur würfelt ihren Rettungswurf');
  }
  if (ziel.rettung) throw new HttpError(409, 'Rettungswurf schon gewürfelt');
  const welt = await loadWorld(world);
  const dok = welt.dokumente.find((d) => d.id === k.dok && d.art === 'gefechtskarte');
  let bonus;
  if (dok && istObjekt(dok.daten)) {
    if (ziel.art === 'figur') {
      const f = (dok.daten.figuren ?? []).find((x) => x?.id === ziel.id);
      const b = welt.dokumente.find((d) => d.id === f?.bogen && d.art === 'charakterbogen5e');
      if (b) bonus = bogenKennwerte(b.daten).rettung(k.rettung.attr);
    } else {
      const s = (dok.daten.stempel ?? []).find((x) => x?.id === ziel.id);
      const w = welt.dokumente.find((d) => d.id === s?.wertblock && d.art === 'wertblock5e');
      if (w) bonus = blockKennwerte(w.daten).rettung(k.rettung.attr);
    }
  }
  // Ohne Bogen/Wertblock: Bonus von Hand (nur die Spielleitung)
  if (bonus === undefined) bonus = sitzung.rolle === 'dm' && Number.isFinite(body.bonus) ? Math.round(Math.max(-20, Math.min(30, body.bonus))) : 0;
  ziel.rettung = { ...rettungWuerfeln(bonus, k.rettung.sg, { art: WURFART(body.art), zufall }), wer: sitzungsWer(sitzung) };
}

/**
 * TP eines Ziels ändern: Figuren mit 5e-Bogen im Bogen (erst temporäre TP) und als Spiegel in der Kampfleiste,
 * sonst der Teilnehmer der Kampfleiste. `aendern(t)` → neue { tp, tpTemp }. Rückgabe: Rücknahme-Daten.
 */
const tpAendern = (req, world, dokId, ziel, aendern) => nacheinander(world, () => tpSetzen(req, world, dokId, ziel, aendern));
async function tpSetzen(req, world, dokId, ziel, aendern) {
  const welt = await loadWorld(world);
  const dok = welt.dokumente.find((d) => d.id === dokId && d.art === 'gefechtskarte');
  if (!dok || !istObjekt(dok.daten)) throw new HttpError(404, 'Gefechtskarte nicht gefunden');
  const kampf = istObjekt(dok.daten.kampf) && Array.isArray(dok.daten.kampf.teilnehmer) ? dok.daten.kampf : null;
  const tn = kampf?.teilnehmer.find((t) => istObjekt(t) && t.id === ziel.id);
  const figur = ziel.art === 'figur' ? (dok.daten.figuren ?? []).find((f) => f?.id === ziel.id) : undefined;
  const bogen = figur?.bogen ? welt.dokumente.find((d) => d.id === figur.bogen && d.art === 'charakterbogen5e') : undefined;
  const jetzt = Date.now();
  let vorher;
  let nachher;
  let tpMax;
  if (bogen) {
    const kw = bogenKennwerte(bogen.daten);
    vorher = { tp: kw.tp, tpTemp: kw.tpTemp };
    tpMax = kw.tpMax;
    nachher = aendern({ tp: kw.tp, tpMax, tpTemp: kw.tpTemp });
    const gespeichert = await saveDokument(world, { ...bogen, daten: { ...(istObjekt(bogen.daten) ? bogen.daten : {}), tpAktuell: nachher.tp, tpTemp: nachher.tpTemp } });
    await aenderungMelden(null, world, { art: 'dokument', alt: gespeichert.id, neu: gespeichert.id, verborgen: gespeichert.verborgen === true, typ: gespeichert.art });
  } else if (tn && (typeof tn.tp === 'number' || typeof tn.tpMax === 'number')) {
    vorher = { tp: tn.tp ?? tn.tpMax, tpTemp: 0 };
    tpMax = tn.tpMax;
    nachher = aendern({ tp: vorher.tp, tpMax, tpTemp: 0 });
  } else {
    throw new HttpError(409, `${ziel.name} hat keine Trefferpunkte – erst in die Kampfleiste nehmen oder einen Wertblock/Bogen verknüpfen.`);
  }
  if (tn) {
    const teilnehmer = kampf.teilnehmer.map((t) => (t === tn ? { ...t, tp: nachher.tp, ...(tpMax !== undefined ? { tpMax } : {}), t: jetzt } : t));
    await saveDokument(world, { ...dok, daten: { ...dok.daten, kampf: { ...kampf, teilnehmer } } });
    // Arbeitsfläche lädt die Welt neu (sonst zeigt eine später wieder geöffnete Gefechtskarte den alten Stand)
    await aenderungMelden(null, world, { art: 'dokument', alt: dok.id, neu: dok.id, verborgen: dok.verborgen === true, typ: dok.art });
  }
  figurMelden(null, world, dok.id); // offene Gefechtskarten mischen den Stand ein, auch im eigenen Tab
  return { tp: nachher.tp - vorher.tp, tpTemp: nachher.tpTemp - vorher.tpTemp };
}

/** Ziele, an deren Trefferpunkten gerade gerechnet wird: Zwei Klicks zugleich sollen nicht doppelt zählen (P28) */
const inArbeit = new WeakSet();
async function nurEinmal(ziel, fn) {
  if (inArbeit.has(ziel)) throw new HttpError(409, 'Dieser Schaden wird gerade schon verrechnet');
  inArbeit.add(ziel);
  try {
    return await fn();
  } finally {
    inArbeit.delete(ziel);
  }
}

async function anwenden(req, world, sitzung, wurf, ziel, body) {
  const dm = sitzung.rolle === 'dm';
  const { spielerGegner } = await wkEinstellung(world);
  if (!darfAnwenden({ dm, spielerGegner }, ziel)) throw new HttpError(403, 'Schaden auf Gegner wendet die Spielleitung an');
  if (!dm) {
    const gezeigt = (await tischLesen(world)).gezeigt;
    if (wurf.karte.dok !== gezeigt) throw new HttpError(403, 'Diese Karte liegt nicht auf dem Spieltisch');
  }
  if (ziel.angewendet) throw new HttpError(409, 'Schon angewendet – erst zurücknehmen');
  const modus = MODI.includes(body.modus) ? body.modus : 'voll';
  const k = wurf.karte;
  let menge;
  let teile;
  if (modus === 'heilung') menge = k.heilung?.summe ?? k.schaden.reduce((s, x) => s + x.summe, 0);
  else ({ menge, teile } = schadenBerechnen(k.schaden, modus, ziel.abwehr));
  const rueck = menge > 0 ? await tpAendern(req, world, k.dok, ziel, (t) => tpNach(t, menge, modus === 'heilung')) : { tp: 0, tpTemp: 0 };
  ziel.angewendet = {
    modus,
    menge,
    wer: sitzungsWer(sitzung),
    ...(teile?.some((t) => t.wirkung) ? { teile } : {}),
    ...(modus !== 'heilung' && menge > 0 && ziel.konzentriert ? { konzentrationSg: konzentrationSg(menge) } : {}),
  };
  ziel.rueck = rueck;
}

async function zuruecknehmen(req, world, sitzung, wurf, ziel) {
  const dm = sitzung.rolle === 'dm';
  const { spielerGegner } = await wkEinstellung(world);
  if (!darfAnwenden({ dm, spielerGegner }, ziel)) throw new HttpError(403, 'Nur die Spielleitung darf das');
  if (!ziel.angewendet) throw new HttpError(409, 'Noch nichts angewendet');
  const r = ziel.rueck ?? { tp: 0, tpTemp: 0 };
  if (r.tp || r.tpTemp) await tpAendern(req, world, wurf.karte.dok, ziel, (t) => ({ tp: Math.max(0, t.tp - r.tp), tpTemp: Math.max(0, t.tpTemp - r.tpTemp) }));
  delete ziel.angewendet;
  delete ziel.rueck;
}

// ---------- Route ----------

export async function wurfkartenRoute(req, res, world, sitzung, { send, readBody }, teil) {
  if (!(await exists(worldDir(world)))) throw new HttpError(404, 'Welt nicht gefunden');
  const dm = sitzung.rolle === 'dm';
  if (req.method === 'GET' && teil === 'einstellung') return send(res, 200, await wkEinstellung(world));
  if (req.method === 'PUT' && teil === 'einstellung') {
    if (!dm) throw new HttpError(403, 'Nur die Spielleitung darf das');
    const body = await readBody(req);
    const e = { spielerGegner: body?.spielerGegner === true };
    await schreibeDatei(path.join(worldDir(world), EINSTELLUNG), JSON.stringify(e) + '\n');
    return send(res, 200, e);
  }
  if (req.method === 'GET' && teil === 'ziele') {
    const welt = await loadWorld(world);
    const wunsch = new URL(req.url, 'http://x').searchParams.get('dok');
    const dok = await gefechtskarte(world, welt, sitzung, wunsch);
    if (!dok) return send(res, 200, { dok: null, ziele: [] });
    return send(res, 200, { dok: dok.id, titel: dok.titel, ziele: zielKandidaten(dm ? dok.daten : karteFuer(dok, welt.dokumente, sitzung.spieler.id)) });
  }
  if (req.method !== 'POST') throw new HttpError(405, 'Nur GET/POST');
  const body = (await readBody(req)) ?? {};
  if (!teil) {
    const wurf = await karteErzeugen(req, world, sitzung, body);
    return send(res, 201, dm ? wurf : fuerSpieler(wurf, sitzung.spieler.id));
  }
  await wuerfeLaden(world);
  const wurf = wurfFinden(world, teil);
  if (!wurf?.karte || (!dm && wurf.verdeckt)) throw new HttpError(404, 'Wurfkarte nicht gefunden (das Protokoll hält die letzten 100 Würfe)');
  if (body.aktion === 'ziele') await zieleSetzen(world, sitzung, wurf, body.ziele);
  else {
    const ziel = wurf.karte.ziele.find((z) => z.id === body.ziel && (dm || zielSichtbarFuer(z, sitzung.spieler.id)));
    if (!ziel) throw new HttpError(404, 'Ziel nicht gefunden');
    if (body.aktion === 'rettung') await rettungWuerfelnFuer(world, sitzung, wurf, ziel, body);
    else if (body.aktion === 'anwenden') await nurEinmal(ziel, () => anwenden(req, world, sitzung, wurf, ziel, body));
    else if (body.aktion === 'zuruecknehmen') await nurEinmal(ziel, () => zuruecknehmen(req, world, sitzung, wurf, ziel));
    else throw new HttpError(400, 'Unbekannte Aktion');
  }
  wurfGeaendert(world, wurf);
  return send(res, 200, dm ? { ...wurf, karte: { ...wurf.karte, ziele: wurf.karte.ziele.map(({ rueck: _r, ...z }) => z) } } : fuerSpieler(wurf, sitzung.spieler.id));
}
