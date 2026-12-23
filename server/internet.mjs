// Übers Internet spielen (P18): erkennt cloudflared und Tailscale (nur prüfen, nichts installieren), startet/stoppt einen
// „Schnellen Tunnel“ von Cloudflare, liest dessen öffentliche https-Adresse, testet die Erreichbarkeit von außen und
// speichert die Einstellungen (Weg, Einladungsadresse, STUN/TURN für P14) in <Daten>/.internet.json.
// Route /api/internet nur für die Spielleitung; /api/internet/echo/<n> ist offen (Verbindungstest, nur mit Zufallswert).
// Zum Testen ohne echten Tunnel: YGGDRASIL_CLOUDFLARED / YGGDRASIL_TAILSCALE auf ein Ersatzprogramm (.mjs) zeigen lassen.
import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { schreibeDatei } from './dateien.mjs';
import { DATA_DIR, HttpError, worldDir } from './store.mjs';
import { weltZugriff } from './besitz.mjs';
import { verbindungenPruefen } from './ereignisse.mjs';
import { alleAbmelden, dmCookieAusstellen, kontoCookieAusstellen, mitBremse, passwortSetzen, passwortPruefen, schutzAktiv, schutzStand, sicher, sitzungsZaehler, vonAussen, vertrauteHostsSetzen } from './zugang.mjs';

const DATEI = path.join(DATA_DIR, '.internet.json');
const WEGE = ['cloudflare', 'tailscale', ''];
/** Bilder ab dieser Größe nennt der Assistent als „groß“ (Bandbreite) */
const GROSS_AB = 2 * 1024 * 1024;

let ort = { port: 5178, host: '127.0.0.1', dev: false };

/** index.mjs meldet Port, Host und Dev-Modus */
export function internetEinrichten(o) {
  ort = { ...ort, ...o };
  void einstellungenLaden(); // die Einladungsadresse gilt schon vor dem ersten Öffnen des Assistenten als eigene Seite
}

// ---------- Einstellungen ----------

let einstellungen = null;

async function einstellungenLaden() {
  if (einstellungen) return einstellungen;
  try {
    einstellungen = normalisieren(JSON.parse(await fs.readFile(DATEI, 'utf8')));
  } catch {
    einstellungen = normalisieren({});
  }
  return einstellungen;
}

function iceNormalisieren(liste) {
  if (!Array.isArray(liste)) return [];
  const aus = [];
  for (const e of liste.slice(0, 6)) {
    const urls = String(e?.urls ?? '').trim();
    if (!urls) continue;
    if (!/^(stun|turn|turns):[^\s]{3,200}$/i.test(urls)) throw new HttpError(400, `Ungültige Server-Adresse „${urls.slice(0, 60)}“ – sie beginnt mit stun:, turn: oder turns:`);
    const x = { urls };
    const benutzer = String(e?.username ?? '').trim().slice(0, 200);
    const kennwort = String(e?.credential ?? '').slice(0, 200);
    if (benutzer) x.username = benutzer;
    if (kennwort) x.credential = kennwort;
    aus.push(x);
  }
  return aus;
}

function basisNormalisieren(b) {
  const roh = String(b ?? '').trim().replace(/\/+$/, '');
  if (!roh) return '';
  let u;
  try {
    u = new URL(roh);
  } catch {
    throw new HttpError(400, 'Ungültige Einladungsadresse');
  }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) throw new HttpError(400, 'Einladungsadresse muss mit http:// oder https:// beginnen');
  return u.origin;
}

function normalisieren(j) {
  return {
    weg: WEGE.includes(j?.weg) ? j.weg : '',
    basis: (() => {
      try {
        return basisNormalisieren(j?.basis);
      } catch {
        return '';
      }
    })(),
    ice: (() => {
      try {
        return iceNormalisieren(j?.ice);
      } catch {
        return [];
      }
    })(),
  };
}

async function einstellungenSpeichern(eingabe) {
  const alt = await einstellungenLaden();
  const neu = { ...alt };
  if (eingabe.weg !== undefined) {
    if (!WEGE.includes(eingabe.weg)) throw new HttpError(400, 'Unbekannter Weg');
    neu.weg = eingabe.weg;
  }
  if (eingabe.basis !== undefined) neu.basis = basisNormalisieren(eingabe.basis);
  if (eingabe.ice !== undefined) neu.ice = iceNormalisieren(eingabe.ice);
  await fs.mkdir(DATA_DIR, { recursive: true });
  await schreibeDatei(DATEI, JSON.stringify(neu, null, 2) + '\n', { modus: 0o600 });
  einstellungen = neu;
  return neu;
}

/** STUN/TURN-Server für Ton teilen (P14); leer = nur direkte Verbindungen im eigenen Netz */
export async function iceServer() {
  return (await einstellungenLaden()).ice;
}

// ---------- Werkzeuge erkennen (nur prüfen) ----------

const WIN = process.platform === 'win32';
const KANDIDATEN = {
  cloudflared: [
    process.env.YGGDRASIL_CLOUDFLARED,
    'cloudflared',
    ...(WIN
      ? ['C:\\Program Files (x86)\\cloudflared\\cloudflared.exe', 'C:\\Program Files\\cloudflared\\cloudflared.exe']
      : ['/opt/homebrew/bin/cloudflared', '/usr/local/bin/cloudflared', '/usr/bin/cloudflared']),
  ],
  tailscale: [
    process.env.YGGDRASIL_TAILSCALE,
    'tailscale',
    ...(WIN
      ? ['C:\\Program Files\\Tailscale\\tailscale.exe']
      : ['/Applications/Tailscale.app/Contents/MacOS/Tailscale', '/opt/homebrew/bin/tailscale', '/usr/local/bin/tailscale', '/usr/bin/tailscale']),
  ],
};

/** Ein Ersatzprogramm (.mjs/.js) läuft mit diesem Node, alles andere direkt – nie über eine Shell. */
const aufruf = (befehl, args) => (/\.(mjs|cjs|js)$/i.test(befehl) ? [process.execPath, [befehl, ...args]] : [befehl, args]);

function ausfuehren(befehl, args, ms = 5000) {
  const [cmd, a] = aufruf(befehl, args);
  return new Promise((ok) => {
    execFile(cmd, a, { timeout: ms, windowsHide: true, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) =>
      ok({ fehlt: err?.code === 'ENOENT' || err?.code === 'EACCES', code: err ? (err.code ?? 1) : 0, aus: String(stdout || '') + String(stderr || '') }),
    );
  });
}

async function finden(name, versionArgs) {
  for (const k of KANDIDATEN[name]) {
    if (!k) continue;
    const r = await ausfuehren(k, versionArgs);
    if (r.fehlt) continue;
    const zeile = r.aus.split(/\r?\n/).find((z) => z.trim()) ?? '';
    if (r.code !== 0 && !/version|\d+\.\d+/i.test(zeile)) continue;
    return { da: true, pfad: k, version: zeile.trim().slice(0, 120) };
  }
  return { da: false };
}

async function tailscaleStatus(pfad) {
  const r = await ausfuehren(pfad, ['status', '--json'], 6000);
  try {
    const j = JSON.parse(r.aus.slice(r.aus.indexOf('{')));
    const self = j.Self ?? {};
    return {
      laeuft: j.BackendState === 'Running',
      zustand: String(j.BackendState ?? ''),
      ips: Array.isArray(self.TailscaleIPs) ? self.TailscaleIPs.filter((x) => typeof x === 'string').slice(0, 4) : [],
      dns: typeof self.DNSName === 'string' ? self.DNSName.replace(/\.$/, '') : '',
      name: typeof self.HostName === 'string' ? self.HostName : '',
    };
  } catch {
    return { laeuft: false, zustand: 'unbekannt', ips: [], dns: '', name: '' };
  }
}

let werkzeugCache = null; // { bis, daten }
async function werkzeuge(neu) {
  if (!neu && werkzeugCache && werkzeugCache.bis > Date.now()) return werkzeugCache.daten;
  const [cloudflared, tailscale] = await Promise.all([finden('cloudflared', ['--version']), finden('tailscale', ['version'])]);
  if (tailscale.da) tailscale.status = await tailscaleStatus(tailscale.pfad);
  const daten = { cloudflared, tailscale };
  werkzeugCache = { bis: Date.now() + 30000, daten };
  return daten;
}

// ---------- Schneller Tunnel (cloudflared) ----------

let tunnel = null; // { kind, laeuft, adresse, seit, ausgabe: string[], fehler, gestoppt }
const ADRESSE = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i;

const zielAdresse = () => {
  const h = ort.host === '0.0.0.0' || ort.host === '::' || !ort.host ? '127.0.0.1' : ort.host;
  return `http://${h.includes(':') ? `[${h}]` : h}:${ort.port}`;
};

function tunnelStand() {
  if (!tunnel) return { laeuft: false };
  const { laeuft, adresse, seit, fehler, ausgabe } = tunnel;
  return { laeuft, adresse: adresse ?? '', seit, fehler: fehler ?? '', ausgabe: ausgabe.slice(-12) };
}

let abbauGemeldet = false;
function beimBeendenAufraeumen() {
  if (abbauGemeldet) return;
  abbauGemeldet = true;
  // Signale behandelt index.mjs (sauberes Beenden, P25) und endet immer über „exit“
  process.on('exit', () => tunnel?.kind && !tunnel.kind.killed && tunnel.kind.kill());
}

async function tunnelStarten() {
  if (!schutzAktiv()) throw new HttpError(409, 'Erst ein Passwort für die Spielleitung setzen – ohne Passwort wäre jeder Besucher Spielleitung.');
  if (tunnel?.laeuft) return tunnelStand();
  const w = await werkzeuge(false);
  if (!w.cloudflared.da) throw new HttpError(409, 'cloudflared ist nicht installiert (siehe Installationsseite im Assistenten).');
  const [cmd, args] = aufruf(w.cloudflared.pfad, ['tunnel', '--no-autoupdate', '--url', zielAdresse()]);
  const kind = spawn(cmd, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const t = { kind, laeuft: true, adresse: '', seit: Date.now(), ausgabe: [], fehler: '', gestoppt: false };
  tunnel = t;
  beimBeendenAufraeumen();
  let rest = '';
  const lesen = (stueck) => {
    rest += String(stueck);
    const zeilen = rest.split(/\r?\n/);
    rest = zeilen.pop() ?? '';
    for (const z of zeilen) {
      if (!z.trim()) continue;
      t.ausgabe.push(z.slice(0, 300));
      if (t.ausgabe.length > 60) t.ausgabe.shift();
      const m = ADRESSE.exec(z);
      if (m && !t.adresse && !/api\.trycloudflare\.com/i.test(m[0])) t.adresse = m[0].toLowerCase();
    }
  };
  kind.stdout.on('data', lesen);
  kind.stderr.on('data', lesen);
  kind.on('error', (err) => {
    t.laeuft = false;
    t.fehler = `cloudflared ließ sich nicht starten: ${err.message}`;
  });
  kind.on('exit', (code) => {
    t.laeuft = false;
    if (!t.gestoppt && !t.fehler) t.fehler = `Der Tunnel wurde beendet (Code ${code ?? '?'}). Ausgabe unten prüfen.`;
  });
  // Auf die öffentliche Adresse warten (meist 3–10 s), höchstens 20 s
  const bis = Date.now() + 20000;
  while (t.laeuft && !t.adresse && Date.now() < bis) await new Promise((r) => setTimeout(r, 200));
  if (t.laeuft && !t.adresse) t.fehler = 'Noch keine Adresse – cloudflared braucht länger als erwartet. Gleich erneut nachsehen.';
  return tunnelStand();
}

function tunnelStoppen() {
  if (tunnel?.laeuft) {
    tunnel.gestoppt = true;
    tunnel.kind.kill();
    tunnel.laeuft = false;
  }
  tunnel = null;
  return tunnelStand();
}

// Origin-Prüfung: die eigene Tunnel- bzw. Tailscale-Adresse gilt als eigene Seite
vertrauteHostsSetzen(() => {
  const aus = [];
  for (const a of [tunnel?.adresse, einstellungen?.basis])
    if (a)
      try {
        aus.push(new URL(a).host.toLowerCase());
      } catch {
        /* leer */
      }
  return aus;
});

/** Läuft gerade ein Tunnel (Yggdrasil öffentlich)? */
export const tunnelLaeuft = () => !!tunnel?.laeuft;

// ---------- Verbindungstest ----------

const offeneTests = new Map(); // n -> { bis, gesehen }

/** GET /api/internet/echo/<n> – offen, antwortet nur auf einen gerade erzeugten Zufallswert. */
export function internetEcho(req, res, n, send) {
  const t = offeneTests.get(n);
  if (!t || t.bis < Date.now()) throw new HttpError(404, 'Unbekannt');
  t.gesehen = { https: sicher(req), aussen: vonAussen(req) };
  return send(res, 200, { ok: true });
}

async function verbindungTesten(adresse) {
  let u;
  try {
    u = new URL(adresse);
  } catch {
    throw new HttpError(400, 'Ungültige Adresse');
  }
  if (!['http:', 'https:'].includes(u.protocol)) throw new HttpError(400, 'Nur http:// oder https://');
  const n = crypto.randomBytes(12).toString('base64url');
  const t = { bis: Date.now() + 20000, gesehen: null };
  offeneTests.set(n, t);
  const start = Date.now();
  try {
    const r = await fetch(new URL(`/api/internet/echo/${n}`, u.origin), { signal: AbortSignal.timeout(12000), redirect: 'manual', headers: { 'Cache-Control': 'no-cache' } });
    const j = await r.json().catch(() => ({}));
    if (r.status !== 200 || j.ok !== true || !t.gesehen)
      return { ok: false, fehler: `Antwort ${r.status} – unter dieser Adresse antwortet nicht dieser Yggdrasil-Server.` };
    return { ok: true, ms: Date.now() - start, https: t.gesehen.https, aussen: t.gesehen.aussen };
  } catch (err) {
    const code = err?.cause?.code ?? '';
    const grund =
      err?.name === 'TimeoutError'
        ? 'keine Antwort innerhalb von 12 s'
        : code === 'ENOTFOUND' || code === 'EAI_AGAIN'
          ? 'Name nicht gefunden – ein frischer Tunnel braucht manchmal noch einige Sekunden'
          : code === 'ECONNREFUSED'
            ? 'Verbindung abgelehnt – lauscht dort etwas?'
            : code || (err?.message ?? 'unbekannt');
    return { ok: false, fehler: `Nicht erreichbar (${grund}).` };
  } finally {
    offeneTests.delete(n);
  }
}

// ---------- Bandbreite ----------

const BILD = /\.(png|jpe?g|webp|gif|avif|svg)$/i;
const VIDEO = /\.(mp4|webm|ogv|mov)$/i;

async function grosseDateien(world) {
  const dir = path.join(worldDir(world), '.bilder');
  let namen = [];
  try {
    namen = await fs.readdir(dir);
  } catch {
    return { bilder: [], videos: 0, gesamt: 0 };
  }
  const liste = [];
  let gesamt = 0;
  let videos = 0;
  for (const name of namen) {
    const st = await fs.stat(path.join(dir, name)).catch(() => null);
    if (!st?.isFile()) continue;
    gesamt += st.size;
    if (VIDEO.test(name)) videos++;
    else if (BILD.test(name) && st.size >= GROSS_AB) liste.push({ datei: name, groesse: st.size });
  }
  liste.sort((a, b) => b.groesse - a.groesse);
  return { bilder: liste.slice(0, 20), anzahl: liste.length, videos, gesamt };
}

// ---------- Route ----------

async function stand(neu) {
  const e = await einstellungenLaden();
  const t = tunnelStand();
  const einladungsBasis = e.weg === 'cloudflare' ? (t.laeuft ? t.adresse : '') : e.weg === 'tailscale' ? e.basis : '';
  return {
    werkzeuge: await werkzeuge(neu),
    tunnel: t,
    einstellungen: e,
    schutz: schutzStand(),
    port: ort.port,
    host: ort.host,
    lokal: ['127.0.0.1', '::1', 'localhost'].includes(ort.host),
    dev: ort.dev,
    einladungsBasis,
  };
}

/** /api/internet – nur Spielleitung, mit Benutzerkonten nur Admins (routen.mjs prüft das) */
export async function internetRoute(req, res, url, wer, { send, readBody }) {
  const teil = url.pathname.split('/').filter(Boolean)[2] ?? '';
  if (req.method === 'GET' && !teil) return send(res, 200, await stand(url.searchParams.get('neu') === '1'));
  if (req.method === 'GET' && teil === 'dateien') {
    const welt = url.searchParams.get('welt') ?? '';
    await weltZugriff(wer, welt); // auch ein Admin sieht nur Dateien eigener Welten
    return send(res, 200, await grosseDateien(welt));
  }
  if (req.method !== 'POST' || teil) throw new HttpError(405, 'Methode nicht erlaubt');
  const eingabe = await readBody(req, 64 * 1024);
  switch (eingabe?.aktion) {
    case 'passwort':
      // Ein bestehendes Passwort ändert nur, wer es kennt
      if (schutzAktiv() && (await mitBremse(req, async () => ({ raten: !(await passwortPruefen(eingabe.alt)) }), { ziel: 'dm', geraet: sitzungsZaehler(req) })).raten) throw new HttpError(403, 'Das bisherige Passwort stimmt nicht.');
      await passwortSetzen(eingabe.passwort);
      dmCookieAusstellen(req, res); // dieser Tab bleibt angemeldet
      return send(res, 200, await stand(false));
    case 'starten':
      await tunnelStarten();
      return send(res, 200, await stand(false));
    case 'stoppen':
      tunnelStoppen();
      return send(res, 200, await stand(false));
    case 'testen':
      return send(res, 200, await verbindungTesten(String(eingabe.adresse ?? '')));
    case 'einstellungen':
      await einstellungenSpeichern(eingabe);
      return send(res, 200, await stand(false));
    case 'alleAbmelden':
      await alleAbmelden();
      wer.konto ? kontoCookieAusstellen(req, res, wer.konto) : dmCookieAusstellen(req, res);
      await verbindungenPruefen();
      return send(res, 200, { ok: true });
    default:
      throw new HttpError(400, 'Unbekannte Aktion');
  }
}

/**
 * Im Dev-Modus liefert Vite jede Datei unter dem Projektordner aus – auch welten/ mit den Kampagnendaten. Deshalb lässt
 * index.mjs dort nur die Pfade durch, die die Oberfläche wirklich braucht (gilt für alle, nicht nur von außen).
 */
export function devPfadErlaubt(pathname) {
  let p;
  try {
    p = decodeURIComponent(pathname);
  } catch {
    return false;
  }
  if (p.includes('..') || p.includes('\\') || p.includes('\0')) return false;
  if (p === '/' || p === '/index.html' || p === '/favicon.ico' || p === '/@react-refresh') return true;
  if (/^\/(src|@vite|@id)\//.test(p)) return true;
  if (/^\/node_modules\//.test(p)) return true;
  // Abhängigkeiten außerhalb des Projekts (z. B. node_modules eines übergeordneten Ordners)
  if (/^\/@fs\//.test(p)) return /\/node_modules\//.test(p);
  return false;
}
