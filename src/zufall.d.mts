// Typen zu zufall.mjs (Zufallstabellen, P10).
import type { Dokument } from './types';

export const MAX_EINTRAEGE: number;
export const MAX_TIEFE: number;
export const MAX_SCHRITTE: number;
export const MAX_ANZAHL: number;

export interface TabellenEintrag {
  id: string;
  /** Text mit [[Kartenlinks]], [[Tabellen]] und Würfelausdrücken („2W6 Goldstücke“) */
  text: string;
  /** Gewicht (ohne feste Bereiche), Standard 1; 0 = kommt nie */
  gewicht: number;
  /** Feste Bereiche: von/bis (z. B. 1–5 bei W100) */
  von?: number;
  bis?: number;
  /** Danach auf dieser Tabelle weiterwürfeln (Titel oder ID) */
  tabelle?: string;
}

export interface TabellenDaten {
  /** Würfelformel („W6“, „2W6“, „W100“); leer = automatisch aus Gewichten bzw. Bereichen */
  formel: string;
  /** true = von/bis je Eintrag, false = Gewichte */
  bereiche: boolean;
  eintraege: TabellenEintrag[];
}

export type FormelTeil = { vz: 1 | -1; wert: number } | { vz: 1 | -1; anzahl: number; seiten: number };
export interface Formel {
  teile: FormelTeil[];
  min: number;
  max: number;
}

export interface WegSchritt {
  tiefe: number;
  /** Titel der Tabelle; fehlt bei Würfelausdrücken im Text */
  tabelle?: string;
  formel: string;
  wurf: number;
  einzeln: string;
  eintrag?: number;
}

export interface TabellenErgebnis {
  text: string;
  formel: string;
  wurf: number;
  /** Zeile der obersten Tabelle, -1 = kein Eintrag */
  eintrag: number;
  weg: WegSchritt[];
  /** Verschachtelung wurde abgeschnitten (Schleifenschutz) */
  gekappt?: boolean;
}

export function neueEintragId(): string;
export function tabellenDaten(roh: unknown): TabellenDaten;
export function formelLesen(text: string): Formel | null;
export function formelText(f: Formel): string;
export function formelWuerfeln(f: Formel, zufall?: () => number): { summe: number; einzeln: string };
export function tabelleBereiche(roh: unknown): {
  formel: Formel | null;
  automatisch: boolean;
  ungueltig: boolean;
  bereiche: ([number, number] | null)[];
};
export function tabellePruefen(roh: unknown): string[];
export function wegText(weg: WegSchritt[]): string;
export function tabelleWuerfeln(
  dok: Pick<Dokument, 'titel' | 'daten'>,
  opt?: { finde?: (name: string) => Pick<Dokument, 'titel' | 'daten'> | undefined; zufall?: () => number; anzahl?: number; ohneWiederholung?: boolean },
): TabellenErgebnis[];
export function tabellenFinder<D extends Pick<Dokument, 'id' | 'titel' | 'art'>>(dokumente: D[]): (name: string) => D | undefined;
export function eintraegeAusText(text: string): { eintraege: TabellenEintrag[]; bereiche: boolean; formel: string };

export interface Beispiel {
  titel: string;
  daten: TabellenDaten;
}
export const BEISPIELE: Beispiel[];
export function beispielVerweise(daten: unknown): Beispiel[];
