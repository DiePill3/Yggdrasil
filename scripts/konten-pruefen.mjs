// Prüffälle für Benutzerkonten und Besitz an Welten (P23) gegen einen echten Server auf Port 5196 mit temporärem Datenordner.
// Kern ist die Matrix: jede Route aus server/routen.mjs × jede Art von Besucher. Eine neue Route braucht hier einen Fall
// (Tabelle FAELLE), sonst schlägt die Prüfung fehl. Aufruf: `npm run pruefen:konten`.
import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { rechtstexteAusfuellen } from './rechtstexte-test.mjs';

const PORT = 5196;
const wurzel = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const daten = await fs.mkdtemp(path.join(os.tmpdir(), 'yggdrasil-konten-'));
process.env.YGGDRASIL_DATA = daten; // vor dem ersten Import aus server/
const env = { ...process.env, PORT: String(PORT), YGGDRASIL_HOST: '127.0.0.1', YGGDRASIL_BREMSE_MS: '0' };
delete env.YGGDRASIL_PASSWORT;
delete env.WELTENBUCH_PASSWORT;
delete env.YGGDRASIL_PROXY;

let fehler = 0;
let anzahl = 0;
const ok = (b, text, mehr = '') => {
  anzahl++;
  if (!b) fehler++;
  console.log((b ? 'OK   ' : 'FEHL ') + text + (b || !mehr ? '' : `\n       ${mehr}`));
};
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const da = (p) => fs.access(p).then(() => true, () => false);
const jsonDatei = async (...p) => JSON.parse(await fs.readFile(path.join(daten, ...p), 'utf8'));

let server;
let protokoll = '';
async function starten() {
  server = spawn(process.execPath, ['server/index.mjs'], { cwd: wurzel, env, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((bereit, nein) => {
    const lies = (d) => {
      protokoll += d;
      if (String(d).includes('läuft auf')) bereit();
    };
    server.stdout.on('data', lies);
    server.stderr.on('data', lies);
    server.on('exit', () => nein(new Error('Server ließ sich nicht starten:\n' + protokoll)));
  });
}
const stoppen = () => new Promise((r) => (server.removeAllListeners('exit'), server.on('exit', r), server.kill()));
const befehl = (skript, ...args) =>
  new Promise((r) => execFile(process.execPath, [skript, ...args], { cwd: wurzel, env }, (err, aus, feh) => r({ code: err ? (err.code ?? 1) : 0, aus: aus + feh })));

let adresse = 1;
/** Neue Besucheradresse, damit die Bremse gegen Raten andere Fälle nicht trifft */
const neueAdresse = () => ({ 'X-Forwarded-For': `203.0.113.${adresse++ % 250}` });
async function ruf(cookie, methode, pfad, body, kopf = {}) {
  const roh = Buffer.isBuffer(body);
  const r = await fetch(`http://127.0.0.1:${PORT}/api${pfad}`, {
    method: methode,
    headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined && !roh ? { 'Content-Type': 'application/json' } : {}), ...kopf },
    ...(body !== undefined ? { body: roh ? body : JSON.stringify(body) } : {}),
  });
  const puffer = Buffer.from(await r.arrayBuffer());
  const text = puffer.toString('utf8');
  let d = null;
  try {
    d = JSON.parse(text);
  } catch {
    /* kein JSON */
  }
  const gesetzt = r.headers.get('set-cookie')?.split(';')[0];
  return { status: r.status, text, d, puffer, kopf: r.headers, cookie: gesetzt && !gesetzt.endsWith('=') ? gesetzt : undefined };
}
const w = (id, rest = '') => `/welten/${encodeURIComponent(id)}${rest}`;
const pw = () => crypto.randomBytes(12).toString('base64url');
const anmelden = (name, passwort, kopf = neueAdresse()) => ruf(null, 'POST', '/zugang', { name, passwort }, kopf);
const als = async (name, passwort) => (await anmelden(name, passwort)).cookie;

/** Live-Verbindung; `zu` wird erfüllt, wenn der Server sie schließt */
async function live(cookie, welt) {
  const ab = new AbortController();
  const r = await fetch(`http://127.0.0.1:${PORT}/api${w(welt)}/ereignisse?tab=t${adresse++}`, { headers: { cookie }, signal: ab.signal });
  const k = { status: r.status, offen: true, roh: '', ende: () => ab.abort() };
  k.zu = (async () => {
    try {
      for await (const c of r.body) k.roh += Buffer.from(c).toString('utf8');
    } catch {
      /* abgebrochen */
    }
    k.offen = false;
  })();
  await warte(40);
  return k;
}
const getrennt = (k) => Promise.race([k.zu.then(() => true), warte(3000).then(() => false)]);

/** Inhalt eines Ordners als Vergleichswert (Pfad → Hash) */
async function abdruck(dir) {
  const h = crypto.createHash('sha256');
  const lauf = async (d) => {
    for (const e of (await fs.readdir(d, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = path.join(d, e.name);
      h.update(p + '\0');
      if (e.isDirectory()) await lauf(p);
      else h.update(await fs.readFile(p));
    }
  };
  await lauf(dir);
  return h.digest('hex');
}

/** Liest ein ZIP über sein Verzeichnis → Map Name → Inhalt; wirft bei falscher Prüfsumme */
function zipLesen(b) {
  const ende = b.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  let ort = b.readUInt32LE(ende + 16);
  const aus = new Map();
  for (let i = 0; i < b.readUInt16LE(ende + 10); i++) {
    const [crc, klein, , nameL, extraL, start] = [b.readUInt32LE(ort + 16), b.readUInt32LE(ort + 20), 0, b.readUInt16LE(ort + 28), b.readUInt16LE(ort + 30), b.readUInt32LE(ort + 42)];
    const name = b.subarray(ort + 46, ort + 46 + nameL).toString('utf8');
    const von = start + 30 + b.readUInt16LE(start + 26) + b.readUInt16LE(start + 28);
    const inhalt = zlib.inflateRawSync(b.subarray(von, von + klein));
    if (zlib.crc32(inhalt) !== crc) throw new Error('Prüfsumme falsch: ' + name);
    aus.set(name, inhalt);
    ort += 46 + nameL + extraL;
  }
  return aus;
}

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const pngUrl = 'data:image/png;base64,' + PNG.toString('base64');

/** Füllt eine Welt mit allem, was die Routen brauchen; nennt sie sich in jedem Inhalt „zz…“, fällt ein Leck auf. */
async function fuellen(cookie, id) {
  const put = async (m, p, b) => {
    const r = await ruf(cookie, m, w(id, p), b);
    if (r.status >= 300) throw new Error(`Vorbereitung ${m} ${p}: ${r.status} ${r.text}`);
    return r.d;
  };
  const bild = (await put('POST', '/bilder', { name: 'zz.png', daten: pngUrl })).datei;
  const karte = await put('PUT', '/cards', { card: { ordner: '', meta: { titel: 'zzOrt', typ: 'ort', bild }, text: 'zzInhalt' } });
  await put('PUT', '/cards', { card: { ...karte, text: 'zzInhalt neu' } });
  const dok = await put('PUT', '/dokumente', { dokument: { art: 'gefechtskarte', titel: 'zzKarte', ordner: '', daten: { breite: 10, hoehe: 10, ebenen: [], stempel: [], figuren: [], bild } } });
  await put('PUT', '/tisch', { gezeigt: dok.id });
  const ton = await ruf(cookie, 'POST', w(id, '/audio?name=zz.mp3'), Buffer.from('ID3zzTon'));
  const spieler = await put('PUT', '/spieler', { spieler: { name: 'zzSpieler' } });
  const c = (await ruf(null, 'POST', '/zugang', { welt: id, schluessel: spieler.schluessel })).cookie;
  return { bild, karte: karte.id, dok: dok.id, ton: ton.d?.datei ?? ton.d?.name, spieler, cookie: c };
}

try {
  // ---------- 1. Ohne Konten: alles wie bisher ----------
  await starten();
  let r = await ruf(null, 'GET', '/zugang');
  ok(r.d.konten === false && r.d.rolle === 'dm', 'Ohne Konten und Passwort: lokal gleich Spielleitung');
  await ruf(null, 'POST', '/welten', { name: 'Altwelt' });
  await ruf(null, 'POST', '/welten', { name: 'Zweite Welt' });
  ok(JSON.stringify((await ruf(null, 'GET', '/welten')).d) === JSON.stringify([{ id: 'Altwelt', name: 'Altwelt', recht: 'alle' }, { id: 'Zweite Welt', name: 'Zweite Welt', recht: 'alle' }]), 'Weltliste mit Kennung und Name');
  ok((await ruf(null, 'GET', '/konto')).status === 403 && (await ruf(null, 'GET', '/verwaltung')).status === 403, 'Kontoseite und Verwaltung gibt es ohne Konten nicht');
  ok((await ruf(null, 'POST', '/konto/registrieren', { name: 'xyz', passwort: pw() })).status === 404, 'Registrieren gibt es ohne Konten nicht');
  ok((await ruf(null, 'PATCH', w('Altwelt'), { name: 'Neu' })).status === 409, 'Umbenennen verlangt Konten');
  ok(!(await da(path.join(daten, 'Altwelt', '.welt.json'))), 'Ohne Konten entstehen keine Besitz-Dateien');
  const alt = await fuellen(null, 'Altwelt');
  await stoppen();

  // ---------- 2. Umstellung ----------
  const altPasswort = pw();
  await befehl('server/zugang.mjs', altPasswort);
  await starten();
  const dm = (await ruf(null, 'POST', '/zugang', { passwort: altPasswort })).cookie;
  const adminPw = pw();
  const einrichten = { alt: altPasswort, name: 'Chefin', anzeige: 'Die Chefin', passwort: adminPw };
  ok((await ruf(null, 'POST', '/konto/einrichten', einrichten)).status === 401, 'Einrichten: Besucher ohne Anmeldung → 401');
  ok((await ruf(alt.cookie, 'POST', '/konto/einrichten', einrichten)).status === 403, 'Einrichten: Spieler → 403');
  ok((await ruf(dm, 'POST', '/konto/einrichten', { ...einrichten, alt: 'falsch' }, neueAdresse())).status === 403, 'Einrichten: angemeldet, aber altes Passwort falsch → 403');
  ok((await ruf(dm, 'POST', '/konto/einrichten', { ...einrichten, passwort: 'kurz' })).status === 400, 'Einrichten: zu kurzes Passwort → 400');
  ok((await ruf(dm, 'POST', '/konto/einrichten', { ...einrichten, passwort: undefined })).status === 400, 'Einrichten: ohne Passwort → 400');
  await fs.writeFile(path.join(daten, '.sicherung'), 'im Weg'); // Sicherung scheitert
  r = await ruf(dm, 'POST', '/konto/einrichten', einrichten);
  ok(r.status === 500 && !r.text.includes(daten) && !(await da(path.join(daten, '.konten.json'))), 'Abbruch vor der Sicherung: Fehler, nichts umgestellt', r.text);
  ok((await ruf(dm, 'GET', w('Altwelt'))).status === 200 && (await ruf(alt.cookie, 'GET', w('Altwelt'))).status === 200, 'Nach dem Abbruch gelten alte Anmeldungen weiter');
  await fs.rm(path.join(daten, '.sicherung'));
  await fs.writeFile(path.join(daten, 'Altwelt', '.welt.json'), JSON.stringify({ name: 'Altwelt', besitzer: 'rest-eines-abbruchs' }));
  const [e1, e2] = await Promise.all([ruf(dm, 'POST', '/konto/einrichten', einrichten), ruf(dm, 'POST', '/konto/einrichten', { ...einrichten, name: 'Zweite' })]);
  const gut = e1.status === 201 ? e1 : e2;
  ok([e1.status, e2.status].sort().join() === '201,409', 'Wiederholung gelingt; zwei gleichzeitige Umstellungen: nur eine gewinnt', `${e1.status} ${e2.status}`);
  const adminName = gut.d.konto.name;
  let admin = gut.cookie;
  ok(gut.d.welten === 2 && gut.d.konto.admin === true, 'Admin übernimmt beide Welten');
  const sicherung = path.join(daten, '.sicherung', gut.d.sicherung);
  ok((await da(path.join(sicherung, '.zugang.json'))) && (await da(path.join(sicherung, 'Altwelt', '.spieler.json'))), 'Kopie der Verwaltungsdateien liegt bereit');
  ok((await ruf(dm, 'GET', '/welten')).status === 401, 'Altes Cookie der Spielleitung gilt nicht mehr');
  ok((await ruf(null, 'POST', '/zugang', { passwort: altPasswort }, neueAdresse())).status === 401, 'Altes gemeinsames Passwort gilt nicht mehr');
  r = await ruf(alt.cookie, 'GET', '/zugang');
  ok(r.d.rolle === 'spieler' && r.d.id === alt.spieler.id, 'Angemeldeter Spieler bleibt angemeldet, gleiche ID');
  ok((await ruf(null, 'POST', '/zugang', { welt: 'Altwelt', schluessel: alt.spieler.schluessel })).d.id === alt.spieler.id, 'Alter Einladungslink gilt weiter');
  ok((await ruf(admin, 'GET', w('Altwelt'))).d.cards.length === 1, 'Admin öffnet die übernommene Welt');
  ok((await ruf(admin, 'POST', '/konto/einrichten', einrichten)).status === 409, 'Zweites Einrichten → 409');
  const roh = await fs.readFile(path.join(daten, '.konten.json'), 'utf8');
  ok(!roh.includes(adminPw) && /"scrypt\$32768\$8\$3\$/.test(roh), 'Passwort liegt nur als scrypt-Hash vor');
  await stoppen();
  await starten();
  ok((await ruf(admin, 'GET', '/zugang')).d.konto?.name === adminName && (await ruf(alt.cookie, 'GET', '/zugang')).d.rolle === 'spieler', 'Anmeldungen überstehen den Neustart');

  // ---------- 3. Registrierung ----------
  const verwalten = (aktion, mehr = {}) => ruf(admin, 'POST', '/verwaltung', { aktion, ...mehr });
  const konten = {};
  const zustimmung = await rechtstexteAusfuellen(ruf, admin);
  const registrieren = (name, einladung, passwort = pw()) => ruf(null, 'POST', '/konto/registrieren', { name, anzeige: name.toUpperCase(), passwort, zustimmung, ...(einladung ? { einladung } : {}) }, neueAdresse()).then((x) => ({ ...x, passwort }));
  const einladen = async () => (await verwalten('einladen', { tage: 7 })).d.einladung;
  ok((await registrieren('ohne')).status === 403, 'Standard „nur mit Einladung“: ohne Einladung → 403');
  ok((await registrieren('raten', 'x'.repeat(32))).status === 403, 'Erfundene Einladung → 403');
  for (const name of ['anna', 'ben', 'carla']) {
    const e = await einladen();
    const x = await registrieren(name, e.schluessel);
    konten[name] = { ...x.d.konto, passwort: x.passwort, cookie: x.cookie };
    if (name === 'anna') {
      ok(x.status === 201 && x.d.konto.admin === false, 'Mit Einladung registriert, kein Admin');
      ok((await registrieren('nochmal', e.schluessel)).status === 403, 'Einladung gilt nur einmal');
      ok(!(await fs.readFile(path.join(daten, '.konten.json'), 'utf8')).includes(e.schluessel), 'Einladungsschlüssel stehen nicht im Klartext in der Datei');
    }
  }
  const eDoppelt = await einladen();
  ok((await registrieren('Anna', eDoppelt.schluessel)).status === 409, 'Vergebener Name (andere Schreibweise) → 409');
  const [p1, p2] = await Promise.all([registrieren('paar1', eDoppelt.schluessel), registrieren('paar2', eDoppelt.schluessel)]);
  ok([p1.status, p2.status].sort().join() === '201,403', 'Einladung zweimal gleichzeitig: nur ein Konto', `${p1.status} ${p2.status}`);
  const eWeg = await einladen();
  await verwalten('widerrufen', { id: eWeg.id });
  ok((await registrieren('weg', eWeg.schluessel)).status === 403, 'Widerrufene Einladung → 403');
  const eKurz = (await verwalten('einladen', { tage: 0.000001 })).d.einladung;
  await warte(120);
  ok((await registrieren('spaet', eKurz.schluessel)).status === 403, 'Abgelaufene Einladung → 403');
  await verwalten('registrierung', { art: 'offen' });
  r = await registrieren('warter');
  ok(r.status === 202 && !r.cookie, 'Offene Registrierung: Konto wartet, keine Anmeldung');
  ok((await anmelden('warter', r.passwort)).status === 403 && (await anmelden('warter', 'falsches-passwort')).status === 401, '„Wartet“ erfährt nur, wer das Passwort kennt');
  const warter = (await ruf(admin, 'GET', '/verwaltung')).d.konten.find((k) => k.name === 'warter');
  await verwalten('freigeben', { id: warter.id });
  ok((await anmelden('warter', r.passwort)).status === 200, 'Nach der Freigabe klappt die Anmeldung');
  await verwalten('registrierung', { art: 'aus' });
  const eAus = await einladen();
  ok((await registrieren('zu', eAus.schluessel)).status === 403, 'Registrierung aus: auch mit Einladung → 403');
  await verwalten('registrierung', { art: 'einladung' });

  // ---------- 4. Anmelden verrät nichts ----------
  const falsch = await anmelden('anna', 'ganz-falsches-pw');
  const unbekannt = await anmelden('gibtesnicht', 'ganz-falsches-pw');
  ok(falsch.status === 401 && unbekannt.status === 401 && falsch.text === unbekannt.text, 'Falsches Passwort und unbekannter Name: gleiche Antwort');
  const zeiten = { bekannt: [], fremd: [] };
  for (let i = 0; i < 7; i++)
    for (const [art, name] of [['bekannt', 'anna'], ['fremd', 'nie' + i]]) {
      const t = performance.now();
      await anmelden(name, 'ganz-falsches-pw');
      zeiten[art].push(performance.now() - t);
    }
  const mitte = (l) => l.sort((a, b) => a - b)[3];
  const verhaeltnis = mitte(zeiten.fremd) / mitte(zeiten.bekannt);
  ok(verhaeltnis > 0.6 && verhaeltnis < 1.7, 'Gleiche Antwortzeit bei bekanntem und unbekanntem Namen', `Verhältnis ${verhaeltnis.toFixed(2)}`);
  const gleicheAdresse = neueAdresse();
  const viele = await Promise.all(Array.from({ length: 25 }, () => anmelden('anna', 'ganz-falsches-pw', gleicheAdresse)));
  ok(viele.filter((x) => x.status === 401).length <= 10 && (await anmelden('anna', konten.anna.passwort, gleicheAdresse)).status === 429, 'Bremse: höchstens 10 Versuche je Adresse, auch gleichzeitig');

  // ---------- 5. Welten, gleiche Namen, Mitspielleitung ----------
  const { anna, ben, carla } = konten;
  const w1 = (await ruf(anna.cookie, 'POST', '/welten', { name: 'zzGeheimwelt' })).d;
  const w2 = await ruf(carla.cookie, 'POST', '/welten', { name: 'zzGeheimwelt' });
  ok(w2.status === 201 && w2.d.id !== w1.id && w2.d.name === w1.name, 'Zwei Konten dürfen gleichnamige Welten haben');
  ok((await ruf(anna.cookie, 'POST', '/welten', { name: 'ZZgeheimwelt' })).status === 409, 'Im eigenen Konto ist der Name schon vergeben');
  r = await ruf(ben.cookie, 'POST', '/welten', { name: 'Altwelt' });
  ok(r.status === 201 && r.d.id !== 'Altwelt', 'Name einer übernommenen Welt ist für andere frei und verrät nichts');
  const benWelt = r.d.id;
  const inhalt = await fuellen(anna.cookie, w1.id);
  const leitung = (c, body) => ruf(c, 'POST', w(w1.id, '/leitung'), body);
  const m1 = (await leitung(anna.cookie, { aktion: 'einladen' })).d;
  const mit = (c, welt, schluessel, annehmen) => ruf(c, 'POST', '/konto/mitleitung', { welt, schluessel, annehmen }, neueAdresse());
  ok((await mit(ben.cookie, w1.id, 'x'.repeat(32), true)).status === 404 && (await mit(ben.cookie, 'gibt-es-nicht', m1.schluessel, true)).status === 404, 'Mitspielleitung: falscher Schlüssel und unbekannte Welt → 404');
  r = await mit(ben.cookie, w1.id, m1.schluessel, false);
  ok(r.d.name === 'zzGeheimwelt' && (await ruf(ben.cookie, 'GET', w(w1.id))).status === 404, 'Ansehen der Einladung gibt noch kein Recht');
  ok((await mit(ben.cookie, w1.id, m1.schluessel, true)).status === 200 && (await ruf(ben.cookie, 'GET', w(w1.id))).d.recht === 'mitleitung', 'Annehmen macht zur Mitspielleitung');
  ok((await mit(carla.cookie, w1.id, m1.schluessel, true)).status === 404, 'Einladung zur Mitspielleitung gilt nur einmal');
  const m2 = (await leitung(anna.cookie, { aktion: 'einladen' })).d;
  await leitung(anna.cookie, { aktion: 'widerrufen', id: m2.id });
  ok((await mit(carla.cookie, w1.id, m2.schluessel, true)).status === 404, 'Widerrufene Einladung zur Mitspielleitung → 404');
  const listen = async (c) => (await ruf(c, 'GET', '/welten')).d.map((x) => `${x.name}/${x.recht}`).join();
  ok((await listen(ben.cookie)) === 'Altwelt/besitzer,zzGeheimwelt/mitleitung', 'Weltliste: eigene und geteilte', await listen(ben.cookie));
  ok((await listen(admin)) === 'Altwelt/besitzer,Zweite Welt/besitzer', 'Admin sieht in der Weltliste nur eigene Welten', await listen(admin));
  r = await ruf(admin, 'GET', '/verwaltung');
  ok(r.d.welten.some((x) => x.id === w1.id && x.besitzer === anna.id && x.groesse > 0), 'Verwaltung nennt Name, Größe und Besitzer fremder Welten');
  ok(!/scrypt|"hash"|"sitzung"|zzOrt|zzInhalt/.test(r.text), 'Verwaltung enthält weder Hashes noch Inhalte');
  ok((await verwalten('zuordnen', { welt: w1.id, id: r.d.konten.find((k) => k.name === adminName).id })).status === 409, 'Admin kann sich keine Welt mit Besitzer zuteilen');

  // ---------- 6. Matrix: jede Route × jeder Besucher ----------
  const { ROUTEN, tabellePruefen } = await import('../server/routen.mjs');
  const wirft = (zeile) => {
    try {
      tabellePruefen([zeile]);
      return false;
    } catch {
      return true;
    }
  };
  ok(
    wirft(['GET', '/welten/:welt/neu', {}]) && wirft(['GET', '/welten/:welt/neu']) && wirft(['GET', '/neu', { dm: () => 0 }]) && wirft(['GET', '/welten/:welt/neu', { offen: () => 0 }]) && wirft(['GET', '/welten/liste', { angemeldet: () => 0 }]),
    'Route ohne oder mit unpassender Rechteangabe: Der Server startet nicht',
  );
  const index = await fs.readFile(path.join(wurzel, 'server/index.mjs'), 'utf8');
  ok((index.match(/\/api\//g) ?? []).length === 1 && /startsWith\('\/api\/'\)\) return await handleApi/.test(index), 'index.mjs leitet alles unter /api/ an die Tabelle');

  // darf: b = Besitzer, m = Mitspielleitung, s = Spieler. ok: erwartete Antwort der Berechtigten (Status, sonst je Rolle)
  const D = encodeURIComponent(inhalt.dok);
  const K = encodeURIComponent(inhalt.karte);
  const wurf = { ausdruck: '1d6' };
  const FAELLE = {
    'GET /welten/:welt': { darf: 'bms' },
    'PATCH /welten/:welt': { darf: 'b', body: { name: 'zzGeheimwelt' } },
    'DELETE /welten/:welt': { darf: 'b', body: { name: 'falscher Name' }, b: 400 },
    'GET /welten/:welt/daten': { darf: 'b' },
    'GET /welten/:welt/speicher': { darf: 'bm' },
    'GET /welten/:welt/obsidian': { darf: 'bm' },
    'GET /welten/:welt/obsidian/alles': { darf: 'b' },
    'GET /welten/:welt/obsidian/vorschau': { darf: 'bm', q: '?id=fehlt', b: 404, m: 404 },
    'POST /welten/:welt/obsidian': { darf: 'bm', body: { id: 'fehlt', ersetzen: true }, b: 404, m: 404 },
    'GET /welten/:welt/sperre': { darf: 'b' },
    'POST /welten/:welt/sperre': { darf: 'b', body: { text: 'zzStellungnahme' }, b: 409 },
    'GET /welten/:welt/leitung': { darf: 'bm' },
    'POST /welten/:welt/leitung': { darf: 'b', body: { aktion: 'widerrufen', id: 'x' } },
    'DELETE /welten/:welt/leitung': { darf: 'bm', b: 409, zuletzt: true },
    'GET /welten/:welt/ereignisse': { darf: 'bms', strom: true },
    'GET /welten/:welt/ton': { darf: 'bms' },
    'POST /welten/:welt/ton': { darf: 'bms', body: {}, b: 409, m: 409, s: 409 },
    'GET /welten/:welt/gruppe': { darf: 'bms' },
    'POST /welten/:welt/gruppe': { darf: 'bms', body: {}, b: 404, m: 404, s: 404 },
    'POST /welten/:welt/zeigen': { darf: 'bms', body: {}, b: 400, m: 400, s: 400 },
    'GET /welten/:welt/quests': { darf: 'bms' },
    'POST /welten/:welt/quests': { darf: 'bms', body: {}, b: 404, m: 404, s: 403 },
    'GET /welten/:welt/wuerfe': { darf: 'bms' },
    'POST /welten/:welt/wuerfe': { darf: 'bms', body: wurf, b: 201, m: 201, s: 201 },
    'DELETE /welten/:welt/wuerfe': { darf: 'bm', s: 403 },
    'GET /welten/:welt/wurfkarten/:datei': { darf: 'bms', datei: 'einstellung' },
    'PUT /welten/:welt/wurfkarten/:datei': { darf: 'bm', datei: 'einstellung', body: {}, s: 403 },
    'POST /welten/:welt/wurfkarten': { darf: 'bms', body: {}, b: 400, m: 400, s: 403 },
    'POST /welten/:welt/wurfkarten/:datei': { darf: 'bms', datei: 'schaden', body: {}, b: 404, m: 404, s: 404 },
    'POST /welten/:welt/zufall': { darf: 'bms', body: {}, b: 404, m: 404, s: 404 },
    'GET /welten/:welt/bibliothek': { darf: 'bms' },
    'PUT /welten/:welt/bibliothek': { darf: 'bm', body: {} },
    'POST /welten/:welt/bibliothek': { darf: 'bms', body: {}, b: 404, m: 404, s: 403 },
    'GET /welten/:welt/musik': { darf: 'bms' },
    'PUT /welten/:welt/musik': { darf: 'bm', body: {} },
    'POST /welten/:welt/musik': { darf: 'bm', body: {}, b: 400, m: 400 },
    'GET /welten/:welt/audio': { darf: 'bm' },
    'POST /welten/:welt/audio': { darf: 'bm', q: '?name=zz2.mp3', body: Buffer.from('ID3zz'), b: 201, m: 201 },
    'DELETE /welten/:welt/audio': { darf: 'bm', b: 400, m: 400 },
    'GET /welten/:welt/audio/:datei': { darf: 'bms', datei: inhalt.ton, s: 404 },
    'HEAD /welten/:welt/audio/:datei': { darf: 'bms', datei: inhalt.ton, s: 404 },
    'GET /welten/:welt/bogen': { darf: 's' },
    'PUT /welten/:welt/figur': { darf: 's', body: {}, s: 403 },
    'PUT /welten/:welt/kampf': { darf: 's', body: {}, s: 403 },
    'PUT /welten/:welt/marken': { darf: 's', body: {}, s: 403 },
    'PUT /welten/:welt/flaechen': { darf: 's', body: {}, s: 403 },
    'PUT /welten/:welt/tuer': { darf: 's', body: {}, s: 403 },
    'POST /welten/:welt/ordner': { darf: 'bm', body: { pfad: 'zzNeu' }, b: 201, m: 201 },
    'PATCH /welten/:welt/ordner': { darf: 'bm', body: { von: 'fehlt', nach: 'fehlt2' }, b: 404, m: 404 },
    'DELETE /welten/:welt/ordner': { darf: 'bm', q: '?pfad=fehlt', b: 404, m: 404 },
    'PUT /welten/:welt/cards': { darf: 'bm', body: { card: { ordner: '', meta: { titel: 'zzNeueKarte', typ: 'ort' }, text: '' } } },
    'POST /welten/:welt/cards': { darf: 'bm', body: { aenderung: { art: 'tag-dazu', tag: 'zzTag' }, karten: [{ id: 'fehlt', stand: '' }] }, s: 403 },
    'DELETE /welten/:welt/cards': { darf: 'bm', q: '?id=fehlt', b: 404, m: 404 },
    'PUT /welten/:welt/dokumente': { darf: 'bms', body: { dokument: { art: 'notizen', titel: 'zzNeu', ordner: '', daten: {} } }, s: 403 },
    'DELETE /welten/:welt/dokumente': { darf: 'bm', q: '?id=fehlt', b: 404, m: 404 },
    'POST /welten/:welt/bilder': { darf: 'bm', body: { name: 'zz3.png', daten: pngUrl }, b: 201, m: 201 },
    'GET /welten/:welt/bilder/:datei': { darf: 'bms', datei: inhalt.bild },
    'HEAD /welten/:welt/bilder/:datei': { darf: 'bms', datei: inhalt.bild },
    'DELETE /welten/:welt/bilder': { darf: 'bm', q: '?datei=fehlt.png', b: 404, m: 404 },
    'GET /welten/:welt/papierkorb': { darf: 'bm' },
    'POST /welten/:welt/papierkorb': { darf: 'bm', body: { name: 'fehlt' }, b: 404, m: 404 },
    'DELETE /welten/:welt/papierkorb': { darf: 'bm' },
    'GET /welten/:welt/vorlagen': { darf: 'bm' },
    'PUT /welten/:welt/vorlagen': { darf: 'bm', body: { vorlage: { name: 'zzVorlage', typ: 'ort', text: '' } } },
    'DELETE /welten/:welt/vorlagen': { darf: 'bm', q: '?id=fehlt' },
    'GET /welten/:welt/typen': { darf: 'bms' },
    'PUT /welten/:welt/typen': { darf: 'bm', body: { typen: [] } },
    'GET /welten/:welt/spieler': { darf: 'bm' },
    'PUT /welten/:welt/spieler': { darf: 'bm', body: { spieler: { name: 'zzNeu' } } },
    'DELETE /welten/:welt/spieler': { darf: 'bm', q: '?id=fehlt', b: 404, m: 404 },
    'GET /welten/:welt/tisch': { darf: 'bms' },
    'PUT /welten/:welt/tisch': { darf: 'bm', body: { gezeigt: inhalt.dok } },
    'POST /welten/:welt/karte': { darf: 'bm', body: { dok: inhalt.dok }, s: 403 },
    'PUT /welten/:welt/marker': { darf: 'bms', body: { dok: inhalt.dok }, b: 404, m: 404, s: 403 },
    'PUT /welten/:welt/messung': { darf: 'bms', body: { dok: inhalt.dok, punkte: null }, s: 403 },
    'GET /welten/:welt/versionen': { darf: 'bm', q: `?art=karte&id=${K}` },
    'POST /welten/:welt/versionen': { darf: 'bm', q: `?art=karte&id=${K}`, body: {}, b: 400, m: 400 },
    'DELETE /welten/:welt/versionen': { darf: 'b' },
    'POST /welten/:welt/export': { darf: 'bm', body: { dateien: { 'index.html': 'zzExport' }, bilder: [] } },
    'GET /welten/:welt/export': { darf: 'bm' },
  };
  // Alles außerhalb von Welten: wer darf (o = ohne Anmeldung, k = Konto, a = Admin, s = Spieler)
  const ALLGEMEIN = {
    'GET /gesund': 'oksa',
    'GET /zugang': 'oksa',
    'POST /zugang': 'oksa',
    'DELETE /zugang': 'oksa',
    'GET /internet/echo/:wert': 'oksa',
    'POST /konto/link': 'oksa',
    'POST /konto/registrieren': 'oksa',
    'POST /konto/zuruecksetzen': 'oksa',
    'GET /rechtliches': 'oksa',
    'GET /rechtliches/:seite': 'oksa',
    'POST /meldungen': 'oksa',
    'GET /internet': 'a',
    'GET /internet/dateien': 'a',
    'POST /internet': 'a',
    'POST /konto/einrichten': 'a',
    'GET /konto': 'ka',
    'POST /konto': 'ka',
    'GET /konto/daten': 'ka',
    'POST /konto/mitleitung': 'ka',
    'POST /konto/welten': 'ka',
    'GET /verwaltung': 'a',
    'GET /verwaltung/protokoll': 'a',
    'POST /verwaltung': 'a',
    'GET /verwaltung/rechtliches': 'a',
    'POST /verwaltung/rechtliches': 'a',
    'GET /verwaltung/meldungen': 'a',
    'POST /verwaltung/meldungen': 'a',
    'GET /verwaltung/meldungen/:nummer/bilder/:datei': 'a',
    'GET /sicherung': 'a',
    'POST /sicherung': 'a',
    'GET /konto/sicherungen': 'ka',
    'POST /konto/sicherungen': 'ka',
    'GET /welten': 'ksa',
    'POST /welten': 'ka',
    'POST /import/obsidian': 'ka',
    'GET /import/obsidian/:id': 'ka',
    'POST /import/obsidian/:id': 'ka',
    'DELETE /import/obsidian/:id': 'ka',
  };
  const tabelle = new Map(ROUTEN.map(([m, p, z]) => [`${m} ${p}`, z]));
  const ohneFall = [...tabelle.keys()].filter((k) => !FAELLE[k] && !ALLGEMEIN[k]);
  ok(!ohneFall.length, 'Jede Route der Tabelle hat hier einen Prüffall', 'ohne Fall: ' + ohneFall.join(', '));
  const zuViel = [...Object.keys(FAELLE), ...Object.keys(ALLGEMEIN)].filter((k) => !tabelle.has(k));
  ok(!zuViel.length, 'Kein Prüffall ohne Route', zuViel.join(', '));

  const weg = 'zzgeheimwelt-0000000000'; // sieht aus wie eine echte Kennung, gibt es aber nicht
  const akteure = {
    Besucher: null,
    'fremdes Konto': carla.cookie,
    'Admin ohne Besitz': admin,
    'Spieler anderer Welt': alt.cookie,
  };
  const stelle = (cookie, schluessel, welt) => {
    const f = FAELLE[schluessel];
    const [methode, muster] = schluessel.split(' ');
    return ruf(cookie, methode, muster.replace(':welt', encodeURIComponent(welt)).replace(':datei', encodeURIComponent(f.datei ?? '')) + (f.q ?? ''), ['GET', 'HEAD'].includes(methode) ? undefined : f.body);
  };
  const vorher = await abdruck(path.join(daten, w1.id));
  for (const [wer, cookie] of Object.entries(akteure)) {
    const schlecht = [];
    await Promise.all(
      Object.keys(FAELLE).map(async (s) => {
        const [fremd, leer] = await Promise.all([stelle(cookie, s, w1.id), stelle(cookie, s, weg)]);
        const soll = cookie ? 404 : 401;
        if (fremd.status !== soll || leer.status !== soll || fremd.text !== leer.text || /zz/i.test(fremd.text)) schlecht.push(`${s}: ${fremd.status}/${leer.status} ${fremd.text.slice(0, 80)}`);
      }),
    );
    ok(!schlecht.length, `${wer}: alle ${Object.keys(FAELLE).length} Welt-Routen → ${cookie ? '404 wie eine Welt, die es nicht gibt' : '401'}`, schlecht.join('\n       '));
  }
  for (const [wer, cookie] of Object.entries(akteure)) {
    const a = await ruf(cookie, 'GET', w(w1.id, '/gibt/es/nicht'));
    const b = await ruf(cookie, 'PATCH', w(w1.id, '/cards'), {});
    ok([a, b].every((x) => x.status === (cookie ? 404 : 401)), `${wer}: auch unbekannte Pfade und Methoden verraten die Welt nicht`, `${a.status} ${b.status}`);
  }
  ok((await abdruck(path.join(daten, w1.id))) === vorher, 'Die fremden Anfragen haben in der Welt nichts verändert');
  for (const boese of ['..', '.', '.sicherung', '%2e%2e%2fAltwelt', `${w1.id}%2f.bilder`, '.konten.json', `${w1.id}%00`]) {
    const x = await ruf(carla.cookie, 'GET', `/welten/${boese}/cards`);
    if (![400, 404, 405].includes(x.status) || /zz/i.test(x.text)) ok(false, `Kennung „${boese}“ abgelehnt`, `${x.status} ${x.text.slice(0, 80)}`);
  }

  const drin = { b: anna.cookie, m: ben.cookie, s: inhalt.cookie };
  const namen = { b: 'Besitzer', m: 'Mitspielleitung', s: 'Spieler' };
  const reihe = Object.keys(FAELLE).sort((a, b) => !!FAELLE[a].zuletzt - !!FAELLE[b].zuletzt);
  for (const rolle of 'bsm') {
    const schlecht = [];
    for (const s of reihe) {
      const f = FAELLE[s];
      if (f.strom) {
        const k = await live(drin[rolle], w1.id);
        if (k.status !== 200 || !k.roh.includes('hallo')) schlecht.push(`${s}: ${k.status}`);
        k.ende();
        continue;
      }
      const x = await stelle(drin[rolle], s, w1.id);
      const darf = f.darf.includes(rolle);
      const soll = darf ? (f[rolle] ?? 200) : 403;
      if (x.status !== soll || (darf && /Welt nicht gefunden|(darf|dürfen) das/.test(x.text))) schlecht.push(`${s}: ${x.status} statt ${soll} ${x.text.slice(0, 90)}`);
    }
    ok(!schlecht.length, `${namen[rolle]}: alle Welt-Routen wie vorgesehen`, schlecht.join('\n       '));
  }
  ok((await ruf(ben.cookie, 'GET', w(w1.id))).status === 404, 'Mitspielleitung hat die Welt verlassen und sieht sie nicht mehr');

  // Allgemeine Routen
  {
    const rollen = { o: null, k: carla.cookie, a: admin, s: alt.cookie };
    const schlecht = [];
    for (const [s, darf] of Object.entries(ALLGEMEIN)) {
      const [methode, muster] = s.split(' ');
      for (const [rolle, cookie] of Object.entries(rollen)) {
        const x = await ruf(cookie, methode, muster.replace(/:\w+/g, 'abc'), methode === 'POST' ? {} : undefined, neueAdresse());
        const abgelehnt = [401, 403].includes(x.status) && /Bitte anmelden|dürfen das|darf das/.test(x.text);
        if (abgelehnt === darf.includes(rolle)) schlecht.push(`${s} als ${rolle}: ${x.status} ${x.text.slice(0, 80)}`);
      }
    }
    ok(!schlecht.length, 'Allgemeine Routen: nur die vorgesehenen Rollen', schlecht.join('\n       '));
  }

  // ---------- 7. Medien und Antworten nicht für andere aufheben ----------
  r = await ruf(anna.cookie, 'GET', w(w1.id, `/bilder/${inhalt.bild}`));
  ok(/^private/.test(r.kopf.get('cache-control')) && !/public/.test(r.kopf.get('cache-control')), 'Bilder: Cache-Control private', r.kopf.get('cache-control'));
  ok((await ruf(anna.cookie, 'GET', w(w1.id))).kopf.get('cache-control') === 'no-store', 'JSON-Antworten: no-store');
  r = await ruf(anna.cookie, 'GET', w(w1.id, '/export'));
  ok(zipLesen(r.puffer).get('wiki/index.html')?.toString() === 'zzExport', 'Wiki-Export kommt als ZIP');
  ok((await ruf(anna.cookie, 'POST', w(w1.id, '/export'), { dateien: { 'index.html': 'x' }, bilder: [] })).d.ordner === '', 'Der Export verrät keinen Serverpfad');

  // ---------- 8. Sitzungen enden sofort ----------
  let kanal = await live(anna.cookie, w1.id);
  const zweit = await als('anna', anna.passwort);
  const annaPw2 = pw();
  ok((await ruf(anna.cookie, 'POST', '/konto', { aktion: 'passwort', alt: 'falsch-falsch', passwort: annaPw2 }, neueAdresse())).status === 403, 'Passwort ändern verlangt das alte');
  r = await ruf(anna.cookie, 'POST', '/konto', { aktion: 'passwort', alt: anna.passwort, passwort: annaPw2 });
  ok(r.status === 200 && (await getrennt(kanal)), 'Passwortwechsel trennt offene Live-Verbindungen');
  ok((await ruf(anna.cookie, 'GET', '/konto')).status === 401 && (await ruf(zweit, 'GET', '/konto')).status === 401, 'Passwortwechsel beendet alle alten Sitzungen');
  anna.cookie = r.cookie;
  anna.passwort = annaPw2;
  ok((await ruf(anna.cookie, 'GET', '/konto')).status === 200, 'Das Gerät mit der Änderung bleibt angemeldet');
  const nochEins = await als('anna', anna.passwort);
  r = await ruf(anna.cookie, 'POST', '/konto', { aktion: 'alleAbmelden' });
  ok((await ruf(nochEins, 'GET', '/konto')).status === 401 && (await ruf(r.cookie, 'GET', '/konto')).status === 200, 'Alle Geräte abmelden');
  anna.cookie = r.cookie;
  kanal = await live(anna.cookie, w1.id);
  const spielerKanal = await live(inhalt.cookie, w1.id);
  await verwalten('sperren', { id: anna.id });
  ok(await getrennt(kanal), 'Sperre trennt offene Live-Verbindungen');
  ok((await ruf(anna.cookie, 'GET', '/konto')).status === 401, 'Sperre beendet die Sitzung');
  ok((await anmelden('anna', anna.passwort)).status === 403 && (await anmelden('anna', 'ganz-falsches-pw')).text === unbekannt.text, '„Gesperrt“ erfährt nur, wer das Passwort kennt');
  ok(spielerKanal.offen && (await ruf(inhalt.cookie, 'GET', w(w1.id))).status === 200, 'Spieler in der Welt des gesperrten Kontos spielen weiter');
  spielerKanal.ende();
  await verwalten('entsperren', { id: anna.id });
  ok((await ruf(anna.cookie, 'GET', '/konto')).status === 401, 'Nach dem Entsperren gilt das alte Cookie nicht wieder');
  anna.cookie = await als('anna', anna.passwort);
  // Mitspielleitung entfernen
  const m3 = (await leitung(anna.cookie, { aktion: 'einladen' })).d;
  await mit(ben.cookie, w1.id, m3.schluessel, true);
  kanal = await live(ben.cookie, w1.id);
  await leitung(anna.cookie, { aktion: 'entfernen', id: ben.id });
  ok((await getrennt(kanal)) && (await ruf(ben.cookie, 'GET', w(w1.id))).status === 404, 'Entfernte Mitspielleitung: Verbindung weg, Welt unsichtbar');

  // ---------- 9. Zurücksetzen ----------
  const link = (await verwalten('zuruecksetzen', { id: anna.id })).d.link;
  const link2 = (await verwalten('zuruecksetzen', { id: anna.id })).d.link;
  const zurueck = (schluessel, passwort) => ruf(null, 'POST', '/konto/zuruecksetzen', { schluessel, passwort }, neueAdresse());
  ok((await zurueck(link.schluessel, pw())).status === 403, 'Ein neuer Rücksetz-Link macht den alten ungültig');
  anna.passwort = pw();
  r = await zurueck(link2.schluessel, anna.passwort);
  ok(r.status === 200 && (await ruf(anna.cookie, 'GET', '/konto')).status === 401, 'Zurücksetzen klappt und beendet alte Sitzungen');
  anna.cookie = r.cookie;
  ok((await zurueck(link2.schluessel, pw())).status === 403, 'Rücksetz-Link gilt nur einmal');
  const link3 = (await verwalten('zuruecksetzen', { id: anna.id })).d.link;
  const kd = await jsonDatei('.konten.json');
  kd.konten.find((k) => k.id === anna.id).ruecksetzen.bis = Date.now() - 1;
  await fs.writeFile(path.join(daten, '.konten.json'), JSON.stringify(kd, null, 2));
  ok((await zurueck(link3.schluessel, pw())).status === 403, 'Abgelaufener Rücksetz-Link → 403');

  // ---------- 10. Rollen in der Verwaltung ----------
  const adminId = (await ruf(admin, 'GET', '/konto')).d.id;
  ok((await verwalten('admin', { id: adminId, an: false })).status === 409, 'Der letzte Admin kann seine Rolle nicht abgeben');
  ok((await verwalten('loeschen', { id: anna.id })).status === 409 && (await ruf(anna.cookie, 'GET', w(w1.id))).status === 200, 'Admin löscht kein Konto, dem noch Welten gehören');
  await verwalten('admin', { id: carla.id, an: true });
  ok((await ruf(carla.cookie, 'GET', '/verwaltung')).status === 200 && (await ruf(carla.cookie, 'GET', w(w1.id))).status === 404, 'Neuer Admin: Verwaltung ja, fremde Welt nein');
  await verwalten('admin', { id: carla.id, an: false });
  ok((await ruf(carla.cookie, 'GET', '/verwaltung')).status === 403, 'Rolle entzogen: Verwaltung sofort zu');

  // ---------- 11. Eigene Daten, Übergeben, Löschen ----------
  r = await ruf(anna.cookie, 'GET', '/konto/daten');
  const zip = zipLesen(r.puffer);
  const zipNamen = [...zip.keys()];
  ok(zipNamen.includes(`welten/${w1.id}/.bilder/${inhalt.bild}`) && zip.get(`welten/${w1.id}/.bilder/${inhalt.bild}`).equals(PNG), 'Daten-ZIP enthält Bilder unverändert');
  ok(zipNamen.some((n) => n.endsWith('.md')) && zipNamen.every((n) => n.startsWith(`welten/${w1.id}/`) || ['konto.json', 'LIESMICH.txt'].includes(n)), 'Daten-ZIP enthält nur eigene Welten', zipNamen.join());
  ok(!/scrypt|"hash"|"sitzung"/.test(r.puffer.toString('latin1') + zip.get('konto.json')), 'Daten-ZIP enthält keine Hashes');
  const m4 = (await leitung(anna.cookie, { aktion: 'einladen' })).d;
  await mit(ben.cookie, w1.id, m4.schluessel, true);
  ok((await leitung(anna.cookie, { aktion: 'uebergeben', id: carla.id })).status === 400, 'Übergeben nur an eine Mitspielleitung');
  const extra = (await ruf(anna.cookie, 'POST', '/welten', { name: 'Wegwerfwelt' })).d.id;
  const loeschen = (passwort, welten) => ruf(anna.cookie, 'POST', '/konto', { aktion: 'loeschen', passwort, welten }, neueAdresse());
  ok((await loeschen('falsch-falsch', {})).status === 403, 'Konto löschen verlangt das Passwort');
  ok((await loeschen(anna.passwort, {})).status === 409 && (await da(path.join(daten, extra))), 'Welt mit Mitspielleitung verlangt eine Entscheidung; bis dahin bleibt alles');
  ok((await loeschen(anna.passwort, { [w1.id]: carla.id })).status === 400, 'Übergabe an Unbeteiligte → 400');
  kanal = await live(anna.cookie, extra);
  r = await loeschen(anna.passwort, { [w1.id]: ben.id });
  ok(r.status === 200 && r.d.geloescht === 1 && r.d.uebergeben === 1 && (await getrennt(kanal)), 'Konto gelöscht: eine Welt weg, eine übergeben, Verbindung getrennt', r.text);
  ok(!(await da(path.join(daten, extra))) && (await ruf(ben.cookie, 'GET', w(w1.id))).d.recht === 'besitzer', 'Übergebene Welt gehört jetzt der Mitspielleitung');
  ok((await ruf(anna.cookie, 'GET', '/konto')).status === 401 && (await anmelden('anna', anna.passwort)).text === unbekannt.text, 'Gelöschtes Konto: Anmeldung wie unbekannter Name');
  ok((await ruf(inhalt.cookie, 'GET', w(w1.id))).status === 200, 'Spieler der übergebenen Welt bleiben angemeldet');
  ok((await ruf(admin, 'POST', '/konto', { aktion: 'loeschen', passwort: adminPw, welten: {} })).status === 409, 'Der letzte Admin kann sein Konto nicht löschen');

  // ---------- 12. Kaputte Dateien, fehlender Besitz ----------
  await fs.writeFile(path.join(daten, benWelt, '.welt.json'), '{kaputt');
  ok((await ruf(ben.cookie, 'GET', w(benWelt))).status === 404, 'Kaputte Besitzangabe: niemand hat Zugriff');
  ok((await verwalten('zuordnen', { welt: benWelt, id: ben.id })).status === 200 && (await ruf(ben.cookie, 'GET', w(benWelt))).status === 200, 'Admin ordnet eine Welt ohne Besitzer zu');
  const gutKonten = await fs.readFile(path.join(daten, '.konten.json'));
  await fs.writeFile(path.join(daten, '.konten.json'), '{');
  ok((await ruf(null, 'GET', '/welten')).status === 401 && (await ruf(ben.cookie, 'GET', '/konto')).status === 200, 'Kontendatei im Betrieb kaputt: letzter Stand gilt, nichts steht offen');
  await fs.rm(path.join(daten, '.konten.json'));
  ok((await ruf(null, 'GET', '/welten')).status === 401, 'Kontendatei im Betrieb gelöscht: nichts steht offen');
  await fs.writeFile(path.join(daten, '.konten.json'), '{');
  await stoppen();
  ok(await starten().then(() => false, () => true), 'Mit kaputter Kontendatei startet der Server nicht');
  await fs.writeFile(path.join(daten, '.konten.json'), gutKonten);

  // ---------- 13. Befehle ----------
  await starten();
  let b = await befehl('server/zugang.mjs', 'irgendein-passwort');
  ok(b.code === 1 && b.aus.includes('npm run konten'), 'npm run passwort erklärt sich mit Konten');
  b = await befehl('server/konten-befehl.mjs', 'liste');
  ok(b.code === 0 && b.aus.includes('ben') && b.aus.includes('Altwelt'), 'npm run konten -- liste');
  b = await befehl('server/konten-befehl.mjs', 'passwort', 'ben');
  const benPw = pw();
  r = await zurueck(/r=([\w-]+)/.exec(b.aus)?.[1], benPw);
  ok(b.code === 0 && r.status === 200 && (await ruf(ben.cookie, 'GET', '/konto')).status === 401, 'Rücksetz-Link vom Befehl gilt im laufenden Server');
  const md = path.join(daten, '.test-import.md');
  await fs.writeFile(md, '# Import\n\n## Ein Ort\n\nText dazu\n');
  b = await befehl('scripts/import-markdown.mjs', md, 'Neue Importwelt');
  ok(b.code === 1 && b.aus.includes('--konto='), 'Import in eine unbekannte Welt fragt nach dem Besitzer', b.aus);
  b = await befehl('scripts/import-markdown.mjs', md, 'Neue Importwelt', '--konto=ben');
  ok(b.code === 0 && (await listen(r.cookie)).includes('Neue Importwelt/besitzer'), 'Import mit --konto legt die Welt für dieses Konto an', b.aus);
  b = await befehl('scripts/import-markdown.mjs', md, 'zzGeheimwelt');
  ok(b.code === 1 && b.aus.includes(w1.id), 'Import bei mehrdeutigem Namen nennt die Kennungen', b.aus);
  await stoppen();
  ok(![adminPw, altPasswort, benPw, anna.passwort, link2.schluessel, alt.spieler.schluessel].some((g) => protokoll.includes(g)) && !protokoll.includes('scrypt$'), 'Protokoll enthält keine Passwörter und Schlüssel');

  // Einrichten per Befehl, auf leerem Datenordner
  env.YGGDRASIL_DATA = path.join(daten, 'leer');
  await fs.mkdir(env.YGGDRASIL_DATA);
  b = await befehl('server/konten-befehl.mjs', 'einrichten', 'Paula');
  await starten();
  ok(b.code === 0 && (await anmelden('paula', '')).status === 401, 'Einrichten per Befehl: ohne gesetztes Passwort keine Anmeldung', b.aus);
  ok((await zurueck(/r=([\w-]+)/.exec(b.aus)?.[1], pw())).d.konto?.admin === true, 'Einrichten per Befehl: der Link setzt das erste Passwort');
  await stoppen();
} catch (err) {
  ok(false, 'Prüfung abgebrochen', err.stack + '\n' + protokoll.slice(-1500));
} finally {
  if (server && server.exitCode === null && server.signalCode === null) await stoppen();
  await fs.rm(daten, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
}
console.log(fehler ? `\n${fehler} von ${anzahl} Prüfungen fehlgeschlagen` : `\nAlle ${anzahl} Prüfungen bestanden`);
process.exit(fehler ? 1 : 0);
