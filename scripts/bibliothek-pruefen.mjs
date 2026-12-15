// Prüft die Daten der Bibliothek (src/bibliothek/gegenstaende/*.json): eindeutige IDs, gültige Felder,
// Grundgegenstände vorhanden. Aufruf: npm run pruefen:bibliothek
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ORDNER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/bibliothek/gegenstaende');
const KATEGORIEN = ['waffe', 'ruestung', 'ausruestung', 'werkzeug', 'reittier', 'fahrzeug', 'paket', 'magisch'];
const SELTENHEITEN = ['gewöhnlich', 'ungewöhnlich', 'selten', 'sehr selten', 'legendär', 'artefakt', 'variiert'];
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const PREIS = /^\d{1,3}(\.\d{3})*(,\d+)? (KP|SP|EP|GM|PM)$/;

const fehler = [];
const alle = [];
for (const datei of fs.readdirSync(ORDNER).filter((d) => d.endsWith('.json')).sort()) {
  for (const e of JSON.parse(fs.readFileSync(path.join(ORDNER, datei), 'utf8'))) alle.push({ ...e, _datei: datei });
}
const ids = new Map();
const merke = (id, wo) => {
  if (!ID.test(id)) fehler.push(`${wo}: ungültige ID „${id}“`);
  if (ids.has(id)) fehler.push(`${wo}: ID „${id}“ doppelt (auch ${ids.get(id)})`);
  ids.set(id, wo);
};
for (const e of alle) {
  const wo = `${e._datei}/${e.id}`;
  merke(e.id, wo);
  for (const f of ['name', 'en', 'art', 'text']) if (typeof e[f] !== 'string' || !e[f].trim()) fehler.push(`${wo}: ${f} fehlt`);
  if (!KATEGORIEN.includes(e.kategorie)) fehler.push(`${wo}: Kategorie „${e.kategorie}“`);
  if (!SELTENHEITEN.includes(e.seltenheit)) fehler.push(`${wo}: Seltenheit „${e.seltenheit}“`);
  if (e.kategorie !== 'magisch' && e.seltenheit !== 'gewöhnlich') fehler.push(`${wo}: nicht-magisch, aber ${e.seltenheit}`);
  if (e.preis !== null && !PREIS.test(e.preis ?? '')) fehler.push(`${wo}: Preis „${e.preis}“`);
  if (e.gewicht !== null && !(typeof e.gewicht === 'number' && e.gewicht > 0)) fehler.push(`${wo}: Gewicht „${e.gewicht}“`);
  if (e.seltenheit === 'variiert' && !e.varianten?.length) fehler.push(`${wo}: „variiert“ ohne Varianten`);
  for (const v of e.varianten ?? []) {
    merke(v.id, `${wo}#${v.id}`);
    if (!v.name || !v.en) fehler.push(`${wo}#${v.id}: Name fehlt`);
    if (v.seltenheit && !SELTENHEITEN.includes(v.seltenheit)) fehler.push(`${wo}#${v.id}: Seltenheit „${v.seltenheit}“`);
    if (v.preis && !PREIS.test(v.preis)) fehler.push(`${wo}#${v.id}: Preis „${v.preis}“`);
  }
  for (const [k, w] of Object.entries(e.werte ?? {})) if (typeof w !== 'string') fehler.push(`${wo}: Wert ${k} ist kein Text`);
}
const nachId = new Map(alle.map((e) => [e.id, e]));
for (const e of alle)
  for (const b of e.basis ?? []) {
    const g = nachId.get(b);
    if (!g) fehler.push(`${e._datei}/${e.id}: Grundgegenstand „${b}“ fehlt`);
    else if (g.kategorie === 'magisch') fehler.push(`${e._datei}/${e.id}: Grundgegenstand „${b}“ ist magisch`);
  }

const zaehl = {};
for (const e of alle) zaehl[e.kategorie] = (zaehl[e.kategorie] ?? 0) + 1;
console.log(`${alle.length} Einträge:`, zaehl);
if (fehler.length) {
  console.error(fehler.join('\n'));
  process.exit(1);
}
console.log('Bibliothek in Ordnung.');
