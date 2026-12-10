// Zugangsschutz für den Betrieb im Netz (Server/NAS).
// Passwort aus WELTENBUCH_PASSWORT oder <Daten>/.zugang.json ({ "passwort": "scrypt$…" oder Klartext }).
// Eine Anmeldung setzt ein signiertes Cookie; der Schlüssel hängt am Passwort, ein neues Passwort meldet alle ab.
//
// Als Befehl: `npm run passwort -- <neues Passwort>` schreibt den scrypt-Hash nach <Daten>/.zugang.json.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_DIR, HttpError } from './store.mjs';

const DATEI = path.join(DATA_DIR, '.zugang.json');
const COOKIE = 'wb_zugang';
const LAUFZEIT_MS = 30 * 24 * 60 * 60 * 1000; // 30 Tage
const LOKAL = new Set(['127.0.0.1', 'localhost', '::1']);

/** Fehlversuche je Adresse: höchstens 10 in 15 Minuten. */
const SPERRE_MS = 15 * 60 * 1000;
const SPERRE_MAX = 10;
const fehlversuche = new Map(); // adresse -> { anzahl, seit }

let passwort = null; // { art: 'klartext' | 'scrypt', wert, salz?, hash? }
let schluessel = null;

function hashText(pw) {
  const salz = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salz, 32);
  return `scrypt$${salz.toString('base64url')}$${hash.toString('base64url')}`;
}

function lesePasswort(wert) {
  if (typeof wert !== 'string' || !wert) return null;
  const m = /^scrypt\$([\w-]+)\$([\w-]+)$/.exec(wert);
  if (m) return { art: 'scrypt', wert, salz: Buffer.from(m[1], 'base64url'), hash: Buffer.from(m[2], 'base64url') };
  return { art: 'klartext', wert };
}

/**
 * Lädt das Passwort und legt fest, ob der Schutz gilt: immer, wenn ein Passwort gesetzt ist
 * (auch hinter einem Reverse-Proxy auf demselben Rechner), und Pflicht, sobald der Host nicht lokal ist.
 */
export async function zugangLaden(host) {
  let quelle = null;
  if (process.env.WELTENBUCH_PASSWORT) {
    passwort = lesePasswort(process.env.WELTENBUCH_PASSWORT);
    quelle = 'Umgebungsvariable WELTENBUCH_PASSWORT';
  } else {
    try {
      const json = JSON.parse(await fs.readFile(DATEI, 'utf8'));
      passwort = lesePasswort(json.passwort);
      if (passwort) quelle = DATEI;
    } catch (err) {
      if (err.code !== 'ENOENT') throw new Error(`${DATEI} lässt sich nicht lesen: ${err.message}`);
    }
  }
  if (!passwort && !LOKAL.has(host)) {
    throw new Error(
      `Der Server soll auf ${host} lauschen, aber es ist kein Passwort gesetzt.\n` +
        `Setze WELTENBUCH_PASSWORT oder lege eines an mit: npm run passwort -- <Passwort>`,
    );
  }
  schluessel = passwort ? crypto.createHash('sha256').update('weltenbuch-zugang\0' + passwort.wert).digest() : null;
  return { schutz: !!passwort, quelle };
}

export function schutzAktiv() {
  return !!passwort;
}

function passwortStimmt(eingabe) {
  if (typeof eingabe !== 'string' || !passwort) return false;
  if (passwort.art === 'scrypt') {
    const hash = crypto.scryptSync(eingabe, passwort.salz, passwort.hash.length);
    return crypto.timingSafeEqual(hash, passwort.hash);
  }
  const a = crypto.createHash('sha256').update(eingabe).digest();
  const b = crypto.createHash('sha256').update(passwort.wert).digest();
  return crypto.timingSafeEqual(a, b);
}

function signatur(inhalt) {
  return crypto.createHmac('sha256', schluessel).update(inhalt).digest('base64url');
}

function cookiesLesen(req) {
  const aus = {};
  for (const teil of String(req.headers.cookie || '').split(';')) {
    const i = teil.indexOf('=');
    if (i > 0) aus[teil.slice(0, i).trim()] = teil.slice(i + 1).trim();
  }
  return aus;
}

/** Rolle aus dem Cookie ('dm') oder null. Ohne Schutz gilt jeder als DM. */
export function rolle(req) {
  if (!passwort) return 'dm';
  const wert = cookiesLesen(req)[COOKIE];
  if (!wert) return null;
  const [inhalt, sig] = wert.split('.');
  if (!inhalt || !sig) return null;
  const soll = Buffer.from(signatur(inhalt));
  const ist = Buffer.from(sig);
  if (soll.length !== ist.length || !crypto.timingSafeEqual(soll, ist)) return null;
  try {
    const { r, bis } = JSON.parse(Buffer.from(inhalt, 'base64url').toString('utf8'));
    if (typeof bis !== 'number' || bis < Date.now()) return null;
    return r === 'dm' ? 'dm' : null;
  } catch {
    return null;
  }
}

function sicher(req) {
  return req.socket.encrypted || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
}

function cookieSetzen(req, res, wert, maxAlterS) {
  const teile = [`${COOKIE}=${wert}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAlterS}`];
  if (sicher(req)) teile.push('Secure');
  res.setHeader('Set-Cookie', teile.join('; '));
}

function sperreAktiv(adresse) {
  const e = fehlversuche.get(adresse);
  if (!e) return false;
  if (Date.now() - e.seit > SPERRE_MS) {
    fehlversuche.delete(adresse);
    return false;
  }
  return e.anzahl >= SPERRE_MAX;
}

function fehlversuch(adresse) {
  const e = fehlversuche.get(adresse);
  if (!e || Date.now() - e.seit > SPERRE_MS) fehlversuche.set(adresse, { anzahl: 1, seit: Date.now() });
  else e.anzahl++;
}

/** /api/zugang: GET Stand, POST {passwort} anmelden, DELETE abmelden. */
export async function zugangRoute(req, res, send, readBody) {
  if (req.method === 'GET') {
    const r = rolle(req);
    return send(res, 200, { schutz: !!passwort, angemeldet: !!r, rolle: r });
  }
  if (req.method === 'POST') {
    if (!passwort) return send(res, 200, { schutz: false, angemeldet: true, rolle: 'dm' });
    const adresse = req.socket.remoteAddress || '?';
    if (sperreAktiv(adresse)) throw new HttpError(429, 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.');
    const { passwort: eingabe } = await readBody(req);
    if (!passwortStimmt(eingabe)) {
      fehlversuch(adresse);
      throw new HttpError(401, 'Passwort falsch');
    }
    fehlversuche.delete(adresse);
    const inhalt = Buffer.from(JSON.stringify({ r: 'dm', bis: Date.now() + LAUFZEIT_MS })).toString('base64url');
    cookieSetzen(req, res, `${inhalt}.${signatur(inhalt)}`, LAUFZEIT_MS / 1000);
    return send(res, 200, { schutz: true, angemeldet: true, rolle: 'dm' });
  }
  if (req.method === 'DELETE') {
    cookieSetzen(req, res, '', 0);
    return send(res, 200, { schutz: !!passwort, angemeldet: !passwort, rolle: passwort ? null : 'dm' });
  }
  throw new HttpError(405, 'Methode nicht erlaubt');
}

// Befehl: Passwort setzen
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const neu = process.argv[2];
  if (!neu) {
    console.error('Aufruf: npm run passwort -- <neues Passwort>');
    process.exit(1);
  }
  let json = {};
  try {
    json = JSON.parse(await fs.readFile(DATEI, 'utf8'));
  } catch {}
  json.passwort = hashText(neu);
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(DATEI, JSON.stringify(json, null, 2) + '\n', 'utf8');
  console.log(`Passwort gespeichert in ${DATEI} (als scrypt-Hash). Server neu starten, damit es gilt.`);
}
