// ZIP-Dateien von Fremden lesen (P33). Vertraut nichts: Verzeichnis, Größen und Namen werden geprüft, bevor etwas entpackt wird.
// Geschrieben wird hier nichts, und kein Name aus dem Archiv wird je ein Pfad auf dem Server (den vergibt der Aufrufer).
import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import zlib from 'node:zlib';
import { HttpError } from './basis.mjs';

const MB = 1024 * 1024;
/** Höchstwerte: alle Einträge, Größe des Verzeichnisses, Ordnertiefe, Länge eines Pfads */
export const ZIP_GRENZEN = { eintraege: 100_000, verzeichnis: 32 * MB, tiefe: 20, pfad: 1000 };

const kaputt = () => new HttpError(400, 'Das ZIP ist beschädigt oder unvollständig. Bitte neu erstellen und noch einmal versuchen.');

// Namen ohne UTF-8-Kennzeichen: DOS-Zeichensatz (CP850), 0x80 bis 0xA5 und ß
const DOS = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑ';
const strengUtf8 = new TextDecoder('utf-8', { fatal: true });
function nameLesen(b) {
  try {
    return strengUtf8.decode(b);
  } catch {
    let s = '';
    for (const c of b) s += c < 0x80 ? String.fromCharCode(c) : c === 0xe1 ? 'ß' : (DOS[c - 0x80] ?? '_');
    return s;
  }
}

/** Grund, warum ein Pfad nicht erlaubt ist, oder '' */
function pfadFehler(name) {
  if (/[\x00-\x1f\x7f]/.test(name) || name.startsWith('/') || /^[a-z]:/i.test(name)) return 'unzulässiger Pfad';
  const teile = name.replace(/\/$/, '').split('/');
  if (teile.some((t) => t === '' || /^\s*\.{1,2}\s*$/.test(t))) return 'unzulässiger Pfad';
  if (teile.length > ZIP_GRENZEN.tiefe || name.length > ZIP_GRENZEN.pfad) return 'zu tief verschachtelt';
  return '';
}

const genau = async (fh, laenge, ab) => {
  const b = Buffer.alloc(laenge);
  let n = 0;
  while (n < laenge) {
    const { bytesRead } = await fh.read(b, n, laenge - n, ab + n);
    if (!bytesRead) throw kaputt();
    n += bytesRead;
  }
  return b;
};

/**
 * Liest das Verzeichnis eines ZIP → { eintraege, uebersprungen }.
 * Eintrag: { rel (mit „/“, NFC), ordner (Verzeichnis?), groesse, gepackt, crc, methode, ab }. Wirft 400 bzw. 413 mit Erklärung.
 */
export async function zipVerzeichnis(pfad) {
  const fh = await fs.open(pfad, 'r');
  try {
    const { size } = await fh.stat();
    if (size < 22) throw kaputt();
    const schwanz = await genau(fh, Math.min(size, 22 + 0xffff), size - Math.min(size, 22 + 0xffff));
    let i = schwanz.length - 22;
    while (i >= 0 && !(schwanz.readUInt32LE(i) === 0x06054b50 && schwanz.readUInt16LE(i + 20) === schwanz.length - i - 22)) i--;
    if (i < 0) throw new HttpError(400, 'Das ist kein vollständiges ZIP.');
    const ende = size - schwanz.length + i;
    const anzahl = schwanz.readUInt16LE(i + 10);
    const vGroesse = schwanz.readUInt32LE(i + 12);
    const vAb = schwanz.readUInt32LE(i + 16);
    if (anzahl === 0xffff || vGroesse === 0xffffffff || vAb === 0xffffffff) throw new HttpError(413, 'Das ZIP ist zu groß: Mehr als 65.534 Einträge oder 4 GB gehen nicht.');
    if (schwanz.readUInt16LE(i + 4) || schwanz.readUInt16LE(i + 6) || schwanz.readUInt16LE(i + 8) !== anzahl) throw new HttpError(400, 'Geteilte ZIP-Dateien gehen nicht. Bitte ein einzelnes ZIP erstellen.');
    if (anzahl > ZIP_GRENZEN.eintraege || vGroesse > ZIP_GRENZEN.verzeichnis) throw new HttpError(413, 'Das ZIP enthält zu viele Einträge.');
    if (vAb + vGroesse > ende) throw kaputt();
    const v = await genau(fh, vGroesse, vAb);

    const eintraege = [];
    const uebersprungen = [];
    const bereiche = [];
    const gesehen = new Set();
    let o = 0;
    for (let n = 0; n < anzahl; n++) {
      if (o + 46 > v.length || v.readUInt32LE(o) !== 0x02014b50) throw kaputt();
      const flags = v.readUInt16LE(o + 8);
      const e = { rel: '', ordner: false, methode: v.readUInt16LE(o + 10), crc: v.readUInt32LE(o + 16), gepackt: v.readUInt32LE(o + 20), groesse: v.readUInt32LE(o + 24), ab: v.readUInt32LE(o + 42) };
      const nameL = v.readUInt16LE(o + 28);
      const naechster = o + 46 + nameL + v.readUInt16LE(o + 30) + v.readUInt16LE(o + 32);
      if (naechster > v.length) throw kaputt();
      const name = nameLesen(v.subarray(o + 46, o + 46 + nameL)).replace(/\\/g, '/').normalize('NFC');
      const system = v[o + 5]; // 3 = Unix, 19 = macOS: Dateiart steht in den oberen Bits
      const art = system === 3 || system === 19 ? (v.readUInt32LE(o + 38) >>> 28) : 0;
      o = naechster;
      if (e.gepackt === 0xffffffff || e.groesse === 0xffffffff || e.ab === 0xffffffff) throw new HttpError(413, 'Das ZIP enthält eine Datei, die zu groß ist.');
      if (e.ab + 30 + nameL + e.gepackt > vAb) throw kaputt();
      bereiche.push([e.ab, e.ab + 30 + nameL + e.gepackt]);
      if (flags & 0x41) throw new HttpError(400, 'Das ZIP ist mit einem Passwort geschützt. Bitte ohne Passwort erstellen.');
      const zeige = name.replace(/[\x00-\x1f\x7f]/g, '�').slice(0, 200);
      const grund =
        pfadFehler(name) || (art && art !== 8 && art !== 4 ? 'Verknüpfung oder Sonderdatei' : '') || (![0, 8].includes(e.methode) ? 'unbekannte Packart' : '') || (gesehen.has(name) ? 'doppelt im ZIP' : '');
      if (grund) {
        uebersprungen.push({ rel: zeige, grund });
        continue;
      }
      gesehen.add(name);
      e.ordner = name.endsWith('/') || art === 4;
      e.rel = name.replace(/\/$/, '');
      eintraege.push(e);
    }
    // Überlappende Einträge: So passen riesige Datenmengen in ein kleines ZIP
    bereiche.sort((a, b) => a[0] - b[0]);
    for (let n = 1; n < bereiche.length; n++) if (bereiche[n][0] < bereiche[n - 1][1]) throw kaputt();
    return { eintraege, uebersprungen };
  } finally {
    await fh.close();
  }
}

/** Entpackt einen Eintrag Stück für Stück; bricht ab, sobald mehr kommt als angegeben, und prüft am Ende Größe und Prüfsumme. */
export async function* entpacken(pfad, e) {
  const fh = await fs.open(pfad, 'r');
  let daten;
  try {
    const kopf = await genau(fh, 30, e.ab);
    if (kopf.readUInt32LE(0) !== 0x04034b50) throw kaputt();
    daten = e.ab + 30 + kopf.readUInt16LE(26) + kopf.readUInt16LE(28);
  } finally {
    await fh.close();
  }
  if (!e.groesse && !e.gepackt) return;
  const quelle = e.gepackt ? createReadStream(pfad, { start: daten, end: daten + e.gepackt - 1 }) : [];
  let strom = quelle;
  if (e.methode === 8) {
    strom = zlib.createInflateRaw();
    quelle.on?.('error', (err) => strom.destroy(err));
    if (!e.gepackt) throw kaputt();
    quelle.pipe(strom);
  }
  let groesse = 0;
  let crc = 0;
  try {
    for await (const c of strom) {
      groesse += c.length;
      if (groesse > e.groesse) throw kaputt();
      crc = zlib.crc32(c, crc);
      yield c;
    }
  } catch (err) {
    throw String(err.code).startsWith('Z_') || err.code === 'ERR_BUFFER_OUT_OF_BOUNDS' ? kaputt() : err;
  } finally {
    quelle.destroy?.();
    strom.destroy?.();
  }
  if (groesse !== e.groesse || crc !== e.crc) throw kaputt();
}

/** Kleinen Eintrag ganz lesen */
export async function entpackeGanz(pfad, e) {
  const teile = [];
  for await (const c of entpacken(pfad, e)) teile.push(c);
  return Buffer.concat(teile);
}
