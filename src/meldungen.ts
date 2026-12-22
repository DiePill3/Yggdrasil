/**
 * Kurze Meldungen für alle Oberflächen (P20): Fehler, die sonst still verschluckt würden, erscheinen unten
 * als Hinweis (Arbeitsfläche, Spieltisch, Wiki). Anzeige: components/Meldungen.tsx (in main.tsx eingehängt).
 */
export const MELDUNG = 'yggdrasil:meldung';

export interface Meldung {
  text: string;
  art: 'fehler' | 'hinweis';
}

/** Zeigt eine Meldung an. `fehler` darf ein Error, ein Text oder etwas anderes sein. */
export function melden(text: string, fehler?: unknown, art: Meldung['art'] = fehler === undefined ? 'hinweis' : 'fehler') {
  const grund = fehler instanceof Error ? fehler.message : typeof fehler === 'string' ? fehler : '';
  window.dispatchEvent(new CustomEvent<Meldung>(MELDUNG, { detail: { text: grund ? `${text}: ${grund}` : text, art } }));
}

/** Für `.catch(fehlerMelden('…'))`: meldet den Fehler und schluckt ihn danach. */
export const fehlerMelden = (text: string) => (fehler: unknown) => melden(text, fehler, 'fehler');
