// Arbeitsfläche: Ansichten, Tabs, Ziele für Kontextmenü/Mehrfachauswahl, „zuletzt geöffnet“.
import type { Card, Welt } from './types';
import { DOK_ARTEN, typInfo } from './types';

export type Ansicht =
  | { art: 'leer' }
  | { art: 'papierkorb' }
  | { art: 'card'; id: string }
  | { art: 'bearbeiten'; card: Partial<Card> }
  | { art: 'dok'; id: string; schluessel: string }
  | { art: 'graph'; fokus?: string }
  | { art: 'sitzungen' }
  /** Karten eines Typs als Tabelle (P30) */
  | { art: 'tabelle'; typ: string };

export interface Tab {
  nr: number;
  ansicht: Ansicht;
}

export type Seite = 'links' | 'rechts';

/** Tabs und die beiden Flächen der geteilten Ansicht. */
export interface Arbeit {
  tabs: Tab[];
  links: number;
  rechts: number | null;
  fokus: Seite;
  naechste: number;
}

export const neueArbeit = (ansicht: Ansicht = { art: 'leer' }): Arbeit => ({
  tabs: [{ nr: 1, ansicht }],
  links: 1,
  rechts: null,
  fokus: 'links',
  naechste: 2,
});

/** Ein Element der Seitenleiste, auf das sich Kontextmenü und Auswahl beziehen. */
export type Ziel = { art: 'karte'; id: string } | { art: 'dok'; id: string } | { art: 'ordner'; pfad: string };

export const zielSchluessel = (z: Ziel) => (z.art === 'karte' ? `k:${z.id}` : z.art === 'dok' ? `d:${z.id}` : `o:${z.pfad}`);

export function zielAusSchluessel(s: string): Ziel {
  const rest = s.slice(2);
  return s.startsWith('k:') ? { art: 'karte', id: rest } : s.startsWith('d:') ? { art: 'dok', id: rest } : { art: 'ordner', pfad: rest };
}

export const ansichtFuerZiel = (z: Ziel): Ansicht =>
  z.art === 'karte' ? { art: 'card', id: z.id } : z.art === 'dok' ? { art: 'dok', id: z.id, schluessel: z.id } : { art: 'leer' };

/** Titel und Symbol eines Tabs. */
export function tabBeschriftung(a: Ansicht, daten: Welt): { icon: string; titel: string } {
  switch (a.art) {
    case 'leer':
      return { icon: '🏠', titel: 'Start' };
    case 'papierkorb':
      return { icon: '🗑️', titel: 'Papierkorb' };
    case 'graph':
      return { icon: '🕸️', titel: 'Welt-Graph' };
    case 'sitzungen':
      return { icon: '📅', titel: 'Sitzungen' };
    case 'tabelle':
      return { icon: '▦', titel: `Tabelle: ${typInfo(a.typ).label}` };
    case 'card': {
      const c = daten.cards.find((x) => x.id === a.id);
      return { icon: c ? typInfo(c.meta.typ).icon : '❔', titel: c?.meta.titel ?? 'Fehlt' };
    }
    case 'bearbeiten':
      return { icon: '✏️', titel: a.card.meta?.titel || 'Neue Karte' };
    case 'dok': {
      const d = daten.dokumente.find((x) => x.id === a.id);
      return { icon: d ? (DOK_ARTEN[d.art]?.icon ?? '📄') : '❔', titel: d?.titel ?? 'Fehlt' };
    }
  }
}

/** Tabs zum Speichern: Bearbeiten-Ansichten werden zur Kartenansicht (oder Start). */
function speicherbar(a: Ansicht): Ansicht {
  if (a.art !== 'bearbeiten') return a;
  return a.card.id ? { art: 'card', id: a.card.id } : { art: 'leer' };
}

const SPEICHER = 'yggdrasil:';
/** Vorgänger-Name: gespeicherte Tabs, zuletzt Geöffnetes usw. werden beim ersten Lesen übernommen. */
const SPEICHER_ALT = 'weltenbuch:';

function lies<T>(schluessel: string): T | null {
  try {
    const roh = localStorage.getItem(SPEICHER + schluessel) ?? localStorage.getItem(SPEICHER_ALT + schluessel);
    return roh ? (JSON.parse(roh) as T) : null;
  } catch {
    return null;
  }
}

function schreib(schluessel: string, wert: unknown) {
  try {
    localStorage.setItem(SPEICHER + schluessel, JSON.stringify(wert));
  } catch {
    /* Speicher nicht verfügbar */
  }
}

export function ladeArbeit(welt: string): Arbeit {
  const a = lies<Arbeit>(`tabs:${welt}`);
  if (!a || !Array.isArray(a.tabs) || a.tabs.length === 0 || !a.tabs.some((t) => t.nr === a.links)) return neueArbeit();
  return { ...a, rechts: a.tabs.some((t) => t.nr === a.rechts) ? a.rechts : null };
}

export function speichereArbeit(welt: string, a: Arbeit) {
  schreib(`tabs:${welt}`, { ...a, tabs: a.tabs.map((t) => ({ ...t, ansicht: speicherbar(t.ansicht) })) });
}

/** Gewählte Spalten der Kartentabelle (P30) je Welt und Typ; null = noch nichts gewählt */
export const ladeSpalten = (welt: string, typ: string) => {
  const s = lies<string[]>(`spalten:${welt}:${typ}`);
  return Array.isArray(s) ? s.filter((x) => typeof x === 'string') : null;
};
export const merkeSpalten = (welt: string, typ: string, spalten: string[]) => schreib(`spalten:${welt}:${typ}`, spalten);

/** Zuletzt geöffnete Karten und Dokumente als Ziel-Schlüssel (neueste zuerst). */
export const ladeZuletzt = (welt: string) => lies<string[]>(`zuletzt:${welt}`) ?? [];

export function merkeZuletzt(welt: string, liste: string[], schluessel: string) {
  const neu = [schluessel, ...liste.filter((s) => s !== schluessel)].slice(0, 16);
  schreib(`zuletzt:${welt}`, neu);
  return neu;
}
