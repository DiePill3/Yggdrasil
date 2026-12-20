// Hexfeld-Mathematik für die Gefechtskarte (N7) und die Sicht der Spielfiguren (N10).
// Hexfelder mit flacher Oberseite („flat-top“): Ecken bei 0°, 60°, 120° …, Kanten laufen in 0°/60°/120°-Richtung.
// So liegt eine waagerecht gezeichnete Wand nach Drehen in 60°-Schritten immer genau auf einer Feldkante.
// Koordinaten: Achsenkoordinaten (q, r) mit s = −q − r; ein Feld ist 5 ft breit (Kante zu gegenüberliegender Kante).
// Reines TypeScript ohne Abhängigkeiten und nur mit löschbarer Typ-Syntax: `node scripts/hex-pruefen.mjs` lädt die Datei direkt.

export interface Hex {
  q: number;
  r: number;
}

export interface Punkt {
  x: number;
  y: number;
}

/** Lage des Rasters auf der Zeichenfläche: `groesse` = Abstand Mitte → Ecke in Bildpunkten, (x0, y0) = Mitte von Feld (0, 0). */
export interface HexLayout {
  groesse: number;
  x0: number;
  y0: number;
}

/** Fuß je Feld (D&D 5e) */
export const FT_PRO_FELD = 5;
const W3 = Math.sqrt(3);

/** Breite eines Feldes (Kante zu Kante, = Abstand zweier Feldmitten = 5 ft) in Bildpunkten */
export const feldBreite = (l: HexLayout) => l.groesse * W3;
/** Bildpunkte je Fuß */
export const pxProFt = (l: HexLayout) => feldBreite(l) / FT_PRO_FELD;

export const hex = (q: number, r: number): Hex => ({ q, r });
export const hexS = (h: Hex) => -h.q - h.r;
export const hexGleich = (a: Hex, b: Hex) => a.q === b.q && a.r === b.r;
export const hexPlus = (a: Hex, b: Hex): Hex => ({ q: a.q + b.q, r: a.r + b.r });
export const hexMinus = (a: Hex, b: Hex): Hex => ({ q: a.q - b.q, r: a.r - b.r });
/** Schlüssel für Map/Set, z. B. „3,-1“ */
export const hexSchluessel = (h: Hex) => `${h.q},${h.r}`;
export function hexAusSchluessel(s: string): Hex {
  const [q, r] = s.split(',').map(Number);
  return { q: q || 0, r: r || 0 };
}

/**
 * Die sechs Richtungen, im Uhrzeigersinn ab rechts unten (Bildschirm: y nach unten).
 * Richtung i zeigt zur Kantenmitte unter dem Winkel 30° + 60°·i.
 */
export const RICHTUNGEN: readonly Hex[] = [
  { q: 1, r: 0 },
  { q: 0, r: 1 },
  { q: -1, r: 1 },
  { q: -1, r: 0 },
  { q: 0, r: -1 },
  { q: 1, r: -1 },
];

export const nachbar = (h: Hex, richtung: number): Hex => hexPlus(h, RICHTUNGEN[((richtung % 6) + 6) % 6]);
export const nachbarn = (h: Hex): Hex[] => RICHTUNGEN.map((d) => hexPlus(h, d));

/** Abstand in Feldern (Anzahl Schritte von Feld zu Feld) */
export function abstand(a: Hex, b: Hex): number {
  const d = hexMinus(a, b);
  return (Math.abs(d.q) + Math.abs(d.r) + Math.abs(hexS(d))) / 2;
}
/** Abstand in Fuß (Felder × 5 ft) */
export const abstandFt = (a: Hex, b: Hex) => abstand(a, b) * FT_PRO_FELD;

/** Gebrochene Achsenkoordinaten auf das nächste Feld runden (über Würfelkoordinaten). */
export function hexRunden(q: number, r: number): Hex {
  const s = -q - r;
  let rq = Math.round(q);
  let rr = Math.round(r);
  const rs = Math.round(s);
  const dq = Math.abs(rq - q);
  const dr = Math.abs(rr - r);
  const ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  // −0 vermeiden (Schlüssel „-0,1“)
  return { q: rq + 0, r: rr + 0 };
}

/** Mitte eines Feldes in Bildpunkten */
export function hexZuPixel(h: Hex, l: HexLayout): Punkt {
  return { x: l.x0 + l.groesse * 1.5 * h.q, y: l.y0 + l.groesse * W3 * (h.r + h.q / 2) };
}

/** Feld, in dem ein Bildpunkt liegt */
export function pixelZuHex(p: Punkt, l: HexLayout): Hex {
  const x = (p.x - l.x0) / l.groesse;
  const y = (p.y - l.y0) / l.groesse;
  const q = (2 / 3) * x;
  const r = -x / 3 + y / W3;
  return hexRunden(q, r);
}

/** Die sechs Ecken eines Feldes (Ecke i unter 60°·i) */
export function ecken(h: Hex, l: HexLayout): Punkt[] {
  const m = hexZuPixel(h, l);
  return Array.from({ length: 6 }, (_, i) => {
    const w = (Math.PI / 3) * i;
    return { x: m.x + l.groesse * Math.cos(w), y: m.y + l.groesse * Math.sin(w) };
  });
}

/** Die Kante zum Nachbarn in Richtung `richtung` als Strecke (für Wände und Türen, N10) */
export function kante(h: Hex, richtung: number, l: HexLayout): [Punkt, Punkt] {
  const e = ecken(h, l);
  const i = ((richtung % 6) + 6) % 6;
  return [e[i], e[(i + 1) % 6]];
}

/** Mitte der Kante in Richtung `richtung` und ihr Winkel in Grad (0, 60 oder 120) */
export function kantenMitte(h: Hex, richtung: number, l: HexLayout): Punkt & { winkel: number } {
  const [a, b] = kante(h, richtung, l);
  const i = ((richtung % 6) + 6) % 6;
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, winkel: (120 + 60 * i) % 180 };
}

/** Nächste Kante zu einem Bildpunkt: Feld, Richtung, Mitte und Winkel */
export function naechsteKante(p: Punkt, l: HexLayout): { feld: Hex; richtung: number; x: number; y: number; winkel: number } {
  const feld = pixelZuHex(p, l);
  const m = hexZuPixel(feld, l);
  const grad = (Math.atan2(p.y - m.y, p.x - m.x) * 180) / Math.PI;
  const richtung = (((Math.round((grad - 30) / 60) % 6) + 6) % 6) as number;
  return { feld, richtung, ...kantenMitte(feld, richtung, l) };
}

/** SVG-Pfad eines Feldes */
export function hexPfad(h: Hex, l: HexLayout): string {
  return 'M' + ecken(h, l).map((e) => `${r2(e.x)},${r2(e.y)}`).join('L') + 'Z';
}
const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Felder auf der geraden Linie von a nach b (beide eingeschlossen), Länge = abstand + 1.
 * Ein winziger Versatz verhindert, dass Punkte genau auf einer Kante zwischen zwei Feldern landen.
 */
export function linie(a: Hex, b: Hex): Hex[] {
  const n = abstand(a, b);
  if (n === 0) return [{ ...a }];
  const e = 1e-6;
  const aq = a.q + e,
    ar = a.r + e;
  const bq = b.q + e,
    br = b.r + e;
  const aus: Hex[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    aus.push(hexRunden(aq + (bq - aq) * t, ar + (br - ar) * t));
  }
  return aus;
}

/** Alle Felder im Umkreis von `n` Feldern um `mitte` (für Reichweiten und Lichtradien) */
export function umkreis(mitte: Hex, n: number): Hex[] {
  const aus: Hex[] = [];
  for (let q = -n; q <= n; q++) {
    for (let r = Math.max(-n, -q - n); r <= Math.min(n, -q + n); r++) aus.push({ q: mitte.q + q, r: mitte.r + r });
  }
  return aus;
}

// ---------- Rechteckige Karte (Spalten versetzt, „odd-q“) ----------

/** Spalte/Zeile einer rechteckigen Karte → Achsenkoordinaten (ungerade Spalten sind halb nach unten versetzt) */
export function versatzZuHex(spalte: number, zeile: number): Hex {
  return { q: spalte, r: zeile - (spalte - (spalte & 1)) / 2 };
}
/** Achsenkoordinaten → Spalte/Zeile einer rechteckigen Karte */
export function hexZuVersatz(h: Hex): { spalte: number; zeile: number } {
  return { spalte: h.q, zeile: h.r + (h.q - (h.q & 1)) / 2 };
}
/** Liegt das Feld auf einer Karte mit `breite` × `hoehe` Feldern? */
export function imRaster(h: Hex, breite: number, hoehe: number): boolean {
  const { spalte, zeile } = hexZuVersatz(h);
  return spalte >= 0 && spalte < breite && zeile >= 0 && zeile < hoehe;
}
/** Layout, bei dem eine Karte mit Rand 0 genau in der Ecke (0, 0) beginnt */
export const kartenLayout = (groesse: number): HexLayout => ({ groesse, x0: groesse, y0: (groesse * W3) / 2 });
/** Größe einer rechteckigen Karte in Bildpunkten */
export function kartenMasse(breite: number, hoehe: number, groesse: number): { b: number; h: number } {
  return { b: groesse * (1.5 * breite + 0.5), h: groesse * W3 * (hoehe + 0.5) };
}
/** Alle Felder einer rechteckigen Karte, spaltenweise */
export function rasterFelder(breite: number, hoehe: number): Hex[] {
  const aus: Hex[] = [];
  for (let s = 0; s < breite; s++) for (let z = 0; z < hoehe; z++) aus.push(versatzZuHex(s, z));
  return aus;
}
