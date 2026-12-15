// Prüffälle für src/zufall.mjs (Zufallstabellen, P10): Formeln, Bereiche/Gewichte, Verschachtelung,
// Schleifenschutz, „ohne Wiederholung“, Import aus Text, Beispiele. Aufruf: `npm run pruefen:zufall`.
import assert from 'node:assert/strict';
import {
  BEISPIELE,
  MAX_SCHRITTE,
  MAX_TIEFE,
  beispielVerweise,
  eintraegeAusText,
  formelLesen,
  formelText,
  formelWuerfeln,
  tabelleBereiche,
  tabellePruefen,
  tabellenDaten,
  tabellenFinder,
  tabelleWuerfeln,
  wegText,
} from '../src/zufall.mjs';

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

/** Zufall, der die Würfel der Reihe nach auf die gewünschten Augen setzt (seiten muss passen) */
const augen = (...folge) => {
  let i = 0;
  return { seiten: (s) => () => (folge[i++ % folge.length] - 1 + 0.5) / s };
};
/** Zufall aus festen Werten in [0, 1) */
const folge = (...werte) => {
  let i = 0;
  return () => werte[i++ % werte.length];
};
const dok = (titel, daten, id = titel.toLowerCase()) => ({ id, titel, art: 'zufallstabelle', daten });

fall('Formeln lesen: W6, 2W6+1, d100, w%, Fehler', () => {
  assert.equal(formelText(formelLesen('W6')), '1w6');
  const f = formelLesen('2W6 + 1');
  assert.equal(formelText(f), '2w6+1');
  assert.deepEqual([f.min, f.max], [3, 13]);
  assert.deepEqual([formelLesen('d100').max, formelLesen('w%').max], [100, 100]);
  assert.deepEqual([formelLesen('1w6-2').min, formelLesen('1w6-2').max], [-1, 4]);
  for (const falsch of ['', 'W', 'zwei', '2W6 3', 'W1', '101W6']) assert.equal(formelLesen(falsch), null, falsch);
});

fall('Formel würfeln: Summe und Einzelwürfe', () => {
  const w = formelWuerfeln(formelLesen('2w6+1'), folge(0, 0.99));
  assert.equal(w.summe, 1 + 6 + 1);
  assert.equal(w.einzeln, '[1 · 6] + 1');
});

fall('Gewichte ergeben fortlaufende Bereiche und automatische Formel', () => {
  const b = tabelleBereiche({ eintraege: [{ text: 'a', gewicht: 3 }, { text: 'b', gewicht: 0 }, { text: 'c' }, { text: 'd', gewicht: 2 }] });
  assert.deepEqual(b.bereiche, [[1, 3], null, [4, 4], [5, 6]]);
  assert.equal(formelText(b.formel), '1w6');
  assert.equal(b.automatisch, true);
});

fall('Gewichte mit eigener Formel beginnen beim kleinsten Wurf (2W6 → ab 2)', () => {
  const b = tabelleBereiche({ formel: '2W6', eintraege: [{ text: 'a', gewicht: 5 }, { text: 'b', gewicht: 6 }] });
  assert.deepEqual(b.bereiche, [[2, 6], [7, 12]]);
  assert.equal(b.automatisch, false);
});

fall('Feste Bereiche (W100 01–05), Lücken und Überschneidungen melden', () => {
  const daten = { formel: 'W100', bereiche: true, eintraege: [{ text: 'a', von: 1, bis: 50 }, { text: 'b', von: 40, bis: 90 }, { text: 'c', von: 95 }] };
  assert.deepEqual(tabelleBereiche(daten).bereiche, [[1, 50], [40, 90], [95, 95]]);
  const h = tabellePruefen(daten);
  assert.ok(h.some((x) => x.includes('Wurf 40') && x.includes('Zeile 1 und 2')), h.join(' | '));
  assert.ok(h.some((x) => x.startsWith('Kein Eintrag für 91, 92, 93, 94, 96')), h.join(' | '));
  assert.deepEqual(tabellePruefen({ formel: 'W4', bereiche: true, eintraege: [{ text: 'a', von: 1, bis: 2 }, { text: 'b', von: 3, bis: 4 }] }), []);
  assert.ok(tabellePruefen({ formel: 'W', eintraege: [{ text: 'a' }] })[0].includes('verstehe ich nicht'));
});

fall('Würfeln trifft den passenden Bereich', () => {
  const t = dok('Wetter', { formel: '1W10', bereiche: true, eintraege: [{ text: 'Regen', von: 1, bis: 3 }, { text: 'Sonne', von: 4, bis: 10 }] });
  const [r] = tabelleWuerfeln(t, { zufall: augen(3).seiten(10) });
  assert.deepEqual([r.text, r.wurf, r.eintrag, r.formel], ['Regen', 3, 0, '1w10']);
  const [s] = tabelleWuerfeln(t, { zufall: augen(4).seiten(10) });
  assert.equal(s.text, 'Sonne');
  assert.equal(wegText(s.weg), 'Wetter 1w10 → 4');
});

fall('Lücke: „kein Eintrag“ statt Absturz', () => {
  const t = dok('Lücke', { formel: 'W6', bereiche: true, eintraege: [{ text: 'a', von: 1, bis: 2 }] });
  const [r] = tabelleWuerfeln(t, { zufall: augen(5).seiten(6) });
  assert.equal(r.eintrag, -1);
  assert.match(r.text, /kein Eintrag für 5/);
  assert.match(tabelleWuerfeln(dok('Leer', {}))[0].text, /keine Einträge/);
});

fall('Gewichtung: Häufigkeiten passen ungefähr (3:1)', () => {
  const t = dok('G', { eintraege: [{ text: 'oft', gewicht: 3 }, { text: 'selten', gewicht: 1 }] });
  let oft = 0;
  let z = 0;
  const zufall = () => ((z = (z * 9301 + 49297) % 233280), z / 233280);
  for (const r of tabelleWuerfeln(t, { zufall, anzahl: 20 })) if (r.text === 'oft') oft++;
  for (let i = 0; i < 199; i++) for (const r of tabelleWuerfeln(t, { zufall, anzahl: 20 })) if (r.text === 'oft') oft++;
  const anteil = oft / 4000;
  assert.ok(anteil > 0.7 && anteil < 0.8, String(anteil));
});

fall('Würfelausdrücke im Text werden ausgerechnet, Wörter bleiben', () => {
  const t = dok('Beute', { eintraege: [{ text: '2W6 Goldstücke und 1w4+1 Wölfe, Weg nach W-Dorf, Zweihänder d8x' }] });
  // erster Wurf: Tabelle (1w1), dann 2W6 = 3+4, dann 1w4 = 2 (+1)
  const [r] = tabelleWuerfeln(t, { zufall: folge(0, 2 / 6 + 0.01, 3 / 6 + 0.01, 1 / 4 + 0.01) });
  assert.equal(r.text, '7 Goldstücke und 3 Wölfe, Weg nach W-Dorf, Zweihänder d8x');
  assert.equal(wegText(r.weg), 'Beute 1w1 → 1 · 2w6 → 7 · 1w4+1 → 3');
});

fall('Verschachtelt: [[Tabelle]] im Text und Feld „Tabelle“; Kartenlinks bleiben', () => {
  const schmuck = dok('Schmuck', { formel: 'W2', eintraege: [{ text: 'Ring' }, { text: 'Kette' }] });
  const beute = dok('Beute', {
    eintraege: [
      { text: 'Ein [[Schmuck]] aus [[Burg Falkenstein]]' },
      { text: 'Händler mit', tabelle: 'schmuck' },
    ],
  });
  const finde = tabellenFinder([schmuck, beute, { id: 'karte', titel: 'Burg Falkenstein', art: 'notizen' }]);
  const [a] = tabelleWuerfeln(beute, { finde, zufall: folge(0, 0.9) });
  assert.equal(a.text, 'Ein Kette aus [[Burg Falkenstein]]');
  assert.equal(wegText(a.weg), 'Beute 1w2 → 1 › Schmuck 1w2 → 2');
  assert.equal(a.weg[1].tiefe, 1);
  const [b] = tabelleWuerfeln(beute, { finde, zufall: folge(0.9, 0) });
  assert.equal(b.text, 'Händler mit Ring');
  assert.match(tabelleWuerfeln(dok('X', { eintraege: [{ text: 'a', tabelle: 'Gibtsnicht' }] }), { finde })[0].text, /Gibtsnicht: Tabelle nicht gefunden/);
});

fall('Schleifenschutz: Tabelle ruft sich selbst bzw. im Kreis auf', () => {
  const a = dok('A', { eintraege: [{ text: 'a [[B]]' }] });
  const b = dok('B', { eintraege: [{ text: 'b', tabelle: 'A' }] });
  const finde = tabellenFinder([a, b]);
  const [r] = tabelleWuerfeln(a, { finde, zufall: folge(0) });
  assert.equal(r.gekappt, true);
  assert.match(r.text, /zu tief verschachtelt/);
  assert.equal(Math.max(...r.weg.map((s) => s.tiefe)), MAX_TIEFE);
  const selbst = dok('S', { eintraege: [{ text: '[[S]] [[S]]' }] });
  const [s] = tabelleWuerfeln(selbst, { finde: tabellenFinder([selbst]), zufall: folge(0) });
  assert.equal(s.gekappt, true);
  assert.ok(s.weg.length <= MAX_SCHRITTE + 1, String(s.weg.length));
});

fall('Schleifenschutz: viele Würfelausdrücke werden gedeckelt', () => {
  const t = dok('Viel', { eintraege: [{ text: Array.from({ length: 100 }, () => 'W6').join(' ') }] });
  const [r] = tabelleWuerfeln(t, { zufall: folge(0) });
  assert.equal(r.weg.length, 1 + MAX_SCHRITTE);
  assert.equal(r.gekappt, true);
});

fall('Mehrfach würfeln, ohne Wiederholung', () => {
  const t = dok('Drei', { formel: 'W3', eintraege: [{ text: 'a' }, { text: 'b' }, { text: 'c' }] });
  const mit = tabelleWuerfeln(t, { zufall: folge(0), anzahl: 3 });
  assert.deepEqual(mit.map((r) => r.text), ['a', 'a', 'a']);
  const ohne = tabelleWuerfeln(t, { zufall: folge(0), anzahl: 5, ohneWiederholung: true });
  assert.deepEqual(ohne.map((r) => r.text).sort(), ['a', 'b', 'c']);
  assert.equal(tabelleWuerfeln(t, { anzahl: 999 }).length, 20);
});

fall('Import: einfache Zeilen, Bereiche, 00 = 100, Aufzählungszeichen', () => {
  const a = eintraegeAusText('- Zum Kessel\n\n* Die Eule\n2 Fackeln');
  assert.equal(a.bereiche, false);
  assert.deepEqual(a.eintraege.map((e) => e.text), ['Zum Kessel', 'Die Eule', '2 Fackeln']);
  const b = eintraegeAusText('01-05 Wölfe\n06–95: Nichts\n96-00 Drache');
  assert.equal(b.bereiche, true);
  assert.equal(b.formel, '1W100');
  assert.deepEqual(b.eintraege.map((e) => [e.von, e.bis, e.text]), [[1, 5, 'Wölfe'], [6, 95, 'Nichts'], [96, 100, 'Drache']]);
  assert.equal(eintraegeAusText('2 a\n3-11 b\n12 c').formel, '2W6');
  assert.equal(eintraegeAusText('1. a\n2. b\n3. c').formel, '');
});

fall('Bereinigen: Unsinn wird nicht übernommen', () => {
  const d = tabellenDaten({ formel: 5, bereiche: 'ja', eintraege: [null, { text: 'x', gewicht: -3, von: 'a', tabelle: '  ' }, 'y'] });
  assert.deepEqual(d, { formel: '', bereiche: false, eintraege: [{ id: 'e0', text: 'x', gewicht: 0 }] });
});

fall('Beispiele sind gültig und lückenlos; Verweise lösen sich auf', () => {
  for (const b of BEISPIELE) assert.deepEqual(tabellePruefen(b.daten), [], b.titel);
  const wald = BEISPIELE.find((b) => b.titel === 'Zufallsbegegnung Wald');
  assert.deepEqual(beispielVerweise(wald.daten).map((b) => b.titel), ['Kleine Beute']);
  const beute = BEISPIELE.find((b) => b.titel === 'Kleine Beute');
  assert.deepEqual(beispielVerweise(beute.daten).map((b) => b.titel), ['Schmuckstücke']);
  const doks = BEISPIELE.map((b) => dok(b.titel, b.daten));
  const finde = tabellenFinder(doks);
  const [r] = tabelleWuerfeln(dok('W', wald.daten), { finde, zufall: folge(0.8, 0.6, 0.5, 0.5) });
  assert.ok(r.weg.some((s) => s.tabelle === 'Kleine Beute' && s.tiefe === 1), wegText(r.weg));
  assert.ok(!/\[\[/.test(r.text) || !/Schmuckstücke/.test(r.text), r.text);
});

console.log(process.exitCode ? 'Zufallstabellen: Fehler (siehe oben)' : `Zufallstabellen: ${anzahl} Prüffälle bestanden`);
