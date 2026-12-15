// Prüffälle für src/marken.mjs (Figuren-Schnellmenü, P3): Bereinigen, Ändern, Mischen, Spieler-Filter, TP-Hilfen.
// Aufruf: `npm run pruefen:marken` (Node ≥ 23 lädt .ts-Dateien ohne Build-Schritt).
import assert from 'node:assert/strict';
import { dingIds, hatMarken, marke, markeAendern, markenDaten, markenMischen, markenNeuStempeln } from '../src/marken.mjs';
import { tpAenderung, tpAnteil } from '../src/kampf.ts';
import { kampfFuerSpieler, sichtbaresDokument } from '../src/sichtbarkeit.mjs';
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

fall('Bereinigen: unbekannte Zustände, Grenzen, leere Felder', () => {
  assert.deepEqual(marke({ zustaende: ['liegend', 'quatsch', 'blind'], erschoepfung: 9, hoehe: 12.4, haltung: 'boese', t: 5 }), {
    zustaende: ['blind', 'liegend'],
    erschoepfung: 6,
    hoehe: 12,
    t: 5,
  });
  assert.deepEqual(marke({ erschoepfung: 0, hoehe: 0, zustaende: [] }), {});
  assert.deepEqual(marke('x'), {});
});

fall('Marken nur für vorhandene Figuren/Stempel', () => {
  const ids = dingIds({ figuren: [{ id: 'f1' }], stempel: [{ id: 's1' }] });
  assert.deepEqual(markenDaten({ f1: { haltung: 'neutral' }, s1: { hoehe: 30 }, weg: { haltung: 'feindlich' }, leer: {} }, ids), {
    f1: { haltung: 'neutral' },
    s1: { hoehe: 30 },
  });
});

fall('Ändern: setzen, entfernen, Zeitstempel', () => {
  const a = markeAendern({ zustaende: ['vergiftet'], hoehe: 20, t: 1 }, { haltung: 'freundlich', hoehe: null }, 7);
  assert.deepEqual(a, { zustaende: ['vergiftet'], haltung: 'freundlich', t: 7 });
  const b = markeAendern(a, { zustaende: [], haltung: null }, 8);
  assert.deepEqual(b, { t: 8 });
  assert.equal(hatMarken(b), false);
  assert.equal(hatMarken(a), true);
});

fall('Mischen: neueres t gewinnt je Figur', () => {
  const alt = { f1: { hoehe: 30, t: 20 }, f2: { haltung: 'neutral', t: 5 } };
  const neu = { f1: { hoehe: 10, t: 10 }, f2: { haltung: 'feindlich', t: 9 } };
  assert.deepEqual(markenMischen(alt, neu, new Set(['f1', 'f2'])), { f1: { hoehe: 30, t: 20 }, f2: { haltung: 'feindlich', t: 9 } });
});

fall('Mischen: nur im alten Stand → bleibt, solange es die Figur gibt', () => {
  const alt = { f1: { zustaende: ['liegend'], t: 3 }, weg: { hoehe: 5, t: 3 } };
  assert.deepEqual(markenMischen(alt, {}, new Set(['f1'])), { f1: { zustaende: ['liegend'], t: 3 } });
});

fall('Gelöschte Marken der Spielleitung (nur t) gewinnen, wenn neuer', () => {
  const alt = { f1: { zustaende: ['liegend'], t: 3 } };
  const neu = { f1: { t: 4 } };
  assert.deepEqual(markenMischen(alt, neu, new Set(['f1'])), { f1: { t: 4 } });
});

fall('Rückgängig stempelt geänderte Einträge neu', () => {
  const zurueck = { f1: { hoehe: 10, t: 1 }, f2: { haltung: 'neutral', t: 2 } };
  const jetzt = { f1: { hoehe: 30, t: 5 }, f2: { haltung: 'neutral', t: 2 }, f3: { zustaende: ['blind'], t: 6 } };
  assert.deepEqual(markenNeuStempeln(zurueck, jetzt, 99), { f1: { hoehe: 10, t: 99 }, f2: { haltung: 'neutral', t: 2 }, f3: { t: 99 } });
});

fall('Server: Spieler-Marken überleben das Speichern der Spielleitung', () => {
  const alt = { figuren: [{ id: 'f1' }], stempel: [], marken: { f1: { zustaende: ['vergiftet'], t: 50 } } };
  const neu = { figuren: [{ id: 'f1' }], stempel: [], marken: { f1: { t: 10 } } };
  assert.deepEqual(gefechtMischen(alt, neu).marken, { f1: { zustaende: ['vergiftet'], t: 50 } });
  const ohne = gefechtMischen({ figuren: [], stempel: [] }, { figuren: [], stempel: [] });
  assert.equal('marken' in ohne, false);
});

fall('Spieler sehen keine Marken an „nur DM“-Markern', () => {
  const daten = {
    ebenen: [{ id: 'a', name: 'A', sichtbar: true }, { id: 'g', name: 'G', sichtbar: true, nurDm: true }],
    figuren: [{ id: 'f1' }],
    stempel: [
      { id: 's1', art: 'gegner-mensch', ebene: 'a' },
      { id: 's2', art: 'gegner-mensch', ebene: 'g' },
      { id: 's3', art: 'gegner-mensch', ebene: 'a', nurDm: true },
    ],
    marken: { f1: { hoehe: 5 }, s1: { haltung: 'feindlich' }, s2: { zustaende: ['unsichtbar'] }, s3: { hoehe: 10 } },
  };
  assert.deepEqual(Object.keys(kampfFuerSpieler(daten).marken), ['f1', 's1']);
  const dok = sichtbaresDokument({ id: 'd', art: 'gefechtskarte', titel: 'K', daten }, () => false);
  assert.deepEqual(Object.keys(dok.daten.marken), ['f1', 's1']);
});

fall('TP-Änderung wie in der Kampfleiste', () => {
  assert.deepEqual(tpAenderung({ tp: 20, tpMax: 30 }, '-7'), { tp: 13 });
  assert.deepEqual(tpAenderung({ tp: 20, tpMax: 30 }, '+50'), { tp: 30 });
  assert.deepEqual(tpAenderung({}, '18'), { tp: 18, tpMax: 18 });
  assert.equal(tpAenderung({ tp: 5, tpMax: 9 }, '5'), null);
  assert.equal(tpAenderung({ tp: 5 }, 'abc'), null);
});

fall('TP-Anteil für den Balken: Zahlen oder grobe Stufe', () => {
  assert.equal(tpAnteil({ tp: 15, tpMax: 30 }), 0.5);
  assert.equal(tpAnteil({ tp: 0, tpMax: 30 }), 0);
  assert.equal(tpAnteil({ stufe: 'schwer' }), 0.3);
  assert.equal(tpAnteil({ stufe: 'unverletzt' }), 1);
  assert.equal(tpAnteil({}), undefined);
});

console.log(`${anzahl} Prüffälle bestanden${process.exitCode ? ' – es gab Fehler' : ''}.`);
