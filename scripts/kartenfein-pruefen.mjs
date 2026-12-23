// Prüffälle für die Karten-Feinheiten (P31): Pins bündeln, Reisezeit, Hörbarkeit, verschachtelte Ziele.
// Ohne Server; den Weg über den Server prüft `npm run pruefen:serverfilter`. Aufruf: `npm run pruefen:kartenfein`.
import { MAX_ZOOM, buendelAbstand, pinsBuendeln, zoomZumAufloesen } from '../src/pinbuendel.ts';
import { REISEARTEN, abschnitteKm, kmText, reisezeit, zeitText } from '../src/reisezeit.ts';
import { MAX_GERAEUSCHE, MAX_KLAENGE, geraeuscheDaten, hoerbar, klaengeFuerSpieler, lautstaerkeBei } from '../src/geraeusche.ts';
import { hexZuPixel, versatzZuHex } from '../src/hex.ts';
import { LAYOUT, gefechtsDaten } from '../src/gefechtskarte.ts';
import { gefechtFuerSpieler, karteFuerSpieler, kartenStand } from '../src/spielersicht.ts';
import { sichtbareWelt } from '../src/sichtbarkeit.mjs';
import { elternKette, zielKarten } from '../src/verschachtelt.ts';
import { karteDaten } from '../src/kartenmaler.ts';

let fehler = 0;
const ok = (b, text) => {
  console.log((b ? 'OK   ' : 'FEHL ') + text);
  if (!b) fehler++;
};
const nah = (a, b) => Math.abs(a - b) < 1e-9;

// ---------- Pins bündeln ----------
const Z = 14;
const pins = [
  { id: 'a', x: 10, y: 10 },
  { id: 'b', x: 11, y: 10 },
  { id: 'c', x: 10, y: 11 },
  { id: 'fern', x: 60, y: 40 },
  { id: 'd1', x: 80, y: 80 },
  { id: 'd2', x: 80, y: 80 },
];
const bei = (k, l = pins, allein) => pinsBuendeln(l, buendelAbstand(k, Z), allein);
const groessen = (b) => b.map((g) => g.pins.length).join();
ok(groessen(bei(0.5)) === '3,1,2', 'weit draußen: drei nahe Pins werden eine 3, zwei gleiche eine 2, der ferne bleibt allein');
ok(bei(0.5)[0].pins.length === 3 && nah(bei(0.5)[0].x, 31 / 3), 'das Bündel steht in der Mitte seiner Pins');
const eng = [[20, 20], [21, 20.5], [20.5, 21], [21, 21]].map(([x, y], i) => ({ id: 'e' + i, x, y }));
ok(
  [0.3, 1, 2, 3, 4, 5, 6, 7].every((k) => {
    const g = bei(k, eng);
    return g.every((x, i) => g.every((y, j) => i === j || Math.hypot(x.x - y.x, x.y - y.y) > buendelAbstand(k, Z)));
  }),
  'keine Zahl überdeckt einen einzelnen Pin daneben',
);
ok(bei(MAX_ZOOM).every((g) => g.pins.length === 1), 'ganz nah: jeder Pin einzeln, auch auf derselben Stelle');
for (const k of [0.1, 0.3, 1, 3, 7]) if (bei(k).reduce((s, g) => s + g.pins.length, 0) !== pins.length) ok(false, `bei Zoom ${k} geht ein Pin verloren`);
let vorher = 0;
let waechst = true;
for (let k = 0.05; k <= MAX_ZOOM; k *= 1.2) {
  const n = bei(k).length;
  if (n < vorher) waechst = false;
  vorher = n;
}
ok(waechst, 'Hineinzoomen löst Bündel auf und bildet hier keine neuen');
ok(bei(0.5, pins, (p) => p.id === 'b').some((g) => g.pins.length === 1 && g.pins[0].id === 'b'), 'der ausgewählte Pin bleibt einzeln');
const dreier = bei(0.5)[0].pins;
const k2 = zoomZumAufloesen(dreier, 0.5, Z);
ok(k2 > 0.5 && bei(k2, dreier).length > 1, 'Klick auf ein Bündel zoomt so weit, dass es zerfällt');
ok(zoomZumAufloesen(bei(0.5)[2].pins, 0.5, Z) === MAX_ZOOM, 'gleiche Stelle: bis zur größten Vergrößerung');
const viele = Array.from({ length: 20000 }, (_, i) => ({ id: 'p' + i, x: (i * 7919) % 1000, y: (i * 104729) % 1000 }));
const t0 = performance.now();
pinsBuendeln(viele, buendelAbstand(0.3, Z));
ok(performance.now() - t0 < 500, '20 000 Pins in unter einer halben Sekunde');

// Verborgene Pins: Spieler bekommen sie nicht, also zählt sie auch niemand mit
const karte = { id: 'land', art: 'kartenmaler', titel: 'Land', daten: { ebenen: [{ id: 'e', sichtbar: true }, { id: 'g', nurDm: true }], pins: [{ ...pins[0], ebene: 'e' }, { ...pins[1], ebene: 'e', nurDm: true }, { ...pins[2], ebene: 'g' }, { ...pins[0], id: 'a2', ebene: 'e' }] } };
const gefiltert = sichtbareWelt({ cards: [], dokumente: [karte] }, () => ({})).dokumente[0].daten.pins;
ok(groessen(bei(0.5, gefiltert)) === '2', 'verborgene Pins stecken für Spieler nicht in der Zahl (2 statt 4)');

// ---------- Reisezeit ----------
const strecke = abschnitteKm([{ x: 0, y: 0 }, { x: 3, y: 4 }, { x: 3, y: 10 }], 2);
ok(strecke.join() === '10,12', 'Strecke mit Zwischenpunkt: 10 km + 12 km bei 2 km je Zelle');
ok(abschnitteKm([{ x: 0, y: 0 }], 2).length === 0, 'ein einzelner Punkt ist keine Strecke');
const text = (km, v, h) => zeitText(reisezeit(km, v, h));
ok(text(22, 5, 8) === '4 Std. 25 Min.', '22 km zu Fuß: 4 Std. 25 Min.');
ok(text(100, 5, 8) === '2 Tage 4 Std.', '100 km zu Fuß bei 8 Stunden am Tag: 2 Tage 4 Std.');
ok(text(100, 5, 10) === '2 Tage', '… bei 10 Stunden am Tag: glatte 2 Tage');
ok(text(79.9, 5, 8) === '2 Tage', 'Rundung ergibt nie „1 Tag 8 Std.“');
ok(text(216, 9, 24) === '1 Tag', 'Schiff mit 24 Stunden am Tag: 216 km = 1 Tag');
ok(text(0, 5, 8) === '0 Min.' && text(0.01, 5, 8) === '1 Min.', 'null Strecke = 0 Min., winzige Strecke mindestens 1 Min.');
ok([[10, 0, 8], [10, -1, 8], [10, 5, 0], [10, 5, 25], [NaN, 5, 8], [10, NaN, 8]].every((x) => reisezeit(...x) === null), 'unbrauchbares Tempo oder unbrauchbare Stunden: keine Zahl');
ok(REISEARTEN.map((r) => r.id).join() === 'fuss,pferd,wagen,schiff' && REISEARTEN.every((r) => r.tempo > 0 && r.stunden > 0), 'vier Reisearten mit Tempo und Stunden');
ok(kmText(0.25) === '0,25 km' && kmText(12.34) === '12,3 km' && kmText(1234.5).startsWith('1.23'), 'Kilometer mit passender Genauigkeit');
ok(karteDaten({}).massstabFehlt === true && !karteDaten({ kmProZelle: 2 }).massstabFehlt, 'fehlender Maßstab wird erkannt statt erfunden');

// ---------- Hörbarkeit ----------
const ort = (s, z) => hexZuPixel(versatzZuHex(s, z), LAYOUT);
const EBENEN = [{ id: 'eg', name: 'EG', hoehe: 0 }, { id: 'og', name: 'OG', hoehe: 10 }];
const q = (id, s, z, extra = {}) => ({ id, datei: id + '.wav', ...ort(s, z), reichweite: 30, lautstaerke: 1, an: true, ...extra });
const hoer = (quellen, ohren) => hoerbar(geraeuscheDaten(quellen), ohren, LAYOUT, EBENEN);
ok(lautstaerkeBei({ reichweite: 30, lautstaerke: 0.8 }, 0) === 0.8, 'an der Quelle: volle Lautstärke');
const kurve = [0, 5, 10, 15, 20, 25, 30].map((ft) => lautstaerkeBei({ reichweite: 30, lautstaerke: 1 }, ft));
ok(kurve.every((v, i) => v > 0 && (!i || v < kurve[i - 1])), 'mit jedem Feld leiser, am Rand der Reichweite noch zu hören');
ok(lautstaerkeBei({ reichweite: 30, lautstaerke: 1 }, 35) === 0, 'ein Feld weiter: nichts');
const ada = ort(5, 5);
ok(hoer([q('bach', 5, 11)], [ada]).length === 1 && hoer([q('bach', 5, 12)], [ada]).length === 0, 'Reichweite 30 ft = sechs Felder');
ok(hoer([q('bach', 5, 5, { stock: 'og' })], [ada]).length === 0 && hoer([q('bach', 5, 5, { stock: 'og' })], [{ ...ada, stock: 'og' }]).length === 1, 'andere Ebene ist stumm, dieselbe nicht');
ok(hoer([q('bach', 5, 5, { stock: 'gibtsnicht' })], [ada]).length === 1, 'unbekannte Ebene zählt zur ersten, wie bei allem auf der Karte');
ok(!hoer([q('aus', 5, 5, { an: false }), q('leer', 5, 5, { datei: '' }), q('null', 5, 5, { lautstaerke: 0 })], [ada]).length, 'aus, ohne Klang oder Lautstärke null: nichts');
const zwei = hoer([q('x', 5, 9, { datei: 'regen.wav' }), q('y', 5, 6, { datei: 'regen.wav' })], [ada]);
ok(zwei.length === 1 && nah(zwei[0].laut, 1 - 5 / 35), 'zwei Quellen mit demselben Klang: einmal, so laut wie die nähere');
ok(nah(hoer([q('bach', 5, 5)], [ort(5, 9), ada])[0].laut, 1), 'zwei Figuren: die nähere zählt');
ok(!hoer([q('bach', 5, 5)], []).length && hoer([q('bach', 50, 5, { stock: 'og', lautstaerke: 0.5 })], null)[0].laut === 0.5, 'ohne Figur nichts; Spielleitung „alles“ hört jede laufende Quelle');
ok(hoer(Array.from({ length: 30 }, (_, i) => q('k' + i, 5, 5)), [ada]).length === MAX_KLAENGE, `höchstens ${MAX_KLAENGE} Klänge zugleich`);
ok(geraeuscheDaten(Array.from({ length: 200 }, (_, i) => q('k' + i, 5, 5))).length === MAX_GERAEUSCHE, `höchstens ${MAX_GERAEUSCHE} Quellen je Karte`);
const krumm = geraeuscheDaten([null, 5, { id: '../x' }, { id: 'a', datei: '../../geheim.wav', reichweite: 1e9, lautstaerke: 7, x: 'x' }, { id: 'a' }]);
ok(krumm.length === 1 && krumm[0].datei === '' && krumm[0].reichweite === 1000 && krumm[0].lautstaerke === 1 && krumm[0].x === 0, 'krumme Daten werden bereinigt, Pfade verworfen');
ok(gefechtsDaten({}).geraeusche.length === 0, 'alte Karten ohne Geräuschquellen laden weiter');
const fein = klaengeFuerSpieler(hoer([q('b', 5, 6), q('a', 5, 8)], [ada]), (d) => 'klang-' + d.length + d[0]);
ok(fein.every((k) => k.klang.startsWith('klang-') && nah(k.laut * 10, Math.round(k.laut * 10))) && fein[0].klang < fein[1].klang, 'Spieler: Kennung statt Name, Lautstärke in Zehnteln, Reihenfolge ohne Hinweis');
const gk = { breite: 30, hoehe: 18, sicht: true, grundlicht: 'hell', figuren: [{ id: 'ada', name: 'Ada', ...ada, spieler: 's1' }], geraeusche: [q('zz-1', 5, 6, { versteckt: true, name: 'zz' }), q('glocke', 5, 7, { name: 'Glocke' })] };
const fuer = karteFuerSpieler(kartenStand(gk), { spielerId: 's1', klangName: (d) => 'klang-' + d.length });
ok(fuer.spielersicht.klaenge.length === 2 && !JSON.stringify(fuer).includes('zz') && !JSON.stringify(fuer).includes('.wav'), 'gefilterte Karte: beide zu hören, das verborgene Symbol und jeder Dateiname fehlen');
ok(fuer.geraeusche.length === 1 && fuer.geraeusche[0].name === 'Glocke' && fuer.geraeusche[0].reichweite === 0, 'sichtbare Quelle mit Namen, ohne Reichweite');
ok(!('klaenge' in gefechtFuerSpieler(gk).spielersicht), 'Vorschau, Wiki und Export: keine Klänge');

// ---------- Gefechtskarte als Ziel ----------
const d = (id, art, daten = {}, verborgen) => ({ id, art, titel: id, ordner: '', daten, ...(verborgen ? { verborgen } : {}) });
const alle = [
  d('land', 'kartenmaler', { pins: [{ id: 'p1', ziel: 'dorf' }, { id: 'p2', ziel: 'zz-hoehle' }], regionen: [{ id: 'r1', ziel: 'zz-hoehle' }] }),
  d('dorf', 'bildkarte', { pins: [], zonen: [{ id: 'z1', ziel: 'kampf' }, { id: 'z2', ziel: 'zz-weg' }] }),
  d('kampf', 'gefechtskarte'),
  d('zz-hoehle', 'gefechtskarte', {}, true),
];
ok(zielKarten(alle, 'land').map((x) => x.id).join() === 'dorf,kampf,zz-hoehle', 'Auswahl „Führt zu Karte …“ bietet Gefechtskarten an');
ok(elternKette(alle, 'kampf').map((x) => x.id).join() === 'land,dorf', 'Rückweg von der Gefechtskarte: Land › Dorf');
const sicht = sichtbareWelt({ cards: [], dokumente: alle }, () => ({})).dokumente;
ok(!JSON.stringify(sicht).includes('zz-') && sicht[0].daten.pins[0].ziel === 'dorf' && sicht[1].daten.zonen[0].ziel === 'kampf', 'Spieler: Ziele auf verborgene oder fehlende Karten fehlen spurlos, die übrigen bleiben');
ok(alle[0].daten.pins[1].ziel === 'zz-hoehle', 'die Daten der Spielleitung bleiben unverändert');

console.log(fehler ? `\n${fehler} Prüffall/Prüffälle fehlgeschlagen` : '\nAlle Prüffälle bestanden');
process.exit(fehler ? 1 : 0);
