// Prüffälle für server/zeigen.mjs (Zeigen und Herholen, P5): Rechte, Zustellung und Drosselung.
// Startet einen eigenen Server auf Port 5198 mit leerem Datenordner (temporär). Aufruf: `npm run pruefen:zeigen`.
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = 5198;
const daten = await fs.mkdtemp(path.join(os.tmpdir(), 'yggdrasil-zeigen-'));
const wurzel = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = { ...process.env, PORT: String(PORT), YGGDRASIL_DATA: daten, YGGDRASIL_HOST: '127.0.0.1' };
delete env.YGGDRASIL_PASSWORT;
delete env.WELTENBUCH_PASSWORT;
const server = spawn(process.execPath, ['server/index.mjs'], { cwd: wurzel, env, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((bereit, nein) => {
  server.stdout.on('data', (d) => String(d).includes('läuft') && bereit());
  server.on('exit', () => nein(new Error('Server ließ sich nicht starten')));
});
async function aufraeumen() {
  server.kill();
  await fs.rm(daten, { recursive: true, force: true });
}

const B = `http://127.0.0.1:${PORT}/api`;
const W = 'Zeigtest';
const json = { 'Content-Type': 'application/json' };
await fetch(`${B}/welten`, { method: 'POST', headers: json, body: JSON.stringify({ name: W }) });
let fehler = 0;
const ok = (b, text) => {
  console.log((b ? 'OK   ' : 'FEHL ') + text);
  if (!b) fehler++;
};
const warte = (ms) => new Promise((r) => setTimeout(r, ms));

async function dokAnlegen(titel, verborgen) {
  const r = await fetch(`${B}/welten/${W}/dokumente`, {
    method: 'PUT',
    headers: json,
    body: JSON.stringify({ dokument: { art: 'gefechtskarte', titel, ordner: '', daten: {}, ...(verborgen ? { verborgen: true } : {}) } }),
  });
  return (await r.json()).id;
}
async function spielerCookie(name) {
  const s = await (await fetch(`${B}/welten/${W}/spieler`, { method: 'PUT', headers: json, body: JSON.stringify({ spieler: { name } }) })).json();
  const r = await fetch(`${B}/zugang`, { method: 'POST', headers: json, body: JSON.stringify({ welt: W, schluessel: s.schluessel }) });
  return r.headers.get('set-cookie').split(';')[0];
}
function kanal(tab, cookie) {
  const ab = new AbortController();
  const k = { tab, cookie, msgs: [], zu: () => ab.abort() };
  k.bereit = (async () => {
    const r = await fetch(`${B}/welten/${W}/ereignisse?tab=${tab}`, { headers: cookie ? { cookie } : {}, signal: ab.signal });
    const rd = r.body.getReader();
    const dec = new TextDecoder();
    let puf = '';
    (async () => {
      try {
        for (;;) {
          const { value, done } = await rd.read();
          if (done) break;
          puf += dec.decode(value);
          let i;
          while ((i = puf.indexOf('\n\n')) >= 0) {
            const z = puf.slice(0, i);
            puf = puf.slice(i + 2);
            const d = z.split('\n').find((x) => x.startsWith('data: '));
            if (d) k.msgs.push(JSON.parse(d.slice(6)));
          }
        }
      } catch {
        /* zu */
      }
    })();
  })();
  return k;
}
const zeigen = (k, body) =>
  fetch(`${B}/welten/${W}/zeigen`, { method: 'POST', headers: { ...json, 'X-Tab': k.tab, ...(k.cookie ? { cookie: k.cookie } : {}) }, body: JSON.stringify(body) });
const von = (k, art) => k.msgs.filter((m) => m.art === art);

try {
  const offen = await dokAnlegen('Offene Höhle', false);
  const geheim = await dokAnlegen('Geheimer Keller', true);
  ok(offen && geheim, 'zwei Gefechtskarten angelegt (eine verborgen)');
  await fetch(`${B}/welten/${W}/tisch`, { method: 'PUT', headers: json, body: JSON.stringify({ gezeigt: offen }) });

  const ca = await spielerCookie('Pruef-A');
  const cb = await spielerCookie('Pruef-B');
  const dm1 = kanal('dmeins', null);
  const dm2 = kanal('dmzwei', null);
  const pa = kanal('spa', ca);
  const pb = kanal('spb', cb);
  await Promise.all([dm1.bereit, dm2.bereit, pa.bereit, pb.bereit]);
  await warte(300);

  // Rechte
  ok((await zeigen(pa, { art: 'herholen', dok: offen, x: 10, y: 10, k: 1 })).status === 403, 'Spieler darf nicht „Alle hierher“');
  ok((await zeigen(pa, { art: 'ping', dok: geheim, x: 10, y: 10 })).status === 403, 'Spieler darf nicht auf verborgener Karte pingen');
  ok((await zeigen(pa, { art: 'ping', dok: 'gibt/es-nicht', x: 1, y: 1 })).status === 403, 'Spieler darf nicht auf unbekannter Karte pingen');
  ok((await zeigen(pa, { art: 'ping', dok: offen, x: 'a', y: 1 })).status === 400, 'Ungültige Stelle abgelehnt');
  ok((await zeigen(dm1, { art: 'herholen', dok: offen, x: 1, y: 1, k: -2 })).status === 400, 'Ungültige Zoomstufe abgelehnt');
  ok((await zeigen(pa, { art: 'quatsch', dok: offen, x: 1, y: 1 })).status === 400, 'Unbekannte Art abgelehnt');

  // Spieler-Ping auf sichtbarer Karte: alle anderen bekommen ihn, mit Name und Farbe vom Server
  const r1 = await zeigen(pa, { art: 'ping', dok: offen, x: 120.44, y: 80, farbe: '#000000', wer: 'Gefälscht' });
  const a1 = await r1.json();
  ok(r1.status === 200 && a1.wer === 'Pruef-A' && /^#[0-9a-f]{6}$/.test(a1.farbe) && a1.farbe !== '#000000', 'Spieler-Ping erlaubt, Name/Farbe vom Server');
  await warte(200);
  const pingDm = von(dm1, 'zeigen')[0];
  ok(!!pingDm && pingDm.dok === offen && pingDm.x === 120.4 && pingDm.wer === 'Pruef-A', 'Spielleitung sieht den Ping');
  ok(von(pb, 'zeigen').length === 1 && von(dm2, 'zeigen').length === 1, 'anderer Spieler und zweiter DM-Tab sehen ihn');
  ok(von(pa, 'zeigen').length === 0, 'Absender-Tab bekommt den eigenen Ping nicht zurück');

  // DM-Ping auf verborgener Karte erreicht keine Spieler
  ok((await zeigen(dm1, { art: 'ping', dok: geheim, x: 5, y: 5 })).status === 200, 'Spielleitung pingt auf verborgener Karte');
  await warte(200);
  ok(von(dm2, 'zeigen').some((m) => m.dok === geheim), '… zweiter DM-Tab sieht ihn');
  ok(![...pa.msgs, ...pb.msgs].some((m) => m.dok === geheim), '… Spieler erfahren nichts davon');

  // Herholen: nur Spieler, nur für sichtbare Karten
  ok((await zeigen(dm1, { art: 'herholen', dok: offen, x: 300, y: 200, k: 1.5 })).status === 200, 'Spielleitung: Alle hierher');
  await warte(200);
  const h = von(pa, 'herholen')[0];
  ok(!!h && h.dok === offen && h.x === 300 && h.y === 200 && h.k === 1.5, 'Spieler bekommen Stelle und Zoomstufe');
  ok(von(pb, 'herholen').length === 1, 'zweiter Spieler auch');
  ok(von(dm2, 'herholen').length === 0, 'andere DM-Tabs werden nicht gezogen');
  ok((await zeigen(dm1, { art: 'herholen', dok: offen, x: 1, y: 1, k: 1 })).status === 429, 'Herholen gedrosselt (1 je Sekunde)');
  await warte(1100);
  ok((await zeigen(dm1, { art: 'herholen', dok: geheim, x: 1, y: 1, k: 1 })).status === 200, 'Herholen auf verborgener Karte geht durch …');
  await warte(200);
  ok(![...pa.msgs, ...pb.msgs].some((m) => m.art === 'herholen' && m.dok === geheim), '… erreicht aber keine Spieler');

  // Drosselung: höchstens 4 Pings in 3 s je Absender
  const st = [];
  for (let i = 0; i < 5; i++) st.push((await zeigen(pb, { art: 'ping', dok: offen, x: i, y: i })).status);
  ok(st.slice(0, 3).every((s) => s === 200) && st[4] === 429, 'Ping-Spam wird gedrosselt (' + st.join(',') + ')');
  ok((await zeigen(pa, { art: 'ping', dok: offen, x: 1, y: 1 })).status === 200, 'Drosselung gilt je Absender');

  // Karte wird verborgen → Spieler dürfen dort nicht mehr pingen
  const doks = (await (await fetch(`${B}/welten/${W}`)).json()).dokumente;
  const d = doks.find((x) => x.id === offen);
  await fetch(`${B}/welten/${W}/dokumente`, { method: 'PUT', headers: json, body: JSON.stringify({ dokument: { ...d, verborgen: true } }) });
  await warte(200);
  ok((await zeigen(pa, { art: 'ping', dok: offen, x: 2, y: 2 })).status === 403, 'nach dem Verbergen kein Spieler-Ping mehr');

  for (const k of [dm1, dm2, pa, pb]) k.zu();
} catch (e) {
  console.error(e);
  fehler++;
} finally {
  await aufraeumen();
}
console.log(fehler ? `\n${fehler} Prüffall/Prüffälle fehlgeschlagen` : '\nAlle Prüffälle bestanden');
process.exit(fehler ? 1 : 0);
