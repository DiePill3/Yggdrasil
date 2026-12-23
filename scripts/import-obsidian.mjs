// Importiert einen Obsidian-Ordner (Vault) in eine Welt.
//
//   npm run import:obsidian -- <vault-ordner> <weltname> [--ersetzen] [--konto=<Anmeldename>]   (--konto: siehe import-markdown.mjs)
//
// Was übernommen wird:
//   Notiz.md (Dateiname = Titel)        -> eine Karte; Unterordner werden zu Ordnern
//   Frontmatter tags / aliases          -> Tags / andere Namen; typ/type, sonst Typ aus Tags oder Ordnernamen
//   übrige einfache Frontmatter-Felder  -> Text-Eigenschaften der Karte
//   [[Notiz]], [[Notiz|Text]], [[Notiz#Abschnitt]], [Text](Notiz.md)
//                                        -> [[Titel]] bzw. [[Titel|Text]] auf die importierte Karte
//   ![[bild.png]], ![](pfad/bild.png)   -> Datei nach .bilder der Welt; eigene Zeile = Medienblock, sonst Bild im Text
//   ![[Notiz]] (eingebettete Notiz)     -> Verweis auf die Karte
//   > [!note] Titel / > [!tip] / …      -> :::notiz Titel … ::: (auch tipp, warnung, zitat)
//   %% Kommentar %%                     -> entfällt
//
// Übersprungen werden .obsidian/, .trash/ und andere Punkt-Ordner sowie alles, was weder Notiz noch benutztes
// Bild/Video/Ton ist. Nicht auflösbare Links bleiben als Text stehen. Am Ende steht ein Bericht.
// Bereits vorhandene Karten (gleicher Titel) werden übersprungen, außer mit --ersetzen.
import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR, BILD_MIME, MEDIEN_MIME, loadWorld, normalizeMeta, parseCard, saveCard, slugify, worldDir } from '../server/store.mjs';
import { weltFuerImport } from './import-welt.mjs';
import { reservieren, verbrauchVeraltet } from '../server/verbrauch.mjs';

const [vault, weltEingabe, ...flags] = process.argv.slice(2);
if (!vault || !weltEingabe) {
  console.error('Aufruf: npm run import:obsidian -- <vault-ordner> <weltname> [--ersetzen] [--konto=<Anmeldename>]');
  process.exit(1);
}
const welt = await weltFuerImport(weltEingabe, flags);
const ERSETZEN = flags.includes('--ersetzen');
const VAULT = path.resolve(vault);

// ---------- Kartentyp aus Wörtern (Tags, Ordnernamen) ----------

// Die Schlüssel entsprechen TYPEN in src/types.ts.
const TYP_WOERTER = {
  charakter: 'charakter charaktere person personen figur figuren npc npcs nsc nscs held helden character characters people pc pcs spieler gottheit goetter',
  ort: 'ort orte location locations place places stadt staedte region regionen dungeon dungeons gebiet gebiete land laender geografie',
  fraktion: 'fraktion fraktionen faction factions gruppe gruppen group groups organisation organisationen gilde gilden orden haeuser',
  gegenstand: 'gegenstand gegenstaende item items artefakt artefakte thing things ausruestung schaetze',
  ereignis: 'ereignis ereignisse event events sitzung sitzungen session sessions chronik timeline geschichte',
  ueberlieferung: 'ueberlieferung ueberlieferungen lore legende legenden mythos mythen religion religionen magie wissen',
  spezies: 'spezies volk voelker kreatur kreaturen monster species creature creatures rasse rassen bestiarium',
  oekologie: 'oekologie flora fauna pflanze pflanzen tier tiere biom biome',
};
const TYPEN = new Set([...Object.keys(TYP_WOERTER), 'notiz']);
const WORT_TYP = new Map();
for (const [typ, woerter] of Object.entries(TYP_WOERTER)) for (const w of woerter.split(' ')) WORT_TYP.set(w, typ);

/** „05 Orte“ → ort, „#ort/stadt“ → ort */
const typAusWort = (wort) => {
  const s = slugify(String(wort).replace(/^#/, '').split('/')[0]).replace(/^\d+-/, '').replace(/-/g, '');
  return WORT_TYP.get(s) ?? (TYPEN.has(s) ? s : undefined);
};

// ---------- Vault durchgehen ----------

const notizen = []; // { rel, ordner, name, roh }
const dateien = new Map(); // rel (POSIX) -> absoluter Pfad, alle Nicht-Notizen
const uebersprungen = []; // { rel, grund }

async function walk(rel) {
  const eintraege = await fs.readdir(path.join(VAULT, rel), { withFileTypes: true });
  for (const e of eintraege) {
    const kind = rel ? `${rel}/${e.name}` : e.name;
    if (e.name.startsWith('.')) {
      if (e.isDirectory()) uebersprungen.push({ rel: kind + '/', grund: 'versteckter Ordner' });
      continue;
    }
    if (e.isDirectory()) {
      await walk(kind);
    } else if (e.isFile() && /\.excalidraw\.md$/i.test(e.name)) {
      uebersprungen.push({ rel: kind, grund: 'Excalidraw-Zeichnung' });
    } else if (e.isFile() && /\.md$/i.test(e.name)) {
      notizen.push({ rel: kind, ordner: rel, name: e.name.replace(/\.md$/i, ''), roh: await fs.readFile(path.join(VAULT, kind), 'utf8') });
    } else if (e.isFile()) {
      dateien.set(kind, path.join(VAULT, kind));
    }
  }
}

try {
  if (!(await fs.stat(VAULT)).isDirectory()) throw new Error();
} catch {
  console.error(`Kein Ordner: ${VAULT}`);
  process.exit(1);
}
await walk('');

// ---------- Namen auflösen wie Obsidian: Pfad, Dateiname, Alias ----------

const klein = (s) => s.normalize('NFC').toLowerCase();
const nachPfad = new Map(); // „orte/hafenstadt“ -> Notiz
const nachName = new Map(); // „hafenstadt“ -> Notiz (erste gewinnt)
const doppelt = new Set();
for (const n of notizen) {
  nachPfad.set(klein(n.rel.replace(/\.md$/i, '')), n);
  if (nachName.has(klein(n.name))) doppelt.add(n.name);
  else nachName.set(klein(n.name), n);
}

/** Notiz zu einem Linkziel („Ordner/Notiz“, „Notiz.md“, Alias) oder undefined */
function notizFuer(ziel, von) {
  let z = ziel.trim().replace(/\\/g, '/').replace(/\.md$/i, '');
  try {
    z = decodeURIComponent(z);
  } catch {
    /* bleibt */
  }
  if (!z) return undefined;
  // relativ zur verweisenden Notiz
  const relativ = path.posix.normalize(path.posix.join(von.ordner || '.', z));
  return nachPfad.get(klein(relativ)) ?? nachPfad.get(klein(z.replace(/^\/+/, ''))) ?? nachName.get(klein(path.posix.basename(z))) ?? nachAlias.get(klein(z));
}

/** Datei (Bild …) zu einem Verweis: zuerst relativ zur Notiz, dann ab Vault-Wurzel, dann nur Dateiname */
function dateiFuer(ziel, von) {
  let z = ziel.trim().replace(/\\/g, '/');
  try {
    z = decodeURIComponent(z);
  } catch {
    /* bleibt */
  }
  const kandidaten = [path.posix.normalize(path.posix.join(von.ordner || '.', z)), z.replace(/^\/+/, '')];
  for (const k of kandidaten) for (const rel of dateien.keys()) if (klein(rel) === klein(k)) return rel;
  const name = klein(path.posix.basename(z));
  for (const rel of dateien.keys()) if (klein(path.posix.basename(rel)) === name) return rel;
  return undefined;
}

// ---------- Frontmatter ----------

const tagListe = (v) =>
  (Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,\s]+/) : []).map((x) => String(x ?? '').replace(/^#/, '').trim()).filter(Boolean);
const aliasListe = (v) => (Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : []).map((x) => String(x ?? '').trim()).filter(Boolean);
const IGNORIEREN = new Set(['tags', 'tag', 'aliases', 'alias', 'typ', 'type', 'cssclass', 'cssclasses', 'publish', 'position']);

for (const n of notizen) {
  const { meta: fm, text } = parseCard(n.roh);
  n.fm = fm && typeof fm === 'object' && !Array.isArray(fm) ? fm : {};
  n.text = text;
  n.tags = tagListe(n.fm.tags ?? n.fm.tag);
  n.aliase = aliasListe(n.fm.aliases ?? n.fm.alias).filter((a) => a !== n.name);

  const vorgabe = typAusWort(n.fm.typ ?? n.fm.type ?? '');
  const ausTags = n.tags.map(typAusWort).find(Boolean);
  const ordnerTeile = n.ordner ? n.ordner.split('/').reverse() : [];
  const ausOrdner = ordnerTeile.map(typAusWort).find(Boolean);
  n.typ = vorgabe ?? ausTags ?? ausOrdner ?? 'notiz';

  n.eigenschaften = [];
  for (const [k, v] of Object.entries(n.fm)) {
    if (IGNORIEREN.has(k.toLowerCase()) || v === null || v === undefined || v === '') continue;
    const wert = Array.isArray(v) && v.every((x) => typeof x !== 'object') ? v.join(', ') : typeof v === 'object' ? null : String(v);
    if (wert === null) continue;
    const art = typeof v === 'number' ? 'zahl' : /^\d{4}-\d{2}-\d{2}/.test(wert) ? 'datum' : 'text';
    n.eigenschaften.push({ name: k, art, wert: art === 'datum' ? wert.slice(0, 10) : wert });
  }
}

const nachAlias = new Map();
for (const n of notizen) for (const a of n.aliase) if (!nachAlias.has(klein(a))) nachAlias.set(klein(a), n);

// ---------- Text umschreiben ----------

const BILD_ENDUNGEN = new Set([...Object.keys(BILD_MIME), ...Object.keys(MEDIEN_MIME)]);
const benutzteDateien = new Map(); // vault-rel -> Dateiname in .bilder
const nichtUnterstuetzt = new Set(); // eingebettete Dateien mit falscher Endung
const toteLinks = []; // { notiz, ziel }
const bildUrl = (datei) => `/api/welten/${encodeURIComponent(welt)}/bilder/${encodeURIComponent(datei)}`;

/** Belegt für eine Vault-Datei einen Namen in .bilder (Kopieren folgt beim Schreiben). */
function bildName(rel) {
  if (benutzteDateien.has(rel)) return benutzteDateien.get(rel);
  const ext = path.posix.extname(rel).slice(1).toLowerCase();
  const basis = `obsidian-${slugify(path.posix.basename(rel).replace(/\.[^.]+$/, ''))}`;
  let name = `${basis}.${ext}`;
  const belegt = new Set(benutzteDateien.values());
  for (let i = 2; belegt.has(name); i++) name = `${basis}-${i}.${ext}`;
  benutzteDateien.set(rel, name);
  return name;
}

const CALLOUT = {
  notiz: 'note info abstract summary tldr todo example question help faq',
  tipp: 'tip hint important success check done',
  warnung: 'warning caution attention danger error bug failure fail missing',
  zitat: 'quote cite',
};
const CALLOUT_STIL = new Map();
for (const [stil, arten] of Object.entries(CALLOUT)) for (const a of arten.split(' ')) CALLOUT_STIL.set(a, stil);

/** > [!note] Titel … → :::notiz Titel … ::: (außerhalb von Codeblöcken) */
function calloutsUmstellen(md) {
  const zeilen = md.split(/\r?\n/);
  const out = [];
  let imCode = false;
  for (let i = 0; i < zeilen.length; i++) {
    const z = zeilen[i];
    if (/^\s*(```|~~~)/.test(z)) imCode = !imCode;
    const m = !imCode && z.match(/^\s*>\s*\[!([\w-]+)\][+-]?\s*(.*)$/);
    if (!m) {
      out.push(z);
      continue;
    }
    const stil = CALLOUT_STIL.get(m[1].toLowerCase()) ?? 'notiz';
    out.push(`:::${stil}${m[2].trim() ? ' ' + m[2].trim() : ''}`);
    while (i + 1 < zeilen.length && /^\s*>/.test(zeilen[i + 1])) out.push(zeilen[++i].replace(/^\s*>\s?/, ''));
    out.push(':::');
  }
  return out.join('\n');
}

/** Wendet f nur auf Text außerhalb von Codeblöcken und `Inline-Code` an. */
function ausserhalbCode(md, f) {
  return md
    .split(/(^\s*(?:```|~~~)[\s\S]*?^\s*(?:```|~~~)[^\n]*$)/m)
    .map((teil, i) => (i % 2 ? teil : teil.split(/(`[^`\n]*`)/).map((t, j) => (j % 2 ? t : f(t))).join('')))
    .join('');
}

function textUmschreiben(n) {
  let md = n.text;
  // Überschrift 1 mit dem Dateinamen ist in Obsidian üblich, die Karte zeigt den Titel schon
  md = md.replace(/^#\s+(.+)\r?\n/, (m, h) => (klein(h.trim()) === klein(n.name) ? '' : m));
  md = calloutsUmstellen(md);

  const link = (ziel, text) => {
    const [pfad, ...anker] = ziel.split('#');
    const abschnitt = anker.join('#').replace(/^\^.*/, '').trim();
    if (!pfad.trim()) return text ?? abschnitt; // [[#Abschnitt]] in derselben Notiz
    const t = notizFuer(pfad, n);
    if (!t) {
      toteLinks.push({ notiz: n.rel, ziel: ziel.trim() });
      return text ?? (abschnitt ? `${pfad.trim()} › ${abschnitt}` : pfad.trim());
    }
    // über einen Alias geschrieben ([[Morwen]]) → der geschriebene Name bleibt als Anzeigetext
    const geschrieben = path.posix.basename(pfad.trim().replace(/\\/g, '/').replace(/\.md$/i, ''));
    const anzeige = text ?? (abschnitt ? `${t.name} › ${abschnitt}` : geschrieben);
    return anzeige && anzeige !== t.name ? `[[${t.name}|${anzeige}]]` : `[[${t.name}]]`;
  };

  const einbetten = (ziel, text, eigeneZeile) => {
    const datei = dateiFuer(ziel, n);
    if (!datei) return null;
    const ext = path.posix.extname(datei).slice(1).toLowerCase();
    if (!BILD_ENDUNGEN.has(ext)) {
      nichtUnterstuetzt.add(datei);
      return text || path.posix.basename(datei);
    }
    const name = bildName(datei);
    if (eigeneZeile) return `{{medien:${name}${text ? '|' + text.replace(/[{}|]/g, '') : ''}}}`;
    return `![${text ?? ''}](${bildUrl(name)})`;
  };

  md = ausserhalbCode(md, (t) => {
    t = t.replace(/%%[\s\S]*?%%/g, '');
    // eingebettete Wikilinks: ![[bild.png]], ![[bild.png|300]], ![[bild.png|Text]], ![[Notiz]]
    t = t.replace(/^([ \t]*)!\[\[([^\]]+?)\]\][ \t]*$|!\[\[([^\]]+?)\]\]/gm, (m, einzug, zeile, inline) => {
      const inhalt = (zeile ?? inline).replace(/\\\|/g, '|');
      const [ziel, ...rest] = inhalt.split('|');
      const text = rest.join('|').trim();
      const beschriftung = /^\d+(x\d+)?$/.test(text) ? '' : text; // Größenangabe fällt weg
      const r = einbetten(ziel, beschriftung, zeile !== undefined);
      if (r !== null) return (einzug ?? '') + r;
      return (einzug ?? '') + link(ziel, beschriftung || undefined);
    });
    // Markdown-Bilder: ![Text](pfad)
    t = t.replace(/^([ \t]*)!\[([^\]]*)\]\(<?([^)>]+?)>?\)[ \t]*$|!\[([^\]]*)\]\(<?([^)>]+?)>?\)/gm, (m, einzug, zText, zZiel, iText, iZiel) => {
      const ziel = (zZiel ?? iZiel).replace(/\s+"[^"]*"$/, '');
      if (/^[a-z]+:/i.test(ziel)) return m; // http, data …
      const r = einbetten(ziel, zText ?? iText ?? '', zZiel !== undefined);
      if (r !== null) return (einzug ?? '') + r;
      toteLinks.push({ notiz: n.rel, ziel });
      return (einzug ?? '') + ((zText ?? iText) || path.posix.basename(ziel));
    });
    // Wikilinks: [[Notiz]], [[Notiz|Text]], [[Notiz#Abschnitt]]
    t = t.replace(/\[\[([^\]]+?)\]\]/g, (m, inhalt) => {
      const [ziel, ...rest] = inhalt.replace(/\\\|/g, '|').split('|');
      return link(ziel, rest.length ? rest.join('|').trim() : undefined);
    });
    // Markdown-Links auf Notizen: [Text](Notiz.md)
    t = t.replace(/(?<!!)\[([^\]]+)\]\(<?([^)>]+?\.md(?:#[^)>]*)?)>?\)/gi, (m, text, ziel) => (/^[a-z]+:/i.test(ziel) ? m : link(ziel, text)));
    return t;
  });
  return md.replace(/\n{3,}/g, '\n\n').trim();
}

for (const n of notizen) n.neuerText = textUmschreiben(n);

// ---------- Schreiben ----------

const root = worldDir(welt);
await fs.mkdir(root, { recursive: true });
const vorhanden = new Map((await loadWorld(welt)).cards.map((c) => [klein(c.meta.titel), c]));
let neu = 0;
let ersetzt = 0;
let schonDa = 0;
const fehler = [];
for (const n of notizen) {
  const alt = vorhanden.get(klein(n.name));
  if (alt && !ERSETZEN) {
    schonDa++;
    continue;
  }
  const meta = normalizeMeta({
    titel: n.name,
    typ: n.typ,
    tags: n.tags,
    aliase: n.aliase,
    ...(n.eigenschaften.length ? { eigenschaften: n.eigenschaften } : {}),
  });
  try {
    await saveCard(welt, { id: alt?.id, ordner: n.ordner, meta, text: n.neuerText });
    alt ? ersetzt++ : neu++;
  } catch (err) {
    fehler.push({ rel: n.rel, grund: err.message });
  }
}

const bilderDir = path.join(root, '.bilder');
await fs.mkdir(bilderDir, { recursive: true });
for (const [rel, name] of benutzteDateien) {
  // Zählt zum Speicherplatz des Besitzers (P27); ist er voll, bricht der Import mit der Meldung ab
  const { size } = await fs.stat(dateien.get(rel));
  const platz = await reservieren(worldDir(welt), size, 'upload');
  await fs.copyFile(dateien.get(rel), path.join(bilderDir, name));
  platz.fertig(size);
}
verbrauchVeraltet(welt);

// ---------- Bericht ----------

for (const rel of dateien.keys()) {
  if (benutzteDateien.has(rel)) continue;
  const ext = path.posix.extname(rel).slice(1).toLowerCase();
  uebersprungen.push({ rel, grund: nichtUnterstuetzt.has(rel) ? 'Dateiart nicht unterstützt' : BILD_ENDUNGEN.has(ext) ? 'nicht verwendet' : 'keine Notiz' });
}
for (const f of fehler) uebersprungen.push(f);

console.log(`Welt „${welt}“ in ${path.join(DATA_DIR, welt)}`);
console.log(`  Karten: ${neu} neu, ${ersetzt} ersetzt, ${schonDa} übersprungen (gab es schon)`);
console.log(`  Bilder/Medien: ${benutzteDateien.size} nach .bilder kopiert`);
console.log(`  Ordner: ${new Set(notizen.map((n) => n.ordner).filter(Boolean)).size}`);
if (doppelt.size) console.log(`  ! Mehrere Notizen gleichen Namens (Links gehen auf die erste): ${[...doppelt].join(', ')}`);
console.log(`  Übersprungene Dateien: ${uebersprungen.length}`);
for (const u of uebersprungen) console.log(`    - ${u.rel} (${u.grund})`);
console.log(`  Tote Links (als Text stehen gelassen): ${toteLinks.length}`);
for (const t of toteLinks) console.log(`    - ${t.notiz}: ${t.ziel}`);
