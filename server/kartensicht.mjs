// Gefechtskarten für Spieler filtern (P24). Die Regeln stehen in src/spielersicht.ts (dieselben wie im Browser);
// hier liegt nur, was der Server dazu braucht: Zwischenspeicher je Kartenstand, die Welt je Spieler und das
// Wachsen der erkundeten Felder.
import crypto from 'node:crypto';
import { loadWorld } from './store.mjs';
import { sichtbareWelt } from '../src/sichtbarkeit.mjs';
import { kartenStand, karteFuerSpieler, neuErkundet } from '../src/spielersicht.ts';

// ---------- Kartenstände ----------

/** So viele Kartenstände bleiben gerechnet liegen (zuletzt benutzte zuerst) */
const MAX_STAENDE = 40;
/** Fingerabdruck aus Karte und beteiligten Bögen → { stand, sichten: Spieler-ID → gefilterte Daten } */
const staende = new Map();
/** Schon bestimmte Einträge je geladenem Datenobjekt, spart das erneute Durchzählen */
const eintraege = new WeakMap();

const bogenAus = (dokumente) => (id) => dokumente.find((d) => d.id === id && d.art === 'charakterbogen5e')?.daten;

function eintrag(daten, dokumente) {
  let e = eintraege.get(daten);
  if (e) return e;
  const bogen = bogenAus(dokumente);
  const h = crypto.createHash('sha1').update(JSON.stringify(daten));
  for (const f of Array.isArray(daten.figuren) ? daten.figuren : []) if (typeof f?.bogen === 'string') h.update('\0' + JSON.stringify(bogen(f.bogen) ?? null));
  const kennung = h.digest('base64');
  e = staende.get(kennung);
  if (e) staende.delete(kennung);
  else e = { stand: kartenStand(daten, bogen), sichten: new Map() };
  staende.set(kennung, e);
  if (staende.size > MAX_STAENDE) staende.delete(staende.keys().next().value);
  eintraege.set(daten, e);
  return e;
}

const istKarte = (daten) => !!daten && typeof daten === 'object' && !Array.isArray(daten);

/** Daten einer Gefechtskarte, wie der Spieler sie bekommt (ohne `spielerId`: was die Gruppe sieht) */
export function karteFuer(dok, dokumente, spielerId = '') {
  const e = eintrag(istKarte(dok.daten) ? dok.daten : {}, dokumente);
  let s = e.sichten.get(spielerId);
  if (!s) e.sichten.set(spielerId, (s = karteFuerSpieler(e.stand, spielerId ? { spielerId } : {})));
  return s;
}

/** Erkundete Felder um alles ergänzen, was die Figuren gerade sehen; unverändert, wenn nichts dazukommt */
export function mitErkundet(daten, dokumente) {
  if (!istKarte(daten) || daten.sicht !== true) return daten;
  return dazu(daten, neuErkundet(eintrag(daten, dokumente).stand));
}

const dazu = (daten, neu) => (neu.length ? { ...daten, erkundet: [...(Array.isArray(daten.erkundet) ? daten.erkundet : []), ...neu] } : daten);

/** Dasselbe für die Figur `id` an mehreren Stellen unterwegs; `mitLage(daten, stelle)` setzt sie dorthin (nicht gemerkt) */
export function unterwegsErkundet(daten, dokumente, id, stellen, mitLage) {
  if (!istKarte(daten) || daten.sicht !== true) return daten;
  for (const s of stellen) daten = dazu(daten, neuErkundet(kartenStand(mitLage(daten, s), bogenAus(dokumente)), id));
  return daten;
}

// ---------- Welt je Spieler ----------

/** Die Welt, wie dieser Spieler sie sehen darf. Ordner nur, wenn etwas Sichtbares darin liegt – ihre Namen können selbst etwas verraten. */
export function weltFuerSpieler(welt, spielerId) {
  const { cards, dokumente } = sichtbareWelt(welt, (d) => karteFuer(d, welt.dokumente, spielerId));
  const ordner = new Set();
  for (const x of [...cards, ...dokumente]) {
    const teile = x.ordner ? x.ordner.split('/') : [];
    for (let i = 1; i <= teile.length; i++) ordner.add(teile.slice(0, i).join('/'));
  }
  return { ordner: [...ordner].sort((a, b) => a.localeCompare(b, 'de')), cards, dokumente };
}

const HALTBAR_MS = 3000;
/** Welt → { bis, welt: Promise der ungefilterten Welt, je: Spieler-ID → { welt, json() } } */
const zwischen = new Map();

/** Nach jeder Änderung: ein noch laufendes Laden wird damit nicht mehr benutzt, weil sein Eintrag weg ist */
export const weltVeraltet = (world) => void zwischen.delete(world);

function grundstand(world) {
  const z = zwischen.get(world);
  if (z && z.bis > Date.now()) return z;
  const neu = { bis: Date.now() + HALTBAR_MS, welt: loadWorld(world), je: new Map() };
  neu.welt.catch(() => zwischen.get(world) === neu && zwischen.delete(world));
  zwischen.set(world, neu);
  return neu;
}

/** Kurz gemerkte, gefilterte Welt eines Spielers: eine Seite lädt die Welt und gleich danach mehrere Bilder */
export async function gefilterteWelt(world, spielerId) {
  const g = grundstand(world);
  const roh = await g.welt;
  let s = g.je.get(spielerId);
  if (!s) {
    let json;
    const welt = weltFuerSpieler(roh, spielerId);
    g.je.set(spielerId, (s = { welt, json: () => (json ??= JSON.stringify(welt)) }));
  }
  return s;
}
