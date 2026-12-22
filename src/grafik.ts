// Qualitätsstufe der Kartengrafik (P21): gilt je Gerät (localStorage), nicht je Karte –
// ein schwacher Rechner am Spieltisch kann so „niedrig“ wählen, ohne die Karte der Spielleitung zu ändern.
// niedrig = Darstellung wie vor P21; mittel = Texturen, Relief, Schatten; hoch = zusätzlich weiche Kanten,
// feinere Reliefauflösung, Schatten in 3D in höherer Auflösung und mehr Bäume/Felsen.
import { useSyncExternalStore } from 'react';

export type GrafikStufe = 'niedrig' | 'mittel' | 'hoch';

export const GRAFIK_STUFEN: { id: GrafikStufe; name: string; hinweis: string }[] = [
  { id: 'niedrig', name: 'Niedrig', hinweis: 'Schlichte Flächen wie früher – für schwache Rechner' },
  { id: 'mittel', name: 'Mittel', hinweis: 'Texturen, Relief, Wellen und Schatten' },
  { id: 'hoch', name: 'Hoch', hinweis: 'Dazu weiche Kanten, feineres Relief, mehr Bäume in 3D' },
];

const SCHLUESSEL = 'yggdrasil-grafik';
const EREIGNIS = 'yggdrasil:grafik';
export const STANDARD_STUFE: GrafikStufe = 'mittel';

const gueltig = (v: unknown): v is GrafikStufe => v === 'niedrig' || v === 'mittel' || v === 'hoch';

/** Aktuelle Stufe dieses Geräts (ohne Browser: Standard) */
export function grafikStufe(): GrafikStufe {
  try {
    const v = globalThis.localStorage?.getItem(SCHLUESSEL);
    return gueltig(v) ? v : STANDARD_STUFE;
  } catch {
    return STANDARD_STUFE;
  }
}

export function grafikStufeSetzen(s: GrafikStufe) {
  try {
    localStorage.setItem(SCHLUESSEL, s);
  } catch {
    /* privater Modus: gilt nur bis zum Neuladen */
  }
  aktuell = s;
  window.dispatchEvent(new Event(EREIGNIS));
}

let aktuell: GrafikStufe | null = null;
const lesen = () => (aktuell ??= grafikStufe());
const abonnieren = (f: () => void) => {
  const neu = () => {
    aktuell = grafikStufe();
    f();
  };
  window.addEventListener(EREIGNIS, f);
  window.addEventListener('storage', neu);
  return () => {
    window.removeEventListener(EREIGNIS, f);
    window.removeEventListener('storage', neu);
  };
};

/** Stufe als React-Zustand; wechselt in allen offenen Ansichten (auch anderen Tabs) mit */
export function useGrafikStufe(): GrafikStufe {
  return useSyncExternalStore(abonnieren, lesen, () => STANDARD_STUFE);
}

/** Dauer einer Zeichnung messen (für die Leistungsangaben in TECHNIK.md); letzte Werte je Name */
export const zeichenZeiten: Record<string, number> = {};
export function gemessen<T>(name: string, f: () => T): T {
  const t = performance.now();
  const r = f();
  zeichenZeiten[name] = Math.round((performance.now() - t) * 10) / 10;
  return r;
}
