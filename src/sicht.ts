// Sicht der Spielfiguren (N10) auf der Gefechtskarte: welche Hexfelder eine Figur gerade sieht.
// Ein Feld ist sichtbar, wenn ein Strahl vom Auge zum Feld keine Wand und keine geschlossene Tür kreuzt
// UND das Feld beleuchtet ist (Grundhelligkeit oder Lichtquelle, deren Strahl es ebenfalls erreicht)
// ODER in Reichweite der Dunkelsicht liegt. Kurz: Strahlen gegen Wände ∩ (Licht ∪ Dunkelsicht).
// Entfernungen in ft nach Feldern (1 Feld = 5 ft), Lichtwerte nach 5e (hell/dämmrig).
// Reines TypeScript mit löschbarer Typ-Syntax: `npm run pruefen:sicht` lädt die Datei direkt in Node.
import { abstandFt, ecken, hexSchluessel, hexZuPixel, pixelZuHex, rasterFelder } from './hex.ts';
import type { Hex, HexLayout, Punkt } from './hex.ts';

export type Grundlicht = 'hell' | 'daemmrig' | 'dunkel';
/** 0 = dunkel, 1 = dämmrig, 2 = hell */
export type Helligkeit = 0 | 1 | 2;

export const GRUNDLICHT: { id: Grundlicht; name: string }[] = [
  { id: 'hell', name: 'Hell (Tageslicht)' },
  { id: 'daemmrig', name: 'Dämmrig' },
  { id: 'dunkel', name: 'Dunkel' },
];

export interface LichtArt {
  id: string;
  name: string;
  symbol: string;
  /** Radius helles Licht in ft */
  hell: number;
  /** Radius dämmriges Licht in ft (gemessen ab der Quelle, schließt den hellen Bereich ein) */
  daemmrig: number;
}

/** Lichtquellen nach 5e */
export const LICHT_ARTEN: LichtArt[] = [
  { id: 'kerze', name: 'Kerze', symbol: '🕯️', hell: 5, daemmrig: 10 },
  { id: 'fackel', name: 'Fackel', symbol: '🔥', hell: 20, daemmrig: 40 },
  { id: 'laterne', name: 'Laterne', symbol: '🏮', hell: 30, daemmrig: 60 },
  { id: 'licht', name: 'Zauber „Licht“', symbol: '✨', hell: 20, daemmrig: 40 },
];
export const lichtArt = (id: string | undefined): LichtArt | undefined => LICHT_ARTEN.find((l) => l.id === id);

/** Übliche Dunkelsicht-Reichweiten in ft */
export const DUNKELSICHT_STUFEN = [0, 60, 120];

export interface Strecke {
  a: Punkt;
  b: Punkt;
}

/** Lichtquelle auf der Karte (Bildpunkte, Radien in ft) */
export interface Lichtquelle {
  x: number;
  y: number;
  hell: number;
  daemmrig: number;
}

/** Wer schaut: Position in Bildpunkten, Dunkelsicht in ft (0 = keine) */
export interface Auge {
  x: number;
  y: number;
  dunkelsicht: number;
}

export interface SichtKarte {
  breite: number;
  hoehe: number;
  layout: HexLayout;
  grundlicht: Grundlicht;
  waende: Strecke[];
  lichter: Lichtquelle[];
}

// ---------- Wände aus Stempeln ----------

export interface WandStempel {
  art: string;
  x: number;
  y: number;
  drehung: number;
  skala: number;
  offen?: boolean;
}

/** Was die Sicht über eine Stempelart wissen muss (passt zu `stempelArt()` aus stempel.ts) */
export interface BlockerInfo {
  blockiert?: 'wand' | 'tuer';
  /** Grundlänge in Feldern */
  b: number;
}

/** Wände und geschlossene Türen als Strecken: mittig um (x, y), Länge = Grundbreite × Skala, Winkel = Drehung. */
export function waendeAusStempeln(stempel: WandStempel[], info: (art: string) => BlockerInfo | undefined, feldPx: number): Strecke[] {
  const aus: Strecke[] = [];
  for (const s of stempel) {
    const k = info(s.art);
    if (!k?.blockiert || (k.blockiert === 'tuer' && s.offen)) continue;
    const halb = (k.b * feldPx * s.skala) / 2;
    const w = (s.drehung * Math.PI) / 180;
    const dx = Math.cos(w) * halb;
    const dy = Math.sin(w) * halb;
    aus.push({ a: { x: s.x - dx, y: s.y - dy }, b: { x: s.x + dx, y: s.y + dy } });
  }
  return aus;
}

// ---------- Strahlen ----------

const kreuz = (ax: number, ay: number, bx: number, by: number) => ax * by - ay * bx;

/** Kreuzt der Strahl p → q die Strecke w? (Berühren am Startpunkt zählt nicht, die Wand-Enden schon) */
export function schneidet(p: Punkt, q: Punkt, w: Strecke): boolean {
  const rx = q.x - p.x;
  const ry = q.y - p.y;
  const sx = w.b.x - w.a.x;
  const sy = w.b.y - w.a.y;
  const n = kreuz(rx, ry, sx, sy);
  if (Math.abs(n) < 1e-9) return false; // parallel: streift höchstens
  const ax = w.a.x - p.x;
  const ay = w.a.y - p.y;
  const t = kreuz(ax, ay, sx, sy) / n;
  const u = kreuz(ax, ay, rx, ry) / n;
  return t > 1e-9 && t < 1 - 1e-9 && u >= -1e-9 && u <= 1 + 1e-9;
}

/**
 * Räumliches Raster über den Wänden (P22): Ein Strahl prüft nur die Wände in den Rasterzellen, durch die er läuft
 * (Zellen nach Amanatides/Woo abgelaufen). So bleiben auch ~500 frei gezeichnete Segmente flüssig.
 */
const RAND = 0.01; // Spielraum für Rundung an Zellgrenzen
export class WandIndex {
  readonly waende: Strecke[];
  private zelle: number;
  private zellen = new Map<number, number[]>();
  private marke: Uint32Array;
  private runde = 0;
  constructor(waende: Strecke[], zelle = 64) {
    this.waende = waende;
    this.zelle = zelle;
    this.marke = new Uint32Array(waende.length);
    if (waende.length <= 12) return; // wenige Wände: einfach alle prüfen
    waende.forEach((w, i) => {
      // Je Spalte nur die Zellen, durch die die Wand läuft: Die ganze Hülle einer langen Schrägen wären Millionen (P28)
      const [l, r] = w.a.x <= w.b.x ? [w.a, w.b] : [w.b, w.a];
      const steigung = r.x > l.x ? (r.y - l.y) / (r.x - l.x) : 0;
      const x0 = Math.floor(l.x / zelle);
      const x1 = Math.floor(r.x / zelle);
      for (let x = x0; x <= x1; x++) {
        const ya = x === x0 ? l.y : l.y + (x * zelle - l.x) * steigung;
        const yb = x === x1 ? r.y : l.y + ((x + 1) * zelle - l.x) * steigung;
        const y0 = Math.floor((Math.min(ya, yb) - RAND) / zelle);
        const y1 = Math.floor((Math.max(ya, yb) + RAND) / zelle);
        for (let y = y0; y <= y1; y++) {
          const s = WandIndex.schluessel(x, y);
          const l = this.zellen.get(s);
          if (l) l.push(i);
          else this.zellen.set(s, [i]);
        }
      }
    });
  }
  private static schluessel = (x: number, y: number) => (x + 32768) * 65536 + (y + 32768);
  /** Kreuzt die Strecke p → q keine der Wände? */
  frei(p: Punkt, q: Punkt): boolean {
    if (this.waende.length <= 12) return !this.waende.some((w) => schneidet(p, q, w));
    if (++this.runde >= 0xffffffff) {
      this.marke.fill(0);
      this.runde = 1;
    }
    const z = this.zelle;
    let x = Math.floor(p.x / z);
    let y = Math.floor(p.y / z);
    const xe = Math.floor(q.x / z);
    const ye = Math.floor(q.y / z);
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const sx = dx > 0 ? 1 : -1;
    const sy = dy > 0 ? 1 : -1;
    const tdx = dx !== 0 ? Math.abs(z / dx) : Infinity;
    const tdy = dy !== 0 ? Math.abs(z / dy) : Infinity;
    let tx = dx !== 0 ? ((dx > 0 ? (x + 1) * z - p.x : p.x - x * z) / Math.abs(dx)) : Infinity;
    let ty = dy !== 0 ? ((dy > 0 ? (y + 1) * z - p.y : p.y - y * z) / Math.abs(dy)) : Infinity;
    for (let n = 0; n < 100000; n++) {
      // Nachbarzellen mitprüfen, wenn der Strahl genau auf einer Zellgrenze läuft, deckt die Zellenliste über die Hülle ab
      const l = this.zellen.get(WandIndex.schluessel(x, y));
      if (l)
        for (const i of l) {
          if (this.marke[i] === this.runde) continue;
          this.marke[i] = this.runde;
          if (schneidet(p, q, this.waende[i])) return false;
        }
      if (x === xe && y === ye) break;
      if (tx < ty) {
        tx += tdx;
        x += sx;
      } else {
        ty += tdy;
        y += sy;
      }
      if (Math.min(tx, ty) > 1 + 1e-9 && !(x === xe && y === ye)) {
        // über das Ziel hinaus (Rundung): Zielzelle noch prüfen
        x = xe;
        y = ye;
      }
    }
    return true;
  }
}

const INDEX_CACHE = new WeakMap<Strecke[], WandIndex>();
/** Index zu einer Wandliste (je Liste nur einmal gebaut) */
export function wandIndex(waende: Strecke[] | WandIndex): WandIndex {
  if (waende instanceof WandIndex) return waende;
  let i = INDEX_CACHE.get(waende);
  if (!i) INDEX_CACHE.set(waende, (i = new WandIndex(waende)));
  return i;
}

export const freieSicht = (p: Punkt, q: Punkt, waende: Strecke[] | WandIndex) => wandIndex(waende).frei(p, q);

/** Sichtlinie zu einem Feld: Mitte frei – oder wenigstens ein Punkt auf halbem Weg zu einer Ecke (um Ecken lugen, durch Türspalte) */
export function feldFrei(p: Punkt, h: Hex, l: HexLayout, waende: Strecke[] | WandIndex): boolean {
  const idx = wandIndex(waende);
  const m = hexZuPixel(h, l);
  if (idx.frei(p, m)) return true;
  return ecken(h, l).some((e) => idx.frei(p, { x: (m.x + e.x) / 2, y: (m.y + e.y) / 2 }));
}
const feldSichtbar = (p: Punkt, h: Hex, k: SichtKarte) => feldFrei(p, h, k.layout, k.waende);

// ---------- Licht ----------

const GRUND: Record<Grundlicht, Helligkeit> = { hell: 2, daemmrig: 1, dunkel: 0 };

/** Helligkeit je Feld (nur Felder heller als dunkel stehen in der Tabelle). Licht dringt nicht durch Wände. */
export function beleuchtung(k: SichtKarte): Map<string, Helligkeit> {
  const aus = new Map<string, Helligkeit>();
  const grund = GRUND[k.grundlicht] ?? 0;
  const idx = wandIndex(k.waende);
  const quellen = k.lichter
    .filter((l) => l.hell > 0 || l.daemmrig > 0)
    .map((l) => ({ p: { x: l.x, y: l.y }, feld: pixelZuHex(l, k.layout), hell: l.hell, weit: Math.max(l.hell, l.daemmrig) }));
  for (const h of rasterFelder(k.breite, k.hoehe)) {
    let wert: Helligkeit = grund;
    if (wert < 2 && quellen.length) {
      const m = hexZuPixel(h, k.layout);
      for (const q of quellen) {
        const d = abstandFt(q.feld, h);
        const stufe: Helligkeit = d <= q.hell ? 2 : d <= q.weit ? 1 : 0;
        if (stufe <= wert || !freieSicht(q.p, m, idx)) continue;
        wert = stufe;
        if (wert === 2) break;
      }
    }
    if (wert) aus.set(hexSchluessel(h), wert);
  }
  return aus;
}

// ---------- Sicht ----------

/**
 * Felder, die mindestens ein Auge sieht, mit der Helligkeit, in der es sie wahrnimmt
 * (2 = hell; 1 = dämmrig oder nur per Dunkelsicht). Dunkelsicht: Dunkelheit wie dämmrig, Dämmerlicht wie hell (5e).
 */
export function sichtFelder(k: SichtKarte, augen: Auge[], licht: Map<string, Helligkeit> = beleuchtung(k)): Map<string, Helligkeit> {
  const aus = new Map<string, Helligkeit>();
  const felder = rasterFelder(k.breite, k.hoehe);
  for (const auge of augen) {
    const p = { x: auge.x, y: auge.y };
    const von = pixelZuHex(p, k.layout);
    for (const h of felder) {
      const s = hexSchluessel(h);
      const l = licht.get(s) ?? 0;
      const dv = auge.dunkelsicht > 0 && abstandFt(von, h) <= auge.dunkelsicht;
      if (!l && !dv) continue;
      const wert: Helligkeit = l === 2 || (l === 1 && dv) ? 2 : 1;
      if ((aus.get(s) ?? 0) >= wert) continue;
      if (feldSichtbar(p, h, k)) aus.set(s, wert);
    }
  }
  return aus;
}

/** Schlüssel des Feldes, in dem ein Punkt liegt */
export const feldVon = (p: Punkt, l: HexLayout) => hexSchluessel(pixelZuHex(p, l));

/** Erkundete Felder um die aktuell sichtbaren ergänzen; null, wenn nichts Neues dazukommt */
export function erkundetErgaenzen(alt: readonly string[], neu: Iterable<string>): string[] | null {
  const bekannt = new Set(alt);
  const dazu: string[] = [];
  for (const s of neu) {
    if (bekannt.has(s)) continue;
    bekannt.add(s);
    dazu.push(s);
  }
  return dazu.length ? [...alt, ...dazu] : null;
}

// ---------- Werte aus dem 5e-Charakterbogen ----------

const VOLK_DUNKELSICHT: [RegExp, number][] = [
  [/drow|dunkelelf|duergar|tiefengnom|svirfneblin/i, 120],
  [/zwerg|elf|gnom|ork|tiefling|goblin|kobold|aasimar|tabaxi|yuan|grottenschrat|bugbear|genasi|dwarf|elf|gnome|orc/i, 60],
];
const LICHT_WORTE: [RegExp, string][] = [
  [/kerze/i, 'kerze'],
  [/fackel/i, 'fackel'],
  [/laterne/i, 'laterne'],
  [/zauber|licht-?zauber|„?licht“?/i, 'licht'],
];

/**
 * Dunkelsicht und getragenes Licht aus einem 5e-Bogen (Rohdaten).
 * Dunkelsicht: „Dunkelsicht 60 ft“ (oder „18 m“) in Merkmalen, Übungen/Sprachen oder Notizen, sonst nach Volk.
 * Licht: eine Zeile „Licht: Fackel“ (Kerze, Laterne, Zauber) oder ein Ausrüstungsgegenstand wie „Fackel (brennt)“.
 */
export function bogenSicht(roh: unknown): { dunkelsicht: number; licht?: string } {
  const b = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>;
  const t = (v: unknown) => (typeof v === 'string' ? v : '');
  const text = [t(b.merkmale), t(b.uebungenSprachen), t(b.notizen)].join('\n');
  let dunkelsicht = 0;
  const m = /dunkelsicht\D{0,12}?(\d+(?:[.,]\d+)?)\s*(ft|fuß|fuss|m\b|meter)?/i.exec(text);
  if (m) {
    const n = Number(m[1].replace(',', '.'));
    dunkelsicht = m[2] && /^m/i.test(m[2]) ? Math.round(n / 1.5) * 5 : Math.round(n);
  } else {
    dunkelsicht = VOLK_DUNKELSICHT.find(([r]) => r.test(t(b.volk)))?.[1] ?? 0;
  }
  let licht: string | undefined;
  const zeile = /licht\s*:\s*([^\n]+)/i.exec(text)?.[1];
  if (zeile) licht = LICHT_WORTE.find(([r]) => r.test(zeile))?.[1];
  if (!licht && Array.isArray(b.ausruestung)) {
    for (const g of b.ausruestung as { name?: unknown }[]) {
      const name = t(g?.name);
      if (!/\((an|brennt|brennend|entzündet|leuchtet)\)/i.test(name)) continue;
      licht = LICHT_WORTE.slice(0, 3).find(([r]) => r.test(name))?.[1];
      if (licht) break;
    }
  }
  return { dunkelsicht, ...(licht ? { licht } : {}) };
}
