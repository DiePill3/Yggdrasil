// Typen zu flaechen.mjs (Zauberflächen, P4).
export type FlaechenForm = 'kegel' | 'kugel' | 'linie' | 'wuerfel';

export interface Flaeche {
  id: string;
  form: FlaechenForm;
  /** Ursprung in Bildpunkten bei Zoom 1 (Kugel/Würfel: Mitte; Kegel/Linie: Spitze bzw. Anfang) */
  x: number;
  y: number;
  /** Richtung in Grad, 0 = nach rechts, im Uhrzeigersinn */
  winkel: number;
  /** ft: Kegel- und Linienlänge, Kugelradius, Würfelkante */
  groesse: number;
  /** ft: Linienbreite */
  breite?: number;
  farbe: string;
  /** Angeheftet an Figur bzw. Gegner-Marker (ID): der Ursprung wandert mit */
  figur?: string;
  name?: string;
  /** Spieler-ID, wenn ein Spieler die Fläche gesetzt hat */
  von?: string;
  nurDm?: boolean;
  /** Ebene (P12); fehlt = erste */
  stock?: string;
  /** Zeitpunkt der letzten Änderung (ms) */
  t?: number;
}
export type FlaechenWeg = Record<string, number>;

export const FORMEN: FlaechenForm[];
export const FLAECHEN_FARBEN: string[];
export const MAX_FT: number;
export const MAX_FLAECHEN: number;
export const MAX_WEG: number;
export const MAX_JE_SPIELER: number;
export function flaeche(roh: unknown): Flaeche | null;
export function flaechenDaten(roh: unknown): Flaeche[];
export function wegDaten(roh: unknown): FlaechenWeg;
export function flaechenMischen(alt: unknown, neu: unknown): { flaechen: Flaeche[]; flaechenWeg: FlaechenWeg };
export function flaechenNachRueckgaengig(wiederher: unknown, aktuell: unknown, t: number): { flaechen: Flaeche[]; flaechenWeg: FlaechenWeg };
export function spielerFlaecheAnwenden(
  daten: unknown,
  spielerId: string,
  eingabe: unknown,
  t: number,
): { flaechen: Flaeche[]; flaechenWeg: FlaechenWeg; fehler?: undefined } | { fehler: string; status: number };
