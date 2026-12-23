// Frei gezeichnete Mauern auf der Gefechtskarte (P22): Linienzüge aus Segmenten, nicht nur auf Hexkanten.
// Arten: Mauer (Sicht + Bewegung), Tür (offen/zu/verschlossen), Fenster (Sicht ja, Bewegung nein),
// unsichtbare Wand (nur Bewegung) und niedrige Mauer (nur Markierung, halbe Deckung).
// Alte Kantenwände sind Stempel (`stempelArt(art).blockiert`) und wirken weiter; `stempelZuMauern` stellt sie um.
// Reines TypeScript mit löschbarer Typ-Syntax: Browser, Server (server/gefecht.mjs) und `npm run pruefen:mauern` laden die Datei.
//
// Regeln (Prüffälle in scripts/mauern-pruefen.mjs):
//   – Sicht/Licht: Strahl gegen Segmente (sicht.ts, `WandIndex`), sperren: Mauer, Tür zu/verschlossen.
//   – Bewegung: Schritt von Feldmitte zu Feldmitte darf kein Sperrsegment kreuzen (Mauer, Tür zu/verschlossen,
//     Fenster, unsichtbare Wand). Erreichbar = über solche Schritte verbunden (Breitensuche im Raster).
//   – Tür schalten: Spieler nur angrenzend (Abstand Figur → Tür höchstens ½ Figur + 1 Feld) und nie „verschlossen“.
import { abstand, ecken, hexSchluessel, hexZuPixel, imRaster, kartenLayout, nachbarn, pixelZuHex } from './hex.ts';
import type { Hex, HexLayout, Punkt } from './hex.ts';
import { WandIndex, feldFrei, waendeAusStempeln } from './sicht.ts';
import type { BlockerInfo, Strecke, WandStempel } from './sicht.ts';

export type MauerArt = 'mauer' | 'tuer' | 'fenster' | 'unsichtbar' | 'niedrig';
export type TuerZustand = 'zu' | 'offen' | 'verschlossen';

export interface GkMauer {
  id: string;
  art: MauerArt;
  /** Eckpunkte in Bildpunkten (Zoom 1), mindestens zwei */
  punkte: Punkt[];
  /** Linienzug geschlossen (Rechteck, Kreis, Raum): letzter Punkt verbindet zum ersten */
  zu?: boolean;
  /** Nur Türen; fehlt = zu */
  tuer?: TuerZustand;
  nurDm?: boolean;
  /** Ebene (P12); fehlt = erste */
  stock?: string;
  /** Zeitpunkt der letzten Türschaltung (ms): beim Zusammenführen gewinnt die neuere */
  t?: number;
}

export interface MauerArtInfo {
  id: MauerArt;
  name: string;
  /** kurz für Knöpfe */
  kurz: string;
  symbol: string;
  /** sperrt Sicht und Licht */
  sicht: boolean;
  /** sperrt Bewegung */
  bewegung: boolean;
  hinweis: string;
}

export const MAUER_ARTEN: MauerArtInfo[] = [
  { id: 'mauer', name: 'Mauer', kurz: 'Mauer', symbol: '▬', sicht: true, bewegung: true, hinweis: 'Sperrt Sicht, Licht und Bewegung' },
  { id: 'tuer', name: 'Tür', kurz: 'Tür', symbol: '🚪', sicht: true, bewegung: true, hinweis: 'Geschlossen wie eine Mauer, offen frei; verschlossen öffnet nur die Spielleitung' },
  { id: 'fenster', name: 'Fenster', kurz: 'Fenster', symbol: '▭', sicht: false, bewegung: true, hinweis: 'Sicht und Licht gehen durch, Figuren nicht' },
  { id: 'unsichtbar', name: 'Unsichtbare Wand', kurz: 'Unsichtbar', symbol: '┆', sicht: false, bewegung: true, hinweis: 'Nur für die Bewegung, Spieler sehen sie nicht' },
  { id: 'niedrig', name: 'Niedrige Mauer', kurz: 'Niedrig', symbol: '┅', sicht: false, bewegung: false, hinweis: 'Nur Markierung (halbe Deckung), sperrt nichts' },
];
export const mauerArt = (id: string | undefined): MauerArtInfo => MAUER_ARTEN.find((a) => a.id === id) ?? MAUER_ARTEN[0];
export const TUER_ZUSTAENDE: { id: TuerZustand; name: string }[] = [
  { id: 'zu', name: 'Geschlossen' },
  { id: 'offen', name: 'Offen' },
  { id: 'verschlossen', name: 'Verschlossen' },
];

const MAX_MAUERN = 3000;
const MAX_PUNKTE = 400;
const r1 = (v: number) => Math.round(v * 10) / 10;
const zahl = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1e5, Math.max(-1e5, v)) : null);

/** Gespeicherte (auch fremde oder kaputte) Mauern bereinigen; ungültige fallen weg */
export function mauernDaten(roh: unknown): GkMauer[] {
  if (!Array.isArray(roh)) return [];
  const aus: GkMauer[] = [];
  const ids = new Set<string>();
  for (const m of roh.slice(0, MAX_MAUERN)) {
    if (!m || typeof m !== 'object') continue;
    const o = m as Record<string, unknown>;
    if (typeof o.id !== 'string' || !o.id || ids.has(o.id)) continue;
    const punkte: Punkt[] = [];
    for (const p of Array.isArray(o.punkte) ? o.punkte.slice(0, MAX_PUNKTE) : []) {
      const x = zahl((p as Punkt)?.x);
      const y = zahl((p as Punkt)?.y);
      if (x === null || y === null) continue;
      const letzter = punkte[punkte.length - 1];
      if (letzter && Math.abs(letzter.x - x) < 0.05 && Math.abs(letzter.y - y) < 0.05) continue;
      punkte.push({ x: r1(x), y: r1(y) });
    }
    if (punkte.length < 2) continue;
    const art = MAUER_ARTEN.some((a) => a.id === o.art) ? (o.art as MauerArt) : 'mauer';
    const zu = o.zu === true && punkte.length >= 3;
    ids.add(o.id);
    aus.push({
      id: o.id,
      art,
      punkte,
      ...(zu ? { zu: true } : {}),
      ...(art === 'tuer' && (o.tuer === 'offen' || o.tuer === 'verschlossen') ? { tuer: o.tuer } : {}),
      ...(o.nurDm === true ? { nurDm: true } : {}),
      ...(typeof o.stock === 'string' && o.stock ? { stock: o.stock } : {}),
      ...(typeof o.t === 'number' && Number.isFinite(o.t) ? { t: o.t } : {}),
    });
  }
  return aus;
}

/** Segmente eines Linienzugs (geschlossen: auch letzter → erster Punkt) */
export function segmente(m: Pick<GkMauer, 'punkte' | 'zu'>): Strecke[] {
  const s: Strecke[] = [];
  for (let i = 1; i < m.punkte.length; i++) s.push({ a: m.punkte[i - 1], b: m.punkte[i] });
  if (m.zu && m.punkte.length >= 3) s.push({ a: m.punkte[m.punkte.length - 1], b: m.punkte[0] });
  return s;
}
export const segmentAnzahl = (m: Pick<GkMauer, 'punkte' | 'zu'>) => m.punkte.length - 1 + (m.zu && m.punkte.length >= 3 ? 1 : 0);

const tuerOffen = (m: GkMauer) => m.art === 'tuer' && m.tuer === 'offen';
export const sperrtSicht = (m: GkMauer) => mauerArt(m.art).sicht && !tuerOffen(m);
export const sperrtBewegung = (m: GkMauer) => mauerArt(m.art).bewegung && !tuerOffen(m);

/** Sperrsegmente der Mauern: für Sicht/Licht und für Bewegung */
export function mauerStrecken(mauern: GkMauer[]): { sicht: Strecke[]; bewegung: Strecke[] } {
  const sicht: Strecke[] = [];
  const bewegung: Strecke[] = [];
  for (const m of mauern) {
    if (!sperrtSicht(m) && !sperrtBewegung(m)) continue;
    const s = segmente(m);
    if (sperrtSicht(m)) sicht.push(...s);
    if (sperrtBewegung(m)) bewegung.push(...s);
  }
  return { sicht, bewegung };
}

/** Feldbreite bei der Standard-Gefechtskarte (HEX_GROESSE 30 in gefechtskarte.ts) */
export const FELD_PX_STANDARD = 30 * Math.sqrt(3);

/**
 * Alle Sperrsegmente einer Karte: alte Wand-/Türstempel (sperren Sicht und Bewegung) und Mauern.
 * `info` = `stempelArt` aus stempel.ts (als Parameter, damit die Datei ohne Stempelgrafiken auskommt).
 */
export function sperrStrecken(
  d: { stempel?: WandStempel[]; mauern?: GkMauer[] },
  info: (art: string) => BlockerInfo | undefined,
  feldPx = FELD_PX_STANDARD,
): { sicht: Strecke[]; bewegung: Strecke[] } {
  const alt = waendeAusStempeln(Array.isArray(d.stempel) ? d.stempel : [], info, feldPx);
  const neu = mauerStrecken(mauernDaten(d.mauern));
  return { sicht: [...alt, ...neu.sicht], bewegung: [...alt, ...neu.bewegung] };
}

// ---------- Umstellung alter Kantenwände ----------

/**
 * Wand- und Türstempel als Mauern (Umstellung): je Stempel ein Segment mittig um (x, y), Länge = Grundbreite × Skala,
 * Winkel = Drehung – genau die Strecke, mit der die Sicht bisher rechnete. Andere Stempel bleiben.
 */
export function stempelZuMauern<S extends WandStempel & { id: string; nurDm?: boolean }>(
  stempel: S[],
  info: (art: string) => BlockerInfo | undefined,
  feldPx = FELD_PX_STANDARD,
): { mauern: GkMauer[]; rest: S[] } {
  const mauern: GkMauer[] = [];
  const rest: S[] = [];
  const l = kartenLayout(feldPx / Math.sqrt(3));
  for (const s of stempel) {
    const k = info(s.art);
    if (!k?.blockiert) {
      rest.push(s);
      continue;
    }
    const halb = (k.b * feldPx * s.skala) / 2;
    const w = (s.drehung * Math.PI) / 180;
    const dx = Math.cos(w) * halb;
    const dy = Math.sin(w) * halb;
    mauern.push({
      id: 'm-' + s.id,
      art: k.blockiert === 'tuer' ? 'tuer' : 'mauer',
      // Kantenwände stehen leicht über die Hexecken hinaus: Enden auf nahe Ecken ziehen, damit Züge zusammenhängen
      punkte: [eckeOder({ x: s.x - dx, y: s.y - dy }, l), eckeOder({ x: s.x + dx, y: s.y + dy }, l)],
      ...(k.blockiert === 'tuer' && s.offen ? { tuer: 'offen' as const } : {}),
      ...(s.nurDm ? { nurDm: true } : {}),
    });
  }
  return { mauern: verbinden(mauern), rest };
}

/** Nächste Hexecke, wenn höchstens 8 % einer Feldbreite entfernt, sonst der Punkt selbst (gerundet) */
function eckeOder(p: Punkt, l: HexLayout): Punkt {
  const e = ecken(pixelZuHex(p, l), l).concat(nachbarn(pixelZuHex(p, l)).flatMap((h) => ecken(h, l)));
  let best = p;
  let d = l.groesse * Math.sqrt(3) * 0.08;
  for (const q of e) {
    const dq = Math.hypot(q.x - p.x, q.y - p.y);
    if (dq < d) {
      d = dq;
      best = q;
    }
  }
  return { x: r1(best.x), y: r1(best.y) };
}

/** Aneinanderstoßende Mauer-Segmente gleicher Art zu Linienzügen verbinden (Endpunkte bis 1,5 px Abstand) */
export function verbinden(mauern: GkMauer[]): GkMauer[] {
  const nah = (a: Punkt, b: Punkt) => Math.hypot(a.x - b.x, a.y - b.y) < 1.5;
  const offen = mauern.filter((m) => m.art === 'mauer' && !m.zu && !m.nurDm).map((m) => ({ ...m, punkte: [...m.punkte] }));
  const sonst = mauern.filter((m) => !(m.art === 'mauer' && !m.zu && !m.nurDm));
  let geaendert = true;
  while (geaendert) {
    geaendert = false;
    for (let i = 0; i < offen.length && !geaendert; i++)
      for (let j = i + 1; j < offen.length && !geaendert; j++) {
        const a = offen[i].punkte;
        const b = offen[j].punkte;
        let neu: Punkt[] | null = null;
        if (nah(a[a.length - 1], b[0])) neu = [...a, ...b.slice(1)];
        else if (nah(a[a.length - 1], b[b.length - 1])) neu = [...a, ...[...b].reverse().slice(1)];
        else if (nah(a[0], b[b.length - 1])) neu = [...b, ...a.slice(1)];
        else if (nah(a[0], b[0])) neu = [...[...b].reverse(), ...a.slice(1)];
        if (neu && neu.length <= MAX_PUNKTE) {
          offen[i] = { ...offen[i], punkte: neu };
          offen.splice(j, 1);
          geaendert = true;
        }
      }
  }
  // Ringe schließen
  for (const m of offen)
    if (m.punkte.length >= 4 && nah(m.punkte[0], m.punkte[m.punkte.length - 1])) {
      m.punkte.pop();
      m.zu = true;
    }
  return [...offen, ...sonst];
}

// ---------- Zeichnen ----------

/** Fangpunkte rund um p: Hexecken, Hexmitten und Kantenmitten der Felder in der Nähe */
export function fangPunkte(p: Punkt, l: HexLayout): Punkt[] {
  const h = pixelZuHex(p, l);
  const aus: Punkt[] = [];
  for (const f of [h, ...nachbarn(h)]) {
    const m = hexZuPixel(f, l);
    aus.push(m);
    const e = ecken(f, l);
    for (let i = 0; i < 6; i++) {
      aus.push(e[i]);
      const n = e[(i + 1) % 6];
      aus.push({ x: (e[i].x + n.x) / 2, y: (e[i].y + n.y) / 2 });
    }
  }
  return aus;
}

/** Punkt einrasten: nächster Fangpunkt (Hexecke, -mitte, Kantenmitte oder `extra`, z. B. Mauerenden); `frei` = unverändert */
export function einrasten(p: Punkt, l: HexLayout, o: { frei?: boolean; extra?: Punkt[] } = {}): Punkt {
  if (o.frei) return { x: r1(p.x), y: r1(p.y) };
  let best = p;
  let d = Infinity;
  for (const q of [...fangPunkte(p, l), ...(o.extra ?? [])]) {
    const dq = Math.hypot(q.x - p.x, q.y - p.y);
    // Mauerenden ziehen etwas stärker an
    if (dq < d) {
      d = dq;
      best = q;
    }
  }
  return { x: r1(best.x), y: r1(best.y) };
}

/** Rechteck (achsenparallel) aus zwei Ecken, als geschlossener Linienzug */
export function rechteck(a: Punkt, b: Punkt): Punkt[] {
  return [
    { x: a.x, y: a.y },
    { x: b.x, y: a.y },
    { x: b.x, y: b.y },
    { x: a.x, y: b.y },
  ];
}

/** Kreis um m durch p als geschlossener Linienzug mit n Ecken (erste Ecke in Richtung p) */
export function kreis(m: Punkt, p: Punkt, n = 16): Punkt[] {
  const r = Math.hypot(p.x - m.x, p.y - m.y);
  const w0 = Math.atan2(p.y - m.y, p.x - m.x);
  const k = Math.max(3, Math.min(64, Math.round(n)));
  return Array.from({ length: k }, (_, i) => {
    const w = w0 + (2 * Math.PI * i) / k;
    return { x: r1(m.x + r * Math.cos(w)), y: r1(m.y + r * Math.sin(w)) };
  });
}

/** Abstand eines Punkts zur Strecke a–b und der nächste Punkt darauf */
export function streckenAbstand(p: Punkt, a: Punkt, b: Punkt): { d: number; q: Punkt; t: number } {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const ll = vx * vx + vy * vy;
  const t = ll ? Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / ll)) : 0;
  const q = { x: a.x + vx * t, y: a.y + vy * t };
  return { d: Math.hypot(p.x - q.x, p.y - q.y), q, t };
}

/** Nächstes Segment eines Linienzugs zu p: Index i (von Punkt i zu i+1 bzw. letzter → erster) und Abstand */
export function naechstesSegment(m: Pick<GkMauer, 'punkte' | 'zu'>, p: Punkt): { i: number; d: number; q: Punkt } {
  let best = { i: 0, d: Infinity, q: m.punkte[0] };
  segmente(m).forEach((s, i) => {
    const a = streckenAbstand(p, s.a, s.b);
    if (a.d < best.d) best = { i, d: a.d, q: a.q };
  });
  return best;
}

/** Punkt in Segment i einfügen (teilt das Segment in zwei) */
export function punktEinfuegen(m: GkMauer, i: number, p: Punkt): GkMauer {
  if (m.punkte.length >= MAX_PUNKTE) return m;
  const punkte = [...m.punkte];
  punkte.splice(i + 1, 0, { x: r1(p.x), y: r1(p.y) });
  return { ...m, punkte };
}

/** Punkt i entfernen; null, wenn danach kein Segment mehr übrig ist */
export function punktEntfernen(m: GkMauer, i: number): GkMauer | null {
  const punkte = m.punkte.filter((_, j) => j !== i);
  if (punkte.length < 2) return null;
  return { ...m, punkte, ...(m.zu && punkte.length < 3 ? { zu: undefined } : {}) };
}

/**
 * Linienzug in Teile vor, an und nach Segment i zerlegen. Geschlossene Züge werden an diesem Segment geöffnet,
 * damit „vorher“ und „nachher“ ein zusammenhängender Zug sind. Leere Teile fallen weg.
 */
function zerlegen(m: GkMauer, i: number): { vor: Punkt[]; seg: [Punkt, Punkt]; nach: Punkt[] } {
  const n = m.punkte.length;
  if (m.zu && n >= 3) {
    // Segment i verbindet Punkt i mit (i+1) % n; der Rest läuft von i+1 rundherum bis i
    const rest = Array.from({ length: n }, (_, k) => m.punkte[(i + 1 + k) % n]);
    return { vor: rest, seg: [m.punkte[i], m.punkte[(i + 1) % n]], nach: [] };
  }
  return { vor: m.punkte.slice(0, i + 1), seg: [m.punkte[i], m.punkte[i + 1]], nach: m.punkte.slice(i + 1) };
}

/** Segment i entfernen: der Zug zerfällt in bis zu zwei Mauern (neue IDs über `neueId`) */
export function segmentEntfernen(m: GkMauer, i: number, neueId: () => string): GkMauer[] {
  const { vor, nach } = zerlegen(m, i);
  const teile = [vor, nach].filter((p) => p.length >= 2);
  return teile.map((punkte, k) => ({ ...m, id: k === 0 ? m.id : neueId(), punkte, zu: undefined }));
}

/** Segment i als eigene Mauer der Art `art` abtrennen (z. B. eine Tür in einer langen Wand) */
export function segmentAbtrennen(m: GkMauer, i: number, art: MauerArt, neueId: () => string): { teile: GkMauer[]; neu: GkMauer } {
  const { vor, seg, nach } = zerlegen(m, i);
  const neu: GkMauer = { id: neueId(), art, punkte: [{ ...seg[0] }, { ...seg[1] }], ...(m.nurDm ? { nurDm: true } : {}) };
  const teile = [vor, nach].filter((p) => p.length >= 2).map((punkte, k) => ({ ...m, id: k === 0 ? m.id : neueId(), punkte, zu: undefined }));
  return { teile: [...teile, neu], neu };
}

// ---------- Bewegung ----------

/** Darf eine Figur geradlinig von a nach b? */
export const bewegungFrei = (a: Punkt, b: Punkt, idx: WandIndex) => idx.frei(a, b);

/**
 * Felder, die von `start` aus erreichbar sind (Schritte zu Nachbarfeldern, Mitte → Mitte ohne Sperrsegment).
 * Nur Felder im Raster; liegt `start` außerhalb, nur `start` selbst.
 */
export function erreichbar(start: Hex, idx: WandIndex, l: HexLayout, raster: { breite: number; hoehe: number }): Set<string> {
  const aus = new Set<string>([hexSchluessel(start)]);
  if (!imRaster(start, raster.breite, raster.hoehe)) return aus;
  const schlange: Hex[] = [start];
  for (let k = 0; k < schlange.length; k++) {
    const h = schlange[k];
    const m = hexZuPixel(h, l);
    for (const n of nachbarn(h)) {
      const s = hexSchluessel(n);
      if (aus.has(s) || !imRaster(n, raster.breite, raster.hoehe)) continue;
      if (!idx.frei(m, hexZuPixel(n, l))) continue;
      aus.add(s);
      schlange.push(n);
    }
  }
  return aus;
}

/** Kürzester Weg in Schritten zu freien Nachbarfeldern (mit Start und Ziel); null, wenn es keinen gibt */
export function kuerzesterWeg(start: Hex, ziel: Hex, idx: WandIndex, l: HexLayout, raster: { breite: number; hoehe: number }): Hex[] | null {
  const ende = hexSchluessel(ziel);
  const vor = new Map<string, Hex | null>([[hexSchluessel(start), null]]);
  const schlange: Hex[] = [start];
  for (let k = 0; k < schlange.length; k++) {
    const h = schlange[k];
    if (hexSchluessel(h) === ende) {
      const weg: Hex[] = [];
      for (let x: Hex | null = h; x; x = vor.get(hexSchluessel(x)) ?? null) weg.unshift(x);
      return weg;
    }
    const m = hexZuPixel(h, l);
    for (const n of nachbarn(h)) {
      const s = hexSchluessel(n);
      if (vor.has(s) || !imRaster(n, raster.breite, raster.hoehe) || !idx.frei(m, hexZuPixel(n, l))) continue;
      vor.set(s, h);
      schlange.push(n);
    }
  }
  return null;
}

/** Weg Feld für Feld (Lineal „Figur entlang ziehen“, P4) bis vor das erste gesperrte Stück kürzen */
export function wegKuerzen(felder: Hex[], idx: WandIndex, l: HexLayout): Hex[] {
  if (felder.length < 2) return felder;
  const aus = [felder[0]];
  for (let i = 1; i < felder.length; i++) {
    const a = hexZuPixel(felder[i - 1], l);
    const b = hexZuPixel(felder[i], l);
    // Schritte über mehr als ein Feld (sollte es nicht geben) zählen als gerade Linie
    if (abstand(felder[i - 1], felder[i]) > 0 && !idx.frei(a, b)) break;
    aus.push(felder[i]);
  }
  return aus;
}

// ---------- Sichtlinie (P15, Flächen) ----------

/** Sichtlinie von einem Punkt zu einem Feld (Mitte oder halber Weg zu einer Ecke frei) */
export const sichtlinie = (von: Punkt, h: Hex, l: HexLayout, idx: WandIndex) => feldFrei(von, h, l, idx);

// ---------- Türen ----------

/** Steht die Figur an der Tür? Abstand Figurmitte → nächster Türpunkt höchstens ½ Figurgröße + 1 Feld */
export function tuerAngrenzend(f: { x: number; y: number; groesse?: number }, m: GkMauer, feldPx = FELD_PX_STANDARD): boolean {
  const d = Math.min(...segmente(m).map((s) => streckenAbstand(f, s.a, s.b).d));
  return d <= ((f.groesse ?? 1) / 2 + 1) * feldPx + 0.5;
}

export const tuerZustand = (m: GkMauer): TuerZustand => m.tuer ?? 'zu';

/**
 * Spieler schaltet eine Tür ({ id, zustand: 'offen' | 'zu' }). Regeln: nur Türen, nie verschlossene,
 * nicht aufs Schloss; eine eigene Figur muss angrenzen. Rückgabe: neue Mauerliste oder Fehler mit HTTP-Status.
 */
export function spielerTuerAnwenden(
  daten: { mauern?: unknown; figuren?: unknown },
  spielerId: string,
  eingabe: { id?: unknown; zustand?: unknown },
  jetzt: number,
  feldPx = FELD_PX_STANDARD,
): { mauern: GkMauer[] } | { fehler: string; status: number } {
  const mauern = mauernDaten(daten.mauern);
  const m = mauern.find((x) => x.id === eingabe.id);
  if (!m || m.art !== 'tuer' || m.nurDm) return { fehler: 'Tür nicht gefunden', status: 404 };
  if (eingabe.zustand !== 'offen' && eingabe.zustand !== 'zu') return { fehler: 'Ungültiger Türzustand', status: 400 };
  if (tuerZustand(m) === 'verschlossen') return { fehler: 'Die Tür ist verschlossen', status: 409 };
  const figuren = (Array.isArray(daten.figuren) ? daten.figuren : []).filter(
    (f): f is { x: number; y: number; groesse?: number; spieler?: string } =>
      !!f && typeof f === 'object' && (f as { spieler?: unknown }).spieler === spielerId && Number.isFinite((f as Punkt).x) && Number.isFinite((f as Punkt).y),
  );
  if (!figuren.length) return { fehler: 'Du hast keine Figur auf dieser Karte', status: 403 };
  if (!figuren.some((f) => tuerAngrenzend(f, m, feldPx))) return { fehler: 'Deine Figur steht nicht an dieser Tür', status: 403 };
  const neu: GkMauer = { ...m, t: jetzt };
  if (eingabe.zustand === 'offen') neu.tuer = 'offen';
  else delete neu.tuer;
  return { mauern: mauern.map((x) => (x === m ? neu : x)) };
}

/**
 * Mauern zusammenführen: Liste und Form aus `neu` (Spielleitung), Türzustand je ID mit dem neueren `t`
 * (z. B. eine Tür, die ein Spieler inzwischen geöffnet hat). Gegenstück im Browser: `vomServerMischen`.
 */
export function mauernMischen(alt: unknown, neu: unknown): GkMauer[] {
  const a = new Map(mauernDaten(alt).map((m) => [m.id, m]));
  return mauernDaten(neu).map((m) => {
    const x = a.get(m.id);
    if (!x || m.art !== 'tuer' || x.art !== 'tuer' || (x.t ?? 0) <= (m.t ?? 0)) return m;
    const n: GkMauer = { ...m, t: x.t };
    if (x.tuer) n.tuer = x.tuer;
    else delete n.tuer;
    return n;
  });
}
