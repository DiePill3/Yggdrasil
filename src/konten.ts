// Benutzerkonten im Browser (P23): Adressen der Links und Aufrufe von /api/konto, /api/verwaltung und …/leitung.
import { call } from './api';
import type { Zugang } from './api';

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
export type EigeneWelt = { id: string; name: string; mitleitung: Person[] };
export type KontoStand = { id: string; name: string; anzeige: string; admin: boolean; erstellt: number; min: number; eigene: EigeneWelt[] };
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
  welten: number;
  groesse: number;
};
export type Verwaltung = {
  registrierung: Registrierung;
  konten: VerwaltungKonto[];
  einladungen: { id: string; bis: number; erstellt: number; notiz: string }[];
  welten: { id: string; name: string; groesse: number; besitzer: string | null; mitleitung: number }[];
};
export type VerwaltungAktion =
  | { aktion: 'registrierung'; art: Registrierung }
  | { aktion: 'einladen'; tage: number; notiz?: string }
  | { aktion: 'widerrufen' | 'sperren' | 'entsperren' | 'freigeben' | 'zuruecksetzen' | 'loeschen'; id: string }
  | { aktion: 'admin'; id: string; an: boolean }
  | { aktion: 'zuordnen'; welt: string; id: string };

export type Leitung = { recht: 'besitzer' | 'mitleitung' | 'alle'; besitzer: Person; mitleitung: Person[]; einladungen?: { id: string; bis: number }[] };
export type LeitungAktion = { aktion: 'einladen'; tage?: number } | { aktion: 'widerrufen' | 'entfernen' | 'uebergeben'; id: string };

const leitung = (welt: string) => `/api/welten/${encodeURIComponent(welt)}/leitung`;

export const kontoApi = {
  stand: () => call<KontoStand>('GET', '/api/konto'),
  anzeige: (anzeige: string) => call<{ anzeige: string }>('POST', '/api/konto', { aktion: 'anzeige', anzeige }),
  passwort: (alt: string, passwort: string) => call<{ ok: true }>('POST', '/api/konto', { aktion: 'passwort', alt, passwort }),
  alleAbmelden: () => call<{ ok: true }>('POST', '/api/konto', { aktion: 'alleAbmelden' }),
  loeschen: (passwort: string, welten: Record<string, string>) => call<{ ok: true }>('POST', '/api/konto', { aktion: 'loeschen', passwort, welten }),
  link: (art: 'registrieren' | 'zuruecksetzen', schluessel: string) => call<{ ok: boolean; name?: string; min: number }>('POST', '/api/konto/link', { art, schluessel }),
  registrieren: (e: { name: string; anzeige: string; passwort: string; einladung?: string }) => call<Zugang | { wartet: true }>('POST', '/api/konto/registrieren', e),
  zuruecksetzen: (schluessel: string, passwort: string) => call<Zugang | { gesperrt: true }>('POST', '/api/konto/zuruecksetzen', { schluessel, passwort }),
  einrichten: (e: { alt?: string; name: string; anzeige: string; passwort: string }) => call<Zugang & { welten: number; sicherung: string }>('POST', '/api/konto/einrichten', e),
  mitleitung: (welt: string, schluessel: string, annehmen: boolean) =>
    call<{ id: string; name: string; von: string; schon: boolean }>('POST', '/api/konto/mitleitung', { welt, schluessel, annehmen }),
  verwaltung: () => call<Verwaltung>('GET', '/api/verwaltung'),
  verwalten: (a: VerwaltungAktion) => call<{ stand: Verwaltung; einladung?: NeuerLink; link?: NeuerLink & { name: string } }>('POST', '/api/verwaltung', a),
  leitung: (welt: string) => call<Leitung>('GET', leitung(welt)),
  leitungAendern: <T = { ok: true }>(welt: string, a: LeitungAktion) => call<T>('POST', leitung(welt), a),
  verlassen: (welt: string) => call<{ ok: true }>('DELETE', leitung(welt)),
};

export const datum = (ms: number) => new Date(ms).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
export const datumZeit = (ms: number) => new Date(ms).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
export const groesse = (b: number) => (b < 1024 * 1024 ? `${Math.ceil(b / 1024)} kB` : b < 1024 ** 3 ? `${(b / 1024 / 1024).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB` : `${(b / 1024 ** 3).toLocaleString('de-DE', { maximumFractionDigits: 2 })} GB`);
