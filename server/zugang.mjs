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
import { mitPlatz } from './passwort.mjs';
import { spielerListe, spielerZumSchluessel, fingerabdruck } from './spieler.mjs';
import { KONTEN_DATEI, anmeldungMerken, kontenAktiv, kontenAuffrischen, kontoAnmelden, kontoMitId, kontoMitName, kontoZurSitzung, nameNormal, registrierungGilt, zustimmungOffen } from './konten.mjs';
import { adressNetz, adresseGekuerzt, bremsen, versuch } from './bremse.mjs';
import { vorgang } from './vorgaenge.mjs';
import { jetzt } from './uhr.mjs';

const DATEI = path.join(DATA_DIR, '.zugang.json');
const COOKIE = 'wb_zugang';
export const COOKIE_TAGE = 30;
const LAUFZEIT_MS = COOKIE_TAGE * 24 * 60 * 60 * 1000;
const LOKAL = new Set(['127.0.0.1', 'localhost', '::1']);
/** Kürzestes Passwort, das der Assistent annimmt */
export const PASSWORT_MIN = 8;

/** Bremse: nach jedem Fehlversuch wartet die Antwort länger (Grundwert × 2^(n−1), höchstens 8 s); Grenzen in bremse.mjs */
const BREMSE_MS = Number(process.env.YGGDRASIL_BREMSE_MS ?? 400);

/** Gerätekennung (P27): Dieser Browser hat sich hier schon einmal angemeldet. Sie öffnet nichts, zählt Fehlversuche aber für sich. */
const GERAET = 'wb_geraet';
export const GERAET_TAGE = 180;
const GERAET_MS = GERAET_TAGE * 24 * 60 * 60 * 1000;

let passwort = null; // { art: 'klartext' | 'scrypt', wert, salz?, hash? }
let passwortQuelle = null;
let schluessel = null;

/** Außerhalb des Hauptfadens und mit begrenzter Zahl zugleich (passwort.mjs), sonst stünde bei vielen Versuchen der ganze Server still */
const rechnen = (pw, salz, laenge) => mitPlatz(() => new Promise((ok, nein) => crypto.scrypt(pw, salz, laenge, (err, hash) => (err ? nein(err) : ok(hash)))));

async function hashText(pw) {
  const salz = crypto.randomBytes(16);
  const hash = await rechnen(pw, salz, 32);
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
  json.passwort = await hashText(neu);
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

async function passwortStimmt(eingabe) {
  if (typeof eingabe !== 'string' || eingabe.length > 200 || !passwort) return false;
  if (passwort.art === 'scrypt') {
    const soll = passwort; // kann sich während des Rechnens ändern
    return crypto.timingSafeEqual(await rechnen(eingabe, soll.salz, soll.hash.length), soll.hash);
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
function cookieInhalt(req, name = COOKIE) {
  const wert = cookiesLesen(req)[name];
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
export async function zugangStand(s) {
  const allgemein = { schutz: schutzAktiv(), konten: kontenAktiv(), ...(kontenAktiv() ? { registrierung: await registrierungGilt() } : {}) };
  if (!s) return { ...allgemein, angemeldet: false, rolle: null };
  if (s.rolle === 'dm') return { ...allgemein, angemeldet: true, rolle: 'dm' };
  if (s.rolle === 'konto') {
    const { id, name, anzeige, admin } = s.konto;
    const neu = await zustimmungOffen(s.konto); // neue Fassung der Regeln (P29): fragt die Oberfläche, ohne etwas zu sperren
    return { ...allgemein, angemeldet: true, rolle: 'dm', konto: { id, name, anzeige, admin: !!admin, ...(neu ? { zustimmen: neu } : {}) } };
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
  } else if (['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'])) {
    // „same-site“ ist eine andere Unterdomain: auf dem NAS oft ein ganz anderes Programm (P28)
    throw new HttpError(403, 'Anfrage von einer fremden Seite abgelehnt.');
  }
}

function cookieSetzen(req, res, wert, maxAlterS, name = COOKIE) {
  // HttpOnly: kein Skript liest es; SameSite=Lax: fremde Seiten schicken es bei Formularen/Fetch nicht mit;
  // Secure, sobald die Seite über HTTPS läuft (Tunnel, tailscale serve)
  const teile = [`${name}=${wert}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAlterS}`];
  if (sicher(req)) teile.push('Secure');
  const andere = [res.getHeader('Set-Cookie') ?? []].flat().filter((c) => !String(c).startsWith(name + '='));
  res.setHeader('Set-Cookie', [...andere, teile.join('; ')]);
}

export function cookieAusstellen(req, res, inhalt) {
  cookieSetzen(req, res, signiert({ ...inhalt, bis: Date.now() + LAUFZEIT_MS }), LAUFZEIT_MS / 1000);
}
function signiert(inhalt) {
  const roh = Buffer.from(JSON.stringify(inhalt)).toString('base64url');
  return `${roh}.${signatur(roh)}`;
}

/** Cookie der Spielleitung neu ausstellen (nach Passwort setzen oder „Alle abmelden“, damit dieser Tab angemeldet bleibt). */
export const dmCookieAusstellen = (req, res) => cookieAusstellen(req, res, { r: 'dm', p: pwAbdruck() });
/** Cookie eines Benutzerkontos; `v` wechselt mit Passwort, Sperre und „Alle Geräte abmelden“ */
export const kontoCookieAusstellen = (req, res, konto) => {
  anmeldungMerken(konto);
  cookieAusstellen(req, res, { r: 'konto', k: konto.id, v: konto.sitzung });
  geraetMerken(req, res, konto.id);
};
export const cookieLoeschen = (req, res) => cookieSetzen(req, res, '', 0);

// ---------- Bremse gegen Raten (Regeln in bremse.mjs) ----------

/** Schlüssel fürs Zählen, wenn sich dieser Browser an `ziel` (Konto-ID oder 'dm') schon einmal angemeldet hat, sonst undefined */
function bekanntesGeraet(req, ziel) {
  const c = ziel && cookieInhalt(req, GERAET);
  return c?.r === 'geraet' && Array.isArray(c.k) && c.k.includes(ziel) ? `${c.g}:${ziel}` : undefined;
}
function geraetMerken(req, res, ziel) {
  const c = cookieInhalt(req, GERAET);
  const alt = c?.r === 'geraet' && Array.isArray(c.k) ? c : { g: crypto.randomBytes(12).toString('base64url'), k: [] };
  const roh = signiert({ r: 'geraet', g: alt.g, k: [ziel, ...alt.k.filter((x) => x !== ziel)].slice(0, 5), bis: Date.now() + GERAET_MS });
  cookieSetzen(req, res, roh, GERAET_MS / 1000, GERAET);
}

/** Meldungen über gesperrte Adressen höchstens so oft je Viertelstunde ins Protokoll der Verwaltung */
const MELDUNGEN_MAX = 20;
let meldungen = { anzahl: 0, seit: 0 };
function melden(r, adresse, ziel) {
  if (jetzt() - meldungen.seit > 15 * 60_000) meldungen = { anzahl: 0, seit: jetzt() };
  if (r.gesperrt && meldungen.anzahl++ < MELDUNGEN_MAX) void vorgang('raten-adresse', { text: adresseGekuerzt(adresse) });
  if (r.viele) void vorgang('raten-viele');
  if (r.zielNeu && kontoMitId(ziel)) void vorgang('raten-konto', { wen: ziel });
}

/**
 * Prüfung, die sich zum Raten eignet (Passwort, Einladungsschlüssel): `fn` läuft nur, wenn hier noch geraten werden darf.
 * Liefert sie { raten: true, … }, zählt das als Fehlversuch, und die Antwort kommt später.
 * `ziel` = Konto, um das es geht; `geraet` = eigener Zähler für ein bekanntes Gerät oder eine offene Sitzung.
 */
export async function mitBremse(req, fn, { ziel, geraet } = {}) {
  const adresse = besucherAdresse(req);
  const v = versuch({ adresse, aussen: vonAussen(req), ziel, geraet });
  let r;
  let anzahl = 0;
  try {
    r = await fn();
    if (r?.raten) {
      const f = v.fehlschlag();
      anzahl = f.anzahl;
      protokoll(`Anmeldung fehlgeschlagen von ${adresse} (${anzahl}. Versuch)${f.gesperrt ? ', 15 Minuten gesperrt' : ''}`);
      melden(f, adresse, ziel);
    } else if (!r?.fehler) v.gelungen();
  } finally {
    v.ende();
  }
  const ms = anzahl ? Math.min(BREMSE_MS * 2 ** (anzahl - 1), 8000) : 0;
  if (ms > 0) await new Promise((fertig) => setTimeout(fertig, ms));
  return r;
}
/** Eigener Zähler für jemanden, der angemeldet ist: Raten an derselben Adresse sperrt ihn nicht aus */
export const sitzungsZaehler = (req, konto) => `sitzung:${konto?.id ?? 'dm'}:${besucherAdresse(req)}`;

/** Anfragebremse je Besucheradresse; Anfragen direkt von diesem Rechner sind ausgenommen */
export function adresseBremsen(req, art = 'adresse') {
  if (vonAussen(req)) bremsen(art, adressNetz(besucherAdresse(req)));
}
/** Wer fragt an, als Schlüssel der Zähler */
export const personSchluessel = (req, wer) =>
  wer.rolle === 'spieler' ? `s:${wer.welt}/${wer.spieler.id}` : wer.konto ? `k:${wer.konto.id}` : `dm:${adressNetz(besucherAdresse(req))}`;
/** Anfragebremse je Person */
export function personBremsen(req, wer, art = 'person') {
  if (vonAussen(req)) bremsen(art, personSchluessel(req, wer));
}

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
  if (req.method === 'GET') {
    const s = await sitzung(req);
    if (s?.konto) anmeldungMerken(s.konto);
    return send(res, 200, await zugangStand(s));
  }
  if (req.method === 'POST') {
    const body = await readBody(req, 16 * 1024);
    let r;
    let ziel = 'dm';
    if (body.schluessel !== undefined) {
      const { spieler, grund } = await spielerZumSchluessel(body.welt, body.schluessel);
      // Ein gültiger Schlüssel ist nicht zu erraten: Er gilt auch, wenn an dieser Adresse gerade jemand rät. Abgelaufen und gesperrt ist kein Raten.
      if (spieler) r = { spieler };
      else {
        const fehler = EINLADUNG_FEHLER[grund] ?? EINLADUNG_FEHLER.ungueltig;
        r = grund === 'ungueltig' ? await mitBremse(req, async () => ({ fehler, raten: true })) : { fehler };
      }
    } else {
      if (kontenAktiv()) ziel = kontoMitName(body.name)?.id ?? 'name:' + nameNormal(body.name).slice(0, 40);
      const geraet = bekanntesGeraet(req, ziel);
      if (!geraet) adresseBremsen(req, 'anmelden');
      r = await mitBremse(
        req,
        async () => {
          if (kontenAktiv()) return kontoAnmelden(body.name, body.passwort, !!geraet);
          if (!passwort || (await passwortStimmt(body.passwort))) return { dm: true };
          return { fehler: 'Passwort falsch', raten: true };
        },
        { ziel, geraet },
      );
    }
    if (r.fehler) throw new HttpError(r.status ?? 401, r.fehler);
    if (r.spieler) {
      cookieAusstellen(req, res, { r: 'spieler', w: body.welt, s: r.spieler.id, k: fingerabdruck(r.spieler.schluessel) });
      return send(res, 200, await zugangStand({ rolle: 'spieler', welt: body.welt, spieler: r.spieler }));
    }
    if (r.konto) {
      kontoCookieAusstellen(req, res, r.konto);
      return send(res, 200, await zugangStand({ rolle: 'konto', konto: r.konto }));
    }
    if (passwort) {
      dmCookieAusstellen(req, res);
      geraetMerken(req, res, 'dm');
    }
    return send(res, 200, await zugangStand({ rolle: 'dm' }));
  }
  if (req.method === 'DELETE') {
    cookieLoeschen(req, res);
    return send(res, 200, await zugangStand(schutzAktiv() ? null : { rolle: 'dm' }));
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
  json.passwort = await hashText(neu);
  await dateiSchreiben(json);
  console.log(`Passwort gespeichert in ${DATEI} (als scrypt-Hash). Server neu starten, damit es gilt.`);
}
