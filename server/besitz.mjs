// Besitz an Welten (P23). Je Welt liegt <Welt>/.welt.json: { name, besitzer, mitleitung: [Konto-IDs], einladungen: [{ id, hash, bis }] }.
// `weltZugriff` ist die einzige Stelle, die entscheidet, wer an eine Welt darf; routen.mjs ruft sie vor jeder Welt-Route auf.
// Ohne gültige Angaben hat niemand Zugriff. Fremde und nicht vorhandene Welten sehen von außen gleich aus (404).
//
// Der Ordnername ist die feste Kennung der Welt (Adressen, Einladungslinks). Mit Konten bekommen neue Welten immer einen
// zufälligen Zusatz: So sind gleiche Namen möglich, und kein Name verrät, ob es die Welt bei jemand anderem schon gibt.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { ersetzen, schreibeDatei } from './dateien.mjs';
import { protokoll, protokollFehler } from './protokoll.mjs';
import { WELTKORB, besitzMerken, bestand, ordnerGewechselt, ordnerGroesse, ordnerVerbrauch, umbuchen, verbrauchVeraltet, weltBuchen, weltFrei } from './verbrauch.mjs';
import { vorgang } from './vorgaenge.mjs';
import { jetzt } from './uhr.mjs';
import { wuerfeSichern } from './wuerfe.mjs';
import { DATA_DIR, HttpError, createWorld, exists, listWorlds, slugify, worldDir } from './store.mjs';
import {
  KONTEN_DATEI,
  alleKonten,
  erstesKonto,
  erstesKontoSpeichern,
  geordnet,
  kontenAktiv,
  kontoMitId,
  letzterAdminSchutz,
  neueKennung,
  schluesselHash,
  standAendern,
  textSauber,
} from './konten.mjs';

const DATEI = '.welt.json';
const EINLADUNG_TAGE = 7;

/** Gelöschte Welten (P27): <Daten>/.weltpapierkorb/<Kennung>/ mit .geloescht.json { am, bis }; danach endgültig weg */
const MARKE = '.geloescht.json';
export const ZURUECKHOLEN_TAGE = 30;
/** Mehr gelöschte Welten je Konto hebt der Server nicht auf */
const KORB_MAX = 20;

// ---------- Angaben je Welt ----------

/** Angaben einer Welt; ohne oder mit kaputter Datei gibt es keinen Besitzer, also auch keinen Zugriff. */
export const weltAngaben = async (world) => angabenLesen(worldDir(world), world);
async function angabenLesen(ordner, world) {
  let j = null;
  try {
    j = JSON.parse(await fs.readFile(path.join(ordner, DATEI), 'utf8'));
  } catch {
    /* fehlt oder kaputt */
  }
  const ids = Array.isArray(j?.mitleitung) ? j.mitleitung.filter((x) => typeof x === 'string' && x) : [];
  return {
    name: (typeof j?.name === 'string' && j.name) || world,
    besitzer: typeof j?.besitzer === 'string' && j.besitzer ? j.besitzer : null,
    mitleitung: ids,
    einladungen: (Array.isArray(j?.einladungen) ? j.einladungen : []).filter((e) => e && typeof e.hash === 'string' && e.bis > Date.now()),
  };
}

const angabenSchreiben = (world, a) => schreibeDatei(path.join(worldDir(world), DATEI), JSON.stringify(a, null, 2) + '\n', { modus: 0o600 });

function rechtAn(angaben, kontoId) {
  if (!kontoId) return null;
  if (angaben.besitzer === kontoId) return 'besitzer';
  return angaben.mitleitung.includes(kontoId) ? 'mitleitung' : null;
}

/**
 * Die zentrale Prüfung: `wer` aus der Anmeldung (sitzung) → wer er in dieser Welt ist:
 * { rolle: 'dm', recht: 'besitzer'|'mitleitung'|'alle', konto? } oder { rolle: 'spieler', … }. Alles andere: 404.
 * Admins haben hier keine Sonderrechte.
 */
export async function weltZugriff(wer, world) {
  const unbekannt = () => new HttpError(404, 'Welt nicht gefunden');
  let ordner;
  try {
    ordner = worldDir(world);
  } catch {
    throw unbekannt(); // ungültiger Name
  }
  if (wer?.rolle === 'spieler' && wer.welt === world && (await exists(ordner))) return wer;
  if (wer?.rolle === 'dm' && !kontenAktiv() && (await exists(ordner))) return { rolle: 'dm', recht: 'alle' };
  if (wer?.rolle === 'konto') {
    const recht = rechtAn(await weltAngaben(world), wer.konto.id);
    if (recht) return { rolle: 'dm', recht, konto: wer.konto };
  }
  throw unbekannt();
}

/** Welten, die `wer` öffnen darf: [{ id, name, recht, besitzer? (Anzeigename, bei geteilten) }] */
export async function weltenFuer(wer) {
  const aus = [];
  if (wer.rolle === 'spieler') return [{ id: wer.welt, name: (await weltAngaben(wer.welt)).name, recht: 'spieler' }];
  for (const id of await listWorlds()) {
    const a = await weltAngaben(id);
    if (wer.rolle === 'dm' && !kontenAktiv()) aus.push({ id, name: a.name, recht: 'alle' });
    else if (wer.rolle === 'konto') {
      const recht = rechtAn(a, wer.konto.id);
      if (recht) aus.push({ id, name: a.name, recht, ...(recht === 'mitleitung' ? { besitzer: kontoMitId(a.besitzer)?.anzeige ?? '' } : {}) });
    }
  }
  return aus.sort((a, b) => a.name.localeCompare(b.name, 'de') || a.id.localeCompare(b.id));
}

// ---------- Anlegen, Umbenennen ----------

function weltName(roh) {
  const name = textSauber(roh, 80);
  if (!name) throw new HttpError(400, 'Der Name der Welt fehlt.');
  return name;
}

async function nameFrei(kontoId, name, ausser) {
  for (const id of await listWorlds()) {
    if (id === ausser) continue;
    const a = await weltAngaben(id);
    if (a.besitzer === kontoId && a.name.toLowerCase() === name.toLowerCase()) throw new HttpError(409, 'Du hast schon eine Welt mit diesem Namen.');
  }
}

/** Neue Welt; ohne Konten wie bisher (Ordner = Name) → { id, name } */
export async function weltAnlegen(wer, eingabe) {
  if (!kontenAktiv()) {
    const id = await createWorld(eingabe);
    return { id, name: id };
  }
  const name = weltName(eingabe);
  return geordnet(async () => {
    if (!kontoMitId(wer.konto.id)) throw new HttpError(401, 'Bitte anmelden');
    await nameFrei(wer.konto.id, name);
    await weltFrei(wer.konto.id);
    const id = await createWorld(`${slugify(name).slice(0, 60)}-${crypto.randomBytes(5).toString('hex')}`);
    await angabenSchreiben(id, { name, besitzer: wer.konto.id, mitleitung: [], einladungen: [] });
    besitzMerken(worldDir(id), wer.konto.id);
    return { id, name };
  });
}

const nurMitKonten = () => {
  if (!kontenAktiv()) throw new HttpError(409, 'Das geht nur mit eingeschalteten Benutzerkonten.');
};

/** Ändert die Angaben, sofern `kontoId` dann noch das verlangte Recht hat (die Prüfung vorab kann überholt sein). */
function angabenAendern(world, kontoId, fn, erlaubt = ['besitzer']) {
  nurMitKonten();
  return geordnet(async () => {
    const a = await weltAngaben(world);
    if (!erlaubt.includes(rechtAn(a, kontoId))) throw new HttpError(404, 'Welt nicht gefunden');
    const lauf = {}; // `zurueck`: macht eine Buchung rückgängig, wenn das Schreiben scheitert
    const ergebnis = await fn(a, lauf);
    try {
      await angabenSchreiben(world, a);
    } catch (err) {
      lauf.zurueck?.();
      throw err;
    }
    return ergebnis;
  });
}

export function weltUmbenennen(world, konto, roh) {
  nurMitKonten();
  const name = weltName(roh);
  return angabenAendern(world, konto.id, async (a) => {
    await nameFrei(konto.id, name, world);
    a.name = name;
    return { id: world, name };
  });
}

// ---------- Mitspielleitung ----------

const kurz = (id) => ({ id, anzeige: kontoMitId(id)?.anzeige ?? 'Unbekannt' });

export async function leitungStand(world, wer) {
  nurMitKonten();
  const a = await weltAngaben(world);
  return {
    recht: wer.recht,
    besitzer: kurz(a.besitzer),
    mitleitung: a.mitleitung.filter(kontoMitId).map(kurz),
    ...(wer.recht === 'besitzer' ? { einladungen: a.einladungen.map(({ id, bis }) => ({ id, bis })) } : {}),
  };
}

/** Aktionen des Besitzers: einladen, widerrufen, entfernen, uebergeben */
export function leitungAendern(world, konto, { aktion, id, tage }) {
  return angabenAendern(world, konto.id, async (a, lauf) => {
    switch (aktion) {
      case 'einladen': {
        const t = Number(tage ?? EINLADUNG_TAGE);
        if (!Number.isFinite(t) || t <= 0 || t > 30) throw new HttpError(400, 'Eine Einladung gilt 1 bis 30 Tage.');
        if (a.einladungen.length >= 20) throw new HttpError(409, 'Zu viele offene Einladungen. Erst alte widerrufen.');
        const schluessel = neueKennung(24);
        const e = { id: neueKennung(6), hash: schluesselHash(schluessel), bis: Date.now() + t * 864e5 };
        a.einladungen.push(e);
        return { id: e.id, bis: e.bis, schluessel };
      }
      case 'widerrufen':
        a.einladungen = a.einladungen.filter((e) => e.id !== id);
        return { ok: true };
      case 'entfernen':
        a.mitleitung = a.mitleitung.filter((x) => x !== id);
        return { ok: true };
      case 'uebergeben':
        if (!a.mitleitung.includes(id) || !kontoMitId(id)) throw new HttpError(400, 'Übergeben geht nur an eine Mitspielleitung.');
        lauf.zurueck = await umbuchen([{ dir: worldDir(world), an: id }]); // Platz und Zahl der Welten beim neuen Besitzer
        a.mitleitung = [...a.mitleitung.filter((x) => x !== id), konto.id];
        a.besitzer = id;
        return { ok: true };
      default:
        throw new HttpError(400, 'Unbekannte Aktion');
    }
  });
}

/** Mitspielleitung verlässt die Welt */
export const leitungVerlassen = (world, konto) =>
  angabenAendern(world, konto.id, (a) => {
    if (a.besitzer === konto.id) throw new HttpError(409, 'Der Besitzer kann die Welt nicht verlassen, nur übergeben.');
    a.mitleitung = a.mitleitung.filter((x) => x !== konto.id);
  }, ['besitzer', 'mitleitung']);

/** Einladung zur Mitspielleitung prüfen oder annehmen (`annehmen`); ungültig, abgelaufen und unbekannte Welt sind gleich */
export function mitleitungAnnehmen(konto, world, schluessel, annehmen) {
  nurMitKonten();
  return geordnet(async () => {
    const weg = () => new HttpError(404, 'Diese Einladung gilt nicht mehr. Bitte um eine neue.');
    if (typeof world !== 'string' || typeof schluessel !== 'string' || !(await exists(await ordnerOderNichts(world)))) throw weg();
    const a = await weltAngaben(world);
    const e = a.einladungen.find((x) => x.hash === schluesselHash(schluessel));
    if (!e || !a.besitzer) throw weg();
    const antwort = { id: world, name: a.name, von: kontoMitId(a.besitzer)?.anzeige ?? '', schon: !!rechtAn(a, konto.id) };
    if (!annehmen || antwort.schon) return antwort;
    a.einladungen = a.einladungen.filter((x) => x !== e); // einmalig
    a.mitleitung.push(konto.id);
    await angabenSchreiben(world, a);
    return antwort;
  });
}
async function ordnerOderNichts(world) {
  try {
    return worldDir(world);
  } catch {
    return path.join(DATA_DIR, '.gibt-es-nicht');
  }
}

// ---------- Welt löschen und zurückholen (P27) ----------

const schreibende = new Map(); // Welt → Zahl der gerade laufenden ändernden Anfragen
const gesperrt = new Set();
const STILL_MS = 15_000;

/** Führt eine ändernde Anfrage an einer Welt aus; während die Welt gelöscht wird, kommt keine neue mehr dazu. */
export async function weltArbeit(world, fn) {
  if (gesperrt.has(world)) throw new HttpError(404, 'Welt nicht gefunden');
  schreibende.set(world, (schreibende.get(world) ?? 0) + 1);
  try {
    return await fn();
  } finally {
    const n = schreibende.get(world) - 1;
    n ? schreibende.set(world, n) : schreibende.delete(world);
  }
}
/** Sperrt Welten für Änderungen und wartet, bis laufende fertig sind; außerhalb von `geordnet`, sonst warten beide aufeinander. */
async function stillgelegt(welten, fn) {
  if (welten.some((w) => gesperrt.has(w))) throw new HttpError(409, 'Diese Welt wird gerade schon gelöscht.');
  welten.forEach((w) => gesperrt.add(w));
  try {
    for (const bis = Date.now() + STILL_MS; welten.some((w) => schreibende.has(w)); await new Promise((r) => setTimeout(r, 50)))
      if (Date.now() > bis) throw new HttpError(409, 'In dieser Welt wird gerade noch etwas gespeichert oder hochgeladen. Bitte gleich noch einmal versuchen.');
    await wuerfeSichern();
    return await fn();
  } finally {
    welten.forEach((w) => gesperrt.delete(w));
  }
}

const korbOrdner = async () => (await fs.readdir(WELTKORB, { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => e.name);

async function markeLesen(id) {
  try {
    const m = JSON.parse(await fs.readFile(path.join(WELTKORB, id, MARKE), 'utf8'));
    return Number.isFinite(m.am) && Number.isFinite(m.bis) ? m : null;
  } catch {
    return null;
  }
}
const markeSchreiben = (ordner) => schreibeDatei(path.join(ordner, MARKE), JSON.stringify({ am: jetzt(), bis: jetzt() + ZURUECKHOLEN_TAGE * 864e5 }) + '\n', { modus: 0o600 });

/** Gelöschte Welten eines Kontos: [{ id, name, am, bis, groesse }], neueste zuerst */
export async function geloeschteWelten(kontoId) {
  const aus = [];
  for (const id of await korbOrdner()) {
    const ordner = path.join(WELTKORB, id);
    const a = await angabenLesen(ordner, id);
    if (a.besitzer !== kontoId) continue;
    const m = await markeLesen(id);
    aus.push({ id, name: a.name, am: m?.am ?? null, bis: m?.bis ?? null, groesse: await ordnerVerbrauch(ordner) });
  }
  return aus.sort((a, b) => (b.am ?? 0) - (a.am ?? 0));
}

/** Besitzer löscht eine Welt: Sie verschwindet sofort für alle und lässt sich 30 Tage lang zurückholen. */
export async function weltInKorb(world, konto, bestaetigung) {
  nurMitKonten();
  return stillgelegt([world], () =>
    geordnet(async () => {
      const a = await weltAngaben(world);
      if (rechtAn(a, konto.id) !== 'besitzer') throw new HttpError(404, 'Welt nicht gefunden');
      if (textSauber(bestaetigung, 80) !== textSauber(a.name, 80)) throw new HttpError(400, 'Der eingetippte Name stimmt nicht mit dem Namen der Welt überein.');
      if ((await geloeschteWelten(konto.id)).length >= KORB_MAX) throw new HttpError(409, `Es liegen schon ${KORB_MAX} gelöschte Welten bereit. Lösche auf der Kontoseite erst eine davon endgültig.`);
      const von = worldDir(world);
      await markeSchreiben(von);
      await fs.mkdir(WELTKORB, { recursive: true, mode: 0o700 });
      const da = new Set(await korbOrdner());
      let id = world;
      for (let n = 2; da.has(id); n++) id = `${world}~${n}`;
      try {
        await ersetzen(von, path.join(WELTKORB, id));
      } catch (err) {
        await fs.rm(path.join(von, MARKE), { force: true }).catch(() => {});
        throw err;
      }
      ordnerGewechselt(von, path.join(WELTKORB, id));
      await fs.rm(path.join(DATA_DIR, '.export', world), { recursive: true, force: true }).catch(() => {});
      return { id, bis: (await markeLesen(id))?.bis ?? null };
    }),
  );
}

/** Eigene gelöschte Welt zurückholen oder endgültig löschen → { id, name } */
export function korbAktion(konto, { aktion, id }) {
  nurMitKonten();
  return geordnet(async () => {
    const ordner = path.join(WELTKORB, String(id));
    if (!(await korbOrdner()).includes(id)) throw new HttpError(404, 'Diese Welt liegt nicht mehr bereit.');
    const a = await angabenLesen(ordner, id);
    if (a.besitzer !== konto.id) throw new HttpError(404, 'Diese Welt liegt nicht mehr bereit.');
    if (aktion === 'endgueltig') {
      await endgueltigWeg(ordner);
      return { id, name: a.name };
    }
    if (aktion !== 'zurueckholen') throw new HttpError(400, 'Unbekannte Aktion');
    await weltFrei(konto.id);
    const namen = new Set((await eigeneWelten(konto.id)).map((w) => w.name.toLowerCase()));
    let name = a.name;
    for (let n = 2; namen.has(name.toLowerCase()); n++) name = `${a.name.slice(0, 74)} (${n})`;
    const frei = id.replace(/~\d+$/, '');
    const ziel = (await exists(worldDir(frei))) ? `${frei.slice(0, 60)}-${crypto.randomBytes(5).toString('hex')}` : frei;
    // Name schon vor dem Umzug: Danach ist die Welt sofort für alle da
    if (name !== a.name) await schreibeDatei(path.join(ordner, DATEI), JSON.stringify({ ...a, name }, null, 2) + '\n', { modus: 0o600 });
    await ersetzen(ordner, worldDir(ziel));
    ordnerGewechselt(ordner, worldDir(ziel));
    await fs.rm(path.join(worldDir(ziel), MARKE), { force: true }).catch(() => {});
    return { id: ziel, name };
  });
}

/** Stündlich: Welten, deren Frist um ist, endgültig löschen. Ohne lesbare Frist beginnt sie neu. */
export async function korbAufraeumen() {
  if (!kontenAktiv()) return;
  for (const id of await korbOrdner())
    await geordnet(async () => {
      const ordner = path.join(WELTKORB, id);
      const m = await markeLesen(id);
      if (!m && (await exists(ordner))) return void (await markeSchreiben(ordner));
      if (!m || m.bis > jetzt()) return;
      const { besitzer } = await angabenLesen(ordner, id);
      await endgueltigWeg(ordner);
      void vorgang('welt-abgelaufen', { wen: besitzer ?? undefined, welt: id });
    }).catch((err) => protokollFehler(`Gelöschte Welt ${id} nicht aufgeräumt`, err));
}

// ---------- Wiederherstellen aus einer Sicherung (P26) ----------

/**
 * Macht aus einem fertig ausgelesenen Ordner eine neue Welt neben den vorhandenen → { id, name }. Mit Konten gehört sie `besitzer`,
 * ohne Mitspielleitungen und Einladungen; sonst heißt der Ordner wie die Welt.
 */
export const weltEinhaengen = (ordner, { name, besitzer }) =>
  geordnet(async () => {
    const datei = path.join(ordner, DATEI);
    if (!kontenAktiv()) {
      await fs.rm(datei, { force: true });
      let id = name;
      for (let n = 2; await exists(worldDir(id)); n++) id = `${name} ${n}`;
      await ersetzen(ordner, worldDir(id));
      return { id, name: id };
    }
    if (!kontoMitId(besitzer)) throw new HttpError(409, 'Das Konto, dem diese Welt gehört hat, gibt es nicht mehr.');
    await weltFrei(besitzer, { fremd: true });
    const basis = textSauber(name, 74);
    const vergeben = new Set((await eigeneWelten(besitzer)).map((w) => w.name.toLowerCase()));
    let frei = basis;
    for (let n = 2; vergeben.has(frei.toLowerCase()); n++) frei = `${basis} ${n}`;
    const id = `${slugify(frei).slice(0, 60)}-${crypto.randomBytes(5).toString('hex')}`;
    await schreibeDatei(datei, JSON.stringify({ name: frei, besitzer, mitleitung: [], einladungen: [] }, null, 2) + '\n', { modus: 0o600 });
    const zurueck = await weltBuchen(worldDir(id), besitzer, await ordnerGroesse(ordner));
    try {
      await ersetzen(ordner, worldDir(id));
    } catch (err) {
      zurueck();
      throw err;
    }
    return { id, name: frei };
  });

/**
 * Tauscht den Inhalt einer Welt gegen `ordner` aus. Name, Besitzer, Mitspielleitungen und Einladungen bleiben die jetzigen. Bricht es
 * zwischen den beiden Umbenennungen ab, legt `austauschAufraeumen` beim nächsten Start den alten Stand zurück.
 */
export const weltAustauschen = (world, ordner, darfNoch) =>
  geordnet(async () => {
    const ziel = worldDir(world);
    const angaben = await weltAngaben(world);
    if (!(await exists(ziel)) || !(await darfNoch(angaben))) throw new HttpError(409, 'Die Welt hat inzwischen gewechselt oder ist weg. Bitte neu versuchen.');
    const heute = await fs.readFile(path.join(ziel, DATEI)).catch(() => null);
    if (heute) await schreibeDatei(path.join(ordner, DATEI), heute, { modus: 0o600 });
    else await fs.rm(path.join(ordner, DATEI), { force: true });
    const zurueck = await weltBuchen(ziel, angaben.besitzer, await ordnerGroesse(ordner));
    const weg = path.join(DATA_DIR, `.ersetzt-${neueKennung(6)}`);
    try {
      await schreibeDatei(`${weg}.json`, JSON.stringify({ welt: world }), { modus: 0o600 });
      await ersetzen(ziel, weg);
      try {
        await ersetzen(ordner, ziel);
      } catch (err) {
        await ersetzen(weg, ziel);
        throw err;
      }
    } catch (err) {
      zurueck();
      await fs.rm(`${weg}.json`, { force: true }).catch(() => {});
      throw err;
    }
    verbrauchVeraltet(world); // eine Messung, die gerade läuft, hat noch den alten Stand gesehen
    await fs.rm(weg, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
    await fs.rm(`${weg}.json`, { force: true }).catch(() => {});
  });

/** Beim Start, vor der ersten Anfrage: einen abgebrochenen Austausch zurücknehmen oder zu Ende bringen, Reste wegräumen */
export async function austauschAufraeumen() {
  for (const n of await fs.readdir(DATA_DIR).catch(() => [])) {
    const p = path.join(DATA_DIR, n);
    if (/^\.wiederherstellung-[\w-]+$/.test(n)) {
      const st = await fs.stat(p).catch(() => null);
      if (st && Date.now() - st.mtimeMs > 3600_000) await fs.rm(p, { recursive: true, force: true }).catch(() => {}); // jüngere kann `npm run sicherung` gerade benutzen
      continue;
    }
    if (!/^\.ersetzt-[\w-]+\.json$/.test(n)) continue;
    const alt = p.slice(0, -5);
    const welt = await fs.readFile(p, 'utf8').then((t) => JSON.parse(t).welt, () => null);
    if (welt && (await exists(alt))) {
      if (await exists(worldDir(welt))) await fs.rm(alt, { recursive: true, force: true }).catch(() => {});
      else {
        await ersetzen(alt, worldDir(welt));
        protokoll(`Abgebrochenes Wiederherstellen von ${welt} zurückgenommen, der bisherige Stand ist wieder da`);
      }
    }
    if (!(await exists(alt))) await fs.rm(p, { force: true }).catch(() => {});
  }
}

// ---------- Konto löschen ----------

/** Entfernt einen Weltordner endgültig: erst umbenennen (sofort weg, auch bei Abbruch), dann den Inhalt entfernen. */
async function endgueltigWeg(ordner) {
  const weg = path.join(DATA_DIR, `.geloescht-${neueKennung(6)}`);
  await ersetzen(ordner, weg);
  ordnerGewechselt(ordner);
  await fs.rm(weg, { recursive: true, force: true, maxRetries: 5 }).catch(() => {}); // Reste räumt der nächste Start weg
}
async function weltLoeschen(world) {
  await endgueltigWeg(worldDir(world));
  await fs.rm(path.join(DATA_DIR, '.export', world), { recursive: true, force: true }).catch(() => {});
}

/** Beim Start: Reste gelöschter Welten entfernen (Abbruch mitten im Löschen) */
export async function geloeschteAufraeumen() {
  for (const n of await fs.readdir(DATA_DIR).catch(() => [])) if (/^\.geloescht-[\w-]+$/.test(n)) await fs.rm(path.join(DATA_DIR, n), { recursive: true, force: true }).catch(() => {});
}

/** Eigene Welten eines Kontos mit den Mitspielleitungen, die sie übernehmen könnten */
export async function eigeneWelten(kontoId) {
  const aus = [];
  for (const id of await listWorlds()) {
    const a = await weltAngaben(id);
    if (a.besitzer === kontoId) aus.push({ id, name: a.name, mitleitung: a.mitleitung.filter(kontoMitId).map(kurz) });
  }
  return aus;
}

/**
 * Löscht ein Konto. `welten` sagt je eigener Welt, was geschieht: 'loeschen' oder die Konto-ID einer Mitspielleitung, die sie
 * übernimmt. Welten mit Mitspielleitung brauchen eine ausdrückliche Angabe (409), alle anderen werden mitgelöscht.
 */
export async function kontoLoeschen(kontoId, welten = {}, { nurOhneWelten = false } = {}) {
  // Nur die Welten stilllegen, die verschwinden; die Entscheidung prüft `loeschen` unten noch einmal
  const weg = nurOhneWelten ? [] : (await eigeneWelten(kontoId)).filter((w) => (Object.hasOwn(welten ?? {}, w.id) ? welten[w.id] === 'loeschen' : !w.mitleitung.length)).map((w) => w.id);
  return stillgelegt(weg, () => geordnet(() => loeschen(kontoId, welten, nurOhneWelten)));
}
async function loeschen(kontoId, welten, nurOhneWelten) {
  letzterAdminSchutz({ konten: alleKonten() }, kontoId);
  const eigene = await eigeneWelten(kontoId);
  const korb = await geloeschteWelten(kontoId);
  if (nurOhneWelten && eigene.length) throw new HttpError(409, `Dieses Konto besitzt noch ${eigene.length} Welt(en). Sperren geht, löschen kann es nur die Person selbst.`);
  if (nurOhneWelten && korb.length) throw new HttpError(409, `Dieses Konto hat noch ${korb.length} gelöschte Welt(en), die sich zurückholen lassen. Sperren geht, löschen erst nach Ablauf der Frist.`);
  const plan = eigene.map((w) => {
    const wahl = Object.hasOwn(welten ?? {}, w.id) ? welten[w.id] : w.mitleitung.length ? undefined : 'loeschen';
    if (wahl === undefined) throw new HttpError(409, `Für „${w.name}“ fehlt die Entscheidung: übergeben oder löschen.`);
    if (wahl !== 'loeschen' && !w.mitleitung.some((m) => m.id === wahl)) throw new HttpError(400, `„${w.name}“ lässt sich nur an eine Mitspielleitung übergeben.`);
    return { ...w, wahl };
  });
  // Erst übergeben (kann an den Grenzen der anderen scheitern), dann löschen
  const wechsel = plan.filter((w) => w.wahl !== 'loeschen');
  await umbuchen(wechsel.map((w) => ({ dir: worldDir(w.id), an: w.wahl })));
  try {
    for (const w of wechsel) {
      const a = await weltAngaben(w.id);
      await angabenSchreiben(w.id, { ...a, besitzer: w.wahl, mitleitung: a.mitleitung.filter((x) => x !== w.wahl), einladungen: [] });
    }
  } catch (err) {
    await bestand(true); // zählt wieder, was wirklich in den Dateien steht
    throw err;
  }
  for (const w of plan) if (w.wahl === 'loeschen') await weltLoeschen(w.id);
  for (const w of korb) await endgueltigWeg(path.join(WELTKORB, w.id));
  for (const id of await listWorlds()) {
    const a = await weltAngaben(id);
    if (a.mitleitung.includes(kontoId)) await angabenSchreiben(id, { ...a, mitleitung: a.mitleitung.filter((x) => x !== kontoId) });
  }
  await standAendern((neu) => void (neu.konten = neu.konten.filter((k) => k.id !== kontoId)));
  return { geloescht: plan.length - wechsel.length, uebergeben: wechsel.length };
}

// ---------- Verwaltung (Admins): nur Name, Größe, Besitzer ----------

export async function weltenVerwaltung() {
  const aus = [];
  for (const id of await listWorlds()) {
    const a = await weltAngaben(id);
    aus.push({ id, name: a.name, groesse: await ordnerVerbrauch(worldDir(id)), besitzer: kontoMitId(a.besitzer) ? a.besitzer : null, mitleitung: a.mitleitung.filter(kontoMitId).length });
  }
  return aus.sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

/** Welt ohne gültigen Besitzer (von Hand in den Datenordner gelegt) einem Konto geben */
export const weltZuordnen = (world, kontoId) =>
  geordnet(async () => {
    if (!(await listWorlds()).includes(world)) throw new HttpError(404, 'Welt nicht gefunden');
    if (!kontoMitId(kontoId)) throw new HttpError(404, 'Konto nicht gefunden');
    const a = await weltAngaben(world);
    if (kontoMitId(a.besitzer)) throw new HttpError(409, 'Diese Welt hat schon einen Besitzer.');
    const zurueck = await umbuchen([{ dir: worldDir(world), an: kontoId }]);
    await angabenSchreiben(world, { ...a, besitzer: kontoId, mitleitung: a.mitleitung.filter(kontoMitId), einladungen: [] }).catch((err) => {
      zurueck();
      throw err;
    });
  });

// ---------- Umstellung auf Konten ----------

/** Kopie der Verwaltungsdateien nach <Daten>/.sicherung/konten-<Zeit>/ → Pfad */
async function verwaltungSichern(welten) {
  const ziel = path.join(DATA_DIR, '.sicherung', `konten-${new Date().toISOString().replace(/[:.]/g, '-')}-${neueKennung(3)}`);
  await fs.mkdir(ziel, { recursive: true, mode: 0o700 });
  const kopieren = async (von, nach) => {
    try {
      await fs.mkdir(path.dirname(nach), { recursive: true, mode: 0o700 });
      await fs.copyFile(von, nach);
      await fs.chmod(nach, 0o600).catch(() => {});
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
  };
  for (const d of ['.zugang.json', '.internet.json']) await kopieren(path.join(DATA_DIR, d), path.join(ziel, d));
  for (const w of welten) for (const d of ['.spieler.json', DATEI]) await kopieren(path.join(DATA_DIR, w, d), path.join(ziel, w, d));
  return ziel;
}

/**
 * Schaltet Benutzerkonten ein: Sicherung, dann alle vorhandenen Welten dem neuen Admin zuschreiben, zuletzt .konten.json.
 * Erst diese letzte Datei schaltet um. Bricht es vorher ab, gilt weiter der alte Zugang, und ein neuer Versuch beginnt von
 * vorn. Spieler, Einladungslinks und Anmelde-Cookies der Spieler bleiben unberührt.
 */
export async function umstellen(angaben) {
  if (kontenAktiv()) throw new HttpError(409, 'Benutzerkonten sind schon eingeschaltet.');
  const konto = await erstesKonto(angaben);
  return geordnet(async () => {
    if (kontenAktiv() || (await exists(KONTEN_DATEI))) throw new HttpError(409, 'Benutzerkonten sind schon eingeschaltet.');
    const welten = await listWorlds();
    const sicherung = await verwaltungSichern(welten);
    for (const w of welten) await angabenSchreiben(w, { name: (await weltAngaben(w)).name, besitzer: konto.id, mitleitung: [], einladungen: [] });
    await erstesKontoSpeichern(konto);
    protokoll(`Benutzerkonten eingeschaltet, ${welten.length} Welt(en) übernommen. Sicherung: ${sicherung}`);
    return { konto, welten: welten.length, sicherung };
  });
}

// ---------- Für die Import-Skripte ----------

/** Welt für einen Import: Kennung oder Name → Kennung. Mit Konten braucht eine neue Welt einen Besitzer (`--konto=<Name>`). */
export async function weltFuerSkript(eingabe, kontoName) {
  if (!kontenAktiv()) return eingabe;
  const besitzer = kontoName ? alleKonten().find((k) => k.name === kontoName.toLowerCase()) : null;
  if (kontoName && !besitzer) throw new Error(`Ein Konto „${kontoName}“ gibt es nicht. Vorhandene: npm run konten -- liste`);
  const treffer = [];
  for (const id of await listWorlds()) {
    const a = await weltAngaben(id);
    if ((id === eingabe || a.name === eingabe) && (!besitzer || a.besitzer === besitzer.id)) treffer.push({ id, name: a.name, von: kontoMitId(a.besitzer)?.name ?? 'niemand' });
  }
  const genau = treffer.find((t) => t.id === eingabe);
  if (genau || treffer.length === 1) return (genau ?? treffer[0]).id;
  if (treffer.length) throw new Error(`Mehrere Welten heißen „${eingabe}“. Bitte die Kennung angeben:\n${treffer.map((t) => `  ${t.id}  (Besitzer: ${t.von})`).join('\n')}`);
  if (!besitzer) throw new Error(`Eine Welt „${eingabe}“ gibt es nicht. Benutzerkonten sind eingeschaltet: Für eine neue Welt den Besitzer angeben, z. B. --konto=anna`);
  return (await weltAnlegen({ konto: besitzer }, eingabe)).id;
}
