// Prüffälle für den Zugangsschutz (P18): Passwort-Bremse, abgelaufene/gesperrte Einladungen, Origin-/Host-Prüfung,
// Anmeldung übersteht einen Neustart, Tunnel nur mit Passwort (mit Ersatzprogramm statt cloudflared – kein echtes Netz).
// Betrieb auf dem NAS (P25): vertrauenswürdige Proxys, gefälschte Kopfzeilen, Cookie-Merkmale, Protokoll, Beenden beim Speichern.
// Startet eigene Server auf Port 5198 mit temporärem Datenordner. Aufruf: `npm run pruefen:zugang`.
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PORT = 5198;
const daten = await fs.mkdtemp(path.join(os.tmpdir(), 'yggdrasil-zugang-'));
// Vor jedem Import aus server/: sonst arbeiten die Module hier mit dem echten Datenordner welten/
process.env.YGGDRASIL_DATA = daten;
const wurzel = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ERSATZ = path.join(wurzel, 'scripts', 'ersatz', 'cloudflared-ersatz.mjs');
const SIGNAL = pathToFileURL(path.join(wurzel, 'scripts', 'ersatz', 'signal.mjs')).href;
let server = null;
let protokoll = ''; // alles, was der Server ausgibt

async function starten(umgebung = {}) {
  server = spawn(process.execPath, ['--import', SIGNAL, 'server/index.mjs'], {
    cwd: wurzel,
    env: {
      ...process.env,
      PORT: String(PORT),
      YGGDRASIL_DATA: daten,
      YGGDRASIL_HOST: '127.0.0.1',
      YGGDRASIL_PASSWORT: '',
      YGGDRASIL_CONTAINER: '',
      YGGDRASIL_PROXY: '',
      YGGDRASIL_PROXY_CLOUDFLARE: '',
      WELTENBUCH_PASSWORT: '',
      YGGDRASIL_BREMSE_MS: '4',
      YGGDRASIL_CLOUDFLARED: ERSATZ,
      YGGDRASIL_TAILSCALE: path.join(wurzel, 'scripts', 'ersatz', 'gibt-es-nicht.mjs'),
      ...umgebung,
    },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  for (const s of [server.stdout, server.stderr]) s.on('data', (d) => (protokoll += d));
  await new Promise((bereit, nein) => {
    server.stdout.on('data', (d) => String(d).includes('läuft') && bereit());
    server.on('exit', () => nein(new Error('Server ließ sich nicht starten: ' + protokoll.slice(-500))));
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

/** Sauber beenden wie „docker stop“ → { code, ms } */
async function beenden() {
  const s = server;
  server = null;
  const t0 = Date.now();
  return new Promise((r) => {
    s.once('exit', (code) => r({ code, ms: Date.now() - t0 }));
    s.send('SIGTERM');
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
/** GET mit unverändertem Pfad (fetch würde ihn bereinigen) → Statuscode */
const rohePfad = (pfad) =>
  new Promise((ok, nein) => {
    http.get({ host: '127.0.0.1', port: PORT, path: pfad }, (res) => {
      res.resume();
      ok(res.statusCode);
    }).on('error', nein);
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
  ok(letzte === 401 && Date.now() - t0 >= 4 * (2 ** 10 - 1) * 0.9, '10 Fehlversuche: 401, jede Antwort kam später (Bremse)');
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

  // ---------- Vertrauenswürdige Proxys (P25), direkt an den Funktionen: im Test kommt jede Verbindung von Loopback ----------
  const { proxyEinrichten, proxyListe, besucherAdresse } = await import('../server/proxy.mjs');
  const { sicher, vonAussen, anfragePruefen, cookieAusstellen, zugangLaden } = await import('../server/zugang.mjs');
  await stoppen();
  if ((await import('../server/store.mjs')).DATA_DIR !== path.resolve(daten)) throw new Error('Falscher Datenordner – Abbruch');
  await zugangLaden('127.0.0.1');
  const anfrage = (von, headers = {}, method = 'GET') => ({ method, headers, socket: { remoteAddress: von } });
  const adr = (von, xff, mehr = {}) => besucherAdresse(anfrage(von, { 'x-forwarded-for': xff, ...mehr }));
  const abgelehnt = (fn) => {
    try {
      fn();
      return false;
    } catch {
      return true;
    }
  };

  proxyEinrichten({});
  ok(adr('172.28.78.1', '203.0.113.5') === '172.28.78.1', 'ohne YGGDRASIL_PROXY zählt X-Forwarded-For von der Docker-Bridge nicht');
  ok(!sicher(anfrage('172.28.78.1', { 'x-forwarded-proto': 'https' })), 'ohne YGGDRASIL_PROXY zählt X-Forwarded-Proto von der Docker-Bridge nicht');
  ok(adr('127.0.0.1', '203.0.113.5') === '203.0.113.5', 'Loopback ist ohne Einstellung vertrauenswürdig');

  proxyEinrichten({ YGGDRASIL_PROXY: '172.28.78.1, 10.20.0.0/16;fd00:78::/64 2001:db8::7' });
  ok(adr('172.28.78.1', '203.0.113.5') === '203.0.113.5' && adr('::ffff:172.28.78.1', '203.0.113.5') === '203.0.113.5', 'eingetragener Proxy (auch als ::ffff:…): Adresse des Besuchers');
  ok(adr('172.28.78.2', '203.0.113.5') === '172.28.78.2', 'Nachbar im selben Netz ist nicht mitgemeint');
  ok(adr('172.28.78.1', '1.1.1.1, 203.0.113.5') === '203.0.113.5', 'gefälschter Eintrag links in X-Forwarded-For zählt nicht');
  ok(adr('172.28.78.1', '127.0.0.1, 10.20.0.9, 203.0.113.5') === '203.0.113.5', 'auch nicht, wenn er eine vertrauenswürdige Adresse vortäuscht');
  ok(adr('172.28.78.1', '9.9.9.9, 203.0.113.5, 10.20.3.4, 127.0.0.1') === '203.0.113.5', 'Proxy-Kette: vertrauenswürdige Stationen von rechts übersprungen');
  ok(adr('172.28.78.1', '10.20.3.4') === '10.20.3.4', 'nur vertrauenswürdige Stationen: die äußerste gilt');
  ok(adr('172.28.78.1', '203.0.113.5, unsinn') === '172.28.78.1' && adr('172.28.78.1', undefined) === '172.28.78.1', 'unlesbarer oder fehlender Kopf: Adresse des Proxys');
  ok(adr('172.28.78.1', '203.0.113.5:4711') === '203.0.113.5' && adr('172.28.78.1', '"[2001:DB8::5]:443"') === '2001:db8::5', 'Einträge mit Port und IPv6 in Klammern');
  ok(adr('fd00:78::abc', '2001:db8:0:0::5') === '2001:db8::5' && adr('fd00:79::1', '2001:db8::5') === 'fd00:79::1', 'IPv6-Netz: innen vertraut, daneben nicht; einheitliche Schreibweise');
  ok(adr('10.20.255.255', '203.0.113.5') === '203.0.113.5' && adr('10.21.0.0', '203.0.113.5') === '10.21.0.0', 'CIDR-Grenzen von 10.20.0.0/16');
  ok(adr('172.28.78.1', '203.0.113.5', { 'cf-connecting-ip': '6.6.6.6' }) === '203.0.113.5', 'CF-Connecting-IP zählt nicht, solange es nicht eingeschaltet ist');
  ok(vonAussen(anfrage('172.28.78.1')), 'ein vertrauenswürdiger Proxy gilt trotzdem als „von außen“');
  ok(sicher(anfrage('172.28.78.1', { 'x-forwarded-proto': 'https' })) && !sicher(anfrage('172.28.78.1', { 'x-forwarded-proto': 'http' })) && !sicher(anfrage('192.168.1.9', { 'x-forwarded-proto': 'https' })), 'HTTPS-Erkennung nur vom eingetragenen Proxy');
  const post = (von, h) => anfrage(von, { origin: 'https://ygg.example', ...h }, 'POST');
  ok(!abgelehnt(() => anfragePruefen(post('172.28.78.1', { host: 'intern:5178', 'x-forwarded-host': 'ygg.example' }))), 'Origin passt zu X-Forwarded-Host vom Proxy');
  ok(abgelehnt(() => anfragePruefen(post('192.168.1.9', { host: 'intern:5178', 'x-forwarded-host': 'ygg.example' }))), 'X-Forwarded-Host von anderen zählt nicht');
  ok(!abgelehnt(() => anfragePruefen(post('172.28.78.1', { host: 'ygg.example:443' }))) && abgelehnt(() => anfragePruefen(post('172.28.78.1', { host: 'ygg.example:8443' }))), 'Host mit Standardport passt, mit anderem Port nicht');
  const cookieVon = (von, h) => {
    let c = '';
    cookieAusstellen(anfrage(von, h), { getHeader: () => undefined, setHeader: (_n, w) => (c = [w].flat()[0]) }, { r: 'dm' });
    return c;
  };
  const cSicher = cookieVon('172.28.78.1', { 'x-forwarded-proto': 'https' });
  ok(['Secure', 'HttpOnly', 'SameSite=Lax', 'Path=/'].every((m) => cSicher.split('; ').includes(m)) && !/Domain=/i.test(cSicher), 'Cookie hinter dem Proxy: Secure, HttpOnly, SameSite=Lax, ohne Domain');
  ok(!/Secure/.test(cookieVon('192.168.1.9', { 'x-forwarded-proto': 'https' })), 'Cookie ohne Secure, wenn nur der Besucher HTTPS behauptet');

  proxyEinrichten({ YGGDRASIL_PROXY: '172.28.78.10', YGGDRASIL_PROXY_CLOUDFLARE: '1' });
  ok(adr('172.28.78.10', '1.1.1.1', { 'cf-connecting-ip': '203.0.113.5' }) === '203.0.113.5', 'CF-Connecting-IP eingeschaltet: zählt vom Proxy');
  ok(adr('192.168.1.9', '1.1.1.1', { 'cf-connecting-ip': '203.0.113.5' }) === '192.168.1.9', 'CF-Connecting-IP eingeschaltet: von anderen weiter nicht');
  ok(['abc', '10.0.0.0/33', '10.0.0.0/x', '10.0.0.0/', '::1/129', '10.0.0.1/8/8', '0.0.0.0/0', '::/0'].every((x) => abgelehnt(() => proxyListe(x))), 'Tippfehler und „alle“ (/0) werden beim Start abgelehnt');

  // ---------- Protokoll ohne Geheimnisse ----------
  const { schwaerzen } = await import('../server/protokoll.mjs');
  const roh = 'POST {"welt":"W","schluessel":"abcGEHEIM1"} passwort=GEHEIM2 Cookie: wb_zugang=GEHEIM3.x; b=GEHEIM4\n#/spiel/W?s=GEHEIM5 scrypt$GEHEIM6$GEHEIM7 {"passwort":"mit \\"GEHEIM8"}';
  ok(!/GEHEIM/.test(schwaerzen(roh)) && !schwaerzen(roh).includes('\n') && /POST/.test(schwaerzen(roh)), 'Schlüssel, Cookies, Passwörter und Hashes werden geschwärzt');

  // ---------- Pflicht-Passwort und Datenordner ----------
  /** Startversuch, der scheitern soll → Ausgabe */
  const scheitert = async (umgebung) => {
    protokoll = '';
    try {
      await starten(umgebung);
      await stoppen();
      return null;
    } catch {
      server = null;
      await new Promise((r) => setTimeout(r, 50));
      return protokoll;
    }
  };
  const leer = path.join(daten, '.leer');
  ok(/Container.*kein Passwort/.test((await scheitert({ YGGDRASIL_DATA: leer, YGGDRASIL_CONTAINER: '1' })) ?? ''), 'im Container kein Start ohne Passwort, auch auf 127.0.0.1');
  ok(/YGGDRASIL_PROXY.*kein Passwort/.test((await scheitert({ YGGDRASIL_DATA: leer, YGGDRASIL_PROXY: '172.28.78.1' })) ?? ''), 'mit YGGDRASIL_PROXY kein Start ohne Passwort');
  ok(/„quatsch“/.test((await scheitert({ YGGDRASIL_PROXY: 'quatsch' })) ?? ''), 'falsches YGGDRASIL_PROXY: Start mit Erklärung abgelehnt');
  const datei0 = path.join(daten, '.keinordner');
  await fs.writeFile(datei0, '');
  ok(/Datenordner .* nicht nutzbar/.test((await scheitert({ YGGDRASIL_DATA: datei0 })) ?? ''), 'unbrauchbarer Datenordner: verständlicher Fehler');

  // ---------- Healthcheck, kaputte Adressen ----------
  protokoll = '';
  await starten();
  const rGesund = await fetch(`${B}/gesund`);
  ok(rGesund.status === 200 && (await rGesund.text()) === '{"ok":true}', 'Healthcheck ohne Anmeldung, ohne Angaben über den Server');
  ok((await mitHost('/../..//', 'x')) !== 500 && (await rohePfad('//')) === 400 && (await rohePfad('/api/%zz')) === 400, 'kaputte Adressen: 400 statt Absturz');
  ok((await fetch(`${B}/gesund`)).status === 200, 'Server läuft danach weiter');

  // ---------- Beenden während des Speicherns ----------
  const an = await json('POST', '/zugang', { passwort: 'geheim-genug-1' });
  const kEnde = { cookie: keks(an) };
  const live = await fetch(`${B}/welten/${W}/ereignisse`, { headers: kEnde });
  const liveEnde = live.text().then(() => true, () => false);
  const grossesDok = (n) => ({ dokument: { titel: 'Speicherprobe', id: 'speicherprobe', ordner: '', art: 'leinwand', daten: { n, fuellung: String(n % 10).repeat(4_000_000) } } });
  await json('PUT', `/welten/${W}/dokumente`, grossesDok(0), kEnde);
  const gewuerfelt = await (await json('POST', `/welten/${W}/wuerfe`, { ausdruck: '1w20' }, kEnde)).json(); // würfelt der Server (P24)
  // Anfrage halb senden, Signal schicken, dann den Rest: muss noch vollständig gespeichert werden
  const koerper = JSON.stringify(grossesDok(1));
  const haelfte = Math.floor(koerper.length / 2);
  const antwort = new Promise((r, nein) => {
    const q = http.request({ host: '127.0.0.1', port: PORT, method: 'PUT', path: `/api/welten/${W}/dokumente`, headers: { ...kEnde, 'content-type': 'application/json', 'content-length': Buffer.byteLength(koerper) } }, (res) => {
      res.resume();
      r(res.statusCode);
    });
    q.on('error', nein);
    q.write(koerper.slice(0, haelfte));
    setTimeout(() => q.end(koerper.slice(haelfte)), 600);
  });
  await new Promise((r) => setTimeout(r, 200));
  const endeP = beenden();
  await new Promise((r) => setTimeout(r, 150));
  const neu = await fetch(`${B}/gesund`).then((r) => r.status, () => 'zu');
  ok(neu === 'zu' || neu === 503, 'nach dem Signal werden keine neuen Anfragen angenommen');
  ok((await antwort) === 200, 'laufende Speicherung bekommt noch ihre Antwort');
  const ende = await endeP;
  ok(ende.code === 0 && ende.ms < 5000, `SIGTERM: sauber beendet (Code ${ende.code}, ${ende.ms} ms)`);
  ok(await liveEnde, 'Live-Verbindung (SSE) wird ordentlich geschlossen');
  const dokDatei = path.join(daten, W, 'speicherprobe.wb.json');
  ok(JSON.parse(await fs.readFile(dokDatei, 'utf8')).daten.n === 1, 'das zuletzt gesendete Dokument liegt vollständig auf der Platte');
  const wuerfe = await fs.readFile(path.join(daten, W, '.wuerfe.json'), 'utf8').then(JSON.parse, () => []);
  ok(!!gewuerfelt.id && wuerfe.some((w) => w.id === gewuerfelt.id && w.summe === gewuerfelt.summe), 'verzögert gespeicherte Würfe gehen beim Beenden nicht verloren');

  // Harter Abbruch (Stromausfall, kill -9) mitten in vielen Speicherungen: nie eine halbe Datei
  let heil = 0;
  for (let i = 0; i < 4; i++) {
    await starten();
    for (let n = 0; n < 6; n++) void json('PUT', `/welten/${W}/dokumente`, grossesDok(10 * i + n + 2), kEnde).catch(() => {});
    await new Promise((r) => setTimeout(r, 60 + i * 45));
    const s = server;
    server = null;
    await new Promise((r) => (s.once('exit', r), s.kill('SIGKILL')));
    const d = await fs.readFile(dokDatei, 'utf8').then(JSON.parse, () => null);
    if (d?.daten?.fuellung?.length === 4_000_000 && new Set(d.daten.fuellung).size === 1) heil++;
  }
  ok(heil === 4, 'harter Abbruch beim Speichern: Dokument bleibt immer vollständig lesbar');

  // Zwischendateien: alte räumt der nächste Start weg, frische bleiben (könnten einem anderen Prozess gehören)
  const rest = path.join(daten, W, '.karte.md.1-1.ygg-tmp');
  const frisch = path.join(daten, W, '.karte.md.1-2.ygg-tmp');
  await fs.writeFile(rest, 'halb');
  await fs.writeFile(frisch, 'halb');
  await fs.utimes(rest, new Date(Date.now() - 2 * 3600_000), new Date(Date.now() - 2 * 3600_000));
  await starten();
  await new Promise((r) => setTimeout(r, 300));
  const da = (f) => fs.access(f).then(() => true, () => false);
  ok(!(await da(rest)) && (await da(frisch)), 'Zwischendateien eines Abbruchs werden beim Start aufgeräumt');
  await json('POST', '/zugang', { passwort: 'GanzFalsch99' });
  await new Promise((r) => setTimeout(r, 50));
  ok(/Anmeldung fehlgeschlagen von 127\.0\.0\.1/.test(protokoll) && !protokoll.includes('GanzFalsch99') && !protokoll.includes('geheim-genug') && !protokoll.includes(kEnde.cookie.split('=')[1]), 'Protokoll nennt Fehlversuche, aber weder Passwort noch Cookie');
} catch (err) {
  console.error(err);
  fehler++;
} finally {
  await stoppen();
  await fs.rm(daten, { recursive: true, force: true });
}
console.log(fehler ? `\n${fehler} Prüffall/-fälle fehlgeschlagen` : '\nAlle Prüffälle bestanden');
process.exit(fehler ? 1 : 0);
