// Rümpfe von Anfragen lesen (P28): Größe je Route, Zeit, Speicher für alle zusammen und noch einmal die Rechte, denn zwischen dem
// Anfang einer langsamen Anfrage und ihrem Ende kann ein Konto gesperrt oder eine Mitspielleitung entfernt worden sein.
import { HttpError } from './basis.mjs';

const KB = 1024;
const MB = 1024 * KB;
/** Größte Rümpfe: übliche Anfragen; Karten, Dokumente, Vorlagen, Musiklisten; Bilder als data-URL und Export */
export const RUMPF = { normal: 256 * KB, text: 10 * MB, bild: 30 * MB };
/**
 * Arbeitsspeicher, den alle gerade bearbeiteten Rümpfe zusammen etwa belegen, und davon höchstens je Person. Gebucht wird von
 * den ersten Stücken bis zum Ende der Antwort. Rümpfe unter `KLEIN` kommen immer durch.
 */
const GESAMT_MAX = 300 * MB;
const PERSON_MAX = 160 * MB;
const KLEIN = MB;
/** So lange darf zwischen zwei Stücken nichts kommen (kürzer nur in den Prüfskripten) */
const STILL_MS = Number(process.env.YGGDRASIL_STILL_MS) || 30_000;
/** Langsamste erlaubte Leitung im Mittel, dazu eine feste Zugabe */
const JE_SEKUNDE = 32 * KB;
/** Tiefste Verschachtelung in JSON; tiefer bräche später das Schreiben oder Anzeigen der ganzen Welt */
const TIEFE_MAX = 100;

let unterwegs = 0;
const jePerson = new Map(); // Schlüssel der Person → Bytes
const gebuchte = new WeakMap(); // Anfrage → Bytes

function buchen(req, n) {
  const mehr = n - (gebuchte.get(req) ?? 0);
  if (mehr <= 0 || n <= KLEIN) return;
  const wer = req.person ?? '';
  const person = (jePerson.get(wer) ?? 0) + mehr;
  if (unterwegs + mehr > GESAMT_MAX || person > PERSON_MAX) throw new HttpError(503, 'Der Server nimmt gerade zu viel auf einmal entgegen. Bitte gleich noch einmal versuchen.', { 'Retry-After': '10' });
  unterwegs += mehr;
  jePerson.set(wer, person);
  gebuchte.set(req, n);
}
/** Nach der Antwort (index.mjs): Der Inhalt der Anfrage wird nicht mehr gebraucht */
export function rumpfFrei(req) {
  const n = gebuchte.get(req);
  if (!n) return;
  gebuchte.delete(req);
  unterwegs -= n;
  const wer = req.person ?? '';
  const rest = jePerson.get(wer) - n;
  if (rest > 0) jePerson.set(wer, rest);
  else jePerson.delete(wer);
}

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

/**
 * Vor `JSON.parse` aus den Bytes schätzen, wie viel Arbeitsspeicher das Ergebnis ungefähr braucht: Leere Objekte belegen ein
 * Vielfaches ihrer zwei Zeichen. Dazu, ob es zu tief verschachtelt ist.
 */
export function jsonAufwand(b) {
  let speicher = b.length;
  let tiefe = 0;
  let text = false;
  for (let i = 0; i < b.length; i++) {
    const c = b[i];
    if (text) {
      if (c === 92) i++;
      else if (c === 34) text = false;
    } else if (c === 34) {
      text = true;
      speicher += 16;
    } else if (c === 44) speicher += 12;
    else if (c === 91 || c === 123) {
      speicher += 56;
      if (++tiefe > TIEFE_MAX) return { speicher, zuTief: true };
    } else if (c === 93 || c === 125) tiefe--;
  }
  return { speicher, zuTief: false };
}

/** JSON-Objekt aus dem Rumpf; leer = {}. `max` begrenzt die Größe, größere Grenzen nennt die Route ausdrücklich. */
export async function readBody(req, max = RUMPF.normal) {
  const zuGross = () => new HttpError(413, 'Anfrage zu groß');
  const gemeldet = Number(req.headers['content-length'] || 0);
  if (gemeldet > max) throw zuGross();
  const seit = Date.now();
  const teile = [];
  let size = 0;
  for await (const c of stuecke(req, seit + 30_000 + ((gemeldet || max) / JE_SEKUNDE) * 1000)) {
    size += c.length;
    if (size > max) throw zuGross();
    buchen(req, size);
    teile.push(c);
  }
  await nochErlaubt(req, seit);
  if (!size) return {};
  const roh = Buffer.concat(teile);
  const { speicher, zuTief } = jsonAufwand(roh);
  if (zuTief) throw new HttpError(400, 'Die Daten sind zu tief verschachtelt.');
  if (speicher > PERSON_MAX) throw new HttpError(413, 'Die Daten bestehen aus zu vielen Einzelteilen. Bitte auf mehrere Einträge aufteilen.');
  buchen(req, speicher);
  let j;
  try {
    j = JSON.parse(roh.toString('utf8'));
  } catch {
    throw new HttpError(400, 'Ungültiges JSON');
  }
  if (!j || typeof j !== 'object' || Array.isArray(j)) throw new HttpError(400, 'Ungültige Anfrage');
  return j;
}
