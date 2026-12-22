// Typen zu quests.mjs (läuft unverändert in Vite und Node).
import type { Card, Meta } from './types';

export type QuestStatus = 'Gerücht' | 'Angenommen' | 'Erledigt' | 'Gescheitert';
export type Prioritaet = 'Hoch' | 'Normal' | 'Niedrig';
export const QUEST_STATUS: QuestStatus[];
export const PRIORITAETEN: Prioritaet[];
export const QUEST_FELDER: {
  auftraggeber: string;
  ort: string;
  belohnung: string;
  status: string;
  prioritaet: string;
  angenommen: string;
  erledigt: string;
};
export const MAX_NOTIZ: number;

export interface QuestZiel {
  id: string;
  text: string;
  erledigt: boolean;
  frei: boolean;
}
export interface QuestSpur {
  id: string;
  text: string;
  karten: string[];
  frei: boolean;
}

export function istQuest(meta: Meta | undefined): boolean;
export function questStatus(meta: Meta): QuestStatus;
export function questPrioritaet(meta: Meta): Prioritaet;
export function prioritaetRang(meta: Meta): number;
export function questVerweise(meta: Meta, name: string): string[];
export function questText(meta: Meta, name: string): string;
export function neueId(vor: string): string;
export function questZiele(meta: Meta): QuestZiel[];
export function questSpuren(meta: Meta): QuestSpur[];
export function fortschritt(meta: Meta): { erledigt: number; alle: number };
export function statusSetzen(meta: Meta, status: string, sitzung?: string): Meta;

export type QuestAenderung =
  | { art: 'status'; status: QuestStatus; sitzung?: string }
  | { art: 'prioritaet'; wert: Prioritaet }
  | { art: 'ziel'; id?: string; text?: string; erledigt?: boolean; frei?: boolean; loeschen?: boolean; nach?: number }
  | { art: 'spur'; id?: string; text?: string; karten?: string[]; frei?: boolean; loeschen?: boolean; nach?: number }
  | { art: 'alleFrei'; frei: boolean }
  | { art: 'freigeben'; frei: boolean };
export function questAendern(meta: Meta, a: QuestAenderung): Meta;

export interface NotizEintrag {
  notiz?: string;
  stern?: boolean;
  t: number;
}
export interface NotizenStand {
  notizen: Record<string, Record<string, NotizEintrag>>;
}
export function notizenStand(roh: unknown): NotizenStand;
export function notizSetzen(
  stand: unknown,
  spielerId: string,
  eingabe: { quest: string; notiz?: string; stern?: boolean },
  sichtbar: (quest: string) => boolean,
): NotizenStand;
export function notizenUmziehen(stand: NotizenStand, alt: string, neu: string): NotizenStand;

export type Sortierung = 'prioritaet' | 'titel' | 'fortschritt' | 'stern';
export const SORTIERUNGEN: Record<Sortierung, string>;
export interface BrettFilter {
  ort?: string;
  auftraggeber?: string;
  sitzung?: string;
  suche?: string;
}
export function questsFuerBrett<C extends Card>(cards: C[], filter?: BrettFilter, sortierung?: Sortierung, sterne?: Set<string>): Record<QuestStatus, C[]>;
export function filterWerte(cards: Card[]): { ort: string[]; auftraggeber: string[]; sitzung: string[] };
export interface QuestboardDaten {
  filter: { ort: string; auftraggeber: string; sitzung: string };
  sortierung: Sortierung;
  spalten: QuestStatus[];
}
export function questboardDaten(roh: unknown): QuestboardDaten;
