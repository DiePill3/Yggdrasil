import type { Card, Dokument, Spieler, Welt } from './types';
import type { Vorlage } from './vorlagen';
import type { EigenerTyp } from './eigeneTypen';

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw fehlerAus(res, data);
  return data as T;
}

/** Event, wenn der Server eine Anfrage mangels Anmeldung ablehnt (main.tsx zeigt dann die Anmeldung). */
export const ABGEMELDET = 'weltenbuch:abgemeldet';

function fehlerAus(res: Response, data: { fehler?: string }) {
  if (res.status === 401 && !res.url.endsWith('/api/zugang')) window.dispatchEvent(new Event(ABGEMELDET));
  return new Error(data.fehler || `Fehler ${res.status}`);
}

export type Zugang = {
  schutz: boolean;
  angemeldet: boolean;
  rolle: 'dm' | 'spieler' | null;
  /** Nur bei Spielern: ihre Welt, ihr Name und ihr Charakter (Karten- oder Dok-ID) */
  welt?: string;
  name?: string;
  charakter?: string;
};

const w = (welt: string) => `/api/welten/${encodeURIComponent(welt)}`;

export const api = {
  zugang: () => call<Zugang>('GET', '/api/zugang'),
  anmelden: (passwort: string) => call<Zugang>('POST', '/api/zugang', { passwort }),
  abmelden: () => call<Zugang>('DELETE', '/api/zugang'),
  /** Anmeldung über den Einladungslink #/spiel/<Welt>?s=<schluessel> */
  spielerAnmelden: (welt: string, schluessel: string) => call<Zugang>('POST', '/api/zugang', { welt, schluessel }),
  welten: () => call<string[]>('GET', '/api/welten'),
  weltAnlegen: (name: string) => call<{ name: string }>('POST', '/api/welten', { name }),
  welt: (welt: string) => call<Welt>('GET', w(welt)),
  ordnerAnlegen: (welt: string, pfad: string) => call<{ pfad: string }>('POST', `${w(welt)}/ordner`, { pfad }),
  speichern: (welt: string, card: Partial<Card>) => call<Card>('PUT', `${w(welt)}/cards`, { card }),
  loeschen: (welt: string, id: string) =>
    call<{ ok: true; papierkorb: string }>('DELETE', `${w(welt)}/cards?id=${encodeURIComponent(id)}`),
  dokumentSpeichern: (welt: string, dokument: Partial<Dokument>) =>
    call<Dokument>('PUT', `${w(welt)}/dokumente`, { dokument }),
  dokumentLoeschen: (welt: string, id: string) =>
    call<{ ok: true; papierkorb: string }>('DELETE', `${w(welt)}/dokumente?id=${encodeURIComponent(id)}`),
  bildHochladen: (welt: string, name: string, daten: string) =>
    call<{ datei: string }>('POST', `${w(welt)}/bilder`, { name, daten }),
  /** Video oder Ton als Rohdaten hochladen (der Server erkennt die Art an der Endung, höchstens 200 MB) */
  mediumHochladen: async (welt: string, datei: File) => {
    const res = await fetch(`${w(welt)}/bilder?name=${encodeURIComponent(datei.name)}`, {
      method: 'POST',
      headers: { 'Content-Type': datei.type || 'application/octet-stream' },
      body: datei,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw fehlerAus(res, data);
    return data as { datei: string };
  },
  bildUrl: (welt: string, datei: string) => `${w(welt)}/bilder/${encodeURIComponent(datei)}`,
  vorlagen: (welt: string) => call<Vorlage[]>('GET', `${w(welt)}/vorlagen`),
  vorlageSpeichern: (welt: string, vorlage: Omit<Vorlage, 'id'> & { id?: string }) =>
    call<Vorlage>('PUT', `${w(welt)}/vorlagen`, { vorlage }),
  vorlageLoeschen: (welt: string, id: string) =>
    call<{ ok: true }>('DELETE', `${w(welt)}/vorlagen?id=${encodeURIComponent(id)}`),
  typen: (welt: string) => call<EigenerTyp[]>('GET', `${w(welt)}/typen`),
  typenSpeichern: (welt: string, typen: EigenerTyp[]) => call<EigenerTyp[]>('PUT', `${w(welt)}/typen`, { typen }),
  wikiExport: (welt: string, dateien: Record<string, string>, bilder: string[]) =>
    call<{ ordner: string }>('POST', `${w(welt)}/export`, { dateien, bilder }),
  // Spieler (nur Spielleitung)
  spieler: (welt: string) => call<Spieler[]>('GET', `${w(welt)}/spieler`),
  spielerSpeichern: (welt: string, spieler: Partial<Spieler> & { name: string; neuerSchluessel?: boolean }) =>
    call<Spieler>('PUT', `${w(welt)}/spieler`, { spieler }),
  spielerLoeschen: (welt: string, id: string) => call<{ ok: true }>('DELETE', `${w(welt)}/spieler?id=${encodeURIComponent(id)}`),
  // Spieltisch: gezeigte Karte (DM schreibt, Spieler lesen – für Spieler gefiltert wie die Welt)
  tisch: (welt: string) => call<Tisch>('GET', `${w(welt)}/tisch`),
  tischZeigen: (welt: string, gezeigt: string | null) => call<Tisch>('PUT', `${w(welt)}/tisch`, { gezeigt }),
  // Arbeitsfläche: Ordner und Papierkorb
  ordnerUmbenennen: (welt: string, von: string, nach: string) =>
    call<{ pfad: string }>('PATCH', `${w(welt)}/ordner`, { von, nach }),
  ordnerLoeschen: (welt: string, pfad: string) =>
    call<{ ok: true; papierkorb: string }>('DELETE', `${w(welt)}/ordner?pfad=${encodeURIComponent(pfad)}`),
  papierkorb: (welt: string) => call<PapierkorbEintrag[]>('GET', `${w(welt)}/papierkorb`),
  wiederherstellen: (welt: string, name: string) =>
    call<{ art: PapierkorbEintrag['art']; id: string }>('POST', `${w(welt)}/papierkorb`, { name }),
  endgueltigLoeschen: (welt: string, name?: string) =>
    call<{ ok: true }>('DELETE', `${w(welt)}/papierkorb${name ? '?name=' + encodeURIComponent(name) : ''}`),
};

export interface Tisch {
  /** ID des gezeigten Werkzeug-Dokuments oder null */
  gezeigt: string | null;
  seit?: number;
  /** Das gezeigte Dokument (nur bei GET) */
  dokument?: Dokument | null;
}

export interface PapierkorbEintrag {
  name: string;
  art: 'karte' | 'dokument' | 'ordner';
  /** ursprünglicher Pfad ohne Endung */
  pfad: string;
  titel: string;
  /** Werkzeugart, nur bei Dokumenten */
  dokArt?: string;
  geloescht: string | null;
  anzahl?: number;
}

/** Liest eine Datei als data:-URL (für Bild-Uploads). */
export function alsDataUrl(datei: File): Promise<string> {
  return new Promise((ok, fehler) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => fehler(r.error);
    r.readAsDataURL(datei);
  });
}
