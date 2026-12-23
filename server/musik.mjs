// Musik und Geräusche (P9): eigene Tondateien der Spielleitung im versteckten Ordner .audio der Welt,
// Wiedergabelisten und der gemeinsame Wiedergabe-Stand in .musik.json. Nur die Spielleitung lädt hoch und steuert;
// Spieler lesen den Stand (ohne die Listen) und dürfen nur den gerade laufenden Titel abrufen.
// Gegenstück im Browser: src/musik.ts, components/Musik.tsx. Jede Änderung geht als Ereignis „musik“ (P1) an alle.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { ersetzen, schreibeDatei, zwischenDatei } from './dateien.mjs';
import { HttpError, worldDir, exists, cleanRel, slugify } from './store.mjs';
import { musikMelden } from './ereignisse.mjs';

const ORDNER = '.audio';
const DATEI = '.musik.json';

/** Erlaubte Endungen → MIME-Typ */
export const AUDIO_MIME = { mp3: 'audio/mpeg', ogg: 'audio/ogg', oga: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4' };
/** Größte erlaubte Tondatei */
export const AUDIO_MAX = 100 * 1024 * 1024;
const WIEDERHOLEN = ['aus', 'liste', 'titel'];

/** Passen die ersten Bytes zur Endung? (Endung allein ließe jede Datei durch) */
function kopfPasst(ext, b) {
  const text = (von, bis) => b.subarray(von, bis).toString('latin1');
  if (ext === 'mp3') return text(0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0);
  if (ext === 'ogg' || ext === 'oga') return text(0, 4) === 'OggS';
  if (ext === 'wav') return text(0, 4) === 'RIFF' && text(8, 12) === 'WAVE';
  if (ext === 'm4a') return text(4, 8) === 'ftyp';
  return false;
}

const audioDir = (world) => path.join(worldDir(world), ORDNER);

function dateiName(datei) {
  const name = cleanRel(datei);
  if (name.includes('/')) throw new HttpError(400, 'Ungültiger Dateiname');
  const ext = path.extname(name).slice(1).toLowerCase();
  if (!AUDIO_MIME[ext]) throw new HttpError(400, 'Keine Tondatei');
  return { name, ext };
}

/** Lesbarer Name aus dem Dateinamen „1702…-sturm-im-wald.mp3“ → „sturm im wald“ */
const anzeigeName = (datei) => datei.replace(/^\d+-/, '').replace(/\.[^.]+$/, '').replace(/-/g, ' ');

// ---------- Dateien ----------

/** Speichert eine Tondatei aus dem Rohdaten-Strom (Endung + Dateikopf geprüft, höchstens AUDIO_MAX). */
async function audioSpeichern(world, roh, strom) {
  if (!(await exists(worldDir(world)))) throw new HttpError(404, 'Welt nicht gefunden');
  const ext = path.extname(String(roh || '')).slice(1).toLowerCase();
  if (!AUDIO_MIME[ext]) throw new HttpError(400, 'Nur MP3, OGG, WAV oder M4A');
  const datei = `${Date.now()}-${slugify(String(roh).replace(/\.[^.]+$/, '') || 'ton')}.${ext}`;
  await fs.mkdir(audioDir(world), { recursive: true });
  const ziel = path.join(audioDir(world), datei);
  const tmp = zwischenDatei(ziel); // erst vollständig empfangen, dann sichtbar machen (P25)
  const fh = await fs.open(tmp, 'wx');
  let groesse = 0;
  let kopf = Buffer.alloc(0);
  try {
    for await (const c of strom) {
      groesse += c.length;
      if (groesse > AUDIO_MAX) throw new HttpError(413, `Datei zu groß (höchstens ${AUDIO_MAX / 1024 / 1024} MB)`);
      if (kopf.length < 12) kopf = Buffer.concat([kopf, c]).subarray(0, 12);
      await fh.write(c);
    }
    if (!groesse) throw new HttpError(400, 'Leere Datei');
    if (!kopfPasst(ext, kopf)) throw new HttpError(400, `Die Datei ist keine gültige ${ext.toUpperCase()}-Datei`);
  } catch (err) {
    await fh.close();
    await fs.rm(tmp, { force: true });
    throw err;
  }
  await fh.close();
  await ersetzen(tmp, ziel);
  const name = String(roh).replace(/\.[^.]+$/, '').trim().slice(0, 120) || anzeigeName(datei);
  await nacheinander(world, async () => {
    const m = await lesen(world);
    m.namen[datei] = name;
    await schreiben(world, m);
  });
  return { datei, name, groesse };
}

async function audioListe(world) {
  const { namen } = await lesen(world);
  let eintraege = [];
  try {
    eintraege = await fs.readdir(audioDir(world), { withFileTypes: true });
  } catch {
    return [];
  }
  const liste = [];
  for (const e of eintraege) {
    if (!e.isFile() || !AUDIO_MIME[path.extname(e.name).slice(1).toLowerCase()]) continue;
    const st = await fs.stat(path.join(audioDir(world), e.name));
    liste.push({ datei: e.name, name: namen[e.name] ?? anzeigeName(e.name), groesse: st.size });
  }
  return liste.sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

/** Pfad, MIME und Größe zum Ausliefern mit Range (sendeMedium in index.mjs) */
async function audioInfo(world, datei) {
  const { name, ext } = dateiName(datei);
  const pfad = path.join(audioDir(world), name);
  try {
    const st = await fs.stat(pfad);
    if (!st.isFile()) throw new Error();
    return { pfad, mime: AUDIO_MIME[ext], groesse: st.size };
  } catch {
    throw new HttpError(404, 'Datei nicht gefunden');
  }
}

// ---------- Listen und Wiedergabe ----------

/**
 * Wiedergabe: `liste`/`index`/`datei` = laufender Titel (datei sichert ab, wenn sich die Liste ändert),
 * `pos` = Sekunden zum Zeitpunkt `stand` (ms, Uhr des Servers); läuft er, ist die Stelle jetzt pos + (jetzt − stand)/1000.
 */
const LEER = { liste: null, index: 0, datei: null, laeuft: false, pos: 0, stand: 0, wiederholen: 'liste', zufall: false, ueberblenden: 0, lautstaerke: 1 };

function bereinigen(j) {
  const listen = (Array.isArray(j?.listen) ? j.listen : [])
    .filter((l) => l && typeof l.id === 'string')
    .map((l) => ({
      id: l.id.slice(0, 40),
      name: String(l.name ?? 'Liste').slice(0, 80) || 'Liste',
      titel: (Array.isArray(l.titel) ? l.titel : [])
        .filter((t) => t && typeof t.datei === 'string' && AUDIO_MIME[path.extname(t.datei).slice(1).toLowerCase()] && !t.datei.includes('/'))
        .map((t) => ({ datei: t.datei, name: String(t.name ?? anzeigeName(t.datei)).slice(0, 120) })),
    }));
  const w = { ...LEER, ...(j?.wiedergabe && typeof j.wiedergabe === 'object' ? j.wiedergabe : {}) };
  const wiedergabe = {
    liste: typeof w.liste === 'string' ? w.liste : null,
    index: Math.max(0, Math.floor(Number(w.index) || 0)),
    datei: typeof w.datei === 'string' ? w.datei : null,
    laeuft: w.laeuft === true,
    pos: Math.max(0, Number(w.pos) || 0),
    stand: Number(w.stand) || 0,
    wiederholen: WIEDERHOLEN.includes(w.wiederholen) ? w.wiederholen : 'liste',
    zufall: w.zufall === true,
    ueberblenden: Math.min(12, Math.max(0, Number(w.ueberblenden) || 0)),
    lautstaerke: Math.min(1, Math.max(0, Number.isFinite(Number(w.lautstaerke)) ? Number(w.lautstaerke) : 1)),
  };
  // Anzeigenamen der hochgeladenen Dateien (Originalname ohne Endung)
  const namen = {};
  if (j?.namen && typeof j.namen === 'object') for (const [k, v] of Object.entries(j.namen)) if (typeof v === 'string') namen[k] = v.slice(0, 120);
  return { listen, wiedergabe, namen };
}

async function lesen(world) {
  try {
    return bereinigen(JSON.parse(await fs.readFile(path.join(worldDir(world), DATEI), 'utf8')));
  } catch {
    return bereinigen({});
  }
}

const schreiben = (world, m) => schreibeDatei(path.join(worldDir(world), DATEI), JSON.stringify(m, null, 2) + '\n');

/** Änderungen je Welt nacheinander (zwei Tabs der Spielleitung melden z. B. gleichzeitig das Titelende) */
const ketten = new Map();
function nacheinander(world, fn) {
  const vorher = ketten.get(world) ?? Promise.resolve();
  const jetzt = vorher.then(fn, fn);
  ketten.set(world, jetzt.catch(() => {}));
  return jetzt;
}

const stelle = (w, jetzt = Date.now()) => w.pos + (w.laeuft ? Math.max(0, jetzt - w.stand) / 1000 : 0);
const titelVon = (m, w = m.wiedergabe) => m.listen.find((l) => l.id === w.liste)?.titel ?? [];

/** Laufenden Titel nach dem Ändern der Listen wiederfinden; fehlt er, hält die Wiedergabe an. */
function nachziehen(m) {
  const w = m.wiedergabe;
  const titel = titelVon(m);
  if (!w.datei) return;
  if (titel[w.index]?.datei === w.datei) return;
  const neu = titel.findIndex((t) => t.datei === w.datei);
  if (neu >= 0) w.index = neu;
  else Object.assign(w, { datei: null, index: 0, laeuft: false, pos: 0, stand: Date.now() });
}

function starten(m, liste, index, pos = 0) {
  const w = m.wiedergabe;
  const titel = m.listen.find((l) => l.id === liste)?.titel ?? [];
  if (!titel[index]) throw new HttpError(400, 'Titel nicht gefunden');
  Object.assign(w, { liste, index, datei: titel[index].datei, laeuft: true, pos: Math.max(0, Number(pos) || 0), stand: Date.now() });
}

/** Nächster Titel (`richtung` 1/−1). `vonHand`: Klick der Spielleitung – dann immer im Kreis. */
function naechster(m, richtung, vonHand) {
  const w = m.wiedergabe;
  const titel = titelVon(m);
  if (!titel.length) return Object.assign(w, { datei: null, laeuft: false, pos: 0, stand: Date.now() });
  let i;
  if (w.zufall && titel.length > 1 && richtung > 0) {
    do i = crypto.randomInt(titel.length);
    while (i === w.index);
  } else {
    i = w.index + richtung;
    if (i >= titel.length) {
      if (!vonHand && w.wiederholen === 'aus') {
        // Liste zu Ende: am Anfang anhalten
        return Object.assign(w, { index: 0, datei: titel[0].datei, laeuft: false, pos: 0, stand: Date.now() });
      }
      i = 0;
    }
    if (i < 0) i = titel.length - 1;
  }
  starten(m, w.liste, i);
}

/** Eine Aktion der Spielleitung auf die Wiedergabe anwenden. */
function aktionAnwenden(m, a) {
  const w = m.wiedergabe;
  const jetzt = Date.now();
  switch (a?.aktion) {
    case 'spielen':
      return starten(m, String(a.liste ?? ''), Math.floor(Number(a.index) || 0), a.pos);
    case 'pause':
      if (w.laeuft) Object.assign(w, { laeuft: false, pos: stelle(w, jetzt), stand: jetzt });
      return;
    case 'fortsetzen':
      if (!w.datei) throw new HttpError(400, 'Kein Titel gewählt');
      if (!w.laeuft) Object.assign(w, { laeuft: true, stand: jetzt });
      return;
    case 'stopp':
      return Object.assign(w, { laeuft: false, pos: 0, stand: jetzt });
    case 'springen':
      if (!w.datei) throw new HttpError(400, 'Kein Titel gewählt');
      return Object.assign(w, { pos: Math.max(0, Number(a.pos) || 0), stand: jetzt });
    case 'weiter':
      return naechster(m, 1, true);
    case 'zurueck':
      // Nach den ersten Sekunden zurück an den Anfang, sonst der Titel davor
      if (w.datei && stelle(w, jetzt) > 3) return Object.assign(w, { pos: 0, stand: jetzt });
      return naechster(m, -1, true);
    case 'ende':
      // Titel zu Ende (meldet der Browser der Spielleitung, beim Überblenden etwas früher). Nur einmal je Titel:
      // passt `stand`/`datei` nicht mehr, hat ein anderer Tab schon weitergeschaltet.
      if (!w.laeuft || w.stand !== Number(a.stand) || w.datei !== a.datei) return false;
      if (w.wiederholen === 'titel') return false;
      return naechster(m, 1, false);
    case 'einstellung':
      if (WIEDERHOLEN.includes(a.wiederholen)) w.wiederholen = a.wiederholen;
      if (typeof a.zufall === 'boolean') w.zufall = a.zufall;
      if (a.ueberblenden !== undefined) w.ueberblenden = Math.min(12, Math.max(0, Number(a.ueberblenden) || 0));
      if (a.lautstaerke !== undefined) w.lautstaerke = Math.min(1, Math.max(0, Number(a.lautstaerke) || 0));
      return;
    default:
      throw new HttpError(400, 'Unbekannte Aktion');
  }
}

/** Was Spieler sehen: nur der Stand und der laufende Titel, nicht die Listen. */
function fuerSpieler(m) {
  const w = m.wiedergabe;
  const titel = w.datei ? (titelVon(m)[w.index] ?? null) : null;
  return { wiedergabe: w, titel, jetzt: Date.now() };
}

const fuerDm = ({ listen, wiedergabe }) => ({ listen, wiedergabe, titel: wiedergabe.datei ? (titelVon({ listen, wiedergabe })[wiedergabe.index] ?? null) : null, jetzt: Date.now() });

// ---------- Routen ----------

/**
 * Spielleitung: GET/PUT/POST …/musik (Stand, Listen speichern, Aktion), GET/POST/DELETE …/audio[/<datei>]
 * (Dateien auflisten, hochladen als Rohdaten mit ?name=, ausliefern mit Range, löschen mit ?datei=).
 */
export async function musikRoute(req, res, world, { sub, datei, url }, { send, sendeMedium, readBody }) {
  if (!(await exists(worldDir(world)))) throw new HttpError(404, 'Welt nicht gefunden');
  if (sub === 'audio') {
    if ((req.method === 'GET' || req.method === 'HEAD') && datei) return sendeMedium(req, res, await audioInfo(world, datei));
    if (req.method === 'GET') return send(res, 200, await audioListe(world));
    if (req.method === 'POST') {
      const laenge = Number(req.headers['content-length'] || 0);
      if (laenge > AUDIO_MAX) throw new HttpError(413, `Datei zu groß (höchstens ${AUDIO_MAX / 1024 / 1024} MB)`);
      return send(res, 201, await audioSpeichern(world, url.searchParams.get('name'), req));
    }
    if (req.method === 'DELETE') {
      const { name } = dateiName(url.searchParams.get('datei'));
      const m = await nacheinander(world, async () => {
        await fs.rm(path.join(audioDir(world), name), { force: true });
        const m = await lesen(world);
        for (const l of m.listen) l.titel = l.titel.filter((t) => t.datei !== name);
        delete m.namen[name];
        nachziehen(m);
        await schreiben(world, m);
        return m;
      });
      musikMelden(req, world);
      return send(res, 200, fuerDm(m));
    }
  }
  if (sub === 'musik') {
    if (req.method === 'GET') return send(res, 200, fuerDm(await lesen(world)));
    if (req.method === 'PUT') {
      // Listen speichern (Reihenfolge, Namen, Titel); die Wiedergabe ändert sich dabei nur über nachziehen
      const { listen } = await readBody(req);
      const m = await nacheinander(world, async () => {
        const alt = await lesen(world);
        const m = bereinigen({ listen, wiedergabe: alt.wiedergabe, namen: alt.namen });
        nachziehen(m);
        await schreiben(world, m);
        return m;
      });
      musikMelden(req, world);
      return send(res, 200, fuerDm(m));
    }
    if (req.method === 'POST') {
      const aktion = await readBody(req);
      const { m, geaendert } = await nacheinander(world, async () => {
        const m = await lesen(world);
        const geaendert = aktionAnwenden(m, aktion) !== false;
        if (geaendert) await schreiben(world, m);
        return { m, geaendert };
      });
      if (geaendert) musikMelden(req, world);
      return send(res, 200, fuerDm(m));
    }
  }
  throw new HttpError(405, 'Methode nicht erlaubt');
}

/** Spieler: Stand lesen und den gerade laufenden Titel abrufen – sonst nichts. */
export async function spielerMusik(req, res, world, { sub, datei }, { send, sendeMedium }) {
  if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(403, 'Nur die Spielleitung steuert die Musik');
  const m = await lesen(world);
  if (sub === 'musik' && !datei) return send(res, 200, fuerSpieler(m));
  if (sub === 'audio' && datei) {
    // Auch der Titel, von dem gerade übergeblendet wird, darf noch ein paar Sekunden nachladen: deshalb nur
    // Titel der laufenden Liste, nicht nur der eine laufende.
    const { name } = dateiName(datei);
    if (!titelVon(m).some((t) => t.datei === name)) throw new HttpError(404, 'Datei nicht gefunden');
    return sendeMedium(req, res, await audioInfo(world, name));
  }
  throw new HttpError(403, 'Nur die Spielleitung steuert die Musik');
}
