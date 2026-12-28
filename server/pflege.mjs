// Regelmäßige Aufräumarbeiten des laufenden Servers (P27): beim Start und danach stündlich.
import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR } from './basis.mjs';
import { geloeschteAufraeumen, korbAufraeumen } from './besitz.mjs';
import { resteAufraeumen } from './dateien.mjs';
import { kontenAktiv } from './konten.mjs';
import { importeAufraeumen } from './obsidianrouten.mjs';
import { meldungenAufraeumen } from './meldungen.mjs';
import { protokoll, protokollFehler } from './protokoll.mjs';
import { vorgaengeKuerzen } from './vorgaenge.mjs';
import { jetzt } from './uhr.mjs';

const STUNDE = 3600_000;

/** Mit Konten ist der Wiki-Export nur eine Zwischenablage für den Download: nach einem Tag weg, sonst sammelt er sich ungezählt an */
async function exporteAufraeumen() {
  if (!kontenAktiv()) return;
  const wurzel = path.join(DATA_DIR, '.export');
  for (const n of await fs.readdir(wurzel).catch(() => [])) {
    const st = await fs.stat(path.join(wurzel, n)).catch(() => null);
    if (st && jetzt() - st.mtimeMs > 24 * STUNDE) await fs.rm(path.join(wurzel, n), { recursive: true, force: true });
  }
}

export async function pflege({ start = false } = {}) {
  for (const fn of [
    korbAufraeumen,
    vorgaengeKuerzen,
    exporteAufraeumen,
    meldungenAufraeumen,
    importeAufraeumen,
    ...(start ? [geloeschteAufraeumen, async () => { const n = await resteAufraeumen(DATA_DIR); if (n) protokoll(`${n} Zwischendatei(en) eines Abbruchs entfernt`); }] : []),
  ])
    await Promise.resolve(fn()).catch((err) => protokollFehler('Aufräumen fehlgeschlagen', err));
}

export function pflegeStarten() {
  void pflege({ start: true });
  setInterval(() => void pflege(), STUNDE).unref();
}
