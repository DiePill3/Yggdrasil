// Versionsverlauf (P11): Vor jeder Speicherung legt der Speicher die bisherige Fassung einer Karte oder eines
// Werkzeug-Dokuments ab – in <Welt>/.versionen/karten/<id>~/<zeitstempel>.md bzw. …/dokumente/<id>~/<zeitstempel>.json.
// Das „~“ trennt den Verlauf einer Karte „a“ vom Ordner „a/“ daneben (Ordner umbenennen zieht nur den Ordner-Teilbaum).
// Schnell aufeinanderfolgende Speicherungen (Selbstspeichern) ergeben nur eine Version: Liegt die jüngste Version
// weniger als ZUSAMMENFASSEN_MS zurück, wird keine neue abgelegt (sie hält schon den Stand vor dieser Bearbeitung).
// Je Eintrag bleiben höchstens MAX_VERSIONEN. Löschen in den Papierkorb lässt den Verlauf liegen; Umbenennen und
// Verschieben nehmen ihn mit (verlaufUmziehen); endgültiges Löschen räumt ihn weg (verlaufAufraeumen).
import fs from 'node:fs/promises';
import path from 'node:path';
import { schreibeDatei } from './dateien.mjs';
import { HttpError, DOK_ENDUNG, cleanRel, worldDir, exists, parseCard, normalizeMeta } from './store.mjs';

export const VERSIONEN = '.versionen';
export const MAX_VERSIONEN = 50;
export const ZUSAMMENFASSEN_MS = 5 * 60 * 1000;

const ORDNER = { karte: 'karten', dokument: 'dokumente' };
const ENDUNG = { karte: '.md', dokument: '.json' };

function artPruefen(art) {
  if (!ORDNER[art]) throw new HttpError(400, 'Art muss „karte“ oder „dokument“ sein');
  return art;
}

/** Ordner mit den Versionen eines Eintrags (id ohne Endung). */
export const verlaufOrdner = (world, art, id) => path.join(worldDir(world), VERSIONEN, ORDNER[artPruefen(art)], cleanRel(id) + '~');
/** Teilbaum mit den Verläufen aller Einträge in einem Ordner der Welt. */
const ordnerTeilbaum = (world, art, pfad) => path.join(worldDir(world), VERSIONEN, ORDNER[art], cleanRel(pfad));

/** Datei des Eintrags selbst. */
const dateiVon = (world, art, id) => path.join(worldDir(world), cleanRel(id) + (art === 'karte' ? '.md' : DOK_ENDUNG));

/** Zeitstempel als Dateiname: 2026-12-15T10-11-12-345Z (sortiert sich wie die Zeit). */
export const stempel = (ms) => new Date(ms).toISOString().replace(/[:.]/g, '-');
/** Dateiname → Zeit in ms (oder NaN). */
export const stempelZeit = (name) => Date.parse(String(name).replace(/^(\d{4}-\d\d-\d\dT\d\d)-(\d\d)-(\d\d)-(\d+)Z.*$/, '$1:$2:$3.$4Z'));

async function versionsDateien(ordner, art) {
  try {
    return (await fs.readdir(ordner, { withFileTypes: true }))
      .filter((e) => e.isFile() && e.name.endsWith(ENDUNG[art]) && Number.isFinite(stempelZeit(e.name)))
      .map((e) => e.name)
      .sort();
  } catch {
    return [];
  }
}

async function kuerzen(ordner, art) {
  const dateien = await versionsDateien(ordner, art);
  for (const alt of dateien.slice(0, Math.max(0, dateien.length - MAX_VERSIONEN))) await fs.rm(path.join(ordner, alt), { force: true });
}

/**
 * Legt `inhalt` (die bisherige Fassung, Rohtext der Datei) als Version ab. Ohne `erzwingen` entfällt das, wenn die
 * jüngste Version jünger als ZUSAMMENFASSEN_MS ist oder genau diesen Inhalt hat. Gibt den Dateinamen zurück oder null.
 */
export async function versionAblegen(world, art, id, inhalt, { jetzt = Date.now(), erzwingen = false } = {}) {
  const ordner = verlaufOrdner(world, art, id);
  const dateien = await versionsDateien(ordner, art);
  const juengste = dateien[dateien.length - 1];
  if (juengste) {
    if (!erzwingen && jetzt - stempelZeit(juengste) < ZUSAMMENFASSEN_MS) return null;
    const alt = await fs.readFile(path.join(ordner, juengste), 'utf8').catch(() => null);
    if (alt === inhalt) return null;
  }
  await fs.mkdir(ordner, { recursive: true });
  let name = stempel(jetzt) + ENDUNG[art];
  // gleiche Millisekunde (erzwungen): eine Millisekunde weiter, damit die Reihenfolge stimmt
  for (let t = jetzt + 1; await exists(path.join(ordner, name)); t++) name = stempel(t) + ENDUNG[art];
  await schreibeDatei(path.join(ordner, name), inhalt);
  await kuerzen(ordner, art);
  return name;
}

/**
 * Vor dem Überschreiben aufrufen: liest die Datei des Eintrags und legt sie als Version ab, falls sie sich von
 * `neuerInhalt` unterscheidet.
 */
export async function vorSpeichern(world, art, id, neuerInhalt, optionen) {
  if (!id) return null;
  const alt = await fs.readFile(dateiVon(world, art, id), 'utf8').catch(() => null);
  if (alt === null || alt === neuerInhalt) return null;
  return versionAblegen(world, art, id, alt, optionen);
}

/** Umbenennen/Verschieben eines Eintrags: Verlauf zieht mit. */
export async function verlaufUmziehen(world, art, altId, neuId) {
  if (!altId || !neuId || altId === neuId) return;
  await verschieben(verlaufOrdner(world, art, altId), verlaufOrdner(world, art, neuId), art);
}

async function verschieben(von, nach, art) {
  if (!(await exists(von))) return;
  await fs.mkdir(path.dirname(nach), { recursive: true });
  if (!(await exists(nach))) {
    await fs.rename(von, nach);
    return;
  }
  // Am Ziel liegt schon ein Verlauf (z. B. einer gelöschten Karte gleichen Namens): Dateien zusammenlegen
  const zusammenlegen = async (a, b) => {
    await fs.mkdir(b, { recursive: true });
    for (const e of await fs.readdir(a, { withFileTypes: true })) {
      if (e.isDirectory()) await zusammenlegen(path.join(a, e.name), path.join(b, e.name));
      else if (!(await exists(path.join(b, e.name)))) await fs.rename(path.join(a, e.name), path.join(b, e.name));
    }
    await fs.rm(a, { recursive: true, force: true });
  };
  await zusammenlegen(von, nach);
  if (nach.endsWith('~')) await kuerzen(nach, art);
}

/** Ordner umbenannt: Verläufe von Karten und Dokumenten darin ziehen mit. */
export async function ordnerVerlaufUmziehen(world, alt, neu) {
  if (!alt || !neu || alt === neu) return;
  for (const art of ['karte', 'dokument']) await verschieben(ordnerTeilbaum(world, art, alt), ordnerTeilbaum(world, art, neu), art);
}

/**
 * Nach endgültigem Löschen: Verlauf wegräumen, sofern an dieser Stelle nichts mehr liegt. Bei Ordnern
 * (art „ordner“) der ganze Teilbaum, wenn der Ordner nicht mehr existiert.
 */
export async function verlaufAufraeumen(world, art, id) {
  let rel;
  try {
    rel = cleanRel(id);
  } catch {
    return;
  }
  const root = worldDir(world);
  if (art === 'ordner') {
    if (await exists(path.join(root, rel))) return;
    for (const a of ['karte', 'dokument']) await fs.rm(ordnerTeilbaum(world, a, rel), { recursive: true, force: true });
    return;
  }
  if (await exists(dateiVon(world, art, rel))) return;
  await fs.rm(verlaufOrdner(world, art, rel), { recursive: true, force: true });
}

/** Kopf einer Version: Titel aus dem Inhalt. */
function kopf(art, roh) {
  try {
    if (art === 'karte') return { titel: parseCard(roh).meta.titel ?? null };
    return { titel: JSON.parse(roh).titel ?? null };
  } catch {
    return { titel: null };
  }
}

/** Versionen eines Eintrags, neueste zuerst: [{ name, zeit, groesse, titel }]. */
export async function versionenListe(world, art, id) {
  const ordner = verlaufOrdner(world, art, id);
  const out = [];
  for (const name of (await versionsDateien(ordner, art)).reverse()) {
    const roh = await fs.readFile(path.join(ordner, name), 'utf8').catch(() => null);
    if (roh === null) continue;
    out.push({ name, zeit: new Date(stempelZeit(name)).toISOString(), groesse: Buffer.byteLength(roh), ...kopf(art, roh) });
  }
  return out;
}

function versionName(name, art) {
  const n = String(name || '');
  if (!n.endsWith(ENDUNG[art]) || n.includes('/') || n.includes('\\') || !Number.isFinite(stempelZeit(n))) throw new HttpError(400, 'Ungültige Version');
  return n;
}

/** Rohinhalt einer Version. */
export async function versionLesen(world, art, id, name) {
  const datei = path.join(verlaufOrdner(world, art, id), versionName(name, art));
  try {
    return await fs.readFile(datei, 'utf8');
  } catch {
    throw new HttpError(404, 'Version nicht gefunden');
  }
}

/** Version als Karte ({ meta, text }) bzw. Dokument ({ art, titel, daten, … }). */
export function versionDeuten(art, roh) {
  if (art === 'karte') {
    const { meta, text } = parseCard(roh);
    return { meta: normalizeMeta(meta), text };
  }
  try {
    return JSON.parse(roh);
  } catch {
    throw new HttpError(422, 'Version ist beschädigt');
  }
}

/**
 * Routen …/versionen (nur Spielleitung; Spieler bekommen in server/spieler.mjs 403):
 *   GET  ?art=karte|dokument&id=…                → Liste
 *   GET  ?art=…&id=…&version=<name>              → { roh, inhalt }
 *   GET  ?art=…&id=…&aktuell=1                   → { roh } der jetzigen Datei (zum Vergleichen)
 *   POST { art, id, version }                    → stellt die Version wieder her (über `speichern`)
 */
export async function versionenRoute(req, res, world, url, { send, readBody, wiederherstellen }) {
  if (req.method === 'GET') {
    const art = artPruefen(url.searchParams.get('art'));
    const id = cleanRel(url.searchParams.get('id'));
    if (url.searchParams.get('aktuell')) {
      const roh = await fs.readFile(dateiVon(world, art, id), 'utf8').catch(() => null);
      if (roh === null) throw new HttpError(404, 'Nicht gefunden');
      return send(res, 200, { roh });
    }
    const v = url.searchParams.get('version');
    if (v) {
      const roh = await versionLesen(world, art, id, v);
      return send(res, 200, { roh, inhalt: versionDeuten(art, roh) });
    }
    return send(res, 200, await versionenListe(world, art, id));
  }
  if (req.method === 'POST') {
    const { art, id, version } = await readBody(req);
    artPruefen(art);
    const rel = cleanRel(id);
    if (!(await exists(dateiVon(world, art, rel)))) throw new HttpError(404, 'Nicht gefunden');
    const inhalt = versionDeuten(art, await versionLesen(world, art, rel, version));
    return send(res, 200, await wiederherstellen(art, rel, inhalt));
  }
  throw new HttpError(405, 'Methode nicht erlaubt');
}
