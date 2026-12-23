// Prüffälle für Dächer und Stockwerke (P12, src/stockwerke.ts): alte Karten, Ansicht je Ebene und Zurückschreiben,
// Sicht und Licht getrennt je Ebene, erkundete Felder je Ebene, Treppen (Regel und Server), Türen je Ebene,
// Dächer ausblenden, „nur DM“, Abstand über Ebenen und Flughöhe, Ziele auf anderen Ebenen, Ebene entfernen.
// Aufruf: `npm run pruefen:ebenen` (Node ≥ 23 lädt .ts-Dateien ohne Build-Schritt; Server-Fälle in einem frischen Datenordner).
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { hexSchluessel, hexZuPixel, kantenMitte, kartenLayout, versatzZuHex } from '../src/hex.ts';
import { stempelArt } from '../src/stempel.ts';
import { beleuchtung, sichtFelder } from '../src/sicht.ts';
import { sperrStrecken } from '../src/mauern.ts';
import { ohneNurDm } from '../src/sichtbarkeit.mjs';
import { kartenDinge, zielAbstand } from '../src/zielen.ts';
import {
  aufEbene,
  aufStock,
  dachGesehen,
  dachOffen,
  daecherDaten,
  erkundetSchluessel,
  stockDarunter,
  stockEntfernen,
  stockListe,
  stockVon,
  stockwerkeDaten,
  treppenBei,
  treppenDaten,
  treppenZugErlaubt,
  verdeckteFelder,
  vonStock,
} from '../src/stockwerke.ts';

const L = kartenLayout(30);
const FELD_PX = 30 * Math.sqrt(3);
let anzahl = 0;
const faelle = [];
const fall = (name, f) => faelle.push([name, f]);
const mitte = (spalte, zeile) => {
  const p = hexZuPixel(versatzZuHex(spalte, zeile), L);
  return { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 };
};
const feld = (spalte, zeile) => hexSchluessel(versatzZuHex(spalte, zeile));
/** Senkrechte Mauer quer über die Karte zwischen Spalte s und s+1 */
const mauerZwischen = (s, extra = {}) => {
  const a = mitte(s, 0);
  const b = mitte(s + 1, 0);
  const x = (a.x + b.x) / 2;
  return { id: 'm' + s + (extra.stock ?? ''), art: 'mauer', punkte: [{ x, y: -50 }, { x, y: 2000 }], ...extra };
};

/** Turm: Erdgeschoss mit Mauer, 1. OG (+10 ft) ohne; Treppe von (2,2) nach (2,2) oben */
function turm() {
  return {
    breite: 12,
    hoehe: 8,
    boden: '#d9cfbf',
    bodenKacheln: { [feld(1, 1)]: 'stein' },
    grundlicht: 'hell',
    sicht: true,
    erkundetStand: 0,
    erkundet: ['0,0', 'og|1,1'],
    stockwerke: [
      { id: 'eg', name: 'Erdgeschoss', hoehe: 0 },
      { id: 'og', name: '1. OG', hoehe: 10, boden: '', kacheln: { [feld(2, 2)]: 'holz' } },
    ],
    stempel: [
      { id: 's1', art: 'tisch', x: 10, y: 10, drehung: 0, skala: 1, ebene: 'einrichtung' },
      { id: 's2', art: 'gegner', x: mitte(5, 2).x, y: mitte(5, 2).y, drehung: 0, skala: 1, ebene: 'gegner', stock: 'og' },
    ],
    mauern: [mauerZwischen(4)],
    lichter: [{ id: 'l1', art: 'fackel', ...mitte(2, 2), hell: 20, daemmrig: 40, an: true }],
    figuren: [
      { id: 'f1', name: 'Ada', ...mitte(2, 2), groesse: 1, farbe: '#000', spieler: 'p1' },
      { id: 'f2', name: 'Bo', ...mitte(1, 2), groesse: 1, farbe: '#000', spieler: 'p2', stock: 'og' },
    ],
    treppen: [{ id: 't1', art: 'treppe', a: { stock: 'eg', ...mitte(2, 2) }, b: { stock: 'og', ...mitte(2, 2) } }],
    daecher: [],
    marken: {},
  };
}

// ---------- Alte Karten ----------
fall('Alte Karte ohne Stockwerke: eine Ebene „Erdgeschoss“, Ansicht = Karte, Zurückschreiben ändert nichts', () => {
  const alt = { breite: 10, hoehe: 8, boden: '#d9cfbf', stempel: [{ id: 'a', art: 'tisch', x: 1, y: 2, drehung: 0, skala: 1, ebene: 'boden' }], mauern: [], figuren: [], lichter: [], erkundet: ['1,2'] };
  assert.deepEqual(stockListe(alt).map((s) => [s.id, s.name, s.hoehe]), [['eg', 'Erdgeschoss', 0]]);
  const v = aufStock(alt);
  assert.equal(v.stockAnsicht, 'eg');
  assert.deepEqual(v.stempel, alt.stempel);
  assert.deepEqual(v.erkundet, ['1,2']);
  assert.equal(v.boden, alt.boden);
  assert.equal(vonStock(alt, v), alt, 'unveränderte Ansicht → dieselben Daten');
  // Neuer Stempel auf der einzigen Ebene bekommt kein `stock`
  const n = vonStock(alt, { ...v, stempel: [...v.stempel, { id: 'b', art: 'kiste', x: 0, y: 0, drehung: 0, skala: 1, ebene: 'boden' }] });
  assert.equal(n.stockAnsicht, undefined);
  assert.equal(n.stempel.length, 2);
  assert.ok(n.stempel.every((s) => !('stock' in s)));
  assert.deepEqual(n.erkundet, ['1,2']);
  assert.deepEqual(stockwerkeDaten(undefined), [{ id: 'eg', name: 'Erdgeschoss', hoehe: 0 }]);
});

// ---------- Ansicht je Ebene ----------
fall('Ansicht 1. OG: nur Dinge dieser Ebene, eigener Boden; Rückschreiben trägt die Ebene ein', () => {
  const d = turm();
  const og = aufStock(d, 'og');
  assert.deepEqual(og.stempel.map((s) => s.id), ['s2']);
  assert.deepEqual(og.figuren.map((f) => f.id), ['f2']);
  assert.deepEqual(og.mauern, []);
  assert.deepEqual(og.lichter, []);
  assert.equal(og.boden, '');
  assert.deepEqual(og.bodenKacheln, { [feld(2, 2)]: 'holz' });
  assert.deepEqual(og.erkundet, ['1,1']);
  assert.equal(aufStock(d, 'og'), og, 'gleiche Eingabe → dasselbe Objekt');
  assert.equal(aufStock(og, 'eg'), og, 'eine Ansicht bleibt ihre Ansicht');
  const eg = aufStock(d, 'eg');
  assert.deepEqual(eg.stempel.map((s) => s.id), ['s1']);
  assert.deepEqual(eg.bodenKacheln, d.bodenKacheln);
  // Mauer und Bodenfeld im OG setzen
  const n = vonStock(d, { ...og, mauern: [mauerZwischen(7)], bodenKacheln: { ...og.bodenKacheln, [feld(3, 3)]: 'holz' } }, 'og');
  assert.equal(n.mauern.length, 2);
  assert.equal(n.mauern.find((m) => m.id === 'm7').stock, 'og');
  assert.equal(n.stempel, d.stempel, 'unveränderte Listen bleiben dieselben');
  assert.deepEqual(n.bodenKacheln, d.bodenKacheln, 'Boden der Grundebene unverändert');
  assert.equal(Object.keys(n.stockwerke[1].kacheln).length, 2);
  // Ausdrücklich eine andere Ebene setzen = wechseln (Treppe)
  const w = vonStock(d, { ...og, figuren: og.figuren.map((f) => ({ ...f, stock: 'eg' })) }, 'og');
  assert.equal(stockVon(w.figuren.find((f) => f.id === 'f2'), stockListe(w)), 'eg');
  assert.ok(!('stock' in w.figuren.find((f) => f.id === 'f2')), 'Grundebene ohne `stock`');
  assert.equal(stockDarunter(stockListe(d), 'og').id, 'eg');
  assert.equal(stockDarunter(stockListe(d), 'eg'), null);
});

// ---------- Sicht ----------
fall('Sicht getrennt je Ebene: Mauer des Erdgeschosses sperrt nur dort, Licht leuchtet nur auf seiner Ebene', () => {
  const d = { ...turm(), grundlicht: 'hell' };
  const sicht = (s, auge) => {
    const v = aufStock(d, s);
    const k = { breite: v.breite, hoehe: v.hoehe, layout: L, grundlicht: v.grundlicht, waende: sperrStrecken(v, stempelArt, FELD_PX).sicht, lichter: [] };
    return sichtFelder(k, [{ ...auge, dunkelsicht: 0 }]);
  };
  const hinter = feld(7, 2);
  assert.ok(!sicht('eg', mitte(2, 2)).has(hinter), 'EG: hinter der Mauer nicht sichtbar');
  assert.ok(sicht('og', mitte(2, 2)).has(hinter), 'OG: dieselbe Stelle frei (Mauer gehört zum EG)');
  // Dunkel: die Fackel im EG beleuchtet das OG nicht
  const dunkel = { ...turm(), grundlicht: 'dunkel' };
  const licht = (s) => {
    const v = aufStock(dunkel, s);
    return beleuchtung({ breite: v.breite, hoehe: v.hoehe, layout: L, grundlicht: 'dunkel', waende: [], lichter: v.lichter.map((l) => ({ x: l.x, y: l.y, hell: l.hell, daemmrig: l.daemmrig })) });
  };
  assert.equal(licht('eg').get(feld(2, 2)), 2);
  assert.equal(licht('og').size, 0);
});

fall('Erkundet je Ebene: „<stock>|q,r“, Ansicht ohne Vorsilbe, Zurücksetzen leert alle Ebenen', () => {
  const d = turm();
  const og = aufStock(d, 'og');
  const n = vonStock(d, { ...og, erkundet: [...og.erkundet, '5,5'] }, 'og');
  assert.deepEqual(n.erkundet.sort(), ['0,0', 'og|1,1', 'og|5,5'].sort());
  assert.equal(erkundetSchluessel('eg', 'eg', '3,4'), '3,4');
  assert.equal(erkundetSchluessel('og', 'eg', '3,4'), 'og|3,4');
  const weg = vonStock(d, { ...aufStock(d, 'eg'), erkundet: [], erkundetStand: 1 }, 'eg');
  assert.deepEqual(weg.erkundet, []);
  assert.equal(weg.erkundetStand, 1);
});

// ---------- Treppen ----------
fall('Treppe: nur zwischen den verbundenen Feldern, in beide Richtungen', () => {
  const t = turm().treppen;
  assert.ok(treppenZugErlaubt(t, { stock: 'eg', ...mitte(2, 2) }, { stock: 'og', ...mitte(2, 2) }, L));
  assert.ok(treppenZugErlaubt(t, { stock: 'og', ...mitte(2, 2) }, { stock: 'eg', ...mitte(2, 2) }, L));
  assert.ok(!treppenZugErlaubt(t, { stock: 'eg', ...mitte(3, 2) }, { stock: 'og', ...mitte(2, 2) }, L), 'nicht auf dem Treppenfeld');
  assert.ok(!treppenZugErlaubt(t, { stock: 'eg', ...mitte(2, 2) }, { stock: 'og', ...mitte(4, 4) }, L), 'falsches Zielfeld');
  assert.ok(!treppenZugErlaubt(t, { stock: 'eg', ...mitte(2, 2) }, { stock: 'eg', ...mitte(2, 2) }, L), 'gleiche Ebene');
  assert.equal(treppenBei(t, 'og', { x: mitte(2, 2).x + 5, y: mitte(2, 2).y - 4 }, L).length, 1, 'irgendwo im Feld');
  // Bereinigen: Enden auf unbekannten oder gleichen Ebenen fallen weg
  const liste = stockListe(turm());
  assert.equal(treppenDaten([...t, { id: 'x', a: { stock: 'eg', x: 1, y: 1 }, b: { stock: 'eg', x: 2, y: 2 } }, { id: 'y', a: { stock: 'eg', x: 1, y: 1 }, b: { stock: 'dach', x: 2, y: 2 } }], liste).length, 1);
});

// ---------- Dächer ----------
fall('Dach: offen, sobald eine eigene Figur darunter steht; Felder darunter sonst verdeckt', () => {
  const dach = daecherDaten([{ id: 'd1', felder: [feld(1, 1), feld(2, 1), feld(2, 2), 'kaputt'], art: 'ziegel' }])[0];
  assert.equal(dach.felder.length, 3);
  assert.ok(dachOffen(dach, [mitte(2, 2)], L));
  assert.ok(!dachOffen(dach, [mitte(6, 6)], L));
  assert.ok(!dachOffen(dach, [], L), 'ohne Figur geschlossen');
  const zu = verdeckteFelder([dach], () => false);
  assert.ok(zu.has(feld(2, 1)) && zu.size === 3);
  assert.equal(verdeckteFelder([dach], () => true).size, 0);
  // Von außen sichtbar, sobald ein Nachbarfeld gesehen ist (die Mauern unter dem Dachrand sperren sonst den Blick)
  assert.ok(dachGesehen(dach, new Set([feld(3, 1)])));
  assert.ok(!dachGesehen(dach, new Set([feld(8, 8)])));
  // Figuren anderer Ebenen öffnen das Dach nicht: die Ansicht der Ebene liefert nur ihre Figuren
  const d = { ...turm(), daecher: [{ ...dach, stock: 'og' }] };
  const og = aufStock(d, 'og');
  const eigene = og.figuren.filter((f) => f.spieler === 'p1');
  assert.equal(og.daecher.length, 1);
  assert.ok(!dachOffen(og.daecher[0], eigene, L), 'Ada steht im EG unter derselben Stelle');
});

fall('„Nur DM“: geheime Treppen und Dächer erreichen Spieler nicht', () => {
  const d = { ...turm(), ebenen: [{ id: 'boden', name: 'Boden', sichtbar: true }], treppen: [...turm().treppen, { id: 't2', art: 'leiter', nurDm: true, a: { stock: 'eg', x: 1, y: 1 }, b: { stock: 'og', x: 1, y: 1 } }], daecher: [{ id: 'd1', felder: ['1,1'], art: 'stroh', nurDm: true }, { id: 'd2', felder: ['2,1'], art: 'stroh' }] };
  const s = ohneNurDm(d);
  assert.deepEqual(s.treppen.map((t) => t.id), ['t1']);
  assert.deepEqual(s.daecher.map((x) => x.id), ['d2']);
  assert.equal(s.stockwerke.length, 2);
});

// ---------- Abstand ----------
fall('Abstand über Ebenen: Ebenenhöhe + Flughöhe, größerer Wert aus waagerecht und senkrecht', () => {
  const d = { ...turm(), marken: { f1: { hoehe: 30 } } };
  const dinge = kartenDinge(d);
  const ada = dinge.find((x) => x.id === 'f1');
  const bo = dinge.find((x) => x.id === 'f2');
  assert.equal(ada.z, 30);
  assert.equal(bo.z, 10);
  assert.equal(bo.stock, 'og');
  // Bo steht ein Feld neben Ada: waagerecht 5 ft, senkrecht 20 ft
  assert.equal(zielAbstand(ada, bo, L), 20);
  assert.equal(zielAbstand({ ...ada, z: 0 }, { ...bo, z: 0 }, L), 5, 'ohne Höhe wie bisher');
  assert.equal(zielAbstand({ id: 'a', x: mitte(0, 0).x, y: mitte(0, 0).y, n: 1, z: 0 }, { id: 'b', x: mitte(6, 0).x, y: mitte(6, 0).y, n: 1, z: 10 }, L), 30, 'waagerecht größer');
});

fall('Ebene entfernen: alles darauf, Treppen und erkundete Felder dorthin fallen weg', () => {
  const d = turm();
  const n = stockEntfernen(d, 'og');
  assert.deepEqual(n.stockwerke.map((s) => s.id), ['eg']);
  assert.deepEqual(n.stempel.map((s) => s.id), ['s1']);
  assert.deepEqual(n.figuren.map((f) => f.id), ['f1']);
  assert.deepEqual(n.treppen, []);
  assert.deepEqual(n.erkundet, ['0,0']);
  // Die erste entfernen: die nächste wird Grundebene und bringt ihren Boden mit
  const m = stockEntfernen(d, 'eg');
  assert.deepEqual(m.stockwerke, [{ id: 'og', name: '1. OG', hoehe: 10 }]);
  assert.deepEqual(m.bodenKacheln, { [feld(2, 2)]: 'holz' });
  assert.equal(m.boden, d.boden, 'durchsichtiger Boden → bisheriger Grundboden');
  assert.deepEqual(m.figuren.map((f) => [f.id, 'stock' in f]), [['f2', false]]);
  assert.deepEqual(m.erkundet, ['1,1']);
  assert.equal(stockEntfernen({ stockwerke: [{ id: 'eg' }] }, 'eg').stockwerke.length, 1, 'die letzte bleibt');
});

// ---------- Server ----------
async function serverFaelle() {
  const daten = await fs.mkdtemp(path.join(os.tmpdir(), 'ygg-ebenen-'));
  process.env.YGGDRASIL_DATA = daten;
  const store = await import('../server/store.mjs');
  const { spielerZug, spielerTuer, gefechtMischen, zugErlaubt } = await import('../server/gefecht.mjs');
  const { spielerZielePruefen } = await import('../server/wurfkarten.mjs');
  await store.createWorld('Probe');
  const anlegen = async (d) => {
    const dok = await store.saveDokument('Probe', { art: 'gefechtskarte', titel: 'Turm ' + Math.random().toString(36).slice(2, 6), daten: d });
    await store.tischSchreiben('Probe', dok.id);
    return dok.id;
  };
  const lesen = async (id) => (await store.loadWorld('Probe')).dokumente.find((x) => x.id === id).daten;
  const p1 = { id: 'p1' };
  const erwarteFehler = async (f, status) => {
    await assert.rejects(f, (e) => e.status === status || assert.fail(`Status ${e.status} statt ${status}: ${e.message}`));
  };

  fall2('Server: Treppe hoch (Spieler), Ebene und Zeit gesetzt; ohne Treppe 409', async () => {
    const id = await anlegen(turm());
    await spielerZug('Probe', p1, { dok: id, figur: { id: 'f1', treppe: 't1' } });
    let f = (await lesen(id)).figuren.find((x) => x.id === 'f1');
    assert.equal(f.stock, 'og');
    assert.ok(f.t > 0);
    // zurück ins Erdgeschoss: Grundebene ausdrücklich
    await spielerZug('Probe', p1, { dok: id, figur: { id: 'f1', treppe: 't1' } });
    f = (await lesen(id)).figuren.find((x) => x.id === 'f1');
    assert.equal(stockVon(f, stockListe(await lesen(id))), 'eg');
    await erwarteFehler(() => spielerZug('Probe', p1, { dok: id, figur: { id: 'f1', treppe: 'gibtsnicht' } }), 409);
    // Eine selbst angegebene Ebene zählt nicht (P24), und ohne Figur an der Treppe geht es nicht
    await spielerZug('Probe', p1, { dok: id, figur: { id: 'f1', ...mitte(3, 5), stock: 'og' } });
    f = (await lesen(id)).figuren.find((x) => x.id === 'f1');
    assert.equal(stockVon(f, stockListe(await lesen(id))), 'eg');
    await erwarteFehler(() => spielerZug('Probe', p1, { dok: id, figur: { id: 'f1', treppe: 't1' } }), 409);
    // Die fremde Figur steht auf einer anderen Ebene: für diesen Spieler gibt es sie nicht
    await erwarteFehler(() => spielerZug('Probe', p1, { dok: id, figur: { id: 'f2', ...mitte(2, 2) } }), 404);
  });

  fall2('Server: geheime Treppe („nur DM“) nutzen Spieler nicht', async () => {
    const d = turm();
    d.treppen = [{ ...d.treppen[0], nurDm: true }];
    const id = await anlegen(d);
    await erwarteFehler(() => spielerZug('Probe', p1, { dok: id, figur: { id: 'f1', treppe: 't1' } }), 409);
  });

  fall2('Server: Mauern gelten auf der Ebene der Figur', async () => {
    const d = turm();
    d.mauern = [mauerZwischen(4, { stock: 'og' })];
    d.figuren[1] = { ...d.figuren[1], ...mitte(3, 2) };
    const id = await anlegen(d);
    // Ada (EG) läuft frei durch, wo im OG eine Mauer steht
    await spielerZug('Probe', p1, { dok: id, figur: { id: 'f1', ...mitte(7, 2) } });
    assert.equal((await lesen(id)).figuren.find((x) => x.id === 'f1').x, mitte(7, 2).x);
    // Bo (OG) nicht
    await erwarteFehler(() => spielerZug('Probe', { id: 'p2' }, { dok: id, figur: { id: 'f2', ...mitte(7, 2) } }), 409);
    assert.ok(!zugErlaubt(aufStock(d, 'og'), mitte(3, 2), mitte(7, 2)));
    assert.ok(zugErlaubt(aufStock(d, 'eg'), mitte(3, 2), mitte(7, 2)));
  });

  fall2('Server: Tür nur mit Figur auf derselben Ebene', async () => {
    const d = turm();
    const k = kantenMitte(versatzZuHex(2, 2), 0, L);
    const tuer = { id: 'tuer', art: 'tuer', punkte: [{ x: k.x, y: k.y - 15 }, { x: k.x, y: k.y + 15 }], stock: 'og' };
    d.mauern = [tuer];
    const id = await anlegen(d);
    await erwarteFehler(() => spielerTuer('Probe', p1, { dok: id, id: 'tuer', zustand: 'offen' }), 404);
    await spielerTuer('Probe', { id: 'p2' }, { dok: id, id: 'tuer', zustand: 'offen' });
    assert.equal((await lesen(id)).mauern[0].tuer, 'offen');
  });

  fall2('Server: Mischen übernimmt Position samt Ebene der neueren Bewegung; erkundet je Ebene vereinigt', async () => {
    const alt = { ...turm(), figuren: [{ ...turm().figuren[0], stock: 'og', t: 20 }], erkundet: ['og|3,3'] };
    const neu = { ...turm(), figuren: [{ ...turm().figuren[0], t: 10 }], erkundet: ['0,0'] };
    const m = gefechtMischen(alt, neu);
    assert.equal(m.figuren[0].stock, 'og');
    assert.deepEqual(m.erkundet.sort(), ['0,0', 'og|3,3']);
    const id = await anlegen(turm());
    // Gemeldete Felder zählen nicht (P24): der Server rechnet selbst
    await spielerZug('Probe', p1, { dok: id, figur: { id: 'f1', ...mitte(3, 2) }, erkundet: ['og|999,999', 'kaputt|'] });
    const e = (await lesen(id)).erkundet;
    assert.ok(e.length > 0 && !e.includes('og|999,999') && !e.includes('kaputt|'));
  });

  fall2('Server: Ziele auf einer anderen Ebene fallen weg (keine Sicht durch Decken)', async () => {
    const d = turm();
    const plan = { art: 'einzel', reichweite: 120, anzahl: 2, mehrfach: false, filter: 'alle', liegenLassen: false, text: '120 ft' };
    const ziele = spielerZielePruefen({ daten: { ...d, stempel: [...d.stempel, { id: 'g1', art: 'gegner', ...mitte(3, 3), drehung: 0, skala: 1, ebene: 'gegner' }] }, plan, spielerId: 'p1', ziele: ['s2', 'g1'], wirker: 'f1' });
    assert.deepEqual(ziele, ['g1']);
  });

  for (const [name, f] of serverListe) {
    try {
      await f();
      anzahl++;
    } catch (e) {
      console.error(`✗ ${name}\n  ${e.stack ?? e.message}`);
      process.exitCode = 1;
    }
  }
  await fs.rm(daten, { recursive: true, force: true });
}
const serverListe = [];
function fall2(name, f) {
  serverListe.push([name, f]);
}

for (const [name, f] of faelle) {
  try {
    f();
    anzahl++;
  } catch (e) {
    console.error(`✗ ${name}\n  ${e.stack ?? e.message}`);
    process.exitCode = 1;
  }
}
await serverFaelle();
console.log(`${anzahl} von ${faelle.length + serverListe.length} Prüffällen für Stockwerke und Dächer bestanden.`);
