// Prüffälle für Grenzen, Bremse und das Löschen von Welten (P27). Der Server läuft im selben Prozess auf einem freien Port mit
// temporärem Datenordner; so lassen sich Uhr und Datenträger stellen, statt zu warten oder Platz zu füllen.
// Aufruf: `npm run pruefen:grenzen`.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { rechtstexteAusfuellen } from './rechtstexte-test.mjs';

const daten = await fs.mkdtemp(path.join(os.tmpdir(), 'yggdrasil-grenzen-'));
process.env.YGGDRASIL_DATA = daten; // vor dem ersten Import aus server/
process.env.YGGDRASIL_BREMSE_MS = '0';
for (const n of ['YGGDRASIL_PASSWORT', 'WELTENBUCH_PASSWORT', 'YGGDRASIL_PROXY']) delete process.env[n];

const lade = (n) => import(`../server/${n}.mjs`);
const { uhrVorstellen } = await lade('uhr');
const { handleApi } = await lade('routen');
const { fehlerSenden } = await lade('antworten');
const { kontenAuffrischen, kontenLaden, erstesKonto, erstesKontoSpeichern, grenzenVon, kontoMitId } = await lade('konten');
const { zugangLaden, anfragePruefen } = await lade('zugang');
const { bremsen, bremseStand, platzNehmen, versuch, adressNetz, adresseGekuerzt, EIMER, VERSUCHE } = await lade('bremse');
const { bestand, kontoVerbrauch, ordnerGroesse, plattenmesserSetzen } = await lade('verbrauch');
const { pflege } = await lade('pflege');
const { vorgaengeLesen } = await lade('vorgaenge');
const { alleTrennen } = await lade('ereignisse');
const { weltAustauschen, weltEinhaengen } = await lade('besitz');

const KB = 1024;
const MB = 1024 * KB;
const TAG = 864e5;
let fehler = 0;
let anzahl = 0;
const ok = (b, text, mehr = '') => {
  anzahl++;
  if (!b) fehler++;
  console.log((b ? 'OK   ' : 'FEHL ') + text + (b || !mehr ? '' : `\n       ${mehr}`));
};
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const da = (...p) => fs.access(path.join(daten, ...p)).then(() => true, () => false);
const wirft = (fn) => {
  try {
    fn();
    return null;
  } catch (err) {
    return err;
  }
};
const pw = () => crypto.randomBytes(12).toString('base64url');
const zufall = (n) => crypto.randomBytes(n);
/** `n` Aufrufe, je 50 zugleich (mehr offene Verbindungen nimmt Windows nicht auf einmal an) */
async function wellen(n, fn) {
  const aus = [];
  while (aus.length < n) aus.push(...(await Promise.all(Array.from({ length: Math.min(50, n - aus.length) }, fn))));
  return aus;
}

const server = http.createServer(async (req, res) => {
  try {
    await kontenAuffrischen();
    anfragePruefen(req);
    await handleApi(req, res, new URL(req.url, 'http://localhost'));
  } catch (err) {
    fehlerSenden(req, res, err);
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port;

/** Anfrage; `kopf` überschreibt alles, `senden(req)` schickt den Körper selbst */
function ruf(cookie, methode, pfad, body, { kopf = {}, senden } = {}) {
  const roh = Buffer.isBuffer(body) ? body : body === undefined ? null : Buffer.from(JSON.stringify(body));
  return new Promise((r, nein) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, method: methode, path: `/api${pfad}`, agent: false, headers: { ...(cookie ? { cookie } : {}), ...(roh && !senden ? { 'Content-Length': roh.length } : {}), ...kopf } }, (res) => {
      const teile = [];
      res.on('data', (c) => teile.push(c));
      const fertig = () => {
        const text = Buffer.concat(teile).toString('utf8');
        let d = null;
        try {
          d = JSON.parse(text);
        } catch {
          /* kein JSON */
        }
        const gesetzt = (res.headers['set-cookie'] ?? []).map((c) => c.split(';')[0]);
        r({ status: res.statusCode, d, text, kopf: res.headers, cookie: gesetzt.find((c) => c.startsWith('wb_zugang=')), geraet: gesetzt.find((c) => c.startsWith('wb_geraet=')) });
      };
      res.on('end', fertig);
      res.on('error', fertig);
    });
    req.on('error', nein);
    if (senden) senden(req);
    else req.end(roh ?? undefined);
  });
}
const von = (adresse) => ({ kopf: { 'X-Forwarded-For': adresse } });
const w = (id, rest = '') => `/welten/${encodeURIComponent(id)}${rest}`;
const hochladen = (cookie, id, bytes, mehr) => ruf(cookie, 'POST', w(id, `/bilder?name=${mehr?.name ?? 'film'}.mp4`), zufall(bytes), mehr);
const resteDa = async (id) => (await fs.readdir(path.join(daten, id, '.bilder')).catch(() => [])).filter((n) => n.endsWith('.ygg-tmp'));

/** Live-Verbindung → { status, offen(), ende() } */
function live(cookie, id, kopf = {}) {
  return new Promise((r, nein) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, path: `/api${w(id)}/ereignisse`, agent: false, headers: { cookie, ...kopf } }, (res) => {
      let offen = true;
      res.on('data', () => {});
      res.on('error', () => {});
      res.on('close', () => (offen = false));
      r({ status: res.statusCode, retry: res.headers['retry-after'], offen: () => offen, ende: () => req.destroy() });
    });
    req.on('error', (e) => (e.code === 'ECONNRESET' ? null : nein(e)));
    req.end();
  });
}

try {
  // ---------- 1. Zähler für sich ----------
  ok(adressNetz('2001:db8:1:2:3:4:5:6') === adressNetz('2001:db8:1:2::9') && adressNetz('2001:db8:1:3::9') !== adressNetz('2001:db8:1:2::9'), 'IPv6: ein /64 zählt als eine Adresse');
  ok(adresseGekuerzt('203.0.113.77') === '203.0.113.x' && !adresseGekuerzt('2001:db8:1:2:3:4:5:6').includes(':3'), 'Protokoll: Adressen nur gekürzt');
  let n = 0;
  while (!wirft(() => bremsen('person', 'test')) && n < 5000) n++;
  const zu = wirft(() => bremsen('person', 'test'));
  ok(n === EIMER.person[0] && zu.status === 429 && Number(zu.kopf['Retry-After']) >= 1, 'Eimer leer → 429 mit Retry-After', `${n}`);
  uhrVorstellen(1000);
  ok(!wirft(() => bremsen('person', 'test')), 'Nach einer Sekunde geht es weiter');
  let abgelehnt = 0;
  for (let s = 0; s < 1800; s++) {
    uhrVorstellen(1000);
    for (let i = 0; i < 12; i++) if (wirft(() => bremsen('person', 'spieler'))) abgelehnt++; // Lineal 10/s und ein bisschen mehr
    for (let i = 0; i < 20 * 5; i++) if (wirft(() => bremsen('adresse', 'zuhause'))) abgelehnt++; // 20 Geräte hinter einer Adresse
  }
  ok(abgelehnt === 0, 'Eine halbe Stunde Ziehen und Messen mit 20 Geräten hinter einer Adresse: nichts abgelehnt', `${abgelehnt}`);
  for (let i = 0; i < 30_000; i++) {
    wirft(() => bremsen('gast', `10.${i >> 16}.${(i >> 8) & 255}.${i & 255}`));
    versuch({ adresse: `11.${i >> 16}.${(i >> 8) & 255}.${i & 255}`, aussen: true, ziel: `name:${i}` }).ende();
  }
  for (let i = 0; i < 30_000; i++) {
    const v = wirft(() => {
      const x = versuch({ adresse: `12.${i >> 16}.${(i >> 8) & 255}.${i & 255}`, aussen: false, ziel: `name:${i}` });
      x.fehlschlag();
      x.ende();
    });
    if (v) throw v;
  }
  const stand = bremseStand();
  ok(stand.eimer <= 10_010 && stand.fehler <= 25_001, 'Speicher der Zähler bleibt begrenzt (60 000 Adressen)', JSON.stringify(stand));
  const plaetze = Array.from({ length: 6 }, () => platzNehmen('upload', 'p'));
  ok(wirft(() => platzNehmen('upload', 'p'))?.status === 429 && !wirft(() => platzNehmen('upload', 'q')()), 'Höchstens 6 Uploads zugleich je Person, andere nicht betroffen');
  plaetze[0]();
  plaetze[0]();
  ok(!wirft(() => plaetze.push(platzNehmen('upload', 'p'))) && wirft(() => platzNehmen('upload', 'p')), 'Doppeltes Freigeben zählt nur einmal');
  plaetze.forEach((f) => f());
  uhrVorstellen(20 * 60_000);

  // ---------- 2. Ohne Konten ändert sich nichts ----------
  await kontenLaden();
  await zugangLaden('127.0.0.1');
  await ruf(null, 'POST', '/welten', { name: 'Alt' });
  plattenmesserSetzen(async () => ({ frei: 0, gesamt: 1 }));
  let r = await hochladen(null, 'Alt', 50 * KB);
  ok(r.status === 201, 'Ohne Konten: Upload ohne Grenzen, auch bei knappem Datenträger', r.text);
  ok((await ruf(null, 'DELETE', w('Alt'), { name: 'Alt' })).status === 409 && !(await da('.protokoll.jsonl')), 'Ohne Konten: kein Löschen von Welten, kein Protokoll');
  const vieleRufe = await wellen(300, () => ruf(null, 'GET', '/zugang'));
  ok(vieleRufe.every((x) => x.status === 200 && !x.geraet), 'Ohne Konten am eigenen Rechner: keine Bremse');
  plattenmesserSetzen(async () => ({ frei: 1e12, gesamt: 2e12 }));

  // ---------- 3. Konten und Grenzen ----------
  const adminPw = pw();
  await erstesKontoSpeichern(await erstesKonto({ name: 'chef', passwort: adminPw }));
  await zugangLaden('127.0.0.1');
  await bestand(true);
  const anmelden = (name, passwort, adresse = '198.51.100.1', cookie) => ruf(cookie, 'POST', '/zugang', { name, passwort }, von(adresse));
  const admin = (await anmelden('chef', adminPw)).cookie;
  const verwalten = (aktion, mehr = {}) => ruf(admin, 'POST', '/verwaltung', { aktion, ...mehr });
  const zustimmung = await rechtstexteAusfuellen(ruf, admin);
  const konto = async (name) => {
    const passwort = pw();
    const { schluessel } = (await verwalten('einladen', {})).d.einladung;
    const x = await ruf(null, 'POST', '/konto/registrieren', { name, anzeige: name, passwort, zustimmung, einladung: schluessel });
    return { id: x.d.konto.id, name, passwort, cookie: x.cookie, geraet: x.geraet };
  };
  const [anna, ben] = [await konto('anna'), await konto('ben')];
  r = await verwalten('vorgaben', { grenzen: { speicher: 4 * MB, welten: 2, spieler: 2, datei: 2 * MB, dokument: 100 * KB } });
  ok(r.status === 200 && r.d.stand.standard.speicher === 4 * MB && r.d.stand.konten.find((k) => k.name === 'chef').grenzen.speicher === null, 'Standardgrenzen einstellbar, Admin unbegrenzt', r.text.slice(0, 200));
  ok((await verwalten('grenzen', { id: anna.id, grenzen: { speicher: -1 } })).status === 400, 'Unsinnige Grenze → 400');
  await verwalten('grenzen', { id: anna.id, grenzen: { speicher: 5 * MB } });
  ok(grenzenVon(kontoMitId(anna.id)).speicher === 5 * MB && grenzenVon(kontoMitId(anna.id)).welten === 2, 'Ausnahme je Konto, der Rest folgt dem Standard');
  await verwalten('grenzen', { id: anna.id, grenzen: {} });

  const welt = async (k, name) => (await ruf(k.cookie, 'POST', '/welten', { name })).d.id;
  const w1 = await welt(anna, 'Eins');
  const gleichzeitigNeu = await Promise.all(['A', 'B', 'C'].map((name) => ruf(anna.cookie, 'POST', '/welten', { name })));
  ok(gleichzeitigNeu.filter((x) => x.status === 201).length === 1, 'Zahl der Welten hält auch bei gleichzeitigem Anlegen', gleichzeitigNeu.map((x) => x.status).join());
  const w2 = gleichzeitigNeu.find((x) => x.status === 201).d.id;
  const spielerNeu = await Promise.all([1, 2, 3, 4].map((i) => ruf(anna.cookie, 'PUT', w(w1, '/spieler'), { spieler: { name: 'S' + i } })));
  ok(spielerNeu.filter((x) => x.status === 200).length === 2 && (await ruf(anna.cookie, 'GET', w(w1, '/spieler'))).d.length === 2, 'Spieler je Welt begrenzt, gleichzeitige gehen nicht verloren', spielerNeu.map((x) => x.status).join());

  // Mitspielleitung lädt hoch, zählt bei Anna
  const einladung = (await ruf(anna.cookie, 'POST', w(w1, '/leitung'), { aktion: 'einladen' })).d.schluessel;
  await ruf(ben.cookie, 'POST', '/konto/mitleitung', { welt: w1, schluessel: einladung, annehmen: true });
  const vorBen = (await kontoVerbrauch(anna.id)).belegt;
  ok((await hochladen(ben.cookie, w1, 200 * KB)).status === 201, 'Mitspielleitung lädt hoch');
  ok((await kontoVerbrauch(anna.id)).belegt >= vorBen + 200 * KB && (await kontoVerbrauch(ben.id)).belegt === 0, 'Zählt beim Besitzer, nicht bei der Mitspielleitung');

  // ---------- 4. Gleichzeitige und unehrliche Uploads ----------
  const viele = await Promise.all(Array.from({ length: 20 }, (_, i) => hochladen(i % 2 ? anna.cookie : ben.cookie, i % 3 ? w1 : w1, 600 * KB)));
  const belegt = async (k) => {
    let s = 0;
    for (const id of await fs.readdir(daten)) if (!id.startsWith('.') && JSON.parse(await fs.readFile(path.join(daten, id, '.welt.json'), 'utf8').catch(() => '{}')).besitzer === k.id) s += await ordnerGroesse(path.join(daten, id));
    return s;
  };
  const wirklich = await belegt(anna);
  ok(viele.some((x) => x.status === 201) && viele.some((x) => x.status === 413) && wirklich <= 4 * MB && wirklich > 3 * MB, '20 Uploads zugleich: Grenze hält, Platz wird genutzt', `${viele.map((x) => x.status).join()} ${wirklich}`);
  ok(/Speicherplatz ist aufgebraucht/.test(viele.find((x) => x.status === 413).d.fehler), 'Verständliche Meldung');
  // Der beim ersten Upload angelegte Ordner (ein Block) fehlt bis zur nächsten Messung
  ok(Math.abs((await kontoVerbrauch(anna.id)).belegt - wirklich) <= 4 * KB, 'Mitgezählter Verbrauch stimmt mit dem Ordner überein', `${(await kontoVerbrauch(anna.id)).belegt} ≠ ${wirklich}`);
  ok(!(await resteDa(w1)).length, 'Abgelehnte Uploads hinterlassen keine Reste');

  // An der Grenze: lesen, ändern, löschen, herunterladen
  const karte = (text, mehr = {}) => ruf(anna.cookie, 'PUT', w(w1, '/cards'), { card: { ordner: '', meta: { titel: 'Ort', typ: 'ort' }, text, ...mehr } });
  const frei = 4 * MB - (await kontoVerbrauch(anna.id)).belegt;
  const fuellen = Math.floor((frei - 8 * KB) / 4096) * 4096;
  if (fuellen > 0) await hochladen(anna.cookie, w1, fuellen);
  let ort = await karte('a');
  ok(ort.status === 200, 'Kleine Karte passt noch', ort.text);
  ok((await hochladen(anna.cookie, w1, 100 * KB)).status === 413, 'Konto voll: neuer Upload → 413');
  ok((await karte('b'.repeat(20 * KB), { id: ort.d.id })).status === 200, 'Konto voll: Vorhandenes lässt sich weiter bearbeiten (Spielraum)');
  ok((await ruf(anna.cookie, 'GET', w(w1))).status === 200 && (await ruf(anna.cookie, 'GET', w(w1, '/daten'))).status === 200 && (await ruf(anna.cookie, 'GET', '/konto/daten')).status === 200, 'Konto voll: lesen und herunterladen geht');
  ok((await ruf(anna.cookie, 'PUT', w(w1, '/tisch'), { gezeigt: null })).status === 200, 'Konto voll: Spieltisch läuft weiter');
  ok((await ruf(anna.cookie, 'PUT', w(w1, '/cards'), { card: { ordner: '', meta: { titel: 'Riese', typ: 'ort' }, text: 'x'.repeat(101 * KB) } })).status === 413, 'Zu großes Dokument → 413');
  let sp = (await ruf(anna.cookie, 'GET', w(w1, '/speicher'))).d;
  ok(sp.medien.length > 3 && sp.medien.every((m) => m.ort === null) && sp.konto.grenze === 4 * MB && Object.values(sp.teile).reduce((a, b) => a + b) === sp.gesamt, 'Speicherübersicht nennt Teile und unbenutzte Dateien', JSON.stringify(sp.teile));
  ok((await ruf(ben.cookie, 'GET', w(w1, '/speicher'))).d.konto === undefined, 'Mitspielleitung sieht den Verbrauch des Besitzers nicht');
  for (const m of sp.medien) await ruf(anna.cookie, 'DELETE', w(w1, `/bilder?datei=${encodeURIComponent(m.datei)}`));
  ok((await kontoVerbrauch(anna.id)).belegt < 300 * KB && (await hochladen(anna.cookie, w1, 100 * KB)).status === 201, 'Löschen schafft sofort Platz');

  // Länge fehlt, ist gelogen oder zu groß
  const stueckweise = (bytes, kopf) => ruf(anna.cookie, 'POST', w(w1, '/bilder?name=x.mp4'), undefined, {
    kopf,
    senden: async (req) => {
      req.on('error', () => {});
      for (let i = 0; i < bytes && !req.destroyed; i += 256 * KB) {
        if (!req.write(zufall(Math.min(256 * KB, bytes - i)))) await warte(2);
      }
      req.end();
    },
  });
  ok((await stueckweise(500 * KB, {})).status === 201, 'Upload ohne Content-Length geht');
  r = await stueckweise(3 * MB, {});
  ok(r.status === 413 && /zu groß/.test(r.d.fehler) && !(await resteDa(w1)).length, 'Ohne Content-Length: Dateigrenze greift beim Mitzählen, nichts bleibt liegen', r.text);
  ok((await ruf(anna.cookie, 'POST', w(w1, '/bilder?name=x.mp4'), undefined, { kopf: { 'Content-Length': 50 * MB }, senden: (q) => (q.on('error', () => {}), q.write('x')) })).status === 413, 'Angekündigte Übergröße wird sofort abgelehnt');
  await Promise.all([1, 2, 3].map(() => stueckweise(1.5 * MB, {})));
  ok((await belegt(anna)) <= 4 * MB, 'Drei Uploads ohne Länge zugleich: Grenze hält');
  sp = (await ruf(anna.cookie, 'GET', w(w1, '/speicher'))).d;
  for (const m of sp.medien) await ruf(anna.cookie, 'DELETE', w(w1, `/bilder?datei=${encodeURIComponent(m.datei)}`));

  // Abbruch mitten im Senden
  const vorAbbruch = (await kontoVerbrauch(anna.id)).belegt;
  await new Promise((fertig) => {
    const q = http.request({ host: '127.0.0.1', port: PORT, method: 'POST', path: `/api${w(w1)}/bilder?name=ab.mp4`, agent: false, headers: { cookie: anna.cookie, 'Content-Length': 1.5 * MB } });
    q.on('error', () => {});
    q.on('close', fertig);
    q.write(zufall(300 * KB), () => setTimeout(() => q.destroy(), 50));
  });
  for (let i = 0; i < 40 && ((await resteDa(w1)).length || (await kontoVerbrauch(anna.id)).belegt !== vorAbbruch); i++) await warte(25);
  ok(!(await resteDa(w1)).length && (await kontoVerbrauch(anna.id)).belegt === vorAbbruch, 'Abgebrochener Upload: keine Reste, Reservierung frei');

  // Abweichung berichtigt sich
  await fs.writeFile(path.join(daten, w1, '.bilder', 'von-hand.mp4'), zufall(700 * KB));
  uhrVorstellen(11 * 60_000);
  await kontoVerbrauch(anna.id);
  await warte(150);
  ok((await kontoVerbrauch(anna.id)).belegt === (await belegt(anna)), 'Von Hand abgelegte Datei zählt nach der nächsten Messung mit');

  // Datenträger fast voll
  await verwalten('vorgaben', { reserve: 100 * MB });
  plattenmesserSetzen(async () => ({ frei: 100 * MB + 50 * KB, gesamt: 1e9 }));
  uhrVorstellen(6000);
  r = await hochladen(anna.cookie, w1, 200 * KB);
  ok(r.status === 507 && (await karte('c', { id: ort.d.id })).status === 200, 'Unter der Reserve: keine Uploads, kleine Änderungen gehen', r.text);
  ok((await ruf(admin, 'GET', '/verwaltung')).d.platte.gesamt === 1e9, 'Verwaltung zeigt den freien Platz');
  plattenmesserSetzen(async () => ({ frei: 1e12, gesamt: 2e12 }));
  uhrVorstellen(6000);

  // ---------- 5. Papierkorb, Wiederherstellen, Besitzwechsel ----------
  const vorKorb = (await kontoVerbrauch(anna.id)).belegt;
  const { papierkorb } = (await ruf(anna.cookie, 'DELETE', w(w1, `/cards?id=${ort.d.id}`))).d;
  ok(Math.abs((await kontoVerbrauch(anna.id)).belegt - vorKorb) <= 16 * KB && (await kontoVerbrauch(anna.id)).belegt >= vorKorb, 'Papierkorb zählt mit');
  ok((await ruf(anna.cookie, 'POST', w(w1, '/papierkorb'), { name: papierkorb })).status === 200 && (await kontoVerbrauch(anna.id)).belegt <= vorKorb + 16 * KB, 'Wiederherstellen zählt nicht doppelt');
  await verwalten('grenzen', { id: ben.id, grenzen: { speicher: 300 * KB } });
  r = await ruf(anna.cookie, 'POST', w(w1, '/leitung'), { aktion: 'uebergeben', id: ben.id });
  ok(r.status === 409 && (await ruf(anna.cookie, 'GET', w(w1))).d.recht === 'besitzer', 'Übergeben scheitert, wenn der neue Besitzer keinen Platz hat', r.text);
  await verwalten('grenzen', { id: ben.id, grenzen: { welten: 0 } });
  ok((await ruf(anna.cookie, 'POST', w(w1, '/leitung'), { aktion: 'uebergeben', id: ben.id })).status === 409, 'Übergeben scheitert an der Zahl der Welten');
  await verwalten('grenzen', { id: ben.id, grenzen: {} });
  r = await ruf(anna.cookie, 'POST', w(w1, '/leitung'), { aktion: 'uebergeben', id: ben.id });
  ok(r.status === 200 && (await kontoVerbrauch(ben.id)).belegt >= 700 * KB && (await kontoVerbrauch(anna.id)).belegt < 100 * KB, 'Übergeben bucht den Verbrauch um', r.text);
  await ruf(ben.cookie, 'POST', w(w1, '/leitung'), { aktion: 'uebergeben', id: anna.id });

  // ---------- 6. Welt löschen und zurückholen ----------
  const spieler = (await ruf(anna.cookie, 'GET', w(w1, '/spieler'))).d[0];
  const spielerCookie = (await ruf(null, 'POST', '/zugang', { welt: w1, schluessel: spieler.schluessel })).cookie;
  const kanaele = await Promise.all([live(anna.cookie, w1), live(ben.cookie, w1), live(spielerCookie, w1)]);
  ok((await ruf(ben.cookie, 'DELETE', w(w1), { name: 'Eins' })).status === 403 && (await ruf(spielerCookie, 'DELETE', w(w1), { name: 'Eins' })).status === 403 && (await ruf(admin, 'DELETE', w(w1), { name: 'Eins' })).status === 404, 'Löschen darf nur der Besitzer');
  ok((await ruf(anna.cookie, 'DELETE', w(w1), { name: 'Falsch' })).status === 400 && (await da(w1)), 'Falscher Name: nichts gelöscht');
  const korbVorher = (await kontoVerbrauch(anna.id)).belegt;
  const nebenher = hochladen(anna.cookie, w1, 300 * KB);
  r = await ruf(anna.cookie, 'DELETE', w(w1), { name: 'Eins' });
  const neben = await nebenher;
  ok(r.status === 200 && !(await da(w1)) && (await da('.weltpapierkorb', w1)), 'Welt gelöscht', r.text);
  ok([201, 404].includes(neben.status) && !(await da(w1)), 'Upload zur gleichen Zeit legt die Welt nicht wieder an', `${neben.status}`);
  await warte(60);
  ok(kanaele.every((k) => !k.offen()), 'Offene Verbindungen sind zu');
  ok((await ruf(anna.cookie, 'GET', w(w1))).status === 404 && (await ruf(spielerCookie, 'GET', w(w1))).status === 401 && !(await ruf(ben.cookie, 'GET', '/welten')).d.some((x) => x.id === w1), 'Für alle verschwunden');
  let meins = (await ruf(anna.cookie, 'GET', '/konto')).d;
  ok(meins.geloeschte.length === 1 && meins.geloeschte[0].name === 'Eins' && meins.verbrauch.belegt >= korbVorher && meins.verbrauch.welten === 1, 'Gelöschte Welt steht auf der Kontoseite und zählt zum Speicher');
  const korb = (k, aktion, id) => ruf(k.cookie, 'POST', '/konto/welten', { aktion, id });
  ok((await korb(ben, 'zurueckholen', w1)).status === 404 && (await korb(anna, 'zurueckholen', '..')).status === 404, 'Fremde können sie nicht zurückholen');
  const ersatz = await welt(anna, 'Eins');
  ok((await korb(anna, 'zurueckholen', w1)).status === 409, 'Zurückholen über der Zahl der Welten → 409');
  await ruf(anna.cookie, 'DELETE', w(w2), { name: (await ruf(anna.cookie, 'GET', '/welten')).d.find((x) => x.id === w2).name });
  r = await korb(anna, 'zurueckholen', w1);
  ok(r.status === 200 && r.d.id === w1 && r.d.name === 'Eins (2)', 'Zurückgeholt; gleicher Name bekommt einen Zusatz', r.text);
  ok((await ruf(null, 'POST', '/zugang', { welt: w1, schluessel: spieler.schluessel })).status === 200 && (await ruf(ben.cookie, 'GET', w(w1))).d.recht === 'mitleitung', 'Einladungslinks und Mitspielleitung gelten wieder');
  ok(!(await da(w1, '.geloescht.json')), 'Keine Löschmarke bleibt zurück');
  await ruf(anna.cookie, 'DELETE', w(ersatz), { name: 'Eins' });
  await fs.writeFile(path.join(daten, '.weltpapierkorb', ersatz, '.geloescht.json'), '{kaputt');
  uhrVorstellen(29 * TAG);
  await pflege();
  ok((await da('.weltpapierkorb', w2)) && (await da('.weltpapierkorb', ersatz)), 'Vor Ablauf der Frist bleibt alles, auch mit kaputter Marke');
  uhrVorstellen(2 * TAG);
  await pflege();
  ok(!(await da('.weltpapierkorb', w2)) && (await da('.weltpapierkorb', ersatz)), 'Nach 30 Tagen endgültig weg; kaputte Marke beginnt eine neue Frist');
  ok((await korb(anna, 'endgueltig', ersatz)).status === 200 && !(await da('.weltpapierkorb', ersatz)) && (await ruf(anna.cookie, 'GET', '/konto')).d.geloeschte.length === 0, 'Endgültig löschen auf Wunsch sofort');

  // ---------- 7. Bremse und Live-Verbindungen über den Server ----------
  const offene = await Promise.all(Array.from({ length: 26 }, () => live(anna.cookie, w1, von('192.0.2.10').kopf)));
  const nein = offene.filter((k) => k.status === 429);
  ok(offene.filter((k) => k.status === 200).length === 24 && nein.length === 2 && nein[0].retry, 'Höchstens 24 Live-Verbindungen je Person', offene.map((k) => k.status).join());
  ok((await live(ben.cookie, w1, von('192.0.2.10').kopf).then((k) => (k.ende(), k.status))) === 200, 'Andere hinter derselben Adresse können sich verbinden');
  offene.forEach((k) => k.ende());
  for (let i = 0; i < 40 && bremseStand().live; i++) await warte(25);
  ok(bremseStand().live === 0, 'Plätze werden beim Schließen frei', `${bremseStand().live}`);
  const gast = await wellen(260, () => ruf(null, 'GET', '/zugang', undefined, von('192.0.2.20')));
  const zuVielGast = gast.find((x) => x.status === 429);
  ok(gast.filter((x) => x.status === 200).length >= 200 && zuVielGast?.kopf['retry-after'], 'Nicht angemeldet: 200 Anfragen, dann 429 mit Retry-After', gast.filter((x) => x.status === 429).length + '');
  ok((await ruf(anna.cookie, 'GET', '/welten', undefined, von('192.0.2.20'))).status === 200, 'Angemeldete an derselben Adresse arbeiten weiter');
  const zips = [];
  for (let i = 0; i < 8; i++) zips.push((await ruf(ben.cookie, 'GET', '/konto/daten', undefined, von('192.0.2.30'))).status);
  ok(zips.join() === '200,200,200,200,200,200,429,429', 'Teure Wege strenger: 6 Downloads, dann warten', zips.join());

  // ---------- 8. Aussperr-Angriff ----------
  uhrVorstellen(20 * 60_000);
  // Vorgeschichte ohne echtes Passwort-Hashing: 45 Fehlversuche an anderen Namen von 45 Adressen
  for (let i = 0; i < 45; i++) {
    const v = versuch({ adresse: `100.64.0.${i}`, aussen: true, ziel: `name:x${i}` });
    v.fehlschlag();
    v.ende();
  }
  let versuche = 0;
  for (let i = 0; i < 14; i++) {
    const a = await Promise.all(Array.from({ length: 12 }, () => anmelden('anna', 'geraten-geraten', `203.0.113.${i}`)));
    versuche += a.filter((x) => x.status === 401).length;
  }
  ok(versuche >= 55 && versuche <= 66, 'Verteiltes Raten an einem Konto: erst 10, dann nur noch 3 Versuche je Adresse', `${versuche} von 168 geprüft`);
  ok((await anmelden('anna', 'geraten-geraten', '203.0.113.1')).status === 429, 'Ratende Adresse ist gesperrt');
  ok((await anmelden('anna', anna.passwort, '192.0.2.50')).status === 200, 'Angegriffenes Konto: Anmeldung von anderer Adresse geht');
  ok((await anmelden('ben', ben.passwort, '192.0.2.51')).status === 200, 'Andere Konten merken nichts');
  ok((await anmelden('anna', anna.passwort, '203.0.113.1', anna.geraet)).status === 200, 'Bekanntes Gerät kommt sogar an der gesperrten Adresse hinein');
  ok((await ruf(null, 'POST', '/zugang', { welt: w1, schluessel: spieler.schluessel }, von('203.0.113.1'))).status === 200, 'Gültiger Einladungslink gilt auch an der gesperrten Adresse');
  ok((await ruf(null, 'POST', '/zugang', { welt: w1, schluessel: 'x'.repeat(32) }, von('203.0.113.1'))).status === 429, 'Geratener Einladungslink dort nicht');
  ok((await ruf(anna.cookie, 'POST', '/konto', { aktion: 'passwort', alt: 'falsch', passwort: 'x' }, von('203.0.113.1'))).status === 403, 'Passwort bestätigen zählt für sich');
  const geraetVersuche = [];
  for (let i = 0; i < 12; i++) geraetVersuche.push((await anmelden('anna', 'geraten-geraten', `198.51.100.${i}`, anna.geraet)).status);
  ok(geraetVersuche.filter((s) => s === 401).length === VERSUCHE.normal, 'Gestohlene Gerätekennung: auch nur 10 Versuche', geraetVersuche.join());
  const fremdesGeraet = (await anmelden('ben', ben.passwort, '192.0.2.60')).geraet;
  ok((await anmelden('anna', anna.passwort, '203.0.113.1', fremdesGeraet)).status === 429, 'Gerätekennung gilt nur für das eigene Konto');
  uhrVorstellen(16 * 60_000);
  ok((await anmelden('anna', 'geraten-geraten', '203.0.113.1')).status === 401, 'Nach 15 Minuten ist die Sperre vorbei');

  // ---------- 9. Protokoll ----------
  await warte(50);
  r = await ruf(admin, 'GET', '/verwaltung/protokoll');
  const arten = new Set(r.d.eintraege.map((e) => e.art));
  ok(['raten-adresse', 'raten-konto', 'raten-viele', 'welt-geloescht', 'welt-zurueck', 'welt-endgueltig', 'grenzen', 'vorgaben', 'konto-neu', 'welt-uebergeben', 'welt-abgelaufen'].every((a) => arten.has(a)), 'Protokoll nennt die Vorgänge', [...arten].join());
  const datei = await fs.readFile(path.join(daten, '.protokoll.jsonl'), 'utf8');
  ok(![adminPw, anna.passwort, einladung, spieler.schluessel, 'geraten', '203.0.113.1"', 'Eins', '"anna"'].some((x) => datei.includes(x)), 'Protokoll ohne Passwörter, Schlüssel, Namen und volle Adressen');
  ok((await ruf(anna.cookie, 'GET', '/verwaltung/protokoll')).status === 403, 'Nur für Admins');
  const nurSicher = (await ruf(admin, 'GET', '/verwaltung/protokoll?bereich=sicherheit')).d.eintraege;
  ok(nurSicher.length > 0 && nurSicher.every((e) => !e.art.startsWith('welt-')), 'Filter Sicherheit');
  await verwalten('vorgaben', { tage: 30 });
  uhrVorstellen(31 * TAG);
  await pflege();
  await warte(50);
  ok((await vorgaengeLesen()).eintraege.length === 0 && (await fs.readFile(path.join(daten, '.protokoll.jsonl'), 'utf8')) === '', 'Nach der Aufbewahrungsdauer gelöscht');
  ok((await ruf(anna.cookie, 'POST', '/konto', { aktion: 'loeschen', passwort: anna.passwort, welten: { [w1]: ben.id } })).status === 200 && (await kontoVerbrauch(ben.id)).belegt > 500 * KB, 'Konto löschen übergibt die Welt samt Verbrauch');

  // ---------- 10. Zurückholen aus einer Sicherung (P26) ----------
  const ausgelesen = async (bytes) => {
    const ordner = path.join(daten, `.wiederherstellung-${crypto.randomBytes(4).toString('hex')}`);
    await fs.mkdir(path.join(ordner, '.bilder'), { recursive: true });
    await fs.writeFile(path.join(ordner, '.bilder', 'alt.mp4'), zufall(bytes));
    return ordner;
  };
  const status = (p) => p.then(() => 200, (err) => err.status ?? String(err));
  const grenzeFuerBen = (g) => verwalten('grenzen', { id: ben.id, grenzen: g });
  const stimmt = async () => {
    const orte = [];
    for (const n of await fs.readdir(daten)) if (!n.startsWith('.') && JSON.parse(await fs.readFile(path.join(daten, n, '.welt.json'), 'utf8').catch(() => '{}')).besitzer === ben.id) orte.push(path.join(daten, n));
    for (const n of await fs.readdir(path.join(daten, '.weltpapierkorb')).catch(() => [])) if (JSON.parse(await fs.readFile(path.join(daten, '.weltpapierkorb', n, '.welt.json'), 'utf8')).besitzer === ben.id) orte.push(path.join(daten, '.weltpapierkorb', n));
    const echt = (await Promise.all(orte.map(ordnerGroesse))).reduce((a, b) => a + b, 0);
    return Math.abs((await kontoVerbrauch(ben.id)).belegt - echt) <= 4 * KB;
  };
  const vorher = await kontoVerbrauch(ben.id);
  await grenzeFuerBen({ welten: vorher.welten, speicher: vorher.belegt + 2 * MB });
  ok((await status(weltEinhaengen(await ausgelesen(KB), { name: 'Alt', besitzer: ben.id }))) === 409, 'Sicherung als neue Welt: Zahl der Welten gilt');
  await grenzeFuerBen({ welten: vorher.welten + 5, speicher: vorher.belegt + 2 * MB });
  const zwei = [await ausgelesen(1.4 * MB), await ausgelesen(1.4 * MB)];
  const beide = await Promise.all(zwei.map((o) => status(weltEinhaengen(o, { name: 'Alt', besitzer: ben.id }))));
  ok(beide.sort().join() === '200,413', 'Zwei zugleich, Platz für eine: genau eine kommt zurück', beide.join());
  ok((await kontoVerbrauch(ben.id)).welten === vorher.welten + 1 && (await stimmt()), 'Verbrauch stimmt danach mit dem Ordner überein');
  ok((await status(weltAustauschen(w1, await ausgelesen(3 * MB), () => true))) === 413 && (await stimmt()), 'Ersetzen durch einen größeren Stand über der Grenze: abgelehnt, alte Welt bleibt');
  await grenzeFuerBen({ speicher: 100 * KB });
  ok((await status(weltAustauschen(w1, await ausgelesen(20 * KB), () => true))) === 200 && (await stimmt()), 'Ein kleinerer Stand passt immer, auch über der Grenze');
} catch (err) {
  fehler++;
  console.error(err);
} finally {
  alleTrennen();
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  await fs.rm(daten, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
}
console.log(`\n${anzahl - fehler} von ${anzahl} Prüfungen bestanden`);
process.exit(fehler ? 1 : 0);
