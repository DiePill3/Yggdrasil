// Gruppenmarker auf Weltkarten (P35): die ganze Gruppe als ein Zeichen auf Kartenmaler- und Bildkarten.
// Datenmodell: ein einzelnes Objekt `gruppe` in den Daten der Karte – darum höchstens einer je Karte.
// Geändert wird es nur über PUT …/marker (server/gruppenmarker.mjs); das Speichern der Karte lässt es, wie es ist.
// So überschreiben sich Malen und Verschieben nicht, und Rückgängig springt nicht mit der Gruppe.
// Was Spieler davon bekommen, regelt `gruppeFuerSpieler` in sichtbarkeit.mjs. Reines TypeScript, Node lädt es direkt.
import { MEER, dekodieren, karteDaten } from './kartenmaler.ts';

export interface GruppenMarker {
  /** Kartenmaler: Zellen, Bildkarte: Bildpunkte */
  x: number;
  y: number;
  name?: string;
  /** Ausgeblendet: für niemanden zu sehen, aber gemerkt (wird nicht von selbst wieder gesetzt) */
  aus?: boolean;
  /** Nur die Spielleitung sieht ihn */
  nurDm?: boolean;
  /** Spieler dürfen ihn am Spieltisch ziehen */
  frei?: boolean;
  /** Zeitpunkt der letzten Änderung (ms) */
  t?: number;
  /** Nur in Antworten des Servers: Namen der Spieler, nie gespeichert */
  namen?: string[];
}

export const GRUPPE_NAME = 'Die Gruppe';
export const gruppenName = (g: Pick<GruppenMarker, 'name'>) => g.name || GRUPPE_NAME;
export const MARKER_ARTEN = ['kartenmaler', 'bildkarte'];

type Roh = Record<string, unknown>;
const istObjekt = (v: unknown): v is Roh => !!v && typeof v === 'object' && !Array.isArray(v);
const zahl = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Größe einer Karte in den Einheiten ihres Markers; null = noch kein Bild */
export function markerFlaeche(art: string, daten: unknown): { b: number; h: number } | null {
  if (art === 'kartenmaler') {
    const k = karteDaten(daten);
    return { b: k.breite, h: k.hoehe };
  }
  const d = istObjekt(daten) ? daten : {};
  const b = zahl(d.breite);
  const h = zahl(d.hoehe);
  return b && h && b > 0 && h > 0 ? { b, h } : null;
}

/** Gespeicherten Marker bereinigen und auf der Karte halten; undefined = keiner */
export function markerDaten(roh: unknown, flaeche?: { b: number; h: number } | null): GruppenMarker | undefined {
  if (!istObjekt(roh)) return undefined;
  const x = zahl(roh.x);
  const y = zahl(roh.y);
  if (x === null || y === null) return undefined;
  const auf = (v: number, max: number) => Math.round(Math.min(max, Math.max(0, v)) * 100) / 100;
  const name = typeof roh.name === 'string' ? roh.name.trim().slice(0, 60) : '';
  return {
    x: auf(x, flaeche?.b ?? 1e5),
    y: auf(y, flaeche?.h ?? 1e5),
    ...(name ? { name } : {}),
    ...(roh.aus === true ? { aus: true } : {}),
    ...(roh.nurDm === true ? { nurDm: true } : {}),
    ...(roh.frei === true ? { frei: true } : {}),
    ...(zahl(roh.t) !== null ? { t: roh.t as number } : {}),
  };
}

/** Wo ein neuer Marker steht: Kartenmitte, auf gemalten Karten das nächste Land */
export function markerPlatz(art: string, daten: unknown): { x: number; y: number } | null {
  const f = markerFlaeche(art, daten);
  if (!f) return null;
  const mitte = { x: f.b / 2, y: f.h / 2 };
  if (art !== 'kartenmaler' || !istObjekt(daten) || typeof daten.gelaende !== 'string') return mitte;
  const raster = dekodieren(daten.gelaende, f.b * f.h);
  let best = Infinity;
  let platz = mitte;
  for (let y = 0; y < f.h; y++)
    for (let x = 0; x < f.b; x++) {
      if (raster[y * f.b + x] === MEER) continue;
      const d = (x + 0.5 - mitte.x) ** 2 + (y + 0.5 - mitte.y) ** 2;
      if (d < best) [best, platz] = [d, { x: x + 0.5, y: y + 0.5 }];
    }
  return platz;
}
