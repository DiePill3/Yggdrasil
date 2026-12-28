// Verlauf der Flüsse und Wege im Kartenmaler (P32): aus den gezeichneten Punkten wird hier – und nur hier – die
// Geometrie für Editor, Vorschau, Export und 3D berechnet. Nichts davon wird gespeichert.
// Ohne Browser lauffähig; Prüffälle: `npm run pruefen:linien`. Farben und Schichten: linienstil.ts.
//
// Verborgenes: Es zählt nur, was in `linien` hineingegeben wird. Spieler bekommen Daten ohne „nur DM“ (sichtbarkeit.mjs),
// ausgeblendete Ebenen fallen in `verlaeufe` weg – so entsteht aus Unsichtbarem weder Mündung noch Kreuzung noch Brücke.
import { MEER, ZELLE, dekodieren, hash, linienBreite, pfadPunkte } from './kartenmaler.ts';
import type { Bruecke, KarteDaten, Linie, LinienArt } from './kartenmaler.ts';
import { HOEHE, hoeheBei } from './hoehenfeld.ts';

/** Untergrund, wenn das Gelände ausgeblendet ist */
export const OHNE_GRUND = 255;

/** Wie eine Linie endet: frei im Land, im Wasser, in einer anderen Linie, am Kartenrand */
export type EndArt = 'frei' | 'wasser' | 'linie' | 'rand';

/** Zusammenhängendes Stück an Land; an einer offenen Seite reicht es als Mündung ins Wasser hinein. */
/** Stellen als Punktnummern mit Bruchteil; links und rechts in Laufrichtung der Punkte */
export interface Kuestenschnitt {
  links: number;
  mitte: number;
  rechts: number;
}

export interface Stueck {
  /** Mündungen (nur Flüsse): wo die gezeichnete Küste Mitte und Ufer schneidet */
  kuesteVon?: Kuestenschnitt;
  kuesteBis?: Kuestenschnitt;
  /** Mittellinie in Zellen, flach x0, y0, x1, y1 … */
  p: number[];
  /** Halbe Breite je Punkt in Zellen */
  halb: number[];
  /** Geländeart je Punkt */
  grund: number[];
  /** Erster und letzter Punkt an Land; davor bzw. danach liegt die Mündung im Wasser */
  von: number;
  bis: number;
}

export interface Verlauf {
  id: string;
  ebene: string;
  art: LinienArt;
  nurDm?: boolean;
  name?: string;
  /** Größte Breite in Bildpunkten bei Zoom 1 (linienBreite) */
  breite: number;
  /** Mittellinie in Zellen; bei Flüssen von der Quelle zur Mündung */
  p: number[];
  halb: number[];
  /** Punkt liegt im Meer oder See */
  nass: boolean[];
  /** Gegen die Zeichenrichtung (Fluss von der Mündung her gezeichnet) */
  umgedreht: boolean;
  anfang: EndArt;
  ende: EndArt;
  stuecke: Stueck[];
  /** Strecken im Wasser (Mittellinie) */
  wasser: number[][];
}

export interface LinienFeld {
  b: number;
  h: number;
  /** null = Gelände ausgeblendet */
  raster: Uint8Array | null;
}

const klemmen = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const weich = (v: number) => {
  const t = klemmen(v);
  return t * t * (3 - 2 * t);
};

/** Feste Zahl aus der Kennung; ohne Kennung aus der Lage */
export function saatVon(l: Pick<Linie, 'id' | 'punkte'>): number {
  const s = l.id ? String(l.id) : l.punkte.slice(0, 4).join(';');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) % 100003;
}

/** Weiches Rauschen −1…1 entlang einer Strecke */
function wogen(t: number, saat: number) {
  const i = Math.floor(t);
  const a = hash(i, saat);
  return (a + (hash(i + 1, saat) - a) * weich(t - i)) * 2 - 1;
}

const laenge = (p: number[]) => {
  let s = 0;
  for (let i = 2; i < p.length; i += 2) s += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
  return s;
};

/** Gleichmäßige Abstände (etwa `schritt` Zellen); Anfang und Ende bleiben genau erhalten. */
export function gleichmaessig(p: number[], schritt: number): number[] {
  const L = laenge(p);
  if (p.length < 4 || L < 1e-6) return p.slice(0, 2);
  const n = Math.max(2, Math.round(L / schritt));
  const aus = [p[0], p[1]];
  const d = L / n;
  let ziel = d;
  let s = 0;
  for (let i = 2; i < p.length && aus.length < n * 2; i += 2) {
    const dx = p[i] - p[i - 2];
    const dy = p[i + 1] - p[i - 1];
    const l = Math.hypot(dx, dy);
    while (l > 0 && ziel <= s + l && aus.length < n * 2) {
      const t = (ziel - s) / l;
      aus.push(p[i - 2] + dx * t, p[i - 1] + dy * t);
      ziel += d;
    }
    s += l;
  }
  aus.push(p[p.length - 2], p[p.length - 1]);
  return aus;
}

const umdrehen = (p: number[]) => {
  const aus: number[] = [];
  for (let i = p.length - 2; i >= 0; i -= 2) aus.push(p[i], p[i + 1]);
  return aus;
};

/** Zittern der Hand herausnehmen, Enden bleiben */
function beruhigen(p: number[], durchgaenge: number) {
  let a = p;
  for (let d = 0; d < durchgaenge; d++) {
    const b = a.slice();
    for (let i = 2; i < a.length - 2; i++) b[i] = a[i - 2] * 0.25 + a[i] * 0.5 + a[i + 2] * 0.25;
    a = b;
  }
  return a;
}

/** Größte seitliche Abweichung eines Flusses vom gezeichneten Verlauf (Zellen) */
export const maeanderWeite = (breitePx: number) => Math.min(0.8, 0.28 + (breitePx / ZELLE) * 0.4);

function maeandern(p: number[], breitePx: number, saat: number, rueckwaerts: boolean) {
  const n = p.length / 2;
  const L = laenge(p);
  if (n < 4) return p;
  const A = maeanderWeite(breitePx);
  const welle = 1.9 + (breitePx / ZELLE) * 2.2;
  const aus = p.slice();
  for (let i = 1; i < n - 1; i++) {
    const s = (L * i) / (n - 1);
    // immer vom gezeichneten Anfang aus zählen, damit der Entwurf beim Weiterzeichnen ruhig bleibt
    const t = (rueckwaerts ? L - s : s) / welle;
    const rand = Math.min(1, s / 2, (L - s) / 2);
    const v = (wogen(t, saat) * 0.72 + wogen(t * 2.3 + 17, saat + 5) * 0.28) * A * rand * (rueckwaerts ? -1 : 1);
    const dx = p[i * 2 + 2] - p[i * 2 - 2];
    const dy = p[i * 2 + 3] - p[i * 2 - 1];
    const l = Math.hypot(dx, dy) || 1;
    aus[i * 2] -= (dy / l) * v;
    aus[i * 2 + 1] += (dx / l) * v;
  }
  return aus;
}

/** Nächster Punkt auf einem Linienzug */
function naechster(p: number[], x: number, y: number) {
  let best = Infinity;
  let bi = 0;
  let bt = 0;
  for (let i = 0; i < p.length - 2; i += 2) {
    const dx = p[i + 2] - p[i];
    const dy = p[i + 3] - p[i + 1];
    const t = klemmen(((x - p[i]) * dx + (y - p[i + 1]) * dy) / (dx * dx + dy * dy || 1));
    const ex = p[i] + dx * t - x;
    const ey = p[i + 1] + dy * t - y;
    const d = ex * ex + ey * ey;
    if (d < best) {
      best = d;
      bi = i / 2;
      bt = t;
    }
  }
  return { d: Math.sqrt(best), i: bi, t: bt, x: p[bi * 2] + (p[bi * 2 + 2] - p[bi * 2]) * bt, y: p[bi * 2 + 1] + (p[bi * 2 + 3] - p[bi * 2 + 1]) * bt };
}

/** Schnitt der Strecken a–b und c–d: Anteil t auf a–b und u auf c–d oder null */
function schnitt(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number) {
  const rx = bx - ax;
  const ry = by - ay;
  const sx = dx - cx;
  const sy = dy - cy;
  const nenner = rx * sy - ry * sx;
  if (Math.abs(nenner) < 1e-9) return null;
  const t = ((cx - ax) * sy - (cy - ay) * sx) / nenner;
  const u = ((cx - ax) * ry - (cy - ay) * rx) / nenner;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { t, u } : null;
}

interface Roh {
  l: Linie;
  p: number[];
  /** größte halbe Breite */
  H: number;
  schritt: number;
  kasten: [number, number, number, number];
  saat: number;
  umgedreht: boolean;
}

/** Berührt das Ende (x, y) eine andere Linie? `ende` = dort ist auch deren Ende, sonst ihre Mitte */
function anschluss(alle: Roh[], ich: number, x: number, y: number, spiel: number) {
  let best: { j: number; d: number; ende: 0 | 1 | null } | null = null;
  for (let j = 0; j < alle.length; j++) {
    const o = alle[j];
    if (j === ich) continue;
    const r = o.H + spiel;
    if (x < o.kasten[0] - r || y < o.kasten[1] - r || x > o.kasten[2] + r || y > o.kasten[3] + r) continue;
    const q = naechster(o.p, x, y);
    if (q.d > r) continue;
    const n = o.p.length;
    const nah = Math.min(1.2, (laenge(o.p) || 1) / 3);
    const a = Math.hypot(q.x - o.p[0], q.y - o.p[1]);
    const b = Math.hypot(q.x - o.p[n - 2], q.y - o.p[n - 1]);
    const ende = a < nah && a <= b ? 0 : b < nah ? 1 : null;
    // Mitte einer Linie geht vor deren Ende
    if (!best || (best.ende !== null && ende === null) || ((best.ende === null) === (ende === null) && q.d < best.d)) best = { j, d: q.d, ende };
  }
  return best;
}

/** Höchstens so viele Zellen hinter der Mitte der anderen Linie gelten als Überstand, mehr ist eine Kreuzung */
const UEBERSTAND = 2.5;

/** Endet die Linie `p` kurz hinter einer anderen? Wie beim Zeichnen von Hand üblich ist dann eine Einmündung gemeint */
function ueberstand(alle: Roh[], ich: number, p: number[]) {
  const hoechstens = laenge(p) * 0.35;
  let best: { j: number; d: number; ende: null } | null = null;
  alle.forEach((o, j) => {
    if (j === ich) return;
    const grenze = Math.min(hoechstens, UEBERSTAND + o.H);
    let s = 0;
    for (let i = p.length - 4; i >= 0 && s < (best?.d ?? grenze); i -= 2) {
      const [ax, ay, bx, by] = [p[i], p[i + 1], p[i + 2], p[i + 3]];
      const l = Math.hypot(bx - ax, by - ay);
      const [x0, y0, x1, y1] = o.kasten;
      if (Math.max(ax, bx) >= x0 && Math.min(ax, bx) <= x1 && Math.max(ay, by) >= y0 && Math.min(ay, by) <= y1) {
        let nah = -1;
        for (let k = 0; k < o.p.length - 2; k += 2) nah = Math.max(nah, schnitt(ax, ay, bx, by, o.p[k], o.p[k + 1], o.p[k + 2], o.p[k + 3])?.t ?? -1);
        const d = s + l * (1 - nah);
        if (nah >= 0) {
          if (d <= grenze && (!best || d < best.d)) best = { j, d, ende: null };
          break;
        }
      }
      s += l;
    }
  });
  return best as { j: number; d: number; ende: null } | null;
}

/** Letztes Stück an die Linie `ziel` anschließen: Überstand abschneiden, im Bogen in deren Mitte einlaufen */
function einmuenden(p: number[], ziel: number[], zielHalb: number, voraus: number, schritt: number): number[] {
  let q = p;
  // Übers Ziel hinaus gezeichnet: am ersten Schnitt auf den letzten Zellen kappen
  let rest = 0;
  for (let i = q.length - 4; i >= 0 && rest < zielHalb + UEBERSTAND + 1; i -= 2) {
    let kappen = -1;
    for (let j = 0; j < ziel.length - 2; j += 2) {
      const s = schnitt(q[i], q[i + 1], q[i + 2], q[i + 3], ziel[j], ziel[j + 1], ziel[j + 2], ziel[j + 3]);
      if (s && (kappen < 0 || s.t < kappen)) kappen = s.t;
    }
    rest += Math.hypot(q[i + 2] - q[i], q[i + 3] - q[i + 1]);
    if (kappen >= 0) {
      q = [...q.slice(0, i + 2), q[i] + (q[i + 2] - q[i]) * kappen, q[i + 1] + (q[i + 3] - q[i + 1]) * kappen];
      break;
    }
  }
  const e = naechster(ziel, q[q.length - 2], q[q.length - 1]);
  // Zielpunkt etwas stromabwärts, damit der Zulauf schräg einmündet
  let zi = e.i;
  let weg = voraus;
  let zx = e.x;
  let zy = e.y;
  while (weg > 0 && zi < ziel.length / 2 - 1) {
    const nx = ziel[zi * 2 + 2];
    const ny = ziel[zi * 2 + 3];
    const l = Math.hypot(nx - zx, ny - zy);
    if (l > weg) {
      zx += ((nx - zx) * weg) / l;
      zy += ((ny - zy) * weg) / l;
      break;
    }
    weg -= l;
    zx = nx;
    zy = ny;
    zi++;
  }
  // Platz für den Bogen schaffen (höchstens die halbe Linie)
  const mind = Math.max(2, Math.floor(q.length / 4) * 2);
  let k = q.length;
  while (k > mind && Math.hypot(q[k - 2] - e.x, q[k - 1] - e.y) < zielHalb + voraus) k -= 2;
  const aus = q.slice(0, k);
  const ax = aus[k - 2];
  const ay = aus[k - 1];
  const n = Math.max(2, Math.ceil(Math.hypot(zx - ax, zy - ay) / schritt));
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    if (voraus > 0) aus.push(u * u * ax + 2 * u * t * e.x + t * t * zx, u * u * ay + 2 * u * t * e.y + t * t * zy);
    else aus.push(ax + (zx - ax) * t, ay + (zy - ay) * t);
  }
  return aus;
}

const artBei = (f: LinienFeld, x: number, y: number) =>
  f.raster ? f.raster[klemmen(Math.floor(y), 0, f.h - 1) * f.b + klemmen(Math.floor(x), 0, f.b - 1)] : OHNE_GRUND;

/** Nächste Stelle im Wasser höchstens `r` Zellen entfernt */
function wasserNahe(f: LinienFeld, x: number, y: number, r: number) {
  if (!f.raster) return null;
  let best: { x: number; y: number; d: number } | null = null;
  for (let cy = Math.max(0, Math.floor(y - r)); cy <= Math.min(f.h - 1, Math.floor(y + r)); cy++)
    for (let cx = Math.max(0, Math.floor(x - r)); cx <= Math.min(f.b - 1, Math.floor(x + r)); cx++) {
      if (f.raster[cy * f.b + cx] !== MEER) continue;
      const nx = klemmen(x, cx + 0.1, cx + 0.9);
      const ny = klemmen(y, cy + 0.1, cy + 0.9);
      const d = Math.hypot(nx - x, ny - y);
      if (d <= r && (!best || d < best.d)) best = { x: nx, y: ny, d };
    }
  return best;
}

/** Größe des Gewässers an einer Stelle (Zellen), gedeckelt – unterscheidet See und Meer */
function gewaesserGroesse(f: LinienFeld, x: number, y: number) {
  const start = Math.floor(y) * f.b + Math.floor(x);
  const r = f.raster!;
  const da = new Set([start]);
  const stapel = [start];
  while (stapel.length && da.size < 6000) {
    const i = stapel.pop()!;
    const cx = i % f.b;
    for (const j of [cx > 0 ? i - 1 : -1, cx < f.b - 1 ? i + 1 : -1, i - f.b, i + f.b])
      if (j >= 0 && j < r.length && r[j] === MEER && !da.has(j)) {
        da.add(j);
        stapel.push(j);
      }
  }
  return da.size;
}

/** Von einer Stelle am Ufer weiter ins offene Wasser: Punkte in Richtung der umliegenden Wasserzellen */
function hinaus(f: LinienFeld, x: number, y: number): number[] {
  const R = 2.5;
  let sx = 0;
  let sy = 0;
  for (let cy = Math.max(0, Math.floor(y - R)); cy <= Math.min(f.h - 1, Math.floor(y + R)); cy++)
    for (let cx = Math.max(0, Math.floor(x - R)); cx <= Math.min(f.b - 1, Math.floor(x + R)); cx++)
      if (f.raster![cy * f.b + cx] === MEER) {
        sx += cx + 0.5 - x;
        sy += cy + 0.5 - y;
      }
  const l = Math.hypot(sx, sy);
  if (l < 1) return []; // ringsum Wasser: schon weit genug draußen
  const aus: number[] = [];
  for (let s = 0.5; s <= 1.6; s += 0.5) aus.push(x + (sx / l) * s, y + (sy / l) * s);
  return aus;
}

/** Das Ende `p` ins offene Wasser weiterführen: ohne Knick und mit gleichmäßigen Punkten */
function auslaufen(f: LinienFeld, p: number[], ziel: { x: number; y: number; d: number }): number[] {
  const k = Math.max(0, p.length - 10);
  const ende = [...p.slice(k), ...(ziel.d > 0 ? [ziel.x, ziel.y] : []), ...hinaus(f, ziel.x, ziel.y)];
  return [...p.slice(0, k), ...beruhigen(gleichmaessig(ende, 0.5), 5)];
}

const NAHES_WASSER = 0.9;

/** Muss der Fluss umgedreht werden, damit er von der Quelle zur Mündung läuft? */
function verkehrt(alle: Roh[], i: number, f: LinienFeld): boolean {
  const { p } = alle[i];
  const n = p.length;
  const wert = (x: number, y: number) => {
    if (wasserNahe(f, x, y, NAHES_WASSER)) return 3;
    const a = anschluss(alle, i, x, y, 0.6) ?? ueberstand(alle, i, x === p[0] && y === p[1] ? umdrehen(p) : p);
    if (a && a.ende === null) return 2;
    return x < 0.6 || y < 0.6 || x > f.b - 0.6 || y > f.h - 0.6 ? 1 : 0;
  };
  const a = wert(p[0], p[1]);
  const b = wert(p[n - 2], p[n - 1]);
  if (a === 3 && b === 3) {
    const wa = wasserNahe(f, p[0], p[1], NAHES_WASSER)!;
    const wb = wasserNahe(f, p[n - 2], p[n - 1], NAHES_WASSER)!;
    return gewaesserGroesse(f, wa.x, wa.y) > gewaesserGroesse(f, wb.x, wb.y);
  }
  if (Math.max(a, b) >= 2 && a !== b) return a > b;
  // Sonst fließt Wasser bergab
  if (f.raster) {
    const gefaelle = HOEHE[artBei(f, p[n - 2], p[n - 1])] - HOEHE[artBei(f, p[0], p[1])];
    if (Math.abs(gefaelle) > 0.4) return gefaelle > 0;
  }
  return a > b;
}

/** Landanteil an einer Stelle, weich zwischen den Zellmitten – unter 0,35 liegt sie hinter der gezeichneten Küste */
function landAnteil(f: LinienFeld, x: number, y: number) {
  const gx = Math.floor(x - 0.5);
  const gy = Math.floor(y - 0.5);
  const tx = x - 0.5 - gx;
  const ty = y - 0.5 - gy;
  const land = (i: number, j: number) => (artBei(f, i + 0.5, j + 0.5) === MEER ? 0 : 1);
  return (land(gx, gy) * (1 - tx) + land(gx + 1, gy) * tx) * (1 - ty) + (land(gx, gy + 1) * (1 - tx) + land(gx + 1, gy + 1) * tx) * ty;
}

/** Punkt neben der Mittellinie an einer Stelle mit Bruchteil; `seite` −1 = links, 0 = Mitte, 1 = rechts */
export function uferPunkt(p: number[], halb: number[], stelle: number, seite: number): [number, number] {
  const m = halb.length;
  const i = klemmen(Math.floor(stelle), 0, m - 2);
  const t = stelle - i;
  const a = Math.max(0, i - 1) * 2;
  const b = Math.min(m - 1, i + 2) * 2;
  const dx = p[b] - p[a];
  const dy = p[b + 1] - p[a + 1];
  const l = Math.hypot(dx, dy) || 1;
  const h = (halb[i] + (halb[i + 1] - halb[i]) * t) * seite;
  return [p[i * 2] + (p[i * 2 + 2] - p[i * 2]) * t - (dy / l) * h, p[i * 2 + 1] + (p[i * 2 + 3] - p[i * 2 + 1]) * t + (dx / l) * h];
}

/** Zerlegt den Verlauf in Stücke an Land (mit Mündungen) und Strecken im Wasser */
function zerlegen(p: number[], halb: number[], nass: boolean[], f: LinienFeld, art: LinienArt) {
  const n = halb.length;
  const s = [0];
  for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]));
  const laeufe: { nass: boolean; von: number; bis: number }[] = [];
  for (let i = 0; i < n; i++) {
    const l = laeufe[laeufe.length - 1];
    if (l && l.nass === nass[i]) l.bis = i;
    else laeufe.push({ nass: nass[i], von: i, bis: i });
  }
  // Pfützen und Klippen unter einer halben Zelle unterbrechen die Linie nicht
  for (let k = 1; k < laeufe.length - 1; k++)
    if (s[laeufe[k].bis] - s[laeufe[k].von] < 0.5) {
      laeufe[k - 1].bis = laeufe[k + 1].bis;
      laeufe.splice(k, 2);
      k--;
    }
  const stuecke: Stueck[] = [];
  const wasser: number[][] = [];
  const weite = art === 'fluss' ? 2.6 : 0.25;
  laeufe.forEach((l, k) => {
    if (l.nass) {
      const a = Math.max(0, l.von - 1);
      const b = Math.min(n - 1, l.bis + 1);
      if (b > a) wasser.push(p.slice(a * 2, b * 2 + 2));
      return;
    }
    const st: Stueck = { p: p.slice(l.von * 2, l.bis * 2 + 2), halb: halb.slice(l.von, l.bis + 1), grund: [], von: 0, bis: l.bis - l.von };
    // Mündungen: dem Verlauf ins Wasser folgen, notfalls geradeaus weiter
    const verlaengern = (vorn: boolean) => {
      const q: number[] = [];
      const r = vorn ? -1 : 1;
      let i = vorn ? l.von : l.bis;
      const kante = i;
      while (i + r >= 0 && i + r < n && Math.abs(s[i] - s[kante]) < weite) {
        i += r;
        q.push(p[i * 2], p[i * 2 + 1]);
      }
      let rest = weite - Math.abs(s[i] - s[kante]);
      const j = klemmen(i - 2 * r, 0, n - 1);
      const dx = p[i * 2] - p[j * 2];
      const dy = p[i * 2 + 1] - p[j * 2 + 1];
      const d = Math.hypot(dx, dy) || 1;
      let [x, y] = [p[i * 2], p[i * 2 + 1]];
      while (rest > 0.05 && art === 'fluss') {
        const w = Math.min(0.5, rest);
        x += (dx / d) * w;
        y += (dy / d) * w;
        q.push(x, y);
        rest -= w;
      }
      return q;
    };
    if (k < laeufe.length - 1) {
      const q = verlaengern(false);
      st.p.push(...q);
      for (let i = 0; i < q.length; i += 2) st.halb.push(halb[l.bis]);
    }
    if (k > 0) {
      const q = umdrehen(verlaengern(true));
      st.p = [...q, ...st.p];
      st.halb = [...new Array<number>(q.length / 2).fill(halb[l.von]), ...st.halb];
      st.von += q.length / 2;
      st.bis += q.length / 2;
    }
    const m = st.halb.length;
    if (m < 2) return;
    // Trichter: zum Wasser hin weiter
    if (art === 'fluss') {
      const t = [0];
      for (let i = 1; i < m; i++) t.push(t[i - 1] + Math.hypot(st.p[i * 2] - st.p[i * 2 - 2], st.p[i * 2 + 1] - st.p[i * 2 - 1]));
      const offen = (kante: number, r: number) => {
        for (let i = 0; i < m; i++) st.halb[i] *= 1 + 0.8 * weich(((t[i] - t[kante]) * r + 1.6) / 2.2);
      };
      if (k < laeufe.length - 1) offen(st.bis, 1);
      if (k > 0) offen(st.von, -1);
      // Wo Mitte und beide Ufer die gezeichnete Küste erreichen: dort endet der Fluss, schräg wie das Ufer
      const kueste = (kante: number, r: number): Kuestenschnitt => {
        const schnittBei = (seite: number) => {
          const ab = klemmen(kante - r * 2, 0, m - 1);
          const letzte = klemmen(kante + r * 3, 0, m - 1);
          for (let x = ab; r > 0 ? x <= letzte : x >= letzte; x += r * 0.1) if (landAnteil(f, ...uferPunkt(st.p, st.halb, x, seite)) < 0.35) return x;
          return klemmen(kante + r, 0, m - 1);
        };
        const mitte = schnittBei(0);
        const nah = (x: number) => klemmen(x, Math.max(0, mitte - 2.5), Math.min(m - 1, mitte + 2.5));
        return { links: nah(schnittBei(-1)), mitte, rechts: nah(schnittBei(1)) };
      };
      if (k < laeufe.length - 1) st.kuesteBis = kueste(st.bis, 1);
      if (k > 0) st.kuesteVon = kueste(st.von, -1);
    }
    let letzter = OHNE_GRUND;
    const anzahl = st.halb.length;
    for (let i = 0; i < anzahl; i++) {
      const v = artBei(f, st.p[i * 2], st.p[i * 2 + 1]);
      if (v !== MEER) letzter = v;
      st.grund.push(v === MEER ? letzter : v);
    }
    // Anfang im Wasser: erste Landart übernehmen
    const erste = st.grund.find((v) => v !== OHNE_GRUND) ?? OHNE_GRUND;
    if (f.raster) for (let i = 0; i < anzahl && st.grund[i] === OHNE_GRUND; i++) st.grund[i] = erste;
    stuecke.push(st);
  });
  return { stuecke, wasser };
}

/**
 * Verläufe aller sichtbaren Flüsse und Wege, in der Reihenfolge von `d.linien`.
 * `raster` darf übergeben werden, wenn es schon dekodiert vorliegt.
 */
export function verlaeufe(
  d: Pick<KarteDaten, 'breite' | 'hoehe' | 'gelaende' | 'gelaendeSichtbar' | 'ebenen' | 'linien'>,
  raster?: Uint8Array | null,
): Verlauf[] {
  const sichtbar = new Set(d.ebenen.filter((e) => e.sichtbar).map((e) => e.id));
  const n = d.breite * d.hoehe;
  const linien = d.linien.filter((l) => sichtbar.has(l.ebene) && Array.isArray(l.punkte) && l.punkte.length >= 4 && l.punkte.every(Number.isFinite));
  if (!linien.length) return [];
  const f: LinienFeld = { b: d.breite, h: d.hoehe, raster: d.gelaendeSichtbar ? (raster && raster.length === n ? raster : dekodieren(d.gelaende, n)) : null };
  const teil = (art: LinienArt) => {
    const alle = linien.filter((l) => l.art === art).map(roh).filter((r) => r.p.length >= 4);
    return art === 'fluss' ? flussVerlaeufe(alle, f) : wegVerlaeufe(alle, f);
  };
  const nachId = new Map([...teil('fluss'), ...teil('weg')].map((v) => [v.l, v.v]));
  return linien.flatMap((l) => nachId.get(l) ?? []);
}

/** Vorbereitung je Linie; hängt nur von ihr selbst ab und wird deshalb je Objekt behalten (Ziehen anderer Linien) */
const rohSpeicher = new WeakMap<Linie, Roh>();
function roh(l: Linie): Roh {
  const da = rohSpeicher.get(l);
  if (da) return { ...da };
  const px = linienBreite(l) || 1;
  const grob = pfadPunkte(l.punkte, 3);
  const L = laenge(grob);
  const schritt = Math.max(0.5, L / 420);
  const p = beruhigen(gleichmaessig(grob, Math.min(schritt, Math.max(0.05, L / 4))), l.punkte.length > 12 ? 2 : 0);
  const kasten: Roh['kasten'] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 2) {
    kasten[0] = Math.min(kasten[0], p[i]);
    kasten[1] = Math.min(kasten[1], p[i + 1]);
    kasten[2] = Math.max(kasten[2], p[i]);
    kasten[3] = Math.max(kasten[3], p[i + 1]);
  }
  const r: Roh = { l, p, H: px / ZELLE / 2, schritt, kasten, saat: saatVon(l), umgedreht: false };
  rohSpeicher.set(l, r);
  return { ...r };
}

type Fertig = { l: Linie; v: Verlauf };

function fertig(r: Roh, p: number[], halb: number[], f: LinienFeld, anfang: EndArt, ende: EndArt): Fertig {
  const nass = halb.map((_, i) => artBei(f, p[i * 2], p[i * 2 + 1]) === MEER);
  const { l } = r;
  return {
    l,
    v: {
      id: l.id,
      ebene: l.ebene,
      art: l.art,
      ...(l.nurDm ? { nurDm: true } : {}),
      ...(l.name ? { name: l.name } : {}),
      breite: linienBreite(l),
      p,
      halb,
      nass,
      umgedreht: r.umgedreht,
      anfang,
      ende,
      ...zerlegen(p, halb, nass, f, l.art),
    },
  };
}

function flussVerlaeufe(alle: Roh[], f: LinienFeld): Fertig[] {
  const drehen = alle.map((_, i) => verkehrt(alle, i, f));
  alle.forEach((r, i) => {
    r.umgedreht = drehen[i];
    if (drehen[i]) r.p = umdrehen(r.p);
  });
  const aus: (Fertig | undefined)[] = new Array(alle.length);
  const laeuft = new Set<number>();
  const rechnen = (i: number): Fertig | undefined => {
    if (aus[i]) return aus[i];
    if (laeuft.has(i)) return undefined; // Ring aus Zuflüssen: hier nicht anschließen
    laeuft.add(i);
    const r = alle[i];
    const n0 = r.p.length;
    const amRand = (x: number, y: number) => x < 0.6 || y < 0.6 || x > f.b - 0.6 || y > f.h - 0.6;
    const an = anschluss(alle, i, r.p[0], r.p[1], 0.6) ?? ueberstand(alle, i, umdrehen(r.p));
    const zu = anschluss(alle, i, r.p[n0 - 2], r.p[n0 - 1], 0.6) ?? ueberstand(alle, i, r.p);
    let p = maeandern(r.p, linienBreite(r.l), r.saat, r.umgedreht);
    let H = r.H;
    let anfang: EndArt = 'frei';
    let ende: EndArt = 'frei';
    let startHalb: number | null = null;

    const wasserEnde = wasserNahe(f, r.p[n0 - 2], r.p[n0 - 1], NAHES_WASSER);
    if (wasserEnde) {
      ende = 'wasser';
      p = auslaufen(f, p, wasserEnde);
    } else if (zu && zu.ende === null) {
      const o = rechnen(zu.j)?.v;
      if (o) {
        const e = naechster(o.p, p[p.length - 2], p[p.length - 1]);
        H = Math.min(H, Math.max(0.05, o.halb[e.i] * 0.85));
        p = einmuenden(p, o.p, o.halb[e.i], o.halb[e.i] * 2 + 0.5, r.schritt);
        ende = 'linie';
      }
    } else if (zu && zu.ende === 0) ende = 'linie'; // läuft in einer anderen Linie weiter
    else if (amRand(r.p[n0 - 2], r.p[n0 - 1])) ende = 'rand';

    const wasserAnfang = wasserNahe(f, r.p[0], r.p[1], NAHES_WASSER);
    if (wasserAnfang) {
      anfang = 'wasser';
      p = umdrehen(auslaufen(f, umdrehen(p), wasserAnfang));
    } else if (an && an.ende !== 0) {
      // Seitenarm oder Fortsetzung: beginnt in der Mitte bzw. am Ende eines anderen Flusses
      const o = rechnen(an.j)?.v;
      if (o) {
        const e = naechster(o.p, p[0], p[1]);
        startHalb = an.ende === null ? Math.min(H, o.halb[e.i] * 0.85) : o.halb[o.halb.length - 1];
        p = umdrehen(einmuenden(umdrehen(p), umdrehen(o.p), an.ende === null ? o.halb[e.i] : 0, an.ende === null ? o.halb[e.i] * 2 + 0.5 : 0, r.schritt));
        anfang = 'linie';
        if (an.ende === 1) H = Math.max(H, startHalb);
      }
    } else if (amRand(r.p[0], r.p[1])) anfang = 'rand';

    // Breite: an der Quelle schmal, zur Mündung hin voll; kurze Bäche verjüngen sich kaum
    const L = laenge(p);
    const n = p.length / 2;
    const a0 = startHalb !== null ? startHalb / H : anfang === 'frei' ? Math.max(0.3, 1 - L / 22) : anfang === 'wasser' ? 0.75 : 0.65;
    const halb: number[] = [];
    let s = 0;
    for (let k = 0; k < n; k++) {
      if (k) s += Math.hypot(p[k * 2] - p[k * 2 - 2], p[k * 2 + 1] - p[k * 2 - 1]);
      const t = L ? s / L : 0;
      let w = H * (a0 + (1 - a0) * Math.pow(t, 0.75)) * (1 + 0.12 * wogen(s / 1.7, r.saat + 11));
      // Freie Enden laufen spitz aus
      const spitze = Math.min(1.6, L / 3);
      if (anfang === 'frei') w *= 0.35 + 0.65 * weich(s / spitze);
      if (ende === 'frei') w *= 0.3 + 0.7 * weich((L - s) / spitze);
      halb.push(Math.max(0.045, w));
    }
    laeuft.delete(i);
    return (aus[i] = fertig(r, p, halb, f, anfang, ende));
  };
  return alle.map((_, i) => rechnen(i)!);
}

function wegVerlaeufe(alle: Roh[], f: LinienFeld): Fertig[] {
  return alle.map((r, i) => {
    let p = r.p;
    let anfang: EndArt = 'frei';
    let ende: EndArt = 'frei';
    const verbinden = (q: number[]) => {
      const a = anschluss(alle, i, q[q.length - 2], q[q.length - 1], r.H + 0.5) ?? ueberstand(alle, i, q);
      if (!a) return null;
      // Ende an Ende: nur einer der beiden rückt nach
      return a.ende !== null && a.j > i ? q : einmuenden(q, alle[a.j].p, alle[a.j].H, 0, r.schritt);
    };
    const e = verbinden(p);
    if (e) {
      p = e;
      ende = 'linie';
    }
    const v = verbinden(umdrehen(p));
    if (v) {
      p = umdrehen(v);
      anfang = 'linie';
    }
    const n = p.length / 2;
    // Pfade sind ausgetreten und ungleichmäßig, Straßen gerade gebaut
    const unruhe = 0.22 * (1 - weich((r.H * 2 * ZELLE - 3) / 4));
    let s = 0;
    const halb: number[] = [];
    for (let k = 0; k < n; k++) {
      if (k) s += Math.hypot(p[k * 2] - p[k * 2 - 2], p[k * 2 + 1] - p[k * 2 - 1]);
      halb.push(r.H * (1 + unruhe * wogen(s / 0.9, r.saat + 3)));
    }
    return fertig(r, p, halb, f, anfang, ende);
  });
}

// ---------- Pfade ----------

const z1 = (v: number) => Math.round(v * ZELLE * 10) / 10;

/** Glatter offener SVG-Pfad durch die Mitten (Bildpunkte bei Zoom 1) */
export function mittelPfad(p: number[], von = 0, bis = p.length / 2 - 1): string {
  if (bis <= von) return '';
  let d = `M${z1(p[von * 2])} ${z1(p[von * 2 + 1])}`;
  for (let i = von + 1; i < bis; i++) d += `Q${z1(p[i * 2])} ${z1(p[i * 2 + 1])} ${z1((p[i * 2] + p[i * 2 + 2]) / 2)} ${z1((p[i * 2 + 1] + p[i * 2 + 3]) / 2)}`;
  return d + `L${z1(p[bis * 2])} ${z1(p[bis * 2 + 1])}`;
}

/**
 * Umriss eines Bandes mit wechselnder Breite als geschlossener SVG-Pfad, immer im Uhrzeigersinn – so lassen sich
 * mehrere Bänder in einen Pfad legen (Füllregel nonzero) und verschmelzen ohne Naht.
 */
export function bandPfad(p: number[], halb: (i: number) => number, von: number, bis: number, rundVon: boolean, rundBis: boolean, schritt = 1, kuesteVon?: Kuestenschnitt, kuesteBis?: Kuestenschnitt): string {
  if (bis <= von) return '';
  const idx: number[] = [];
  for (let i = von; i < bis; i += schritt) idx.push(i);
  idx.push(bis);
  const m = idx.length;
  const oben: number[] = [];
  const unten: number[] = [];
  for (let k = 0; k < m; k++) {
    const i = idx[k];
    const a = idx[Math.max(0, k - 1)];
    const b = idx[Math.min(m - 1, k + 1)];
    const dx = p[b * 2] - p[a * 2];
    const dy = p[b * 2 + 1] - p[a * 2 + 1];
    const l = Math.hypot(dx, dy) || 1;
    const h = halb(i);
    let ho = h;
    let hu = h;
    if (k > 0 && k < m - 1) {
      // Innenseite enger Kurven nicht über den Krümmungsmittelpunkt hinaus versetzen
      const ax = p[i * 2] - p[a * 2];
      const ay = p[i * 2 + 1] - p[a * 2 + 1];
      const bx = p[b * 2] - p[i * 2];
      const by = p[b * 2 + 1] - p[i * 2 + 1];
      const w = Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
      const radius = l / 2 / (Math.abs(w) || 1e-9);
      if (w > 0) hu = Math.min(h, radius);
      else ho = Math.min(h, radius);
    }
    const nx = -dy / l;
    const ny = dx / l;
    oben.push(p[i * 2] - nx * ho, p[i * 2 + 1] - ny * ho);
    unten.push(p[i * 2] + nx * hu, p[i * 2 + 1] + ny * hu);
  }
  if (kuesteVon || kuesteBis) {
    // Mündung: jede Seite endet an ihrer eigenen Stelle, dazwischen ein flacher Bogen durch die Mitte
    const stelle = (x: number) => klemmen(x, von, bis);
    const teil = (seite: number[], a: number, b: number) => {
      const bei = (x: number) => {
        let k = 0;
        while (k < m - 2 && idx[k + 1] < x) k++;
        const t = klemmen((x - idx[k]) / (idx[k + 1] - idx[k]));
        return [0, 1].map((c) => seite[k * 2 + c] + (seite[k * 2 + 2 + c] - seite[k * 2 + c]) * t);
      };
      const aus = bei(a);
      for (let k = 0; k < m; k++) if (idx[k] > a + 0.05 && idx[k] < b - 0.05) aus.push(seite[k * 2], seite[k * 2 + 1]);
      aus.push(...bei(b));
      return aus;
    };
    const o = teil(oben, stelle(kuesteVon?.links ?? von), stelle(kuesteBis?.links ?? bis));
    const u = umdrehen(teil(unten, stelle(kuesteVon?.rechts ?? von), stelle(kuesteBis?.rechts ?? bis)));
    const bogen = (x: number, ax: number, ay: number, bx: number, by: number) => {
      const [mx, my] = uferPunkt(p, new Array(p.length / 2).fill(0), stelle(x), 0);
      return `Q${z1(2 * mx - (ax + bx) / 2)} ${z1(2 * my - (ay + by) / 2)} ${z1(bx)} ${z1(by)}`;
    };
    const n = o.length;
    const w = u.length;
    const rund = (r: number, x: number, y: number) => `A${z1(r)} ${z1(r)} 0 0 1 ${z1(x)} ${z1(y)}`;
    return (
      mittelPfad(o) +
      (kuesteBis ? bogen(kuesteBis.mitte, o[n - 2], o[n - 1], u[0], u[1]) : rundBis ? rund(halb(bis), u[0], u[1]) : `L${z1(u[0])} ${z1(u[1])}`) +
      mittelPfad(u).replace(/^M[^QL]*/, '') +
      (kuesteVon ? bogen(kuesteVon.mitte, u[w - 2], u[w - 1], o[0], o[1]) : rundVon ? rund(halb(von), o[0], o[1]) : '') +
      'Z'
    );
  }
  const zurueck = umdrehen(unten);
  const rb = z1(halb(bis));
  const rv = z1(halb(von));
  const e = `${z1(zurueck[0])} ${z1(zurueck[1])}`;
  const a = `${z1(oben[0])} ${z1(oben[1])}`;
  return mittelPfad(oben) + (rundBis ? `A${rb} ${rb} 0 0 1 ${e}` : `L${e}`) + mittelPfad(zurueck).replace(/^M[^QL]*/, '') + (rundVon ? `A${rv} ${rv} 0 0 1 ${a}Z` : 'Z');
}

// ---------- Umgebung: Platz für Bäume, Täler in 3D ----------

/** Liegt an (x, y) ein Fluss oder Weg? Dort stehen keine Bäume, Berge und Grasbüschel. */
export function belegt(liste: Verlauf[], b: number, h: number): (x: number, y: number) => boolean {
  if (!liste.length) return () => false;
  const R = 3;
  const w = b * R;
  const hh = h * R;
  const g = new Uint8Array(w * hh);
  for (const v of liste)
    for (const s of v.stuecke)
      for (let i = s.von; i <= s.bis; i++) {
        const r = (s.halb[i] + 0.06) * R;
        const x = s.p[i * 2] * R;
        const y = s.p[i * 2 + 1] * R;
        for (let cy = Math.max(0, Math.floor(y - r)); cy <= Math.min(hh - 1, Math.floor(y + r)); cy++)
          for (let cx = Math.max(0, Math.floor(x - r)); cx <= Math.min(w - 1, Math.floor(x + r)); cx++) g[cy * w + cx] = 1;
      }
  return (x, y) => x >= 0 && y >= 0 && x < b && y < h && g[Math.floor(y * R) * w + Math.floor(x * R)] === 1;
}

/** Tiefster Einschnitt eines Flusses ins Gelände (Zellbreiten bei Überhöhung 1) */
export const TAL_MAX = 0.9;
const TAL_BODEN = 0.04;

/**
 * Höhenfeld mit Flusstälern (3D): Das Flussbett fällt von der Quelle zur Mündung nie an und liegt leicht unter dem Ufer.
 * Land bleibt über dem Wasserspiegel, sonst stünde das Meer im Tal.
 */
export function mitTaelern(feld: Float32Array, b: number, h: number, liste: Verlauf[]): Float32Array {
  const aus = feld.slice();
  const W = b + 1;
  for (const v of liste) {
    if (v.art !== 'fluss') continue;
    let bett = Infinity;
    for (const s of v.stuecke)
      for (let i = s.von; i <= s.bis; i++) {
        const x = s.p[i * 2];
        const y = s.p[i * 2 + 1];
        bett = Math.min(bett, hoeheBei(feld, b, h, x, y));
        const ziel = bett - 0.05 - s.halb[i] * 0.25;
        const r = s.halb[i] + 1.5;
        for (let j = Math.max(0, Math.ceil(y - r)); j <= Math.min(h, Math.floor(y + r)); j++)
          for (let k = Math.max(0, Math.ceil(x - r)); k <= Math.min(b, Math.floor(x + r)); k++) {
            const q = j * W + k;
            const alt = feld[q];
            if (alt <= TAL_BODEN) continue;
            const t = 1 - weich((Math.hypot(k - x, j - y) - s.halb[i] - 0.4) / 1.1);
            const neu = Math.max(TAL_BODEN, alt - TAL_MAX, alt + (ziel - alt) * t);
            if (neu < aus[q]) aus[q] = neu;
          }
      }
  }
  return aus;
}

// ---------- Brücken (N9) ----------
// Werden aus Wegen, Flüssen und Meer-Zellen berechnet und nie gespeichert.

/**
 * Brücken, wo Wege Flüsse kreuzen oder über Meer führen; nur sichtbare Ebenen.
 * `liste` = schon berechnete Verläufe derselben Daten.
 */
export function bruecken(d: KarteDaten, raster?: Uint8Array | null, liste?: Verlauf[]): Bruecke[] {
  if (d.brueckenAus || !d.linien.some((l) => l.art === 'weg')) return [];
  const B = d.breite;
  const H = d.hoehe;
  // Meer zählt nur, wenn das Gelände zu sehen ist
  const r = d.gelaendeSichtbar ? (raster && raster.length === B * H ? raster : dekodieren(d.gelaende, B * H)) : null;
  const alle = liste ?? verlaeufe(d, r);
  const fluesse = alle.filter((v) => v.art === 'fluss');
  const meer = (x: number, y: number) => {
    if (!r) return false;
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    return cx >= 0 && cy >= 0 && cx < B && cy < H && r[cy * B + cx] === MEER;
  };
  // Umgebungen der Flussstücke, damit nicht jeder Weg gegen jeden Fluss geprüft wird
  const kaesten = fluesse.flatMap((v) =>
    v.stuecke.map((s) => {
      let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = 0; i < s.p.length; i += 2) {
        x0 = Math.min(x0, s.p[i]);
        x1 = Math.max(x1, s.p[i]);
        y0 = Math.min(y0, s.p[i + 1]);
        y1 = Math.max(y1, s.p[i + 1]);
      }
      return { s, x0, y0, x1, y1 };
    }),
  );
  const aus: Bruecke[] = [];

  for (const w of alle.filter((v) => v.art === 'weg')) {
    const { p } = w;
    const n = p.length / 2;
    const basis = { breite: w.breite + 3, ebene: w.ebene, nurDm: w.nurDm };

    // 1. Wegstücke über Meer: in kleinen Schritten abtasten (von/bis = Weglänge in Zellen)
    const strecken: { von: number; bis: number; punkte: number[] }[] = [];
    let lauf: { von: number; punkte: number[] } | null = null;
    let s = 0;
    for (let i = 0; i < n - 1; i++) {
      const ax = p[i * 2];
      const ay = p[i * 2 + 1];
      const sx = p[i * 2 + 2] - ax;
      const sy = p[i * 2 + 3] - ay;
      const len = Math.hypot(sx, sy);
      const k = Math.max(1, Math.ceil(len / 0.2));
      for (let j = i === 0 ? 0 : 1; j <= k; j++) {
        const t = j / k;
        const x = ax + sx * t;
        const y = ay + sy * t;
        const pos = s + len * t;
        if (meer(x, y)) {
          if (!lauf) lauf = { von: pos, punkte: [] };
          lauf.punkte.push(x, y);
        } else if (lauf) {
          strecken.push({ von: lauf.von, bis: pos, punkte: [...lauf.punkte, x, y] });
          lauf = null;
        }
      }
      s += len;
    }
    if (lauf) strecken.push({ von: lauf.von, bis: s, punkte: lauf.punkte });
    for (const st of strecken) {
      const q = st.punkte;
      if (q.length < 4) continue;
      const x0 = q[0];
      const y0 = q[1];
      const x1 = q[q.length - 2];
      const y1 = q[q.length - 1];
      const weite = Math.hypot(x1 - x0, y1 - y0);
      if (weite < 0.3) continue;
      const faehre = weite * d.kmProZelle > 3;
      aus.push({
        ...basis,
        x: (x0 + x1) / 2,
        y: (y0 + y1) / 2,
        winkel: Math.atan2(y1 - y0, x1 - x0),
        laenge: faehre ? weite : weite + 0.8,
        ...(faehre ? { faehre: true, punkte: q } : {}),
      });
    }
    const ueberMeer = (pos: number) => strecken.some((st) => pos >= st.von - 0.5 && pos <= st.bis + 0.5);

    // 2. Schnitt mit Flüssen (dort, wo sie wirklich gezeichnet sind)
    const treffer: { pos: number; x: number; y: number; winkel: number; laenge: number }[] = [];
    s = 0;
    for (let i = 0; i < n - 1; i++) {
      const ax = p[i * 2];
      const ay = p[i * 2 + 1];
      const bx = p[i * 2 + 2];
      const by = p[i * 2 + 3];
      const len = Math.hypot(bx - ax, by - ay);
      const wWinkel = Math.atan2(by - ay, bx - ax);
      for (const k of kaesten) {
        if (Math.max(ax, bx) < k.x0 || Math.min(ax, bx) > k.x1 || Math.max(ay, by) < k.y0 || Math.min(ay, by) > k.y1) continue;
        const fp = k.s.p;
        for (let j = 0; j < fp.length / 2 - 1; j++) {
          const t = schnitt(ax, ay, bx, by, fp[j * 2], fp[j * 2 + 1], fp[j * 2 + 2], fp[j * 2 + 3]);
          if (!t) continue;
          const pos = s + len * t.t;
          if (ueberMeer(pos)) continue;
          const fWinkel = Math.atan2(fp[j * 2 + 3] - fp[j * 2 + 1], fp[j * 2 + 2] - fp[j * 2]);
          // Je schräger der Weg den Fluss quert, desto länger die Brücke (gedeckelt)
          const sin = Math.max(0.35, Math.abs(Math.sin(wWinkel - fWinkel)));
          const breit = 2 * (k.s.halb[j] + (k.s.halb[j + 1] - k.s.halb[j]) * t.u);
          treffer.push({ pos, x: ax + (bx - ax) * t.t, y: ay + (by - ay) * t.t, winkel: wWinkel, laenge: breit / sin + 0.9 });
        }
      }
      s += len;
    }
    // Mehrfache Treffer an derselben Stelle (Stützpunkte, Schleifen, Zusammenflüsse) zusammenfassen: die längere gilt
    treffer.sort((a, b) => a.pos - b.pos);
    const behalten: typeof treffer = [];
    for (const t of treffer) {
      const v = behalten[behalten.length - 1];
      if (!v || t.pos - v.pos >= Math.max(0.6, (t.laenge + v.laenge) / 4)) behalten.push(t);
      else if (t.laenge > v.laenge) behalten[behalten.length - 1] = t;
    }
    for (const t of behalten) aus.push({ ...basis, x: t.x, y: t.y, winkel: t.winkel, laenge: t.laenge });
  }
  return aus;
}
