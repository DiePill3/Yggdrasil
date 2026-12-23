// Arbeitsfläche: Papierkorb (Löschen, Wiederherstellen, Leeren) und Ordner umbenennen/löschen.
// Jeder gelöschte Eintrag liegt als Datei oder Ordner in <Welt>/.papierkorb; der ursprüngliche Pfad
// steht in .papierkorb/index.json (ältere Einträge ohne Index werden aus dem Dateinamen erschlossen).
import fs from 'node:fs/promises';
import path from 'node:path';
import { schreibeDatei } from './dateien.mjs';
import { HttpError, TRASH, DOK_ENDUNG, cleanRel, worldDir, exists, parseCard, tischUmziehen, zieleUmziehen } from './store.mjs';
import { ordnerVerlaufUmziehen, verlaufAufraeumen } from './versionen.mjs';

const INDEX = 'index.json';

async function leseIndex(trash) {
  try {
    return JSON.parse(await fs.readFile(path.join(trash, INDEX), 'utf8'));
  } catch {
    return {};
  }
}

async function schreibeIndex(trash, index) {
  await schreibeDatei(path.join(trash, INDEX), JSON.stringify(index, null, 1));
}

function artVon(name, istOrdner) {
  if (istOrdner) return 'ordner';
  if (name.endsWith(DOK_ENDUNG)) return 'dokument';
  return 'karte';
}

/** Verschiebt eine Datei oder einen Ordner (relativ zur Welt) in den Papierkorb. Gibt den Eintragsnamen zurück. */
export async function inPapierkorb(world, rel) {
  const root = worldDir(world);
  const trash = path.join(root, TRASH);
  await fs.mkdir(trash, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  let name = `${stamp}_${rel.replace(/\//g, '__')}`;
  for (let n = 2; await exists(path.join(trash, name)); n++) name = `${stamp}-${n}_${rel.replace(/\//g, '__')}`;
  await fs.rename(path.join(root, rel), path.join(trash, name));
  const index = await leseIndex(trash);
  index[name] = { pfad: rel, geloescht: new Date().toISOString() };
  await schreibeIndex(trash, index);
  return { papierkorb: name };
}

/** Titel und – bei Dokumenten – Werkzeugart einer Datei im Papierkorb. */
async function kopfVon(datei, art) {
  try {
    if (art === 'karte') return { titel: parseCard(await fs.readFile(datei, 'utf8')).meta.titel || null };
    if (art === 'dokument') {
      const d = JSON.parse(await fs.readFile(datei, 'utf8'));
      return { titel: d.titel || null, dokArt: typeof d.art === 'string' ? d.art : undefined };
    }
  } catch {
    /* unlesbar */
  }
  return { titel: null };
}

export async function listePapierkorb(world) {
  const trash = path.join(worldDir(world), TRASH);
  if (!(await exists(trash))) return [];
  const index = await leseIndex(trash);
  const out = [];
  for (const e of await fs.readdir(trash, { withFileTypes: true })) {
    if (e.name === INDEX) continue;
    const art = artVon(e.name, e.isDirectory());
    const eintrag = index[e.name];
    const m = e.name.match(/^(\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d+Z)(?:-\d+)?_(.+)$/);
    const pfad = eintrag?.pfad ?? (m ? m[2].replace(/__/g, '/') : e.name);
    const geloescht =
      eintrag?.geloescht ?? (m ? m[1].replace(/T(\d\d)-(\d\d)-(\d\d)-(\d+)Z/, 'T$1:$2:$3.$4Z') : null);
    const ohneEndung = art === 'karte' ? pfad.replace(/\.md$/i, '') : art === 'dokument' ? pfad.slice(0, -DOK_ENDUNG.length) : pfad;
    let anzahl;
    if (art === 'ordner') {
      anzahl = 0;
      const zaehle = async (d) => {
        for (const x of await fs.readdir(d, { withFileTypes: true })) {
          if (x.isDirectory()) await zaehle(path.join(d, x.name));
          else anzahl++;
        }
      };
      await zaehle(path.join(trash, e.name));
    }
    const kopf = await kopfVon(path.join(trash, e.name), art);
    out.push({
      name: e.name,
      art,
      pfad: ohneEndung,
      titel: kopf.titel ?? ohneEndung.split('/').pop(),
      ...(kopf.dokArt ? { dokArt: kopf.dokArt } : {}),
      geloescht,
      ...(anzahl !== undefined ? { anzahl } : {}),
    });
  }
  return out.sort((a, b) => String(b.geloescht).localeCompare(String(a.geloescht)));
}

function eintragName(name) {
  const n = String(name || '');
  if (!n || n === INDEX || n.includes('/') || n.includes('\\') || n.startsWith('.') || n.includes('..')) {
    throw new HttpError(400, 'Ungültiger Papierkorb-Eintrag');
  }
  return n;
}

/** Holt einen Eintrag zurück an seinen alten Ort (bei Namensgleichheit mit Zusatz „-2“ usw.). */
export async function wiederherstellen(world, name) {
  const root = worldDir(world);
  const trash = path.join(root, TRASH);
  const n = eintragName(name);
  const quelle = path.join(trash, n);
  if (!(await exists(quelle))) throw new HttpError(404, 'Eintrag nicht im Papierkorb');
  const eintrag = (await listePapierkorb(world)).find((e) => e.name === n);
  const endung = eintrag.art === 'karte' ? '.md' : eintrag.art === 'dokument' ? DOK_ENDUNG : '';
  const basis = cleanRel(eintrag.pfad);
  let ziel = basis;
  for (let i = 2; await exists(path.join(root, ziel + endung)); i++) ziel = `${basis}-${i}`;
  await fs.mkdir(path.dirname(path.join(root, ziel + endung)), { recursive: true });
  await fs.rename(quelle, path.join(root, ziel + endung));
  const index = await leseIndex(trash);
  delete index[n];
  await schreibeIndex(trash, index);
  return { art: eintrag.art, id: ziel };
}

/** Löscht einen Eintrag endgültig, ohne Namen den ganzen Papierkorb. */
export async function endgueltigLoeschen(world, name) {
  const trash = path.join(worldDir(world), TRASH);
  // Versionsverlauf (P11) der endgültig gelöschten Einträge mit wegräumen, sofern dort nichts Neues liegt
  const eintraege = (await listePapierkorb(world)).filter((e) => !name || e.name === name);
  if (!name) {
    await fs.rm(trash, { recursive: true, force: true });
  } else {
    const n = eintragName(name);
    await fs.rm(path.join(trash, n), { recursive: true, force: true });
    const index = await leseIndex(trash);
    delete index[n];
    await schreibeIndex(trash, index);
  }
  for (const e of eintraege) await verlaufAufraeumen(world, e.art, e.pfad);
}

// ---------- Ordner ----------

/** Benennt einen Ordner um oder verschiebt ihn (nach = neuer vollständiger Pfad). */
export async function ordnerUmbenennen(world, von, nach) {
  const root = worldDir(world);
  const alt = cleanRel(von);
  const neu = cleanRel(nach);
  if (alt === neu) return neu;
  if (neu.startsWith(alt + '/')) throw new HttpError(400, 'Ein Ordner kann nicht in sich selbst liegen');
  if (!(await exists(path.join(root, alt)))) throw new HttpError(404, 'Ordner nicht gefunden');
  if (await exists(path.join(root, neu))) throw new HttpError(409, 'Diesen Ordner gibt es schon');
  await fs.mkdir(path.dirname(path.join(root, neu)), { recursive: true });
  await fs.rename(path.join(root, alt), path.join(root, neu));
  await ordnerVerlaufUmziehen(world, alt, neu);
  const wechsel = (id) => (id.startsWith(alt + '/') ? neu + id.slice(alt.length) : id);
  await tischUmziehen(world, wechsel);
  await zieleUmziehen(world, wechsel);
  return neu;
}

/** Verschiebt einen Ordner samt Inhalt in den Papierkorb. */
export async function ordnerLoeschen(world, pfad) {
  const root = worldDir(world);
  const rel = cleanRel(pfad);
  const stat = await fs.stat(path.join(root, rel)).catch(() => null);
  if (!stat?.isDirectory()) throw new HttpError(404, 'Ordner nicht gefunden');
  return inPapierkorb(world, rel);
}
