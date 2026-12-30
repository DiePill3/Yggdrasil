// Zeichnung des Gruppenmarkers (P35): Wappentropfen mit drei Gestalten und Wimpel, selbst gezeichnet. Eine Quelle für
// 2D, Vorschau, PNG (SVG) und 3D (Leinwand). Ursprung = Stelle auf der Karte (Spitze unten), y nach oben negativ.
export interface ZeichenTeil {
  d: string;
  fill?: string;
  stroke?: string;
  w?: number;
}

const GOLD = '#f2d08a';
const ROT = '#7d1f2d';
const HELL = '#fff6e0';

export const GRUPPE_TEILE: ZeichenTeil[] = [
  { d: 'M-7 0A7 2.4 0 1 0 7 0A7 2.4 0 1 0 -7 0Z', fill: '#00000040' },
  { d: 'M0 -43V-60', stroke: '#3d2a1c', w: 2 },
  { d: 'M0.6 -60L16 -56L10.5 -53.2L15 -49.5L0.6 -50Z', fill: GOLD, stroke: '#3d2a1c', w: 1 },
  { d: 'M0 0C-3.5 -8 -18 -13 -18 -27A18 18 0 1 1 18 -27C18 -13 3.5 -8 0 0Z', fill: ROT, stroke: '#3d2a1c', w: 4 },
  { d: 'M0 0C-3.5 -8 -18 -13 -18 -27A18 18 0 1 1 18 -27C18 -13 3.5 -8 0 0Z', fill: ROT, stroke: GOLD, w: 2 },
  // Außen zwei Gestalten, davor die mittlere
  { d: 'M-11.6 -29.6A2.9 2.9 0 1 1 -5.8 -29.6A2.9 2.9 0 1 1 -11.6 -29.6ZM-14 -18.5C-14 -23.5 -12 -25.7 -8.7 -25.7C-5.4 -25.7 -3.4 -23.5 -3.4 -18.5Z', fill: GOLD },
  { d: 'M5.8 -29.6A2.9 2.9 0 1 1 11.6 -29.6A2.9 2.9 0 1 1 5.8 -29.6ZM3.4 -18.5C3.4 -23.5 5.4 -25.7 8.7 -25.7C12 -25.7 14 -23.5 14 -18.5Z', fill: GOLD },
  { d: 'M-3.8 -33.4A3.8 3.8 0 1 1 3.8 -33.4A3.8 3.8 0 1 1 -3.8 -33.4ZM-6.6 -15.5C-6.6 -24.5 -4.2 -28.4 0 -28.4C4.2 -28.4 6.6 -24.5 6.6 -15.5Z', fill: HELL, stroke: ROT, w: 1.4 },
];

/** Höhe der Zeichnung über der Stelle und Mitte des Tropfens */
export const GRUPPE_HOCH = 62;
export const GRUPPE_MITTE = -27;

/** Auf eine Leinwand malen; der Ursprung liegt schon an der Stelle */
export function gruppeMalen(ctx: CanvasRenderingContext2D) {
  ctx.lineJoin = 'round';
  for (const t of GRUPPE_TEILE) {
    const pfad = new Path2D(t.d);
    if (t.fill) {
      ctx.fillStyle = t.fill;
      ctx.fill(pfad);
    }
    if (t.stroke) {
      ctx.strokeStyle = t.stroke;
      ctx.lineWidth = t.w ?? 1;
      ctx.stroke(pfad);
    }
  }
}
