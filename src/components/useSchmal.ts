import { RefObject, useEffect, useState } from 'react';

/** Zeichenflächen unter dieser Breite (px) gelten als schmal: Seitenpanels klappen ein. */
export const SCHMAL_GRENZE = 640;

/**
 * Beobachtet die Breite eines Elements (nicht des Fensters – die Seitenleiste nimmt ja auch Platz weg)
 * und meldet, ob es schmaler als `grenze` ist.
 */
export function useSchmal(ref: RefObject<HTMLElement | null>, grenze = SCHMAL_GRENZE): boolean {
  const [schmal, setSchmal] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const pruefen = () => setSchmal(el.clientWidth > 0 && el.clientWidth < grenze);
    pruefen();
    const ro = new ResizeObserver(pruefen);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, grenze]);
  return schmal;
}
