// Prüffälle für den Versionsverlauf (P11): Ablage, Zusammenfassen, Begrenzen, Umziehen, Aufräumen und Diff.
// Aufruf: `npm run pruefen:versionen` (Node ≥ 23 lädt .ts-Dateien ohne Build-Schritt).
// Arbeitet in einem eigenen Ordner unter dem Temp-Verzeichnis, nie mit welten/.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ygg-versionen-'));
process.env.YGGDRASIL_DATA = tmp; // vor dem Laden des Speichers setzen (DATA_DIR wird beim Import gelesen)
const store = await import('../server/store.mjs');
const v = await import('../server/versionen.mjs');
const af = await import('../server/arbeitsflaeche.mjs');
const { zeilenDiff, diffZaehlen, diffKuerzen } = await import('../src/versionen.ts');

let anzahl = 0;
async function fall(name, f) {
  try {
    await f();
    anzahl++;
  } catch (e) {
    console.error(`✗ ${name}\n  ${e.stack || e.message}`);
    process.exitCode = 1;
  }
}

const W = 'Pruefwelt';
await store.createWorld(W);
const liste = (art, id) => v.versionenListe(W, art, id);
const T0 = Date.parse('2026-12-15T10:00:00.000Z');
const MIN = 60 * 1000;

// ---------- Ablage und Zusammenfassen ----------

await fall('Neue Karte legt keine Version an, erste Änderung schon', async () => {
  const c = await store.saveCard(W, { ordner: 'orte', meta: { titel: 'Burg', typ: 'ort' }, text: 'eins' });
  assert.equal(c.id, 'orte/burg');
  assert.equal((await liste('karte', c.id)).length, 0);
  await store.saveCard(W, { ...c, text: 'zwei' });
  const l = await liste('karte', c.id);
  assert.equal(l.length, 1);
  const roh = await v.versionLesen(W, 'karte', c.id, l[0].name);
  assert.match(roh, /\beins\b/);
  assert.equal(l[0].titel, 'Burg');
});

await fall('Speichern ohne Änderung legt keine Version an', async () => {
  const c = (await store.loadWorld(W)).cards.find((x) => x.id === 'orte/burg');
  await store.saveCard(W, c, { versionErzwingen: true });
  assert.equal((await liste('karte', 'orte/burg')).length, 1);
});

await fall('Schnelle Speicherungen werden zusammengefasst (Zeit fest vorgegeben)', async () => {
  const id = 'zeitprobe';
  assert.equal(await v.versionAblegen(W, 'karte', id, 'A', { jetzt: T0 }), v.stempel(T0) + '.md');
  assert.equal(await v.versionAblegen(W, 'karte', id, 'B', { jetzt: T0 + 1 * MIN }), null, 'innerhalb 5 Minuten');
  assert.equal(await v.versionAblegen(W, 'karte', id, 'C', { jetzt: T0 + 4 * MIN }), null);
  assert.ok(await v.versionAblegen(W, 'karte', id, 'D', { jetzt: T0 + 5 * MIN }), 'nach 5 Minuten wieder');
  assert.ok(await v.versionAblegen(W, 'karte', id, 'E', { jetzt: T0 + 6 * MIN, erzwingen: true }), 'erzwungen trotz kurzer Zeit');
  assert.equal(await v.versionAblegen(W, 'karte', id, 'E', { jetzt: T0 + 20 * MIN }), null, 'gleicher Inhalt wie die jüngste');
  const l = await liste('karte', id);
  assert.deepEqual(
    await Promise.all(l.map((x) => v.versionLesen(W, 'karte', id, x.name))),
    ['E', 'D', 'A'],
    'neueste zuerst',
  );
  assert.equal(l[0].zeit, new Date(T0 + 6 * MIN).toISOString());
});

await fall('Erzwungen in derselben Millisekunde: zweite Datei, Reihenfolge bleibt', async () => {
  const id = 'gleichzeitig';
  await v.versionAblegen(W, 'karte', id, 'X', { jetzt: T0 });
  await v.versionAblegen(W, 'karte', id, 'Y', { jetzt: T0, erzwingen: true });
  const l = await liste('karte', id);
  assert.equal(l.length, 2);
  assert.equal(await v.versionLesen(W, 'karte', id, l[0].name), 'Y');
});

await fall('Höchstens 50 Versionen je Eintrag, die ältesten fallen weg', async () => {
  const id = 'viele';
  for (let i = 0; i < 55; i++) await v.versionAblegen(W, 'karte', id, 'Fassung ' + i, { jetzt: T0 + i * 10 * MIN });
  const l = await liste('karte', id);
  assert.equal(l.length, v.MAX_VERSIONEN);
  assert.equal(await v.versionLesen(W, 'karte', id, l.at(-1).name), 'Fassung 5');
  assert.equal(await v.versionLesen(W, 'karte', id, l[0].name), 'Fassung 54');
});

// ---------- Umbenennen, Verschieben, Papierkorb ----------

await fall('Umbenennen einer Karte nimmt den Verlauf mit', async () => {
  const c = (await store.loadWorld(W)).cards.find((x) => x.id === 'orte/burg');
  const neu = await store.saveCard(W, { ...c, meta: { ...c.meta, titel: 'Feste' } }, { versionErzwingen: true });
  assert.equal(neu.id, 'orte/feste');
  assert.equal((await liste('karte', 'orte/burg')).length, 0);
  assert.equal((await liste('karte', 'orte/feste')).length, 2);
});

await fall('Ordner umbenennen nimmt die Verläufe darin mit, nicht den der gleichnamigen Karte daneben', async () => {
  const daneben = await store.saveCard(W, { ordner: '', meta: { titel: 'Orte', typ: 'notiz' }, text: '1' });
  assert.equal(daneben.id, 'orte');
  await store.saveCard(W, { ...daneben, text: '2' });
  await af.ordnerUmbenennen(W, 'orte', 'gebiete');
  assert.equal((await liste('karte', 'gebiete/feste')).length, 2);
  assert.equal((await liste('karte', 'orte/feste')).length, 0);
  assert.equal((await liste('karte', 'orte')).length, 1, 'Karte „orte“ behält ihren Verlauf');
});

await fall('Löschen in den Papierkorb behält den Verlauf, Wiederherstellen findet ihn wieder', async () => {
  const { papierkorb } = await store.deleteCard(W, 'gebiete/feste');
  assert.equal((await liste('karte', 'gebiete/feste')).length, 2);
  const r = await af.wiederherstellen(W, papierkorb);
  assert.equal(r.id, 'gebiete/feste');
  assert.equal((await liste('karte', r.id)).length, 2);
});

await fall('Endgültiges Löschen räumt den Verlauf weg', async () => {
  const { papierkorb } = await store.deleteCard(W, 'gebiete/feste');
  await af.endgueltigLoeschen(W, papierkorb);
  assert.equal((await liste('karte', 'gebiete/feste')).length, 0);
  // Papierkorb leeren: auch der Verlauf gelöschter Ordner
  const d = await store.saveDokument(W, { art: 'notizen', titel: 'Plan', ordner: 'gebiete', daten: { text: 'a' } });
  await store.saveDokument(W, { ...d, daten: { text: 'b' } });
  assert.equal((await liste('dokument', d.id)).length, 1);
  await af.ordnerLoeschen(W, 'gebiete');
  assert.equal((await liste('dokument', d.id)).length, 1, 'im Papierkorb bleibt er');
  await af.endgueltigLoeschen(W);
  assert.equal((await liste('dokument', d.id)).length, 0);
});

await fall('Werkzeug-Dokumente: Version, Umbenennen, Deuten', async () => {
  const d = await store.saveDokument(W, { art: 'notizen', titel: 'Liste', ordner: '', daten: { text: 'alt' } });
  await store.saveDokument(W, { ...d, daten: { text: 'neu' } });
  const neu = await store.saveDokument(W, { ...d, titel: 'Liste 2', daten: { text: 'neu' } }, { versionErzwingen: true });
  assert.equal(neu.id, 'liste-2');
  const l = await liste('dokument', 'liste-2');
  assert.equal(l.length, 2);
  const aelteste = v.versionDeuten('dokument', await v.versionLesen(W, 'dokument', 'liste-2', l.at(-1).name));
  assert.deepEqual(aelteste.daten, { text: 'alt' });
  assert.equal(l[0].titel, 'Liste');
});

await fall('Ungültige Versionsnamen werden abgelehnt', async () => {
  await assert.rejects(() => v.versionLesen(W, 'karte', 'orte', '../index.json'), /Ungültige Version/);
  await assert.rejects(() => v.versionLesen(W, 'karte', 'orte', 'x.md'), /Ungültige Version/);
  await assert.rejects(() => v.versionenListe(W, 'bild', 'orte'), /Art muss/);
});

// ---------- Diff ----------

const kurz = (d) => d.map((z) => (z.art === 'gleich' ? ' ' : z.art === 'weg' ? '-' : '+') + z.text).join('|');

await fall('Diff: gleich, eingefügt, entfernt, geändert', () => {
  assert.equal(kurz(zeilenDiff('a\nb\nc', 'a\nb\nc')), ' a| b| c');
  assert.equal(kurz(zeilenDiff('a\nc', 'a\nb\nc')), ' a|+b| c');
  assert.equal(kurz(zeilenDiff('a\nb\nc', 'a\nc')), ' a|-b| c');
  assert.equal(kurz(zeilenDiff('a\nb\nc', 'a\nB\nc')), ' a|-b|+B| c');
  assert.equal(kurz(zeilenDiff('', 'x')), '+x');
  assert.equal(kurz(zeilenDiff('x\n', '')), '-x');
  assert.equal(kurz(zeilenDiff('a\r\nb\r\n', 'a\nb')), ' a| b', 'Zeilenenden egal');
});

await fall('Diff: längste gemeinsame Teilfolge und Zeilennummern', () => {
  const d = zeilenDiff('x\na\nb\nc\ny', 'a\nq\nb\nc\nz');
  assert.equal(kurz(d), '-x| a|+q| b| c|-y|+z');
  assert.deepEqual(diffZaehlen(d), { weg: 2, neu: 2 });
  const c = d.find((z) => z.text === 'c');
  assert.deepEqual([c.a, c.b], [4, 4]);
  const q = d.find((z) => z.text === 'q');
  assert.equal(q.a, undefined);
  assert.equal(q.b, 2);
});

await fall('Diff: sehr große Unterschiede fallen auf „alles weg, alles neu“ zurück', () => {
  const alt = Array.from({ length: 2100 }, (_, i) => 'a' + i).join('\n');
  const neu = Array.from({ length: 2100 }, (_, i) => 'b' + i).join('\n');
  const d = zeilenDiff('kopf\n' + alt + '\nfuss', 'kopf\n' + neu + '\nfuss');
  assert.deepEqual(diffZaehlen(d), { weg: 2100, neu: 2100 });
  assert.equal(d[0].text, 'kopf');
  assert.equal(d.at(-1).text, 'fuss');
});

await fall('Diff kürzen: Kontext um Änderungen, Rest zusammengefasst', () => {
  const alt = Array.from({ length: 20 }, (_, i) => 'z' + i).join('\n');
  const neu = alt.replace('z10', 'Z10');
  const st = diffKuerzen(zeilenDiff(alt, neu), 2);
  assert.deepEqual(st[0], { art: 'ausgelassen', anzahl: 8 });
  assert.equal(st.filter((s) => s.art === 'zeile').length, 6); // z8 z9 -z10 +Z10 z11 z12
  assert.deepEqual(st.at(-1), { art: 'ausgelassen', anzahl: 7 });
  assert.deepEqual(diffKuerzen(zeilenDiff('a', 'a')), [{ art: 'ausgelassen', anzahl: 1 }]);
});

await fs.rm(tmp, { recursive: true, force: true });
console.log(process.exitCode ? 'Versionsverlauf: Fehler.' : `Versionsverlauf: ${anzahl} Prüffälle bestanden.`);
