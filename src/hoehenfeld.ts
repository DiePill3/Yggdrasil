// Höhenfeld für die 3D-Ansicht des Kartenmalers (N8).
// Wird nur aus dem Gelände-Raster berechnet und nie gespeichert – das Speicherformat bleibt unverändert.
// Ohne Abhängigkeiten, damit die Prüffälle (`npm run pruefen:hoehe`) die Datei direkt in Node laden können.

/**
 * Grundhöhe je Geländeart, gleiche Reihenfolge wie `GELAENDE` in kartenmaler.ts
 * (Meer, Grasland, Acker, Wüste, Ödland, Wald, Nadelwald, Dschungel, Sumpf, Tundra, Gebirge).
 * Einheit: Zellbreiten bei Überhöhung 1; 0 = Wasserspiegel.
 */
export const HOEHE = [-0.8, 0.35, 0.3, 0.45, 0.7, 0.55, 0.85, 0.45, 0.08, 0.75, 2.6];

/** Wie stark das Gelände je Art hügelig ist (Rauschen nach dem Glätten) */
export const RAUHEIT = [0.15, 0.12, 0.05, 0.22, 0.3, 0.18, 0.25, 0.15, 0.03, 0.2, 1.4];

/** Kleinste Höhe von Land bzw. größte von Meer, damit die Küste am Wasserspiegel bleibt */
const UFER = 0.04;

export interface HoehenOptionen {
  /** Durchgänge des 3×3-Weichzeichners (Standard 3) */
  glaetten?: number;
  /** Rauschen ein/aus (Standard an); die Prüffälle schalten es ab */
  rauschen?: boolean;
}

const hash = (x: number, y: number) => {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Wertrauschen 0…1, weich interpoliert */
function rauschen(x: number, y: number) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const g = (t: number) => t * t * (3 - 2 * t);
  const fx = g(x - ix);
  const fy = g(y - iy);
  const a = hash(ix, iy) + (hash(ix + 1, iy) - hash(ix, iy)) * fx;
  const c = hash(ix, iy + 1) + (hash(ix + 1, iy + 1) - hash(ix, iy + 1)) * fx;
  return a + (c - a) * fy;
}

/** Ein Durchgang 3×3-Mittelwert, Ränder werden wiederholt */
function weichzeichnen(f: Float32Array, w: number, h: number) {
  const tmp = new Float32Array(f.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      tmp[i] = (f[y * w + Math.max(0, x - 1)] + f[i] + f[y * w + Math.min(w - 1, x + 1)]) / 3;
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      f[y * w + x] = (tmp[Math.max(0, y - 1) * w + x] + tmp[y * w + x] + tmp[Math.min(h - 1, y + 1) * w + x]) / 3;
}

/**
 * Höhe an jeder Zellecke: Feld mit (b+1)·(h+1) Werten, Zeile für Zeile.
 * Ecke (i, j) liegt bei Zellkoordinate (i, j) – also dort, wo auch Pins und Linien ihre Koordinaten haben.
 */
export function hoehenfeld(raster: Uint8Array, b: number, h: number, o: HoehenOptionen = {}): Float32Array {
  const W = b + 1;
  const Hh = h + 1;
  const feld = new Float32Array(W * Hh);
  const land = new Uint8Array(W * Hh); // Bit 1: Land daneben, Bit 2: Meer daneben
  const rauh = new Float32Array(W * Hh);
  const art = (x: number, y: number) => raster[Math.max(0, Math.min(h - 1, y)) * b + Math.max(0, Math.min(b - 1, x))] ?? 0;
  for (let j = 0; j < Hh; j++)
    for (let i = 0; i < W; i++) {
      let s = 0;
      let r = 0;
      let m = 0;
      // die bis zu vier Zellen, die an diese Ecke stoßen
      for (const [dx, dy] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) {
        const v = Math.min(art(i + dx, j + dy), HOEHE.length - 1);
        s += HOEHE[v];
        r += RAUHEIT[v];
        m |= v === 0 ? 2 : 1;
      }
      const k = j * W + i;
      feld[k] = s / 4;
      rauh[k] = r / 4;
      land[k] = m;
    }
  const n = o.glaetten ?? 3;
  for (let d = 0; d < n; d++) weichzeichnen(feld, W, Hh);
  if (o.rauschen !== false) weichzeichnen(rauh, W, Hh);
  for (let k = 0; k < feld.length; k++) {
    let v = feld[k];
    if (o.rauschen !== false) {
      const x = k % W;
      const y = (k - x) / W;
      // zwei Oktaven; Gebirge bekommt dadurch Gipfel und Täler
      const z = rauschen(x / 4.5, y / 4.5) * 0.65 + rauschen(x / 1.7 + 31, y / 1.7 + 17) * 0.35;
      v += (z - 0.45) * rauh[k] * 2;
    }
    // Küste: reines Land bleibt über, reines Meer unter dem Wasserspiegel
    if (land[k] === 1) v = Math.max(v, UFER);
    else if (land[k] === 2) v = Math.min(v, -UFER);
    feld[k] = v;
  }
  return feld;
}

/** Höhe an beliebiger Stelle (Zellkoordinaten), bilinear zwischen den Ecken; außerhalb wird an den Rand geklemmt. */
export function hoeheBei(feld: Float32Array, b: number, h: number, x: number, y: number) {
  const W = b + 1;
  x = Math.max(0, Math.min(b, x));
  y = Math.max(0, Math.min(h, y));
  const i = Math.min(b - 1, Math.floor(x));
  const j = Math.min(h - 1, Math.floor(y));
  const fx = x - i;
  const fy = y - j;
  const a = feld[j * W + i] + (feld[j * W + i + 1] - feld[j * W + i]) * fx;
  const c = feld[(j + 1) * W + i] + (feld[(j + 1) * W + i + 1] - feld[(j + 1) * W + i]) * fx;
  return a + (c - a) * fy;
}
