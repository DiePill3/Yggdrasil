// Handgezeichneter Stil des Kartenmalers (N12): geglättete Geländeformen, Küstenlinien, Muster und Pergament.
// Das Raster bleibt das Speicherformat; hier entsteht nur die Darstellung – als SVG-Pfade (Vorschau, Export)
// und auf einer Leinwand in Bildschirmauflösung (Editor, PNG).
import { GELAENDE, MEER, ZELLE, glatterPfad, hash } from './kartenmaler';
import type { Gelaende } from './kartenmaler';
import { ZEICHEN_SCHATTEN, kartenZusatz, texturMuster, wellen } from './kartenrelief';
import type { KartenZusatz } from './kartenrelief';
import type { GrafikStufe } from './grafik';

// ---------- Farben ----------

export const PAPIER = '#f1e4c3';
export const TINTE = '#4a3220';

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
const hex = (c: number[]) => '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
export const mischen = (a: string, b: string, t: number) => {
  const x = rgb(a);
  const y = rgb(b);
  return hex(x.map((v, i) => v + (y[i] - v) * t));
};

/** Gedämpfte Flächenfarbe je Geländeart (wie mit Wasserfarbe auf Pergament) */
export const STIL_FARBE = GELAENDE.map((g, i) => (i === MEER ? '#a3bfc2' : mischen(g.farbe, PAPIER, 0.4)));
/** Seichtes Wasser: Bänder entlang der Küste, von außen nach innen */
const BAENDER = ['#adc7c7', '#b8cfcb', '#c5d8d0'];
/** Tinte der Muster je Geländeart: dunkler Ton der Farbe, ins Braune gezogen */
const MUSTER_TINTE = GELAENDE.map((g) => mischen(mischen(g.farbe, '#000000', 0.55), TINTE, 0.45));
const MUSTER_LICHT = GELAENDE.map((g) => mischen(g.farbe, PAPIER, 0.55));
const MUSTER_SCHATTEN = GELAENDE.map((g) => mischen(g.farbe, '#000000', 0.12));

/** Reihenfolge der Flächen: tief liegende zuerst, Wälder und Gebirge decken ihre Ränder */
const FLAECHEN_REIHE = [1, 2, 3, 4, 9, 8, 5, 6, 7, 10].filter((i) => i < GELAENDE.length);

// ---------- Konturen ----------

/** Schwelle < 0,5: jede Fläche ragt 0,15 Zellen über ihre Zellen hinaus, damit Nachbarn lückenlos überlappen */
const SCHWELLE = 0.35;
const ZITTERN = 0.16;

/**
 * Umrisse aller Zellen, für die `drin(i)` gilt – Marching Squares über den Zellmitten, mit einem Ring „draußen“
 * um die Karte, damit jede Kontur geschlossen ist. Ergebnis: geschlossene Linienzüge in Zellen.
 */
export function konturen(drin: (i: number) => boolean, b: number, h: number): number[][] {
  const W = b + 2;
  const Hh = h + 2;
  // Gitterpunkt (i, j) = Zelle (i-1, j-1); Rand = draußen
  const g = new Uint8Array(W * Hh);
  for (let y = 0; y < h; y++) for (let x = 0; x < b; x++) if (drin(y * b + x)) g[(y + 1) * W + x + 1] = 1;
  const P = (i: number, j: number) => g[j * W + i];
  // Kanten: waagrecht (i,j)–(i+1,j) = 2·(j·W+i), senkrecht (i,j)–(i,j+1) = 2·(j·W+i)+1
  const n = W * Hh * 2;
  const a1 = new Int32Array(n).fill(-1);
  const a2 = new Int32Array(n).fill(-1);
  const seg: number[] = [];
  const add = (e1: number, e2: number) => {
    const s = seg.length / 2;
    seg.push(e1, e2);
    for (const e of [e1, e2]) {
      if (a1[e] < 0) a1[e] = s;
      else a2[e] = s;
    }
  };
  for (let j = 0; j < Hh - 1; j++)
    for (let i = 0; i < W - 1; i++) {
      const fall = P(i, j) * 8 + P(i + 1, j) * 4 + P(i + 1, j + 1) * 2 + P(i, j + 1);
      if (fall === 0 || fall === 15) continue;
      const T = 2 * (j * W + i);
      const B = 2 * ((j + 1) * W + i);
      const L = 2 * (j * W + i) + 1;
      const R = 2 * (j * W + i + 1) + 1;
      switch (fall) {
        case 1: add(L, B); break;
        case 2: add(B, R); break;
        case 3: add(L, R); break;
        case 4: add(T, R); break;
        case 5: add(T, R); add(L, B); break;
        case 6: add(T, B); break;
        case 7: add(T, L); break;
        case 8: add(T, L); break;
        case 9: add(T, B); break;
        case 10: add(T, L); add(B, R); break;
        case 11: add(T, R); break;
        case 12: add(L, R); break;
        case 13: add(R, B); break;
        case 14: add(L, B); break;
      }
    }
  // Punkt auf einer Kante: 0,65 vom inneren Gitterpunkt aus (Schwelle 0,35)
  const t = 1 - SCHWELLE;
  const punkt = (e: number): [number, number] => {
    const k = e >> 1;
    const i = k % W;
    const j = (k / W) | 0;
    const x0 = i - 0.5;
    const y0 = j - 0.5;
    let x: number;
    let y: number;
    if (e & 1) {
      x = x0;
      y = P(i, j) ? y0 + t : y0 + 1 - t;
    } else {
      y = y0;
      x = P(i, j) ? x0 + t : x0 + 1 - t;
    }
    // Leichtes Zittern wie von Hand – fest je Ort, damit es beim Neuzeichnen nicht springt
    const r1 = hash(Math.round(x * 20) + 7, Math.round(y * 20) - 3) - 0.5;
    const r2 = hash(Math.round(y * 20) - 11, Math.round(x * 20) + 5) - 0.5;
    return [x + r1 * ZITTERN, y + r2 * ZITTERN];
  };
  const benutzt = new Uint8Array(seg.length / 2);
  const zuege: number[][] = [];
  for (let s0 = 0; s0 < seg.length / 2; s0++) {
    if (benutzt[s0]) continue;
    const zug: number[] = [];
    let s = s0;
    let ein = seg[s * 2];
    while (s >= 0 && !benutzt[s]) {
      benutzt[s] = 1;
      const aus = seg[s * 2] === ein ? seg[s * 2 + 1] : seg[s * 2];
      zug.push(...punkt(aus));
      ein = aus;
      s = a1[aus] === s ? a2[aus] : a1[aus];
    }
    if (zug.length >= 6) zuege.push(glaetten(zug));
  }
  return zuege;
}

/** Zwei Durchgänge Mittelung mit den Nachbarn: nimmt den Treppen-Ecken die Kanten, ohne die Form zu verschieben */
function glaetten(z: number[]) {
  const n = z.length / 2;
  if (n < 5) return z;
  let a = z;
  for (let d = 0; d < 2; d++) {
    const b = new Array<number>(a.length);
    for (let i = 0; i < n; i++) {
      const v = ((i - 1 + n) % n) * 2;
      const w = ((i + 1) % n) * 2;
      b[i * 2] = a[v] * 0.25 + a[i * 2] * 0.5 + a[w] * 0.25;
      b[i * 2 + 1] = a[v + 1] * 0.25 + a[i * 2 + 1] * 0.5 + a[w + 1] * 0.25;
    }
    a = b;
  }
  return a;
}

/** Geschlossene Konturen als ein SVG-Pfad (Bildpunkte bei Zoom 1), gerundet auf eine Nachkommastelle */
const konturPfad = (zuege: number[][]) =>
  zuege
    .map((z) => glatterPfad(z, ZELLE, true))
    .join('')
    .replace(/\d+\.\d{2,}/g, (m) => String(Math.round(Number(m) * 10) / 10));

export interface GelaendeFormen {
  b: number;
  h: number;
  raster: Uint8Array;
  /** Umriss allen Landes (Küste) */
  land: string;
  /** Je Geländeart eine Fläche (Füllregel evenodd), in Zeichenreihenfolge */
  flaechen: { art: number; d: string }[];
}

/** Geglättete Umrisse aus dem Raster – Grundlage für Leinwand und SVG */
export function gelaendeFormen(raster: Uint8Array, b: number, h: number): GelaendeFormen {
  const da = new Set<number>();
  for (let i = 0; i < raster.length; i++) da.add(raster[i]);
  const flaechen = FLAECHEN_REIHE.filter((a) => da.has(a)).map((art) => ({ art, d: konturPfad(konturen((i) => raster[i] === art, b, h)) }));
  const land = da.size > (da.has(MEER) ? 1 : 0) ? konturPfad(konturen((i) => raster[i] !== MEER, b, h)) : '';
  return { b, h, raster, land, flaechen };
}

// ---------- Muster (über die Zellgrenzen hinweg) ----------

type Muster = NonNullable<Gelaende['muster']>;

/**
 * Zeichen je Muster, Fuß bei (0, 0), Höhe 10 Einheiten nach oben (−y).
 * licht/schatten = Füllflächen, linie = Tintenstrich. Mehrere Varianten je Muster.
 */
interface Zeichen {
  licht?: string;
  schatten?: string;
  linie: string;
  /** Strichstärke in Einheiten */
  sw: number;
}
const ZEICHEN: Record<Muster, Zeichen[]> = {
  laub: [
    {
      licht: 'M-3.6 -5C-4.6 -7.5 -2.6 -10 -.6 -9.6C.6 -10.8 3.4 -10 3.4 -7.8C4.8 -6.6 4 -3.6 2 -3.4C1 -2.4 -1.4 -2.4 -2.2 -3.2C-3.6 -3 -4.4 -4 -3.6 -5Z',
      schatten: 'M3.4 -7.8C4.8 -6.6 4 -3.6 2 -3.4C1 -2.4 -1.4 -2.4 -2.2 -3.2C0 -3.8 2.6 -5.2 3.4 -7.8Z',
      linie: 'M-3.6 -5C-4.6 -7.5 -2.6 -10 -.6 -9.6C.6 -10.8 3.4 -10 3.4 -7.8C4.8 -6.6 4 -3.6 2 -3.4C1 -2.4 -1.4 -2.4 -2.2 -3.2C-3.6 -3 -4.4 -4 -3.6 -5ZM0 -2.8V0',
      sw: 0.75,
    },
    {
      licht: 'M-3 -4.4C-4 -6.8 -2.4 -8.8 -.4 -8.6C1.2 -9.4 3.4 -8 3 -6C4 -4.6 2.6 -2.8 1 -3C0 -2.2 -2 -2.4 -3 -4.4Z',
      schatten: 'M3 -6C4 -4.6 2.6 -2.8 1 -3C0 -2.2 -2 -2.4 -2.6 -3.4C0 -3.6 2.2 -4.4 3 -6Z',
      linie: 'M-3 -4.4C-4 -6.8 -2.4 -8.8 -.4 -8.6C1.2 -9.4 3.4 -8 3 -6C4 -4.6 2.6 -2.8 1 -3C0 -2.2 -2 -2.4 -3 -4.4ZM.2 -2.6V0',
      sw: 0.75,
    },
  ],
  nadel: [
    {
      licht: 'M0 -10L-2.2 -6.2L-1.2 -6.3L-3 -3.2L-1.6 -3.2L-3.6 -.9H3.6L1.6 -3.2L3 -3.2L1.2 -6.3L2.2 -6.2Z',
      schatten: 'M0 -10L2.2 -6.2L1.2 -6.3L3 -3.2L1.6 -3.2L3.6 -.9H.5L.8 -4L.2 -7Z',
      linie: 'M0 -10L-2.2 -6.2L-1.2 -6.3L-3 -3.2L-1.6 -3.2L-3.6 -.9H3.6L1.6 -3.2L3 -3.2L1.2 -6.3L2.2 -6.2ZM0 -.9V.6',
      sw: 0.7,
    },
    {
      licht: 'M0 -8.6L-2 -5L-1 -5.1L-2.8 -1H2.8L1 -5.1L2 -5Z',
      schatten: 'M0 -8.6L2 -5L1 -5.1L2.8 -1H.4L.6 -4.4Z',
      linie: 'M0 -8.6L-2 -5L-1 -5.1L-2.8 -1H2.8L1 -5.1L2 -5ZM0 -1V.5',
      sw: 0.7,
    },
  ],
  dschungel: [
    {
      licht: 'M-4.5 -3.5C-6 -6 -3.5 -8.5 -1.5 -7.6C-.6 -9.8 2.6 -9.6 3 -7.4C5.4 -7.2 5.6 -3.8 3.6 -3.2C2.6 -1.8 -.4 -2 -1.2 -2.8C-2.8 -2 -5 -2.2 -4.5 -3.5Z',
      schatten: 'M3 -7.4C5.4 -7.2 5.6 -3.8 3.6 -3.2C2.6 -1.8 -.4 -2 -1.2 -2.8C1.2 -3.4 3 -5 3 -7.4Z',
      linie: 'M-4.5 -3.5C-6 -6 -3.5 -8.5 -1.5 -7.6C-.6 -9.8 2.6 -9.6 3 -7.4C5.4 -7.2 5.6 -3.8 3.6 -3.2C2.6 -1.8 -.4 -2 -1.2 -2.8C-2.8 -2 -5 -2.2 -4.5 -3.5ZM-2.4 -5.2C-1.4 -6.2 -.2 -6 .4 -5.2M1.4 -6.4C2.2 -6.6 2.8 -6 3 -5.4M-.4 -2.6V0',
      sw: 0.7,
    },
  ],
  berg: [
    {
      licht: 'M-6 0L-2.6 -6.2L-.6 -9.8L1.2 -7.4L2.4 -8L6.2 0Z',
      schatten: 'M-.6 -9.8L.4 -6.6L-.4 -4.2L.8 -1.8L.2 0H6.2L2.4 -8L1.2 -7.4Z',
      linie: 'M-6 0L-2.6 -6.2L-.6 -9.8L1.2 -7.4L2.4 -8L6.2 0M-.6 -9.8L.4 -6.6L-.4 -4.2L.8 -1.8M-3.4 -3.2L-2.2 -2.4M-4.2 -1.4L-3 -.8',
      sw: 0.6,
    },
    {
      licht: 'M-6.4 0L-3.4 -5.2L-2.2 -4.4L.2 -8.6L2.4 -5.6L3.4 -6.2L6.4 0Z',
      schatten: 'M.2 -8.6L1 -5.4L.2 -3L1.2 0H6.4L3.4 -6.2L2.4 -5.6Z',
      linie: 'M-6.4 0L-3.4 -5.2L-2.2 -4.4L.2 -8.6L2.4 -5.6L3.4 -6.2L6.4 0M.2 -8.6L1 -5.4L.2 -3L1.2 0M-3.4 -5.2L-3 -3.2M-2 -2L-1 -1.4',
      sw: 0.6,
    },
  ],
  halme: [{ linie: 'M-1.6 0Q-1.7 -1.6 -2.6 -2.8M0 0Q0 -2 .4 -3.4M1.4 0Q1.8 -1.4 2.8 -2.4', sw: 0.55 }],
  punkte: [{ linie: 'M-1.6 -.6h.01M1.1 -1.7h.01M.4 .8h.01', sw: 0.9 }],
  furchen: [
    {
      licht: 'M-3.4 -.8L2 -2.2L3.2 .6L-2.2 2Z',
      linie: 'M-3.4 -.8L2 -2.2L3.2 .6L-2.2 2ZM-3 .1L2.4 -1.3M-2.6 1L2.8 -.4',
      sw: 0.45,
    },
  ],
  sumpf: [{ linie: 'M-3 0H3M-2 -1.3H1.8M-.4 -1.1V-3.4M.6 -1.1Q.8 -2.7 1.7 -3.1M-1.4 -1.1Q-1.6 -2.5 -2.5 -2.9', sw: 0.55 }],
  duenen: [{ linie: 'M-3.2 0Q-1.2 -2.4 1 -1.1Q2 -.5 3.2 -.7M-1.6 1.4Q0 .4 1.4 1', sw: 0.6 }],
};

/** Größe (Höhe in Zellen), Abstand des Streurasters (Zellen) und Anteil besetzter Plätze */
const MUSTER_MASS: Record<Muster, { s: number; abstand: number; anteil: number }> = {
  laub: { s: 1.5, abstand: 1.15, anteil: 0.95 },
  nadel: { s: 1.6, abstand: 1.05, anteil: 0.95 },
  dschungel: { s: 1.6, abstand: 1.2, anteil: 1 },
  berg: { s: 2.4, abstand: 1.9, anteil: 0.92 },
  halme: { s: 0.95, abstand: 1.7, anteil: 0.45 },
  punkte: { s: 0.8, abstand: 1.3, anteil: 0.5 },
  furchen: { s: 1.4, abstand: 2.0, anteil: 0.75 },
  sumpf: { s: 1.1, abstand: 1.5, anteil: 0.8 },
  duenen: { s: 1.2, abstand: 2.0, anteil: 0.7 },
};

/** Liegt an der Stelle (Zellen) ein Fluss oder Weg? Siehe `belegt` in kartenlinien.ts */
export type Belegt = (x: number, y: number) => boolean;

export interface MusterZeichen {
  /** Geländeart */
  art: number;
  muster: Muster;
  variante: number;
  /** Fuß in Zellen */
  x: number;
  y: number;
  /** Höhe in Zellen */
  s: number;
  spiegeln: boolean;
}

/**
 * Alle Musterzeichen im Bereich [x0,x1]×[y0,y1] (Zellen), von hinten nach vorn sortiert.
 * Jede Muster-Art hat ihr eigenes Streuraster (versetzte Reihen, gezittert) – unabhängig vom Zellraster.
 * `dichte` < 1 dünnt aus (z. B. für sehr große Karten in der Vorschau). `belegt`: Flüsse und Wege bleiben frei (P32).
 */
export function musterZeichen(raster: Uint8Array, b: number, h: number, x0 = 0, y0 = 0, x1 = b, y1 = h, dichte = 1, belegt?: Belegt): MusterZeichen[] {
  const da = new Set<number>();
  for (let i = 0; i < raster.length; i++) da.add(raster[i]);
  const muster = new Set<Muster>();
  for (const a of da) if (GELAENDE[a]?.muster) muster.add(GELAENDE[a].muster!);
  const art = (x: number, y: number) => {
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    return cx < 0 || cy < 0 || cx >= b || cy >= h ? -1 : raster[cy * b + cx];
  };
  const aus: MusterZeichen[] = [];
  let mi = 0;
  for (const m of muster) {
    mi++;
    const { s, abstand, anteil } = MUSTER_MASS[m];
    const a = abstand / Math.sqrt(Math.max(0.05, dichte));
    // Zeichen ragen nach oben und zur Seite: Rand mitnehmen
    const gy0 = Math.floor(y0 / a) - 1;
    const gy1 = Math.ceil((y1 + s) / a) + 1;
    for (let gy = gy0; gy <= gy1; gy++) {
      const versatz = gy & 1 ? 0.5 : 0;
      const gx0 = Math.floor((x0 - s) / a) - 1;
      const gx1 = Math.ceil((x1 + s) / a) + 1;
      for (let gx = gx0; gx <= gx1; gx++) {
        const r = hash(gx * 3 + mi * 101, gy * 5 - mi * 37);
        if (r > anteil) continue;
        const x = (gx + versatz + 0.5 + (hash(gx + 13 * mi, gy - 7) - 0.5) * 0.7) * a;
        const y = (gy + 0.5 + (hash(gy + 29, gx + 3 * mi) - 0.5) * 0.7) * a;
        const v = art(x, y);
        if (v < 0 || GELAENDE[v]?.muster !== m) continue;
        const gr = s * (0.82 + hash(gx - 5, gy + 17 * mi) * 0.36);
        // Große Zeichen nur, wo auch der Raum darüber und daneben dasselbe Gelände ist
        if (gr > 1.2 && (art(x, y - gr * 0.55) !== v || art(x - gr * 0.4, y - 0.2) !== v || art(x + gr * 0.4, y - 0.2) !== v)) continue;
        // Kein Zeichen, dessen Fuß, Seiten oder Krone in einem Fluss oder Weg läge
        if (belegt && (belegt(x, y) || belegt(x, y - gr * 0.45) || belegt(x, y - gr * 0.8) || belegt(x - gr * 0.3, y - gr * 0.25) || belegt(x + gr * 0.3, y - gr * 0.25))) continue;
        aus.push({ art: v, muster: m, variante: (r * 997) % ZEICHEN[m].length | 0, x, y, s: gr, spiegeln: hash(gy * 7, gx * 11) < 0.5 });
      }
    }
  }
  return aus.sort((p, q) => p.y - q.y);
}

/** Farben eines Musterzeichens */
export const zeichenFarben = (art: number) => ({ licht: MUSTER_LICHT[art], schatten: MUSTER_SCHATTEN[art], linie: MUSTER_TINTE[art] });
export const zeichenForm = (z: Pick<MusterZeichen, 'muster' | 'variante'>) => ZEICHEN[z.muster][z.variante] ?? ZEICHEN[z.muster][0];

// ---------- Leinwand ----------

/** Vorbereitete Pfade für die Leinwand (einmal je Geländestand) */
export interface GelaendeBild extends GelaendeFormen {
  landPfad: Path2D | null;
  flaechenPfade: { art: number; pfad: Path2D }[];
  /** Relief, Wassertiefe (P21) – beim ersten Zeichnen mit Stufe mittel/hoch berechnet und hier behalten */
  zusatz?: KartenZusatz;
}

export function gelaendeBild(f: GelaendeFormen): GelaendeBild {
  return {
    ...f,
    landPfad: f.land ? new Path2D(f.land) : null,
    flaechenPfade: f.flaechen.map((x) => ({ art: x.art, pfad: new Path2D(x.d) })),
  };
}

const zeichenPfade = new Map<string, { licht?: Path2D; schatten?: Path2D; linie: Path2D }>();
function zeichenPfad(z: MusterZeichen) {
  const k = z.muster + z.variante;
  let p = zeichenPfade.get(k);
  if (!p) {
    const f = zeichenForm(z);
    p = { licht: f.licht ? new Path2D(f.licht) : undefined, schatten: f.schatten ? new Path2D(f.schatten) : undefined, linie: new Path2D(f.linie) };
    zeichenPfade.set(k, p);
  }
  return p;
}

let papierMuster: HTMLCanvasElement | null = null;
/** Körnung des Pergaments: feines Rauschen, ein paar Fasern und Flecken (einmal erzeugt) */
function papierKoernung() {
  if (papierMuster) return papierMuster;
  const N = 256;
  const c = document.createElement('canvas');
  c.width = N;
  c.height = N;
  const ctx = c.getContext('2d')!;
  const bild = ctx.createImageData(N, N);
  for (let i = 0; i < N * N; i++) {
    const x = i % N;
    const y = (i / N) | 0;
    const r = hash(x, y);
    // Grobe Wolken: Mittel der Ecken eines 32er-Rasters (kachelbar)
    const wolke = (gx: number, gy: number) => hash((gx & 7) + 91, (gy & 7) - 47);
    const fx = (x % 32) / 32;
    const fy = (y % 32) / 32;
    const gx = (x / 32) | 0;
    const gy = (y / 32) | 0;
    const w0 = wolke(gx, gy) * (1 - fx) + wolke(gx + 1, gy) * fx;
    const w1 = wolke(gx, gy + 1) * (1 - fx) + wolke(gx + 1, gy + 1) * fx;
    const w = w0 * (1 - fy) + w1 * fy;
    const v = 255 - r * 22 - w * 26;
    bild.data[i * 4] = v;
    bild.data[i * 4 + 1] = v - 6 - w * 6;
    bild.data[i * 4 + 2] = v - 18 - w * 14;
    bild.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(bild, 0, 0);
  ctx.strokeStyle = '#8a6a4022';
  ctx.lineWidth = 0.6;
  for (let i = 0; i < 40; i++) {
    const x = hash(i, 3) * N;
    const y = hash(5, i) * N;
    const l = 6 + hash(i, i) * 18;
    const w = hash(i + 9, 2) * Math.PI;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.cos(w) * l * 0.5 + 3, y + Math.sin(w) * l * 0.5, x + Math.cos(w) * l, y + Math.sin(w) * l);
    ctx.stroke();
  }
  papierMuster = c;
  return c;
}

export interface MalOptionen {
  /** Bildpunkte der Leinwand je Bildpunkt der Karte (Zoom × devicePixelRatio) */
  k: number;
  /** Lage der Karte auf der Leinwand (Bildpunkte der Leinwand) */
  dx: number;
  dy: number;
  /** Größe der Leinwand */
  w: number;
  h: number;
  gelaende: boolean;
  /** Bildpunkte der Leinwand je Bildschirmpunkt (für gleich dicke Striche) */
  dpr?: number;
  /** Qualitätsstufe (P21); fehlt = niedrig = Darstellung wie vor P21 */
  stufe?: GrafikStufe;
  /** Pergamentkörnung und vergilbte Ränder (Standard an) */
  pergament?: boolean;
  /** Flüsse und Wege: dort keine Bäume, Berge und Halme (P32) */
  belegt?: Belegt;
}

/** Zeichnet Pergament und Gelände in den sichtbaren Ausschnitt der Leinwand. */
export function gelaendeMalen(ctx: CanvasRenderingContext2D, bild: GelaendeBild, o: MalOptionen) {
  const Z = ZELLE;
  const { b, h } = bild;
  const W = b * Z;
  const H = h * Z;
  const dpr = o.dpr ?? 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, o.w, o.h);
  ctx.setTransform(o.k, 0, 0, o.k, o.dx, o.dy);
  // Sichtbarer Bereich in Kartenpunkten
  const vx0 = Math.max(0, -o.dx / o.k);
  const vy0 = Math.max(0, -o.dy / o.k);
  const vx1 = Math.min(W, (o.w - o.dx) / o.k);
  const vy1 = Math.min(H, (o.h - o.dy) / o.k);
  if (vx1 <= vx0 || vy1 <= vy0) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  ctx.clip();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  /** Strichstärke: wächst mit dem Zoom, aber gebremst */
  const strich = (basis: number) => (basis * Math.max(0.55, Math.min(2.2, Math.sqrt(o.k / dpr))) * dpr) / o.k;

  const stufe = o.stufe ?? 'niedrig';
  const fein = stufe !== 'niedrig';
  const pergament = o.pergament !== false;
  /** Relief und Wassertiefe einmal je Geländestand und Stufe */
  const zusatz = fein && bild.landPfad ? (bild.zusatz?.stufe === stufe ? bild.zusatz : (bild.zusatz = kartenZusatz(bild.raster, b, h, stufe))) : undefined;
  /** Fläche in Geländefarbe – ab Stufe mittel mit Textur */
  const fuellung = (art: number) => (fein ? texturMuster(ctx, art, STIL_FARBE[art]) : STIL_FARBE[art]);

  if (!o.gelaende || !bild.landPfad) {
    ctx.fillStyle = o.gelaende ? fuellung(MEER) : pergament ? PAPIER : '#fbf8f1';
    ctx.fillRect(0, 0, W, H);
  } else {
    ctx.fillStyle = fuellung(MEER);
    ctx.fillRect(0, 0, W, H);
    const land = bild.landPfad;
    if (zusatz) {
      // Tiefes Wasser dunkler (weich vergrößert), darüber Wellenzeichen
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(zusatz.tiefe, 0, 0, W, H);
      if (o.k * Z >= 2.2 * dpr) {
        ctx.strokeStyle = mischen(TINTE, STIL_FARBE[MEER], 0.5);
        ctx.lineWidth = strich(0.8);
        ctx.beginPath();
        for (const w of wellen(zusatz.abstand, b, h, vx0 / Z, vy0 / Z, vx1 / Z, vy1 / Z)) {
          const x = w.x * Z;
          const y = w.y * Z;
          const s = w.s * Z * 0.5;
          ctx.moveTo(x - 1.6 * s, y);
          ctx.quadraticCurveTo(x - 0.8 * s, y - 0.75 * s, x, y);
          ctx.quadraticCurveTo(x + 0.8 * s, y - 0.75 * s, x + 1.6 * s, y);
        }
        ctx.stroke();
      }
    }
    // Seichtes Wasser: Bänder mit feiner Linie, von außen nach innen
    const ringe = [3.2, 2.0, 1.0];
    ringe.forEach((r, i) => {
      ctx.strokeStyle = mischen(TINTE, STIL_FARBE[MEER], 0.62 + i * 0.06);
      ctx.lineWidth = 2 * r * Z + strich(1);
      ctx.stroke(land);
      ctx.strokeStyle = BAENDER[i];
      if (fein) ctx.globalAlpha = 0.72;
      ctx.lineWidth = 2 * r * Z - strich(1);
      ctx.stroke(land);
      ctx.globalAlpha = 1;
    });
    if (fein) {
      // Brandung: heller Saum direkt an der Küste, darüber unterbrochene Schaumlinie
      ctx.strokeStyle = 'rgba(255,253,244,0.55)';
      ctx.lineWidth = 0.9 * Z;
      ctx.stroke(land);
      ctx.strokeStyle = 'rgba(255,255,250,0.85)';
      ctx.lineWidth = Math.max(strich(0.9), 0.12 * Z);
      ctx.setLineDash([0.9 * Z, 0.55 * Z]);
      ctx.stroke(land);
      ctx.setLineDash([]);
    }
    // Flächen: zuerst alles Land in Grasfarbe (deckt Nähte), dann je Geländeart
    ctx.fillStyle = fuellung(1);
    ctx.fill(land, 'evenodd');
    for (const f of bild.flaechenPfade) {
      ctx.fillStyle = fuellung(f.art);
      ctx.fill(f.pfad, 'evenodd');
      if (fein) {
        // Weicher Übergang: die Fläche läuft mit abnehmender Deckkraft in die Nachbarn aus
        ctx.save();
        ctx.clip(land, 'evenodd');
        ctx.strokeStyle = ctx.fillStyle;
        for (const [breite, deck] of stufe === 'hoch' ? ([[1.5, 0.22], [0.9, 0.3], [0.4, 0.4]] as const) : ([[1.0, 0.3], [0.45, 0.4]] as const)) {
          ctx.globalAlpha = deck;
          ctx.lineWidth = breite * Z;
          ctx.stroke(f.pfad);
        }
        ctx.restore();
        ctx.globalAlpha = stufe === 'hoch' ? 0.35 : 0.6;
      }
      ctx.strokeStyle = mischen(STIL_FARBE[f.art], TINTE, 0.28);
      ctx.lineWidth = strich(0.7);
      ctx.stroke(f.pfad);
      ctx.globalAlpha = 1;
    }
    if (zusatz) {
      // Relief aus dem Höhenfeld: Hänge nach Nordwesten hell, abgewandte dunkel
      ctx.save();
      ctx.clip(land, 'evenodd');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(zusatz.relief, 0, 0, W, H);
      ctx.restore();
    }
    // Leichte Schattierung: zur Küste hin dunkler (innen, weich)
    ctx.save();
    ctx.clip(land, 'evenodd');
    for (const [w, a] of [
      [1.6, 0.05],
      [0.9, 0.06],
      [0.4, 0.07],
    ] as const) {
      ctx.strokeStyle = `rgba(74,50,32,${a})`;
      ctx.lineWidth = 2 * w * Z;
      ctx.stroke(land);
    }
    ctx.restore();
    // Muster im sichtbaren Bereich – erst ab gut 1,5 px je Zelle
    if (o.k * Z >= 1.6 * dpr) {
      const liste = musterZeichen(bild.raster, b, h, vx0 / Z, vy0 / Z, vx1 / Z, vy1 / Z, 1, o.belegt);
      for (const z of liste) {
        const f = zeichenFarben(z.art);
        const p = zeichenPfad(z);
        const m = (z.s * Z) / 10;
        ctx.setTransform(o.k * m * (z.spiegeln ? -1 : 1), 0, 0, o.k * m, o.dx + z.x * Z * o.k, o.dy + z.y * Z * o.k);
        const sch = fein ? ZEICHEN_SCHATTEN[z.muster] : undefined;
        if (sch) {
          // Bodenschatten nach rechts unten (Licht von Nordwesten), auch bei gespiegelten Zeichen
          ctx.fillStyle = 'rgba(52,36,22,0.2)';
          ctx.beginPath();
          ctx.ellipse(z.spiegeln ? -sch.x : sch.x, 0.2, sch.rx, sch.ry, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        if (p.licht) {
          ctx.fillStyle = f.licht;
          ctx.fill(p.licht);
        }
        if (p.schatten) {
          ctx.fillStyle = f.schatten;
          ctx.fill(p.schatten);
        }
        ctx.strokeStyle = f.linie;
        ctx.lineWidth = Math.max(zeichenForm(z).sw, (0.7 * dpr) / (o.k * m));
        ctx.stroke(p.linie);
      }
      ctx.setTransform(o.k, 0, 0, o.k, o.dx, o.dy);
    }
    // Küstenlinie in Tinte
    ctx.strokeStyle = TINTE;
    ctx.lineWidth = strich(1.5);
    ctx.stroke(land);
  }

  // Pergament: Körnung (multiplizieren), dunklere Ränder, doppelter Rahmen
  if (pergament) {
    ctx.globalCompositeOperation = 'multiply';
    const korn = ctx.createPattern(papierKoernung(), 'repeat');
    if (korn) {
      korn.setTransform(new DOMMatrix([dpr / o.k, 0, 0, dpr / o.k, 0, 0]));
      ctx.fillStyle = korn;
      ctx.fillRect(vx0, vy0, vx1 - vx0, vy1 - vy0);
    }
    randSchatten(ctx, W, H);
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.restore();
  ctx.strokeStyle = TINTE;
  ctx.lineWidth = strich(2);
  ctx.strokeRect(0, 0, W, H);
  ctx.lineWidth = strich(0.8);
  const e = strich(5);
  ctx.strokeRect(e, e, W - 2 * e, H - 2 * e);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/** Vergilbte Ränder: vier Verläufe zum Rand hin */
function randSchatten(ctx: CanvasRenderingContext2D, W: number, H: number) {
  const r = Math.min(W, H) * 0.12;
  const kanten: [number, number, number, number, number, number, number, number][] = [
    [0, 0, 0, r, 0, 0, W, r],
    [0, H, 0, H - r, 0, H - r, W, r],
    [0, 0, r, 0, 0, 0, r, H],
    [W, 0, W - r, 0, W - r, 0, r, H],
  ];
  for (const [x0, y0, x1, y1, rx, ry, rw, rh] of kanten) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(150,110,60,0.32)');
    g.addColorStop(1, 'rgba(150,110,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(rx, ry, rw, rh);
  }
}

/** Schmuckfarben fürs SVG (Vorschau) */
export const STIL = { BAENDER, ringe: [3.2, 2.0, 1.0] as const, randFarbe: 'rgba(150,110,60,0.32)' };
