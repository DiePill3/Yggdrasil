// Gefechtskarten für Spieler filtern (P24). Die Regeln stehen in src/spielersicht.ts (dieselben wie im Browser);
// hier liegt nur, was der Server dazu braucht: Zwischenspeicher je Kartenstand, die Welt je Spieler und das
// Wachsen der erkundeten Felder.
import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { HttpError } from './basis.mjs';
import { kontenAktiv } from './konten.mjs';
import { jetzt } from './uhr.mjs';
import { loadWorld, medienNamen, tischLesen, weltDerDokumente } from './store.mjs';
import { spielerListe } from './spieler.mjs'; // Kreis-Import ist unkritisch: nur zur Laufzeit benutzt
import { gruppeFuerSpieler, sichtbareWelt } from '../src/sichtbarkeit.mjs';
import { kartenStand, karteFuerSpieler, neuErkundet } from '../src/spielersicht.ts';

// ---------- Aufwand (P28) ----------
// Die Sicht rechnet im Hauptfaden: Eine übertrieben große Karte hielte sonst den Server für alle an.

const liste = (x) => (Array.isArray(x) ? x : []);
const wert = (x, sonst) => (Number.isFinite(x) ? x : sonst);
/** Grenzen weit über dem, was sich noch flüssig zeichnen lässt */
const MAX_STRECKEN = 20_000;
const MAX_LAENGE = 20_000_000; // Bildpunkte aller Mauern zusammen
const MAX_FELDPRUEFUNGEN = 1_000_000; // im schlechtesten Fall wenige Sekunden
const MAX_STUECKE = 200_000;

/** Raster einer Karte, wie es der Browser liest (2 bis 120 Felder): Aus der Datei können beliebige Zahlen kommen */
export const rasterVon = (daten) => {
  const feld = (v, sonst) => Math.round(Math.min(120, Math.max(2, wert(v, sonst))));
  return { breite: feld(daten?.breite, 24), hoehe: feld(daten?.hoehe, 16) };
};

/** Lässt sich die Sicht dieser Karte in vertretbarer Zeit berechnen? */
export function karteZuGross(daten) {
  if (!istKarte(daten)) return false;
  const begrenzt = (v) => Math.min(120, Math.max(2, wert(v, 120)));
  const felder = begrenzt(daten.breite) * begrenzt(daten.hoehe);
  let strecken = 0;
  let laenge = 0;
  for (const m of liste(daten.mauern)) {
    const p = liste(m?.punkte);
    strecken += p.length;
    if (strecken > MAX_STRECKEN) return true;
    for (let i = 0; i < p.length; i++) {
      const b = p[(i + 1) % p.length];
      laenge += Math.min(3e5, Math.abs(wert(p[i]?.x, 0) - wert(b?.x, 0)) + Math.abs(wert(p[i]?.y, 0) - wert(b?.y, 0)));
    }
  }
  if (laenge > MAX_LAENGE) return true;
  // Nur Figuren von Spielern haben einen Blick; gehört keine einem Spieler, zählen alle (gruppe() in spielersicht.ts)
  const figuren = liste(daten.figuren);
  let pruefungen = daten.sicht === true ? (figuren.filter((f) => f?.spieler).length || figuren.length) * felder : 0;
  if (daten.sicht === true) for (const l of liste(daten.lichter)) pruefungen += Math.min(felder, 4 * (Math.max(wert(l?.hell, 20), wert(l?.daemmrig, 40)) / 5 + 1) ** 2) + felder / 50;
  let stuecke = liste(daten.treppen).length + liste(daten.flaechen).length;
  for (const s of liste(daten.stempel)) stuecke += Math.min(100, 1 + Math.max(0, wert(s?.skala, 1)) ** 2);
  for (const d of liste(daten.daecher)) stuecke += liste(d?.felder).length;
  return pruefungen > MAX_FELDPRUEFUNGEN || figuren.length > 5000 || stuecke > MAX_STUECKE || liste(daten.erkundet).length > MAX_STUECKE;
}

/** Rechenzeit je Welt: [Vorrat, Nachschub je Sekunde] in ms. Ein Spielabend braucht einen Bruchteil davon. */
const RECHENZEIT = [30_000, 250];
const konten = new Map();
function rechenkonto(world) {
  const k = konten.get(world) ?? { rest: RECHENZEIT[0], zeit: jetzt() };
  k.rest = Math.min(RECHENZEIT[0], k.rest + ((jetzt() - k.zeit) / 1000) * RECHENZEIT[1]);
  k.zeit = jetzt();
  konten.delete(world);
  konten.set(world, k);
  if (konten.size > 2000) konten.delete(konten.keys().next().value);
  return k;
}
const erschoepft = (dokumente) => kontenAktiv() && rechenkonto(weltDerDokumente(dokumente)).rest <= 0;
function gerechnet(dokumente, fn) {
  if (erschoepft(dokumente)) throw new HttpError(429, 'Die Gefechtskarte dieser Welt ist zu aufwendig. Bitte einen Moment warten.', { 'Retry-After': '10' });
  const start = performance.now();
  try {
    return fn();
  } finally {
    if (kontenAktiv()) rechenkonto(weltDerDokumente(dokumente)).rest -= performance.now() - start;
  }
}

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
  // Zu große Karten (vor P28 gespeichert) bekommen Spieler leer statt gar keine Welt
  else e = { stand: kartenStand(karteZuGross(daten) ? {} : daten, bogen), sichten: new Map() };
  staende.set(kennung, e);
  if (staende.size > MAX_STAENDE) staende.delete(staende.keys().next().value);
  eintraege.set(daten, e);
  return e;
}

const istKarte = (daten) => !!daten && typeof daten === 'object' && !Array.isArray(daten);

/**
 * Kennung einer Tondatei für Spieler (P31): Dateinamen verraten oft, was da klingt. Gilt bis zum Neustart des Servers.
 */
const KLANG_GEHEIM = crypto.randomBytes(32);
export const klangName = (datei) => 'klang-' + crypto.createHmac('sha256', KLANG_GEHEIM).update(datei).digest('base64url').slice(0, 27);

/** Daten einer Gefechtskarte, wie der Spieler sie bekommt (ohne `spielerId`: was die Gruppe sieht) */
export function karteFuer(dok, dokumente, spielerId = '') {
  const e = eintrag(istKarte(dok.daten) ? dok.daten : {}, dokumente);
  let s = e.sichten.get(spielerId);
  if (!s) e.sichten.set(spielerId, (s = gerechnet(dokumente, () => karteFuerSpieler(e.stand, spielerId ? { spielerId, klangName } : {}))));
  return s;
}

/** Erkundete Felder um alles ergänzen, was die Figuren gerade sehen; unverändert, wenn nichts dazukommt */
export function mitErkundet(daten, dokumente) {
  // Ohne Rechenzeit wächst nur das Erkundete später nach; gespeichert wird trotzdem
  if (!istKarte(daten) || daten.sicht !== true || erschoepft(dokumente)) return daten;
  return gerechnet(dokumente, () => dazu(daten, neuErkundet(eintrag(daten, dokumente).stand)));
}

const dazu = (daten, neu) => (neu.length ? { ...daten, erkundet: [...(Array.isArray(daten.erkundet) ? daten.erkundet : []), ...neu] } : daten);

/** Dasselbe für die Figur `id` an mehreren Stellen unterwegs; `mitLage(daten, stelle)` setzt sie dorthin (nicht gemerkt) */
export function unterwegsErkundet(daten, dokumente, id, stellen, mitLage) {
  if (!istKarte(daten) || daten.sicht !== true || karteZuGross(daten) || erschoepft(dokumente)) return daten;
  return gerechnet(dokumente, () => {
    for (const s of stellen) daten = dazu(daten, neuErkundet(kartenStand(mitLage(daten, s), bogenAus(dokumente)), id));
    return daten;
  });
}

// ---------- Welt je Spieler ----------

/**
 * Die Welt, wie dieser Spieler sie sehen darf. Ordner nur, wenn etwas Sichtbares darin liegt – ihre Namen können selbst etwas verraten.
 * Den Gruppenmarker (P35) trägt nur die gezeigte Karte (`gezeigt`), mit den `namen` der Spieler.
 */
export function weltFuerSpieler(welt, spielerId, { gezeigt, namen = [] } = {}) {
  const gruppe = (d) => (gezeigt && d.id === gezeigt ? gruppeFuerSpieler(d.daten?.gruppe, namen) : undefined);
  const { cards, dokumente } = sichtbareWelt(welt, (d) => karteFuer(d, welt.dokumente, spielerId), gruppe);
  const ordner = new Set();
  for (const x of [...cards, ...dokumente]) {
    const teile = x.ordner ? x.ordner.split('/') : [];
    for (let i = 1; i <= teile.length; i++) ordner.add(teile.slice(0, i).join('/'));
  }
  return { ordner: [...ordner].sort((a, b) => a.localeCompare(b, 'de')), cards, dokumente };
}

const HALTBAR_MS = 3000;
/**
 * Bild- und Tondateien, die ein Spieler abrufen darf: genannt in etwas, das nur die Spielleitung schreibt. In seinen Bogen,
 * dessen Namen (als „Besitzer“ auf Karten) oder eine Fläche könnte er sonst selbst den Namen einer Datei setzen, die er nicht sehen soll (P28).
 */
function freieDateien({ cards, dokumente }) {
  const ohneBesitzer = (c) => (Array.isArray(c.meta.eigenschaften) ? { ...c, meta: { ...c.meta, eigenschaften: c.meta.eigenschaften.filter((e) => e?.name !== 'Besitzer') } } : c);
  const namen = medienNamen(JSON.stringify(cards.map(ohneBesitzer)));
  for (const d of dokumente) {
    if (d.art === 'charakterbogen5e' || d.art === 'gruppenkasse') continue;
    const { flaechen: _f, marken: _m, kampf: _k, ...daten } = istKarte(d.daten) ? d.daten : {};
    medienNamen(JSON.stringify(d.art === 'gefechtskarte' ? daten : (d.daten ?? null)), namen);
  }
  return namen;
}

/** Welt → { bis, welt: Promise der ungefilterten Welt, gruppe: Promise { gezeigt, namen }, je: Spieler-ID → { welt, bilder() } } */
const zwischen = new Map();

/** Nach jeder Änderung: ein noch laufendes Laden wird damit nicht mehr benutzt, weil sein Eintrag weg ist */
export const weltVeraltet = (world) => void zwischen.delete(world);

function grundstand(world) {
  const z = zwischen.get(world);
  if (z && z.bis > Date.now()) return z;
  const gruppe = Promise.all([tischLesen(world), spielerListe(world)]).then(([t, l]) => ({ gezeigt: t.gezeigt, namen: l.filter((s) => !s.gesperrt).map((s) => s.name) }));
  const neu = { bis: Date.now() + HALTBAR_MS, welt: loadWorld(world), gruppe, je: new Map() };
  gruppe.catch(() => {});
  neu.welt.catch(() => zwischen.get(world) === neu && zwischen.delete(world));
  zwischen.set(world, neu);
  return neu;
}

/** Kurz gemerkte, gefilterte Welt eines Spielers: eine Seite lädt die Welt und gleich danach mehrere Bilder */
export async function gefilterteWelt(world, spielerId) {
  const g = grundstand(world);
  const [roh, gruppe] = await Promise.all([g.welt, g.gruppe]);
  let s = g.je.get(spielerId);
  if (!s) {
    let namen;
    const welt = weltFuerSpieler(roh, spielerId, gruppe);
    g.je.set(spielerId, (s = { welt, bilder: () => (namen ??= freieDateien(welt)) }));
  }
  return s;
}

/** Tondatei zu einer Kennung, wenn dieser Spieler sie auf der Karte `dokId` gerade hört, sonst null (P31) */
export async function klangDatei(world, spielerId, dokId, klang) {
  const { welt } = await gefilterteWelt(world, spielerId);
  const d = welt.dokumente.find((x) => x.id === dokId && x.art === 'gefechtskarte');
  if (!d?.daten?.spielersicht?.klaenge?.some((k) => k.klang === klang)) return null;
  const roh = (await grundstand(world).welt).dokumente.find((x) => x.id === dokId);
  return liste(roh?.daten?.geraeusche).find((g) => typeof g?.datei === 'string' && g.datei && klangName(g.datei) === klang)?.datei ?? null;
}
