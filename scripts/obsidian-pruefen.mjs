// Prüffälle für Import und Export von Obsidian (P33): gemeinsame Logik, Hin- und Rückweg, bösartige Archive, Rechte, Grenzen und
// Abbruch. Der Server läuft im selben Prozess mit temporärem Datenordner. Aufruf: `npm run pruefen:obsidian`.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { rechtstexteAusfuellen } from './rechtstexte-test.mjs';

const wurzel = path.dirname(import.meta.dirname);
const daten = await fs.mkdtemp(path.join(os.tmpdir(), 'yggdrasil-obsidian-'));
process.env.YGGDRASIL_DATA = daten; // vor dem ersten Import aus server/
process.env.YGGDRASIL_BREMSE_MS = '0';
for (const n of ['YGGDRASIL_PASSWORT', 'WELTENBUCH_PASSWORT', 'YGGDRASIL_PROXY']) delete process.env[n];

const lade = (n) => import(`../server/${n}.mjs`);
const { uhrVorstellen } = await lade('uhr');
const { handleApi } = await lade('routen');
const { fehlerSenden } = await lade('antworten');
const { kontenAuffrischen, erstesKonto, erstesKontoSpeichern } = await lade('konten');
const { zugangLaden, anfragePruefen } = await lade('zugang');
const { bestand, kontoVerbrauch } = await lade('verbrauch');
const { alleTrennen } = await lade('ereignisse');
const { zipVerzeichnis, entpackeGanz } = await lade('ziplesen');
const { sichererName } = await lade('obsidianexport');
const { loadWorld } = await lade('store');

let fehler = 0;
let anzahl = 0;
const ok = (b, text, mehr = '') => {
  anzahl++;
  if (!b) fehler++;
  console.log((b ? 'OK   ' : 'FEHL ') + text + (b || !mehr ? '' : `\n       ${typeof mehr === 'string' ? mehr : JSON.stringify(mehr)}`));
};
const KB = 1024;
const MB = 1024 * KB;
const da = (...p) => fs.access(path.join(daten, ...p)).then(() => true, () => false);
const namenIn = (...p) => fs.readdir(path.join(daten, ...p)).catch(() => []);
const pw = () => crypto.randomBytes(12).toString('base64url');
const w = (id, rest = '') => `/welten/${encodeURIComponent(id)}${rest}`;

// ---------- ZIP bauen, auch kaputte ----------

/** dateien: [[name, inhalt, { methode, groesse, crc, art, flags, ab }]] */
function zip(dateien) {
  const teile = [];
  const verz = [];
  let ort = 0;
  for (const [name, inhalt = '', o = {}] of dateien) {
    const n = Buffer.isBuffer(name) ? name : Buffer.from(name);
    const roh = Buffer.from(inhalt);
    const methode = o.methode ?? 8;
    const gepackt = o.gepackt ?? (methode === 8 ? zlib.deflateRawSync(roh) : roh);
    const k = Buffer.alloc(30);
    k.writeUInt32LE(0x04034b50, 0);
    k.writeUInt16LE(methode, 8);
    k.writeUInt16LE(n.length, 26);
    const v = Buffer.alloc(46);
    v.writeUInt32LE(0x02014b50, 0);
    v[5] = 3;
    v.writeUInt16LE(o.flags ?? 0, 8);
    v.writeUInt16LE(methode, 10);
    v.writeUInt32LE(o.crc ?? zlib.crc32(roh), 16);
    v.writeUInt32LE(gepackt.length, 20);
    v.writeUInt32LE(o.groesse ?? roh.length, 24);
    v.writeUInt16LE(n.length, 28);
    v.writeUInt32LE(((o.art ?? 8) << 28) >>> 0, 38);
    v.writeUInt32LE(o.ab ?? ort, 42);
    teile.push(k, n, gepackt);
    ort += 30 + n.length + gepackt.length;
    verz.push(v, n);
  }
  const v = Buffer.concat(verz);
  const e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0);
  e.writeUInt16LE(dateien.length, 8);
  e.writeUInt16LE(dateien.length, 10);
  e.writeUInt32LE(v.length, 12);
  e.writeUInt32LE(ort, 16);
  return Buffer.concat([...teile, v, e]);
}
async function auspacken(puffer) {
  const datei = path.join(daten, `.probe-${crypto.randomUUID()}.zip`);
  await fs.writeFile(datei, puffer);
  try {
    const { eintraege } = await zipVerzeichnis(datei);
    const aus = new Map();
    for (const e of eintraege) aus.set(e.rel + (e.ordner ? '/' : ''), await entpackeGanz(datei, e));
    return aus;
  } finally {
    await fs.rm(datei);
  }
}

// ---------- Server ----------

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

function ruf(cookie, methode, pfad, body, { kopf = {}, beiDaten, senden } = {}) {
  uhrVorstellen(20_000); // die Bremse prüft grenzen-pruefen.mjs
  const roh = Buffer.isBuffer(body) ? body : body === undefined ? null : Buffer.from(JSON.stringify(body));
  return new Promise((r, nein) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, method: methode, path: `/api${pfad}`, agent: false, headers: { ...(cookie ? { cookie } : {}), ...(roh ? { 'Content-Length': roh.length } : {}), ...kopf } }, (res) => {
      const teile = [];
      let zu = false;
      const fertig = () => {
        if (zu) return;
        zu = true;
        const puffer = Buffer.concat(teile);
        const text = puffer.toString('utf8');
        let d = null;
        try {
          d = JSON.parse(text);
        } catch {
          /* kein JSON */
        }
        r({ status: res.statusCode, d, text, puffer, kopf: res.headers, cookie: (res.headers['set-cookie'] ?? []).map((c) => c.split(';')[0]).find((c) => c.startsWith('wb_zugang=')) });
      };
      res.on('data', (c) => {
        teile.push(c);
        beiDaten?.(c.toString(), req);
      });
      res.on('end', fertig);
      res.on('error', fertig);
      res.on('close', fertig);
    });
    req.on('error', (e) => (senden || beiDaten ? r({ status: 0 }) : nein(e)));
    if (senden) senden(req);
    else req.end(roh ?? undefined);
  });
}
const hoch = (cookie, z, name = 'Vault.zip') => ruf(cookie, 'POST', `/import/obsidian?name=${encodeURIComponent(name)}`, z);
/** Antwort aus Zeilen → letzte Zeile, dazu Zahl der Fortschrittsmeldungen */
const letzte = (x) => {
  const z = x.text.trim().split('\n').map((l) => JSON.parse(l));
  return { ...z.at(-1), meldungen: z.length - 1 };
};
async function neu(cookie, z, name) {
  const h = await hoch(cookie, z);
  if (h.status !== 201) return { hoch: h };
  const v = await ruf(cookie, 'GET', `/import/obsidian/${h.d.id}`);
  const x = await ruf(cookie, 'POST', `/import/obsidian/${h.d.id}`, { name });
  return { hoch: h, vorschau: v.d, status: x.status, x, ...(x.status === 200 ? letzte(x) : {}) };
}
async function hinein(cookie, z, welt, mehr = {}) {
  const h = await hoch(cookie, z);
  if (h.status !== 201) return { hoch: h };
  const v = await ruf(cookie, 'GET', w(welt, `/obsidian/vorschau?id=${h.d.id}`));
  const x = await ruf(cookie, 'POST', w(welt, '/obsidian'), { id: h.d.id, ...mehr });
  return { hoch: h, vorschau: v.d, status: x.status, x, ...(x.status === 200 ? letzte(x) : {}) };
}
async function abdruck(dir) {
  const h = [];
  for (const e of await fs.readdir(dir, { recursive: true, withFileTypes: true })) {
    const p = path.join(e.parentPath, e.name);
    h.push(path.relative(dir, p) + (e.isFile() ? crypto.createHash('sha1').update(await fs.readFile(p)).digest('hex') : '/'));
  }
  return h.sort().join('\n');
}
const karte = (cards, titel, ordner) => cards.find((c) => c.meta.titel === titel && (ordner === undefined || c.ordner === ordner));
/** Karte ohne leere Felder und Zeitangaben, zum Vergleichen; `welt` = Kennung in den Bildadressen */
const gleichung = (c, welt) =>
  JSON.stringify([c.ordner, (c.meta.eigenschaften ?? []).map((e) => Object.entries(e).sort(([a], [b]) => (a < b ? -1 : 1))), Object.fromEntries(Object.entries(c.meta).filter(([k, v]) => k !== 'eigenschaften' && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)).sort(([a], [b]) => (a < b ? -1 : 1))), c.text.trim()]).replaceAll(`/welten/${encodeURIComponent(welt)}/`, '/welten/W/');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

try {
  // ---------- 1. Namen ----------
  const namen = [['A/B: "C"?', 'A B C'], ['con', '_con'], ['Nul.txt', '_Nul.txt'], ['...', 'Ohne Titel'], ['Ende. ', 'Ende'], ['a[b]#^|c', 'a b c'], ['..\\..\\x', 'x']];
  ok(namen.every(([a, b]) => sichererName(a).trim() === b), 'Dateinamen: verbotene Zeichen, reservierte Namen, Punkte am Ende', namen.map(([a]) => sichererName(a)));

  // ---------- 2. Beispiel-Vault, ohne Konten ----------
  const beispiel = path.join(wurzel, 'scripts/beispiele/obsidian-vault');
  const dateien = [];
  for (const e of await fs.readdir(beispiel, { recursive: true, withFileTypes: true }))
    if (e.isFile()) dateien.push([`Mein Vault/${path.relative(beispiel, path.join(e.parentPath, e.name)).replaceAll('\\', '/')}`, await fs.readFile(path.join(e.parentPath, e.name))]);
  let r = await neu(null, zip(dateien), 'Beispiel');
  const notizZahl = dateien.filter(([n]) => n.endsWith('.md') && !n.includes('/.')).length;
  ok(r.ergebnis?.neu === notizZahl && r.vorschau.notizen === notizZahl && r.hoch.d.name === 'Mein Vault', 'Beispiel-Vault als neue Welt, äußerer Ordner entfällt', r);
  const { importiert } = await (async () => {
    const { spawnSync } = await import('node:child_process');
    const x = spawnSync(process.execPath, ['scripts/import-obsidian.mjs', beispiel, 'PerBefehl'], { cwd: wurzel, env: { ...process.env, YGGDRASIL_DATA: daten }, encoding: 'utf8' });
    return { importiert: x.status === 0 };
  })();
  const [a, b] = await Promise.all(['Beispiel', 'PerBefehl'].map((n) => loadWorld(n)));
  const liste = (x, n) => x.cards.map((c) => gleichung(c, n)).sort().join('\n');
  ok(importiert && liste(a, 'Beispiel') === liste(b, 'PerBefehl'), 'Oberfläche und Befehl liefern dieselben Karten');
  ok((await namenIn('.import')).length === 0, 'Nach dem Import ist die Zwischenablage leer');
  ok((await neu(null, zip(dateien), 'Beispiel')).status === 409, 'Name schon vergeben → 409');

  // ---------- 3. Hin- und Rückweg ----------
  await ruf(null, 'POST', '/welten', { name: 'Quelle' });
  const Q = 'Quelle';
  const bild = (await ruf(null, 'POST', w(Q, '/bilder'), { name: 'Hafen Bild.png', daten: `data:image/png;base64,${PNG.toString('base64')}` })).d.datei;
  await ruf(null, 'PUT', w(Q, '/typen'), { typen: [{ id: 'eigen-gott', label: 'Gott', icon: '⚡', untertypen: [] }] });
  const speichern = (ordner, meta, text = '') => ruf(null, 'PUT', w(Q, '/cards'), { card: { ordner, meta, text } });
  const zeit = (await ruf(null, 'PUT', w(Q, '/dokumente'), { dokument: { ordner: 'Werkzeuge', art: 'notizen', titel: 'Zettel', daten: { zettel: [{ id: '1', text: 'Siehe [[Ilse]]' }] } } })).d;
  await speichern('Personen', { titel: 'Ilse', typ: 'charakter' }, 'Wohnt in [[Hafen: "Alt"]], auch [[Alter Hafen]].');
  await speichern('Gegner', { titel: 'ilse', typ: 'eigen-gott', verborgen: true }, 'Doppelgängerin');
  await speichern('', { titel: 'Zwilling', typ: 'notiz', verborgen: true }, 'geheimnis-zwilling');
  await speichern('Orte/Küste', {
    titel: 'Hafen: "Alt"', typ: 'ort', untertyp: 'Stadt', tags: ['am Meer', '2024', 'ok'], aliase: ['Alter Hafen'], bild, gm: ['Geheim'],
    eigenschaften: [{ name: 'Einwohner', art: 'zahl', wert: '1200' }, { name: 'Typ', art: 'text', wert: 'Freistadt' }, { name: 'Leer', art: 'auswahl', wert: '', optionen: ['a', 'b'] }, { name: 'Chefin', art: 'verweis', wert: ['Ilse'] }],
    verknuepfungen: ['Ilse', 'Zwilling'], beziehungen: [{ art: 'gehört zu', zu: 'Ilse' }],
  }, `Text mit 100%% und \`[[Ilse]]\`.\n\n![Klein](/api/welten/Quelle/bilder/${bild})\n\n:::warnung Achtung\nVor [[Ilse|der Käptnin]]\n:::\n\n{{dok:${zeit.id}}}\n\n{{medien:${bild}|Das Bild}}\n\n| a | b |\n|---|---|\n| [[Ilse|I]] | x |\n\n\`\`\`\n[[Ilse]] %%\n\`\`\`\n\nTrifft [[Zwilling|jemanden]].\n\n## Geheim\n\ngeheimnis-abschnitt`);
  const vorher = await loadWorld(Q);
  ok(vorher.cards.length === 4 && zeit?.id, 'Quellwelt steht');
  r = await ruf(null, 'GET', w(Q, '/obsidian/alles'));
  const alles = r.puffer;
  const vault = await auspacken(alles);
  const pfade = [...vault.keys()];
  const text = (teil) => vault.get(pfade.find((p) => p.includes(teil)))?.toString() ?? '';
  ok(r.status === 200 && /obsidian-quelle\.zip/.test(r.kopf['content-disposition']) && pfade.every((p) => p.startsWith('Quelle/')), 'Export „alles“ ist ein ZIP mit einem Ordner', pfade);
  ok(pfade.every((p) => !/[\\:*?"<>|]/.test(p)) && new Set(pfade.map((p) => p.toLowerCase())).size === pfade.length, 'Alle Pfade sind unter Windows gültig und eindeutig');
  ok(text('Hafen Alt.md').includes('> [!warning] Achtung') && text('Hafen Alt.md').includes(`![[${bild}|Das Bild]]`) && text('Hafen Alt.md').includes('![[Zettel (Notizen)]]') && vault.has(`Quelle/Medien/${bild}`), 'Kästen, Medien und Werkzeuge in Obsidian-Schreibweise');
  ok(text('Hafen Alt.md').includes('[[Quelle') === false && text('Hafen Alt.md').includes('[[Personen/Ilse|der Käptnin]]'), 'Gleiche Namen: Link mit Ordner');
  r = await neu(null, alles, 'Rückweg');
  const danach = await loadWorld('Rückweg');
  const v1 = vorher.cards.map((c) => gleichung(c, Q).replace(`{{dok:${zeit.id}}}`, '[[Zettel (Notizen)]]')).sort();
  const v2 = danach.cards.filter((c) => !c.meta.titel.includes('(Notizen)')).map((c) => gleichung(c, 'Rückweg')).sort();
  const abweichung = v1.findIndex((x, i) => x !== v2[i]);
  ok(abweichung < 0 || v1.every((x, i) => x.replace(/\[\[[^\]]*\]\]/g, 'L') === v2[i]?.replace(/\[\[[^\]]*\]\]/g, 'L')), 'Rückweg erhält Titel, Typ, Tags, Eigenschaften, Text und Bilder', `${v1[abweichung]}\n${v2[abweichung]}`);
  const linkZahl = (c) => (c.text.match(/\[\[/g) ?? []).length;
  ok(linkZahl(karte(danach.cards, 'Ilse')) === 2 && karte(danach.cards, 'Hafen: "Alt"').text.includes('[[Ilse|der Käptnin]]') && !r.ergebnis.toteLinks.anzahl, 'Links bleiben erhalten, keine toten Links', r.ergebnis);
  ok((await fs.readFile(path.join(daten, 'Rückweg/.bilder', bild))).equals(PNG) && (await ruf(null, 'GET', w('Rückweg', '/typen'))).d.some((t) => t.id === 'eigen-gott'), 'Bild und eigene Kartentypen kommen mit');
  // Zweiter Export nach dem Import: nichts wandert
  const nochmal = await auspacken((await ruf(null, 'GET', w('Rückweg', '/obsidian/alles'))).puffer);
  ok(nochmal.get('Rückweg/Personen/Ilse.md')?.toString() === vault.get('Quelle/Personen/Ilse.md').toString(), 'Export, Import, Export: dieselbe Notiz');

  // Spieler-Fassung
  const sp = await auspacken((await ruf(null, 'GET', w(Q, '/obsidian'))).puffer);
  const spText = [...sp].map(([n, t]) => n + '\n' + t).join('\n');
  ok(!/geheimnis-|Zwilling|Doppelg|Geheim\b/.test(spText) && !spText.includes('Zettel') === !!zeit.verborgen, 'Export für Spieler ohne Verborgenes', spText.match(/.*(geheimnis-|Zwilling|Doppelg|Geheim\b).*/)?.[0]);
  ok(/Trifft jemanden/.test(spText) && [...sp.keys()].some((k) => k.endsWith('Hafen Alt.md')), 'Sichtbares bleibt, Links auf Verborgenes werden Text');

  // ---------- 4. In eine vorhandene Welt ----------
  const klein = zip([['Personen/Ilse.md', '---\nAlter: 40\n---\nNeu aus Obsidian ![[neu.png]] [[Fehlt]]'], ['Personen/Otto.md', 'Neu'], ['neu.png', PNG], ['.obsidian/app.json', '{}'], ['Tafel.excalidraw.md', 'x']]);
  r = await hinein(null, klein, Q, { verborgen: true });
  let jetzt = await loadWorld(Q);
  ok(r.vorschau.neu === 1 && r.vorschau.vorhanden.anzahl === 1 && r.vorschau.uebersprungen.liste.length === 2 && r.vorschau.toteLinks.liste[0]?.ziel === 'Fehlt', 'Vorschau nennt Konflikte, Übersprungenes und tote Links', r.vorschau);
  ok(r.ergebnis.neu === 1 && r.ergebnis.behalten === 1 && /Wohnt in/.test(karte(jetzt.cards, 'Ilse').text) && karte(jetzt.cards, 'Otto').meta.verborgen === true, 'Behalten: Vorhandenes bleibt, Neues ist verborgen', r.ergebnis);
  r = await hinein(null, klein, Q, { ersetzen: true });
  jetzt = await loadWorld(Q);
  const ilse = karte(jetzt.cards, 'Ilse');
  ok(r.ergebnis.ersetzt === 2 && /Neu aus Obsidian/.test(ilse.text) && ilse.meta.typ === 'charakter' && karte(jetzt.cards, 'Otto').meta.verborgen === true, 'Ersetzen: neuer Text, Angaben ohne Entsprechung bleiben', r.ergebnis);
  const fassungen = (await ruf(null, 'GET', w(Q, `/versionen?art=karte&id=${encodeURIComponent(ilse.id)}`))).d;
  ok(JSON.stringify(fassungen).length > 10 && Array.isArray(fassungen) && fassungen.length >= 1, 'Der alte Stand liegt unter den früheren Fassungen', fassungen);
  ok((await namenIn(Q, '.bilder')).length === 1 && r.ergebnis.medien === 0, 'Gleiches Bild wird wiederverwendet statt verdoppelt', await namenIn(Q, '.bilder'));

  // ---------- 5. Bösartige und kaputte Archive ----------
  const gut = ['Gut.md', 'gut'];
  const fremd = await abdruck(daten);
  r = await neu(null, zip([gut, ['../boese.md', 'x'], ['/etc/x.md', 'x'], ['C:/x.md', 'x'], ['a/../../x.md', 'x'], ['..\\y.md', 'x'], ['Link.md', '/etc/passwd', { art: 10 }], ['Gut.md', 'zweimal'], ['P.md', 'x', { methode: 99, gepackt: Buffer.from('x') }], ['T/'.repeat(30) + 'x.md', 'x'], ['a\0b.md', 'x']]), 'Boese');
  ok(r.ergebnis?.neu === 1 && r.ergebnis.uebersprungen.anzahl === 10 && !(await da('boese.md')) && !(await da('../boese.md')), 'Pfade nach außen, Verknüpfungen, Doppelte, unbekannte Packart: übersprungen', r.ergebnis ?? r.hoch);
  r = await neu(null, zip([['CON.md', 'eins'], ['aux/nul.md', 'zwei'], ['Orte/a.md', '1'], ['orte/A.md', '2'], ['Punkt./x.md', '3']]), 'Windows');
  const win = await fs.readdir(path.join(daten, 'Windows'), { recursive: true });
  ok(r.ergebnis?.neu === 5 && (await loadWorld('Windows')).cards.length === 5 && !win.some((p) => p.split(path.sep).some((t) => /^(con|aux|nul)(\.|$)/i.test(t) || /[. ]$/.test(t))), 'Reservierte Windows-Namen und Groß/Klein: alles da, nichts überschrieben', win);
  const heil = zip([gut, ['b.md', 'x'.repeat(5000)]]);
  const kaputte = {
    'kein ZIP': Buffer.from('hallo'.repeat(20)),
    abgeschnitten: heil.subarray(0, heil.length - 30),
    'falsche Prüfsumme': zip([['a.md', 'x', { crc: 1 }]]),
    'Bombe (mehr als angegeben)': zip([['a.md', 'x'.repeat(5 * MB), { groesse: 10 }]]),
    überlappend: zip([['a.md', 'x'], ['b.md', 'x', { ab: 0 }]]),
    Passwort: zip([['a.md', 'x', { flags: 1 }]]),
    'ohne Notizen': zip([['a.png', PNG]]),
    'kaputte Packung': zip([['a.md', 'x', { gepackt: Buffer.from([7, 7, 7, 7]) }]]),
  };
  for (const [n, z] of Object.entries(kaputte)) {
    const x = await neu(null, z, 'Kaputt');
    const vorschauOk = x.hoch.status === 400 || (x.fehler && x.vorschau?.fehler);
    ok(vorschauOk && !(await da('Kaputt')), `Archiv „${n}“ abgelehnt, keine Welt`, x.hoch.text + (x.x?.text ?? ''));
  }
  r = await hoch(null, zip(Array.from({ length: 20_010 }, (_, i) => [`n${i}.md`, '', { methode: 0 }])));
  ok(r.status === 413, 'Zu viele Dateien → 413', r.text);
  r = await neu(null, zip([...Array.from({ length: 30 }, (_, i) => [`n${i}.md`, 'x'.repeat(1.9 * MB)])]), 'Kaputt');
  ok(r.vorschau?.fehler && r.fehler && !(await da('Kaputt')), 'Notizen zusammen über 50 MB → abgelehnt', r.vorschau);
  r = await neu(null, zip([gut, ['Riese.md', 'x'.repeat(3 * MB)]]), 'Riese');
  ok(r.ergebnis?.neu === 1 && /zu groß/.test(r.ergebnis.uebersprungen.liste[0].grund), 'Einzelne Riesennotiz wird übersprungen', r.ergebnis);
  for (const n of ['Boese', 'Windows', 'Riese']) await fs.rm(path.join(daten, n), { recursive: true });
  ok((await abdruck(daten)) === fremd, 'Sonst hat sich im Datenordner nichts verändert');
  const t0 = performance.now();
  r = await neu(null, zip([['a.md', '[['.repeat(400_000)], ['b.md', '![x]('.repeat(200_000)], ['c.md', '%%'.repeat(400_001)], ['d.md', '> [!'.repeat(200_000)], ['e.md', '`'.repeat(900_000)]]), 'Zaeh');
  ok(r.ergebnis?.neu === 5 && performance.now() - t0 < 15_000, 'Zähe Texte bremsen den Server nicht aus', `${Math.round(performance.now() - t0)} ms`);
  r = await neu(null, zip([['x.md', '<script>alert(1)</script><img src=x onerror=alert(1)> ![[b.svg]]'], ['b.svg', '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script></svg>']]), 'Html');
  const svg = (await namenIn('Html', '.bilder'))[0];
  const antwort = svg && (await ruf(null, 'GET', w('Html', `/bilder/${svg}`)));
  ok(!svg || /sandbox|script-src 'none'|default-src 'none'/.test(antwort.kopf['content-security-policy'] ?? ''), 'SVG aus dem Vault darf keine Skripte ausführen', antwort?.kopf['content-security-policy']);

  // ---------- 6. Abbruch ----------
  const gross = zip([...Array.from({ length: 1500 }, (_, i) => [`Ordner ${i % 20}/Notiz ${i}.md`, `---\nNr: ${i}\n---\nText [[Notiz ${i + 1}]] ![[b${i % 5}.png]]`]), ...[0, 1, 2, 3, 4].map((i) => [`b${i}.png`, Buffer.concat([PNG, Buffer.from([i])])])]);
  let abgebrochen = 0;
  const beiKarten = (stueck, req) => {
    if (!/"karten"/.test(stueck) || /"ergebnis"/.test(stueck) || req.destroyed) return;
    abgebrochen++;
    req.destroy();
  };
  const ruhe = async (id) => {
    for (let i = 0; i < 200 && (await ruf(null, 'GET', `/import/obsidian/${id}`)).status === 409; i++) await new Promise((x) => setTimeout(x, 50));
  };
  let h = (await hoch(null, gross)).d;
  await ruf(null, 'POST', `/import/obsidian/${h.id}`, { name: 'Halb' }, { beiDaten: beiKarten });
  await ruhe(h.id);
  ok(!(await da('Halb')) && !(await da('.import', h.id, 'welt')), 'Abbruch beim Anlegen: keine halbe Welt');
  const stand = await abdruck(path.join(daten, Q));
  await ruf(null, 'POST', w(Q, '/obsidian'), { id: h.id, ersetzen: true }, { beiDaten: beiKarten });
  await ruhe(h.id);
  const standDanach = await abdruck(path.join(daten, Q));
  ok(standDanach === stand, 'Abbruch in vorhandener Welt: alles wie vorher', standDanach.split('\n').filter((z) => !stand.includes(z)).slice(0, 5).join('\n'));
  const mitErsatz = zip([['Personen/Ilse.md', 'überschrieben'], ...Array.from({ length: 800 }, (_, i) => [`Z/N ${i}.md`, 'x'])]);
  h = (await hoch(null, mitErsatz)).d;
  await ruf(null, 'POST', w(Q, '/obsidian'), { id: h.id, ersetzen: true }, { beiDaten: beiKarten });
  await ruhe(h.id);
  ok(karte((await loadWorld(Q)).cards, 'Ilse').text === ilse.text && !(await da(Q, 'Z')), 'Abbruch nach dem Ersetzen: alter Text ist zurück');
  ok(abgebrochen === 3, 'Alle drei Abbrüche trafen einen laufenden Import', `${abgebrochen}`);
  ok((await ruf(null, 'DELETE', `/import/obsidian/${h.id}`)).status === 200 && (await namenIn('.import')).length === 0, 'Verwerfen leert die Zwischenablage');
  const t1 = performance.now();
  r = await neu(null, gross, 'Gross');
  ok(r.ergebnis?.neu === 1500 && r.meldungen > 2 && r.ergebnis.toteLinks.anzahl === 1, `1.500 Notizen mit Fortschritt (${((performance.now() - t1) / 1000).toFixed(1)} s)`, r.ergebnis);
  r = await ruf(null, 'POST', '/import/obsidian', undefined, { kopf: { 'Transfer-Encoding': 'chunked' }, senden: (q) => q.end('x') });
  ok([411, 0].includes(r.status), 'Upload ohne Größenangabe → 411', r.text);
  await ruf(null, 'POST', '/import/obsidian', undefined, { kopf: { 'Content-Length': 5000 }, senden: (q) => (q.write('x'.repeat(100)), setTimeout(() => q.destroy(), 50)) });
  await new Promise((x) => setTimeout(x, 300));
  ok((await namenIn('.import')).length === 0, 'Abgebrochener Upload hinterlässt nichts');

  // ---------- 7. Mit Konten ----------
  const adminPw = pw();
  await erstesKontoSpeichern(await erstesKonto({ name: 'chef', passwort: adminPw }));
  await zugangLaden('127.0.0.1');
  await bestand(true);
  const admin = (await ruf(null, 'POST', '/zugang', { name: 'chef', passwort: adminPw })).cookie;
  const zustimmung = await rechtstexteAusfuellen(ruf, admin);
  const konto = async (name) => {
    const { schluessel } = (await ruf(admin, 'POST', '/verwaltung', { aktion: 'einladen' })).d.einladung;
    const x = await ruf(null, 'POST', '/konto/registrieren', { name, anzeige: name, passwort: pw(), zustimmung, einladung: schluessel });
    return { id: x.d.konto.id, cookie: x.cookie };
  };
  const [anna, ben, carla] = [await konto('anna'), await konto('ben'), await konto('carla')];
  const einfach = zip([gut, ['Bild.md', '![[b.png]]'], ['b.png', PNG]]);
  r = await neu(anna.cookie, einfach, 'Annas Welt');
  const A = r.ergebnis?.welt?.id;
  ok(A && A !== 'Annas Welt' && r.ergebnis.welt.name === 'Annas Welt', 'Besitzer: neue Welt mit eigener Kennung', r.x?.text);
  const annaWelt = (await ruf(anna.cookie, 'GET', w(A))).d;
  ok(annaWelt.recht === 'besitzer' && karte(annaWelt.cards, 'Bild').text.length > 5 && (await kontoVerbrauch(anna.id)).belegt > 0, 'Welt gehört der Person und zählt auf ihren Speicher');
  const einladung = (await ruf(anna.cookie, 'POST', w(A, '/leitung'), { aktion: 'einladen' })).d.schluessel;
  await ruf(ben.cookie, 'POST', '/konto/mitleitung', { welt: A, schluessel: einladung, annehmen: true });
  const spieler = (await ruf(anna.cookie, 'PUT', w(A, '/spieler'), { spieler: { name: 'Sina' } })).d;
  const sina = (await ruf(null, 'POST', '/zugang', { welt: A, schluessel: (spieler.spieler ?? spieler).schluessel })).cookie;
  ok((await hinein(ben.cookie, zip([['Von Ben.md', 'x']]), A)).ergebnis?.neu === 1, 'Mitspielleitung übernimmt in die Welt');
  const codes = async (c) => [(await hoch(c, einfach)).status, (await ruf(c, 'GET', w(A, '/obsidian'))).status, (await ruf(c, 'GET', w(A, '/obsidian/alles'))).status];
  const soll = { anna: '201,200,200', ben: '201,200,403', carla: '201,404,404', sina: '403,403,403', niemand: '401,401,401' };
  for (const [n, c] of Object.entries({ anna: anna.cookie, ben: ben.cookie, carla: carla.cookie, sina, niemand: null })) {
    const x = (await codes(c)).join();
    ok(x === soll[n], `Rechte: ${n} (hochladen, Spieler-Export, voller Export)`, x);
  }
  h = (await hoch(anna.cookie, einfach)).d;
  ok((await ruf(carla.cookie, 'GET', `/import/obsidian/${h.id}`)).status === 404 && (await ruf(ben.cookie, 'POST', w(A, '/obsidian'), { id: h.id })).status === 404 && (await ruf(carla.cookie, 'DELETE', `/import/obsidian/${h.id}`)).status === 404, 'Fremde Uploads sind für andere nicht da');
  await ruf(admin, 'POST', '/verwaltung', { aktion: 'grenzen', id: carla.id, grenzen: { speicher: 100 * KB, welten: 1, datei: 100 * KB, dokument: 50 * KB } });
  ok((await hoch(carla.cookie, zip([gut, ['z.png', crypto.randomBytes(200 * KB)]]))).status === 413, 'ZIP über der Speichergrenze → 413');
  r = await neu(carla.cookie, zip(Array.from({ length: 200 }, (_, i) => [`n${i}.md`, 'a'.repeat(3000)])), 'Zu voll');
  const reste = async () => (await fs.readdir(daten)).filter((n) => /zu-voll|zweite|erste/i.test(n));
  ok(r.vorschau?.platzFehler && r.fehler && !(await reste()).length, 'Entpackt zu groß fürs Konto: Vorschau warnt, Import lehnt ab, kein Rest', r);
  ok((await neu(carla.cookie, zip([gut]), 'Erste')).ergebnis && (await neu(carla.cookie, zip([gut]), 'Zweite')).status >= 400 && (await reste()).length === 1, 'Zahl der Welten gilt auch für den Import');
  ok((await ruf(anna.cookie, 'POST', `/import/obsidian/${h.id}`, { name: 'annas welt' })).status === 409, 'Name im eigenen Konto vergeben → 409');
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
