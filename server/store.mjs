// Speicher: eine Welt ist ein Ordner, eine Card ist eine Markdown-Datei mit YAML-Frontmatter.
import fs from 'node:fs/promises';
import path from 'node:path';
import YAML from 'yaml';

export const DATA_DIR = path.resolve(process.env.WELTENBUCH_DATA || 'welten');
const TRASH = '.papierkorb';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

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

/** Prüft einen relativen Pfad (Ordner oder Card-ID) und gibt ihn in POSIX-Form zurück. */
function cleanRel(rel, { allowEmpty = false } = {}) {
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

function worldDir(world) {
  const name = cleanRel(world);
  if (name.includes('/')) throw new HttpError(400, 'Ungültiger Weltname');
  return path.join(DATA_DIR, name);
}

async function exists(p) {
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
    meta = YAML.parse(m[1]) || {};
  } catch {
    meta = {};
  }
  return { meta, text: m[2].trim() };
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
  const dir = worldDir(name);
  if (await exists(dir)) throw new HttpError(409, 'Diese Welt gibt es schon');
  await fs.mkdir(dir, { recursive: true });
  return path.basename(dir);
}

export async function loadWorld(world) {
  const root = worldDir(world);
  if (!(await exists(root))) throw new HttpError(404, 'Welt nicht gefunden');
  const ordner = [];
  const cards = [];
  async function walk(rel) {
    const entries = await fs.readdir(path.join(root, rel), { withFileTypes: true });
    for (const e of entries) {
      if (e.name.startsWith('.')) continue;
      const childRel = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        ordner.push(childRel);
        await walk(childRel);
      } else if (e.isFile() && e.name.toLowerCase().endsWith('.md')) {
        const raw = await fs.readFile(path.join(root, childRel), 'utf8');
        const { meta, text } = parseCard(raw);
        if (!meta.titel) meta.titel = e.name.replace(/\.md$/i, '');
        if (!meta.typ) meta.typ = 'notiz';
        cards.push({ id: childRel.replace(/\.md$/i, ''), ordner: rel, meta, text });
      }
    }
  }
  await walk('');
  ordner.sort((a, b) => a.localeCompare(b, 'de'));
  return { ordner, cards };
}

export async function createFolder(world, pfad) {
  const root = worldDir(world);
  const rel = cleanRel(pfad);
  await fs.mkdir(path.join(root, rel), { recursive: true });
  return rel;
}

/** Legt eine Card an oder aktualisiert sie. Ändern sich Titel oder Ordner, wird die Datei verschoben. */
export async function saveCard(world, card) {
  const root = worldDir(world);
  if (!(await exists(root))) throw new HttpError(404, 'Welt nicht gefunden');
  const meta = { ...(card.meta || {}) };
  meta.titel = String(meta.titel || '').trim();
  if (!meta.titel) throw new HttpError(400, 'Titel fehlt');
  const ordner = cleanRel(card.ordner, { allowEmpty: true });
  const oldId = card.id ? cleanRel(card.id) : null;

  const base = slugify(meta.titel);
  let newId = ordner ? `${ordner}/${base}` : base;
  if (newId !== oldId) {
    let n = 2;
    while (await exists(path.join(root, `${newId}.md`))) {
      newId = ordner ? `${ordner}/${base}-${n}` : `${base}-${n}`;
      n++;
    }
  }
  const target = path.join(root, `${newId}.md`);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, serializeCard(meta, card.text), 'utf8');
  if (oldId && oldId !== newId) {
    await fs.rm(path.join(root, `${oldId}.md`), { force: true });
  }
  return { id: newId, ordner, meta, text: (card.text || '').trim() };
}

/** Löscht nicht endgültig, sondern verschiebt in den Papierkorb der Welt. */
export async function deleteCard(world, id) {
  const root = worldDir(world);
  const rel = cleanRel(id);
  const src = path.join(root, `${rel}.md`);
  if (!(await exists(src))) throw new HttpError(404, 'Card nicht gefunden');
  const trash = path.join(root, TRASH);
  await fs.mkdir(trash, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  await fs.rename(src, path.join(trash, `${stamp}_${rel.replace(/\//g, '__')}.md`));
}
