// Typen zu wurfkarte.mjs (Wurfkarten, P6).
import type { BibZauber, Schadensart, AttrKurz } from './bibliothek/typen';

export type Wurfart = 'normal' | 'vorteil' | 'nachteil';
export type Modus = 'voll' | 'halb' | 'doppelt' | 'kein' | 'heilung';

export const SCHADENSARTEN: Record<Schadensart, string>;
export const ATTR_KURZ: Record<AttrKurz, string>;
export function attrName(a: AttrKurz): string;
export function artName(a?: string): string;
export function artenAusText(text: string | undefined): Schadensart[];
export function schadensart(text: string | undefined): Schadensart | undefined;

export interface SchadenTeil {
  wuerfel: string;
  art?: Schadensart;
}
export function schadenAusText(text: string | undefined): SchadenTeil[];
export function formelPlus(a: string, b: string, n?: number): string;
export function formelRollen(wuerfel: string, o?: { zufall?: () => number; kritisch?: boolean }): { ausdruck: string; einzeln: string; summe: number } | null;
export function w20Rollen(art?: Wurfart, zufall?: () => number): { wurf: number; verworfen?: number };

export interface Abwehr {
  resistenz: Schadensart[];
  anfaellig: Schadensart[];
  immun: Schadensart[];
}
export function abwehrAusText(t: { resistenzen?: string; anfaelligkeiten?: string; immunitaeten?: string }): Abwehr;

export interface Aktion {
  art: 'angriff' | 'zauber' | 'aktion';
  name: string;
  angriff?: { bonus: number };
  rettung?: { attr: AttrKurz; sg: number; halb: boolean };
  schaden: SchadenTeil[];
  heilung?: string;
  grad?: number;
  grundgrad?: number;
  ziele?: number;
  hinweis?: string;
}

export function bogenKennwerte(roh: unknown): {
  name: string;
  stufe: number;
  ub: number;
  mod: Record<AttrKurz, number>;
  rk: number;
  tpMax: number;
  tp: number;
  tpTemp: number;
  rettung: (a: AttrKurz) => number;
  zauberMod?: number;
  zauberSg?: number;
  zauberAngriff?: number;
  angriff: (id: string) => Aktion | null;
  zauberEintrag: (id: string) => Record<string, unknown> | null;
};
export function blockKennwerte(roh: unknown): {
  name: string;
  ub: number;
  mod: Record<AttrKurz, number>;
  rk: number;
  rettung: (a: AttrKurz) => number;
  abwehr: Abwehr;
};

export function aktionPruefen(roh: unknown): Aktion | null;
export function trickFaktor(stufe: number): number;
export function zauberAktion(z: BibZauber, werte: { grad?: number; stufe?: number; sg?: number; angriff?: number; mod?: number }): Aktion | null;
export function wertblockAktion(e: { name: string; text: string; angriff?: { bonus: number; schaden?: string } }): Aktion | null;

export interface Gewuerfelt {
  ausdruck: string;
  einzeln: string;
  summe: number;
}
export interface Angriffswurf {
  bonus: number;
  wurf: number;
  verworfen?: number;
  art: Wurfart;
  summe: number;
  krit?: 'erfolg' | 'patzer';
}
export interface AktionsErgebnis {
  angriff?: Angriffswurf;
  rettung?: { attr: AttrKurz; sg: number; halb: boolean };
  schaden: (Gewuerfelt & { art?: Schadensart })[];
  heilung?: Gewuerfelt;
  kritisch: boolean;
}
export function aktionWuerfeln(a: Aktion, o?: { art?: Wurfart; zufall?: () => number }): AktionsErgebnis;
export function trifft(angriff: Angriffswurf | undefined, rk: number | undefined): boolean | undefined;

export interface Rettungswurf {
  wurf: number;
  verworfen?: number;
  art?: Wurfart;
  bonus: number;
  summe: number;
  geschafft: boolean;
}
export function rettungWuerfeln(bonus: number, sg: number, o?: { art?: Wurfart; zufall?: () => number }): Rettungswurf;

export const MODI: Modus[];
export const MODUS_TEXT: Record<Modus, string>;
export const WIRKUNG_TEXT: Record<'resistenz' | 'anfaellig' | 'immun', string>;
export function standardModus(karte: Pick<AktionsErgebnis, 'angriff' | 'rettung' | 'schaden' | 'heilung'>, ziel?: { trifft?: boolean; rettung?: Rettungswurf }): Modus;
export function schadenBerechnen(
  schaden: { summe: number; art?: Schadensart }[],
  modus: Modus,
  abwehr?: Partial<Abwehr>,
): { menge: number; teile: { art?: Schadensart; summe: number; wirkung?: 'resistenz' | 'anfaellig' | 'immun' }[] };
export function tpNach(t: { tp?: number; tpMax?: number; tpTemp?: number }, menge: number, heilung?: boolean): { tp: number; tpTemp: number };
export function konzentrationSg(menge: number): number;

export function darfErzeugen(w: { dm: boolean; eigenerBogen?: string | null }, quelle: { art: string; dok?: string } | undefined): boolean;
export function darfRettung(w: { dm: boolean; spielerId?: string }, ziel: { art: string; spieler?: string } | undefined): boolean;
export function darfAnwenden(w: { dm: boolean; spielerGegner?: boolean }, ziel: { art: string } | undefined): boolean;

export interface ZielKandidat {
  id: string;
  art: 'figur' | 'gegner';
  name: string;
  spieler?: string;
}
export function zielKandidaten(daten: unknown): ZielKandidat[];

// ---------- Wurfkarte im Wurfprotokoll (setzt nur der Server) ----------

export interface KartenZiel extends ZielKandidat {
  /** Angriff: Treffer gegen die RK des Ziels (fehlt = RK unbekannt) */
  trifft?: boolean;
  rettung?: Rettungswurf & { wer: string };
  /** Abwehr aus dem Wertblock (nur Gegner mit Wertblock) */
  abwehr?: Abwehr;
  /** Konzentriert (Marke aus P3) */
  konzentriert?: boolean;
  angewendet?: { modus: Modus; menge: number; wer: string; teile?: { art?: Schadensart; summe: number; wirkung?: string }[]; konzentrationSg?: number };
}

export interface Wurfkarte extends AktionsErgebnis {
  name: string;
  aktion: Aktion['art'];
  quelle: { art: 'bogen' | 'wertblock' | 'frei'; dok?: string };
  grad?: number;
  grundgrad?: number;
  zieleMax?: number;
  hinweis?: string;
  /** Gefechtskarte der Ziele */
  dok?: string;
  /** Wer gewürfelt hat: „dm“ oder Spieler-ID (darf die Ziele ändern) */
  von?: string;
  ziele: KartenZiel[];
}
