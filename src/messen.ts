// Lineal und Zauberflächen (P4) auf dem Hexraster der Gefechtskarte (ein Feld = 5 ft, Kante zu Kante).
// Reines TypeScript ohne Abhängigkeiten außer hex.ts und nur mit löschbarer Typ-Syntax:
// `node scripts/flaechen-pruefen.mjs` lädt die Datei direkt.
//
// Regel für getroffene Felder (festgelegt, Prüffälle in scripts/flaechen-pruefen.mjs):
//   Ein Feld zählt, wenn sein Mittelpunkt in der Fläche oder genau auf ihrem Rand liegt (Toleranz 1e-6 ft).
//   – Kugel/Kreis: Mittelpunkt im Abstand ≤ Radius vom Ursprung (Ursprungsfeld zählt).
//   – Würfel: Quadrat mit Kante K, mittig auf dem Ursprung, in Richtung `winkel` gedreht (Ursprungsfeld zählt).
//   – Linie: Rechteck Länge L × Breite B, beginnt am Ursprung (Ursprungsfeld zählt nicht – dort steht der Zaubernde).
//     Ausnahme vom Rand: Liegen Mittelpunkte genau auf beiden Längsrändern (Linie in Eckrichtung), zählt nur der rechte
//     Rand in Blickrichtung – sonst würde eine 5-ft-Linie dort zum doppelt breiten Zickzack.
//   – Kegel: Dreieck, dessen Breite an jeder Stelle gleich dem Abstand zur Spitze ist (5e, Öffnung ≈ 53,13°),
//     Länge L entlang der Richtung; die Spitze liegt im Ursprung, das Ursprungsfeld zählt nicht.
// Ursprünge rasten im Editor auf Feldmitten ein, Richtungen in 30°-Schritten (Kanten- und Eckrichtungen der Hexfelder).
import { FT_PRO_FELD, abstand, hexGleich, hexZuPixel, imRaster, linie, pixelZuHex, pxProFt, umkreis } from './hex.ts';
import type { Hex, HexLayout, Punkt } from './hex.ts';
import type { Flaeche, FlaechenForm } from './flaechen.mjs';

const EPS = 1e-6;
const GRAD = Math.PI / 180;

export const FORM_NAMEN: Record<FlaechenForm, string> = { kegel: 'Kegel', kugel: 'Kugel/Kreis', linie: 'Linie', wuerfel: 'Würfel' };
export const FORM_SYMBOLE: Record<FlaechenForm, string> = { kegel: '◣', kugel: '◯', linie: '━', wuerfel: '▢' };
/** Übliche Größen zum Vorschlagen (ft) */
export const STANDARD_GROESSE: Record<FlaechenForm, number> = { kegel: 15, kugel: 20, linie: 60, wuerfel: 15 };

/** Fläche ohne Verwaltungsfelder – genug für die Geometrie */
export type FlaechenMass = Pick<Flaeche, 'form' | 'winkel' | 'groesse' | 'breite'>;

/** Liegt der Punkt (dx, dy) – in ft relativ zum Ursprung, y nach unten – in der Fläche (Rand eingeschlossen)? */
export function imBereich(f: FlaechenMass, dx: number, dy: number): boolean {
  const w = f.winkel * GRAD;
  const entlang = dx * Math.cos(w) + dy * Math.sin(w);
  const querS = -dx * Math.sin(w) + dy * Math.cos(w);
  const quer = Math.abs(querS);
  const L = f.groesse;
  switch (f.form) {
    case 'kugel':
      return Math.hypot(dx, dy) <= L + EPS;
    case 'wuerfel':
      return Math.abs(entlang) <= L / 2 + EPS && quer <= L / 2 + EPS;
    case 'linie':
      // halboffen quer zur Richtung: liegen Mittelpunkte genau auf beiden Längsrändern (Eckrichtungen), zählt nur die rechte Seite
      return entlang > EPS && entlang <= L + EPS && querS > -(f.breite ?? FT_PRO_FELD) / 2 + EPS && querS <= (f.breite ?? FT_PRO_FELD) / 2 + EPS;
    case 'kegel':
      return entlang > EPS && entlang <= L + EPS && quer <= entlang / 2 + EPS;
  }
}

/** Größte Entfernung eines Flächenpunkts vom Ursprung in ft */
export function reichweite(f: FlaechenMass): number {
  const L = f.groesse;
  if (f.form === 'kugel') return L;
  if (f.form === 'wuerfel') return (L * Math.SQRT2) / 2;
  if (f.form === 'linie') return Math.hypot(L, (f.breite ?? FT_PRO_FELD) / 2);
  return Math.hypot(L, L / 2);
}

/**
 * Getroffene Felder einer Fläche mit Ursprung `ursprung` (Bildpunkte). Mit `raster` nur Felder auf der Karte.
 * Reihenfolge: wie `umkreis` (spaltenweise), ohne Doppelte.
 */
export function getroffeneFelder(
  f: FlaechenMass,
  ursprung: Punkt,
  l: HexLayout,
  raster?: { breite: number; hoehe: number },
  /** Mauern schirmen ab (P22): nur Felder mit Sichtlinie vom Ursprung */
  frei?: (von: Punkt, h: Hex) => boolean,
): Hex[] {
  const k = pxProFt(l);
  const n = Math.min(300, Math.ceil(reichweite(f) / FT_PRO_FELD) + 2); // 300 Felder reichen von Ecke zu Ecke der größten Karte
  return umkreis(pixelZuHex(ursprung, l), n).filter((h) => {
    if (raster && !imRaster(h, raster.breite, raster.hoehe)) return false;
    const m = hexZuPixel(h, l);
    return imBereich(f, (m.x - ursprung.x) / k, (m.y - ursprung.y) / k) && (!frei || frei(ursprung, h));
  });
}

/** Umriss der Fläche in Bildpunkten: Kreis (`r`) oder Vieleck (`punkte`) */
export function umriss(f: FlaechenMass, u: Punkt, l: HexLayout): { r: number } | { punkte: Punkt[] } {
  const k = pxProFt(l);
  const L = f.groesse * k;
  if (f.form === 'kugel') return { r: L };
  const w = f.winkel * GRAD;
  const c = Math.cos(w);
  const s = Math.sin(w);
  /** (entlang, quer) in Bildpunkten → Bildpunkt */
  const p = (a: number, q: number): Punkt => ({ x: u.x + a * c - q * s, y: u.y + a * s + q * c });
  if (f.form === 'wuerfel') return { punkte: [p(-L / 2, -L / 2), p(L / 2, -L / 2), p(L / 2, L / 2), p(-L / 2, L / 2)] };
  if (f.form === 'linie') {
    const b = ((f.breite ?? FT_PRO_FELD) * k) / 2;
    return { punkte: [p(0, -b), p(L, -b), p(L, b), p(0, b)] };
  }
  return { punkte: [p(0, 0), p(L, -L / 2), p(L, L / 2)] };
}

/** Winkel (Grad, 0–360) vom Ursprung zum Punkt; mit `schritt` gerundet (z. B. 30° = Kanten- und Eckrichtungen) */
export function winkelZu(u: Punkt, p: Punkt, schritt = 0): number {
  let g = Math.atan2(p.y - u.y, p.x - u.x) / GRAD;
  if (schritt > 0) g = Math.round(g / schritt) * schritt;
  return Math.round((((g % 360) + 360) % 360) * 10) / 10;
}

/** Ursprung einer Fläche: angeheftet = Lage der Figur bzw. des Markers (falls vorhanden), sonst eigene Lage */
export function flaechenUrsprung(f: Pick<Flaeche, 'x' | 'y' | 'figur'>, dinge: { id: string; x: number; y: number }[]): Punkt {
  const d = f.figur ? dinge.find((x) => x.id === f.figur) : undefined;
  return d ? { x: d.x, y: d.y } : { x: f.x, y: f.y };
}

/** Kurzbeschreibung, z. B. „Kegel 15 ft“ oder „Linie 60 × 5 ft“ */
export function flaechenText(f: FlaechenMass): string {
  const zahl = (v: number) => v.toLocaleString('de-DE');
  if (f.form === 'linie') return `Linie ${zahl(f.groesse)} × ${zahl(f.breite ?? FT_PRO_FELD)} ft`;
  if (f.form === 'kugel') return `Kugel/Kreis r = ${zahl(f.groesse)} ft`;
  return `${FORM_NAMEN[f.form]} ${zahl(f.groesse)} ft`;
}

// ---------- Lineal ----------

/** Länge jedes Abschnitts eines Wegs (Felder zwischen aufeinanderfolgenden Punkten) und Summe – in Feldern */
export function wegAbschnitte(punkte: Hex[]): { abschnitte: number[]; gesamt: number } {
  const abschnitte: number[] = [];
  for (let i = 1; i < punkte.length; i++) abschnitte.push(abstand(punkte[i - 1], punkte[i]));
  return { abschnitte, gesamt: abschnitte.reduce((a, b) => a + b, 0) };
}

/** Alle Felder entlang des Wegs in Laufreihenfolge (Start eingeschlossen, keine doppelten Knickfelder) */
export function wegFelder(punkte: Hex[]): Hex[] {
  if (!punkte.length) return [];
  const aus: Hex[] = [{ ...punkte[0] }];
  for (let i = 1; i < punkte.length; i++) {
    for (const h of linie(punkte[i - 1], punkte[i]).slice(1)) if (!hexGleich(h, aus[aus.length - 1])) aus.push(h);
  }
  return aus;
}

/** Wegpunkt anhängen, wenn er sich vom letzten unterscheidet */
export function wegpunktDazu(punkte: Hex[], h: Hex): Hex[] {
  return punkte.length && hexGleich(punkte[punkte.length - 1], h) ? punkte : [...punkte, h];
}

/** ft-Text, z. B. „25 ft“ */
export const ftText = (felder: number) => `${(felder * FT_PRO_FELD).toLocaleString('de-DE')} ft`;
