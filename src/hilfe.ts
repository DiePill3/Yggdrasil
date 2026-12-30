// Einführung (P34): was sich dieses Gerät merkt und wie weit eine Welt mit den „Ersten Schritten“ ist. Liegt im Start-Chunk und
// bleibt deshalb klein; Texte, Führung und Dialog laden erst beim Öffnen (fuehrung.ts, components/{Fuehrung,HilfeDialog}.tsx).
import { createContext, useSyncExternalStore } from 'react';
import type { Welt } from './types';

export type Rolle = 'leitung' | 'spieler';
/** Was gerade offen ist */
export type HilfeArt = 'uebersicht' | 'fuehrung' | null;

/** false, solange Anmeldung oder Zustimmung zu neuen Regeln Vorrang haben (setzt main.tsx) */
export const HilfeBereit = createContext(true);

// ---------- Gemerkt auf diesem Gerät ----------

/** Je Rolle: Kennung des Schritts, bei dem die Führung steht, oder FERTIG (gesehen bzw. abgelehnt). `listen`: „Erste Schritte“ je Welt */
export interface HilfeStand {
  leitung?: string;
  spieler?: string;
  listen: Record<string, 'offen' | 'aus'>;
}
export const FERTIG = 'fertig';

const SPEICHER = 'yggdrasil:hilfe';
const EREIGNIS = 'yggdrasil:hilfe-stand';

/** Liest den gespeicherten Text; Unbrauchbares zählt wie „noch nichts gesehen“ */
export function standAus(roh: string | null | undefined): HilfeStand {
  let j: Partial<HilfeStand> = {};
  try {
    j = JSON.parse(roh || '{}') ?? {};
  } catch {
    /* beschädigt */
  }
  const text = (x: unknown) => (typeof x === 'string' && x ? x : undefined);
  const listen = j.listen && typeof j.listen === 'object' ? Object.entries(j.listen).filter(([, v]) => v === 'offen' || v === 'aus') : [];
  return { leitung: text(j.leitung), spieler: text(j.spieler), listen: Object.fromEntries(listen) };
}

// Im Speicher des Tabs gehalten: Ist localStorage gesperrt, gilt der Stand bis zum Neuladen
let stand: HilfeStand | null = null;
export function hilfeStand(): HilfeStand {
  if (!stand) {
    let roh: string | null = null;
    try {
      roh = localStorage.getItem(SPEICHER);
    } catch {
      /* gesperrt */
    }
    stand = standAus(roh);
  }
  return stand;
}
export function hilfeMerken(neu: Partial<HilfeStand>) {
  stand = { ...hilfeStand(), ...neu };
  try {
    localStorage.setItem(SPEICHER, JSON.stringify(stand));
  } catch {
    /* gesperrt */
  }
  window.dispatchEvent(new Event(EREIGNIS));
}
export const listeMerken = (welt: string, wert: 'offen' | 'aus') => hilfeMerken({ listen: { ...hilfeStand().listen, [welt]: wert } });

const abonnieren = (f: () => void) => {
  const fremd = (e: StorageEvent) => {
    if (e.key !== SPEICHER) return;
    stand = null; // anderer Tab
    f();
  };
  window.addEventListener(EREIGNIS, f);
  window.addEventListener('storage', fremd);
  return () => {
    window.removeEventListener(EREIGNIS, f);
    window.removeEventListener('storage', fremd);
  };
};
export const useHilfeStand = () => useSyncExternalStore(abonnieren, hilfeStand);

// ---------- Erste Schritte ----------

/** Größere Welten brauchen die Liste nicht mehr */
export const LISTE_BIS = 30;
const LANDKARTEN = ['kartenmaler', 'bildkarte'];

export type Fortschritt = { karte: boolean; link: boolean; landkarte: boolean; spieler: boolean };

/** Hakt nach dem ab, was in der Welt wirklich da ist; `verlinkt`: Eine Karte verweist auf eine andere vorhandene */
export const fortschritt = ({ cards, dokumente }: Pick<Welt, 'cards' | 'dokumente'>, verlinkt: boolean, spieler: number): Fortschritt => ({
  karte: cards.length > 0,
  link: verlinkt,
  landkarte: dokumente.some((d) => LANDKARTEN.includes(d.art)),
  spieler: spieler > 0,
});

/** Name und Kennzeichen an einer Karte (beispielwelt.ts). Beides muss passen: Das Kennzeichen kann per Obsidian in eine eigene Welt wandern. */
export const BEISPIEL_NAME = 'Beispielwelt';
export const istBeispielwelt = (name: string, welt: Pick<Welt, 'cards'>) => name === BEISPIEL_NAME && welt.cards.some((c) => c.meta.beispielwelt === true);
