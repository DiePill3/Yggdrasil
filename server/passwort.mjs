// Passwörter der Benutzerkonten (P23): scrypt mit eigenem Salz, außerhalb des Hauptfadens gerechnet und höchstens zwei
// gleichzeitig (je Berechnung rund 32 MB), damit viele Anmeldeversuche den Server nicht lahmlegen.
import crypto from 'node:crypto';
import { HttpError } from './basis.mjs';

/** Kürzestes und längstes Passwort eines Kontos */
export const KONTO_PASSWORT_MIN = 10;
export const KONTO_PASSWORT_MAX = 200;

const N = 2 ** 15;
const R = 8;
const P = 3;
const GLEICHZEITIG = 2;
const WARTEND_MAX = 40;

let laufend = 0;
const warteschlange = [];
/** `vorrang` (P27): bekannte Geräte warten nicht hinter einer Flut fremder Versuche */
export async function mitPlatz(fn, vorrang = false) {
  if (laufend >= GLEICHZEITIG) {
    if (warteschlange.length >= (vorrang ? 2 : 1) * WARTEND_MAX) throw new HttpError(503, 'Gerade sind zu viele Anmeldungen unterwegs. Bitte gleich noch einmal versuchen.', { 'Retry-After': '5' });
    await new Promise((weiter) => (vorrang ? warteschlange.unshift(weiter) : warteschlange.push(weiter))); // der Platz wird direkt weitergereicht
  } else laufend++;
  try {
    return await fn();
  } finally {
    const naechster = warteschlange.shift();
    if (naechster) naechster();
    else laufend--;
  }
}

const rechnen = (pw, salz, laenge, n, r, p) =>
  new Promise((ok, nein) =>
    crypto.scrypt(pw.normalize('NFKC'), salz, laenge, { N: n, r, p, maxmem: 256 * n * r }, (err, hash) => (err ? nein(err) : ok(hash))),
  );

const alsText = (salz, hash) => `scrypt$${N}$${R}$${P}$${salz.toString('base64url')}$${hash.toString('base64url')}`;

export function passwortHashen(pw) {
  const salz = crypto.randomBytes(16);
  return mitPlatz(async () => alsText(salz, await rechnen(pw, salz, 32, N, R, P)));
}

/** Hash, zu dem kein Passwort passt: Die Anmeldung mit unbekanntem Namen rechnet damit genauso lange wie mit bekanntem. */
const ATTRAPPE = alsText(crypto.randomBytes(16), crypto.randomBytes(32));

/** Stimmt das Passwort? Rechnet immer, auch ohne gespeicherten Hash oder bei unsinniger Eingabe. */
export async function passwortVergleichen(eingabe, gespeichert, vorrang) {
  const brauchbar = typeof eingabe === 'string' && eingabe.length <= KONTO_PASSWORT_MAX && !!gespeichert;
  const m = /^scrypt\$(\d+)\$(\d+)\$(\d+)\$([\w-]+)\$([\w-]+)$/.exec(brauchbar ? gespeichert : ATTRAPPE) ?? /^scrypt\$(\d+)\$(\d+)\$(\d+)\$([\w-]+)\$([\w-]+)$/.exec(ATTRAPPE);
  const soll = Buffer.from(m[5], 'base64url');
  const ist = await mitPlatz(() => rechnen(brauchbar ? eingabe : 'x', Buffer.from(m[4], 'base64url'), soll.length, Number(m[1]), Number(m[2]), Number(m[3])), vorrang);
  return crypto.timingSafeEqual(soll, ist) && brauchbar;
}

/** Wirft mit einer Erklärung, wenn das neue Passwort nicht taugt. */
export function passwortZulaessig(pw, name = '') {
  if (typeof pw !== 'string' || pw.length < KONTO_PASSWORT_MIN) throw new HttpError(400, `Das Passwort braucht mindestens ${KONTO_PASSWORT_MIN} Zeichen.`);
  if (pw.length > KONTO_PASSWORT_MAX) throw new HttpError(400, 'Das Passwort ist zu lang.');
  if (new Set(pw).size < 4) throw new HttpError(400, 'Das Passwort besteht aus zu wenigen verschiedenen Zeichen.');
  if (name && pw.toLowerCase().replace(name.toLowerCase(), '').length < 6) throw new HttpError(400, 'Das Passwort ist dem Anmeldenamen zu ähnlich.');
}
