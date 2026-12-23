// Typen zu rechtliches.mjs (P29).
export type Seite = 'impressum' | 'datenschutz' | 'regeln';
export type MeldeGrund = 'rechte' | 'person' | 'verboten' | 'belaestigung' | 'jugend' | 'anderes';
export type MeldeStatus = 'neu' | 'pruefung' | 'erledigt';
export type MeldeEntscheidung = 'keine' | 'hinweis' | 'entfernt' | 'gesperrt' | 'weiteres';
/** Tatsächliche Einstellung der Sicherung; `dauer` in Tagen */
export type Aufbewahrung = { ziele: number; an: boolean; tage: number; wochen: number; monate: number; dauer: number; vorhanden: boolean };

export const SEITEN: Seite[];
export const SEITEN_NAMEN: Record<Seite, string>;
export const TEXT_MAX: number;
export const GLIEDERUNG: Record<Seite, string>;
export function platzhalter(text: string | null | undefined): string[];
export function seiteFehlt(text: string | null | undefined): string;
export function aufbewahrungText(a: Aufbewahrung | null | undefined): string;
export function dauerText(tage: number): string;
export const MELDE_GRUENDE: Record<MeldeGrund, string>;
export const MELDE_STATUS: Record<MeldeStatus, string>;
export const MELDE_ENTSCHEIDUNG: Record<MeldeEntscheidung, string>;
export const MELDUNG_MAX: { text: number; adresse: number; kontakt: number; notiz: number };
export const MELDUNG_FRISTEN: { kontaktNachAbschluss: number; kontaktHoechstens: number; nachAbschluss: number };
export const SPERRGRUND_MAX: number;
export const STELLUNGNAHME_MAX: number;
export const STELLUNGNAHMEN_MAX: number;
