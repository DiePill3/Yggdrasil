// Automatische Sicherung im Browser (P26): Aufrufe von /api/sicherung (Betreiber) und /api/konto/sicherungen (eigene Welten).
import { call } from './api';

export type Auftrag = {
  id: string;
  /** 'anderer' = jemand anders ist gerade dran, Einzelheiten gehen uns nichts an */
  art: string;
  welt?: string;
  name?: string;
  weise?: 'neu' | 'ersetzen';
  ziel?: string;
  beginn: number;
  ende?: number;
  phase: string;
  erledigt: number;
  gesamt: number;
  fehler?: string;
  hinweis?: string;
  ergebnis?: { id: string; name: string };
};
export type WeltStand = { id: string; zeit: number; anlass: string; name: string; groesse: number; dateien: number; neu: boolean; ersetzen: boolean; besitzer?: string | null };
/** Eine Welt in den Sicherungen; `da` = es gibt sie heute noch (und sie gehört mir) */
export type WeltSicherung = { id: string; name: string; da: boolean; staende: WeltStand[] };
export type Einstellungen = { an: boolean; uhrzeit: string; tage: number; wochen: number; monate: number };
export type Ziel = {
  nr: number;
  name: string;
  ordner: string;
  art: 'ok' | 'neu' | 'fehlt' | 'fremd' | 'haengt' | 'falsch' | 'fehler';
  problem: string | null;
  frei: number | null;
  erfolg: number | null;
  versuch: number | null;
  fehler: string | null;
  einrichten: boolean;
  gleichesLaufwerk: boolean;
};
export type Stand = {
  id: string;
  ziel: number;
  zeit: number;
  kaputt?: true;
  anlass?: string;
  welten?: number;
  welt?: string;
  dateien?: number;
  groesse?: number;
  neu?: number;
  schaden?: string | null;
};
export type SicherungStand = { konten: boolean; einstellungen: Einstellungen; ziele: Ziel[]; warnungen: string[]; auftrag: Auftrag | null; staende: Stand[]; welten: WeltSicherung[] };
export type Wiederherstellen = { stand: string; welt: string; weise: 'neu' | 'ersetzen'; bestaetigung?: string };

type MitAuftrag = { auftrag: Auftrag | null };

export const sicherungApi = {
  stand: () => call<SicherungStand>('GET', '/api/sicherung'),
  warnungen: () => call<{ warnungen: string[] }>('GET', '/api/sicherung?nur=warnungen').then((r) => r.warnungen),
  einstellen: (e: Einstellungen) => call<SicherungStand>('POST', '/api/sicherung', { aktion: 'einstellen', ...e }),
  einrichten: (ziel: number) => call<SicherungStand>('POST', '/api/sicherung', { aktion: 'einrichten', ziel }),
  starten: (aktion: 'jetzt' | 'pruefen') => call<MitAuftrag>('POST', '/api/sicherung', { aktion }),
  eigene: () => call<MitAuftrag & { welten: WeltSicherung[] }>('GET', '/api/konto/sicherungen'),
};

/** Wer holt zurück? Betreiber über die Verwaltung, sonst jedes Konto seine eigenen Welten */
export type Weg = 'betreiber' | 'eigene';
export const auftragLesen = (weg: Weg) => call<MitAuftrag>('GET', `${weg === 'betreiber' ? '/api/sicherung' : '/api/konto/sicherungen'}?nur=auftrag`).then((r) => r.auftrag);
export const wiederherstellen = (weg: Weg, e: Wiederherstellen) =>
  call<MitAuftrag>('POST', weg === 'betreiber' ? '/api/sicherung' : '/api/konto/sicherungen', weg === 'betreiber' ? { aktion: 'wiederherstellen', ...e } : e);

export const ANLASS: Record<string, string> = { zeitplan: 'nach Zeitplan', hand: 'von Hand', befehl: 'per Befehl', 'vor-ersetzen': 'vor einem Ersetzen' };
