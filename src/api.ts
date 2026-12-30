import type { Card, Dokument, Spieler, Welt } from './types';
import type { Marken, MarkenAenderung } from './marken.mjs';
import type { Flaeche } from './flaechen.mjs';
import type { TabellenErgebnis } from './zufall.mjs';
import type { Wurfkarte, ZielKandidat, Modus } from './wurfkarte.mjs';
import type { Vorlage } from './vorlagen';
import type { EigenerTyp } from './eigeneTypen';
import { TAB_ID } from './live';
import { weltNamenMerken } from './ich';
import type { VerlaufArt, VersionInfo } from './versionen';
import type { GruppeAktion, GruppeStand } from './gruppe.mjs';
import type { NotizEintrag, QuestAenderung } from './quests.mjs';
import type { GruppenMarker } from './gruppenmarker';
import type { Aenderung, AenderungErgebnis } from './massenaenderung.mjs';

/** Abgelehnte Anfrage mit dem Statuscode des Servers */
export class ApiFehler extends Error {
  constructor(
    text: string,
    readonly status: number,
  ) {
    super(text);
  }
}

/** `geduld: false`: bei „zu viele Anfragen“ (429) nicht warten und wiederholen, z. B. für Live-Messungen */
export function call<T>(method: string, url: string, body?: unknown, { geduld = true } = {}): Promise<T> {
  return mitAnmeldung<T>(() =>
    fetch(url, {
      method,
      // X-Tab: der Live-Abgleich (P1) schickt eigene Änderungen nicht an diesen Tab zurück
      headers: body ? { 'Content-Type': 'application/json', 'X-Tab': TAB_ID } : { 'X-Tab': TAB_ID },
      body: body ? JSON.stringify(body) : undefined,
    }),
    geduld,
  );
}

/** Event, wenn der Server eine Anfrage mangels Anmeldung ablehnt (main.tsx zeigt dann die Anmeldung). */
export const ABGEMELDET = 'yggdrasil:abgemeldet';

/** Event mit der Kennung einer Welt, die der Betreiber gesperrt hat (P29); hört: useGesperrt in recht.ts */
export const WELT_GESPERRT = 'yggdrasil:gesperrt';
function gesperrtMelden(url: string) {
  const welt = /^\/api\/welten\/([^/]+)/.exec(new URL(url).pathname)?.[1];
  if (welt) window.dispatchEvent(new CustomEvent(WELT_GESPERRT, { detail: decodeURIComponent(welt) }));
}

/** Offen, solange die Anmeldeseite wartet; `wiederAngemeldet` erfüllt es. */
let anmeldungAbwarten: Promise<void> | null = null;
let anmeldungFertig: (() => void) | null = null;

/**
 * Nach erneuter Anmeldung aufrufen (main.tsx): Alle Anfragen, die der Server mit 401 abgelehnt hat,
 * gehen jetzt noch einmal raus – offene Listen laden weiter, Speichervorgänge gehen nicht verloren.
 */
export function wiederAngemeldet() {
  const fertig = anmeldungFertig;
  anmeldungAbwarten = anmeldungFertig = null;
  fertig?.();
}

/** Kurze Pausen, um die der Server mit 429 bittet (P27), wartet der Browser von selbst ab */
const WARTEN_MAX_S = 15;
const WARTEN_MAL = 3;

/**
 * Schickt eine Anfrage. Lehnt der Server sie mangels Anmeldung ab (401), erscheint die Anmeldeseite
 * und die Anfrage wartet, bis sich jemand angemeldet hat – dann wird sie erneut geschickt.
 * `/api/zugang` selbst wird nie wiederholt, damit ein falsches Passwort als Fehler ankommt.
 */
async function mitAnmeldung<T>(senden: () => Promise<Response>, geduld = true): Promise<T> {
  for (let gewartet = 0; ; ) {
    const res = await senden();
    const data = await res.json().catch(() => ({}));
    if (res.ok) return data as T;
    const anmelden = new URL(res.url).pathname === '/api/zugang';
    const pause = Number(res.headers.get('Retry-After'));
    if (res.status === 429 && geduld && !anmelden && pause > 0 && pause <= WARTEN_MAX_S && gewartet++ < WARTEN_MAL) {
      await new Promise((r) => setTimeout(r, pause * 1000 + Math.random() * 500));
      continue;
    }
    if (res.status === 423) gesperrtMelden(res.url);
    if (res.status !== 401 || anmelden) throw new ApiFehler((data as { fehler?: string }).fehler || `Fehler ${res.status}`, res.status);
    if (!anmeldungAbwarten) {
      anmeldungAbwarten = new Promise<void>((ok) => (anmeldungFertig = ok));
      window.dispatchEvent(new Event(ABGEMELDET));
    }
    await anmeldungAbwarten;
  }
}

export type Zugang = {
  schutz: boolean;
  /** Server mit Benutzerkonten (P23) */
  konten?: boolean;
  registrierung?: 'aus' | 'einladung' | 'offen';
  /** Nur mit Benutzerkonto angemeldet */
  konto?: {
    id: string;
    name: string;
    anzeige: string;
    admin: boolean;
    /** Neue Fassungen, denen noch zugestimmt werden soll (P29) */
    zustimmen?: { regeln?: number; datenschutz?: number };
  };
  angemeldet: boolean;
  rolle: 'dm' | 'spieler' | null;
  /** Nur bei Spielern: ihre Welt, ihr Name und ihr Charakter (Karten- oder Dok-ID) */
  welt?: string;
  /** Nur bei Spielern: ihre ID (Zuordnung von Figuren auf der Gefechtskarte, N10) */
  id?: string;
  name?: string;
  charakter?: string;
};

/** Eintrag der Weltliste: `id` = Kennung (Ordner, Adresse), `besitzer` = Anzeigename bei geteilten Welten */
export type WeltInfo = { id: string; name: string; recht: 'besitzer' | 'mitleitung' | 'alle' | 'spieler'; besitzer?: string; gesperrt?: true };

const w = (welt: string) => `/api/welten/${encodeURIComponent(welt)}`;

export const api = {
  zugang: () => call<Zugang>('GET', '/api/zugang'),
  anmelden: (passwort: string, name?: string) => call<Zugang>('POST', '/api/zugang', { passwort, name }),
  abmelden: () => call<Zugang>('DELETE', '/api/zugang'),
  /** Anmeldung über den Einladungslink #/spiel/<Welt>?s=<schluessel> */
  spielerAnmelden: (welt: string, schluessel: string) => call<Zugang>('POST', '/api/zugang', { welt, schluessel }),
  welten: () => call<WeltInfo[]>('GET', '/api/welten').then((l) => (weltNamenMerken(l), l)),
  weltAnlegen: (name: string) => call<{ id: string; name: string }>('POST', '/api/welten', { name }),
  weltUmbenennen: (welt: string, name: string) => call<{ id: string; name: string }>('PATCH', w(welt), { name }),
  welt: (welt: string) => call<Welt>('GET', w(welt)).then((d) => (d.name && weltNamenMerken([{ id: welt, name: d.name }]), d)),
  ordnerAnlegen: (welt: string, pfad: string) => call<{ pfad: string }>('POST', `${w(welt)}/ordner`, { pfad }),
  speichern: (welt: string, card: Partial<Card>) => call<Card>('PUT', `${w(welt)}/cards`, { card }),
  /** Neue Karte anlegen; 409, wenn es den Namen inzwischen gibt (P30) */
  karteAnlegen: (welt: string, card: Partial<Card>) => call<Card>('PUT', `${w(welt)}/cards`, { card, nurNeu: true }),
  /** Mehrere Karten gemeinsam ändern (P30), höchstens 100 je Aufruf */
  kartenAendern: (welt: string, aenderung: Aenderung, karten: { id: string; stand: string }[]) =>
    call<{ ergebnisse: AenderungErgebnis[] }>('POST', `${w(welt)}/cards`, { aenderung, karten }),
  loeschen: (welt: string, id: string) =>
    call<{ ok: true; papierkorb: string }>('DELETE', `${w(welt)}/cards?id=${encodeURIComponent(id)}`),
  dokumentSpeichern: (welt: string, dokument: Partial<Dokument>) =>
    call<Dokument>('PUT', `${w(welt)}/dokumente`, { dokument }),
  dokumentLoeschen: (welt: string, id: string) =>
    call<{ ok: true; papierkorb: string }>('DELETE', `${w(welt)}/dokumente?id=${encodeURIComponent(id)}`),
  bildHochladen: (welt: string, name: string, daten: string) =>
    call<{ datei: string }>('POST', `${w(welt)}/bilder`, { name, daten }),
  /** Video oder Ton als Rohdaten hochladen (der Server erkennt die Art an der Endung, höchstens 200 MB) */
  mediumHochladen: (welt: string, datei: File) =>
    mitAnmeldung<{ datei: string }>(() =>
      fetch(`${w(welt)}/bilder?name=${encodeURIComponent(datei.name)}`, {
        method: 'POST',
        headers: { 'Content-Type': datei.type || 'application/octet-stream' },
        body: datei,
      }),
    ),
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
  /** Letzter Export als ZIP (mit Benutzerkonten: der Ordner auf dem Server ist nicht erreichbar) */
  wikiZipUrl: (welt: string) => `${w(welt)}/export`,
  // Versionsverlauf (P11, nur Spielleitung): Liste, Rohtext einer Fassung bzw. der jetzigen Datei, Wiederherstellen
  versionen: (welt: string, art: VerlaufArt, id: string) =>
    call<VersionInfo[]>('GET', `${w(welt)}/versionen?art=${art}&id=${encodeURIComponent(id)}`),
  version: (welt: string, art: VerlaufArt, id: string, version: string | null) =>
    call<{ roh: string }>(
      'GET',
      `${w(welt)}/versionen?art=${art}&id=${encodeURIComponent(id)}&${version ? 'version=' + encodeURIComponent(version) : 'aktuell=1'}`,
    ),
  versionWiederherstellen: (welt: string, art: VerlaufArt, id: string, version: string) =>
    call<Card | Dokument>('POST', `${w(welt)}/versionen`, { art, id, version }),
  // Spieler (nur Spielleitung)
  spieler: (welt: string) => call<Spieler[]>('GET', `${w(welt)}/spieler`),
  spielerSpeichern: (welt: string, spieler: Partial<Spieler> & { name: string; neuerSchluessel?: boolean; linkTage?: number | null }) =>
    call<Spieler>('PUT', `${w(welt)}/spieler`, { spieler }),
  spielerLoeschen: (welt: string, id: string) => call<{ ok: true }>('DELETE', `${w(welt)}/spieler?id=${encodeURIComponent(id)}`),
  // Spieltisch: gezeigte Karte (DM schreibt, Spieler lesen – für Spieler gefiltert wie die Welt)
  tisch: (welt: string) => call<Tisch>('GET', `${w(welt)}/tisch`),
  tischZeigen: (welt: string, gezeigt: string | null) => call<Tisch>('PUT', `${w(welt)}/tisch`, { gezeigt }),
  /** Nur Spieler: der eigene 5e-Charakterbogen (gespeichert wird mit dokumentSpeichern, der Server prüft die Zuordnung) */
  meinBogen: (welt: string) => call<{ bogen: Dokument | null }>('GET', `${w(welt)}/bogen`),
  /** Nur Spieler (N10): eigene Figur auf der gezeigten Gefechtskarte ziehen oder über eine Treppe schicken (P12) */
  figurZiehen: (welt: string, zug: { dok: string; figur: { id: string; x: number; y: number } | { id: string; treppe: string } }) =>
    call<{ ok: true }>('PUT', `${w(welt)}/figur`, zug),
  /** Nur Spieler (P2): TP der eigenen Figur setzen oder ihre Initiative würfeln (würfelt der Server, P24) */
  kampfAktion: (welt: string, aktion: { dok: string; id: string } & ({ tp: number } | { iniWuerfeln: true })) =>
    call<{ ok: true; wurf?: ProtokollWurf }>('PUT', `${w(welt)}/kampf`, aktion).then((r) => (r.wurf && eigenerWurf(r.wurf), r)),
  // Figuren-Schnellmenü (P3): Spieler ändern Zustände, Erschöpfung, Höhe, Haltung ihrer eigenen Figur (null = entfernen)
  markenAktion: (welt: string, aktion: { dok: string; id: string } & MarkenAenderung) =>
    call<{ ok: true; marke: Marken }>('PUT', `${w(welt)}/marken`, aktion),
  // Zauberflächen (P4): Spieler setzen/ändern eigene Flächen oder entfernen sie (Server prüft)
  flaecheAktion: (welt: string, aktion: { dok: string; flaeche: Flaeche } | { dok: string; loeschen: string }) =>
    call<{ ok: true }>('PUT', `${w(welt)}/flaechen`, aktion),
  // Mauern (P22): Spieler öffnet/schließt eine Tür neben der eigenen Figur
  tuerAktion: (welt: string, aktion: { dok: string; id: string; zustand: 'offen' | 'zu' }) => call<{ ok: true }>('PUT', `${w(welt)}/tuer`, aktion),
  // Lineal (P4): laufende Messung live zeigen (punkte = null: beendet); Spielleitung und Spieler
  /** Spielleitung hat eine Karte geöffnet (P35): Der Server ergänzt fehlende Spielerfiguren; `namen` für den Gruppenmarker */
  karteOeffnen: (welt: string, dok: string) => call<{ dokument: Dokument; geaendert: boolean; namen: string[] }>('POST', `${w(welt)}/karte`, { dok }),
  /** Gruppenmarker (P35) setzen, verschieben, einstellen; Spieler nur x/y */
  markerAendern: (welt: string, m: { dok: string } & Partial<Pick<GruppenMarker, 'x' | 'y' | 'name' | 'aus' | 'nurDm' | 'frei'>>) =>
    call<{ gruppe?: GruppenMarker }>('PUT', `${w(welt)}/marker`, m),
  messung: (welt: string, m: { dok: string; punkte: [number, number][] | null; figur?: string }) => call<{ ok: true }>('PUT', `${w(welt)}/messung`, m),
  // Zeigen und Herholen (P5): Ping an einer Stelle bzw. (nur Spielleitung) alle Spieleransichten herholen; nur live
  zeigen: (welt: string, z: { art: 'ping' | 'herholen'; dok: string; x: number; y: number; k?: number }) =>
    call<{ ok: true; wer: string; farbe: string; erreicht: number }>('POST', `${w(welt)}/zeigen`, z),
  // Bibliothek (P13): Standard-Gegenstand als Karte anlegen; gleicher Gegenstand beim selben Besitzer erhöht die Anzahl.
  // Spieler: immer für die eigene Figur. Spielleitung: `spieler` (ID) oder `besitzer` (Kartenname), ohne = freie Karte.
  bibEinstellung: (welt: string) => call<BibEinstellung>('GET', `${w(welt)}/bibliothek`),
  bibEinstellungSpeichern: (welt: string, e: BibEinstellung) => call<BibEinstellung>('PUT', `${w(welt)}/bibliothek`, e),
  bibAnlegen: (welt: string, wunsch: BibWunsch) => call<{ card: Card; neu: boolean }>('POST', `${w(welt)}/bibliothek`, wunsch),
  // Wurfprotokoll (N5.d): alle lesen und würfeln, nur die Spielleitung leert es
  wuerfe: (welt: string) => call<ProtokollWurf[]>('GET', `${w(welt)}/wuerfe`),
  // Freie Würfe und Proben (P24): der Browser schickt nur den Ausdruck, gewürfelt wird auf dem Server
  wuerfeln: (welt: string, wunsch: WurfWunsch) => call<ProtokollWurf>('POST', `${w(welt)}/wuerfe`, wunsch).then(eigenerWurf),
  wuerfeLeeren: (welt: string) => call<{ ok: true }>('DELETE', `${w(welt)}/wuerfe`),
  // Zufallstabellen (P10): der Server würfelt (Spieler nur auf freigegebenen Tabellen) und trägt ins Protokoll ein
  tabelleWuerfeln: (welt: string, wunsch: TabellenWunsch) =>
    call<{ ergebnisse: TabellenErgebnis[]; wuerfe: ProtokollWurf[] }>('POST', `${w(welt)}/zufall`, wunsch).then((r) => (r.wuerfe.forEach(eigenerWurf), r)),
  // Wurfkarten (P6): der Server würfelt Angriffe/Zauber, Rettungswürfe und wendet Schaden an
  wurfkarte: (welt: string, wunsch: WurfkartenWunsch) => call<ProtokollWurf>('POST', `${w(welt)}/wurfkarten`, wunsch).then(eigenerWurf),
  // Questboard (P17): Spielleitung ändert Quests (Status, Ziele, Spuren …); Spieler setzen eigene Notiz und Stern
  questAendern: (welt: string, id: string, aenderung: QuestAenderung) => call<Card>('POST', `${w(welt)}/quests`, { id, aenderung }),
  questNotizen: (welt: string) =>
    call<{ notizen?: Record<string, NotizEintrag>; alle?: Record<string, Record<string, NotizEintrag>>; spieler?: { id: string; name: string }[] }>(
      'GET',
      `${w(welt)}/quests`,
    ),
  questNotiz: (welt: string, e: { quest: string; notiz?: string; stern?: boolean }) =>
    call<{ notizen: Record<string, NotizEintrag> }>('POST', `${w(welt)}/quests`, e),
  wurfkartenAktion: (welt: string, id: string, a: WurfkartenAktion) =>
    call<ProtokollWurf>('POST', `${w(welt)}/wurfkarten/${encodeURIComponent(id)}`, a),
  wurfkartenZiele: (welt: string, dok?: string) =>
    call<{ dok: string | null; titel?: string; ziele: ZielKandidat[] }>('GET', `${w(welt)}/wurfkarten/ziele${dok ? '?dok=' + encodeURIComponent(dok) : ''}`),
  wurfkartenEinstellung: (welt: string) => call<{ spielerGegner: boolean }>('GET', `${w(welt)}/wurfkarten/einstellung`),
  wurfkartenEinstellen: (welt: string, e: { spielerGegner: boolean }) => call<{ spielerGegner: boolean }>('PUT', `${w(welt)}/wurfkarten/einstellung`, e),
  // Gruppenkasse (P16): Stand lesen und Aktionen; der Server prüft die Rechte und schreibt Kasse, Bögen und Karten
  gruppe: (welt: string, dok?: string) => call<GruppeStand>('GET', `${w(welt)}/gruppe${dok ? '?dok=' + encodeURIComponent(dok) : ''}`),
  gruppeAktion: (welt: string, aktion: GruppeAktion & { dok?: string }) => call<GruppeStand>('POST', `${w(welt)}/gruppe`, aktion),
  // Musik (P9): Spieler lesen nur den Stand und den laufenden Titel; Hochladen und Steuern nur die Spielleitung
  musik: (welt: string) => call<MusikStand>('GET', `${w(welt)}/musik`),
  musikListen: (welt: string, listen: MusikListe[]) => call<MusikStand>('PUT', `${w(welt)}/musik`, { listen }),
  musikAktion: (welt: string, aktion: MusikAktion) => call<MusikStand>('POST', `${w(welt)}/musik`, aktion),
  audioDateien: (welt: string) => call<AudioDatei[]>('GET', `${w(welt)}/audio`),
  audioHochladen: (welt: string, datei: File) =>
    mitAnmeldung<AudioDatei>(() =>
      fetch(`${w(welt)}/audio?name=${encodeURIComponent(datei.name)}`, {
        method: 'POST',
        headers: { 'Content-Type': datei.type || 'application/octet-stream', 'X-Tab': TAB_ID },
        body: datei,
      }),
    ),
  audioLoeschen: (welt: string, datei: string) => call<MusikStand>('DELETE', `${w(welt)}/audio?datei=${encodeURIComponent(datei)}`),
  audioUrl: (welt: string, datei: string) => `${w(welt)}/audio/${encodeURIComponent(datei)}`,
  ton: (welt: string) => call<TonStand>('GET', `${w(welt)}/ton`),
  tonAktion: (welt: string, aktion: TonAktion) => call<TonStand | { ok: true }>('POST', `${w(welt)}/ton`, aktion),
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

/** Bestellung eines Wurfs, z. B. { ausdruck: '1w20+5', titel: 'Heimlichkeit' } */
export interface WurfWunsch {
  ausdruck: string;
  titel?: string;
  art?: 'normal' | 'vorteil' | 'nachteil';
  /** nur Spielleitung: Spieler sehen den Wurf nicht */
  verdeckt?: boolean;
}

/** Ein ausgewerteter Wurf */
export interface WurfMeldung {
  ausdruck: string;
  titel?: string;
  /** Einzelwürfe als Text, z. B. „[17 ~4~] + 5“ */
  einzeln: string;
  art: 'normal' | 'vorteil' | 'nachteil';
  summe: number;
  krit?: 'erfolg' | 'patzer';
  /** nur Spielleitung: Spieler sehen den Wurf nicht */
  verdeckt?: boolean;
  /** Zufallstabelle (P10, setzt nur der Server): gewürfelter Eintrag; `einzeln` ist dann der Wurfweg */
  ergebnis?: string;
  tabelle?: boolean;
  /** Wurfkarte (P6, setzt nur der Server): Angriff/Zauber mit Schaden, Rettungswurf und Zielen */
  karte?: Wurfkarte;
}

/** Quelle einer Wurfkarte (P6): Angriff/Zauber aus dem 5e-Bogen; Wertblock und freie Aktion nur Spielleitung */
export type WurfkartenQuelle =
  | { art: 'bogen'; dok: string; angriff: string }
  | { art: 'bogen'; dok: string; zauber: string; grad?: number }
  | { art: 'wertblock'; dok: string; aktion: import('./wurfkarte.mjs').Aktion }
  | { art: 'frei'; aktion: import('./wurfkarte.mjs').Aktion };

export interface WurfkartenWunsch {
  quelle: WurfkartenQuelle;
  art?: 'normal' | 'vorteil' | 'nachteil';
  /** IDs von Figuren/Gegner-Markern der Gefechtskarte */
  ziele?: string[];
  /** Gefechtskarte (nur Spielleitung; sonst die gezeigte) */
  dok?: string;
  verdeckt?: boolean;
  /** Zielmodus (P15): Figur bzw. Gegner-Marker, der wirkt – der Server prüft Reichweite und Fläche nach */
  wirker?: string;
  /** Zielmodus (P15): gesetzte Fläche (Punkt bzw. Richtung) */
  flaeche?: { x: number; y: number; winkel: number };
  /** Zielmodus (P15): Geschosse/Strahlen getrennt gewürfelt – Teil nr von von */
  teil?: { nr: number; von: number; name?: string };
}

export type WurfkartenAktion =
  | { aktion: 'rettung'; ziel: string; art?: 'normal' | 'vorteil' | 'nachteil'; bonus?: number }
  | { aktion: 'anwenden'; ziel: string; modus: Modus }
  | { aktion: 'zuruecknehmen'; ziel: string }
  | { aktion: 'ziele'; ziele: string[] };

/** Wurf auf einer Zufallstabelle (P10); `daten` und `verdeckt` nur Spielleitung */
export interface TabellenWunsch {
  dok: string;
  anzahl?: number;
  ohneWiederholung?: boolean;
  verdeckt?: boolean;
  daten?: unknown;
}

/** Eintrag im gemeinsamen Wurfprotokoll (Name und Zeit setzt der Server) */
/** Würfe dieses Tabs (P20): zählen im Protokoll nicht als ungelesen */
export const eigeneWuerfe = new Set<string>();
function eigenerWurf<T extends { id: string }>(w: T): T {
  eigeneWuerfe.add(w.id);
  return w;
}

export interface ProtokollWurf extends WurfMeldung {
  id: string;
  zeit: number;
  wer: string;
  dm: boolean;
}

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

export type BibEinstellung = { nurGewoehnlich: boolean };
export type BibWunsch = { id: string; variante?: string; basis?: string; anzahl?: number; spieler?: string; besitzer?: string };

// ---------- Ton teilen (P14, server/ton.mjs) ----------

/** `hoeren`: dieser Browser ist Spieler und hört zu · `hier`: dieser Tab teilt gerade */
// ---------- Übers Internet spielen (P18, server/internet.mjs) ----------

export type Werkzeug = { da: boolean; pfad?: string; version?: string };
export interface InternetStand {
  werkzeuge: {
    cloudflared: Werkzeug;
    tailscale: Werkzeug & { status?: { laeuft: boolean; zustand: string; ips: string[]; dns: string; name: string } };
  };
  tunnel: { laeuft: boolean; adresse?: string; seit?: number; fehler?: string; ausgabe?: string[] };
  einstellungen: { weg: '' | 'cloudflare' | 'tailscale'; basis: string; ice: RTCIceServer[] };
  schutz: { passwort: boolean; quelle: string | null; aenderbar: boolean; min: number; konten?: boolean };
  port: number;
  host: string;
  /** Server lauscht nur auf diesem Rechner (127.0.0.1) */
  lokal: boolean;
  dev: boolean;
  /** Adresse, mit der Einladungslinks beginnen (leer = die eigene) */
  einladungsBasis: string;
}
export type InternetTest = { ok: boolean; ms?: number; https?: boolean; aussen?: boolean; fehler?: string };
export type InternetAktion =
  | { aktion: 'passwort'; passwort: string; alt?: string }
  | { aktion: 'starten' | 'stoppen' | 'alleAbmelden' }
  | { aktion: 'testen'; adresse: string }
  | { aktion: 'einstellungen'; weg?: InternetStand['einstellungen']['weg']; basis?: string; ice?: RTCIceServer[] };

export const internetApi = {
  stand: (neu = false) => call<InternetStand>('GET', `/api/internet${neu ? '?neu=1' : ''}`),
  aktion: <T = InternetStand>(a: InternetAktion) => call<T>('POST', '/api/internet', a),
  dateien: (welt: string) =>
    call<{ bilder: { datei: string; groesse: number }[]; anzahl?: number; videos: number; gesamt: number }>('GET', `/api/internet/dateien?welt=${encodeURIComponent(welt)}`),
};

export type TonStand = { aktiv: boolean; id?: string; seit?: number; hoeren: boolean; hier: boolean; ice?: RTCIceServer[] };
export type TonAktion =
  | { aktion: 'start' | 'stopp' }
  | { aktion: 'bereit'; id: string }
  | { aktion: 'signal'; id: string; an: string; daten: { typ: 'angebot' | 'antwort'; sdp: string } };

// ---------- Musik (P9, server/musik.mjs) ----------

export type AudioDatei = { datei: string; name: string; groesse: number };
export type MusikTitel = { datei: string; name: string };
export type MusikListe = { id: string; name: string; titel: MusikTitel[] };
export type Wiederholen = 'aus' | 'liste' | 'titel';
export interface MusikWiedergabe {
  liste: string | null;
  index: number;
  datei: string | null;
  laeuft: boolean;
  /** Sekunden zum Zeitpunkt `stand` (ms, Uhr des Servers) */
  pos: number;
  stand: number;
  wiederholen: Wiederholen;
  zufall: boolean;
  /** Sekunden Überblenden zwischen zwei Titeln (0 = aus) */
  ueberblenden: number;
  /** Gesamtlautstärke der Spielleitung 0–1 */
  lautstaerke: number;
}
/** Antwort von …/musik: Spieler bekommen keine `listen` */
export interface MusikStand {
  wiedergabe: MusikWiedergabe;
  titel: MusikTitel | null;
  listen?: MusikListe[];
  /** Uhrzeit des Servers beim Antworten (ms) */
  jetzt: number;
}
export type MusikAktion =
  | { aktion: 'spielen'; liste: string; index: number; pos?: number }
  | { aktion: 'pause' | 'fortsetzen' | 'stopp' | 'weiter' | 'zurueck' }
  | { aktion: 'springen'; pos: number }
  | { aktion: 'ende'; stand: number; datei: string }
  | { aktion: 'einstellung'; wiederholen?: Wiederholen; zufall?: boolean; ueberblenden?: number; lautstaerke?: number };
