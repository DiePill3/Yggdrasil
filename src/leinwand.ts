/** Datenmodell der Leinwand (unendliches Whiteboard). */

export type Punkt = { x: number; y: number };
export type Kasten = { x: number; y: number; b: number; h: number };
export type FormArt = 'rechteck' | 'ellipse' | 'raute';
/** Ende eines Pfeils: frei (x, y) oder an einem Objekt angedockt (id). */
export type Anker = { id?: string; x: number; y: number };

type MitKasten = Kasten & { id: string; farbe?: string };
/** Freihandlinie; `punkte` = [x0, y0, x1, y1 …] relativ zur linken oberen Ecke. */
export type Stift = MitKasten & { art: 'stift'; punkte: number[]; staerke: number };
export type Notiz = MitKasten & { art: 'notiz'; text: string };
export type TextObj = MitKasten & { art: 'text'; text: string; groesse: number };
export type Form = MitKasten & { art: 'form'; form: FormArt; text?: string; gefuellt?: boolean; staerke: number };
export type Rahmen = MitKasten & { art: 'rahmen'; titel: string };
export type Bild = MitKasten & { art: 'bild'; datei: string };
export type KartenKachel = MitKasten & { art: 'karte'; karte: string };
export type Pfeil = {
  id: string;
  art: 'pfeil';
  farbe?: string;
  von: Anker;
  zu: Anker;
  staerke: number;
  spitze: 'keine' | 'ende' | 'beide';
  linie: 'voll' | 'strich';
  text?: string;
};
export type KastenObjekt = Stift | Notiz | TextObj | Form | Rahmen | Bild | KartenKachel;
export type Objekt = KastenObjekt | Pfeil;

export interface LeinwandDaten {
  objekte: Objekt[];
}

export const neueId = () => Math.random().toString(36).slice(2, 10);

export const NOTIZ_FARBEN: Record<string, string> = {
  gelb: '#f3e3a1',
  orange: '#f5cfa3',
  rosa: '#f2c4d0',
  lila: '#d9c9ef',
  blau: '#bcd5f0',
  gruen: '#bfe3c6',
  grau: '#e2ddd5',
};

/** Strichfarben; „text“ folgt dem hellen/dunklen Farbschema. */
export const STRICH_FARBEN = ['text', '#b23b3b', '#d9822b', '#c9a227', '#3f8f4f', '#2f6fb0', '#7b4fa8', '#8a4b2a'];

export const farbeVon = (f?: string) => (!f || f === 'text' ? 'var(--text)' : f);

export function leinwandDaten(roh: unknown): LeinwandDaten {
  const d = (roh ?? {}) as Partial<LeinwandDaten>;
  const objekte = Array.isArray(d.objekte) ? d.objekte.filter((o) => o && typeof o === 'object' && o.id && o.art) : [];
  return { objekte };
}

export const istKasten = (o: Objekt): o is KastenObjekt => o.art !== 'pfeil';

export const mitte = (k: Kasten): Punkt => ({ x: k.x + k.b / 2, y: k.y + k.h / 2 });

/** Punkt auf dem Rand von k in Richtung ziel (vom Mittelpunkt aus), mit kleinem Abstand. */
export function randPunkt(k: Kasten, ziel: Punkt, abstand = 4): Punkt {
  const m = mitte(k);
  const dx = ziel.x - m.x;
  const dy = ziel.y - m.y;
  if (!dx && !dy) return m;
  const t = Math.min((k.b / 2 + abstand) / Math.abs(dx || 1e-9), (k.h / 2 + abstand) / Math.abs(dy || 1e-9));
  return { x: m.x + dx * Math.min(t, 1), y: m.y + dy * Math.min(t, 1) };
}

export type ObjektMap = Map<string, Objekt>;

/** Tatsächliche Anfangs- und Endpunkte eines Pfeils (angedockte Enden sitzen am Rand des Objekts). */
export function pfeilPunkte(p: Pfeil, map: ObjektMap): { a: Punkt; b: Punkt } {
  const ka = p.von.id ? map.get(p.von.id) : undefined;
  const kb = p.zu.id ? map.get(p.zu.id) : undefined;
  const boxA = ka && istKasten(ka) ? ka : undefined;
  const boxB = kb && istKasten(kb) ? kb : undefined;
  const ma = boxA ? mitte(boxA) : { x: p.von.x, y: p.von.y };
  const mb = boxB ? mitte(boxB) : { x: p.zu.x, y: p.zu.y };
  return { a: boxA ? randPunkt(boxA, mb) : ma, b: boxB ? randPunkt(boxB, ma) : mb };
}

export function umriss(o: Objekt, map: ObjektMap): Kasten {
  if (istKasten(o)) return { x: o.x, y: o.y, b: o.b, h: o.h };
  const { a, b } = pfeilPunkte(o, map);
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), b: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}

export const kastenAus = (p: Punkt, q: Punkt): Kasten => ({
  x: Math.min(p.x, q.x),
  y: Math.min(p.y, q.y),
  b: Math.abs(p.x - q.x),
  h: Math.abs(p.y - q.y),
});

export const schneidet = (a: Kasten, b: Kasten) => a.x <= b.x + b.b && b.x <= a.x + a.b && a.y <= b.y + b.h && b.y <= a.y + a.h;
export const enthaelt = (aussen: Kasten, innen: Kasten) =>
  innen.x >= aussen.x && innen.y >= aussen.y && innen.x + innen.b <= aussen.x + aussen.b && innen.y + innen.h <= aussen.y + aussen.h;
const drin = (k: Kasten, p: Punkt) => p.x >= k.x && p.x <= k.x + k.b && p.y >= k.y && p.y <= k.y + k.h;

/** Oberstes Objekt (kein Pfeil, keine Linie) unter einem Punkt – Rahmen zuletzt. */
export function objektAn(p: Punkt, objekte: Objekt[], ohne?: string): KastenObjekt | undefined {
  const kandidaten = objekte.filter((o): o is KastenObjekt => istKasten(o) && o.art !== 'stift' && o.id !== ohne && drin(o, p));
  return [...kandidaten].reverse().find((o) => o.art !== 'rahmen') ?? kandidaten.reverse()[0];
}

export function verschoben(o: Objekt, dx: number, dy: number): Objekt {
  if (istKasten(o)) return { ...o, x: Math.round(o.x + dx), y: Math.round(o.y + dy) };
  return {
    ...o,
    von: { ...o.von, x: o.von.x + dx, y: o.von.y + dy },
    zu: { ...o.zu, x: o.zu.x + dx, y: o.zu.y + dy },
  };
}

/** Setzt neue Maße; Freihandlinien werden dabei mitgestreckt. */
export function skaliert(o: KastenObjekt, k: Kasten): KastenObjekt {
  const neu = { ...o, x: Math.round(k.x), y: Math.round(k.y), b: Math.round(k.b), h: Math.round(k.h) };
  if (o.art === 'stift') {
    const fx = o.b > 1 ? k.b / o.b : 1;
    const fy = o.h > 1 ? k.h / o.h : 1;
    (neu as Stift).punkte = o.punkte.map((v, i) => Math.round((i % 2 ? v * fy : v * fx) * 10) / 10);
  }
  return neu;
}

/** Freihandlinie aus absoluten Punkten. */
export function stiftAus(abs: number[], farbe: string, staerke: number): Stift {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (let i = 0; i < abs.length; i += 2) {
    x1 = Math.min(x1, abs[i]);
    x2 = Math.max(x2, abs[i]);
    y1 = Math.min(y1, abs[i + 1]);
    y2 = Math.max(y2, abs[i + 1]);
  }
  const punkte = abs.map((v, i) => Math.round((v - (i % 2 ? y1 : x1)) * 10) / 10);
  return { id: neueId(), art: 'stift', x: Math.round(x1), y: Math.round(y1), b: Math.max(1, x2 - x1), h: Math.max(1, y2 - y1), punkte, farbe, staerke };
}

/** Glatter SVG-Pfad durch die Punkte (quadratische Kurven durch die Mittelpunkte). */
export function stiftPfad(pt: number[]): string {
  if (pt.length < 4) return pt.length === 2 ? `M${pt[0]} ${pt[1]}L${pt[0]} ${pt[1]}` : '';
  let d = `M${pt[0]} ${pt[1]}`;
  for (let i = 2; i < pt.length - 2; i += 2) {
    const mx = (pt[i] + pt[i + 2]) / 2;
    const my = (pt[i + 1] + pt[i + 3]) / 2;
    d += `Q${pt[i]} ${pt[i + 1]} ${mx} ${my}`;
  }
  return d + `L${pt[pt.length - 2]} ${pt[pt.length - 1]}`;
}

/** Kopiert Objekte mit neuen IDs; Pfeile zwischen kopierten Objekten docken an die Kopien an. */
export function kopien(objekte: Objekt[], dx: number, dy: number): Objekt[] {
  const ids = new Map(objekte.map((o) => [o.id, neueId()]));
  return objekte.map((o) => {
    const k = { ...verschoben(o, dx, dy), id: ids.get(o.id)! } as Objekt;
    if (k.art === 'pfeil') {
      const um = (a: Anker): Anker => (a.id && ids.has(a.id) ? { ...a, id: ids.get(a.id) } : a);
      return { ...k, von: um(k.von), zu: um(k.zu) };
    }
    return k;
  });
}

/** Entfernt Objekte; Pfeile, die an ihnen hingen, behalten ihre Lage als freie Enden. */
export function ohneObjekte(objekte: Objekt[], weg: Set<string>): Objekt[] {
  const map: ObjektMap = new Map(objekte.map((o) => [o.id, o]));
  return objekte
    .filter((o) => !weg.has(o.id))
    .map((o) => {
      if (o.art !== 'pfeil' || !((o.von.id && weg.has(o.von.id)) || (o.zu.id && weg.has(o.zu.id)))) return o;
      const { a, b } = pfeilPunkte(o, map);
      return {
        ...o,
        von: o.von.id && weg.has(o.von.id) ? { x: a.x, y: a.y } : o.von,
        zu: o.zu.id && weg.has(o.zu.id) ? { x: b.x, y: b.y } : o.zu,
      };
    });
}

/** Kurzer Klartext aus Markdown für Vorschauen. */
export const auszug = (text: string, n = 180) =>
  text
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, a: string, b?: string) => b || a)
    .replace(/[#*_>`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);
