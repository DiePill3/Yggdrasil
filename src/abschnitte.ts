// Der Kartentext ist Markdown. Jede Überschrift „## Titel“ beginnt einen Abschnitt.
// Text vor der ersten Überschrift ist ein Abschnitt ohne Titel (Einleitung).
// Zerlegen und Zusammensetzen stehen in sichtbarkeit.mjs, weil der Server sie für Spieler ebenfalls braucht.
import type { Abschnitt } from './sichtbarkeit.mjs';

export type { Abschnitt };
export { zerlege, zusammen } from './sichtbarkeit.mjs';

/** Gruppiert Abschnitte für die Anzeige: halbe Abschnitte direkt hintereinander landen in einer Zeile. */
export function zeilen(abschnitte: Abschnitt[], halb: string[] = []): Abschnitt[][] {
  const out: Abschnitt[][] = [];
  for (const a of abschnitte) {
    const letzte = out[out.length - 1];
    const istHalb = !!a.titel && halb.includes(a.titel);
    if (istHalb && letzte && letzte.length === 1 && halb.includes(letzte[0].titel)) letzte.push(a);
    else out.push([a]);
  }
  return out;
}
