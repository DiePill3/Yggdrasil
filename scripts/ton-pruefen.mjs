// Prüffälle für server/ton.mjs (Ton teilen, P14): Rechte und gezielte Zustellung der Signalisierung.
// Startet einen eigenen Server auf Port 5199 mit leerem Datenordner (temporär). Aufruf: `npm run pruefen:ton`.
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = 5199;
const daten = await fs.mkdtemp(path.join(os.tmpdir(), 'yggdrasil-ton-'));
const wurzel = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const server = spawn(process.execPath, ['server/index.mjs'], {
  cwd: wurzel,
  env: { ...process.env, PORT: String(PORT), YGGDRASIL_DATA: daten, YGGDRASIL_HOST: '127.0.0.1', YGGDRASIL_TON_NACHLAUF_MS: '1500' },
  stdio: ['ignore', 'pipe', 'inherit'],
});
await new Promise((bereit, nein) => {
  server.stdout.on('data', (d) => String(d).includes('läuft') && bereit());
  server.on('exit', () => nein(new Error('Server ließ sich nicht starten')));
});
async function aufraeumen() {
  server.kill();
  await fs.rm(daten, { recursive: true, force: true });
}

const B = `http://127.0.0.1:${PORT}/api`;
const W = 'Tontest';
await fetch(`${B}/welten`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: W }) });
let fehler = 0;
const ok = (b, text) => { console.log((b ? 'OK   ' : 'FEHL ') + text); if (!b) fehler++; };
async function spielerCookie(name) {
  const s = await (await fetch(`${B}/welten/${W}/spieler`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ spieler: { name } }) })).json();
  const r = await fetch(`${B}/zugang`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ welt: W, schluessel: s.schluessel }) });
  return r.headers.get('set-cookie').split(';')[0];
}
function kanal(tab, cookie) {
  const ab = new AbortController();
  const k = { tab, cookie, msgs: [], zu: () => ab.abort() };
  k.bereit = (async () => {
    const r = await fetch(`${B}/welten/${W}/ereignisse?tab=${tab}`, { headers: cookie ? { cookie } : {}, signal: ab.signal });
    const rd = r.body.getReader(); const dec = new TextDecoder(); let puf = '';
    (async () => { try { for (;;) { const { value, done } = await rd.read(); if (done) break; puf += dec.decode(value);
      let i; while ((i = puf.indexOf('\n\n')) >= 0) { const z = puf.slice(0, i); puf = puf.slice(i + 2); const d = z.split('\n').find((x) => x.startsWith('data: ')); if (d) k.msgs.push(JSON.parse(d.slice(6))); } } } catch {} })();
  })();
  return k;
}
const post = (k, body) => fetch(`${B}/welten/${W}/ton`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Tab': k.tab, ...(k.cookie ? { cookie: k.cookie } : {}) }, body: JSON.stringify(body) });
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const signale = (k) => k.msgs.filter((m) => m.art === 'tonsignal');

const ca = await spielerCookie('Pruef-A'), cb = await spielerCookie('Pruef-B');
const dm1 = kanal('dmeins', null), dm2 = kanal('dmzwei', null), pa = kanal('spa', ca), pb = kanal('spb', cb);
await Promise.all([dm1.bereit, dm2.bereit, pa.bereit, pb.bereit]); await warte(300);

ok((await post(pa, { aktion: 'start' })).status === 403, 'Spieler darf nicht teilen');
ok((await post({ tab: 'gibtsnicht' }, { aktion: 'start' })).status === 409, 'Spielleitung ohne Live-Verbindung des Tabs: abgelehnt');
const st = await (await post(dm1, { aktion: 'start' })).json(); const id = st.id;
ok(st.aktiv && id, 'Spielleitung startet Freigabe');
await warte(200);
ok([dm2, pa, pb].every((k) => k.msgs.some((m) => m.art === 'ton' && m.aktiv && m.id === id)), 'alle erfahren von der Freigabe');
const g = await (await fetch(`${B}/welten/${W}/ton`, { headers: { cookie: ca, 'X-Tab': 'spa' } })).json();
ok(g.aktiv && g.hoeren && !g.hier, 'GET beim Spieler: aktiv, hoeren');
ok((await post(pa, { aktion: 'bereit', id: 'falsch' })).status === 409, 'bereit mit falscher Kennung: 409');
ok((await post({ tab: 'spb', cookie: ca }, { aktion: 'bereit', id })).status === 409, 'Spieler A kann nicht als Tab von B auftreten');
ok((await post(pa, { aktion: 'bereit', id })).status === 200, 'Spieler A meldet bereit');
await warte(200);
ok(signale(dm1).some((m) => m.typ === 'bereit' && m.von === 'spa' && m.name === 'Pruef-A'), 'bereit kommt beim teilenden Tab an (mit Namen)');
ok(!signale(dm2).length && !signale(pb).length && !signale(pa).length, 'bereit erreicht niemanden sonst');
const sdp = 'v=0\r\n';
ok((await post(dm2, { aktion: 'signal', id, an: 'spa', daten: { typ: 'angebot', sdp } })).status === 403, 'anderer Tab der Spielleitung darf kein Angebot schicken');
ok((await post(dm1, { aktion: 'signal', id, an: 'dmzwei', daten: { typ: 'angebot', sdp } })).status === 404, 'Angebot nur an Spieler-Tabs');
ok((await post(dm1, { aktion: 'signal', id, an: 'spa', daten: { typ: 'angebot', sdp } })).status === 200, 'Angebot an Spieler A');
await warte(200);
ok(signale(pa).some((m) => m.typ === 'angebot' && m.von === 'dmeins') && !signale(pb).length && !signale(dm2).length, 'Angebot nur bei Spieler A');
ok((await post(pa, { aktion: 'signal', id, an: 'spb', daten: { typ: 'antwort', sdp } })).status === 403, 'Spieler kann keinem anderen Spieler schreiben');
ok((await post(pa, { aktion: 'signal', id, an: 'dmeins', daten: { typ: 'angebot', sdp } })).status === 403, 'Spieler darf kein Angebot schicken');
ok((await post(pa, { aktion: 'signal', id, an: 'dmeins', daten: { typ: 'antwort', sdp: 'x'.repeat(30000) } })).status === 413, 'zu große Nachricht: 413');
ok((await post(pa, { aktion: 'signal', id, an: 'dmeins', daten: { typ: 'antwort', sdp } })).status === 200, 'Antwort an die Spielleitung');
await warte(200);
ok(signale(dm1).some((m) => m.typ === 'antwort' && m.von === 'spa') && !signale(dm2).length, 'Antwort nur beim teilenden Tab');
ok((await post(pa, { aktion: 'stopp' })).status === 403, 'Spieler darf nicht beenden');
pa.zu(); await warte(300);
ok(signale(dm1).some((m) => m.typ === 'weg' && m.von === 'spa'), 'Spieler A trennt sich: Spielleitung erfährt es');
pb.msgs.length = 0; dm1.zu(); await warte(1000);
ok(!pb.msgs.some((m) => m.art === 'ton' && m.aktiv === false), 'kurzer Abbruch des teilenden Tabs beendet die Freigabe noch nicht');
await warte(2000); // Nachlauf hier 1,5 s statt 15 s
ok(pb.msgs.some((m) => m.art === 'ton' && m.aktiv === false), 'teilender Tab bleibt weg: Freigabe endet für alle');
dm2.zu(); pb.zu();
console.log(fehler ? `${fehler} Fehler` : 'alles gut');
await aufraeumen();
process.exit(fehler ? 1 : 0);
