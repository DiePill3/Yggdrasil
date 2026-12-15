// Kampfverwaltung (P2): Kampfleiste der Gefechtskarte – Teilnehmer, Initiative, Runde und Zug, Trefferpunkte.
// Die Daten liegen im Gefechtskarten-Dokument unter `daten.kampf` (fehlt = kein Kampf). Die Reihenfolge der Liste
// ist die Zugfolge; `ordnen` sortiert nach Initiative, danach kann die Spielleitung per Ziehen umstellen.
// Reine Funktionen ohne Abhängigkeiten außer sichtbarkeit.mjs – Prüffälle: `npm run pruefen:kampf`.
// Was Spieler davon sehen, regelt `kampfFuerSpieler` in sichtbarkeit.mjs.
import { tpStufe } from './sichtbarkeit.mjs';
import type { TpStufe } from './sichtbarkeit.mjs';

export type KampfArt = 'figur' | 'gegner';

/** Ein Teilnehmer; `id` ist die ID der Figur bzw. des Gegner-Markers (Stempel) auf der Karte. */
export interface KampfTeilnehmer {
  id: string;
  art: KampfArt;
  /** Anzeigename, von der Spielleitung mitgeführt (Spieler sehen Wertblöcke nicht) */
  name?: string;
  /** Initiative-Ergebnis; fehlt = noch nicht gewürfelt */
  ini?: number;
  /** Bonus von Hand, wenn weder 5e-Bogen noch Wertblock einen liefern */
  bonus?: number;
  /** Trefferpunkte; bei Figuren mit 5e-Bogen ein Spiegel des Bogens */
  tp?: number;
  tpMax?: number;
  /** Spieler sehen den Teilnehmer nicht */
  verborgen?: boolean;
  /** Gleichstand ohne Unterschied im Bonus: fester Zufallswert (0–1), höher zuerst */
  zufall: number;
  /** Zeitpunkt der letzten Änderung von Initiative/TP (ms): beim Abgleich gewinnt der neuere Stand */
  t?: number;
  /** Nur bei Spielern (gefiltert): grobe TP-Stufe eines Gegners statt Zahlen */
  stufe?: TpStufe;
}

export interface KampfDaten {
  /** 0 = noch nicht begonnen */
  runde: number;
  /** ID des Teilnehmers am Zug */
  aktiv?: string;
  teilnehmer: KampfTeilnehmer[];
  /** Besiegte (TP 0) beim Weiterschalten überspringen */
  ueberspringen: boolean;
}

export { tpStufe };
export type { TpStufe };

export const STUFEN_TEXT: Record<TpStufe, string> = {
  unverletzt: 'unverletzt',
  angeschlagen: 'angeschlagen',
  schwer: 'schwer verletzt',
  besiegt: 'besiegt',
};

export const neuerKampf = (): KampfDaten => ({ runde: 0, teilnehmer: [], ueberspringen: true });

const zahl = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const ganz = (v: unknown, min: number, max: number) => {
  const n = zahl(v);
  return n === undefined ? undefined : Math.round(Math.min(max, Math.max(min, n)));
};

/** Gespeicherte Kampfdaten auf das aktuelle Modell bringen; undefined = kein Kampf. */
export function kampfDaten(roh: unknown): KampfDaten | undefined {
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return undefined;
  const k = roh as Record<string, unknown>;
  const gesehen = new Set<string>();
  const teilnehmer: KampfTeilnehmer[] = [];
  for (const x of Array.isArray(k.teilnehmer) ? k.teilnehmer : []) {
    if (!x || typeof x !== 'object') continue;
    const o = x as Record<string, unknown>;
    if (typeof o.id !== 'string' || !o.id || gesehen.has(o.id)) continue;
    gesehen.add(o.id);
    const ini = ganz(o.ini, -50, 200);
    const bonus = ganz(o.bonus, -50, 50);
    const tp = ganz(o.tp, -9999, 99999);
    const tpMax = ganz(o.tpMax, 0, 99999);
    const z = zahl(o.zufall);
    teilnehmer.push({
      id: o.id,
      art: o.art === 'gegner' ? 'gegner' : 'figur',
      ...(typeof o.name === 'string' && o.name ? { name: o.name.slice(0, 80) } : {}),
      ...(ini !== undefined ? { ini } : {}),
      ...(bonus !== undefined ? { bonus } : {}),
      ...(tp !== undefined ? { tp } : {}),
      ...(tpMax !== undefined ? { tpMax } : {}),
      ...(o.verborgen === true ? { verborgen: true } : {}),
      zufall: z !== undefined && z >= 0 && z < 1 ? z : Math.random(),
      ...(zahl(o.t) !== undefined ? { t: o.t as number } : {}),
      ...(o.stufe === 'unverletzt' || o.stufe === 'angeschlagen' || o.stufe === 'schwer' || o.stufe === 'besiegt' ? { stufe: o.stufe } : {}),
    });
  }
  const aktiv = typeof k.aktiv === 'string' && gesehen.has(k.aktiv) ? k.aktiv : undefined;
  return {
    runde: ganz(k.runde, 0, 9999) ?? 0,
    ...(aktiv ? { aktiv } : {}),
    teilnehmer,
    ueberspringen: k.ueberspringen !== false,
  };
}

/**
 * Zugfolge nach Initiative: höhere zuerst; Gleichstand → höherer Bonus zuerst, sonst der feste Zufallswert.
 * Wer noch nicht gewürfelt hat, kommt ans Ende (in bisheriger Reihenfolge).
 */
export function ordnen<T extends Pick<KampfTeilnehmer, 'id' | 'ini' | 'zufall'>>(liste: T[], bonusVon: (t: T) => number): T[] {
  return liste
    .map((t, i) => ({ t, i, b: bonusVon(t) }))
    .sort((a, b) => {
      const ai = a.t.ini;
      const bi = b.t.ini;
      if (ai === undefined || bi === undefined) return ai === bi ? a.i - b.i : ai === undefined ? 1 : -1;
      return bi - ai || b.b - a.b || b.t.zufall - a.t.zufall || a.i - b.i;
    })
    .map((x) => x.t);
}

/** Besiegt = TP bekannt und höchstens 0 (bei Spielern: Stufe „besiegt“). */
export const istBesiegt = (t: Pick<KampfTeilnehmer, 'tp' | 'stufe'>) => (t.tp !== undefined ? t.tp <= 0 : t.stufe === 'besiegt');

/**
 * Nächster bzw. vorheriger Zug. Vor dem ersten Zug beginnt „weiter“ Runde 1 beim Ersten der Liste.
 * Beim Umlauf über das Listenende zählt die Runde hoch (rückwärts herunter, nie unter 1).
 * Mit `ueberspringen` werden Besiegte übergangen – außer es sind alle besiegt.
 */
export function zugWechseln(k: KampfDaten, richtung: 1 | -1): KampfDaten {
  const n = k.teilnehmer.length;
  if (!n) return { ...k, runde: 0, aktiv: undefined };
  const zaehlt = (t: KampfTeilnehmer) => !(k.ueberspringen && istBesiegt(t));
  const ziele = k.teilnehmer.some(zaehlt) ? zaehlt : () => true;
  let i = k.teilnehmer.findIndex((t) => t.id === k.aktiv);
  let runde = k.runde;
  if (i < 0 || runde < 1) {
    if (richtung < 0) return k;
    // Beginn: der Erste, der zählt
    const erster = k.teilnehmer.findIndex(ziele);
    return { ...k, runde: Math.max(1, runde), aktiv: k.teilnehmer[erster].id };
  }
  for (let schritt = 0; schritt < n; schritt++) {
    const j = i + richtung;
    if (j >= n) runde++;
    if (j < 0) {
      if (runde <= 1) return k; // vor dem ersten Zug von Runde 1 geht es nicht zurück
      runde--;
    }
    i = (j + n) % n;
    if (ziele(k.teilnehmer[i])) break;
  }
  return { ...k, runde, aktiv: k.teilnehmer[i].id };
}

/**
 * TP-Eingabe: „12“ = setzen, „+5“ = heilen (höchstens bis zum Maximum), „-7“/„−7“ = Schaden (nicht unter 0).
 * null bei ungültiger Eingabe.
 */
export function tpEingabe(eingabe: string, tp: number | undefined, max: number | undefined): number | null {
  const s = eingabe.trim().replace(/−/g, '-').replace(/\s+/g, '');
  const m = /^([+-]?)(\d{1,5})$/.exec(s);
  if (!m) return null;
  const n = Number(m[2]);
  if (!m[1]) return n;
  const alt = tp ?? max ?? 0;
  if (m[1] === '-') return Math.max(0, alt - n);
  return max !== undefined && max > 0 ? Math.min(max, Math.max(alt, 0) + n) : Math.max(alt, 0) + n;
}

/**
 * TP-Eingabe als Änderung am Teilnehmer (Kampfleiste und Figuren-Schnellmenü, P3); null = ungültig oder unverändert.
 * Hatte der Teilnehmer noch gar keine TP, wird der gesetzte Wert auch das Maximum.
 */
export function tpAenderung(t: Pick<KampfTeilnehmer, 'tp' | 'tpMax'>, eingabe: string): { tp: number; tpMax?: number } | null {
  const neu = tpEingabe(eingabe, t.tp, t.tpMax);
  if (neu === null || neu === t.tp) return null;
  return { tp: neu, ...(t.tpMax === undefined && t.tp === undefined ? { tpMax: neu } : {}) };
}

/** Anteil der TP für einen Balken (0–1): Zahlen, sonst die grobe Stufe (Spieler bei Gegnern). */
export function tpAnteil(t: Pick<KampfTeilnehmer, 'tp' | 'tpMax' | 'stufe'>): number | undefined {
  if (t.tp !== undefined) return t.tpMax && t.tpMax > 0 ? Math.max(0, Math.min(1, t.tp / t.tpMax)) : t.tp > 0 ? 1 : 0;
  if (!t.stufe) return undefined;
  return { unverletzt: 1, angeschlagen: 0.7, schwer: 0.3, besiegt: 0 }[t.stufe];
}

/** Teilnehmer hinzufügen (vorhandene bleiben), neue in gegebener Reihenfolge ans Ende. */
export function teilnehmerDazu(k: KampfDaten, neu: Omit<KampfTeilnehmer, 'zufall'>[], zufall: () => number = Math.random): KampfDaten {
  const da = new Set(k.teilnehmer.map((t) => t.id));
  const dazu = neu.filter((t) => !da.has(t.id)).map((t) => ({ ...t, zufall: zufall() }));
  return dazu.length ? { ...k, teilnehmer: [...k.teilnehmer, ...dazu] } : k;
}

/** Teilnehmer entfernen; war er am Zug, ist der Nächste dran (ohne Rundenwechsel, wenn er nicht der Letzte war). */
export function teilnehmerWeg(k: KampfDaten, id: string): KampfDaten {
  const i = k.teilnehmer.findIndex((t) => t.id === id);
  if (i < 0) return k;
  const teilnehmer = k.teilnehmer.filter((t) => t.id !== id);
  if (k.aktiv !== id) return { ...k, teilnehmer };
  const naechster = teilnehmer[i] ?? teilnehmer[0];
  return { ...k, teilnehmer, aktiv: naechster?.id, ...(teilnehmer[i] ? {} : naechster ? { runde: k.runde + 1 } : { runde: 0 }) };
}

/** Teilnehmer `id` vor (bzw. bei `danach` hinter) Teilnehmer `ziel` schieben (Ziehen in der Leiste). */
export function verschieben(k: KampfDaten, id: string, ziel: string, danach = false): KampfDaten {
  if (id === ziel) return k;
  const t = k.teilnehmer.find((x) => x.id === id);
  if (!t) return k;
  const rest = k.teilnehmer.filter((x) => x.id !== id);
  const j = rest.findIndex((x) => x.id === ziel);
  if (j < 0) return k;
  rest.splice(danach ? j + 1 : j, 0, t);
  return { ...k, teilnehmer: rest };
}

/**
 * Stand vom Server übernehmen (Spieler haben Initiative oder TP ihrer Figur gesetzt): je Teilnehmer gewinnt
 * das neuere `t`. Null, wenn sich nichts ändert. Gegenstück auf dem Server: `gefechtMischen` in server/gefecht.mjs.
 */
export function kampfMischen(lokal: KampfDaten | undefined, server: KampfDaten | undefined): KampfDaten | null {
  if (!lokal || !server) return null;
  let geaendert = false;
  const teilnehmer = lokal.teilnehmer.map((t) => {
    const s = server.teilnehmer.find((x) => x.id === t.id);
    if (!s || (s.t ?? 0) <= (t.t ?? 0)) return t;
    geaendert = true;
    const neu: KampfTeilnehmer = { ...t, t: s.t };
    for (const f of ['ini', 'tp', 'tpMax'] as const) {
      if (s[f] === undefined) delete neu[f];
      else neu[f] = s[f];
    }
    return neu;
  });
  return geaendert ? { ...lokal, teilnehmer } : null;
}
