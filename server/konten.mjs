// Benutzerkonten (P23): <Daten>/.konten.json mit Konten, Einladungen zur Registrierung und der Einstellung dazu.
// Fehlt die Datei, läuft Yggdrasil wie bisher ohne Konten (zugang.mjs). Wem eine Welt gehört, steht bei der Welt
// (besitz.mjs). Passwörter liegen nur als scrypt-Hash, Einladungs- und Rücksetz-Schlüssel nur als SHA-256 vor.
//
// Konto: { id, name, anzeige, passwort|null, admin, sitzung, erstellt, gesperrt?, wartet?, ruecksetzen?: { hash, bis } }
// Dazu (P27): `zuletzt` (Tag der letzten Anmeldung) und `grenzen` mit Ausnahmen von den Standardgrenzen.
// Dazu (P29): `zustimmung: { regeln, datenschutz, am }` mit den Fassungen, die der Person vorlagen.
// `sitzung` steht in jedem Anmelde-Cookie; ein neuer Wert meldet alle Geräte des Kontos ab.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { schreibeDatei } from './dateien.mjs';
import { protokollFehler } from './protokoll.mjs';
import { DATA_DIR, HttpError } from './basis.mjs';
import { merken } from './merkliste.mjs';
import { fassungen, registrierungFehlt } from './rechtliches.mjs';
import { jetzt } from './uhr.mjs';
import { passwortHashen, passwortVergleichen, passwortZulaessig } from './passwort.mjs';

export const KONTEN_DATEI = path.join(DATA_DIR, '.konten.json');
export const REGISTRIERUNG = ['aus', 'einladung', 'offen'];
/** So lange gilt ein Link zum Zurücksetzen des Passworts */
const RUECKSETZEN_MS = 24 * 60 * 60 * 1000;
const TAG_MS = 24 * 60 * 60 * 1000;
const MB = 1024 * 1024;

/** Grenzen neuer Konten, solange der Admin nichts anderes einstellt (Bytes bzw. Anzahl); null = unbegrenzt */
export const GRENZEN_VORGABE = { speicher: 1024 * MB, welten: 10, spieler: 20, datei: 100 * MB, dokument: 10 * MB };
const GRENZEN_MAX = { speicher: 2 ** 50, welten: 10_000, spieler: 1000, datei: 2 ** 40, dokument: 2 ** 40 };
/** Mindestens so viel bleibt auf dem Datenträger frei */
const RESERVE_VORGABE = 2048 * MB;
const PROTOKOLL_TAGE = 90;
export const EINLADUNG_TAGE_MAX = 90;
/** So viele Registrierungen dürfen auf Freigabe warten (offene Registrierung) */
const WARTEND_MAX = 50;

let stand = null; // Inhalt der Datei oder null (ohne Konten)
let merkmal = ''; // Änderungszeit und Größe der gelesenen Datei

export const kontenAktiv = () => stand !== null;
export const registrierungArt = () => stand?.registrierung ?? 'aus';
export const alleKonten = () => stand?.konten ?? [];
export const alleEinladungen = () => (stand?.einladungen ?? []).filter((e) => e.bis > Date.now());
export const kontoMitId = (id) => alleKonten().find((k) => k.id === id) ?? null;
export const kontoMitName = (name) => alleKonten().find((k) => k.name === nameNormal(name)) ?? null;
export const neueKennung = (bytes = 9) => crypto.randomBytes(bytes).toString('base64url');
const neuerSchluessel = () => crypto.randomBytes(24).toString('base64url');
export const schluesselHash = (s) => crypto.createHash('sha256').update('wb-link\0' + String(s)).digest('base64url');

function gueltig(j) {
  return (
    !!j &&
    typeof j === 'object' &&
    Array.isArray(j.konten) &&
    j.konten.length > 0 &&
    j.konten.every((k) => k && typeof k.id === 'string' && k.id && typeof k.name === 'string' && typeof k.sitzung === 'string' && k.sitzung)
  );
}

async function dateiMerkmal() {
  const st = await fs.stat(KONTEN_DATEI).catch((err) => {
    if (err.code === 'ENOENT') return null;
    throw err;
  });
  return st ? `${st.mtimeMs}/${st.size}/${st.ino}` : '';
}

/** Beim Start: Ist die Datei da, aber unbrauchbar, startet der Server nicht. Er würde sonst ohne Konten offenstehen. */
export async function kontenLaden() {
  const m = await dateiMerkmal();
  if (!m) return void (stand = null);
  let j;
  try {
    j = JSON.parse(await fs.readFile(KONTEN_DATEI, 'utf8'));
  } catch (err) {
    throw new Error(`${KONTEN_DATEI} lässt sich nicht lesen: ${err instanceof SyntaxError ? 'kein gültiges JSON' : err.message}`);
  }
  if (!gueltig(j)) throw new Error(`${KONTEN_DATEI} ist beschädigt (keine gültigen Konten). Eine Sicherung zurücklegen.`);
  stand = { version: 1, ...j, registrierung: REGISTRIERUNG.includes(j.registrierung) ? j.registrierung : 'einladung', einladungen: Array.isArray(j.einladungen) ? j.einladungen : [] };
  merkmal = m;
}

/** Vor jeder Anfrage: Hat der Befehl `npm run konten` die Datei geändert? Bei Fehlern gilt der letzte gute Stand weiter. */
export async function kontenAuffrischen() {
  try {
    const m = await dateiMerkmal();
    if (m === merkmal) return;
    if (!m) throw new Error('Datei fehlt');
    await kontenLaden();
  } catch (err) {
    if (!stand) throw new HttpError(503, 'Die Benutzerkonten lassen sich gerade nicht lesen.');
    if (merkmal !== 'fehler') protokollFehler(`${KONTEN_DATEI} nicht lesbar (${err.message}); der letzte gute Stand gilt weiter`);
    merkmal = 'fehler';
  }
}

let kette = Promise.resolve();
/** Alle Änderungen an Konten und Besitz nacheinander. Nicht verschachteln: Der innere Aufruf würde ewig warten. */
export function geordnet(fn) {
  const lauf = kette.then(fn, fn);
  kette = lauf.catch(() => {});
  return lauf;
}

async function speichern(neu) {
  await schreibeDatei(KONTEN_DATEI, JSON.stringify(neu, null, 2) + '\n', { modus: 0o600 });
  stand = neu;
  merkmal = await dateiMerkmal();
}

/** Ändert den Stand innerhalb von `geordnet`; `fn` bekommt eine Kopie, erst nach dem Schreiben gilt sie. */
export async function standAendern(fn) {
  await kontenAuffrischen();
  if (!stand) throw new HttpError(409, 'Benutzerkonten sind nicht eingeschaltet.');
  const neu = structuredClone(stand);
  const ergebnis = await fn(neu);
  neu.einladungen = neu.einladungen.filter((e) => e.bis > Date.now());
  await speichern(neu);
  return ergebnis;
}
const aendern = (fn) => geordnet(() => standAendern(fn));

/** Ändert ein Konto; 404, wenn es das nicht (mehr) gibt */
export const kontoAendern = (id, fn) =>
  aendern((neu) => {
    const k = neu.konten.find((x) => x.id === id);
    if (!k) throw new HttpError(404, 'Konto nicht gefunden');
    return fn(k, neu) ?? k;
  });

// ---------- Grenzen (P27) ----------

export const standardGrenzen = () => ({ ...GRENZEN_VORGABE, ...(stand?.grenzen ?? {}) });
/** Was für dieses Konto gilt: eigene Ausnahme, sonst Admins unbegrenzt, alle anderen der Standard */
export function grenzenVon(konto) {
  const standard = standardGrenzen();
  const aus = {};
  for (const g of Object.keys(GRENZEN_VORGABE)) aus[g] = konto.grenzen?.[g] !== undefined ? konto.grenzen[g] : konto.admin ? null : standard[g];
  return aus;
}
export const reserveBytes = () => stand?.reserve ?? RESERVE_VORGABE;
export const protokollTage = () => stand?.protokollTage ?? PROTOKOLL_TAGE;

function grenzenLesen(roh) {
  const aus = {};
  for (const [g, max] of Object.entries(GRENZEN_MAX)) {
    const v = roh?.[g];
    if (v === undefined) continue;
    if (v !== null && (!Number.isSafeInteger(v) || v < 0 || v > max)) throw new HttpError(400, 'Diese Grenze ist keine gültige Zahl.');
    aus[g] = v;
  }
  return aus;
}
/** Ausnahmen eines Kontos: Was fehlt, folgt dem Standard */
export function kontoGrenzenSetzen(id, roh) {
  const g = grenzenLesen(roh);
  return kontoAendern(id, (k) => void (Object.keys(g).length ? (k.grenzen = g) : delete k.grenzen));
}
/** Standard für alle, Reserve des Datenträgers und Aufbewahrung des Protokolls */
export function vorgabenSetzen({ grenzen, reserve, tage }) {
  const g = grenzen === undefined ? undefined : grenzenLesen(grenzen);
  if (reserve !== undefined && (!Number.isSafeInteger(reserve) || reserve < 0 || reserve > 2 ** 50)) throw new HttpError(400, 'Die Reserve ist keine gültige Zahl.');
  if (tage !== undefined && (!Number.isInteger(tage) || tage < 7 || tage > 365)) throw new HttpError(400, 'Das Protokoll lässt sich 7 bis 365 Tage aufbewahren.');
  return aendern((neu) => {
    if (g) neu.grenzen = { ...neu.grenzen, ...g };
    if (reserve !== undefined) neu.reserve = reserve;
    if (tage !== undefined) neu.protokollTage = tage;
  });
}

/** Merkt sich den Tag der letzten Anmeldung (nur den Tag, höchstens ein Schreibvorgang am Tag) */
export function anmeldungMerken(konto) {
  const heute = Math.floor(Date.now() / TAG_MS) * TAG_MS;
  if (konto.zuletzt === heute) return;
  void kontoAendern(konto.id, (k) => void (k.zuletzt = heute)).catch(() => {});
}

// ---------- Namen ----------

/** Anmeldename: Groß- und Kleinschreibung egal */
export const nameNormal = (roh) => (typeof roh === 'string' ? roh.normalize('NFKC').trim().toLowerCase() : '');

function namePruefen(roh) {
  const name = nameNormal(roh);
  if (!/^[a-z0-9äöüß][a-z0-9äöüß._-]{2,31}$/.test(name))
    throw new HttpError(400, 'Der Anmeldename braucht 3 bis 32 Zeichen: Buchstaben, Ziffern, Punkt, Binde- und Unterstrich.');
  return name;
}

/** Angezeigter Text ohne Steuer- und unsichtbare Richtungszeichen */
export const textSauber = (roh, max) =>
  String(roh ?? '')
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

/** Wie `textSauber`, behält aber Absätze (höchstens zwei Umbrüche hintereinander) */
export const textMehrzeilig = (roh, max) =>
  (typeof roh === 'string' ? roh : '')
    .slice(0, max * 4)
    .normalize('NFC')
    .split(/\r\n?|\n/)
    .map((z) => z.replace(/\t/g, ' ').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '').trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);

function neuesKonto({ name, anzeige, hash, admin = false, wartet = false, zustimmung }) {
  return {
    id: neueKennung(),
    name,
    anzeige: textSauber(anzeige, 60) || name,
    passwort: hash,
    admin,
    sitzung: neueKennung(12),
    erstellt: Date.now(),
    ...(wartet ? { wartet: true } : {}),
    ...(zustimmung ? { zustimmung } : {}),
  };
}

// ---------- Anmelden ----------

const LOGIN_FEHLER = 'Name oder Passwort falsch';

/**
 * → { konto } oder { fehler, status, raten }. Unbekannter Name, falsches Passwort und Konto ohne Passwort sind nicht
 * unterscheidbar. „Gesperrt“ und „wartet auf Freigabe“ erfährt nur, wer das richtige Passwort kennt.
 */
export async function kontoAnmelden(name, passwort, vorrang = false) {
  const n = nameNormal(name);
  const vorher = alleKonten().find((k) => k.name === n);
  const stimmt = await passwortVergleichen(passwort, vorher?.passwort, vorrang);
  const k = vorher && kontoMitId(vorher.id); // inzwischen geändert?
  if (!stimmt || !k || k.passwort !== vorher.passwort) return { fehler: LOGIN_FEHLER, status: 401, raten: true };
  if (k.wartet) return { fehler: 'Dein Konto wartet noch auf die Freigabe durch einen Admin.', status: 403 };
  if (k.gesperrt) return { fehler: 'Dieses Konto ist gesperrt. Bitte an einen Admin wenden.', status: 403 };
  return { konto: k };
}

/** Konto zum Inhalt eines Anmelde-Cookies oder null */
export function kontoZurSitzung(id, sitzung) {
  const k = kontoMitId(id);
  return k && !k.gesperrt && !k.wartet && k.sitzung === sitzung ? k : null;
}

export const kontoPasswortStimmt = (id, passwort) => passwortVergleichen(passwort, kontoMitId(id)?.passwort);

// ---------- Einrichten, Registrieren, Zurücksetzen ----------

/** Bereitet das erste Admin-Konto vor; geschrieben wird es erst mit `erstesKontoSpeichern` (Umstellung, besitz.mjs). */
export async function erstesKonto({ name, anzeige, passwort }) {
  const n = namePruefen(name);
  let hash = null;
  if (passwort !== undefined) {
    passwortZulaessig(passwort, n);
    hash = await passwortHashen(passwort);
  }
  return neuesKonto({ name: n, anzeige, hash, admin: true });
}
export async function erstesKontoSpeichern(konto) {
  if ((await dateiMerkmal()) !== '') throw new HttpError(409, 'Benutzerkonten sind schon eingeschaltet.');
  await speichern({ version: 1, registrierung: 'einladung', konten: [konto], einladungen: [] });
}

const linkPasst = (e, schluessel) => !!e && typeof schluessel === 'string' && schluessel.length > 20 && e.hash === schluesselHash(schluessel) && e.bis > Date.now();

/** Gilt ein Einladungs- oder Rücksetz-Link noch? → { ok, name? } */
export function linkStand(art, schluessel) {
  if (art === 'zuruecksetzen') {
    const k = alleKonten().find((x) => linkPasst(x.ruecksetzen, schluessel));
    return k ? { ok: true, name: k.name } : { ok: false };
  }
  return { ok: (stand?.einladungen ?? []).some((e) => linkPasst(e, schluessel)) };
}

// ---------- Rechtstexte und Zustimmung (P29) ----------

export const REGISTRIERUNG_ZU = 'Die Registrierung ist noch nicht möglich: Der Betreiber muss erst Impressum, Datenschutz und Nutzungsregeln fertigstellen. Deine Einladung bleibt bis zu ihrem Ablauf gültig.';
/** Was gerade für neue Konten gilt: 'aus', solange eine der drei Seiten fehlt */
export const registrierungGilt = async () => ((await registrierungFehlt()).length ? 'aus' : registrierungArt());

/** Stimmen die genannten Fassungen mit den heutigen überein? → Zustimmung zum Speichern; wirft sonst */
async function zustimmungPruefen(e) {
  const heute = await fassungen();
  if (!Number.isInteger(e?.regeln) || !Number.isInteger(e?.datenschutz)) throw new HttpError(400, 'Bitte den Nutzungsregeln zustimmen und die Datenschutzhinweise zur Kenntnis nehmen.');
  if (e.regeln !== heute.regeln || e.datenschutz !== heute.datenschutz) throw new HttpError(412, 'Die Nutzungsregeln oder Datenschutzhinweise wurden gerade geändert. Bitte lies die neue Fassung und bestätige noch einmal.');
  return { ...heute, am: jetzt() };
}
export async function zustimmen(id, e) {
  const zustimmung = await zustimmungPruefen(e);
  return kontoAendern(id, (k) => void (k.zustimmung = zustimmung));
}
/** Neue Fassungen, die dieses Konto noch nicht bestätigt hat: { regeln?, datenschutz? } oder null */
export async function zustimmungOffen(konto) {
  const heute = await fassungen();
  const offen = Object.fromEntries(Object.entries(heute).filter(([s, f]) => f !== null && konto.zustimmung?.[s] !== f));
  return heute.regeln !== null && heute.datenschutz !== null && Object.keys(offen).length ? offen : null;
}

/** Registrieren mit Einladung oder (bei offener Registrierung) mit späterer Freigabe → Konto */
export async function registrieren({ name, anzeige, passwort, einladung, zustimmung: bestaetigt }) {
  const zu = () => new HttpError(403, 'Die Registrierung ist geschlossen.');
  const ungueltig = () => new HttpError(403, 'Diese Einladung gilt nicht mehr. Bitte einen Admin um eine neue.');
  if (registrierungArt() === 'aus') throw zu();
  if (einladung !== undefined ? !linkStand('registrieren', einladung).ok : registrierungArt() !== 'offen') throw einladung !== undefined ? ungueltig() : zu();
  if ((await registrierungFehlt()).length) throw new HttpError(503, REGISTRIERUNG_ZU);
  const zustimmung = await zustimmungPruefen(bestaetigt);
  const n = namePruefen(name);
  passwortZulaessig(passwort, n);
  const hash = await passwortHashen(passwort);
  return aendern((neu) => {
    if (neu.registrierung === 'aus') throw zu();
    if (einladung !== undefined) {
      const i = neu.einladungen.findIndex((e) => linkPasst(e, einladung));
      if (i < 0) throw ungueltig();
      neu.einladungen.splice(i, 1); // einmalig: verbraucht, sobald das Konto geschrieben ist
    } else if (neu.registrierung !== 'offen') throw zu();
    else if (neu.konten.filter((k) => k.wartet).length >= WARTEND_MAX) throw new HttpError(503, 'Gerade warten zu viele Registrierungen auf Freigabe. Bitte später versuchen.');
    if (neu.konten.some((k) => k.name === n)) throw new HttpError(409, 'Dieser Anmeldename ist nicht verfügbar.');
    const k = neuesKonto({ name: n, anzeige, hash, wartet: einladung === undefined, zustimmung });
    neu.konten.push(k);
    return k;
  });
}

/** Neues Passwort über den einmaligen Link; meldet alle Geräte des Kontos ab. */
export async function passwortZuruecksetzen(schluessel, passwort) {
  const weg = () => new HttpError(403, 'Dieser Link gilt nicht mehr. Bitte einen Admin um einen neuen.');
  const k0 = alleKonten().find((x) => linkPasst(x.ruecksetzen, schluessel));
  if (!k0) throw weg();
  passwortZulaessig(passwort, k0.name);
  const hash = await passwortHashen(passwort);
  return kontoAendern(k0.id, (k) => {
    if (!linkPasst(k.ruecksetzen, schluessel)) throw weg();
    k.passwort = hash;
    k.sitzung = neueKennung(12);
    delete k.ruecksetzen;
  });
}

// ---------- Eigenes Konto ----------

export const anzeigeAendern = (id, anzeige) => {
  const text = textSauber(anzeige, 60);
  if (!text) throw new HttpError(400, 'Der Anzeigename fehlt.');
  return kontoAendern(id, (k) => void (k.anzeige = text));
};

export async function passwortAendern(id, passwort) {
  passwortZulaessig(passwort, kontoMitId(id)?.name);
  const hash = await passwortHashen(passwort);
  return kontoAendern(id, (k) => {
    k.passwort = hash;
    k.sitzung = neueKennung(12);
    delete k.ruecksetzen;
  });
}

export const geraeteAbmelden = (id) => kontoAendern(id, (k) => void (k.sitzung = neueKennung(12)));

// ---------- Verwaltung ----------

const andererAdmin = (neu, id) => neu.konten.some((k) => k.admin && !k.gesperrt && !k.wartet && k.passwort && k.id !== id);
/** Wirft, wenn ohne dieses Konto niemand mehr verwalten könnte. */
export function letzterAdminSchutz(neu, id) {
  if (neu.konten.find((k) => k.id === id)?.admin && !andererAdmin(neu, id)) throw new HttpError(409, 'Das ist der letzte Admin. Erst ein anderes Konto zum Admin machen.');
}

export function registrierungSetzen(art) {
  if (!REGISTRIERUNG.includes(art)) throw new HttpError(400, 'Unbekannte Einstellung');
  return aendern((neu) => void (neu.registrierung = art));
}

export async function einladungNeu({ tage, notiz }) {
  const t = Number(tage ?? 7);
  if (!Number.isFinite(t) || t <= 0 || t > EINLADUNG_TAGE_MAX) throw new HttpError(400, `Eine Einladung gilt 1 bis ${EINLADUNG_TAGE_MAX} Tage.`);
  const fehlt = await registrierungFehlt();
  if (fehlt.length) throw new HttpError(409, `Einladen geht erst, wenn die Rechtstexte fertig sind. ${fehlt.join(' ')}`);
  const schluessel = neuerSchluessel();
  return aendern((neu) => {
    if (neu.einladungen.length >= 200) throw new HttpError(409, 'Zu viele offene Einladungen. Erst alte widerrufen.');
    const e = { id: neueKennung(6), hash: schluesselHash(schluessel), bis: Date.now() + t * TAG_MS, erstellt: Date.now(), notiz: textSauber(notiz, 80) };
    neu.einladungen.push(e);
    return { id: e.id, bis: e.bis, schluessel };
  });
}

export const einladungWiderrufen = (id) =>
  aendern((neu) => {
    const i = neu.einladungen.findIndex((e) => e.id === id);
    if (i < 0) throw new HttpError(404, 'Einladung nicht gefunden');
    neu.einladungen.splice(i, 1);
  });

/** Sperrt oder entsperrt in `neu` (standAendern) */
export function kontoSperreSetzen(neu, k, gesperrt) {
  if (gesperrt) {
    letzterAdminSchutz(neu, k.id);
    k.gesperrt = true;
    k.sitzung = neueKennung(12); // auch nach dem Entsperren neu anmelden
    delete k.ruecksetzen;
  } else delete k.gesperrt;
}
/** Die Merkliste hält die Sperre fest, damit eine zurückgeholte alte Sicherung sie nicht aufhebt (P29) */
export async function kontoSperren(id, gesperrt) {
  if (!gesperrt && kontoMitId(id)) await merken((setzen) => setzen('kontosperren', id, null));
  const k = await kontoAendern(id, (x, neu) => kontoSperreSetzen(neu, x, gesperrt));
  if (gesperrt) await merken((setzen) => setzen('kontosperren', id, { an: true }));
  return k;
}

export const kontoFreigeben = (id) => kontoAendern(id, (k) => void delete k.wartet);

export const adminSetzen = (id, admin) =>
  kontoAendern(id, (k, neu) => {
    if (!admin) letzterAdminSchutz(neu, id);
    else if (k.wartet || k.gesperrt) throw new HttpError(409, 'Dieses Konto ist gesperrt oder noch nicht freigegeben.');
    k.admin = !!admin;
  });

/** Einmaliger Link zum Zurücksetzen, 24 Stunden gültig; ein neuer macht den alten ungültig. */
export async function ruecksetzLink(id) {
  const schluessel = neuerSchluessel();
  const k = await kontoAendern(id, (x) => void (x.ruecksetzen = { hash: schluesselHash(schluessel), bis: Date.now() + RUECKSETZEN_MS }));
  return { schluessel, bis: k.ruecksetzen.bis, name: k.name };
}
