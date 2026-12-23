// Ablage der Sicherungen (P26). Ein Ziel ist ein Ordner, darin legt Yggdrasil nur den Unterordner `yggdrasil-sicherung` an:
//
//   yggdrasil-sicherung.json         Kennzeichen { art, version, id, installation } – fehlt es, ist das Ziel nicht eingehängt
//   LIESMICH.txt                     Format und Wiederherstellen von Hand
//   inhalt/ab/<sha256>               Inhalt jeder Datei genau einmal, unverändert, benannt nach seiner Prüfsumme
//   staende/<Zeit>-<Zufall>/         ein Stand: stand.json (Angaben) und dateien.tsv (Prüfsumme, Größe, Zeit, Merkmal, Pfad)
//   loeschliste.json                 was seither gelöscht oder gesperrt wurde (merkliste.mjs, P29); gilt für alle Stände
//   sperre.json                      nur während eines Laufs
//
// Gleiche Inhalte belegen so nur einmal Platz, und jede Datei lässt sich mit `sha256sum` prüfen und mit `cp` zurückholen.
// Ein Stand erscheint erst nach bestandener Prüfung unter seinem Namen (Umbenennen von `.neu-…`), halbe Stände gibt es nicht.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { ersetzen, schreibeDatei } from './dateien.mjs';

export const UNTERORDNER = 'yggdrasil-sicherung';
const MARKE = 'yggdrasil-sicherung.json';
const LOESCHLISTE = 'loeschliste.json';
const ART = 'yggdrasil-sicherung';
const STAND_RE = /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\dZ-[0-9a-f]{6}$/;
const HASH_RE = /^[0-9a-f]{64}$/;
const TMP_RE = /^\.neu-\d+-\d+$/;
const TAG = 864e5;

/** Nur für Prüfskripte: gestellte Uhr, vorgetäuschter Platz, Unterbrechung vor dem Ablegen */
export const haken = { jetzt: () => Date.now(), frei: null, vorObjekt: null };

/** Fehler mit einem Text, der für Admins gedacht ist */
export class SicherungsFehler extends Error {}

/** Verständlicher Grund für Fehler des Dateisystems am Ziel */
export function grundVon(err) {
  if (err instanceof SicherungsFehler) return err.message;
  switch (err?.code) {
    case 'ENOSPC':
    case 'EDQUOT':
      return 'Kein Platz mehr auf dem Sicherungsziel.';
    case 'EACCES':
    case 'EPERM':
      return `Keine Schreibrechte auf dem Sicherungsziel${process.getuid ? ` (Benutzer ${process.getuid()}, Gruppe ${process.getgid()})` : ''}.`;
    case 'EROFS':
      return 'Das Sicherungsziel ist schreibgeschützt.';
    case 'EIO':
    case 'ESTALE':
    case 'ENXIO':
      return 'Das Sicherungsziel antwortet nicht richtig (Laufwerks- oder Netzwerkfehler).';
    default:
      return err?.syscall ? `Fehler des Dateisystems (${err.code}). Einzelheiten stehen im Protokoll des Servers.` : err?.message || String(err); // Meldungen von Node nennen Dateinamen aus fremden Welten
  }
}

// ---------- Pfade ----------

const WIN_VERBOTEN = /[<>:"|?*\x01-\x1f]|[. ]$|^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;

/** Relativer Pfad aus einer Sicherung: nie absolut, nie nach oben, keine leeren Teile. Wirft sonst. */
export function pfadPruefen(p, windows = process.platform === 'win32') {
  const teile = typeof p === 'string' ? p.split('/') : [];
  if (!teile.length || p.length > 2000 || /[\0\\\ufffd]/.test(p) || teile.some((t) => !t || t === '.' || t === '..' || (windows && WIN_VERBOTEN.test(t))))
    throw new SicherungsFehler(`Unzulässiger Pfad in der Sicherung: ${JSON.stringify(String(p).slice(0, 120))}`);
  return p;
}

const verpackt = { '\t': '\\t', '\n': '\\n', '\r': '\\r' };
const ausgepackt = { t: '\t', n: '\n', r: '\r' };
const einpacken = (p) => p.replace(/[\t\n\r]/g, (c) => verpackt[c]); // ein echter \ kommt in Pfaden nicht vor (pfadPruefen)
const auspacken = (p) => p.replace(/\\([tnr])/g, (_, c) => ausgepackt[c]);

/** Zeilen von dateien.tsv ↔ Einträge { hash | null (Ordner), groesse, zeit, merkmal, pfad } */
export const listeSchreiben = (eintraege) => eintraege.map((e) => (e.hash ? [e.hash, e.groesse, e.zeit, e.merkmal, einpacken(e.pfad)] : ['ordner', 0, 0, '-', einpacken(e.pfad)]).join('\t') + '\n').join('');
export function listeLesen(text) {
  const da = new Set();
  return text
    .split('\n')
    .filter(Boolean)
    .map((zeile) => {
      const t = zeile.split('\t');
      const [hash, groesse, zeit, merkmal] = t;
      if (t.length !== 5 || (hash !== 'ordner' && !HASH_RE.test(hash)) || !/^\d+$/.test(groesse) || !/^-?\d+$/.test(zeit)) throw new SicherungsFehler('Die Dateiliste der Sicherung ist beschädigt.');
      const pfad = pfadPruefen(auspacken(t[4]));
      const eindeutig = process.platform === 'win32' ? pfad.toLowerCase() : pfad;
      if (da.has(eindeutig)) throw new SicherungsFehler(`Doppelter Pfad in der Sicherung: ${pfad}`);
      da.add(eindeutig);
      return { hash: hash === 'ordner' ? null : hash, groesse: Number(groesse), zeit: Number(zeit), merkmal, pfad };
    });
}

// ---------- Aufbewahrung ----------

const zwei = (n) => String(n).padStart(2, '0');
const tagVon = (d) => `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`;
const monatVon = (d) => `${d.getFullYear()}-${zwei(d.getMonth() + 1)}`;
/** Woche, benannt nach ihrem Montag */
const wocheVon = (d) => tagVon(new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)));

/** Stände nur einer Welt (vor dem Ersetzen angelegt) bleiben so viele Tage */
export const TEIL_TAGE = 30;

/**
 * Welche Stände bleiben: alles aus den letzten 24 Stunden, je Tag/Woche/Monat der jüngste für die letzten `tage`/`wochen`/`monate`,
 * in denen es Stände gibt, und immer der jüngste geprüfte. Gezählt werden vorhandene Stände, nicht das Alter: Eine falsch gestellte
 * Uhr oder eine lange Pause löscht deshalb nichts.
 */
export function bleibende(staende, { tage, wochen, monate }, jetzt = haken.jetzt()) {
  const bleibt = new Set(staende.filter((s) => s.kaputt || s.zeit > jetzt - TAG).map((s) => s.id));
  for (const s of staende) if (!s.kaputt && s.umfang !== 'alles' && s.zeit > jetzt - TEIL_TAGE * TAG) bleibt.add(s.id);
  const volle = staende.filter((s) => !s.kaputt && s.umfang === 'alles').sort((a, b) => b.zeit - a.zeit);
  const gute = volle.filter((s) => !s.schaden);
  if (gute.length) bleibt.add(gute[0].id);
  for (const liste of [volle, gute])
    for (const [anzahl, schluessel] of [[tage, tagVon], [wochen, wocheVon], [monate, monatVon]]) {
      const gesehen = new Set();
      for (const s of liste) {
        const k = schluessel(new Date(s.zeit));
        if (gesehen.has(k)) continue;
        if (gesehen.size >= anzahl) break;
        gesehen.add(k);
        bleibt.add(s.id);
      }
    }
  return bleibt;
}

/** Name eines Stands: Zeit in UTC und ein Zufallsteil; beide Ziele eines Laufs bekommen denselben */
export const standId = (zeit) => `${new Date(zeit).toISOString().slice(0, 19).replace(/:/g, '-')}Z-${crypto.randomBytes(3).toString('hex')}`;

// ---------- Erreichbarkeit ----------

const haengend = new Map(); // Ordner → laufende Probe
/**
 * Antwortet das Laufwerk? Ein totes Netzlaufwerk lässt jeden Zugriff hängen und belegt dabei einen der wenigen Threads von Node. Deshalb
 * höchstens eine Probe je Ziel, und vor ihrer Antwort kein weiterer Zugriff.
 */
export async function antwortet(ordner, ms = 10_000) {
  let p = haengend.get(ordner);
  if (!p) {
    p = fs.stat(ordner).then(() => true, () => true).finally(() => haengend.delete(ordner));
    haengend.set(ordner, p);
  }
  let uhr;
  const zuSpaet = new Promise((r) => (uhr = setTimeout(r, ms, false)));
  try {
    return await Promise.race([p, zuSpaet]);
  } finally {
    clearTimeout(uhr);
  }
}

// ---------- ein Ziel ----------

let zaehler = 0;
const jsonLesen = async (p) => JSON.parse(await fs.readFile(p, 'utf8'));
const fehlt = (err) => ['ENOENT', 'ENOTDIR'].includes(err?.code);

export class Speicher {
  constructor(ordner) {
    this.ordner = path.resolve(ordner);
    this.wurzel = path.join(this.ordner, UNTERORDNER);
    this.staendeOrdner = path.join(this.wurzel, 'staende');
    this.inhaltOrdner = path.join(this.wurzel, 'inhalt');
  }

  /** → { art: 'ok'|'neu'|'fehlt'|'fremd', id?, installation?, laufwerk? }; `neu` = Ordner da, noch keine Sicherung darin */
  async zustand() {
    if (!(await antwortet(this.ordner))) return { art: 'haengt' };
    const st = await fs.stat(this.ordner).catch((err) => (fehlt(err) ? null : Promise.reject(err)));
    if (!st?.isDirectory()) return { art: 'fehlt' };
    try {
      const m = await jsonLesen(path.join(this.wurzel, MARKE));
      if (m?.art !== ART || typeof m.id !== 'string') return { art: 'fremd' };
      if (m.version !== 1) return { art: 'fremd', version: m.version };
      return { art: 'ok', id: m.id, installation: m.installation, laufwerk: st.dev };
    } catch (err) {
      if (err instanceof SyntaxError) return { art: 'fremd' };
      if (!fehlt(err)) throw err;
    }
    const inhalt = await fs.readdir(this.wurzel).catch((err) => (fehlt(err) ? [] : Promise.reject(err)));
    return inhalt.length ? { art: 'fremd' } : { art: 'neu', laufwerk: st.dev };
  }

  /** Legt Unterordner und Kennzeichen an → id; `anlegen` erlaubt, auch den Zielordner selbst anzulegen (nur Standardziel) */
  async einrichten(installation, { anlegen = false } = {}) {
    if (anlegen) await fs.mkdir(this.ordner, { recursive: true, mode: 0o700 });
    for (const o of [this.wurzel, this.staendeOrdner, this.inhaltOrdner]) await fs.mkdir(o, { mode: 0o700 }).catch((err) => (err.code === 'EEXIST' ? null : Promise.reject(err)));
    await fs.chmod(this.wurzel, 0o700).catch(() => {}); // manche Netzlaufwerke kennen keine Rechte
    await schreibeDatei(path.join(this.wurzel, 'LIESMICH.txt'), LIESMICH, { modus: 0o600 });
    const id = crypto.randomBytes(8).toString('hex');
    await schreibeDatei(path.join(this.wurzel, MARKE), JSON.stringify({ art: ART, version: 1, id, installation }, null, 2) + '\n', { modus: 0o600 });
    return id;
  }
  async uebernehmen(installation) {
    const m = await jsonLesen(path.join(this.wurzel, MARKE));
    await schreibeDatei(path.join(this.wurzel, MARKE), JSON.stringify({ ...m, installation }, null, 2) + '\n', { modus: 0o600 });
    return m.id;
  }

  /** Freier Platz in Byte oder null, wenn das Laufwerk es nicht verrät */
  async frei() {
    if (haken.frei) return haken.frei(this.ordner);
    return fs.statfs(this.ordner).then((s) => (s.blocks ? s.bavail * s.bsize : null), () => null);
  }

  // ---------- Löschliste (P29) ----------

  /** Inhalt oder null, wenn es noch keine gibt; wirft, wenn sie unbrauchbar ist */
  async loeschlisteLesen(gueltig) {
    let j;
    try {
      j = await jsonLesen(path.join(this.wurzel, LOESCHLISTE));
    } catch (err) {
      if (fehlt(err)) return null;
      if (!(err instanceof SyntaxError)) throw err;
    }
    if (!gueltig(j)) throw new SicherungsFehler('Die Löschliste am Sicherungsziel ist beschädigt.');
    return j;
  }
  loeschlisteSchreiben = (text) => schreibeDatei(path.join(this.wurzel, LOESCHLISTE), text + '\n', { modus: 0o600 });

  // ---------- Sperre ----------

  /** Nur ein Lauf je Ziel, auch über Programme hinweg (Server und Befehl). Eine verwaiste Sperre gilt nach 3 Minuten als frei.
   * `nurLesen`: Von einem schreibgeschützten Laufwerk lässt sich auch ohne Sperre zurückholen. */
  async mitSperre(fn, { nurLesen = false } = {}) {
    const datei = path.join(this.wurzel, 'sperre.json');
    const ich = { rechner: os.hostname(), pid: process.pid, kennung: crypto.randomBytes(6).toString('hex') };
    const inhalt = () => JSON.stringify({ ...ich, zeit: Date.now() });
    for (let n = 0; ; n++) {
      try {
        await fs.writeFile(datei, inhalt(), { flag: 'wx', mode: 0o600 });
        break;
      } catch (err) {
        if (nurLesen && ['EROFS', 'EACCES', 'EPERM'].includes(err.code)) return fn();
        if (err.code !== 'EEXIST') throw err;
        const s = await jsonLesen(datei).catch(() => null);
        const alter = Date.now() - (s?.zeit ?? (await fs.stat(datei).catch(() => null))?.mtimeMs ?? 0);
        const eigenerRechner = s?.rechner === ich.rechner;
        // Gleiche Nummer auf demselben Rechner kann nur ein früherer Lauf sein (im Container ist der Server immer Nummer 1)
        const tot = eigenerRechner && (s.pid === process.pid ? !this.gesperrt : !lebt(s.pid));
        if (n > 2 || !(tot || Math.abs(alter) > 180_000)) throw new SicherungsFehler('An diesem Ziel läuft gerade schon eine Sicherung oder Wiederherstellung.');
        await fs.rm(datei, { force: true });
      }
    }
    this.gesperrt = true;
    const puls = setInterval(() => void schreibeDatei(datei, inhalt(), { modus: 0o600 }).catch(() => {}), 20_000);
    try {
      return await fn();
    } finally {
      clearInterval(puls);
      this.gesperrt = false;
      await fs.rm(datei, { force: true }).catch(() => {});
    }
  }

  // ---------- Inhalte ----------

  objektPfad(hash) {
    if (!HASH_RE.test(hash)) throw new SicherungsFehler('Ungültige Prüfsumme');
    return path.join(this.inhaltOrdner, hash.slice(0, 2), hash);
  }
  async hatObjekt(hash, groesse) {
    const st = await fs.stat(this.objektPfad(hash)).catch((err) => (fehlt(err) ? null : Promise.reject(err)));
    return !!st?.isFile() && st.size === groesse;
  }

  /** Legt den Inhalt einer Datei ab (als Strom) → { hash, groesse, neu }; `neu` = lag noch nicht da */
  async ablegen(quelle, signal) {
    await haken.vorObjekt?.(quelle);
    const tmp = path.join(this.inhaltOrdner, `.neu-${process.pid}-${++zaehler}`);
    try {
      const { hash, groesse } = await kopieren(quelle, tmp, signal);
      if (await this.hatObjekt(hash, groesse)) {
        await fs.rm(tmp, { force: true });
        return { hash, groesse, neu: false };
      }
      const ziel = this.objektPfad(hash);
      await fs.mkdir(path.dirname(ziel), { recursive: true, mode: 0o700 });
      await ersetzen(tmp, ziel);
      return { hash, groesse, neu: true };
    } catch (err) {
      await fs.rm(tmp, { force: true }).catch(() => {});
      throw err;
    }
  }

  /** Liest den Inhalt zurück und vergleicht Größe und Prüfsumme */
  async objektStimmt(hash, groesse, signal) {
    const h = crypto.createHash('sha256');
    let n = 0;
    try {
      for await (const c of createReadStream(this.objektPfad(hash), { highWaterMark: 256 * 1024, signal })) {
        h.update(c);
        n += c.length;
      }
    } catch (err) {
      if (signal?.aborted) throw err;
      if (fehlt(err) || ['EIO', 'EACCES'].includes(err.code)) return false;
      throw err;
    }
    return n === groesse && h.digest('hex') === hash;
  }

  /** Kopiert einen Inhalt nach `ziel` (darf noch nicht da sein) und prüft ihn dabei; Beschädigtes bleibt nicht liegen */
  async herausholen(hash, ziel, signal) {
    let r;
    try {
      r = await kopieren(this.objektPfad(hash), ziel, signal);
    } catch (err) {
      if (fehlt(err)) throw new SicherungsFehler('Ein Inhalt fehlt in der Sicherung.');
      throw err;
    }
    if (r.hash === hash) return;
    await fs.rm(ziel, { force: true });
    throw new SicherungsFehler('Ein Inhalt der Sicherung ist beschädigt.');
  }

  // ---------- Stände ----------

  /** Angaben aller Stände, jüngste zuerst. Unlesbare stehen als { id, kaputt } dabei. */
  async staende() {
    const aus = [];
    for (const id of await fs.readdir(this.staendeOrdner).catch((err) => (fehlt(err) ? [] : Promise.reject(err)))) {
      if (!STAND_RE.test(id)) continue;
      const zeit = Date.parse(id.slice(0, 19).replace(/T(\d\d)-(\d\d)-(\d\d)/, 'T$1:$2:$3') + 'Z');
      const s = await jsonLesen(path.join(this.staendeOrdner, id, 'stand.json')).catch(() => null);
      if (s?.art !== ART || s.id !== id || !Array.isArray(s.welten) || !HASH_RE.test(s.liste)) {
        aus.push({ id, zeit, kaputt: true, welten: [] });
        continue;
      }
      const p = await jsonLesen(path.join(this.staendeOrdner, id, 'pruefung.json')).catch(() => null);
      aus.push({ ...s, ...(p ? { nachgeprueft: p.zeit, ...(p.schaden ? { schaden: p.schaden } : {}) } : {}) });
    }
    return aus.sort((a, b) => b.zeit - a.zeit || b.id.localeCompare(a.id));
  }

  /** Dateiliste eines Stands, gegen ihre Prüfsumme in stand.json geprüft */
  async liste(stand) {
    const text = await fs.readFile(path.join(this.staendeOrdner, stand.id, 'dateien.tsv'), 'utf8').catch(() => null);
    if (text === null || crypto.createHash('sha256').update(text).digest('hex') !== stand.liste) throw new SicherungsFehler(`Die Dateiliste des Stands ${stand.id} fehlt oder ist beschädigt.`);
    return listeLesen(text);
  }

  /** Macht aus Einträgen den Stand `id` (standId); erst das Umbenennen am Schluss lässt ihn erscheinen */
  async standAnlegen(id, angaben, eintraege) {
    if (!STAND_RE.test(id)) throw new SicherungsFehler('Ungültiger Stand');
    const neu = path.join(this.staendeOrdner, `.neu-${id}`);
    await fs.mkdir(neu, { mode: 0o700 });
    const text = listeSchreiben(eintraege);
    const stand = { art: ART, version: 1, id, ...angaben, liste: crypto.createHash('sha256').update(text).digest('hex') };
    for (const [name, inhalt] of [['dateien.tsv', text], ['stand.json', JSON.stringify(stand, null, 2) + '\n']]) {
      const fh = await fs.open(path.join(neu, name), 'wx', 0o600);
      try {
        await fh.writeFile(inhalt);
        await fh.sync().catch(() => {});
      } finally {
        await fh.close();
      }
    }
    await ersetzen(neu, path.join(this.staendeOrdner, id));
    return stand;
  }

  pruefungMerken = (id, schaden) => schreibeDatei(path.join(this.staendeOrdner, id, 'pruefung.json'), JSON.stringify({ zeit: haken.jetzt(), ...(schaden ? { schaden } : {}) }) + '\n', { modus: 0o600 });

  /** Entfernt nur die Dateien, die Yggdrasil selbst in den Ordner eines Stands legt */
  async #ordnerWeg(name) {
    const o = path.join(this.staendeOrdner, name);
    for (const d of ['stand.json', 'dateien.tsv', 'pruefung.json']) await fs.rm(path.join(o, d), { force: true });
    await fs.rmdir(o).catch(() => {});
  }
  async standLoeschen(id) {
    if (!STAND_RE.test(id)) throw new SicherungsFehler('Ungültiger Stand');
    await ersetzen(path.join(this.staendeOrdner, id), path.join(this.staendeOrdner, `.weg-${id}`)); // sofort weg, auch bei Abbruch
    await this.#ordnerWeg(`.weg-${id}`);
  }

  /** Reste eines abgebrochenen Laufs; nur unter der Sperre */
  async resteWeg() {
    for (const n of await fs.readdir(this.staendeOrdner)) if (/^\.(neu|weg)-/.test(n) && STAND_RE.test(n.slice(5))) await this.#ordnerWeg(n);
    for (const n of await fs.readdir(this.inhaltOrdner)) if (TMP_RE.test(n)) await fs.rm(path.join(this.inhaltOrdner, n), { force: true });
  }

  /** Löscht Stände nach `regeln` und danach Inhalte, die kein Stand mehr braucht → { staende, inhalte, frei } */
  async aufraeumen(regeln, signal) {
    const alle = await this.staende();
    const bleibt = bleibende(alle, regeln);
    let staende = 0;
    for (const s of alle)
      if (!bleibt.has(s.id)) {
        await this.standLoeschen(s.id);
        staende++;
      }
    const rest = alle.filter((s) => bleibt.has(s.id));
    if (rest.some((s) => s.kaputt)) throw new SicherungsFehler('Ein Stand ist unlesbar. Bis er entfernt oder repariert ist, wird kein alter Inhalt gelöscht.');
    const gebraucht = new Set();
    for (const s of rest) for (const e of await this.liste(s)) if (e.hash) gebraucht.add(e.hash); // wirft bei beschädigter Liste: dann nichts löschen
    let inhalte = 0;
    let frei = 0;
    for (const o of await fs.readdir(this.inhaltOrdner)) {
      if (!/^[0-9a-f]{2}$/.test(o)) continue;
      signal?.throwIfAborted();
      for (const n of await fs.readdir(path.join(this.inhaltOrdner, o)))
        if (HASH_RE.test(n) && n.startsWith(o) && !gebraucht.has(n)) {
          const p = path.join(this.inhaltOrdner, o, n);
          frei += (await fs.stat(p).catch(() => null))?.size ?? 0;
          await fs.rm(p, { force: true });
          inhalte++;
        }
    }
    return { staende, inhalte, frei };
  }
}

function lebt(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

/** Kopiert als Strom nach `ziel` (muss neu sein, Rechte 0600) und rechnet die Prüfsumme mit */
async function kopieren(quelle, ziel, signal) {
  const h = crypto.createHash('sha256');
  let groesse = 0;
  await pipeline(
    createReadStream(quelle, { highWaterMark: 256 * 1024 }),
    async function* (strom) {
      for await (const c of strom) {
        h.update(c);
        groesse += c.length;
        yield c;
      }
    },
    createWriteStream(ziel, { flags: 'wx', mode: 0o600 }),
    ...(signal ? [{ signal }] : []),
  );
  return { hash: h.digest('hex'), groesse };
}

const LIESMICH = `Sicherungen von Yggdrasil
=========================

VERTRAULICH: Hier liegen alle Welten, Benutzerkonten (Passwort-Hashes), Einladungslinks und der Schlüssel der Anmeldungen.
Wer diesen Ordner lesen kann, kann alles lesen. Nicht freigeben, nicht weitergeben. Nichts von Hand ändern oder löschen.

Aufbau
  staende/<Zeit in UTC>-<Zufall>/dateien.tsv   alle Dateien dieses Stands, je Zeile durch Tabulator getrennt:
                                               SHA-256 (oder "ordner"), Größe, Änderungszeit (ms), Merkmal, Pfad
  staende/<...>/stand.json                     Angaben zum Stand (Zeit, Welten, SHA-256 der Dateiliste)
  inhalt/<erste 2 Zeichen>/<SHA-256>           der unveränderte Inhalt der Datei

Normaler Weg
  Eine Welt: in Yggdrasil unter "Sicherung". Alles: npm run sicherung -- alles letzte --nach=<leerer Ordner>
  (Anleitung für den Ernstfall: docs/NAS.md)

Gelöschtes
  loeschliste.json nennt Konten und Welten (nur ihre Kennungen), die seither gelöscht oder gesperrt wurden. Beim Zurückholen des
  ganzen Datenordners von Hand gehört sie als .merkliste.json in den neuen Ordner, sonst ist Gelöschtes wieder da.

Ohne Yggdrasil, nur mit einer Shell (in diesem Ordner ausführen, STAND und ZIEL anpassen)

  STAND=2026-01-31T02-00-00Z-abc123; ZIEL=/pfad/zum/neuen/ordner
  T=$(printf '\\t')
  while IFS="$T" read -r hash groesse zeit merkmal pfad; do
    if [ "$hash" = ordner ]; then mkdir -p "$ZIEL/$pfad"; continue; fi
    mkdir -p "$(dirname "$ZIEL/$pfad")"
    cp "inhalt/$(printf %.2s "$hash")/$hash" "$ZIEL/$pfad"
  done < "staende/$STAND/dateien.tsv"

  Prüfen: In jedem Ordner inhalt/xx muss "sha256sum *" für jede Datei ihren eigenen Namen ausgeben.
`;
