/** Datenmodell der Bildkarte: ein hochgeladenes Bild mit Pins und Zonen auf Ebenen. */

import type { GruppenMarker } from './gruppenmarker';

export interface Ebene {
  id: string;
  name: string;
  sichtbar: boolean;
  /** Nur für die Spielleitung: Spieler, Wiki und Export sehen es nicht */
  nurDm?: boolean;
}

export interface Pin {
  id: string;
  /** Position in Bildpixeln */
  x: number;
  y: number;
  ebene: string;
  symbol: string;
  farbe: string;
  beschriftung?: string;
  /** Titel der verknüpften Karte */
  karte?: string;
  /** Dok-ID einer Bildkarte oder Kartenmaler-Karte, in die man hineingeht (N6) */
  ziel?: string;
  /** Nur für die Spielleitung: Spieler, Wiki und Export sehen es nicht */
  nurDm?: boolean;
}

export interface Zone {
  id: string;
  /** Eckpunkte in Bildpixeln */
  punkte: [number, number][];
  ebene: string;
  farbe: string;
  beschriftung?: string;
  karte?: string;
  /** Dok-ID einer Bildkarte oder Kartenmaler-Karte, in die man hineingeht (N6) */
  ziel?: string;
  /** Nur für die Spielleitung: Spieler, Wiki und Export sehen es nicht */
  nurDm?: boolean;
}

export interface BildkartenDaten {
  /** Dateiname im Bilderordner der Welt */
  bild?: string;
  breite?: number;
  hoehe?: number;
  ebenen: Ebene[];
  pins: Pin[];
  zonen: Zone[];
  /** Gruppenmarker (P35); ändert nur der Server über …/marker, siehe gruppenmarker.ts */
  gruppe?: GruppenMarker;
}

export type Markierung = ({ art: 'pin' } & Pin) | ({ art: 'zone' } & Zone);

export const PIN_SYMBOLE = ['📍', '🏰', '🏘️', '🏠', '⛪', '🗼', '⚓', '⛰️', '🌲', '🕳️', '💀', '⚔️', '💎', '⭐', '❓', '🔥'];
export const FARBEN = ['#b23b3b', '#d9822b', '#d6b52a', '#3f8f4f', '#2f7fa8', '#5a4fb0', '#a8458f', '#5c534a'];

export const neueId = () => Math.random().toString(36).slice(2, 10);

export const neueBildkarte = (): BildkartenDaten => ({
  ebenen: [{ id: 'standard', name: 'Orte', sichtbar: true }],
  pins: [],
  zonen: [],
});

/** Liest gespeicherte Daten robust ein (fehlende Felder ergänzen). */
export function bildkartenDaten(roh: unknown): BildkartenDaten {
  const d = (roh && typeof roh === 'object' ? roh : {}) as Partial<BildkartenDaten>;
  const ebenen = Array.isArray(d.ebenen) && d.ebenen.length ? d.ebenen : neueBildkarte().ebenen;
  const ersteEbene = ebenen[0].id;
  const ids = new Set(ebenen.map((e) => e.id));
  const ebeneVon = (e: string) => (ids.has(e) ? e : ersteEbene);
  return {
    bild: typeof d.bild === 'string' ? d.bild : undefined,
    breite: typeof d.breite === 'number' ? d.breite : undefined,
    hoehe: typeof d.hoehe === 'number' ? d.hoehe : undefined,
    ebenen,
    pins: (Array.isArray(d.pins) ? d.pins : []).map((p) => ({ ...p, ebene: ebeneVon(p.ebene) })),
    zonen: (Array.isArray(d.zonen) ? d.zonen : [])
      .filter((z) => Array.isArray(z.punkte) && z.punkte.length >= 3)
      .map((z) => ({ ...z, ebene: ebeneVon(z.ebene) })),
    ...(d.gruppe && typeof d.gruppe === 'object' ? { gruppe: d.gruppe } : {}),
  };
}

/** Schwerpunkt (Mittel der Eckpunkte) – reicht für Beschriftung und Fokus. */
export function zonenMitte(z: Zone) {
  const n = z.punkte.length || 1;
  return {
    x: z.punkte.reduce((s, p) => s + p[0], 0) / n,
    y: z.punkte.reduce((s, p) => s + p[1], 0) / n,
  };
}

export const markierungName = (m: { beschriftung?: string; karte?: string }) => m.beschriftung || m.karte || '';

export interface BildkartenBezug {
  dokId: string;
  dokTitel: string;
  markId: string;
  art: 'pin' | 'zone';
  name: string;
  symbol?: string;
}

/** Alle Markierungen in Bildkarten, die auf eine bestimmte Karte zeigen. */
export function bildkartenFuerKarte(
  bildkarten: { id: string; titel: string; daten: BildkartenDaten }[],
  istKarte: (name: string) => boolean,
): BildkartenBezug[] {
  const out: BildkartenBezug[] = [];
  for (const b of bildkarten) {
    for (const p of b.daten.pins)
      if (p.karte && istKarte(p.karte))
        out.push({ dokId: b.id, dokTitel: b.titel, markId: p.id, art: 'pin', name: markierungName(p), symbol: p.symbol });
    for (const z of b.daten.zonen)
      if (z.karte && istKarte(z.karte))
        out.push({ dokId: b.id, dokTitel: b.titel, markId: z.id, art: 'zone', name: markierungName(z) });
  }
  return out;
}

/**
 * Markierung, auf die eine Bildkarte beim nächsten Öffnen zentriert wird
 * (gesetzt vom Hinweis „Auf Karte …“ in der Kartenansicht).
 */
let fokus: { dokId: string; markId: string; zeit: number } | null = null;
export const bildkartenFokusSetzen = (dokId: string, markId: string) => (fokus = { dokId, markId, zeit: Date.now() });
/** Gilt nur kurz nach dem Setzen; wird nicht sofort gelöscht, damit doppelt ausgeführte Effekte (StrictMode) ihn auch sehen. */
export function bildkartenFokusHolen(dokId: string) {
  if (!fokus || fokus.dokId !== dokId || Date.now() - fokus.zeit > 2000) return undefined;
  return fokus.markId;
}
