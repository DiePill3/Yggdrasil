// Bibliothek (P13): Standard-Inhalte aus dem SRD 5.2.1 in eigener deutscher Übersetzung.
// Gegenstände jetzt, Monster und Zauber (P8) folgen nach demselben Muster: Daten als JSON unter
// src/bibliothek/<art>/, Kern `BibEintrag` (typen.ts), Lader mit dynamischem Import, Suche über `bibTrifft`.
import type { BibEintrag, BibGegenstand, GegKategorie, Seltenheit } from './typen';

export type { BibEintrag, BibGegenstand, GegKategorie, Seltenheit, GegVariante } from './typen';

let gegenstaende: Promise<BibGegenstand[]> | null = null;
/** Lädt alle Gegenstände (eigener Chunk, einmal je Seite). */
export function ladeGegenstaende(): Promise<BibGegenstand[]> {
  gegenstaende ??= import('./daten').then((m) => m.GEGENSTAENDE);
  return gegenstaende;
}

export const KATEGORIEN: Record<GegKategorie, string> = {
  waffe: 'Waffen',
  ruestung: 'Rüstungen und Schilde',
  ausruestung: 'Abenteuerausrüstung',
  werkzeug: 'Werkzeuge',
  reittier: 'Reittiere und Zubehör',
  fahrzeug: 'Fahrzeuge',
  paket: 'Ausrüstungspakete',
  magisch: 'Magische Gegenstände',
};

export const SELTENHEIT_NAMEN: Record<Seltenheit, string> = {
  gewöhnlich: 'Gewöhnlich',
  ungewöhnlich: 'Ungewöhnlich',
  selten: 'Selten',
  'sehr selten': 'Sehr selten',
  legendär: 'Legendär',
  artefakt: 'Artefakt',
  variiert: 'Variiert',
};

/** Für die Suche: klein, ohne Akzente, ß → ss */
export const suchform = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss');

/** Trifft die Suche den deutschen oder englischen Namen (auch von Varianten)? Alle Wörter müssen vorkommen. */
export function bibTrifft(e: BibEintrag & { varianten?: { name: string; en: string }[] }, suche: string): boolean {
  const woerter = suchform(suche).split(/\s+/).filter(Boolean);
  if (!woerter.length) return true;
  const heuhaufen = suchform([e.name, e.en, ...(e.varianten ?? []).flatMap((v) => [v.name, v.en])].join(' | '));
  return woerter.every((w) => heuhaufen.includes(w));
}

/** Gilt ein Eintrag (bzw. seine Variante) als „gewöhnlich“ für die DM-Einstellung „nur gewöhnliche“? */
export const istGewoehnlich = (e: BibGegenstand, variante?: string) =>
  ((variante && e.varianten?.find((v) => v.id === variante)?.seltenheit) || e.seltenheit) === 'gewöhnlich';
