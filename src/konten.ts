// Benutzerkonten im Browser (P23): Adressen der Links und Aufrufe von /api/konto, /api/verwaltung und …/leitung.
import { call } from './api';
import type { Zugang } from './api';
import type { Stellungnahme } from './recht';
import type { Aufbewahrung } from './rechtliches.mjs';

export type KontoLink = { art: 'registrieren' | 'zuruecksetzen'; schluessel: string } | { art: 'mitleitung'; welt: string; schluessel: string };

/** #/registrieren?e=…, #/zuruecksetzen?r=…, #/mitleitung/<Welt>?m=… */
export function kontoLinkAusAdresse(hash = location.hash): KontoLink | null {
  const m = /^#\/(registrieren|zuruecksetzen|mitleitung)(?:\/([^?]*))?(?:\?(.*))?$/.exec(hash);
  if (!m) return null;
  const frage = new URLSearchParams(m[3] ?? '');
  if (m[1] === 'registrieren') return { art: 'registrieren', schluessel: frage.get('e') ?? '' };
  if (m[1] === 'zuruecksetzen') return frage.get('r') ? { art: 'zuruecksetzen', schluessel: frage.get('r')! } : null;
  let welt = '';
  try {
    welt = decodeURIComponent(m[2] ?? '');
  } catch {
    /* kaputte Adresse */
  }
  return welt && frage.get('m') ? { art: 'mitleitung', welt, schluessel: frage.get('m')! } : null;
}

export function kontoLinkAdresse(l: KontoLink, basis = '') {
  const anfang = `${basis || location.origin}${location.pathname}#/`;
  if (l.art === 'mitleitung') return `${anfang}mitleitung/${encodeURIComponent(l.welt)}?m=${l.schluessel}`;
  return l.art === 'registrieren' ? `${anfang}registrieren?e=${l.schluessel}` : `${anfang}zuruecksetzen?r=${l.schluessel}`;
}

export type Person = { id: string; anzeige: string };
export type EigeneWelt = { id: string; name: string; mitleitung: Person[]; gesperrt?: true };
/** Grenzen eines Kontos (P27): Bytes bzw. Anzahl, null = unbegrenzt */
export type Grenzen = { speicher: number | null; welten: number | null; spieler: number | null; datei: number | null; dokument: number | null };
export type GeloeschteWelt = { id: string; name: string; am: number | null; bis: number | null; groesse: number; gesperrt?: true };
export type KontoStand = {
  id: string;
  name: string;
  anzeige: string;
  admin: boolean;
  erstellt: number;
  min: number;
  eigene: EigeneWelt[];
  verbrauch: { belegt: number; welten: number; korb: number };
  grenzen: Grenzen;
  geloeschte: GeloeschteWelt[];
  /** So viele Tage lässt sich eine gelöschte Welt zurückholen */
  frist: number;
  /** Wie lange Gelöschtes noch in Sicherungen liegt (P29) */
  aufbewahrung: Aufbewahrung;
  zustimmung: Zustimmung | null;
};
/** Bestätigte Fassungen und wann (P29) */
export type Zustimmung = { regeln: number; datenschutz: number; am: number };
export type Medium = { datei: string; art: 'bild' | 'musik'; groesse: number; zeit: number; ort: 'welt' | 'papierkorb' | 'versionen' | null };
export type WeltSpeicher = {
  gesamt: number;
  teile: { medien: number; musik: number; versionen: number; papierkorb: number; texte: number };
  medien: Medium[];
  /** Nur für den Besitzer: Verbrauch des ganzen Kontos */
  konto?: { belegt: number; grenze: number | null };
  aufbewahrung?: Aufbewahrung;
};
export type NeuerLink = { id: string; bis: number; schluessel: string };
export type Registrierung = 'aus' | 'einladung' | 'offen';

export type VerwaltungKonto = {
  id: string;
  name: string;
  anzeige: string;
  admin: boolean;
  gesperrt: boolean;
  wartet: boolean;
  ohnePasswort: boolean;
  erstellt: number;
  /** Tag der letzten Anmeldung oder null */
  zuletzt: number | null;
  welten: number;
  geloeschte: number;
  groesse: number;
  grenzen: Grenzen;
  /** Abweichungen vom Standard */
  ausnahmen: Partial<Grenzen>;
  zustimmung: (Zustimmung & { aktuell: boolean }) | null;
  /** Laut Löschliste gelöscht, blieb aber als letzter Admin (P29) */
  eigentlichGeloescht?: true;
};
export type VerwaltungWelt = {
  id: string;
  name: string;
  groesse: number;
  besitzer: string | null;
  mitleitung: number;
  /** Gesperrt und schon vom Besitzer gelöscht */
  geloescht?: true;
  sperre?: { am: number; grund: string; welt: string; mitKonto: boolean; stellungnahmen: Stellungnahme[] };
};
export type Vorgang = { zeit: number; art: string; wer?: string; wen?: string; welt?: string; text?: string };
export type Verwaltung = {
  registrierung: Registrierung;
  /** Was davon gerade gilt: ohne fertige Rechtstexte „aus“ (P29) */
  registrierungGilt: Registrierung;
  fehlt: string[];
  offeneMeldungen: number;
  standard: Grenzen;
  /** So viel bleibt auf dem Datenträger frei (Bytes) */
  reserve: number;
  protokollTage: number;
  platte: { frei: number; gesamt: number } | null;
  konten: VerwaltungKonto[];
  einladungen: { id: string; bis: number; erstellt: number; notiz: string }[];
  welten: VerwaltungWelt[];
};
export type VerwaltungAktion =
  | { aktion: 'registrierung'; art: Registrierung }
  | { aktion: 'einladen'; tage: number; notiz?: string }
  | { aktion: 'widerrufen' | 'entsperren' | 'freigeben' | 'zuruecksetzen' | 'loeschen'; id: string }
  | { aktion: 'sperren'; id: string; welten?: true; grund?: string }
  | { aktion: 'weltSperren'; welt: string; grund: string; meldung?: string }
  | { aktion: 'weltEntsperren'; welt: string }
  | { aktion: 'admin'; id: string; an: boolean }
  | { aktion: 'zuordnen'; welt: string; id: string }
  | { aktion: 'grenzen'; id: string; grenzen: Partial<Grenzen> }
  | { aktion: 'vorgaben'; grenzen?: Grenzen; reserve?: number; tage?: number };

export type Leitung = { recht: 'besitzer' | 'mitleitung' | 'alle'; besitzer: Person; mitleitung: Person[]; einladungen?: { id: string; bis: number }[] };
export type LeitungAktion = { aktion: 'einladen'; tage?: number } | { aktion: 'widerrufen' | 'entfernen' | 'uebergeben'; id: string };

const weltPfad = (welt: string) => `/api/welten/${encodeURIComponent(welt)}`;
const leitung = (welt: string) => `${weltPfad(welt)}/leitung`;

export const kontoApi = {
  stand: () => call<KontoStand>('GET', '/api/konto'),
  anzeige: (anzeige: string) => call<{ anzeige: string }>('POST', '/api/konto', { aktion: 'anzeige', anzeige }),
  passwort: (alt: string, passwort: string) => call<{ ok: true }>('POST', '/api/konto', { aktion: 'passwort', alt, passwort }),
  alleAbmelden: () => call<{ ok: true }>('POST', '/api/konto', { aktion: 'alleAbmelden' }),
  loeschen: (passwort: string, welten: Record<string, string>) => call<{ ok: true }>('POST', '/api/konto', { aktion: 'loeschen', passwort, welten }),
  zustimmen: (f: { regeln?: number; datenschutz?: number }) => call<unknown>('POST', '/api/konto', { aktion: 'zustimmen', ...f }),
  link: (art: 'registrieren' | 'zuruecksetzen', schluessel: string) => call<{ ok: boolean; name?: string; min: number; grund?: string }>('POST', '/api/konto/link', { art, schluessel }),
  registrieren: (e: { name: string; anzeige: string; passwort: string; einladung?: string; zustimmung: { regeln: number; datenschutz: number } }) => call<Zugang | { wartet: true }>('POST', '/api/konto/registrieren', e),
  zuruecksetzen: (schluessel: string, passwort: string) => call<Zugang | { gesperrt: true }>('POST', '/api/konto/zuruecksetzen', { schluessel, passwort }),
  einrichten: (e: { alt?: string; name: string; anzeige: string; passwort: string }) => call<Zugang & { welten: number; sicherung: string }>('POST', '/api/konto/einrichten', e),
  mitleitung: (welt: string, schluessel: string, annehmen: boolean) =>
    call<{ id: string; name: string; von: string; schon: boolean }>('POST', '/api/konto/mitleitung', { welt, schluessel, annehmen }),
  verwaltung: () => call<Verwaltung>('GET', '/api/verwaltung'),
  verwalten: (a: VerwaltungAktion) => call<{ stand: Verwaltung; einladung?: NeuerLink; link?: NeuerLink & { name: string } }>('POST', '/api/verwaltung', a),
  protokoll: (sicherheit: boolean, vor?: number) =>
    call<{ eintraege: Vorgang[]; mehr: boolean }>('GET', `/api/verwaltung/protokoll?bereich=${sicherheit ? 'sicherheit' : ''}${vor ? `&vor=${vor}` : ''}`),
  // Welt löschen, zurückholen und aufräumen (P27)
  weltLoeschen: (welt: string, name: string) => call<{ id: string; bis: number | null }>('DELETE', weltPfad(welt), { name }),
  geloeschteWelt: (aktion: 'zurueckholen' | 'endgueltig', id: string) => call<{ id: string; name: string }>('POST', '/api/konto/welten', { aktion, id }),
  weltDatenUrl: (welt: string) => `${weltPfad(welt)}/daten`,
  speicher: (welt: string) => call<WeltSpeicher>('GET', `${weltPfad(welt)}/speicher`),
  mediumLoeschen: (welt: string, m: Medium) => call<unknown>('DELETE', `${weltPfad(welt)}/${m.art === 'musik' ? 'audio' : 'bilder'}?datei=${encodeURIComponent(m.datei)}`),
  papierkorbLeeren: (welt: string) => call<{ ok: true }>('DELETE', `${weltPfad(welt)}/papierkorb`),
  verlaufLeeren: (welt: string) => call<{ ok: true }>('DELETE', `${weltPfad(welt)}/versionen`),
  leitung: (welt: string) => call<Leitung>('GET', leitung(welt)),
  leitungAendern: <T = { ok: true }>(welt: string, a: LeitungAktion) => call<T>('POST', leitung(welt), a),
  verlassen: (welt: string) => call<{ ok: true }>('DELETE', leitung(welt)),
};

export const datum = (ms: number) => new Date(ms).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
export const datumZeit = (ms: number) => new Date(ms).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
export const groesse = (b: number) => (b < 1024 * 1024 ? `${Math.ceil(b / 1024)} kB` : b < 1024 ** 3 ? `${(b / 1024 / 1024).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB` : `${(b / 1024 ** 3).toLocaleString('de-DE', { maximumFractionDigits: 2 })} GB`);
