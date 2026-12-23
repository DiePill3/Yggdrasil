// Prüffälle für den Serverfilter der Gefechtskarte (P24): Was Spieler nicht sehen, steht in keiner Antwort und in
// keinem Live-Ereignis. Alles Verborgene trägt „zz“ in Name und ID; danach wird der Rohtext durchsucht.
// Startet einen eigenen Server auf Port 5197 mit leerem Datenordner (temporär). Aufruf: `npm run pruefen:serverfilter`.
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hexSchluessel, hexZuPixel, versatzZuHex } from '../src/hex.ts';
import { FELD_PX, LAYOUT } from '../src/gefechtskarte.ts';
import { gefechtFuerSpieler, karteFuerSpieler, kartenStand } from '../src/spielersicht.ts';

const PORT = 5197;
const daten = await fs.mkdtemp(path.join(os.tmpdir(), 'yggdrasil-filter-'));
const wurzel = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = { ...process.env, PORT: String(PORT), YGGDRASIL_DATA: daten, YGGDRASIL_HOST: '127.0.0.1' };
delete env.YGGDRASIL_PASSWORT;
delete env.WELTENBUCH_PASSWORT;
const server = spawn(process.execPath, ['server/index.mjs'], { cwd: wurzel, env, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((bereit, nein) => {
  server.stdout.on('data', (d) => String(d).includes('läuft') && bereit());
  server.on('exit', () => nein(new Error('Server ließ sich nicht starten')));
});

let fehler = 0;
const ok = (b, text) => {
  console.log((b ? 'OK   ' : 'FEHL ') + text);
  if (!b) fehler++;
};
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const W = 'Filtertest';
const B = `http://127.0.0.1:${PORT}/api/welten`;
const json = { 'Content-Type': 'application/json' };

const m = (s, z) => {
  const p = hexZuPixel(versatzZuHex(s, z), LAYOUT);
  return { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 };
};
const feld = (s, z) => hexSchluessel(versatzZuHex(s, z));
/** x-Wert der Grenze zwischen Spalte 9 und 10 */
const X = (m(9, 0).x + m(10, 0).x) / 2 + FELD_PX / 4;
const strich = (y1, y2) => [{ x: X, y: y1 }, { x: X, y: y2 }];
const st = (id, art, s, z, extra = {}) => ({ id, art, ...m(s, z), drehung: 0, skala: 1, ebene: art.startsWith('gegner') ? 'gegner' : 'einrichtung', ...extra });
const TUER = m(9, 5).y;

function karte(ich, andere, bogen) {
  return {
    breite: 30,
    hoehe: 18,
    sicht: true,
    grundlicht: 'hell',
    zzNotiz: 'zzUnbekanntesFeld',
    ebenen: [
      { id: 'einrichtung', name: 'Einrichtung', sichtbar: true },
      { id: 'gegner', name: 'Gegner', sichtbar: true },
      { id: 'zz-aus', name: 'zzAusgeblendet', sichtbar: false },
      { id: 'zz-dm', name: 'zzGeheim', sichtbar: true, nurDm: true },
    ],
    eigene: [{ id: 'zz-eigen', name: 'zzDrache', bild: 'zz-drache.png', b: 1, h: 1 }],
    bodenKacheln: { [feld(3, 6)]: 'stein', [feld(20, 6)]: 'sand' },
    stockwerke: [
      { id: 'eg', name: 'Halle', hoehe: 0 },
      { id: 'og', name: 'Empore', hoehe: 10 },
      { id: 'zz-keller', name: 'zzGruft', hoehe: -10 },
    ],
    stempel: [
      st('goblin', 'gegner', 6, 5, { name: 'Goblin', wertblock: 'zzWertblock' }),
      st('tisch', 'tisch-rund', 4, 3),
      st('zz-ork', 'gegner', 20, 5, { name: 'zzOrk' }),
      st('truhe-ost', 'truhe', 20, 8, { name: 'Truhe Ost' }),
      st('zz-eigenes', 'eigen:zz-eigen', 21, 8),
      st('zz-dach-ork', 'gegner', 6, 13, { name: 'zzRaeuber' }),
      st('zz-dach-kiste', 'kiste', 6, 14, { name: 'zzBeute' }),
      st('zz-dm-marker', 'kiste', 5, 5, { nurDm: true }),
      st('zz-aus-kiste', 'kiste', 5, 6, { ebene: 'zz-aus' }),
      st('zz-keller-ork', 'gegner', 4, 8, { name: 'zzVampir', stock: 'zz-keller' }),
    ],
    figuren: [
      { id: 'ada', name: 'Ada', ...m(3, 5), groesse: 1, farbe: '#a00', spieler: ich, bogen },
      { id: 'bo', name: 'Bo', ...m(5, 5), groesse: 1, farbe: '#0a0', spieler: andere, stock: 'og' },
      { id: 'zz-npc', name: 'zzSpion', ...m(22, 5), groesse: 1, farbe: '#00a' },
    ],
    lichter: [{ id: 'zz-licht', art: 'fackel', ...m(21, 5), hell: 20, daemmrig: 40, an: true, name: 'zzFeuer' }],
    geraeusche: [
      { id: 'zz-bach', datei: 'zz-bach.wav', name: 'zzBach', ...m(5, 5), reichweite: 30, lautstaerke: 1, an: true, versteckt: true },
      { id: 'glocke', datei: 'zz-glocke.wav', name: 'Glocke', ...m(4, 4), reichweite: 30, lautstaerke: 1, an: true },
      { id: 'zz-fern', datei: 'zz-fern.wav', name: 'zzFern', ...m(20, 6), reichweite: 40, lautstaerke: 1, an: true },
      { id: 'zz-gruft', datei: 'zz-gruft.wav', ...m(3, 5), reichweite: 500, lautstaerke: 1, an: true, stock: 'zz-keller' },
    ],
    marken: { goblin: { zustaende: ['vergiftet'] }, 'zz-ork': { zustaende: ['liegend'] } },
    flaechen: [{ id: 'zz-flaeche', form: 'kugel', ...m(22, 8), winkel: 0, groesse: 10, farbe: '#f00', name: 'zzFalle', von: 'dm' }],
    mauern: [
      { id: 'wand-n', art: 'mauer', punkte: strich(-200, TUER - 30) },
      { id: 'tuer', art: 'tuer', punkte: strich(TUER - 30, TUER + 30) },
      { id: 'wand-s', art: 'mauer', punkte: strich(TUER + 30, 3000) },
      { id: 'lang', art: 'mauer', punkte: [m(7, 9), m(27, 9)] },
      { id: 'zz-wand-ost', art: 'mauer', punkte: [m(24, 1), m(24, 4)] },
      { id: 'zz-tuer-ost', art: 'tuer', punkte: [m(26, 10), m(26, 11)] },
      { id: 'zz-unsichtbar', art: 'unsichtbar', punkte: [m(2, 1), m(3, 1)] },
      { id: 'zz-geheimtuer', art: 'tuer', nurDm: true, punkte: [m(2, 6), m(2, 7)] },
    ],
    treppen: [
      { id: 'treppe', art: 'treppe', a: { stock: 'eg', ...m(4, 8) }, b: { stock: 'zz-keller', ...m(12, 12) } },
      { id: 'zz-treppe', art: 'leiter', a: { stock: 'eg', ...m(25, 13) }, b: { stock: 'zz-keller', ...m(25, 13) } },
    ],
    daecher: [{ id: 'dach', art: 'stroh', felder: [5, 6, 7].flatMap((s) => [12, 13, 14].map((z) => feld(s, z))) }],
    kampf: {
      runde: 1,
      aktiv: 'zz-ork',
      teilnehmer: [
        { id: 'ada', art: 'figur' },
        { id: 'bo', art: 'figur' },
        { id: 'goblin', art: 'gegner', name: 'Goblin', tp: 7, tpMax: 7 },
        { id: 'zz-ork', art: 'gegner', name: 'zzOrk', tp: 15, tpMax: 15 },
        { id: 'zz-npc', art: 'figur', name: 'zzSpion' },
      ],
    },
  };
}

// ---------- Zugriff ----------
async function ruf(cookie, methode, pfad, body, tab) {
  const r = await fetch(`${B}/${W}${pfad}`, {
    method: methode,
    headers: { ...json, ...(cookie ? { cookie } : {}), ...(tab ? { 'X-Tab': tab } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await r.text();
  let d = null;
  try {
    d = JSON.parse(text);
  } catch {
    /* Bild o. Ä. */
  }
  return { status: r.status, text, d };
}
async function spieler(name, charakter) {
  const s = (await ruf(null, 'PUT', '/spieler', { spieler: { name, ...(charakter ? { charakter } : {}) } })).d;
  const r = await fetch(`http://127.0.0.1:${PORT}/api/zugang`, { method: 'POST', headers: json, body: JSON.stringify({ welt: W, schluessel: s.schluessel }) });
  return { id: s.id, cookie: r.headers.get('set-cookie').split(';')[0] };
}
function kanal(tab, cookie) {
  const ab = new AbortController();
  const k = { roh: '', msgs: [], zu: () => ab.abort() };
  k.bereit = (async () => {
    const r = await fetch(`${B}/${W}/ereignisse?tab=${tab}`, { headers: cookie ? { cookie } : {}, signal: ab.signal });
    const rd = r.body.getReader();
    const dec = new TextDecoder();
    let puf = '';
    (async () => {
      try {
        for (;;) {
          const { value, done } = await rd.read();
          if (done) break;
          const t = dec.decode(value, { stream: true });
          k.roh += t;
          puf += t;
          let i;
          while ((i = puf.indexOf('\n\n')) >= 0) {
            const d = puf.slice(0, i).split('\n').find((x) => x.startsWith('data: '));
            puf = puf.slice(i + 2);
            if (d) k.msgs.push(JSON.parse(d.slice(6)));
          }
        }
      } catch {
        /* zu */
      }
    })();
  })();
  return k;
}
const leck = (t) => [...new Set(t.match(/(?<![\w])zz[\w-]*/g) ?? [])];
/** Alle Lesewege eines Spielers; gibt verratene Wörter zurück */
async function lecks(s) {
  const wege = ['', '/typen', '/tisch', '/bogen', '/wuerfe', '/wurfkarten/ziele', '/wurfkarten/einstellung', '/gruppe', '/quests', '/musik'];
  const alle = await Promise.all(wege.map((w) => ruf(s.cookie, 'GET', w)));
  return alle.flatMap((r, i) => leck(r.text).map((x) => `${wege[i] || '/'}: ${x}`));
}

try {
  await fetch(B, { method: 'POST', headers: json, body: JSON.stringify({ name: W }) });
  const dok = async (dokument) => (await ruf(null, 'PUT', '/dokumente', { dokument: { ordner: '', ...dokument } })).d;
  const bogen = await dok({ art: 'charakterbogen5e', titel: 'Adas Bogen', daten: { name: 'Ada', angriffe: [{ id: 'bogen', name: 'Langbogen', attribut: 'ge', schaden: '1W8' }] } });
  const ada = await spieler('Anna', bogen.id);
  const bo = await spieler('Ben');
  const gast = await spieler('Gast');
  const bild = await ruf(null, 'POST', '/bilder', { name: 'zz-drache.png', daten: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' });
  const roh = karte(ada.id, bo.id, bogen.id);
  roh.eigene[0].bild = bild.d.datei;
  // Kleinste gültige Tondateien; der Name verrät absichtlich etwas
  for (const g of roh.geraeusche) {
    const r = await fetch(`${B}/${W}/audio?name=${g.datei}`, { method: 'POST', body: Buffer.from('RIFF\0\0\0\0WAVE' + g.datei) });
    g.datei = (await r.json()).datei;
  }
  const { id } = await dok({ art: 'gefechtskarte', titel: 'Halle', daten: roh });
  const geheim = await dok({ art: 'gefechtskarte', titel: 'zzVersteck', verborgen: true, daten: roh });
  await dok({ art: 'kartenmaler', titel: 'Land', daten: { pins: [{ id: 'p1', x: 1, y: 1, name: 'Halle', ziel: id }, { id: 'p2', x: 2, y: 2, name: 'Wald', ziel: geheim.id }], regionen: [{ id: 'r1', punkte: [], ziel: geheim.id }] } });
  await dok({ art: 'bildkarte', titel: 'Dorf', daten: { pins: [{ id: 'p3', x: 1, y: 1, ziel: 'zz-gibts-nicht' }], zonen: [{ id: 'z1', punkte: [], ziel: geheim.id }] } });
  await ruf(null, 'PUT', '/tisch', { gezeigt: id });
  const lesen = async () => (await ruf(null, 'GET', '')).d.dokumente.find((d) => d.id === id);
  const sicht = async (s) => (await ruf(s.cookie, 'GET', '/tisch')).d.dokument.daten;
  /** Karte als Spielleitung ändern */
  const dm = async (f) => {
    const d = await lesen();
    f(d.daten);
    return ruf(null, 'PUT', '/dokumente', { dokument: d });
  };
  const hat = (liste, x) => liste.some((e) => e.id === x);

  const kd = kanal('dm');
  const ka = kanal('a', ada.cookie);
  const kb = kanal('b', bo.cookie);
  await Promise.all([kd.bereit, ka.bereit, kb.bereit]);
  await warte(150);

  // ---------- Erste Ansicht ----------
  let l = await lecks(ada);
  ok(!l.length, 'Anna: nichts Verborgenes in den Antworten' + (l.length ? ` – ${l.join(', ')}` : ''));
  l = await lecks(bo);
  ok(!l.length, 'Ben (andere Ebene): nichts Verborgenes' + (l.length ? ` – ${l.join(', ')}` : ''));
  l = await lecks(gast);
  ok(!l.length, 'Gast ohne Figur: nichts Verborgenes' + (l.length ? ` – ${l.join(', ')}` : ''));
  let a = await sicht(ada);
  ok(hat(a.stempel, 'goblin') && hat(a.stempel, 'tisch') && hat(a.figuren, 'ada') && a.marken.goblin, 'Anna sieht Goblin mit Zustand, Tisch und die eigene Figur');
  ok(!hat(a.stempel, 'truhe-ost') && !JSON.stringify(a.bodenKacheln).includes('sand'), 'Truhe und Boden hinter der Mauer fehlen');
  ok(hat(a.mauern, 'tuer') && hat(a.mauern, 'wand-n'), 'sichtbare Wand und Tür sind da');
  const lang = a.mauern.filter((x) => x.id.startsWith('lang')).flatMap((x) => x.punkte.map((p) => p.x));
  ok(lang.length > 0 && Math.max(...lang) < X + 2 * FELD_PX, 'lange Mauer endet an der Grenze des Bekannten');
  ok(a.treppen.length === 1 && a.treppen[0].b.stock === 'weiter-unten' && a.treppen[0].b.x === a.treppen[0].a.x, 'Treppe zeigt nur „nach unten“, nicht das Ziel');
  ok(a.stockwerke.every((s) => ['eg', 'weiter-unten'].includes(s.id)), 'nur die eigene Ebene (plus Platzhalter)');
  ok(a.daecher.length === 1 && !a.erkundet.includes(feld(6, 13)), 'geschlossenes Dach ist da, darunter nichts');
  ok(a.kampf.teilnehmer.map((t) => t.id).join() === 'ada,bo,goblin' && !a.kampf.aktiv, 'Kampfleiste: nur Sichtbares und Mitspieler, kein verborgener Zug');
  ok(!a.kampf.teilnehmer.some((t) => t.art === 'gegner' && ('tp' in t || 'tpMax' in t)), 'Trefferpunkte der Gegner fehlen');
  const b = await sicht(bo);
  ok(hat(b.figuren, 'bo') && !hat(b.figuren, 'ada') && !b.stempel.length && !b.mauern.length, 'Ben sieht nur seine Ebene');
  ok(b.stockwerke.some((s) => s.name === 'Empore') && !JSON.stringify(b.stockwerke).includes('Halle'), 'Ben erfährt den Namen der anderen Ebene nicht');
  const ziele = (await ruf(ada.cookie, 'GET', '/wurfkarten/ziele')).d.ziele.map((z) => z.id);
  ok(ziele.join() === 'ada,goblin', 'Zielwahl: nur sichtbare Ziele');
  ok((await ruf(ada.cookie, 'GET', `/bilder/${encodeURIComponent(bild.d.datei)}`)).status === 404, 'Bild eines verborgenen Stempels gibt es nicht');
  ok((await ruf(null, 'GET', `/bilder/${encodeURIComponent(bild.d.datei)}`)).status === 200, '… für die Spielleitung schon');

  // ---------- Verschachtelte Ziele (P31) ----------
  const land = (await ruf(ada.cookie, 'GET', '')).d.dokumente.find((d) => d.titel === 'Land').daten;
  ok(land.pins[0].ziel === id && !('ziel' in land.pins[1]) && !('ziel' in land.regionen[0]), 'Pin auf die sichtbare Gefechtskarte bleibt, Ziele auf die verborgene fehlen spurlos');

  // ---------- Geräuschquellen (P31) ----------
  const klaenge = (x) => x.spielersicht.klaenge ?? [];
  const ton = async (s, k) => (await ruf(s.cookie, 'GET', `/audio/${encodeURIComponent(k)}`)).status;
  ok(klaenge(a).length === 2 && klaenge(a).every((k) => /^klang-[\w-]{27}$/.test(k.klang) && k.laut > 0 && k.laut <= 1), 'Anna hört Bach und Glocke, nicht das Ferne und nicht die Gruft unter ihr');
  ok(a.geraeusche.length === 1 && a.geraeusche[0].name === 'Glocke' && !a.geraeusche[0].datei, 'sie sieht nur die Glocke, ohne Dateinamen');
  ok(!klaenge(b).length && !b.geraeusche.length, 'Ben auf der Empore hört nichts');
  const [k1] = klaenge(a);
  ok((await ton(ada, k1.klang)) === 200 && (await ruf(ada.cookie, 'GET', `/audio/${k1.klang}`)).text.startsWith('RIFF'), 'Anna bekommt den Klang zur Kennung');
  ok((await ton(bo, k1.klang)) === 404, 'Ben mit derselben Kennung nicht');
  ok((await ton(ada, 'klang-' + 'x'.repeat(27))) === 404 && (await ton(ada, 'klang-../.zugang.json')) !== 200, 'geratene Kennungen: nicht gefunden');
  ok((await Promise.all(roh.geraeusche.map((g) => ton(ada, g.datei)))).every((s) => s === 404), 'über den echten Dateinamen gibt es nichts');
  await dm((d) => d.geraeusche.forEach((g) => (g.an = false)));
  ok((await ton(ada, k1.klang)) === 404 && !klaenge(await sicht(ada)).length && !(await sicht(ada)).geraeusche.length, 'ausgeschaltet: weder Ton noch Symbol, Kennung ungültig');
  await dm((d) => d.geraeusche.forEach((g) => (g.an = true)));
  await ruf(null, 'PUT', '/tisch', { gezeigt: null });
  ok((await ton(ada, k1.klang)) === 404, 'Karte nicht mehr gezeigt: kein Ton');
  await ruf(null, 'PUT', '/tisch', { gezeigt: id });
  ok((await ton(ada, k1.klang)) === 200, '… wieder gezeigt: wieder da');

  // ---------- Ablehnungen verraten nichts ----------
  const zug = (s, figur, dokId = id) => ruf(s.cookie, 'PUT', '/figur', { dok: dokId, figur }, 'a');
  const wand = await zug(ada, { id: 'ada', ...m(20, 5) });
  const treppe = await zug(ada, { id: 'ada', treppe: 'zz-treppe' });
  const unbekannt = await zug(ada, { id: 'ada', treppe: 'gibtsnicht' });
  ok(wand.status === 409 && wand.text === treppe.text && wand.text === unbekannt.text, 'Mauer, fremde Treppe, unbekannte Treppe: dieselbe Meldung');
  const f1 = await zug(ada, { id: 'zz-npc', ...m(3, 6) });
  const f2 = await zug(ada, { id: 'gibtsnicht', ...m(3, 6) });
  ok(f1.status === 404 && f1.text === f2.text, 'verborgene Figur und unbekannte Figur: dieselbe Meldung');
  const tuer = (s, x, zustand) => ruf(s.cookie, 'PUT', '/tuer', { dok: id, id: x, zustand }, 'a');
  const t1 = await tuer(ada, 'zz-tuer-ost', 'offen');
  ok(t1.status === 404 && t1.text === (await tuer(ada, 'zz-geheimtuer', 'offen')).text && t1.text === (await tuer(ada, 'gibtsnicht', 'offen')).text, 'verborgene Türen: „nicht gefunden“ wie unbekannte');
  const w1 = await ruf(ada.cookie, 'PUT', '/flaechen', { dok: id, loeschen: 'zz-flaeche' });
  ok(w1.status === 404 && w1.text === (await ruf(ada.cookie, 'PUT', '/flaechen', { dok: id, loeschen: 'gibtsnicht' })).text, 'verborgene Fläche: „nicht gefunden“ wie unbekannte');
  const v1 = await zug(ada, { id: 'ada', ...m(3, 6) }, geheim.id);
  ok(v1.status === 403 && v1.text === (await zug(ada, { id: 'ada', ...m(3, 6) }, 'gibts/nicht')).text, 'verborgene Karte: Meldung wie bei unbekannter');
  ok((await ruf(ada.cookie, 'PUT', '/dokumente', { dokument: { id, art: 'gefechtskarte', titel: 'Halle', daten: a } })).status === 403, 'Spieler kann die Karte nicht als Ganzes speichern');

  // ---------- Erkunden ----------
  await ruf(ada.cookie, 'PUT', '/figur', { dok: id, figur: { id: 'ada', ...m(4, 5) }, erkundet: [feld(20, 5), feld(25, 10)] });
  ok(!(await lesen()).daten.erkundet.includes(feld(20, 5)), 'vom Browser gemeldete Felder zählen nicht');
  await zug(ada, { id: 'ada', ...m(9, 5) });
  ok((await tuer(ada, 'tuer', 'offen')).status === 200, 'Tür an der eigenen Figur geht auf');
  a = await sicht(ada);
  ok(hat(a.stempel, 'zz-ork'), 'durch die offene Tür ist der Ork zu sehen');
  ok((await zug(ada, { id: 'ada', ...m(15, 5) })).status === 200, 'Anna geht hindurch');
  a = await sicht(ada);
  ok(hat(a.stempel, 'zz-ork') && hat(a.stempel, 'truhe-ost') && hat(a.figuren, 'zz-npc') && hat(a.lichter, 'zz-licht') && a.kampf.aktiv === 'zz-ork', 'im Ostteil ist jetzt alles zu sehen');
  ok(klaenge(a).length === 1 && klaenge(a)[0].klang !== k1.klang && (await ton(ada, k1.klang)) === 404 && hat(a.geraeusche, 'zz-fern'), 'dort klingt das Ferne, der Bach ist verstummt');
  ok(!('bogen' in a.figuren.find((f) => f.id === 'zz-npc')) && a.figuren.find((f) => f.id === 'ada').bogen === bogen.id, 'Bogen nur an der eigenen Figur');
  ok((await ruf(ada.cookie, 'GET', `/bilder/${encodeURIComponent(bild.d.datei)}`)).status === 200, '… und das Bild des Stempels gibt es');
  await zug(ada, { id: 'ada', ...m(9, 5) });
  await tuer(ada, 'tuer', 'zu');
  await zug(ada, { id: 'ada', ...m(4, 5) });
  await warte(200);
  ka.msgs.length = 0;
  ka.roh = kb.roh = '';

  // ---------- Im Grauen ----------
  await dm((d) => {
    d.stempel.push(st('zz-neu', 'gegner', 19, 6, { name: 'zzHinterhalt' }));
    d.kampf.teilnehmer.push({ id: 'zz-neu', art: 'gegner', name: 'zzHinterhalt', tp: 9, tpMax: 9 });
    d.mauern.push({ id: 'neue-wand', art: 'mauer', punkte: [m(18, 3), m(18, 4)] });
  });
  a = await sicht(ada);
  ok(hat(a.stempel, 'truhe-ost') && a.erkundet.includes(feld(20, 5)) && !a.spielersicht.ebenen.eg.hell.includes(feld(20, 5)), 'erkundeter Ostteil bleibt grau mit Truhe');
  ok(!a.stempel.some((s) => s.art === 'gegner' && s.id !== 'goblin') && !hat(a.figuren, 'zz-npc') && !a.lichter.length && !a.flaechen.length && !hat(a.geraeusche, 'zz-fern'), 'neue und alte Gegner im Grauen kommen nicht an');
  ok(!JSON.stringify([a.kampf, a.marken, a.figuren, a.lichter, a.flaechen]).includes('zz'), 'auch nicht über Kampfleiste, Marken, Lichter, Flächen');

  // ---------- Würfe ----------
  const wk = (s, body) => ruf(s?.cookie, 'POST', '/wurfkarten', body);
  const quelle = { art: 'bogen', dok: bogen.id, angriff: 'bogen' };
  const e1 = await wk(ada, { quelle, ziele: ['goblin', 'zz-neu', 'gibtsnicht'], wirker: 'ada' });
  ok(e1.status === 201 && e1.d.karte.ziele.map((z) => z.id).join() === 'goblin' && !leck(e1.text).length, 'Angriff von Anna trifft nur Sichtbares');
  const e2 = await wk(null, { quelle: { art: 'frei', aktion: { art: 'angriff', name: 'zzHinterhalt: Dolch', angriff: { bonus: 4 }, schaden: [{ wuerfel: '1W4' }] } }, dok: id, wirker: 'zz-neu', ziele: ['ada', 'zz-npc'] });
  ok(e2.status === 201 && e2.d.karte.ziele.length === 2, 'Spielleitung würfelt mit verborgenem Gegner auf zwei Ziele');
  await warte(150);
  const ereignis = ka.msgs.filter((x) => x.art === 'wurf').pop();
  ok(ereignis?.wurf.titel === 'Angriff aus dem Verborgenen' && ereignis.wurf.karte.ziele.map((z) => z.id).join() === 'ada', 'Anna: neutraler Name, nur das eigene Ziel');
  const karteId = e2.d.id;
  const z1 = await ruf(ada.cookie, 'POST', `/wurfkarten/${karteId}`, { aktion: 'anwenden', ziel: 'zz-npc' });
  ok(z1.status === 404 && z1.text === (await ruf(ada.cookie, 'POST', `/wurfkarten/${karteId}`, { aktion: 'anwenden', ziel: 'gibtsnicht' })).text, 'verborgenes Ziel anwenden: wie unbekannt');
  const betrug = await ruf(ada.cookie, 'POST', '/wuerfe', { ausdruck: '1w20+5', titel: 'Heimlichkeit', summe: 99, einzeln: '[20]', krit: 'erfolg' });
  ok(betrug.status === 201 && betrug.d.summe >= 6 && betrug.d.summe <= 25, 'freier Wurf: Ergebnis kommt vom Server');
  const ini = await ruf(ada.cookie, 'PUT', '/kampf', { dok: id, id: 'ada', ini: 99, iniWuerfeln: true });
  ok(ini.status === 200 && ini.d.wurf.summe <= 20 && (await lesen()).daten.kampf.teilnehmer[0].ini === ini.d.wurf.summe, 'Initiative würfelt der Server');
  ok((await ruf(ada.cookie, 'PUT', '/kampf', { dok: id, id: 'ada', ini: 77 })).status === 200 && (await lesen()).daten.kampf.teilnehmer[0].ini === ini.d.wurf.summe, 'mitgeschickte Initiative zählt nicht');

  // ---------- Messungen ----------
  const h = (s, z) => [versatzZuHex(s, z).q, versatzZuHex(s, z).r];
  ka.msgs.length = 0;
  const messen = async (body) => {
    await ruf(null, 'PUT', '/messung', { dok: id, ...body }, 'dm');
    await warte(120);
    return ka.msgs.filter((x) => x.art === 'messung').pop();
  };
  ok(!(await messen({ punkte: [h(6, 13), h(6, 14)] })), 'Messung unter dem Dach erreicht Anna nicht');
  ok(!(await messen({ punkte: [h(3, 3), h(5, 3)], figur: 'zz-neu' })), 'Messung einer verborgenen Figur auch nicht');
  ok((await messen({ punkte: [h(3, 3), h(5, 3)] }))?.punkte?.length === 2, 'Messung auf bekannten Feldern schon');
  ok((await messen({ punkte: [h(3, 3), h(6, 13)] }))?.punkte === null, '… sie endet, sobald sie ins Unbekannte führt');

  l = [...(await lecks(ada)), ...(await lecks(bo)), ...(await lecks(gast))];
  // Festes im erkundeten Ostteil darf „zz“ heißen: Wände, eigener Stempel
  const erlaubt = /zz-(wand-ost|eigen|eigenes|drache)$|zzDrache/;
  l = l.filter((x) => !erlaubt.test(x));
  ok(!l.length, 'nach dem Erkunden weiter nichts Verborgenes' + (l.length ? ` – ${[...new Set(l)].join(', ')}` : ''));
  ok(!leck(ka.roh).length && !leck(kb.roh).length, 'Live-Ereignisse ohne Verborgenes' + ` ${[...leck(ka.roh), ...leck(kb.roh)].join(', ')}`);

  // ---------- Dach und Treppe ----------
  await zug(ada, { id: 'ada', ...m(6, 12) });
  a = await sicht(ada);
  ok(a.spielersicht.ebenen.eg.daecherOffen.includes('dach') && hat(a.stempel, 'zz-dach-ork') && hat(a.stempel, 'zz-dach-kiste'), 'Anna unter dem Dach: Dach offen, Inhalt da');
  ok(!hat((await sicht(gast)).figuren, 'zz-npc'), 'Gast sieht dabei nichts Zusätzliches im Grauen');
  await zug(ada, { id: 'ada', ...m(4, 8) });
  a = await sicht(ada);
  ok(!hat(a.stempel, 'zz-dach-ork') && !hat(a.stempel, 'zz-dach-kiste'), 'wieder draußen: Dach zu, Inhalt weg');
  ok((await zug(ada, { id: 'ada', treppe: 'treppe' })).status === 200, 'Anna geht die Treppe hinunter');
  a = await sicht(ada);
  ok(a.stockwerke.some((s) => s.name === 'zzGruft') && hat(a.stempel, 'zz-keller-ork') && !hat(a.stempel, 'goblin') && !a.stockwerke.some((s) => s.name === 'Halle'), 'im Keller: nur der Keller');
  ok(a.figuren[0].x === m(12, 12).x, '… und die Figur steht am anderen Ende der Treppe');

  // ---------- Nichts verloren ----------
  const zuletzt = (await lesen()).daten;
  const ids = (d) => ['stempel', 'figuren', 'mauern', 'lichter', 'geraeusche', 'flaechen', 'treppen', 'daecher', 'ebenen', 'stockwerke', 'eigene'].flatMap((k) => d[k].map((x) => `${k}:${x.id}`));
  const da = new Set(ids(zuletzt));
  const weg = ids(roh).filter((x) => !da.has(x));
  ok(!weg.length && zuletzt.kampf.teilnehmer.length === 6 && zuletzt.zzNotiz && !('spielersicht' in zuletzt), 'nach allen Spieleraktionen ist die Karte der Spielleitung vollständig' + weg.join());
  const gleichzeitig = await Promise.all([
    zug(ada, { id: 'ada', ...m(13, 12) }),
    ruf(bo.cookie, 'PUT', '/figur', { dok: id, figur: { id: 'bo', ...m(8, 5) } }),
    ruf(ada.cookie, 'PUT', '/marken', { dok: id, id: 'ada', zustaende: ['liegend'] }),
    ruf(ada.cookie, 'PUT', '/kampf', { dok: id, id: 'ada', tp: 5 }),
  ]);
  const g = (await lesen()).daten;
  ok(
    gleichzeitig.every((r) => r.status === 200) && g.figuren[0].x === m(13, 12).x && g.figuren[1].x === m(8, 5).x && g.marken.ada && g.kampf.teilnehmer[0].tp === 5,
    'vier gleichzeitige Aktionen: keine geht verloren',
  );

  // ---------- Ohne Nebel ----------
  await dm((d) => {
    d.sicht = false;
    d.figuren[0] = { ...d.figuren[0], ...m(4, 5), stock: 'eg', t: Date.now() + 1000 };
  });
  a = await sicht(ada);
  ok(hat(a.stempel, 'zz-ork') && !hat(a.stempel, 'zz-dach-ork') && !hat(a.stempel, 'zz-dach-kiste') && !hat(a.stempel, 'zz-keller-ork'), 'ohne Nebel: alles auf der Ebene, aber nichts unter dem Dach und im Keller');
  for (const k of [kd, ka, kb]) k.zu();

  // ---------- Gemeinsames Modul ----------
  const einmal = gefechtFuerSpieler(roh);
  ok(gefechtFuerSpieler(einmal) === einmal && !leck(JSON.stringify(einmal)).length, 'Vorschau/Wiki/Export: derselbe Filter, zweimal filtern ändert nichts');

  // ---------- Tempo: 60 × 60 Felder, 500 Mauerstücke, 5 Spieler ----------
  const mauern = [];
  for (let s = 6; s < 60; s += 5) for (let y = 0; y < 60 && mauern.length < 500; y++) if (y % 9 !== 4) mauern.push({ id: 'm' + mauern.length, art: 'mauer', punkte: [{ x: s * FELD_PX, y: y * 45 }, { x: s * FELD_PX, y: (y + 1) * 45 }] });
  const gross = {
    breite: 60,
    hoehe: 60,
    sicht: true,
    grundlicht: 'hell',
    mauern,
    figuren: Array.from({ length: 5 }, (_, i) => ({ id: 'f' + i, name: 'F' + i, spieler: 'p' + i, groesse: 1, farbe: '#fff', ...m(4 + i * 12, 10 + i * 9) })),
    lichter: Array.from({ length: 20 }, (_, i) => ({ id: 'l' + i, art: 'fackel', ...m((i * 7) % 60, (i * 11) % 60), hell: 20, daemmrig: 40, an: true })),
    stempel: Array.from({ length: 300 }, (_, i) => st('s' + i, i % 5 ? 'kiste' : 'gegner', (i * 7) % 60, (i * 13) % 60)),
  };
  const messung = (grundlicht) => {
    const t = [];
    for (let i = 0; i < 7; i++) {
      const start = performance.now();
      const s = kartenStand({ ...gross, grundlicht });
      for (let p = 0; p < 5; p++) karteFuerSpieler(s, { spielerId: 'p' + p });
      t.push(performance.now() - start);
    }
    return t.sort((x, y) => x - y)[3];
  };
  const hell = messung('hell');
  const dunkel = messung('dunkel');
  console.log(`     60 × 60 Felder, ${mauern.length} Mauerstücke, 300 Stempel, 5 Spieler zusammen: hell ${hell.toFixed(0)} ms, dunkel mit 20 Lichtern ${dunkel.toFixed(0)} ms (Median aus 7)`);
  ok(mauern.length === 500 && hell < 1500 && dunkel < 1500, 'große Karte bleibt unter 1,5 s für alle fünf Spieler');
} catch (e) {
  console.error(e);
  fehler++;
} finally {
  server.kill();
  await warte(100);
  await fs.rm(daten, { recursive: true, force: true }).catch(() => {});
}
console.log(fehler ? `\n${fehler} Prüffall/Prüffälle fehlgeschlagen` : '\nAlle Prüffälle bestanden');
process.exit(fehler ? 1 : 0);
