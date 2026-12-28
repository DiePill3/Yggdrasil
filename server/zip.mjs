// ZIP-Datei als Strom schreiben (P23: eigene Daten und Wiki-Export herunterladen), ohne Zusatzpaket und ohne die Dateien
// ganz im Speicher zu halten. Namen in UTF-8, ab 4 GB bzw. 65 535 Einträgen mit ZIP64-Verzeichnis.
import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const MAX32 = 0xffffffff;

function dosZeit(ms) {
  const d = new Date(Math.max(ms, Date.UTC(1980, 0, 2)));
  return { zeit: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), datum: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
}

/** Wartet, bis der Strom wieder etwas aufnimmt oder zu ist */
const platz = (strom) =>
  new Promise((r) => {
    if (strom.destroyed) return r();
    const fertig = () => (strom.off('drain', fertig), strom.off('close', fertig), r());
    strom.on('drain', fertig);
    strom.on('close', fertig);
  });

/** Alle Dateien unter `wurzel` (auch versteckte) → [{ name, pfad }], ohne Verknüpfungen und Zwischendateien */
export async function* dateienUnter(wurzel, vorsatz) {
  for (const e of await fs.readdir(wurzel, { withFileTypes: true }).catch(() => [])) {
    const p = path.join(wurzel, e.name);
    if (e.isDirectory()) yield* dateienUnter(p, `${vorsatz}/${e.name}`);
    else if (e.isFile() && !e.name.endsWith('.ygg-tmp')) yield { name: `${vorsatz}/${e.name}`, pfad: p };
  }
}

/** Schreibt die Einträge ({ name, pfad }, { name, text } oder nur { name: "Ordner/" }) als ZIP in `aus`; endet still, wenn der Empfänger auflegt. */
export async function zipSenden(aus, eintraege) {
  let ort = 0;
  const schreiben = async (b) => {
    ort += b.length;
    if (aus.destroyed) throw Object.assign(new Error('Abgebrochen'), { code: 'ABGEBROCHEN' });
    if (!aus.write(b)) await platz(aus);
  };
  const verzeichnis = [];
  for await (const e of eintraege) {
    const st = e.pfad ? await fs.stat(e.pfad).catch(() => null) : null;
    if (e.pfad && !st) continue; // inzwischen gelöscht
    const name = Buffer.from(e.name, 'utf8');
    const { zeit, datum } = dosZeit(st?.mtimeMs ?? Date.now());
    const start = ort;
    const kopf = Buffer.alloc(30);
    kopf.writeUInt32LE(0x04034b50, 0);
    kopf.writeUInt16LE(20, 4);
    const leer = e.name.endsWith('/'); // Ordner: ohne Inhalt, unverpackt
    kopf.writeUInt16LE(leer ? 0x0800 : 0x0808, 6); // Größen folgen hinter den Daten, Name in UTF-8
    kopf.writeUInt16LE(leer ? 0 : 8, 8);
    kopf.writeUInt16LE(zeit, 10);
    kopf.writeUInt16LE(datum, 12);
    kopf.writeUInt16LE(name.length, 26);
    await schreiben(kopf);
    await schreiben(name);
    if (leer) {
      verzeichnis.push({ name, zeit, datum, crc: 0, klein: 0, gross: 0, start, leer });
      continue;
    }
    let crc = 0;
    let gross = 0;
    let klein = 0;
    const packer = zlib.createDeflateRaw({ level: 1 });
    const quelle = e.pfad ? createReadStream(e.pfad) : [Buffer.from(e.text, 'utf8')];
    const fuettern = (async () => {
      try {
        for await (const c of quelle) {
          crc = zlib.crc32(c, crc);
          gross += c.length;
          if (!packer.write(c)) await platz(packer);
          if (packer.destroyed) return;
        }
        packer.end();
      } catch (err) {
        packer.destroy(err);
      }
    })();
    try {
      for await (const c of packer) {
        klein += c.length;
        await schreiben(c);
      }
    } finally {
      packer.destroy();
      if (e.pfad) quelle.destroy();
    }
    await fuettern;
    const nach = Buffer.alloc(16);
    nach.writeUInt32LE(0x08074b50, 0);
    nach.writeUInt32LE(crc, 4);
    nach.writeUInt32LE(klein, 8);
    nach.writeUInt32LE(gross, 12);
    await schreiben(nach);
    verzeichnis.push({ name, zeit, datum, crc, klein, gross, start });
  }
  const vStart = ort;
  for (const v of verzeichnis) {
    const weit = v.start >= MAX32;
    const b = Buffer.alloc(46);
    b.writeUInt32LE(0x02014b50, 0);
    b.writeUInt16LE(weit ? 45 : 20, 4);
    b.writeUInt16LE(weit ? 45 : 20, 6);
    b.writeUInt16LE(v.leer ? 0x0800 : 0x0808, 8);
    b.writeUInt16LE(v.leer ? 0 : 8, 10);
    b.writeUInt16LE(v.zeit, 12);
    b.writeUInt16LE(v.datum, 14);
    b.writeUInt32LE(v.crc, 16);
    b.writeUInt32LE(v.klein, 20);
    b.writeUInt32LE(v.gross, 24);
    b.writeUInt16LE(v.name.length, 28);
    b.writeUInt16LE(weit ? 12 : 0, 30);
    b.writeUInt32LE(weit ? MAX32 : v.start, 42);
    await schreiben(b);
    await schreiben(v.name);
    if (weit) {
      const x = Buffer.alloc(12);
      x.writeUInt16LE(1, 0);
      x.writeUInt16LE(8, 2);
      x.writeBigUInt64LE(BigInt(v.start), 4);
      await schreiben(x);
    }
  }
  const vGroesse = ort - vStart;
  const anzahl = verzeichnis.length;
  if (vStart >= MAX32 || anzahl >= 0xffff) {
    const z = Buffer.alloc(76);
    z.writeUInt32LE(0x06064b50, 0);
    z.writeBigUInt64LE(44n, 4);
    z.writeUInt16LE(45, 12);
    z.writeUInt16LE(45, 14);
    z.writeBigUInt64LE(BigInt(anzahl), 24);
    z.writeBigUInt64LE(BigInt(anzahl), 32);
    z.writeBigUInt64LE(BigInt(vGroesse), 40);
    z.writeBigUInt64LE(BigInt(vStart), 48);
    z.writeUInt32LE(0x07064b50, 56);
    z.writeBigUInt64LE(BigInt(ort), 64);
    z.writeUInt32LE(1, 72);
    await schreiben(z);
  }
  const ende = Buffer.alloc(22);
  ende.writeUInt32LE(0x06054b50, 0);
  ende.writeUInt16LE(Math.min(anzahl, 0xffff), 8);
  ende.writeUInt16LE(Math.min(anzahl, 0xffff), 10);
  ende.writeUInt32LE(Math.min(vGroesse, MAX32), 12);
  ende.writeUInt32LE(Math.min(vStart, MAX32), 16);
  await schreiben(ende);
  aus.end();
}

/** Antwort als Download: Kopfzeilen setzen und ZIP senden */
export async function zipAntwort(res, dateiname, eintraege) {
  const sicher = dateiname.replace(/[^\w.-]+/g, '-').slice(0, 100);
  res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${sicher}"`, 'Cache-Control': 'no-store' });
  try {
    await zipSenden(res, eintraege);
  } catch (err) {
    if (err.code !== 'ABGEBROCHEN') throw err;
  }
}
