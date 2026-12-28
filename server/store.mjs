// Speicher: eine Welt ist ein Ordner, eine Card ist eine Markdown-Datei mit YAML-Frontmatter.
import fs from 'node:fs/promises';
import path from 'node:path';
import YAML from 'yaml';
import { schreibeDatei } from './dateien.mjs';
import { DATA_DIR, HttpError } from './basis.mjs';
import { belegung, grenzenDerWelt, ordnerBuchen, platzFuerExport, stromSpeichern } from './verbrauch.mjs';
import { jsonAufwand } from './rumpf.mjs';
import { inPapierkorb } from './arbeitsflaeche.mjs';
import { fuerSpielerVerborgen } from '../src/sichtbarkeit.mjs';
import { vorSpeichern, verlaufUmziehen } from './versionen.mjs';

export { DATA_DIR, HttpError };
export const TRASH = '.papierkorb';

export function slugify(s) {
  return (
    String(s)
      .toLowerCase()
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/ß/g, 'ss')
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'card'
  );
}

/** Slug als Dateiname: „con.md“ oder „aux.md“ ließen sich unter Windows weder öffnen noch löschen (P33) */
export function dateiSlug(titel) {
  const s = slugify(titel);
  return /^(con|prn|aux|nul|com\d|lpt\d)$/.test(s) ? `${s}-karte` : s;
}

/** Prüft einen relativen Pfad (Ordner oder Card-ID) und gibt ihn in POSIX-Form zurück. */
export function cleanRel(rel, { allowEmpty = false } = {}) {
  const parts = String(rel ?? '')
    .replace(/\\/g, '/')
    .split('/')
    .map((p) => p.trim())
    .filter(Boolean);
  if (!allowEmpty && parts.length === 0) throw new HttpError(400, 'Leerer Pfad');
  for (const p of parts) {
    if (p === '..' || p.startsWith('.') || /[<>:"|?*\x00-\x1f]/.test(p)) {
      throw new HttpError(400, `Ungültiger Pfadteil: ${p}`);
    }
  }
  return parts.join('/');
}

/** Ordner einer Welt. Nur die genaue Schreibweise gilt: Rechte, Sperren und Warteschlangen hängen am Namen (P28). */
export function worldDir(world) {
  const name = cleanRel(world);
  if (name !== world || name.includes('/')) throw new HttpError(400, 'Ungültiger Weltname');
  return path.join(DATA_DIR, name);
}

/** Gibt es die Welt unter genau diesem Namen? Windows und macOS öffnen denselben Ordner auch unter „WELT“ oder „Welt.“ (P28). */
export const weltDa = async (world) => typeof world === 'string' && (await listWorlds()).includes(world);

export async function exists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

export function parseCard(raw) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { meta: {}, text: raw.trim() };
  let meta = {};
  try {
    // Doppelte Schlüssel sucht das Paket mit quadratischem Aufwand; ohne die Prüfung gilt der letzte (P28)
    meta = YAML.parse(m[1], { uniqueKeys: false }) || {};
    if (typeof meta !== 'object' || Array.isArray(meta)) meta = {};
  } catch {
    meta = {};
  }
  return { meta, text: m[2].trim() };
}

const TYP_ALT = { person: 'charakter', gruppe: 'fraktion' };

/** Bringt Karten aus älteren Versionen auf das aktuelle Format (Typen, Eigenschaften). */
export function normalizeMeta(meta) {
  const m = { ...meta };
  if (TYP_ALT[m.typ]) m.typ = TYP_ALT[m.typ];
  if (!m.typ) m.typ = 'notiz';
  const eig = Array.isArray(m.eigenschaften) ? m.eigenschaften.filter((e) => e && typeof e === 'object') : [];
  const add = (name, art, wert, verweisTyp) => {
    if (wert === undefined || wert === null || wert === '') return;
    if (eig.some((e) => e.name === name)) return;
    const w = art === 'verweis' ? (Array.isArray(wert) ? wert : String(wert).split(/\s\/\s/).map((x) => x.trim())) : String(wert);
    eig.push({ name, art, wert: w, ...(verweisTyp ? { verweisTyp } : {}) });
  };
  add('Liegt in', 'verweis', m.liegt_in, 'ort');
  add('Besitzer', 'verweis', m.besitzer);
  add('Datum', 'datum', m.datum);
  delete m.liegt_in;
  delete m.besitzer;
  delete m.datum;
  if (eig.length) m.eigenschaften = eig;
  else delete m.eigenschaften;
  return m;
}

export function serializeCard(meta, text) {
  const clean = {};
  for (const [k, v] of Object.entries(meta)) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v) && v.length === 0) continue;
    clean[k] = v;
  }
  return `---\n${YAML.stringify(clean)}---\n\n${(text || '').trim()}\n`;
}

export async function listWorlds() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const entries = await fs.readdir(DATA_DIR, { withFileTypes: true });
  return entries.filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => e.name).sort();
}

export async function createWorld(name) {
  const dir = worldDir(cleanRel(name));
  if (await exists(dir)) throw new HttpError(409, 'Diese Welt gibt es schon');
  await fs.mkdir(dir, { recursive: true });
  return path.basename(dir);
}

/** So viel Text (Karten und Dokumente) darf eine Welt eines begrenzten Kontos haben: Beim Öffnen liegt alles im Arbeitsspeicher (P28) */
export const WELT_TEXT_MAX = 64 * 1024 * 1024;
/** … und so viel Arbeitsspeicher dürfen ihre Dokumente nach dem Einlesen ungefähr belegen */
const WELT_SPEICHER_MAX = 300 * 1024 * 1024;
/** Angaben im Kopf einer Karte zu lesen dauert viel länger als Text und zählt darum mehrfach */
const KOPF_GEWICHT = 16;
/** So oft wird dieselbe Welt höchstens zugleich gelesen; weitere warten */
const ZUGLEICH = 3;
const lesende = new Map(); // Ordner → { laufend, warten: [] }
/** Dokumentliste aus `loadWorld` → Welt (für das Rechenkonto in kartensicht.mjs) */
const herkunft = new WeakMap();
export const weltDerDokumente = (dokumente) => herkunft.get(dokumente);

export async function loadWorld(world) {
  const root = worldDir(world);
  let l = lesende.get(root);
  if (!l) lesende.set(root, (l = { laufend: 0, warten: [] }));
  if (l.laufend >= ZUGLEICH) await new Promise((r) => l.warten.push(r)); // der Platz wird direkt weitergereicht
  else l.laufend++;
  try {
    return await weltLesen(world, root);
  } finally {
    const naechster = l.warten.shift();
    if (naechster) naechster();
    else if (!--l.laufend) lesende.delete(root);
  }
}

async function weltLesen(world, root) {
  if (!(await exists(root))) throw new HttpError(404, 'Welt nicht gefunden');
  const max = ((await grenzenDerWelt(world))?.speicher ?? null) === null ? Infinity : WELT_TEXT_MAX;
  let zeichen = 0;
  let speicher = 0;
  const zuViel = () => new HttpError(413, 'Diese Welt enthält zu viel Text und lässt sich nicht mehr öffnen. Der Besitzer kann sie auf der Kontoseite herunterladen; bitte an den Betreiber wenden.');
  const lesen = async (rel) => {
    const datei = path.join(root, rel);
    if (max === Infinity) return fs.readFile(datei, 'utf8');
    if ((zeichen += (await fs.stat(datei)).size) > max) throw zuViel();
    const roh = await fs.readFile(datei);
    if (rel.endsWith(DOK_ENDUNG)) {
      if ((speicher += jsonAufwand(roh).speicher) > WELT_SPEICHER_MAX) throw zuViel();
    } else if (roh.subarray(0, 3).toString() === '---' && (zeichen += Math.max(0, roh.indexOf('\n---', 3)) * KOPF_GEWICHT) > max) throw zuViel();
    return roh.toString('utf8');
  };
  const ordner = [];
  const cards = [];
  const dokumente = [];
  async function walk(rel) {
    const entries = await fs.readdir(path.join(root, rel), { withFileTypes: true });
    for (const e of entries) {
      if (e.name.startsWith('.')) continue;
      const childRel = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        ordner.push(childRel);
        await walk(childRel);
      } else if (e.isFile() && e.name.toLowerCase().endsWith('.md')) {
        const raw = await lesen(childRel);
        const parsed = parseCard(raw);
        const meta = normalizeMeta(parsed.meta);
        const text = parsed.text;
        if (!meta.titel) meta.titel = e.name.replace(/\.md$/i, '');
        cards.push({ id: childRel.replace(/\.md$/i, ''), ordner: rel, meta, text });
      } else if (e.isFile() && e.name.endsWith(DOK_ENDUNG)) {
        const roh = await lesen(childRel);
        try {
          const j = JSON.parse(roh);
          dokumente.push({
            id: childRel.slice(0, -DOK_ENDUNG.length),
            ordner: rel,
            art: j.art,
            titel: j.titel || e.name.slice(0, -DOK_ENDUNG.length),
            daten: j.daten ?? {},
            ...(j.angeheftet ? { angeheftet: true } : {}),
            ...(j.verborgen ? { verborgen: true } : {}),
          });
        } catch {
          /* beschädigtes Dokument überspringen */
        }
      }
    }
  }
  await walk('');
  ordner.sort((a, b) => a.localeCompare(b, 'de'));
  herkunft.set(dokumente, world);
  return { ordner, cards, dokumente };
}

export async function createFolder(world, pfad) {
  const root = worldDir(world);
  const rel = cleanRel(pfad);
  await ordnerBuchen(world, () => fs.mkdir(path.join(root, rel), { recursive: true }));
  return rel;
}

const kartenSchlangen = new Map(); // Welt → Ende der letzten Änderung an einer Karte
/**
 * Lesen, Ändern und Speichern einer Karte je Welt nacheinander, sonst ginge eine gleichzeitige Änderung verloren (P30).
 * Nicht verschachteln: Der innere Aufruf würde ewig warten.
 */
export function kartenNacheinander(world, fn) {
  const lauf = (kartenSchlangen.get(world) ?? Promise.resolve()).then(fn, fn);
  const ende = lauf.then(
    () => {},
    () => {},
  );
  kartenSchlangen.set(world, ende);
  void ende.then(() => kartenSchlangen.get(world) === ende && kartenSchlangen.delete(world));
  return lauf;
}

/** Größte Angaben (Frontmatter) einer Karte in Zeichen, so wie sie in der Datei stehen */
const META_MAX = 128 * 1024;

/**
 * Legt eine Card an oder aktualisiert sie. Ändern sich Titel oder Ordner, wird die Datei verschoben.
 * Die bisherige Fassung kommt in den Versionsverlauf (P11, `versionErzwingen` beim Wiederherstellen).
 */
export async function saveCard(world, card, { versionErzwingen = false } = {}) {
  const root = worldDir(world);
  if (!(await exists(root))) throw new HttpError(404, 'Welt nicht gefunden');
  const meta = normalizeMeta(card.meta || {});
  const text = typeof card.text === 'string' ? card.text : '';
  // Die Angaben liest YAML bei jedem Öffnen der Welt; das ist viel langsamer als Text (P28)
  const zuUmfangreich = () => new HttpError(413, 'Die Angaben dieser Karte sind zu umfangreich. Längere Texte gehören in den Kartentext.');
  if (JSON.stringify(meta).length > META_MAX) throw zuUmfangreich();
  meta.titel = String(meta.titel || '').trim();
  if (!meta.titel) throw new HttpError(400, 'Titel fehlt');
  const ordner = cleanRel(card.ordner, { allowEmpty: true });
  const oldId = card.id ? cleanRel(card.id) : null;
  // P7: Tag, an dem eine bisher verborgene Karte für Spieler sichtbar wird („Was die Gruppe weiß“)
  if (oldId && !fuerSpielerVerborgen(meta)) {
    const vorher = await fs.readFile(path.join(root, `${oldId}.md`), 'utf8').then((r) => parseCard(r).meta, () => null);
    if (vorher && fuerSpielerVerborgen(vorher)) meta.freigegeben = new Date().toISOString().slice(0, 10);
  }

  const base = dateiSlug(meta.titel);
  let newId = ordner ? `${ordner}/${base}` : base;
  if (newId !== oldId) {
    let n = 2;
    // Bei mehreren Karten gleichen Titels behält „name-2“ seine Kennung
    while (newId !== oldId && (await exists(path.join(root, `${newId}.md`)))) {
      newId = ordner ? `${ordner}/${base}-${n}` : `${base}-${n}`;
      n++;
    }
  }
  const target = path.join(root, `${newId}.md`);
  const inhalt = serializeCard(meta, text);
  if (inhalt.length - text.trim().length > META_MAX) throw zuUmfangreich(); // tief Verschachteltes wächst durch die Einrückung
  await vorSpeichern(world, 'karte', oldId, inhalt, { erzwingen: versionErzwingen });
  await fs.mkdir(path.dirname(target), { recursive: true });
  await schreibeDatei(target, inhalt, { ersetzt: oldId && oldId !== newId ? path.join(root, `${oldId}.md`) : undefined });
  if (oldId && oldId !== newId) {
    await fs.rm(path.join(root, `${oldId}.md`), { force: true });
    await verlaufUmziehen(world, 'karte', oldId, newId);
  }
  return { id: newId, ordner, meta, text: text.trim() };
}

// ---------- Werkzeug-Dokumente (Beziehungsbaum, Zeitstrahl, ...) ----------

export const DOK_ENDUNG = '.wb.json';

/** Dateiinhalt eines Dokuments: eingerückt, große ohne Einrückung (tief verschachtelt würde sie die Datei vervielfachen, P28) */
function dokText(j) {
  const knapp = JSON.stringify(j);
  return knapp.length > 2 * 1024 * 1024 ? knapp : JSON.stringify(j, null, 1);
}

/** Legt ein Werkzeug-Dokument an oder aktualisiert es (Datei <titel>.wb.json); vorige Fassung → Versionsverlauf. */
export async function saveDokument(world, dok, { versionErzwingen = false } = {}) {
  const root = worldDir(world);
  if (!(await exists(root))) throw new HttpError(404, 'Welt nicht gefunden');
  const titel = String(dok.titel || '').trim();
  if (!titel) throw new HttpError(400, 'Titel fehlt');
  if (!dok.art || typeof dok.art !== 'string') throw new HttpError(400, 'Art fehlt');
  const ordner = cleanRel(dok.ordner, { allowEmpty: true });
  const oldId = dok.id ? cleanRel(dok.id) : null;
  const base = slugify(titel);
  let newId = ordner ? `${ordner}/${base}` : base;
  if (newId !== oldId) {
    let n = 2;
    while (await exists(path.join(root, newId + DOK_ENDUNG))) {
      newId = ordner ? `${ordner}/${base}-${n}` : `${base}-${n}`;
      n++;
    }
  }
  const target = path.join(root, newId + DOK_ENDUNG);
  await fs.mkdir(path.dirname(target), { recursive: true });
  const merker = { ...(dok.angeheftet ? { angeheftet: true } : {}), ...(dok.verborgen ? { verborgen: true } : {}) };
  const inhalt = dokText({ art: dok.art, titel, ...merker, daten: dok.daten ?? {} });
  await vorSpeichern(world, 'dokument', oldId, inhalt, { erzwingen: versionErzwingen });
  await schreibeDatei(target, inhalt, { ersetzt: oldId && oldId !== newId ? path.join(root, oldId + DOK_ENDUNG) : undefined });
  if (oldId && oldId !== newId) {
    await fs.rm(path.join(root, oldId + DOK_ENDUNG), { force: true });
    await verlaufUmziehen(world, 'dokument', oldId, newId);
    await tischUmziehen(world, (id) => (id === oldId ? newId : id));
    await zieleUmziehen(world, (id) => (id === oldId ? newId : id));
  }
  return { id: newId, ordner, art: dok.art, titel, ...merker, daten: dok.daten ?? {} };
}

export async function deleteDokument(world, id) {
  const root = worldDir(world);
  const rel = cleanRel(id);
  const src = path.join(root, rel + DOK_ENDUNG);
  if (!(await exists(src))) throw new HttpError(404, 'Dokument nicht gefunden');
  return inPapierkorb(world, rel + DOK_ENDUNG);
}

// ---------- Bilder ----------

const BILD_TYPEN = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
export const BILD_MIME = Object.fromEntries(Object.entries(BILD_TYPEN).map(([m, e]) => [e, m]));

let letzterStempel = 0;
/** Zeitstempel für Dateinamen, auch bei gleichzeitigen Uploads nie doppelt */
export const zeitStempel = () => (letzterStempel = Math.max(letzterStempel + 1, Date.now()));

/** Speichert ein Bild aus einer data:-URL im Ordner .bilder der Welt und gibt den Dateinamen zurück. */
export async function saveImage(world, name, dataUrl) {
  const root = worldDir(world);
  const m = String(dataUrl || '').match(/^data:([\w/+.-]+);base64,(.+)$/);
  if (!m || !BILD_TYPEN[m[1]]) throw new HttpError(400, 'Nur PNG, JPG, WEBP oder GIF');
  const datei = `${zeitStempel()}-${slugify(String(name || 'bild').replace(/\.[^.]+$/, ''))}.${BILD_TYPEN[m[1]]}`;
  const dir = path.join(root, '.bilder');
  await fs.mkdir(dir, { recursive: true });
  await schreibeDatei(path.join(dir, datei), Buffer.from(m[2], 'base64'));
  return datei;
}

// ---------- Video und Ton (liegen mit im Ordner .bilder) ----------

/** Erlaubte Endungen für Video und Ton; die Endungen passen zu medienArt() in src/bloecke.ts. */
export const MEDIEN_MIME = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  ogv: 'video/ogg',
  mov: 'video/quicktime',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  flac: 'audio/flac',
};
const ENDUNG = new RegExp(`\\.(?:${[...Object.keys(BILD_MIME), 'jpeg', ...Object.keys(MEDIEN_MIME)].join('|')})`, 'giu');
/** Namen von Bild- und Tondateien, die in einem Text vorkommen. Wort für Wort, damit die Laufzeit mit der Länge nur mitwächst (P28). */
export function medienNamen(text, menge = new Set()) {
  for (const [wort] of text.matchAll(/[\p{L}\p{N}_.%-]+/gu)) {
    let ende = 0;
    for (const m of wort.matchAll(ENDUNG)) if (m.index) ende = m.index + m[0].length;
    if (!ende) continue;
    const name = wort.slice(0, ende);
    menge.add(name);
    try {
      menge.add(decodeURIComponent(name));
    } catch {
      /* kein kodierter Name */
    }
  }
  return menge;
}
/** Größte erlaubte Video-/Tondatei */
export const MEDIEN_MAX = 200 * 1024 * 1024;

/**
 * Speichert eine Video- oder Tondatei aus dem Rohdaten-Strom der Anfrage. Die Art wird an der Endung des
 * Dateinamens erkannt (Browser melden etwa bei .wav/.m4a/.flac uneinheitliche MIME-Typen).
 */
export async function saveMedium(world, name, strom) {
  const root = worldDir(world);
  if (!(await exists(root))) throw new HttpError(404, 'Welt nicht gefunden');
  const roh = String(name || '');
  const ext = path.extname(roh).slice(1).toLowerCase();
  if (!MEDIEN_MIME[ext]) throw new HttpError(400, 'Nur MP4, WEBM, OGV, MOV, MP3, OGG, OGA, WAV, M4A oder FLAC');
  const datei = `${zeitStempel()}-${slugify(roh.replace(/\.[^.]+$/, '') || 'medium')}.${ext}`;
  await stromSpeichern(world, path.join(root, '.bilder'), datei, strom, { max: MEDIEN_MAX });
  return datei;
}

/** Pfad, MIME-Typ und Größe einer Datei aus .bilder (Bild, Video oder Ton) – zum Ausliefern mit Range. */
export async function mediumInfo(world, datei) {
  const name = cleanRel(datei);
  if (name.includes('/')) throw new HttpError(400, 'Ungültiger Dateiname');
  const ext = path.extname(name).slice(1).toLowerCase();
  const mime = BILD_MIME[ext] || MEDIEN_MIME[ext];
  if (!mime) throw new HttpError(400, 'Kein Bild, Video oder Ton');
  const pfad = path.join(worldDir(world), '.bilder', name);
  try {
    const st = await fs.stat(pfad);
    if (!st.isFile()) throw new Error();
    return { pfad, mime, groesse: st.size };
  } catch {
    throw new HttpError(404, 'Datei nicht gefunden');
  }
}

// ---------- Eigene Vorlagen ----------

/** Alle Vorlagen einer Welt zusammen: Die Liste liefert sie vollständig */
const VORLAGEN_MAX = 10 * 1024 * 1024;
const vorlagenGroesse = async (dir, ausser) => {
  let summe = 0;
  for (const f of await fs.readdir(dir)) if (f.endsWith('.json') && f !== ausser) summe += (await fs.stat(path.join(dir, f)).catch(() => null))?.size ?? 0;
  return summe;
};

export async function listTemplates(world) {
  const dir = path.join(worldDir(world), '.vorlagen');
  if (!(await exists(dir))) return [];
  if ((await vorlagenGroesse(dir)) > 2 * VORLAGEN_MAX) throw new HttpError(413, 'Die Vorlagen dieser Welt sind zusammen zu groß.');
  const out = [];
  for (const f of await fs.readdir(dir)) {
    if (!f.endsWith('.json')) continue;
    try {
      out.push({ ...JSON.parse(await fs.readFile(path.join(dir, f), 'utf8')), id: f.replace(/\.json$/, '') });
    } catch {
      /* kaputte Datei überspringen */
    }
  }
  return out.sort((a, b) => String(a.name).localeCompare(String(b.name), 'de'));
}

export async function saveTemplate(world, vorlage) {
  if (!vorlage?.name) throw new HttpError(400, 'Name fehlt');
  const dir = path.join(worldDir(world), '.vorlagen');
  await fs.mkdir(dir, { recursive: true });
  const id = vorlage.id ? cleanRel(vorlage.id) : slugify(vorlage.name);
  if (id.includes('/')) throw new HttpError(400, 'Ungültige ID');
  const { id: _weg, ...rest } = vorlage;
  const inhalt = JSON.stringify(rest, null, 2);
  if (inhalt.length + (await vorlagenGroesse(dir, `${id}.json`)) > VORLAGEN_MAX) throw new HttpError(413, 'Alle Vorlagen einer Welt zusammen dürfen höchstens 10 MB groß sein. Bitte alte Vorlagen löschen.');
  await schreibeDatei(path.join(dir, `${id}.json`), inhalt);
  return { ...rest, id };
}

export async function deleteTemplate(world, id) {
  const name = cleanRel(id);
  if (name.includes('/')) throw new HttpError(400, 'Ungültige ID');
  await fs.rm(path.join(worldDir(world), '.vorlagen', `${name}.json`), { force: true });
}

/** Löscht nicht endgültig, sondern verschiebt in den Papierkorb der Welt. */
export async function deleteCard(world, id) {
  const root = worldDir(world);
  const rel = cleanRel(id);
  const src = path.join(root, `${rel}.md`);
  if (!(await exists(src))) throw new HttpError(404, 'Card nicht gefunden');
  return inPapierkorb(world, `${rel}.md`);
}

// ---------- Eigene Kartentypen (Datei .typen.json der Welt) ----------

export async function listTypes(world) {
  try {
    const j = JSON.parse(await fs.readFile(path.join(worldDir(world), '.typen.json'), 'utf8'));
    return Array.isArray(j) ? j : [];
  } catch {
    return [];
  }
}

/** Bringt eine Liste eigener Typen in Form: gültige, eindeutige Kennungen, nur Text */
export function typenSauber(typen) {
  const ids = new Set();
  const sauber = [];
  for (const t of typen) {
    const label = String(t?.label || '').trim();
    if (!label) continue;
    let id = String(t.id || '').trim() || 'eigen-' + slugify(label);
    if (!/^[a-z0-9-]+$/.test(id)) id = 'eigen-' + slugify(id);
    while (ids.has(id)) id += '-2';
    ids.add(id);
    const untertypen = (Array.isArray(t.untertypen) ? t.untertypen : [])
      .map((u) => String(u).trim())
      .filter(Boolean);
    sauber.push({ id, label, icon: String(t.icon || '').trim() || '🔖', untertypen });
  }
  return sauber;
}

/** Ersetzt die Liste der eigenen Typen: [{ id, label, icon, untertypen }] */
export async function saveTypes(world, typen) {
  const root = worldDir(world);
  if (!(await exists(root))) throw new HttpError(404, 'Welt nicht gefunden');
  if (!Array.isArray(typen)) throw new HttpError(400, 'Liste erwartet');
  const sauber = typenSauber(typen);
  await schreibeDatei(path.join(root, '.typen.json'), JSON.stringify(sauber, null, 2));
  return sauber;
}

// ---------- Statischer Wiki-Export ----------

/** Seiten je Export; jede belegt auf dem Datenträger mindestens einen Block */
const EXPORT_SEITEN_MAX = 20_000;

/** Schreibt die im Browser erzeugten Seiten in <Daten>/.export/<Welt>/ und kopiert die benutzten Bilder. */
export async function exportWiki(world, dateien, bilder) {
  const root = worldDir(world);
  if (!(await exists(root))) throw new HttpError(404, 'Welt nicht gefunden');
  if (!dateien || typeof dateien !== 'object') throw new HttpError(400, 'Keine Dateien');
  if (Object.keys(dateien).length > EXPORT_SEITEN_MAX) throw new HttpError(413, 'Diese Welt hat zu viele Seiten für einen Export.');
  await platzFuerExport(Object.values(dateien).reduce((s, t) => s + belegung(String(t).length), 0));
  const ziel = path.join(DATA_DIR, '.export', path.basename(root));
  await fs.rm(ziel, { recursive: true, force: true });
  await fs.mkdir(ziel, { recursive: true });
  for (const [rel, inhalt] of Object.entries(dateien)) {
    const sauber = cleanRel(rel);
    if (!/\.(html|css|js)$/.test(sauber)) throw new HttpError(400, `Ungültige Datei: ${rel}`);
    const datei = path.join(ziel, sauber);
    await fs.mkdir(path.dirname(datei), { recursive: true });
    await fs.writeFile(datei, String(inhalt), 'utf8');
  }
  const bildZiel = path.join(ziel, 'bilder');
  for (const b of new Set(Array.isArray(bilder) ? bilder : [])) {
    const name = cleanRel(b);
    if (name.includes('/')) continue;
    try {
      await fs.mkdir(bildZiel, { recursive: true });
      const [von, nach] = [path.join(root, '.bilder', name), path.join(bildZiel, name)];
      // Zweiter Name für dieselbe Datei statt einer Kopie, sonst belegte ein Export den Platz aller Bilder noch einmal.
      // Bilder werden nie an Ort und Stelle geändert. Dateisysteme ohne Verknüpfungen bekommen eine Kopie.
      await fs.link(von, nach).catch(async (err) => {
        if (err.code === 'ENOENT' || err.code === 'EEXIST') throw err;
        await platzFuerExport((await fs.stat(von)).size);
        await fs.copyFile(von, nach);
      });
    } catch (err) {
      if (err instanceof HttpError) throw err;
      /* fehlendes Bild überspringen */
    }
  }
  return ziel;
}

// ---------- Spieltisch: welche Karte die Spielleitung gerade zeigt (Datei .tisch.json) ----------

const TISCH = '.tisch.json';

/** { gezeigt: Dok-ID | null, seit?: Zeitstempel } – fehlt die Datei, wird nichts gezeigt. */
export async function tischLesen(world) {
  try {
    const j = JSON.parse(await fs.readFile(path.join(worldDir(world), TISCH), 'utf8'));
    return typeof j?.gezeigt === 'string' && j.gezeigt ? { gezeigt: j.gezeigt, seit: Number(j.seit) || 0 } : { gezeigt: null };
  } catch {
    return { gezeigt: null };
  }
}

/** Zeigt ein Werkzeug-Dokument am Spieltisch (oder nichts bei null). */
export async function tischSchreiben(world, gezeigt) {
  const root = worldDir(world);
  if (!(await exists(root))) throw new HttpError(404, 'Welt nicht gefunden');
  const t = gezeigt ? { gezeigt: cleanRel(String(gezeigt)), seit: Date.now() } : { gezeigt: null };
  if (t.gezeigt && !(await exists(path.join(root, t.gezeigt + DOK_ENDUNG)))) throw new HttpError(404, 'Dokument nicht gefunden');
  await schreibeDatei(path.join(root, TISCH), JSON.stringify(t) + '\n');
  return t;
}

/** Nach Umbenennen/Verschieben: `ziel` verschachtelter Karten (N6, Pins/Zonen/Regionen) nachziehen. */
export async function zieleUmziehen(world, wechsel) {
  const root = worldDir(world);
  const { dokumente } = await loadWorld(world);
  for (const d of dokumente) {
    if (d.art !== 'bildkarte' && d.art !== 'kartenmaler') continue;
    let geaendert = false;
    const daten = { ...d.daten };
    for (const k of ['pins', 'zonen', 'regionen']) {
      if (!Array.isArray(daten[k])) continue;
      daten[k] = daten[k].map((m) => {
        const neu = m && typeof m.ziel === 'string' ? wechsel(m.ziel) : undefined;
        if (neu === undefined || neu === m.ziel) return m;
        geaendert = true;
        return { ...m, ziel: neu };
      });
    }
    if (!geaendert) continue;
    const datei = path.join(root, d.id + DOK_ENDUNG);
    const j = JSON.parse(await fs.readFile(datei, 'utf8'));
    await schreibeDatei(datei, dokText({ ...j, daten }));
  }
}

/** Nach Umbenennen/Verschieben eines Dokuments oder Ordners: gezeigte ID nachziehen. */
export async function tischUmziehen(world, wechsel) {
  const t = await tischLesen(world);
  if (!t.gezeigt) return;
  const neu = wechsel(t.gezeigt);
  if (neu !== t.gezeigt) await schreibeDatei(path.join(worldDir(world), TISCH), JSON.stringify({ ...t, gezeigt: neu }) + '\n');
}
