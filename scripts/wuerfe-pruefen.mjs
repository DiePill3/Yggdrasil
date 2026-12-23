// Prüffälle für das Wurfprotokoll (N5, seit P20 in <Welt>/.wuerfe.json): Eintragen, verdeckte Würfe für Spieler,
// Neustart (Modul neu laden) behält die Würfe, Leeren löscht die Datei, kaputte Datei stört nicht.
// Aufruf: `npm run pruefen:wuerfe`.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ygg-wuerfe-'));
process.env.YGGDRASIL_DATA = tmp; // vor dem Laden des Speichers setzen

const { createWorld, worldDir } = await import('../server/store.mjs');
await createWorld('Probe');
const datei = path.join(worldDir('Probe'), '.wuerfe.json');

let anzahl = 0;
async function fall(name, f) {
  try {
    await f();
    anzahl++;
  } catch (e) {
    console.error(`✗ ${name}\n  ${e.message}`);
    process.exitCode = 1;
  }
}

/** Ein frisches Modul = ein Server nach dem Neustart */
let neu = 0;
const modul = () => import(`../server/wuerfe.mjs?neustart=${++neu}`);
const DM = { rolle: 'dm' };
const ANNA = { rolle: 'spieler', spieler: { id: 'a1', name: 'Anna' } };

/** Ruft die Route wie der Server auf und liefert {status, daten} */
async function rufe(m, methode, sitzung, body) {
  let antwort;
  await m.wuerfeRoute({ method: methode, headers: {} }, null, 'Probe', sitzung, {
    send: (_res, status, daten) => (antwort = { status, daten }),
    readBody: async () => body,
  });
  return antwort;
}

let m = await modul();
let gewuerfelt = 0;

await fall('Wurf eintragen setzt Name, Zeit und Kennung', async () => {
  const r = await rufe(m, 'POST', ANNA, { ausdruck: '1W20+3', titel: 'Angriff' });
  assert.equal(r.status, 201);
  assert.equal(r.daten.ausdruck, '1w20+3');
  gewuerfelt = r.daten.summe;
  assert.ok(r.daten.summe >= 4 && r.daten.summe <= 23);
  assert.equal(r.daten.wer, 'Anna');
  assert.ok(r.daten.id && r.daten.zeit);
});

await fall('mitgeschicktes Ergebnis zählt nicht, der Server würfelt (P24)', async () => {
  const x = await modul();
  const wer = { rolle: 'spieler', spieler: { id: 'b2', name: 'Betrug' } };
  const antwort = [];
  for (let i = 0; i < 20; i++) antwort.push(await rufe(x, 'POST', wer, { ausdruck: '1w6', summe: 999, einzeln: '[999]', krit: 'erfolg', ergebnis: 'Schatz', karte: { ziele: [] } }));
  assert.ok(antwort.every((r) => r.daten.summe >= 1 && r.daten.summe <= 6 && r.daten.einzeln === `[${r.daten.summe}]`));
  assert.ok(antwort.every((r) => !('krit' in r.daten) && !('ergebnis' in r.daten) && !('karte' in r.daten)));
  assert.ok(new Set(antwort.map((r) => r.daten.summe)).size > 1, 'es wird wirklich gewürfelt');
  await assert.rejects(() => rufe(x, 'POST', wer, { ausdruck: 'Quatsch', summe: 5 }), /Würfelausdruck/);
  await rufe(x, 'DELETE', DM);
  await x.wuerfeSichern();
});

await fall('verdeckter Wurf der Spielleitung fehlt bei Spielern', async () => {
  await rufe(m, 'POST', DM, { ausdruck: '4', verdeckt: true });
  const dm = await rufe(m, 'GET', DM);
  const sp = await rufe(m, 'GET', ANNA);
  assert.equal(dm.daten.length, 2);
  assert.equal(sp.daten.length, 1);
});

await fall('Protokoll landet in .wuerfe.json', async () => {
  await m.wuerfeSichern();
  const roh = JSON.parse(await fs.readFile(datei, 'utf8'));
  assert.equal(roh.length, 2);
  assert.equal(roh[0].summe, 4); // neuester zuerst
});

await fall('nach dem Neustart sind die Würfe noch da', async () => {
  m = await modul();
  const dm = await rufe(m, 'GET', DM);
  assert.deepEqual(
    dm.daten.map((w) => w.summe),
    [4, gewuerfelt],
  );
});

await fall('neuer Wurf nach dem Neustart kommt vor die alten', async () => {
  m = await modul();
  m.wurfEintragen(null, 'Probe', DM, { ausdruck: '2W6', summe: 9 }); // vom Server selbst, vor dem ersten GET
  const dm = await rufe(m, 'GET', DM);
  assert.deepEqual(
    dm.daten.map((w) => w.summe),
    [9, 4, gewuerfelt],
  );
});

await fall('Spieler dürfen das Protokoll nicht leeren', async () => {
  await assert.rejects(() => rufe(m, 'DELETE', ANNA), /Spielleitung/);
});

await fall('Leeren durch die Spielleitung löscht die Datei', async () => {
  await rufe(m, 'DELETE', DM);
  await m.wuerfeSichern();
  await assert.rejects(() => fs.access(datei));
  m = await modul();
  assert.equal((await rufe(m, 'GET', DM)).daten.length, 0);
});

await fall('kaputte Datei: leeres Protokoll, kein Absturz', async () => {
  await fs.writeFile(datei, '{kaputt', 'utf8');
  m = await modul();
  const fehler = console.error;
  console.error = () => {};
  try {
    assert.equal((await rufe(m, 'GET', DM)).daten.length, 0);
  } finally {
    console.error = fehler;
  }
});

await fs.rm(tmp, { recursive: true, force: true });
if (!process.exitCode) console.log(`Wurfprotokoll: ${anzahl} Prüffälle bestanden`);
