// Ein Sicherungslauf (P26): Datenordner lesen, stimmigen Stand ablegen, prüfen, aufräumen. Dazu das Auslesen eines Stands.
//
// Stimmig heißt: Es gab einen Moment, in dem die Welt genau so auf der Platte lag. Dafür braucht es keine lange Sperre: Dateien
// auflisten, Geändertes ablegen, noch einmal auflisten. Sind beide Listen gleich und lief dabei kein Speichervorgang, gilt der Stand,
// sonst folgt eine weitere Runde, die nur noch das eben Geänderte kopiert. Erst wenn eine Welt mehrere Runden lang nie ruhig ist,
// warten neue Änderungen kurz (höchstens HALT_MS).
import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR } from './store.mjs';
import { anhalten, speichertGerade, warteAufRuhe } from './schreibsperre.mjs';
import { SicherungsFehler, UNTERORDNER, haken, pfadPruefen, standId } from './sicherungsspeicher.mjs';

const RUNDEN = 6; // ohne Halt
const RUNDEN_HALT = 4; // danach mit Halt
const HALT_MS = 2500;
/** So viel soll nach einer Sicherung noch frei sein */
export const RESERVE = 200 * 1024 * 1024;

// ---------- Was gehört dazu? ----------

/** Alles im Datenordner wird gesichert, auch Unbekanntes. Ausnahmen nur hier, jede mit Grund. */
export const AUSNAHMEN = [
  { grund: 'halb geschriebene Zwischendateien (dateien.mjs)', passt: (p) => p.endsWith('.ygg-tmp') },
  { grund: 'Welten, die gerade gelöscht oder ausgetauscht werden', passt: (p) => /^\.(geloescht|ersetzt|wiederherstellung)-[^/]+$/.test(p) },
  { grund: 'Wiki-Exporte, jederzeit neu erzeugbar', passt: (p) => p === '.export' },
  { grund: 'hochgeladene Vaults, die auf ihren Import warten (obsidianrouten.mjs)', passt: (p) => p === '.import' },
  { grund: 'die Sicherungen selbst', passt: (p) => path.basename(p) === UNTERORDNER && p.startsWith('.') },
  { grund: 'Vorschaubilder und Papierkorb des NAS, Ordnerdateien von Windows und macOS', passt: (p) => /(^|\/)(@eaDir|#recycle|@Recycle|\.DS_Store|Thumbs\.db)$/.test(p) },
];
const ausgenommen = (p) => AUSNAHMEN.some((a) => a.passt(p));

const merkmalVon = (st) => `${st.mtimeNs}/${st.ctimeNs}/${st.ino}`;

/**
 * Listet `start` (relativ zum Datenordner, '' = nur was zu keiner Welt gehört) auf:
 * { dateien: Map Pfad → { pfad, abs, merkmal, groesse, zeit, ctime }, ordner: Set, luecken: Set }
 */
async function auflisten(start) {
  const aus = { dateien: new Map(), ordner: new Set(), luecken: new Set() };
  async function lauf(rel) {
    let eintraege;
    try {
      eintraege = await fs.readdir(path.join(DATA_DIR, rel), { withFileTypes: true });
    } catch (err) {
      if (err.code !== 'ENOENT') aus.luecken.add(`${rel || '.'} (${err.code})`);
      return;
    }
    for (const e of eintraege) {
      const p = rel ? `${rel}/${e.name}` : e.name;
      if (ausgenommen(p) || (!start && !rel && e.isDirectory() && !e.name.startsWith('.'))) continue; // Welten kommen einzeln
      const abs = path.join(DATA_DIR, p);
      try {
        pfadPruefen(p, false);
        if (e.isDirectory()) {
          aus.ordner.add(p);
          await lauf(p);
          continue;
        }
        const st = await fs.stat(abs, { bigint: true }); // folgt Verknüpfungen auf Dateien: gesichert wird ihr Inhalt
        if (!st.isFile()) throw Object.assign(new Error(), { code: e.isSymbolicLink() ? 'Verknüpfung auf einen Ordner' : 'keine gewöhnliche Datei' });
        aus.dateien.set(p, { pfad: p, abs, merkmal: merkmalVon(st), groesse: Number(st.size), zeit: Math.round(Number(st.mtimeNs / 1000n) / 1000), ctime: Number(st.ctimeNs / 1_000_000n) });
      } catch (err) {
        if (err instanceof SicherungsFehler) aus.luecken.add(`${p} (Name nicht sicherbar)`);
        else if (err.code !== 'ENOENT') aus.luecken.add(`${p} (${err.code ?? err.message})`);
        else if (e.isSymbolicLink()) aus.luecken.add(`${p} (Verknüpfung ins Leere)`);
      }
    }
  }
  if (start) aus.ordner.add(start);
  await lauf(start);
  return aus;
}

const gleich = (a, b) =>
  a.dateien.size === b.dateien.size &&
  a.ordner.size === b.ordner.size &&
  [...a.ordner].every((o) => b.ordner.has(o)) &&
  [...a.dateien].every(([p, d]) => b.dateien.get(p)?.merkmal === d.merkmal && b.dateien.get(p).groesse === d.groesse);

/** Welten im Datenordner (wie listWorlds, ohne ihn anzulegen) */
export const weltOrdner = async () => (await fs.readdir(DATA_DIR, { withFileTypes: true })).filter((e) => e.isDirectory() && !e.name.startsWith('.') && !ausgenommen(e.name)).map((e) => e.name).sort();

// ---------- Sichern ----------

/** Legt einen Bereich (eine Welt oder '' für die Verwaltung) stimmig ab → { eintraege, luecken, unruhig } */
async function bereichAblegen(speicher, bereich, { bekannt, weiter, signal }) {
  const abgelegt = new Map(); // Pfad → { merkmal, hash, groesse } aus diesem Lauf
  let jetzt = await auflisten(bereich);
  for (let runde = 0; ; runde++) {
    const halten = !!bereich && runde >= RUNDEN;
    const loesen = halten ? anhalten(bereich, HALT_MS) : () => {};
    try {
      if (halten) {
        await warteAufRuhe(bereich, HALT_MS / 2);
        jetzt = await auflisten(bereich);
      }
      const ruhig = !speichertGerade(bereich);
      for (const d of jetzt.dateien.values()) {
        signal?.throwIfAborted();
        if (abgelegt.get(d.pfad)?.merkmal === d.merkmal) continue;
        const alt = bekannt(d);
        if (alt && (await speicher.hatObjekt(alt.hash, d.groesse))) abgelegt.set(d.pfad, { merkmal: d.merkmal, hash: alt.hash, groesse: d.groesse });
        else {
          try {
            const r = await speicher.ablegen(d.abs, signal);
            // Während des Lesens geändert? Dann passt das Merkmal in der nächsten Runde nicht mehr.
            abgelegt.set(d.pfad, { merkmal: d.merkmal, hash: r.hash, groesse: r.groesse });
            if (r.neu) weiter.neu(r);
          } catch (err) {
            if (err.path && !err.path.startsWith(speicher.wurzel) && ['ENOENT', 'EACCES', 'EPERM', 'EBUSY'].includes(err.code)) abgelegt.delete(d.pfad); // Quelle weg oder nicht lesbar
            else throw err;
          }
        }
        weiter.datei(d);
      }
      const danach = await auflisten(bereich);
      const fertig = ruhig && gleich(jetzt, danach);
      const letzte = runde >= RUNDEN + (bereich ? RUNDEN_HALT : 0) - 1;
      if (fertig || letzte) {
        const luecken = [...jetzt.luecken];
        const eintraege = [...jetzt.ordner].map((pfad) => ({ hash: null, pfad }));
        for (const d of jetzt.dateien.values()) {
          const a = abgelegt.get(d.pfad);
          if (a) eintraege.push({ hash: a.hash, groesse: a.groesse, zeit: d.zeit, merkmal: d.merkmal, pfad: d.pfad, abs: d.abs });
          else luecken.push(`${d.pfad} (nicht lesbar)`);
        }
        return { eintraege, luecken, unruhig: !fertig };
      }
      jetzt = danach;
    } finally {
      loesen();
    }
    await new Promise((r) => setTimeout(r, 20 * (runde + 1)));
  }
}

/**
 * Sichert alles oder nur `welt` in `speicher` (unter dessen Sperre aufrufen) → Stand.
 * `weltInfo(id)` liefert { name, besitzer } für die Angaben. `melde` bekommt { phase, erledigt, gesamt } in Byte.
 */
export async function standSichern(speicher, { id, zeit = haken.jetzt(), anlass, welt, weltInfo, melde = () => {}, signal }) {
  const beginn = Date.now();
  await speicher.resteWeg();
  const vorher = (await speicher.staende()).find((s) => !s.kaputt && s.umfang === 'alles');
  const alt = new Map();
  if (vorher) for (const e of await speicher.liste(vorher).catch(() => [])) if (e.hash) alt.set(e.pfad, e);
  // Unverändert laut Merkmal (Änderungs- und Statuszeit in ns, Dateinummer) → nicht neu lesen. Was kurz vor dem letzten Lauf geändert
  // wurde, zählt nicht: Eine zweite Änderung im selben Takt der Uhr bliebe sonst unbemerkt.
  const grenze = (vorher?.beginn ?? 0) - 2000;
  const bekannt = (d) => {
    const e = alt.get(d.pfad);
    return e && e.merkmal === d.merkmal && e.groesse === d.groesse && d.ctime < grenze ? e : null;
  };

  // Vorab: Wie viel ist neu, und passt es?
  melde({ phase: 'Vorbereiten', erledigt: 0, gesamt: 0 });
  const bereiche = welt ? [welt] : [...(await weltOrdner()), ''];
  let gesamt = 0;
  let noetig = 0;
  for (const b of bereiche)
    for (const d of (await auflisten(b)).dateien.values()) {
      gesamt += d.groesse;
      if (!bekannt(d)) noetig += d.groesse;
    }
  const frei = await speicher.frei();
  if (frei !== null && frei < noetig + Math.min(RESERVE, noetig + 20 * 1024 * 1024))
    throw Object.assign(new SicherungsFehler(`Kein Platz auf dem Sicherungsziel: ${mb(noetig)} nötig, ${mb(frei)} frei.`), { code: 'PLATZ' });

  const neue = []; // in diesem Lauf erstmals abgelegt
  let erledigt = 0;
  const weiter = {
    neu: (r) => neue.push(r),
    datei: (d) => {
      erledigt += d.groesse;
      melde({ phase: 'Sichern', erledigt: Math.min(erledigt, gesamt), gesamt });
    },
  };
  try {
    const eintraege = [];
    const luecken = [];
    const unruhig = [];
    const welten = [];
    for (const b of bereiche) {
      signal?.throwIfAborted();
      const r = await bereichAblegen(speicher, b, { bekannt, weiter, signal });
      if (b && r.eintraege.length <= 1 && !(await fs.stat(path.join(DATA_DIR, b)).catch(() => null))) continue; // inzwischen gelöscht
      for (const e of r.eintraege) eintraege.push(e);
      luecken.push(...r.luecken);
      if (r.unruhig && b) unruhig.push(b);
      if (b) welten.push({ id: b, ...(await weltInfo(b)), dateien: r.eintraege.filter((e) => e.hash).length, groesse: r.eintraege.reduce((s, e) => s + (e.groesse ?? 0), 0) });
    }

    // Prüfen: jeden Inhalt dieses Stands vom Ziel zurücklesen, auch die von früher übernommenen
    const inhalte = new Map();
    for (const e of eintraege) if (e.hash) inhalte.set(e.hash, e);
    const pruefGesamt = [...inhalte.values()].reduce((s, e) => s + e.groesse, 0);
    let geprueft = 0;
    let geheilt = 0;
    for (const [hash, e] of inhalte) {
      if (!(await speicher.objektStimmt(hash, e.groesse, signal))) {
        // Beschädigter Inhalt: aus dem Datenordner neu ablegen. Das repariert auch ältere Stände, die ihn benutzen.
        await fs.rm(speicher.objektPfad(hash), { force: true });
        const r = await speicher.ablegen(e.abs, signal).catch((err) => (signal?.aborted ? Promise.reject(err) : null));
        if (r?.hash !== hash || !(await speicher.objektStimmt(hash, e.groesse, signal))) throw new SicherungsFehler('Die Prüfung der Sicherung ist fehlgeschlagen: Ein Inhalt kam beschädigt am Ziel an.');
        geheilt++;
      }
      geprueft += e.groesse;
      melde({ phase: 'Prüfen', erledigt: geprueft, gesamt: pruefGesamt });
    }
    signal?.throwIfAborted();
    return await speicher.standAnlegen(
      id ?? standId(zeit),
      {
        zeit,
        beginn,
        anlass,
        umfang: welt ? 'welt' : 'alles',
        dateien: eintraege.filter((e) => e.hash).length,
        groesse: eintraege.reduce((s, e) => s + (e.groesse ?? 0), 0),
        neu: neue.reduce((s, r) => s + r.groesse, 0),
        geprueft: true,
        welten,
        ...(geheilt ? { geheilt } : {}),
        ...(luecken.length ? { luecken: luecken.slice(0, 50), lueckenZahl: luecken.length } : {}),
        ...(unruhig.length ? { unruhig } : {}),
      },
      eintraege,
    );
  } catch (err) {
    // Platz wieder freigeben: Was dieser Lauf neu abgelegt hat, braucht noch kein Stand. Bei „Beenden“ bleibt es für den nächsten Lauf.
    if (!signal?.aborted) for (const r of neue) await fs.rm(speicher.objektPfad(r.hash), { force: true }).catch(() => {});
    throw err;
  }
}

const mb = (n) => `${Math.ceil(n / 1024 / 1024).toLocaleString('de-DE')} MB`;

// ---------- Auslesen ----------

/** Dateien mit Geheimnissen: nur für den Besitzer des Servers lesbar */
const GEHEIM = /^(\.konten\.json|\.zugang\.json|\.internet\.json|\.sicherungsstand\.json|\.welt\.json|\.spieler\.json|\.merkliste\.json|\.meldungen\.json|\.rechtliches\.json)$/;

/** Prüft vorab alle Inhalte der Einträge → Pfade, die fehlen oder beschädigt sind */
export async function schaeden(speicher, eintraege, { melde = () => {}, signal } = {}) {
  const urteil = new Map();
  const kaputt = [];
  const gesamt = eintraege.reduce((s, e) => s + (e.hash ? e.groesse : 0), 0);
  let erledigt = 0;
  for (const e of eintraege) {
    if (!e.hash) continue;
    signal?.throwIfAborted();
    if (!urteil.has(e.hash)) urteil.set(e.hash, await speicher.objektStimmt(e.hash, e.groesse, signal));
    if (!urteil.get(e.hash)) kaputt.push(e.pfad);
    erledigt += e.groesse;
    melde({ phase: 'Prüfen', erledigt, gesamt });
  }
  return kaputt;
}

/** Schreibt Einträge in den leeren Ordner `ziel`; `ohne` = Pfadanfang, der wegfällt (die Welt). Jede Datei wird beim Schreiben geprüft. */
export async function auslesen(speicher, eintraege, ziel, { ohne = '', auslassen = new Set(), melde = () => {}, signal } = {}) {
  const wurzel = path.resolve(ziel);
  const gesamt = eintraege.reduce((s, e) => s + (e.hash ? e.groesse : 0), 0);
  let erledigt = 0;
  for (const e of eintraege) {
    signal?.throwIfAborted();
    pfadPruefen(e.pfad);
    if (auslassen.has(e.pfad) || (ohne && e.pfad === ohne)) continue;
    if (ohne && !e.pfad.startsWith(`${ohne}/`)) throw new SicherungsFehler('Pfad außerhalb der Welt');
    const p = path.join(wurzel, ohne ? e.pfad.slice(ohne.length + 1) : e.pfad);
    if (!p.startsWith(wurzel + path.sep)) throw new SicherungsFehler('Pfad außerhalb des Ziels'); // doppelt genäht
    if (!e.hash) {
      await fs.mkdir(p, { recursive: true });
      continue;
    }
    await fs.mkdir(path.dirname(p), { recursive: true });
    await speicher.herausholen(e.hash, p, signal);
    await fs.utimes(p, new Date(), new Date(e.zeit)).catch(() => {});
    if (!GEHEIM.test(path.basename(p))) await fs.chmod(p, 0o666 & ~process.umask()).catch(() => {});
    erledigt += e.groesse;
    melde({ phase: 'Wiederherstellen', erledigt, gesamt });
  }
}

/** Einträge einer Welt aus einer Dateiliste */
export const weltEintraege = (liste, welt) => liste.filter((e) => e.pfad === welt || e.pfad.startsWith(`${welt}/`));
