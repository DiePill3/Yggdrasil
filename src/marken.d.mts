// Typen zu marken.mjs (Figuren-Schnellmenü, P3).
export type ZustandId =
  | 'blind'
  | 'bezaubert'
  | 'taub'
  | 'veraengstigt'
  | 'gepackt'
  | 'kampfunfaehig'
  | 'unsichtbar'
  | 'gelaehmt'
  | 'versteinert'
  | 'vergiftet'
  | 'liegend'
  | 'festgesetzt'
  | 'betaeubt'
  | 'bewusstlos'
  | 'konzentriert';
export type Haltung = 'freundlich' | 'neutral' | 'feindlich';

export interface Marken {
  zustaende?: ZustandId[];
  /** Erschöpfung, Stufe 1–6 */
  erschoepfung?: number;
  /** Höhe über dem Boden in ft (Fliegen, Schweben); negativ = darunter */
  hoehe?: number;
  /** Randfarbe an der Figur */
  haltung?: Haltung;
  /** Zeitpunkt der letzten Änderung (ms): beim Abgleich gewinnt der neuere Stand */
  t?: number;
}
export type MarkenAenderung = { [K in 'zustaende' | 'erschoepfung' | 'hoehe' | 'haltung']?: Marken[K] | null };

export const ZUSTAND_IDS: ZustandId[];
export const HALTUNGEN: Haltung[];
export const MAX_ERSCHOEPFUNG: number;
export const HOEHE_GRENZE: number;
export function marke(roh: unknown): Marken;
export function markenDaten(roh: unknown, ids?: Set<string>): Record<string, Marken>;
export function hatMarken(m: Marken | undefined): boolean;
export function markeAendern(alt: Marken | undefined, aenderung: MarkenAenderung, t: number): Marken;
export function markenMischen(alt: unknown, neu: unknown, ids?: Set<string>): Record<string, Marken>;
export function dingIds(daten: unknown): Set<string>;
export function markenNeuStempeln(wiederher: unknown, aktuell: unknown, t: number): Record<string, Marken>;
