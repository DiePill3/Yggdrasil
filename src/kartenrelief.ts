// Zusätze der 2D-Kartengrafik (P21) für den Kartenmaler: Relief-Schattierung aus dem Höhenfeld (N8),
// Wassertiefe nach Abstand zur Küste, Geländetexturen und Wellenzeichen. Alles wird nur aus dem Raster
// berechnet (nie gespeichert) und je Geländestand zwischengespeichert; gezeichnet in `gelaendeMalen` (kartenstil.ts).
import { MEER, ZELLE, hash } from './kartenmaler';
import { hoeheBei, hoehenfeld } from './hoehenfeld';
import type { GrafikStufe } from './grafik';

/** Abstand jeder Zelle zum nächsten Land in Zellen (Land = 0), Chamfer-Abstand 3-4, höchstens 60 */
export function kuestenAbstand(raster: Uint8Array, b: number, h: number): Float32Array {
  const INF = 1e9;
  const d = new Float32Array(b * h);
  for (let i = 0; i < d.length; i++) d[i] = raster[i] === MEER ? INF : 0;
  const nb = (x: number, y: number) => (x < 0 || y < 0 || x >= b || y >= h ? INF : d[y * b + x]);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < b; x++) {
      const i = y * b + x;
      if (!d[i]) continue;
      d[i] = Math.min(d[i], nb(x - 1, y) + 3, nb(x, y - 1) + 3, nb(x - 1, y - 1) + 4, nb(x + 1, y - 1) + 4);
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = b - 1; x >= 0; x--) {
      const i = y * b + x;
      if (!d[i]) continue;
      d[i] = Math.min(d[i], nb(x + 1, y) + 3, nb(x, y + 1) + 3, nb(x + 1, y + 1) + 4, nb(x - 1, y + 1) + 4);
    }
  // Karte ganz ohne Land: überall „tief“
  for (let i = 0; i < d.length; i++) d[i] = Math.min(60, d[i] / 3);
  return d;
}

const leinwand = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  return c;
};
const klemmen = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const glatt = (a: number, b: number, v: number) => {
  const t = klemmen((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Tiefes Wasser dunkler: ein Bildpunkt je Zelle, beim Zeichnen weich vergrößert */
function tiefenBild(raster: Uint8Array, b: number, h: number, abstand: Float32Array) {
  const c = leinwand(b, h);
  const ctx = c.getContext('2d')!;
  const bild = ctx.createImageData(b, h);
  for (let i = 0; i < raster.length; i++) {
    if (raster[i] !== MEER) continue;
    const x = i % b;
    const y = (i / b) | 0;
    const a = glatt(1.5, 16, abstand[i]) * (0.62 + hash(x * 3 + 1, y * 5 - 2) * 0.08);
    bild.data[i * 4] = 70;
    bild.data[i * 4 + 1] = 112;
    bild.data[i * 4 + 2] = 128;
    bild.data[i * 4 + 3] = Math.round(a * 200);
  }
  ctx.putImageData(bild, 0, 0);
  return c;
}

/**
 * Relief: Licht von Nordwesten, 45° hoch, Höhen 2,5-fach überhöht wie in 3D.
 * Hänge zur Sonne werden heller, abgewandte dunkler; flaches Land bleibt unverändert. Nur Land, Meer bleibt frei.
 */
function reliefBild(raster: Uint8Array, b: number, h: number, aufloesung: number) {
  const feld = hoehenfeld(raster, b, h);
  const R = aufloesung;
  const w = b * R;
  const hh = h * R;
  const c = leinwand(w, hh);
  const ctx = c.getContext('2d')!;
  const bild = ctx.createImageData(w, hh);
  const U = 2.5;
  const e = 0.5;
  // Lichtrichtung (zum Licht hin): von oben links
  const lx = -0.5;
  const ly = -0.5;
  const lz = Math.SQRT1_2;
  for (let py = 0; py < hh; py++)
    for (let px = 0; px < w; px++) {
      const cx = (px + 0.5) / R;
      const cy = (py + 0.5) / R;
      const art = raster[Math.min(h - 1, cy | 0) * b + Math.min(b - 1, cx | 0)];
      if (art === MEER) continue;
      const gx = ((hoeheBei(feld, b, h, cx + e, cy) - hoeheBei(feld, b, h, cx - e, cy)) / (2 * e)) * U;
      const gy = ((hoeheBei(feld, b, h, cx, cy + e) - hoeheBei(feld, b, h, cx, cy - e)) / (2 * e)) * U;
      const n = 1 / Math.sqrt(gx * gx + gy * gy + 1);
      const licht = (-gx * lx - gy * ly + lz) * n - lz;
      const k = (py * w + px) * 4;
      if (licht < 0) {
        bild.data[k] = 58;
        bild.data[k + 1] = 40;
        bild.data[k + 2] = 26;
        bild.data[k + 3] = Math.round(klemmen(-licht * 1.05, 0, 0.5) * 255);
      } else {
        bild.data[k] = 255;
        bild.data[k + 1] = 249;
        bild.data[k + 2] = 230;
        bild.data[k + 3] = Math.round(klemmen(licht * 1.4, 0, 0.45) * 255);
      }
    }
  ctx.putImageData(bild, 0, 0);
  return c;
}

export interface KartenZusatz {
  stufe: GrafikStufe;
  abstand: Float32Array;
  tiefe: HTMLCanvasElement;
  relief: HTMLCanvasElement;
}

/** Zusätze für einen Geländestand berechnen (Relief in hoch mit doppelter Auflösung) */
export function kartenZusatz(raster: Uint8Array, b: number, h: number, stufe: GrafikStufe): KartenZusatz {
  const abstand = kuestenAbstand(raster, b, h);
  // Große Karten: Relief nicht feiner als nötig (höchstens ≈ 400 000 Bildpunkte)
  const R = stufe === 'hoch' && b * h * 4 <= 400_000 ? 2 : 1;
  return { stufe, abstand, tiefe: tiefenBild(raster, b, h, abstand), relief: reliefBild(raster, b, h, R) };
}

// ---------- Texturen je Geländeart ----------

/** Körnung je Geländeart: Rasterweite des Rauschens (Bildpunkte der Kachel), Stärke, Sprenkel */
const TEXTUR: Record<number, { grob: number; staerke: number; sprenkel: number }> = {
  1: { grob: 12, staerke: 0.1, sprenkel: 0.05 },
  2: { grob: 24, staerke: 0.08, sprenkel: 0.03 },
  3: { grob: 16, staerke: 0.09, sprenkel: 0.12 },
  4: { grob: 10, staerke: 0.13, sprenkel: 0.1 },
  5: { grob: 8, staerke: 0.14, sprenkel: 0.04 },
  6: { grob: 8, staerke: 0.15, sprenkel: 0.04 },
  7: { grob: 8, staerke: 0.16, sprenkel: 0.05 },
  8: { grob: 14, staerke: 0.16, sprenkel: 0.06 },
  9: { grob: 20, staerke: 0.06, sprenkel: 0.05 },
  10: { grob: 10, staerke: 0.18, sprenkel: 0.08 },
};
const KACHEL = 96;
/** Eine Kachel deckt so viele Zellen ab (die Textur wächst mit der Karte) */
export const KACHEL_ZELLEN = 7;

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};

/** Kachelbares Wertrauschen (Gitter wiederholt sich nach KACHEL Bildpunkten) */
function kachelRauschen(x: number, y: number, g: number, saat: number) {
  const n = Math.round(KACHEL / g);
  const fx = x / g;
  const fy = y / g;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const s = (t: number) => t * t * (3 - 2 * t);
  const tx = s(fx - ix);
  const ty = s(fy - iy);
  const w = (a: number, b: number) => hash((((a % n) + n) % n) + saat, (((b % n) + n) % n) - saat * 3);
  const o = w(ix, iy) + (w(ix + 1, iy) - w(ix, iy)) * tx;
  const u = w(ix, iy + 1) + (w(ix + 1, iy + 1) - w(ix, iy + 1)) * tx;
  return o + (u - o) * ty;
}

const kacheln = new Map<string, HTMLCanvasElement>();
/** Texturkachel in der Grundfarbe (einmal je Farbe erzeugt) */
export function texturKachel(art: number, farbe: string): HTMLCanvasElement {
  const k = art + farbe;
  const da = kacheln.get(k);
  if (da) return da;
  const t = TEXTUR[art] ?? { grob: 12, staerke: 0.08, sprenkel: 0.04 };
  const c = leinwand(KACHEL, KACHEL);
  const ctx = c.getContext('2d')!;
  const bild = ctx.createImageData(KACHEL, KACHEL);
  const f = rgb(farbe);
  for (let y = 0; y < KACHEL; y++)
    for (let x = 0; x < KACHEL; x++) {
      const v =
        kachelRauschen(x, y, t.grob, art * 17) * 0.6 + kachelRauschen(x, y, t.grob / 2, art * 31 + 5) * 0.3 + kachelRauschen(x, y, 48, art * 7 + 2) * 0.4;
      let m = 1 + (v - 0.65) * t.staerke * 2;
      if (hash(x * 7 + art, y * 13 - art) < t.sprenkel) m -= t.staerke * 0.8;
      const i = (y * KACHEL + x) * 4;
      bild.data[i] = f[0] * m;
      bild.data[i + 1] = f[1] * m;
      bild.data[i + 2] = f[2] * m;
      bild.data[i + 3] = 255;
    }
  ctx.putImageData(bild, 0, 0);
  kacheln.set(k, c);
  return c;
}

const muster = new WeakMap<CanvasRenderingContext2D, Map<string, CanvasPattern>>();
/** Textur als Füllung auf der Karte (Kachel = KACHEL_ZELLEN Zellen) */
export function texturMuster(ctx: CanvasRenderingContext2D, art: number, farbe: string): CanvasPattern | string {
  let m = muster.get(ctx);
  if (!m) muster.set(ctx, (m = new Map()));
  const k = art + farbe;
  let p = m.get(k);
  if (!p) {
    p = ctx.createPattern(texturKachel(art, farbe), 'repeat') ?? undefined;
    if (!p) return farbe;
    p.setTransform(new DOMMatrix([(KACHEL_ZELLEN * ZELLE) / KACHEL, 0, 0, (KACHEL_ZELLEN * ZELLE) / KACHEL, 0, 0]));
    m.set(k, p);
  }
  return p;
}

/** Wellenzeichen im tiefen Wasser: Fußpunkte (Zellen) im Bereich, fest je Ort */
export function wellen(abstand: Float32Array, b: number, h: number, x0: number, y0: number, x1: number, y1: number) {
  const A = 3.4;
  const aus: { x: number; y: number; s: number }[] = [];
  for (let gy = Math.floor(y0 / A) - 1; gy <= Math.ceil(y1 / A); gy++)
    for (let gx = Math.floor(x0 / A) - 1; gx <= Math.ceil(x1 / A); gx++) {
      if (hash(gx * 5 + 3, gy * 7 - 1) > 0.55) continue;
      const x = (gx + (gy & 1 ? 0.5 : 0) + 0.5 + (hash(gx, gy + 9) - 0.5) * 0.6) * A;
      const y = (gy + 0.5 + (hash(gy - 4, gx) - 0.5) * 0.6) * A;
      const cx = Math.floor(x);
      const cy = Math.floor(y);
      if (cx < 1 || cy < 1 || cx >= b - 1 || cy >= h - 1) continue;
      if (abstand[cy * b + cx] < 3.5) continue;
      aus.push({ x, y, s: 0.8 + hash(gx + 2, gy - 3) * 0.5 });
    }
  return aus;
}

/** Bodenschatten unter Wald- und Bergzeichen (Einheiten wie die Zeichen: Fuß bei 0, 10 = Zeichenhöhe) */
export const ZEICHEN_SCHATTEN: Record<string, { x: number; rx: number; ry: number } | undefined> = {
  laub: { x: 1.6, rx: 3.8, ry: 1.1 },
  nadel: { x: 1.4, rx: 3.2, ry: 1 },
  dschungel: { x: 1.8, rx: 4.4, ry: 1.2 },
  berg: { x: 2.4, rx: 6.4, ry: 1.4 },
};

