// Sicheres Schreiben (P25): erst in eine versteckte Nachbardatei, dann umbenennen. Wird der Server mittendrin beendet,
// liegt am Ziel die alte oder die neue Fassung, nie eine halbe. Dazu die Prüfung des Datenordners beim Start.
import fs from 'node:fs/promises';
import path from 'node:path';

const REST = /^\..+\.\d+-\d+\.ygg-tmp$/;
let zaehler = 0;

/** Name der Zwischendatei neben dem Ziel; der Punkt vorne hält sie aus allen Listen heraus */
export const zwischenDatei = (ziel) => path.join(path.dirname(ziel), `.${path.basename(ziel).slice(0, 180)}.${process.pid}-${++zaehler}.ygg-tmp`);

/** Umbenennen über ein vorhandenes Ziel. Unter Windows halten Virenscanner Dateien kurz fest, dann erneut versuchen. */
export async function ersetzen(von, nach) {
  for (let n = 0; ; n++) {
    try {
      return await fs.rename(von, nach);
    } catch (err) {
      if (process.platform !== 'win32' || n >= 8 || !['EPERM', 'EACCES', 'EBUSY'].includes(err.code)) throw err;
      await new Promise((r) => setTimeout(r, 15 * 2 ** n));
    }
  }
}

let buchhalter = null;
/** P27 (verbrauch.mjs): wird vor jedem Schreiben gefragt (Ziel, Bytes, ersetzte Datei), darf ablehnen und hört danach vom Ausgang */
export const buchhalterSetzen = (fn) => void (buchhalter = fn);

/**
 * Wie fs.writeFile (Text als UTF-8), aber ganz oder gar nicht. `modus` setzt die Rechte, sonst bleiben die alten.
 * `ersetzt`: Datei, die der Aufrufer gleich danach löscht (Umbenennen), für die Rechnung des Speicherplatzes.
 */
export function schreibeDatei(ziel, inhalt, { modus, ersetzt } = {}) {
  const p = gebucht(ziel, inhalt, modus, ersetzt).finally(() => offen.delete(p));
  offen.add(p);
  return p;
}

const offen = new Set();
/** Wartet auf alle noch laufenden Schreibvorgänge (Beenden) */
export async function alleGeschrieben() {
  while (offen.size) await Promise.allSettled(offen);
}

async function gebucht(ziel, inhalt, modus, ersetzt) {
  const abrechnen = await buchhalter?.(ziel, Buffer.byteLength(inhalt), ersetzt);
  let gelungen = false;
  try {
    await schreiben(ziel, inhalt, modus);
    gelungen = true;
  } finally {
    abrechnen?.(gelungen);
  }
}

async function schreiben(ziel, inhalt, modus) {
  const alt = await fs.lstat(ziel).catch(() => null);
  if (alt?.isSymbolicLink()) ziel = await fs.realpath(ziel).catch(() => ziel); // Verknüpfung behalten, ihr Ziel ersetzen
  const rechte = modus ?? (alt?.isFile() ? alt.mode & 0o777 : undefined);
  const tmp = zwischenDatei(ziel);
  try {
    await fs.writeFile(tmp, inhalt, { encoding: 'utf8', flag: 'wx', ...(modus === undefined ? {} : { mode: modus }) });
    if (rechte !== undefined) await fs.chmod(tmp, rechte).catch(() => {}); // manche NAS-Freigaben kennen kein chmod
    await ersetzen(tmp, ziel);
  } catch (err) {
    await fs.rm(tmp, { force: true }).catch(() => {});
    throw err;
  }
}

/** Verständlicher Grund für Schreibfehler des Datenordners oder '' (andere Fehler) */
export function schreibFehler(err) {
  switch (err?.code) {
    case 'EACCES':
    case 'EPERM':
      return 'Yggdrasil darf im Datenordner nicht schreiben (fehlende Rechte).';
    case 'EROFS':
      return 'Der Datenordner ist schreibgeschützt eingebunden.';
    case 'ENOSPC':
    case 'EDQUOT':
      return 'Kein Speicherplatz mehr im Datenordner.';
    default:
      return '';
  }
}

/** Beim Start: Datenordner anlegen und einmal wirklich schreiben; wirft mit einer Erklärung, was zu tun ist. */
export async function datenordnerPruefen(ordner) {
  const probe = zwischenDatei(path.join(ordner, 'schreibprobe'));
  try {
    await fs.mkdir(ordner, { recursive: true });
    await fs.writeFile(probe, 'ok', { flag: 'wx' });
    await fs.rm(probe);
  } catch (err) {
    const wer = process.getuid ? ` Der Server läuft als Benutzer ${process.getuid()}, Gruppe ${process.getgid()}.` : '';
    const hilfe = ['EACCES', 'EPERM'].includes(err.code)
      ? `\nGib diesem Benutzer Lese- und Schreibrechte auf den Ordner, in Docker auch PUID/PGID in der .env prüfen (docs/NAS.md, „Ordnerrechte“).`
      : '';
    throw new Error(`Datenordner ${ordner} ist nicht nutzbar: ${schreibFehler(err) || err.message}${wer}${hilfe}`);
  }
}

/** Zwischendateien eines harten Abbruchs (Stromausfall) wegräumen; jüngere als eine Stunde bleiben (anderer Prozess). */
export async function resteAufraeumen(ordner) {
  let anzahl = 0;
  for (const e of await fs.readdir(ordner, { withFileTypes: true }).catch(() => [])) {
    const p = path.join(ordner, e.name);
    if (e.isDirectory()) anzahl += await resteAufraeumen(p);
    else if (e.isFile() && REST.test(e.name)) {
      const st = await fs.stat(p).catch(() => null);
      if (st && Date.now() - st.mtimeMs > 3600_000) await fs.rm(p, { force: true }).then(() => anzahl++, () => {});
    }
  }
  return anzahl;
}
