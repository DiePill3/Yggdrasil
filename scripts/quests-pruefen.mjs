// Prüffälle für das Questboard (P17): Sichtbarkeit von Quests, Zielen und Spuren (src/sichtbarkeit.mjs),
// Statuswechsel und Änderungen (src/quests.mjs) sowie die Rechte der Route …/quests (server/quests.mjs)
// in einem frischen Datenordner. Aufruf: `npm run pruefen:quests`.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { sichtbareKarten, questFuerSpieler } from '../src/sichtbarkeit.mjs';
import {
  QUEST_STATUS,
  filterWerte,
  fortschritt,
  istQuest,
  notizSetzen,
  notizenStand,
  notizenUmziehen,
  questAendern,
  questboardDaten,
  questPrioritaet,
  questStatus,
  questSpuren,
  questVerweise,
  questZiele,
  questsFuerBrett,
  statusSetzen,
} from '../src/quests.mjs';

let anzahl = 0;
const faelle = [];
const fall = (name, f) => faelle.push([name, f]);

const eig = (name, art, wert, extra = {}) => ({ name, art, wert, ...extra });
const quest = (titel, extra = {}, eigenschaften = []) => ({
  id: 'quests/' + titel.toLowerCase().replace(/\s+/g, '-'),
  ordner: 'quests',
  meta: { titel, typ: 'ereignis', untertyp: 'Quest', eigenschaften, ...extra },
  text: '## Auftrag\n\nFinde das Ding.\n\n## Die Wahrheit\n\nDer Wirt war es.',
});
const ZIELE = [
  { id: 'z1', text: 'Den Wirt befragen', erledigt: true, frei: true },
  { id: 'z2', text: 'Den Keller durchsuchen', frei: false },
  { id: 'z3', text: 'Geheim: Wirt entlarven' },
];
const SPUREN = [
  { id: 's1', text: 'Fußspuren im Schnee', karten: ['Mühle', 'Geheimversteck'], frei: true },
  { id: 's2', text: 'Brief des Kultes', karten: ['Kult'], frei: false },
];

// ---------- Sichtbarkeit ----------

fall('Erkennen: Untertyp Quest, alte Vorlage mit „Stand“, keine anderen Ereignisse', () => {
  assert.equal(istQuest(quest('A').meta), true);
  assert.equal(istQuest({ titel: 'B', typ: 'ereignis', eigenschaften: [eig('Stand', 'auswahl', 'Offen', { optionen: ['Offen', 'Angenommen', 'Erledigt', 'Gescheitert'] })] }), true);
  assert.equal(istQuest({ titel: 'C', typ: 'ereignis', untertyp: 'Schlacht' }), false);
  assert.equal(istQuest({ titel: 'D', typ: 'ereignis', untertyp: 'Sitzung', eigenschaften: [eig('Status', 'auswahl', 'Geplant', { optionen: ['Geplant', 'Gespielt'] })] }), false);
  assert.equal(istQuest({ titel: 'E', typ: 'ort', untertyp: 'Quest' }), false);
});

fall('Spieler sehen nur freigegebene Quests, Ziele und Spuren; GM-Abschnitte fehlen', () => {
  const cards = [
    quest('Offene Quest', { ziele: ZIELE, spuren: SPUREN, gm: ['Die Wahrheit'] }),
    quest('Geheime Quest', { verborgen: true, ziele: [{ id: 'x', text: 'nichts', frei: true }] }),
    { id: 'muehle', ordner: '', meta: { titel: 'Mühle', typ: 'ort' }, text: '' },
    { id: 'versteck', ordner: '', meta: { titel: 'Geheimversteck', typ: 'ort', verborgen: true }, text: '' },
  ];
  const sicht = sichtbareKarten(cards);
  assert.equal(sicht.some((c) => c.meta.titel === 'Geheime Quest'), false, 'verborgene Quest');
  const q = sicht.find((c) => c.meta.titel === 'Offene Quest');
  assert.deepEqual(q.meta.ziele.map((z) => z.id), ['z1']);
  assert.deepEqual(q.meta.spuren.map((s) => s.id), ['s1']);
  assert.deepEqual(q.meta.spuren[0].karten, ['Mühle'], 'Verweis auf verborgene Karte entfernt');
  assert.ok(!q.text.includes('Der Wirt war es'), 'GM-Abschnitt');
  assert.ok(q.text.includes('Finde das Ding'));
  // Fortschritt für Spieler zählt nur, was ankommt
  assert.deepEqual(fortschritt(q.meta), { erledigt: 1, alle: 1 });
  // mehrfach filtern ändert nichts (Wiki filtert ein zweites Mal)
  assert.deepEqual(sichtbareKarten(sicht).find((c) => c.id === q.id).meta, q.meta);
});

fall('questFuerSpieler: kaputte Listen werden leer, Karten ohne Quest-Daten bleiben gleich', () => {
  const m = { titel: 'x', typ: 'notiz' };
  assert.equal(questFuerSpieler(m), m);
  assert.deepEqual(questFuerSpieler({ titel: 'q', ziele: 'kaputt', spuren: [null, { id: 'a', frei: true }] }).ziele, []);
  assert.deepEqual(questFuerSpieler({ titel: 'q', spuren: [null, { id: 'a', frei: true }] }).spuren, [{ id: 'a', frei: true }]);
});

// ---------- Status und Änderungen ----------

fall('Status: alte „Stand“-Werte, Wechsel trägt die Sitzung ein (nur wenn leer)', () => {
  const alt = { titel: 'Alt', typ: 'ereignis', eigenschaften: [eig('Stand', 'auswahl', 'Offen', { optionen: ['Offen', 'Angenommen', 'Erledigt', 'Gescheitert'] })] };
  assert.equal(questStatus(alt), 'Gerücht');
  const a = statusSetzen(alt, 'Angenommen', 'Sitzung 3');
  assert.equal(questStatus(a), 'Angenommen');
  assert.equal(a.eigenschaften.some((e) => e.name === 'Stand'), false, '„Stand“ wird zu „Status“');
  assert.deepEqual(a.eigenschaften.find((e) => e.name === 'Status').optionen, QUEST_STATUS);
  assert.deepEqual(questVerweise(a, 'Angenommen in'), ['Sitzung 3']);
  const b = statusSetzen(statusSetzen(a, 'Angenommen', 'Sitzung 4'), 'Erledigt', 'Sitzung 5');
  assert.deepEqual(questVerweise(b, 'Angenommen in'), ['Sitzung 3'], 'schon eingetragen bleibt');
  assert.deepEqual(questVerweise(b, 'Erledigt in'), ['Sitzung 5']);
  const g = statusSetzen(b, 'Gerücht');
  assert.equal(questStatus(g), 'Gerücht');
  assert.throws(() => statusSetzen(g, 'Vergessen'), /Unbekannter Status/);
});

fall('Ziele: anlegen (verborgen), abhaken, freigeben, umstellen, löschen; Spuren mit Karten', () => {
  let m = quest('Z').meta;
  m = questAendern(m, { art: 'ziel', text: '  Erstes   Ziel ' });
  m = questAendern(m, { art: 'ziel', text: 'Zweites Ziel', frei: true });
  const [z1, z2] = questZiele(m);
  assert.equal(z1.text, 'Erstes Ziel');
  assert.equal(z1.frei, false, 'neue Ziele sind verborgen');
  assert.notEqual(z1.id, z2.id);
  m = questAendern(m, { art: 'ziel', id: z1.id, erledigt: true, frei: true });
  assert.deepEqual(fortschritt(m), { erledigt: 1, alle: 2 });
  m = questAendern(m, { art: 'ziel', id: z2.id, nach: 0 });
  assert.deepEqual(questZiele(m).map((z) => z.id), [z2.id, z1.id]);
  m = questAendern(m, { art: 'ziel', id: z2.id, loeschen: true });
  assert.deepEqual(questZiele(m).map((z) => z.id), [z1.id]);
  assert.throws(() => questAendern(m, { art: 'ziel', text: '   ' }), /ohne Text/);
  assert.throws(() => questAendern(m, { art: 'ziel', id: 'gibtsnicht', erledigt: true }), /gibt es nicht/);
  m = questAendern(m, { art: 'spur', text: 'Ruß am Kamin', karten: 'Mühle, Kult' });
  assert.deepEqual(questSpuren(m)[0].karten, ['Mühle', 'Kult']);
  m = questAendern(m, { art: 'alleFrei', frei: true });
  assert.ok([...questZiele(m), ...questSpuren(m)].every((x) => x.frei));
  m = questAendern(m, { art: 'freigeben', frei: false });
  assert.equal(m.verborgen, true);
  m = questAendern(m, { art: 'freigeben', frei: true });
  assert.equal('verborgen' in m, false);
  m = questAendern(m, { art: 'prioritaet', wert: 'hoch' });
  assert.equal(questPrioritaet(m), 'Hoch');
  assert.throws(() => questAendern(m, { art: 'loeschen' }), /Unbekannte Änderung/);
});

fall('Brett: Spalten, Filter (Ort, Auftraggeber, Sitzung, Suche), Sortierung mit Stern und Priorität', () => {
  const a = quest('Alpha', {}, [eig('Status', 'auswahl', 'Angenommen'), eig('Ort', 'verweis', ['Mühle']), eig('Priorität', 'auswahl', 'Niedrig')]);
  const b = quest('Beta', {}, [eig('Status', 'auswahl', 'Angenommen'), eig('Auftraggeber', 'verweis', ['Wirt']), eig('Priorität', 'auswahl', 'Hoch')]);
  const c = quest('Gamma', { ziele: [{ id: 'g', text: 'Drache', frei: true }] }, [eig('Status', 'auswahl', 'Erledigt'), eig('Erledigt in', 'verweis', ['Sitzung 2'])]);
  const d = quest('Delta');
  const cards = [a, b, c, d, { id: 'n', ordner: '', meta: { titel: 'Notiz', typ: 'notiz' }, text: '' }];
  const s = questsFuerBrett(cards);
  assert.deepEqual(s.Angenommen.map((x) => x.meta.titel), ['Beta', 'Alpha'], 'Priorität hoch zuerst');
  assert.deepEqual(s.Gerücht.map((x) => x.meta.titel), ['Delta']);
  assert.equal(s.Gescheitert.length, 0);
  assert.deepEqual(questsFuerBrett(cards, {}, 'prioritaet', new Set([a.id])).Angenommen.map((x) => x.meta.titel), ['Alpha', 'Beta'], 'Stern vor Priorität');
  assert.deepEqual(questsFuerBrett(cards, { ort: 'mühle' }).Angenommen.map((x) => x.meta.titel), ['Alpha']);
  assert.deepEqual(questsFuerBrett(cards, { auftraggeber: 'Wirt' }).Angenommen.map((x) => x.meta.titel), ['Beta']);
  assert.deepEqual(questsFuerBrett(cards, { sitzung: 'Sitzung 2' }).Erledigt.map((x) => x.meta.titel), ['Gamma']);
  assert.deepEqual(questsFuerBrett(cards, { suche: 'drache' }).Erledigt.map((x) => x.meta.titel), ['Gamma']);
  assert.deepEqual(filterWerte(cards), { ort: ['Mühle'], auftraggeber: ['Wirt'], sitzung: ['Sitzung 2'] });
  assert.deepEqual(questboardDaten({ sortierung: 'quatsch', spalten: ['Erledigt', 'Gerücht', 'x'] }).spalten, ['Gerücht', 'Erledigt']);
  assert.equal(questboardDaten(null).sortierung, 'prioritaet');
});

// ---------- Notizen und Stern ----------

fall('Notizen: nur eigene, nur sichtbare Quests, Grenzen, Leeren entfernt, Umziehen', () => {
  const sicht = (q) => q === 'quests/a';
  let s = notizSetzen({}, 'sp1', { quest: 'quests/a', notiz: 'Wirt lügt' }, sicht);
  s = notizSetzen(s, 'sp1', { quest: 'quests/a', stern: true }, sicht);
  assert.equal(s.notizen.sp1['quests/a'].notiz, 'Wirt lügt', 'Notiz bleibt beim Stern');
  assert.equal(s.notizen.sp1['quests/a'].stern, true);
  s = notizSetzen(s, 'sp2', { quest: 'quests/a', stern: true }, sicht);
  assert.equal(s.notizen.sp2['quests/a'].notiz, undefined, 'getrennt je Spieler');
  assert.throws(() => notizSetzen(s, 'sp1', { quest: 'quests/geheim', notiz: 'x' }, sicht), /nicht freigegeben/);
  assert.throws(() => notizSetzen(s, 'sp1', { quest: 'quests/a', notiz: 'x'.repeat(2001) }, sicht), /zu lang/);
  assert.throws(() => notizSetzen(s, 'sp1', { quest: 'quests/a', stern: 'ja' }, sicht), /an oder aus/);
  assert.throws(() => notizSetzen(s, '../x', { quest: 'quests/a', stern: true }, sicht), /Unbekannter Spieler/);
  s = notizSetzen(s, 'sp2', { quest: 'quests/a', stern: false }, sicht);
  assert.equal(s.notizen.sp2, undefined, 'leerer Eintrag fällt weg');
  s = notizenUmziehen(s, 'quests/a', 'quests/b');
  assert.ok(s.notizen.sp1['quests/b'] && !s.notizen.sp1['quests/a']);
  assert.deepEqual(notizenStand({ notizen: { sp: { q: { notiz: '  ', stern: false } }, '../böse': { q: { stern: true } } } }), { notizen: {} });
});

// ---------- Route …/quests mit Rechten (frischer Datenordner) ----------

async function routeFaelle() {
  const daten = await fs.mkdtemp(path.join(os.tmpdir(), 'ygg-quests-'));
  process.env.YGGDRASIL_DATA = daten;
  const { questsRoute } = await import('../server/quests.mjs');
  const { saveCard, loadWorld, HttpError } = await import('../server/store.mjs');
  const welt = 'Prüfwelt';
  await fs.mkdir(path.join(daten, welt), { recursive: true });
  await fs.writeFile(path.join(daten, welt, '.spieler.json'), JSON.stringify([{ id: 'sp1', name: 'Ada', schluessel: 'k1' }, { id: 'sp2', name: 'Bo', schluessel: 'k2' }]));
  const offen = await saveCard(welt, quest('Offen', { ziele: ZIELE }));
  const geheim = await saveCard(welt, quest('Geheim', { verborgen: true }));
  const notiz = await saveCard(welt, { ordner: '', meta: { titel: 'Nur Notiz', typ: 'notiz' }, text: '' });

  const dm = { rolle: 'dm' };
  const ada = { rolle: 'spieler', welt, spieler: { id: 'sp1', name: 'Ada' } };
  const bo = { rolle: 'spieler', welt, spieler: { id: 'sp2', name: 'Bo' } };
  const fremd = { rolle: 'spieler', welt: 'Andere', spieler: { id: 'sp1', name: 'Ada' } };
  const rufe = async (wer, methode, body) => {
    let antwort;
    const req = { method: methode, headers: {} };
    try {
      await questsRoute(req, {}, welt, wer, { send: (_res, status, d) => (antwort = { status, d }), readBody: async () => body ?? {} });
    } catch (e) {
      if (!(e instanceof HttpError)) throw e;
      antwort = { status: e.status, d: { fehler: e.message } };
    }
    return antwort;
  };

  // Spielleitung zieht die Quest nach „Angenommen“
  let r = await rufe(dm, 'POST', { id: offen.id, aenderung: { art: 'status', status: 'Angenommen', sitzung: 'Sitzung 1' } });
  assert.equal(r.status, 200, JSON.stringify(r.d));
  let karte = (await loadWorld(welt)).cards.find((c) => c.id === offen.id);
  assert.equal(questStatus(karte.meta), 'Angenommen');
  assert.deepEqual(questVerweise(karte.meta, 'Angenommen in'), ['Sitzung 1']);
  assert.equal(questZiele(karte.meta).length, 3, 'Ziele bleiben beim Speichern erhalten');
  r = await rufe(dm, 'POST', { id: offen.id, aenderung: { art: 'ziel', id: 'z2', frei: true } });
  karte = (await loadWorld(welt)).cards.find((c) => c.id === offen.id);
  assert.deepEqual(sichtbareKarten([karte])[0].meta.ziele.map((z) => z.id), ['z1', 'z2'], 'Freigabe wirkt beim Spieler');
  assert.equal((await rufe(dm, 'POST', { id: notiz.id, aenderung: { art: 'status', status: 'Erledigt' } })).status, 400, 'keine Quest');
  assert.equal((await rufe(dm, 'POST', { id: 'gibt/es/nicht', aenderung: { art: 'status', status: 'Erledigt' } })).status, 404);
  assert.equal((await rufe(dm, 'POST', { id: offen.id, aenderung: { art: 'status', status: 'Quatsch' } })).status, 400);

  // Spieler: keine Quest-Änderungen, nur eigene Notizen an sichtbaren Quests
  assert.equal((await rufe(ada, 'POST', { id: offen.id, aenderung: { art: 'status', status: 'Erledigt' } })).status, 403, 'Spieler ändert Status');
  assert.equal((await rufe(ada, 'POST', { quest: geheim.id, notiz: 'Ich weiß was' })).status, 403, 'verborgene Quest');
  assert.equal((await rufe(ada, 'POST', { quest: notiz.id, stern: true })).status, 403, 'keine Quest');
  assert.equal((await rufe(fremd, 'POST', { quest: offen.id, stern: true })).status, 403, 'fremde Welt');
  assert.equal((await rufe(fremd, 'GET')).status, 403);
  r = await rufe(ada, 'POST', { quest: offen.id, notiz: 'Der Keller!', stern: true });
  assert.equal(r.status, 200, JSON.stringify(r.d));
  assert.equal((await rufe(ada, 'POST', { quest: offen.id, stern: 'ja' })).status, 400);
  await rufe(bo, 'POST', { quest: offen.id, stern: true });
  const ga = await rufe(ada, 'GET');
  assert.deepEqual(Object.keys(ga.d.notizen), [offen.id]);
  assert.equal(ga.d.alle, undefined, 'Spieler sehen keine fremden Notizen');
  const gb = await rufe(bo, 'GET');
  assert.equal(gb.d.notizen[offen.id].notiz, undefined, 'Bo sieht Adas Notiz nicht');
  const gd = await rufe(dm, 'GET');
  assert.equal(gd.d.alle.sp1[offen.id].notiz, 'Der Keller!');
  assert.equal(gd.d.alle.sp2[offen.id].stern, true);
  assert.deepEqual(gd.d.spieler.map((s) => s.name), ['Ada', 'Bo']);
  assert.equal((await rufe(dm, 'PUT', {})).status, 405);

  // Wird die Quest wieder verborgen, darf Ada keine Notiz mehr setzen
  await rufe(dm, 'POST', { id: offen.id, aenderung: { art: 'freigeben', frei: false } });
  assert.equal((await rufe(ada, 'POST', { quest: offen.id, notiz: 'noch was' })).status, 403);
  await fs.rm(daten, { recursive: true, force: true });
  anzahl++;
}

for (const [name, f] of faelle) {
  try {
    f();
    anzahl++;
  } catch (e) {
    console.error(`✗ ${name}\n  ${e.message}`);
    process.exitCode = 1;
  }
}
try {
  await routeFaelle();
} catch (e) {
  console.error(`✗ Route …/quests\n  ${e.stack}`);
  process.exitCode = 1;
}
console.log(process.exitCode ? 'Quests: Fehler (siehe oben)' : `Quests: ${anzahl} Prüffälle bestanden`);
process.exit();
