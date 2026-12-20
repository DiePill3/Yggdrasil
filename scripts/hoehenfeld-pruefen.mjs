// Prüffälle für src/hoehenfeld.ts (3D-Ansicht Kartenmaler, N8).
// Aufruf: `npm run pruefen:hoehe` bzw. `node scripts/hoehenfeld-pruefen.mjs` (Node ≥ 23 lädt .ts-Dateien ohne Build-Schritt).
import assert from 'node:assert/strict';
import { HOEHE, RAUHEIT, hoeheBei, hoehenfeld } from '../src/hoehenfeld.ts';
import { GELAENDE, MEER, dekodieren, kodieren } from '../src/kartenmaler.ts';

let anzahl = 0;
function fall(name, f) {
  try {
    f();
    anzahl++;
  } catch (e) {
    console.error(`✗ ${name}`);
    throw e;
  }
}

const GRAS = GELAENDE.findIndex((g) => g.name === 'Grasland');
const BERG = GELAENDE.findIndex((g) => g.name === 'Gebirge');
const SUMPF = GELAENDE.findIndex((g) => g.name === 'Sumpf');

/** Raster b×h, gefüllt mit `wert`; `f(x, y)` darf einzelne Zellen überschreiben */
function raster(b, h, wert, f) {
  const r = new Uint8Array(b * h).fill(wert);
  if (f) for (let y = 0; y < h; y++) for (let x = 0; x < b; x++) r[y * b + x] = f(x, y) ?? r[y * b + x];
  return r;
}

fall('eine Höhe und Rauheit je Geländeart', () => {
  assert.equal(HOEHE.length, GELAENDE.length);
  assert.equal(RAUHEIT.length, GELAENDE.length);
  assert.ok(HOEHE[MEER] < 0, 'Meer liegt unter dem Wasserspiegel');
  assert.equal(Math.max(...HOEHE), HOEHE[BERG], 'Gebirge ist am höchsten');
  assert.equal(Math.min(...HOEHE.filter((_, i) => i !== MEER)), HOEHE[SUMPF], 'Sumpf ist das tiefste Land');
});

fall('Feldgröße: eine Höhe je Zellecke', () => {
  assert.equal(hoehenfeld(raster(7, 5, GRAS), 7, 5).length, 8 * 6);
});

fall('nur Meer bleibt überall unter Wasser', () => {
  const f = hoehenfeld(raster(20, 12, MEER), 20, 12);
  assert.ok(f.every((v) => v < 0));
});

fall('gleichförmiges Land ohne Rauschen ist flach und hat genau die Grundhöhe', () => {
  const f = hoehenfeld(raster(10, 10, GRAS), 10, 10, { rauschen: false });
  for (const v of f) assert.ok(Math.abs(v - HOEHE[GRAS]) < 1e-6);
});

fall('Gebirgsmitte höher als Gebirgsrand, Rand höher als Grasland', () => {
  const r = raster(40, 40, GRAS, (x, y) => (x >= 10 && x < 30 && y >= 10 && y < 30 ? BERG : undefined));
  const f = hoehenfeld(r, 40, 40, { rauschen: false });
  const mitte = hoeheBei(f, 40, 40, 20, 20);
  const rand = hoeheBei(f, 40, 40, 10.5, 20);
  const gras = hoeheBei(f, 40, 40, 2, 2);
  assert.ok(mitte > rand && rand > gras, `${mitte} > ${rand} > ${gras}`);
  assert.ok(mitte <= HOEHE[BERG] + 1e-6, 'Glätten überschreitet die Grundhöhe nicht');
});

fall('Küste: Ecken nur an Land über, nur an Meer unter dem Wasserspiegel', () => {
  // Insel 4×4 mitten im Meer: starkes Glätten zieht sie Richtung Meer, die Klammer hält sie über Wasser
  const r = raster(16, 16, MEER, (x, y) => (x >= 6 && x < 10 && y >= 6 && y < 10 ? SUMPF : undefined));
  const f = hoehenfeld(r, 16, 16, { glaetten: 6 });
  assert.ok(hoeheBei(f, 16, 16, 8, 8) > 0, 'Inselmitte über Wasser');
  assert.ok(hoeheBei(f, 16, 16, 7, 7) > 0);
  assert.ok(hoeheBei(f, 16, 16, 3, 3) < 0, 'offenes Meer unter Wasser');
  assert.ok(hoeheBei(f, 16, 16, 5, 8) < 0, 'Ecke neben der Insel, nur Meer');
});

fall('gleiches Raster → gleiches Feld (Rauschen ist fest)', () => {
  const r = dekodieren(kodieren(raster(30, 20, GRAS, (x, y) => ((x * 7 + y * 3) % 11 === 0 ? BERG : undefined))), 30 * 20);
  const a = hoehenfeld(r, 30, 20);
  const b = hoehenfeld(r, 30, 20);
  assert.deepEqual(a, b);
  assert.ok(a.every(Number.isFinite));
});

fall('hoeheBei: Ecken exakt, dazwischen linear, außerhalb geklemmt', () => {
  // 1×1-Raster → 2×2 Ecken, von Hand gesetzt
  const f = new Float32Array([0, 1, 2, 3]);
  assert.equal(hoeheBei(f, 1, 1, 0, 0), 0);
  assert.equal(hoeheBei(f, 1, 1, 1, 1), 3);
  assert.equal(hoeheBei(f, 1, 1, 0.5, 0), 0.5);
  assert.equal(hoeheBei(f, 1, 1, 0.5, 0.5), 1.5);
  assert.equal(hoeheBei(f, 1, 1, -5, 9), 2);
});

console.log(`✓ ${anzahl} Prüffälle Höhenfeld`);
