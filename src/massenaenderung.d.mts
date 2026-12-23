// Typen zu massenaenderung.mjs (die Datei läuft unverändert in Vite und Node, darum JavaScript + Typdatei).
import type { EigenschaftArt, Meta } from './types';

export type Aenderung =
  | { art: 'eigenschaft'; name: string; wert: string; eig: EigenschaftArt; optionen?: string[]; verweisTyp?: string }
  | { art: 'eigenschaft-leeren'; name: string }
  | { art: 'tag-dazu' | 'tag-weg'; tag: string }
  | { art: 'untertyp'; wert: string }
  | { art: 'verborgen'; wert: boolean };

/** Was aus einer Karte wurde; `neu` ist ihre Kennung nach dem Speichern */
export interface AenderungErgebnis {
  id: string;
  neu?: string;
  status: 'geaendert' | 'gleich' | 'konflikt' | 'fehler';
  grund?: string;
}

export const NAME_MAX: number;
export const WERT_MAX: number;
export function aenderungPruefen(a: unknown): Aenderung;
export function feldStand(meta: Meta | undefined, a: Aenderung): string;
export function aenderungAnwenden(meta: Meta, a: Aenderung): Meta | null;
