import type { Card, Meta } from '../types';
import type { BibGegenstand } from './typen';

export const QUELLE_KURZ: string;
export const ORDNER: string;
export const SELTENHEITEN: string[];
export function preisInKp(preis: string | null | undefined): number | null;
export function ausfuehrung(eintrag: BibGegenstand, varianteId?: string): BibGegenstand;
export function preisVon(g: BibGegenstand, basisEintrag?: BibGegenstand | null): { text: string; kp: number | null; richtwert: boolean };
export function bibSchluessel(a: { id: string; variante?: string; basis?: string }): string;
export function karteAusGegenstand(
  eintrag: BibGegenstand,
  o?: { variante?: string; basisEintrag?: BibGegenstand | null; besitzer?: string; anzahl?: number },
): { meta: Meta; text: string };
export function eigenschaft(meta: Meta, name: string): string | string[] | undefined;
export function gleicherGegenstand(card: Card, schluessel: string, besitzer: string): boolean;
export function anzahlErhoehen(card: Card, n?: number): Card;
