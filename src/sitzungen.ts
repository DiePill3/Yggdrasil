// Sitzungszentrale (P7): Sitzungskarten lesen, neue Sitzung vorbelegen, Rückblick, „was in welcher Sitzung
// freigegeben wurde“. Was Spieler sehen, regelt allein sichtbarkeit.mjs (geplante Sitzungen, GM-Abschnitte).
import type { Card, Eigenschaft, Meta } from './types';
import type { Resolve } from './links';
import { EINGEBAUTE_VORLAGEN, vorlageAnwenden } from './vorlagen';
import { eigenschaftWert, fuerSpielerVerborgen, istGeplanteSitzung, istSitzung, zerlege, zusammen } from './sichtbarkeit.mjs';

export { istSitzung, istGeplanteSitzung };

export const RUECKBLICK = 'Rückblick';
/** Ältere Sitzungskarten (Vorlage vor P7) hatten statt „Rückblick“ eine „Zusammenfassung“ */
const RUECKBLICK_ALT = 'Zusammenfassung';

export interface Sitzung {
  card: Card;
  nummer: number | null;
  /** Datum (real), wie eingetragen */
  datum: string;
  /** Datum als Tageszahl zum Vergleichen, null = keins oder unlesbar */
  tag: number | null;
  spieldatum: string;
  /** null = ältere Karte ohne Eigenschaft „Status“ */
  status: 'geplant' | 'gespielt' | null;
  anwesend: string[];
  orte: string[];
  enthuellt: string[];
}

const liste = (w: unknown): string[] =>
  (Array.isArray(w) ? w : typeof w === 'string' && w ? w.split(',') : []).map((x) => String(x).trim()).filter(Boolean);
const text = (w: unknown) => (Array.isArray(w) ? w.join(', ') : String(w ?? '')).trim();

/** „07.07.2026“, „7.7.26“ oder „2026-07-07“ → Tageszahl; sonst null. */
export function tagVon(s: string): number | null {
  let m = s.trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/);
  if (m) {
    const j = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return Date.UTC(j, Number(m[2]) - 1, Number(m[1])) / 864e5;
  }
  m = s.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 864e5 : null;
}

/** Heutiges Datum als „TT.MM.JJJJ“ (wie im Eingabefeld vorgeschlagen). */
export const heute = (d = new Date()) =>
  `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;

export function alsSitzung(card: Card): Sitzung {
  const m = card.meta;
  const nr = Number(text(eigenschaftWert(m, 'Nummer')));
  const datum = text(eigenschaftWert(m, 'Datum'));
  const status = eigenschaftWert(m, 'Status');
  return {
    card,
    nummer: text(eigenschaftWert(m, 'Nummer')) && Number.isFinite(nr) ? nr : null,
    datum,
    tag: tagVon(datum),
    spieldatum: text(eigenschaftWert(m, 'Datum im Spiel')),
    status: status === undefined ? null : istGeplanteSitzung(m) ? 'geplant' : 'gespielt',
    anwesend: liste(eigenschaftWert(m, 'Anwesend')),
    orte: liste(eigenschaftWert(m, 'Orte')),
    enthuellt: liste(eigenschaftWert(m, 'Enthüllt')),
  };
}

/** Alle Sitzungen der übergebenen Karten, sortiert nach Nummer, dann Datum, dann Titel. */
export function sitzungen(cards: Card[]): Sitzung[] {
  return cards
    .filter((c) => istSitzung(c.meta))
    .map(alsSitzung)
    .sort(
      (a, b) =>
        (a.nummer ?? Infinity) - (b.nummer ?? Infinity) ||
        (a.tag ?? Infinity) - (b.tag ?? Infinity) ||
        a.card.meta.titel.localeCompare(b.card.meta.titel, 'de', { numeric: true }),
    );
}

/** Gespielt: ausdrücklich so markiert oder ältere Karte ohne Status. */
export const gespielt = (s: Sitzung) => s.status !== 'geplant';

export const naechsteNummer = (cards: Card[]) => Math.max(0, ...sitzungen(cards).map((s) => s.nummer ?? 0)) + 1;

/** Setzt den Wert einer Eigenschaft (legt sie an, wenn sie fehlt). */
export function mitEigenschaft(meta: Meta, name: string, wert: Eigenschaft['wert'], art: Eigenschaft['art'] = 'text'): Meta {
  const eig = [...(meta.eigenschaften ?? [])];
  const i = eig.findIndex((e) => e.name.trim().toLowerCase() === name.toLowerCase());
  if (i >= 0) eig[i] = { ...eig[i], wert };
  else eig.push({ name, art, wert, ...(name === 'Status' ? { optionen: ['Geplant', 'Gespielt'] } : {}) });
  return { ...meta, eigenschaften: eig };
}

const leer = (w: unknown) => (Array.isArray(w) ? !w.some(Boolean) : !String(w ?? '').trim());

/**
 * Neue Sitzung vorausfüllen: nächste Nummer, Titel „Sitzung N“, heutiges Datum, Status „Geplant“ und die
 * Anwesenden der letzten Sitzung. Schon Eingetragenes bleibt.
 */
export function sitzungVorbelegen(meta: Meta, cards: Card[]): Meta {
  const n = naechsteNummer(cards);
  const letzte = sitzungen(cards).at(-1);
  const wert = (name: string) => eigenschaftWert(meta, name);
  let m: Meta = { ...meta, typ: 'ereignis', untertyp: 'Sitzung', titel: meta.titel?.trim() || `Sitzung ${n}` };
  if (leer(wert('Nummer'))) m = mitEigenschaft(m, 'Nummer', String(n), 'zahl');
  if (leer(wert('Datum'))) m = mitEigenschaft(m, 'Datum', heute(), 'datum');
  if (leer(wert('Status'))) m = mitEigenschaft(m, 'Status', 'Geplant', 'auswahl');
  if (leer(wert('Anwesend')) && letzte?.anwesend.length) m = mitEigenschaft(m, 'Anwesend', [...letzte.anwesend], 'verweis');
  return m;
}

/** Karte für „Neue Sitzung“: Vorlage „Sitzung“ angewendet und vorausgefüllt, im Ordner der letzten Sitzung. */
export function neueSitzungsKarte(cards: Card[], ordner?: string): Partial<Card> {
  const vorlage = EINGEBAUTE_VORLAGEN.find((v) => v.id === 'sitzung')!;
  const r = vorlageAnwenden({ titel: '', typ: 'ereignis', untertyp: 'Sitzung' }, '', vorlage);
  return { ordner: ordner ?? sitzungen(cards).at(-1)?.card.ordner ?? '', meta: sitzungVorbelegen(r.meta, cards), text: r.text };
}

/** Text des Rückblicks (ältere Karten: „Zusammenfassung“). */
export function rueckblickVon(card: Card): string {
  const ab = zerlege(card.text);
  return (ab.find((a) => a.titel === RUECKBLICK) ?? ab.find((a) => a.titel === RUECKBLICK_ALT))?.text ?? '';
}

/** Karte mit neuem Rückblick (Abschnitt wird angelegt, wenn er fehlt). */
export function mitRueckblick(card: Card, neu: string): Card {
  const ab = zerlege(card.text);
  const i = ab.findIndex((a) => a.titel === RUECKBLICK);
  const j = i >= 0 ? i : ab.findIndex((a) => a.titel === RUECKBLICK_ALT);
  if (j >= 0) ab[j] = { ...ab[j], text: neu };
  else ab.push({ titel: RUECKBLICK, text: neu });
  return { ...card, text: zusammen(ab) };
}

/** Als gespielt markieren; fehlt das Datum, gilt heute. */
export function alsGespielt(card: Card): Card {
  let meta = mitEigenschaft(card.meta, 'Status', 'Gespielt', 'auswahl');
  if (leer(eigenschaftWert(meta, 'Datum'))) meta = mitEigenschaft(meta, 'Datum', heute(), 'datum');
  return { ...card, meta };
}

export type Herkunft = 'eingetragen' | 'datum';

/**
 * Ordnet Karten der Sitzung zu, in der sie freigegeben wurden. Zuerst zählt die Liste „Enthüllt“ (erste Sitzung,
 * die die Karte nennt), sonst der Freigabetag `meta.freigegeben` (setzt der Server, wenn eine verborgene Karte
 * sichtbar wird): die letzte Sitzung an oder vor diesem Tag. Ohne beides: keine Zuordnung.
 */
export function freigabenZuordnen(cards: Card[], liste: Sitzung[], resolve: Resolve): Map<string, { sitzung: Sitzung; wie: Herkunft }> {
  const zu = new Map<string, { sitzung: Sitzung; wie: Herkunft }>();
  for (const s of liste)
    for (const n of s.enthuellt) {
      const c = resolve(n);
      if (c && !zu.has(c.id)) zu.set(c.id, { sitzung: s, wie: 'eingetragen' });
    }
  const mitTag = liste.filter((s) => s.tag !== null).sort((a, b) => a.tag! - b.tag!);
  for (const c of cards) {
    if (zu.has(c.id) || typeof c.meta.freigegeben !== 'string') continue;
    const t = tagVon(c.meta.freigegeben);
    if (t === null) continue;
    const s = mitTag.filter((x) => x.tag! <= t).at(-1);
    if (s) zu.set(c.id, { sitzung: s, wie: 'datum' });
  }
  return zu;
}

/** Für Spieler sichtbar (nicht verborgen, keine geplante Sitzung) – für Hinweise in der DM-Übersicht. */
export const spielerSehen = (c: Card) => !fuerSpielerVerborgen(c.meta);
