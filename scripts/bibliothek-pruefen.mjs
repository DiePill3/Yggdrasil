// Prüft die Daten der Bibliothek (Gegenstände P13, Zauber und Monster P8 unter src/bibliothek/): eindeutige IDs,
// gültige Felder, Glossar-Namen, plausible Zahlen. Aufruf: npm run pruefen:bibliothek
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

// ===========================================================================
// P8: Zauber (src/bibliothek/zauber/*.json) und Monster (src/bibliothek/monster/*.json)
// Pflichtfelder, eindeutige IDs und Aliase (deutsch/englisch), Namen wie im Glossar, plausible Zahlen.
// ===========================================================================
const BIB = path.resolve(ORDNER, '..');
const lies = (ordner) => {
  const voll = path.join(BIB, ordner);
  if (!fs.existsSync(voll)) return [];
  const aus = [];
  for (const datei of fs.readdirSync(voll).filter((d) => d.endsWith('.json')).sort())
    for (const e of JSON.parse(fs.readFileSync(path.join(voll, datei), 'utf8'))) aus.push({ ...e, _datei: `${ordner}/${datei}` });
  return aus;
};
const f2 = [];
const warn = [];
const glossar = fs.readFileSync(path.join(BIB, 'glossar.md'), 'utf8');
/** Namensliste eines Glossar-Abschnitts als Segmente „Englisch Deutsch“ */
const abschnitt = (titel) => {
  const i = glossar.indexOf(titel);
  if (i < 0) return [];
  const rest = glossar.slice(i + titel.length);
  const ende = rest.search(/\n## /);
  return (ende < 0 ? rest : rest.slice(0, ende)).split(/\s*·\s*|\n/).map((x) => x.trim()).filter(Boolean);
};
/** Prüft, ob `name` laut Glossar die Übersetzung von `en` ist (Segment beginnt mit „en “) */
const glossarName = (segmente, en) => {
  const s = segmente.find((x) => x.startsWith(en + ' '));
  return s ? s.slice(en.length + 1).replace(/\.$/, '').trim() : undefined;
};
const eindeutig = (liste, bereich) => {
  const gesehen = new Map();
  for (const e of liste) {
    const wo = `${e._datei}/${e.id}`;
    if (!ID.test(e.id ?? '')) f2.push(`${wo}: ungültige ID`);
    for (const [art, wert] of [['ID', e.id], ['Name', e.name], ['englischer Name', e.en]]) {
      const k = `${art}:${String(wert ?? '').toLowerCase()}`;
      if (gesehen.has(k)) f2.push(`${wo}: ${art} „${wert}“ doppelt in ${bereich} (auch ${gesehen.get(k)})`);
      gesehen.set(k, wo);
    }
    // Aliase: der deutsche Name darf nicht der englische Name eines anderen Eintrags sein (sonst trifft die Suche zweideutig)
  }
  const enNamen = new Map(liste.map((e) => [String(e.en).toLowerCase(), e.id]));
  for (const e of liste) {
    const andere = enNamen.get(String(e.name).toLowerCase());
    if (andere && andere !== e.id) f2.push(`${e._datei}/${e.id}: Name „${e.name}“ ist der englische Name von ${andere}`);
  }
};
const istText = (v) => typeof v === 'string' && v.trim().length > 0;
const ganz = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const ATTR = ['st', 'ge', 'ko', 'in', 'we', 'ch'];
const WUERFEL = /^(\d+W\d+([+-]\d+)?(\+Mod\.)?|\d+)$/;
const ENGLISCH = /\b\d+d\d+\b|\bMelee Attack\b|\bRanged Attack\b|\bsaving throw\b|\bHit:|\bdamage\b/;

// ---------- Zauber ----------
const SCHULEN = ['bannmagie', 'beschwoerung', 'erkenntnis', 'verzauberung', 'hervorrufung', 'illusion', 'nekromantie', 'verwandlung'];
const KLASSEN = ['barde', 'kleriker', 'druide', 'paladin', 'waldlaeufer', 'zauberer', 'hexenmeister', 'magier'];
const SCHADEN = ['saeure', 'wucht', 'kaelte', 'feuer', 'energie', 'blitz', 'nekrotisch', 'stich', 'gift', 'psychisch', 'gleissend', 'hieb', 'schall'];
const FORMEN = ['kegel', 'kugel', 'linie', 'wuerfel', 'zylinder', 'ausstrahlung'];
const REICHWEITEN = ['ft', 'selbst', 'beruehrung', 'sicht', 'unbegrenzt', 'meilen', 'speziell'];
const zauber = lies('zauber');
const zauberNamen = abschnitt('## Zaubernamen (P8');
eindeutig(zauber, 'Zauber');
for (const z of zauber) {
  const wo = `${z._datei}/${z.id}`;
  for (const k of ['name', 'en', 'text', 'zeit', 'dauer']) if (!istText(z[k])) f2.push(`${wo}: ${k} fehlt`);
  const soll = glossarName(zauberNamen, z.en);
  if (!soll) f2.push(`${wo}: „${z.en}“ fehlt in der Zaubernamen-Liste des Glossars`);
  else if (soll !== z.name) f2.push(`${wo}: Name „${z.name}“, Glossar sagt „${soll}“`);
  if (!ganz(z.grad, 0, 9)) f2.push(`${wo}: Grad ${z.grad}`);
  if (!SCHULEN.includes(z.schule)) f2.push(`${wo}: Schule „${z.schule}“`);
  if (!Array.isArray(z.klassen) || !z.klassen.length || z.klassen.some((k) => !KLASSEN.includes(k))) f2.push(`${wo}: Klassen ${JSON.stringify(z.klassen)}`);
  if (typeof z.ritual !== 'boolean' || typeof z.konzentration !== 'boolean') f2.push(`${wo}: ritual/konzentration kein Wahrheitswert`);
  if (!['aktion', 'bonusaktion', 'reaktion', 'laenger'].includes(z.zeitArt)) f2.push(`${wo}: zeitArt „${z.zeitArt}“`);
  for (const k of ['zeit', 'dauer']) if (/[*_]/.test(z[k] || '')) f2.push(`${wo}: ${k} ohne Markdown schreiben`); // Kopfzeilen sind reiner Text
  const r = z.reichweite ?? {};
  if (!REICHWEITEN.includes(r.art)) f2.push(`${wo}: Reichweite ${JSON.stringify(r)}`);
  if (r.art === 'ft' && !(ganz(r.ft, 5, 5000) && r.ft % 5 === 0)) f2.push(`${wo}: Reichweite ${r.ft} ft`);
  if (r.art === 'meilen' && !(typeof r.meilen === 'number' && r.meilen > 0)) f2.push(`${wo}: Reichweite ${r.meilen} Meilen`);
  if (z.flaeche) {
    const fl = z.flaeche;
    if (!FORMEN.includes(fl.form)) f2.push(`${wo}: Flächenform „${fl.form}“`);
    if (!(ganz(fl.groesse, 5, 1000) && fl.groesse % 5 === 0)) f2.push(`${wo}: Flächengröße ${fl.groesse}`);
    if (!['selbst', 'punkt'].includes(fl.ursprung)) f2.push(`${wo}: Flächenursprung „${fl.ursprung}“`);
    for (const k of ['breite', 'hoehe']) if (fl[k] !== undefined && !ganz(fl[k], 1, 1000)) f2.push(`${wo}: Fläche ${k} ${fl[k]}`);
  }
  if (z.ziele !== undefined && !ganz(z.ziele, 1, 20)) f2.push(`${wo}: Ziele ${z.ziele}`);
  if (z.zielArt !== undefined && !['kreatur', 'gegenstand', 'kreatur-oder-gegenstand', 'punkt', 'selbst'].includes(z.zielArt)) f2.push(`${wo}: zielArt „${z.zielArt}“`);
  if (z.angriff !== undefined && !['nah', 'fern'].includes(z.angriff)) f2.push(`${wo}: Angriff „${z.angriff}“`);
  if (z.rettungswurf !== undefined && !ATTR.includes(z.rettungswurf)) f2.push(`${wo}: Rettungswurf „${z.rettungswurf}“`);
  for (const s of z.schaden ?? []) if (!WUERFEL.test(s.wuerfel ?? '') || !SCHADEN.includes(s.art)) f2.push(`${wo}: Schaden ${JSON.stringify(s)}`);
  if (z.skalierung) {
    if (!['grad', 'stufe'].includes(z.skalierung.art) || !istText(z.skalierung.text)) f2.push(`${wo}: Skalierung ${JSON.stringify(z.skalierung)}`);
    if (z.skalierung.wuerfel !== undefined && !WUERFEL.test(z.skalierung.wuerfel)) f2.push(`${wo}: Skalierungswürfel „${z.skalierung.wuerfel}“`);
    if (z.grad === 0 && z.skalierung.art !== 'stufe') f2.push(`${wo}: Zaubertrick skaliert nach Stufe`);
  }
  const k = z.komponenten ?? {};
  if (typeof k.v !== 'boolean' || typeof k.g !== 'boolean') f2.push(`${wo}: Komponenten ${JSON.stringify(k)}`);
  if (k.kosten !== undefined && !(typeof k.kosten === 'number' && k.kosten > 0)) f2.push(`${wo}: Materialkosten ${k.kosten}`);
  if (ENGLISCH.test(z.text)) f2.push(`${wo}: Text enthält noch Englisches/„d“-Würfel`);
}

// ---------- Monster ----------
const TYPEN = ['aberration', 'tier', 'himmlischer', 'konstrukt', 'drache', 'elementar', 'feenwesen', 'unhold', 'riese', 'humanoide', 'monstrositaet', 'schlick', 'pflanze', 'untoter'];
const GROESSEN = ['winzig', 'klein', 'mittelgross', 'gross', 'riesig', 'gigantisch'];
const HG = ['0', '1/8', '1/4', '1/2', ...Array.from({ length: 30 }, (_, i) => String(i + 1))];
const FERTIGKEITEN = ['akrobatik', 'arkane', 'athletik', 'auftreten', 'einschuechtern', 'fingerfertigkeit', 'geschichte', 'heilkunde', 'heimlichkeit', 'tiere', 'motiv', 'nachforschungen', 'naturkunde', 'religion', 'taeuschen', 'ueberleben', 'ueberzeugen', 'wahrnehmung'];
const hgZahl = (hg) => (hg.includes('/') ? Number(hg.split('/')[0]) / Number(hg.split('/')[1]) : Number(hg));
const ubFuerHg = (hg) => (hgZahl(hg) < 5 ? 2 : 2 + Math.ceil((Math.min(30, hgZahl(hg)) - 4) / 4));
/** Durchschnitt einer Formel wie „19W12 + 133“ (abgerundet) */
const schnitt = (formel) => {
  let summe = 0;
  for (const teil of String(formel).replace(/\s+/g, '').match(/[+-]?[^+-]+/g) ?? []) {
    const vz = teil.startsWith('-') ? -1 : 1;
    const t = teil.replace(/^[+-]/, '');
    const w = /^(\d*)W(\d+)$/.exec(t);
    if (w) summe += (vz * (Number(w[1] || 1) * (Number(w[2]) + 1))) / 2;
    else if (/^\d+$/.test(t)) summe += vz * Number(t);
    else return NaN;
  }
  return Math.floor(summe);
};
const monster = lies('monster');
const kreaturNamen = abschnitt('## Kreaturnamen (P8');
eindeutig(monster, 'Monster');
for (const m of monster) {
  const wo = `${m._datei}/${m.id}`;
  for (const k of ['name', 'en', 'groesse', 'kreaturtyp', 'gesinnung', 'tpFormel', 'bewegung', 'hg']) if (!istText(m[k])) f2.push(`${wo}: ${k} fehlt`);
  for (const k of ['rkText', 'anfaelligkeiten', 'resistenzen', 'immunitaeten', 'zustandsimmunitaeten', 'sinne', 'sprachen', 'text'])
    if (typeof m[k] !== 'string') f2.push(`${wo}: ${k} ist kein Text`);
  if (!/^(Young|Adult|Ancient) \w+ Dragon$|^\w+ Dragon Wyrmling$/.test(m.en)) {
    const soll = glossarName(kreaturNamen, m.en);
    if (!soll) f2.push(`${wo}: „${m.en}“ fehlt in der Kreaturnamen-Liste des Glossars`);
    else if (soll !== m.name) f2.push(`${wo}: Name „${m.name}“, Glossar sagt „${soll}“`);
  }
  if (!TYPEN.includes(m.typ)) f2.push(`${wo}: Typ „${m.typ}“`);
  if (!Array.isArray(m.groessen) || !m.groessen.length || m.groessen.some((g) => !GROESSEN.includes(g))) f2.push(`${wo}: Größen ${JSON.stringify(m.groessen)}`);
  if (!HG.includes(m.hg)) f2.push(`${wo}: HG „${m.hg}“`);
  if (!ganz(m.rk, 5, 30)) f2.push(`${wo}: RK ${m.rk}`);
  if (!ganz(m.tp, 1, 1000)) f2.push(`${wo}: TP ${m.tp}`);
  else if (schnitt(m.tpFormel) !== m.tp) f2.push(`${wo}: TP ${m.tp} ≠ Schnitt von „${m.tpFormel}“ (${schnitt(m.tpFormel)})`);
  const at = m.attribute ?? {};
  if (ATTR.some((a) => !ganz(at[a], 1, 30))) f2.push(`${wo}: Attribute ${JSON.stringify(at)}`);
  const ub = HG.includes(m.hg) ? ubFuerHg(m.hg) : 2;
  const geMod = Math.floor(((at.ge ?? 10) - 10) / 2);
  if (!ganz(m.initiative, -5, 25)) f2.push(`${wo}: Initiative ${m.initiative}`);
  else if (![0, ub, 2 * ub].includes(m.initiative - geMod)) warn.push(`${wo}: Initiative ${m.initiative} passt nicht zu GE ${geMod} und ÜB ${ub}`);
  if (!Array.isArray(m.rettungswuerfe) || m.rettungswuerfe.some((a) => !ATTR.includes(a))) f2.push(`${wo}: Rettungswürfe ${JSON.stringify(m.rettungswuerfe)}`);
  for (const [k, v] of Object.entries(m.fertigkeiten ?? {})) if (!FERTIGKEITEN.includes(k) || ![1, 2].includes(v)) f2.push(`${wo}: Fertigkeit ${k}=${v}`);
  for (const liste of ['merkmale', 'aktionen', 'bonusaktionen', 'reaktionen', 'legendaer']) {
    if (!Array.isArray(m[liste])) {
      f2.push(`${wo}: ${liste} fehlt`);
      continue;
    }
    for (const e of m[liste]) {
      if (!istText(e.name) || !istText(e.text)) f2.push(`${wo}: Eintrag in ${liste} ohne Name/Text`);
      if (ENGLISCH.test(e.text ?? '')) f2.push(`${wo}: ${liste}/${e.name}: Text enthält noch Englisches/„d“-Würfel`);
      const a = e.angriff;
      if (!a) continue;
      if (!['nah', 'fern', 'nahfern'].includes(a.art) || !ganz(a.bonus, -5, 30)) f2.push(`${wo}: ${e.name}: Angriff ${JSON.stringify(a)}`);
      if (a.art !== 'fern' && !(ganz(a.reichweite, 5, 100) && a.reichweite % 5 === 0)) f2.push(`${wo}: ${e.name}: Nahkampf-Reichweite ${a.reichweite}`);
      if (a.art !== 'nah' && !(ganz(a.fern, 5, 2000) && (a.fernMax === undefined || a.fernMax >= a.fern))) f2.push(`${wo}: ${e.name}: Fernkampf ${a.fern}/${a.fernMax}`);
    }
  }
  if (m.aktionen?.length === 0) warn.push(`${wo}: keine Aktionen`);
  if (m.legendaer?.length && !ganz(m.legendaerAnzahl, 1, 5)) f2.push(`${wo}: legendaerAnzahl ${m.legendaerAnzahl}`);
}
console.log(`${zauber.length} Zauber, ${monster.length} Monster (davon ${monster.filter((m) => m.tier).length} Tiere).`);
if (zauber.length && zauber.length !== 339) warn.push(`Zauber: ${zauber.length} statt 339 (SRD 5.2.1)`);
if (monster.length && monster.length !== 331) warn.push(`Monster: ${monster.length} statt 331 (SRD 5.2.1)`);
if (warn.length) console.warn('Hinweise:\n' + warn.join('\n'));
if (f2.length) {
  console.error(f2.join('\n'));
  process.exit(1);
}
console.log('Zauber und Monster in Ordnung.');
