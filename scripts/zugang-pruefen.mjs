// Prüffälle für den Zugangsschutz (P18): Passwort-Bremse, abgelaufene/gesperrte Einladungen, Origin-/Host-Prüfung,
// Anmeldung übersteht einen Neustart, Tunnel nur mit Passwort (mit Ersatzprogramm statt cloudflared – kein echtes Netz).
// Startet eigene Server auf Port 5198 mit temporärem Datenordner. Aufruf: `npm run pruefen:zugang`.
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = 5198;
const daten = await fs.mkdtemp(path.join(os.tmpdir(), 'yggdrasil-zugang-'));
const wurzel = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ERSATZ = path.join(wurzel, 'scripts', 'ersatz', 'cloudflared-ersatz.mjs');
let server = null;

async function starten() {
  server = spawn(process.execPath, ['server/index.mjs'], {
    cwd: wurzel,
    env: {
      ...process.env,
      PORT: String(PORT),
      YGGDRASIL_DATA: daten,
      YGGDRASIL_HOST: '127.0.0.1',
      YGGDRASIL_PASSWORT: '',
      WELTENBUCH_PASSWORT: '',
      YGGDRASIL_BREMSE_MS: '20',
      YGGDRASIL_CLOUDFLARED: ERSATZ,
      YGGDRASIL_TAILSCALE: path.join(wurzel, 'scripts', 'ersatz', 'gibt-es-nicht.mjs'),
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((bereit, nein) => {
    server.stdout.on('data', (d) => String(d).includes('läuft') && bereit());
    server.on('exit', () => nein(new Error('Server ließ sich nicht starten')));
  });
}
async function stoppen() {
  const s = server;
  server = null;
  if (!s) return;
  await new Promise((r) => {
    s.once('exit', r);
    s.kill();
  });
}

const B = `http://127.0.0.1:${PORT}/api`;
const W = 'Zugangstest';
let fehler = 0;
const ok = (b, text) => {
  console.log((b ? 'OK   ' : 'FEHL ') + text);
  if (!b) fehler++;
};
const json = (methode, url, body, kopf = {}) =>
  fetch(B + url, { method: methode, headers: { 'Content-Type': 'application/json', ...kopf }, body: body === undefined ? undefined : JSON.stringify(body) });
/** GET mit eigenem Host-Kopf (fetch lässt „Host“ nicht setzen) → Statuscode */
const mitHost = (pfad, host) =>
  new Promise((ok, nein) => {
    const r = http.get({ host: '127.0.0.1', port: PORT, path: '/api' + pfad, headers: { host } }, (res) => {
      res.resume();
      ok(res.statusCode);
    });
    r.on('error', nein);
  });
const keks = (r) => (r.headers.get('set-cookie') || '').split(';')[0];
// Wie hinter dem lokalen Tunnel: cloudflared reicht die Adresse des Besuchers weiter
const draussen = (ip) => ({ 'cf-connecting-ip': ip, 'x-forwarded-for': ip, 'x-forwarded-proto': 'https' });

try {
  await starten();

  // ---------- ohne Passwort ----------
  ok((await json('POST', '/welten', { name: W })).status === 201, 'ohne Passwort: lokal ist jeder Spielleitung');
  ok((await mitHost('/welten', 'boese.example:5198')) === 403, 'ohne Passwort: fremder Host (DNS-Rebinding) abgelehnt');
  ok((await mitHost('/welten', `localhost:${PORT}`)) === 200, 'ohne Passwort: Host localhost erlaubt');
  ok((await fetch(`${B}/welten`, { headers: draussen('203.0.113.5') })).status === 403, 'ohne Passwort: Anfrage über Tunnel abgelehnt');
  ok((await json('POST', '/internet', { aktion: 'starten' })).status === 409, 'Tunnel startet nicht ohne Passwort');
  const st0 = await (await fetch(`${B}/internet`)).json();
  ok(st0.werkzeuge.cloudflared.da && /ersatz/.test(st0.werkzeuge.cloudflared.version), 'cloudflared (Ersatz) wird erkannt');
  ok(st0.werkzeuge.tailscale.da === false, 'fehlendes Tailscale wird als „nicht gefunden“ gemeldet');

  // Spieler mit Link; Anmeldung übersteht den Neustart (dauerhafter Schlüssel)
  const sp = await (await json('PUT', `/welten/${W}/spieler`, { spieler: { name: 'Pruef-A' } })).json();
  const rA = await json('POST', '/zugang', { welt: W, schluessel: sp.schluessel });
  const cA = keks(rA);
  ok(rA.status === 200 && cA.startsWith('wb_zugang='), 'Spieler meldet sich mit dem Link an');
  await stoppen();
  await starten();
  const zA = await (await fetch(`${B}/zugang`, { headers: { cookie: cA } })).json();
  ok(zA.rolle === 'spieler' && zA.name === 'Pruef-A', 'Spieler ist nach Server-Neustart noch angemeldet (ohne Passwort)');

  // ---------- Origin-Prüfung ----------
  ok((await json('POST', '/welten', { name: 'Fremd' }, { origin: 'https://boese.example' })).status === 403, 'POST mit fremdem Origin abgelehnt');
  ok((await json('POST', '/welten', { name: 'Fremd2' }, { origin: 'null' })).status === 403, 'POST mit Origin „null“ abgelehnt');
  ok((await json('POST', '/welten', { name: 'Fremd3' }, { 'sec-fetch-site': 'cross-site' })).status === 403, 'POST mit Sec-Fetch-Site cross-site abgelehnt');
  ok((await json('POST', '/welten', { name: 'Eigen' }, { origin: `http://127.0.0.1:${PORT}` })).status === 201, 'POST von der eigenen Seite erlaubt');

  // ---------- Passwort setzen (Assistent) ----------
  ok((await json('POST', '/internet', { aktion: 'passwort', passwort: 'kurz' })).status === 400, 'zu kurzes Passwort abgelehnt');
  const rPw = await json('POST', '/internet', { aktion: 'passwort', passwort: 'geheim-genug-1' });
  const cDm = keks(rPw);
  ok(rPw.status === 200 && !!cDm, 'Passwort gesetzt, dieser Tab bekommt ein Cookie');
  ok((await fetch(`${B}/welten`)).status === 401, 'nach dem Setzen: ohne Cookie 401');
  ok((await fetch(`${B}/welten`, { headers: { cookie: cDm } })).status === 200, 'mit dem neuen Cookie weiter Spielleitung');
  ok((await (await fetch(`${B}/zugang`, { headers: { cookie: cA } })).json()).rolle === 'spieler', 'Spieler bleibt beim Passwort-Setzen angemeldet');
  ok((await json('POST', '/internet', { aktion: 'passwort', passwort: 'noch-ein-neues', alt: 'falsch!!' }, { cookie: cDm })).status === 403, 'Passwort ändern nur mit dem bisherigen');
  ok((await fetch(`${B}/internet`, { headers: { cookie: cA } })).status === 403, 'Spieler kommen nicht an den Assistenten');

  // DM-Anmeldung übersteht den Neustart
  await stoppen();
  await starten();
  ok((await fetch(`${B}/welten`, { headers: { cookie: cDm } })).status === 200, 'Spielleitung ist nach Neustart noch angemeldet (mit Passwort)');
  ok((await fetch(`${B}/welten`)).status === 401, 'nach Neustart gilt das Passwort weiter');

  // ---------- Bremse gegen Raten ----------
  const ipA = '198.51.100.7';
  let letzte = 0;
  const t0 = Date.now();
  for (let i = 0; i < 10; i++) letzte = (await json('POST', '/zugang', { passwort: 'falsch' + i }, draussen(ipA))).status;
  ok(letzte === 401 && Date.now() - t0 >= 20 * (2 ** 10 - 1) * 0.9, '10 Fehlversuche: 401, jede Antwort kam später (Bremse)');
  ok((await json('POST', '/zugang', { passwort: 'geheim-genug-1' }, draussen(ipA))).status === 429, '11. Versuch derselben Adresse: gesperrt (429), auch mit richtigem Passwort');
  const rB = await json('POST', '/zugang', { passwort: 'geheim-genug-1' }, draussen('198.51.100.8'));
  ok(rB.status === 200, 'andere Adresse hinter dem Tunnel ist nicht gesperrt');
  ok(/Secure/.test(rB.headers.get('set-cookie') || '') && /HttpOnly/.test(rB.headers.get('set-cookie') || ''), 'über HTTPS (Tunnel): Cookie mit Secure und HttpOnly');
  ok((await json('POST', '/zugang', { passwort: 'geheim-genug-1' })).status === 200, 'lokal (direkt) ist die Spielleitung nicht ausgesperrt');
  const rFalschProto = await fetch(`${B}/zugang`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-forwarded-proto': 'https', 'x-forwarded-for': '10.0.0.9' }, body: JSON.stringify({ passwort: 'geheim-genug-1' }) });
  ok(rFalschProto.status === 200, 'Anmeldung mit Weiterleitungs-Kopf vom lokalen Rechner klappt');
  ok((await json('POST', '/zugang', { passwort: 'x'.repeat(20000) })).status === 413, 'übergroße Anmeldung: 413');

  // ---------- Einladungen: Ablauf und Sperre ----------
  const kDm = { cookie: cDm };
  const sB = await (await json('PUT', `/welten/${W}/spieler`, { spieler: { name: 'Pruef-B', linkTage: 7 } }, kDm)).json();
  ok(typeof sB.linkBis === 'number' && sB.linkBis > Date.now() + 6 * 864e5, 'neuer Link mit 7 Tagen Gültigkeit');
  const cB = keks(await json('POST', '/zugang', { welt: W, schluessel: sB.schluessel }));
  ok(!!cB, 'gültiger Link meldet an');
  // abgelaufen: linkBis in die Vergangenheit legen (Datei direkt, wie nach 7 Tagen)
  const datei = path.join(daten, W, '.spieler.json');
  const liste = JSON.parse(await fs.readFile(datei, 'utf8'));
  liste.find((s) => s.id === sB.id).linkBis = Date.now() - 1000;
  await fs.writeFile(datei, JSON.stringify(liste));
  const rAb = await json('POST', '/zugang', { welt: W, schluessel: sB.schluessel });
  ok(rAb.status === 401 && /abgelaufen/.test((await rAb.json()).fehler), 'abgelaufener Link: 401 „abgelaufen“');
  ok((await (await fetch(`${B}/zugang`, { headers: { cookie: cB } })).json()).rolle === 'spieler', 'wer schon drin ist, bleibt trotz Ablauf angemeldet');
  await json('PUT', `/welten/${W}/spieler`, { spieler: { id: sB.id, name: 'Pruef-B', gesperrt: true } }, kDm);
  ok((await (await fetch(`${B}/zugang`, { headers: { cookie: cB } })).json()).angemeldet === false, 'gesperrter Link meldet sofort ab');
  const rGs = await json('POST', '/zugang', { welt: W, schluessel: sB.schluessel });
  ok(rGs.status === 401 && /gesperrt/.test((await rGs.json()).fehler), 'gesperrter Link: 401 „gesperrt“');
  const sB2 = await (await json('PUT', `/welten/${W}/spieler`, { spieler: { id: sB.id, name: 'Pruef-B', neuerSchluessel: true, linkTage: 1 } }, kDm)).json();
  ok(!sB2.gesperrt && (await json('POST', '/zugang', { welt: W, schluessel: sB2.schluessel })).status === 200, 'neuer Link hebt Sperre auf und meldet an');
  ok((await json('POST', '/zugang', { welt: W, schluessel: sB.schluessel })).status === 401, 'alter Link bleibt ungültig (widerrufen)');

  // ---------- Tunnel mit Ersatzprogramm ----------
  const rT = await (await json('POST', '/internet', { aktion: 'starten' }, kDm)).json();
  ok(rT.tunnel.laeuft && rT.tunnel.adresse === 'https://ersatz-probe-tunnel.trycloudflare.com', 'Tunnel startet (Ersatz), Adresse aus der Ausgabe gelesen');
  await json('POST', '/internet', { aktion: 'einstellungen', weg: 'cloudflare' }, kDm);
  ok((await (await fetch(`${B}/internet`, { headers: kDm })).json()).einladungsBasis === rT.tunnel.adresse, 'Einladungsbasis = Tunnel-Adresse');
  const test = await (await json('POST', '/internet', { aktion: 'testen', adresse: `http://127.0.0.1:${PORT}` }, kDm)).json();
  ok(test.ok === true, 'Verbindungstest gegen die eigene Adresse: erreichbar');
  ok((await fetch(`${B}/internet/echo/erfunden`)).status === 404, 'Echo antwortet nur auf einen offenen Test');
  const rS = await (await json('POST', '/internet', { aktion: 'stoppen' }, kDm)).json();
  ok(rS.tunnel.laeuft === false, 'Tunnel stoppt');

  // ---------- STUN/TURN ----------
  ok((await json('POST', '/internet', { aktion: 'einstellungen', ice: [{ urls: 'http://falsch' }] }, kDm)).status === 400, 'ungültiger STUN/TURN-Eintrag abgelehnt');
  await json('POST', '/internet', { aktion: 'einstellungen', ice: [{ urls: 'turn:turn.example.org:3478', username: 'u', credential: 'k' }] }, kDm);
  const ton = await (await fetch(`${B}/welten/${W}/ton`, { headers: { cookie: keks(await json('POST', '/zugang', { welt: W, schluessel: sB2.schluessel })) } })).json();
  ok(ton.ice?.[0]?.urls === 'turn:turn.example.org:3478', 'Spieler bekommen den TURN-Server mit dem Ton-Stand');

  // ---------- Alle abmelden ----------
  const rAlle = await json('POST', '/internet', { aktion: 'alleAbmelden' }, kDm);
  const cDm2 = keks(rAlle);
  ok((await fetch(`${B}/welten`, { headers: kDm })).status === 401 && (await fetch(`${B}/welten`, { headers: { cookie: cDm2 } })).status === 200, '„Alle Geräte abmelden“: alte Cookies ungültig, dieser Tab bleibt drin');

  // ---------- Dev-Dateien: nur hier ohne Vite; Pfadfilter direkt prüfen ----------
  const { devPfadErlaubt } = await import('../server/internet.mjs');
  ok(devPfadErlaubt('/src/main.tsx') && devPfadErlaubt('/@vite/client') && devPfadErlaubt('/node_modules/.vite/deps/react.js'), 'Dev-Modus: Oberflächen-Dateien erlaubt');
  ok(!devPfadErlaubt('/welten/Meine%20Welt/karte.md') && !devPfadErlaubt('/.zugang.json') && !devPfadErlaubt('/src/../welten/x.md') && !devPfadErlaubt('/@fs/C:/Users/x/geheim.txt'), 'Dev-Modus: Kampagnendaten und fremde Dateien gesperrt');
} catch (err) {
  console.error(err);
  fehler++;
} finally {
  await stoppen();
  await fs.rm(daten, { recursive: true, force: true });
}
console.log(fehler ? `\n${fehler} Prüffall/-fälle fehlgeschlagen` : '\nAlle Prüffälle bestanden');
process.exit(fehler ? 1 : 0);
