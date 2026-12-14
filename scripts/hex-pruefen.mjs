// Prüffälle für src/hex.ts (Gefechtskarte N7, Sicht N10).
// Aufruf: `npm run pruefen:hex` bzw. `node scripts/hex-pruefen.mjs` (Node ≥ 23 lädt .ts-Dateien ohne Build-Schritt).
import assert from 'node:assert/strict';
import {
  abstand,
  abstandFt,
  ecken,
  feldBreite,
  hexRunden,
  hexZuPixel,
  hexZuVersatz,
  imRaster,
  kantenMitte,
  kartenLayout,
  kartenMasse,
  linie,
  nachbar,
  nachbarn,
  naechsteKante,
  pixelZuHex,
  pxProFt,
  rasterFelder,
  umkreis,
  versatzZuHex,
} from '../src/hex.ts';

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
const nah = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);
const L = kartenLayout(30);
const O = { q: 0, r: 0 };

fall('Abstand zu sich selbst ist 0', () => assert.equal(abstand(O, O), 0));
fall('Alle sechs Nachbarn haben Abstand 1 (5 ft)', () => {
  assert.equal(nachbarn(O).length, 6);
  for (const n of nachbarn(O)) {
    assert.equal(abstand(O, n), 1);
    assert.equal(abstandFt(O, n), 5);
  }
});
fall('Nachbarn sind verschieden', () => assert.equal(new Set(nachbarn({ q: 2, r: -3 }).map((h) => `${h.q},${h.r}`)).size, 6));
fall('nachbar(h, 6) = nachbar(h, 0), nachbar(h, -1) = nachbar(h, 5)', () => {
  assert.deepEqual(nachbar(O, 6), nachbar(O, 0));
  assert.deepEqual(nachbar(O, -1), nachbar(O, 5));
});
fall('Abstand ist symmetrisch und zählt Schritte', () => {
  const a = { q: 3, r: -1 };
  const b = { q: -2, r: 4 };
  assert.equal(abstand(a, b), 5);
  assert.equal(abstand(b, a), 5);
  assert.equal(abstandFt(a, b), 25);
  assert.equal(abstand(O, { q: 2, r: 1 }), 3);
});
fall('Feld → Pixel → Feld ergibt dasselbe Feld', () => {
  for (const h of umkreis({ q: 4, r: -2 }, 4)) assert.deepEqual(pixelZuHex(hexZuPixel(h, L), L), h);
});
fall('Mittenabstand zweier Nachbarn = Feldbreite = 5 ft', () => {
  for (const n of nachbarn(O)) {
    const a = hexZuPixel(O, L);
    const b = hexZuPixel(n, L);
    nah(Math.hypot(b.x - a.x, b.y - a.y), feldBreite(L));
  }
  nah(pxProFt(L) * 5, feldBreite(L));
});
fall('Punkte knapp innerhalb einer Ecke gehören zum Feld', () => {
  const m = hexZuPixel({ q: 1, r: 1 }, L);
  for (const e of ecken({ q: 1, r: 1 }, L)) {
    assert.deepEqual(pixelZuHex({ x: m.x + (e.x - m.x) * 0.95, y: m.y + (e.y - m.y) * 0.95 }, L), { q: 1, r: 1 });
  }
});
fall('hexRunden liefert gültige Würfelkoordinaten, kein −0', () => {
  const h = hexRunden(-0.2, 0.1);
  assert.deepEqual(h, { q: 0, r: 0 });
  assert.ok(!Object.is(h.q, -0) && !Object.is(h.r, -0));
  assert.deepEqual(hexRunden(1.4, -0.6), { q: 1, r: 0 }); // näher an (1,0,-1) als an (1,-1,0)
});
fall('Linie: Anfang, Ende, Länge = Abstand + 1, lückenlos', () => {
  const a = { q: -3, r: 1 };
  const b = { q: 4, r: -2 };
  const l = linie(a, b);
  assert.equal(l.length, abstand(a, b) + 1);
  assert.deepEqual(l[0], a);
  assert.deepEqual(l.at(-1), b);
  for (let i = 1; i < l.length; i++) assert.equal(abstand(l[i - 1], l[i]), 1);
});
fall('Linie gerade entlang einer Achse', () => {
  assert.deepEqual(linie(O, { q: 3, r: 0 }), [O, { q: 1, r: 0 }, { q: 2, r: 0 }, { q: 3, r: 0 }]);
  assert.deepEqual(linie(O, O), [O]);
});
fall('Linie über eine Kante wählt eindeutig ein Feld', () => {
  // (0,0) → (2,-1): genau zwischen (1,0) und (1,-1)
  const l = linie(O, { q: 2, r: -1 });
  assert.equal(l.length, 3);
  assert.equal(abstand(l[0], l[1]) + abstand(l[1], l[2]), 2);
});
fall('Umkreis n hat 3n(n+1)+1 Felder', () => {
  assert.equal(umkreis(O, 0).length, 1);
  assert.equal(umkreis(O, 1).length, 7);
  assert.equal(umkreis(O, 3).length, 37);
  assert.ok(umkreis(O, 3).every((h) => abstand(O, h) <= 3));
});
fall('Versatz ↔ Achse hin und zurück', () => {
  for (let s = 0; s < 6; s++) for (let z = 0; z < 5; z++) assert.deepEqual(hexZuVersatz(versatzZuHex(s, z)), { spalte: s, zeile: z });
  assert.equal(rasterFelder(4, 3).length, 12);
  assert.ok(rasterFelder(4, 3).every((h) => imRaster(h, 4, 3)));
  assert.ok(!imRaster(versatzZuHex(4, 0), 4, 3));
  assert.ok(!imRaster(versatzZuHex(0, -1), 4, 3));
});
fall('Karte beginnt bei (0,0) und alle Felder liegen innerhalb der Maße', () => {
  const m = kartenMasse(5, 4, 30);
  for (const h of rasterFelder(5, 4)) {
    for (const e of ecken(h, L)) {
      assert.ok(e.x >= -1e-6 && e.x <= m.b + 1e-6, `x ${e.x}`);
      assert.ok(e.y >= -1e-6 && e.y <= m.h + 1e-6, `y ${e.y}`);
    }
  }
});
fall('Kanten: Winkel 0/60/120°, Mitte zwischen beiden Feldern', () => {
  for (let i = 0; i < 6; i++) {
    const k = kantenMitte(O, i, L);
    assert.ok([0, 60, 120].includes(k.winkel));
    const a = hexZuPixel(O, L);
    const b = hexZuPixel(nachbar(O, i), L);
    nah(k.x, (a.x + b.x) / 2);
    nah(k.y, (a.y + b.y) / 2);
  }
  assert.equal(kantenMitte(O, 1, L).winkel, 0); // Kante nach unten ist waagerecht
});
fall('naechsteKante findet die Kante zum Nachbarn in Zeigerrichtung', () => {
  for (let i = 0; i < 6; i++) {
    const a = hexZuPixel(O, L);
    const b = hexZuPixel(nachbar(O, i), L);
    const k = naechsteKante({ x: a.x + (b.x - a.x) * 0.4, y: a.y + (b.y - a.y) * 0.4 }, L);
    assert.deepEqual(k.feld, O);
    assert.equal(k.richtung, i);
  }
});

if (process.exitCode) console.error('Hex-Prüffälle fehlgeschlagen.');
else console.log(`✓ ${anzahl} Hex-Prüffälle bestanden`);
