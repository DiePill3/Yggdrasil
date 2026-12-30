// Besitz an Welten (P23). Je Welt liegt <Welt>/.welt.json: { name, besitzer, mitleitung: [Konto-IDs], einladungen: [{ id, hash, bis }], stamm? }.
// `stamm` (P29) ist die Kennung der Welt, aus der diese hervorging (Kopie aus einer Sicherung, zurückgeholt unter neuer Kennung).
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
import { gemerkt, merken, merkliste, sperreFuer, sperrenFuer } from './merkliste.mjs';
import { SPERRGRUND_MAX, STELLUNGNAHMEN_MAX, STELLUNGNAHME_MAX } from '../src/rechtliches.mjs';
import { wuerfeSichern } from './wuerfe.mjs';
import { DATA_DIR, HttpError, cleanRel, createWorld, exists, listWorlds, slugify, weltDa, worldDir } from './store.mjs';
import {
  KONTEN_DATEI,
  alleKonten,
  erstesKonto,
  erstesKontoSpeichern,
  geordnet,
  kontoSperreSetzen,
  kontenAktiv,
  kontoMitId,
  letzterAdminSchutz,
  neueKennung,
  schluesselHash,
  standAendern,
  textMehrzeilig,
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
    ...(typeof j?.stamm === 'string' && j.stamm ? { stamm: j.stamm } : {}),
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
 *
 * Gesperrte Welten (P29) weist sie mit 423 ab; nur mit `trotzSperre` kommt der Besitzer durch (Grund, Stellungnahme, Download).
 */
export async function weltZugriff(wer, world, { trotzSperre = false } = {}) {
  const darf = await rechtFinden(wer, world);
  if (kontenAktiv() && !(trotzSperre && darf.recht === 'besitzer')) await sperrePruefen(world);
  return darf;
}
/** Neutral für alle: Den Grund erfährt nur der Besitzer über GET …/sperre */
export const gesperrtFehler = () => new HttpError(423, 'Diese Welt ist zurzeit nicht verfügbar.');
/** Sperre einer Welt oder null */
export const weltSperre = async (world, a) => (kontenAktiv() ? sperreFuer({ ...(a ?? (await weltAngaben(world))), id: world }) : null);
async function sperrePruefen(world, a) {
  if (await weltSperre(world, a)) throw gesperrtFehler();
}
async function rechtFinden(wer, world) {
  const unbekannt = () => new HttpError(404, 'Welt nicht gefunden');
  // Nur die genaue Schreibweise des Ordners: Sperren, Warteschlangen und Live-Verbindungen hängen am Namen (P28)
  if (!(await weltDa(world))) throw unbekannt();
  if (wer?.rolle === 'spieler' && wer.welt === world) return wer;
  if (wer?.rolle === 'dm' && !kontenAktiv()) return { rolle: 'dm', recht: 'alle' };
  if (wer?.rolle === 'konto') {
    const recht = rechtAn(await weltAngaben(world), wer.konto.id);
    if (recht) return { rolle: 'dm', recht, konto: wer.konto };
  }
  throw unbekannt();
}

/** Welten, die `wer` öffnen darf: [{ id, name, recht, besitzer? (Anzeigename, bei geteilten), gesperrt? (nur für den Besitzer) }] */
export async function weltenFuer(wer) {
  const aus = [];
  if (wer.rolle === 'spieler') return [{ id: wer.welt, name: (await weltAngaben(wer.welt)).name, recht: 'spieler' }];
  for (const id of await listWorlds()) {
    const a = await weltAngaben(id);
    if (wer.rolle === 'dm' && !kontenAktiv()) aus.push({ id, name: a.name, recht: 'alle' });
    else if (wer.rolle === 'konto') {
      const recht = rechtAn(a, wer.konto.id);
      if (recht) aus.push({ id, name: a.name, recht, ...(recht === 'mitleitung' ? { besitzer: kontoMitId(a.besitzer)?.anzeige ?? '' } : {}), ...(recht === 'besitzer' && (await weltSperre(id, a)) ? { gesperrt: true } : {}) });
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

/**
 * Welt aus einem Import (P33), erster Schritt: Ist der Name frei und noch eine Welt erlaubt? → { id, name }. Die Kennung steht schon
 * jetzt fest, weil die Bildadressen im Kartentext sie enthalten. Angelegt wird noch nichts.
 */
export async function importVorbereiten(wer, eingabe) {
  const name = weltName(eingabe);
  if (!kontenAktiv()) {
    // Ohne Konten heißt der Ordner wie die Welt; Punkte am Ende ließe Windows still weg
    if (name.endsWith('.')) throw new HttpError(400, 'Der Name der Welt darf nicht mit einem Punkt enden.');
    if (await exists(worldDir(cleanRel(name)))) throw new HttpError(409, 'Diese Welt gibt es schon');
    return { id: path.basename(worldDir(cleanRel(name))), name };
  }
  return geordnet(async () => {
    if (!kontoMitId(wer.konto.id)) throw new HttpError(401, 'Bitte anmelden');
    await nameFrei(wer.konto.id, name);
    await weltFrei(wer.konto.id);
    return { id: `${slugify(name).slice(0, 60)}-${crypto.randomBytes(5).toString('hex')}`, name };
  });
}

/** Zweiter Schritt: macht aus dem fertigen Ordner die Welt, ganz oder gar nicht. `darfNoch` wirft, wenn abgebrochen wurde. */
export const importEinhaengen = (ordner, wer, { id, name }, darfNoch) =>
  geordnet(async () => {
    const ziel = worldDir(id);
    if (await exists(ziel)) throw new HttpError(409, 'Diese Welt gibt es schon');
    let zurueck = () => {};
    if (kontenAktiv()) {
      if (!kontoMitId(wer.konto?.id)) throw new HttpError(401, 'Bitte anmelden');
      await nameFrei(wer.konto.id, name);
      await weltFrei(wer.konto.id);
      await schreibeDatei(path.join(ordner, DATEI), JSON.stringify({ name, besitzer: wer.konto.id, mitleitung: [], einladungen: [] }, null, 2) + '\n', { modus: 0o600 });
      zurueck = await weltBuchen(ziel, wer.konto.id, await ordnerGroesse(ordner));
    }
    try {
      darfNoch();
      await ersetzen(ordner, ziel);
    } catch (err) {
      zurueck();
      throw err;
    }
    return { id, name };
  });

const nurMitKonten = () => {
  if (!kontenAktiv()) throw new HttpError(409, 'Das geht nur mit eingeschalteten Benutzerkonten.');
};

/** Ändert die Angaben, sofern `kontoId` dann noch das verlangte Recht hat (die Prüfung vorab kann überholt sein). */
function angabenAendern(world, kontoId, fn, erlaubt = ['besitzer']) {
  nurMitKonten();
  return geordnet(async () => {
    const a = await weltAngaben(world);
    if (!erlaubt.includes(rechtAn(a, kontoId))) throw new HttpError(404, 'Welt nicht gefunden');
    await sperrePruefen(world, a);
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
    if (typeof schluessel !== 'string' || !(await weltDa(world))) throw weg();
    const a = await weltAngaben(world);
    const e = a.einladungen.find((x) => x.hash === schluesselHash(schluessel));
    if (!e || !a.besitzer) throw weg();
    await sperrePruefen(world, a);
    const antwort = { id: world, name: a.name, von: kontoMitId(a.besitzer)?.anzeige ?? '', schon: !!rechtAn(a, konto.id) };
    if (!annehmen || antwort.schon) return antwort;
    a.einladungen = a.einladungen.filter((x) => x !== e); // einmalig
    a.mitleitung.push(konto.id);
    await angabenSchreiben(world, a);
    return antwort;
  });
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
/** Schreibt die Frist eines gelöschten Ordners → `bis` */
async function markeSchreiben(ordner, bis = jetzt() + ZURUECKHOLEN_TAGE * 864e5) {
  await schreibeDatei(path.join(ordner, MARKE), JSON.stringify({ am: jetzt(), bis }) + '\n', { modus: 0o600 });
  return bis;
}
/** Kennung, unter der die Welt vor dem Löschen lief */
const ohneZusatz = (id) => id.replace(/~\d+$/, '');
/** Merkt eine Welt aus dem Papierkorb als endgültig gelöscht, außer unter ihrer Kennung läuft längst wieder eine */
async function endgueltigMerken(id) {
  const world = ohneZusatz(id);
  if (!(await exists(worldDir(world)))) await merken((setzen) => setzen('welten', world, {}));
}

/** Gelöschte Welten eines Kontos: [{ id, name, am, bis, groesse }], neueste zuerst */
export async function geloeschteWelten(kontoId) {
  const aus = [];
  for (const id of await korbOrdner()) {
    const ordner = path.join(WELTKORB, id);
    const a = await angabenLesen(ordner, id);
    if (a.besitzer !== kontoId) continue;
    const m = await markeLesen(id);
    aus.push({ id, name: a.name, am: m?.am ?? null, bis: m?.bis ?? null, groesse: await ordnerVerbrauch(ordner), ...((await weltSperre(ohneZusatz(id), a)) ? { gesperrt: true } : {}) });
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
      await sperrePruefen(world, a);
      if (textSauber(bestaetigung, 80) !== textSauber(a.name, 80)) throw new HttpError(400, 'Der eingetippte Name stimmt nicht mit dem Namen der Welt überein.');
      if ((await geloeschteWelten(konto.id)).length >= KORB_MAX) throw new HttpError(409, `Es liegen schon ${KORB_MAX} gelöschte Welten bereit. Lösche auf der Kontoseite erst eine davon endgültig.`);
      const von = worldDir(world);
      const bis = await markeSchreiben(von);
      await merken((setzen) => setzen('welten', world, { bis })); // auch nach dem Zurückholen einer alten Sicherung (P29)
      await fs.mkdir(WELTKORB, { recursive: true, mode: 0o700 });
      const da = new Set(await korbOrdner());
      let id = world;
      for (let n = 2; da.has(id); n++) id = `${world}~${n}`;
      try {
        await ersetzen(von, path.join(WELTKORB, id));
      } catch (err) {
        await fs.rm(path.join(von, MARKE), { force: true }).catch(() => {});
        await merken((setzen) => setzen('welten', world, null)).catch(() => {});
        throw err;
      }
      ordnerGewechselt(von, path.join(WELTKORB, id));
      await fs.rm(path.join(DATA_DIR, '.export', world), { recursive: true, force: true }).catch(() => {});
      return { id, bis };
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
    const alt = ohneZusatz(id);
    if (await weltSperre(alt, a)) throw new HttpError(423, 'Diese Welt ist vom Betreiber gesperrt. Sie lässt sich weder zurückholen noch löschen.');
    if (aktion === 'endgueltig') {
      await endgueltigMerken(id);
      await endgueltigWeg(ordner);
      return { id, name: a.name };
    }
    if (aktion !== 'zurueckholen') throw new HttpError(400, 'Unbekannte Aktion');
    await weltFrei(konto.id);
    const namen = new Set((await eigeneWelten(konto.id)).map((w) => w.name.toLowerCase()));
    let name = a.name;
    for (let n = 2; namen.has(name.toLowerCase()); n++) name = `${a.name.slice(0, 74)} (${n})`;
    const ziel = (await exists(worldDir(alt))) ? `${alt.slice(0, 60)}-${crypto.randomBytes(5).toString('hex')}` : alt;
    // Name schon vor dem Umzug: Danach ist die Welt sofort für alle da
    if (name !== a.name || ziel !== alt) await schreibeDatei(path.join(ordner, DATEI), JSON.stringify({ ...a, name, ...(ziel !== alt ? { stamm: a.stamm ?? alt } : {}) }, null, 2) + '\n', { modus: 0o600 });
    if (ziel === alt) await merken((setzen) => setzen('welten', alt, null));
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
      await endgueltigMerken(id);
      await endgueltigWeg(ordner);
      void vorgang('welt-abgelaufen', { wen: besitzer ?? undefined, welt: id });
    }).catch((err) => protokollFehler(`Gelöschte Welt ${id} nicht aufgeräumt`, err));
}

// ---------- Wiederherstellen aus einer Sicherung (P26) ----------

export const SPERRE_SICHERUNG = 'Diese Welt ist gesperrt. Solange lässt sie sich nicht aus einer Sicherung zurückholen.';

/**
 * Macht aus einem fertig ausgelesenen Ordner eine neue Welt neben den vorhandenen → { id, name }. Mit Konten gehört sie `besitzer`,
 * ohne Mitspielleitungen und Einladungen; sonst heißt der Ordner wie die Welt. `von` = Kennung der Welt in der Sicherung.
 */
export const weltEinhaengen = (ordner, { name, besitzer, von }) =>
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
    const stamm = (await angabenLesen(ordner, von)).stamm ?? von;
    if (await sperreFuer({ id: von, stamm, besitzer })) throw new HttpError(423, SPERRE_SICHERUNG);
    await weltFrei(besitzer, { fremd: true });
    const basis = textSauber(name, 74);
    const vergeben = new Set((await eigeneWelten(besitzer)).map((w) => w.name.toLowerCase()));
    let frei = basis;
    for (let n = 2; vergeben.has(frei.toLowerCase()); n++) frei = `${basis} ${n}`;
    const id = `${slugify(frei).slice(0, 60)}-${crypto.randomBytes(5).toString('hex')}`;
    await schreibeDatei(datei, JSON.stringify({ name: frei, besitzer, mitleitung: [], einladungen: [], stamm }, null, 2) + '\n', { modus: 0o600 });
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
    if (await weltSperre(world, angaben)) throw new HttpError(423, SPERRE_SICHERUNG);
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
    if (a.besitzer === kontoId) aus.push({ id, name: a.name, mitleitung: a.mitleitung.filter(kontoMitId).map(kurz), ...((await weltSperre(id, a)) ? { gesperrt: true } : {}) });
  }
  return aus;
}

/**
 * Löscht ein Konto. `welten` sagt je eigener Welt, was geschieht: 'loeschen' oder die Konto-ID einer Mitspielleitung, die sie
 * übernimmt. Welten mit Mitspielleitung brauchen eine ausdrückliche Angabe (409), alle anderen werden mitgelöscht. Gesperrte Welten
 * lassen sich nur mitlöschen, nicht übergeben (P29).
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
    if (wahl !== 'loeschen' && w.gesperrt) throw new HttpError(423, `„${w.name}“ ist gesperrt und lässt sich nicht übergeben, nur mit dem Konto löschen.`);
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
  // Ab hier gilt das Konto als gelöscht, auch wenn der Server jetzt abbricht (loeschlisteAnwenden beim nächsten Start)
  await merken((setzen, l) => {
    setzen('konten', kontoId, { uebergeben: Object.fromEntries(wechsel.map((w) => [w.id, w.wahl])) });
    if (Object.hasOwn(l.kontosperren, kontoId)) setzen('kontosperren', kontoId, null);
    for (const w of plan) if (w.wahl === 'loeschen') setzen('welten', w.id, {});
    for (const w of korb) setzen('welten', ohneZusatz(w.id), {});
    for (const [id, s] of Object.entries(l.sperren)) if (s.besitzer === kontoId) setzen('sperren', id, null); // Name, Grund und Stellungnahme gehören zum Konto
  });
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
    aus.push({ id, name: a.name, groesse: await ordnerVerbrauch(worldDir(id)), besitzer: kontoMitId(a.besitzer) ? a.besitzer : null, mitleitung: a.mitleitung.filter(kontoMitId).length, ...sperreKurz(await weltSperre(id, a)) });
  }
  // Gesperrte Welten aus dem Papierkorb, sonst ließe sich ihre Sperre nirgends aufheben
  for (const id of await korbOrdner()) {
    const world = ohneZusatz(id);
    if (aus.some((w) => w.id === world)) continue;
    const a = await angabenLesen(path.join(WELTKORB, id), world);
    const s = await weltSperre(world, a);
    if (s) aus.push({ id: world, name: a.name, groesse: await ordnerVerbrauch(path.join(WELTKORB, id)), besitzer: kontoMitId(a.besitzer) ? a.besitzer : null, mitleitung: 0, geloescht: true, ...sperreKurz(s) });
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
    await merken((setzen, l) => (Object.hasOwn(l.welten, world) ? setzen('welten', world, null) : false)); // ein Admin will sie ausdrücklich haben
    const zurueck = await umbuchen([{ dir: worldDir(world), an: kontoId }]);
    await angabenSchreiben(world, { ...a, besitzer: kontoId, mitleitung: a.mitleitung.filter(kontoMitId), einladungen: [] }).catch((err) => {
      zurueck();
      throw err;
    });
  });

// ---------- Welten sperren (P29) ----------

/** Angaben zur Sperre für Admins */
const sperreKurz = (s) => (s ? { sperre: { am: s.am, grund: s.grund, welt: s.id, mitKonto: !!s.mitKonto, stellungnahmen: s.stellungnahmen ?? [] } } : {});

const grundPruefen = (roh) => {
  const grund = textMehrzeilig(roh, SPERRGRUND_MAX);
  if (grund.length < 5) throw new HttpError(400, 'Bitte einen Grund angeben. Der Besitzer bekommt ihn zu sehen.');
  return grund;
};
/** Angaben einer laufenden oder gelöschten Welt → { ...Angaben, id } oder null */
async function weltOderKorb(world) {
  if ((await listWorlds()).includes(world)) return { ...(await weltAngaben(world)), id: world };
  for (const id of await korbOrdner()) if (ohneZusatz(id) === world) return { ...(await angabenLesen(path.join(WELTKORB, id), world)), id: world };
  return null;
}
const sperreNeu = (a, mehr) => ({ an: true, am: jetzt(), stamm: a.stamm ?? a.id, besitzer: a.besitzer, name: a.name, stellungnahmen: [], ...mehr });

/** Admin sperrt eine Welt, auch eine gelöschte, die sich noch zurückholen ließe */
export function weltSperren(world, roh, { meldung } = {}) {
  nurMitKonten();
  const grund = grundPruefen(roh);
  return geordnet(async () => {
    const a = await weltOderKorb(world);
    if (!a) throw new HttpError(404, 'Welt nicht gefunden');
    if (await sperreFuer(a)) throw new HttpError(409, 'Diese Welt ist schon gesperrt.');
    await merken((setzen) => setzen('sperren', a.id, sperreNeu(a, { grund, ...(meldung ? { meldung } : {}) })));
    return a.name;
  });
}
/** Hebt alle Sperren auf, die für diese Welt gelten */
export function weltEntsperren(world) {
  nurMitKonten();
  return geordnet(async () => {
    const a = (await weltOderKorb(world)) ?? { id: world };
    const da = await sperrenFuer(a);
    if (!da.length) throw new HttpError(409, 'Diese Welt ist nicht gesperrt.');
    await merken((setzen) => da.forEach((s) => setzen('sperren', s.id, null)));
    return a.name ?? world;
  });
}
/** Alle Welten eines Kontos mitsperren, auch die gelöschten → Anzahl */
export function kontoWeltenSperren(kontoId, roh) {
  const grund = grundPruefen(roh);
  return geordnet(async () => {
    const alle = [];
    for (const w of [...(await eigeneWelten(kontoId)), ...(await geloeschteWelten(kontoId))]) {
      const a = w.gesperrt ? null : await weltOderKorb(ohneZusatz(w.id));
      if (a) alle.push(a);
    }
    if (alle.length) await merken((setzen) => alle.forEach((a) => setzen('sperren', a.id, sperreNeu(a, { grund, mitKonto: true }))));
    return alle.length;
  });
}
/** Gibt frei, was nur mit dem Konto gesperrt wurde; einzeln gesperrte Welten bleiben es → Anzahl */
export const kontoWeltenEntsperren = (kontoId) =>
  geordnet(async () => {
    const ids = Object.entries((await merkliste()).sperren).filter(([, s]) => s.an && s.mitKonto && s.besitzer === kontoId).map(([id]) => id);
    if (ids.length) await merken((setzen) => ids.forEach((id) => setzen('sperren', id, null)));
    return ids.length;
  });

/** Was der Besitzer über die Sperre seiner Welt erfährt */
export async function sperreFuerBesitzer(world) {
  const a = await weltAngaben(world);
  const s = await weltSperre(world, a);
  return s ? { gesperrt: true, name: a.name, am: s.am, grund: s.grund, stellungnahmen: s.stellungnahmen ?? [], frei: STELLUNGNAHMEN_MAX - (s.stellungnahmen?.length ?? 0) } : { gesperrt: false, name: a.name };
}
export async function stellungNehmen(world, roh) {
  const text = textMehrzeilig(roh, STELLUNGNAHME_MAX);
  if (!text) throw new HttpError(400, 'Die Stellungnahme ist leer.');
  const s = await weltSperre(world);
  if (!s) throw new HttpError(409, 'Diese Welt ist nicht mehr gesperrt.');
  await merken((setzen, l) => {
    const e = l.sperren[s.id];
    if (!e?.an) throw new HttpError(409, 'Diese Welt ist nicht mehr gesperrt.');
    if ((e.stellungnahmen?.length ?? 0) >= STELLUNGNAHMEN_MAX) throw new HttpError(409, 'Mehr Stellungnahmen sind nicht vorgesehen. Bitte den Betreiber direkt anschreiben, siehe Impressum.');
    setzen('sperren', s.id, { ...e, stellungnahmen: [...(e.stellungnahmen ?? []), { am: jetzt(), text }] });
  });
  return sperreFuerBesitzer(world);
}

// ---------- Löschliste nach dem Zurückholen einer Sicherung (P29) ----------

/** Welten, die schon endgültig gelöscht waren und aus einer alten Sicherung wieder auftauchen, liegen noch so lange im Papierkorb */
const WIEDER_DA_TAGE = 7;

/**
 * Beim Start, vor der ersten Anfrage: Was laut Merkliste gelöscht oder gesperrt ist, aber wieder da ist, wird wieder gelöscht oder
 * gesperrt → { konten, welten, sperren, geblieben }. Im normalen Betrieb gibt es nichts zu tun. Welten wandern in den Papierkorb der
 * Welten, nicht gleich ins Nichts: Hat jemand einen Ordner absichtlich von Hand zurückgelegt, ist er noch zu retten.
 */
export function loeschlisteAnwenden() {
  if (!kontenAktiv()) return { konten: 0, welten: 0, sperren: 0, geblieben: 0 };
  return geordnet(async () => {
    const l = await merkliste();
    const aus = { konten: 0, welten: 0, sperren: 0, geblieben: 0 };
    const weg = [];
    for (const k of alleKonten()) {
      if (!l.konten[k.id] || l.konten[k.id].weg) continue;
      const rest = { konten: alleKonten().filter((x) => x.id === k.id || !weg.includes(x.id)) };
      try {
        letzterAdminSchutz(rest, k.id); // sonst könnte niemand mehr verwalten
        weg.push(k.id);
      } catch {
        aus.geblieben++;
      }
    }
    for (const id of await listWorlds()) {
      const e = Object.hasOwn(l.welten, id) ? l.welten[id] : null; // eine übernommene Welt kann auch „constructor“ heißen
      const a = await weltAngaben(id);
      if (e && !e.weg) {
        const von = worldDir(id);
        await markeSchreiben(von, e.bis > jetzt() ? e.bis : jetzt() + WIEDER_DA_TAGE * 864e5);
        await fs.mkdir(WELTKORB, { recursive: true, mode: 0o700 });
        const da = new Set(await korbOrdner());
        let ziel = id;
        for (let n = 2; da.has(ziel); n++) ziel = `${id}~${n}`;
        await ersetzen(von, path.join(WELTKORB, ziel));
        ordnerGewechselt(von, path.join(WELTKORB, ziel));
        aus.welten++;
      } else if (weg.includes(a.besitzer)) {
        const an = l.konten[a.besitzer].uebergeben?.[id];
        // Ohne bekannten Nachfolger steht die Welt danach ohne Besitzer in der Verwaltung
        if (kontoMitId(an) && !weg.includes(an)) await angabenSchreiben(id, { ...a, besitzer: an, mitleitung: a.mitleitung.filter((x) => x !== an), einladungen: [] });
      }
    }
    if (weg.length) await standAendern((neu) => void (neu.konten = neu.konten.filter((k) => !weg.includes(k.id))));
    aus.konten = weg.length;
    for (const k of alleKonten()) {
      const s = l.kontosperren[k.id];
      if (!s || s.weg || !s.an || k.gesperrt) continue;
      try {
        await standAendern((neu) => kontoSperreSetzen(neu, neu.konten.find((x) => x.id === k.id), true));
        aus.sperren++;
      } catch {
        aus.geblieben++; // letzter Admin
      }
    }
    if (aus.konten || aus.welten || aus.sperren) {
      const text = `${aus.konten} Konten, ${aus.welten} Welten, ${aus.sperren} Kontosperren`;
      protokoll(`Löschliste angewendet (alter Datenstand zurückgeholt?): ${text}. Welten liegen in ${WELTKORB}`);
      void vorgang('loeschliste', { text });
    }
    if (aus.geblieben) {
      protokollFehler(`Löschliste: ${aus.geblieben} Konto/Konten sollten gelöscht oder gesperrt sein, sind aber der letzte Admin. Erst ein anderes Konto zum Admin machen und neu starten`);
      void vorgang('loeschliste-admin');
    }
    return aus;
  });
}
/** Ist dieses Konto laut Merkliste gelöscht? (Verwaltung zeigt es, wenn es als letzter Admin bleiben musste) */
export const kontoGeloescht = async (id) => !!(await gemerkt('konten', id));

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
