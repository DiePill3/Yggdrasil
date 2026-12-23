// Dächer und Stockwerke (P12): Regeln für Browser und Server (reines TypeScript mit löschbarer Typ-Syntax;
// server/gefecht.mjs, server/wurfkarten.mjs und `npm run pruefen:ebenen` laden die Datei direkt).
//
// Datenmodell (alles in den Daten der Gefechtskarte):
//   – `stockwerke`: Liste der Ebenen {id, name, hoehe (ft), boden?, kacheln?}. Die erste Ebene ist die Grundebene:
//     ihr Boden ist weiter `boden`/`bodenKacheln` oben in den Daten, deshalb öffnen alte Karten unverändert als
//     eine Ebene „Erdgeschoss“. Weitere Ebenen tragen ihren Grundboden (`''` = durchsichtig) und ihre Kacheln selbst.
//   – Stempel, Mauern, Lichter, Figuren, Zauberflächen und Dächer haben `stock` (fehlt = Grundebene).
//   – `erkundet`: Felder der Grundebene als „q,r“, die anderer Ebenen als „<stock>|q,r“.
//   – `treppen`: Verbindungen {id, art, a: {stock, x, y}, b: {stock, x, y}} zwischen zwei Feldern verschiedener Ebenen.
//   – `daecher`: {id, stock?, felder: [„q,r“], art} – verdecken das Innere, bis eine eigene Figur darunter steht.
//
// `aufStock(d, s)` liefert die Daten so, als gäbe es nur Ebene s (alle Werkzeuge, Sicht und Sperren arbeiten damit
// unverändert); `vonStock(ganz, ansicht, s)` schreibt eine geänderte Ansicht zurück. Die Ansicht trägt `stockAnsicht`.
import { hexAusSchluessel, hexSchluessel, nachbarn, pixelZuHex } from './hex.ts';
import type { HexLayout, Punkt } from './hex.ts';

export interface GkStock {
  id: string;
  name: string;
  /** Höhe des Bodens dieser Ebene in ft (Keller −10, Erdgeschoss 0, 1. OG +10 …) */
  hoehe: number;
  /** Grundboden (Farbe wie `boden`); '' = durchsichtig. Nur für weitere Ebenen, die erste nutzt `boden` */
  boden?: string;
  /** Gemalte Bodenfelder (wie `bodenKacheln`), nur für weitere Ebenen */
  kacheln?: Record<string, string>;
}

export type TreppenArt = 'treppe' | 'leiter' | 'falltuer';
export const TREPPEN_ARTEN: { id: TreppenArt; name: string }[] = [
  { id: 'treppe', name: 'Treppe' },
  { id: 'leiter', name: 'Leiter' },
  { id: 'falltuer', name: 'Falltür' },
];
export interface TreppenEnde {
  stock: string;
  /** Feldmitte in Bildpunkten */
  x: number;
  y: number;
}
export interface GkTreppe {
  id: string;
  art: TreppenArt;
  a: TreppenEnde;
  b: TreppenEnde;
  name?: string;
  nurDm?: boolean;
}

export type DachArt = 'ziegel' | 'schiefer' | 'stroh' | 'holz';
export const DACH_ARTEN: { id: DachArt; name: string; farbe: string; fuge: string }[] = [
  { id: 'ziegel', name: 'Ziegel', farbe: '#a4523a', fuge: '#6e3021' },
  { id: 'schiefer', name: 'Schiefer', farbe: '#56606b', fuge: '#343b43' },
  { id: 'stroh', name: 'Stroh', farbe: '#c8a35a', fuge: '#8c6c2f' },
  { id: 'holz', name: 'Schindeln', farbe: '#7d5a3a', fuge: '#4c3420' },
];
export interface GkDach {
  id: string;
  stock?: string;
  felder: string[];
  art: DachArt;
  name?: string;
  nurDm?: boolean;
}

/** Wer die darunterliegende Ebene blass durchscheinen sieht */
export type Durchscheinen = 'aus' | 'dm' | 'alle';

export const ERDGESCHOSS: GkStock = { id: 'eg', name: 'Erdgeschoss', hoehe: 0 };
export const MAX_STOCKWERKE = 20;
export const MAX_TREPPEN = 500;
export const MAX_DAECHER = 300;
export const MAX_DACHFELDER = 5000;
export const HOEHE_MAX = 10000;
/** Listen, deren Einträge zu genau einer Ebene gehören */
export const STOCK_LISTEN = ['stempel', 'mauern', 'lichter', 'geraeusche', 'figuren', 'flaechen', 'daecher'] as const;

const ID = /^[\w-]{1,40}$/;
const FELD = /^-?\d{1,4},-?\d{1,4}$/;
const istObjekt = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const zahl = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const text = (v: unknown, n = 60): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : undefined);
const r1 = (v: number) => Math.round(v * 10) / 10;

/** Ebenenliste bereinigen: gültige, eindeutige IDs, Höhe ±10 000 ft; leer = eine Ebene „Erdgeschoss“ */
export function stockwerkeDaten(roh: unknown, kachelnBereinigen: (k: unknown) => Record<string, string> = (k) => (istObjekt(k) ? (k as Record<string, string>) : {})): GkStock[] {
  const aus: GkStock[] = [];
  const ids = new Set<string>();
  for (const s of Array.isArray(roh) ? roh : []) {
    if (aus.length >= MAX_STOCKWERKE) break;
    if (!istObjekt(s) || typeof s.id !== 'string' || !ID.test(s.id) || ids.has(s.id)) continue;
    ids.add(s.id);
    const erste = aus.length === 0;
    const h = zahl(s.hoehe);
    aus.push({
      id: s.id,
      name: text(s.name, 40) ?? (erste ? ERDGESCHOSS.name : `Ebene ${aus.length + 1}`),
      hoehe: h === null ? 0 : Math.round(Math.min(HOEHE_MAX, Math.max(-HOEHE_MAX, h))),
      ...(!erste && typeof s.boden === 'string' ? { boden: s.boden.slice(0, 40) } : {}),
      ...(!erste && istObjekt(s.kacheln) ? { kacheln: kachelnBereinigen(s.kacheln) } : {}),
    });
  }
  return aus.length ? aus : [{ ...ERDGESCHOSS }];
}

/** Ebenen einer Karte (Rohdaten oder bereinigt) */
export const stockListe = (d: unknown): GkStock[] => stockwerkeDaten(istObjekt(d) ? d.stockwerke : undefined);

/** Ebene eines Eintrags: `stock`, wenn es die Ebene gibt, sonst die erste */
export function stockVon(x: unknown, liste: GkStock[]): string {
  const s = istObjekt(x) ? x.stock : undefined;
  return typeof s === 'string' && liste.some((e) => e.id === s) ? s : liste[0].id;
}

export const stockHoehe = (liste: GkStock[], id: string | undefined): number => liste.find((e) => e.id === id)?.hoehe ?? 0;

/** Ebenen von unten nach oben (nach Höhe, bei Gleichstand in Listenfolge) */
export function stockFolge(liste: GkStock[]): GkStock[] {
  return liste.map((s, i) => ({ s, i })).sort((a, b) => a.s.hoehe - b.s.hoehe || a.i - b.i).map((x) => x.s);
}

/** Die nächsttiefere Ebene (für das blasse Durchscheinen), sonst null */
export function stockDarunter(liste: GkStock[], id: string): GkStock | null {
  const f = stockFolge(liste);
  const i = f.findIndex((s) => s.id === id);
  return i > 0 ? f[i - 1] : null;
}

function ende(roh: unknown, ids: Set<string>): TreppenEnde | null {
  if (!istObjekt(roh) || typeof roh.stock !== 'string' || !ids.has(roh.stock)) return null;
  const x = zahl(roh.x);
  const y = zahl(roh.y);
  if (x === null || y === null) return null;
  return { stock: roh.stock, x: r1(Math.min(1e5, Math.max(-1e5, x))), y: r1(Math.min(1e5, Math.max(-1e5, y))) };
}

/** Treppen bereinigen: beide Enden auf vorhandenen, verschiedenen Ebenen */
export function treppenDaten(roh: unknown, liste: GkStock[]): GkTreppe[] {
  const ids = new Set(liste.map((s) => s.id));
  const aus: GkTreppe[] = [];
  const gesehen = new Set<string>();
  for (const t of Array.isArray(roh) ? roh : []) {
    if (aus.length >= MAX_TREPPEN) break;
    if (!istObjekt(t) || typeof t.id !== 'string' || !ID.test(t.id) || gesehen.has(t.id)) continue;
    const a = ende(t.a, ids);
    const b = ende(t.b, ids);
    if (!a || !b || a.stock === b.stock) continue;
    gesehen.add(t.id);
    aus.push({
      id: t.id,
      art: TREPPEN_ARTEN.some((x) => x.id === t.art) ? (t.art as TreppenArt) : 'treppe',
      a,
      b,
      ...(text(t.name, 40) ? { name: text(t.name, 40) } : {}),
      ...(t.nurDm === true ? { nurDm: true } : {}),
    });
  }
  return aus;
}

/** Dächer bereinigen: Felder „q,r“, eindeutig, höchstens 5000 je Dach */
export function daecherDaten(roh: unknown): GkDach[] {
  const aus: GkDach[] = [];
  const gesehen = new Set<string>();
  for (const d of Array.isArray(roh) ? roh : []) {
    if (aus.length >= MAX_DAECHER) break;
    if (!istObjekt(d) || typeof d.id !== 'string' || !ID.test(d.id) || gesehen.has(d.id)) continue;
    const felder = [...new Set((Array.isArray(d.felder) ? d.felder : []).filter((k): k is string => typeof k === 'string' && FELD.test(k)))].slice(0, MAX_DACHFELDER);
    if (!felder.length) continue;
    gesehen.add(d.id);
    aus.push({
      id: d.id,
      ...(typeof d.stock === 'string' && ID.test(d.stock) ? { stock: d.stock } : {}),
      felder,
      art: DACH_ARTEN.some((x) => x.id === d.art) ? (d.art as DachArt) : 'ziegel',
      ...(text(d.name, 40) ? { name: text(d.name, 40) } : {}),
      ...(d.nurDm === true ? { nurDm: true } : {}),
    });
  }
  return aus;
}

export const durchscheinenDaten = (v: unknown): Durchscheinen => (v === 'aus' || v === 'alle' ? v : 'dm');

// ---------- Erkundete Felder je Ebene ----------

export const ERKUNDET = /^(?:[\w-]{1,40}\|)?-?\d{1,4},-?\d{1,4}$/;
export const erkundetSchluessel = (stock: string, erste: string, feld: string) => (stock === erste ? feld : `${stock}|${feld}`);
/** Ebene und Feld eines erkundet-Eintrags */
export function erkundetTeilen(k: string, erste: string): { stock: string; feld: string } {
  const i = k.indexOf('|');
  return i < 0 ? { stock: erste, feld: k } : { stock: k.slice(0, i), feld: k.slice(i + 1) };
}

// ---------- Ansicht einer Ebene ----------

type Roh = Record<string, unknown>;
const ansichten = new WeakMap<object, Map<string, Roh>>();

/**
 * Daten so, als gäbe es nur Ebene `s` (fehlt/unbekannt = erste): Einträge der Listen in STOCK_LISTEN nur von dort,
 * Boden und erkundete Felder dieser Ebene. Alles andere (Marken, Kampf, Treppen, Ebenenliste …) bleibt.
 * Gleiche Eingabe ⇒ dasselbe Ergebnisobjekt (für React und `vonStock`).
 */
export function aufStock<T extends object>(d: T, s?: string): T {
  const o = d as unknown as Roh;
  // Schon eine Ansicht: enthält nur noch ihre Ebene
  if (typeof o.stockAnsicht === 'string') return d;
  const liste = stockListe(o);
  const erste = liste[0].id;
  const id = s && liste.some((x) => x.id === s) ? s : erste;
  let je = ansichten.get(o);
  const gemerkt = je?.get(id);
  if (gemerkt) return gemerkt as unknown as T;
  const v: Roh = { ...o, stockAnsicht: id };
  for (const k of STOCK_LISTEN) if (Array.isArray(o[k])) v[k] = (o[k] as unknown[]).filter((x) => stockVon(x, liste) === id);
  if (id !== erste) {
    const st = liste.find((x) => x.id === id)!;
    v.boden = st.boden ?? '';
    v.bodenKacheln = st.kacheln ?? {};
  }
  if (Array.isArray(o.erkundet)) {
    v.erkundet = (o.erkundet as unknown[]).flatMap((k) => {
      if (typeof k !== 'string') return [];
      const t = erkundetTeilen(k, erste);
      return t.stock === id ? [t.feld] : [];
    });
  }
  if (!je) ansichten.set(o, (je = new Map()));
  je.set(id, v);
  return v as unknown as T;
}

/**
 * Geänderte Ansicht einer Ebene in die ganzen Daten zurückschreiben. Neue Einträge bekommen die Ebene; wer
 * ausdrücklich eine andere (vorhandene) Ebene setzt, wechselt dorthin (Treppe). Unveränderte Listen bleiben dieselben.
 */
export function vonStock<T extends object>(ganz: T, ansicht: T, s?: string): T {
  const g = ganz as unknown as Roh;
  const v = ansicht as unknown as Roh;
  const alt = aufStock(g, s) as Roh;
  if (v === alt) return ganz;
  const liste = stockListe(g);
  const erste = liste[0].id;
  const id = alt.stockAnsicht as string;
  const neueListe = stockListe(v);
  const ids = new Set(neueListe.map((x) => x.id));
  const n: Roh = { ...g, ...v };
  delete n.stockAnsicht;
  const stempeln = (x: unknown): unknown => {
    if (!istObjekt(x)) return x;
    const st = x.stock;
    // Ausdrücklich auf eine andere vorhandene Ebene gesetzt: dorthin (Grundebene ohne `stock`)
    const ziel = typeof st === 'string' && st !== id && ids.has(st) ? st : id;
    if (ziel === neueListe[0].id) {
      if (!('stock' in x)) return x;
      const { stock: _s, ...rest } = x;
      return rest;
    }
    return st === ziel ? x : { ...x, stock: ziel };
  };
  for (const k of STOCK_LISTEN) {
    if (v[k] === alt[k]) n[k] = g[k];
    else if (Array.isArray(v[k])) {
      const andere = (Array.isArray(g[k]) ? (g[k] as unknown[]) : []).filter((x) => stockVon(x, liste) !== id);
      n[k] = [...andere, ...(v[k] as unknown[]).map(stempeln)];
    }
  }
  if (id !== erste) {
    n.boden = g.boden;
    n.bodenKacheln = g.bodenKacheln;
    if (v.boden !== alt.boden || v.bodenKacheln !== alt.bodenKacheln) {
      n.stockwerke = (Array.isArray(n.stockwerke) ? (n.stockwerke as GkStock[]) : liste).map((x) =>
        x.id === id ? { ...x, boden: typeof v.boden === 'string' ? v.boden : '', kacheln: istObjekt(v.bodenKacheln) ? (v.bodenKacheln as Record<string, string>) : {} } : x,
      );
    }
  }
  if (v.erkundet !== alt.erkundet || v.erkundetStand !== alt.erkundetStand) {
    // „Zurücksetzen“ (neuer Stand) leert alle Ebenen, sonst nur die eigenen Felder ersetzen
    const andere = v.erkundetStand !== alt.erkundetStand ? [] : (Array.isArray(g.erkundet) ? (g.erkundet as string[]) : []).filter((k) => erkundetTeilen(k, erste).stock !== id);
    n.erkundet = [...andere, ...(Array.isArray(v.erkundet) ? (v.erkundet as string[]) : []).map((k) => erkundetSchluessel(id, erste, k))];
  }
  return n as unknown as T;
}

/** Eintrag einer Liste auf Ebene `s` legen (erste Ebene: ohne `stock`) */
export function aufEbene<X extends object>(x: X, s: string, liste: GkStock[]): X {
  if (s === liste[0].id) {
    if (!('stock' in x)) return x;
    const { stock: _s, ...rest } = x as X & { stock?: string };
    return rest as X;
  }
  return { ...x, stock: s };
}

/** Ebene entfernen: alles darauf, Treppen dorthin, Dächer und erkundete Felder fallen weg (die erste bleibt) */
export function stockEntfernen<T extends object>(d: T, s: string): T {
  const o = d as unknown as Roh;
  const liste = stockListe(o);
  if (liste.length < 2 || !liste.some((x) => x.id === s)) return d;
  const n: Roh = { ...o };
  for (const k of STOCK_LISTEN) if (Array.isArray(o[k])) n[k] = (o[k] as unknown[]).filter((x) => stockVon(x, liste) !== s);
  let rest = liste.filter((x) => x.id !== s);
  if (liste[0].id === s) {
    // Die neue erste Ebene übernimmt ihren Boden nach oben (dort liegt der Boden der Grundebene)
    const neu = rest[0];
    n.boden = neu.boden || o.boden;
    n.bodenKacheln = neu.kacheln ?? {};
    rest = [{ id: neu.id, name: neu.name, hoehe: neu.hoehe }, ...rest.slice(1)];
    for (const k of STOCK_LISTEN) if (Array.isArray(n[k])) n[k] = (n[k] as Roh[]).map((x) => (istObjekt(x) && x.stock === neu.id ? aufEbene(x, neu.id, rest) : x));
  }
  n.stockwerke = rest;
  n.treppen = (Array.isArray(o.treppen) ? (o.treppen as GkTreppe[]) : []).filter((t) => t?.a?.stock !== s && t?.b?.stock !== s);
  const erste = liste[0].id;
  n.erkundet = (Array.isArray(o.erkundet) ? (o.erkundet as string[]) : []).flatMap((k) => {
    const t = erkundetTeilen(k, erste);
    if (t.stock === s) return [];
    return [erkundetSchluessel(t.stock, rest[0].id, t.feld)];
  });
  return n as unknown as T;
}

// ---------- Treppen ----------

const feldVon = (p: Punkt, l: HexLayout) => hexSchluessel(pixelZuHex(p, l));

/** Treppen-Enden auf Ebene `s` im Feld von `p`: wohin sie führen */
export function treppenBei(treppen: GkTreppe[], s: string, p: Punkt, l: HexLayout): { treppe: GkTreppe; von: TreppenEnde; nach: TreppenEnde }[] {
  const k = feldVon(p, l);
  const aus: { treppe: GkTreppe; von: TreppenEnde; nach: TreppenEnde }[] = [];
  for (const t of treppen) {
    if (t.a.stock === s && feldVon(t.a, l) === k) aus.push({ treppe: t, von: t.a, nach: t.b });
    if (t.b.stock === s && feldVon(t.b, l) === k) aus.push({ treppe: t, von: t.b, nach: t.a });
  }
  return aus;
}

/**
 * Darf eine Figur von ihrem Feld (Ebene `von`) über eine Treppe auf das Feld `nach` der Ebene `ziel`?
 * Nur wenn eine Treppe genau diese beiden Felder verbindet (Spieler: ohne „nur DM“-Treppen).
 */
export function treppenZugErlaubt(
  treppen: GkTreppe[],
  von: { stock: string; x: number; y: number },
  nach: { stock: string; x: number; y: number },
  l: HexLayout,
): boolean {
  if (von.stock === nach.stock) return false;
  const k = feldVon(nach, l);
  return treppenBei(treppen, von.stock, von, l).some((t) => t.nach.stock === nach.stock && feldVon(t.nach, l) === k);
}

// ---------- Dächer ----------

/** Steht eine der Figuren (auf der Ebene des Dachs) unter dem Dach? */
export function dachOffen(dach: GkDach, figuren: Punkt[], l: HexLayout): boolean {
  if (!figuren.length) return false;
  const felder = new Set(dach.felder);
  return figuren.some((f) => felder.has(feldVon(f, l)));
}

/**
 * Ist das Dach von außen zu sehen? Ja, wenn eines seiner Felder oder ein Nachbarfeld gesehen bzw. erkundet ist –
 * Mauern unter dem Dachrand sperren sonst die Sicht auf das Dach selbst. Das Innere bleibt verdeckt.
 */
export function dachGesehen(dach: GkDach, gesehen: Set<string>): boolean {
  for (const k of dach.felder) {
    if (gesehen.has(k)) return true;
    for (const n of nachbarn(hexAusSchluessel(k))) if (gesehen.has(hexSchluessel(n))) return true;
  }
  return false;
}

/** Felder unter geschlossenen Dächern (für Spieler: was darunter liegt, bleibt verborgen) */
export function verdeckteFelder(daecher: GkDach[], offen: (d: GkDach) => boolean): Set<string> {
  const s = new Set<string>();
  for (const d of daecher) if (!offen(d)) for (const k of d.felder) s.add(k);
  return s;
}
