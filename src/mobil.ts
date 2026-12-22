// Mobilansicht (P19): gemeinsame Grenzen und Hooks für Handy und Tablet.
// Die Anordnung richtet sich nach der Fensterbreite (Reiter unten unter MOBIL_GRENZE), die Bedienung nach dem
// Zeigegerät (grobe Zeiger = Finger → größere Tippflächen, Menüs statt Ziehen).
import { useEffect, useState } from 'react';

/** Unter dieser Fensterbreite (px) gilt die Mobil-Anordnung des Spieltischs – ebenso bei niedrigen Fenstern (Handy quer). */
export const MOBIL_GRENZE = 800;
export const MOBIL_HOEHE = 500;
// Breite zusätzlich begrenzt: ein Tablet quer mit offener Tastatur wird niedrig, soll aber nicht umspringen
export const MOBIL_ABFRAGE = `(max-width: ${MOBIL_GRENZE}px), (max-height: ${MOBIL_HOEHE}px) and (max-width: 1000px)`;
/** Finger statt Maus (Handy, Tablet, Touch-Emulation) */
export const GROB_ABFRAGE = '(pointer: coarse)';

function useAbfrage(abfrage: string): boolean {
  const [an, setAn] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(abfrage).matches);
  useEffect(() => {
    const m = window.matchMedia?.(abfrage);
    if (!m) return;
    const pruefen = () => setAn(m.matches);
    pruefen();
    m.addEventListener('change', pruefen);
    return () => m.removeEventListener('change', pruefen);
  }, [abfrage]);
  return an;
}

/** Fenster schmaler als MOBIL_GRENZE oder niedriger als MOBIL_HOEHE (Handy hoch/quer, Tablet hoch) */
export const useMobil = () => useAbfrage(MOBIL_ABFRAGE);
/** Bedienung mit dem Finger */
export const useGrob = () => useAbfrage(GROB_ABFRAGE);

/**
 * Bildschirmtastatur (Handy): die sichtbare Höhe wird kleiner als das Fenster. Setzt `--mobil-tastatur` (px) am
 * Wurzelelement, damit Blätter über der Tastatur enden, und scrollt das fokussierte Eingabefeld in Sicht.
 */
export function useTastaturAbstand(aktiv: boolean) {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!aktiv || !vv) return;
    const wurzel = document.documentElement;
    const messen = () => {
      const verdeckt = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      wurzel.style.setProperty('--mobil-tastatur', verdeckt + 'px');
      wurzel.classList.toggle('mobil-tastatur-offen', verdeckt > 80);
      const el = document.activeElement as HTMLElement | null;
      if (verdeckt > 80 && el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    };
    messen();
    vv.addEventListener('resize', messen);
    vv.addEventListener('scroll', messen);
    return () => {
      vv.removeEventListener('resize', messen);
      vv.removeEventListener('scroll', messen);
      wurzel.style.removeProperty('--mobil-tastatur');
      wurzel.classList.remove('mobil-tastatur-offen');
    };
  }, [aktiv]);
}
