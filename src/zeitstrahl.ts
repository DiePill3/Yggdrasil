// Datenmodell und Kalenderrechnung für das Werkzeug „Zeitstrahl“.
// Zeit wird intern als fortlaufende Tagesnummer gerechnet (Tag 0 = 1. Tag des 1. Monats im Jahr 0).
// Jahre sind absolute Ganzzahlen (auch negativ); Zeitalter bestimmen nur die Anzeige.

import type { Card } from './types';
import { neueId } from './baum.ts'; // mit Endung: läuft auch im Server (P33)

export type Genauigkeit = 'jahr' | 'monat' | 'tag';

/** Datum im eigenen Kalender. Monat und Tag sind 1-basiert und optional (je nach Genauigkeit). */
export interface Datum {
  j: number;
  m?: number;
  t?: number;
}

export interface Monat {
  name: string;
  tage: number;
}

export interface Zeitalter {
  id: string;
  name: string;
  kuerzel: string;
  /** Absolutes Jahr, in dem das Zeitalter beginnt (dort Jahr 1) */
  beginn: number;
  farbe: string;
}

export interface Mond {
  id: string;
  name: string;
  /** Länge eines Mondzyklus in Tagen */
  zyklus: number;
  /** Tagesnummer, an der Vollmond ist */
  versatz: number;
  farbe: string;
}

export interface Band {
  id: string;
  name: string;
  von: Datum;
  bis: Datum;
  farbe: string;
}

export interface Spur {
  id: string;
  name: string;
}

export type EintragArt = 'ereignis' | 'zeitraum';

export interface Eintrag {
  id: string;
  art: EintragArt;
  titel: string;
  start: Datum;
  /** nur bei Zeiträumen; einschließlich */
  ende?: Datum;
  karte?: string;
  farbe: string;
  spur: string;
  beschreibung?: string;
}

export interface Kalender {
  genauigkeit: Genauigkeit;
  bereich: { von: number; bis: number };
  /** Kürzel hinter Jahren außerhalb jedes Zeitalters */
  kuerzel: string;
  zeitalter: Zeitalter[];
  monate: Monat[];
  wochentage: string[];
  /** Welcher Wochentag (Index) ist Tag 0 */
  wochenVersatz: number;
  monde: Mond[];
}

export interface ZeitstrahlDaten {
  kalender: Kalender;
  spuren: Spur[];
  baender: Band[];
  eintraege: Eintrag[];
}

export const FARBEN = ['#c0623a', '#3a7dc0', '#4f9a5a', '#a05bb5', '#c89b2c', '#5a6b7a', '#c04a6e', '#2f9b9b'];

const MONATE_STANDARD: Monat[] = [
  ['Januar', 31], ['Februar', 28], ['März', 31], ['April', 30], ['Mai', 31], ['Juni', 30],
  ['Juli', 31], ['August', 31], ['September', 30], ['Oktober', 31], ['November', 30], ['Dezember', 31],
].map(([name, tage]) => ({ name: name as string, tage: tage as number }));

const WOCHE_STANDARD = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

/** Fertige Kalender zum schnellen Einstieg (eigene Namen). */
export const KALENDER_VORLAGEN: { name: string; kalender: () => Partial<Kalender> }[] = [
  {
    name: 'Irdisch (12 Monate, 7 Tage)',
    kalender: () => ({ monate: MONATE_STANDARD.map((m) => ({ ...m })), wochentage: [...WOCHE_STANDARD] }),
  },
  {
    name: 'Zehn Monde à 36 Tage, 6-Tage-Woche',
    kalender: () => ({
      monate: ['Saatmond', 'Blütemond', 'Grünmond', 'Sonnmond', 'Glutmond', 'Erntemond', 'Nebelmond', 'Sturmmond', 'Frostmond', 'Dunkelmond'].map(
        (name) => ({ name, tage: 36 }),
      ),
      wochentage: ['Erdtag', 'Wassertag', 'Feuertag', 'Windtag', 'Markttag', 'Ruhetag'],
    }),
  },
  {
    name: 'Vier Jahreszeiten à 91 Tage',
    kalender: () => ({
      monate: ['Lenz', 'Sommer', 'Herbst', 'Winter'].map((name) => ({ name, tage: 91 })),
      wochentage: ['Erster', 'Zweiter', 'Dritter', 'Vierter', 'Fünfter', 'Sechster', 'Siebter'],
    }),
  },
];

export function neuerZeitstrahl(): ZeitstrahlDaten {
  const spur: Spur = { id: neueId(), name: 'Allgemein' };
  return {
    kalender: {
      genauigkeit: 'jahr',
      bereich: { von: 0, bis: 1500 },
      kuerzel: '',
      zeitalter: [],
      monate: MONATE_STANDARD.map((m) => ({ ...m })),
      wochentage: [...WOCHE_STANDARD],
      wochenVersatz: 0,
      monde: [{ id: neueId(), name: 'Mond', zyklus: 29.5, versatz: 0, farbe: '#c8c8b0' }],
    },
    spuren: [spur],
    baender: [],
    eintraege: [],
  };
}

const zahl = (x: unknown, d: number) => (typeof x === 'number' && isFinite(x) ? x : d);
const liste = <T>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : []);

/** Liest gespeicherte Daten und füllt fehlende Felder auf. */
export function zeitstrahlDaten(roh: unknown): ZeitstrahlDaten {
  const basis = neuerZeitstrahl();
  const r = (roh && typeof roh === 'object' ? roh : {}) as Partial<ZeitstrahlDaten>;
  const k = (r.kalender ?? {}) as Partial<Kalender>;
  const monate = liste<Monat>(k.monate).filter((m) => m && m.name !== undefined);
  const kalender: Kalender = {
    genauigkeit: k.genauigkeit === 'monat' || k.genauigkeit === 'tag' ? k.genauigkeit : 'jahr',
    bereich: { von: zahl(k.bereich?.von, basis.kalender.bereich.von), bis: zahl(k.bereich?.bis, basis.kalender.bereich.bis) },
    kuerzel: typeof k.kuerzel === 'string' ? k.kuerzel : '',
    zeitalter: liste<Zeitalter>(k.zeitalter),
    monate: monate.length ? monate.map((m) => ({ name: String(m.name), tage: Math.max(1, Math.round(zahl(m.tage, 30))) })) : basis.kalender.monate,
    wochentage: Array.isArray(k.wochentage) ? k.wochentage.map(String) : basis.kalender.wochentage,
    wochenVersatz: zahl(k.wochenVersatz, 0),
    monde: Array.isArray(k.monde) ? (k.monde as Mond[]) : basis.kalender.monde,
  };
  const spuren = liste<Spur>(r.spuren).length ? liste<Spur>(r.spuren) : basis.spuren;
  const spurIds = new Set(spuren.map((s) => s.id));
  return {
    kalender,
    spuren,
    baender: liste<Band>(r.baender),
    eintraege: liste<Eintrag>(r.eintraege).map((e) => ({ ...e, spur: spurIds.has(e.spur) ? e.spur : spuren[0].id })),
  };
}

// ---------------------------------------------------------------- Kalenderrechnung

export const tageProJahr = (k: Kalender) => k.monate.reduce((s, m) => s + m.tage, 0) || 1;

const monatsBeginn = (k: Kalender, m: number) => {
  let s = 0;
  for (let i = 0; i < m - 1 && i < k.monate.length; i++) s += k.monate[i].tage;
  return s;
};

const klemme = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** Tagesnummer des ersten Tages eines Datums */
export function tagVon(k: Kalender, d: Datum): number {
  const m = klemme(d.m ?? 1, 1, k.monate.length);
  const t = klemme(d.t ?? 1, 1, k.monate[m - 1]?.tage ?? 1);
  return d.j * tageProJahr(k) + monatsBeginn(k, m) + t - 1;
}

/** Tagesnummer direkt nach dem letzten Tag, den ein Datum abdeckt (je nach angegebener Genauigkeit) */
export function tagNach(k: Kalender, d: Datum): number {
  if (d.t) return tagVon(k, d) + 1;
  if (d.m) return tagVon(k, { j: d.j, m: d.m }) + (k.monate[klemme(d.m, 1, k.monate.length) - 1]?.tage ?? 1);
  return (d.j + 1) * tageProJahr(k);
}

/** Datum zu einer Tagesnummer */
export function datumVon(k: Kalender, tag: number): Required<Datum> {
  const tpj = tageProJahr(k);
  const j = Math.floor(tag / tpj);
  let rest = Math.floor(tag - j * tpj);
  let m = 1;
  for (const mo of k.monate) {
    if (rest < mo.tage) break;
    rest -= mo.tage;
    m++;
  }
  return { j, m: Math.min(m, k.monate.length), t: rest + 1 };
}

/** Datum auf die eingestellte Genauigkeit kürzen */
export function kuerzen(d: Datum, g: Genauigkeit): Datum {
  if (g === 'jahr') return { j: d.j };
  if (g === 'monat') return { j: d.j, m: d.m ?? 1 };
  return { j: d.j, m: d.m ?? 1, t: d.t ?? 1 };
}

/** Verschiebt ein Datum um n Einheiten (Jahr, Monat oder Tag) */
export function verschieben(k: Kalender, d: Datum, einheit: Genauigkeit, n: number): Datum {
  if (!n) return d;
  if (einheit === 'jahr') return { ...d, j: d.j + n };
  if (einheit === 'monat') {
    const mz = k.monate.length;
    const gesamt = d.j * mz + ((d.m ?? 1) - 1) + n;
    const j = Math.floor(gesamt / mz);
    const m = gesamt - j * mz + 1;
    const neu: Datum = { j, m };
    if (d.t) neu.t = Math.min(d.t, k.monate[m - 1].tage);
    return neu;
  }
  const v = datumVon(k, tagVon(k, d) + n);
  return { j: v.j, m: v.m, t: v.t };
}

export const vergleiche = (k: Kalender, a: Datum, b: Datum) => tagVon(k, a) - tagVon(k, b);

// ---------------------------------------------------------------- Zeitalter und Anzeige

export const zeitalterSortiert = (k: Kalender) => [...k.zeitalter].sort((a, b) => a.beginn - b.beginn);

/** Zeitalter, in dem ein absolutes Jahr liegt */
export function zeitalterVon(k: Kalender, j: number): Zeitalter | undefined {
  let treffer: Zeitalter | undefined;
  for (const z of zeitalterSortiert(k)) if (z.beginn <= j) treffer = z;
  return treffer;
}

/** Jahr in eigener Zählung, z. B. „312 ZK“ */
export function jahrText(k: Kalender, j: number): string {
  const z = zeitalterVon(k, j);
  if (z) return `${j - z.beginn + 1}${z.kuerzel ? ' ' + z.kuerzel : ''}`;
  const erstes = zeitalterSortiert(k)[0];
  if (erstes) return `${erstes.beginn - j} vor ${erstes.kuerzel || erstes.name}`;
  return `${j}${k.kuerzel ? ' ' + k.kuerzel : ''}`;
}

export const monatsName = (k: Kalender, m: number) => k.monate[m - 1]?.name ?? `Monat ${m}`;

export function datumText(k: Kalender, d: Datum): string {
  const teile: string[] = [];
  if (d.t) teile.push(`${d.t}.`);
  if (d.m) teile.push(monatsName(k, d.m));
  teile.push(jahrText(k, d.j));
  return teile.join(' ');
}

export function eintragZeitText(k: Kalender, e: Eintrag): string {
  if (e.art === 'zeitraum' && e.ende) return `${datumText(k, e.start)} – ${datumText(k, e.ende)}`;
  return datumText(k, e.start);
}

export function wochentag(k: Kalender, tag: number): string {
  const n = k.wochentage.length;
  if (!n) return '';
  return k.wochentage[(((tag + k.wochenVersatz) % n) + n) % n];
}

/** Mondphase 0…1 (0 = Neumond, 0.5 = Vollmond) */
export function mondPhase(m: Mond, tag: number): number {
  const z = m.zyklus > 0 ? m.zyklus : 1;
  const p = (((tag - m.versatz) / z + 0.5) % 1 + 1) % 1;
  return p;
}

const PHASEN = ['🌑', '🌒', '🌓', '🌔', '🌕', '🌖', '🌗', '🌘'];
export const mondSymbol = (phase: number) => PHASEN[Math.round(phase * 8) % 8];
export const PHASEN_NAMEN = ['Neumond', 'zunehmende Sichel', 'erstes Viertel', 'zunehmender Mond', 'Vollmond', 'abnehmender Mond', 'letztes Viertel', 'abnehmende Sichel'];
export const mondPhasenName = (phase: number) => PHASEN_NAMEN[Math.round(phase * 8) % 8];

// ---------------------------------------------------------------- Karten

const esc = (x: string) => x.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Wort oder Kürzel steht für sich (nicht mitten in einem anderen Wort), auch bei Kürzeln wie „n. Gr.“ */
const enthaelt = (s: string, wort: string) => new RegExp(`(?<![\\p{L}\\d])${esc(wort)}(?![\\p{L}\\d])`, 'iu').test(s);

/**
 * Rechnet eine Jahreszahl aus einem Kartentext in ein absolutes Jahr um – passend zur Anzeige (`jahrText`):
 * Mit Kürzel oder Name gilt dieses Zeitalter, ohne Angabe das jüngste; „50 vor AR“ zählt vom ersten zurück.
 */
function jahrAusText(k: Kalender, s: string, n: number): number {
  const alle = zeitalterSortiert(k);
  if (!alle.length) return n;
  const erstes = alle[0];
  if ([erstes.kuerzel, erstes.name].some((w) => w?.trim() && new RegExp(`vor\\s+${esc(w)}(?![\\p{L}\\d])`, 'iu').test(s))) return erstes.beginn - n;
  const z = [...alle].reverse().find((x) => (x.kuerzel?.trim() && enthaelt(s, x.kuerzel)) || (x.name?.trim() && enthaelt(s, x.name))) ?? alle[alle.length - 1];
  return z.beginn + n - 1;
}

/** Versucht, aus einem Datumstext einer Karte ein Datum im eigenen Kalender zu lesen. */
export function datumAusText(k: Kalender, text: string): Datum | undefined {
  const s = text.trim();
  if (!s) return undefined;
  const monat = (x: number) => Math.min(Math.max(1, x), k.monate.length);
  let m = s.match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(-?\d+)/);
  if (m) return { j: jahrAusText(k, s, +m[3]), m: monat(+m[2]), t: Math.max(1, +m[1]) };
  m = s.match(/^(\d{1,2})[./](-?\d{3,})(?!\d)/);
  if (m) return { j: jahrAusText(k, s, +m[2]), m: monat(+m[1]) };
  const klein = s.toLowerCase();
  const mi = k.monate.findIndex((mo) => mo.name && klein.includes(mo.name.toLowerCase()));
  const zahlen = [...s.matchAll(/-?\d+/g)].map((x) => +x[0]);
  if (!zahlen.length) return undefined;
  const j = jahrAusText(k, s, zahlen[zahlen.length - 1]);
  if (mi >= 0) {
    const d: Datum = { j, m: mi + 1 };
    if (zahlen.length > 1 && zahlen[0] >= 1 && zahlen[0] <= k.monate[mi].tage) d.t = zahlen[0];
    return d;
  }
  return { j };
}

const eigenschaftText = (c: Card, namen: string[]) => {
  const e = c.meta.eigenschaften?.find((x) => x.art === 'datum' && namen.includes(x.name.toLowerCase()));
  return typeof e?.wert === 'string' ? e.wert : undefined;
};

/** Ereignis-Karten mit lesbarem Datum, die noch nicht im Zeitstrahl stehen */
export function kartenVorschlaege(k: Kalender, cards: Card[], vorhanden: Set<string>) {
  const out: { card: Card; start: Datum; ende?: Datum }[] = [];
  for (const c of cards) {
    if (vorhanden.has(c.meta.titel)) continue;
    const datumsFeld = c.meta.eigenschaften?.find((x) => x.art === 'datum' && typeof x.wert === 'string' && x.wert.trim());
    if (!datumsFeld) continue;
    const startText = eigenschaftText(c, ['datum', 'beginn', 'start', 'von']) ?? (datumsFeld.wert as string);
    const start = datumAusText(k, startText);
    if (!start) continue;
    const endeText = eigenschaftText(c, ['ende', 'bis']);
    const ende = endeText ? datumAusText(k, endeText) : undefined;
    out.push({ card: c, start, ende: ende && vergleiche(k, ende, start) >= 0 ? ende : undefined });
  }
  return out.sort((a, b) => (a.card.meta.typ === 'ereignis' ? 0 : 1) - (b.card.meta.typ === 'ereignis' ? 0 : 1) || vergleiche(k, a.start, b.start));
}

export interface ZeitBezug {
  dokId: string;
  dokTitel: string;
  eintrag: string;
  zeit: string;
  farbe: string;
}

/** Alle Zeitstrahl-Einträge, die mit einer Karte verknüpft sind */
export function zeitBezuegeFuerKarte(
  titel: string,
  zeitstrahlen: { id: string; titel: string; daten: ZeitstrahlDaten }[],
  gleich: (name: string) => boolean,
): ZeitBezug[] {
  const out: ZeitBezug[] = [];
  for (const z of zeitstrahlen)
    for (const e of z.daten.eintraege)
      if (e.karte && (e.karte === titel || gleich(e.karte)))
        out.push({ dokId: z.id, dokTitel: z.titel, eintrag: e.titel || e.karte, zeit: eintragZeitText(z.daten.kalender, e), farbe: e.farbe });
  return out;
}

/**
 * Abstand jedes Ereignisses zum nächsten Nachbarn in derselben Spur (in Pixeln, Infinity = keiner).
 * Damit werden Beschriftungen dicht liegender Ereignisse gekürzt, statt einander zu überdecken.
 */
export function nachbarAbstaende(punkte: { id: string; spur: string; x: number }[]): Map<string, { links: number; rechts: number }> {
  const out = new Map<string, { links: number; rechts: number }>();
  const nachSpur = new Map<string, { id: string; x: number }[]>();
  for (const p of punkte) {
    const liste = nachSpur.get(p.spur) ?? [];
    liste.push(p);
    nachSpur.set(p.spur, liste);
  }
  for (const liste of nachSpur.values()) {
    liste.sort((a, b) => a.x - b.x);
    liste.forEach((p, i) =>
      out.set(p.id, {
        links: i > 0 ? p.x - liste[i - 1].x : Infinity,
        rechts: i < liste.length - 1 ? liste[i + 1].x - p.x : Infinity,
      }),
    );
  }
  return out;
}
