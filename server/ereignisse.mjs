// Live-Abgleich (P1): Server-Sent Events je Welt unter GET /api/welten/:w/ereignisse.
// Ereignisse sind Anstöße mit schlanken Nutzdaten ({ art, …, quelle }); Inhalte holt der Browser über die
// vorhandenen, für Spieler gefilterten APIs (Gegenstück: src/live.ts). Was Spieler nicht sehen dürfen,
// erreicht sie auch hier nicht: verdeckte Würfe gehen nur an die Spielleitung, Karten und Dokumente nur,
// wenn sie für Spieler sichtbar sind oder es bis eben waren (Regel `verborgen` aus src/sichtbarkeit.mjs).
// Wurfkarten und Messungen richten sich zusätzlich danach, was der einzelne Spieler auf der Gefechtskarte sieht (P24).
import { HttpError, exists, worldDir, loadWorld, tischLesen } from './store.mjs';
import { fuerSpielerVerborgen } from '../src/sichtbarkeit.mjs';
import { feldBekannt } from '../src/spielersicht.ts';
import { gefilterteWelt, weltVeraltet } from './kartensicht.mjs';

const PING_MS = 25000;

/**
 * Welt → { kunden, sichtbar, tisch }. `sichtbar` (Schlüssel „k:<id>“/„d:<id>“ der für Spieler sichtbaren Karten
 * und Dokumente) und `tisch` (für Spieler sichtbare gezeigte Karte) gibt es nur, solange Spieler verbunden sind.
 */
const welten = new Map();
/** Rückrufe bei jeder Änderung (z. B. Zwischenspeicher der Spieler-Welt leeren) */
const beobachter = [];

export const beiAenderung = (fn) => void beobachter.push(fn);
/** Rückrufe, wenn ein Tab seine Live-Verbindung verliert: (world, { tab, rolle, spielerId }) – Ton teilen (P14) */
const trennBeobachter = [];
export const beiTrennung = (fn) => void trennBeobachter.push(fn);

/** Kennung des Browser-Tabs (Kopf X-Tab, gesetzt in src/api.ts): eigene Ereignisse übergeht der Tab. */
const quelleVon = (req) => {
  const q = String(req?.headers?.['x-tab'] ?? '');
  return /^[\w-]{1,40}$/.test(q) ? q : undefined;
};

const mitSpielern = (w) => !!w && [...w.kunden].some((k) => k.rolle === 'spieler');

async function sichtbarLaden(world, w) {
  const welt = await loadWorld(world);
  w.sichtbar = new Set([
    ...welt.cards.filter((c) => !fuerSpielerVerborgen(c.meta)).map((c) => 'k:' + c.id),
    ...welt.dokumente.filter((d) => d.verborgen !== true).map((d) => 'd:' + d.id),
  ]);
  const t = await tischLesen(world);
  w.tisch = t.gezeigt && w.sichtbar.has('d:' + t.gezeigt) ? t.gezeigt : null;
}

/** So viel darf sich für einen Browser aufstauen, der nicht mehr liest; danach ist er getrennt und verbindet sich neu */
const RUECKSTAU_MAX = 2 * 1024 * 1024;

function schreiben(k, daten) {
  if (k.res.writableLength > RUECKSTAU_MAX) return void k.res.destroy();
  try {
    k.res.write(`data: ${JSON.stringify(daten)}\n\n`);
  } catch {
    /* Verbindung schon zu – „close“ räumt auf */
  }
}

/**
 * Verteilt ein Ereignis: `dm` an die Spielleitung, `spieler` an Spieler (undefined = Spieler erfahren nichts);
 * als Funktion (spielerId) → Daten bekommt jeder Spieler seine eigene Fassung.
 */
function senden(world, art, { dm, spieler }, quelle) {
  weltVeraltet(world);
  for (const fn of beobachter) fn(world);
  const w = welten.get(world);
  if (!w) return;
  for (const k of w.kunden) {
    const daten = k.rolle === 'dm' ? dm : typeof spieler === 'function' ? spieler(k.spielerId) : spieler;
    if (daten !== undefined) schreiben(k, { art, ...daten, ...(quelle ? { quelle } : {}) });
  }
}

/** Gezeigte Karte prüfen: Spieler hören nur davon, wenn sich für sie etwas ändert (nie von verborgenen Karten). */
async function tischPruefen(world, quelle, dmMelden) {
  const w = welten.get(world);
  const t = await tischLesen(world);
  if (dmMelden) senden(world, 'tisch', { dm: { gezeigt: t.gezeigt ?? null } }, quelle);
  if (!mitSpielern(w) || !w.sichtbar) return;
  const neu = t.gezeigt && w.sichtbar.has('d:' + t.gezeigt) ? t.gezeigt : null;
  if (neu === w.tisch) return;
  w.tisch = neu;
  for (const k of w.kunden) if (k.rolle === 'spieler') schreiben(k, { art: 'tisch' });
}

// ---------- Meldungen aus den Routen ----------

/**
 * Wurf eingetragen (wurf) oder Protokoll geleert (null). Verdeckte Würfe nur an die Spielleitung;
 * `fuerSpieler` (wurf, spielerId) macht daraus die Fassung für einen Spieler.
 */
export function wurfMelden(req, world, wurf, fuerSpieler) {
  if (!wurf) return senden(world, 'wurf', { dm: { geleert: true }, spieler: { geleert: true } }, quelleVon(req));
  senden(world, 'wurf', { dm: { wurf }, spieler: wurf.verdeckt ? undefined : (id) => ({ wurf: fuerSpieler(wurf, id) }) }, quelleVon(req));
}

/** Etwas auf einer Gefechtskarte hat sich geändert (Zug, Kampf, Tür …). Spieler hören nur von Karten, die sie sehen dürfen. */
export function figurMelden(req, world, dok) {
  const darf = welten.get(world)?.sichtbar?.has('d:' + dok);
  senden(world, 'figur', { dm: { dok }, spieler: darf ? { dok } : undefined }, quelleVon(req));
}

/** Gruppenmarker (P35) geändert. Spieler hören davon nur, wenn sie ihn sehen (`fuerSpieler`) und die Karte gerade gezeigt wird. */
export function markerMelden(req, world, dok, fuerSpieler) {
  const darf = fuerSpieler && welten.get(world)?.tisch === dok;
  senden(world, 'figur', { dm: { dok }, spieler: darf ? { dok } : undefined }, quelleVon(req));
}

/** Spielerliste geändert (P35): nur für die Spielleitung, auch im eigenen Tab */
export const spielerMelden = (world) => senden(world, 'spieler', { dm: {} });

/** Musik (P9): Wiedergabe oder Listen geändert – alle holen den Stand neu (Spieler gefiltert über …/musik). */
export function musikMelden(req, world) {
  senden(world, 'musik', { dm: {}, spieler: {} }, quelleVon(req));
}

/**
 * Lineal (P4): laufende Messung live an alle anderen Tabs – { dok, punkte: [[q, r], …] | null (= beendet), figur? }.
 * Nicht gespeichert und ohne Beobachter (kommt viele Male je Sekunde). Spieler bekommen nur Messungen auf der
 * gezeigten Karte und dürfen nur dort messen; `wer` = Anzeigename aus der Anmeldung. Führt eine Messung über Felder,
 * die ein Spieler nicht kennt, oder gehört sie zu einer Figur, die er nicht sieht, endet sie für ihn (P24).
 */
export function messungMelden(req, world, eingabe, { wer, spieler }) {
  const dok = typeof eingabe?.dok === 'string' && eingabe.dok.length <= 300 ? eingabe.dok : '';
  if (!dok) throw new HttpError(400, 'Karte fehlt');
  const ganz = (v) => Number.isInteger(v) && Math.abs(v) <= 5000;
  const roh = eingabe.punkte;
  if (roh !== null && !(Array.isArray(roh) && roh.length >= 1 && roh.length <= 64 && roh.every((x) => Array.isArray(x) && x.length === 2 && ganz(x[0]) && ganz(x[1]))))
    throw new HttpError(400, 'Ungültige Messung');
  const w = welten.get(world);
  if (spieler && (!w || !mitSpielern(w) || dok !== w.tisch)) throw new HttpError(403, 'Diese Karte liegt nicht auf dem Spieltisch');
  if (!w) return;
  const figur = typeof eingabe.figur === 'string' && /^[\w-]{1,40}$/.test(eingabe.figur) ? eingabe.figur : undefined;
  const quelle = quelleVon(req);
  const daten = { art: 'messung', dok, wer, punkte: roh, ...(figur ? { figur } : {}), ...(quelle ? { quelle } : {}) };
  for (const k of w.kunden) {
    if (k.rolle === 'dm') schreiben(k, daten);
    else if (dok === w.tisch) void messungAnSpieler(world, k, daten);
  }
}

async function messungAnSpieler(world, k, daten) {
  k.messungen ??= new Set();
  let zeigen = false;
  try {
    const karte = daten.punkte && (await gefilterteWelt(world, k.spielerId)).welt.dokumente.find((d) => d.id === daten.dok)?.daten;
    zeigen =
      !!karte?.spielersicht &&
      (!daten.figur || karte.figuren.some((f) => f.id === daten.figur)) &&
      daten.punkte.every(([q, r]) => feldBekannt(karte, `${q},${r}`));
  } catch {
    /* im Zweifel nichts zeigen */
  }
  if (zeigen) k.messungen.add(daten.wer);
  else if (!k.messungen.delete(daten.wer)) return; // davon weiß dieser Spieler nichts
  const { figur: _f, ...ohneFigur } = daten;
  schreiben(k, zeigen ? daten : { ...ohneFigur, punkte: null });
}

// ---------- Zeigen und Herholen (P5, server/zeigen.mjs) ----------

/** Darf ein Spieler dieses Dokument sehen? (wie `sichtbar` oben; ohne verbundene Spieler frisch geladen) */
export async function spielerSiehtDok(world, dok) {
  const w = welten.get(world);
  if (w?.sichtbar) return w.sichtbar.has('d:' + dok);
  const welt = await loadWorld(world);
  return welt.dokumente.some((d) => d.id === dok && d.verborgen !== true);
}

/**
 * Ping oder Herholen live verteilen (nicht gespeichert, ohne Beobachter): an die Spielleitung (außer `nurSpieler`)
 * und an Spieler nur, wenn sie das Dokument sehen dürfen. Gibt die Zahl der erreichten Tabs zurück.
 */
export function zeigenSenden(req, world, daten, { nurSpieler = false } = {}) {
  const w = welten.get(world);
  if (!w) return 0;
  const quelle = quelleVon(req);
  const nachricht = { ...daten, ...(quelle ? { quelle } : {}) };
  const spielerDarf = !!w.sichtbar && w.sichtbar.has('d:' + daten.dok);
  let n = 0;
  for (const k of w.kunden) {
    if (quelle && k.tab === quelle) continue;
    if (k.rolle === 'dm' ? nurSpieler : !spielerDarf) continue;
    schreiben(k, nachricht);
    n++;
  }
  return n;
}

// ---------- Gezielt (Ton teilen, P14) ----------

/** Gleiche Person hinter zwei Verbindungen oder Anmeldungen? Die Kennung eines Tabs kennt jeder in der Welt, sie beweist nichts (P28). */
const personVon = (x) => `${x.rolle}:${x.spielerId ?? x.spieler?.id ?? ''}:${x.kontoId ?? x.konto?.id ?? ''}`;
export const gleichePerson = (a, b) => personVon(a) === personVon(b);

/** Live-Verbindung eines Tabs (Kennung aus ?tab= beim Verbinden), für die `passt` gilt, oder undefined */
export function tabKunde(world, tab, passt = () => true) {
  const w = welten.get(world);
  if (!w || !tab) return undefined;
  for (const k of w.kunden) if (k.tab === tab && passt(k)) return k;
  return undefined;
}

/** Nachricht nur an einen Tab dieser Person (Signalisierung), ohne Beobachter */
export function anTab(world, tab, daten, passt) {
  const w = welten.get(world);
  if (w && tab) for (const k of w.kunden) if (k.tab === tab && passt(k)) schreiben(k, daten);
}

/** Gleiche schlanke Nachricht an alle Tabs der Welt, ohne Beobachter (ändert keine Inhalte) */
export function anAlle(world, daten) {
  const w = welten.get(world);
  if (w) for (const k of w.kunden) schreiben(k, daten);
}

/** Die Spielleitung hat eine andere Karte auf den Spieltisch gelegt. */
export async function tischMelden(req, world) {
  await tischPruefen(world, quelleVon(req), true);
}

/**
 * Karte oder Dokument gespeichert/gelöscht. `alt` = ID vorher (fehlt beim Anlegen), `neu` = ID nachher
 * (fehlt beim Löschen), `verborgen` = Zustand nachher, `typ` = Werkzeug-Art bei Dokumenten.
 */
export async function aenderungMelden(req, world, { art, alt, neu, verborgen, typ }) {
  const w = welten.get(world);
  const quelle = quelleVon(req);
  const dm = { ...(neu ? { id: neu } : {}), ...(alt && alt !== neu ? { alt } : {}), ...(typ ? { typ } : {}) };
  let spieler;
  if (mitSpielern(w) && w.sichtbar) {
    const p = art === 'karte' ? 'k:' : 'd:';
    const vorher = !!alt && w.sichtbar.has(p + alt);
    const nachher = !!neu && !verborgen;
    if (alt) w.sichtbar.delete(p + alt);
    if (nachher) w.sichtbar.add(p + neu);
    // Nie den neuen Namen einer Karte nennen, die gerade verborgen wurde
    if (nachher) spieler = { id: neu, ...(vorher && alt !== neu ? { alt } : {}), ...(typ ? { typ } : {}) };
    else if (vorher) spieler = { alt, ...(typ ? { typ } : {}) };
  }
  senden(world, art, { dm, spieler }, quelle);
  if (art === 'dokument') await tischPruefen(world, quelle, alt !== neu); // Umbenennen zieht die gezeigte ID mit
}

/** Vieles auf einmal (Ordner, Papierkorb, Typen): alle laden neu, Spieler ohne Inhalt. */
export async function weltMelden(req, world) {
  const w = welten.get(world);
  if (mitSpielern(w)) await sichtbarLaden(world, w).catch(() => {});
  senden(world, 'welt', { dm: {}, spieler: {} }, quelleVon(req));
  if (w) await tischPruefen(world, quelleVon(req), true);
}

// ---------- Kanal ----------

/**
 * GET /api/welten/:w/ereignisse – `wer` aus der Anmeldung (Cookie bzw. Einladungslink), ohne gültigen Zugang
 * kommt die Anfrage gar nicht hier an (routen.mjs). `pruefen` prüft Anmeldung und Recht an der Welt neu: Wer beides nicht mehr
 * hat, fliegt beim nächsten Keep-Alive raus oder sofort über `verbindungenPruefen`.
 */
export async function ereignisseRoute(req, res, world, wer, pruefen) {
  if (!(await exists(worldDir(world)))) throw new HttpError(404, 'Welt nicht gefunden');
  let w = welten.get(world);
  if (!w) welten.set(world, (w = { kunden: new Set(), sichtbar: null, tisch: null }));
  // Kennung des Tabs (src/live.ts hängt ?tab= an), damit gezielte Nachrichten (P14) genau diesen Tab erreichen
  const tab = new URL(req.url, 'http://x').searchParams.get('tab') ?? '';
  const kunde = { res, rolle: wer.rolle, spielerId: wer.spieler?.id, kontoId: wer.konto?.id, pruefen, tab: /^[\w-]{1,40}$/.test(tab) ? tab : '' };
  if (kunde.tab && tabKunde(world, kunde.tab, (k) => !gleichePerson(k, kunde))) kunde.tab = ''; // gehört schon jemand anderem
  if (kunde.rolle === 'spieler' && !mitSpielern(w)) await sichtbarLaden(world, w);
  req.socket.setTimeout(0);
  req.socket.setNoDelay(true);
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 2000\n\n');
  w.kunden.add(kunde);
  schreiben(kunde, { art: 'hallo', rolle: wer.rolle });
  void kundePruefen(w, kunde); // Sperre oder Passwortwechsel genau während des Verbindens
  res.on('close', () => {
    w.kunden.delete(kunde);
    if (!mitSpielern(w)) w.sichtbar = w.tisch = null;
    if (!w.kunden.size && welten.get(world) === w) welten.delete(world);
    for (const fn of trennBeobachter) fn(world, kunde);
  });
}

/** Server fährt herunter (P25): alle Live-Verbindungen schließen; der Browser verbindet sich nach `retry` neu. */
export function alleTrennen() {
  for (const w of welten.values()) for (const k of w.kunden) k.res.end();
}

/** Hat diese Verbindung noch das Recht an der Welt? Sonst schließen → false */
async function kundePruefen(w, k) {
  const s = await k.pruefen().catch(() => null);
  if (s && s.rolle === k.rolle && s.spieler?.id === k.spielerId && s.konto?.id === k.kontoId) return true;
  w.kunden.delete(k);
  k.res.end();
  return false;
}

/** Nach Passwortwechsel, Sperre, Rechteänderung (P23): alle Live-Verbindungen sofort neu prüfen */
export async function verbindungenPruefen() {
  await Promise.all([...welten.values()].flatMap((w) => [...w.kunden].map((k) => kundePruefen(w, k))));
}

// Keep-Alive-Kommentar und Zugang erneut prüfen
setInterval(async () => {
  for (const w of welten.values())
    for (const k of w.kunden) {
      if (!(await kundePruefen(w, k))) continue;
      try {
        k.res.write(': ping\n\n');
      } catch {
        /* zu */
      }
    }
}, PING_MS).unref();
