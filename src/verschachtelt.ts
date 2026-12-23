/**
 * Verschachtelte Karten (N6): Pins und Zonen einer Bildkarte, Pins und Regionen im Kartenmaler
 * können mit `ziel` auf eine weitere Karte (Dok-ID) zeigen – Land › Dorf › Haus.
 */
import type { Dokument } from './types';

/** Werkzeuge, die Ziele setzen können */
const QUELL_ARTEN = new Set<Dokument['art']>(['bildkarte', 'kartenmaler']);
/** Werkzeuge, die Ziel sein können (P31: auch Gefechtskarten) */
const ZIEL_ARTEN = new Set<Dokument['art']>([...QUELL_ARTEN, 'gefechtskarte']);

type MitZiel = { ziel?: unknown };
const listen = (d: Dokument): MitZiel[] => {
  const x = (d.daten && typeof d.daten === 'object' ? d.daten : {}) as Record<string, unknown>;
  return ['pins', 'zonen', 'regionen'].flatMap((k) => (Array.isArray(x[k]) ? (x[k] as MitZiel[]) : []));
};

/** Mögliche Ziele für die Auswahl „Führt zu Karte …“ (ohne das Dokument selbst). */
export function zielKarten(dokumente: Dokument[], ohne?: string) {
  return dokumente
    .filter((d) => ZIEL_ARTEN.has(d.art) && d.id !== ohne)
    .sort((a, b) => a.titel.localeCompare(b.titel, 'de'));
}

/**
 * Übergeordnete Karten von `id`, von außen nach innen (ohne `id` selbst).
 * Zeigen mehrere Karten hierher, zählt die erste; Kreise brechen ab.
 */
export function elternKette(dokumente: Dokument[], id: string): Dokument[] {
  const kette: Dokument[] = [];
  const gesehen = new Set([id]);
  let jetzt = id;
  for (;;) {
    const eltern = dokumente.find((d) => QUELL_ARTEN.has(d.art) && !gesehen.has(d.id) && listen(d).some((m) => m.ziel === jetzt));
    if (!eltern) return kette;
    kette.unshift(eltern);
    gesehen.add(eltern.id);
    jetzt = eltern.id;
  }
}

/**
 * Übergang „Hineinzoomen“ (N6.d): Wer ein Ziel öffnet, merkt sich kurz den Bildschirmpunkt;
 * die neue Karte wächst von dort aus auf (CSS-Klasse `vk-hinein`).
 */
let uebergang: { x: number; y: number; zeit: number } | null = null;
export const hineinzoomenSetzen = (x: number, y: number) => (uebergang = { x, y, zeit: Date.now() });
/** Stil für das Wurzelelement der neuen Karte – nur kurz nach dem Setzen. */
export function hineinzoomenStil(): { className: string; style?: { transformOrigin: string } } {
  if (!uebergang || Date.now() - uebergang.zeit > 1500) return { className: '' };
  return { className: ' vk-hinein', style: { transformOrigin: `${uebergang.x}px ${uebergang.y}px` } };
}

/** Nach Umbenennen eines Dokuments: `ziel` in den anderen Karten nachziehen (wie der Server). */
export function zieleErsetzen(dokumente: Dokument[], alt: string, neu: string): Dokument[] {
  return dokumente.map((d) => {
    if (!QUELL_ARTEN.has(d.art) || !listen(d).some((m) => m.ziel === alt)) return d;
    const daten = { ...(d.daten as Record<string, unknown>) };
    for (const k of ['pins', 'zonen', 'regionen'])
      if (Array.isArray(daten[k])) daten[k] = (daten[k] as MitZiel[]).map((m) => (m.ziel === alt ? { ...m, ziel: neu } : m));
    return { ...d, daten };
  });
}

/**
 * Größe der Zeichenfläche ohne den Übergang: `getBoundingClientRect` misst während „Hineinzoomen“ (scale .35)
 * zu klein, und das Einpassen beim Öffnen fiele dann viel zu klein aus.
 */
export const masseOhneUebergang = (el: Element) => ({ width: el.clientWidth, height: el.clientHeight });
