// Prüffälle für den Zielmodus (P15): Reichweite auf dem Hexraster, angrenzend, große Figuren, Flächentreffer,
// Zielanzahl, Filter und die Nachprüfung der Ziele eines Spielers auf dem Server (Rechte).
// Aufruf: `npm run pruefen:zielen` (Node ≥ 23 lädt .ts-Dateien ohne Build-Schritt).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  angriffPlan,
  dingGroesse,
  filterPasst,
  flaechenZiele,
  haltungVon,
  kartenDinge,
  koerperFelder,
  planFlaeche,
  punktAbstand,
  reichweiteAusText,
  reichweitePruefen,
  wertblockPlan,
  zauberPlan,
  zielAbstand,
  zieleNachpruefen,
} from '../src/zielen.ts';
import { hexZuPixel, kartenLayout } from '../src/hex.ts';
import { spielerZielePruefen } from '../server/wurfkarten.mjs';

const L = kartenLayout(30);
const wurzel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const zauber = fs
  .readdirSync(path.join(wurzel, 'src/bibliothek/zauber'))
  .flatMap((d) => JSON.parse(fs.readFileSync(path.join(wurzel, 'src/bibliothek/zauber', d), 'utf8')));
const Z = (id) => {
  const z = zauber.find((x) => x.id === id);
  assert.ok(z, `Zauber ${id} fehlt`);
  return z;
};
const waffen = JSON.parse(fs.readFileSync(path.join(wurzel, 'src/bibliothek/gegenstaende/waffen-ruestungen.json'), 'utf8')).filter((g) => g.kategorie === 'waffe');

/** Ding auf Feld (q, r) mit Größe n */
const auf = (id, q, r, n = 1) => ({ id, ...hexZuPixel({ q, r }, L), n });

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

// ---------------------------------------------------------------- Reichweite auf dem Hexraster

fall('Abstand: Nachbarfeld = 5 ft, drei Felder = 15 ft, auch schräg', () => {
  const a = auf('a', 0, 0);
  assert.equal(zielAbstand(a, auf('b', 1, 0), L), 5);
  assert.equal(zielAbstand(a, auf('b', 0, 1), L), 5);
  assert.equal(zielAbstand(a, auf('b', 3, 0), L), 15);
  assert.equal(zielAbstand(a, auf('b', 2, 1), L), 15);
  assert.equal(zielAbstand(a, auf('b', -1, -2), L), 15);
  assert.equal(zielAbstand(a, a, L), 0);
});

fall('Reichweite 120 ft: 24 Felder ja, 25 Felder nein', () => {
  const plan = zauberPlan(Z('magic-missile'));
  const a = auf('a', 0, 0);
  assert.equal(reichweitePruefen(plan, zielAbstand(a, auf('b', 24, 0), L)).ok, true);
  assert.equal(reichweitePruefen(plan, zielAbstand(a, auf('b', 25, 0), L)).ok, false);
});

fall('Berührung: nur angrenzend (5 ft)', () => {
  const plan = zauberPlan(Z('cure-wounds'));
  assert.equal(plan.reichweite, 5);
  assert.equal(plan.nah, 5);
  const a = auf('a', 0, 0);
  assert.equal(reichweitePruefen(plan, zielAbstand(a, auf('b', 1, 0), L)).ok, true);
  const weit = reichweitePruefen(plan, zielAbstand(a, auf('b', 2, 0), L));
  assert.equal(weit.ok, false);
  assert.equal(weit.grund, 'nicht angrenzend');
  // sich selbst berühren
  assert.equal(reichweitePruefen(plan, zielAbstand(a, a, L)).ok, true);
});

fall('Nahkampf: Waffe 5 ft, Langwaffe 10 ft, Wertblock „Reichweite 10 ft“', () => {
  const schwert = angriffPlan({ name: 'Langschwert', notiz: '' }, waffen);
  assert.equal(schwert.reichweite, 5);
  const helle = angriffPlan({ name: 'Hellebarde', notiz: '' }, waffen);
  assert.equal(helle.reichweite, 10);
  const a = auf('a', 0, 0);
  assert.equal(reichweitePruefen(helle, zielAbstand(a, auf('b', 2, 0), L)).ok, true);
  assert.equal(reichweitePruefen(schwert, zielAbstand(a, auf('b', 2, 0), L)).ok, false);
  const klaue = wertblockPlan({ text: '*Nahkampfangriffswurf:* +10, Reichweite 10 ft.', angriff: { art: 'nah', bonus: 10, reichweite: 10 } });
  assert.equal(klaue.reichweite, 10);
  assert.equal(klaue.nah, 10);
});

fall('Fernkampf: normale/lange Reichweite → Nachteil, darüber nicht wählbar', () => {
  const bogen = angriffPlan({ name: 'Langbogen', notiz: '' }, waffen);
  assert.equal(bogen.normal, 150);
  assert.equal(bogen.reichweite, 600);
  assert.deepEqual(reichweitePruefen(bogen, 150), { ok: true, nachteil: false, nah: false });
  assert.deepEqual(reichweitePruefen(bogen, 155), { ok: true, nachteil: true, nah: false });
  assert.equal(reichweitePruefen(bogen, 605).ok, false);
  // Reichweite aus der Notiz gewinnt; Wurfwaffe: nah 5 ft und fern 20/60
  const dolch = angriffPlan({ name: 'Dolch', notiz: 'Wurfwaffe (Reichweite 20/60)' }, waffen);
  assert.equal(dolch.nah, 5);
  assert.equal(dolch.normal, 20);
  assert.equal(dolch.reichweite, 60);
  assert.deepEqual(reichweitePruefen(dolch, 5), { ok: true, nachteil: false, nah: true });
  assert.equal(reichweitePruefen(dolch, 25).nachteil, true);
  assert.deepEqual(reichweiteAusText('Munition (Reichweite 80/320; Pfeil)'), { fern: 80, lang: 320 });
  // Unbekannter Fernkampf-Name ohne Angabe: 80/320
  assert.equal(angriffPlan({ name: 'Mein alter Bogen' }, []).reichweite, 320);
});

fall('Zauberangriff Feuerpfeil 120 ft, Lenkendes Geschoss 120 ft, Sicht = ohne Grenze', () => {
  assert.equal(zauberPlan(Z('fire-bolt')).reichweite, 120);
  assert.equal(zauberPlan(Z('guiding-bolt')).anzahl, 1);
  assert.equal(reichweitePruefen({ reichweite: null }, 900).ok, true);
});

// ---------------------------------------------------------------- Große Figuren

fall('Große Figuren: Abstand von Rand zu Rand', () => {
  const m = auf('m', 0, 0);
  // groß (2 Felder) zwei Felder entfernt: 10 − 2,5 = 7,5 → 10 ft (nicht angrenzend, aber 10-ft-Reichweite)
  assert.equal(zielAbstand(m, auf('g', 2, 0, 2), L), 10);
  // riesig (3 Felder) zwei Felder entfernt: angrenzend
  assert.equal(zielAbstand(m, auf('r', 2, 0, 3), L), 5);
  // groß gegen groß zwei Felder entfernt: angrenzend
  assert.equal(zielAbstand(auf('a', 0, 0, 2), auf('b', 2, 0, 2), L), 5);
  // gigantisch (4) vier Felder entfernt: 20 − 7,5 = 12,5 → 15 ft
  assert.equal(zielAbstand(m, auf('x', 4, 0, 4), L), 15);
  // Berührung erreicht den Riesen zwei Felder weiter
  assert.equal(reichweitePruefen(zauberPlan(Z('cure-wounds')), zielAbstand(m, auf('r', 2, 0, 3), L)).ok, true);
});

fall('Größe der Marker: Gegner (groß) = 2 Felder, riesig = 3, Skala zählt', () => {
  assert.equal(dingGroesse({ art: 'gegner', skala: 1 }), 1);
  assert.equal(dingGroesse({ art: 'gegner-gross', skala: 1 }), 2);
  assert.equal(dingGroesse({ art: 'gegner-riesig', skala: 1 }), 3);
  assert.equal(dingGroesse({ art: 'gegner', skala: 2 }), 2);
  assert.equal(dingGroesse({ groesse: 3 }), 3);
  assert.equal(koerperFelder(auf('a', 0, 0), L).length, 1);
  assert.equal(koerperFelder(auf('a', 0, 0, 2), L).length, 7);
  assert.equal(koerperFelder(auf('a', 0, 0, 4), L).length, 19);
});

// ---------------------------------------------------------------- Flächen

const raster = { breite: 60, hoehe: 60 };

fall('Feuerball: Kugel r = 20 ft am Punkt in 150 ft, trifft auch den Wirker', () => {
  const plan = zauberPlan(Z('fireball'));
  assert.equal(plan.art, 'flaeche');
  assert.deepEqual(plan.flaeche, { form: 'kugel', groesse: 20, ursprung: 'punkt' });
  assert.equal(plan.reichweite, 150);
  const w = auf('w', 10, 10);
  const punkt = hexZuPixel({ q: 14, r: 10 }, L);
  assert.equal(punktAbstand(w, punkt, L), 20);
  const dinge = [w, auf('a', 14, 10), auf('b', 18, 10), auf('c', 19, 10), auf('d', 14, 14), auf('e', 14, 15)];
  const { mass, ursprung } = planFlaeche(plan.flaeche, w, punkt, 0, L);
  assert.deepEqual(flaechenZiele(mass, ursprung, dinge, L, raster), ['w', 'a', 'b', 'd']);
  // Punkt außerhalb der Reichweite: 31 Felder = 155 ft
  assert.equal(punktAbstand(w, hexZuPixel({ q: 41, r: 10 }, L), L) > plan.reichweite, true);
});

fall('Brennende Hände: Kegel 15 ft am Wirker, drehbar, trifft den Wirker nicht', () => {
  const plan = zauberPlan(Z('burning-hands'));
  assert.deepEqual(plan.flaeche, { form: 'kegel', groesse: 15, ursprung: 'selbst' });
  const w = auf('w', 10, 10);
  // Richtung 30° = Kante zu (11,10)
  const vorn = [auf('a', 11, 10), auf('b', 12, 10), auf('c', 13, 10), auf('d', 14, 10)];
  const hinten = auf('h', 9, 10);
  const { mass, ursprung } = planFlaeche(plan.flaeche, w, { x: 0, y: 0 }, 30, L);
  assert.deepEqual(flaechenZiele(mass, ursprung, [w, ...vorn, hinten], L, raster, 'w'), ['a', 'b', 'c']);
  // gedreht nach hinten (210°)
  const z = planFlaeche(plan.flaeche, w, { x: 0, y: 0 }, 210, L);
  assert.deepEqual(flaechenZiele(z.mass, z.ursprung, [w, ...vorn, hinten], L, raster, 'w'), ['h']);
});

fall('Blitzstrahl/Linie und Donnerwoge/Würfel vom Wirker aus; Ausstrahlung um den Wirker', () => {
  const linie = wertblockPlan({ text: 'SG 14, jede Kreatur in einer Linie von 30 Fuß Länge und 5 Fuß Breite.' });
  assert.deepEqual(linie.flaeche, { form: 'linie', groesse: 30, breite: 5, ursprung: 'selbst' });
  const w = auf('w', 10, 10);
  const l = planFlaeche(linie.flaeche, w, { x: 0, y: 0 }, 30, L);
  assert.deepEqual(flaechenZiele(l.mass, l.ursprung, [w, auf('a', 11, 10), auf('b', 16, 10), auf('c', 17, 10)], L, raster, 'w'), ['a', 'b']);
  const woge = zauberPlan(Z('thunderwave'));
  assert.deepEqual(woge.flaeche, { form: 'wuerfel', groesse: 15, ursprung: 'selbst' });
  const wf = planFlaeche(woge.flaeche, w, { x: 0, y: 0 }, 0, L);
  const t = flaechenZiele(wf.mass, wf.ursprung, [w, auf('a', 11, 10), auf('b', 9, 10), auf('c', 13, 9)], L, raster, 'w');
  assert.ok(t.includes('a') && t.includes('c') && !t.includes('b') && !t.includes('w'), JSON.stringify(t));
  const aus = wertblockPlan({ text: 'jede Kreatur in einer 20-Fuß-Ausstrahlung, die vom Vrock ausgeht' });
  assert.deepEqual(aus.flaeche, { form: 'kugel', groesse: 20, ursprung: 'um' });
  const a = planFlaeche(aus.flaeche, w, { x: 0, y: 0 }, 0, L);
  assert.deepEqual(flaechenZiele(a.mass, a.ursprung, [w, auf('a', 14, 10), auf('b', 15, 10)], L, raster, 'w'), ['a']);
  const odem = wertblockPlan({ text: 'jede Kreatur in einem 30-Fuß-Kegel. *Fehlschlag:* 56 (16W6) Feuerschaden.' });
  assert.equal(odem.flaeche.form, 'kegel');
  assert.equal(odem.flaeche.groesse, 30);
});

fall('Große Figur am Rand der Fläche zählt, wenn ihr Körper ein getroffenes Feld berührt', () => {
  const plan = zauberPlan(Z('fireball'));
  const punkt = hexZuPixel({ q: 10, r: 10 }, L);
  const { mass, ursprung } = planFlaeche(plan.flaeche, null, punkt, 0, L);
  // Mitte 5 Felder weg (25 ft > 20 ft): mittelgroß nicht, groß (berührt Feld in 20 ft) schon
  assert.deepEqual(flaechenZiele(mass, ursprung, [auf('m', 15, 10), auf('g', 15, 10, 2)], L, raster), ['g']);
});

// ---------------------------------------------------------------- Zielanzahl, Geschosse, Filter

fall('Magisches Geschoss: 3 Geschosse, je Grad eines mehr, mehrfach dasselbe Ziel', () => {
  const p1 = zauberPlan(Z('magic-missile'), { grad: 1 });
  assert.equal(p1.anzahl, 3);
  assert.equal(p1.mehrfach, true);
  assert.equal(p1.teilName, 'Geschoss');
  assert.equal(zauberPlan(Z('magic-missile'), { grad: 3 }).anzahl, 5);
  const ray = zauberPlan(Z('scorching-ray'), { grad: 2 });
  assert.equal(ray.anzahl, 3);
  assert.equal(ray.teilName, 'Strahl');
  assert.equal(zauberPlan(Z('eldritch-blast'), { stufe: 5 }).anzahl, 2);
  assert.equal(zauberPlan(Z('eldritch-blast'), { stufe: 17 }).anzahl, 4);
  // Segnen: bis zu drei Kreaturen, aber jede nur einmal
  const segen = zauber.find((z) => z.name === 'Segnen');
  if (segen) assert.equal(zauberPlan(segen).mehrfach, false);
});

fall('Heilung: Filter „nur Verbündete“; Selbst-Zauber ohne Zielwahl', () => {
  assert.equal(zauberPlan(Z('cure-wounds')).filter, 'verbuendete');
  assert.equal(zauberPlan(Z('healing-word')).filter, 'verbuendete');
  assert.equal(zauberPlan(Z('healing-word')).reichweite, 60);
  assert.equal(zauberPlan(Z('magic-missile')).filter, 'alle');
  assert.equal(zauberPlan(Z('shield')).art, 'selbst');
});

fall('Haltung aus P3 und Filter', () => {
  assert.equal(haltungVon('f', 'figur', {}), 'freundlich');
  assert.equal(haltungVon('g', 'gegner', {}), 'feindlich');
  assert.equal(haltungVon('g', 'gegner', { g: { haltung: 'neutral' } }), 'neutral');
  assert.equal(filterPasst('gegner', 'freundlich'), false);
  assert.equal(filterPasst('gegner', 'neutral'), true);
  assert.equal(filterPasst('verbuendete', 'feindlich'), false);
  assert.equal(filterPasst('verbuendete', 'neutral'), true);
  assert.equal(filterPasst('alle', 'feindlich'), true);
});

// ---------------------------------------------------------------- Nachprüfung und Rechte

const karte = {
  breite: 40,
  hoehe: 30,
  figuren: [
    { id: 'held', name: 'Held', ...hexZuPixel({ q: 5, r: 5 }, L), groesse: 1, spieler: 'sp1', bogen: 'b1' },
    { id: 'andere', name: 'Andere', ...hexZuPixel({ q: 6, r: 5 }, L), groesse: 1, spieler: 'sp2' },
  ],
  stempel: [
    { id: 'g1', art: 'gegner', ...hexZuPixel({ q: 6, r: 4 }, L), skala: 1 },
    { id: 'g2', art: 'gegner', ...hexZuPixel({ q: 30, r: 5 }, L), skala: 1 },
    { id: 'tisch', art: 'tisch', ...hexZuPixel({ q: 7, r: 5 }, L), skala: 1 },
  ],
};

fall('Kartendinge: Figuren und Gegner-Marker, keine Einrichtung', () => {
  assert.deepEqual(kartenDinge(karte).map((d) => d.id), ['held', 'andere', 'g1', 'g2']);
});

fall('Nachprüfung Einzelziele: außer Reichweite fällt weg', () => {
  const plan = zauberPlan(Z('cure-wounds'));
  const r = zieleNachpruefen(plan, kartenDinge(karte), ['andere', 'g2'], { wirker: 'held' }, L);
  assert.deepEqual(r, { ziele: ['andere'], abgelehnt: ['g2'] });
});

fall('Nachprüfung Fläche: nur Getroffene; Punkt außer Reichweite → keine', () => {
  const plan = zauberPlan(Z('fireball'));
  const punkt = hexZuPixel({ q: 30, r: 5 }, L); // 25 Felder = 125 ft
  const r = zieleNachpruefen(plan, kartenDinge(karte), ['g2', 'g1'], { wirker: 'held', flaeche: { ...punkt, winkel: 0 } }, L);
  assert.deepEqual(r.ziele, ['g2']);
  const fern = hexZuPixel({ q: 38, r: 5 }, L); // 165 ft
  assert.deepEqual(zieleNachpruefen(plan, kartenDinge(karte), ['g2'], { wirker: 'held', flaeche: { ...fern, winkel: 0 } }, L).ziele, []);
  const kegel = zauberPlan(Z('burning-hands'));
  // Kegel nach oben rechts (330°) trifft g1, aber nicht den Wirker selbst
  const k = zieleNachpruefen(kegel, kartenDinge(karte), ['g1', 'held', 'g2'], { wirker: 'held', flaeche: { x: 0, y: 0, winkel: 330 } }, L);
  assert.deepEqual(k.ziele, ['g1']);
});

fall('Rechte: Spieler zielt nur von der eigenen Figur aus', () => {
  const plan = zauberPlan(Z('cure-wounds'));
  // fremde Figur als Wirker angegeben → eigene Figur (zum Bogen) zählt
  assert.deepEqual(spielerZielePruefen({ daten: karte, plan, spielerId: 'sp1', bogenId: 'b1', ziele: ['g2', 'andere'], wirker: 'g2' }), ['andere']);
  // ohne eigene Figur auf der Karte: keine Reichweitenprüfung möglich
  assert.deepEqual(spielerZielePruefen({ daten: karte, plan, spielerId: 'sp9', bogenId: 'x', ziele: ['g2'] }), ['g2']);
  // ohne Plan (Zauber ohne Bibliotheksdaten): unverändert
  assert.deepEqual(spielerZielePruefen({ daten: karte, plan: null, spielerId: 'sp1', bogenId: 'b1', ziele: ['g2'] }), ['g2']);
  // Magisches Geschoss 120 ft: g2 in 125 ft fällt weg
  const mm = zauberPlan(Z('magic-missile'));
  assert.deepEqual(spielerZielePruefen({ daten: karte, plan: mm, spielerId: 'sp1', bogenId: 'b1', ziele: ['g1', 'g2'] }), ['g1']);
});

if (!process.exitCode) console.log(`✓ ${anzahl} Prüffälle Zielen (P15) bestanden`);
