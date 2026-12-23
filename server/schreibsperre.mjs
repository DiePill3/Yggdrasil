// Wer speichert gerade in welcher Welt? (P26) `handleApi` lässt jede ändernde Anfrage durch `mitSchreibschutz` laufen. So weiß die
// Sicherung, ob ein Vorgang aus mehreren Dateien (Umbenennen, Verschieben) halb fertig ist, und das Wiederherstellen kann eine Welt
// für den kurzen Moment des Austauschs schließen. Lesen wird nie aufgehalten.
import { HttpError } from './store.mjs';

const welten = new Map(); // Welt → { laufend, halt: Promise|null, zu: Text|null }
const eintrag = (w) => {
  let e = welten.get(w);
  if (!e) welten.set(w, (e = { laufend: 0, halt: null, zu: null }));
  return e;
};
const aufraeumen = (w, e) => {
  if (!e.laufend && !e.halt && !e.zu && welten.get(w) === e) welten.delete(w);
};

export const speichertGerade = (welt) => (welten.get(welt)?.laufend ?? 0) > 0;

/**
 * Führt `fn` aus und zählt es mit; wartet vorher einen kurzen Halt ab, eine geschlossene Welt antwortet 503. Hochladen zählt nicht
 * (`zaehlen: false`): Es dauert lange und legt nur eine einzelne neue Datei an.
 */
export async function mitSchreibschutz(welt, fn, { zaehlen = true } = {}) {
  for (;;) {
    const e = eintrag(welt);
    if (e.zu) throw new HttpError(503, e.zu);
    if (!zaehlen) return fn();
    if (!e.halt) break;
    await e.halt;
  }
  const e = eintrag(welt);
  e.laufend++;
  try {
    return await fn();
  } finally {
    e.laufend--;
    aufraeumen(welt, e);
  }
}

/** Lässt neue Änderungen höchstens `ms` lang warten (nicht scheitern) → Funktion zum Freigeben */
export function anhalten(welt, ms) {
  const e = eintrag(welt);
  let frei;
  e.halt = new Promise((r) => (frei = r));
  let fertig = false;
  const loesen = () => {
    if (fertig) return;
    fertig = true;
    clearTimeout(uhr);
    e.halt = null;
    frei();
    aufraeumen(welt, e);
  };
  const uhr = setTimeout(loesen, ms);
  return loesen;
}

/** Wartet, bis in der Welt nichts mehr gespeichert wird → false, wenn das länger als `ms` dauert */
export async function warteAufRuhe(welt, ms) {
  const bis = Date.now() + ms;
  while (speichertGerade(welt)) {
    if (Date.now() > bis) return false;
    await new Promise((r) => setTimeout(r, 15));
  }
  return true;
}

/** Schließt die Welt für Änderungen (503 mit `grund`) und wartet laufende ab → Funktion zum Öffnen */
export async function schliessen(welt, grund, ms = 30_000) {
  const e = eintrag(welt);
  if (e.zu) throw new HttpError(409, e.zu);
  e.zu = grund;
  const oeffnen = () => {
    e.zu = null;
    aufraeumen(welt, e);
  };
  if (await warteAufRuhe(welt, ms)) return oeffnen;
  oeffnen();
  throw new HttpError(409, 'In der Welt wird gerade gespeichert oder hochgeladen. Bitte gleich noch einmal versuchen.');
}
