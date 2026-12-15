// Bibliothek (P13, P8): Standard-Inhalte aus dem SRD 5.2.1 in eigener deutscher Übersetzung.
// Gegenstände (P13), Zauber und Monster (P8) nach demselben Muster: Daten als JSON unter
// src/bibliothek/<art>/, Kern `BibEintrag` (typen.ts), Lader mit dynamischem Import, Suche über `bibTrifft`.
import type { BibEintrag, BibGegenstand, GegKategorie, Seltenheit } from './typen';
import type { BibMonster, BibZauber, Groesse, KreaturTyp, Schule, ZauberKlasse, Schadensart, AttrKurz } from './typen';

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

// ---------- Monster und Zauber (P8) ----------

export type { BibMonster, BibZauber, Groesse, KreaturTyp, Schule, ZauberKlasse, Schadensart, AttrKurz, MonsterEintrag, ZauberFlaeche } from './typen';

let zauber: Promise<BibZauber[]> | null = null;
/** Lädt alle Zauber (eigener Chunk, einmal je Seite). */
export function ladeZauber(): Promise<BibZauber[]> {
  zauber ??= import('./zauberDaten').then((m) => m.ZAUBER);
  return zauber;
}

let monster: Promise<BibMonster[]> | null = null;
/** Lädt alle Monster und Tiere (eigener Chunk, einmal je Seite). */
export function ladeMonster(): Promise<BibMonster[]> {
  monster ??= import('./monsterDaten').then((m) => m.MONSTER);
  return monster;
}

export const SCHULEN: Record<Schule, string> = {
  bannmagie: 'Bannmagie',
  beschwoerung: 'Beschwörung',
  erkenntnis: 'Erkenntnismagie',
  verzauberung: 'Verzauberung',
  hervorrufung: 'Hervorrufung',
  illusion: 'Illusion',
  nekromantie: 'Nekromantie',
  verwandlung: 'Verwandlung',
};

export const ZAUBER_KLASSEN: Record<ZauberKlasse, string> = {
  barde: 'Barde',
  druide: 'Druide',
  hexenmeister: 'Hexenmeister',
  kleriker: 'Kleriker',
  magier: 'Magier',
  paladin: 'Paladin',
  waldlaeufer: 'Waldläufer',
  zauberer: 'Zauberer',
};

export const KREATURTYPEN: Record<KreaturTyp, string> = {
  aberration: 'Aberration',
  drache: 'Drache',
  elementar: 'Elementar',
  feenwesen: 'Feenwesen',
  himmlischer: 'Himmlischer',
  humanoide: 'Humanoide',
  konstrukt: 'Konstrukt',
  monstrositaet: 'Monstrosität',
  pflanze: 'Pflanze',
  riese: 'Riese',
  schlick: 'Schlick',
  tier: 'Tier',
  unhold: 'Unhold',
  untoter: 'Untoter',
};

export const GROESSEN: Record<Groesse, string> = {
  winzig: 'Winzig',
  klein: 'Klein',
  mittelgross: 'Mittelgroß',
  gross: 'Groß',
  riesig: 'Riesig',
  gigantisch: 'Gigantisch',
};

export const SCHADENSARTEN: Record<Schadensart, string> = {
  saeure: 'Säure',
  wucht: 'Wucht',
  kaelte: 'Kälte',
  feuer: 'Feuer',
  energie: 'Energie',
  blitz: 'Blitz',
  nekrotisch: 'nekrotisch',
  stich: 'Stich',
  gift: 'Gift',
  psychisch: 'psychisch',
  gleissend: 'gleißend',
  hieb: 'Hieb',
  schall: 'Schall',
};

export const ATTR_KURZ: Record<AttrKurz, string> = { st: 'ST', ge: 'GE', ko: 'KO', in: 'IN', we: 'WE', ch: 'CH' };
export const ATTR_LANG: Record<AttrKurz, string> = {
  st: 'Stärke',
  ge: 'Geschicklichkeit',
  ko: 'Konstitution',
  in: 'Intelligenz',
  we: 'Weisheit',
  ch: 'Charisma',
};

/** „Hervorrufung des 3. Grades“, „Zaubertrick der Nekromantie“ */
export const zauberArt = (z: Pick<BibZauber, 'grad' | 'schule'>) =>
  z.grad === 0 ? `Zaubertrick (${SCHULEN[z.schule]})` : `${SCHULEN[z.schule]} des ${z.grad}. Grades`;
