// Bodentexturen der Gefechtskarte (P21): eigene, prozedural erzeugte SVG-Muster (fest je Saat, keine fremden Grafiken).
// Jedes Muster ist eine nahtlos kachelnde Fläche von KACHEL × KACHEL Kartenpunkten (≈ 2,3 Felder).
// Daten: `boden` (Farbe, wie bisher) bestimmt den Grundboden; `bodenKacheln` { "q,r": art } malt einzelne Felder.

export type BodenArt = 'pergament' | 'stein' | 'holz' | 'erde' | 'gras' | 'hoehle' | 'sand' | 'wasser' | 'pflaster';

export interface BodenInfo {
  id: BodenArt;
  name: string;
  /** Grundfarbe (auch Darstellung bei Stufe „niedrig“ und Farbe in `boden`) */
  farbe: string;
}

export const BODEN_ARTEN: BodenInfo[] = [
  { id: 'pergament', name: 'Pergament', farbe: '#efe6d2' },
  { id: 'stein', name: 'Steinplatten', farbe: '#cfc8bb' },
  { id: 'holz', name: 'Holzdielen', farbe: '#d9bf95' },
  { id: 'erde', name: 'Erde', farbe: '#c7ad86' },
  { id: 'gras', name: 'Gras', farbe: '#b9c99a' },
  { id: 'hoehle', name: 'Höhlenfels', farbe: '#9d958a' },
  { id: 'sand', name: 'Sand', farbe: '#e6d3a3' },
  { id: 'wasser', name: 'Wasser', farbe: '#8fb4c6' },
  { id: 'pflaster', name: 'Kopfsteinpflaster', farbe: '#b8b0a2' },
];
const NACH_ID = new Map(BODEN_ARTEN.map((b) => [b.id, b]));
export const bodenInfo = (id: string | undefined) => (id ? NACH_ID.get(id as BodenArt) : undefined);
/** Grundboden aus der gespeicherten Farbe (alte Karten: Farben der früheren Bodenliste) */
export const bodenArtAusFarbe = (farbe: string): BodenArt | undefined => BODEN_ARTEN.find((b) => b.farbe.toLowerCase() === farbe.toLowerCase())?.id;

export const MAX_KACHELN = 20000;
/** Gespeicherte Bodenkacheln bereinigen: nur „q,r“ mit bekannter Art */
export function bodenKachelnDaten(roh: unknown): Record<string, BodenArt> {
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return {};
  const aus: Record<string, BodenArt> = {};
  let n = 0;
  for (const [k, v] of Object.entries(roh as Record<string, unknown>)) {
    if (n >= MAX_KACHELN) break;
    if (!/^-?\d{1,4},-?\d{1,4}$/.test(k) || typeof v !== 'string' || !NACH_ID.has(v as BodenArt)) continue;
    aus[k] = v as BodenArt;
    n++;
  }
  return aus;
}

// ---------- Muster ----------

export const KACHEL = 120;
const T = KACHEL;

const hash = (x: number, y: number) => {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Zufallsfolge je Saat */
const folge = (saat: number) => {
  let i = 0;
  return () => hash(saat * 7919 + i++, saat * 31 - i * 17);
};
const n1 = (v: number) => Math.round(v * 10) / 10;

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
/** Farbe heller (f > 1) oder dunkler (f < 1) */
export const ton = (hex: string, f: number) =>
  '#' +
  rgb(hex)
    .map((v) => Math.max(0, Math.min(255, Math.round(f > 1 ? v + (255 - v) * (f - 1) : v * f))).toString(16).padStart(2, '0'))
    .join('');

/** Ein Element an (x, y) mit Ausdehnung r – nahe am Rand zusätzlich auf der Gegenseite, damit die Kachel nahtlos ist */
function rundum(x: number, y: number, r: number, f: (x: number, y: number) => string) {
  let s = '';
  for (const dx of [0, -T, T])
    for (const dy of [0, -T, T]) {
      const xx = x + dx;
      const yy = y + dy;
      if (xx + r < 0 || xx - r > T || yy + r < 0 || yy - r > T) continue;
      s += f(n1(xx), n1(yy));
    }
  return s;
}

/** Unregelmäßige Platten: Gitter mit gezitterten, umlaufend gleichen Ecken (n × n), je Platte nach innen versetzt */
function platten(n: number, farbe: string, fuge: string, saat: number, abstand: number, rund: boolean) {
  const z = T / n;
  const ecke = (i: number, j: number) => {
    const ii = ((i % n) + n) % n;
    const jj = ((j % n) + n) % n;
    return [i * z + (hash(ii + saat, jj * 3) - 0.5) * z * 0.3, j * z + (hash(ii * 5, jj + saat * 2) - 0.5) * z * 0.3];
  };
  let s = `<rect width="${T}" height="${T}" fill="${fuge}"/>`;
  for (let i = -1; i <= n; i++)
    for (let j = -1; j <= n; j++) {
      const p = [ecke(i, j), ecke(i + 1, j), ecke(i + 1, j + 1), ecke(i, j + 1)];
      const mx = p.reduce((a, q) => a + q[0], 0) / 4;
      const my = p.reduce((a, q) => a + q[1], 0) / 4;
      const q = p.map(([x, y]) => {
        const d = Math.hypot(x - mx, y - my) || 1;
        return [n1(x - ((x - mx) / d) * abstand), n1(y - ((y - my) / d) * abstand)];
      });
      const r = hash(((i % n) + n) % n + saat * 3, ((j % n) + n) % n - saat);
      const f = ton(farbe, 0.95 + r * 0.09);
      const d = rund
        ? `M${n1((q[0][0] + q[1][0]) / 2)},${n1((q[0][1] + q[1][1]) / 2)}` +
          [1, 2, 3, 0].map((k) => `Q${q[k][0]},${q[k][1]} ${n1((q[k][0] + q[(k + 1) % 4][0]) / 2)},${n1((q[k][1] + q[(k + 1) % 4][1]) / 2)}`).join('') +
          'Z'
        : `M${q.map((v) => v.join(',')).join('L')}Z`;
      s += `<path d="${d}" fill="${f}" stroke="${ton(farbe, 0.8)}" stroke-width="0.6" stroke-linejoin="round"/>`;
      // Lichtkante oben links
      if (!rund) s += `<path d="M${q[3][0]},${q[3][1]}L${q[0][0]},${q[0][1]}L${q[1][0]},${q[1][1]}" fill="none" stroke="#ffffff" stroke-opacity="0.14" stroke-width="1"/>`;
    }
  return s;
}

function holz(farbe: string) {
  const z = folge(11);
  const reihen = 6;
  const h = T / reihen;
  let s = `<rect width="${T}" height="${T}" fill="${ton(farbe, 0.62)}"/>`;
  for (let r = 0; r < reihen; r++) {
    const y = r * h;
    const versatz = z() * T;
    const stoesse = [versatz, (versatz + T * (0.45 + z() * 0.15)) % T].sort((a, b) => a - b);
    // Bretter zwischen den Stößen (um die Kachel herum)
    const grenzen = [stoesse[0], stoesse[1], stoesse[0] + T];
    for (let b = 0; b < 2; b++) {
      const x0 = grenzen[b] + 0.8;
      const x1 = grenzen[b + 1] - 0.8;
      const f = ton(farbe, 0.9 + z() * 0.16);
      for (const dx of [0, -T]) {
        if (x1 + dx < 0 || x0 + dx > T) continue;
        s += `<rect x="${n1(x0 + dx)}" y="${n1(y + 0.8)}" width="${n1(x1 - x0)}" height="${n1(h - 1.6)}" rx="1.2" fill="${f}"/>`;
      }
      // Maserung: zwei feine Wellenlinien je Brett
      for (let m = 0; m < 2; m++) {
        const yy = y + h * (0.3 + m * 0.38) + (z() - 0.5) * 2;
        const a = (z() - 0.5) * 2.4;
        for (const dx of [0, -T]) {
          if (x1 + dx < 0 || x0 + dx > T) continue;
          const xa = x0 + dx + 3;
          const xb = x1 + dx - 3;
          s += `<path d="M${n1(xa)},${n1(yy)}Q${n1((xa + xb) / 2)},${n1(yy + a)} ${n1(xb)},${n1(yy)}" fill="none" stroke="${ton(farbe, 0.68)}" stroke-width="0.7" stroke-opacity="0.7"/>`;
        }
      }
      // Nägel an den Stößen
      for (const x of [x0 + 3, x1 - 3])
        s += rundum(x, y + h / 2, 2, (xx, yy) => `<circle cx="${xx}" cy="${n1(yy - h * 0.22)}" r="0.9" fill="${ton(farbe, 0.45)}"/><circle cx="${xx}" cy="${n1(yy + h * 0.22)}" r="0.9" fill="${ton(farbe, 0.45)}"/>`);
    }
    s += `<path d="M0,${n1(y + 0.8)}H${T}" stroke="#ffffff" stroke-opacity="0.18" stroke-width="1"/>`;
  }
  return s;
}

/** Fleckiger Grund: viele weiche Kleckse heller/dunkler, dazu Kleinteile */
function flecken(farbe: string, saat: number, o: { kleckse: number; staerke: number; teile: (z: () => number) => string }) {
  const z = folge(saat);
  let s = `<rect width="${T}" height="${T}" fill="${farbe}"/>`;
  for (let i = 0; i < o.kleckse; i++) {
    const x = z() * T;
    const y = z() * T;
    const r = 6 + z() * 16;
    const f = ton(farbe, z() < 0.5 ? 1 + o.staerke : 1 - o.staerke);
    const rx = r * (0.7 + z() * 0.6);
    s += rundum(x, y, r * 1.3, (xx, yy) => `<ellipse cx="${xx}" cy="${yy}" rx="${n1(rx)}" ry="${n1(r)}" fill="${f}" fill-opacity="0.45"/>`);
  }
  return s + o.teile(z);
}

const gras = (farbe: string) =>
  flecken(farbe, 23, {
    kleckse: 14,
    staerke: 0.08,
    teile: (z) => {
      let s = '';
      for (let i = 0; i < 70; i++) {
        const x = z() * T;
        const y = z() * T;
        const f = ton(farbe, z() < 0.5 ? 0.72 : 1.14);
        const l = 3 + z() * 3;
        s += rundum(x, y, 6, (xx, yy) => `<path d="M${xx},${yy}l${n1(-1.4)},${n1(-l)}M${xx},${yy}l0.4,${n1(-l * 1.15)}M${xx},${yy}l${n1(1.6)},${n1(-l * 0.9)}" stroke="${f}" stroke-width="0.8" stroke-linecap="round" fill="none"/>`);
      }
      return s;
    },
  });

const erde = (farbe: string) =>
  flecken(farbe, 37, {
    kleckse: 16,
    staerke: 0.1,
    teile: (z) => {
      let s = '';
      for (let i = 0; i < 26; i++) {
        const x = z() * T;
        const y = z() * T;
        const r = 0.8 + z() * 1.8;
        s += rundum(x, y, r + 1, (xx, yy) => `<ellipse cx="${xx}" cy="${yy}" rx="${n1(r * 1.2)}" ry="${n1(r)}" fill="${ton(farbe, 0.8 + z() * 0.3)}" stroke="${ton(farbe, 0.6)}" stroke-width="0.5"/>`);
      }
      return s;
    },
  });

const sand = (farbe: string) =>
  flecken(farbe, 41, {
    kleckse: 10,
    staerke: 0.05,
    teile: (z) => {
      let s = '';
      for (let i = 0; i < 5; i++) {
        const y = (i + 0.3 + z() * 0.4) * (T / 5);
        const a = 3 + z() * 3;
        s += `<path d="M-4,${n1(y)}C${n1(T * 0.25)},${n1(y - a)} ${n1(T * 0.45)},${n1(y + a)} ${T / 2},${n1(y)}S${n1(T * 0.8)},${n1(y - a)} ${T + 4},${n1(y)}" fill="none" stroke="${ton(farbe, 0.86)}" stroke-width="1" stroke-opacity="0.7"/>`;
      }
      for (let i = 0; i < 90; i++) {
        const x = z() * T;
        const y = z() * T;
        s += rundum(x, y, 1, (xx, yy) => `<circle cx="${xx}" cy="${yy}" r="0.55" fill="${ton(farbe, z() < 0.5 ? 0.72 : 1.2)}"/>`);
      }
      return s;
    },
  });

const fels = (farbe: string) =>
  flecken(farbe, 53, {
    kleckse: 18,
    staerke: 0.12,
    teile: (z) => {
      let s = '';
      for (let i = 0; i < 7; i++) {
        let x = z() * T;
        let y = z() * T;
        let d = `M${n1(x)},${n1(y)}`;
        for (let k = 0; k < 4; k++) {
          x += (z() - 0.5) * 16;
          y += (z() - 0.3) * 12;
          d += `L${n1(x)},${n1(y)}`;
        }
        s += `<path d="${d}" fill="none" stroke="${ton(farbe, 0.6)}" stroke-width="0.9" stroke-linecap="round" stroke-linejoin="round"/>`;
      }
      return s;
    },
  });

const wasser = (farbe: string) => {
  const z = folge(67);
  let s = `<rect width="${T}" height="${T}" fill="${farbe}"/>`;
  for (let i = 0; i < 8; i++) {
    const x = z() * T;
    const y = z() * T;
    const r = 10 + z() * 18;
    s += rundum(x, y, r * 1.4, (xx, yy) => `<ellipse cx="${xx}" cy="${yy}" rx="${n1(r * 1.4)}" ry="${n1(r * 0.8)}" fill="${ton(farbe, z() < 0.5 ? 0.9 : 1.1)}" fill-opacity="0.5"/>`);
  }
  for (let i = 0; i < 16; i++) {
    const x = z() * T;
    const y = z() * T;
    const l = 5 + z() * 6;
    s += rundum(x, y, l + 2, (xx, yy) => `<path d="M${n1(xx - l)},${yy}q${n1(l / 2)},-2.6 ${n1(l)},0t${n1(l)},0" fill="none" stroke="#ffffff" stroke-opacity="0.45" stroke-width="0.9" stroke-linecap="round"/>`);
  }
  return s;
};

/** SVG-Inhalt des Musters (ohne <pattern>-Hülle); pergament = keins */
export function bodenMusterInhalt(art: BodenArt, farbe = bodenInfo(art)?.farbe ?? '#ccc'): string {
  switch (art) {
    case 'stein':
      return platten(3, farbe, ton(farbe, 0.8), 3, 1.2, false);
    case 'pflaster':
      return platten(8, farbe, ton(farbe, 0.72), 9, 1.1, true);
    case 'holz':
      return holz(farbe);
    case 'gras':
      return gras(farbe);
    case 'erde':
      return erde(farbe);
    case 'sand':
      return sand(farbe);
    case 'hoehle':
      return fels(farbe);
    case 'wasser':
      return wasser(farbe);
    default:
      return '';
  }
}

/** Steine für Mauern (kleiner, richtungsunabhängig): Bruchsteine in grauem Mörtel */
export function mauerMusterInhalt(): string {
  return platten(10, '#9a9184', '#5e574e', 17, 0.9, true);
}

const zwischenspeicher = new Map<string, string>();
/** Muster zwischenspeichern: einmal je Art/Farbe erzeugt */
export function bodenMuster(art: BodenArt, farbe?: string) {
  const k = art + (farbe ?? '');
  let s = zwischenspeicher.get(k);
  if (s === undefined) zwischenspeicher.set(k, (s = bodenMusterInhalt(art, farbe)));
  return s;
}
