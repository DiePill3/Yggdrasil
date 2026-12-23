// Rechtstexte, Meldungen und Weltsperren im Browser (P29): Adressen der offenen Seiten und Aufrufe des Servers.
// Alles davon gibt es nur mit Benutzerkonten.
import { useEffect, useState } from 'react';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { WELT_GESPERRT, call } from './api';
import { SEITEN } from './rechtliches.mjs';
import type { MeldeEntscheidung, MeldeGrund, MeldeStatus, Seite } from './rechtliches.mjs';

export type OffeneSeite = Seite | 'melden';
/** #/impressum, #/datenschutz, #/regeln, #/melden – ohne Anmeldung lesbar */
export function seiteAusAdresse(hash = location.hash): OffeneSeite | null {
  const s = /^#\/([a-z]+)$/.exec(hash)?.[1];
  return s === 'melden' || SEITEN.includes(s as Seite) ? (s as OffeneSeite) : null;
}
export const seiteHref = (s: OffeneSeite) => `#/${s}`;

export const markdownHtml = (md: string) => DOMPurify.sanitize(marked.parse(md, { async: false }) as string);

export type SeiteText = { seite: Seite; name: string; text: string | null; stand?: number; fassung?: number };
export type Fassungen = { regeln: number | null; datenschutz: number | null };
export type SeiteVerwaltung = {
  seite: Seite;
  text: string | null;
  stand: number | null;
  fassung: number | null;
  entwurf: string | null;
  gliederung: string;
  frueher: { fassung: number; stand: number; text: string }[];
};
export type RechtStand = { fehlt: string[]; seiten: SeiteVerwaltung[]; daten: { bereich: string; was: string; zweck: string; ort: string; dauer: string; beleg: string }[] };

/** Gemeldete Stelle aus der Oberfläche heraus (sonst gibt die meldende Person eine Adresse an) */
export type MeldeZiel = { welt: string; art?: 'karte' | 'dokument'; id?: string; titel: string };
export type GemeldeteStelle = {
  nummer: string;
  am: number;
  grund: MeldeGrund;
  text: string;
  ort: { welt?: string; art?: 'karte' | 'dokument'; id?: string; adresse?: string };
  von: { rolle: 'konto' | 'spieler' | 'besuch'; name?: string | null };
  bestaetigt?: boolean;
  kontakt?: string;
  kontaktBis?: number;
  status: MeldeStatus;
  notiz: string;
  entscheidung: MeldeEntscheidung | null;
  erledigt?: number;
  eingesehen: { am: number; wer: string }[];
  /** Name und Besitzer der Welt, wenn es sie gibt */
  welt: { name: string; besitzer: string | null } | null;
};
export type GemeldeterEintrag = { art: 'karte' | 'dokument'; titel: string; typ: string | null; text: string | null; angaben: { stelle: string; text: string }[]; bilder: { datei: string; art: string }[] };
export type MeldungAktion =
  | { aktion: 'oeffnen' | 'kontaktLoeschen' | 'loeschen'; nummer: string }
  | { aktion: 'bearbeiten'; nummer: string; status: MeldeStatus; entscheidung: MeldeEntscheidung | null; notiz: string };

export type Stellungnahme = { am: number; text: string };
export type SperreStand = { gesperrt: false; name: string } | { gesperrt: true; name: string; am: number; grund: string; stellungnahmen: Stellungnahme[]; frei: number };

const sperre = (welt: string) => `/api/welten/${encodeURIComponent(welt)}/sperre`;
export const rechtApi = {
  seite: (s: Seite) => call<SeiteText>('GET', `/api/rechtliches/${s}`),
  fassungen: () => call<{ fassungen: Fassungen }>('GET', '/api/rechtliches').then((r) => r.fassungen),
  melden: (m: { grund: string; text: string; kontakt?: string; adresse?: string; welt?: string; art?: string; id?: string }) => call<{ nummer: string }>('POST', '/api/meldungen', m),
  verwaltung: () => call<RechtStand>('GET', '/api/verwaltung/rechtliches'),
  speichern: (seite: Seite, text: string, veroeffentlichen: boolean) => call<RechtStand>('POST', '/api/verwaltung/rechtliches', { seite, text, veroeffentlichen }),
  meldungen: () => call<{ meldungen: GemeldeteStelle[] }>('GET', '/api/verwaltung/meldungen'),
  meldung: (a: MeldungAktion) => call<{ meldungen: GemeldeteStelle[]; eintrag?: GemeldeterEintrag }>('POST', '/api/verwaltung/meldungen', a),
  meldungBild: (nummer: string, datei: string) => `/api/verwaltung/meldungen/${encodeURIComponent(nummer)}/bilder/${encodeURIComponent(datei)}`,
  sperre: (welt: string) => call<SperreStand>('GET', sperre(welt)),
  stellungnahme: (welt: string, text: string) => call<SperreStand>('POST', sperre(welt), { text }),
};

/** true, sobald der Server eine Anfrage an diese Welt wegen einer Sperre ablehnt (auch mitten im Spiel) */
export function useGesperrt(welt: string) {
  const [gesperrt, setGesperrt] = useState('');
  useEffect(() => {
    const auf = (e: Event) => setGesperrt((e as CustomEvent<string>).detail);
    window.addEventListener(WELT_GESPERRT, auf);
    return () => window.removeEventListener(WELT_GESPERRT, auf);
  }, []);
  return !!welt && gesperrt === welt;
}
