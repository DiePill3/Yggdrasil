// Speicherverbrauch und Grenzen je Konto (P27). Eine Welt zählt bei ihrem Besitzer, egal wer hochlädt, auch im Papierkorb der
// Welten. Gilt nur mit Benutzerkonten; ohne sie bucht und begrenzt hier nichts.
//
// Jeder Schreibvorgang läuft durch `schreibeDatei` (dateien.mjs) und wird dort vorher gebucht (`buchen`); Uploads buchen über
// `stromSpeichern`. Prüfen und Reservieren geschehen ohne Unterbrechung, deshalb halten die Grenzen auch bei gleichzeitigen
// Uploads. Je Welt steht der Verbrauch im Arbeitsspeicher: einmal gemessen, dann mitgezählt, regelmäßig und vor jeder Absage
// neu gemessen. Während einer Messung Geschriebenes zählt doppelt statt gar nicht; die nächste Messung berichtigt das.
import fs from 'node:fs/promises';
import path from 'node:path';
import { buchhalterSetzen, ersetzen, zwischenDatei } from './dateien.mjs';
import { alleKonten, grenzenVon, kontenAktiv, kontoMitId, reserveBytes } from './konten.mjs';
import { DATA_DIR, HttpError } from './basis.mjs';
import { worldDir } from './store.mjs';
import { nochErlaubt, stuecke } from './rumpf.mjs';
import { jetzt } from './uhr.mjs';

const MB = 1024 * 1024;
export const WELTKORB = path.join(DATA_DIR, '.weltpapierkorb');

/** So alt darf eine Messung werden, bevor im Hintergrund neu gemessen wird */
const MESSUNG_MS = 10 * 60_000;
/** Vor einer Absage wird neu gemessen, außer die Messung ist jünger */
const FRISCH_MS = 5000;
const BESTAND_MS = 60_000;
/** Verwaltungsdateien (Spieler, Musik, Notizen …) dürfen immer geschrieben werden, solange sie klein bleiben */
const VERWALTUNG_MAX = MB;
const SCHRITT = MB;
const BLOCK = 4096;

/** Belegter Platz: in ganzen Blöcken wie auf dem Datenträger, sonst wären Millionen winziger Dateien fast umsonst */
export const belegung = (bytes) => Math.ceil(bytes / BLOCK) * BLOCK;
/** Spielraum für Änderungen an Vorhandenem, damit ein Spielabend nicht mitten im Zug an der Grenze hängen bleibt */
export const spielraum = (grenze) => Math.min(5 * MB, Math.floor(grenze / 20));

export const groesseText = (b) =>
  b < MB ? `${Math.ceil(b / 1024)} kB` : b < 1024 * MB ? `${(b / MB).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB` : `${(b / 1024 / MB).toLocaleString('de-DE', { maximumFractionDigits: 2 })} GB`;

// ---------- Bestand: welche Welt gehört wem ----------

/** Ordner → { besitzer, korb, summe?, gemessen, veraltet, offen, zuwachs, messung, version } */
const welten = new Map();
let bestandZeit = -Infinity;
let bestandLauf = null;

function eintrag(dir) {
  let e = welten.get(dir);
  if (!e) welten.set(dir, (e = { besitzer: null, korb: path.dirname(dir) === WELTKORB, summe: undefined, gemessen: 0, veraltet: false, offen: 0, zuwachs: 0, messung: null, version: 0 }));
  return e;
}

async function besitzerLesen(dir) {
  try {
    const b = JSON.parse(await fs.readFile(path.join(dir, '.welt.json'), 'utf8')).besitzer;
    return typeof b === 'string' && b ? b : null;
  } catch {
    return null;
  }
}

async function bestandLesen() {
  const start = jetzt();
  const ordner = async (wurzel) =>
    (await fs.readdir(wurzel, { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => path.join(wurzel, e.name));
  const vorher = new Map([...welten].map(([d, e]) => [d, e.version]));
  const da = new Set([...(await ordner(DATA_DIR)), ...(await ordner(WELTKORB))]);
  for (const dir of da) {
    const b = await besitzerLesen(dir);
    if ((welten.get(dir)?.version ?? 0) === (vorher.get(dir) ?? 0)) eintrag(dir).besitzer = b; // sonst gerade eben geändert
  }
  for (const [dir, e] of welten) if (!da.has(dir) && !e.offen && e.version === vorher.get(dir)) welten.delete(dir);
  bestandZeit = start;
}

/** Liest nach, wem welche Welt gehört (höchstens jede Minute; `neu` erzwingt es, etwa nach Import oder Wiederherstellen) */
export async function bestand(neu = false) {
  if (!neu && jetzt() - bestandZeit < BESTAND_MS) return;
  if (neu && bestandLauf) await bestandLauf;
  await (bestandLauf ??= bestandLesen().finally(() => (bestandLauf = null)));
}

/** Neue Welt oder neuer Besitzer, sofort wirksam */
export function besitzMerken(dir, besitzer) {
  const e = eintrag(dir);
  e.besitzer = besitzer;
  e.version++;
}
/** Welt in den Papierkorb, zurück oder (ohne `nach`) endgültig weg */
export function ordnerGewechselt(von, nach) {
  const e = welten.get(von);
  welten.delete(von);
  if (!e || !nach) return;
  e.korb = path.dirname(nach) === WELTKORB;
  e.version++;
  welten.set(nach, e);
}

const eigene = (kontoId) => [...welten.entries()].filter(([, e]) => e.besitzer === kontoId);

// ---------- Messen ----------

/** Belegter Platz eines Ordners; halbfertige Uploads zählen nicht, die sind schon reserviert */
export async function ordnerGroesse(dir) {
  let summe = 0;
  const lauf = async (d) => {
    for (const e of await fs.readdir(d, { withFileTypes: true }).catch(() => [])) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) {
        summe += BLOCK;
        await lauf(p);
      } else if (e.isFile() && !e.name.endsWith('.ygg-tmp')) summe += belegung((await fs.stat(p).catch(() => null))?.size ?? 0);
    }
  };
  await lauf(dir);
  return summe;
}

function messen(dir, e) {
  return (e.messung ??= (async () => {
    e.veraltet = false;
    e.zuwachs = 0;
    const start = jetzt();
    const summe = await ordnerGroesse(dir);
    e.summe = summe + e.zuwachs;
    e.gemessen = e.zuwachs ? start - MESSUNG_MS + 30_000 : start; // ungenau: bald noch einmal
  })().finally(() => (e.messung = null)));
}

const bereit = (e) => e.summe !== undefined && !e.veraltet;
async function messenAlle(liste) {
  for (let i = 0; i < liste.length; i += 4) await Promise.all(liste.slice(i, i + 4).map(([d, e]) => messen(d, e)));
}
async function vorbereiten(liste) {
  await messenAlle(liste.filter(([, e]) => !bereit(e)));
  for (const [d, e] of liste) if (jetzt() - e.gemessen > MESSUNG_MS) void messen(d, e).catch(() => {});
}

/** Nach dem Löschen: beim nächsten Bedarf neu messen */
export function verbrauchVeraltet(world) {
  const e = welten.get(worldDir(world));
  if (e) e.veraltet = true;
}

const summeVon = (liste) => liste.reduce((s, [, e]) => s + (e.summe ?? 0) + e.offen, 0);

/** { belegt, welten, korb } eines Kontos */
export async function kontoVerbrauch(kontoId) {
  await bestand();
  const liste = eigene(kontoId);
  await vorbereiten(liste);
  return { belegt: summeVon(liste), welten: liste.filter(([, e]) => !e.korb).length, korb: liste.filter(([, e]) => e.korb).length };
}
/** Belegter Platz einer Welt (Ordner) */
export async function ordnerVerbrauch(dir) {
  const e = eintrag(dir);
  await vorbereiten([[dir, e]]);
  return e.summe + e.offen;
}

// ---------- Datenträger ----------

let platte = { frei: Infinity, gesamt: 0, zeit: -Infinity };
let geschrieben = 0; // seit der letzten Messung
let offenGesamt = 0;
let platteMessen = async () => {
  const s = await fs.statfs(DATA_DIR);
  return { frei: s.bavail * s.bsize, gesamt: s.blocks * s.bsize };
};
/** Nur für Prüfskripte: voller Datenträger */
export const plattenmesserSetzen = (fn) => {
  platteMessen = fn;
  platte.zeit = -Infinity;
};
export async function platteStand() {
  if (jetzt() - platte.zeit > FRISCH_MS) {
    const zeit = jetzt();
    const p = await platteMessen().catch(() => ({ frei: Infinity, gesamt: 0 })); // Dateisystem ohne Auskunft: keine Reserve prüfen
    platte = { ...p, zeit };
    geschrieben = 0;
  }
  return { frei: platte.frei - geschrieben, gesamt: platte.gesamt };
}

// ---------- Reservieren ----------

const zuVoll = (grenze) =>
  new HttpError(
    413,
    `Der Speicherplatz ist aufgebraucht (Grenze ${groesseText(grenze)}, zählt beim Besitzer der Welt). Lesen, Löschen und Herunterladen gehen weiter. Platz schaffen: Papierkorb leeren oder unter ⚙️ → „Speicher“ alte Dateien löschen.`,
  );
const plattenVoll = () => new HttpError(507, 'Auf dem Server ist gerade zu wenig Platz frei. Größere Dateien lassen sich im Moment nicht speichern; bitte dem Betreiber melden.');

/**
 * Hält `bytes` für die Welt frei, bis `fertig` oder `weg` kommt. `art`: 'upload' und 'neu' bis zur Grenze, 'aendern' mit
 * Spielraum darüber, 'verwaltung' immer. Wirft 413 (Konto voll) oder 507 (Datenträger voll).
 */
export async function reservieren(dir, bytes, art) {
  const e = eintrag(dir);
  let menge = 0;
  let zu = false;
  const holen = async (mehr) => {
    if (mehr <= 0 || art === 'verwaltung') return void buchen(Math.max(0, mehr));
    if (art === 'upload' || mehr > MB) await platteStand();
    for (let nachgemessen = false; ; ) {
      await bestand();
      const konto = kontoMitId(e.besitzer);
      const grenze = konto ? grenzenVon(konto).speicher : null;
      const liste = grenze === null ? [] : eigene(konto.id);
      if (liste.some(([, x]) => !bereit(x))) {
        await vorbereiten(liste);
        continue; // inzwischen kann sich Besitz oder Grenze geändert haben
      }
      // Ab hier ohne Unterbrechung bis zum Reservieren
      if (grenze !== null && summeVon(liste) + mehr > grenze + (art === 'aendern' ? spielraum(grenze) : 0)) {
        const alte = nachgemessen ? [] : liste.filter(([, x]) => jetzt() - x.gemessen > FRISCH_MS);
        if (!alte.length) throw zuVoll(grenze);
        nachgemessen = true;
        await messenAlle(alte);
        continue;
      }
      if ((art === 'upload' || mehr > MB) && platte.frei - geschrieben - offenGesamt - mehr < reserveBytes()) throw plattenVoll();
      return void buchen(mehr);
    }
  };
  const buchen = (n) => {
    menge += n;
    e.offen += n;
    offenGesamt += n;
  };
  const frei = () => {
    if (zu) return false;
    zu = true;
    e.offen -= menge;
    offenGesamt -= menge;
    return true;
  };
  await holen(bytes);
  return {
    /** Sorgt dafür, dass insgesamt mindestens `gesamt` Bytes reserviert sind */
    mindestens: async (gesamt) => {
      if (gesamt > menge) await holen(gesamt - menge);
    },
    /** Geschrieben: `delta` ist der wirkliche Zuwachs */
    fertig(delta) {
      if (!frei()) return;
      if (delta > 0) {
        geschrieben += delta;
        if (e.messung) e.zuwachs += delta;
      }
      if (e.summe !== undefined) e.summe = Math.max(0, e.summe + delta);
    },
    weg: frei,
  };
}

/** Grenzen, die in dieser Welt gelten (die ihres Besitzers); null = keine */
export async function grenzenDerWelt(world) {
  if (!kontenAktiv()) return null;
  await bestand();
  const konto = kontoMitId(eintrag(worldDir(world)).besitzer);
  return konto ? grenzenVon(konto) : null;
}

// ---------- Alle Schreibvorgänge ----------

const groesseVon = async (p) => belegung((p && (await fs.stat(p).catch(() => null))?.size) || 0);

/** Bucht jedes `schreibeDatei` in eine Welt. → Rückruf (gelungen) oder null (nicht in einer Welt) */
buchhalterSetzen(async (ziel, bytes, ersetzt) => {
  if (!kontenAktiv()) return null;
  const teile = path.relative(DATA_DIR, path.resolve(ziel)).split(path.sep);
  if (teile.length < 2 || teile[0].startsWith('.') || path.isAbsolute(teile[0])) return null;
  const dir = path.join(DATA_DIR, teile[0]);
  const [bisher, verschoben] = await Promise.all([groesseVon(ziel), groesseVon(ersetzt)]);
  const delta = belegung(bytes) - bisher - verschoben;
  const medium = teile[1] === '.bilder' || teile[1] === '.audio';
  const version = teile[1] === '.versionen';
  const klein = bytes <= VERWALTUNG_MAX && ((teile.length === 2 && teile[1].startsWith('.')) || (teile[1] === '.papierkorb' && teile[2] === 'index.json'));
  if (delta > 0 && !version && !klein) {
    const g = await grenzenDerWelt(teile[0]);
    const max = medium ? g?.datei : g?.dokument;
    if (max != null && bytes > max) throw new HttpError(413, `${medium ? 'Die Datei' : 'Das Dokument'} ist zu groß (${groesseText(bytes)}, erlaubt sind ${groesseText(max)}).`);
  }
  const b = await reservieren(dir, Math.max(0, delta), klein ? 'verwaltung' : medium ? 'upload' : bisher || verschoben || version ? 'aendern' : 'neu');
  return (gelungen) => (gelungen ? b.fertig(delta) : b.weg());
});

/**
 * Speichert einen Datenstrom (Upload) als `ordner`/`datei`: erst in eine Zwischendatei, die bei jedem Fehler verschwindet.
 * Die gemeldete Länge wird vorab reserviert; fehlt sie oder stimmt sie nicht, wächst die Reservierung mit.
 * `jedesStueck(chunk)` sieht den Inhalt, `amEnde(groesse)` darf vor dem Sichtbarmachen noch ablehnen. → Größe
 */
export async function stromSpeichern(world, ordner, datei, strom, { max, jedesStueck, amEnde }) {
  const g = await grenzenDerWelt(world);
  const hoechstens = Math.min(max, g?.datei ?? Infinity);
  const zuGross = () => new HttpError(413, `Datei zu groß (höchstens ${groesseText(hoechstens)})`);
  const gemeldet = Number(strom.headers?.['content-length']);
  const laenge = Number.isSafeInteger(gemeldet) && gemeldet > 0 ? gemeldet : 0;
  if (laenge > hoechstens) throw zuGross();
  const platz = kontenAktiv() ? await reservieren(worldDir(world), belegung(laenge || SCHRITT), 'upload') : null;
  const ziel = path.join(ordner, datei);
  const tmp = zwischenDatei(ziel);
  let groesse = 0;
  let fh = null;
  try {
    await fs.mkdir(ordner, { recursive: true });
    fh = await fs.open(tmp, 'wx');
    const seit = Date.now();
    for await (const c of stuecke(strom)) {
      groesse += c.length;
      if (groesse > hoechstens) throw zuGross();
      await platz?.mindestens(groesse <= laenge ? 0 : belegung(Math.ceil(groesse / SCHRITT) * SCHRITT));
      jedesStueck?.(c);
      await fh.write(c);
    }
    if (!groesse) throw new HttpError(400, 'Leere Datei');
    amEnde?.(groesse);
    await nochErlaubt(strom, seit);
    await fh.close();
    fh = null;
    await ersetzen(tmp, ziel);
    platz?.fertig(belegung(groesse));
    return groesse;
  } catch (err) {
    await fh?.close().catch(() => {});
    await fs.rm(tmp, { force: true, maxRetries: 3 }).catch(() => {});
    platz?.weg();
    throw err;
  }
}

/** Exporte zählen zu keinem Konto (sie verschwinden nach einem Tag), müssen aber über der Reserve des Datenträgers bleiben (P28) */
export async function platzFuerExport(bytes) {
  if (kontenAktiv() && (await platteStand()).frei - offenGesamt - bytes < reserveBytes()) throw plattenVoll();
  geschrieben += bytes;
}

/** Neuer Ordner in einer Welt: belegt einen Block */
export async function ordnerBuchen(world, fn) {
  if (!kontenAktiv()) return fn();
  const b = await reservieren(worldDir(world), BLOCK, 'neu');
  try {
    const r = await fn();
    b.fertig(BLOCK);
    return r;
  } finally {
    b.weg();
  }
}

// ---------- Welten: Zahl und Besitzwechsel ----------

/** Wirft, wenn das Konto keine weitere Welt haben darf. Nur innerhalb von `geordnet` (konten.mjs) aufrufen. */
export async function weltFrei(kontoId, { fremd = false } = {}) {
  await bestand(true);
  const max = grenzenVon(kontoMitId(kontoId)).welten;
  const n = eigene(kontoId).filter(([, e]) => !e.korb).length;
  if (max !== null && n >= max && fremd) throw new HttpError(409, `Das Konto ${kontoMitId(kontoId).anzeige} hat schon so viele Welten, wie es haben darf (${max}). Bitte erst eine Welt löschen oder die Grenze anheben.`);
  if (max !== null && n >= max) throw new HttpError(409, `Du hast schon ${n} ${n === 1 ? 'Welt' : 'Welten'}, mehr sind für dein Konto nicht vorgesehen. Lösche eine Welt oder frag einen Admin.`);
}

/**
 * Prüft, ob alle neuen Besitzer Platz für ihre Welten haben, und schreibt sie ihnen im selben Schritt zu (alles oder nichts).
 * `wechsel`: [{ dir, an }] → Rückruf, der die Zuordnung zurücknimmt. Nur innerhalb von `geordnet`.
 */
export async function umbuchen(wechsel) {
  await bestand(true);
  const empfaenger = [...new Set(wechsel.map((w) => w.an))];
  const beteiligt = () => [...wechsel.map((w) => [w.dir, eintrag(w.dir)]), ...empfaenger.flatMap(eigene)];
  while (beteiligt().some(([, e]) => !bereit(e))) await vorbereiten(beteiligt());
  for (const an of empfaenger) {
    const g = grenzenVon(kontoMitId(an));
    const alt = eigene(an);
    const neu = wechsel.filter((w) => w.an === an).map((w) => [w.dir, eintrag(w.dir)]).filter(([, e]) => e.besitzer !== an);
    const zuVieleWelten = g.welten !== null && alt.filter(([, e]) => !e.korb).length + neu.length > g.welten;
    if (zuVieleWelten || (g.speicher !== null && summeVon(alt) + summeVon(neu) > g.speicher))
      throw new HttpError(409, `${kontoMitId(an).anzeige} kann die Welt nicht übernehmen: Das Konto hat ${zuVieleWelten ? 'schon so viele Welten, wie es haben darf' : 'nicht genug freien Speicherplatz'}.`);
  }
  const vorher = wechsel.map((w) => [w.dir, eintrag(w.dir).besitzer]);
  for (const w of wechsel) besitzMerken(w.dir, w.an);
  return () => vorher.forEach(([dir, b]) => besitzMerken(dir, b));
}

/**
 * Bucht eine Welt aus einer Sicherung (P26): `dir` belegt gleich `bytes` und gehört `kontoId`. Wirft 413, wenn das Konto dafür zu
 * voll ist; ein kleinerer Stand als der jetzige passt immer. `nurPruefen`: nichts buchen. → Rückruf, der die Buchung zurücknimmt
 */
export async function weltBuchen(dir, kontoId, bytes, { nurPruefen = false } = {}) {
  if (!kontenAktiv()) return () => {};
  await bestand();
  const konto = kontoMitId(kontoId);
  const grenze = konto ? grenzenVon(konto).speicher : null;
  while (eigene(kontoId).some(([, e]) => !bereit(e))) await vorbereiten(eigene(kontoId));
  const da = welten.get(dir);
  const bisher = da?.besitzer === kontoId ? da.summe : 0;
  if (grenze !== null && bytes > bisher && summeVon(eigene(kontoId)) - bisher + bytes > grenze)
    throw new HttpError(413, `Dafür ist im Konto ${konto.anzeige} nicht genug Speicherplatz frei: Der Stand braucht ${groesseText(bytes)}, die Grenze liegt bei ${groesseText(grenze)}.`);
  if (nurPruefen) return () => {};
  const alt = da && { besitzer: da.besitzer, summe: da.summe };
  besitzMerken(dir, kontoId);
  Object.assign(welten.get(dir), { summe: bytes, gemessen: jetzt(), veraltet: false });
  return () => {
    if (!alt) return void welten.delete(dir);
    besitzMerken(dir, alt.besitzer);
    Object.assign(welten.get(dir), { summe: alt.summe, veraltet: true });
  };
}

/** Für die Verwaltung: Verbrauch aller Konten auf einmal → Map Konto → { belegt, welten, korb } */
export async function alleVerbraeuche() {
  await bestand();
  await vorbereiten([...welten.entries()]);
  const aus = new Map(alleKonten().map((k) => [k.id, { belegt: 0, welten: 0, korb: 0 }]));
  for (const [, e] of welten) {
    const k = aus.get(e.besitzer);
    if (!k) continue;
    k.belegt += (e.summe ?? 0) + e.offen;
    e.korb ? k.korb++ : k.welten++;
  }
  return aus;
}
