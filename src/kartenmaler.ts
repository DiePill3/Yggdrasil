// Datenmodell des Kartenmalers (2D-Gelände, Flüsse, Wege, Pins, Regionen, Beschriftungen).
// Das Gelände ist ein Raster aus Zellen; gespeichert wird es lauflängenkodiert als Text.

export const ZELLE = 10; // Bildpunkte pro Zelle bei Zoom 1 (und im PNG-Export)

export interface Gelaende {
  name: string;
  farbe: string;
  /** Symbol, das auf manche Zellen gezeichnet wird */
  muster?: 'laub' | 'nadel' | 'dschungel' | 'berg' | 'sumpf' | 'punkte' | 'furchen' | 'halme';
}

/** Reihenfolge = Kennzahl im Raster. Nicht umsortieren, sonst ändern sich gespeicherte Karten. */
export const GELAENDE: Gelaende[] = [
  { name: 'Meer', farbe: '#4a77a3' },
  { name: 'Grasland', farbe: '#a3c46f', muster: 'halme' },
  { name: 'Acker', farbe: '#d8c67d', muster: 'furchen' },
  { name: 'Wüste', farbe: '#ead6a0', muster: 'punkte' },
  { name: 'Ödland', farbe: '#a99c86', muster: 'punkte' },
  { name: 'Wald', farbe: '#5f9650', muster: 'laub' },
  { name: 'Nadelwald', farbe: '#3f765a', muster: 'nadel' },
  { name: 'Dschungel', farbe: '#3b8a3e', muster: 'dschungel' },
  { name: 'Sumpf', farbe: '#7a8c62', muster: 'sumpf' },
  { name: 'Tundra', farbe: '#cdd6d0', muster: 'punkte' },
  { name: 'Gebirge', farbe: '#94897d', muster: 'berg' },
];
export const MEER = 0;

export type LinienArt = 'fluss' | 'weg';

export interface Ebene {
  id: string;
  name: string;
  sichtbar: boolean;
  /** Nur für die Spielleitung: Spieler, Wiki und Export sehen es nicht */
  nurDm?: boolean;
}

/** Koordinaten immer in Zellen (Kommazahlen erlaubt), damit Größenänderungen sie nicht verschieben. */
export interface Linie {
  id: string;
  ebene: string;
  art: LinienArt;
  /** flach: x0, y0, x1, y1 … */
  punkte: number[];
  breite: number;
  name?: string;
  /** Nur für die Spielleitung: Spieler, Wiki und Export sehen es nicht */
  nurDm?: boolean;
}

export interface Pin {
  id: string;
  ebene: string;
  x: number;
  y: number;
  name: string;
  symbol: string;
  farbe: string;
  karte?: string;
  /** Dok-ID einer Bildkarte oder Kartenmaler-Karte, in die man hineingeht (N6) */
  ziel?: string;
  /** Nur für die Spielleitung: Spieler, Wiki und Export sehen es nicht */
  nurDm?: boolean;
}

export interface Region {
  id: string;
  ebene: string;
  punkte: number[];
  name: string;
  farbe: string;
  karte?: string;
  /** Dok-ID einer Bildkarte oder Kartenmaler-Karte, in die man hineingeht (N6) */
  ziel?: string;
  /** Nur für die Spielleitung: Spieler, Wiki und Export sehen es nicht */
  nurDm?: boolean;
}

export interface Beschriftung {
  id: string;
  ebene: string;
  x: number;
  y: number;
  text: string;
  groesse: number;
  /** Nur für die Spielleitung: Spieler, Wiki und Export sehen es nicht */
  nurDm?: boolean;
}

export type Vorgabe = 'insel' | 'land' | 'kontinent' | 'eigene';

export interface KarteDaten {
  version: 1;
  breite: number;
  hoehe: number;
  kmProZelle: number;
  vorgabe: Vorgabe;
  /** lauflängenkodiertes Raster, siehe kodieren() */
  gelaende: string;
  gelaendeSichtbar: boolean;
  ebenen: Ebene[];
  linien: Linie[];
  pins: Pin[];
  regionen: Region[];
  beschriftungen: Beschriftung[];
}

export const VORGABEN: Record<Vorgabe, { label: string; breite: number; hoehe: number; kmProZelle: number }> = {
  insel: { label: 'Insel', breite: 80, hoehe: 60, kmProZelle: 1 },
  land: { label: 'Land', breite: 160, hoehe: 110, kmProZelle: 5 },
  kontinent: { label: 'Kontinent', breite: 240, hoehe: 170, kmProZelle: 25 },
  eigene: { label: 'Eigene', breite: 120, hoehe: 90, kmProZelle: 2 },
};
export const MAX_SEITE = 320;

export const PIN_SYMBOLE = ['🏰', '🏘️', '🏠', '⛪', '⚓', '🗼', '⛏️', '🌋', '🕳️', '⚔️', '💀', '⭐', '📍'];
export const FARBEN = ['#b23b3b', '#d17a22', '#c9a227', '#3f8f4a', '#2f6fa8', '#6b4aa8', '#a03f7a', '#4a4440'];

export const neueId = () => Math.random().toString(36).slice(2, 10);

// ---------- Lauflängenkodierung ----------
// Jede Zelle hat eine Kennzahl 0–25, geschrieben als Buchstabe A–Z.
// Läufe werden als <Anzahl><Buchstabe> geschrieben, Anzahl 1 entfällt: „120A3F“.

export function kodieren(raster: Uint8Array): string {
  let s = '';
  let i = 0;
  while (i < raster.length) {
    const v = raster[i];
    let j = i + 1;
    while (j < raster.length && raster[j] === v) j++;
    const n = j - i;
    s += (n > 1 ? n : '') + String.fromCharCode(65 + v);
    i = j;
  }
  return s;
}

export function dekodieren(s: string, laenge: number): Uint8Array {
  const r = new Uint8Array(laenge); // Rest bleibt Meer
  let i = 0;
  const re = /(\d*)([A-Z])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) && i < laenge) {
    const n = m[1] ? parseInt(m[1], 10) : 1;
    const v = Math.min(m[2].charCodeAt(0) - 65, GELAENDE.length - 1);
    r.fill(v, i, Math.min(laenge, i + n));
    i += n;
  }
  return r;
}

/** Raster auf neue Größe bringen; der Inhalt bleibt mittig erhalten. */
export function rasterAnpassen(alt: Uint8Array, ab: number, ah: number, nb: number, nh: number) {
  const neu = new Uint8Array(nb * nh);
  const ox = Math.floor((nb - ab) / 2);
  const oy = Math.floor((nh - ah) / 2);
  for (let y = 0; y < ah; y++) {
    const ny = y + oy;
    if (ny < 0 || ny >= nh) continue;
    for (let x = 0; x < ab; x++) {
      const nx = x + ox;
      if (nx >= 0 && nx < nb) neu[ny * nb + nx] = alt[y * ab + x];
    }
  }
  return { raster: neu, ox, oy };
}

export function neueMalkarte(vorgabe: Vorgabe = 'land'): KarteDaten {
  const v = VORGABEN[vorgabe];
  return {
    version: 1,
    breite: v.breite,
    hoehe: v.hoehe,
    kmProZelle: v.kmProZelle,
    vorgabe,
    gelaende: kodieren(new Uint8Array(v.breite * v.hoehe)),
    gelaendeSichtbar: true,
    ebenen: [
      { id: 'gewaesser', name: 'Flüsse & Wege', sichtbar: true },
      { id: 'regionen', name: 'Regionen', sichtbar: true },
      { id: 'orte', name: 'Orte & Beschriftung', sichtbar: true },
    ],
    linien: [],
    pins: [],
    regionen: [],
    beschriftungen: [],
  };
}

/** Liest gespeicherte Daten und füllt fehlende Felder auf. */
export function karteDaten(roh: unknown): KarteDaten {
  const d = (roh && typeof roh === 'object' ? roh : {}) as Partial<KarteDaten>;
  const basis = neueMalkarte(d.vorgabe && VORGABEN[d.vorgabe] ? d.vorgabe : 'land');
  const breite = Math.max(8, Math.min(MAX_SEITE, Math.round(Number(d.breite) || basis.breite)));
  const hoehe = Math.max(8, Math.min(MAX_SEITE, Math.round(Number(d.hoehe) || basis.hoehe)));
  return {
    ...basis,
    ...d,
    version: 1,
    breite,
    hoehe,
    kmProZelle: Number(d.kmProZelle) > 0 ? Number(d.kmProZelle) : basis.kmProZelle,
    gelaende: typeof d.gelaende === 'string' ? d.gelaende : kodieren(new Uint8Array(breite * hoehe)),
    gelaendeSichtbar: d.gelaendeSichtbar !== false,
    ebenen: Array.isArray(d.ebenen) && d.ebenen.length ? d.ebenen : basis.ebenen,
    linien: Array.isArray(d.linien) ? d.linien : [],
    pins: Array.isArray(d.pins) ? d.pins : [],
    regionen: Array.isArray(d.regionen) ? d.regionen : [],
    beschriftungen: Array.isArray(d.beschriftungen) ? d.beschriftungen : [],
  };
}

// ---------- Zeichnen des Geländes ----------

const hash = (x: number, y: number) => {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

function schattieren(hex: string, f: number) {
  const n = parseInt(hex.slice(1), 16);
  const k = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)));
  return `rgb(${k(n >> 16)},${k((n >> 8) & 255)},${k(n & 255)})`;
}
const TOENE = GELAENDE.map((g) => [0.94, 0.98, 1.0, 1.03].map((f) => schattieren(g.farbe, f)));
const DUNKEL = GELAENDE.map((g) => schattieren(g.farbe, 0.68));
const KUESTE = schattieren(GELAENDE[MEER].farbe, 1.22);

/** Zeichnet die Zellen im Bereich [x0,x1]×[y0,y1] (inklusive) neu. */
export function zellenZeichnen(
  ctx: CanvasRenderingContext2D,
  raster: Uint8Array,
  b: number,
  h: number,
  x0 = 0,
  y0 = 0,
  x1 = b - 1,
  y1 = h - 1,
) {
  const Z = ZELLE;
  x0 = Math.max(0, x0);
  y0 = Math.max(0, y0);
  x1 = Math.min(b - 1, x1);
  y1 = Math.min(h - 1, y1);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const v = raster[y * b + x];
      const r = hash(x, y);
      const px = x * Z;
      const py = y * Z;
      if (v === MEER) {
        const land = (xx: number, yy: number) => xx >= 0 && yy >= 0 && xx < b && yy < h && raster[yy * b + xx] !== MEER;
        const kueste = land(x - 1, y) || land(x + 1, y) || land(x, y - 1) || land(x, y + 1);
        ctx.fillStyle = kueste ? KUESTE : TOENE[MEER][(r * 4) | 0];
        ctx.fillRect(px, py, Z, Z);
        continue;
      }
      ctx.fillStyle = TOENE[v][(r * 4) | 0];
      ctx.fillRect(px, py, Z, Z);
      const muster = GELAENDE[v].muster;
      if (!muster) continue;
      const r2 = hash(y + 17, x + 31);
      ctx.fillStyle = DUNKEL[v];
      ctx.strokeStyle = DUNKEL[v];
      ctx.lineWidth = 1;
      const cx = px + 2 + r2 * (Z - 4);
      const cy = py + 2 + hash(x + 5, y + 9) * (Z - 4);
      switch (muster) {
        case 'laub':
          if (r < 0.55) {
            ctx.beginPath();
            ctx.arc(Math.min(px + Z - 3.2, Math.max(px + 3.2, cx)), Math.min(py + Z - 3.2, Math.max(py + 3.2, cy)), 2.6, 0, Math.PI * 2);
            ctx.fill();
          }
          break;
        case 'dschungel':
          ctx.beginPath();
          ctx.arc(px + 3 + r * 4, py + 3 + r2 * 4, 2.8, 0, Math.PI * 2);
          ctx.fill();
          break;
        case 'nadel':
          if (r < 0.6) {
            const mx = px + Z / 2 + (r2 - 0.5) * 3;
            ctx.beginPath();
            ctx.moveTo(mx, py + 1.5);
            ctx.lineTo(mx + 3, py + Z - 1.5);
            ctx.lineTo(mx - 3, py + Z - 1.5);
            ctx.closePath();
            ctx.fill();
          }
          break;
        case 'berg':
          if (r < 0.45) {
            ctx.beginPath();
            ctx.moveTo(px + 0.5, py + Z - 1);
            ctx.lineTo(px + Z / 2 + (r2 - 0.5) * 2, py + 1);
            ctx.lineTo(px + Z - 0.5, py + Z - 1);
            ctx.stroke();
          }
          break;
        case 'sumpf':
          if (r < 0.5) {
            ctx.fillRect(px + 2, cy, Z - 4, 1);
            ctx.fillRect(px + 3, cy + 2.5 > py + Z - 1 ? cy - 2.5 : cy + 2.5, Z - 6, 1);
          }
          break;
        case 'punkte':
          if (r < 0.4) ctx.fillRect(cx, cy, 1.3, 1.3);
          break;
        case 'furchen':
          if (r < 0.7) {
            ctx.fillRect(px + 1, py + 3, Z - 2, 1);
            ctx.fillRect(px + 1, py + 7, Z - 2, 1);
          }
          break;
        case 'halme':
          if (r < 0.25) {
            ctx.fillRect(cx, cy, 1, 2.5);
            ctx.fillRect(cx + 2, cy + 0.5, 1, 2);
          }
          break;
      }
    }
  }
}

/** Füllt die zusammenhängende Fläche gleichen Geländes ab (x, y). Gibt true zurück, wenn sich etwas geändert hat. */
export function fuellen(raster: Uint8Array, b: number, h: number, x: number, y: number, wert: number) {
  const alt = raster[y * b + x];
  if (alt === wert) return false;
  const stapel = [y * b + x];
  while (stapel.length) {
    const i = stapel.pop()!;
    if (raster[i] !== alt) continue;
    raster[i] = wert;
    const cx = i % b;
    if (cx > 0) stapel.push(i - 1);
    if (cx < b - 1) stapel.push(i + 1);
    if (i >= b) stapel.push(i - b);
    if (i < b * (h - 1)) stapel.push(i + b);
  }
  return true;
}

/** Malt eine Kreisscheibe mit Durchmesser d (Zellen) um (x, y). Gibt den geänderten Bereich zurück. */
export function stempeln(raster: Uint8Array, b: number, h: number, x: number, y: number, d: number, wert: number) {
  const r = d / 2;
  const x0 = Math.max(0, Math.floor(x - r));
  const x1 = Math.min(b - 1, Math.ceil(x + r));
  const y0 = Math.max(0, Math.floor(y - r));
  const y1 = Math.min(h - 1, Math.ceil(y + r));
  let geaendert = false;
  for (let yy = y0; yy <= y1; yy++)
    for (let xx = x0; xx <= x1; xx++) {
      const dx = xx + 0.5 - x;
      const dy = yy + 0.5 - y;
      if (d <= 1 ? Math.floor(x) === xx && Math.floor(y) === yy : dx * dx + dy * dy <= r * r) {
        const i = yy * b + xx;
        if (raster[i] !== wert) {
          raster[i] = wert;
          geaendert = true;
        }
      }
    }
  return geaendert ? { x0, y0, x1, y1 } : null;
}

/** Erzeugt eine zufällige Landmasse (Wertrauschen mit Abfall zum Rand). */
export function zufallsLand(b: number, h: number, saat = Math.random() * 1000): Uint8Array {
  const gitter = (gx: number, gy: number) => hash(gx + Math.floor(saat), gy - Math.floor(saat * 7));
  const glatt = (t: number) => t * t * (3 - 2 * t);
  const rauschen = (x: number, y: number) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = glatt(x - ix);
    const fy = glatt(y - iy);
    const a = gitter(ix, iy) + (gitter(ix + 1, iy) - gitter(ix, iy)) * fx;
    const c = gitter(ix, iy + 1) + (gitter(ix + 1, iy + 1) - gitter(ix, iy + 1)) * fx;
    return a + (c - a) * fy;
  };
  const fbm = (x: number, y: number) => {
    let s = 0;
    let amp = 0.5;
    let f = 1;
    for (let o = 0; o < 4; o++) {
      s += amp * rauschen(x * f, y * f);
      amp /= 2;
      f *= 2;
    }
    return s;
  };
  const r = new Uint8Array(b * h);
  const skala = 6 / Math.max(b, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < b; x++) {
      const nx = (x / b) * 2 - 1;
      const ny = (y / h) * 2 - 1;
      const abfall = Math.min(1, Math.sqrt(nx * nx + ny * ny));
      const hoehe = fbm(x * skala, y * skala) - abfall * 0.55;
      const feucht = fbm(x * skala + 40, y * skala + 40);
      const breite = Math.abs(ny);
      let v = MEER;
      if (hoehe > 0.24) {
        if (hoehe > 0.56) v = 10;
        else if (breite > 0.82) v = 9;
        else if (breite > 0.65) v = feucht > 0.5 ? 6 : 9;
        else if (feucht > 0.62) v = breite < 0.25 ? 7 : 5;
        else if (feucht > 0.52) v = hoehe < 0.28 ? 8 : 5;
        else if (feucht < 0.36) v = breite < 0.35 ? 3 : 4;
        else v = hoehe < 0.32 && feucht < 0.45 ? 2 : 1;
      }
      r[y * b + x] = v;
    }
  return r;
}

/** Glatter SVG-Pfad durch die Punkte (Zellen → Bildpunkte). */
export function glatterPfad(p: number[], z = ZELLE, geschlossen = false) {
  const n = p.length / 2;
  if (n < 2) return '';
  const P = (i: number) => [p[i * 2] * z, p[i * 2 + 1] * z];
  if (n === 2) return `M${P(0).join(' ')}L${P(1).join(' ')}`;
  let d = geschlossen ? '' : `M${P(0).join(' ')}`;
  const ende = geschlossen ? n : n - 1;
  for (let i = geschlossen ? 0 : 1; i < ende; i++) {
    const [ax, ay] = P(i);
    const [bx, by] = P((i + 1) % n);
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2;
    if (geschlossen && i === 0) {
      const [lx, ly] = P(n - 1);
      d += `M${(lx + ax) / 2} ${(ly + ay) / 2}`;
    }
    d += `Q${ax} ${ay} ${mx} ${my}`;
  }
  if (geschlossen) d += 'Z';
  else d += `L${P(n - 1).join(' ')}`;
  return d;
}

export function schwerpunkt(p: number[]) {
  let x = 0;
  let y = 0;
  const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    x += p[i * 2];
    y += p[i * 2 + 1];
  }
  return { x: x / n, y: y / n };
}

/** Runde „schöne“ Länge für den Maßstab (1, 2, 5 × 10^n). */
export function schoeneLaenge(km: number) {
  const e = Math.pow(10, Math.floor(Math.log10(km)));
  const m = km / e;
  return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * e;
}
