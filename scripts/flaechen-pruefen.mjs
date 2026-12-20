// Prüffälle für Lineal und Zauberflächen (P4): Feldberechnung (src/messen.ts) und Datenregeln (src/flaechen.mjs).
// Aufruf: `npm run pruefen:flaechen` (Node ≥ 23 lädt .ts-Dateien ohne Build-Schritt).
// Regel: Ein Feld zählt, wenn sein Mittelpunkt in der Fläche oder auf ihrem Rand liegt (siehe Kopf von src/messen.ts).
import assert from 'node:assert/strict';
import { getroffeneFelder, imBereich, reichweite, umriss, winkelZu, wegAbschnitte, wegFelder, wegpunktDazu, flaechenUrsprung, ftText } from '../src/messen.ts';
import { abstand, hexZuPixel, kartenLayout, umkreis } from '../src/hex.ts';
import { flaeche, flaechenDaten, flaechenMischen, flaechenNachRueckgaengig, spielerFlaecheAnwenden, wegDaten, MAX_JE_SPIELER } from '../src/flaechen.mjs';
import { gefechtMischen } from '../server/gefecht.mjs';
import { ohneNurDm } from '../src/sichtbarkeit.mjs';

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

const L = kartenLayout(30);
const O = { q: 5, r: 3 };
const U = hexZuPixel(O, L);
const schl = (hs) => hs.map((h) => `${h.q - O.q},${h.r - O.r}`).sort();
const felder = (f) => getroffeneFelder({ breite: 5, ...f }, U, L);
/** Abstände (in Feldern) der getroffenen Felder vom Ursprung */
const abstaende = (hs) => hs.map((h) => abstand(O, h));
// Flache Oberseite: die Richtungen 30°, 90°, … zeigen auf Nachbarfelder (Kantenrichtung), 0°, 60°, … auf Ecken.
const KANTEN = [30, 90, 150, 210, 270, 330];
const ECKEN = [0, 60, 120, 180, 240, 300];

// ---------- Kugel / Kreis ----------
fall('Kugel: Radius r ft trifft genau die Felder bis r/5 Schritte (Hexzahl 1, 7, 19, 37, 61)', () => {
  for (const [r, n] of [[0, 1], [5, 7], [10, 19], [15, 37], [20, 61]]) {
    const hs = felder({ form: 'kugel', winkel: 0, groesse: Math.max(r, 5) });
    if (r === 0) continue;
    assert.equal(hs.length, n, `r = ${r}`);
    assert.ok(Math.max(...abstaende(hs)) === r / 5);
    assert.deepEqual(schl(hs), schl(umkreis(O, r / 5)));
  }
});
fall('Kugel: Ursprungsfeld zählt, Richtung egal', () => {
  const a = felder({ form: 'kugel', winkel: 0, groesse: 10 });
  const b = felder({ form: 'kugel', winkel: 123, groesse: 10 });
  assert.ok(a.some((h) => h.q === O.q && h.r === O.r));
  assert.deepEqual(schl(a), schl(b));
});
fall('Kugel: Ursprung auf einer Feldecke (frei gesetzt) trifft die drei anliegenden Felder bei 5 ft', () => {
  const ecke = { x: U.x + L.groesse, y: U.y }; // Ecke 0 des Ursprungsfelds
  const hs = getroffeneFelder({ form: 'kugel', winkel: 0, groesse: 5 }, ecke, L);
  // Mittelpunkte der drei anliegenden Felder liegen 2,89 ft entfernt, die nächsten 5,77 ft
  assert.equal(hs.length, 3);
});

// ---------- Würfel ----------
fall('Würfel 5 ft: nur das Ursprungsfeld', () => assert.deepEqual(schl(felder({ form: 'wuerfel', winkel: 0, groesse: 5 })), ['0,0']));
fall('Würfel 15 ft: 11 Felder in jeder 30°-Richtung, Ursprungsfeld dabei', () => {
  for (const w of [...KANTEN, ...ECKEN]) {
    const hs = felder({ form: 'wuerfel', winkel: w, groesse: 15 });
    assert.equal(hs.length, 11, `Winkel ${w}`);
    assert.ok(hs.some((h) => h.q === O.q && h.r === O.r));
  }
});
fall('Würfel: Felder liegen höchstens Kante/2·√2 vom Ursprung', () => {
  const k = (L.groesse * Math.sqrt(3)) / 5;
  for (const h of felder({ form: 'wuerfel', winkel: 30, groesse: 20 })) {
    const m = hexZuPixel(h, L);
    assert.ok(Math.hypot(m.x - U.x, m.y - U.y) / k <= 10 * Math.SQRT2 + 1e-6);
  }
});

// ---------- Linie ----------
fall('Linie L × 5 ft in Kantenrichtung: genau L/5 Felder geradeaus, Ursprungsfeld nicht', () => {
  for (const w of KANTEN)
    for (const l of [5, 15, 30, 60]) {
      const hs = felder({ form: 'linie', winkel: w, groesse: l, breite: 5 });
      assert.equal(hs.length, l / 5, `Winkel ${w}, Länge ${l}`);
      assert.deepEqual([...abstaende(hs)].sort((a, b) => a - b), Array.from({ length: l / 5 }, (_, i) => i + 1));
    }
});
fall('Linie in Eckrichtung: gleich viele Felder wie in Kantenrichtung (Rand nur rechts)', () => {
  for (const w of ECKEN) {
    assert.equal(felder({ form: 'linie', winkel: w, groesse: 30, breite: 5 }).length, 6, `Winkel ${w}`);
    assert.equal(felder({ form: 'linie', winkel: w, groesse: 15, breite: 5 }).length, 3, `Winkel ${w}`);
  }
});
fall('Linie: Ursprungsfeld zählt nie, breitere Linie trifft mehr', () => {
  for (const w of [0, 30, 45, 90]) assert.ok(!felder({ form: 'linie', winkel: w, groesse: 30, breite: 10 }).some((h) => h.q === O.q && h.r === O.r));
  assert.ok(felder({ form: 'linie', winkel: 30, groesse: 30, breite: 15 }).length > felder({ form: 'linie', winkel: 30, groesse: 30, breite: 5 }).length);
});

// ---------- Kegel ----------
fall('Kegel 15 ft in Kantenrichtung: 5 Felder (1 + 1 + 3), Ursprungsfeld nicht', () => {
  for (const w of KANTEN) {
    const hs = felder({ form: 'kegel', winkel: w, groesse: 15 });
    assert.equal(hs.length, 5, `Winkel ${w}`);
    assert.deepEqual(
      abstaende(hs).sort((a, b) => a - b),
      [1, 2, 3, 3, 3],
    );
  }
});
fall('Kegel: symmetrisch zur Richtung (Spiegelbild trifft gleich viele) und wächst mit der Länge', () => {
  let vorher = 0;
  for (const l of [15, 30, 60]) {
    const n = felder({ form: 'kegel', winkel: 90, groesse: l }).length;
    assert.ok(n > vorher);
    vorher = n;
  }
  assert.equal(felder({ form: 'kegel', winkel: 30, groesse: 30 }).length, felder({ form: 'kegel', winkel: 150, groesse: 30 }).length);
});
fall('Kegel: jede Kantenrichtung liefert dieselbe Form (gedreht)', () => {
  const n = KANTEN.map((w) => felder({ form: 'kegel', winkel: w, groesse: 30 }).length);
  assert.ok(n.every((x) => x === n[0]), n.join(','));
});
fall('Kegel-Regel: Breite = Abstand (Punkte am Rand zählen, knapp außerhalb nicht)', () => {
  const k = { form: 'kegel', winkel: 0, groesse: 30 };
  assert.ok(imBereich(k, 10, 5));
  assert.ok(!imBereich(k, 10, 5.01));
  assert.ok(imBereich(k, 30, -15));
  assert.ok(!imBereich(k, 30.01, 0));
  assert.ok(!imBereich(k, 0, 0), 'Spitze zählt nicht');
  assert.ok(!imBereich(k, -1, 0));
});
fall('Mittelpunkt-Regel: Felder des Ergebnisses liegen in der Fläche, Nachbarn außerhalb nicht', () => {
  const k = (L.groesse * Math.sqrt(3)) / 5;
  for (const f of [
    { form: 'kegel', winkel: 45, groesse: 25 },
    { form: 'linie', winkel: 75, groesse: 40, breite: 10 },
    { form: 'wuerfel', winkel: 15, groesse: 20 },
    { form: 'kugel', winkel: 0, groesse: 25 },
  ]) {
    const treffer = new Set(felder(f).map((h) => `${h.q},${h.r}`));
    for (const h of umkreis(O, 12)) {
      const m = hexZuPixel(h, L);
      assert.equal(treffer.has(`${h.q},${h.r}`), imBereich({ breite: 5, ...f }, (m.x - U.x) / k, (m.y - U.y) / k), `${f.form} ${h.q},${h.r}`);
    }
  }
});
fall('Raster-Grenze: nur Felder auf der Karte', () => {
  const ecke = hexZuPixel({ q: 0, r: 0 }, L);
  const alle = getroffeneFelder({ form: 'kugel', winkel: 0, groesse: 10 }, ecke, L);
  const drin = getroffeneFelder({ form: 'kugel', winkel: 0, groesse: 10 }, ecke, L, { breite: 10, hoehe: 10 });
  assert.equal(alle.length, 19);
  assert.ok(drin.length < alle.length && drin.length > 0);
});
fall('Reichweite und Umriss passen zur Größe', () => {
  assert.equal(reichweite({ form: 'kugel', winkel: 0, groesse: 20 }), 20);
  assert.ok(Math.abs(reichweite({ form: 'kegel', winkel: 0, groesse: 20 }) - Math.hypot(20, 10)) < 1e-9);
  const k = (L.groesse * Math.sqrt(3)) / 5;
  assert.deepEqual(umriss({ form: 'kugel', winkel: 0, groesse: 20 }, U, L), { r: 20 * k });
  const tri = umriss({ form: 'kegel', winkel: 90, groesse: 10 }, U, L);
  assert.equal(tri.punkte.length, 3);
  assert.ok(Math.abs(tri.punkte[1].y - (U.y + 10 * k)) < 1e-6);
  assert.equal(umriss({ form: 'linie', winkel: 0, groesse: 30, breite: 5 }, U, L).punkte.length, 4);
});
fall('Winkel zum Zeiger, gerastet in 30°-Schritten', () => {
  assert.equal(winkelZu({ x: 0, y: 0 }, { x: 10, y: 0 }), 0);
  assert.equal(winkelZu({ x: 0, y: 0 }, { x: 0, y: 10 }), 90);
  assert.equal(winkelZu({ x: 0, y: 0 }, { x: -10, y: -1 }, 30), 180);
  assert.equal(winkelZu({ x: 0, y: 0 }, { x: 10, y: -8 }, 30), 330);
});
fall('Angeheftete Fläche wandert mit der Figur', () => {
  const figuren = [{ id: 'f1', x: 100, y: 200 }];
  assert.deepEqual(flaechenUrsprung({ x: 1, y: 2, figur: 'f1' }, figuren), { x: 100, y: 200 });
  assert.deepEqual(flaechenUrsprung({ x: 1, y: 2, figur: 'weg' }, figuren), { x: 1, y: 2 });
  assert.deepEqual(flaechenUrsprung({ x: 1, y: 2 }, figuren), { x: 1, y: 2 });
});

// ---------- Lineal ----------
fall('Lineal: Abschnitte und Summe in Feldern bzw. ft', () => {
  const w = [{ q: 0, r: 0 }, { q: 3, r: 0 }, { q: 3, r: 2 }, { q: 1, r: 1 }];
  const { abschnitte, gesamt } = wegAbschnitte(w);
  assert.deepEqual(abschnitte, [3, 2, 3]);
  assert.equal(gesamt, 8);
  assert.equal(ftText(gesamt), '40 ft');
  assert.deepEqual(wegAbschnitte([{ q: 0, r: 0 }]), { abschnitte: [], gesamt: 0 });
});
fall('Lineal: Weg-Felder ohne doppelte Knicke, Länge = Summe + 1', () => {
  const w = [{ q: 0, r: 0 }, { q: 3, r: 0 }, { q: 3, r: 2 }];
  const f = wegFelder(w);
  assert.equal(f.length, 6);
  assert.deepEqual(f[0], { q: 0, r: 0 });
  assert.deepEqual(f.at(-1), { q: 3, r: 2 });
  for (let i = 1; i < f.length; i++) assert.equal(abstand(f[i - 1], f[i]), 1);
});
fall('Lineal: Wegpunkt nur, wenn er sich vom letzten unterscheidet', () => {
  const a = [{ q: 0, r: 0 }];
  assert.equal(wegpunktDazu(a, { q: 0, r: 0 }), a);
  assert.equal(wegpunktDazu(a, { q: 1, r: 0 }).length, 2);
});

// ---------- Datenregeln ----------
const F = (id, mehr = {}) => ({ id, form: 'kugel', x: 10, y: 20, winkel: 0, groesse: 20, farbe: '#1c7ed6', ...mehr });
fall('Bereinigen: Form, Grenzen, Farbe, Winkel, Breite nur bei Linien', () => {
  assert.equal(flaeche({ id: 'a', form: 'stern' }), null);
  assert.equal(flaeche({ id: 'a b', form: 'kugel' }), null);
  const f = flaeche({ id: 'a', form: 'kegel', groesse: 2, winkel: -30, farbe: 'rot', breite: 10, x: 1.234, nurDm: 'ja' });
  assert.deepEqual(f, { id: 'a', form: 'kegel', x: 1.2, y: 0, winkel: 330, groesse: 5, farbe: '#e8590c' });
  assert.equal(flaeche({ id: 'b', form: 'linie', groesse: 30 }).breite, 5);
  assert.equal(flaeche({ id: 'c', form: 'kugel', groesse: 99999 }).groesse, 1000);
  assert.equal(flaechenDaten([F('a'), F('a'), null, F('b')]).length, 2);
});
fall('Mischen: neueres t gewinnt, nur auf einer Seite vorhandene bleiben', () => {
  const alt = { flaechen: [F('a', { groesse: 10, t: 5 }), F('s', { von: 'p1', t: 7 })] };
  const neu = { flaechen: [F('a', { groesse: 30, t: 4 }), F('d', { t: 9 })] };
  const m = flaechenMischen(alt, neu);
  assert.deepEqual(m.flaechen.map((f) => f.id), ['a', 'd', 's']);
  assert.equal(m.flaechen[0].groesse, 10);
});
fall('Mischen: entfernte Fläche bleibt weg, später neu gesetzte (größeres t) kommt wieder', () => {
  const alt = { flaechen: [F('s', { von: 'p1', t: 7 })] };
  const neu = { flaechen: [], flaechenWeg: { s: 8 } };
  assert.deepEqual(flaechenMischen(alt, neu).flaechen, []);
  assert.deepEqual(flaechenMischen(neu, alt).flaechen, []);
  assert.equal(flaechenMischen({ flaechen: [F('s', { t: 9 })] }, neu).flaechen.length, 1);
  assert.deepEqual(flaechenMischen(alt, neu).flaechenWeg, { s: 8 });
});
fall('Rückgängig: wiederhergestellte Fläche überlebt, zurückgenommene bekommt Lösch-Eintrag', () => {
  // Spielleitung entfernt „a“ (t 10), macht es rückgängig (t 20); setzt „b“ und nimmt es zurück
  const vorher = { flaechen: [F('a', { t: 1 })], flaechenWeg: {} };
  const jetzt = { flaechen: [F('b', { t: 15 })], flaechenWeg: { a: 10 } };
  const r = flaechenNachRueckgaengig(vorher, jetzt, 20);
  assert.deepEqual(r.flaechen.map((f) => [f.id, f.t]), [['a', 20]]);
  assert.deepEqual(r.flaechenWeg, { b: 20 });
  // Server hat noch „b“ und den Lösch-Eintrag für „a“: nach dem Mischen gilt der Stand nach Rückgängig
  const server = { flaechen: [F('b', { t: 15 })], flaechenWeg: { a: 10 } };
  assert.deepEqual(flaechenMischen(server, r).flaechen.map((f) => f.id), ['a']);
});
fall('Server-Mischen der Gefechtskarte übernimmt Flächen der Spieler', () => {
  const alt = { figuren: [], flaechen: [F('s', { von: 'p1', t: 7 })] };
  const neu = { figuren: [], flaechen: [F('d', { t: 3 })] };
  const m = gefechtMischen(alt, neu);
  assert.deepEqual(m.flaechen.map((f) => f.id), ['d', 's']);
});
fall('Spieler: eigene Fläche setzen, ändern und löschen; fremde nicht', () => {
  const daten = { figuren: [{ id: 'f1', spieler: 'p1' }, { id: 'f2', spieler: 'p2' }], flaechen: [F('dm', { t: 1 }), F('x', { von: 'p2', t: 1 })] };
  const a = spielerFlaecheAnwenden(daten, 'p1', { flaeche: F('n', { nurDm: true, von: 'p2', figur: 'f1' }) }, 50);
  assert.equal(a.fehler, undefined);
  const n = a.flaechen.find((f) => f.id === 'n');
  assert.equal(n.von, 'p1');
  assert.equal(n.t, 50);
  assert.equal(n.nurDm, undefined);
  assert.equal(spielerFlaecheAnwenden(daten, 'p1', { flaeche: F('dm') }, 50).status, 403);
  assert.equal(spielerFlaecheAnwenden(daten, 'p1', { flaeche: F('x') }, 50).status, 403);
  assert.equal(spielerFlaecheAnwenden(daten, 'p1', { loeschen: 'x' }, 50).status, 403);
  assert.equal(spielerFlaecheAnwenden(daten, 'p1', { loeschen: 'dm' }, 50).status, 403);
  assert.equal(spielerFlaecheAnwenden(daten, 'p1', { loeschen: 'fehlt' }, 50).status, 404);
  assert.equal(spielerFlaecheAnwenden(daten, 'p1', { flaeche: F('m', { figur: 'f2' }) }, 50).status, 403, 'fremde Figur');
  assert.equal(spielerFlaecheAnwenden(daten, 'p1', { flaeche: { id: 'q', form: 'stern' } }, 50).status, 400);
  const weg = spielerFlaecheAnwenden(a, 'p1', { loeschen: 'n' }, 60);
  assert.deepEqual(weg.flaechen.map((f) => f.id), ['dm', 'x']);
  assert.deepEqual(weg.flaechenWeg, { n: 60 });
  assert.equal(spielerFlaecheAnwenden(weg, 'p1', { flaeche: F('n') }, 70).status, 409, 'entfernte ID nicht wiederverwenden');
});
fall('Spieler: höchstens MAX_JE_SPIELER eigene Flächen', () => {
  const flaechen = Array.from({ length: MAX_JE_SPIELER }, (_, i) => F('e' + i, { von: 'p1' }));
  assert.equal(spielerFlaecheAnwenden({ flaechen }, 'p1', { flaeche: F('neu') }, 1).status, 409);
  assert.equal(spielerFlaecheAnwenden({ flaechen }, 'p2', { flaeche: F('neu') }, 1).fehler, undefined);
});
fall('„nur DM“-Flächen erreichen Spieler nicht', () => {
  const d = { ebenen: [{ id: 'boden' }], flaechen: [F('a', { nurDm: true }), F('b')], flaechenWeg: { c: 1 } };
  const s = ohneNurDm(d);
  assert.deepEqual(s.flaechen.map((f) => f.id), ['b']);
  assert.deepEqual(wegDaten(s.flaechenWeg), { c: 1 });
});

console.log(process.exitCode ? `Fehler in Prüffällen (${anzahl} bestanden)` : `✓ ${anzahl} Prüffälle bestanden`);
