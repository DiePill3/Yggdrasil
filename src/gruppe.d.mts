// Typen zu gruppe.mjs (Gruppenkasse und Gruppeninventar, P16)

export type Muenze = 'kp' | 'sp' | 'ep' | 'gm' | 'pm';
export type Muenzen = Record<Muenze, number>;
export type Rechte = 'ansehen' | 'buchen' | 'alles';

export interface BibVerweis {
  id: string;
  variante?: string;
  basis?: string;
}

export interface InventarEintrag {
  id: string;
  name: string;
  /** Standard-Gegenstand aus der Bibliothek (P13) */
  bib?: BibVerweis;
  /** Gegenstand-Karte, die zur Gruppe gehört (kam von einer Figur zurück) */
  karte?: string;
  menge: number;
  /** Pfund je Stück */
  gewicht: number | null;
  /** KP je Stück */
  wert: number | null;
  /** Wer trägt es (Name, leer = niemand Bestimmtes) */
  traeger: string;
  lagerort: string;
  notiz: string;
}

export type VerlaufArt =
  | 'einnahme' | 'ausgabe' | 'umrechnen' | 'aufteilen' | 'einzahlen' | 'auszahlen' | 'inventar' | 'beute' | 'einstellung';

export interface VerlaufEintrag {
  id: string;
  /** ISO-Zeit */
  zeit: string;
  /** Anzeigename: „Spielleitung“ oder Spielername */
  wer: string;
  art: VerlaufArt | string;
  /** wofür / was */
  text: string;
  betrag?: Muenzen;
  /** +1 = in die Kasse, −1 = aus der Kasse */
  vorzeichen?: 1 | -1;
  figur?: string;
}

export interface GruppeDaten {
  kasse: Muenzen;
  inventar: InventarEintrag[];
  verlauf: VerlaufEintrag[];
  rechte: Rechte;
  /** Dok-IDs der 5e-Bögen, die zur Gruppe gehören (leer = Bögen der eingeladenen Spieler) */
  mitglieder: string[];
}

export const MUENZEN: Muenze[];
export const MUENZ_NAME: Record<Muenze, string>;
export const MUENZ_LANG: Record<Muenze, string>;
export const KP_WERT: Record<Muenze, number>;
export const RECHTE: Rechte[];
export const RECHTE_NAME: Record<Rechte, string>;
export const MAX_VERLAUF: number;
export const MAX_INVENTAR: number;
export const FELDER_BUCHEN: string[];

export function leereMuenzen(): Muenzen;
export function muenzen(roh: unknown): Muenzen;
export function wertKp(m: Partial<Muenzen> | undefined): number;
export function istLeer(m: Partial<Muenzen> | undefined): boolean;
export function muenzText(m: Partial<Muenzen> | undefined): string;
export function zerlegen(kp: number, groesste?: Muenze): Muenzen;
export function kpText(kp: number): string;
export function summe(a: Partial<Muenzen>, b: Partial<Muenzen>): Muenzen;
export function umrechnen(
  kasse: Muenzen,
  von: Muenze,
  nach: Muenze,
  anzahl: number,
): { kasse: Muenzen; erhalten: number; verbraucht: number; fehler?: undefined } | { fehler: string; kasse?: undefined };
export function zusammenfassen(kasse: Muenzen, groesste?: Muenze): Muenzen;
export function bezahlen(kasse: Muenzen, betrag: Partial<Muenzen>): Muenzen | null;
export function aufteilen(kasse: Muenzen, n: number, art?: 'gm' | 'alle'): { anteil: Muenzen; rest: Muenzen };

export function bibSchluesselVon(bib: BibVerweis | undefined): string;
export function bibAusSchluessel(s: unknown): BibVerweis | null;
export function eintragNormal(e: unknown): InventarEintrag;
export function gleicherEintrag(a: InventarEintrag, b: InventarEintrag): boolean;
export function hinzufuegen(
  inventar: InventarEintrag[],
  roh: Partial<InventarEintrag>,
  neueId: () => string,
): { inventar: InventarEintrag[]; eintrag: InventarEintrag };
export function summen(inventar: InventarEintrag[]): { stueck: number; gewicht: number; wert: number; ohneGewicht: number; ohneWert: number };
export function gewichtText(n: number | null | undefined): string;
export function gewichtLesen(s: unknown): number | null;
export function wertLesen(s: unknown): number | null;

export function gruppeDaten(roh: unknown): GruppeDaten;
export function leereGruppe(): GruppeDaten;
export function darfAktion(
  rolle: 'dm' | 'spieler',
  rechte: Rechte | string,
  aktion: string,
  o?: { eigen?: boolean; felder?: string[] },
): string | null;

// ---------- Antwort des Servers (GET/POST …/gruppe) ----------

export interface GruppeFigur {
  /** Dok-ID des 5e-Bogens */
  id: string;
  /** Name, der auf Gegenstand-Karten als „Besitzer“ steht */
  name: string;
  /** eigene Figur des Spielers */
  eigen: boolean;
  /** Münzen im Bogen (Spielleitung: alle, Spieler: nur die eigene) */
  muenzen?: Muenzen;
  /** Gegenstand-Karten mit diesem Besitzer (für „zurück in die Gruppe“) */
  besitz?: { id: string; titel: string; anzahl: number; bib: boolean }[];
}

export interface GruppeStand {
  dok: { id: string; titel: string; verborgen?: boolean } | null;
  gruppen: { id: string; titel: string }[];
  daten: GruppeDaten | null;
  figuren: GruppeFigur[];
  /** Alle 5e-Bögen der Welt (nur Spielleitung, zum Auswählen der Mitglieder) */
  boegen?: { id: string; titel: string }[];
  rolle: 'dm' | 'spieler';
  /** Was der Anfragende darf: ansehen, buchen, alles (Spielleitung immer alles) */
  recht: Rechte;
  ich: string;
}

export type GruppeAktion =
  | { op: 'anlegen'; titel?: string }
  | { op: 'buchen'; art: 'einnahme' | 'ausgabe'; betrag: Partial<Muenzen>; text?: string }
  | { op: 'umrechnen'; von: Muenze; nach: Muenze; anzahl: number }
  | { op: 'zusammenfassen' }
  | { op: 'aufteilen'; figuren: string[]; art: 'gm' | 'alle'; text?: string }
  | { op: 'einzahlen' | 'auszahlen'; figur: string; betrag: Partial<Muenzen>; text?: string }
  | { op: 'hinzu'; eintrag: Partial<InventarEintrag> }
  | {
      op: 'beute';
      gegenstaende: ({ bib: BibVerweis; menge?: number } | { name: string; menge?: number; gewicht?: number | null; wert?: number | null })[];
      muenzen?: Partial<Muenzen>;
      text?: string;
    }
  | { op: 'aendern'; id: string; teil: Partial<Omit<InventarEintrag, 'id' | 'bib' | 'karte'>> }
  | { op: 'entfernen'; id: string }
  | { op: 'geben'; id: string; figur: string; menge?: number }
  | { op: 'zurueck'; figur: string; karte: string; menge?: number }
  | { op: 'einstellung'; rechte?: Rechte; mitglieder?: string[] };
