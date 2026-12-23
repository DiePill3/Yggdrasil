// Rümpfe von Anfragen lesen (P28): Größe je Route, Zeit, Speicher für alle zusammen und noch einmal die Rechte, denn zwischen dem
// Anfang einer langsamen Anfrage und ihrem Ende kann ein Konto gesperrt oder eine Mitspielleitung entfernt worden sein.
import { HttpError } from './basis.mjs';

const KB = 1024;
const MB = 1024 * KB;
/** Größte Rümpfe: übliche Anfragen; Karten, Dokumente, Vorlagen, Musiklisten; Bilder als data-URL und Export */
export const RUMPF = { normal: 256 * KB, text: 10 * MB, bild: 30 * MB };
/** Alle gerade gelesenen Rümpfe über 256 kB zusammen; kleine kommen immer durch */
const GESAMT_MAX = 200 * MB;
/** So lange darf zwischen zwei Stücken nichts kommen (kürzer nur in den Prüfskripten) */
const STILL_MS = Number(process.env.YGGDRASIL_STILL_MS) || 30_000;
/** Langsamste erlaubte Leitung im Mittel, dazu eine feste Zugabe */
const JE_SEKUNDE = 32 * KB;
/** Tiefste Verschachtelung in JSON; tiefer bräche später das Schreiben oder Anzeigen der ganzen Welt */
const TIEFE_MAX = 100;

let unterwegs = 0;

/**
 * Die Stücke eines Rumpfs, solange der Besucher weitersendet; sonst 408. `bis` = spätester Zeitpunkt (ms).
 * Beim Ablehnen bleibt die Verbindung offen, damit der Grund ankommt (fehlerSenden).
 */
export async function* stuecke(strom, bis = Infinity) {
  const it = strom.iterator ? strom.iterator({ destroyOnReturn: false }) : strom[Symbol.asyncIterator]();
  for (;;) {
    let uhr;
    const zuLangsam = new Promise((_ok, nein) => {
      uhr = setTimeout(() => nein(new HttpError(408, 'Die Übertragung ist stehen geblieben oder zu langsam. Bitte noch einmal versuchen.')), Math.max(0, Math.min(STILL_MS, bis - Date.now())));
    });
    let r;
    try {
      const naechstes = it.next();
      naechstes.catch(() => {}); // nach einem 408 fragt niemand mehr danach
      r = await Promise.race([naechstes, zuLangsam]);
    } finally {
      clearTimeout(uhr);
    }
    if (r.done) return;
    yield r.value;
  }
}

/** Prüft nach einer langsamen Übertragung Anmeldung und Rechte noch einmal (`req.nachpruefen` setzt handleApi) */
export async function nochErlaubt(req, seit) {
  if (Date.now() - seit > 200) await req.nachpruefen?.();
}

/** Verschachtelung in den Bytes zählen, ohne sie zu lesen: Klammern außerhalb von Texten */
function zuTief(b) {
  let tiefe = 0;
  let text = false;
  for (let i = 0; i < b.length; i++) {
    const c = b[i];
    if (text) {
      if (c === 92) i++;
      else if (c === 34) text = false;
    } else if (c === 34) text = true;
    else if (c === 91 || c === 123) {
      if (++tiefe > TIEFE_MAX) return true;
    } else if (c === 93 || c === 125) tiefe--;
  }
  return false;
}

/** JSON-Objekt aus dem Rumpf; leer = {}. `max` begrenzt die Größe, größere Grenzen nennt die Route ausdrücklich. */
export async function readBody(req, max = RUMPF.normal) {
  const zuGross = () => new HttpError(413, 'Anfrage zu groß');
  const gemeldet = Number(req.headers['content-length'] || 0);
  if (gemeldet > max) throw zuGross();
  const seit = Date.now();
  const teile = [];
  let size = 0;
  let gebucht = 0;
  const buchen = (n) => {
    if (n <= gebucht || n <= RUMPF.normal) return;
    if (unterwegs + n - gebucht > GESAMT_MAX) throw new HttpError(503, 'Der Server nimmt gerade zu viel auf einmal entgegen. Bitte gleich noch einmal versuchen.', { 'Retry-After': '10' });
    unterwegs += n - gebucht;
    gebucht = n;
  };
  try {
    for await (const c of stuecke(req, seit + 30_000 + ((gemeldet || max) / JE_SEKUNDE) * 1000)) {
      size += c.length;
      if (size > max) throw zuGross();
      buchen(size);
      teile.push(c);
    }
    await nochErlaubt(req, seit);
    if (!size) return {};
    const roh = Buffer.concat(teile);
    if (zuTief(roh)) throw new HttpError(400, 'Die Daten sind zu tief verschachtelt.');
    let j;
    try {
      j = JSON.parse(roh.toString('utf8'));
    } catch {
      throw new HttpError(400, 'Ungültiges JSON');
    }
    if (!j || typeof j !== 'object' || Array.isArray(j)) throw new HttpError(400, 'Ungültige Anfrage');
    return j;
  } finally {
    unterwegs -= gebucht;
  }
}
