// Zugangsschutz für den Betrieb im Netz (Server/NAS) und übers Internet (P18).
// Passwort aus YGGDRASIL_PASSWORT (früher WELTENBUCH_PASSWORT) oder <Daten>/.zugang.json ({ "passwort": "scrypt$…" oder Klartext }).
// Eine Anmeldung setzt ein signiertes Cookie. Der Signierschlüssel `geheim` liegt dauerhaft in .zugang.json, damit
// Anmeldungen einen Neustart überstehen (P18); „Alle Geräte abmelden“ würfelt ihn neu. Cookies der Spielleitung tragen
// einen Fingerabdruck des Passworts – ein neues Passwort meldet die Spielleitung überall ab.
//
// Mit Benutzerkonten (P23, konten.mjs) gilt dieses Passwort nicht mehr: Dann meldet man sich mit Name und Passwort an, und
// welche Welten offenstehen, entscheidet besitz.mjs. Cookies, Bremse, Spieler und Herkunftsprüfung bleiben hier.
//
// Als Befehl: `npm run passwort -- <neues Passwort>` schreibt den scrypt-Hash nach <Daten>/.zugang.json.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { schreibeDatei } from './dateien.mjs';
import { besucherAdresse, istLoopback, proxyKopf, vomProxy } from './proxy.mjs';
import { protokoll } from './protokoll.mjs';
import { fileURLToPath } from 'node:url';
import { DATA_DIR, HttpError } from './store.mjs';
import { spielerListe, spielerZumSchluessel, fingerabdruck } from './spieler.mjs';
import { KONTEN_DATEI, kontenAktiv, kontenAuffrischen, kontoAnmelden, kontoZurSitzung, registrierungArt } from './konten.mjs';

const DATEI = path.join(DATA_DIR, '.zugang.json');
const COOKIE = 'wb_zugang';
const LAUFZEIT_MS = 30 * 24 * 60 * 60 * 1000; // 30 Tage
const LOKAL = new Set(['127.0.0.1', 'localhost', '::1']);
/** Kürzestes Passwort, das der Assistent annimmt */
export const PASSWORT_MIN = 8;

/** Fehlversuche je Adresse: höchstens 10 in 15 Minuten; von außen zusammen höchstens 100. */
const SPERRE_MS = 15 * 60 * 1000;
const SPERRE_MAX = 10;
const AUSSEN_MAX = 100;
/** Bremse: nach jedem Fehlversuch wartet die Antwort länger (Grundwert × 2^(n−1), höchstens 8 s) */
const BREMSE_MS = Number(process.env.YGGDRASIL_BREMSE_MS ?? 400);
const fehlversuche = new Map(); // adresse -> { anzahl, seit }
let aussen = { anzahl: 0, seit: 0 };

let passwort = null; // { art: 'klartext' | 'scrypt', wert, salz?, hash? }
let passwortQuelle = null;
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

async function dateiLesen() {
  try {
    return JSON.parse(await fs.readFile(DATEI, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return {};
    // Den Text von JSON.parse nicht zeigen: Er zitiert den Inhalt, also Passwort-Hash und Signierschlüssel
    throw new Error(`${DATEI} lässt sich nicht lesen: ${err instanceof SyntaxError ? 'kein gültiges JSON' : err.message}`);
  }
}

async function dateiSchreiben(json) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await schreibeDatei(DATEI, JSON.stringify(json, null, 2) + '\n', { modus: 0o600 });
}

/** Fingerabdruck des Passworts im Cookie der Spielleitung */
const pwAbdruck = () => (passwort ? crypto.createHash('sha256').update('wb-dm\0' + passwort.wert).digest('base64url').slice(0, 16) : '');

/**
 * Lädt Passwort und Signierschlüssel und legt fest, ob der Schutz gilt: immer, wenn ein Passwort gesetzt ist
 * (auch hinter einem Reverse-Proxy oder Tunnel auf demselben Rechner), und Pflicht, sobald der Host nicht lokal ist.
 * `pflicht` (P25: im Container oder mit YGGDRASIL_PROXY) verlangt es auch bei lokalem Host.
 */
export async function zugangLaden(host, pflicht = '') {
  const json = await dateiLesen();
  // YGGDRASIL_PASSWORT, ersatzweise der alte Name WELTENBUCH_PASSWORT
  const envName = process.env.YGGDRASIL_PASSWORT ? 'YGGDRASIL_PASSWORT' : process.env.WELTENBUCH_PASSWORT ? 'WELTENBUCH_PASSWORT' : '';
  passwortQuelle = null;
  if (envName) {
    passwort = lesePasswort(process.env[envName]);
    passwortQuelle = `Umgebungsvariable ${envName}`;
  } else {
    passwort = lesePasswort(json.passwort);
    if (passwort) passwortQuelle = DATEI;
  }
  if (!passwort && !kontenAktiv() && (pflicht || !LOKAL.has(host))) {
    throw new Error(
      `${pflicht || `Der Server soll auf ${host} lauschen`}, aber es ist kein Passwort gesetzt.\n` +
        `Setze YGGDRASIL_PASSWORT oder lege eines an mit: npm run passwort -- <Passwort>\n` +
        `Oder richte gleich Benutzerkonten ein: npm run konten -- einrichten <Anmeldename>`,
    );
  }
  // Dauerhafter Signierschlüssel: Anmeldungen (auch die der Spieler ohne Passwort) überstehen den Neustart
  if (typeof json.geheim !== 'string' || json.geheim.length < 32) {
    json.geheim = crypto.randomBytes(32).toString('base64url');
    await dateiSchreiben(json);
  }
  schluessel = Buffer.from(json.geheim, 'base64url');
  if (kontenAktiv()) return { schutz: true, quelle: 'Benutzerkonten', kurz: false };
  return { schutz: !!passwort, quelle: passwortQuelle, kurz: passwort?.art === 'klartext' && passwort.wert.length < PASSWORT_MIN };
}

export function schutzAktiv() {
  return kontenAktiv() || !!passwort;
}

/** Für den Assistenten (P18): ist ein Passwort gesetzt, woher kommt es, darf der Assistent es setzen? */
export function schutzStand() {
  if (kontenAktiv()) return { passwort: true, quelle: 'Benutzerkonten', aenderbar: false, min: PASSWORT_MIN, konten: true };
  return { passwort: !!passwort, quelle: passwortQuelle, aenderbar: !String(passwortQuelle ?? '').startsWith('Umgebungsvariable'), min: PASSWORT_MIN };
}

/**
 * Setzt (oder ändert) das Passwort aus dem Assistenten und schreibt den Hash nach .zugang.json. Ab sofort gilt der Schutz;
 * alte Cookies der Spielleitung verlieren ihre Gültigkeit, Spieler bleiben angemeldet.
 */
export async function passwortSetzen(neu) {
  if (kontenAktiv()) throw new HttpError(409, 'Mit Benutzerkonten gibt es kein gemeinsames Passwort mehr. Jeder ändert seines im eigenen Konto.');
  if (!schutzStand().aenderbar) throw new HttpError(409, 'Das Passwort kommt aus einer Umgebungsvariable und lässt sich hier nicht ändern.');
  if (typeof neu !== 'string' || neu.length < PASSWORT_MIN) throw new HttpError(400, `Das Passwort braucht mindestens ${PASSWORT_MIN} Zeichen.`);
  if (neu.length > 200) throw new HttpError(400, 'Das Passwort ist zu lang.');
  const json = await dateiLesen();
  json.passwort = hashText(neu);
  await dateiSchreiben(json);
  passwort = lesePasswort(json.passwort);
  passwortQuelle = DATEI;
}

/** Würfelt den Signierschlüssel neu: alle Cookies (Spielleitung und Spieler) werden ungültig. */
export async function alleAbmelden() {
  const json = await dateiLesen();
  json.geheim = crypto.randomBytes(32).toString('base64url');
  await dateiSchreiben(json);
  schluessel = Buffer.from(json.geheim, 'base64url');
}

/** Stimmt das Passwort der Spielleitung? (Assistent: Passwort ändern) */
export const passwortPruefen = (eingabe) => passwortStimmt(eingabe);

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

/** Inhalt des signierten Cookies oder null (fehlt, verfälscht, abgelaufen). */
function cookieInhalt(req) {
  const wert = cookiesLesen(req)[COOKIE];
  if (!wert) return null;
  const [inhalt, sig] = wert.split('.');
  if (!inhalt || !sig) return null;
  const soll = Buffer.from(signatur(inhalt));
  const ist = Buffer.from(sig);
  if (soll.length !== ist.length || !crypto.timingSafeEqual(soll, ist)) return null;
  try {
    const j = JSON.parse(Buffer.from(inhalt, 'base64url').toString('utf8'));
    return typeof j.bis === 'number' && j.bis >= Date.now() ? j : null;
  } catch {
    return null;
  }
}

/**
 * Wer fragt an: { rolle: 'dm' }, { rolle: 'spieler', welt, spieler }, mit Benutzerkonten { rolle: 'konto', konto },
 * oder null (nicht angemeldet). Ein Konto ist noch keine Spielleitung: Das entscheidet `weltZugriff` je Welt.
 * Ohne Passwort gilt jeder als DM, außer er hat sich mit einem Einladungslink als Spieler angemeldet.
 * Spieler-Cookies gelten nur, solange es den Spieler mit demselben Schlüssel noch gibt und er nicht gesperrt ist.
 */
export async function sitzung(req) {
  await kontenAuffrischen();
  const c = cookieInhalt(req);
  if (c?.r === 'spieler' && typeof c.w === 'string' && typeof c.s === 'string') {
    try {
      const s = (await spielerListe(c.w)).find((x) => x.id === c.s);
      if (s && !s.gesperrt && fingerabdruck(s.schluessel) === c.k) return { rolle: 'spieler', welt: c.w, spieler: s };
    } catch {
      /* Welt gibt es nicht mehr */
    }
  }
  if (kontenAktiv()) {
    const konto = c?.r === 'konto' ? kontoZurSitzung(c.k, c.v) : null;
    return konto && { rolle: 'konto', konto };
  }
  if (!passwort) return { rolle: 'dm' };
  return c?.r === 'dm' && c.p === pwAbdruck() ? { rolle: 'dm' } : null;
}

/** Stand für GET/POST /api/zugang (ohne den Schlüssel des Spielers). */
export function zugangStand(s) {
  const allgemein = { schutz: schutzAktiv(), konten: kontenAktiv(), ...(kontenAktiv() ? { registrierung: registrierungArt() } : {}) };
  if (!s) return { ...allgemein, angemeldet: false, rolle: null };
  if (s.rolle === 'dm') return { ...allgemein, angemeldet: true, rolle: 'dm' };
  if (s.rolle === 'konto') {
    const { id, name, anzeige, admin } = s.konto;
    return { ...allgemein, angemeldet: true, rolle: 'dm', konto: { id, name, anzeige, admin: !!admin } };
  }
  const { id, name, charakter } = s.spieler;
  return { ...allgemein, angemeldet: true, rolle: 'spieler', welt: s.welt, id, name, ...(charakter ? { charakter } : {}) };
}

// ---------- Wer fragt an: direkt, über Tunnel/Proxy, von außen (P18) ----------

/** Kopfzeilen, die ein Tunnel oder Proxy auf demselben Rechner setzt (cloudflared, tailscale serve, nginx …) */
const WEITERGELEITET = ['cf-connecting-ip', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-real-ip', 'tailscale-user-login', 'forwarded'];

/**
 * Kam die Anfrage über einen Tunnel/Proxy oder aus dem Netz? Alles, was nicht direkt von diesem Rechner kommt, ist „außen“,
 * auch ein vertrauenswürdiger Proxy (P25): Vertrauen heißt nur, dass seine Weiterleitungs-Köpfe gelten (proxy.mjs).
 */
export function vonAussen(req) {
  if (!istLoopback(req.socket.remoteAddress)) return true;
  return WEITERGELEITET.some((k) => req.headers[k] !== undefined);
}

/** HTTPS? Direkt verschlüsselt oder `X-Forwarded-Proto: https` vom vertrauenswürdigen Proxy (nicht von irgendwem im Netz). */
export function sicher(req) {
  if (req.socket.encrypted) return true;
  return proxyKopf(req, 'x-forwarded-proto') === 'https';
}

const LOKALER_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

/** Hosts der eigenen Adressen von außen (Tunnel, Tailscale) – falls ein Proxy den Host-Kopf umschreibt (internet.mjs setzt sie) */
let vertrauteHosts = () => [];
export function vertrauteHostsSetzen(fn) {
  vertrauteHosts = fn;
}

/**
 * Prüft jede Anfrage, bevor sie irgendwo ankommt (P18):
 * - Ohne Passwort nur direkt von diesem Rechner und nur mit Host localhost/127.0.0.1 – ein Tunnel ohne Passwort hätte
 *   sonst jeden Besucher zur Spielleitung gemacht, und fremde Seiten kämen per DNS-Rebinding an die Daten.
 * - Ändernde Anfragen (POST/PUT/PATCH/DELETE) nur von der eigenen Seite: `Origin` muss zum Host passen (CSRF).
 */
export function anfragePruefen(req) {
  const host = String(req.headers.host || '').toLowerCase();
  if (!schutzAktiv()) {
    if (vonAussen(req)) throw new HttpError(403, 'Ohne Passwort ist Yggdrasil nur auf diesem Rechner erreichbar.');
    if (!LOKALER_HOST.test(host)) throw new HttpError(403, 'Unbekannte Adresse – ohne Passwort nur über localhost erreichbar.');
  }
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return;
  const origin = req.headers.origin;
  if (origin !== undefined) {
    let ok = false;
    try {
      const u = new URL(String(origin));
      const o = u.host.toLowerCase();
      // Manche Proxys hängen den Standardport an den Host an, der Browser lässt ihn im Origin weg
      const gleich = (h) => !!h && (h === o || h === `${o}:${u.protocol === 'https:' ? 443 : 80}`);
      ok = gleich(host) || gleich(proxyKopf(req, 'x-forwarded-host')) || (vomProxy(req) && vertrauteHosts().includes(o));
    } catch {
      ok = false; // „null“ (Sandbox, Datei) oder Unsinn
    }
    if (!ok) throw new HttpError(403, 'Anfrage von einer fremden Seite abgelehnt.');
  } else if (req.headers['sec-fetch-site'] === 'cross-site') {
    throw new HttpError(403, 'Anfrage von einer fremden Seite abgelehnt.');
  }
}

function cookieSetzen(req, res, wert, maxAlterS) {
  // HttpOnly: kein Skript liest es; SameSite=Lax: fremde Seiten schicken es bei Formularen/Fetch nicht mit;
  // Secure, sobald die Seite über HTTPS läuft (Tunnel, tailscale serve)
  const teile = [`${COOKIE}=${wert}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAlterS}`];
  if (sicher(req)) teile.push('Secure');
  res.setHeader('Set-Cookie', teile.join('; '));
}

// ---------- Bremse gegen Raten ----------

function sperreAktiv(adresse, vonDraussen) {
  const jetzt = Date.now();
  if (jetzt - aussen.seit > SPERRE_MS) aussen = { anzahl: 0, seit: jetzt };
  if (vonDraussen && aussen.anzahl >= AUSSEN_MAX) return true;
  const e = fehlversuche.get(adresse);
  if (!e) return false;
  if (jetzt - e.seit > SPERRE_MS) {
    fehlversuche.delete(adresse);
    return false;
  }
  return e.anzahl >= SPERRE_MAX;
}

function fehlversuchZaehlen(adresse, vonDraussen) {
  let e = fehlversuche.get(adresse);
  if (!e || Date.now() - e.seit > SPERRE_MS) fehlversuche.set(adresse, (e = { anzahl: 1, seit: Date.now() }));
  else e.anzahl++;
  if (vonDraussen) aussen.anzahl++;
  if (fehlversuche.size > 10000) fehlversuche.delete(fehlversuche.keys().next().value); // Speicher begrenzen
  protokoll(`Anmeldung fehlgeschlagen von ${adresse} (${e.anzahl}. Versuch)${e.anzahl === SPERRE_MAX ? ', 15 Minuten gesperrt' : ''}`);
}

/** Wartet, je mehr Fehlversuche, desto länger. */
async function bremsen(adresse) {
  const ms = Math.min(BREMSE_MS * 2 ** ((fehlversuche.get(adresse)?.anzahl ?? 1) - 1), 8000);
  if (ms > 0) await new Promise((r) => setTimeout(r, ms));
}

export function cookieAusstellen(req, res, inhalt) {
  const roh = Buffer.from(JSON.stringify({ ...inhalt, bis: Date.now() + LAUFZEIT_MS })).toString('base64url');
  cookieSetzen(req, res, `${roh}.${signatur(roh)}`, LAUFZEIT_MS / 1000);
}

/** Cookie der Spielleitung neu ausstellen (nach Passwort setzen oder „Alle abmelden“, damit dieser Tab angemeldet bleibt). */
export const dmCookieAusstellen = (req, res) => cookieAusstellen(req, res, { r: 'dm', p: pwAbdruck() });
/** Cookie eines Benutzerkontos; `v` wechselt mit Passwort, Sperre und „Alle Geräte abmelden“ */
export const kontoCookieAusstellen = (req, res, konto) => cookieAusstellen(req, res, { r: 'konto', k: konto.id, v: konto.sitzung });
export const cookieLoeschen = (req, res) => cookieSetzen(req, res, '', 0);

/**
 * Prüfung, die sich zum Raten eignet (Passwort, Einladungsschlüssel): `fn` läuft nur, wenn die Adresse nicht gesperrt ist.
 * Liefert sie { raten: true, … }, zählt das als Fehlversuch, und die Antwort kommt später.
 */
export async function mitBremse(req, fn) {
  const adresse = besucherAdresse(req);
  const draussen = vonAussen(req);
  // Laufende Prüfungen zählen mit, sonst käme man mit vielen gleichzeitigen Anfragen an der Sperre vorbei
  const offen = laufend.get(adresse) ?? 0;
  if (sperreAktiv(adresse, draussen) || offen + (fehlversuche.get(adresse)?.anzahl ?? 0) >= SPERRE_MAX)
    throw new HttpError(429, 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.');
  laufend.set(adresse, offen + 1);
  let r;
  try {
    r = await fn();
    if (r?.raten) fehlversuchZaehlen(adresse, draussen);
  } finally {
    const n = laufend.get(adresse) - 1;
    n > 0 ? laufend.set(adresse, n) : laufend.delete(adresse);
  }
  if (r?.raten) await bremsen(adresse);
  return r;
}
const laufend = new Map(); // Adresse -> Anzahl gerade laufender Prüfungen
/** Nach einer gelungenen Anmeldung zählt die Adresse wieder von vorn */
const bremseLoesen = (req) => fehlversuche.delete(besucherAdresse(req));

const EINLADUNG_FEHLER = {
  abgelaufen: 'Dieser Einladungslink ist abgelaufen – bitte bei der Spielleitung einen neuen holen.',
  gesperrt: 'Dieser Einladungslink wurde gesperrt – bitte bei der Spielleitung melden.',
  ungueltig: 'Einladungslink ungültig – bitte bei der Spielleitung einen neuen holen.',
};

/**
 * /api/zugang: GET Stand, POST anmelden – { passwort } als Spielleitung, mit Benutzerkonten { name, passwort }, oder { welt, schluessel } aus dem
 * Einladungslink als Spieler –, DELETE abmelden.
 */
export async function zugangRoute(req, res, send, readBody) {
  if (req.method === 'GET') return send(res, 200, zugangStand(await sitzung(req)));
  if (req.method === 'POST') {
    let body;
    const r = await mitBremse(req, async () => {
      body = await readBody(req, 16 * 1024);
      if (body.schluessel !== undefined) {
        const { spieler, grund } = await spielerZumSchluessel(body.welt, body.schluessel);
        // Abgelaufene und gesperrte Links sind kein Raten
        return spieler ? { spieler } : { fehler: EINLADUNG_FEHLER[grund] ?? EINLADUNG_FEHLER.ungueltig, raten: grund === 'ungueltig' };
      }
      if (kontenAktiv()) return kontoAnmelden(body.name, body.passwort);
      if (!passwort || passwortStimmt(body.passwort)) return { dm: true };
      return { fehler: 'Passwort falsch', raten: true };
    });
    if (r.fehler) throw new HttpError(r.status ?? 401, r.fehler);
    if (r.spieler) {
      bremseLoesen(req);
      cookieAusstellen(req, res, { r: 'spieler', w: body.welt, s: r.spieler.id, k: fingerabdruck(r.spieler.schluessel) });
      return send(res, 200, zugangStand({ rolle: 'spieler', welt: body.welt, spieler: r.spieler }));
    }
    if (r.konto) {
      bremseLoesen(req);
      kontoCookieAusstellen(req, res, r.konto);
      return send(res, 200, zugangStand({ rolle: 'konto', konto: r.konto }));
    }
    if (passwort) {
      bremseLoesen(req);
      dmCookieAusstellen(req, res);
    }
    return send(res, 200, zugangStand({ rolle: 'dm' }));
  }
  if (req.method === 'DELETE') {
    cookieLoeschen(req, res);
    return send(res, 200, zugangStand(schutzAktiv() ? null : { rolle: 'dm' }));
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
  if (await fs.access(KONTEN_DATEI).then(() => true, () => false)) {
    console.error('Benutzerkonten sind eingeschaltet, ein gemeinsames Passwort gibt es nicht mehr.\nPasswort eines Kontos zurücksetzen: npm run konten -- passwort <Anmeldename>');
    process.exit(1);
  }
  const json = await dateiLesen().catch(() => ({}));
  json.passwort = hashText(neu);
  await dateiSchreiben(json);
  console.log(`Passwort gespeichert in ${DATEI} (als scrypt-Hash). Server neu starten, damit es gilt.`);
}
