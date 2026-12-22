// Prüffälle für src/mauern.ts (Mauern frei setzen, P22): Sicht durch schräge Mauern, Fenster, Türen, Bewegung,
// Umstellung alter Kantenwände, Türschaltung der Spieler, Zielwahl/Flächen hinter Mauern und das Wandraster.
// Aufruf: `npm run pruefen:mauern` (Node ≥ 23 lädt .ts-Dateien ohne Build-Schritt).
import assert from 'node:assert/strict';
import { hexSchluessel, hexZuPixel, kantenMitte, kartenLayout, nachbar, rasterFelder, versatzZuHex } from '../src/hex.ts';
import { stempelArt } from '../src/stempel.ts';
import { WandIndex, beleuchtung, schneidet, sichtFelder, waendeAusStempeln } from '../src/sicht.ts';
import {
  einrasten,
  erreichbar,
  kreis,
  mauerStrecken,
  mauernDaten,
  mauernMischen,
  rechteck,
  segmentAbtrennen,
  segmentEntfernen,
  segmente,
  sichtlinie,
  sperrStrecken,
  spielerTuerAnwenden,
  stempelZuMauern,
  tuerAngrenzend,
  wegKuerzen,
} from '../src/mauern.ts';
import { getroffeneFelder } from '../src/messen.ts';
import { zieleNachpruefen } from '../src/zielen.ts';
import { zugErlaubt, gefechtMischen } from '../server/gefecht.mjs';

let anzahl = 0;
function fall(name, f) {
  try {
    f();
    anzahl++;
  } catch (e) {
    console.error(`✗ ${name}\n  ${e.stack ?? e.message}`);
    process.exitCode = 1;
  }
}

const L = kartenLayout(30);
const FELD = 30 * Math.sqrt(3);
const B = 30;
const H = 30;
const raster = { breite: B, hoehe: H };
const M = versatzZuHex(10, 5);
const unten = (n) => versatzZuHex(10, 5 + n);
const mitte = hexZuPixel(M, L);
const k = hexSchluessel;
const karte = (waende, o = {}) => ({ breite: B, hoehe: H, layout: L, grundlicht: 'hell', waende, lichter: [], ...o });
const auge = { ...mitte, dunkelsicht: 0 };
let n = 0;
const id = () => 'x' + ++n;
const mauer = (punkte, o = {}) => ({ id: id(), art: 'mauer', punkte, ...o });
const sicht = (mauern) => mauerStrecken(mauern).sicht;
const beweg = (mauern) => new WandIndex(mauerStrecken(mauern).bewegung);
/** Schräge Mauer unterhalb des Auges: von links oben nach rechts unten */
const schraeg = (art = 'mauer') => mauer([{ x: mitte.x - 80, y: mitte.y + 40 }, { x: mitte.x + 80, y: mitte.y + 120 }], { art });
/** Raum um M (Rechteck ±70 px: M und seine sechs Nachbarn) */
const raum = (art = 'mauer') => ({ id: id(), art, punkte: rechteck({ x: mitte.x - 70, y: mitte.y - 70 }, { x: mitte.x + 70, y: mitte.y + 70 }), zu: true });
/** Raum mit Tür an der oberen Kante */
function raumMitTuer(zustand) {
  const { teile, neu } = segmentAbtrennen(raum(), 0, 'tuer', id);
  if (zustand !== 'zu') neu.tuer = zustand;
  return teile;
}

// ---------- Sicht ----------

fall('Sicht durch eine schräge Mauer: Schatten dahinter, davor und daneben frei', () => {
  const s = sichtFelder(karte(sicht([schraeg()])), [auge]);
  assert.ok(s.has(k(unten(1))), 'Feld direkt unter dem Auge (vor der Mauer)');
  assert.equal(s.has(k(unten(4))), false, 'vier Felder tiefer liegt im Schatten');
  assert.equal(s.has(k(unten(8))), false, 'weiter hinten auch');
  assert.ok(s.has(k(versatzZuHex(3, 6))), 'links an der Mauer vorbei');
  assert.ok(s.has(k(versatzZuHex(10, 2))), 'Gegenseite frei');
  // Der Schatten folgt der Schräge: gleich tief, rechts noch vor der Mauer, links schon dahinter
  assert.equal(s.has(k(versatzZuHex(12, 7))), true, 'rechts verläuft die Mauer tiefer – Feld davor sichtbar');
  assert.equal(s.has(k(versatzZuHex(8, 7))), false, 'links ist die Mauer höher – Feld dahinter');
  assert.equal(s.has(k(versatzZuHex(9, 8))), false, 'hinter der Mauer');
});

fall('Licht dringt nicht durch eine schräge Mauer', () => {
  const l = beleuchtung(karte(sicht([schraeg()]), { grundlicht: 'dunkel', lichter: [{ ...mitte, hell: 60, daemmrig: 60 }] }));
  assert.ok(l.has(k(unten(1))));
  assert.equal(l.has(k(unten(4))), false);
});

fall('Fenster: Sicht und Licht gehen durch, Bewegung nicht', () => {
  const fenster = raum('fenster');
  const s = sichtFelder(karte(sicht([fenster])), [auge]);
  assert.equal(s.size, B * H, 'ganze Karte sichtbar');
  const l = beleuchtung(karte(sicht([fenster]), { grundlicht: 'dunkel', lichter: [{ ...mitte, hell: 30, daemmrig: 30 }] }));
  assert.ok(l.has(k(unten(3))), 'Licht durchs Fenster');
  assert.equal(erreichbar(M, beweg([fenster]), L, raster).size, 7, 'nur M und seine Nachbarn erreichbar');
});

/** Sichtbar höchstens die Felder, die das Rechteck ±70 px schneidet (M, Nachbarn und vier angeschnittene) */
const imRaum = (s) => s.size <= 11 && !s.has(k(unten(3))) && !s.has(k(versatzZuHex(10, 2)));

fall('Mauerring: nichts außerhalb sichtbar oder erreichbar', () => {
  const r = raum();
  const s = sichtFelder(karte(sicht([r])), [auge]);
  assert.ok(imRaum(s), `${s.size} Felder`);
  assert.equal(erreichbar(M, beweg([r]), L, raster).size, 7);
});

fall('Tür zu, offen und verschlossen', () => {
  const zu = raumMitTuer('zu');
  const offen = raumMitTuer('offen');
  const versch = raumMitTuer('verschlossen');
  assert.ok(imRaum(sichtFelder(karte(sicht(zu)), [auge])), 'geschlossen: Sicht gesperrt');
  assert.ok(imRaum(sichtFelder(karte(sicht(versch)), [auge])), 'verschlossen: Sicht gesperrt');
  const durch = sichtFelder(karte(sicht(offen)), [auge]);
  assert.ok(durch.has(k(versatzZuHex(10, 1))), 'offen: Blick nach oben hinaus');
  assert.equal(durch.has(k(unten(4))), false, 'unten bleibt die Mauer');
  assert.equal(erreichbar(M, beweg(zu), L, raster).size, 7, 'geschlossen: Bewegung gesperrt');
  assert.equal(erreichbar(M, beweg(offen), L, raster).size, B * H, 'offen: alles erreichbar');
  assert.equal(erreichbar(M, beweg(versch), L, raster).size, 7);
});

fall('Unsichtbare Wand sperrt nur Bewegung, niedrige Mauer gar nichts', () => {
  const u = raum('unsichtbar');
  assert.equal(sichtFelder(karte(sicht([u])), [auge]).size, B * H);
  assert.equal(erreichbar(M, beweg([u]), L, raster).size, 7);
  const nied = raum('niedrig');
  assert.equal(sichtFelder(karte(sicht([nied])), [auge]).size, B * H);
  assert.equal(erreichbar(M, beweg([nied]), L, raster).size, B * H);
});

fall('Bewegung: Weg (Lineal, P4) hält vor der Mauer', () => {
  const r = raum();
  const weg = [M, unten(1), unten(2), unten(3)];
  assert.deepEqual(wegKuerzen(weg, beweg([r]), L), [M, unten(1)]);
  assert.deepEqual(wegKuerzen(weg, beweg([]), L), weg);
  // schräge Mauer quer durch Felder: der Schritt über die Mauer ist gesperrt, Umweg möglich
  const sch = beweg([schraeg()]);
  const felder = erreichbar(M, sch, L, raster);
  assert.ok(felder.has(k(unten(4))), 'um die Mauer herum erreichbar');
  assert.equal(sch.frei(hexZuPixel(unten(1), L), hexZuPixel(unten(2), L)), false, 'gerader Schritt durch die Mauer gesperrt');
});

fall('Server: Spielerzug durch eine Mauer abgelehnt (ohne „nur DM“-Mauern)', () => {
  const daten = { breite: B, hoehe: H, ebenen: [{ id: 'boden', name: 'Boden', sichtbar: true }], mauern: [raum()] };
  const ziel = hexZuPixel(unten(3), L);
  assert.equal(zugErlaubt(daten, mitte, ziel), false);
  assert.equal(zugErlaubt(daten, mitte, hexZuPixel(unten(1), L)), true);
  assert.equal(zugErlaubt({ ...daten, mauern: raumMitTuer('offen') }, mitte, ziel), true);
  assert.equal(zugErlaubt({ ...daten, mauern: [{ ...raum(), nurDm: true }] }, mitte, ziel), true, 'Spieler kennen „nur DM“-Mauern nicht');
  assert.equal(zugErlaubt({ breite: B, hoehe: H }, mitte, ziel), true, 'alte Karte ohne Mauern');
});

// ---------- Umstellung alter Karten ----------

/** Wandstempel auf allen sechs Kanten von h (wie N10), `tuer` = Richtung der Tür */
function stempelRaum(h, tuer = -1, offen = false) {
  return Array.from({ length: 6 }, (_, i) => {
    const km = kantenMitte(h, i, L);
    return { id: 's' + i, art: i === tuer ? 'tuer-holz' : 'wand-stein', x: km.x, y: km.y, drehung: km.winkel, skala: 1, ebene: 'einrichtung', ...(i === tuer && offen ? { offen: true } : {}) };
  });
}

fall('Alte Karte ohne `mauern`: Kantenwände wirken weiter für Sicht und Bewegung', () => {
  assert.deepEqual(mauernDaten(undefined), []);
  assert.deepEqual(mauernDaten([{ id: 'a', punkte: [{ x: 1, y: 1 }] }, null, { id: 'b', art: 'quatsch', punkte: [{ x: 0, y: 0 }, { x: 10, y: 0 }] }]), [
    { id: 'b', art: 'mauer', punkte: [{ x: 0, y: 0 }, { x: 10, y: 0 }] },
  ]);
  const st = stempelRaum(M);
  const s = sperrStrecken({ stempel: st }, stempelArt, FELD);
  assert.equal(s.sicht.length, 6);
  assert.equal(s.bewegung.length, 6);
  assert.equal(erreichbar(M, new WandIndex(s.bewegung), L, raster).size, 1, 'nur das eigene Feld');
  assert.equal(zugErlaubt({ breite: B, hoehe: H, stempel: st }, mitte, hexZuPixel(unten(2), L)), false);
});

fall('Umstellung: Kantenwände → Mauern mit gleicher Wirkung', () => {
  const st = [...stempelRaum(M, 1, true), { id: 'tisch', art: 'tisch-rund', x: 5, y: 5, drehung: 0, skala: 1, ebene: 'einrichtung' }];
  const { mauern, rest } = stempelZuMauern(st, stempelArt, FELD);
  assert.deepEqual(rest.map((s) => s.id), ['tisch']);
  assert.equal(mauern.filter((m) => m.art === 'tuer').length, 1);
  assert.equal(mauern.find((m) => m.art === 'tuer').tuer, 'offen');
  // Die fünf Wandstücke hängen zu einem Linienzug zusammen
  assert.equal(mauern.filter((m) => m.art === 'mauer').length, 1);
  assert.equal(mauern.find((m) => m.art === 'mauer').punkte.length, 6);
  // Offene Tür: alles, was vorher durch die Tür zu sehen war, bleibt sichtbar (Enden sitzen jetzt genau auf den Ecken)
  const vorher = sichtFelder(karte(waendeAusStempeln(st, stempelArt, FELD)), [auge]);
  const nachher = sichtFelder(karte(sicht(mauern)), [auge]);
  assert.ok([...vorher.keys()].every((x) => nachher.has(x)));
  assert.ok(nachher.size - vorher.size < vorher.size * 0.2, `${vorher.size} → ${nachher.size}`);
  // Geschlossene Tür: genau dieselben Felder
  const st2 = stempelRaum(M, 1, false);
  const zu = stempelZuMauern(st2, stempelArt, FELD).mauern;
  assert.deepEqual([...sichtFelder(karte(sicht(zu)), [auge]).keys()], [...sichtFelder(karte(waendeAusStempeln(st2, stempelArt, FELD)), [auge]).keys()]);
  // Geschlossener Raum ohne Tür wird ein Ring
  const ring = stempelZuMauern(stempelRaum(M), stempelArt, FELD).mauern;
  assert.equal(ring.length, 1);
  assert.equal(ring[0].zu, true);
  assert.equal(erreichbar(M, beweg(ring), L, raster).size, 1);
});

// ---------- Türen der Spieler ----------

fall('Spieler schaltet Türen nur angrenzend und nie verschlossene', () => {
  const tuer = { id: 't', art: 'tuer', punkte: [{ x: mitte.x - 15, y: mitte.y + FELD / 2 }, { x: mitte.x + 15, y: mitte.y + FELD / 2 }] };
  const figur = { id: 'f', spieler: 'sp', x: mitte.x, y: mitte.y, groesse: 1 };
  const fern = { ...figur, y: mitte.y - 4 * FELD };
  assert.ok(tuerAngrenzend(figur, tuer, FELD));
  assert.equal(tuerAngrenzend(fern, tuer, FELD), false);
  const ok = spielerTuerAnwenden({ mauern: [tuer], figuren: [figur] }, 'sp', { id: 't', zustand: 'offen' }, 1000, FELD);
  assert.equal(ok.mauern[0].tuer, 'offen');
  assert.equal(ok.mauern[0].t, 1000);
  assert.equal(spielerTuerAnwenden({ mauern: [tuer], figuren: [fern] }, 'sp', { id: 't', zustand: 'offen' }, 1, FELD).status, 403);
  assert.equal(spielerTuerAnwenden({ mauern: [tuer], figuren: [figur] }, 'anderer', { id: 't', zustand: 'offen' }, 1, FELD).status, 403);
  assert.equal(spielerTuerAnwenden({ mauern: [{ ...tuer, tuer: 'verschlossen' }], figuren: [figur] }, 'sp', { id: 't', zustand: 'offen' }, 1, FELD).status, 409);
  assert.equal(spielerTuerAnwenden({ mauern: [tuer], figuren: [figur] }, 'sp', { id: 't', zustand: 'verschlossen' }, 1, FELD).status, 400);
  assert.equal(spielerTuerAnwenden({ mauern: [{ ...tuer, art: 'mauer' }], figuren: [figur] }, 'sp', { id: 't', zustand: 'offen' }, 1, FELD).status, 404);
  assert.equal(spielerTuerAnwenden({ mauern: [{ ...tuer, nurDm: true }], figuren: [figur] }, 'sp', { id: 't', zustand: 'offen' }, 1, FELD).status, 404);
});

fall('Zusammenführen: neuere Türschaltung gewinnt, Form kommt von der Spielleitung', () => {
  const alt = [{ id: 't', art: 'tuer', punkte: [{ x: 0, y: 0 }, { x: 10, y: 0 }], tuer: 'offen', t: 50 }];
  const neu = [{ id: 't', art: 'tuer', punkte: [{ x: 0, y: 0 }, { x: 20, y: 0 }], t: 10 }];
  const m = mauernMischen(alt, neu);
  assert.equal(m[0].tuer, 'offen');
  assert.equal(m[0].punkte[1].x, 20);
  assert.equal(mauernMischen(alt, [{ ...neu[0], t: 99 }])[0].tuer, undefined, 'Spielleitung hat später geschlossen');
  const g = gefechtMischen({ mauern: alt }, { mauern: neu });
  assert.equal(g.mauern[0].tuer, 'offen');
  assert.equal(gefechtMischen({}, { figuren: [] }).mauern, undefined, 'alte Karten bleiben ohne Feld');
});

// ---------- Zielwahl und Flächen ----------

fall('Zielwahl (P15): Ziel hinter voller Mauer fällt weg, hinter Fenster nicht', () => {
  const wirker = { id: 'w', x: mitte.x, y: mitte.y, n: 1 };
  const hinten = { id: 'h', ...hexZuPixel(unten(4), L), n: 1 };
  const vorne = { id: 'v', ...hexZuPixel(unten(1), L), n: 1 };
  const plan = { art: 'einzel', reichweite: 120 };
  const mit = (mauern) => {
    const idx = new WandIndex(mauerStrecken(mauern).sicht);
    return { frei: (von, h) => sichtlinie(von, h, L, idx) };
  };
  const r = zieleNachpruefen(plan, [wirker, hinten, vorne], ['h', 'v'], { wirker: 'w' }, L, raster, mit([schraeg()]));
  assert.deepEqual(r.ziele, ['v']);
  assert.deepEqual(r.abgelehnt, ['h']);
  assert.deepEqual(zieleNachpruefen(plan, [wirker, hinten, vorne], ['h', 'v'], { wirker: 'w' }, L, raster, mit([schraeg('fenster')])).ziele, ['h', 'v']);
  assert.deepEqual(zieleNachpruefen(plan, [wirker, hinten, vorne], ['h', 'v'], { wirker: 'w' }, L, raster).ziele, ['h', 'v'], 'ohne Sichtprüfung wie bisher');
});

fall('Flächen (P4): mit Einstellung keine Felder hinter der Mauer', () => {
  const idx = new WandIndex(mauerStrecken([schraeg()]).sicht);
  const f = { form: 'kugel', winkel: 0, groesse: 30 };
  const ohne = getroffeneFelder(f, mitte, L, raster).map(k);
  const mit = getroffeneFelder(f, mitte, L, raster, (von, h) => sichtlinie(von, h, L, idx)).map(k);
  assert.ok(ohne.includes(k(unten(4))));
  assert.equal(mit.includes(k(unten(4))), false);
  assert.ok(mit.includes(k(unten(1))) && mit.includes(k(nachbar(M, 4))));
  assert.ok(mit.length < ohne.length);
});

// ---------- Zeichnen ----------

fall('Einrasten: Hexecke, Feldmitte, Kantenmitte; frei bleibt frei', () => {
  const e = { x: mitte.x + 30, y: mitte.y }; // Ecke 0 von M
  assert.deepEqual(einrasten({ x: e.x + 3, y: e.y - 2 }, L), { x: Math.round(e.x * 10) / 10, y: Math.round(e.y * 10) / 10 });
  assert.deepEqual(einrasten({ x: mitte.x + 2, y: mitte.y + 3 }, L), { x: Math.round(mitte.x * 10) / 10, y: Math.round(mitte.y * 10) / 10 });
  const km = kantenMitte(M, 1, L);
  const p = einrasten({ x: km.x + 1, y: km.y - 1 }, L);
  assert.ok(Math.abs(p.x - km.x) < 0.1 && Math.abs(p.y - km.y) < 0.1);
  assert.deepEqual(einrasten({ x: 12.34, y: 56.78 }, L, { frei: true }), { x: 12.3, y: 56.8 });
  assert.deepEqual(einrasten({ x: 101, y: 99 }, L, { extra: [{ x: 100, y: 100 }] }), { x: 100, y: 100 }, 'Mauerende als Fangpunkt');
});

fall('Rechteck, Kreis, Segmente löschen und abtrennen', () => {
  assert.equal(rechteck({ x: 0, y: 0 }, { x: 10, y: 20 }).length, 4);
  const k16 = kreis({ x: 0, y: 0 }, { x: 100, y: 0 }, 16);
  assert.equal(k16.length, 16);
  assert.ok(k16.every((p) => Math.abs(Math.hypot(p.x, p.y) - 100) < 0.2));
  assert.equal(segmente({ punkte: k16, zu: true }).length, 16);
  // Ring: ein Segment löschen öffnet ihn zu einem Linienzug
  const ring = { id: 'r', art: 'mauer', punkte: rechteck({ x: 0, y: 0 }, { x: 10, y: 10 }), zu: true };
  const offen = segmentEntfernen(ring, 0, id);
  assert.equal(offen.length, 1);
  assert.equal(segmente(offen[0]).length, 3);
  assert.equal(offen[0].zu, undefined);
  // Linienzug: mittleres Segment löschen → zwei Züge
  const zug = { id: 'z', art: 'mauer', punkte: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }, { x: 30, y: 0 }] };
  assert.deepEqual(segmentEntfernen(zug, 1, id).map((m) => m.punkte.length), [2, 2]);
  const ab = segmentAbtrennen(zug, 1, 'tuer', id);
  assert.equal(ab.teile.length, 3);
  assert.deepEqual(ab.neu.punkte, [{ x: 10, y: 0 }, { x: 20, y: 0 }]);
  assert.equal(ab.neu.art, 'tuer');
  // zusammen decken die Teile genau die alten Segmente ab
  assert.equal(ab.teile.reduce((n, m) => n + segmente(m).length, 0), 3);
});

// ---------- Wandraster ----------

fall('Wandraster prüft genauso wie alle Wände einzeln (500 zufällige Segmente)', () => {
  let s = 12345;
  const zz = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const waende = Array.from({ length: 500 }, () => {
    const a = { x: zz() * 1500, y: zz() * 1500 };
    const w = zz() * Math.PI * 2;
    const l = 10 + zz() * 120;
    return { a, b: { x: a.x + Math.cos(w) * l, y: a.y + Math.sin(w) * l } };
  });
  // auch achsenparallele Segmente auf Zellgrenzen
  waende.push({ a: { x: 128, y: 0 }, b: { x: 128, y: 900 } }, { a: { x: 0, y: 640 }, b: { x: 900, y: 640 } });
  const idx = new WandIndex(waende);
  for (let i = 0; i < 4000; i++) {
    const p = { x: zz() * 1500, y: zz() * 1500 };
    const q = i % 7 === 0 ? { x: p.x, y: zz() * 1500 } : { x: zz() * 1500, y: zz() * 1500 };
    assert.equal(idx.frei(p, q), !waende.some((w) => schneidet(p, q, w)), `Strahl ${i}`);
  }
});

fall('Leistung: Sicht mit ~500 Segmenten auf 60 × 60 Feldern', () => {
  const groß = { breite: 60, hoehe: 60 };
  const mauern = [];
  const augeP = hexZuPixel(versatzZuHex(30, 31), L);
  for (let i = 0; mauern.length < 125; i++) {
    const h = versatzZuHex(2 + ((i * 7) % 56), 2 + ((i * 13) % 56));
    const m = hexZuPixel(h, L);
    if (Math.hypot(m.x - augeP.x, m.y - augeP.y) < 2 * FELD) continue;
    mauern.push({ id: 'p' + i, art: 'mauer', punkte: rechteck({ x: m.x - 20, y: m.y - 20 }, { x: m.x + 20, y: m.y + 20 }), zu: true });
  }
  const w = mauerStrecken(mauern).sicht;
  assert.equal(w.length, 500);
  const t0 = performance.now();
  const s = sichtFelder({ ...karte(w), ...groß }, [{ ...augeP, dunkelsicht: 0 }]);
  const ms = performance.now() - t0;
  assert.ok(s.size > 100 && s.size < 3600, `${s.size} Felder sichtbar`);
  assert.ok(ms < 2500, `${Math.round(ms)} ms`);
  console.log(`  (Sicht 60×60 mit 500 Segmenten: ${Math.round(ms)} ms, ${s.size} Felder sichtbar)`);
});

console.log(process.exitCode ? 'Mauern: Fehler (siehe oben)' : `Mauern: ${anzahl} Prüffälle bestanden`);
void rasterFelder;
