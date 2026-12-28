// Import und Export für Obsidian in der Oberfläche (P33). Der Browser schickt den Vault immer als ein ZIP, auch wenn jemand einen
// Ordner auswählt. Es liegt höchstens eine Stunde in <Daten>/.import/<Kennung>/, je Person nur eines.
//
//   hochladen → Vorschau (neue oder vorhandene Welt, beliebig oft) → übernehmen
//
// Übernommen wird ganz oder gar nicht: Eine neue Welt entsteht fertig in der Zwischenablage und wird dann umbenannt. In einer
// vorhandenen Welt merkt sich der Import jede Änderung und nimmt sie zurück, wenn etwas scheitert oder jemand abbricht.
import crypto from 'node:crypto';
import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { DATA_DIR, HttpError } from './basis.mjs';
import { readBody, send } from './antworten.mjs';
import { beimBeenden } from './beenden.mjs';
import { importEinhaengen, importVorbereiten, weltAngaben } from './besitz.mjs';
import { schreibeDatei } from './dateien.mjs';
import { weltMelden } from './ereignisse.mjs';
import { grenzenVon, kontoMitId } from './konten.mjs';
import { ANGABEN_DATEI, GRUND_VERSTECKT, GRUND_ZEICHNUNG, dateiArt, istMedium, klein, notiz, typAusWort, vaultAuswerten } from './obsidian.mjs';
import { sichererName, vaultDateien } from './obsidianexport.mjs';
import { protokollFehler } from './protokoll.mjs';
import { questNotizenUmziehen } from './quests.mjs';
import { nochErlaubt, stuecke } from './rumpf.mjs';
import { spielerUmziehen } from './spieler.mjs';
import { MEDIEN_MAX, WELT_TEXT_MAX, dateiSlug, kartenNacheinander, listTypes, loadWorld, saveCard, saveTypes, serializeCard, typenSauber, worldDir } from './store.mjs';
import { belegung, grenzenDerWelt, groesseText, platzFuerExport, reservieren, stromSpeichern, verbrauchVeraltet, weltBuchen } from './verbrauch.mjs';
import { verlaufUmziehen } from './versionen.mjs';
import { entpacken, entpackeGanz, zipVerzeichnis } from './ziplesen.mjs';
import { zipAntwort } from './zip.mjs';
import { personSchluessel } from './zugang.mjs';

const MB = 1024 * 1024;
const ABLAGE = path.join(DATA_DIR, '.import');
/** So lange wartet ein hochgeladener Vault auf seinen Import */
export const IMPORT_MINUTEN = 60;
/** Größtes ZIP, größte Notiz, alle Notizen zusammen, alle benutzten Medien zusammen, Zahl der Dateien */
export const VAULT_GRENZEN = { zip: 500 * MB, notiz: 2 * MB, text: 50 * MB, medien: 2048 * MB, dateien: 20_000 };
/** Lange Listen im Bericht: so viele Einträge gehen an den Browser, dazu die Gesamtzahl */
const LISTE_MAX = 300;

const importe = new Map(); // Kennung → { id, person, dir, zip, name, uhr, laeuft: AbortController|null }

const ABGEBROCHEN = Symbol('abgebrochen');
const abbruch = () => Object.assign(new Error('Import abgebrochen'), { [ABGEBROCHEN]: true });
const nurLeitung = (wer) => {
  if (wer.rolle === 'spieler') throw new HttpError(403, 'Nur die Spielleitung darf das');
};

// ---------- Zwischenablage ----------

async function verwerfen(imp) {
  clearTimeout(imp.uhr);
  importe.delete(imp.id);
  await fs.rm(imp.dir, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
}

function frist(imp) {
  clearTimeout(imp.uhr);
  imp.uhr = setTimeout(() => (imp.laeuft ? frist(imp) : void verwerfen(imp)), IMPORT_MINUTEN * 60_000);
  imp.uhr.unref();
}

function importVon(req, wer, id) {
  const imp = importe.get(String(id ?? ''));
  if (!imp || imp.person !== personSchluessel(req, wer)) throw new HttpError(404, 'Der hochgeladene Vault ist nicht mehr da. Bitte noch einmal auswählen.');
  frist(imp);
  return imp;
}

/** Beim Start alles, später was niemandem mehr gehört (pflege.mjs) */
export async function importeAufraeumen() {
  for (const n of await fs.readdir(ABLAGE).catch(() => [])) if (!importe.has(n)) await fs.rm(path.join(ABLAGE, n), { recursive: true, force: true }).catch(() => {});
}

beimBeenden(() => {
  for (const imp of importe.values()) imp.laeuft?.abort();
}, 'anfang');

/** POST /api/import/obsidian?name=<Dateiname> – ZIP als Rohdaten → { id, name } */
export async function vaultHochladen({ req, res, url, wer }) {
  nurLeitung(wer);
  const person = personSchluessel(req, wer);
  const laenge = Number(req.headers['content-length']);
  if (!Number.isSafeInteger(laenge) || laenge <= 0) throw new HttpError(411, 'Die Größe der Datei fehlt.');
  const grenze = wer.konto ? grenzenVon(kontoMitId(wer.konto.id) ?? wer.konto).speicher : null;
  const max = Math.min(VAULT_GRENZEN.zip, grenze ?? Infinity);
  if (laenge > max) throw new HttpError(413, `Der Vault ist zu groß (${groesseText(laenge)}, höchstens ${groesseText(max)}). Lass große Anhänge weg oder teile ihn auf.`);
  for (const alt of [...importe.values()].filter((i) => i.person === person)) {
    if (alt.laeuft) throw new HttpError(409, 'Es läuft schon ein Import. Bitte warten, bis er fertig ist.');
    await verwerfen(alt);
  }
  await platzFuerExport(laenge);
  const id = crypto.randomBytes(16).toString('hex');
  const dir = path.join(ABLAGE, id);
  const imp = { id, person, dir, zip: path.join(dir, 'vault.zip'), name: '', uhr: null, laeuft: null };
  importe.set(id, imp);
  frist(imp);
  try {
    await fs.mkdir(dir, { recursive: true });
    const fh = await fs.open(imp.zip, 'wx');
    const seit = Date.now();
    let groesse = 0;
    try {
      for await (const c of stuecke(req)) {
        if ((groesse += c.length) > laenge) throw new HttpError(400, 'Die Datei ist größer als angekündigt.');
        await fh.write(c);
      }
    } finally {
      await fh.close();
    }
    if (groesse !== laenge) throw new HttpError(400, 'Die Datei kam nicht vollständig an. Bitte noch einmal versuchen.');
    await nochErlaubt(req, seit);
    const v = await archivOrdnen(imp);
    if (![...v.sichtbar.keys()].some((r) => dateiArt(r) === 'notiz')) throw new HttpError(400, 'Darin sind keine Notizen (.md). Bitte den Ordner deines Vaults oder ein ZIP davon auswählen.');
    const vorschlag = v.angaben?.name || v.wurzel || String(url.searchParams.get('name') ?? '').replace(/\.zip$/i, '');
    imp.name = sichererName(vorschlag, 'Mein Vault').slice(0, 80);
    return send(res, 201, { id, name: imp.name });
  } catch (err) {
    await verwerfen(imp);
    throw err;
  }
}

export async function vaultVerwerfen({ req, res, param, wer }) {
  nurLeitung(wer);
  const imp = importVon(req, wer, param.id);
  if (imp.laeuft) imp.laeuft.abort();
  else await verwerfen(imp);
  return send(res, 200, { ok: true });
}

// ---------- ZIP lesen ----------

/** Sieht nur das Verzeichnis an → { sichtbar: Map Pfad → Eintrag, leere, wurzel, angaben, uebersprungen } */
async function archivOrdnen(imp) {
  const { eintraege, uebersprungen } = await zipVerzeichnis(imp.zip);
  // Steckt alles in einem Ordner? Dann ist das der Vault selbst, außer er heißt nach einem Kartentyp („Orte“)
  const erste = new Set(eintraege.map((e) => e.rel.split('/')[0]).filter((t) => t !== '__MACOSX'));
  const [einzig] = erste;
  let wurzel = '';
  if (erste.size === 1 && !eintraege.some((e) => !e.ordner && !e.rel.includes('/')) && !einzig.startsWith('.')) {
    const vault = eintraege.some((e) => e.rel.startsWith(`${einzig}/.obsidian`) || e.rel === `${einzig}/${ANGABEN_DATEI}`);
    if (vault || !typAusWort(einzig)) wurzel = einzig;
  }
  const sichtbar = new Map();
  const ordner = [];
  const versteckt = new Set();
  let angabenEintrag = null;
  for (const e of eintraege) {
    const rel = wurzel ? (e.rel.startsWith(`${wurzel}/`) ? e.rel.slice(wurzel.length + 1) : '') : e.rel;
    if (!rel) continue;
    if (rel === ANGABEN_DATEI) angabenEintrag = e;
    const teile = rel.split('/');
    const i = teile.findIndex((t) => t.startsWith('.') || t === '__MACOSX');
    if (i >= 0) {
      if (i < teile.length - 1 || e.ordner) versteckt.add(teile.slice(0, i + 1).join('/') + '/');
      continue;
    }
    if (e.ordner) ordner.push(rel);
    else sichtbar.set(rel, e);
    if (sichtbar.size > VAULT_GRENZEN.dateien) throw new HttpError(413, `Der Vault enthält zu viele Dateien (höchstens ${VAULT_GRENZEN.dateien.toLocaleString('de-DE')}).`);
  }
  for (const rel of versteckt) if (rel !== '.yggdrasil/') uebersprungen.push({ rel, grund: rel.endsWith('__MACOSX/') ? 'Systemordner von macOS' : GRUND_VERSTECKT });
  let angaben = null;
  if (angabenEintrag && angabenEintrag.groesse <= MB) {
    try {
      const j = JSON.parse((await entpackeGanz(imp.zip, angabenEintrag)).toString('utf8'));
      if (j?.fassung === 1) angaben = { umfang: j.umfang === 'spieler' ? 'spieler' : 'alles', name: typeof j.name === 'string' ? j.name : '', typen: Array.isArray(j.typen) ? j.typen.slice(0, 200) : [] };
    } catch {
      /* ohne Angaben geht es auch */
    }
  }
  // Leere Ordner nur aus dem eigenen Export, dort waren sie Absicht
  const mitInhalt = new Set();
  for (const rel of sichtbar.keys()) for (let i = rel.indexOf('/'); i > 0; i = rel.indexOf('/', i + 1)) mitInhalt.add(rel.slice(0, i));
  const leere = angaben ? ordner.filter((o) => !mitInhalt.has(o)).slice(0, 2000) : [];
  return { sichtbar: new Map([...sichtbar].sort(([a], [b]) => (a < b ? -1 : 1))), leere, wurzel, angaben, uebersprungen };
}

/** Säubert Ordnernamen für alle Systeme; „Orte“ und „orte“ werden ein Ordner */
function ordnerSauber() {
  const da = new Map();
  return (roh) => {
    let pfad = '';
    for (const t of roh.split('/').filter(Boolean)) {
      const neu = (pfad ? `${pfad}/` : '') + sichererName(t, 'Ordner');
      if (!da.has(klein(neu))) da.set(klein(neu), neu);
      pfad = da.get(klein(neu));
    }
    return pfad;
  };
}

/** Gibt den Server regelmäßig frei und wirft, sobald abgebrochen wurde */
function pauseFuer(signal) {
  let seit = performance.now();
  return async () => {
    if (signal?.aborted) throw abbruch();
    if (performance.now() - seit < 15) return;
    await new Promise((r) => setImmediate(r));
    seit = performance.now();
    if (signal?.aborted) throw abbruch();
  };
}

async function crcVon(pfad) {
  let crc = 0;
  for await (const c of createReadStream(pfad)) crc = zlib.crc32(c, crc);
  return crc;
}

/** Medien der Welt: vergebene Namen, und welche davon genauso im Vault liegen */
async function medienVergleichen(welt, sichtbar) {
  const dir = path.join(worldDir(welt), '.bilder');
  const namen = await fs.readdir(dir).catch(() => []);
  const groessen = new Set([...sichtbar].filter(([rel]) => istMedium(rel)).map(([, e]) => e.groesse));
  const gleich = new Map();
  for (const n of namen) {
    if (n.startsWith('.')) continue;
    const st = await fs.stat(path.join(dir, n)).catch(() => null);
    if (st?.isFile() && st.size && groessen.has(st.size)) gleich.set(`${st.size}/${await crcVon(path.join(dir, n))}/${path.extname(n).toLowerCase()}`, n);
  }
  return { namen: new Set(namen.map(klein)), gleich };
}

/** Liest und übersetzt den ganzen Vault für ein Ziel (`welt` = vorhandene Welt oder null; `id` = Kennung für Bildadressen) */
async function auswerten(imp, { welt = null, id = 'neu', grenzen, pause, melden = () => {} }) {
  const a = await archivOrdnen(imp);
  const uebersprungen = a.uebersprungen;
  const notizen = [];
  const dateien = new Map();
  const notizMax = Math.min(VAULT_GRENZEN.notiz, grenzen?.dokument ?? Infinity);
  const mediumMax = Math.min(MEDIEN_MAX, grenzen?.datei ?? Infinity);
  const texte = [...a.sichtbar].filter(([rel]) => dateiArt(rel) === 'notiz');
  let gesamt = 0;
  let n = 0;
  for (const [rel, e] of a.sichtbar) {
    const art = dateiArt(rel);
    if (art === 'zeichnung') uebersprungen.push({ rel, grund: GRUND_ZEICHNUNG });
    else if (art === 'datei') {
      if (istMedium(rel) && e.groesse > mediumMax) uebersprungen.push({ rel, grund: `zu groß (höchstens ${groesseText(mediumMax)})` });
      else if (istMedium(rel) && !e.groesse) uebersprungen.push({ rel, grund: 'leere Datei' });
      else dateien.set(rel, e);
    } else if (e.groesse > notizMax) uebersprungen.push({ rel, grund: `zu groß (höchstens ${groesseText(notizMax)})` });
    else {
      if ((gesamt += e.groesse) > VAULT_GRENZEN.text) throw new HttpError(413, `Die Notizen sind zusammen zu groß (höchstens ${groesseText(VAULT_GRENZEN.text)}).`);
      await pause();
      notizen.push(notiz(rel, (await entpackeGanz(imp.zip, e)).toString('utf8')));
      melden('lesen', ++n, texte.length);
    }
  }
  const bestand = welt ? await loadWorld(welt) : { cards: [], dokumente: [], ordner: [] };
  const doks = new Set(bestand.dokumente.map((d) => d.id));
  const medienDa = welt ? await medienVergleichen(welt, dateien) : { namen: new Set(), gleich: new Map() };
  const wieder = new Set(); // Medien, die es in der Welt schon genauso gibt
  const v = await vaultAuswerten(
    { notizen, dateien: [...dateien.keys()] },
    {
      bildUrl: (d) => `/api/welten/${encodeURIComponent(id)}/bilder/${encodeURIComponent(d)}`,
      dokDa: (d) => doks.has(d),
      pause,
      medienName(rel, vorschlag, belegt) {
        const e = dateien.get(rel);
        const da = medienDa.gleich.get(`${e.groesse}/${e.crc}/${path.extname(vorschlag)}`);
        if (da) return wieder.add(rel) && da;
        const ext = path.extname(vorschlag);
        const basis = vorschlag.slice(0, -ext.length);
        let name = vorschlag;
        for (let i = 2; belegt.has(name) || medienDa.namen.has(name); i++) name = `${basis}-${i}${ext}`;
        return name;
      },
    },
  );
  uebersprungen.push(...v.uebersprungen);
  const sauber = ordnerSauber();
  for (const o of bestand.ordner) sauber(o);
  for (const x of v.notizen) x.ordner = sauber(x.ordner);
  const medien = [...v.medien].filter(([rel]) => !wieder.has(rel)).map(([rel, name]) => ({ rel, name, e: dateien.get(rel) }));
  const medienBytes = medien.reduce((s, m) => s + m.e.groesse, 0);
  if (medienBytes > VAULT_GRENZEN.medien) throw new HttpError(413, `Bilder und Medien sind zusammen zu groß (${groesseText(medienBytes)}, höchstens ${groesseText(VAULT_GRENZEN.medien)}).`);
  if (a.angaben?.umfang === 'spieler') v.warnungen.unshift('Dieser Vault stammt aus einem Export nur für Spieler. Verborgenes fehlt darin. Ersetzt du damit Karten, verlieren sie ihre geheimen Teile; der alte Stand liegt unter „Versionen“.');
  return { ...v, uebersprungen, bestand, medien, medienBytes, leere: a.leere.map(sauber), typen: a.angaben?.typen ?? [], eigen: !!a.angaben, wurzel: a.wurzel };
}

/** Ordnet Notizen vorhandenen Karten zu: erst gleicher Ordner und Titel, dann der Titel, wenn er eindeutig ist → Map Notiz → Karte */
function zuordnen(notizen, cards) {
  const nachTitel = new Map();
  for (const c of cards) {
    const k = klein(String(c.meta.titel));
    nachTitel.set(k, [...(nachTitel.get(k) ?? []), c]);
  }
  const zu = new Map();
  const vergeben = new Set();
  const merken = (n, c) => {
    if (!c) return;
    zu.set(n, c);
    vergeben.add(c.id);
  };
  for (const n of notizen) merken(n, nachTitel.get(klein(n.titel))?.find((c) => !vergeben.has(c.id) && klein(c.ordner) === klein(n.ordner)));
  for (const n of notizen) {
    if (zu.has(n)) continue;
    const frei = (nachTitel.get(klein(n.titel)) ?? []).filter((c) => !vergeben.has(c.id));
    if (frei.length === 1) merken(n, frei[0]);
  }
  return zu;
}

/** Was der Text beim Öffnen der Welt ungefähr kostet (wie in loadWorld gezählt) */
const gewicht = (meta, text) => Buffer.byteLength(text) + 17 * JSON.stringify(meta).length;
function textPruefen(v, grenzen) {
  if ((grenzen?.speicher ?? null) === null) return;
  let g = v.notizen.reduce((s, n) => s + gewicht(n.meta, n.text), 0);
  for (const c of v.bestand.cards) g += gewicht(c.meta, c.text);
  for (const d of v.bestand.dokumente) g += JSON.stringify(d.daten).length;
  if (g > WELT_TEXT_MAX * 0.9) throw new HttpError(413, 'Das ist zu viel Text für eine Welt. Bitte den Vault auf mehrere Welten aufteilen.');
}

const kurz = (l) => ({ anzahl: l.length, liste: l.slice(0, LISTE_MAX) });
const berichtTeile = (v) => ({ uebersprungen: kurz(v.uebersprungen), toteLinks: kurz(v.toteLinks), doppelt: kurz(v.doppelt), warnungen: kurz(v.warnungen) });
const ordnerZahl = (v) => new Set([...v.notizen.map((n) => n.ordner), ...v.leere].filter(Boolean)).size;
const bedarf = (v) => v.medien.reduce((s, m) => s + belegung(m.e.groesse), 0) + v.notizen.reduce((s, n) => s + belegung(Buffer.byteLength(n.text) + 500), 0);

/** Vorschau für eine neue Welt (`welt` fehlt) oder eine vorhandene */
async function vorschau({ req, res, wer }, imp, welt) {
  if (imp.laeuft) throw new HttpError(409, 'Dieser Import läuft gerade.');
  const grenzen = welt ? await grenzenDerWelt(welt) : wer.konto ? grenzenVon(kontoMitId(wer.konto.id)) : null;
  const ab = new AbortController();
  res.once('close', () => res.writableEnded || ab.abort());
  let v;
  try {
    v = await auswerten(imp, { welt, id: welt ?? 'neu', grenzen, pause: pauseFuer(ab.signal) });
    textPruefen(v, grenzen);
  } catch (err) {
    if (err[ABGEBROCHEN]) return;
    throw err;
  }
  const zu = zuordnen(v.notizen, v.bestand.cards);
  const braucht = bedarf(v);
  let platzFehler;
  try {
    if (welt) (await reservieren(worldDir(welt), braucht, 'upload')).weg();
    else if (wer.konto) await weltBuchen(path.join(DATA_DIR, 'neu'), wer.konto.id, braucht, { nurPruefen: true });
  } catch (err) {
    if (!(err instanceof HttpError)) throw err;
    platzFehler = err.message;
  }
  return send(res, 200, {
    name: imp.name,
    notizen: v.notizen.length,
    ordner: ordnerZahl(v),
    medien: { anzahl: v.medien.length, bytes: v.medienBytes },
    neu: v.notizen.length - zu.size,
    vorhanden: kurz([...zu].map(([n, c]) => ({ titel: c.meta.titel, ordner: c.ordner, notiz: n.rel }))),
    ...(platzFehler ? { platzFehler } : {}),
    ...berichtTeile(v),
  });
}

/** GET /api/import/obsidian/:id */
export function vorschauNeu(k) {
  nurLeitung(k.wer);
  return vorschau(k, importVon(k.req, k.wer, k.param.id), null);
}
/** GET /api/welten/:welt/obsidian/vorschau?id= */
export const vorschauWelt = (k) => vorschau(k, importVon(k.req, k.wer, k.url.searchParams.get('id')), k.welt);

// ---------- Übernehmen ----------

/**
 * Antwort als Zeilen JSON: { schritt, fertig, gesamt } …, zuletzt { ergebnis } oder { fehler }. Legt der Browser auf, bricht der
 * Import ab und nimmt zurück, was schon geschrieben war.
 */
async function ausfuehren({ req, res }, imp, fn) {
  if (imp.laeuft) throw new HttpError(409, 'Dieser Import läuft schon.');
  const ab = (imp.laeuft = new AbortController());
  const zeile = (o) => void (res.destroyed || res.write(JSON.stringify(o) + '\n'));
  let zuletzt = 0;
  const melden = (schritt, fertig, gesamt) => {
    if (fertig < gesamt && Date.now() - zuletzt < 100) return;
    zuletzt = Date.now();
    zeile({ schritt, fertig, gesamt });
  };
  res.once('close', () => res.writableEnded || ab.abort());
  let weg = false;
  try {
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    const ergebnis = await fn({ melden, pause: pauseFuer(ab.signal), pruefen: () => void (ab.signal.aborted && fehlerWerfen()) });
    zeile({ ergebnis });
    weg = true;
  } catch (err) {
    if (err[ABGEBROCHEN]) zeile({ abgebrochen: true });
    else {
      if (!(err instanceof HttpError)) protokollFehler('Import aus Obsidian', err);
      zeile({ fehler: err instanceof HttpError ? err.message : 'Der Import ist an einem internen Fehler gescheitert. Es wurde nichts übernommen.' });
    }
  } finally {
    imp.laeuft = null;
    if (weg || !importe.has(imp.id)) await verwerfen(imp);
    else frist(imp);
    res.end();
  }
}
const fehlerWerfen = () => {
  throw abbruch();
};

/** POST /api/import/obsidian/:id { name } – neue Welt */
export async function importNeu(k) {
  nurLeitung(k.wer);
  const imp = importVon(k.req, k.wer, k.param.id);
  const { name } = await readBody(k.req, 16 * 1024);
  const ziel = await importVorbereiten(k.wer, name);
  return ausfuehren(k, imp, async ({ melden, pause, pruefen }) => {
    const grenzen = k.wer.konto ? grenzenVon(kontoMitId(k.wer.konto.id)) : null;
    const v = await auswerten(imp, { id: ziel.id, grenzen, pause, melden });
    textPruefen(v, grenzen);
    if (k.wer.konto) await weltBuchen(worldDir(ziel.id), k.wer.konto.id, bedarf(v), { nurPruefen: true });
    await platzFuerExport(bedarf(v));
    const dir = path.join(imp.dir, 'welt');
    await fs.rm(dir, { recursive: true, force: true });
    try {
      await fs.mkdir(path.join(dir, '.bilder'), { recursive: true });
      const bytes = v.medienBytes;
      let fertig = 0;
      for (const m of v.medien) {
        const fh = await fs.open(path.join(dir, '.bilder', m.name), 'wx');
        try {
          for await (const c of entpacken(imp.zip, m.e)) {
            pruefen();
            await fh.write(c);
            melden('medien', (fertig += c.length), bytes);
          }
        } finally {
          await fh.close();
        }
      }
      for (const o of v.leere) await fs.mkdir(path.join(dir, o), { recursive: true });
      const belegt = new Set();
      let n = 0;
      for (const x of v.notizen) {
        await pause();
        const inhalt = serializeCard(x.meta, x.text);
        if (inhalt.length - x.text.length > KOPF_KARTE_MAX) {
          v.uebersprungen.push({ rel: x.rel, grund: 'Die Angaben im Kopf sind zu umfangreich' });
          continue;
        }
        const basis = (x.ordner ? `${x.ordner}/` : '') + dateiSlug(x.titel);
        let id = basis;
        for (let i = 2; belegt.has(klein(id)); i++) id = `${basis}-${i}`;
        belegt.add(klein(id));
        await fs.mkdir(path.join(dir, x.ordner), { recursive: true });
        await schreibeDatei(path.join(dir, `${id}.md`), inhalt);
        melden('karten', ++n, v.notizen.length);
      }
      const typen = typenSauber(v.typen);
      if (typen.length) await schreibeDatei(path.join(dir, '.typen.json'), JSON.stringify(typen, null, 2));
      await k.req.nachpruefen();
      const welt = await importEinhaengen(dir, k.wer, ziel, pruefen);
      return { welt, neu: n, ersetzt: 0, behalten: 0, medien: v.medien.length, ordner: ordnerZahl(v), ...berichtTeile(v) };
    } catch (err) {
      await fs.rm(dir, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
      throw err;
    }
  });
}
/** Wie META_MAX in store.mjs */
const KOPF_KARTE_MAX = 128 * 1024;

/** Angaben einer ersetzten Karte: Was die Notiz nicht nennt (Bild, Beziehungen, verborgen …), bleibt. Eigene Exporte nennen alles. */
function metaErsetzen(alt, n) {
  if (n.eigen) return n.meta;
  const neu = Object.fromEntries(Object.entries(n.meta).filter(([, w]) => w !== undefined && !(Array.isArray(w) && !w.length)));
  if (neu.typ === 'notiz') delete neu.typ;
  if (neu.eigenschaften && Array.isArray(alt.eigenschaften)) {
    const genannt = new Set(neu.eigenschaften.map((e) => klein(e.name)));
    neu.eigenschaften = [...alt.eigenschaften.filter((e) => !genannt.has(klein(String(e?.name ?? '')))), ...neu.eigenschaften];
  }
  return { ...alt, ...neu };
}

/** POST /api/welten/:welt/obsidian { id, ersetzen, verborgen } – in eine vorhandene Welt */
export async function importInWelt(k) {
  const { req, welt } = k;
  const e = await readBody(req, 16 * 1024);
  const imp = importVon(req, k.wer, e.id);
  // Zwei Importe zugleich vergäben dieselben Namen für neue Bilder
  if (weltLaeuft.has(welt)) throw new HttpError(409, 'In diese Welt wird gerade schon importiert. Bitte warten, bis es fertig ist.');
  weltLaeuft.add(welt);
  return ausfuehren(k, imp, async ({ melden, pause, pruefen }) => {
    const grenzen = await grenzenDerWelt(welt);
    const v = await auswerten(imp, { welt, id: welt, grenzen, pause, melden });
    textPruefen(v, grenzen);
    const root = worldDir(welt);
    const geschrieben = []; // Medien
    const zurueck = []; // Karten: { id, alt?: { id, roh } }
    const umgezogen = [];
    let typenVorher = null;
    let ordnerVorher = new Set();
    try {
      let fertig = 0;
      for (const m of v.medien) {
        pruefen();
        const quelle = {
          headers: { 'content-length': String(m.e.groesse) },
          async *[Symbol.asyncIterator]() {
            for await (const c of entpacken(imp.zip, m.e)) {
              pruefen();
              yield c;
              melden('medien', (fertig += c.length), v.medienBytes);
            }
          },
        };
        geschrieben.push(m.name);
        await stromSpeichern(welt, path.join(root, '.bilder'), m.name, quelle, { max: MEDIEN_MAX });
      }
      await req.nachpruefen();
      const ergebnis = await kartenNacheinander(welt, async () => {
        const jetzt = await loadWorld(welt);
        ordnerVorher = new Set(jetzt.ordner.map(klein));
        const zu = zuordnen(v.notizen, jetzt.cards);
        const zahl = { neu: 0, ersetzt: 0, behalten: 0 };
        for (const o of v.leere) await fs.mkdir(path.join(root, o), { recursive: true });
        let n = 0;
        for (const x of v.notizen) {
          await pause();
          melden('karten', ++n, v.notizen.length);
          const alt = zu.get(x);
          if (alt && e.ersetzen !== true) {
            zahl.behalten++;
            continue;
          }
          const meta = alt ? metaErsetzen(alt.meta, x) : e.verborgen === true ? { ...x.meta, verborgen: true } : x.meta;
          const roh = alt && (await fs.readFile(path.join(root, `${alt.id}.md`), 'utf8'));
          try {
            const g = await saveCard(welt, { id: alt?.id, ordner: alt ? alt.ordner : x.ordner, meta, text: x.text }, { versionErzwingen: true });
            zurueck.push({ id: g.id, ...(alt ? { alt: { id: alt.id, roh } } : {}) });
            if (alt && alt.id !== g.id) umgezogen.push([alt.id, g.id]);
            alt ? zahl.ersetzt++ : zahl.neu++;
          } catch (err) {
            if (!(err instanceof HttpError) || err.status !== 413 || !/Angaben dieser Karte/.test(err.message)) throw err;
            v.uebersprungen.push({ rel: x.rel, grund: 'Die Angaben im Kopf sind zu umfangreich' });
          }
        }
        const typen = await listTypes(welt);
        const fehlend = typenSauber(v.typen).filter((t) => !typen.some((x) => x.id === t.id));
        if (fehlend.length) {
          typenVorher = typen;
          await saveTypes(welt, [...typen, ...fehlend]);
        }
        pruefen();
        return zahl;
      }).catch((err) => kartenNacheinander(welt, zuruecknehmen).then(() => Promise.reject(err)));
      for (const [alt, neu] of umgezogen) {
        await spielerUmziehen(welt, alt, neu);
        await questNotizenUmziehen(welt, alt, neu);
      }
      await weltMelden(req, welt);
      return { welt: { id: welt, name: (await weltAngaben(welt)).name }, ...ergebnis, medien: v.medien.length, ordner: ordnerZahl(v), ...berichtTeile(v) };
    } catch (err) {
      for (const name of geschrieben) await fs.rm(path.join(root, '.bilder', name), { force: true }).catch(() => {});
      verbrauchVeraltet(welt);
      throw err;
    }

    async function zuruecknehmen() {
      for (const z of zurueck.reverse()) {
        try {
          if (!z.alt || z.alt.id !== z.id) await fs.rm(path.join(root, `${z.id}.md`), { force: true });
          if (!z.alt) continue;
          await schreibeDatei(path.join(root, `${z.alt.id}.md`), z.alt.roh);
          await verlaufUmziehen(welt, 'karte', z.id, z.alt.id);
        } catch (err) {
          protokollFehler(`Import aus Obsidian: ${z.id} ließ sich nicht zurücknehmen`, err);
        }
      }
      if (typenVorher) await saveTypes(welt, typenVorher).catch(() => {});
      // Neu angelegte Ordner wieder weg, sofern sie leer sind; die tiefsten zuerst
      const neue = new Set();
      for (const o of [...v.leere, ...v.notizen.map((x) => x.ordner)]) for (let p = o; p && p !== '.'; p = path.posix.dirname(p)) if (!ordnerVorher.has(klein(p))) neue.add(p);
      for (const p of [...neue].sort((a, b) => b.length - a.length)) await fs.rmdir(path.join(root, p)).catch(() => {});
      if (zurueck.length) await weltMelden(req, welt);
    }
  }).finally(() => weltLaeuft.delete(welt));
}
const weltLaeuft = new Set();

// ---------- Export ----------

/** GET /api/welten/:welt/obsidian (nur für Spieler Sichtbares) und …/obsidian/alles */
export const vaultHerunterladen = (umfang) => async ({ res, welt }) => {
  const { name } = await weltAngaben(welt);
  return zipAntwort(res, `obsidian-${sichererName(name, 'welt')}${umfang === 'spieler' ? '-spieler' : ''}.zip`, vaultDateien(welt, { umfang, name }));
};
