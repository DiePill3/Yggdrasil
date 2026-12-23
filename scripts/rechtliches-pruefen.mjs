// Prüffälle für Rechtstexte, Zustimmung, Meldungen, Weltsperren und Löschliste (P29). Der Server läuft im selben Prozess auf einem
// freien Port mit temporärem Datenordner, damit sich die Uhr vorstellen lässt; nur das vollständige Zurückholen startet eigene
// Prozesse. Alle Angaben sind erfunden. Aufruf: `npm run pruefen:rechtliches`.
import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROBETEXT, rechtstexteAusfuellen } from './rechtstexte-test.mjs';

const wurzel = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const daten = await fs.mkdtemp(path.join(os.tmpdir(), 'yggdrasil-rechtliches-'));
process.env.YGGDRASIL_DATA = daten; // vor dem ersten Import aus server/
process.env.YGGDRASIL_BREMSE_MS = '0';
for (const n of ['YGGDRASIL_PASSWORT', 'WELTENBUCH_PASSWORT', 'YGGDRASIL_PROXY', 'YGGDRASIL_SICHERUNG', 'YGGDRASIL_SICHERUNG2']) delete process.env[n];

const lade = (n) => import(`../server/${n}.mjs`);
const { uhrVorstellen } = await lade('uhr');
const { handleApi } = await lade('routen');
const { fehlerSenden } = await lade('antworten');
const { alleKonten, kontenAuffrischen, kontenLaden, erstesKonto, erstesKontoSpeichern } = await lade('konten');
const { zugangLaden, anfragePruefen, COOKIE_TAGE, GERAET_TAGE } = await lade('zugang');
const { pflege } = await lade('pflege');
const { vorgaengeLesen } = await lade('vorgaenge');
const { alleTrennen } = await lade('ereignisse');
const { auftragAbwarten, loeschlisteFertig, sichern, sicherungLaden } = await lade('sicherung');
const { ortAusAdresse } = await lade('meldungen');
const { loeschlisteAnwenden } = await lade('besitz');
const { GLIEDERUNG, SEITEN, aufbewahrungText, platzhalter, seiteFehlt } = await import('../src/rechtliches.mjs');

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
const lies = (...p) => fs.readFile(path.join(daten, ...p), 'utf8');
const pw = () => crypto.randomBytes(12).toString('base64url');
const w = (id, rest = '') => `/welten/${encodeURIComponent(id)}${rest}`;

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
let port = server.address().port;

async function ruf(cookie, methode, pfad, body, adresse) {
  const r = await fetch(`http://127.0.0.1:${port}/api${pfad}`, {
    method: methode,
    headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(adresse ? { 'X-Forwarded-For': adresse } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const puffer = Buffer.from(await r.arrayBuffer());
  const text = puffer.toString('utf8');
  let d = null;
  try {
    d = JSON.parse(text);
  } catch {
    /* kein JSON */
  }
  const gesetzt = r.headers.getSetCookie();
  return { status: r.status, d, text, puffer, kekse: gesetzt, cookie: gesetzt.map((c) => c.split(';')[0]).find((c) => c.startsWith('wb_zugang=') && !c.endsWith('=')) };
}
/** Live-Verbindung → { status, offen(), ende() } */
function live(cookie, id) {
  return new Promise((r, nein) => {
    const req = http.request({ host: '127.0.0.1', port, path: `/api${w(id)}/ereignisse`, agent: false, headers: { cookie } }, (res) => {
      let offen = true;
      res.on('data', () => {});
      res.on('error', () => {});
      res.on('close', () => (offen = false));
      r({ status: res.statusCode, offen: () => offen, ende: () => req.destroy() });
    });
    req.on('error', (e) => (e.code === 'ECONNRESET' ? null : nein(e)));
    req.end();
  });
}
const bald = async (fn) => {
  for (let i = 0; i < 60; i++) {
    if (await fn()) return true;
    await warte(25);
  }
  return false;
};
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

let kind = null;
try {
  // ---------- 1. Lücken in Rechtstexten erkennen ----------
  ok(SEITEN.every((s) => seiteFehlt(GLIEDERUNG[s]) && seiteFehlt('') && seiteFehlt('## Nur\n\n### Überschriften\n')), 'Leere Seite, reine Überschriften und die Gliederung gelten als nicht fertig');
  const gut = ['Text mit [Verweis](https://probe.invalid/x) und genug Worten.', 'Text mit [Verweis][a] und [a] und genug Worten.\n\n[a]: https://probe.invalid', 'Erster Absatz mit genug Worten.\n\n---\n\n___\n\n*Zweiter* Absatz, mit [x] erledigt …'];
  const schlecht = ['Betreiber ist [Name einsetzen], erreichbar per Brief.', 'Kontakt: {{mail}} und noch mehr Worte dazu.', 'Anschrift: ________ in der Stadt am Fluss.', 'Verantwortlich: Max Mustermann, Musterstraße 1.', 'TODO hier fehlt noch der ganze Rest des Textes.', '<!-- Dieser lange Kommentar ist im Browser gar nicht zu sehen -->', 'Langer Text, dann [ausfüllen: wer?](https://probe.invalid) und mehr.'];
  ok(gut.every((t) => !seiteFehlt(t)), 'Verweise, Trennlinien und Kästchen sind keine Platzhalter', gut.map(seiteFehlt).join(' | '));
  ok(schlecht.every((t) => seiteFehlt(t)), 'Platzhalter werden erkannt', schlecht.filter((t) => !seiteFehlt(t)).join(' | '));
  const beginn = Date.now();
  for (const t of ['[', '<', '<<', '{{', '<name', '_a', '.', '[a]:', '<!--', ' ']) (seiteFehlt(t.repeat(100_000 / t.length)), platzhalter(t.repeat(100_000 / t.length)));
  ok(Date.now() - beginn < 1500, 'Bösartig lange Texte bremsen die Prüfung nicht', `${Date.now() - beginn} ms`);

  // ---------- 2. Ohne Konten ändert sich nichts ----------
  await kontenLaden();
  await zugangLaden('127.0.0.1');
  await ruf(null, 'POST', '/welten', { name: 'Alt' });
  const ohne = await Promise.all([ruf(null, 'GET', '/rechtliches'), ruf(null, 'GET', '/rechtliches/impressum'), ruf(null, 'POST', '/meldungen', { grund: 'anderes', text: 'Eine erfundene Meldung' })]);
  ok(ohne.every((x) => x.status === 404) && (await ruf(null, 'GET', w('Alt'))).status === 200, 'Ohne Konten: keine Rechtstexte, keine Meldungen, Welt offen', ohne.map((x) => x.status).join());
  ok(!(await da('.rechtliches.json')) && !(await da('.meldungen.json')) && !(await da('.merkliste.json')), 'Ohne Konten entstehen keine neuen Dateien');
  await ruf(null, 'DELETE', '/zugang');

  // ---------- 3. Registrierung bleibt zu ----------
  const adminPw = pw();
  await erstesKontoSpeichern(await erstesKonto({ name: 'chef', passwort: adminPw }));
  await zugangLaden('127.0.0.1');
  await sicherungLaden();
  const angemeldet = await ruf(null, 'POST', '/zugang', { name: 'chef', passwort: adminPw });
  const admin = angemeldet.cookie;
  const verwalten = (aktion, mehr = {}) => ruf(admin, 'POST', '/verwaltung', { aktion, ...mehr });
  const seite = (s, text, veroeffentlichen = true) => ruf(admin, 'POST', '/verwaltung/rechtliches', { seite: s, text, veroeffentlichen });
  let r = await ruf(admin, 'GET', '/verwaltung');
  ok(r.d.fehlt.length === 3 && r.d.registrierungGilt === 'aus' && r.d.registrierung === 'einladung', 'Am Anfang fehlen alle drei Seiten, die Registrierung ist zu');
  r = await verwalten('einladen', {});
  ok(r.status === 409 && /Impressum.*Datenschutz.*Nutzungsregeln/.test(r.d.fehler), 'Einladen erklärt, was fehlt', r.text);
  ok((await seite('regeln', GLIEDERUNG.regeln)).status === 400, 'Seite mit Platzhaltern lässt sich nicht veröffentlichen');
  await seite('regeln', GLIEDERUNG.regeln, false);
  r = await ruf(null, 'GET', '/rechtliches/regeln');
  ok(r.status === 200 && r.d.text === null && !r.text.includes('AUSF'), 'Ein Entwurf ist nicht öffentlich');
  const nurZwei = await Promise.all([await seite('impressum', PROBETEXT), await seite('datenschutz', PROBETEXT)]);
  ok(nurZwei[1].d.fehlt.length === 1 && (await ruf(null, 'GET', '/zugang')).d.registrierung === 'aus', 'Mit zwei von drei Seiten bleibt sie zu');
  const zustimmung = await rechtstexteAusfuellen(ruf, admin);
  ok(JSON.stringify(zustimmung) === '{"regeln":1,"datenschutz":1}', 'Gleicher Text noch einmal veröffentlicht: keine neue Fassung', JSON.stringify(zustimmung));
  ok((await ruf(null, 'GET', '/zugang')).d.registrierung === 'einladung' && (await ruf(null, 'GET', '/rechtliches/regeln')).d.text === PROBETEXT, 'Alle drei da: Registrierung auf, Seiten ohne Anmeldung lesbar');
  const einladung = async () => (await verwalten('einladen', {})).d.einladung.schluessel;
  const registrieren = (name, schluessel, mehr = { zustimmung }) => {
    const passwort = pw();
    return ruf(null, 'POST', '/konto/registrieren', { name, anzeige: name, passwort, einladung: schluessel, ...mehr }).then((x) => ({ ...x, passwort }));
  };
  const e1 = await einladung();
  const fertig = await lies('.rechtliches.json');
  const kaputt = JSON.parse(fertig);
  kaputt.seiten.impressum.text = 'Betreiber dieser Seite ist [Name einsetzen], sonst niemand.';
  await fs.writeFile(path.join(daten, '.rechtliches.json'), JSON.stringify(kaputt));
  r = await registrieren('zufrueh', e1);
  const linkZu = await ruf(null, 'POST', '/konto/link', { art: 'registrieren', schluessel: e1 });
  ok(r.status === 503 && linkZu.d.ok === false && /Betreiber/.test(linkZu.d.grund), 'Seite wieder lückenhaft: auch eine gültige Einladung geht nicht', `${r.status} ${linkZu.text}`);
  await verwalten('registrierung', { art: 'offen' });
  ok([403, 503].includes((await registrieren('offen', undefined)).status), 'Auch die offene Registrierung ist dann zu');
  await verwalten('registrierung', { art: 'einladung' });
  await fs.writeFile(path.join(daten, '.rechtliches.json'), fertig);
  ok((await ruf(null, 'POST', '/konto/link', { art: 'registrieren', schluessel: e1 })).d.ok, 'Danach gilt dieselbe Einladung wieder');

  // ---------- 4. Zustimmung ----------
  ok((await registrieren('anna', e1, {})).status === 400, 'Ohne Zustimmung keine Registrierung');
  ok((await registrieren('anna', e1, { zustimmung: { regeln: 1 } })).status === 400, 'Datenschutzhinweise nicht bestätigt → abgelehnt');
  ok((await registrieren('anna', e1, { zustimmung: { regeln: 9, datenschutz: 1 } })).status === 412, 'Zustimmung zu einer anderen Fassung → abgelehnt');
  const konto = async (name, schluessel) => {
    const x = await registrieren(name, schluessel ?? (await einladung()));
    return { name, id: x.d.konto.id, passwort: x.passwort, cookie: x.cookie };
  };
  const anna = await konto('anna', e1);
  const [ben, carla] = [await konto('ben'), await konto('carla')];
  let z = alleKonten().find((k) => k.id === anna.id).zustimmung;
  ok(z.regeln === 1 && z.datenschutz === 1 && Math.abs(z.am - Date.now()) < 60_000, 'Fassung und Zeitpunkt sind gespeichert');
  const welt = async (k, name) => (await ruf(k.cookie, 'POST', '/welten', { name })).d.id;
  const W = await welt(anna, 'zzWelt');
  const bild = (await ruf(anna.cookie, 'POST', w(W, '/bilder'), { name: 'zz.png', daten: PNG })).d.datei;
  const bild2 = (await ruf(anna.cookie, 'POST', w(W, '/bilder'), { name: 'anderes.png', daten: PNG })).d.datei;
  const karte = (await ruf(anna.cookie, 'PUT', w(W, '/cards'), { card: { ordner: '', meta: { titel: 'zzOrt', typ: 'ort', bild }, text: 'zzGemeldeter Inhalt' } })).d;
  await ruf(anna.cookie, 'PUT', w(W, '/cards'), { card: { ordner: '', meta: { titel: 'zzAndere', typ: 'ort', bild: bild2 }, text: 'zzPrivates' } });
  const spieler = (await ruf(anna.cookie, 'PUT', w(W, '/spieler'), { spieler: { name: 'Erna Erfunden' } })).d;
  const sp = { cookie: (await ruf(null, 'POST', '/zugang', { welt: W, schluessel: spieler.schluessel })).cookie };
  const m1 = (await ruf(anna.cookie, 'POST', w(W, '/leitung'), { aktion: 'einladen' })).d.schluessel;
  await ruf(ben.cookie, 'POST', '/konto/mitleitung', { welt: W, schluessel: m1, annehmen: true });
  let kanaele = await Promise.all([anna, ben, sp].map((k) => live(k.cookie, W)));
  await seite('regeln', PROBETEXT + '\nNeuer Absatz.\n');
  r = await ruf(anna.cookie, 'GET', '/zugang');
  await warte(100);
  ok(r.d.konto.zustimmen?.regeln === 2 && !r.d.konto.zustimmen.datenschutz && kanaele.every((k) => k.offen()) && (await ruf(anna.cookie, 'GET', w(W))).status === 200, 'Neue Regeln: Es wird gefragt, aber nichts unterbrochen', r.text);
  ok((await ruf(sp.cookie, 'GET', '/zugang')).d.konto === undefined, 'Spieler ohne Konto werden nicht gefragt');
  ok((await ruf(anna.cookie, 'POST', '/konto', { aktion: 'zustimmen', regeln: 1, datenschutz: 1 })).status === 412, 'Alte Fassung noch einmal bestätigen geht nicht');
  await ruf(anna.cookie, 'POST', '/konto', { aktion: 'zustimmen', regeln: 2, datenschutz: 1 });
  ok(!(await ruf(anna.cookie, 'GET', '/zugang')).d.konto.zustimmen && alleKonten().find((k) => k.id === anna.id).zustimmung.regeln === 2, 'Nach der Zustimmung ist Ruhe');
  r = await ruf(admin, 'GET', '/verwaltung/rechtliches');
  ok(r.d.seiten.find((s) => s.seite === 'regeln').frueher[0].text === PROBETEXT, 'Die frühere Fassung bleibt zum Nachweis');
  ok((await ruf(anna.cookie, 'GET', '/verwaltung/rechtliches')).status === 403 && (await ruf(anna.cookie, 'POST', '/verwaltung/rechtliches', { seite: 'regeln', text: PROBETEXT, veroeffentlichen: true })).status === 403, 'Nur Admins ändern die Seiten');

  // ---------- 5. Datenliste ----------
  const liste = r.d.daten;
  ok(liste.length > 15 && liste.every((x) => x.was && x.zweck && x.ort && x.dauer && x.beleg), 'Datenliste nennt Zweck, Ort, Dauer und Beleg');
  const belege = [...new Set(liste.flatMap((x) => x.beleg.split(', ')))];
  const fehlend = [];
  for (const b of belege) if (!(await fs.access(path.join(wurzel, b)).then(() => true, () => false))) fehlend.push(b);
  ok(!fehlend.length, 'Jede genannte Quelldatei gibt es', fehlend.join());
  const maxAlter = (n) => Number(/Max-Age=(\d+)/.exec(angemeldet.kekse.find((k) => k.startsWith(n)))?.[1]) / 86400;
  const zeile = (t) => liste.find((x) => x.was.startsWith(t));
  ok(maxAlter('wb_zugang') === COOKIE_TAGE && zeile('wb_zugang').dauer.includes(`${COOKIE_TAGE} Tage`) && maxAlter('wb_geraet') === GERAET_TAGE && zeile('wb_geraet').dauer.includes(`${GERAET_TAGE} Tage`), 'Dauer der Cookies stimmt mit dem überein, was der Server setzt');
  const quellen = (await Promise.all((await fs.readdir(path.join(wurzel, 'src'), { recursive: true })).filter((n) => /\.tsx?$/.test(n)).map(async (n) => [n.replaceAll('\\', '/'), await fs.readFile(path.join(wurzel, 'src', n), 'utf8')]))).filter(([, t]) => /localStorage|sessionStorage|indexedDB|document\.cookie/.test(t)).map(([n]) => `src/${n}`);
  ok(quellen.every((q) => belege.includes(q)), 'Jede Datei, die im Browser speichert, steht in der Datenliste', quellen.filter((q) => !belege.includes(q)).join());

  // ---------- 6. Melden ----------
  const melden = (cookie, mehr, adresse) => ruf(cookie, 'POST', '/meldungen', { grund: 'rechte', text: 'Das hier gehört jemand anderem.', ...mehr }, adresse);
  const [echt, falsch] = [await melden(null, { adresse: `https://spiel.invalid/#/${W}/${karte.id}`, kontakt: 'erfunden@probe.invalid' }, '203.0.113.5'), await melden(null, { adresse: 'https://spiel.invalid/#/gibt-es-nicht/x' }, '203.0.113.5')];
  const form = (x) => `${x.status} ${Object.keys(x.d).join()} ${x.d.nummer.replace(/[A-Z2-9]/g, '#')}`;
  ok(echt.status === 201 && form(echt) === form(falsch) && /^M-\w{4}-\w{4}$/.test(echt.d.nummer), 'Besucher bekommt eine Nummer, gleich ob es die Welt gibt', `${echt.text} ${falsch.text}`);
  ok((await melden(null, { text: 'kurz' }, '203.0.113.6')).status === 400 && (await melden(null, { grund: 'quatsch' }, '203.0.113.6')).status === 400, 'Ohne Beschreibung oder Grund → 400');
  ok((await melden(null, { text: 'x'.repeat(40_000) }, '203.0.113.6')).status === 413, 'Zu große Meldung → 413');
  const flut = [];
  for (let i = 0; i < 9; i++) flut.push((await melden(null, {}, '203.0.113.7')).status);
  ok(flut.filter((s) => s === 201).length === 6 && flut.at(-1) === 429, 'Bremse: höchstens 6 Meldungen je Adresse in kurzer Zeit', flut.join());
  const vomSpieler = await melden(sp.cookie, { welt: W, art: 'karte', id: karte.id, adresse: `https://spiel.invalid/#/spiel/${W}?s=${spieler.schluessel}` });
  const vonBen = await melden(ben.cookie, { welt: W, art: 'karte', id: karte.id, kontakt: 'ben@probe.invalid' });
  ok(vomSpieler.status === 201 && vonBen.status === 201 && !(await lies('.meldungen.json')).includes(spieler.schluessel), 'Spieler und Mitspielleitung melden; Schlüssel aus Einladungslinks werden nicht gespeichert');
  ok(JSON.stringify(ortAusAdresse('https://x.invalid/#/spiel/A%20B/ort/c?s=1')) === '{"welt":"A B","id":"ort/c"}' && ortAusAdresse('#/W/~/karte').art === 'dokument' && !ortAusAdresse('https://x.invalid/').welt, 'Adressen werden in Welt und Eintrag zerlegt');
  const verwaltungMeldung = (aktion, nummer, mehr = {}, wer = admin) => ruf(wer, 'POST', '/verwaltung/meldungen', { aktion, nummer, ...mehr });
  r = await ruf(admin, 'GET', '/verwaltung/meldungen');
  const finde = (d, n) => d.meldungen.find((m) => m.nummer === n);
  ok(finde(r.d, vonBen.d.nummer).bestaetigt && finde(r.d, vonBen.d.nummer).von.name === 'ben' && !finde(r.d, echt.d.nummer).bestaetigt && finde(r.d, vomSpieler.d.nummer).von.rolle === 'spieler' && !r.text.includes('Erna'), 'Liste zeigt Herkunft; Spieler ohne ihren Namen');
  ok(!r.text.includes('zzGemeldeter') && !r.text.includes('zzOrt"'), 'Die Liste enthält keine Inhalte');
  ok((await ruf(anna.cookie, 'GET', '/verwaltung/meldungen')).status === 403 && (await verwaltungMeldung('oeffnen', echt.d.nummer, {}, anna.cookie)).status === 403, 'Nur Admins bearbeiten Meldungen; der Besitzer erfährt nichts davon');
  const bildPfad = (n, b) => `/verwaltung/meldungen/${n}/bilder/${encodeURIComponent(b)}`;
  ok((await ruf(admin, 'GET', bildPfad(echt.d.nummer, bild))).status === 403, 'Bilder erst nach dem ausdrücklichen Öffnen');
  r = await verwaltungMeldung('oeffnen', echt.d.nummer);
  ok(r.d.eintrag.text.includes('zzGemeldeter Inhalt') && !r.text.includes('zzPrivates') && r.d.eintrag.bilder.length === 1, 'Geöffnet wird genau der gemeldete Eintrag', r.text.slice(0, 200));
  ok((await ruf(admin, 'GET', bildPfad(echt.d.nummer, bild))).status === 200 && (await ruf(admin, 'GET', bildPfad(echt.d.nummer, bild2))).status === 404, 'Nur Bilder dieses Eintrags');
  ok((await ruf(admin, 'GET', w(W))).status === 404, 'Der Admin kommt weiterhin nicht in die Welt');
  let proto = (await vorgaengeLesen({})).eintraege;
  ok(proto.some((e) => e.art === 'meldung-eingesehen' && e.text === echt.d.nummer && e.welt === W) && finde(r.d, echt.d.nummer).eingesehen.length === 1, 'Die Einsicht steht im Protokoll und an der Meldung');
  ok((await verwaltungMeldung('oeffnen', falsch.d.nummer)).status === 404 && (await verwaltungMeldung('bearbeiten', echt.d.nummer, { status: 'erledigt' })).status === 400, 'Unbekannter Eintrag → 404; abschließen nur mit Entscheidung');
  r = await verwaltungMeldung('bearbeiten', echt.d.nummer, { status: 'erledigt', entscheidung: 'gesperrt', notiz: 'Erfundene Notiz' });
  ok(finde(r.d, echt.d.nummer).entscheidung === 'gesperrt' && finde(r.d, echt.d.nummer).notiz === 'Erfundene Notiz', 'Status, Entscheidung und Notiz gespeichert');

  // ---------- 7. Welt sperren ----------
  const kopie = await (async () => {
    await sichern({ anlass: 'hand' });
    return (await ruf(anna.cookie, 'GET', '/konto/sicherungen')).d.welten.find((x) => x.id === W).staende[0].id;
  })();
  const zurueckholen = (wer, weise, id = W, mehr = {}) => ruf(wer.cookie, 'POST', '/konto/sicherungen', { stand: kopie, welt: id, weise, ...mehr });
  await zurueckholen(anna, 'neu');
  const kopieId = (await auftragAbwarten()).ergebnis.id;
  ok((await ruf(anna.cookie, 'GET', w(kopieId))).status === 200, 'Vorher: Kopie aus der Sicherung angelegt');
  await ruf(anna.cookie, 'POST', w(W, '/leitung'), { aktion: 'einladen' }); // offene Einladung
  const m2 = (await ruf(anna.cookie, 'POST', w(W, '/leitung'), { aktion: 'einladen' })).d.schluessel;
  ok((await verwalten('weltSperren', { welt: W, grund: '' })).status === 400 && (await verwalten('weltSperren', { welt: 'gibt-es-nicht', grund: 'Ein erfundener Grund' })).status === 404, 'Sperren nur mit Grund und nur, was es gibt');
  r = await verwalten('weltSperren', { welt: W, grund: 'zzGrund: erfundene Bilder', meldung: echt.d.nummer });
  ok(r.status === 200 && (await bald(() => kanaele.every((k) => !k.offen()))), 'Sperre beendet alle Live-Verbindungen sofort');
  const [vS, vM, vB, vF, vL] = [await ruf(sp.cookie, 'GET', w(W)), await ruf(ben.cookie, 'GET', w(W)), await ruf(anna.cookie, 'GET', w(W)), await ruf(carla.cookie, 'GET', w(W)), await ruf(carla.cookie, 'GET', w('gibt-es-nicht'))];
  ok(vS.status === 423 && vM.text === vS.text && vB.text === vS.text && !/zz|gesperrt/i.test(vS.text), 'Spieler und Mitspielleitung: nur ein neutraler Hinweis', `${vS.status} ${vS.text}`);
  ok(vF.status === 404 && vF.text === vL.text, 'Fremde erfahren auch von der Sperre nichts');
  ok((await ruf(sp.cookie, 'GET', w(W, `/bilder/${bild}`))).status === 423 && (await live(sp.cookie, W)).status === 423 && (await ruf(sp.cookie, 'GET', w(W, '/sperre'))).status === 423 && (await ruf(ben.cookie, 'GET', w(W, '/sperre'))).status === 423, 'Bilder, Live-Verbindung und Grund sind für sie zu');
  r = await ruf(anna.cookie, 'GET', w(W, '/sperre'));
  ok(r.d.grund.startsWith('zzGrund') && (await ruf(anna.cookie, 'GET', '/welten')).d.find((x) => x.id === W).gesperrt === true, 'Der Besitzer sieht den Grund');
  ok((await ruf(anna.cookie, 'GET', w(W, '/daten'))).puffer.includes('.bilder') && (await ruf(anna.cookie, 'GET', '/konto/daten')).status === 200, 'Der Besitzer kann seine Daten herunterladen');
  ok((await ruf(anna.cookie, 'POST', w(W, '/sperre'), { text: 'Erfundene\n\nStellungnahme' })).d.stellungnahmen.length === 1 && (await ruf(admin, 'GET', '/verwaltung')).d.welten.find((x) => x.id === W).sperre.stellungnahmen[0].text.includes('\n\nStellung'), 'Stellungnahme kommt in der Verwaltung an');

  ok(!(await ruf(ben.cookie, 'GET', '/welten')).text.includes('gesperrt'), 'Auch die Weltliste der Mitspielleitung nennt die Sperre nicht');

  const versuche = {
    umbenennen: await ruf(anna.cookie, 'PATCH', w(W), { name: 'Anders' }),
    speichern: await ruf(anna.cookie, 'PUT', w(W, '/cards'), { card: { ordner: '', meta: { titel: 'Neu', typ: 'ort' }, text: '' } }),
    uebergeben: await ruf(anna.cookie, 'POST', w(W, '/leitung'), { aktion: 'uebergeben', id: ben.id }),
    loeschen: await ruf(anna.cookie, 'DELETE', w(W), { name: 'zzWelt' }),
    exportieren: await ruf(anna.cookie, 'POST', w(W, '/export'), { dateien: { 'index.html': 'x' }, bilder: [] }),
    einladungAnnehmen: await ruf(carla.cookie, 'POST', '/konto/mitleitung', { welt: W, schluessel: m2, annehmen: true }),
    sicherungNeu: await zurueckholen(anna, 'neu'),
    sicherungErsetzen: await zurueckholen(anna, 'ersetzen', W, { bestaetigung: 'zzWelt' }),
    kopieAusSicherung: await ruf(anna.cookie, 'GET', w(kopieId)),
    kontoLoeschenMitUebergabe: await ruf(anna.cookie, 'POST', '/konto', { aktion: 'loeschen', passwort: anna.passwort, welten: { [W]: ben.id } }),
  };
  const durch = Object.entries(versuche).filter(([, x]) => x.status !== 423);
  ok(!durch.length && (await da(W)), `Umgehungsversuche des Besitzers scheitern alle (${Object.keys(versuche).length})`, durch.map(([n, x]) => `${n}: ${x.status} ${x.text.slice(0, 90)}`).join('\n       '));
  ok((await ruf(admin, 'POST', '/sicherung', { aktion: 'wiederherstellen', stand: kopie, welt: W, weise: 'neu' })).status === 423, 'Auch ein Admin holt sie nicht versehentlich aus der Sicherung');
  ok((await verwalten('weltSperren', { welt: W, grund: 'Noch ein Grund' })).status === 409, 'Doppelt sperren geht nicht');
  await verwalten('weltEntsperren', { welt: W });
  ok((await ruf(sp.cookie, 'GET', w(W))).status === 200 && (await ruf(anna.cookie, 'GET', w(kopieId))).status === 200 && (await ruf(anna.cookie, 'GET', w(W, '/sperre'))).d.gesperrt === false, 'Entsperren: alles wieder da');

  // Erst löschen, dann gesperrt: Zurückholen hilft nicht
  const X = await welt(ben, 'zzWeg');
  await ruf(ben.cookie, 'DELETE', w(X), { name: 'zzWeg' });
  await verwalten('weltSperren', { welt: X, grund: 'Auch gelöscht gesperrt' });
  ok((await ruf(admin, 'GET', '/verwaltung')).d.welten.some((x) => x.id === X && x.geloescht && x.sperre), 'Die Verwaltung zeigt auch gesperrte gelöschte Welten, damit sie sich entsperren lassen');
  const korb = await Promise.all(['zurueckholen', 'endgueltig'].map((aktion) => ruf(ben.cookie, 'POST', '/konto/welten', { aktion, id: X })));
  ok(korb.every((x) => x.status === 423) && (await ruf(ben.cookie, 'GET', '/konto')).d.geloeschte[0].gesperrt, 'Gelöschte Welt gesperrt: nicht zurückholen, nicht endgültig löschen', korb.map((x) => x.text).join());
  await verwalten('weltEntsperren', { welt: X });
  ok((await ruf(ben.cookie, 'POST', '/konto/welten', { aktion: 'zurueckholen', id: X })).d.id === X, 'Nach dem Entsperren lässt sie sich zurückholen');

  // ---------- 8. Konto sperren, Welten mitsperren ----------
  kanaele.forEach((k) => k.ende());
  await verwalten('sperren', { id: anna.id });
  ok((await ruf(sp.cookie, 'GET', w(W))).status === 200, 'Konto gesperrt, Welten nicht: Die Runde spielt weiter');
  await verwalten('entsperren', { id: anna.id });
  const einzeln = kopieId;
  ok((await verwalten('sperren', { id: anna.id, welten: true, grund: '' })).status === 400 && !alleKonten().find((k) => k.id === anna.id).gesperrt, 'Mitsperren ohne Grund: nichts geschieht');
  await verwalten('sperren', { id: anna.id, welten: true, grund: 'Erfundener Grund für alle' });
  ok((await ruf(sp.cookie, 'GET', w(W))).status === 423 && (await ruf(ben.cookie, 'GET', w(X))).status === 200, 'Mitgesperrt: nur Welten dieses Kontos');
  await verwalten('entsperren', { id: anna.id });
  anna.cookie = (await ruf(null, 'POST', '/zugang', { name: 'anna', passwort: anna.passwort })).cookie;
  ok((await ruf(sp.cookie, 'GET', w(W))).status === 200 && (await ruf(anna.cookie, 'GET', w(einzeln))).status === 200, 'Entsperren gibt die mitgesperrten Welten frei');

  // ---------- 9. Löschen und Sicherungen ----------
  r = await ruf(anna.cookie, 'GET', '/konto');
  ok(r.d.aufbewahrung.monate === 6 && /6 Monate/.test(aufbewahrungText(r.d.aufbewahrung)) && /6 Monate/.test(liste.find((x) => x.bereich === 'Sicherungen').dauer), 'Vor dem Löschen steht die tatsächliche Aufbewahrung', JSON.stringify(r.d.aufbewahrung));
  await ruf(admin, 'POST', '/sicherung', { aktion: 'einstellen', tage: 5, wochen: 0, monate: 0 });
  ok(/etwa 5 Tage/.test(aufbewahrungText((await ruf(anna.cookie, 'GET', w(W, '/speicher'))).d.aufbewahrung)), 'Geänderte Einstellung ändert die Angabe');
  await ruf(admin, 'POST', '/sicherung', { aktion: 'einstellen', tage: 7, wochen: 4, monate: 6 });
  const D = await welt(carla, 'zzBleibtWeg');
  const { ergebnisse } = await sichern({ anlass: 'hand' });
  const alterStand = ergebnisse[0].stand.id;
  // Alles Folgende geschieht nach dem Stand
  await ruf(carla.cookie, 'DELETE', w(D), { name: 'zzBleibtWeg' });
  await ruf(carla.cookie, 'POST', '/konto/welten', { aktion: 'endgueltig', id: D });
  await verwalten('weltSperren', { welt: X, grund: 'Gesperrt nach dem Stand' });
  await verwalten('sperren', { id: carla.id });
  const weg = await ruf(anna.cookie, 'POST', '/konto', { aktion: 'loeschen', passwort: anna.passwort, welten: { [W]: ben.id } });
  ok(weg.status === 200 && weg.d.uebergeben === 1, 'Konto gelöscht, eine Welt übergeben', weg.text);
  const meldungen = await lies('.meldungen.json');
  ok(!(await lies('.konten.json')).includes(anna.id) && !meldungen.includes(anna.id), 'Danach steht das Konto weder in den Konten noch in Meldungen');
  await loeschlisteFertig();
  const amZiel = await lies('.sicherung', 'yggdrasil-sicherung', 'loeschliste.json');
  ok(amZiel.includes(anna.id) && amZiel.includes(D) && !/anna|zzBleibtWeg/.test(amZiel.replace(/"name":"zzWeg"/, '')), 'Die Löschliste liegt am Sicherungsziel, Gelöschtes nur mit Kennung');
  ok(Object.values(await loeschlisteAnwenden()).every((n) => n === 0), 'Im normalen Betrieb hat sie nichts zu tun');

  // Zwei Ordner aus demselben alten Stand, je mit eigenem Server
  const holen = (nach, ...mehr) => new Promise((f) => execFile(process.execPath, ['server/sicherung-befehl.mjs', 'alles', alterStand, `--nach=${nach}`, ...mehr], { cwd: wurzel, env: process.env }, (err, aus, feh) => f({ code: err ? 1 : 0, aus: aus + feh })));
  async function starten(ordner) {
    const frei = await new Promise((f) => {
      const s = http.createServer().listen(0, '127.0.0.1', () => {
        const { port: p } = s.address();
        s.close(() => f(p));
      });
    });
    kind = spawn(process.execPath, ['server/index.mjs'], { cwd: wurzel, env: { ...process.env, YGGDRASIL_DATA: ordner, PORT: String(frei), YGGDRASIL_HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let aus = '';
    await new Promise((f, nein) => {
      const l = (d) => ((aus += d), String(aus).includes('läuft auf') && f());
      kind.stdout.on('data', l);
      kind.stderr.on('data', l);
      kind.once('exit', () => nein(new Error('Server startet nicht: ' + aus)));
    });
    port = frei;
    return () => aus;
  }
  const stoppen = () => new Promise((f) => (kind.removeAllListeners('exit'), kind.once('exit', f), kind.kill()));
  const [o1, o2] = [path.join(daten, '.zurueck1'), path.join(daten, '.zurueck2')];
  const [b1, b2] = [await holen(o1), await holen(o2, '--mit-geloeschten')];
  ok(b1.code === 0 && /Löschliste übernommen \(1 Konten, 2 Welten\)/.test(b1.aus), 'Der Befehl übernimmt die Löschliste und sagt es', b1.aus.slice(-300));
  ok((await fs.readFile(path.join(o1, '.konten.json'), 'utf8')).includes(anna.id), 'Im alten Stand ist das gelöschte Konto noch drin');
  const eigenerPort = port;
  const aus1 = await starten(o1);
  const konten1 = await fs.readFile(path.join(o1, '.konten.json'), 'utf8');
  const wDa = JSON.parse(await fs.readFile(path.join(o1, W, '.welt.json'), 'utf8'));
  ok(!konten1.includes(anna.id) && (await ruf(null, 'POST', '/zugang', { name: 'anna', passwort: anna.passwort })).status === 401, 'Nach dem Start ist das gelöschte Konto wieder weg');
  ok(wDa.besitzer === ben.id && !(await fs.access(path.join(o1, D)).then(() => true, () => false)), 'Übergebene Welt gehört dem Nachfolger, gelöschte Welt ist nicht erreichbar');
  ok((await ruf(null, 'POST', '/zugang', { name: 'carla', passwort: carla.passwort })).status === 403, 'Gesperrtes Konto bleibt gesperrt');
  const benNeu = (await ruf(null, 'POST', '/zugang', { name: 'ben', passwort: ben.passwort })).cookie;
  ok((await ruf(benNeu, 'GET', w(X))).status === 423 && (await ruf(benNeu, 'GET', w(X, '/sperre'))).d.grund === 'Gesperrt nach dem Stand', 'Die Weltsperre von nach dem Stand gilt');
  const adminNeu = (await ruf(null, 'POST', '/zugang', { name: 'chef', passwort: adminPw })).cookie;
  ok(/Löschliste angewendet/.test(aus1()) && (await ruf(adminNeu, 'GET', '/verwaltung/protokoll')).d.eintraege.some((e) => e.art === 'loeschliste'), 'Das Anwenden steht in Ausgabe und Protokoll');
  await stoppen();
  await starten(o2);
  ok(b2.code === 0 && (await fs.readFile(path.join(o2, '.konten.json'), 'utf8')).includes(anna.id) && (await ruf(null, 'POST', '/zugang', { name: 'anna', passwort: anna.passwort })).status === 200, 'Mit --mit-geloeschten kommt es ausdrücklich zurück', b2.aus.slice(-300));
  await stoppen();
  await fs.writeFile(path.join(o1, '.merkliste.json'), '{kaputt');
  ok(await starten(o1).then(() => false, () => true), 'Mit kaputter Merkliste startet der Server nicht (sonst wären alle Sperren weg)');
  port = eigenerPort;

  // ---------- 10. Fristen ----------
  const kontakt = async (n) => JSON.parse(await lies('.meldungen.json')).meldungen.find((m) => m.nummer === n)?.kontakt;
  ok(!!(await kontakt(echt.d.nummer)) && !!(await kontakt(vonBen.d.nummer)), 'Kontaktangaben sind noch da');
  uhrVorstellen(31 * TAG);
  await pflege();
  ok(!(await kontakt(echt.d.nummer)) && !!(await kontakt(vonBen.d.nummer)), '30 Tage nach Abschluss ist die Kontaktangabe weg, offene bleiben');
  uhrVorstellen(150 * TAG);
  await pflege();
  ok(!(await kontakt(vonBen.d.nummer)), 'Nach 180 Tagen ist sie auch bei offenen Meldungen weg');
  uhrVorstellen(190 * TAG);
  await pflege();
  r = JSON.parse(await lies('.meldungen.json')).meldungen;
  ok(!r.some((m) => m.nummer === echt.d.nummer) && r.some((m) => m.nummer === vonBen.d.nummer), 'Ein Jahr nach Abschluss ist die Meldung weg, offene bleiben');
  const arten = new Set((await lies('.protokoll.jsonl').catch(() => '')).split('\n').filter(Boolean).map((l) => JSON.parse(l).art));
  proto = proto.map((e) => e.art);
  ok(['rechtstext', 'meldung-neu', 'meldung-eingesehen'].every((a) => proto.includes(a)) && arten.size < 40, 'Protokoll nennt Veröffentlichen, Melden und Einsehen');
} catch (err) {
  ok(false, 'Prüfung abgebrochen', err.stack);
} finally {
  if (kind && kind.exitCode === null && kind.signalCode === null) kind.kill();
  alleTrennen();
  server.closeAllConnections();
  await new Promise((f) => server.close(f));
  await loeschlisteFertig();
  await fs.rm(daten, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
}
console.log(fehler ? `\n${fehler} von ${anzahl} Prüfungen fehlgeschlagen` : `\nAlle ${anzahl} Prüfungen bestanden`);
process.exit(fehler ? 1 : 0);
