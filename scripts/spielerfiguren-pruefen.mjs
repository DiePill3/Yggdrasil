// Prüffälle für „Spieler immer auf der Karte“ (P35): Spielerfiguren ergänzen, wiedererkennen, nachziehen, ausblenden,
// freier Platz (src/spielerfiguren.ts), Gruppenmarker (src/gruppenmarker.ts) und beides auf dem Server mit einer
// Wegwerf-Welt (server/spielerfiguren.mjs), dazu was Spieler davon erfahren. Aufruf: `npm run pruefen:spielerfiguren`.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ygg-spielerfiguren-'));
process.env.YGGDRASIL_DATA = tmp; // vor dem Laden des Speichers setzen (DATA_DIR wird beim Import gelesen)

const F = await import('../src/spielerfiguren.ts');
const { gefechtsDaten, neueGefechtskarte, LAYOUT } = await import('../src/gefechtskarte.ts');
const { pixelZuHex, hexZuPixel, hexSchluessel, rasterFelder, abstand } = await import('../src/hex.ts');
const M = await import('../src/gruppenmarker.ts');
const { neueMalkarte, kodieren } = await import('../src/kartenmaler.ts');
const { gruppeFuerSpieler, ohneNurDm, sichtbareWelt } = await import('../src/sichtbarkeit.mjs');
const { createWorld, saveDokument, saveCard, loadWorld, tischSchreiben } = await import('../server/store.mjs');
const { spielerSpeichern, spielerLoeschen, spielerListe } = await import('../server/spieler.mjs');
const { gefechtVorSpeichern, nacheinander } = await import('../server/gefecht.mjs');
const S = await import('../server/spielerfiguren.mjs');
const { gefilterteWelt, weltVeraltet } = await import('../server/kartensicht.mjs');

let anzahl = 0;
async function fall(name, f) {
  try {
    await f();
    anzahl++;
  } catch (e) {
    console.error(`✗ ${name}\n  ${e.stack}`);
    process.exitCode = 1;
  }
}

const feld = (f) => hexSchluessel(pixelZuHex(f, LAYOUT));
const mitte = (q, r) => hexZuPixel({ q, r }, LAYOUT);
const karte = (a = {}) => ({ ...neueGefechtskarte(), breite: 16, hoehe: 12, ...a });
const ANNA = { id: 'a', name: 'Arwen', bogen: 'b/arwen', bild: 'arwen.png' };
const BEN = { id: 'b', name: 'Ben' };
const fig = (id, o = {}) => ({ id, name: id, x: mitte(3, 3).x, y: mitte(3, 3).y, groesse: 1, farbe: '#123456', ...o });
const erg = (d, s, o) => F.figurenErgaenzen(d, s, { jetzt: 1000, ...o });

// ---------- Ergänzen ----------

await fall('Leere Karte: je Spieler genau eine Figur mit Name, Bild, Bogen; danach fehlt nichts mehr', () => {
  const d = erg(karte(), [ANNA, BEN]);
  assert.deepEqual(d.figuren.map((f) => [f.spieler, f.name, f.bild, f.bogen]), [['a', 'Arwen', 'arwen.png', 'b/arwen'], ['b', 'Ben', undefined, undefined]]);
  assert.notEqual(feld(d.figuren[0]), feld(d.figuren[1]));
  assert.equal(erg(d, [ANNA, BEN]), d);
  // … auch nicht nach dem Weg durch Speichern und Laden
  const geladen = gefechtsDaten(JSON.parse(JSON.stringify(d)));
  assert.equal(erg(geladen, [ANNA, BEN]), geladen);
});

await fall('Ohne Spieler und ohne verwaltete Figuren bleibt alles, wie es ist', () => {
  const d = karte({ figuren: [fig('x')] });
  assert.equal(erg(d, []), d);
  assert.equal(erg(null, [ANNA]), null);
});

await fall('Von Hand gesetzte Figuren zählen: nach Spieler, Bogen oder Name, auch auf anderen Stockwerken', () => {
  const stockwerke = [{ id: 'eg', name: 'EG', hoehe: 0 }, { id: 'og', name: 'OG', hoehe: 1 }];
  const zugeordnet = karte({ stockwerke, figuren: [fig('x', { spieler: 'a', stock: 'og', name: 'Eigen' })] });
  assert.equal(erg(zugeordnet, [ANNA]), zugeordnet);
  const bogen = erg(karte({ stockwerke, figuren: [fig('y', { bogen: 'b/arwen', stock: 'og', name: 'Die Elbe' })] }), [ANNA]);
  assert.deepEqual(bogen.figuren.map((f) => [f.id, f.spieler, f.name, f.stock]), [['y', 'a', 'Die Elbe', 'og']]);
  const name = erg(karte({ figuren: [fig('z', { name: ' arwen ' })] }), [ANNA]);
  assert.deepEqual(name.figuren.map((f) => [f.id, f.spieler]), [['z', 'a']]);
  // Figur eines anderen, noch vorhandenen Spielers gehört weiter ihm
  assert.equal(erg(karte({ figuren: [fig('z', { name: 'Arwen', spieler: 'b' })] }), [ANNA, BEN]).figuren.length, 2);
  // Zwei eigene Figuren (Vertrauter) bleiben beide
  const zwei = karte({ figuren: [fig('x', { spieler: 'a' }), fig('y', { spieler: 'a' })] });
  assert.equal(erg(zwei, [ANNA]), zwei);
});

await fall('Bogen geht vor Name: zwei Spieler nehmen sich nicht gegenseitig die Figur weg', () => {
  const d = erg(karte({ figuren: [fig('x', { name: 'Ben', bogen: 'b/arwen' })] }), [BEN, ANNA]);
  assert.equal(d.figuren.find((f) => f.id === 'x').spieler, 'a');
  assert.equal(d.figuren.length, 2);
});

await fall('Charakter später verknüpft: Figur zieht nach, von Hand Geändertes bleibt', () => {
  const d = erg(karte(), [{ id: 'a', name: 'Anna' }]);
  const n = erg(d, [ANNA]);
  assert.deepEqual([n.figuren[0].name, n.figuren[0].bild, n.figuren[0].bogen], ['Arwen', 'arwen.png', 'b/arwen']);
  assert.deepEqual([n.figuren[0].x, n.figuren[0].y], [d.figuren[0].x, d.figuren[0].y]);
  const hand = { ...d, figuren: [{ ...d.figuren[0], name: 'Die Stille' }] };
  const h = erg(hand, [ANNA]);
  assert.deepEqual([h.figuren[0].name, h.figuren[0].bogen], ['Die Stille', 'b/arwen']);
  // Charakter wieder gelöst
  const los = erg(n, [{ id: 'a', name: 'Anna' }]);
  assert.deepEqual([los.figuren[0].name, los.figuren[0].bild, los.figuren[0].bogen], ['Anna', undefined, undefined]);
});

await fall('Gelöscht: kommt mit Platz und Zug im Kampf zurück; ohne alten Stand entsteht eine neue', () => {
  const k = { runde: 2, aktiv: 'y', teilnehmer: [{ id: 'x', art: 'figur', ini: 15, tp: 4 }, { id: 'y', art: 'gegner', ini: 9 }] };
  const alt = karte({ figuren: [fig('x', { spieler: 'a', farbe: '#abcdef' })], kampf: k });
  const neu = { ...alt, figuren: [], kampf: { ...k, teilnehmer: [k.teilnehmer[1]] } };
  const d = erg(neu, [ANNA], { alt });
  assert.deepEqual([d.figuren[0].id, d.figuren[0].farbe, d.figuren[0].x], ['x', '#abcdef', alt.figuren[0].x]);
  assert.deepEqual(d.kampf.teilnehmer.map((t) => [t.id, t.tp]), [['x', 4], ['y', undefined]]);
  assert.equal(d.kampf.aktiv, 'y');
  assert.equal(erg(neu, [ANNA]).figuren.length, 1);
});

await fall('Abwesend: aus Karte und Kampf, kommt nicht von selbst wieder; zurück an Platz und Zugfolge', () => {
  const k = { runde: 1, aktiv: 'x', teilnehmer: [{ id: 'z', art: 'gegner', ini: 18 }, { id: 'x', art: 'figur', ini: 12 }, { id: 'y', art: 'gegner', ini: 5 }] };
  const d = gefechtsDaten(karte({ figuren: [fig('x', { spieler: 'a' })], kampf: k, marken: { x: { gift: { t: 1 } } } }));
  const weg = F.abwesendSetzen(d, 'x');
  assert.deepEqual([weg.figuren.length, weg.abwesend.length, weg.kampf.aktiv], [0, 1, 'y']);
  assert.equal(erg(weg, [ANNA]), weg);
  const geladen = gefechtsDaten(JSON.parse(JSON.stringify(weg)));
  assert.equal(geladen.abwesend[0].pause.ini, 12);
  assert.deepEqual(Object.keys(geladen.marken), Object.keys(d.marken));
  const da = F.zurueckholen(geladen, 'x', 5);
  assert.deepEqual([da.figuren[0].x, da.figuren[0].y, da.abwesend.length, 'pause' in da.figuren[0]], [d.figuren[0].x, d.figuren[0].y, 0, false]);
  assert.deepEqual(da.kampf.teilnehmer.map((t) => t.id), ['z', 'x', 'y']);
  // Platz inzwischen besetzt: daneben, der andere bleibt stehen
  const besetzt = F.zurueckholen({ ...geladen, figuren: [fig('w')] }, 'x');
  assert.equal(besetzt.figuren[0].x, d.figuren[0].x);
  assert.equal(abstand(pixelZuHex(besetzt.figuren[1], LAYOUT), pixelZuHex(d.figuren[0], LAYOUT)), 1);
});

await fall('Gesperrt oder entfernt: Figur wird abwesend statt gelöscht, entsperrt kommt sie wieder', () => {
  const d = erg(karte(), [ANNA, BEN]);
  const g = erg(d, [{ ...ANNA, weg: true }, BEN]);
  assert.deepEqual([g.figuren.map((f) => f.spieler), g.abwesend.map((f) => f.spieler)], [['b'], ['a']]);
  assert.equal(erg(g, [{ ...ANNA, weg: true }, BEN]), g);
  // Holt die Spielleitung sie trotzdem zurück, bleibt sie stehen
  const trotzdem = F.zurueckholen(g, g.abwesend[0].id);
  assert.equal(erg(trotzdem, [{ ...ANNA, weg: true }, BEN]), trotzdem);
  const wieder = erg(g, [ANNA, BEN]);
  assert.deepEqual([wieder.figuren.length, wieder.abwesend.length], [2, 0]);
  assert.equal(erg(d, [BEN]).abwesend.length, 1); // aus der Liste entfernt
  // Von Hand gesetzte Figur eines unbekannten Spielers (alte Karte): bleibt
  const alt = karte({ figuren: [fig('x', { spieler: 'fort', name: 'Alt' })] });
  assert.equal(erg(alt, []), alt);
  assert.equal(erg(karte(), [{ ...ANNA, weg: true }]).figuren.length, 0);
});

// ---------- Platz ----------

await fall('Startbereich: Figuren stehen darin, auch auf seinem Stockwerk', () => {
  const p = mitte(8, 4);
  const d = erg(karte({ start: { x: p.x, y: p.y, r: 1 } }), Array.from({ length: 6 }, (_, i) => ({ id: 's' + i, name: 'S' + i })));
  for (const f of d.figuren) assert.ok(abstand(pixelZuHex(f, LAYOUT), pixelZuHex(p, LAYOUT)) <= 1);
  assert.equal(new Set(d.figuren.map(feld)).size, 6);
  const zu = erg(karte({ start: { x: p.x, y: p.y, r: 0 } }), [ANNA, BEN]); // zu klein: daneben weiter
  assert.equal(abstand(...zu.figuren.map((f) => pixelZuHex(f, LAYOUT))), 1);
});

await fall('Nicht auf Wasser, Figuren oder Möbel; neue Spieler stellen sich zur Gruppe', () => {
  const wasser = {};
  for (const h of rasterFelder(16, 12)) if (hexZuPixel(h, LAYOUT).x < 300) wasser[hexSchluessel(h)] = 'wasser';
  const d = erg(karte({ bodenKacheln: wasser }), [ANNA, BEN]);
  for (const f of d.figuren) assert.ok(!wasser[feld(f)]);
  const n = erg(d, [ANNA, BEN, { id: 'c', name: 'Cem' }]);
  assert.deepEqual(n.figuren.slice(0, 2), d.figuren);
  assert.ok(n.figuren.slice(0, 2).some((f) => abstand(pixelZuHex(f, LAYOUT), pixelZuHex(n.figuren[2], LAYOUT)) <= 2));
  assert.equal(new Set(n.figuren.map(feld)).size, 3);
});

await fall('Mauern: im selben Raum wie die Gruppe, nicht dahinter', () => {
  const x = (mitte(5, 3).x + mitte(6, 3).x) / 2;
  const mauern = [{ id: 'm', art: 'mauer', punkte: [{ x, y: -100 }, { x, y: 2000 }] }];
  const d = karte({ mauern, figuren: [fig('x', { spieler: 'z', x: mitte(5, 3).x, y: mitte(5, 3).y })] });
  const n = erg(d, [{ id: 'z', name: 'Z' }, ANNA, BEN]);
  for (const f of n.figuren) assert.ok(f.x < x, `${f.name} steht hinter der Mauer`);
});

await fall('Volle Karte: Figur erscheint trotzdem im Raster', () => {
  const figuren = rasterFelder(2, 2).map((h, i) => fig('v' + i, hexZuPixel(h, LAYOUT)));
  assert.equal(erg(karte({ breite: 2, hoehe: 2, figuren }), [ANNA]).figuren.length, 5);
});

// ---------- Editor ----------

await fall('Editor: übernimmt Ergänztes, doppelt nichts und überschreibt keine laufende Bearbeitung', () => {
  const lokal = gefechtsDaten(karte({ figuren: [fig('x', { spieler: 'a', name: 'Gerade getippt' })] }));
  const server = gefechtsDaten(erg(karte({ figuren: [fig('x', { spieler: 'a' })] }), [ANNA, BEN]));
  const n = F.figurenVomServer(lokal, server);
  assert.deepEqual(n.figuren.map((f) => f.spieler), ['a', 'b']);
  assert.equal(n.figuren[0].name, 'Gerade getippt');
  assert.equal(F.figurenVomServer(n, server), n);
  // Hier schon ausgeblendet, Server noch nicht: bleibt ausgeblendet
  const weg = F.abwesendSetzen(n, n.figuren[1].id);
  assert.equal(F.figurenVomServer(weg, server), weg);
  // Vom Server ausgeblendet (gesperrt)
  const gesperrt = gefechtsDaten(erg(server, [ANNA, { ...BEN, weg: true }]));
  assert.equal(F.figurenVomServer(n, gesperrt).figuren.length, 1);
});

// ---------- Lücke „nur DM“ ohne Ebenen ----------

await fall('ohneNurDm: „nur DM“-Einträge fallen auch ohne Ebenen weg, sonst bleibt dasselbe Objekt', () => {
  const pins = [{ id: '1', nurDm: true, name: 'Geheim' }, { id: '2', name: 'Offen' }];
  for (const ebenen of [undefined, [], null, 'kaputt']) assert.deepEqual(ohneNurDm({ ebenen, pins, x: 1 }), { ebenen, pins: [pins[1]], x: 1 });
  const ohne = { pins: [pins[1]], zettel: ['a', null] };
  assert.equal(ohneNurDm(ohne), ohne);
  assert.equal(ohneNurDm(null), null);
});

// ---------- Gruppenmarker ----------

await fall('Marker: bereinigt, auf der Karte gehalten; für Spieler nur, was sie sehen dürfen', () => {
  assert.deepEqual(M.markerDaten({ x: -5, y: 999, name: ' Wir ', aus: 'ja', fremd: 1 }, { b: 10, h: 20 }), { x: 0, y: 20, name: 'Wir' });
  assert.equal(M.markerDaten({ x: 'a', y: 1 }), undefined);
  assert.equal(gruppeFuerSpieler({ x: 1, y: 2, aus: true }), undefined);
  assert.equal(gruppeFuerSpieler({ x: 1, y: 2, nurDm: true }), undefined);
  assert.deepEqual(gruppeFuerSpieler({ x: 1, y: 2, t: 9, frei: true }, ['Anna']), { x: 1, y: 2, frei: true, namen: ['Anna'] });
  const [d] = sichtbareWelt({ cards: [], dokumente: [{ id: 'k', art: 'kartenmaler', daten: { gruppe: { x: 1, y: 2 } } }] }, () => ({})).dokumente;
  assert.ok(!('gruppe' in d.daten));
});

await fall('Marker: neuer steht auf Land nahe der Mitte', () => {
  const d = neueMalkarte('insel');
  const r = new Uint8Array(d.breite * d.hoehe);
  r[5 * d.breite + 7] = 1;
  assert.deepEqual(M.markerPlatz('kartenmaler', { ...d, gelaende: kodieren(r) }), { x: 7.5, y: 5.5 });
  assert.deepEqual(M.markerPlatz('kartenmaler', d), { x: d.breite / 2, y: d.hoehe / 2 });
  assert.equal(M.markerPlatz('bildkarte', {}), null);
});

// ---------- Server ----------

const { name: welt } = await createWorld('Pruefwelt').then((w) => (typeof w === 'string' ? { name: w } : { name: w.id ?? w.name }));
const lade = async (id) => (await loadWorld(welt)).dokumente.find((d) => d.id === id);
const stand = async (id) => (await fs.stat(path.join(tmp, welt, id + '.wb.json')).catch(() => fs.stat(path.join(tmp, 'welten', welt, id + '.wb.json')))).mtimeMs;
const dmSpeichern = (dok) => nacheinander(welt, async () => saveDokument(welt, await S.markerVorSpeichern(welt, await gefechtVorSpeichern(welt, dok))));
const req = { headers: {} };
const dm = (e) => S.markerAendern(req, welt, e, { dm: true });
const spieler = (e) => S.markerAendern(req, welt, e, { dm: false });
const abgelehnt = (status) => (e) => e.status === status;

let anna;
let ben;
let kampf;
let land;

await fall('Server: Welt ohne Spieler bleibt unberührt', async () => {
  kampf = await dmSpeichern({ art: 'gefechtskarte', titel: 'Keller', ordner: '', daten: karte() });
  land = await dmSpeichern({ art: 'kartenmaler', titel: 'Land', ordner: '', daten: neueMalkarte('insel') });
  assert.equal(kampf.daten.figuren.length, 0);
  assert.ok(!land.daten.gruppe);
  assert.equal((await S.karteBereitstellen(welt, kampf.id)).geaendert, false);
  assert.equal((await S.karteBereitstellen(welt, land.id, { zeigen: true })).geaendert, false);
});

await fall('Server: neuer Spieler erscheint auf der gezeigten Karte, sonst beim Öffnen; zweimal zugleich nur einmal', async () => {
  await tischSchreiben(welt, kampf.id);
  anna = await spielerSpeichern(welt, { name: 'Anna' });
  await S.spielerGeaendert(welt);
  assert.deepEqual((await lade(kampf.id)).daten.figuren.map((f) => f.name), ['Anna']);
  ben = await spielerSpeichern(welt, { name: 'Ben' });
  const [a, b] = await Promise.all([S.karteBereitstellen(welt, kampf.id), S.karteBereitstellen(welt, kampf.id)]);
  assert.deepEqual([a.geaendert, b.geaendert], [true, false]);
  assert.equal((await lade(kampf.id)).daten.figuren.length, 2);
  const vorher = await stand(kampf.id);
  await S.karteBereitstellen(welt, kampf.id);
  assert.equal(await stand(kampf.id), vorher);
});

await fall('Server: neue Karte hat gleich alle; gelöschte Figur kommt beim Speichern wieder', async () => {
  const neu = await dmSpeichern({ art: 'gefechtskarte', titel: 'Neu', ordner: '', daten: karte() });
  assert.equal(neu.daten.figuren.length, 2);
  const ohne = await dmSpeichern({ ...neu, daten: { ...neu.daten, figuren: neu.daten.figuren.slice(1) } });
  assert.deepEqual(new Set(ohne.daten.figuren.map((f) => f.id)), new Set(neu.daten.figuren.map((f) => f.id)));
});

await fall('Server: Charakter nachträglich – Name und Bild der Karte, aus verborgenen Karten nichts', async () => {
  const c = await saveCard(welt, { ordner: '', meta: { titel: 'Arwen', typ: 'charakter', bild: 'arwen.png' }, text: '' });
  const v = await saveCard(welt, { ordner: '', meta: { titel: 'Zzgeheim', typ: 'charakter', bild: 'geheim.png', verborgen: true }, text: '' });
  await spielerSpeichern(welt, { ...anna, charakter: c.id });
  await spielerSpeichern(welt, { ...ben, charakter: v.id });
  await S.spielerGeaendert(welt);
  const f = (await lade(kampf.id)).daten.figuren;
  assert.deepEqual(f.map((x) => [x.name, x.bild]), [['Arwen', 'arwen.png'], ['Ben', undefined]]);
});

await fall('Server: gesperrt → abwesend und kein Name; Spieler erfahren von Abwesenden und Startbereich nichts', async () => {
  const k = await lade(kampf.id);
  await dmSpeichern({ ...k, daten: { ...k.daten, start: { x: 100, y: 100, r: 2 } } });
  await spielerSpeichern(welt, { ...(await spielerListe(welt)).find((s) => s.id === ben.id), gesperrt: true });
  await S.spielerGeaendert(welt);
  const d = (await lade(kampf.id)).daten;
  assert.deepEqual([d.figuren.length, d.abwesend.length], [1, 1]);
  assert.deepEqual(await S.gruppenNamen(welt), ['Anna']);
  weltVeraltet(welt);
  const sicht = (await gefilterteWelt(welt, anna.id)).welt.dokumente.find((x) => x.id === kampf.id).daten;
  assert.equal(sicht.figuren.length, 1);
  assert.ok(!/"Ben"|"start"|"auto"/.test(JSON.stringify(sicht)));
  assert.ok(!sicht.abwesend?.length);
});

await fall('Marker: beim Zeigen gesetzt, übersteht das Speichern der Karte und wächst mit', async () => {
  const { dok, geaendert } = await S.karteBereitstellen(welt, land.id, { zeigen: true });
  assert.ok(geaendert && dok.daten.gruppe);
  await dm({ dok: land.id, x: 10, y: 12, name: 'Die Neun' });
  const s = await dmSpeichern({ ...land, daten: { ...land.daten, gruppe: { x: 1, y: 1 } } });
  assert.deepEqual([s.daten.gruppe.x, s.daten.gruppe.y, s.daten.gruppe.name], [10, 12, 'Die Neun']);
  const g = await dmSpeichern({ ...s, daten: { ...s.daten, breite: 100, hoehe: 70 } });
  assert.deepEqual([g.daten.gruppe.x, g.daten.gruppe.y], [20, 17]);
  const kopie = await dmSpeichern({ ...g, id: undefined, titel: 'Kopie' });
  assert.equal(kopie.daten.gruppe.name, 'Die Neun');
  await dm({ dok: land.id, aus: true });
  assert.equal((await S.karteBereitstellen(welt, land.id, { zeigen: true })).geaendert, false);
  await dm({ dok: land.id, aus: false });
});

await fall('Marker: Spieler bewegen nur auf der gezeigten Karte, nur mit Erlaubnis, nur die Stelle', async () => {
  const zug = { dok: land.id, x: 30, y: 31 };
  await assert.rejects(spieler(zug), abgelehnt(403)); // nicht gezeigt
  await tischSchreiben(welt, land.id);
  await assert.rejects(spieler(zug), abgelehnt(403)); // nicht erlaubt
  await dm({ dok: land.id, frei: true });
  const { gruppe } = await spieler({ ...zug, name: 'Gekapert', nurDm: true });
  assert.deepEqual(gruppe, { x: 30, y: 31, name: 'Die Neun', frei: true, namen: ['Anna'] });
  assert.equal((await spieler({ ...zug, x: 1e9 })).gruppe.x, 100);
  await assert.rejects(spieler({ dok: land.id, x: 'a', y: 1 }), abgelehnt(400));
  await dm({ dok: land.id, nurDm: true });
  await assert.rejects(spieler(zug), abgelehnt(403));
  await dm({ dok: land.id, nurDm: false });
  await assert.rejects(dm({ dok: kampf.id, x: 1, y: 1 }), abgelehnt(404));
});

await fall('Marker: Spieler sehen ihn nur auf der gezeigten Karte', async () => {
  const sicht = async () => {
    weltVeraltet(welt);
    return (await gefilterteWelt(welt, anna.id)).welt.dokumente.find((d) => d.id === land.id).daten.gruppe;
  };
  assert.deepEqual((await sicht()).namen, ['Anna']);
  assert.ok(!('t' in (await sicht())));
  await tischSchreiben(welt, kampf.id);
  assert.equal(await sicht(), undefined);
});

await fall('Server: Spieler gelöscht → Figur abwesend, nichts verloren', async () => {
  await spielerLoeschen(welt, anna.id);
  await S.spielerGeaendert(welt, { entfernt: anna.id });
  const d = (await lade(kampf.id)).daten;
  assert.deepEqual([d.figuren.length, d.abwesend.length], [0, 2]);
});

await fs.rm(tmp, { recursive: true, force: true });
console.log(process.exitCode ? 'Prüffälle für Spielerfiguren und Gruppenmarker mit Fehlern' : `${anzahl} Prüffälle für Spielerfiguren und Gruppenmarker bestanden`);
