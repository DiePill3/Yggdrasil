// Prüffälle für „Schreiben und Finden“ (P30): Suche, Auslöser der Menüs „/“ und „@“, Text ersetzen, Tabelle, Massenänderung.
// Aufruf: `npm run pruefen:schreiben` (Node ≥ 23 lädt .ts-Dateien ohne Build-Schritt).
// Arbeitet in einem eigenen Ordner unter dem Temp-Verzeichnis, nie mit welten/.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'ygg-schreiben-'));
process.env.YGGDRASIL_DATA = tmp; // vor dem Laden des Speichers setzen
const store = await import('../server/store.mjs');
const { massenaenderung, PAKET_MAX } = await import('../server/massenaenderung.mjs');
const { versionenListe } = await import('../server/versionen.mjs');
const { sichtbareKarten, namensIndex } = await import('../src/sichtbarkeit.mjs');
const { aenderungAnwenden, aenderungPruefen, feldStand } = await import('../src/massenaenderung.mjs');
const S = await import('../src/suche.ts');
const T = await import('../src/schreiben.ts');
const K = await import('../src/tabelle.ts');

let anzahl = 0;
async function fall(name, f) {
  try {
    await f();
    anzahl++;
  } catch (e) {
    console.error(`✗ ${name}\n  ${e.stack || e.message}`);
    process.exitCode = 1;
  }
}

const karte = (id, meta, text = '') => ({ id, ordner: '', meta: { titel: id, typ: 'notiz', ...meta }, text });
const ids = (liste) => liste.map((x) => (x.card ?? x).id);
const teile = (l) => l.map((t) => (t.treffer ? `<${t.text}>` : t.text)).join('');

// ---------- Suche ----------

const cards = [
  karte('muehle', { titel: 'Alte Mühle', typ: 'ort', aliase: ['Räderhaus'], tags: ['Fluss'] }, 'Der Müller heißt René.\n\n## Keller\nHier liegt **ein Schatz** aus [[Çelik|dem Osten]].'),
  karte('strasse', { titel: 'Große Straße', typ: 'ort' }, 'Führt an der alten Mühle vorbei.'),
  karte('graf', { titel: 'Graf Ödön', typ: 'charakter', eigenschaften: [{ name: 'Stimmung', art: 'text', wert: 'Übellaunig' }] }, 'Einleitung'),
];

await fall('Suche: Akzente, Umlaute, ß und Groß/klein sind egal', () => {
  for (const q of ['mühle', 'MÜHLE', 'muhle', 'muehle', 'Mu\u0308hle']) assert.deepEqual(ids(S.kartenSuchen(cards, q)), ['muehle', 'strasse'], q);
  for (const q of ['strasse', 'Straße', 'große str', 'grosse strasse']) assert.equal(ids(S.kartenSuchen(cards, q))[0], 'strasse', q);
  assert.deepEqual(ids(S.kartenSuchen(cards, 'rene')), ['muehle']);
  assert.deepEqual(ids(S.kartenSuchen(cards, 'odon')), ['graf']);
  assert.deepEqual(ids(S.kartenSuchen(cards, 'gibtsnicht')), []);
  assert.deepEqual(S.kartenSuchen(cards, '   '), []);
});
await fall('Suche: Titel vor Alias vor Text; Fund im Text mit Ort und Hervorhebung', () => {
  const [a, b] = S.kartenSuchen(cards, 'muhle');
  assert.equal(teile(a.titel), 'Alte <Mühle>');
  assert.equal(a.fund, undefined);
  assert.equal(teile(b.fund.teile), 'Führt an der alten <Mühle> vorbei.');
  assert.equal(S.kartenSuchen(cards, 'raderh')[0].alias, 'Räderhaus');
  const [k] = S.kartenSuchen(cards, 'schatz');
  assert.equal(k.fund.ort, 'Keller');
  assert.equal(teile(k.fund.teile), 'Hier liegt ein <Schatz> aus dem Osten.');
  assert.equal(S.kartenSuchen(cards, 'übellaunig')[0].fund.ort, 'Stimmung');
});
await fall('Suche: alle Wörter müssen vorkommen, auch über Titel und Text verteilt', () => {
  assert.deepEqual(ids(S.kartenSuchen(cards, 'mühle schatz')), ['muehle']);
  assert.deepEqual(ids(S.kartenSuchen(cards, 'graf schatz')), []);
});
await fall('Suche: langer Text wird um die Fundstelle gekürzt', () => {
  const lang = karte('lang', {}, 'Wort '.repeat(400) + 'Nadel ' + 'Wort '.repeat(400));
  const t = teile(S.kartenSuchen([lang], 'nadel')[0].fund.teile);
  assert.match(t, /^… .*<Nadel>.* …$/);
  assert.ok(t.length < 200, String(t.length));
});
await fall('Falten: am Stück dasselbe wie Zeichen für Zeichen', () => {
  const s = 'ÄÖÜäöüßẞÅéĳŁøÆﬁ İıΣς “„’–😀e\u0301';
  assert.equal([...s].map(S.falte).join(''), S.falte(s));
});
await fall('Suche: Sonderzeichen in der Eingabe sind keine Muster', () => {
  for (const q of ['(', '[', '.*', '\\', '$1', '+']) S.kartenSuchen(cards, q);
  assert.deepEqual(ids(S.kartenSuchen(cards, '.*')), []);
});
await fall('Suche: große Welt bleibt schnell', () => {
  const viele = Array.from({ length: 2000 }, (_, i) => karte('k' + i, {}, `Text ${i} ` + 'über die Hügel und weiter '.repeat(40)));
  S.kartenSuchen(viele, 'aufwärmen');
  const t = performance.now();
  assert.equal(S.kartenSuchen(viele, 'hugel weiter').length, 30);
  assert.ok(performance.now() - t < 500, `${Math.round(performance.now() - t)} ms`);
});
await fall('Suche: Klartext bricht an böswilligem Text nicht ein', () => {
  const t = performance.now();
  for (const s of ['[', '[[', '![', '*', '<a', '|-', ':::spoiler\n', '`', '<!--']) S.klartext(s.repeat(20000));
  assert.ok(performance.now() - t < 3000, `${Math.round(performance.now() - t)} ms`);
});

// ---------- Was Spieler finden ----------

const geheim = [
  karte('offen', { titel: 'Marktplatz', gm: ['Hinter den Kulissen'], beziehungen: [{ art: 'gehört', zu: 'Xaver Dunkel' }], verknuepfungen: ['Xaver Dunkel'], eigenschaften: [{ name: 'Besitzer', art: 'verweis', wert: ['Xaver Dunkel'] }] },
    'Hier ist viel los. [[Xaver Dunkel|Ein Fremder]] schaut zu.\n\n:::spoiler Gerücht\nDas Bier ist verwässert.\n:::\n\n## Hinter den Kulissen\nDer Brunnen ist vergiftet.\n\n## Plan [GM]\nUeberfall um Mitternacht.'),
  karte('dunkel', { titel: 'Xaver Dunkel', verborgen: true, aliase: ['Nachtfalke'] }, 'Meuchelmörder'),
];
await fall('Spieler finden nichts aus verborgenen Karten, GM-Abschnitten, Spoilern und Verweiszielen', () => {
  const sicht = sichtbareKarten(geheim);
  const such = (q) => S.kartenSuchen(sicht, q, { spieler: true });
  assert.deepEqual(ids(such('viel los')), ['offen']);
  assert.deepEqual(ids(such('Gerücht')), ['offen']); // Titel des Spoilers steht lesbar da
  for (const q of ['Xaver', 'Dunkel', 'Nachtfalke', 'Meuchelmörder', 'vergiftet', 'Kulissen', 'Mitternacht', 'Plan', 'verwässert', 'Bier']) {
    assert.deepEqual(ids(such(q)), [], q);
    assert.equal(S.kartePasst(sicht[0], q, { spieler: true }), false, q);
  }
  assert.ok(!JSON.stringify(such('markt')).match(/Xaver.*fund/));
});
await fall('Spielleitung findet Geheimes, GM-Fund ist gekennzeichnet', () => {
  const [t] = S.kartenSuchen(geheim, 'vergiftet');
  assert.equal(t.card.id, 'offen');
  assert.equal(t.fund.gm, true);
  assert.equal(S.kartenSuchen(geheim, 'verwässert')[0].fund.gm, false);
});
await fall('Befehle: Namensanfang zuerst, Zusatzwörter zählen', () => {
  const b = [{ label: 'Neue Karte: Ort' }, { label: 'Tabelle: Ort' }, { label: 'Papierkorb', worte: 'gelöscht' }];
  assert.deepEqual(S.namenSuchen(b, 'tab').map((x) => x.label), ['Tabelle: Ort']);
  assert.deepEqual(S.namenSuchen(b, 'geloescht').map((x) => x.label), ['Papierkorb']);
  assert.equal(S.namenSuchen(b, '').length, 3);
});

// ---------- Auslöser ----------

const aus = (s) => {
  const pos = s.indexOf('¦');
  const a = T.ausloeserFinden(s.replace('¦', ''), pos);
  return a && `${a.art}:${a.suche}`;
};
await fall('„/“ öffnet am Zeilenanfang und nach Leerzeichen', () => {
  assert.equal(aus('/¦'), 'block:');
  assert.equal(aus('/not¦'), 'block:not');
  assert.equal(aus('Text\n/über¦'), 'block:über');
  assert.equal(aus('Text /¦ weiter'), 'block:');
});
await fall('„/“ stört beim normalen Tippen nicht', () => {
  for (const s of ['und/¦', 'und/oder¦', 'https:/¦', 'https://¦', 'https://a.de/b¦', '1/2¦', '/1¦', '/pfad/¦', '/pfad/datei¦', 'km/h¦', '//¦', '/ ¦', 'a / b¦', '(/¦', '`/not¦', '```\n/not¦\n```'])
    assert.equal(aus(s), null, s);
});
await fall('„@“ öffnet auch mit Leerzeichen im Namen, aber nicht in E-Mail-Adressen', () => {
  assert.equal(aus('@¦'), 'karte:');
  assert.equal(aus('Hallo @Ilse von¦'), 'karte:Ilse von');
  assert.equal(aus('(@Il¦'), 'karte:Il');
  assert.equal(aus('„@Il¦'), 'karte:Il');
  for (const s of ['name@¦', 'name@beispiel.de¦', 'a.b@c¦', '@ ¦', '`@Il¦', 'Zeile @\nIl¦', '@@¦']) assert.equal(aus(s), null, s);
});
await fall('Vorschläge: Titel und Alias, Akzente egal, jeder Link führt zur richtigen Karte', () => {
  const c = [...cards, karte('doppelt', { titel: 'Alte Mühle', aliase: ['Zweite Mühle'] }), karte('klammer', { titel: 'Bau [alt]' })];
  const r = namensIndex(c);
  const v = T.kartenVorschlagen(c, r, 'muh');
  for (const x of v) assert.equal(r(/^\[\[([^\]|]+)/.exec(x.link)[1]).id, x.card.id, x.link);
  assert.ok(ids(v).includes('muehle'));
  assert.equal(T.kartenVorschlagen(cards, namensIndex(cards), 'rader')[0].link, '[[Alte Mühle|Räderhaus]]');
  assert.deepEqual(ids(T.kartenVorschlagen(c, r, 'bau')), []);
  assert.deepEqual(T.kartenVorschlagen(c, r, 'graf kommt'), []);
});

// ---------- Ersetzen ----------

const setze = (t, e) => {
  const neu = T.einsetzen(t, e);
  return neu.slice(0, e.marke) + '¦' + neu.slice(e.marke);
};
await fall('Block: eigener Absatz, „/wort“ verschwindet, übriger Text bleibt Zeichen für Zeichen', () => {
  assert.equal(setze('eins\nzwei', T.blockErsatz('eins\nzwei', 'BLOCK', 2)), 'eins\n\nBLOCK¦\n\nzwei');
  assert.equal(setze('', T.blockErsatz('', 'BLOCK')), 'BLOCK¦');
  const t = 'eins /notiz\nzwei';
  assert.equal(setze(t, T.blockStattAusloeser(t, { art: 'block', von: 5, suche: 'notiz' }, 'BLOCK')), 'eins\n\nBLOCK¦\n\nzwei');
});
await fall('Block: neuer Kasten kommt hinter den, in dem die Schreibmarke steht', () => {
  const t = ':::notiz\n…\n:::\n\nEnde';
  assert.equal(setze(t, T.blockErsatz(t, ':::tipp\n…\n:::', 10)), ':::notiz\n…\n:::\n\n:::tipp\n…\n:::¦\n\nEnde');
});
await fall('Kleinster Ersatz ergibt immer den neuen Text', () => {
  for (const [a, b] of [['aaa', 'aa'], ['aa', 'aaa'], ['', 'x'], ['x', ''], ['abc', 'abc'], ['abab', 'ab']]) assert.equal(T.einsetzen(a, T.kleinsterErsatz(a, b, 0)), b);
});
await fall('Markierung: Leerraum am Rand bleibt, Text wird genau einmal ersetzt', () => {
  const t = 'Vor  der alte Turm  nach';
  const m = T.markierungVon(t, 4, 20);
  assert.equal(m.text, 'der alte Turm');
  assert.equal(setze(t, T.markierungErsetzen(t, m, '[[Turm]]')), 'Vor  [[Turm]]¦  nach');
  assert.equal(T.markierungVon('a   b', 1, 4), null);
  assert.equal(T.markierungErsetzen('ganz anderer Text', m, 'x'), null);
  assert.equal(T.einsetzen('neu ' + t, T.markierungErsetzen('neu ' + t, m, 'X')), 'neu Vor  X  nach');
  assert.equal(T.markierungErsetzen('der alte Turm, der alte Turm', { ...m, von: 99, bis: 112 }, 'x'), null); // mehrdeutig
});
await fall('Markierung: zerschneidet keinen Link, Kasten, Block oder Code', () => {
  const pr = (s) => {
    const von = s.indexOf('¦');
    const bis = s.lastIndexOf('¦') - 1;
    const t = s.replaceAll('¦', '');
    return T.markierungGrund(t, T.markierungVon(t, von, bis));
  };
  for (const s of ['¦a [[Il¦se]]', '{{dok¦:x}} b¦', '¦a\n:::notiz\nb¦\n:::', 'x\n:::notiz\nb¦\n:::\nc¦', '```\n¦a¦\n```', '`a ¦b¦`']) assert.ok(pr(s), s);
  for (const s of ['¦a [[Ilse]] b¦', ':::notiz\n¦b¦\n:::', '¦:::notiz\nb\n:::¦', 'a ¦b¦ c']) assert.equal(pr(s), null, s);
});
await fall('Markierung: Geheimes wird erkannt', () => {
  const t = ':::spoiler x\ngeheim\n:::\noffen';
  assert.equal(T.inSpoiler(t, T.markierungVon(t, 13, 19)), true);
  assert.equal(T.inSpoiler(t, T.markierungVon(t, 24, 29)), false);
  assert.deepEqual(T.gmMitnehmen('a\n\n## Plan\nb\n\n## Offen\nc', ['Plan', 'Anderes']), ['Plan']);
});
await fall('Titelvorschlag, gleiche Namen und Linktext', () => {
  assert.equal(T.titelVorschlag('### Der **alte** Turm. Er steht schief.'), 'Der alte Turm');
  assert.equal(T.titelVorschlag('- [[Ilse|Die Baronin]] kommt'), 'Die Baronin kommt');
  assert.ok(T.titelVorschlag('wort '.repeat(80)).length <= 80);
  assert.equal(T.gleicherName(cards, ' alte muhle ').id, 'muehle');
  assert.equal(T.gleicherName(cards, 'räderhaus').id, 'muehle');
  assert.equal(T.gleicherName(cards, 'Neu'), undefined);
  assert.equal(T.linkText('Turm', 'alten Turm'), '[[Turm|alten Turm]]');
  assert.equal(T.linkText('Turm', 'a]b'), '[[Turm]]');
});

// ---------- Tabelle ----------

const eig = (name, wert, art = 'text') => ({ name, wert, art });
const tab = [
  karte('a', { titel: 'A', eigenschaften: [eig('Alter', '9', 'zahl'), eig('Status', 'lebt')], tags: ['Held'] }),
  karte('b', { titel: 'B', eigenschaften: [eig('alter', '100', 'zahl')], verborgen: true }),
  karte('c', { titel: 'C', eigenschaften: [eig('Alter', '20', 'zahl'), eig('Status', 'tot')], tags: ['Held', 'Magier'] }),
  karte('d', { titel: 'D' }),
];
await fall('Tabelle: Spalten, Sortieren nach Zahl, Leere am Ende, Filter', () => {
  assert.deepEqual(K.eigenschaftNamen(tab), ['Alter', 'Status']);
  assert.deepEqual(ids(K.sortieren(tab, 'e:alter', false)), ['a', 'c', 'b', 'd']);
  assert.deepEqual(ids(K.sortieren(tab, 'e:alter', true)), ['b', 'c', 'a', 'd']);
  assert.deepEqual(ids(K.filtern(tab, '', { tags: { wert: 'Magier', genau: true } })), ['c']);
  assert.deepEqual(ids(K.filtern(tab, '', { 'e:status': { wert: K.LEER, genau: true } })), ['b', 'd']);
  assert.deepEqual(ids(K.filtern(tab, '', { sicht: { wert: 'verborgen', genau: true } })), ['b']);
  assert.deepEqual(ids(K.filtern(tab, 'held', { 'e:status': { wert: 'LEB', genau: false } })), ['a']);
});

// ---------- Massenänderung: Rechnen ----------

await fall('Änderung anwenden: nur die eine Stelle, gleicher Wert ist keine Änderung', () => {
  const a = aenderungPruefen({ art: 'eigenschaft', name: 'Status', wert: ' tot ', eig: 'text' });
  const neu = aenderungAnwenden(tab[0].meta, a);
  assert.deepEqual(neu.eigenschaften, [eig('Alter', '9', 'zahl'), eig('Status', 'tot')]);
  assert.equal(tab[0].meta.eigenschaften[1].wert, 'lebt'); // Vorlage unberührt
  assert.equal(aenderungAnwenden(tab[2].meta, a), null);
  assert.deepEqual(aenderungAnwenden(tab[3].meta, a).eigenschaften, [{ name: 'Status', art: 'text', wert: 'tot' }]);
  assert.deepEqual(aenderungAnwenden(tab[0].meta, { art: 'tag-dazu', tag: 'held' }), null);
  assert.deepEqual(aenderungAnwenden(tab[2].meta, { art: 'tag-weg', tag: 'HELD' }).tags, ['Magier']);
  assert.equal(aenderungAnwenden(tab[1].meta, { art: 'verborgen', wert: true }), null);
  assert.equal(aenderungAnwenden(tab[1].meta, { art: 'verborgen', wert: false }).verborgen, undefined);
  assert.equal(aenderungAnwenden(tab[3].meta, { art: 'eigenschaft-leeren', name: 'Status' }), null);
});
await fall('Änderung prüfen: Unsinn wird abgelehnt', () => {
  for (const a of [null, {}, { art: 'titel', wert: 'x' }, { art: 'eigenschaft', name: '', wert: 'x' }, { art: 'eigenschaft', name: 'x', wert: '' }, { art: 'eigenschaft', name: 'x', wert: 'abc', eig: 'zahl' }, { art: 'eigenschaft', name: 'x', wert: 'y'.repeat(3000) }, { art: 'tag-dazu', tag: 'a,b' }, { art: 'verborgen', wert: 'ja' }])
    assert.throws(() => aenderungPruefen(a), JSON.stringify(a));
});

// ---------- Massenänderung: Server ----------

const W = 'Pruefwelt';
await store.createWorld(W);
const lege = (titel, meta = {}, text = 'Text') => store.saveCard(W, { ordner: 'leute', meta: { titel, typ: 'charakter', ...meta }, text });
const lies = async (id) => (await store.loadWorld(W)).cards.find((c) => c.id === id);
const umzug = [];
const masse = (aenderung, karten) => massenaenderung(W, { aenderung, karten }, async (alt, neu) => void umzug.push([alt, neu]));
const auftrag = (c, a) => ({ id: c.id, stand: feldStand(c.meta, a) });

await fall('Server: ändert, meldet Gleiches, Konflikt und Fehler je Karte, der Rest läuft weiter', async () => {
  const [eins, zwei, drei] = [await lege('Eins', { tags: ['x'] }), await lege('Zwei'), await lege('Drei', { untertyp: 'Held' })];
  const a = { art: 'untertyp', wert: 'Held' };
  const karten = [auftrag(eins, a), auftrag(zwei, a), auftrag(drei, a), { id: 'leute/fehlt', stand: '' }, { id: '../../etc', stand: '' }];
  // Jemand anderes ändert bei „Zwei“ dieselbe Stelle, bei „Eins“ den Text
  await store.saveCard(W, { ...zwei, meta: { ...zwei.meta, untertyp: 'Magier' } });
  await store.saveCard(W, { ...eins, text: 'Neuer Text von jemand anderem' });
  const r = await masse(a, karten);
  assert.deepEqual(r.map((x) => x.status), ['geaendert', 'konflikt', 'gleich', 'fehler', 'fehler']);
  const neu = await lies(eins.id);
  assert.equal(neu.meta.untertyp, 'Held');
  assert.match(neu.text, /Neuer Text von jemand anderem/); // fremde Änderung bleibt
  assert.deepEqual(neu.meta.tags, ['x']);
  assert.equal((await lies(zwei.id)).meta.untertyp, 'Magier');
  assert.ok(r.every((x) => !/[A-Z]:\\|ENOENT/.test(x.grund ?? '')), 'keine Interna in Meldungen');
});
await fall('Server: jede Änderung steht im Verlauf, auch zwei kurz nacheinander', async () => {
  const c = await lege('Verlauf');
  const vorher = (await versionenListe(W, 'karte', c.id)).length;
  await masse({ art: 'tag-dazu', tag: 'neu' }, [auftrag(c, { art: 'tag-dazu', tag: 'neu' })]);
  await masse({ art: 'verborgen', wert: true }, [auftrag(c, { art: 'verborgen', wert: true })]);
  assert.equal((await versionenListe(W, 'karte', c.id)).length, vorher + 2);
});
await fall('Server: Karten gleichen Titels behalten ihre Kennung', async () => {
  const [a, b] = [await lege('Zwilling'), await lege('Zwilling')];
  assert.equal(b.id, 'leute/zwilling-2');
  umzug.length = 0;
  const x = { art: 'tag-dazu', tag: 't' };
  const r = await masse(x, [auftrag(b, x), auftrag(a, x), auftrag(b, x)]);
  assert.deepEqual(r.map((e) => e.neu), [b.id, a.id]); // doppelt genannte Karte nur einmal
  assert.equal(umzug.length, 0);
});
await fall('Server: gleichzeitige Änderungen an derselben Karte gehen nicht verloren', async () => {
  const c = await lege('Gedränge');
  await Promise.all(['a', 'b', 'c', 'd', 'e'].map((tag) => masse({ art: 'tag-dazu', tag }, [auftrag(c, { art: 'tag-dazu', tag })])));
  assert.deepEqual([...(await lies(c.id)).meta.tags].sort(), ['a', 'b', 'c', 'd', 'e']);
});
await fall('Server: beschädigte Kopfdaten werden nicht überschrieben', async () => {
  const c = await lege('Kaputt');
  const datei = path.join(tmp, W, `${c.id}.md`);
  await fs.writeFile(datei, '---\ntitel: "offen\n  x: [\n---\nText');
  const [r] = await masse({ art: 'tag-dazu', tag: 't' }, [{ id: c.id, stand: 'false' }]);
  assert.equal(r.status, 'fehler');
  assert.match(await fs.readFile(datei, 'utf8'), /"offen/);
});
await fall('Server: leere und zu große Pakete werden abgelehnt', async () => {
  const a = { art: 'verborgen', wert: true };
  await assert.rejects(masse(a, []), { status: 400 });
  await assert.rejects(masse(a, Array.from({ length: PAKET_MAX + 1 }, (_, i) => ({ id: 'x' + i }))), { status: 400 });
  await assert.rejects(masse({ art: 'loeschen' }, [{ id: 'x' }]), { status: 400 });
});

await fs.rm(tmp, { recursive: true, force: true });
if (process.exitCode) console.error('Schreiben und Finden: Es gibt Fehler.');
else console.log(`Schreiben und Finden: ${anzahl} Prüffälle bestanden.`);
