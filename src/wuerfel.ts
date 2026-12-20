// Würfeln (N5.a): Würfelausdrücke lesen und auswerten.
// Schreibweisen: „1w20+5“, „2W6“, „d8“, „w%“ (= w100), „2w6 + 1w4 − 1“; Groß/klein und „w“/„d“ sind gleich.
// Vorteil/Nachteil gilt nur für den ersten einzelnen W20 (zweimal würfeln, höheren bzw. niedrigeren nehmen);
// als Zusatz im Text („1w20+3 vorteil“, „… vt“, „… nt“) oder als Parameter.

export type Wurfart = 'normal' | 'vorteil' | 'nachteil';

export type Teil =
  | { art: 'w'; vz: 1 | -1; anzahl: number; seiten: number }
  | { art: 'zahl'; vz: 1 | -1; wert: number };

export interface Ausdruck {
  teile: Teil[];
  art: Wurfart;
}

export type Gewuerfelt =
  | { art: 'w'; vz: 1 | -1; anzahl: number; seiten: number; wuerfe: number[]; verworfen?: number }
  | { art: 'zahl'; vz: 1 | -1; wert: number };

export interface Ergebnis {
  /** Ausdruck in einheitlicher Schreibweise, z. B. „1w20+5“ */
  ausdruck: string;
  art: Wurfart;
  teile: Gewuerfelt[];
  summe: number;
  /** Natürliche 20 oder 1 auf dem (einzigen) W20 */
  krit?: 'erfolg' | 'patzer';
}

export const WUERFEL = [4, 6, 8, 10, 12, 20, 100] as const;
const MAX_ANZAHL = 100;
const MAX_SEITEN = 1000;
const MAX_TEILE = 20;

const ART_ZUSATZ: [RegExp, Wurfart][] = [
  [/\s+(vorteil|vt|vor)$/i, 'vorteil'],
  [/\s+(nachteil|nt|nach)$/i, 'nachteil'],
];

/** Liest einen Würfelausdruck; null, wenn er nicht passt. */
export function wurfLesen(text: string, art: Wurfart = 'normal'): Ausdruck | null {
  let s = text.trim().replace(/[−–]/g, '-');
  for (const [re, a] of ART_ZUSATZ) {
    if (re.test(s)) {
      s = s.replace(re, '');
      art = a;
    }
  }
  s = s.replace(/\s*([+-])\s*/g, '$1');
  if (/\s/.test(s)) return null; // „1w20 5“ ist kein Ausdruck
  if (!s) return null;
  const teile: Teil[] = [];
  const re = /([+-]?)(?:(\d*)[wd](\d+|%)|(\d+))/giy;
  let m: RegExpExecArray | null;
  while (re.lastIndex < s.length) {
    const start = re.lastIndex;
    m = re.exec(s);
    if (!m || (start > 0 && !m[1])) return null; // ab dem zweiten Teil braucht es ein Vorzeichen
    const vz = m[1] === '-' ? -1 : 1;
    if (m[4] !== undefined) {
      teile.push({ art: 'zahl', vz, wert: Number(m[4]) });
    } else {
      const anzahl = m[2] === '' ? 1 : Number(m[2]);
      const seiten = m[3] === '%' ? 100 : Number(m[3]);
      if (anzahl < 1 || anzahl > MAX_ANZAHL || seiten < 2 || seiten > MAX_SEITEN) return null;
      teile.push({ art: 'w', vz, anzahl, seiten });
    }
    if (teile.length > MAX_TEILE) return null;
  }
  return teile.length ? { teile, art } : null;
}

/** Würfelausdruck am Anfang eines Textes, z. B. „1W8+3“ aus „1W8+3 Hieb“ (für Schadensangaben). */
export function wurfAmAnfang(text: string): string | null {
  const m = text.trim().match(/^\d*[wWdD](\d+|%)(\s*[+\-−]\s*(\d*[wWdD](\d+|%)|\d+))*/);
  return m && wurfLesen(m[0]) ? m[0] : null;
}

/** Ausdruck in einheitlicher Schreibweise: „1w20+5“ */
export function ausdruckText(a: Ausdruck): string {
  return a.teile
    .map((t, i) => {
      const vz = t.vz < 0 ? '-' : i ? '+' : '';
      return vz + (t.art === 'zahl' ? t.wert : `${t.anzahl}w${t.seiten}`);
    })
    .join('');
}

/** „1w20+5“ für einen Modifikator (Fertigkeit, Rettungswurf, Angriff) */
export function w20Mit(mod: number): string {
  return mod ? `1w20${mod > 0 ? '+' : '-'}${Math.abs(mod)}` : '1w20';
}

const zufallsZahl = (seiten: number, zufall: () => number) => 1 + Math.floor(zufall() * seiten);

/** Würfelt einen gelesenen Ausdruck aus. `zufall` ist austauschbar (Prüffälle). */
export function auswerten(a: Ausdruck, zufall: () => number = sicherZufall): Ergebnis {
  // Vorteil/Nachteil: nur der erste einzelne W20; ohne ihn bleibt der Wurf normal
  const ziel = a.art === 'normal' ? -1 : a.teile.findIndex((t) => t.art === 'w' && t.anzahl === 1 && t.seiten === 20);
  const teile: Gewuerfelt[] = a.teile.map((t, i) => {
    if (t.art === 'zahl') return t;
    const wuerfe = Array.from({ length: t.anzahl }, () => zufallsZahl(t.seiten, zufall));
    if (i !== ziel) return { ...t, wuerfe };
    const zweiter = zufallsZahl(t.seiten, zufall);
    const nimm = a.art === 'vorteil' ? Math.max(wuerfe[0], zweiter) : Math.min(wuerfe[0], zweiter);
    const verworfen = nimm === wuerfe[0] ? zweiter : wuerfe[0];
    return { ...t, wuerfe: [nimm], verworfen };
  });
  const summe = teile.reduce((s, t) => s + t.vz * (t.art === 'zahl' ? t.wert : t.wuerfe.reduce((x, y) => x + y, 0)), 0);
  const w20 = teile.filter((t): t is Extract<Gewuerfelt, { art: 'w' }> => t.art === 'w' && t.seiten === 20);
  const krit =
    w20.length === 1 && w20[0].anzahl === 1 ? (w20[0].wuerfe[0] === 20 ? 'erfolg' : w20[0].wuerfe[0] === 1 ? 'patzer' : undefined) : undefined;
  return { ausdruck: ausdruckText(a), art: ziel >= 0 ? a.art : 'normal', teile, summe, ...(krit ? { krit } : {}) };
}

/** Liest und würfelt in einem Schritt; null bei ungültigem Ausdruck. */
export function wuerfeln(text: string, art: Wurfart = 'normal', zufall?: () => number): Ergebnis | null {
  const a = wurfLesen(text, art);
  return a ? auswerten(a, zufall) : null;
}

/** Einzelwürfe als Text: „[17 · 4] + 5“ – verworfene Würfe bei Vorteil/Nachteil durchgestrichen mit „~“ */
export function wurfText(e: Ergebnis): string {
  return e.teile
    .map((t, i) => {
      const vz = t.vz < 0 ? ' − ' : i ? ' + ' : '';
      if (t.art === 'zahl') return vz + t.wert;
      const verworfen = t.verworfen !== undefined ? ` ~${t.verworfen}~` : '';
      return `${vz}[${t.wuerfe.join(' · ')}${verworfen}]`;
    })
    .join('');
}

/** Gleichverteilte Zufallszahl in [0, 1) aus crypto, sonst Math.random */
function sicherZufall(): number {
  const c = globalThis.crypto;
  if (!c?.getRandomValues) return Math.random();
  const z = new Uint32Array(1);
  c.getRandomValues(z);
  return z[0] / 2 ** 32;
}

// ---------- Anfragen aus anderen Komponenten (5e-Bogen) an die Würfelleiste ----------

/** Event, mit dem z. B. der 5e-Bogen einen Wurf anfordert; die Würfelleiste (`Wuerfel.tsx`) würfelt und protokolliert. */
export const WURF_ANFRAGE = 'yggdrasil:wurf';

export interface WurfAnfrage {
  ausdruck: string;
  /** Wofür, z. B. „Heimlichkeit“ oder „Langschwert – Schaden“ */
  titel?: string;
  /** Ohne Angabe gilt die Einstellung der Würfelleiste (Vorteil/Normal/Nachteil); die wirkt nur auf einen W20 */
  art?: Wurfart;
  /** Nur Spielleitung: verdeckt würfeln (ohne Angabe gilt die Einstellung der Würfelleiste) */
  verdeckt?: boolean;
  /** Ruft die Würfelleiste mit dem Ergebnis auf (z. B. Initiative in der Kampfleiste, P2) */
  fertig?: (summe: number) => void;
}

/** Fordert einen Wurf an. Ohne geöffnete Würfelleiste (z. B. im Wiki) passiert nichts. */
export function wurfAnfordern(a: WurfAnfrage) {
  window.dispatchEvent(new CustomEvent<WurfAnfrage>(WURF_ANFRAGE, { detail: a }));
}

/** Vorteil mit Umschalt, Nachteil mit Strg/Alt; sonst die Einstellung der Würfelleiste */
export function artAusKlick(e: { shiftKey: boolean; ctrlKey: boolean; altKey: boolean; metaKey: boolean }): Wurfart | undefined {
  if (e.shiftKey) return 'vorteil';
  if (e.ctrlKey || e.altKey || e.metaKey) return 'nachteil';
  return undefined;
}

// ---------- Zufallstabellen (P10): Würfe über die Würfelleiste, damit sie gleich im eigenen Protokoll stehen ----------

export const TABELLE_ANFRAGE = 'yggdrasil:tabelle';

export interface TabellenAnfrage {
  /** Dok-ID der Zufallstabelle */
  dok: string;
  anzahl?: number;
  ohneWiederholung?: boolean;
  /** Nur Spielleitung: ungespeicherter Stand aus dem Werkzeug */
  daten?: unknown;
  /** Nur Spielleitung; ohne Angabe gilt die Einstellung der Würfelleiste */
  verdeckt?: boolean;
  fertig: (ergebnisse: import('./zufall.mjs').TabellenErgebnis[]) => void;
  fehler: (meldung: string) => void;
}

/** Fordert einen Tabellenwurf an; false, wenn keine Würfelleiste da ist (z. B. im Wiki). */
export function tabelleAnfordern(a: TabellenAnfrage): boolean {
  const detail = { ...a, angenommen: false };
  window.dispatchEvent(new CustomEvent(TABELLE_ANFRAGE, { detail }));
  return detail.angenommen;
}
