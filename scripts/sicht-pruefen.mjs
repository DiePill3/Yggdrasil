// Prüffälle für src/sicht.ts (Sicht der Spielfiguren, N10).
// Aufruf: `npm run pruefen:sicht` bzw. `node scripts/sicht-pruefen.mjs` (Node ≥ 23 lädt .ts-Dateien ohne Build-Schritt).
import assert from 'node:assert/strict';
import { hexSchluessel, hexZuPixel, kantenMitte, kartenLayout, nachbar, rasterFelder, versatzZuHex } from '../src/hex.ts';
import { stempelArt } from '../src/stempel.ts';
import { beleuchtung, bogenSicht, erkundetErgaenzen, lichtArt, schneidet, sichtFelder, waendeAusStempeln } from '../src/sicht.ts';
import { ecken } from '../src/hex.ts';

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
const FELD_PX = 30 * Math.sqrt(3);
const B = 30;
const H = 30;
/** Feld in derselben Spalte wie M, n Felder (= n × 5 ft) weiter unten */
const M = versatzZuHex(10, 5);
const unten = (n) => versatzZuHex(10, 5 + n);
const mitte = hexZuPixel(M, L);
const auge = (dunkelsicht = 0) => ({ ...mitte, dunkelsicht });
const karte = (o = {}) => ({ breite: B, hoehe: H, layout: L, grundlicht: 'dunkel', waende: [], lichter: [], ...o });
const k = hexSchluessel;
const fackel = () => ({ ...mitte, hell: lichtArt('fackel').hell, daemmrig: lichtArt('fackel').daemmrig });

/** Stempel auf allen sechs Kanten des Feldes h; `tuer` = Richtung, in der statt der Wand eine Tür sitzt */
function raum(h, tuer = -1, offen = false) {
  return Array.from({ length: 6 }, (_, i) => {
    const km = kantenMitte(h, i, L);
    return { art: i === tuer ? 'tuer-holz' : 'wand-stein', x: km.x, y: km.y, drehung: km.winkel, skala: 1, ...(i === tuer && offen ? { offen: true } : {}) };
  });
}
const waende = (stempel) => waendeAusStempeln(stempel, stempelArt, FELD_PX);

fall('Dunkle Höhle ohne Licht und ohne Dunkelsicht: nichts sichtbar', () => {
  const k0 = karte();
  assert.equal(beleuchtung(k0).size, 0);
  assert.equal(sichtFelder(k0, [auge(0)]).size, 0);
});

fall('Fackel: hell bis 20 ft, dämmrig bis 40 ft, dahinter dunkel', () => {
  const kf = karte({ lichter: [fackel()] });
  const s = sichtFelder(kf, [auge(0)]);
  assert.equal(s.get(k(M)), 2);
  assert.equal(s.get(k(unten(4))), 2, '20 ft hell');
  assert.equal(s.get(k(unten(5))), 1, '25 ft dämmrig');
  assert.equal(s.get(k(unten(8))), 1, '40 ft dämmrig');
  assert.equal(s.has(k(unten(9))), false, '45 ft nicht mehr sichtbar');
  // Alle sichtbaren Felder liegen innerhalb von 40 ft
  const l = beleuchtung(kf);
  for (const h of rasterFelder(B, H)) {
    const d = Math.max(Math.abs(h.q - M.q), Math.abs(h.r - M.r), Math.abs(-h.q - h.r + M.q + M.r)) * 5;
    assert.equal(l.has(k(h)), d <= 40, `Feld ${k(h)} in ${d} ft`);
  }
});

fall('Kerze 5/10 ft und Laterne 30/60 ft', () => {
  const kerze = beleuchtung(karte({ lichter: [{ ...mitte, hell: 5, daemmrig: 10 }] }));
  assert.equal(kerze.get(k(unten(1))), 2);
  assert.equal(kerze.get(k(unten(2))), 1);
  assert.equal(kerze.has(k(unten(3))), false);
  const laterne = beleuchtung(karte({ lichter: [{ ...mitte, hell: 30, daemmrig: 60 }] }));
  assert.equal(laterne.get(k(unten(6))), 2);
  assert.equal(laterne.get(k(unten(12))), 1);
  assert.equal(laterne.has(k(unten(13))), false);
});

fall('Dunkelsicht 60 ft im Dunkeln: bis 60 ft (dämmrig), weiter nicht', () => {
  const s = sichtFelder(karte(), [auge(60)]);
  assert.equal(s.get(k(unten(12))), 1);
  assert.equal(s.has(k(unten(13))), false);
});

fall('Dunkelsicht macht Dämmerlicht hell (5e)', () => {
  const s = sichtFelder(karte({ grundlicht: 'daemmrig' }), [auge(60)]);
  assert.equal(s.get(k(unten(3))), 2);
  assert.equal(s.get(k(unten(20))), 1, 'außerhalb der Dunkelsicht bleibt es dämmrig, aber sichtbar');
});

fall('Hell: ohne Wände ist die ganze Karte sichtbar', () => {
  assert.equal(sichtFelder(karte({ grundlicht: 'hell' }), [auge(0)]).size, B * H);
});

fall('Wände blockieren 120 ft Dunkelsicht', () => {
  const offen = sichtFelder(karte(), [auge(120)]);
  assert.ok(offen.size > 100);
  const zu = sichtFelder(karte({ waende: waende(raum(M)) }), [auge(120)]);
  assert.deepEqual([...zu.keys()], [k(M)], 'nur das eigene Feld im geschlossenen Raum');
  // Eine einzelne Wand verdeckt das Feld direkt dahinter und das übernächste, nicht aber die andere Seite
  const eine = raum(M).filter((_, i) => i === 1); // Kante nach unten
  const s = sichtFelder(karte({ waende: waende(eine) }), [auge(120)]);
  assert.equal(s.has(k(unten(1))), false);
  assert.equal(s.has(k(unten(2))), false);
  assert.equal(s.has(k(nachbar(M, 4))), true);
});

fall('Geschlossene Tür blockiert, offene nicht', () => {
  const tuerRichtung = 1;
  const hinter = nachbar(M, tuerRichtung);
  const zu = sichtFelder(karte({ waende: waende(raum(M, tuerRichtung, false)) }), [auge(120)]);
  assert.deepEqual([...zu.keys()], [k(M)]);
  const auf = sichtFelder(karte({ waende: waende(raum(M, tuerRichtung, true)) }), [auge(120)]);
  assert.ok(auf.has(k(hinter)), 'Feld hinter der offenen Tür');
  assert.ok(auf.has(k(unten(4))), 'Blick durch die Tür weiter geradeaus');
  assert.equal(auf.has(k(nachbar(M, 4))), false, 'Gegenseite bleibt hinter der Wand');
});

fall('Licht dringt nicht durch Wände', () => {
  const l = beleuchtung(karte({ lichter: [fackel()], waende: waende(raum(M)) }));
  assert.deepEqual([...l.keys()], [k(M)]);
});

fall('Licht hinter einer Wand: beleuchtetes Feld nur mit Sichtlinie sichtbar', () => {
  // Fackel 30 ft weiter unten, Betrachter ohne Dunkelsicht sieht das beleuchtete Feld über die Entfernung
  const ziel = unten(10);
  const fern = { ...hexZuPixel(ziel, L), hell: 20, daemmrig: 40 };
  const s = sichtFelder(karte({ lichter: [fern] }), [auge(0)]);
  assert.equal(s.get(k(ziel)), 2);
  assert.equal(s.has(k(M)), false, 'eigenes Feld liegt im Dunkeln (50 ft)');
  const s2 = sichtFelder(karte({ lichter: [fern], waende: waende(raum(M)) }), [auge(0)]);
  assert.equal(s2.size, 0);
});

fall('Mehrere Augen: Vereinigung', () => {
  const a = auge(60);
  const b = { ...hexZuPixel(unten(20), L), dunkelsicht: 60 };
  const s = sichtFelder(karte(), [a, b]);
  assert.ok(s.has(k(unten(1))) && s.has(k(unten(21))));
});

fall('Schräge Wände (P22): Wandraster liefert dieselben Felder wie die Prüfung jeder Wand', () => {
  // 40 schräge Stücke rund um das Auge (mehr als 12: das Raster wird benutzt)
  const waende = Array.from({ length: 40 }, (_, i) => {
    const w = (i / 40) * Math.PI * 2;
    const r = 120 + (i % 5) * 45;
    const a = { x: mitte.x + Math.cos(w) * r, y: mitte.y + Math.sin(w) * r };
    return { a, b: { x: a.x + Math.cos(w + 1.2) * 60, y: a.y + Math.sin(w + 1.2) * 60 } };
  });
  const s = sichtFelder(karte({ grundlicht: 'hell', waende }), [auge(0)]);
  const frei = (p, q) => !waende.some((w) => schneidet(p, q, w));
  let gleich = 0;
  for (const h of rasterFelder(B, H)) {
    const m = hexZuPixel(h, L);
    const sichtbar = frei(mitte, m) || ecken(h, L).some((e) => frei(mitte, { x: (m.x + e.x) / 2, y: (m.y + e.y) / 2 }));
    assert.equal(s.has(k(h)), sichtbar, `Feld ${k(h)}`);
    gleich++;
  }
  assert.equal(gleich, B * H);
  assert.ok(s.size < B * H, 'die Wände werfen Schatten');
});

fall('Erkundet ergänzen', () => {
  assert.equal(erkundetErgaenzen(['1,1'], ['1,1']), null);
  assert.deepEqual(erkundetErgaenzen(['1,1'], ['1,1', '2,0']), ['1,1', '2,0']);
});

fall('Werte aus dem 5e-Bogen', () => {
  assert.deepEqual(bogenSicht({ volk: 'Hügelzwerg' }), { dunkelsicht: 60 });
  assert.deepEqual(bogenSicht({ volk: 'Drow' }), { dunkelsicht: 120 });
  assert.deepEqual(bogenSicht({ volk: 'Mensch' }), { dunkelsicht: 0 });
  assert.equal(bogenSicht({ volk: 'Mensch', merkmale: 'Dunkelsicht 18 m' }).dunkelsicht, 60);
  assert.equal(bogenSicht({ volk: 'Elf', merkmale: 'Überlegene Dunkelsicht: 120 ft' }).dunkelsicht, 120);
  assert.equal(bogenSicht({ notizen: 'Licht: Laterne' }).licht, 'laterne');
  assert.equal(bogenSicht({ ausruestung: [{ name: 'Fackel' }] }).licht, undefined);
  assert.equal(bogenSicht({ ausruestung: [{ name: 'Fackel (brennt)' }] }).licht, 'fackel');
});

console.log(process.exitCode ? 'Sicht: Fehler (siehe oben)' : `Sicht: ${anzahl} Prüffälle bestanden`);
