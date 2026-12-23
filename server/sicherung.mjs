// Automatische Sicherung (P26): Ziele, Zeitplan, Aufträge, Warnungen und die Routen /api/sicherung (Betreiber) und
// /api/konto/sicherungen (eigene Welten). Ablage: sicherungsspeicher.mjs, Lauf: sicherungslauf.mjs, Befehl: sicherung-befehl.mjs.
//
// Ziele stehen nur in der Umgebung, nie im Browser: YGGDRASIL_SICHERUNG (Ordner; leer = <Daten>/.sicherung, „aus“ = keine) und
// YGGDRASIL_SICHERUNG2. Einstellungen und Ergebnisse: <Daten>/.sicherungsstand.json.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { readBody, send } from './antworten.mjs';
import { SPERRE_SICHERUNG, weltAngaben, weltAustauschen, weltEinhaengen } from './besitz.mjs';
import { beiMerken, merkliste, merklisteGueltig, sperreFuer, uebernehmen, zusammenfuehren } from './merkliste.mjs';
import { schreibeDatei } from './dateien.mjs';
import { verbindungenPruefen, weltMelden } from './ereignisse.mjs';
import { alleKonten, kontenAktiv, kontoMitId, neueKennung, reserveBytes } from './konten.mjs';
import { protokoll, protokollFehler } from './protokoll.mjs';
import { schliessen } from './schreibsperre.mjs';
import { auslesen, schaeden, standSichern, weltEintraege } from './sicherungslauf.mjs';
import { SicherungsFehler, Speicher, UNTERORDNER, grundVon, haken, standId } from './sicherungsspeicher.mjs';
import { DATA_DIR, HttpError, exists, worldDir } from './store.mjs';
import { belegung, weltBuchen, weltFrei } from './verbrauch.mjs';
import { vorgang } from './vorgaenge.mjs';
import { wuerfeVergessen } from './wuerfe.mjs';

const STAND_DATEI = path.join(DATA_DIR, '.sicherungsstand.json');
const STUNDE = 3600_000;
const TAG = 24 * STUNDE;
const GB = 1024 ** 3;
const STANDARD = { an: true, uhrzeit: '03:00', tage: 7, wochen: 4, monate: 6 };
const GRENZEN = { tage: [1, 60], wochen: [0, 52], monate: [0, 60] };

// ---------- gespeicherter Stand ----------

let merk = null; // { version, installation, einstellungen, ziele: { [Ordner]: { id, erfolg, versuch, fehler, … } } }

async function merkLesen() {
  let j = null;
  try {
    j = JSON.parse(await fs.readFile(STAND_DATEI, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') protokollFehler(`${STAND_DATEI} nicht lesbar, es gelten Standardwerte (${err.code ?? 'kein JSON'})`);
  }
  const e = { ...STANDARD, ...j?.einstellungen };
  merk = { version: 1, installation: typeof j?.installation === 'string' ? j.installation : null, einstellungen: einstellungenGueltig(e) ? e : { ...STANDARD }, ziele: j?.ziele && typeof j.ziele === 'object' ? j.ziele : {} };
  return merk;
}

let kette = Promise.resolve();
/** Ändert den gespeicherten Stand; liest ihn vorher neu, weil auch `npm run sicherung` ihn schreibt */
function merken(fn) {
  const lauf = kette.then(async () => {
    const m = await merkLesen();
    m.installation ??= crypto.randomBytes(8).toString('hex');
    fn(m);
    await schreibeDatei(STAND_DATEI, JSON.stringify(m, null, 2) + '\n', { modus: 0o600 });
  });
  kette = lauf.catch(() => {});
  return lauf;
}

function einstellungenGueltig(e) {
  return typeof e.an === 'boolean' && /^([01]\d|2[0-3]):[0-5]\d$/.test(e.uhrzeit) && Object.entries(GRENZEN).every(([k, [von, bis]]) => Number.isInteger(e[k]) && e[k] >= von && e[k] <= bis);
}

// ---------- Ziele ----------

const istAus = (v) => /^(aus|nein|0)$/i.test(v);
const innerhalb = (p, ordner) => p === ordner || p.startsWith(ordner + path.sep);

/** Ziele aus der Umgebung → [{ nr, name, standard, speicher, falsch? }] */
export function zieleAus(env = process.env) {
  const eins = (env.YGGDRASIL_SICHERUNG ?? '').trim();
  const zwei = (env.YGGDRASIL_SICHERUNG2 ?? '').trim();
  const aus = [];
  if (!istAus(eins)) aus.push({ nr: 1, name: 'Hauptziel', standard: !eins, speicher: new Speicher(eins || path.join(DATA_DIR, '.sicherung')) });
  if (zwei && !istAus(zwei)) aus.push({ nr: 2, name: 'Zweites Ziel', standard: false, speicher: new Speicher(zwei) });
  for (const z of aus) {
    const { wurzel } = z.speicher;
    if (innerhalb(DATA_DIR, wurzel)) z.falsch = 'Der Datenordner liegt im Sicherungsziel. Bitte einen anderen Ordner wählen.';
    else if (innerhalb(wurzel, DATA_DIR) && !path.relative(DATA_DIR, wurzel).startsWith('.')) z.falsch = 'Das Sicherungsziel liegt offen im Datenordner und sähe aus wie eine Welt. Bitte einen Ordner außerhalb wählen.';
    else if (aus.some((x) => x !== z && x.nr < z.nr && x.speicher.wurzel === wurzel)) z.falsch = 'Beide Ziele zeigen auf denselben Ordner.';
  }
  return aus;
}
let ziele = zieleAus();
/** Für Prüfskripte */
export const zieleSetzen = (env) => void ((ziele = zieleAus(env)), uebersichten.clear());

/**
 * Prüft vor jedem Schreiben, dass wirklich das richtige Laufwerk da ist, und richtet ein neues Ziel ein. Wirft mit Erklärung.
 * `bestaetigt`: Ein Admin hat gesagt, dass der leere oder fremde Ordner benutzt werden soll.
 */
async function zielVorbereiten(z, bestaetigt = false) {
  if (!merk?.installation) await merken(() => {});
  if (z.falsch) throw new SicherungsFehler(z.falsch);
  const { speicher } = z;
  const bekannt = merk.ziele[speicher.ordner]?.id;
  if (z.standard) await fs.mkdir(speicher.ordner, { recursive: true, mode: 0o700 });
  const zu = await speicher.zustand();
  let id;
  if (zu.art === 'haengt') throw new SicherungsFehler('Das Laufwerk antwortet nicht. Ist das andere Gerät eingeschaltet und erreichbar?');
  if (zu.art === 'fehlt') throw new SicherungsFehler('Den Ordner gibt es nicht. Ist das Laufwerk eingehängt?');
  if (zu.art === 'fremd') throw new SicherungsFehler(zu.version ? 'Die Sicherungen dort stammen von einer neueren Version von Yggdrasil.' : `Der Ordner „${UNTERORDNER}“ enthält etwas anderes oder sein Kennzeichen ist beschädigt. Es wird nichts überschrieben.`);
  if (zu.art === 'neu') {
    if (bekannt && !z.standard && !bestaetigt) throw new SicherungsFehler('Hier fehlen die bisherigen Sicherungen: Das Laufwerk ist wohl nicht eingehängt. Es wurde nichts geschrieben.');
    if (z.nr === 2 && !bestaetigt && zu.laufwerk === (await fs.stat(DATA_DIR)).dev)
      throw new SicherungsFehler('Das zweite Ziel liegt auf demselben Laufwerk wie die Welten: Das andere Laufwerk ist wohl nicht eingehängt. Ist es so gewollt, einmal „Ziel einrichten“ wählen.');
    id = await speicher.einrichten(merk.installation);
  } else if (zu.installation !== merk.installation) {
    if (!bestaetigt && !z.standard) throw new SicherungsFehler('Die Sicherungen dort gehören zu einem anderen Datenordner. Sollen sie hier weitergeführt werden, einmal „Ziel einrichten“ wählen.');
    id = await speicher.uebernehmen(merk.installation);
  } else id = zu.id;
  if (id !== bekannt) await merken((m) => void (m.ziele[speicher.ordner] = { ...(zu.art === 'neu' ? {} : m.ziele[speicher.ordner]), id }));
}

const uebersichten = new Map(); // Ordner → { bis, wert: Promise }
/** Zustand, freier Platz und Stände eines Ziels, kurz zwischengespeichert (ein Netzlaufwerk ist langsam) */
function uebersicht(z) {
  const da = uebersichten.get(z.speicher.ordner);
  if (da && da.bis > Date.now()) return da.wert;
  const wert = (async () => {
    if (z.falsch) return { staende: [], problem: z.falsch };
    try {
      const zu = await z.speicher.zustand();
      if (zu.art !== 'ok') return { staende: [], art: zu.art, frei: zu.art === 'neu' ? await z.speicher.frei() : null };
      return { art: 'ok', eigen: zu.installation === merk?.installation, laufwerk: zu.laufwerk, frei: await z.speicher.frei(), staende: await z.speicher.staende() };
    } catch (err) {
      return { staende: [], problem: grundVon(err) };
    }
  })();
  uebersichten.set(z.speicher.ordner, { bis: Date.now() + 60_000, wert });
  return wert;
}

// ---------- Aufträge: immer nur einer ----------

let auftrag = null; // { id, art, welt?, name?, konto?, beginn, ende?, phase, erledigt, gesamt, fehler?, hinweis?, ergebnis? }
let steuerung = null; // AbortController des laufenden Auftrags
let laufend = Promise.resolve();
let schluss = false;
const beschaeftigt = () => !!auftrag && !auftrag.ende;

/** Startet einen Auftrag im Hintergrund (die Antwort wartet nicht: große Welten dauern länger, als Proxys erlauben) */
function starten(angaben, fn) {
  if (schluss) throw new HttpError(503, 'Yggdrasil wird gerade beendet.');
  if (beschaeftigt()) throw new HttpError(409, 'Es läuft schon eine Sicherung oder Wiederherstellung. Bitte warten, bis sie fertig ist.');
  const a = (auftrag = { id: neueKennung(6), beginn: Date.now(), phase: 'Vorbereiten', erledigt: 0, gesamt: 0, ...angaben });
  steuerung = new AbortController();
  const { signal } = steuerung;
  laufend = (async () => {
    try {
      Object.assign(a, await fn({ signal, melde: (m) => void Object.assign(a, m) }));
    } catch (err) {
      a.fehler = signal.aborted ? 'Abgebrochen, weil Yggdrasil beendet wird.' : err instanceof HttpError ? err.message : grundVon(err);
      if (!signal.aborted) protokollFehler(`${a.art} fehlgeschlagen`, err instanceof SicherungsFehler || err instanceof HttpError ? undefined : err);
    } finally {
      a.ende = Date.now();
      uebersichten.clear();
    }
  })();
  return a;
}

/** Beim Beenden: laufenden Auftrag abbrechen; halbe Stände erscheinen nie, der nächste Start holt den Termin nach */
export async function sicherungBeenden() {
  schluss = true;
  clearInterval(takt);
  steuerung?.abort();
  await laufend;
  await ablage; // Kopien der Löschliste (P29)
}
/** Für Prüfskripte und den Befehl */
export const auftragAbwarten = async () => (await laufend, auftrag);

// ---------- Sichern ----------

const weltInfo = async (id) => {
  const a = await weltAngaben(id);
  return { name: a.name, besitzer: a.besitzer, ...(a.stamm ? { stamm: a.stamm } : {}) };
};

/** Lücken ohne Dateinamen aus Welten: Was andere in ihren Welten haben, geht Admins nichts an */
function lueckenText(s) {
  if (!s.luecken?.length) return '';
  const je = new Map();
  for (const l of s.luecken) {
    const w = s.welten.find((x) => l.startsWith(`${x.id}/`) || l.startsWith(`${x.id} `));
    const k = w ? `Welt „${w.name}“` : l;
    je.set(k, (je.get(k) ?? 0) + 1);
  }
  return `${s.lueckenZahl} Datei(en) oder Ordner ließen sich nicht sichern: ${[...je].slice(0, 5).map(([k, n]) => (n > 1 ? `${k} (${n})` : k)).join(', ')}`;
}

/** Sichert in die Ziele → { ergebnisse, hinweis? }; wirft, wenn keins geklappt hat. Mit `welt` nur diese eine Welt. */
export async function sichern({ anlass, welt, auf = ziele, melde = () => {}, signal }) {
  if (!auf.length) throw new SicherungsFehler('Es ist kein Sicherungsziel eingerichtet.');
  const zeit = haken.jetzt();
  const id = standId(zeit);
  const fehler = [];
  const ergebnisse = [];
  for (const z of auf) {
    const { ordner } = z.speicher;
    const vorherVersuch = merk?.ziele[ordner]?.versuch;
    try {
      await zielVorbereiten(z);
      if (!welt) await merken((m) => void (m.ziele[ordner].versuch = haken.jetzt()));
      await loeschlisteAblegen(z).catch((err) => protokollFehler(`Löschliste (${z.name}) nicht abgelegt: ${grundVon(err)}`));
      const s = await z.speicher.mitSperre(async () => {
        const stand = await standSichern(z.speicher, { id, zeit, anlass, welt, weltInfo, signal, melde: (m) => melde({ ...m, ziel: z.name }) });
        let aufraeumFehler;
        try {
          melde({ phase: 'Aufräumen', ziel: z.name });
          await z.speicher.aufraeumen(merk.einstellungen, signal);
        } catch (err) {
          if (signal?.aborted) throw err;
          aufraeumFehler = grundVon(err);
          protokollFehler(`Sicherung (${z.name}): Alte Stände nicht aufgeräumt`, err);
        }
        return { ...stand, aufraeumFehler };
      });
      if (!welt)
        await merken((m) => {
          m.ziele[ordner] = { id: m.ziele[ordner].id, erfolg: zeit, versuch: haken.jetzt(), stand: s.id, neu: s.neu };
          if (s.aufraeumFehler) m.ziele[ordner].aufraeumFehler = s.aufraeumFehler;
          if (s.luecken) m.ziele[ordner].luecken = lueckenText(s);
        });
      ergebnisse.push({ ziel: z, stand: s });
      protokoll(`Sicherung (${anlass}, ${z.name}): ${s.id}, ${s.welten.length} Welt(en), ${s.dateien} Dateien, ${Math.ceil(s.neu / 1024)} kB neu${s.geheilt ? `, ${s.geheilt} beschädigte Inhalte repariert` : ''}${s.luecken ? `, ${s.lueckenZahl} Lücke(n)` : ''}`);
    } catch (err) {
      if (signal?.aborted) {
        if (!welt) await merken((m) => void (m.ziele[ordner] && (vorherVersuch ? (m.ziele[ordner].versuch = vorherVersuch) : delete m.ziele[ordner].versuch))).catch(() => {});
        throw err;
      }
      const grund = grundVon(err);
      fehler.push(`${z.name}: ${grund}`);
      protokollFehler(`Sicherung (${anlass}, ${z.name}) fehlgeschlagen: ${grund}`, err instanceof SicherungsFehler ? undefined : err);
      if (!welt) await merken((m) => void (m.ziele[ordner] = { ...m.ziele[ordner], versuch: haken.jetzt(), fehler: grund })).catch(() => {});
    }
  }
  uebersichten.clear();
  if (!ergebnisse.length) throw new SicherungsFehler(fehler.join(' '));
  return { ergebnisse, ...(fehler.length ? { hinweis: fehler.join(' ') } : {}) };
}

// ---------- Zeitplan ----------

/** Letzter Termin, der schon vorbei ist */
export function letzterTermin(uhrzeit, jetzt) {
  const [h, m] = uhrzeit.split(':').map(Number);
  const d = new Date(jetzt);
  const t = (tage) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + tage, h, m).getTime();
  return t(0) <= jetzt ? t(0) : t(-1);
}

/** Ist für ein Ziel ein Lauf fällig? Auch ein verpasster Termin; nach einem Fehlschlag stündlich erneut. */
export function faellig(e, zielstand = {}, jetzt = haken.jetzt()) {
  if (!e.an) return false;
  const seit = (t) => (t && t <= jetzt + STUNDE ? t : 0); // Zeiten aus der Zukunft: Die Uhr ging falsch, neu sichern
  const termin = letzterTermin(e.uhrzeit, jetzt);
  if (seit(zielstand.erfolg) >= termin) return false;
  return seit(zielstand.versuch) < termin || jetzt - zielstand.versuch >= STUNDE;
}

export async function zeitplanPruefen() {
  if (beschaeftigt() || schluss) return null;
  await merkLesen();
  const auf = ziele.filter((z) => faellig(merk.einstellungen, merk.ziele[z.speicher.ordner]));
  if (!auf.length || beschaeftigt()) return null;
  return starten({ art: 'Sicherung' }, (k) => sichern({ anlass: 'zeitplan', auf, ...k }).then(({ hinweis }) => ({ hinweis })));
}

let takt = null;
let gestartet = Date.now();
/** Beim Serverstart: Zeitplan einschalten. Der erste Blick kommt nach einer Minute, dann ist der Start vorbei. */
export async function sicherungEinrichten() {
  gestartet = Date.now();
  await merkLesen();
  takt = setInterval(() => void zeitplanPruefen().catch((err) => protokollFehler('Zeitplan der Sicherung', err)), Number(process.env.YGGDRASIL_SICHERUNG_TAKT_MS) || 60_000);
  takt.unref();
}

// ---------- Löschliste am Ziel (P29) ----------

/**
 * Gleicht die Merkliste mit der Kopie am Ziel ab. Fremde oder nicht eingehängte Ziele bleiben unberührt. `nurHolen` schreibt nicht:
 * Beim Start kommt so zurück, was nach dem zurückgeholten Stand gelöscht oder gesperrt wurde.
 */
async function loeschlisteAblegen(z, nurHolen = false) {
  if (z.falsch) return;
  if (!merk) await merkLesen();
  const zu = await z.speicher.zustand();
  if (zu.art !== 'ok' || zu.installation !== merk.installation) return;
  const dort = await z.speicher.loeschlisteLesen(merklisteGueltig);
  if (dort) await uebernehmen(dort);
  if (nurHolen) return;
  const alle = await merkliste();
  if (!dort && !['konten', 'welten', 'kontosperren', 'sperren'].some((a) => Object.keys(alle[a]).length)) return;
  const text = JSON.stringify(dort ? zusammenfuehren(alle, dort) : alle);
  if (text !== JSON.stringify(dort)) await z.speicher.loeschlisteSchreiben(text);
}
let ablage = Promise.resolve();
beiMerken(() => {
  if (!kontenAktiv()) return;
  ablage = ablage.then(async () => {
    for (const z of ziele) await loeschlisteAblegen(z).catch((err) => protokollFehler(`Löschliste (${z.name}) nicht abgelegt: ${grundVon(err)}. Die nächste Sicherung holt es nach`));
  });
});
/** Beim Start, vor loeschlisteAnwenden: Kopien der Ziele übernehmen. Ein Ziel, das nicht antwortet, hält den Start nicht auf. */
export async function loeschlisteHolen() {
  if (!kontenAktiv()) return;
  await merkliste(); // unlesbar: Der Server startet nicht, sonst wären alle Sperren weg
  for (const z of ziele) await loeschlisteAblegen(z, true).catch((err) => protokollFehler(`Löschliste (${z.name}) nicht gelesen: ${grundVon(err)}`));
}
/** Für Prüfskripte und den Befehl: alle Kopien sind abgelegt */
export const loeschlisteFertig = () => ablage;

/** Wie lange Gelöschtes nach den heutigen Einstellungen noch in Sicherungen liegt → { ziele, an, tage, wochen, monate, dauer, vorhanden } */
export async function aufbewahrung() {
  if (!merk) await merkLesen();
  const { an, tage, wochen, monate } = merk.einstellungen;
  return { ziele: ziele.length, an, tage, wochen, monate, dauer: Math.max(tage, wochen * 7, monate * 31), vorhanden: ziele.some((z) => !!merk.ziele[z.speicher.ordner]?.erfolg) };
}

// ---------- Warnungen ----------

const wann = (ms) => new Date(ms).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });

export async function warnungen(jetzt = haken.jetzt()) {
  if (!merk) await merkLesen();
  const aus = [];
  if (!ziele.length) return istAus((process.env.YGGDRASIL_SICHERUNG ?? '').trim()) && kontenAktiv() ? ['Die Sicherung ist über YGGDRASIL_SICHERUNG abgeschaltet.'] : aus;
  const e = merk.einstellungen;
  if (!e.an && kontenAktiv()) aus.push('Die tägliche Sicherung ist ausgeschaltet.');
  for (const z of ziele) {
    const m = merk.ziele[z.speicher.ordner] ?? {};
    const u = await uebersicht(z);
    if (m.fehler) aus.push(`${z.name}: Die Sicherung vom ${wann(m.versuch)} ist fehlgeschlagen. ${m.fehler}`);
    else if (z.falsch) aus.push(`${z.name}: ${z.falsch}`);
    else if (m.erfolg && u.art !== 'ok') aus.push(`${z.name}: Das Ziel ist gerade nicht erreichbar oder leer. Ist das Laufwerk eingehängt?`);
    if (e.an && m.erfolg && jetzt - m.erfolg > 2 * TAG) aus.push(`${z.name}: Die letzte gelungene Sicherung ist ${Math.floor((jetzt - m.erfolg) / TAG)} Tage alt.`);
    if (e.an && !m.erfolg && !m.fehler && !beschaeftigt() && Date.now() - gestartet > STUNDE) aus.push(`${z.name}: Es gibt noch keine Sicherung.`);
    if (typeof u.frei === 'number' && u.art === 'ok' && u.frei < Math.max(GB, 2 * (m.neu ?? 0))) aus.push(`${z.name}: Der Platz wird knapp, noch ${(u.frei / GB).toLocaleString('de-DE', { maximumFractionDigits: 1 })} GB frei.`);
    if (m.luecken) aus.push(`${z.name}: ${m.luecken}`);
    if (m.aufraeumFehler) aus.push(`${z.name}: Alte Stände werden nicht aufgeräumt. ${m.aufraeumFehler}`);
    const kaputt = u.staende.filter((s) => s.kaputt || s.schaden).length;
    if (kaputt) aus.push(`${z.name}: ${kaputt === 1 ? 'Ein Stand ist' : `${kaputt} Stände sind`} beschädigt.`);
  }
  return aus;
}

// ---------- Wiederherstellen ----------

/** Alle lesbaren Stände der Ziele, ein Lauf in beide Ziele nur einmal: [{ stand, quellen: [{ z, stand }] }] jüngste zuerst */
async function alleStaende() {
  const aus = new Map();
  for (const z of ziele)
    for (const s of (await uebersicht(z)).staende) {
      if (s.kaputt) continue;
      const da = aus.get(s.id);
      if (da) da.quellen.push({ z, stand: s });
      else aus.set(s.id, { stand: s, quellen: [{ z, stand: s }] });
    }
  return [...aus.values()].sort((a, b) => b.stand.zeit - a.stand.zeit);
}

/**
 * Was darf mit einer Welt aus einem Stand geschehen? → { neu, ersetzen, besitzer }
 * Sie geht immer an den, dem sie im Stand gehörte (vor den Benutzerkonten: an den heutigen Besitzer), nie an den Admin, der hilft.
 * Ersetzen geht nur, wenn sie heute derselben Person gehört: Sonst bekäme ein neuer Besitzer alte Inhalte zu sehen.
 */
function moeglich(w, heute) {
  if (!kontenAktiv()) return { neu: true, ersetzen: !!heute, besitzer: null };
  const jetzt = kontoMitId(heute?.besitzer) ? heute.besitzer : null;
  const besitzer = w.besitzer ? (kontoMitId(w.besitzer) ? w.besitzer : null) : jetzt;
  return { neu: !!besitzer, ersetzen: !!besitzer && besitzer === jetzt, besitzer };
}
const heutigeWelt = async (id) => ((await exists(worldDir(id))) ? weltAngaben(id) : null);

/** Welten in den Sicherungen; mit `kontoId` nur, was diesem Konto im jeweiligen Stand gehörte */
async function weltenInSicherungen(kontoId) {
  const aus = new Map();
  for (const { stand } of await alleStaende())
    for (const w of stand.welten) {
      if (kontoId && w.besitzer !== kontoId) continue;
      let e = aus.get(w.id);
      if (!e) {
        const heute = await heutigeWelt(w.id);
        const sichtbar = heute && (!kontoId || heute.besitzer === kontoId);
        aus.set(w.id, (e = { id: w.id, name: sichtbar ? heute.name : w.name, da: !!sichtbar, heute, staende: [] }));
      }
      const m = moeglich(w, e.heute);
      e.staende.push({ id: stand.id, zeit: stand.zeit, anlass: stand.anlass, name: w.name, groesse: w.groesse, dateien: w.dateien, neu: m.neu, ersetzen: m.ersetzen, ...(kontoId ? {} : { besitzer: kontoMitId(m.besitzer ?? w.besitzer)?.anzeige ?? null }) });
    }
  return [...aus.values()].map(({ heute: _h, ...w }) => w).sort((a, b) => a.name.localeCompare(b.name, 'de') || a.id.localeCompare(b.id));
}

/** Einladungslinks beim Zurückholen: Gesperrte oder erneuerte Links aus der Sicherung dürfen nicht wieder gelten. */
async function spielerAnpassen(ordner, welt, ersetzen) {
  const datei = path.join(ordner, '.spieler.json');
  const lesen = async (p) => {
    const j = await fs.readFile(p, 'utf8').then(JSON.parse).catch(() => []);
    return Array.isArray(j) ? j.filter((s) => s && s.id) : [];
  };
  const alt = await lesen(datei);
  const heute = ersetzen ? await lesen(path.join(worldDir(welt), '.spieler.json')) : [];
  if (!alt.length && !heute.length) return;
  const neu = alt.map((s) => {
    const h = heute.find((x) => x.id === s.id);
    const { linkBis: _l, gesperrt, ...rest } = s;
    if (!h) return { ...rest, schluessel: crypto.randomBytes(24).toString('base64url'), ...(gesperrt ? { gesperrt } : {}) };
    return { ...rest, schluessel: h.schluessel, ...(h.linkBis ? { linkBis: h.linkBis } : {}), ...(h.gesperrt ? { gesperrt: true } : {}) };
  });
  for (const h of heute) if (!alt.some((s) => s.id === h.id)) neu.push(h);
  await schreibeDatei(datei, JSON.stringify(neu, null, 2) + '\n', { modus: 0o600 });
}

/**
 * Prüft, ob `wer` das darf, und startet den Auftrag. { stand, welt, weise: 'neu'|'ersetzen', bestaetigung? }
 * `durch`: Admin für das Protokoll. `konto`: eigenes Konto (nur eigene Welten); ohne `konto` handelt der Betreiber. `an`: anderes Konto als neuer Besitzer (nur Befehl).
 */
export async function weltZurueckholen({ stand: standName, welt, weise, bestaetigung, konto, an, durch }) {
  const weg = () => new HttpError(404, 'Diesen Stand gibt es nicht (mehr).');
  if (!['neu', 'ersetzen'].includes(weise)) throw new HttpError(400, 'Unbekannte Art der Wiederherstellung');
  const treffer = (await alleStaende()).find((x) => x.stand.id === standName);
  const w = treffer?.stand.welten.find((x) => x.id === welt);
  if (!w || (konto && w.besitzer !== konto.id)) throw weg();
  worldDir(welt); // gültige Kennung?
  const heute = await heutigeWelt(welt);
  const m = moeglich(w, heute);
  const besitzer = an ?? m.besitzer;
  if (kontenAktiv() && (await sperreFuer({ id: welt, stamm: w.stamm ?? welt, besitzer: besitzer ?? w.besitzer }))) throw new HttpError(423, SPERRE_SICHERUNG);
  if (weise === 'neu' && kontenAktiv() && !besitzer) throw new HttpError(409, 'Das Konto, dem diese Welt gehört hat, gibt es nicht mehr. Nur auf dem Server lässt sie sich einem anderen Konto geben (docs/NAS.md).');
  if (weise === 'ersetzen') {
    if (!m.ersetzen) throw new HttpError(409, heute ? 'Diese Welt gehört heute jemand anderem. Der alte Stand lässt sich nur als eigene Welt zurückholen.' : 'Diese Welt gibt es nicht mehr. Bitte als neue Welt zurückholen.');
    if (typeof bestaetigung !== 'string' || bestaetigung.trim() !== heute.name) throw new HttpError(400, 'Zum Ersetzen bitte den Namen der Welt genau eingeben.');
  }
  if (weise === 'neu' && kontenAktiv()) await weltFrei(besitzer, { fremd: !konto }); // gleich absagen; verbindlich erst beim Einhängen
  const name = heute && (!konto || heute.besitzer === konto.id) ? heute.name : w.name;
  return starten({ art: 'Wiederherstellung', welt, name, weise, konto: konto?.id }, ({ melde, signal }) => zurueckholen({ treffer, w, weise, besitzer, wer: konto?.id ?? durch, melde, signal }));
}

async function zurueckholen({ treffer, w, weise, besitzer, wer, melde, signal }) {
  const ordner = path.join(DATA_DIR, `.wiederherstellung-${neueKennung(6)}`);
  try {
    // Erst vollständig prüfen, bei Schäden das andere Ziel nehmen
    const gruende = [];
    let geholt = false;
    for (const { z, stand: s } of treffer.quellen) {
      try {
        if (!(await z.speicher.zustand()).id) throw new SicherungsFehler('Das Ziel ist nicht erreichbar.');
        await z.speicher.mitSperre(async () => {
          const eintraege = weltEintraege(await z.speicher.liste(s), w.id);
          if (!eintraege.length || s.welten.find((x) => x.id === w.id)?.besitzer !== w.besitzer) throw new SicherungsFehler('Die Welt fehlt in diesem Stand.');
          const groesse = eintraege.reduce((s, e) => s + e.groesse, 0);
          const frei = await fs.statfs(DATA_DIR).then((s) => s.bavail * s.bsize, () => null);
          if (frei && frei - (kontenAktiv() ? reserveBytes() : 0) < groesse * 1.05) throw new SicherungsFehler('Im Datenordner ist nicht genug Platz für die Welt.');
          // Grenzen des Kontos (P27) schon vor dem Auslesen; verbindlich beim Einhängen bzw. Austauschen
          if (kontenAktiv()) await weltBuchen(weise === 'neu' ? '' : worldDir(w.id), weise === 'neu' ? besitzer : w.besitzer, eintraege.reduce((n, e) => n + belegung(e.groesse), 0), { nurPruefen: true });
          const kaputt = await schaeden(z.speicher, eintraege, { melde, signal });
          if (kaputt.length) throw new SicherungsFehler(`${kaputt.length} Datei(en) dieses Stands sind beschädigt. Bitte einen anderen Stand wählen.`);
          await fs.mkdir(ordner, { mode: 0o777 });
          await auslesen(z.speicher, eintraege, ordner, { ohne: w.id, melde, signal });
        });
        geholt = true;
        break;
      } catch (err) {
        if (signal.aborted || err instanceof HttpError) throw err;
        await fs.rm(ordner, { recursive: true, force: true });
        gruende.push(`${z.name}: ${grundVon(err)}`);
      }
    }
    if (!geholt) throw new SicherungsFehler(gruende.join(' '));

    if (weise === 'neu') {
      await spielerAnpassen(ordner, w.id, false);
      const neu = await weltEinhaengen(ordner, { name: `${w.name} (Sicherung ${tag(treffer.stand.zeit)})`, besitzer, von: w.id });
      protokoll(`Welt ${w.id} aus Stand ${treffer.stand.id} als ${neu.id} wiederhergestellt`);
      void vorgang('welt-aus-sicherung', { wer, wen: besitzer, welt: neu.id });
      return { ergebnis: neu };
    }

    melde({ phase: 'Jetzigen Stand sichern', erledigt: 0, gesamt: 0 });
    const oeffnen = await schliessen(w.id, 'Diese Welt wird gerade aus einer Sicherung wiederhergestellt. Bitte kurz warten und die Seite neu laden.');
    try {
      const { ergebnisse } = await sichern({ anlass: 'vor-ersetzen', welt: w.id, melde: ({ phase: _p, ...m }) => melde(m), signal });
      signal.throwIfAborted();
      await spielerAnpassen(ordner, w.id, true);
      melde({ phase: 'Austauschen' });
      wuerfeVergessen(w.id);
      await weltAustauschen(w.id, ordner, (a) => moeglich(w, a).ersetzen);
      wuerfeVergessen(w.id);
      protokoll(`Welt ${w.id} durch Stand ${treffer.stand.id} ersetzt, vorher gesichert als ${ergebnisse[0].stand.id}`);
      void vorgang('welt-ersetzt', { wer, wen: (await weltAngaben(w.id)).besitzer, welt: w.id });
    } finally {
      oeffnen();
    }
    await weltMelden(null, w.id).catch(() => {});
    await verbindungenPruefen();
    return { ergebnis: { id: w.id, name: (await weltAngaben(w.id)).name } };
  } finally {
    await fs.rm(ordner, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
  }
}
const tag = (ms) => {
  const d = new Date(ms);
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
};

/** Prüft alle Inhalte aller Stände eines Ziels und merkt sich Schäden je Stand → Zahl der beschädigten Stände */
export async function zielPruefen(z, { melde = () => {}, signal } = {}) {
  if (!(await z.speicher.zustand()).id) throw new SicherungsFehler(`${z.name}: Das Ziel ist nicht erreichbar.`);
  return z.speicher.mitSperre(async () => {
    const staende = (await z.speicher.staende()).filter((s) => !s.kaputt);
    const listen = new Map();
    const alle = new Map();
    for (const s of staende) {
      const l = await z.speicher.liste(s).catch(() => null);
      listen.set(s.id, l);
      for (const e of l ?? []) if (e.hash) alle.set(e.hash, { ...e, pfad: e.hash });
    }
    const kaputt = new Set(await schaeden(z.speicher, [...alle.values()], { melde, signal }));
    let anzahl = 0;
    for (const s of staende) {
      const l = listen.get(s.id);
      const n = l ? l.filter((e) => kaputt.has(e.hash)).length : -1;
      if (n) anzahl++;
      await z.speicher.pruefungMerken(s.id, n < 0 ? 'Die Dateiliste ist beschädigt.' : n ? `${n} Datei(en) fehlen oder sind beschädigt.` : '');
    }
    return anzahl;
  });
}

// ---------- Routen ----------

const auftragFuer = (kontoId) => {
  if (!auftrag) return null;
  if (!kontoId || auftrag.konto === kontoId) {
    const { konto: _k, ...a } = auftrag;
    return a;
  }
  return auftrag.ende ? null : { id: 'anderer', art: 'anderer', beginn: auftrag.beginn, phase: '', erledigt: 0, gesamt: 0 };
};

async function stand() {
  await merkLesen();
  const datenLaufwerk = await fs.stat(DATA_DIR).then((s) => s.dev, () => null);
  const zieleStand = [];
  const staende = [];
  for (const z of ziele) {
    const m = merk.ziele[z.speicher.ordner] ?? {};
    const u = await uebersicht(z);
    zieleStand.push({
      nr: z.nr,
      name: z.name,
      ordner: z.speicher.ordner,
      art: z.falsch ? 'falsch' : (u.art ?? 'fehler'),
      problem: z.falsch ?? u.problem ?? null,
      frei: u.frei ?? null,
      erfolg: m.erfolg ?? null,
      versuch: m.versuch ?? null,
      fehler: m.fehler ?? null,
      // „Ziel einrichten“ hilft nur, wenn der Ordner da und leer oder von einer anderen Installation ist
      einrichten: !z.falsch && (u.art === 'neu' || (u.art === 'ok' && !u.eigen)) && !!m.fehler,
      gleichesLaufwerk: u.art === 'ok' && u.laufwerk === datenLaufwerk,
    });
    for (const s of u.staende)
      staende.push({
        id: s.id,
        ziel: z.nr,
        zeit: s.zeit,
        ...(s.kaputt ? { kaputt: true } : { anlass: s.anlass, welten: s.welten.length, dateien: s.dateien, groesse: s.groesse, neu: s.neu, schaden: s.schaden ?? null, ...(s.umfang === 'welt' ? { welt: s.welten[0]?.name } : {}) }),
      });
  }
  return { konten: kontenAktiv(), einstellungen: merk.einstellungen, ziele: zieleStand, warnungen: await warnungen(), auftrag: auftragFuer(), staende: staende.sort((a, b) => b.zeit - a.zeit || a.ziel - b.ziel), welten: await weltenInSicherungen() };
}

/** GET /api/sicherung[?nur=warnungen|auftrag] */
export async function sicherungLesen({ res, url }) {
  const nur = url.searchParams.get('nur');
  if (nur === 'warnungen') return send(res, 200, { warnungen: await warnungen() });
  if (nur === 'auftrag') return send(res, 200, { auftrag: auftragFuer() });
  return send(res, 200, await stand());
}

/** POST /api/sicherung { aktion: jetzt | einstellen | einrichten | pruefen | wiederherstellen, … } */
export async function sicherungAktion({ req, res, wer }) {
  const e = await readBody(req, 16 * 1024);
  const durch = wer.konto?.name ?? 'Spielleitung';
  switch (e.aktion) {
    case 'jetzt':
      starten({ art: 'Sicherung' }, (k) => sichern({ anlass: 'hand', ...k }).then(({ hinweis }) => ({ hinweis })));
      return send(res, 202, { auftrag: auftragFuer() });
    case 'einstellen': {
      if (!merk) await merkLesen();
      const neu = { ...merk.einstellungen };
      for (const k of Object.keys(STANDARD)) if (e[k] !== undefined) neu[k] = e[k];
      if (!einstellungenGueltig(neu)) throw new HttpError(400, 'Ungültige Einstellung: Uhrzeit als HH:MM, Tage 1–60, Wochen 0–52, Monate 0–60.');
      await merken((m) => void (m.einstellungen = neu));
      protokoll(`Sicherung durch ${durch} eingestellt: ${JSON.stringify(neu)}`);
      void vorgang('sicherung-eingestellt', { wer: wer.konto?.id });
      return send(res, 200, await stand());
    }
    case 'einrichten': {
      const z = ziele.find((x) => x.nr === e.ziel);
      if (!z) throw new HttpError(404, 'Dieses Ziel gibt es nicht');
      if (beschaeftigt()) throw new HttpError(409, 'Es läuft gerade ein Auftrag. Bitte warten, bis er fertig ist.');
      try {
        await zielVorbereiten(z, true);
      } catch (err) {
        throw new HttpError(409, grundVon(err));
      }
      await merken((m) => {
        delete m.ziele[z.speicher.ordner].fehler;
        delete m.ziele[z.speicher.ordner].versuch; // nicht erst in einer Stunde neu versuchen
      });
      uebersichten.clear();
      protokoll(`Sicherungsziel ${z.nr} durch ${durch} eingerichtet`);
      void vorgang('sicherung-ziel', { wer: wer.konto?.id, text: String(z.nr) });
      return send(res, 200, await stand());
    }
    case 'pruefen':
      starten({ art: 'Prüfung' }, async (k) => {
        const texte = [];
        for (const z of ziele) {
          const n = await zielPruefen(z, k).catch((err) => (k.signal.aborted ? Promise.reject(err) : grundVon(err)));
          texte.push(typeof n === 'string' ? n : `${z.name}: ${n ? `${n} Stand/Stände beschädigt` : 'alle Stände in Ordnung'}.`);
        }
        return { hinweis: texte.join(' ') };
      });
      return send(res, 202, { auftrag: auftragFuer() });
    case 'wiederherstellen':
      await weltZurueckholen({ stand: e.stand, welt: e.welt, weise: e.weise, bestaetigung: e.bestaetigung, durch: wer.konto?.id });
      protokoll(`Wiederherstellung (${e.weise}) von Welt ${e.welt} durch ${durch} gestartet`);
      return send(res, 202, { auftrag: auftragFuer() });
    default:
      throw new HttpError(400, 'Unbekannte Aktion');
  }
}

/** GET /api/konto/sicherungen – Welten, die diesem Konto im jeweiligen Stand gehörten */
export async function eigeneSicherungen({ res, url, wer }) {
  const auftragEigen = auftragFuer(wer.konto.id);
  if (url.searchParams.get('nur') === 'auftrag') return send(res, 200, { auftrag: auftragEigen });
  return send(res, 200, { auftrag: auftragEigen, welten: await weltenInSicherungen(wer.konto.id) });
}

/** POST /api/konto/sicherungen { stand, welt, weise, bestaetigung? } */
export async function eigeneWiederherstellen({ req, res, wer }) {
  const e = await readBody(req, 16 * 1024);
  await weltZurueckholen({ stand: e.stand, welt: e.welt, weise: e.weise, bestaetigung: e.bestaetigung, konto: wer.konto });
  return send(res, 202, { auftrag: auftragFuer(wer.konto.id) });
}

// ---------- für den Befehl ----------

export const zielListe = () => ziele;
export const zielFreigeben = (z) => zielVorbereiten(z, true);
export const sicherungLaden = merkLesen;
export const kontoMitNamen = (name) => alleKonten().find((k) => k.name === String(name).toLowerCase());
