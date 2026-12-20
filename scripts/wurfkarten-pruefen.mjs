// Prüffälle für src/wurfkarte.mjs (Wurfkarten, P6): Kritisch, Vorteil/Nachteil, Halbschaden, Resistenz/Anfälligkeit/
// Immunität, Hochstufen, Schaden aus Texten, Kennwerte wie dnd5e.ts, Rechte, Ziele. Aufruf: `npm run pruefen:wurfkarten`.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  aktionWuerfeln,
  blockKennwerte,
  bogenKennwerte,
  darfAnwenden,
  darfErzeugen,
  darfRettung,
  formelPlus,
  konzentrationSg,
  rettungWuerfeln,
  schadenAusText,
  schadenBerechnen,
  standardModus,
  tpNach,
  trifft,
  wertblockAktion,
  zauberAktion,
  zielKandidaten,
} from '../src/wurfkarte.mjs';
import { bogenWerte, blockWerte, charakterbogen, wertblock } from '../src/dnd5e.ts';
import { fuerSpieler } from '../server/wuerfe.mjs';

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

/** Zufall aus fester Folge: Werte für W20 als Augenzahl (1–20) über n → (n − 0,5) / 20 */
const folge = (...w) => {
  let i = 0;
  return () => w[i++ % w.length];
};
const w20 = (n) => (n - 0.5) / 20;
const hoch = () => 0.999; // jeder Würfel zeigt das Maximum

const zauber = Object.fromEntries(
  fs
    .readdirSync('src/bibliothek/zauber')
    .flatMap((d) => JSON.parse(fs.readFileSync(`src/bibliothek/zauber/${d}`, 'utf8')))
    .map((z) => [z.id, z]),
);

// ---------- Kritisch ----------
fall('Kritischer Treffer verdoppelt die Schadenswürfel, nicht den Bonus', () => {
  const e = aktionWuerfeln({ art: 'angriff', name: 'Langschwert', angriff: { bonus: 5 }, schaden: [{ wuerfel: '1W8+3', art: 'hieb' }] }, { zufall: hoch });
  assert.equal(e.angriff.wurf, 20);
  assert.equal(e.angriff.krit, 'erfolg');
  assert.equal(e.kritisch, true);
  assert.equal(e.schaden[0].ausdruck, '2w8+3');
  assert.equal(e.schaden[0].summe, 19);
});
fall('Kein Krit: Würfel einfach', () => {
  const e = aktionWuerfeln({ art: 'angriff', name: 'X', angriff: { bonus: 5 }, schaden: [{ wuerfel: '2W6+1W4', art: 'hieb' }] }, { zufall: folge(w20(12), 0.999) });
  assert.equal(e.angriff.summe, 17);
  assert.equal(e.kritisch, false);
  assert.equal(e.schaden[0].ausdruck, '2w6+1w4');
});
fall('Natürliche 1 verfehlt immer, natürliche 20 trifft immer', () => {
  assert.equal(trifft({ wurf: 1, summe: 30, krit: 'patzer' }, 10), false);
  assert.equal(trifft({ wurf: 20, summe: 21, krit: 'erfolg' }, 25), true);
  assert.equal(trifft({ wurf: 12, summe: 17 }, 17), true);
  assert.equal(trifft({ wurf: 12, summe: 16 }, 17), false);
  assert.equal(trifft({ wurf: 12, summe: 16 }, undefined), undefined);
});

// ---------- Vorteil/Nachteil ----------
fall('Vorteil nimmt den höheren W20, Nachteil den niedrigeren', () => {
  const a = { art: 'angriff', name: 'X', angriff: { bonus: 2 }, schaden: [] };
  const v = aktionWuerfeln(a, { art: 'vorteil', zufall: folge(w20(4), w20(17)) }).angriff;
  assert.deepEqual([v.wurf, v.verworfen, v.summe, v.art], [17, 4, 19, 'vorteil']);
  const n = aktionWuerfeln(a, { art: 'nachteil', zufall: folge(w20(4), w20(17)) }).angriff;
  assert.deepEqual([n.wurf, n.verworfen, n.summe], [4, 17, 6]);
});
fall('Vorteil mit einer 20 = kritisch', () => {
  const e = aktionWuerfeln({ art: 'angriff', name: 'X', angriff: { bonus: 0 }, schaden: [{ wuerfel: '1W6' }] }, { art: 'vorteil', zufall: folge(w20(3), w20(20), 0.5) });
  assert.equal(e.angriff.krit, 'erfolg');
  assert.equal(e.schaden[0].ausdruck, '2w6');
});
fall('Rettungswurf gegen SG, auch mit Vorteil', () => {
  assert.deepEqual(rettungWuerfeln(3, 15, { zufall: folge(w20(12)) }), { wurf: 12, bonus: 3, summe: 15, geschafft: true });
  const r = rettungWuerfeln(1, 15, { art: 'vorteil', zufall: folge(w20(2), w20(13)) });
  assert.equal(r.geschafft, false);
  assert.equal(r.wurf, 13);
});

// ---------- Halbschaden, Resistenz, Anfälligkeit, Immunität ----------
const feuer = [{ summe: 27, art: 'feuer' }];
fall('Halbschaden abgerundet', () => assert.equal(schadenBerechnen(feuer, 'halb').menge, 13));
fall('Doppelt und kein Schaden', () => {
  assert.equal(schadenBerechnen(feuer, 'doppelt').menge, 54);
  assert.equal(schadenBerechnen(feuer, 'kein').menge, 0);
});
fall('Resistenz halbiert, mit Halbschaden geviertelt (abgerundet)', () => {
  const ab = { resistenz: ['feuer'], anfaellig: [], immun: [] };
  assert.equal(schadenBerechnen(feuer, 'voll', ab).menge, 13);
  assert.equal(schadenBerechnen(feuer, 'halb', ab).menge, 6);
  assert.equal(schadenBerechnen(feuer, 'voll', ab).teile[0].wirkung, 'resistenz');
});
fall('Anfälligkeit verdoppelt, Immunität = 0, nur passende Art', () => {
  const s = [
    { summe: 10, art: 'hieb' },
    { summe: 4, art: 'gift' },
  ];
  assert.equal(schadenBerechnen(s, 'voll', { resistenz: [], anfaellig: ['hieb'], immun: ['gift'] }).menge, 20);
  assert.equal(schadenBerechnen(s, 'voll', { resistenz: ['kaelte'], anfaellig: [], immun: [] }).menge, 14);
});
fall('Resistenz und Anfälligkeit zugleich heben sich auf', () => {
  const r = schadenBerechnen([{ summe: 9, art: 'feuer' }], 'voll', { resistenz: ['feuer'], anfaellig: ['feuer'], immun: [] });
  assert.equal(r.menge, 9);
  assert.equal(r.teile[0].wirkung, undefined);
});
fall('Resistenzen aus dem Wertblock-Text', () => {
  const k = blockKennwerte({ resistenzen: 'Kälte, Feuer', immunitaeten: 'Gift', anfaelligkeiten: 'gleißend' });
  assert.deepEqual(k.abwehr, { resistenz: ['kaelte', 'feuer'], anfaellig: ['gleissend'], immun: ['gift'] });
});
fall('Vorschlag zum Anwenden: Treffer/Fehlschlag voll, geschafft halb oder nichts, Heilung', () => {
  assert.equal(standardModus({ angriff: { summe: 1 }, schaden: [{}] }, { trifft: false }), 'kein');
  assert.equal(standardModus({ angriff: { summe: 1 }, schaden: [{}] }, { trifft: true }), 'voll');
  assert.equal(standardModus({ rettung: { halb: true }, schaden: [{}] }, { rettung: { geschafft: true } }), 'halb');
  assert.equal(standardModus({ rettung: { halb: false }, schaden: [{}] }, { rettung: { geschafft: true } }), 'kein');
  assert.equal(standardModus({ rettung: { halb: true }, schaden: [{}] }, { rettung: { geschafft: false } }), 'voll');
  assert.equal(standardModus({ schaden: [], heilung: { summe: 7 } }, {}), 'heilung');
});
fall('TP: erst temporäre TP, nicht unter 0; Heilung bis zum Maximum', () => {
  assert.deepEqual(tpNach({ tp: 20, tpMax: 30, tpTemp: 5 }, 8), { tp: 17, tpTemp: 0 });
  assert.deepEqual(tpNach({ tp: 3, tpMax: 30 }, 10), { tp: 0, tpTemp: 0 });
  assert.deepEqual(tpNach({ tp: 25, tpMax: 30 }, 10, true), { tp: 30, tpTemp: 0 });
  assert.deepEqual(tpNach({ tp: 0, tpMax: 30 }, 4, true), { tp: 4, tpTemp: 0 });
});
fall('Konzentration: SG mindestens 10', () => {
  assert.equal(konzentrationSg(7), 10);
  assert.equal(konzentrationSg(31), 15);
});

// ---------- Zauber (Skalierung aus P8) ----------
fall('Feuerball auf Grad 5: 10W6, Rettungswurf GE mit Halbschaden', () => {
  const a = zauberAktion(zauber.fireball, { grad: 5, stufe: 9, sg: 15, angriff: 7, mod: 4 });
  assert.equal(a.schaden[0].wuerfel, '10w6');
  assert.deepEqual(a.rettung, { attr: 'ge', sg: 15, halb: true });
  assert.equal(a.angriff, undefined);
  assert.equal(a.grad, 5);
});
fall('Grad unter dem Grundgrad zählt als Grundgrad', () => assert.equal(zauberAktion(zauber.fireball, { grad: 1, sg: 13 }).schaden[0].wuerfel, '8w6'));
fall('Zaubertrick skaliert mit der Stufe (Feuerpfeil, Stufe 11 = 3W10)', () => {
  const a = zauberAktion(zauber['fire-bolt'], { stufe: 11, angriff: 6 });
  assert.equal(a.schaden[0].wuerfel, '3w10');
  assert.equal(a.angriff.bonus, 6);
});
fall('Heilung mit Zaubermodifikator und Hochstufen (Wunden heilen Grad 2)', () => assert.equal(zauberAktion(zauber['cure-wounds'], { grad: 2, mod: 3 }).heilung, '4w8+3'));
fall('Zusätzliche Ziele beim Hochstufen (Magisches Geschoss Grad 3: 5 Ziele)', () => assert.equal(zauberAktion(zauber['magic-missile'], { grad: 3 }).ziele, 5));
fall('Formeln zusammenzählen', () => {
  assert.equal(formelPlus('8W6', '1W6', 2), '10w6');
  assert.equal(formelPlus('1W8+2', '1W6', 1), '1w8+1w6+2');
});

// ---------- Schaden aus Texten ----------
fall('Schaden aus Bogen- und Wertblock-Texten', () => {
  assert.deepEqual(schadenAusText('1W8+3 Hieb'), [{ wuerfel: '1W8+3', art: 'hieb' }]);
  assert.deepEqual(schadenAusText('13 (2W6 + 6) Hieb + 3 (1W6) Feuer'), [
    { wuerfel: '2W6+6', art: 'hieb' },
    { wuerfel: '1W6', art: 'feuer' },
  ]);
  assert.deepEqual(schadenAusText('1W6 Stichschaden plus 1W4 Giftschaden'), [
    { wuerfel: '1W6', art: 'stich' },
    { wuerfel: '1W4', art: 'gift' },
  ]);
});
fall('Wertblock: Odem mit Rettungswurf und halbem Schaden', () => {
  const a = wertblockAktion({
    name: 'Giftodem.',
    text: '*Konstitutionsrettungswurf:* SG 11, jede Kreatur in einem 15-Fuß-Kegel. *Fehlschlag:* 21 (6W6) Giftschaden. *Erfolg:* halber Schaden.',
  });
  assert.deepEqual(a.rettung, { attr: 'ko', sg: 11, halb: true });
  assert.deepEqual(a.schaden, [{ wuerfel: '6W6', art: 'gift' }]);
  assert.equal(a.name, 'Giftodem');
});
fall('Wertblock: Angriff aus `angriff`, Text ohne Würfe = nichts', () => {
  const a = wertblockAktion({ name: 'Biss', text: '…', angriff: { art: 'nah', bonus: 4, schaden: '7 (1W10 + 2) Hieb + 3 (1W6) Gift' } });
  assert.equal(a.angriff.bonus, 4);
  assert.equal(a.schaden.length, 2);
  assert.equal(wertblockAktion({ name: 'Mehrfachangriff', text: 'Zwei Angriffe.' }), null);
});

// ---------- Kennwerte wie dnd5e.ts ----------
const bogenRoh = {
  name: 'Mira',
  stufe: 6,
  attribute: { st: 16, ge: 14, ko: 12, in: 8, we: 13, ch: 18 },
  rettungswuerfe: ['we', 'ch'],
  rk: 15,
  zauberAttribut: 'ch',
  angriffe: [{ id: 'a1', name: 'Langschwert', attribut: 'st', geuebt: true, bonus: 1, schaden: '1W8 Hieb', schadenMod: true }],
  zauber: [{ id: 'z1', grad: 3, name: 'Feuerball', bibliothek: 'fireball' }],
};
fall('Bogen-Kennwerte wie bogenWerte (dnd5e.ts)', () => {
  const k = bogenKennwerte(bogenRoh);
  const b = charakterbogen(bogenRoh);
  const w = bogenWerte(b);
  assert.equal(k.ub, w.ub);
  assert.equal(k.zauberSg, w.zauberSg);
  assert.equal(k.zauberAngriff, w.zauberAngriff);
  for (const a of ['st', 'ge', 'ko', 'in', 'we', 'ch']) assert.equal(k.rettung(a), w.rettung[a], a);
  const an = k.angriff('a1');
  assert.equal(an.angriff.bonus, w.angriff(b.angriffe[0]).treffer);
  assert.equal(an.schaden[0].wuerfel, '1w8+3');
});
fall('Wertblock-Kennwerte wie blockWerte (dnd5e.ts)', () => {
  const roh = { hg: '5', attribute: { st: 18, ge: 12, ko: 16, in: 6, we: 10, ch: 7 }, rettungswuerfe: ['ko'], rk: 16 };
  const k = blockKennwerte(roh);
  const w = blockWerte(wertblock(roh));
  assert.equal(k.ub, w.ub);
  assert.equal(k.rettung('ko'), w.rettung.find((r) => r.id === 'ko').wert);
  assert.equal(k.rettung('ge'), w.mod.ge);
  assert.equal(k.rk, 16);
});

// ---------- Rechte ----------
fall('Rechte: Erzeugen nur aus dem eigenen Bogen', () => {
  assert.equal(darfErzeugen({ dm: true }, { art: 'frei' }), true);
  assert.equal(darfErzeugen({ dm: false, eigenerBogen: 'b1' }, { art: 'bogen', dok: 'b1' }), true);
  assert.equal(darfErzeugen({ dm: false, eigenerBogen: 'b1' }, { art: 'bogen', dok: 'b2' }), false);
  assert.equal(darfErzeugen({ dm: false, eigenerBogen: 'b1' }, { art: 'wertblock', dok: 'b1' }), false);
  assert.equal(darfErzeugen({ dm: false, eigenerBogen: null }, { art: 'bogen', dok: 'b1' }), false);
});
fall('Rechte: Rettungswurf – Gegner nur Spielleitung, Figur nur ihr Spieler', () => {
  assert.equal(darfRettung({ dm: true }, { art: 'gegner' }), true);
  assert.equal(darfRettung({ dm: false, spielerId: 's1' }, { art: 'gegner' }), false);
  assert.equal(darfRettung({ dm: false, spielerId: 's1' }, { art: 'figur', spieler: 's1' }), true);
  assert.equal(darfRettung({ dm: false, spielerId: 's1' }, { art: 'figur', spieler: 's2' }), false);
});
fall('Rechte: Schaden auf Gegner nur Spielleitung, außer per Einstellung', () => {
  assert.equal(darfAnwenden({ dm: false, spielerGegner: false }, { art: 'gegner' }), false);
  assert.equal(darfAnwenden({ dm: false, spielerGegner: true }, { art: 'gegner' }), true);
  assert.equal(darfAnwenden({ dm: false, spielerGegner: false }, { art: 'figur' }), true);
  assert.equal(darfAnwenden({ dm: true, spielerGegner: false }, { art: 'gegner' }), true);
});

// ---------- Ziele ----------
const karte = {
  figuren: [{ id: 'f1', name: 'Mira', spieler: 's1' }, { id: 'f2', name: 'Bo' }],
  stempel: [
    { id: 'g1', art: 'gegner', name: 'Goblin 1' },
    { id: 'w1', art: 'wand' },
  ],
};
fall('Ziele ohne Kampf: Figuren und Gegner-Marker', () => {
  assert.deepEqual(
    zielKandidaten(karte).map((z) => `${z.art}:${z.id}`),
    ['figur:f1', 'figur:f2', 'gegner:g1'],
  );
  assert.equal(zielKandidaten(karte)[0].spieler, 's1');
});
fall('Ziele mit Kampf: Teilnehmer der Kampfleiste in Zugfolge', () => {
  const k = { ...karte, kampf: { runde: 1, teilnehmer: [{ id: 'g1', art: 'gegner', name: 'Goblin' }, { id: 'f2', art: 'figur' }] } };
  assert.deepEqual(
    zielKandidaten(k).map((z) => `${z.id}:${z.name}`),
    ['g1:Goblin', 'f2:Bo'],
  );
});
fall('Spieler sehen verborgene Ziele und Rücknahme-Daten nicht', () => {
  const w = { id: 'x', karte: { ziele: [{ id: 'g1', verborgen: true }, { id: 'f1', rueck: { tp: -3 }, angewendet: { menge: 3 } }] } };
  assert.deepEqual(fuerSpieler(w).karte.ziele, [{ id: 'f1', angewendet: { menge: 3 } }]);
});

console.log(`${anzahl} Prüffälle${process.exitCode ? ' – mit Fehlern' : ' bestanden'}`);
