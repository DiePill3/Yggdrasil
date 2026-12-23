// Speicher einer Welt (P27): Aufteilung und Medienliste zum Aufräumen (GET …/speicher), Bilder und Videos löschen, Verlauf leeren.
import fs from 'node:fs/promises';
import path from 'node:path';
import { BILD_MIME, MEDIEN_MIME, TRASH, mediumInfo, worldDir } from './store.mjs';
import { kontoMitId, grenzenVon, kontenAktiv } from './konten.mjs';
import { VERSIONEN } from './versionen.mjs';
import { aufbewahrung } from './sicherung.mjs';
import { kontoVerbrauch, ordnerGroesse } from './verbrauch.mjs';

const MEDIEN = new Set([...Object.keys(BILD_MIME), ...Object.keys(MEDIEN_MIME)]);
const DATEINAME = /[\p{L}\p{N}_.%-]+\.(?:png|jpe?g|webp|gif|mp4|webm|ogv|mov|mp3|og[ga]|wav|m4a|flac)/giu;

/** Alle Mediennamen, die in Texten unter `ordner` vorkommen */
async function namenSammeln(ordner, menge, ohne = []) {
  for (const e of await fs.readdir(ordner, { withFileTypes: true }).catch(() => [])) {
    if (ohne.includes(e.name)) continue;
    const p = path.join(ordner, e.name);
    if (e.isDirectory()) await namenSammeln(p, menge);
    else if (e.isFile() && /\.(md|json)$/.test(e.name))
      for (const [n] of (await fs.readFile(p, 'utf8').catch(() => '')).matchAll(DATEINAME)) {
        menge.add(n);
        try {
          menge.add(decodeURIComponent(n));
        } catch {
          /* kein kodierter Name */
        }
      }
  }
  return menge;
}

async function medienIn(ordner, art) {
  const aus = [];
  for (const e of await fs.readdir(ordner, { withFileTypes: true }).catch(() => [])) {
    if (!e.isFile() || !MEDIEN.has(path.extname(e.name).slice(1).toLowerCase())) continue;
    const st = await fs.stat(path.join(ordner, e.name)).catch(() => null);
    if (st) aus.push({ datei: e.name, art, groesse: st.size, zeit: st.mtimeMs });
  }
  return aus;
}

/**
 * → { gesamt, teile: { medien, musik, versionen, papierkorb, texte }, medien: [{ datei, art, groesse, zeit, ort }], konto? }.
 * `ort` sagt, wo eine Datei noch vorkommt: 'welt', 'papierkorb', 'versionen' oder null. `konto` (Verbrauch und Grenze des
 * Besitzers) bekommt nur der Besitzer; die Mitspielleitung erfährt nichts über seine anderen Welten.
 */
export async function weltSpeicher(world, wer) {
  const root = worldDir(world);
  const [gesamt, medien, musik, versionen, papierkorb, bilder, ton] = await Promise.all([
    ordnerGroesse(root),
    ...['.bilder', '.audio', VERSIONEN, TRASH].map((d) => ordnerGroesse(path.join(root, d))),
    medienIn(path.join(root, '.bilder'), 'bild'),
    medienIn(path.join(root, '.audio'), 'musik'),
  ]);
  const inWelt = await namenSammeln(root, new Set(), ['.bilder', '.audio', VERSIONEN, TRASH]);
  const imKorb = await namenSammeln(path.join(root, TRASH), new Set());
  const imVerlauf = await namenSammeln(path.join(root, VERSIONEN), new Set());
  const ort = (n) => (inWelt.has(n) ? 'welt' : imKorb.has(n) ? 'papierkorb' : imVerlauf.has(n) ? 'versionen' : null);
  const konto = wer.recht === 'besitzer' && kontenAktiv() ? { belegt: (await kontoVerbrauch(wer.konto.id)).belegt, grenze: grenzenVon(kontoMitId(wer.konto.id) ?? wer.konto).speicher } : undefined;
  return {
    gesamt,
    teile: { medien, musik, versionen, papierkorb, texte: Math.max(0, gesamt - medien - musik - versionen - papierkorb) },
    medien: [...bilder, ...ton].map((m) => ({ ...m, ort: ort(m.datei) })).sort((a, b) => b.groesse - a.groesse),
    ...(konto ? { konto, aufbewahrung: await aufbewahrung() } : {}),
  };
}

/** Bild oder Video endgültig löschen; Karten, die es noch nennen, zeigen dann eine Lücke */
export async function bildLoeschen(world, datei) {
  await fs.rm((await mediumInfo(world, datei)).pfad, { force: true });
}

/** Alle früheren Fassungen der Welt löschen; die aktuellen Karten und Dokumente bleiben */
export const verlaufLeeren = (world) => fs.rm(path.join(worldDir(world), VERSIONEN), { recursive: true, force: true, maxRetries: 3 });
