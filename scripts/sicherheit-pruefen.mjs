// Prüffälle der Sicherheitsprüfung (P28): npm run pruefen:sicherheit
// Startet eine eigene Testinstanz mit erzeugten Konten in einem temporären Datenordner. Jeder Fall war einmal ein Fund oder ein
// begründeter Verdacht; Bericht: docs/SICHERHEIT.md. Rechte je Route prüft pruefen:konten, Bremsen pruefen:grenzen.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { rechtstexteAusfuellen } from './rechtstexte-test.mjs';

const wurzel = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const daten = await fs.mkdtemp(path.join(os.tmpdir(), 'ygg-sicherheit-'));
process.env.YGGDRASIL_DATA = daten; // vor dem ersten Import aus server/
const PORT = await new Promise((ok) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => {
    const { port } = s.address();
    s.close(() => ok(port));
  });
});
const env = { ...process.env, PORT: String(PORT), YGGDRASIL_HOST: '127.0.0.1', YGGDRASIL_BREMSE_MS: '0', YGGDRASIL_STILL_MS: '700' };
for (const k of ['YGGDRASIL_PASSWORT', 'WELTENBUCH_PASSWORT', 'YGGDRASIL_PROXY', 'YGGDRASIL_CONTAINER']) delete env[k];

let gut = 0;
let schlecht = 0;
const ok = (wahr, was, mehr = '') => {
  wahr ? gut++ : schlecht++;
  if (!wahr) console.log(`FEHLER: ${was}${mehr === '' ? '' : ` (${mehr})`}`);
};

const server = spawn(process.execPath, ['server/index.mjs'], { cwd: wurzel, env });
let log = '';
/** Rohe Anfrage: Pfade und Kopfzeilen gehen unverändert hinaus */
const senden = (cookie, method, pfad, d, kopf = {}) =>
  new Promise((fertig, nein) => {
    const headers = { ...(cookie ? { cookie } : {}), ...(d ? { 'content-type': 'application/json', 'content-length': d.length } : {}), ...kopf };
    const r = http.request({ port: PORT, host: '127.0.0.1', method, path: pfad, headers }, (a) => {
      const t = [];
      a.on('data', (c) => t.push(c));
      a.on('end', () => {
        const text = Buffer.concat(t).toString();
        let j = null;
        try {
          j = JSON.parse(text);
        } catch {
          /* kein JSON */
        }
        fertig({ status: a.statusCode, text, d: j, kopf: a.headers, cookie: a.headers['set-cookie']?.[0]?.split(';')[0] });
      });
    });
    r.on('error', nein);
    r.end(d ?? undefined);
  });
const ruf = (cookie, method, pfad, body, kopf) => senden(cookie, method, '/api' + pfad, body === undefined ? null : Buffer.from(JSON.stringify(body)), kopf);
/** Anfrage, deren Rumpf in Teilen kommt: `dazwischen()` läuft, wenn der Anfang schon beim Server ist */
const langsam = (cookie, method, pfad, body, dazwischen) =>
  new Promise((fertig, nein) => {
    const d = Buffer.from(JSON.stringify(body));
    const r = http.request({ port: PORT, host: '127.0.0.1', method, path: '/api' + pfad, headers: { cookie, 'content-type': 'application/json', 'content-length': d.length } }, (a) => {
      a.resume();
      a.on('end', () => fertig(a.statusCode));
    });
    r.on('error', nein);
    r.write(d.subarray(0, 5));
    setTimeout(async () => {
      if (dazwischen === null) return; // schickt nie weiter
      await dazwischen();
      r.end(d.subarray(5));
    }, 300);
  });
/** Live-Verbindung; `daten` sammelt, was ankommt */
const live = (cookie, welt, tab) =>
  new Promise((fertig, nein) => {
    const v = { daten: '' };
    const r = http.get({ port: PORT, host: '127.0.0.1', path: `/api/welten/${welt}/ereignisse?tab=${tab}`, headers: { cookie } }, (a) => {
      a.on('data', (c) => {
        v.daten += c;
        if (v.daten.includes('hallo')) fertig(v);
      });
      a.on('error', () => {});
    });
    v.zu = () => r.destroy();
    r.on('error', nein);
  });
const pw = () => crypto.randomBytes(12).toString('base64url');
const warten = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  await new Promise((fertig, nein) => {
    const l = (d) => {
      log += d;
      if (log.includes('läuft auf')) fertig();
    };
    server.stdout.on('data', l);
    server.stderr.on('data', l);
    server.once('exit', () => nein(new Error(log)));
  });
  const admin = (await ruf(null, 'POST', '/konto/einrichten', { name: 'chefin', anzeige: 'Chefin', passwort: pw() })).cookie;
  const zustimmung = await rechtstexteAusfuellen(ruf, admin);
  const neu = async (name) => {
    const { einladung } = (await ruf(admin, 'POST', '/verwaltung', { aktion: 'einladen', tage: 7 })).d;
    const r = await ruf(null, 'POST', '/konto/registrieren', { name, anzeige: name, passwort: pw(), zustimmung, einladung: einladung.schluessel });
    return { ...r.d.konto, cookie: r.cookie };
  };
  const [anna, ben, cora] = [await neu('anna'), await neu('ben'), await neu('cora')];
  const welt = async (name) => (await ruf(anna.cookie, 'POST', '/welten', { name })).d.id;
  const einladen = async (w) => (await ruf(anna.cookie, 'POST', `/welten/${w}/leitung`, { aktion: 'einladen' })).d.schluessel;
  const annehmen = (wer, w, schluessel) => ruf(wer.cookie, 'POST', '/konto/mitleitung', { welt: w, schluessel, annehmen: true });
  const spielerNeu = async (w, mehr = {}) => {
    const s = (await ruf(anna.cookie, 'PUT', `/welten/${w}/spieler`, { spieler: { name: 'S' + crypto.randomBytes(2).toString('hex'), ...mehr } })).d;
    return { ...s, cookie: (await ruf(null, 'POST', '/zugang', { welt: w, schluessel: s.schluessel })).cookie };
  };

  // ---------- Weltsperre und Schreibweisen ----------
  {
    const w = await welt('Sperrprobe');
    await annehmen(ben, w, await einladen(w));
    const s = await spielerNeu(w);
    const offen = await einladen(w);
    ok((await ruf(null, 'POST', '/zugang', { welt: w + ' ', schluessel: s.schluessel })).status === 401, 'Einladungslink mit abgewandeltem Weltnamen gilt nicht');
    await ruf(admin, 'POST', '/verwaltung', { aktion: 'weltSperren', welt: w, grund: 'Nur zur Probe gesperrt' });
    ok((await ruf(anna.cookie, 'GET', `/welten/${w}`)).status === 423, 'Gesperrte Welt antwortet 423');
    const formen = [w + '%20', w + '%C2%A0', w + '.', w + '%2F', '%2F' + w, '%5C' + w, w + '%5C', '.%2F' + w, w.toUpperCase(), w + '::$DATA', w + '%00'];
    for (const f of formen)
      for (const [wer, cookie] of [['Besitzerin', anna.cookie], ['Mitleitung', ben.cookie], ['Spieler', s.cookie]])
        for (const [m, pfad, body] of [['GET', ''], ['PUT', '/cards', { card: { meta: { titel: 'x' } } }], ['GET', '/daten'], ['GET', '/ereignisse']]) {
          const r = await ruf(cookie, m, `/welten/${f}${pfad}`, body);
          ok(r.status >= 400 && r.status < 500, `Sperre gilt auch für „${f}“ ${m} ${pfad} als ${wer}`, r.status);
        }
    ok((await ruf(cora.cookie, 'POST', '/konto/mitleitung', { welt: w + ' ', schluessel: offen, annehmen: true })).status >= 400, 'Einladung zur Mitspielleitung mit abgewandeltem Namen gilt nicht');
    const fremd = await ruf(cora.cookie, 'GET', `/welten/${w}`);
    const keine = await ruf(cora.cookie, 'GET', '/welten/gibt-es-nicht');
    ok(fremd.status === 404 && fremd.text === keine.text, 'Eine fremde gesperrte Welt sieht aus wie keine');
  }

  // ---------- Unsinnige Eingaben ----------
  const w = await welt('Hauptwelt');
  const W = `/welten/${w}`;
  {
    const weltWege = [['PUT', '/cards'], ['PUT', '/dokumente'], ['PUT', '/musik'], ['POST', '/musik'], ['POST', '/quests'], ['POST', '/gruppe'], ['POST', '/zeigen'], ['POST', '/wurfkarten'], ['POST', '/zufall'], ['PUT', '/bibliothek'], ['POST', '/bibliothek'], ['PUT', '/tisch'], ['PUT', '/vorlagen'], ['PUT', '/typen'], ['PUT', '/spieler'], ['POST', '/versionen'], ['POST', '/export'], ['POST', '/leitung'], ['POST', '/ordner'], ['POST', '/papierkorb'], ['POST', '/bilder'], ['PUT', '/messung'], ['POST', '/ton'], ['POST', '/wuerfe']];
    const wege = ['/konto', '/verwaltung', '/meldungen', '/konto/registrieren', '/konto/link', '/konto/zuruecksetzen', '/zugang', '/konto/welten', '/konto/sicherungen', '/sicherung', '/konto/mitleitung', '/verwaltung/meldungen', '/verwaltung/rechtliches'];
    const alle = [...weltWege.map(([m, p]) => [anna.cookie, m, W + p]), ...wege.map((p) => [admin, 'POST', p])];
    for (const [c, m, p] of alle)
      for (const rumpf of [null, [], 5, 'x']) {
        const r = await ruf(c, m, p, rumpf);
        ok(r.status >= 400 && r.status < 500, `${m} ${p.replace(w, ':welt')} mit ${JSON.stringify(rumpf)} wird abgelehnt`, r.status);
      }
    const komisch = await ruf(anna.cookie, 'PUT', W + '/cards', { card: { meta: { titel: 'Komisch', liegt_in: 'x', eigenschaften: [null, 5] }, text: 5 } });
    ok(komisch.status === 200, 'Karte mit unbrauchbaren Eigenschaften wird bereinigt', komisch.status);
    const tief = (n) => Buffer.from(`{"dokument":{"art":"notizen","titel":"t","daten":${'['.repeat(n)}${']'.repeat(n)}}}`);
    ok((await senden(anna.cookie, 'PUT', '/api' + W + '/dokumente', tief(5000))).status === 400, 'Tief verschachteltes JSON wird abgelehnt');
    ok((await senden(anna.cookie, 'PUT', '/api' + W + '/dokumente', tief(20))).status === 200, 'Übliche Verschachtelung geht');
    const riesig = await ruf(anna.cookie, 'PUT', W + '/cards', { card: { meta: { titel: 'Riesig', x: 'a'.repeat(700_000), untertyp: 'b'.repeat(700_000) }, text: '' } });
    ok(riesig.status === 413 || riesig.status === 200, 'Überlange Angaben machen keinen Serverfehler', riesig.status);
    ok((await ruf(anna.cookie, 'GET', W)).status === 200, 'Die Welt lässt sich danach öffnen');
    for (const n of ['__proto__', 'constructor', 'toString', 'con', 'nul.', '..', '%2e%2e']) ok((await ruf(anna.cookie, 'GET', `/welten/${n}`)).status === 404, `Welt „${n}“ gibt es nicht`);
    for (const pfad of ['../x', '..\\x', '/etc', 'C:/x', '.papierkorb', 'a/../../x']) {
      const r = await ruf(anna.cookie, 'POST', W + '/ordner', { pfad });
      ok(r.status < 500, `Ordner „${pfad}“ ohne Serverfehler`, r.status);
    }
    ok(!(await fs.readdir(daten)).some((n) => ['x', 'etc'].includes(n)), 'Kein Ordner außerhalb der Welt');
    const exp = await ruf(anna.cookie, 'POST', W + '/export', { dateien: { 'a.html/b.html': 'x', 'a.html': 'y' } });
    ok(!/[A-Z]:\\|\/tmp|EISDIR|ENOENT/.test(exp.text), 'Fehlertexte nennen keine Pfade', exp.text.slice(0, 100));
  }

  // ---------- Größe, Tempo, Rechte nach langsamer Übertragung ----------
  {
    const gross = Buffer.alloc(400 * 1024, 32);
    ok((await senden(anna.cookie, 'PUT', '/api' + W + '/tisch', gross)).status === 413, 'Kleine Routen nehmen keine großen Rümpfe an');
    ok((await senden(null, 'POST', '/api/zugang', gross)).status === 413, 'Unangemeldet gelten 16 kB');
    ok((await ruf(anna.cookie, 'PUT', W + '/cards', { card: { meta: { titel: 'Lang' }, text: 'x'.repeat(600_000) } })).status === 200, 'Lange Karten gehen weiter');
    ok((await langsam(anna.cookie, 'PUT', W + '/tisch', { gezeigt: null }, null)) === 408, 'Stehengebliebene Übertragung endet mit 408');
    await annehmen(ben, w, await einladen(w));
    const karte = (titel) => ({ card: { meta: { titel }, text: '' } });
    ok((await langsam(ben.cookie, 'PUT', W + '/cards', karte('Langsam'), async () => {})) === 200, 'Langsam, aber mit Rechten: gespeichert');
    const spaet = await langsam(ben.cookie, 'PUT', W + '/cards', karte('Zu spät'), () => ruf(anna.cookie, 'POST', W + '/leitung', { aktion: 'entfernen', id: ben.id }));
    const nachher = (await ruf(anna.cookie, 'GET', W)).d;
    ok(spaet >= 400 && !nachher.cards.some((c) => c.meta.titel === 'Zu spät') && nachher.cards.some((c) => c.meta.titel === 'Langsam'), 'Wer während der Übertragung entfernt wird, speichert nichts mehr', spaet);
    ok((await ruf(ben.cookie, 'GET', W)).status === 404, 'Entfernte Mitspielleitung ist draußen');
    const gesperrt = await langsam(cora.cookie, 'POST', '/welten', { name: 'Nach der Sperre' }, () => ruf(admin, 'POST', '/verwaltung', { aktion: 'sperren', id: cora.id }));
    ok(gesperrt === 401, 'Wer während der Übertragung gesperrt wird, legt nichts mehr an', gesperrt);
    await ruf(admin, 'POST', '/verwaltung', { aktion: 'entsperren', id: cora.id });
  }

  // ---------- Fremde Seiten ----------
  for (const [kopf, soll] of [
    [{ 'sec-fetch-site': 'cross-site' }, 403],
    [{ 'sec-fetch-site': 'same-site' }, 403],
    [{ 'sec-fetch-site': 'same-origin' }, 201],
    [{ origin: 'https://boese.example' }, 403],
    [{ origin: 'null' }, 403],
    [{ origin: `http://127.0.0.1:${PORT}` }, 201],
    [{ origin: 'https://boese.example', 'x-forwarded-host': 'boese.example' }, 403],
  ]) {
    const r = await ruf(anna.cookie, 'POST', W + '/ordner', { pfad: 'z' + crypto.randomBytes(3).toString('hex') }, kopf);
    // Von Loopback gilt der Weiterleitungs-Kopf (Tunnel auf demselben Rechner); im Browser kann ihn keine fremde Seite setzen
    ok(kopf['x-forwarded-host'] ? r.status < 500 : r.status === soll, `Herkunft ${JSON.stringify(kopf)}`, r.status);
  }

  // ---------- Kopfzeilen ----------
  {
    const api = (await ruf(anna.cookie, 'GET', W)).kopf;
    const csp = (k) => k['content-security-policy'] ?? '';
    ok(csp(api).includes("default-src 'none'") && csp(api).includes('sandbox') && api['x-content-type-options'] === 'nosniff', 'API-Antworten sind nie eine Seite');
    const seite = (await senden(null, 'GET', '/', null)).kopf;
    const skripte = /script-src ([^;]*)/.exec(csp(seite))?.[1];
    ok(skripte === "'self'", 'Nur eigene Skripte', skripte);
    for (const teil of ["object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'", "form-action 'self'"]) ok(csp(seite).includes(teil), `Richtlinie enthält ${teil}`);
    ok(seite['x-frame-options'] === 'DENY' && seite['referrer-policy'] === 'same-origin', 'Kein Einbetten, kein Referrer nach außen');
    ok(!seite['strict-transport-security'], 'Ohne HTTPS kein HSTS');
    const https = (await senden(null, 'GET', '/', null, { 'x-forwarded-proto': 'https' })).kopf;
    ok(!!https['strict-transport-security'] && !/ http:/.test(csp(https)), 'Hinter HTTPS: HSTS und keine unverschlüsselten Bilder');
    for (const pfad of ['/../package.json', '/..%2f..%2fpackage.json', '/..%5cpackage.json', '/.env', '/server/index.mjs']) ok(!/"scripts"|createServer/.test((await senden(null, 'GET', pfad, null)).text), `${pfad} liefert keine Projektdatei`);
    ok(!/<script(?![^>]*\ssrc=)/.test(await fs.readFile(path.join(wurzel, 'index.html'), 'utf8')), 'index.html ohne eingebettete Skripte');
  }

  // ---------- Hochgeladene Dateien ----------
  {
    const alsBild = (mime, inhalt) => ruf(anna.cookie, 'POST', W + '/bilder', { name: 'x', daten: `data:${mime};base64,${Buffer.from(inhalt).toString('base64')}` });
    for (const mime of ['image/svg+xml', 'text/html', 'application/xhtml+xml']) ok((await alsBild(mime, '<svg/>')).status === 400, `${mime} wird nicht angenommen`);
    const getarnt = await alsBild('image/png', '<script>1</script>');
    if (getarnt.status === 201) {
      const k = (await ruf(anna.cookie, 'GET', `${W}/bilder/${getarnt.d.datei}`)).kopf;
      ok(k['content-type'] === 'image/png' && k['x-content-type-options'] === 'nosniff' && k['content-security-policy'].includes('sandbox'), 'Als Bild getarntes HTML bleibt ein Bild');
    }
    for (const n of ['x.html', 'x.svg', 'x.mp3.html']) ok((await senden(anna.cookie, 'POST', `/api${W}/bilder?name=${n}`, Buffer.from('<b>'))).status === 400, `Upload ${n} wird abgelehnt`);

    // Spieler sehen nur Bilder aus Inhalten der Spielleitung
    const bild = async () => (await alsBild('image/png', crypto.randomBytes(20))).d.datei;
    const [geheim, frei] = [await bild(), await bild()];
    await ruf(anna.cookie, 'PUT', W + '/cards', { card: { meta: { titel: 'Offen', bild: frei }, text: '' } });
    await ruf(anna.cookie, 'PUT', W + '/cards', { card: { meta: { titel: 'Verborgen', bild: geheim, verborgen: true }, text: '' } });
    const bogen = (await ruf(anna.cookie, 'PUT', W + '/dokumente', { dokument: { art: 'charakterbogen5e', titel: 'Bogen', daten: {} } })).d;
    const s = await spielerNeu(w, { charakter: bogen.id });
    const eigen = await ruf(s.cookie, 'PUT', W + '/dokumente', { dokument: { ...bogen, daten: { notizen: `siehe ${geheim}` } } });
    ok(eigen.status === 200, 'Spieler speichert seinen Bogen', eigen.status);
    ok((await ruf(s.cookie, 'GET', `${W}/bilder/${frei}`)).status === 200, 'Spieler sieht freigegebene Bilder');
    ok((await ruf(s.cookie, 'GET', `${W}/bilder/${geheim}`)).status === 404, 'Ein Dateiname im eigenen Bogen gibt kein Bild frei');
  }

  // ---------- Live-Verbindung und Ton teilen ----------
  {
    const [s1, s2] = [await spielerNeu(w), await spielerNeu(w)];
    const dm = await live(anna.cookie, w, 'dm-tab');
    const dieb = await live(s2.cookie, w, 'dm-tab'); // gibt sich die Kennung der Spielleitung
    const hoerer = await live(s1.cookie, w, 'sp-tab');
    const ton = (c, tab, body) => ruf(c, 'POST', W + '/ton', body, { 'x-tab': tab });
    const f = (await ton(anna.cookie, 'dm-tab', { aktion: 'start' })).d;
    ok(f?.aktiv === true, 'Spielleitung teilt Ton');
    ok((await ton(s1.cookie, 'sp-tab', { aktion: 'bereit', id: f.id })).status === 200, 'Spieler meldet sich');
    await warten(100);
    ok(dm.daten.includes('tonsignal') && !dieb.daten.includes('tonsignal'), 'Signale gehen nur an die Person hinter dem Tab');
    ok((await ton(s2.cookie, 'dm-tab', { aktion: 'bereit', id: f.id })).status === 409, 'Mit fremder Tab-Kennung geht nichts');
    await ruf(anna.cookie, 'PUT', W + '/spieler', { spieler: { id: s1.id, name: s1.name, gesperrt: true } });
    for (const v of [dm, dieb, hoerer]) v.zu();
  }

  // ---------- Überlast ----------
  {
    const karte = (d) => ruf(anna.cookie, 'PUT', W + '/dokumente', { dokument: { art: 'gefechtskarte', titel: 'K' + crypto.randomBytes(3).toString('hex'), daten: { breite: 120, hoehe: 120, sicht: true, grundlicht: 'dunkel', ...d } } });
    const lang = Array.from({ length: 40 }, (_, i) => ({ id: 'm' + i, art: 'mauer', punkte: [{ x: i, y: 0 }, { x: 1e5, y: 1e5 - i }] }));
    const start = performance.now();
    ok((await karte({ mauern: lang, figuren: [{ id: 'f', x: 200, y: 200, spieler: 's' }] })).status === 200, 'Sehr lange Mauern bringen den Server nicht aus dem Tritt');
    ok(performance.now() - start < 4000, 'und rechnen schnell', Math.round(performance.now() - start) + ' ms');
    ok((await karte({ figuren: Array.from({ length: 800 }, (_, i) => ({ id: 'f' + i, x: i, y: i, spieler: 's' })) })).status === 413, 'Übertrieben große Karten werden abgelehnt');
    ok((await ruf(null, 'GET', '/gesund')).status === 200, 'Server antwortet danach');

    const { medienNamen, normalizeMeta } = await import('../server/store.mjs');
    const zeit = (fn) => {
      const t = performance.now();
      fn();
      return Math.round(performance.now() - t);
    };
    const { zerlege } = await import('../src/sichtbarkeit.mjs');
    const leer = ' '.repeat(100_000);
    for (const [was, fn] of [
      ['Dateinamen suchen', () => medienNamen('a'.repeat(300_000) + '.' + 'b.'.repeat(50_000))],
      ['Überschrift mit vielen Leerzeichen', () => zerlege(`## a${leer}b`)],
      ['Verweisliste mit vielen Leerzeichen', () => normalizeMeta({ eigenschaften: [{ name: 'x', art: 'verweis', wert: `a${leer}b` }] })],
    ]) {
      const ms = zeit(fn);
      ok(ms < 500, `${was} dauert nicht unverhältnismäßig lange`, ms + ' ms');
    }
    ok([...medienNamen('![](/api/welten/x/bilder/1-karte%20a.png) und 2-b.JPG, c.mp3.')].join() === '1-karte%20a.png,1-karte a.png,2-b.JPG,c.mp3', 'Dateinamen werden gefunden');
  }

  // ---------- Aufwand über Umwege ----------
  {
    const w2 = await welt('Aufwand');
    const W2 = '/welten/' + w2;
    const dok = (daten, mehr = {}) => ruf(anna.cookie, 'PUT', W2 + '/dokumente', { dokument: { art: 'gefechtskarte', titel: 'Karte', daten, ...mehr } });
    const gemessen = async (was, grenze, fn) => {
      const t = performance.now();
      const r = await fn();
      const ms = Math.round(performance.now() - t);
      ok(ms < grenze, `${was} dauert nicht unverhältnismäßig lange`, ms + ' ms');
      return r;
    };
    const bogen = (await ruf(anna.cookie, 'PUT', W2 + '/dokumente', { dokument: { art: 'charakterbogen5e', titel: 'Held', daten: {} } })).d;
    const s = await spielerNeu(w2, { charakter: bogen.id });
    const k = (await dok({ breite: 1e7, hoehe: 1e7, figuren: [{ id: 'f', x: 100, y: 100, spieler: s.id, groesse: 1e6 }], mauern: [], stempel: [] })).d;
    await ruf(anna.cookie, 'PUT', W2 + '/tisch', { gezeigt: k.id });
    await gemessen('Zug auf einer angeblich riesigen Karte', 3000, () => ruf(s.cookie, 'PUT', W2 + '/figur', { dok: k.id, figur: { id: 'f', x: 1e8, y: 1e8 } }));
    ok((await ruf(null, 'GET', '/gesund')).status === 200, 'Der Server übersteht den Zug');
    const { rasterVon } = await import('../server/kartensicht.mjs');
    ok(JSON.stringify([rasterVon({ breite: 1e7, hoehe: -3 }), rasterVon({}), rasterVon({ breite: 30, hoehe: 20 })]) === '[{"breite":120,"hoehe":2},{"breite":24,"hoehe":16},{"breite":30,"hoehe":20}]', 'Raster bleibt zwischen 2 und 120 Feldern');
    const { dingGroesse, koerperFelder, flaechenZiele } = await import('../src/zielen.ts');
    const { kartenLayout } = await import('../src/hex.ts');
    await gemessen('Zielen mit riesigen Figuren und Flächen', 1500, async () => {
      const d = { id: 'd', x: 0, y: 0, n: dingGroesse({ groesse: 1e9 }) };
      koerperFelder(d, kartenLayout(30));
      flaechenZiele({ form: 'kugel', winkel: 0, groesse: 1e9 }, { x: 0, y: 0 }, [d], kartenLayout(30));
    });

    const viele = Object.fromEntries(Array.from({ length: 6000 }, (_, i) => ['k' + i, 1]));
    ok((await ruf(anna.cookie, 'PUT', W2 + '/cards', { card: { meta: { titel: 'Viele', ...viele }, text: '' } })).status < 300, 'Karte mit vielen Angaben');
    await gemessen('Öffnen einer Karte mit vielen Angaben', 1500, () => ruf(anna.cookie, 'GET', W2));
    const { parseCard } = await import('../server/store.mjs');
    await gemessen('Lesen von 20 000 Angaben', 1500, async () => parseCard(`---\n${Array.from({ length: 20000 }, (_, i) => `k${i}: 1`).join('\n')}\n---\n\nText`));
    ok(parseCard('---\na: 1\na: 2\n---\nx').meta.a === 2 && JSON.stringify(parseCard('---\n- 1\n---\nx').meta) === '{}', 'Doppelte Angaben: Die letzte gilt, Listen sind keine Angaben');
    ok((await ruf(anna.cookie, 'PUT', W2 + '/cards', { card: { meta: { titel: 'Zu viel', a: 'x'.repeat(140_000) }, text: '' } })).status === 413, 'Übergroße Angaben werden abgelehnt');

    // Wenige Zeichen, viel Arbeitsspeicher
    const roh = (cookie, n) => senden(cookie, 'PUT', '/api' + W2 + '/dokumente', Buffer.from(`{"dokument":{"id":"${bogen.id}","art":"charakterbogen5e","titel":"Held","daten":{"a":[${'{},'.repeat(n)}{}]}}}`));
    ok((await gemessen('Ablehnen von Millionen leerer Teile', 2000, () => roh(anna.cookie, 3_000_000))).status === 413, 'Millionen leerer Teile werden vor dem Einlesen abgelehnt');
    const viel = (await Promise.all(Array.from({ length: 10 }, () => roh(s.cookie, 600_000)))).map((r) => r.status);
    ok(viel.includes(503) && viel.every((x) => x < 500 || x === 503), 'Eine Person belegt nicht den ganzen Arbeitsspeicher', viel.join());
    const danach = await ruf(s.cookie, 'PUT', W2 + '/dokumente', { dokument: { ...bogen, daten: { notizen: 'x'.repeat(1_200_000) } } });
    ok(danach.status === 200, 'Danach ist wieder Platz', danach.status);

    const vorlage = (name) => ruf(anna.cookie, 'PUT', W2 + '/vorlagen', { vorlage: { name, text: 'x'.repeat(6_000_000) } });
    ok((await vorlage('eins')).status === 200 && (await vorlage('zwei')).status === 413 && (await vorlage('eins')).status === 200, 'Alle Vorlagen zusammen haben eine Grenze');
    const seiten = Object.fromEntries(Array.from({ length: 20_001 }, (_, i) => [`s${i}.html`, '']));
    ok((await ruf(anna.cookie, 'POST', W2 + '/export', { dateien: seiten })).status === 413, 'Ein Export hat nicht beliebig viele Seiten');
  }

  // ---------- Geheimes über Bibliothek und Gruppenkasse ----------
  {
    const w3 = await welt('Geheimes');
    const W3 = '/welten/' + w3;
    const karten = async () => (await ruf(anna.cookie, 'GET', W3)).d.cards;
    const bogen = (await ruf(anna.cookie, 'PUT', W3 + '/dokumente', { dokument: { art: 'charakterbogen5e', titel: 'Held', daten: {} } })).d;
    const s = await spielerNeu(w3, { charakter: bogen.id });
    const nehmen = () => ruf(s.cookie, 'POST', W3 + '/bibliothek', { id: 'longsword' });
    ok((await nehmen()).status < 300, 'Spieler nimmt einen Gegenstand');
    const [schwert] = await karten();
    const mitGeheimnis = { ...schwert, meta: { ...schwert.meta, hinweise: 'GEHEIM1' }, text: `${schwert.text}\n\n## Fluch [GM]\n\nGEHEIM2` };
    await ruf(anna.cookie, 'PUT', W3 + '/cards', { card: mitGeheimnis });
    const offen = await nehmen();
    ok(offen.status < 300 && offen.d.card?.id === schwert.id && !/GEHEIM/.test(offen.text), 'Die Antwort der Bibliothek enthält nichts Geheimes', offen.status);
    ok(/GEHEIM1/.test(JSON.stringify(await karten())) && /GEHEIM2/.test(JSON.stringify(await karten())), 'und auf der Karte bleibt es erhalten');
    await ruf(anna.cookie, 'PUT', W3 + '/cards', { card: { ...mitGeheimnis, meta: { ...mitGeheimnis.meta, verborgen: true } } });
    const verdeckt = await nehmen();
    ok(verdeckt.d.neu === true && !/GEHEIM/.test(verdeckt.text), 'Eine verborgene Karte zählt nicht als vorhanden');

    await ruf(anna.cookie, 'POST', W3 + '/gruppe', { op: 'anlegen' });
    await ruf(anna.cookie, 'POST', W3 + '/gruppe', { op: 'einstellung', rechte: 'alles' });
    const fremd = (await ruf(anna.cookie, 'PUT', W3 + '/cards', { card: { meta: { titel: 'Fremder', typ: 'charakter', verborgen: true, eigenschaften: [{ name: 'Besitzer', art: 'verweis', wert: ['Original'] }] }, text: '' } })).d;
    const bild = (await ruf(anna.cookie, 'POST', W3 + '/bilder', { name: 'x', daten: `data:image/png;base64,${crypto.randomBytes(20).toString('base64')}` })).d.datei;
    const hinein = await ruf(s.cookie, 'POST', W3 + '/gruppe', { op: 'hinzu', eintrag: { name: 'Beutel ' + bild, karte: fremd.id, menge: 1, notiz: `![](${bild})` } });
    const zeile = hinein.d.daten?.inventar?.[0];
    ok(hinein.status === 200 && zeile && !zeile.karte, 'Eine Zeile verknüpft nur der Server mit einer Karte', hinein.status);
    const geben = await ruf(s.cookie, 'POST', W3 + '/gruppe', { op: 'geben', id: zeile?.id, figur: bogen.id });
    ok(geben.status === 200, 'Geben geht weiterhin', geben.status);
    const alle = await karten();
    ok(JSON.stringify(alle.find((c) => c.id === fremd.id).meta.eigenschaften).includes('Original') && alle.filter((c) => c.meta.titel === 'Fremder').length === 1, 'Fremde Karten bleiben unverändert');
    ok((await ruf(s.cookie, 'GET', `${W3}/bilder/${bild}`)).status === 404, 'Ein Dateiname in der Gruppenkasse gibt kein Bild frei');
  }

  // ---------- Wettläufe ----------
  {
    const schluessel = await einladen(w);
    const zwei = await Promise.all([annehmen(ben, w, schluessel), annehmen(cora, w, schluessel)]);
    ok(zwei.filter((r) => r.status < 300).length === 1, 'Eine Einladung zur Mitspielleitung nimmt nur einer an', zwei.map((r) => r.status).join());
    const link = (await ruf(admin, 'POST', '/verwaltung', { aktion: 'zuruecksetzen', id: ben.id })).d.link;
    const reset = await Promise.all([1, 2].map(() => ruf(null, 'POST', '/konto/zuruecksetzen', { schluessel: link.schluessel, passwort: pw() })));
    ok(reset.filter((r) => r.status === 200).length === 1, 'Ein Link zum Zurücksetzen gilt einmal', reset.map((r) => r.status).join());
    ok((await ruf(ben.cookie, 'GET', '/konto')).status === 401, 'Danach sind alte Anmeldungen ungültig');
    await ruf(admin, 'POST', '/verwaltung', { aktion: 'admin', id: cora.id, an: true });
    const adminId = (await ruf(admin, 'GET', '/konto')).d.id;
    await Promise.all([ruf(admin, 'POST', '/verwaltung', { aktion: 'admin', id: cora.id, an: false }), ruf(cora.cookie, 'POST', '/verwaltung', { aktion: 'admin', id: adminId, an: false })]);
    const admins = [await ruf(admin, 'GET', '/konto'), await ruf(cora.cookie, 'GET', '/konto')].filter((r) => r.d.admin);
    ok(admins.length === 1, 'Zwei Admins, die sich gleichzeitig absetzen: Einer bleibt', admins.length);
  }

  // ---------- Quelltext: Stellen, an denen nur eine Regel gelten darf ----------
  {
    const dateien = async (ordner, muster) =>
      (await fs.readdir(path.join(wurzel, ordner), { recursive: true })).filter((n) => muster.test(n)).map((n) => `${ordner}/${n.replaceAll('\\', '/')}`);
    const lesen = (n) => fs.readFile(path.join(wurzel, n), 'utf8');
    for (const n of await dateien('server', /\.mjs$/)) ok(!/scryptSync|pbkdf2Sync/.test(await lesen(n)), `${n} rechnet Passwörter nicht im Hauptfaden`);
    for (const n of await dateien('src', /\.(ts|tsx|mjs)$/)) {
      const t = await lesen(n);
      if (n !== 'src/sicheresHtml.ts') ok(!/from '(dompurify|marked)'/.test(t), `${n}: Markdown nur über sicheresHtml.ts`);
      ok(!/\beval\(|new Function\(|document\.write|\.innerHTML\s*=/.test(t), `${n} ohne Code aus Text`);
    }
    const { STEMPEL, stempelBildUrl } = await import('../src/stempel.ts');
    const marke = '"><image href="x" onerror="1"/><circle fill="';
    ok(STEMPEL.every((s) => !decodeURIComponent(stempelBildUrl(s, { farbe: marke, offen: true })).includes('onerror')), 'Stempelfarbe schleust kein SVG ein');
    ok(STEMPEL.filter((s) => s.gruppe === 'gegner').every((s) => decodeURIComponent(stempelBildUrl(s, { farbe: '#12ab34' })).includes('#12ab34')), 'Echte Farben bleiben');
  }
  ok(!/scrypt\$|wb_zugang=\w|"passwort"/.test(log), 'Protokoll ohne Geheimnisse');
} catch (err) {
  schlecht++;
  console.log('FEHLER:', err, log.slice(-1500));
} finally {
  server.removeAllListeners('exit');
  const weg = new Promise((r) => server.once('exit', r));
  server.kill();
  await weg;
  await fs.rm(daten, { recursive: true, force: true, maxRetries: 5 });
}
console.log(`${gut} von ${gut + schlecht} Prüffällen bestanden`);
process.exit(schlecht ? 1 : 0);
