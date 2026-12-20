// Ortsgrafiken des Kartenmalers (N12): eigene, handgezeichnet wirkende Bildchen je Ortsart.
// Jede Grafik ist eine Liste von Schichten (SVG-Pfad + Füllung/Strich) in einem Feld von −16 … 16,
// Mittelpunkt = Ort des Pins. Dieselben Daten zeichnen SVG (Editor, Vorschau, PNG) und Leinwand (3D-Schilder).

export const ORT_ARTEN = ['stadt', 'dorf', 'festung', 'dungeon', 'hafen', 'tempel', 'turm', 'ruine', 'hoehle'] as const;
export type OrtArt = (typeof ORT_ARTEN)[number];
/** `zeichen` = keine Ortsgrafik, sondern Kreis mit Emoji (wie vor N12) */
export type PinArt = OrtArt | 'zeichen';

export const ORT_NAMEN: Record<OrtArt, string> = {
  stadt: 'Stadt',
  dorf: 'Dorf',
  festung: 'Festung',
  dungeon: 'Dungeon',
  hafen: 'Hafen',
  tempel: 'Tempel',
  turm: 'Turm',
  ruine: 'Ruine',
  hoehle: 'Höhle',
};

/** Größe nach Bedeutung (1 = Tempel) */
export const ORT_GROESSE: Record<OrtArt, number> = {
  stadt: 1.35,
  festung: 1.22,
  hafen: 1.08,
  tempel: 1,
  dungeon: 0.95,
  turm: 0.95,
  dorf: 0.88,
  ruine: 0.86,
  hoehle: 0.86,
};

/** Alte Pins: Emoji → Ortsart */
const EMOJI_ART: Record<string, OrtArt> = {
  '🏰': 'festung',
  '🏯': 'festung',
  '🏘️': 'stadt',
  '🏙️': 'stadt',
  '🏠': 'dorf',
  '🏡': 'dorf',
  '⛪': 'tempel',
  '🛕': 'tempel',
  '⚓': 'hafen',
  '🗼': 'turm',
  '⛏️': 'hoehle',
  '🕳️': 'hoehle',
  '💀': 'dungeon',
  '🏚️': 'ruine',
};

/** Ortsart eines Pins: eigenes Feld, sonst aus dem Emoji; null = Kreis mit Emoji */
export function pinArt(p: { art?: PinArt; symbol?: string }): OrtArt | null {
  if (p.art === 'zeichen') return null;
  if (p.art && (ORT_ARTEN as readonly string[]).includes(p.art)) return p.art as OrtArt;
  return (p.symbol && EMOJI_ART[p.symbol]) || null;
}

/** Bildpunkte je Einheit bei Zoom 1 (die Grafik ist 32 Einheiten breit) */
export const ORT_MASS = 0.9;
/** Halbe Höhe in Kartenpunkten bei Faktor 1 – für Treffer und den Abstand der Beschriftung */
export const ortRadius = (a: OrtArt | null) => (a ? 15 * ORT_MASS * ORT_GROESSE[a] : 10);

// ---------- Farben und Schichten ----------

export const ORT_TINTE = '#3b2a1c';
const PAPIER = '#f4ead0';
const STEIN = '#d6cbb5';
const HOLZ = '#c9a476';
const DUNKEL = '#2e2118';
const GRUEN = '#8aa266';
const WASSER = '#3a6c9f';

/** f = Füllung ('farbe' = Pinfarbe), s = Tintenstrich (Stärke), sf = Strichfarbe */
export interface Schicht {
  d: string;
  f?: string;
  s?: number;
  sf?: string;
}

const schatten = (d: string): Schicht => ({ d, f: '#3b2a1c30' });
const flaeche = (d: string, f: string, s = 1.1): Schicht => ({ d, f, s });
const strich = (d: string, s = 0.9, sf?: string): Schicht => ({ d, s, sf });
const boden = (rx: number, y = 10.5): Schicht => ({ d: `M${-rx} ${y}a${rx} 2.6 0 1 0 ${2 * rx} 0a${rx} 2.6 0 1 0 ${-2 * rx} 0Z`, f: '#3b2a1c22' });

/** Zinnen: Oberkante von x0 bis x1 auf Höhe y, Zacken nach oben (h), unten bis yu */
function zinnen(x0: number, x1: number, y: number, yu: number, h = 1.8) {
  const n = Math.max(2, Math.round((x1 - x0) / 2.6));
  const w = (x1 - x0) / (n * 2 - 1);
  let d = `M${x0} ${yu}V${y - h}`;
  for (let i = 0; i < n * 2 - 1; i++) {
    const x = x0 + (i + 1) * w;
    d += i % 2 === 0 ? `H${r(x)}V${y}` : `H${r(x)}V${y - h}`;
  }
  return d + `H${x1}V${yu}Z`;
}
const r = (v: number) => Math.round(v * 100) / 100;

/** Flamme mit Spitze nach oben, Fuß bei (x, y), Größe g */
const flamme = (x: number, y: number, g = 1) =>
  `M${x} ${y}C${x - 1.6 * g} ${y - 0.4 * g} ${x - 1.8 * g} ${y - 2.4 * g} ${x - 0.6 * g} ${y - 3.6 * g}C${x - 0.4 * g} ${y - 2.6 * g} ${x + 0.2 * g} ${y - 2.6 * g} ${x + 0.1 * g} ${y - 3.8 * g}C${x + 0.2 * g} ${y - 4.8 * g} ${x + 0.6 * g} ${y - 5.4 * g} ${x + 0.6 * g} ${y - 6 * g}C${x + 2 * g} ${y - 4.4 * g} ${x + 2 * g} ${y - 1.2 * g} ${x} ${y}Z`;

/** Tor/Tür: Rundbogen von x−w … x+w, Unterkante y, Höhe h */
const tor = (x: number, y: number, w: number, h: number) => `M${x - w} ${y}V${y - h + w}A${w} ${w} 0 0 1 ${x + w} ${y - h + w}V${y}Z`;

const GRAFIKEN: Record<OrtArt, Schicht[]> = {
  stadt: [
    boden(15),
    // Turm in der Mitte
    flaeche('M-3 -6H3V8H-3Z', PAPIER),
    schatten('M.8 -6H3V8H.8Z'),
    flaeche('M-4.3 -6L0 -15.5L4.3 -6Z', 'farbe'),
    schatten('M0 -15.5L4.3 -6H1.2Z'),
    flaeche('M-1 -3.4h2v2.6h-2Z', DUNKEL, 0.6),
    // Häuser links und rechts
    flaeche('M-12 -1H-4V8H-12Z', PAPIER),
    schatten('M-6.2 -1H-4V8H-6.2Z'),
    flaeche('M-13.3 -1L-8 -7.4L-2.7 -1Z', 'farbe'),
    schatten('M-8 -7.4L-2.7 -1H-5.4Z'),
    flaeche('M-9.4 1.6h2v2.2h-2Z', DUNKEL, 0.6),
    flaeche('M4 0H12V8H4Z', PAPIER),
    schatten('M9.8 0H12V8H9.8Z'),
    flaeche('M2.7 0L8 -6.6L13.3 0Z', 'farbe'),
    schatten('M8 -6.6L13.3 0H10.6Z'),
    flaeche('M6 2.4h1.8v2h-1.8Z', DUNKEL, 0.6),
    // Stadtmauer davor
    flaeche(zinnen(-14.5, 14.5, 4.2, 10.4), STEIN),
    schatten('M7 4.2H14.5V10.4H7Z'),
    flaeche(tor(0, 10.4, 2.2, 5.6), DUNKEL, 0.9),
    strich('M-12 7.2h3M-6.8 8.6h2.6M5 7.2h2.8M10.4 8.6h2.4', 0.6),
  ],
  dorf: [
    boden(14),
    // Baum hinten rechts
    strich('M11.6 9V3.6', 1.1),
    flaeche('M9 2.6C8 .2 9.8 -2.4 11.8 -2C13.8 -2.8 15.8 -.4 15 2C15.4 3.6 13.4 4.8 12 4.2C10.6 4.8 9 4 9 2.6Z', GRUEN, 0.9),
    schatten('M15 2C15.4 3.6 13.4 4.8 12 4.2C10.6 4.8 9.4 4.2 9.2 3.4C11.4 3.6 14 3 15 2Z'),
    // Haus rechts (klein, dahinter)
    flaeche('M1 1.6H9V9H1Z', PAPIER),
    schatten('M7 1.6H9V9H7Z'),
    flaeche('M-.4 1.8L5 -4.4L10.4 1.8Z', 'farbe'),
    schatten('M5 -4.4L10.4 1.8H7.6Z'),
    flaeche('M3.8 4h1.8v2h-1.8Z', DUNKEL, 0.6),
    // Haus links mit Schornstein
    flaeche('M-8.4 -3.4V-7H-6.6V-4.6Z', STEIN, 0.8),
    flaeche('M-11 .4H-1V9.4H-11Z', PAPIER),
    schatten('M-3.4 .4H-1V9.4H-3.4Z'),
    flaeche('M-12.6 .6L-6 -6.4L.6 .6Z', 'farbe'),
    schatten('M-6 -6.4L.6 .6H-2.4Z'),
    flaeche(tor(-6.6, 9.4, 1.3, 4.6), DUNKEL, 0.6),
    flaeche('M-9.8 2.6h1.8v1.8h-1.8Z', DUNKEL, 0.6),
    strich('M-14 10.2Q-12.6 9 -11.6 10.2M13.4 10.2Q14.4 9.2 15.2 10.2', 0.6),
  ],
  festung: [
    boden(15.5),
    // Bergfried mit Fahne
    strich('M0 -9.4V-17.6', 0.9),
    flaeche('M0 -17.4L6.4 -15.9L0 -14.2Z', 'farbe', 0.8),
    flaeche(zinnen(-4.2, 4.2, -7.6, 6), STEIN),
    schatten('M1.6 -7.6H4.2V6H1.6Z'),
    flaeche('M-1 -4.8h2v3h-2Z', DUNKEL, 0.6),
    // Mauer
    flaeche(zinnen(-9, 9, 1.4, 10.4), STEIN),
    schatten('M5 1.4H9V10.4H5Z'),
    flaeche(tor(0, 10.4, 2.4, 6.2), DUNKEL, 0.9),
    strich('M-2.4 6.6h4.8M-2.4 8.4h4.8', 0.5, '#6b5440'),
    // Ecktürme mit Dächern
    flaeche('M-14.6 -3.4H-8.4V10.4H-14.6Z', STEIN),
    schatten('M-10.4 -3.4H-8.4V10.4H-10.4Z'),
    flaeche('M-15.8 -3.4L-11.5 -11.4L-7.2 -3.4Z', 'farbe'),
    schatten('M-11.5 -11.4L-7.2 -3.4H-9.6Z'),
    strich('M-11.5 -.4V2.6', 1.2),
    flaeche('M8.4 -3.4H14.6V10.4H8.4Z', STEIN),
    schatten('M12.6 -3.4H14.6V10.4H12.6Z'),
    flaeche('M7.2 -3.4L11.5 -11.4L15.8 -3.4Z', 'farbe'),
    schatten('M11.5 -11.4L15.8 -3.4H13.4Z'),
    strich('M11.5 -.4V2.6', 1.2),
    strich('M-13.6 6.4h2.4M-6.6 4.8h2.4M4.4 7.6h2.2M9.4 5.4h2.4', 0.55),
  ],
  dungeon: [
    boden(15),
    // Felsen
    flaeche('M-14.6 10.4C-14 3 -10.4 -3.6 -4 -5.8C1.4 -7.8 8.6 -5 12 .6C13.6 3.6 14.4 7 14.6 10.4Z', STEIN),
    schatten('M7.4 -3.4C9.4 -2.2 11 -.8 12 .6C13.6 3.6 14.4 7 14.6 10.4H7.6C9 6.6 8.8 1.4 7.4 -3.4Z'),
    strich('M-11 2.8L-8.6 4.4M-9.6 7.8L-7.4 7M10 3.4L11.4 6', 0.6),
    // Steinbogen und Treppe ins Dunkel
    flaeche(tor(0, 10.4, 6, 14.6), PAPIER),
    flaeche(tor(0, 10.4, 4, 11.8), DUNKEL, 0.8),
    strich('M-3 8.2H3M-2.6 6.2H2.6M-2 4.4H2', 0.7, '#8a7a66'),
    flaeche('M-1.1 -4.6H1.1L.7 -2.2H-.7Z', STEIN, 0.6),
    strich('M-5.4 1.6H-4M4 1.6H5.4M-5.6 5.4H-4M4 5.4H5.6', 0.5),
    // Fackeln
    strich('M-8.2 3.2V-.4M8.2 3.2V-.4', 1),
    ...[-8.2, 8.2].map((x) => flaeche(flamme(x, -.2), 'farbe', 0.6)),
    ...[-8.2, 8.2].map((x) => ({ d: flamme(x, -.9, 0.5), f: '#f6d27a' })),
  ],
  hafen: [
    // Wellen
    strich('M-15.6 10.2q2 -1.4 4 0t4 0t4 0t4 0t4 0t4 0t4 0t4 0', 0.8, WASSER),
    strich('M-11.6 13q2 -1.2 4 0t4 0t4 0t4 0t4 0t4 0', 0.6, WASSER),
    // Hafenhaus
    flaeche('M-13.4 3.2V-3.4H-5.6V3.2Z', PAPIER),
    schatten('M-7.6 -3.4H-5.6V3.2H-7.6Z'),
    flaeche('M-14.8 -3.2L-9.5 -9L-4.2 -3.2Z', 'farbe'),
    schatten('M-9.5 -9L-4.2 -3.2H-6.6Z'),
    flaeche(tor(-10.6, 3.2, 1.2, 4), DUNKEL, 0.6),
    // Steg
    flaeche('M-15 3.2H3.4V5.2H-15Z', HOLZ),
    strich('M-13 5.2V10.4M-7.6 5.2V10.4M-2 5.2V10.4M2.4 5.2V9.6', 1.2),
    strich('M-10.4 3.2v2M-5 3.2v2M.4 3.2v2', 0.45),
    // Boot mit Segel
    strich('M9 6.4V-12.4', 1),
    flaeche('M9.7 -11.4Q14.4 -5 15.4 3H9.7Z', 'farbe', 0.9),
    schatten('M9.7 -1.4H14.9Q15.3 .8 15.4 3H9.7Z'),
    flaeche('M8.3 -8.6L3.6 3H8.3Z', PAPIER, 0.8),
    flaeche('M9 -12.4L12.4 -11.6L9 -10.8Z', 'farbe', 0.5),
    flaeche('M3 6.2H15.6L12.8 9.8H5.2Z', HOLZ),
    schatten('M3.8 7.6H14.4L12.8 9.8H5.2Z'),
  ],
  tempel: [
    boden(15.5),
    // Inneres
    schatten('M-11.6 -3.2H11.6V6.6H-11.6Z'),
    flaeche(tor(0, 6.6, 2.2, 7.6), DUNKEL, 0.7),
    // Säulen
    ...[-10.4, -6, 3.6, 8].map((x) => flaeche(`M${x} -3.2H${x + 2.4}V6.6H${x}Z`, PAPIER, 0.8)),
    ...[-10.4, -6, 3.6, 8].map((x) => schatten(`M${x + 1.5} -3.2H${x + 2.4}V6.6H${x + 1.5}Z`)),
    // Gebälk und Giebel
    flaeche('M-12.8 -5.2H12.8V-3.2H-12.8Z', PAPIER, 0.9),
    flaeche('M-14 -5.2L0 -13.4L14 -5.2Z', 'farbe'),
    schatten('M0 -13.4L14 -5.2H7Z'),
    flaeche('M-1.6 -7.4a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0Z', PAPIER, 0.6),
    // Stufen
    flaeche('M-12.6 6.6H12.6V8.4H-12.6Z', PAPIER, 0.8),
    flaeche('M-14.4 8.4H14.4V10.4H-14.4Z', STEIN, 0.8),
    schatten('M8 8.4H14.4V10.4H8Z'),
  ],
  turm: [
    boden(9),
    // Wimpel
    strich('M0 -16.8V-20.4', 0.8),
    flaeche('M0 -20.4L4.4 -19.2L0 -18Z', 'farbe', 0.6),
    // Schaft
    flaeche('M-4.2 10.4L-3.5 -5.6H3.5L4.2 10.4Z', STEIN),
    schatten('M1.4 -5.6H3.5L4.2 10.4H1.8Z'),
    flaeche(tor(0, 10.4, 1.5, 4), DUNKEL, 0.6),
    flaeche(tor(0, 2.4, 1, 3.2), DUNKEL, 0.6),
    strich('M-3.4 -1.2h2M1 4.4h2M-3.6 6.2h1.8', 0.5),
    // Kranz und Dach
    flaeche('M-4.8 -6.6H4.8V-4.6H-4.8Z', STEIN, 0.9),
    flaeche('M-5.8 -6.6L0 -17L5.8 -6.6Z', 'farbe'),
    schatten('M0 -17L5.8 -6.6H2Z'),
    flaeche(tor(0, -8.6, 0.8, 2.6), DUNKEL, 0.5),
  ],
  ruine: [
    boden(15),
    // linke Mauer mit Fensterbogen
    flaeche('M-13.6 10.4V-1.6L-11.8 -4.2L-10.6 -1.2L-8.8 -6.4L-7.2 -3L-6.2 -3.8V10.4Z', STEIN),
    schatten('M-8 -4.6L-7.2 -3L-6.2 -3.8V10.4H-8Z'),
    flaeche(tor(-10.2, 5.6, 1.5, 5), DUNKEL, 0.6),
    flaeche('M-13.6 2.4C-12.6 1.2 -11.2 1.8 -11.6 3.4C-12.4 4.6 -13.4 4.4 -13.6 3.8Z', GRUEN, 0.5),
    // gebrochene Säule mit zerrissener Fahne
    strich('M1 -3.6V-12', 0.8),
    flaeche('M1 -12L6.6 -11L5 -9.6L6.6 -8.2L1 -8.8Z', 'farbe', 0.6),
    flaeche('M-1.4 10.4V-3.4L-.4 -2.2L.6 -4.4L1.6 -2.6L2.6 -3.2V10.4Z', PAPIER),
    schatten('M1.2 -2.8L1.6 -2.6L2.6 -3.2V10.4H1.2Z'),
    // rechte Mauer, niedrig
    flaeche('M5.2 10.4V3L7.2 4L9 1.4L11 3.6L13.6 2.2V10.4Z', STEIN),
    schatten('M10.6 3.2L11 3.6L13.6 2.2V10.4H10.6Z'),
    strich('M6.4 7.2h2.4M-12.4 8.2h2', 0.5),
    // Schutt
    flaeche('M-5.6 10.6a1.6 1.1 0 1 1 3.2 0Z', STEIN, 0.6),
    flaeche('M2.8 10.6a1.7 1.3 0 1 1 3.4 0Z', STEIN, 0.6),
    flaeche('M13.6 10.6a1.2 .9 0 1 1 2.4 0Z', STEIN, 0.6),
  ],
  hoehle: [
    boden(15.5),
    // Felshügel
    flaeche('M-15.4 10.4C-14.4 4 -11.4 -2.6 -5.6 -5.6C-2.4 -8.6 3.4 -8.8 6.4 -5.8C10.4 -2.8 13.6 3.4 15.4 10.4Z', STEIN),
    schatten('M6.4 -5.8C10.4 -2.8 13.6 3.4 15.4 10.4H7.8C8.8 5.4 8.6 -.8 6.4 -5.8Z'),
    strich('M-9.6 .2L-7.6 1.6L-8.2 3.8M3.4 -5.2L4.6 -2.8M10.6 2.4L12 4.6', 0.6),
    flaeche('M-12.4 5.6C-11 4.6 -9.6 5 -9.4 6.4', GRUEN, 0.5),
    // Öffnung
    flaeche('M-6.4 10.4C-6.6 4.2 -3.4 .2 .4 .2C4.2 .2 6.6 4.4 6.8 10.4Z', DUNKEL, 0.9),
    strich('M-3.6 7.6Q-2 6.6 -.4 7.4', 0.5, '#6b5440'),
    // Grasbüschel
    strich('M-14 10.4q.2 -1.6 -.6 -2.6M-13 10.4q.4 -2 1.2 -2.8M12.4 10.4q.2 -1.4 -.4 -2.4M13.4 10.4q.4 -1.8 1 -2.4', 0.6, '#5d6e40'),
  ],
};

/** Schichten einer Ortsart mit eingesetzter Pinfarbe */
export function ortSchichten(a: OrtArt, farbe: string): Schicht[] {
  return GRAFIKEN[a].map((s) => (s.f === 'farbe' ? { ...s, f: farbe } : s));
}

/** Zeichnet eine Ortsgrafik auf eine Leinwand (Mittelpunkt im Ursprung, Feld −16 … 16 je `mass`). */
export function ortMalen(ctx: CanvasRenderingContext2D, a: OrtArt, farbe: string, mass: number) {
  ctx.save();
  ctx.scale(mass, mass);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const s of ortSchichten(a, farbe)) {
    const p = new Path2D(s.d);
    if (s.f) {
      ctx.fillStyle = s.f;
      ctx.fill(p);
    }
    if (s.s) {
      ctx.strokeStyle = s.sf ?? ORT_TINTE;
      ctx.lineWidth = s.s;
      ctx.stroke(p);
    }
  }
  ctx.restore();
}
