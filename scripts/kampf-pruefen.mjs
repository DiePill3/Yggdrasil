// Prüffälle für src/kampf.ts (Kampfverwaltung, P2): Sortierung, Gleichstand, Zugwechsel, TP und Spieler-Filter.
// Aufruf: `npm run pruefen:kampf` bzw. `node scripts/kampf-pruefen.mjs` (Node ≥ 23 lädt .ts-Dateien ohne Build-Schritt).
import assert from 'node:assert/strict';
import { istBesiegt, kampfDaten, kampfMischen, ordnen, teilnehmerWeg, tpEingabe, verschieben, zugWechseln } from '../src/kampf.ts';
import { kampfFuerSpieler, sichtbaresDokument, tpStufe } from '../src/sichtbarkeit.mjs';
import { gefechtMischen } from '../server/gefecht.mjs';

let anzahl = 0;
function fall(name, f) {
  try {
    f();
    anzahl++;
  } catch (e) {
    console.error(`✗ ${name}\n  ${e.message}`);
    process.exitCode = 1;
  }
}

const tn = (id, ini, zufall = 0.5, o = {}) => ({ id, art: 'figur', ...(ini === undefined ? {} : { ini }), zufall, ...o });
const ids = (l) => l.map((t) => t.id);
const kampf = (teilnehmer, o = {}) => ({ runde: 0, teilnehmer, ueberspringen: true, ...o });

fall('Absteigend nach Initiative', () => {
  const l = [tn('a', 5), tn('b', 18), tn('c', 11)];
  assert.deepEqual(ids(ordnen(l, () => 0)), ['b', 'c', 'a']);
});

fall('Gleichstand: höherer Bonus zuerst', () => {
  const bonus = { a: 1, b: 4, c: 2 };
  const l = [tn('a', 15, 0.9), tn('b', 15, 0.1), tn('c', 15, 0.5)];
  assert.deepEqual(ids(ordnen(l, (t) => bonus[t.id])), ['b', 'c', 'a']);
});

fall('Gleichstand mit gleichem Bonus: fester Zufallswert entscheidet, stabil bei Wiederholung', () => {
  const l = [tn('a', 12, 0.2), tn('b', 12, 0.8), tn('c', 12, 0.5)];
  const erst = ids(ordnen(l, () => 3));
  assert.deepEqual(erst, ['b', 'c', 'a']);
  assert.deepEqual(ids(ordnen([...l].reverse(), () => 3)), erst, 'Reihenfolge hängt nicht von der Eingabe ab');
});

fall('Ohne Initiative ans Ende, in bisheriger Reihenfolge', () => {
  const l = [tn('x'), tn('a', 3), tn('y'), tn('b', 20)];
  assert.deepEqual(ids(ordnen(l, () => 0)), ['b', 'a', 'x', 'y']);
});

fall('Negative Initiative wird richtig einsortiert', () => {
  assert.deepEqual(ids(ordnen([tn('a', -1), tn('b', 0), tn('c', 2)], () => 0)), ['c', 'b', 'a']);
});

fall('Zug weiter: Beginn, Umlauf mit Rundenzähler', () => {
  let k = kampf([tn('a', 20), tn('b', 10), tn('c', 5)]);
  k = zugWechseln(k, 1);
  assert.equal(k.runde, 1);
  assert.equal(k.aktiv, 'a');
  k = zugWechseln(zugWechseln(k, 1), 1);
  assert.equal(k.aktiv, 'c');
  k = zugWechseln(k, 1);
  assert.deepEqual([k.runde, k.aktiv], [2, 'a']);
});

fall('Zug zurück: über den Rundenanfang, nie vor Runde 1', () => {
  let k = kampf([tn('a', 20), tn('b', 10)], { runde: 2, aktiv: 'a' });
  k = zugWechseln(k, -1);
  assert.deepEqual([k.runde, k.aktiv], [1, 'b']);
  k = zugWechseln(zugWechseln(k, -1), -1);
  assert.deepEqual([k.runde, k.aktiv], [1, 'a'], 'erster Zug von Runde 1 bleibt');
});

fall('Besiegte überspringen (abschaltbar)', () => {
  const l = [tn('a', 20), tn('b', 10, 0.5, { tp: 0, tpMax: 7 }), tn('c', 5)];
  assert.equal(zugWechseln(kampf(l, { runde: 1, aktiv: 'a' }), 1).aktiv, 'c');
  assert.equal(zugWechseln(kampf(l, { runde: 1, aktiv: 'a', ueberspringen: false }), 1).aktiv, 'b');
  const alleWeg = l.map((t) => ({ ...t, tp: 0 }));
  assert.equal(zugWechseln(kampf(alleWeg, { runde: 1, aktiv: 'a' }), 1).aktiv, 'b', 'alle besiegt: nichts wird übersprungen');
  assert.equal(istBesiegt({ stufe: 'besiegt' }), true);
});

fall('Teilnehmer am Zug entfernen: der Nächste ist dran', () => {
  const k = kampf([tn('a', 20), tn('b', 10), tn('c', 5)], { runde: 3, aktiv: 'b' });
  assert.deepEqual([teilnehmerWeg(k, 'b').aktiv, teilnehmerWeg(k, 'b').runde], ['c', 3]);
  const letzter = teilnehmerWeg({ ...k, aktiv: 'c' }, 'c');
  assert.deepEqual([letzter.aktiv, letzter.runde], ['a', 4]);
});

fall('Ziehen in der Leiste', () => {
  const k = kampf([tn('a', 20), tn('b', 10), tn('c', 5)]);
  assert.deepEqual(ids(verschieben(k, 'c', 'a').teilnehmer), ['c', 'a', 'b']);
  assert.deepEqual(ids(verschieben(k, 'a', 'c', true).teilnehmer), ['b', 'c', 'a']);
});

fall('TP-Eingabe als Wert oder ±', () => {
  assert.equal(tpEingabe('12', 5, 20), 12);
  assert.equal(tpEingabe('-7', 5, 20), 0, 'nicht unter 0');
  assert.equal(tpEingabe('−3', 10, 20), 7, 'typografisches Minus');
  assert.equal(tpEingabe('+8', 15, 20), 20, 'Heilung höchstens bis zum Maximum');
  assert.equal(tpEingabe('+4', 0, undefined), 4);
  assert.equal(tpEingabe('abc', 5, 20), null);
});

fall('TP-Stufen für Spieler', () => {
  assert.equal(tpStufe(20, 20), 'unverletzt');
  assert.equal(tpStufe(11, 20), 'angeschlagen');
  assert.equal(tpStufe(10, 20), 'schwer');
  assert.equal(tpStufe(0, 20), 'besiegt');
  assert.equal(tpStufe(undefined, 20), undefined);
});

fall('Alte Gefechtskarte ohne Kampf bleibt ohne Kampf; Daten werden bereinigt', () => {
  assert.equal(kampfDaten(undefined), undefined);
  const k = kampfDaten({ runde: '3', aktiv: 'weg', teilnehmer: [{ id: 'a', ini: 14.6, zufall: 7 }, { id: 'a' }, { art: 'gegner' }] });
  assert.equal(k.runde, 0);
  assert.equal(k.aktiv, undefined);
  assert.equal(k.teilnehmer.length, 1);
  assert.equal(k.teilnehmer[0].ini, 15);
  assert.ok(k.teilnehmer[0].zufall >= 0 && k.teilnehmer[0].zufall < 1);
});

fall('Spieler sehen keine verborgenen Gegner und keine Gegner-Zahlen', () => {
  const daten = {
    ebenen: [{ id: 'boden', name: 'Boden', sichtbar: true }],
    stempel: [
      { id: 'g1', art: 'gegner', ebene: 'boden', wertblock: 'oger' },
      { id: 'g2', art: 'gegner', ebene: 'boden', nurDm: true },
      { id: 'g3', art: 'gegner', ebene: 'boden' },
    ],
    figuren: [{ id: 'f1', name: 'Ada' }],
    kampf: {
      runde: 2,
      aktiv: 'g3',
      ueberspringen: true,
      teilnehmer: [
        { id: 'f1', art: 'figur', ini: 17, tp: 9, tpMax: 12, zufall: 0.1 },
        { id: 'g1', art: 'gegner', name: 'Oger 1', ini: 12, bonus: 1, tp: 30, tpMax: 59, zufall: 0.3 },
        { id: 'g2', art: 'gegner', name: 'Schatten', ini: 11, tp: 10, tpMax: 10, zufall: 0.4 },
        { id: 'g3', art: 'gegner', name: 'Kultist', ini: 8, tp: 9, tpMax: 9, verborgen: true, zufall: 0.5 },
      ],
    },
  };
  const s = kampfFuerSpieler(daten);
  assert.deepEqual(ids(s.kampf.teilnehmer), ['f1', 'g1']);
  assert.deepEqual(s.kampf.teilnehmer[1], { id: 'g1', art: 'gegner', name: 'Oger 1', zufall: 0, stufe: 'angeschlagen' });
  assert.equal(s.kampf.teilnehmer[0].tp, 9, 'Figuren behalten ihre Zahlen');
  assert.equal(s.kampf.aktiv, undefined, 'verborgener Gegner am Zug wird nicht verraten');
  assert.equal(s.stempel[0].wertblock, undefined);
  const d = sichtbaresDokument({ id: 'x', art: 'gefechtskarte', titel: 'x', ordner: '', daten }, () => false);
  assert.deepEqual(ids(d.daten.kampf.teilnehmer), ['f1', 'g1']);
  assert.equal(JSON.stringify(d).includes('Schatten'), false);
  assert.equal(JSON.stringify(d).includes('Kultist'), false);
  assert.deepEqual(kampfFuerSpieler(s), s, 'zweimal gefiltert = einmal gefiltert');
});

fall('Abgleich: neuere Spieler-Initiative/TP gewinnt (Browser und Server)', () => {
  const lokal = kampf([tn('a', 10, 0.5, { t: 5 }), tn('b', 3, 0.5, { t: 9 })]);
  const server = kampf([tn('a', 19, 0.5, { t: 7, tp: 4 }), tn('b', 1, 0.5, { t: 8 })]);
  const m = kampfMischen(lokal, server);
  assert.deepEqual([m.teilnehmer[0].ini, m.teilnehmer[0].tp, m.teilnehmer[1].ini], [19, 4, 3]);
  assert.equal(kampfMischen(server, server), null);
  const neu = gefechtMischen({ kampf: server }, { kampf: lokal });
  assert.deepEqual([neu.kampf.teilnehmer[0].ini, neu.kampf.teilnehmer[1].ini], [19, 3]);
  assert.equal(gefechtMischen({ kampf: server }, { figuren: [] }).kampf, undefined, 'Kampf beendet bleibt beendet');
});

console.log(process.exitCode ? 'Kampf: Fehler (siehe oben)' : `Kampf: ${anzahl} Prüffälle bestanden`);
