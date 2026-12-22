// Prüffälle für die Gruppenkasse (P16): Umrechnen, Bezahlen mit Wechselgeld, Aufteilen mit Rest, Inventar, Rechte
// (src/gruppe.mjs) und die Route server/gruppe.mjs mit einer Wegwerf-Welt: Geben/Zurück mit Karten und Bogen,
// Rechte der Spieler je Einstellung. Aufruf: `npm run pruefen:gruppe`.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ygg-gruppe-'));
process.env.YGGDRASIL_DATA = tmp; // vor dem Laden des Speichers setzen (DATA_DIR wird beim Import gelesen)

const G = await import('../src/gruppe.mjs');
const { createWorld, saveDokument, saveCard, loadWorld } = await import('../server/store.mjs');
const { gruppeRoute, gruppeVorSpeichern } = await import('../server/gruppe.mjs');
const { eigenschaft } = await import('../src/bibliothek/gegenstandKarte.mjs');

let anzahl = 0;
const fehler = [];
async function fall(name, f) {
  try {
    await f();
    anzahl++;
  } catch (e) {
    fehler.push(name);
    console.error(`✗ ${name}\n  ${e.message}`);
    process.exitCode = 1;
  }
}
const m = (o) => ({ ...G.leereMuenzen(), ...o });

// ---------- Münzen ----------

await fall('Kurse 5e: 1 PM = 10 GM = 20 EP = 100 SP = 1000 KP', () => {
  assert.equal(G.wertKp(m({ pm: 1 })), 1000);
  assert.equal(G.wertKp(m({ gm: 10 })), G.wertKp(m({ ep: 20 })));
  assert.equal(G.wertKp(m({ sp: 100 })), 1000);
});

await fall('Umrechnen abwärts: 3 GM → 30 SP', () => {
  const r = G.umrechnen(m({ gm: 5 }), 'gm', 'sp', 3);
  assert.deepEqual(r.kasse, m({ gm: 2, sp: 30 }));
  assert.equal(r.erhalten, 30);
});

await fall('Umrechnen aufwärts mit Rest: 25 SP → 2 GM, 5 SP bleiben', () => {
  const r = G.umrechnen(m({ sp: 25 }), 'sp', 'gm', 25);
  assert.deepEqual(r.kasse, m({ sp: 5, gm: 2 }));
  assert.equal(r.verbraucht, 20);
});

await fall('Umrechnen EP: 3 EP → 1 GM (2 EP verbraucht), 1 EP → 5 SP', () => {
  assert.deepEqual(G.umrechnen(m({ ep: 3 }), 'ep', 'gm', 3).kasse, m({ ep: 1, gm: 1 }));
  assert.deepEqual(G.umrechnen(m({ ep: 1 }), 'ep', 'sp', 1).kasse, m({ sp: 5 }));
});

await fall('Umrechnen: zu wenig Münzen / keine ganze Münze → Fehler', () => {
  assert.ok(G.umrechnen(m({ sp: 5 }), 'sp', 'gm', 9).fehler);
  assert.ok(G.umrechnen(m({ sp: 9 }), 'sp', 'gm', 9).fehler);
  assert.ok(G.umrechnen(m({ sp: 9 }), 'sp', 'sp', 9).fehler);
});

await fall('Alles in Gold: Wert bleibt, keine EP', () => {
  const k = m({ kp: 123, sp: 47, ep: 3, gm: 2, pm: 1 });
  const z = G.zusammenfassen(k);
  assert.equal(G.wertKp(z), G.wertKp(k));
  assert.equal(z.ep, 0);
  assert.equal(z.pm, 0);
  assert.deepEqual(z, m({ gm: 19, sp: 4, kp: 3 })); // 1943 KP
});

await fall('Bezahlen direkt und mit Wechselgeld', () => {
  assert.deepEqual(G.bezahlen(m({ gm: 10, sp: 5 }), m({ gm: 3, sp: 2 })), m({ gm: 7, sp: 3 }));
  // 5 GM aus 1 PM: PM wird gewechselt, 5 GM kommen zurück
  assert.deepEqual(G.bezahlen(m({ pm: 1 }), m({ gm: 5 })), m({ gm: 5 }));
  // 1 SP aus 1 GM: 9 SP zurück
  assert.deepEqual(G.bezahlen(m({ gm: 1 }), m({ sp: 1 })), m({ sp: 9 }));
  // 1 GM aus 100 KP
  assert.deepEqual(G.bezahlen(m({ kp: 100 }), m({ gm: 1 })), m({}));
  assert.equal(G.bezahlen(m({ gm: 2 }), m({ gm: 3 })), null);
  const k = m({ kp: 7, sp: 3, gm: 4, pm: 2 });
  const b = m({ gm: 9, sp: 8 });
  assert.equal(G.wertKp(G.bezahlen(k, b)), G.wertKp(k) - G.wertKp(b));
});

await fall('Aufteilen Gold mit Rest: 100 GM auf 3 → je 33, 1 bleibt; andere Sorten bleiben', () => {
  const { anteil, rest } = G.aufteilen(m({ gm: 100, sp: 7 }), 3, 'gm');
  assert.deepEqual(anteil, m({ gm: 33 }));
  assert.deepEqual(rest, m({ gm: 1, sp: 7 }));
});

await fall('Aufteilen alle Sorten: je Sorte einzeln, Rest bleibt', () => {
  const { anteil, rest } = G.aufteilen(m({ gm: 10, sp: 7, kp: 2, pm: 1 }), 4, 'alle');
  assert.deepEqual(anteil, m({ gm: 2, sp: 1 }));
  assert.deepEqual(rest, m({ gm: 2, sp: 3, kp: 2, pm: 1 }));
  assert.equal(G.wertKp(anteil) * 4 + G.wertKp(rest), G.wertKp(m({ gm: 10, sp: 7, kp: 2, pm: 1 })));
});

await fall('Texte: Münzen und Werte lesen', () => {
  assert.equal(G.muenzText(m({ gm: 1500, sp: 5 })), '1.500 GM 5 SP');
  assert.equal(G.muenzText(m({})), '0 GM');
  assert.equal(G.wertLesen('ca. 4.000 GM'), 400000);
  assert.equal(G.wertLesen('2 GM 5 SP'), 250);
  assert.equal(G.wertLesen('unbezahlbar'), null);
  assert.equal(G.gewichtLesen('1,5 Pfd.'), 1.5);
});

// ---------- Inventar ----------

await fall('Inventar: gleicher Gegenstand am gleichen Platz zählt hoch, anderer Lagerort nicht', () => {
  let n = 0;
  const id = () => 'e' + ++n;
  let r = G.hinzufuegen([], { name: 'Fackel', menge: 3, gewicht: 1, wert: 1 }, id);
  r = G.hinzufuegen(r.inventar, { name: 'fackel', menge: 2, gewicht: 1, wert: 1 }, id);
  assert.equal(r.inventar.length, 1);
  assert.equal(r.inventar[0].menge, 5);
  r = G.hinzufuegen(r.inventar, { name: 'Fackel', menge: 1, gewicht: 1, wert: 1, lagerort: 'Wagen' }, id);
  assert.equal(r.inventar.length, 2);
  r = G.hinzufuegen(r.inventar, { name: 'Heiltrank', bib: { id: 'potion-of-healing', variante: 'normal' }, menge: 2, gewicht: 0.5, wert: 5000 }, id);
  r = G.hinzufuegen(r.inventar, { name: 'x', bib: { id: 'potion-of-healing', variante: 'normal' }, menge: 1 }, id);
  assert.equal(r.inventar.length, 3);
  assert.equal(r.inventar[2].menge, 3);
});

await fall('Inventar: Summen von Gewicht und Wert', () => {
  const s = G.summen([
    G.eintragNormal({ id: 'a', name: 'A', menge: 3, gewicht: 1.5, wert: 100 }),
    G.eintragNormal({ id: 'b', name: 'B', menge: 2, gewicht: null, wert: 25 }),
  ]);
  assert.deepEqual(s, { stueck: 5, gewicht: 4.5, wert: 350, ohneGewicht: 1, ohneWert: 0 });
});

// ---------- Rechte (Regel) ----------

await fall('Rechte: Spielleitung alles, „ansehen“ nichts', () => {
  for (const a of ['buchen', 'aufteilen', 'einstellung', 'entfernen']) assert.equal(G.darfAktion('dm', 'ansehen', a), null);
  for (const a of ['buchen', 'hinzu', 'geben']) assert.ok(G.darfAktion('spieler', 'ansehen', a, { eigen: true }));
});

await fall('Rechte: „buchen“ = Kasse und eigene Figur, nicht aufteilen/entfernen/fremde', () => {
  assert.equal(G.darfAktion('spieler', 'buchen', 'buchen'), null);
  assert.equal(G.darfAktion('spieler', 'buchen', 'auszahlen', { eigen: true }), null);
  assert.ok(G.darfAktion('spieler', 'buchen', 'auszahlen', { eigen: false }));
  assert.equal(G.darfAktion('spieler', 'buchen', 'geben', { eigen: true }), null);
  assert.ok(G.darfAktion('spieler', 'buchen', 'geben', { eigen: false }));
  assert.ok(G.darfAktion('spieler', 'buchen', 'aufteilen'));
  assert.ok(G.darfAktion('spieler', 'buchen', 'entfernen'));
  assert.equal(G.darfAktion('spieler', 'buchen', 'aendern', { felder: ['traeger', 'notiz'] }), null);
  assert.ok(G.darfAktion('spieler', 'buchen', 'aendern', { felder: ['menge'] }));
});

await fall('Rechte: „alles“ – aber nie Einstellung oder Einzahlen aus fremdem Bogen', () => {
  assert.equal(G.darfAktion('spieler', 'alles', 'aufteilen'), null);
  assert.equal(G.darfAktion('spieler', 'alles', 'geben', { eigen: false }), null);
  assert.ok(G.darfAktion('spieler', 'alles', 'einstellung'));
  assert.ok(G.darfAktion('spieler', 'alles', 'einzahlen', { eigen: false }));
  assert.equal(G.darfAktion('spieler', 'alles', 'einzahlen', { eigen: true }), null);
});

// ---------- Route mit Wegwerf-Welt ----------

const W = 'Pruefwelt';
await createWorld(W);
const bogenA = await saveDokument(W, { art: 'charakterbogen5e', titel: 'Aria', ordner: '', daten: { name: 'Aria', muenzen: { gm: 10 } } });
const bogenB = await saveDokument(W, { art: 'charakterbogen5e', titel: 'Brom', ordner: '', daten: { name: 'Brom', muenzen: {} } });
const bogenC = await saveDokument(W, { art: 'charakterbogen5e', titel: 'Cyra', ordner: '', daten: { name: 'Cyra' } });
const spielerA = { id: 'sa', name: 'Anna', schluessel: 'x1', charakter: bogenA.id };
const spielerB = { id: 'sb', name: 'Ben', schluessel: 'x2', charakter: bogenB.id };
await fs.writeFile(path.join(tmp, W, '.spieler.json'), JSON.stringify([spielerA, spielerB]));
const DM = { rolle: 'dm' };
const ANNA = { rolle: 'spieler', welt: W, spieler: spielerA };
const BEN = { rolle: 'spieler', welt: W, spieler: spielerB };

/** Ruft die Route wie der HTTP-Server; Fehler kommen als HttpError mit status */
async function rufe(wer, eingabe) {
  let antwort;
  const req = { method: eingabe ? 'POST' : 'GET', headers: {} };
  const url = new URL('http://x/api/welten/' + W + '/gruppe');
  await gruppeRoute(req, {}, W, wer, { send: (_res, status, daten) => (antwort = { status, daten }), readBody: async () => eingabe }, url);
  return antwort.daten;
}
async function verboten(wer, eingabe, status = 403) {
  try {
    await rufe(wer, eingabe);
  } catch (e) {
    assert.equal(e.status, status, `erwartet ${status}, bekam ${e.status}: ${e.message}`);
    return e.message;
  }
  assert.fail(`erwartet ${status}, aber erlaubt: ${JSON.stringify(eingabe)}`);
}
const bogenMuenzen = async (id) => G.muenzen((await loadWorld(W)).dokumente.find((d) => d.id === id).daten.muenzen);
const karten = async () => (await loadWorld(W)).cards.filter((c) => c.meta.typ === 'gegenstand');

await fall('Route: Spieler können keine Gruppenkasse anlegen, Spielleitung schon', async () => {
  await verboten(ANNA, { op: 'anlegen' });
  const s = await rufe(DM, { op: 'anlegen' });
  assert.equal(s.dok.titel, 'Gruppenkasse');
  assert.equal(s.daten.rechte, 'buchen');
  // Mitglieder ohne Einstellung = Bögen der Spieler
  assert.deepEqual(s.figuren.map((f) => f.name).sort(), ['Aria', 'Brom']);
});

await fall('Route: Einnahme, Ausgabe mit Wechselgeld, zu viel → 400, Verlauf mit Namen', async () => {
  let s = await rufe(ANNA, { op: 'buchen', art: 'einnahme', betrag: { pm: 1, gm: 2 }, text: 'Belohnung Bürgermeister' });
  assert.deepEqual(s.daten.kasse, m({ pm: 1, gm: 2 }));
  s = await rufe(BEN, { op: 'buchen', art: 'ausgabe', betrag: { gm: 5 }, text: 'Zimmer im Gasthaus' });
  assert.equal(G.wertKp(s.daten.kasse), 700);
  await verboten(BEN, { op: 'buchen', art: 'ausgabe', betrag: { pm: 5 } }, 400);
  const v = s.daten.verlauf;
  assert.equal(v.at(-2).wer, 'Anna');
  assert.equal(v.at(-1).wer, 'Ben');
  assert.equal(v.at(-1).text, 'Zimmer im Gasthaus');
  assert.equal(v.at(-1).vorzeichen, -1);
});

await fall('Route: Aufteilen nur mit Recht „alles“; Rest bleibt in der Kasse, Bögen bekommen den Anteil', async () => {
  await rufe(DM, { op: 'buchen', art: 'einnahme', betrag: { gm: 3 } }); // 10 GM in der Kasse (nach „alles in Gold“)
  await rufe(DM, { op: 'zusammenfassen' });
  await verboten(ANNA, { op: 'aufteilen', figuren: [bogenA.id, bogenB.id], art: 'gm' });
  await rufe(DM, { op: 'buchen', art: 'einnahme', betrag: { gm: 1 } }); // 11 GM
  const s = await rufe(DM, { op: 'aufteilen', figuren: [bogenA.id, bogenB.id], art: 'gm' });
  assert.equal(s.daten.kasse.gm, 1);
  assert.equal((await bogenMuenzen(bogenA.id)).gm, 15);
  assert.equal((await bogenMuenzen(bogenB.id)).gm, 5);
  // Cyra gehört nicht zur Gruppe
  await verboten(DM, { op: 'aufteilen', figuren: [bogenC.id], art: 'gm' }, 404);
});

await fall('Route: Einzahlen aus eigenem Bogen, nie aus fremdem; Auszahlen mit „buchen“ nur an sich selbst', async () => {
  let s = await rufe(ANNA, { op: 'einzahlen', figur: bogenA.id, betrag: { gm: 5 } });
  assert.equal(s.daten.kasse.gm, 6);
  assert.equal((await bogenMuenzen(bogenA.id)).gm, 10);
  await verboten(ANNA, { op: 'einzahlen', figur: bogenB.id, betrag: { gm: 1 } });
  await verboten(ANNA, { op: 'auszahlen', figur: bogenB.id, betrag: { gm: 1 } });
  s = await rufe(BEN, { op: 'auszahlen', figur: bogenB.id, betrag: { gm: 2 } });
  assert.equal(s.daten.kasse.gm, 4);
  assert.equal((await bogenMuenzen(bogenB.id)).gm, 7);
  await verboten(BEN, { op: 'einzahlen', figur: bogenB.id, betrag: { pm: 3 } }, 400);
  // Spieler sehen nur die Münzen der eigenen Figur
  assert.ok(s.figuren.find((f) => f.id === bogenB.id).muenzen);
  assert.equal(s.figuren.find((f) => f.id === bogenA.id).muenzen, undefined);
});

await fall('Route: Beute aus der Bibliothek + Münzen in einem Schritt', async () => {
  const s = await rufe(DM, {
    op: 'beute',
    text: 'Goblinlager',
    gegenstaende: [{ bib: { id: 'longsword' }, menge: 2 }, { bib: { id: 'potion-of-healing' }, menge: 3 }, { name: 'Silberner Kelch', menge: 1, wert: 2500, gewicht: 1 }],
    muenzen: { gm: 20, sp: 15 },
  });
  assert.equal(s.daten.kasse.gm, 24);
  assert.equal(s.daten.kasse.sp, 15);
  const schwert = s.daten.inventar.find((e) => e.bib?.id === 'longsword');
  assert.equal(schwert.menge, 2);
  assert.equal(schwert.wert, 1500); // 15 GM
  assert.equal(schwert.gewicht, 3);
  assert.ok(s.daten.inventar.find((e) => e.bib?.id === 'potion-of-healing'));
  assert.match(s.daten.verlauf.at(-1).text, /Goblinlager: 2 × .*3 × .*1 × Silberner Kelch/);
  const sum = G.summen(s.daten.inventar);
  assert.equal(sum.stueck, 6);
});

await fall('Route: Geben (Bibliothek) legt Karte mit Besitzer an und zählt beim zweiten Mal hoch', async () => {
  let s = await rufe(DM);
  const schwert = s.daten.inventar.find((e) => e.bib?.id === 'longsword');
  await verboten(ANNA, { op: 'geben', id: schwert.id, figur: bogenB.id, menge: 1 });
  s = await rufe(ANNA, { op: 'geben', id: schwert.id, figur: bogenA.id, menge: 1 });
  assert.equal(s.daten.inventar.find((e) => e.id === schwert.id).menge, 1);
  s = await rufe(ANNA, { op: 'geben', id: schwert.id, figur: bogenA.id });
  assert.equal(s.daten.inventar.find((e) => e.id === schwert.id), undefined);
  const k = (await karten()).filter((c) => eigenschaft(c.meta, 'Bibliothek') === 'srd:longsword');
  assert.equal(k.length, 1);
  assert.deepEqual(eigenschaft(k[0].meta, 'Besitzer'), ['Aria']);
  assert.equal(eigenschaft(k[0].meta, 'Anzahl'), '2');
  // Im Stand steht die Karte im Besitz der Figur
  assert.equal(s.figuren.find((f) => f.id === bogenA.id).besitz.find((b) => b.id === k[0].id).anzahl, 2);
});

await fall('Route: Zurück (Bibliothek) zählt die Karte herunter, zuletzt in den Papierkorb', async () => {
  const k = (await karten()).find((c) => eigenschaft(c.meta, 'Bibliothek') === 'srd:longsword');
  await verboten(BEN, { op: 'zurueck', figur: bogenA.id, karte: k.id, menge: 1 });
  let s = await rufe(ANNA, { op: 'zurueck', figur: bogenA.id, karte: k.id, menge: 1 });
  assert.equal(s.daten.inventar.find((e) => e.bib?.id === 'longsword').menge, 1);
  assert.equal(eigenschaft((await karten()).find((c) => c.id === k.id).meta, 'Anzahl'), '1');
  s = await rufe(ANNA, { op: 'zurueck', figur: bogenA.id, karte: k.id });
  assert.equal(s.daten.inventar.find((e) => e.bib?.id === 'longsword').menge, 2);
  assert.equal((await karten()).find((c) => c.id === k.id), undefined);
});

await fall('Route: Freier Gegenstand – Geben macht eine Karte, Zurück verknüpft sie mit der Gruppe', async () => {
  let s = await rufe(DM);
  const kelch = s.daten.inventar.find((e) => e.name === 'Silberner Kelch');
  s = await rufe(BEN, { op: 'geben', id: kelch.id, figur: bogenB.id });
  const k = (await karten()).find((c) => c.meta.titel === 'Silberner Kelch');
  assert.deepEqual(eigenschaft(k.meta, 'Besitzer'), ['Brom']);
  assert.equal(eigenschaft(k.meta, 'Wert'), '25 GM');
  s = await rufe(BEN, { op: 'zurueck', figur: bogenB.id, karte: k.id });
  const zeile = s.daten.inventar.find((e) => e.karte === k.id);
  assert.ok(zeile, 'Zeile mit Karte');
  assert.equal(zeile.wert, 2500);
  assert.deepEqual(eigenschaft((await karten()).find((c) => c.id === k.id).meta, 'Besitzer'), []);
  // erneut geben: dieselbe Karte bekommt den Besitzer
  s = await rufe(DM, { op: 'geben', id: zeile.id, figur: bogenA.id });
  assert.deepEqual(eigenschaft((await karten()).find((c) => c.id === k.id).meta, 'Besitzer'), ['Aria']);
  assert.equal((await karten()).filter((c) => c.meta.titel === 'Silberner Kelch').length, 1);
});

await fall('Route: Rechte „ansehen“ sperrt Spieler, nur Spielleitung stellt ein', async () => {
  await verboten(ANNA, { op: 'einstellung', rechte: 'alles' });
  await rufe(DM, { op: 'einstellung', rechte: 'ansehen' });
  await verboten(ANNA, { op: 'buchen', art: 'einnahme', betrag: { gm: 1 } });
  const s = await rufe(ANNA);
  assert.equal(s.recht, 'ansehen');
  assert.ok(s.daten.kasse);
  await rufe(DM, { op: 'einstellung', rechte: 'buchen' });
});

await fall('Route: „buchen“ darf Träger ändern, nicht Menge; „alles“ darf entfernen', async () => {
  let s = await rufe(DM);
  const trank = s.daten.inventar.find((e) => e.bib?.id === 'potion-of-healing');
  s = await rufe(ANNA, { op: 'aendern', id: trank.id, teil: { traeger: 'Aria', lagerort: 'Gürteltasche' } });
  assert.equal(s.daten.inventar.find((e) => e.id === trank.id).traeger, 'Aria');
  await verboten(ANNA, { op: 'aendern', id: trank.id, teil: { menge: 99 } });
  await verboten(ANNA, { op: 'entfernen', id: trank.id });
  await rufe(DM, { op: 'einstellung', rechte: 'alles' });
  s = await rufe(ANNA, { op: 'entfernen', id: trank.id });
  assert.equal(s.daten.inventar.find((e) => e.id === trank.id), undefined);
  assert.equal(s.daten.verlauf.at(-1).wer, 'Anna');
});

await fall('Route: verborgene Gruppenkasse ist für Spieler weg; Mitglieder einstellbar', async () => {
  let s = await rufe(DM, { op: 'einstellung', mitglieder: [bogenA.id, bogenC.id] });
  assert.deepEqual(s.figuren.map((f) => f.name).sort(), ['Aria', 'Cyra']);
  // Ben ist kein Mitglied mehr, seine eigene Figur zählt für ihn trotzdem
  s = await rufe(BEN);
  assert.ok(s.figuren.some((f) => f.id === bogenB.id && f.eigen));
  const dok = (await loadWorld(W)).dokumente.find((d) => d.art === 'gruppenkasse');
  await saveDokument(W, { ...dok, verborgen: true });
  s = await rufe(ANNA);
  assert.equal(s.dok, null);
  await verboten(ANNA, { op: 'buchen', art: 'einnahme', betrag: { gm: 1 } }, 404);
});

await fall('Speichern über …/dokumente lässt den Inhalt unverändert (nur Titel/Merker)', async () => {
  const dok = (await loadWorld(W)).dokumente.find((d) => d.art === 'gruppenkasse');
  const neu = await gruppeVorSpeichern(W, { ...dok, verborgen: false, daten: { kasse: { gm: 99999 } } });
  assert.deepEqual(neu.daten, dok.daten);
  assert.equal(neu.verborgen, false);
});

await fs.rm(tmp, { recursive: true, force: true });
if (fehler.length) console.error(`${fehler.length} Prüffälle fehlgeschlagen`);
else console.log(`✓ ${anzahl} Prüffälle Gruppenkasse bestanden`);
