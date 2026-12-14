// Datenmodell der Gefechtskarte (N7): Hexfeld-Raster (ein Feld = 5 ft) mit Stempeln auf Ebenen.
// Platz für N10 (Sicht der Spielfiguren): `figuren`, `lichter` und `grundlicht` werden beim Laden unverändert
// durchgereicht; Wände/Türen erkennt N10 über `stempelArt(art).blockiert` und `naechsteKante` in hex.ts.
import { kartenLayout, kartenMasse } from './hex';
import type { HexLayout } from './hex';
import { stempelArt } from './stempel';

/** Mitte → Ecke eines Feldes in Bildpunkten bei Zoom 1 (Feldbreite ≈ 52 px = 5 ft) */
export const HEX_GROESSE = 30;
export const LAYOUT: HexLayout = kartenLayout(HEX_GROESSE);
/** Bildpunkte je Feld (Kante zu Kante) */
export const FELD_PX = HEX_GROESSE * Math.sqrt(3);

export interface GkEbene {
  id: string;
  name: string;
  sichtbar: boolean;
  /** Spieler, Wiki und „PNG für Spieler“ sehen die Ebene nicht (gefiltert durch `ohneNurDm`) */
  nurDm?: boolean;
}

export interface GkStempel {
  id: string;
  /** Katalog-ID aus stempel.ts oder „eigen:<id>“ für hochgeladene Stempel */
  art: string;
  /** Mittelpunkt in Bildpunkten bei Zoom 1 */
  x: number;
  y: number;
  /** Grad, im Editor in 60°-Schritten */
  drehung: number;
  /** Faktor auf die Grundgröße */
  skala: number;
  ebene: string;
  /** Beschriftung (z. B. „Goblin 2“), bei Gegnern in der Scheibe */
  name?: string;
  farbe?: string;
  /** Tür offen (N10: offene Türen blockieren nicht) */
  offen?: boolean;
  nurDm?: boolean;
}

/** Hochgeladene Stempel-Vorlage (Bild in .bilder) */
export interface GkEigenerStempel {
  id: string;
  name: string;
  bild: string;
  /** Grundgröße in Feldern */
  b: number;
  h: number;
}

export interface GefechtsDaten {
  /** Größe in Feldern (Spalten × Zeilen) */
  breite: number;
  hoehe: number;
  boden: string;
  raster: boolean;
  ebenen: GkEbene[];
  stempel: GkStempel[];
  eigene: GkEigenerStempel[];
  /** Für N10 vorgesehen, hier nur durchgereicht */
  figuren?: unknown[];
  lichter?: unknown[];
  grundlicht?: 'hell' | 'daemmrig' | 'dunkel';
}

export const BOEDEN: { name: string; farbe: string }[] = [
  { name: 'Pergament', farbe: '#efe6d2' },
  { name: 'Steinboden', farbe: '#cfc8bb' },
  { name: 'Holzdielen', farbe: '#d9bf95' },
  { name: 'Erde', farbe: '#c7ad86' },
  { name: 'Gras', farbe: '#b9c99a' },
  { name: 'Höhle', farbe: '#9d958a' },
  { name: 'Sand', farbe: '#e6d3a3' },
];

export const STANDARD_EBENEN: GkEbene[] = [
  { id: 'boden', name: 'Boden', sichtbar: true },
  { id: 'einrichtung', name: 'Einrichtung', sichtbar: true },
  { id: 'gegner', name: 'Gegner', sichtbar: true },
];

export const neueId = () => Math.random().toString(36).slice(2, 10);

export function neueGefechtskarte(): GefechtsDaten {
  return { breite: 24, hoehe: 16, boden: BOEDEN[0].farbe, raster: true, ebenen: STANDARD_EBENEN.map((e) => ({ ...e })), stempel: [], eigene: [] };
}

const zahl = (v: unknown, std: number, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : std;
const text = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

/** Gespeicherte (auch alte oder fremde) Daten auf das aktuelle Modell bringen */
export function gefechtsDaten(roh: unknown): GefechtsDaten {
  const d = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>;
  const n = neueGefechtskarte();
  const ebenen: GkEbene[] = Array.isArray(d.ebenen)
    ? (d.ebenen as Partial<GkEbene>[])
        .filter((e) => e && typeof e.id === 'string')
        .map((e) => ({ id: e.id!, name: text(e.name) ?? 'Ebene', sichtbar: e.sichtbar !== false, ...(e.nurDm === true ? { nurDm: true } : {}) }))
    : [];
  if (!ebenen.length) ebenen.push(...n.ebenen);
  const ids = new Set(ebenen.map((e) => e.id));
  const stempel: GkStempel[] = Array.isArray(d.stempel)
    ? (d.stempel as Partial<GkStempel>[])
        .filter((s) => s && typeof s.id === 'string' && typeof s.art === 'string')
        .map((s) => ({
          id: s.id!,
          art: s.art!,
          x: zahl(s.x, 0, -1e5, 1e5),
          y: zahl(s.y, 0, -1e5, 1e5),
          drehung: zahl(s.drehung, 0, -3600, 3600),
          skala: zahl(s.skala, 1, 0.1, 10),
          ebene: s.ebene && ids.has(s.ebene) ? s.ebene : ebenen[0].id,
          ...(text(s.name) ? { name: s.name } : {}),
          ...(text(s.farbe) ? { farbe: s.farbe } : {}),
          ...(s.offen === true ? { offen: true } : {}),
          ...(s.nurDm === true ? { nurDm: true } : {}),
        }))
    : [];
  const eigene: GkEigenerStempel[] = Array.isArray(d.eigene)
    ? (d.eigene as Partial<GkEigenerStempel>[])
        .filter((e) => e && typeof e.id === 'string' && typeof e.bild === 'string')
        .map((e) => ({ id: e.id!, name: text(e.name) ?? 'Eigener Stempel', bild: e.bild!, b: zahl(e.b, 1, 0.1, 20), h: zahl(e.h, 1, 0.1, 20) }))
    : [];
  return {
    ...d,
    breite: Math.round(zahl(d.breite, n.breite, 2, 120)),
    hoehe: Math.round(zahl(d.hoehe, n.hoehe, 2, 120)),
    boden: text(d.boden) ?? n.boden,
    raster: d.raster !== false,
    ebenen,
    stempel,
    eigene,
  };
}

/** Größe der Karte in Bildpunkten bei Zoom 1 */
export const kartenPixel = (d: { breite: number; hoehe: number }) => kartenMasse(d.breite, d.hoehe, HEX_GROESSE);

export const EIGEN = 'eigen:';
/** Grundgröße eines Stempels in Feldern (Katalog oder eigener Stempel) */
export function grundGroesse(s: Pick<GkStempel, 'art'>, eigene: GkEigenerStempel[]): { b: number; h: number } {
  if (s.art.startsWith(EIGEN)) {
    const e = eigene.find((x) => EIGEN + x.id === s.art);
    return e ? { b: e.b, h: e.h } : { b: 1, h: 1 };
  }
  const k = stempelArt(s.art);
  return k ? { b: k.b, h: k.h } : { b: 1, h: 1 };
}

/** Anzeigename eines Stempels */
export function stempelName(s: GkStempel, eigene: GkEigenerStempel[]): string {
  if (s.name) return s.name;
  if (s.art.startsWith(EIGEN)) return eigene.find((x) => EIGEN + x.id === s.art)?.name ?? 'Eigener Stempel';
  return stempelArt(s.art)?.name ?? 'Stempel';
}

/** Stempel in Zeichenreihenfolge: nach Ebenen (erste unten), sonst in Listenreihenfolge */
export function zeichenFolge(d: Pick<GefechtsDaten, 'ebenen' | 'stempel'>, nurSichtbare = true): GkStempel[] {
  const rang = new Map(d.ebenen.map((e, i) => [e.id, i]));
  const sichtbar = new Set(d.ebenen.filter((e) => e.sichtbar || !nurSichtbare).map((e) => e.id));
  return d.stempel
    .filter((s) => sichtbar.has(s.ebene))
    .map((s, i) => ({ s, i }))
    .sort((a, b) => (rang.get(a.s.ebene) ?? 0) - (rang.get(b.s.ebene) ?? 0) || a.i - b.i)
    .map((x) => x.s);
}
