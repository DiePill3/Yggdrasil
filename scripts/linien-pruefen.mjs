// Prüffälle für den Verlauf der Flüsse und Wege im Kartenmaler (P32, src/kartenlinien.ts): Richtung, Mündungen,
// Zuflüsse, Kreuzungen, Brücken, Täler und dass Verborgenes nichts verrät. Aufruf: `npm run pruefen:linien`.
import assert from 'node:assert/strict';
import { MEER, karteDaten, kodieren, pfadPunkte } from '../src/kartenmaler.ts';
import { TAL_MAX, bandPfad, belegt, bruecken, gleichmaessig, maeanderWeite, mitTaelern, uferPunkt, verlaeufe } from '../src/kartenlinien.ts';
import { hoeheBei, hoehenfeld } from '../src/hoehenfeld.ts';
import { sichtbareWelt } from '../src/sichtbarkeit.mjs';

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

// Karte 60×40: links Gebirge, rechts ab x = 50 Meer, in der Mitte ein See (28–33, 5–10)
const B = 60;
const H = 40;
const raster = new Uint8Array(B * H).fill(1);
for (let y = 0; y < H; y++)
  for (let x = 0; x < B; x++) {
    if (x < 8) raster[y * B + x] = 10;
    if (x >= 50 || (x >= 28 && x <= 33 && y >= 5 && y <= 10)) raster[y * B + x] = MEER;
  }
const linie = (id, art, punkte, mehr = {}) => ({ id, ebene: 'gewaesser', art, punkte, breite: 1, ...mehr });
const karte = (linien, mehr = {}) => karteDaten({ breite: B, hoehe: H, kmProZelle: 1, gelaende: kodieren(raster), linien, ...mehr });
const alle = (linien, mehr) => verlaeufe(karte(linien, mehr));
const einer = (l, ...andere) => alle([l, ...andere]).find((v) => v.id === l.id);
const abstand = (p, x, y) => {
  let d = Infinity;
  for (let i = 0; i < p.length - 2; i += 2) {
    const dx = p[i + 2] - p[i];
    const dy = p[i + 3] - p[i + 1];
    const t = Math.max(0, Math.min(1, ((x - p[i]) * dx + (y - p[i + 1]) * dy) / (dx * dx + dy * dy || 1)));
    d = Math.min(d, Math.hypot(p[i] + dx * t - x, p[i + 1] + dy * t - y));
  }
  return d;
};
const ende = (v) => [v.p.at(-2), v.p.at(-1)];
const zumMeer = linie('meer', 'fluss', [10, 20, 25, 22, 40, 19, 53, 20]);

fall('Gleiche Eingabe ergibt immer denselben Verlauf', () => {
  assert.deepEqual(einer(zumMeer), einer(structuredClone(zumMeer)));
  assert.notDeepEqual(einer(zumMeer).p, einer({ ...zumMeer, id: 'anders' }).p);
});
fall('Ohne Kennung zählt die Lage', () => {
  const ohne = { ...zumMeer, id: undefined };
  assert.deepEqual(verlaeufe(karte([ohne]))[0].p, verlaeufe(karte([structuredClone(ohne)]))[0].p);
});
fall('Mäander weichen nur leicht vom gezeichneten Verlauf ab', () => {
  const v = einer(zumMeer);
  const gezeichnet = pfadPunkte(zumMeer.punkte);
  let groesste = 0;
  for (let i = 0; i < v.p.length; i += 2) if (v.p[i] < 50) groesste = Math.max(groesste, abstand(gezeichnet, v.p[i], v.p[i + 1]));
  assert.ok(groesste > 0.05, `gar kein Mäander (${groesste})`);
  assert.ok(groesste <= maeanderWeite(4.5) + 0.1, `zu weit weg: ${groesste}`);
});
fall('Fluss wird von der Quelle zur Mündung breiter', () => {
  const v = einer(zumMeer);
  const n = v.halb.length;
  const mittel = (a, b) => v.halb.slice(a, b).reduce((s, x) => s + x, 0) / (b - a);
  assert.ok(mittel(0, 6) < mittel((n / 2) | 0, ((n / 2) | 0) + 6));
  assert.ok(mittel((n / 2) | 0, ((n / 2) | 0) + 6) < mittel(n - 6, n));
});
fall('Von der Mündung her gezeichnet: Richtung wird erkannt', () => {
  const v = einer(linie('rueck', 'fluss', [53, 20, 40, 19, 25, 22, 10, 20]));
  assert.equal(v.umgedreht, true);
  assert.equal(v.ende, 'wasser');
  assert.ok(v.p[0] < 15);
  assert.equal(einer(zumMeer).umgedreht, false);
});
fall('Ohne Wasser fließt es bergab, sonst wie gezeichnet', () => {
  assert.equal(einer(linie('berg', 'fluss', [30, 30, 20, 31, 3, 30])).umgedreht, true);
  assert.equal(einer(linie('flach', 'fluss', [30, 30, 20, 31, 15, 30])).umgedreht, false);
});
fall('Vom See zum Meer: das größere Gewässer ist die Mündung', () => {
  const v = einer(linie('see', 'fluss', [52, 9, 42, 8, 33, 8]));
  assert.equal(v.umgedreht, true);
  assert.deepEqual([v.anfang, v.ende], ['wasser', 'wasser']);
});
fall('Mündung reicht ins Wasser, auch wenn kurz vor der Küste aufgehört wurde', () => {
  const v = einer(linie('knapp', 'fluss', [10, 25, 30, 26, 49.6, 25]));
  assert.equal(v.ende, 'wasser');
  assert.ok(v.p.at(-2) > 50);
  const s = v.stuecke[0];
  assert.ok(s.bis < s.halb.length - 1, 'keine Mündung');
  assert.ok(s.halb[s.bis] > v.halb[s.bis] * 1.1, 'kein Trichter');
});
fall('Im Meer wird der Fluss nicht weitergezeichnet', () => {
  const s = einer(linie('weit', 'fluss', [10, 30, 30, 30, 59, 30])).stuecke;
  assert.equal(s.length, 1);
  assert.ok(Math.max(...s[0].p.filter((_, i) => !(i % 2))) < 53.5);
});
fall('Fluss durch einen See: zwei Stücke, beide münden', () => {
  const s = einer(linie('durch', 'fluss', [15, 8, 25, 8, 40, 8, 52, 8])).stuecke;
  assert.equal(s.length, 2);
  assert.ok(s[0].bis < s[0].halb.length - 1 && s[1].von > 0);
});
fall('Zufluss endet genau in der Mitte des Hauptflusses und ist dort nicht breiter', () => {
  for (const punkte of [[30, 34, 31, 28, 30.4, 21.3], [30, 34, 31, 28, 30.4, 20.4]]) {
    const z = linie('zu', 'fluss', punkte);
    const v = einer(z, zumMeer);
    const h = einer(zumMeer, z);
    assert.equal(v.ende, 'linie');
    assert.ok(abstand(h.p, ...ende(v)) < 0.02);
    assert.ok(Math.max(...v.halb) <= Math.max(...h.halb));
  }
});
fall('Zufluss vom Hauptfluss aus gezeichnet wird umgedreht', () => {
  const v = einer(linie('zu', 'fluss', [30.4, 21.3, 31, 28, 30, 34]), zumMeer);
  assert.equal(v.umgedreht, true);
  assert.equal(v.ende, 'linie');
});
const haupt = linie('haupt', 'fluss', [19.2, 22, 44.8, 33, 64, 27.5, 88, 35.2, 108.8, 30.8, 134.4, 39.6], { breite: 1.4 });
const land160 = { breite: 160, hoehe: 110, gelaende: kodieren(new Uint8Array(160 * 110).fill(1)) };
const auf160 = (...l) => verlaeufe(karteDaten({ kmProZelle: 1, linien: l, ...land160 }));
fall('Überstand hinter dem Hauptfluss wird gekappt, eine echte Kreuzung bleibt', () => {
  for (const [art, name] of [['fluss', 'Zufluss'], ['weg', 'Weg']]) {
    const h = { ...haupt, art };
    const z = linie('zu', art, [80, 6.6, 84.8, 19.8, 89.6, 35.2], { breite: 0.8 });
    const vorher = structuredClone(z);
    for (const l of [z, { ...z, punkte: [89.6, 35.2, 84.8, 19.8, 80, 6.6] }]) {
      const [vh, vz] = auf160(h, l);
      const [x, y] = art === 'fluss' || l === z ? ende(vz) : [vz.p[0], vz.p[1]];
      assert.ok(abstand(vh.p, x, y) < 0.03, name + ' endet nicht im Hauptlauf');
      // Kein Punkt liegt jenseits: unterhalb der Hauptlinie gäbe es sonst einen Stummel
      for (let i = 0; i < vz.p.length; i += 2) {
        const k = vh.p.findIndex((v, n) => !(n % 2) && v >= vz.p[i]);
        assert.ok(vz.p[i + 1] <= vh.p[k + 1] + 0.25, name + ' ragt hinaus');
      }
    }
    assert.deepEqual(z, vorher, 'gespeicherte Punkte bleiben');
    const quer = auf160(h, linie('quer', art, [80, 6.6, 84.8, 19.8, 94, 50], { breite: 0.8 }))[1];
    assert.equal(quer.ende, 'frei');
    assert.ok(quer.p.at(-1) > 49);
  }
});
fall('Mündung endet am Ufer: beide Seiten an der Küste, nichts auf dem offenen See', () => {
  const r = new Uint8Array(160 * 110).fill(1);
  for (let y = 0; y < 110; y++) for (let x = 0; x < 160; x++) if (Math.hypot(x + 0.5 - 67, y + 0.5 - 68) < 7) r[y * 160 + x] = MEER;
  const [v] = verlaeufe(karteDaten({ ...land160, kmProZelle: 1, gelaende: kodieren(r), linien: [linie('see', 'fluss', [24, 49.5, 40, 60.5, 67.2, 68.2])] }));
  assert.equal(v.ende, 'wasser');
  assert.equal(v.stuecke.length, 1);
  const s = v.stuecke[0];
  for (const [seite, stelle] of [[-1, s.kuesteBis.links], [0, s.kuesteBis.mitte], [1, s.kuesteBis.rechts]]) {
    const d = 7 - Math.hypot(uferPunkt(s.p, s.halb, stelle, seite)[0] - 67, uferPunkt(s.p, s.halb, stelle, seite)[1] - 68);
    assert.ok(d > -0.6 && d < 0.9, `Seite ${seite} endet ${d.toFixed(2)} Zellen hinter dem Ufer`);
  }
});
fall('Zuflüsse im Kreis und doppelte Linien hängen nicht', () => {
  const a = linie('a', 'fluss', [20, 30, 25, 30, 30, 30]);
  const b = linie('b', 'fluss', [30, 30, 28, 34, 25, 30.2]);
  assert.equal(alle([a, b, { ...a, id: 'c' }, a]).length, 4);
});
fall('Sehr kurze, leere und kaputte Linien', () => {
  const v = alle([linie('k', 'fluss', [20, 20, 20.3, 20.1]), linie('p', 'weg', [20, 20, 20, 20]), linie('w', 'weg', [22, 22, 22.4, 22]), linie('x', 'fluss', [1, 1]), linie('n', 'weg', [1, null, 3, 4])]);
  assert.deepEqual(v.map((x) => x.id), ['k', 'w']);
  for (const x of v) for (const s of x.stuecke) assert.ok(!/NaN|Infinity/.test(bandPfad(s.p, (i) => s.halb[i], 0, s.halb.length - 1, true, true)));
});
fall('Gleichmäßige Punkte behalten Anfang und Ende', () => {
  const g = gleichmaessig([0, 0, 3, 0, 3, 4], 0.5);
  assert.deepEqual([g[0], g[1], g.at(-2), g.at(-1)], [0, 0, 3, 4]);
  assert.equal(g.length / 2, 15);
});

const strasse = linie('strasse', 'weg', [12, 14, 30, 15, 48, 14], { breite: 2 });
fall('Weg mündet in der Mitte des anderen ein, auch bei Überstand oder kleiner Lücke', () => {
  for (const y of [15.5, 14.2]) {
    const v = einer(linie('ab', 'weg', [25, 30, 26, 22, 26, y]), strasse);
    assert.equal(v.ende, 'linie');
    assert.ok(abstand(einer(strasse).p, ...ende(v)) < 0.05);
  }
  assert.equal(einer(linie('fern', 'weg', [25, 30, 26, 22, 26, 17]), strasse).ende, 'frei');
});
fall('Weg kennt seinen Untergrund', () => {
  const g = new Set(einer(linie('q', 'weg', [2, 35, 20, 35, 40, 35])).stuecke[0].grund);
  assert.deepEqual([...g], [10, 1]);
});
const weg = linie('weg', 'weg', [28, 12, 29, 20, 28, 30]);
fall('Brücke liegt genau auf Weg und Fluss und überspannt ihn', () => {
  const d = karte([zumMeer, weg]);
  const v = verlaeufe(d);
  const br = bruecken(d);
  assert.equal(br.length, 1);
  assert.ok(abstand(v[0].p, br[0].x, br[0].y) < 0.02 && abstand(v[1].p, br[0].x, br[0].y) < 0.02);
  const i = v[0].p.findIndex((x, k) => !(k % 2) && x > br[0].x) / 2;
  assert.ok(br[0].laenge > v[0].halb[i] * 2 + 0.5);
  assert.deepEqual(bruecken({ ...d, brueckenAus: true }), []);
});
fall('Weg über Wasser: Brücke oder Fähre, Belag nur an Land', () => {
  const see = linie('see', 'weg', [24, 7, 30, 7.5, 38, 7]);
  assert.equal(einer(see).stuecke.length, 2);
  assert.equal(einer(see).wasser.length, 1);
  assert.equal(bruecken(karte([see]))[0].faehre, true);
  assert.equal(bruecken(karte([see], { kmProZelle: 0.1 }))[0].faehre, undefined);
});
fall('Gelände ausgeblendet: kein Wasser, keine Mündung', () => {
  const [v] = alle([zumMeer], { gelaendeSichtbar: false });
  assert.equal(v.stuecke.length, 1);
  assert.ok(v.nass.every((x) => !x));
});
fall('Alte Karte ohne neue Felder', () => {
  const d = karteDaten({ breite: 40, hoehe: 30, linien: [linie('a', 'fluss', [5, 5, 20, 15, 35, 12]), linie('b', 'weg', [20, 2, 18, 28])] });
  assert.equal(verlaeufe({ ...d, gelaendeSichtbar: false }).length, 2);
  assert.equal(verlaeufe(d).every((v) => v.stuecke.length === 0), true); // ganz Meer: Linie bleibt als Strömung
});

// ---------- Verborgenes ----------
fall('„Nur DM“-Linien verraten Spielern nichts', () => {
  const geheim = [linie('g1', 'fluss', [30, 34, 31, 28, 30.4, 21.3], { nurDm: true }), linie('g2', 'weg', [40, 10, 41, 30], { nurDm: true }), linie('g3', 'fluss', [20, 10, 21, 25], { ebene: 'dm' })];
  const ebenen = [{ id: 'gewaesser', name: 'a', sichtbar: true }, { id: 'dm', name: 'b', sichtbar: true, nurDm: true }];
  const offen = [zumMeer, weg, strasse];
  const ganz = karte([...geheim, ...offen], { ebenen });
  const [dok] = sichtbareWelt({ cards: [], dokumente: [{ id: 'k', art: 'kartenmaler', titel: 'K', daten: ganz }] }, () => ({})).dokumente;
  const spieler = karteDaten(dok.daten);
  const rein = karte(offen, { ebenen: [ebenen[0]] });
  assert.deepEqual(verlaeufe(spieler), verlaeufe(rein));
  assert.deepEqual(bruecken(spieler), bruecken(rein));
  assert.ok(bruecken(ganz).length > bruecken(rein).length);
  const a = belegt(verlaeufe(spieler), B, H);
  const b = belegt(verlaeufe(rein), B, H);
  for (let y = 0; y < H; y += 0.33) for (let x = 0; x < B; x += 0.33) assert.equal(a(x, y), b(x, y));
});
fall('Ausgeblendete Ebenen beeinflussen andere Linien nicht', () => {
  const ebenen = [{ id: 'gewaesser', name: 'a', sichtbar: true }, { id: 'aus', name: 'b', sichtbar: false }];
  const z = linie('zu', 'fluss', [30, 34, 31, 28, 30.4, 21.3]);
  assert.deepEqual(alle([z, { ...zumMeer, ebene: 'aus' }], { ebenen }), alle([z], { ebenen }));
});

fall('Überstand über einer „nur DM“-Linie wird für Spieler nicht gekappt', () => {
  const z = linie('zu', 'fluss', [80, 6.6, 84.8, 19.8, 89.6, 35.2], { breite: 0.8 });
  const [dok] = sichtbareWelt({ cards: [], dokumente: [{ id: 'k', art: 'kartenmaler', titel: 'K', daten: karteDaten({ kmProZelle: 1, ...land160, linien: [{ ...haupt, nurDm: true }, z] }) }] }, () => ({})).dokumente;
  assert.deepEqual(verlaeufe(karteDaten(dok.daten)), auf160(z));
  assert.equal(auf160(z)[0].ende, 'frei');
});

// ---------- Umgebung ----------
fall('Auf der Linie ist belegt, daneben nicht', () => {
  const v = alle([zumMeer]);
  const f = belegt(v, B, H);
  for (let i = 4; i < v[0].p.length; i += 8) if (v[0].p[i] < 49) assert.ok(f(v[0].p[i], v[0].p[i + 1]));
  assert.ok(!f(25, 26));
  assert.ok(!belegt([], B, H)(25, 22));
});
fall('Täler: Flussbett fällt bis zur Mündung, Land bleibt über Wasser, Schnitt ist begrenzt', () => {
  const feld = hoehenfeld(raster, B, H);
  const v = alle([linie('tal', 'fluss', [3, 20, 20, 21, 52, 20])]);
  const tal = mitTaelern(feld, B, H, v);
  let tiefer = 0;
  for (let i = 0; i < feld.length; i++) {
    assert.ok(tal[i] <= feld[i] + 1e-6 && tal[i] >= feld[i] - TAL_MAX - 1e-6);
    if (feld[i] > 0) assert.ok(tal[i] > 0);
    if (tal[i] < feld[i] - 0.02) tiefer++;
  }
  assert.ok(tiefer > 20);
  const s = v[0].stuecke[0];
  const h = (i) => hoeheBei(tal, B, H, s.p[i * 2], s.p[i * 2 + 1]);
  assert.ok(h(s.von + 2) > h(s.bis - 2));
  assert.deepEqual(mitTaelern(feld, B, H, alle([strasse])), feld);
});
fall('Große Karte mit 60 Linien rechnet flott', () => {
  const viele = Array.from({ length: 60 }, (_, k) => linie('v' + k, k % 2 ? 'weg' : 'fluss', Array.from({ length: 300 }, (_, i) => (i % 2 ? (k * 5) % 300 + 10 + Math.sin(i / 9 + k) * 5 : 10 + i))));
  const d = karteDaten({ breite: 320, hoehe: 320, gelaende: kodieren(new Uint8Array(320 * 320).fill(1)), linien: viele });
  const t = performance.now();
  bruecken(d, null, verlaeufe(d));
  assert.ok(performance.now() - t < 1500, 'zu langsam'); // üblich sind unter 50 ms; großzügig für volle Rechner
});

if (!process.exitCode) console.log(`${anzahl} Prüffälle bestanden.`);
