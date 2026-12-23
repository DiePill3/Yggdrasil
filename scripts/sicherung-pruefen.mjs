// Prüffälle der automatischen Sicherung (P26): erst die Module direkt (gestellte Uhr, volles und fehlendes Ziel, Abbruch), dann
// ein echter Server auf Port 5194 mit Benutzerkonten. Nur temporäre Ordner. Aufruf: `npm run pruefen:sicherung`.
import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { rechtstexteAusfuellen } from './rechtstexte-test.mjs';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.env.PRUEF_PORT) || 5194;
const wurzel = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const scratch = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'yggdrasil-sicherung-')));
const daten = path.join(scratch, 'daten');
const ziel1 = path.join(scratch, 'ziel1');
const ziel2 = path.join(scratch, 'ziel2');
await fs.mkdir(daten);
await fs.mkdir(ziel1);
process.env.YGGDRASIL_DATA = daten; // vor dem ersten Import aus server/
process.env.YGGDRASIL_SICHERUNG = ziel1;
delete process.env.YGGDRASIL_SICHERUNG2;

let fehler = 0;
const ok = (b, text, mehr = '') => {
  if (!b) fehler++;
  console.log((b ? 'OK   ' : 'FEHL ') + text + (b || !mehr ? '' : `\n       ${mehr}`));
};
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const da = (p) => fs.access(p).then(() => true, () => false);
const wirft = async (fn) => fn().then(() => null, (err) => err.message);
const leise = async (fn) => {
  const alt = [console.log, console.error];
  console.log = console.error = () => {};
  try {
    return await fn();
  } finally {
    [console.log, console.error] = alt;
  }
};

/** Alle Dateien und Ordner unter `dir` → Map Pfad → Prüfsumme bzw. „ordner“ */
async function abbild(dir, ausser = () => false) {
  const aus = new Map();
  const lauf = async (rel) => {
    for (const e of await fs.readdir(path.join(dir, rel), { withFileTypes: true })) {
      const p = rel ? `${rel}/${e.name}` : e.name;
      if (ausser(p)) continue;
      if (e.isDirectory()) {
        aus.set(p, 'ordner');
        await lauf(p);
      } else aus.set(p, crypto.createHash('sha256').update(await fs.readFile(path.join(dir, p))).digest('hex'));
    }
  };
  await lauf('');
  return aus;
}
const unterschied = (a, b) => [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k));
const schreiben = async (p, inhalt) => {
  await fs.mkdir(path.dirname(path.join(daten, p)), { recursive: true });
  await fs.writeFile(path.join(daten, p), inhalt);
};
const neueKind = (umgebung, ...args) =>
  new Promise((r) => execFile(process.execPath, args, { cwd: wurzel, env: { ...process.env, ...umgebung } }, (err, aus, feh) => r({ code: err ? (err.code ?? 1) : 0, aus: aus + feh })));
const befehl = (...args) => neueKind({}, 'server/sicherung-befehl.mjs', ...args);

let server;
try {
  const { Speicher, bleibende, haken, listeLesen, listeSchreiben, pfadPruefen, UNTERORDNER } = await import('../server/sicherungsspeicher.mjs');
  const S = await import('../server/sicherung.mjs');
  const { mitSchreibschutz } = await import('../server/schreibsperre.mjs');
  const { austauschAufraeumen } = await import('../server/besitz.mjs');
  const { AUSNAHMEN } = await import('../server/sicherungslauf.mjs');
  const sp = new Speicher(ziel1);
  const sichern = (mehr = {}) => leise(() => S.sichern({ anlass: 'hand', ...mehr }));
  const objekte = async (s = sp) => [...(await abbild(s.inhaltOrdner)).keys()].filter((k) => k.includes('/') || k.startsWith('.neu'));

  // ---------- 1. Sichern und alles zurückholen ----------
  const bild = crypto.randomBytes(3 * 1024 * 1024);
  await schreiben('Mittelerde/orte/turm.md', '---\ntitel: Turm\n---\n\nAlt\n');
  await schreiben('Mittelerde/orte/straße ä & #1.md', 'Umlaute');
  await fs.mkdir(path.join(daten, 'Mittelerde/leerer ordner'), { recursive: true });
  await schreiben('Mittelerde/.bilder/1-gross.png', bild);
  await schreiben('Mittelerde/.bilder/2-kopie.png', bild);
  await schreiben('Mittelerde/.audio/lied.mp3', crypto.randomBytes(300_000));
  await schreiben('Mittelerde/.versionen/karte/orte/turm/1.json', '{"v":1}');
  await schreiben('Mittelerde/.papierkorb/weg.md', 'gelöscht');
  await schreiben('Mittelerde/.spieler.json', JSON.stringify([{ id: 'sp1', name: 'Frodo', schluessel: 'geheimer-alter-schluessel' }]));
  await schreiben('Mittelerde/.neue-funktion.xyz', 'kennt die Sicherung nicht');
  await schreiben('Leere Welt/.tisch.json', '{}');
  await schreiben('.zugang.json', '{"geheim":"x"}');
  await schreiben('.sicherung/konten-2026/.zugang.json', 'Kopie aus P23');
  await schreiben('.unbekannt/tief/datei', 'neu im Datenordner');
  await schreiben('Mittelerde/.turm.md.1-1.ygg-tmp', 'halb');
  await schreiben('.export/Mittelerde/index.html', 'Export');
  await schreiben('Mittelerde/leer.md', '');
  const ausser = (p) => AUSNAHMEN.some((a) => a.passt(p)) || p === '.sicherungsstand.json';
  let r = await sichern();
  const erster = r.ergebnisse[0].stand;
  ok(erster.welten.length === 2 && erster.geprueft && !erster.luecken, 'Erste Sicherung: beide Welten, geprüft, ohne Lücken');
  ok((await objekte()).length === new Set([...(await abbild(daten, (p) => ausser(p) && p !== '.sicherungsstand.json')).values()].filter((x) => x !== 'ordner')).size, 'Gleiche Inhalte liegen nur einmal in der Ablage');
  const vor1 = await abbild(daten, ausser);
  let b = await befehl('alles', 'letzte', `--nach=${path.join(scratch, 'zurueck1')}`);
  let diff = unterschied(vor1, await abbild(path.join(scratch, 'zurueck1'), (p) => p === '.sicherungsstand.json'));
  ok(b.code === 0 && !diff.length, 'Vollständiges Zurückholen: jede Datei gleich, auch Unbekanntes, Verstecktes, leere Ordner und Dateien', diff.join(', ') + b.aus);
  ok(!(await da(path.join(scratch, 'zurueck1/.export'))) && !(await abbild(path.join(scratch, 'zurueck1'))).has('Mittelerde/.turm.md.1-1.ygg-tmp'), 'Ausnahmen (Zwischendateien, Exporte) fehlen wie vorgesehen');
  b = await befehl('alles', 'letzte');
  ok(b.code === 1 && /nicht leer/.test(b.aus) && !unterschied(vor1, await abbild(daten, ausser)).length, 'Zurückholen in einen Ordner mit Inhalt wird abgelehnt');
  if (process.platform !== 'win32') {
    const modi = [];
    for (const p of (await abbild(ziel1)).keys()) modi.push((await fs.stat(path.join(ziel1, p))).mode & 0o077);
    ok(modi.every((m) => m === 0), 'Sicherung ist nur für den eigenen Benutzer lesbar');
  }
  // Anleitung in LIESMICH.txt wörtlich ausführen
  const sh = process.platform === 'win32' ? 'C:/Program Files/Git/bin/sh.exe' : '/bin/sh';
  if (await da(sh)) {
    const text = await fs.readFile(path.join(sp.wurzel, 'LIESMICH.txt'), 'utf8');
    const skript = /( {2}STAND=[\s\S]*?dateien\.tsv")\n/.exec(text)[1].replace(/STAND=\S+; ZIEL=\S+/, `STAND=${erster.id}; ZIEL=../../hand`);
    const e = await new Promise((f) => execFile(sh, ['-c', skript], { cwd: sp.wurzel }, (err, aus, feh) => f(err ? `${err.message} ${feh}` : '')));
    diff = unterschied(vor1, await abbild(path.join(scratch, 'hand'), (p) => p === '.sicherungsstand.json'));
    ok(!e && !diff.length, 'Zurückholen von Hand nach LIESMICH.txt: jede Datei gleich', e || diff.join(', '));
  }

  // ---------- 2. Unverändertes nicht neu ablegen, Änderungen bemerken ----------
  await warte(2100); // Dateien aus dem Takt des letzten Laufs werden sicherheitshalber noch einmal gelesen
  await sichern();
  let gelesen = [];
  haken.vorObjekt = (p) => void gelesen.push(path.basename(p));
  r = await sichern();
  ok(gelesen.join() === '.sicherungsstand.json' && r.ergebnisse[0].stand.neu < 5000, 'Unveränderte Dateien werden nicht noch einmal gelesen oder abgelegt', gelesen.join());
  const datei = path.join(daten, 'Mittelerde/orte/turm.md');
  const st = await fs.stat(datei);
  await fs.writeFile(datei, '---\ntitel: Turm\n---\n\nNeu\n');
  await fs.utimes(datei, st.atime, st.mtime);
  gelesen = [];
  await sichern();
  ok(gelesen.includes('turm.md'), 'Geändert bei gleicher Größe und zurückgestellter Zeit: wird bemerkt');
  haken.vorObjekt = null;
  b = await befehl('alles', erster.id, `--nach=${path.join(scratch, 'zurueck2')}`);
  ok(!unterschied(vor1, await abbild(path.join(scratch, 'zurueck2'), (p) => p === '.sicherungsstand.json')).length, 'Der ältere Stand bleibt unverändert zurückholbar', b.aus);

  // ---------- 3. Stimmiger Stand bei laufendem Speichern ----------
  let weiter = true;
  let zahl = 0;
  const schreiber = (async () => {
    while (weiter) {
      zahl++;
      await mitSchreibschutz('Mittelerde', async () => {
        for (const n of ['a', 'b', 'c']) {
          await fs.writeFile(path.join(daten, `Mittelerde/.paar-${n}.tmp`), String(zahl));
          await fs.rename(path.join(daten, `Mittelerde/.paar-${n}.tmp`), path.join(daten, `Mittelerde/paar-${n}.md`)).catch(() => {});
          await warte(4);
        }
      });
      await warte(6);
    }
  })();
  const paare = [];
  let laengste = 0;
  for (let i = 0; i < 4; i++) {
    const s = (await sichern()).ergebnisse[0].stand;
    const l = await sp.liste(s);
    const hashes = ['a', 'b', 'c'].map((n) => l.find((e) => e.pfad === `Mittelerde/paar-${n}.md`)?.hash);
    paare.push(new Set(hashes).size === 1 && !s.unruhig);
    laengste = Math.max(laengste, zahl);
  }
  weiter = false;
  await schreiber;
  ok(paare.every(Boolean) && laengste > 20, 'Drei zusammengehörige Dateien, die dauernd neu geschrieben werden, passen in jedem Stand zusammen', paare.join());

  // ---------- 4. Beschädigte Sicherung ----------
  const stand4 = (await sichern()).ergebnisse[0].stand;
  const grosses = (await sp.liste(stand4)).find((e) => e.pfad === 'Mittelerde/.bilder/1-gross.png');
  const kaputtMachen = async (hash) => {
    const p = sp.objektPfad(hash);
    const inhalt = await fs.readFile(p);
    inhalt[inhalt.length >> 1] ^= 1; // ein einzelnes Bit
    await fs.writeFile(p, inhalt);
  };
  await kaputtMachen(grosses.hash);
  const vorKaputt = await abbild(daten, ausser);
  b = await befehl('welt', stand4.id, 'Mittelerde');
  ok(b.code === 1 && /beschädigt/.test(b.aus) && !unterschied(vorKaputt, await abbild(daten, ausser)).length, 'Ein gekipptes Bit: Zurückholen abgelehnt, im Datenordner ändert sich nichts', b.aus);
  b = await befehl('alles', stand4.id, `--nach=${path.join(scratch, 'trotz')}`);
  ok(b.code === 1 && !(await da(path.join(scratch, 'trotz'))), 'Auch das vollständige Zurückholen schreibt dann nichts');
  b = await befehl('alles', stand4.id, `--nach=${path.join(scratch, 'trotz')}`, '--trotzdem');
  ok(unterschied(vorKaputt, await abbild(path.join(scratch, 'trotz'), (p) => p === '.sicherungsstand.json')).sort().join() === 'Mittelerde/.bilder/1-gross.png,Mittelerde/.bilder/2-kopie.png', 'Mit --trotzdem fehlt nur das Beschädigte');
  ok((await leise(() => S.zielPruefen(S.zielListe()[0]))) > 0 && (await sp.staende())[0].schaden, 'Nachprüfen findet den Schaden und merkt ihn sich am Stand');
  S.zieleSetzen({ YGGDRASIL_SICHERUNG: ziel1 });
  ok((await S.warnungen()).some((w) => /beschädigt/.test(w)), 'Schaden erscheint als Warnung');
  r = await sichern();
  ok(r.ergebnisse[0].stand.geheilt === 1 && (await sp.objektStimmt(grosses.hash, grosses.groesse)), 'Die nächste Sicherung findet und repariert den beschädigten Inhalt');
  ok((await leise(() => S.zielPruefen(S.zielListe()[0]))) === 0, 'Danach sind auch die älteren Stände wieder in Ordnung');
  const listenPfad = path.join(sp.staendeOrdner, stand4.id, 'dateien.tsv');
  const listenText = await fs.readFile(listenPfad, 'utf8');
  await fs.writeFile(listenPfad, listenText.replace('Mittelerde/orte/turm.md', 'Mittelerde/orte/turn.md'));
  ok(/beschädigt/.test(await wirft(() => sp.liste(stand4))), 'Veränderte Dateiliste wird erkannt');
  const vorGc = (await objekte()).length;
  ok(/Dateiliste/.test(await wirft(() => sp.mitSperre(() => sp.aufraeumen({ tage: 7, wochen: 4, monate: 6 })))) && (await objekte()).length === vorGc, 'Mit unlesbarer Liste löscht das Aufräumen keinen Inhalt');
  await fs.writeFile(listenPfad, listenText);

  // ---------- 5. Böse Pfade ----------
  const boese = ['../x', 'a/../../x', '/etc/passwd', 'a//b', './a', 'a/.', 'C:\\x', 'a\\b', 'a\0b', '', '..'];
  ok(boese.every((p) => { try { pfadPruefen(p); return false; } catch { return true; } }), 'Pfade nach oben, absolute und leere Teile werden abgelehnt');
  ok(['C:/x', 'a/nul', 'a/b.', 'a:strom'].every((p) => { try { pfadPruefen(p, true); return false; } catch { return true; } }), 'Unter Windows auch Laufwerke, Gerätenamen und Datenströme');
  const gut = [{ hash: 'a'.repeat(64), groesse: 3, zeit: 5, merkmal: '1/2/3', pfad: 'W/mit\ttab\nzeile.md' }, { hash: null, pfad: 'W' }];
  ok(process.platform === 'win32' || listeLesen(listeSchreiben(gut))[0].pfad === gut[0].pfad, 'Sonderzeichen in Namen überstehen die Dateiliste');
  const h0 = grosses.hash;
  for (const pfad of ['Mittelerde/../../ausbruch.md', '../ausbruch.md']) {
    const text = listeSchreiben([{ hash: h0, groesse: grosses.groesse, zeit: 1, merkmal: '-', pfad }]);
    const id = `2020-01-01T00-00-00Z-${crypto.randomBytes(3).toString('hex')}`;
    await fs.mkdir(path.join(sp.staendeOrdner, id));
    await fs.writeFile(path.join(sp.staendeOrdner, id, 'dateien.tsv'), text);
    await fs.writeFile(path.join(sp.staendeOrdner, id, 'stand.json'), JSON.stringify({ art: 'yggdrasil-sicherung', id, zeit: 1, umfang: 'alles', dateien: 1, groesse: 1, liste: crypto.createHash('sha256').update(text).digest('hex'), welten: [{ id: 'Mittelerde', name: 'Mittelerde' }] }));
    b = await befehl('welt', id, 'Mittelerde');
    const b2 = await befehl('alles', id, `--nach=${path.join(scratch, 'boese')}`);
    ok(b.code === 1 && b2.code === 1 && !(await da(path.join(scratch, 'ausbruch.md'))) && !(await da(path.join(daten, 'ausbruch.md'))), `Gefälschter Stand mit „${pfad}“ schreibt nichts`, b.aus + b2.aus);
    await fs.rm(path.join(sp.staendeOrdner, id), { recursive: true });
  }

  // ---------- 6. Abbruch, volles Ziel ----------
  const staendeVorher = (await sp.staende()).length;
  await schreiben('Mittelerde/.bilder/3-neu.png', crypto.randomBytes(500_000));
  await schreiben('Mittelerde/.bilder/4-neu.png', crypto.randomBytes(500_000));
  const kind = spawn(process.execPath, ['--input-type=module', '-e', `
    const { haken } = await import('./server/sicherungsspeicher.mjs');
    const { sichern } = await import('./server/sicherung.mjs');
    let n = 0;
    haken.vorObjekt = (p) => /neu.png/.test(p) && ++n === 2 ? (console.log('MITTENDRIN'), new Promise((r) => setTimeout(r, 60000))) : null;
    await sichern({ anlass: 'hand' });`], { cwd: wurzel, env: process.env });
  await new Promise((f) => kind.stdout.on('data', (d) => String(d).includes('MITTENDRIN') && f()));
  ok(/läuft gerade schon/.test(await wirft(() => sichern())), 'Zweiter Lauf in einem anderen Programm wartet nicht, sondern wird abgelehnt');
  const tot = new Promise((f) => kind.on('exit', f));
  kind.kill('SIGKILL');
  await tot;
  ok((await sp.staende()).length === staendeVorher && (await da(path.join(sp.wurzel, 'sperre.json'))), 'Harter Abbruch mittendrin: kein halber Stand sichtbar');
  await fs.writeFile(path.join(sp.inhaltOrdner, '.neu-99-1'), 'Rest');
  await fs.mkdir(path.join(sp.staendeOrdner, '.neu-2026-01-01T00-00-00Z-abcdef'));
  r = await sichern();
  ok((await sp.staende()).length === staendeVorher + 1 && !(await da(path.join(sp.inhaltOrdner, '.neu-99-1'))) && !(await da(path.join(sp.staendeOrdner, '.neu-2026-01-01T00-00-00Z-abcdef'))), 'Der nächste Lauf übernimmt die verwaiste Sperre und räumt Reste weg');
  ok((await leise(() => S.zielPruefen(S.zielListe()[0]))) === 0, 'Danach sind alle Stände in Ordnung');

  const vorVoll = await objekte();
  await schreiben('Mittelerde/.bilder/5-voll.png', crypto.randomBytes(400_000));
  await schreiben('Mittelerde/.bilder/6-voll.png', crypto.randomBytes(400_000));
  haken.vorObjekt = (p) => { if (/6-voll/.test(p)) throw Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC', syscall: 'write' }); };
  let text = await wirft(() => sichern());
  ok(/Kein Platz mehr/.test(text) && !unterschied(new Map(vorVoll.map((x) => [x, 1])), new Map((await objekte()).map((x) => [x, 1]))).length, 'Ziel läuft mittendrin voll: verständlicher Fehler, Angefangenes ist wieder weg', text);
  haken.vorObjekt = null;
  haken.frei = () => 100_000;
  text = await wirft(() => sichern());
  ok(/Kein Platz auf dem Sicherungsziel: \d MB nötig/.test(text) && (await sp.staende()).length === staendeVorher + 1, 'Zu wenig Platz: abgelehnt, bevor etwas geschrieben wird, alte Stände bleiben', text);
  S.zieleSetzen({ YGGDRASIL_SICHERUNG: ziel1 });
  const w = await S.warnungen();
  ok(w.some((x) => /fehlgeschlagen/.test(x)) && w.some((x) => /knapp/.test(x)), 'Warnungen: Fehlschlag und knapper Platz', w.join(' | '));
  haken.frei = null;
  await sichern();
  ok(!(await S.warnungen()).length, 'Nach einer gelungenen Sicherung sind die Warnungen weg', (await S.warnungen()).join(' | '));
  const ab = new AbortController();
  haken.vorObjekt = () => ab.abort();
  await schreiben('Mittelerde/abbruch.md', 'x');
  const n6 = (await sp.staende()).length;
  await wirft(() => sichern({ signal: ab.signal }));
  haken.vorObjekt = null;
  ok((await sp.staende()).length === n6 && !(await da(path.join(sp.wurzel, 'sperre.json'))), 'Beenden während der Sicherung: kein Stand, Sperre frei');

  // ---------- 7. Zweites Ziel fehlt, ist leer oder fremd ----------
  S.zieleSetzen({ YGGDRASIL_SICHERUNG: ziel1, YGGDRASIL_SICHERUNG2: ziel2 });
  const z2 = S.zielListe()[1];
  r = await sichern();
  ok(r.ergebnisse.length === 1 && /gibt es nicht/.test(r.hinweis) && !(await da(ziel2)), 'Zweites Ziel fehlt: Hauptziel gesichert, Ordner nicht heimlich angelegt', r.hinweis);
  await fs.mkdir(ziel2);
  r = await sichern();
  ok(/demselben Laufwerk/.test(r.hinweis) && !(await fs.readdir(ziel2)).length, 'Leerer Ordner auf der Platte der Welten: nichts geschrieben', r.hinweis);
  await S.zielFreigeben(z2);
  r = await sichern();
  const beide = r.ergebnisse.map((x) => x.stand.id);
  ok(beide.length === 2 && beide[0] === beide[1] && !r.hinweis, 'Nach der Bestätigung landen beide Kopien unter demselben Namen', r.hinweis);
  await fs.rename(ziel2, ziel2 + '-ausgehaengt');
  await fs.mkdir(ziel2);
  r = await sichern();
  ok(/nicht eingehängt/.test(r.hinweis) && !(await fs.readdir(ziel2)).length, 'Laufwerk ausgehängt, leerer Ordner bleibt: erkannt, nichts geschrieben', r.hinweis);
  S.zieleSetzen({ YGGDRASIL_SICHERUNG: ziel1, YGGDRASIL_SICHERUNG2: ziel2 });
  ok((await S.warnungen()).some((x) => /Zweites Ziel.*nicht eingehängt/.test(x)), 'und als Warnung gezeigt');
  await fs.rmdir(ziel2);
  await fs.rename(ziel2 + '-ausgehaengt', ziel2);
  // Hauptziel beschädigt: Wiederherstellen nimmt das zweite
  r = await sichern();
  const s7 = r.ergebnisse[0].stand;
  const h7 = (await sp.liste(s7)).find((e) => e.pfad === 'Mittelerde/.audio/lied.mp3');
  await fs.rm(sp.objektPfad(h7.hash));
  S.zieleSetzen({ YGGDRASIL_SICHERUNG: ziel1, YGGDRASIL_SICHERUNG2: ziel2 });
  const auftrag = await leise(async () => (await S.weltZurueckholen({ stand: s7.id, welt: 'Mittelerde', weise: 'neu' }), S.auftragAbwarten()));
  const kopie = auftrag.ergebnis?.id;
  diff = kopie ? unterschied(await abbild(path.join(daten, 'Mittelerde'), ausser), await abbild(path.join(daten, kopie))) : ['fehlt: ' + auftrag.fehler];
  ok(diff.join() === '.spieler.json', 'Fehlt ein Inhalt im Hauptziel, kommt die Welt vollständig aus dem zweiten', diff.join());
  ok(!(await fs.readFile(path.join(daten, kopie, '.spieler.json'), 'utf8')).includes('geheimer-alter'), 'Die Kopie bekommt neue Einladungslinks');
  await fs.rm(path.join(daten, kopie), { recursive: true });
  await sichern();
  const m = JSON.parse(await fs.readFile(path.join(sp.wurzel, 'yggdrasil-sicherung.json'), 'utf8'));
  await fs.writeFile(path.join(sp.wurzel, 'yggdrasil-sicherung.json'), JSON.stringify({ ...m, installation: 'andere' }));
  S.zieleSetzen({ YGGDRASIL_SICHERUNG: ziel1 });
  ok(/anderen Datenordner/.test(await wirft(() => sichern())), 'Ziel einer anderen Installation wird nicht ungefragt benutzt');
  await S.zielFreigeben(S.zielListe()[0]);
  const falsch = S.zieleAus({ YGGDRASIL_SICHERUNG: daten, YGGDRASIL_SICHERUNG2: daten });
  ok(falsch.every((z) => z.falsch) && !S.zieleAus({ YGGDRASIL_SICHERUNG: 'aus' }).length && S.zieleAus({})[0].speicher.ordner === path.join(daten, '.sicherung') && !S.zieleAus({})[0].falsch, 'Ziel offen im Datenordner abgelehnt, „aus“ und Standardordner erkannt');

  // ---------- 8. Aufbewahrung und Zeitplan mit gestellter Uhr ----------
  const T = 864e5;
  const start = new Date(2026, 0, 1, 3).getTime();
  const taeglich = Array.from({ length: 365 }, (_, i) => ({ id: `t${i}`, umfang: 'alles', zeit: new Date(2026, 0, 1 + i, 3).getTime() })).reverse();
  const jetzt = taeglich[0].zeit + 3600_000;
  const regeln = { tage: 7, wochen: 4, monate: 6 };
  let bleibt = bleibende(taeglich, regeln, jetzt);
  ok(bleibt.size >= 13 && bleibt.size <= 17 && [0, 1, 2, 3, 4, 5, 6].every((i) => bleibt.has(`t${364 - i}`)), `Ein Jahr täglich: ${bleibt.size} Stände bleiben (7 Tage, 4 Wochen, 6 Monate)`);
  // Tag für Tag angewendet darf nichts anderes übrig bleiben als auf einmal
  let nachUndNach = [];
  for (const s of [...taeglich].reverse()) {
    nachUndNach.unshift(s);
    const x = bleibende(nachUndNach, regeln, s.zeit + 3600_000);
    nachUndNach = nachUndNach.filter((y) => x.has(y.id));
  }
  const monate = new Set(nachUndNach.map((s) => new Date(s.zeit).getMonth()));
  ok(monate.size >= 6 && nachUndNach.length <= 17, `Täglich angewendet reicht der Bestand ebenso weit zurück (${nachUndNach.length} Stände, ${monate.size} Monate)`);
  ok(bleibende(taeglich, regeln, jetzt + 3650 * T).size === bleibt.size, 'Uhr zehn Jahre vorgestellt: Es wird nicht mehr gelöscht als sonst');
  const mitSchaden = [{ ...taeglich[0], schaden: 'x' }, { ...taeglich[1], schaden: 'x' }, taeglich[40]];
  ok(bleibende(mitSchaden, { tage: 1, wochen: 0, monate: 0 }, jetzt + 90 * T).has(taeglich[40].id), 'Der jüngste geprüfte Stand bleibt immer, auch wenn neuere beschädigt sind');
  ok(bleibende([{ id: 'k', kaputt: true, zeit: 1 }, { id: 'w', umfang: 'welt', zeit: jetzt - 5 * T }, { id: 'alt', umfang: 'welt', zeit: jetzt - 31 * T }], regeln, jetzt).size === 2, 'Unlesbares bleibt liegen, Stände vor einem Ersetzen 30 Tage');
  const echt = path.join(scratch, 'zeitziel');
  await fs.mkdir(echt);
  S.zieleSetzen({ YGGDRASIL_SICHERUNG: echt });
  const spE = S.zielListe()[0].speicher;
  await fs.rename(path.join(daten, 'Mittelerde'), path.join(scratch, 'weggelegt')); // kleiner Datenordner genügt
  for (let i = 0; i < 12; i++) {
    haken.jetzt = () => start + i * T;
    await schreiben('Leere Welt/tag.md', `Tag ${i}`);
    await sichern();
    if (i === 1) {
      await fs.mkdir(path.join(spE.staendeOrdner, 'eigene-kopie'));
      await fs.writeFile(path.join(spE.staendeOrdner, 'eigene-kopie/wichtig.txt'), 'vom Benutzer');
      await fs.writeFile(path.join(spE.inhaltOrdner, 'notiz.txt'), 'vom Benutzer');
    }
  }
  const uebrig = await spE.staende();
  ok(uebrig.length === 8 || uebrig.length === 9, `Zwölf Tage gesichert: ${uebrig.length} Stände übrig`);
  ok((await da(path.join(spE.staendeOrdner, 'eigene-kopie/wichtig.txt'))) && (await da(path.join(spE.inhaltOrdner, 'notiz.txt'))), 'Fremde Dateien im Ziel rührt das Aufräumen nicht an');
  const alleInhalte = new Set();
  for (const s of uebrig) for (const e of await spE.liste(s)) if (e.hash) alleInhalte.add(e.hash);
  ok((await objekte(spE)).filter((x) => x.includes('/')).length === alleInhalte.size && (await leise(() => S.zielPruefen(S.zielListe()[0]))) === 0, 'Nur noch benötigte Inhalte liegen da, alle übrigen Stände sind vollständig');
  S.zieleSetzen({ YGGDRASIL_SICHERUNG: echt });
  haken.jetzt = () => start + 16 * T;
  ok((await S.warnungen()).some((x) => /5 Tage alt/.test(x)), 'Zu alte Sicherung wird gemeldet', (await S.warnungen()).join(' | '));
  haken.jetzt = () => Date.now();
  const e = { an: true, uhrzeit: '03:00', ...regeln };
  const um = (tag, h, min = 0) => new Date(2026, 2, tag, h, min).getTime();
  const plan = [
    [{ erfolg: um(9, 3), versuch: um(9, 3) }, um(10, 2, 59), false],
    [{ erfolg: um(9, 3), versuch: um(9, 3) }, um(10, 3, 1), true],
    [{ erfolg: um(10, 3, 1), versuch: um(10, 3, 1) }, um(10, 23), false],
    [{ erfolg: um(5, 3), versuch: um(5, 3) }, um(10, 14), true], // verpasst, Server war aus
    [{ erfolg: um(9, 3), versuch: um(10, 3, 1) }, um(10, 3, 30), false], // eben fehlgeschlagen
    [{ erfolg: um(9, 3), versuch: um(10, 3, 1) }, um(10, 4, 2), true], // eine Stunde später erneut
    [{ erfolg: um(30, 3), versuch: um(30, 3) }, um(10, 14), true], // Uhr ging vor
    [{}, um(10, 14), true],
  ];
  ok(plan.every(([z, t, soll]) => S.faellig(e, z, t) === soll) && !S.faellig({ ...e, an: false }, {}, um(10, 14)), 'Zeitplan: Termin, verpasster Termin, stündlich nach Fehlschlag, falsche Uhr, ausgeschaltet');

  // ---------- 9. Abbruch beim Austauschen einer Welt ----------
  await schreiben('.ersetzt-abc/karte.md', 'alter Stand');
  await schreiben('.ersetzt-abc.json', JSON.stringify({ welt: 'Austausch' }));
  await leise(austauschAufraeumen);
  ok((await da(path.join(daten, 'Austausch/karte.md'))) && !(await da(path.join(daten, '.ersetzt-abc.json'))), 'Absturz zwischen den Umbenennungen: Der alte Stand der Welt ist nach dem Start wieder da');
  await schreiben('.ersetzt-def/karte.md', 'alt');
  await schreiben('.ersetzt-def.json', JSON.stringify({ welt: 'Austausch' }));
  await leise(austauschAufraeumen);
  ok(!(await da(path.join(daten, '.ersetzt-def'))) && (await da(path.join(daten, 'Austausch/karte.md'))), 'Absturz danach: Reste werden weggeräumt');

  // ---------- 10. Server mit Benutzerkonten ----------
  const sDaten = path.join(scratch, 'server');
  const sZiel = path.join(scratch, 'serverziel');
  await fs.mkdir(sDaten);
  await fs.mkdir(sZiel);
  const env = { ...process.env, YGGDRASIL_DATA: sDaten, YGGDRASIL_SICHERUNG: sZiel, PORT: String(PORT), YGGDRASIL_HOST: '127.0.0.1', YGGDRASIL_BREMSE_MS: '0', YGGDRASIL_SICHERUNG_TAKT_MS: '600000' };
  for (const k of ['YGGDRASIL_PASSWORT', 'WELTENBUCH_PASSWORT', 'YGGDRASIL_PROXY']) delete env[k];
  let protokoll = '';
  const starten = async (mehr = {}) => {
    server = spawn(process.execPath, ['server/index.mjs'], { cwd: wurzel, env: { ...env, ...mehr }, stdio: ['ignore', 'pipe', 'pipe'] });
    await new Promise((bereit, nein) => {
      const lies = (d) => ((protokoll += d), String(d).includes('läuft auf') && bereit());
      server.stdout.on('data', lies);
      server.stderr.on('data', lies);
      server.once('exit', () => nein(new Error('Server startet nicht:\n' + protokoll)));
    });
  };
  const stoppen = () => new Promise((f) => (server.once('exit', f), server.kill()));
  const ruf = async (cookie, methode, pfad, body) => {
    const x = await fetch(`http://127.0.0.1:${PORT}/api${pfad}`, { method: methode, headers: { ...(cookie ? { cookie } : {}), ...(body && !Buffer.isBuffer(body) ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: Buffer.isBuffer(body) ? body : JSON.stringify(body) } : {}) });
    const t = await x.text();
    return { status: x.status, text: t, d: t.startsWith('{') || t.startsWith('[') ? JSON.parse(t) : null, cookie: x.headers.get('set-cookie')?.split(';')[0] };
  };
  const fertig = async (cookie, pfad) => {
    for (let i = 0; i < 400; i++) {
      const a = (await ruf(cookie, 'GET', `${pfad}?nur=auftrag`)).d.auftrag;
      if (!a || a.ende) return a;
      await warte(50);
    }
    throw new Error('Auftrag wird nicht fertig');
  };
  const pw = () => crypto.randomBytes(12).toString('base64url');
  await starten();
  await ruf(null, 'POST', '/welten', { name: 'Vor den Konten' });
  const ohne = await ruf(null, 'GET', '/sicherung');
  ok(ohne.status === 200 && ohne.d.konten === false && (await ruf(null, 'GET', '/konto/sicherungen')).status === 403, 'Ohne Konten: Spielleitung verwaltet die Sicherung');
  await ruf(null, 'POST', '/sicherung', { aktion: 'jetzt' });
  await fertig(null, '/sicherung');
  const vorKonten = (await ruf(null, 'GET', '/sicherung')).d.staende[0].id;
  const admin = (await ruf(null, 'POST', '/konto/einrichten', { name: 'chefin', anzeige: 'Chefin', passwort: pw() })).cookie;
  const zustimmung = await rechtstexteAusfuellen(ruf, admin);
  const konto = async (name) => {
    const { einladung } = (await ruf(admin, 'POST', '/verwaltung', { aktion: 'einladen', tage: 1 })).d;
    const passwort = pw();
    const x = await ruf(null, 'POST', '/konto/registrieren', { name, anzeige: name.toUpperCase(), passwort, zustimmung, einladung: einladung.schluessel });
    return { cookie: x.cookie, passwort, id: x.d.konto.id };
  };
  const [anna, ben] = [await konto('anna'), await konto('ben')];
  const W = (await ruf(anna.cookie, 'POST', '/welten', { name: 'zzAnnas Reich' })).d;
  const karte = (c, id, titel, inhalt) => ruf(c, 'PUT', `/welten/${id}/cards`, { card: { ordner: '', meta: { titel, typ: 'ort' }, text: inhalt } });
  await karte(anna.cookie, W.id, 'zzTurm', 'zzAlter Text');
  const [sA, sB] = [(await ruf(anna.cookie, 'PUT', `/welten/${W.id}/spieler`, { spieler: { name: 'Pip' } })).d, (await ruf(anna.cookie, 'PUT', `/welten/${W.id}/spieler`, { spieler: { name: 'Raus' } })).d];
  const { einladung: _x, ...leitung } = (await ruf(anna.cookie, 'POST', `/welten/${W.id}/leitung`, { aktion: 'einladen' })).d;
  await ruf(ben.cookie, 'POST', '/konto/mitleitung', { welt: W.id, schluessel: leitung.schluessel, annehmen: true });
  await ruf(anna.cookie, 'POST', `/welten/${W.id}/audio?name=gross.mp3`, crypto.randomBytes(120 * 1024 * 1024));
  for (const [wer, c] of [['Besucher', null], ['Konto', anna.cookie]]) {
    const x = await Promise.all([ruf(c, 'GET', '/sicherung'), ruf(c, 'POST', '/sicherung', { aktion: 'jetzt' }), ruf(c, 'POST', '/sicherung', { aktion: 'einstellen', an: false })]);
    ok(x.every((y) => y.status === (c ? 403 : 401)), `${wer}: kein Zugriff auf die Verwaltung der Sicherung`);
  }

  // Sichern im laufenden Betrieb: Antwortzeiten messen
  ok((await ruf(admin, 'POST', '/sicherung', { aktion: 'jetzt' })).status === 202 && (await ruf(admin, 'POST', '/sicherung', { aktion: 'jetzt' })).status === 409, 'Jetzt sichern startet sofort, ein zweiter Lauf wird abgelehnt');
  const zeiten = [];
  for (let laeuft = true; laeuft; ) {
    const t = performance.now();
    await karte(anna.cookie, W.id, 'zzNotiz', `Stand ${zeiten.length}`);
    zeiten.push(performance.now() - t);
    laeuft = !(await ruf(admin, 'GET', '/sicherung?nur=auftrag')).d.auftrag.ende;
  }
  zeiten.sort((x, y) => x - y);
  ok(zeiten.length > 3 && zeiten.at(-1) < 1000 && zeiten[zeiten.length >> 1] < 200, `Speichern während der Sicherung (120 MB Ton): Mitte ${zeiten[zeiten.length >> 1].toFixed(0)} ms, längstens ${zeiten.at(-1).toFixed(0)} ms (${zeiten.length} Karten)`);
  let stand = (await ruf(admin, 'GET', '/sicherung')).d;
  ok(!stand.auftrag.fehler && stand.staende.length === 2 && !stand.warnungen.length, 'Verwaltung zeigt den neuen Stand ohne Warnung', JSON.stringify([stand.auftrag, stand.warnungen]));
  ok(!/zzTurm|zzAlter|zzNotiz|scrypt|schluessel/.test(JSON.stringify(stand)) && stand.welten.some((x) => x.id === W.id), 'Admin sieht Namen und Größen der Welten, keine Inhalte');
  const S1 = stand.staende[0].id;

  // Rechte je Welt
  const eigene = async (c) => (await ruf(c, 'GET', '/konto/sicherungen')).d;
  ok((await eigene(anna.cookie)).welten.map((x) => x.name).join() === 'zzAnnas Reich', 'Besitzerin sieht ihre Welt in den Sicherungen');
  ok(!(await eigene(ben.cookie)).welten.length && !(await eigene(admin)).welten.some((x) => x.id === W.id), 'Mitspielleitung und Admin sehen sie dort nicht');
  const holen = (c, body) => ruf(c, 'POST', '/konto/sicherungen', { stand: S1, welt: W.id, ...body });
  const [f1, f2] = [await holen(ben.cookie, { weise: 'neu' }), await holen(ben.cookie, { weise: 'neu', stand: '2026-01-01T00-00-00Z-aaaaaa' })];
  ok(f1.status === 404 && f1.text === f2.text, 'Fremde Welt antwortet wie ein Stand, den es nicht gibt');
  ok((await holen(anna.cookie, { weise: 'neu', welt: '../server' })).status === 404 && (await holen(anna.cookie, { weise: 'neu', stand: '../../x' })).status === 404 && (await holen(anna.cookie, { weise: 'weg' })).status === 400, 'Ungültige Angaben abgelehnt');

  // Als neue Welt daneben
  const eins = await karte(anna.cookie, W.id, 'zzNeu', 'nach der Sicherung');
  await ruf(anna.cookie, 'PUT', `/welten/${W.id}/cards`, { card: { id: 'zzturm', ordner: '', meta: { titel: 'zzTurm', typ: 'ort' }, text: 'zzNeuer Text' } });
  ok((await holen(anna.cookie, { weise: 'neu' })).status === 202, 'Besitzerin holt ihre Welt als neue daneben zurück');
  let a = await fertig(anna.cookie, '/konto/sicherungen');
  const neu = a.ergebnis;
  const inhalt = async (c, id) => (await ruf(c, 'GET', `/welten/${id}`)).d;
  ok(neu && /^zzAnnas Reich \(Sicherung \d\d\.\d\d\.\d{4}\)$/.test(neu.name) && (await inhalt(anna.cookie, neu.id)).cards.find((x) => x.id === 'zzturm').text === 'zzAlter Text', 'Kopie enthält den alten Text', JSON.stringify(a));
  ok((await inhalt(anna.cookie, W.id)).cards.find((x) => x.id === 'zzturm').text === 'zzNeuer Text' && eins.status === 200, 'Die jetzige Welt bleibt unberührt');
  ok((await ruf(ben.cookie, 'GET', `/welten/${neu.id}`)).status === 404 && (await ruf(admin, 'GET', `/welten/${neu.id}`)).status === 404, 'Mitspielleitung und Admin haben in der Kopie kein Recht');
  ok((await ruf(null, 'POST', '/zugang', { welt: neu.id, schluessel: sA.schluessel })).status === 401, 'Alte Einladungslinks gelten in der Kopie nicht');

  // Ersetzen
  await ruf(anna.cookie, 'PUT', `/welten/${W.id}/spieler`, { spieler: { ...sB, gesperrt: true } });
  await ruf(anna.cookie, 'PUT', `/welten/${W.id}/spieler`, { spieler: { id: sA.id, name: 'Pip', neuerSchluessel: true } });
  const nachher = (await ruf(anna.cookie, 'PUT', `/welten/${W.id}/spieler`, { spieler: { name: 'Später' } })).d;
  await ruf(anna.cookie, 'PATCH', `/welten/${W.id}`, { name: 'zzUmbenannt' });
  await ruf(anna.cookie, 'POST', `/welten/${W.id}/leitung`, { aktion: 'entfernen', id: ben.id });
  ok((await holen(anna.cookie, { weise: 'ersetzen' })).status === 400 && (await holen(anna.cookie, { weise: 'ersetzen', bestaetigung: 'zzAnnas Reich' })).status === 400, 'Ersetzen nur mit dem genauen heutigen Namen');
  const vorErsetzen = await abbild(path.join(sDaten, W.id), (p) => p === '.wuerfe.json');
  ok((await holen(anna.cookie, { weise: 'ersetzen', bestaetigung: 'zzUmbenannt' })).status === 202, 'Ersetzen mit Bestätigung startet');
  let gesperrt = 0;
  for (let i = 0; i < 200; i++) {
    const x = await ruf(anna.cookie, 'PUT', `/welten/${W.id}/tisch`, { gezeigt: null });
    if (x.status === 503) gesperrt++;
    if ((await ruf(anna.cookie, 'GET', '/konto/sicherungen?nur=auftrag')).d.auftrag.ende) break;
    await warte(20);
  }
  a = await fertig(anna.cookie, '/konto/sicherungen');
  const jetztWelt = await inhalt(anna.cookie, W.id);
  ok(!a.fehler && jetztWelt.cards.find((x) => x.id === 'zzturm').text === 'zzAlter Text' && !jetztWelt.cards.some((x) => x.id === 'zzneu'), 'Danach hat die Welt den alten Inhalt', JSON.stringify(a));
  ok(gesperrt > 0, `Während des Austauschs wird nicht gespeichert (${gesperrt}× abgelehnt)`);
  ok(jetztWelt.name === 'zzUmbenannt' && (await ruf(ben.cookie, 'GET', `/welten/${W.id}`)).status === 404, 'Name und Rechte bleiben die heutigen: entfernte Mitspielleitung kommt nicht zurück');
  const links = await Promise.all([sA, sB, nachher].map((s) => ruf(null, 'POST', '/zugang', { welt: W.id, schluessel: s.schluessel })));
  ok(links.map((x) => x.status === 200).join() === 'false,false,true', 'Erneuerte und gesperrte Links bleiben ungültig, später Eingeladene bleiben', links.map((x) => x.status).join());
  const vorher = (await eigene(anna.cookie)).welten.find((x) => x.id === W.id).staende.find((s) => s.anlass === 'vor-ersetzen');
  b = await neueKind({ YGGDRASIL_DATA: sDaten, YGGDRASIL_SICHERUNG: sZiel }, 'server/sicherung-befehl.mjs', 'welt', vorher?.id, W.id);
  const wieder = /\[([\w-]+)\]/.exec(b.aus)?.[1];
  diff = wieder ? unterschied(vorErsetzen, await abbild(path.join(sDaten, wieder))) : [b.aus];
  ok(diff.every((x) => ['.welt.json', '.spieler.json', '.tisch.json'].includes(x)), 'Der ersetzte Stand wurde vorher gesichert und kommt Datei für Datei zurück', diff.join());

  // Admin hilft, bekommt aber nichts zu sehen
  const adminHolt = (body) => ruf(admin, 'POST', '/sicherung', { aktion: 'wiederherstellen', stand: S1, welt: W.id, ...body });
  ok((await adminHolt({ weise: 'neu' })).status === 202, 'Admin holt eine fremde Welt zurück');
  a = await fertig(admin, '/sicherung');
  ok((await ruf(admin, 'GET', `/welten/${a.ergebnis.id}`)).status === 404 && (await ruf(anna.cookie, 'GET', `/welten/${a.ergebnis.id}`)).status === 200, 'Sie gehört der Besitzerin, der Admin kann sie nicht öffnen');
  a = (await ruf(admin, 'POST', '/sicherung', { aktion: 'wiederherstellen', stand: vorKonten, welt: 'Vor den Konten', weise: 'neu' })) && (await fertig(admin, '/sicherung'));
  ok(a.ergebnis && (await ruf(admin, 'GET', `/welten/${encodeURIComponent(a.ergebnis.id)}`)).status === 200, 'Stand aus der Zeit vor den Konten geht an den heutigen Besitzer', JSON.stringify(a));
  // Übergeben: Der neue Besitzer bekommt keine alten Inhalte
  const l2 = (await ruf(anna.cookie, 'POST', `/welten/${W.id}/leitung`, { aktion: 'einladen' })).d;
  await ruf(ben.cookie, 'POST', '/konto/mitleitung', { welt: W.id, schluessel: l2.schluessel, annehmen: true });
  await ruf(anna.cookie, 'POST', `/welten/${W.id}/leitung`, { aktion: 'uebergeben', id: ben.id });
  ok(!(await eigene(ben.cookie)).welten.length && (await holen(ben.cookie, { weise: 'neu' })).status === 404, 'Nach der Übergabe sieht der neue Besitzer Stände von vorher nicht');
  ok((await holen(anna.cookie, { weise: 'ersetzen', bestaetigung: 'zzUmbenannt' })).status === 409 && (await adminHolt({ weise: 'ersetzen', bestaetigung: 'zzUmbenannt' })).status === 409, 'Ersetzen geht dann nicht mehr, auch nicht durch den Admin');
  await ruf(anna.cookie, 'POST', '/konto', { aktion: 'loeschen', passwort: anna.passwort, welten: {} });
  ok((await adminHolt({ weise: 'neu' })).status === 409, 'Konto gelöscht: In der App lässt sich die Welt niemand anderem geben');
  b = await neueKind({ YGGDRASIL_DATA: sDaten, YGGDRASIL_SICHERUNG: sZiel }, 'server/sicherung-befehl.mjs', 'welt', S1, W.id, '--konto=ben');
  ok(b.code === 0 && (await ruf(ben.cookie, 'GET', '/welten')).d.some((x) => /zzAnnas Reich \(Sicherung/.test(x.name)), 'Auf dem Server geht es mit --konto', b.aus);
  ok((await ruf(admin, 'POST', '/sicherung', { aktion: 'einstellen', uhrzeit: '25:00' })).status === 400 && (await ruf(admin, 'POST', '/sicherung', { aktion: 'einstellen', ziel: '/etc', uhrzeit: '04:30', tage: 3 })).d.einstellungen.uhrzeit === '04:30', 'Einstellungen werden geprüft, ein Zielpfad ist nicht dabei');
  ok(!(await fs.readFile(path.join(sDaten, '.sicherungsstand.json'), 'utf8')).includes('/etc'), 'Ein mitgeschickter Zielpfad wird nirgends gespeichert');
  ok(!/zzTurm|zzturm|zzAlter/.test(protokoll), 'Das Protokoll nennt keine Karten');
  await stoppen();

  // Verpasster Termin nach dem Start
  const merk = JSON.parse(await fs.readFile(path.join(sDaten, '.sicherungsstand.json'), 'utf8'));
  for (const z of Object.values(merk.ziele)) z.erfolg = z.versuch = Date.now() - 3 * T;
  await fs.writeFile(path.join(sDaten, '.sicherungsstand.json'), JSON.stringify(merk));
  const vorStart = (await new Speicher(sZiel).staende()).length;
  await starten({ YGGDRASIL_SICHERUNG_TAKT_MS: '100' });
  await warte(300);
  a = await fertig(admin, '/sicherung');
  const nach = await new Speicher(sZiel).staende();
  ok(a && !a.fehler && nach[0].anlass === 'zeitplan' && nach.length > vorStart - 3, 'Verpasster Termin wird nach dem Start nachgeholt', JSON.stringify(a));
  await warte(500);
  ok((await new Speicher(sZiel).staende())[0].id === nach[0].id, 'und danach nicht noch einmal');
  await stoppen();
} catch (err) {
  console.error(err);
  fehler++;
} finally {
  if (server && server.exitCode === null && server.signalCode === null) await new Promise((f) => (server.once('exit', f), server.kill()));
  await fs.rm(scratch, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
}
console.log(fehler ? `\n${fehler} Prüffall/-fälle fehlgeschlagen` : '\nAlle Prüffälle bestanden');
process.exit(fehler ? 1 : 0);
