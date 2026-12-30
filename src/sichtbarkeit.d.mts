// Typen zu sichtbarkeit.mjs (die Datei läuft unverändert in Vite und Node, darum JavaScript + Typdatei).
import type { Card, Dokument, Meta } from './types';
import type { GruppenMarker } from './gruppenmarker';

export interface Abschnitt {
  titel: string;
  text: string;
}

export function namensIndex<C extends Card>(cards: C[]): (name: string) => C | undefined;
export function zerlege(md: string): Abschnitt[];
export function zusammen(abschnitte: Abschnitt[]): string;

export function istVerborgen(meta: Meta | undefined): boolean;
export function eigenschaftWert(meta: Meta | undefined, name: string): string | string[] | undefined;
export function istSitzung(meta: Meta | undefined): boolean;
export function istGeplanteSitzung(meta: Meta | undefined): boolean;
export function fuerSpielerVerborgen(meta: Meta | undefined): boolean;
export function gmListe(meta: Meta | undefined): string[];
export function istGmAbschnitt(meta: Meta, titel: string): boolean;
export function oeffentlicheAbschnitte(card: Card): Abschnitt[];
export function geheimPruefer(cards: Card[]): (name: string) => boolean;
export function questFuerSpieler(meta: Meta, geheim?: (name: string) => boolean): Meta;
export function sichtbareKarten(cards: Card[]): Card[];

export function ohneNurDm<T>(daten: T): T;
export function zieleFuerSpieler<T>(daten: T, zielDa: (id: unknown) => boolean): T;
export function schwaerzen<T>(wert: T, geheim: (name: string) => boolean): T;
export type TpStufe = 'unverletzt' | 'angeschlagen' | 'schwer' | 'besiegt';
export function tpStufe(tp: number | undefined, max: number | undefined): TpStufe | undefined;
export function kampfFuerSpieler<T>(daten: T): T;
export function sichtbaresDokument(d: Dokument, geheim: (name: string) => boolean, karte?: (d: Dokument) => unknown, zielDa?: (id: unknown) => boolean, gruppe?: (d: Dokument) => GruppenMarker | undefined): Dokument;
export function gruppeFuerSpieler(gruppe: unknown, namen?: string[]): GruppenMarker | undefined;
export function sichtbareWelt(welt: { cards: Card[]; dokumente: Dokument[] }, karte: (d: Dokument) => unknown, gruppe?: (d: Dokument) => GruppenMarker | undefined): { cards: Card[]; dokumente: Dokument[] };
