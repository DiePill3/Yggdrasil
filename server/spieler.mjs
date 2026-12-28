// Spieler einer Welt (Datei .spieler.json) und was Spieler vom Server zu sehen bekommen.
// Die Sichtbarkeitsregeln stehen in src/sichtbarkeit.mjs – dieselbe Datei nutzt das Wiki im Browser.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { schreibeDatei } from './dateien.mjs';
import { HttpError, worldDir, exists, loadWorld, listTypes, mediumInfo, tischLesen, saveDokument, weltDa } from './store.mjs';
import { wuerfeRoute, wurfEintragen } from './wuerfe.mjs';
import { zufallRoute } from './zufall.mjs';
import { wurfkartenRoute } from './wurfkarten.mjs';
import { spielerFlaeche, spielerKampf, spielerMarken, spielerTuer, spielerZug } from './gefecht.mjs';
import { spielerBibliothek } from './bibliothek.mjs';
import { audioInfo, spielerMusik } from './musik.mjs';
import { weltAngaben } from './besitz.mjs';
import { grenzenDerWelt } from './verbrauch.mjs';
import { namensIndex } from '../src/sichtbarkeit.mjs';
import { gefilterteWelt, klangDatei, weltVeraltet } from './kartensicht.mjs';
import { aenderungMelden, figurMelden, messungMelden } from './ereignisse.mjs';
import { markerAendern } from './spielerfiguren.mjs';

const DATEI = '.spieler.json';

// ---------- Spielerliste ----------

/** [{ id, name, schluessel, charakter?, linkBis?, gesperrt? }] – fehlt die Datei, gibt es keine Spieler. */
export async function spielerListe(world) {
  try {
    const j = JSON.parse(await fs.readFile(path.join(worldDir(world), DATEI), 'utf8'));
    return Array.isArray(j) ? j.filter((s) => s && s.id && s.schluessel) : [];
  } catch {
    return [];
  }
}

async function schreiben(world, liste) {
  await schreibeDatei(path.join(worldDir(world), DATEI), JSON.stringify(liste, null, 2) + '\n', { modus: 0o600 }); // enthält die Einladungsschlüssel
}

const ketten = new Map(); // Welt → letzter Schreibvorgang
/** Änderungen an der Spielerliste einer Welt nacheinander, sonst gingen gleichzeitige verloren */
function nacheinander(world, fn) {
  const p = (ketten.get(world) ?? Promise.resolve()).then(fn, fn);
  const ende = p.catch(() => {}).finally(() => ketten.get(world) === ende && ketten.delete(world));
  ketten.set(world, ende);
  return p;
}

const neuerSchluessel = () => crypto.randomBytes(24).toString('base64url');
/** Längste wählbare Gültigkeit eines Einladungslinks (P18) */
const LINK_TAGE_MAX = 365;

/**
 * Legt einen Spieler an (ohne id) oder ändert Name/Charakter. `neuerSchluessel: true` macht den alten
 * Einladungslink ungültig und meldet den Spieler ab. P18: `linkTage` (Zahl oder null = unbegrenzt) setzt, wie lange
 * sich mit dem Link noch anmelden lässt (`linkBis`); `gesperrt: true` sperrt den Link und meldet sofort ab,
 * `false` gibt ihn wieder frei. Ein neuer Link hebt die Sperre auf.
 */
export const spielerSpeichern = (world, eingabe) => nacheinander(world, () => speichern(world, eingabe));
async function speichern(world, eingabe) {
  const root = worldDir(world);
  if (!(await exists(root))) throw new HttpError(404, 'Welt nicht gefunden');
  const name = String(eingabe?.name ?? '').trim();
  if (!name) throw new HttpError(400, 'Name fehlt');
  const charakter = String(eingabe?.charakter ?? '').trim();
  const liste = await spielerListe(world);
  let s = eingabe.id ? liste.find((x) => x.id === eingabe.id) : null;
  if (eingabe.id && !s) throw new HttpError(404, 'Spieler nicht gefunden');
  if (!s) {
    const max = (await grenzenDerWelt(world))?.spieler ?? Infinity;
    if (liste.length >= max) throw new HttpError(409, `Mehr als ${max} Spieler sind für diese Welt nicht vorgesehen. Entferne einen oder frag einen Admin.`);
    let id;
    do id = crypto.randomBytes(6).toString('base64url');
    while (liste.some((x) => x.id === id));
    s = { id, name, schluessel: neuerSchluessel() };
    liste.push(s);
  }
  s.name = name;
  if (charakter) s.charakter = charakter;
  else delete s.charakter;
  if (eingabe.neuerSchluessel) {
    s.schluessel = neuerSchluessel();
    delete s.gesperrt;
  }
  if (eingabe.linkTage !== undefined) {
    const tage = Number(eingabe.linkTage);
    if (eingabe.linkTage === null || !tage) delete s.linkBis;
    else if (!Number.isFinite(tage) || tage < 0 || tage > LINK_TAGE_MAX) throw new HttpError(400, 'Ungültige Gültigkeit');
    else s.linkBis = Date.now() + Math.round(tage * 24 * 60 * 60 * 1000);
  }
  if (eingabe.gesperrt === true) s.gesperrt = true;
  else if (eingabe.gesperrt === false) delete s.gesperrt;
  await schreiben(world, liste);
  return s;
}

/** Zieht die Zuordnung mit, wenn eine Karte oder ein Bogen umbenannt/verschoben wurde (die ID ändert sich). */
export async function spielerUmziehen(world, alt, neu) {
  if (!alt || !neu || alt === neu) return;
  await nacheinander(world, async () => {
    const liste = await spielerListe(world);
    if (!liste.some((s) => s.charakter === alt)) return;
    await schreiben(world, liste.map((s) => (s.charakter === alt ? { ...s, charakter: neu } : s)));
  });
}

export const spielerLoeschen = (world, id) =>
  nacheinander(world, async () => {
    const liste = await spielerListe(world);
    if (!liste.some((s) => s.id === id)) throw new HttpError(404, 'Spieler nicht gefunden');
    await schreiben(world, liste.filter((s) => s.id !== id));
  });

const gleich = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};

/**
 * Spieler zum Schlüssel aus dem Einladungslink: { spieler } oder { grund: 'ungueltig' | 'abgelaufen' | 'gesperrt' }.
 * Abgelaufen heißt nur: mit dem Link meldet sich niemand mehr neu an – wer schon angemeldet ist, bleibt es (Sperren meldet ab).
 */
export async function spielerZumSchluessel(world, schluessel) {
  if (typeof schluessel !== 'string' || !schluessel || !(await weltDa(world))) return { grund: 'ungueltig' };
  const s = (await spielerListe(world)).find((x) => gleich(x.schluessel, schluessel));
  if (!s) return { grund: 'ungueltig' };
  if (s.gesperrt) return { grund: 'gesperrt' };
  if (typeof s.linkBis === 'number' && s.linkBis < Date.now()) return { grund: 'abgelaufen' };
  return { spieler: s };
}

/** Kurzer Fingerabdruck des Schlüssels fürs Cookie: ein neuer Schlüssel macht alte Cookies ungültig. */
export const fingerabdruck = (schluessel) =>
  crypto.createHash('sha256').update('wb-spieler\0' + schluessel).digest('base64url').slice(0, 16);

// ---------- Eigener Charakterbogen (N4) ----------

/**
 * Der 5e-Charakterbogen eines Spielers. `charakter` ist die Dok-ID des Bogens (dann gilt er immer, auch verborgen –
 * die Spielleitung hat ihn ausdrücklich zugeordnet) oder die ID einer Charakter-Karte (dann der erste nicht
 * verborgene Bogen, dessen Feld „Karte“ auf diese Karte zeigt).
 */
export function bogenFuerSpieler(welt, charakter) {
  if (!charakter) return null;
  const boegen = welt.dokumente.filter((d) => d.art === 'charakterbogen5e');
  const direkt = boegen.find((d) => d.id === charakter);
  if (direkt) return direkt;
  if (!welt.cards.some((c) => c.id === charakter)) return null;
  const finde = namensIndex(welt.cards);
  const zeigtAufKarte = (d) => {
    const name = typeof d.daten?.karte === 'string' ? d.daten.karte.trim() : '';
    return !!name && finde(name)?.id === charakter;
  };
  return boegen.filter((d) => !d.verborgen && zeigtAufKarte(d)).sort((a, b) => a.id.localeCompare(b.id))[0] ?? null;
}

/**
 * Spieler speichert seinen Bogen: nur die Daten. ID, Titel, Ordner, Merker und die Karten-Verknüpfung bleiben,
 * wie die Spielleitung sie gesetzt hat (ein neuer Titel würde die ID und damit die Zuordnung ändern).
 */
async function bogenSpeichern(world, spieler, dokument) {
  const bogen = bogenFuerSpieler(await loadWorld(world), spieler.charakter);
  if (!bogen || dokument?.id !== bogen.id) throw new HttpError(403, 'Du darfst nur deinen eigenen Charakterbogen speichern');
  const daten = dokument.daten;
  if (!daten || typeof daten !== 'object' || Array.isArray(daten)) throw new HttpError(400, 'Ungültige Daten');
  const karte = bogen.daten && typeof bogen.daten === 'object' ? (bogen.daten.karte ?? '') : '';
  const gespeichert = await saveDokument(world, { ...bogen, daten: { ...daten, karte } });
  weltVeraltet(world);
  return gespeichert;
}

/**
 * Anfragen von Spielern an ihre eigene Welt (geprüft in routen.mjs): lesen gefiltert, schreiben nur den eigenen Charakterbogen.
 * Bilder nur, wenn etwas Sichtbares sie benutzt.
 */
export async function spielerAnfrage(req, res, { world, sub, datei }, sitzung, { send, sendeMedium, readBody }) {
  const lesen = req.method === 'GET' || req.method === 'HEAD';
  // Alles Weitere geht von der für diesen Spieler gefilterten Welt aus (P24, kartensicht.mjs)
  const ich = sitzung.spieler.id;
  if (lesen && !sub) return send(res, 200, { ...(await gefilterteWelt(world, ich)).welt, name: (await weltAngaben(world)).name });
  if (lesen && sub === 'typen') return send(res, 200, await listTypes(world));
  if (lesen && sub === 'tisch') {
    // Gezeigte Karte nur, wenn Spieler sie auch sonst sehen dürften – gefiltert wie der Rest der Welt
    const t = await tischLesen(world);
    const dokument = t.gezeigt ? ((await gefilterteWelt(world, ich)).welt.dokumente.find((d) => d.id === t.gezeigt) ?? null) : null;
    return send(res, 200, dokument ? { ...t, dokument } : { gezeigt: null, dokument: null });
  }
  if (lesen && sub === 'bogen') {
    // Der eigene Bogen kommt ungefiltert (auch verborgen, Namen nicht geschwärzt): er gehört dem Spieler.
    return send(res, 200, { bogen: bogenFuerSpieler(await loadWorld(world), sitzung.spieler.charakter) });
  }
  if (sub === 'wuerfe') return wuerfeRoute(req, res, world, sitzung, { send, readBody }); // Wurfprotokoll (N5.d)
  // Zufallstabellen (P10): nur freigegebene Tabellen, Verweise nur auf freigegebene
  if (sub === 'zufall') return zufallRoute(req, res, world, sitzung, (await gefilterteWelt(world, ich)).welt, { send, readBody });
  if (sub === 'wurfkarten') return wurfkartenRoute(req, res, world, sitzung, { send, readBody }, datei); // Wurfkarten (P6)
  if (req.method === 'PUT' && sub === 'dokumente') {
    const { dokument } = await readBody(req, 2 * 1024 * 1024);
    const bogen = await bogenSpeichern(world, sitzung.spieler, dokument);
    await aenderungMelden(req, world, { art: 'dokument', alt: bogen.id, neu: bogen.id, verborgen: bogen.verborgen === true, typ: bogen.art });
    return send(res, 200, bogen);
  }
  if (req.method === 'PUT' && sub === 'figur') {
    // Gefechtskarte (N10): eigene Figur ziehen oder über eine Treppe schicken
    const zug = await readBody(req);
    const ergebnis = await spielerZug(world, sitzung.spieler, zug);
    weltVeraltet(world);
    figurMelden(req, world, zug.dok);
    return send(res, 200, ergebnis);
  }
  if (req.method === 'PUT' && sub === 'kampf') {
    // Kampfleiste (P2): Initiative der eigenen Figur würfeln oder TP setzen; TP gehen auch in deren 5e-Bogen
    const eingabe = await readBody(req);
    const { bogen, wurf } = await spielerKampf(world, sitzung.spieler, eingabe);
    weltVeraltet(world);
    if (bogen) await aenderungMelden(req, world, { art: 'dokument', alt: bogen.id, neu: bogen.id, verborgen: bogen.verborgen === true, typ: bogen.art });
    figurMelden(req, world, eingabe.dok);
    return send(res, 200, { ok: true, ...(wurf ? { wurf: wurfEintragen(req, world, sitzung, wurf) } : {}) });
  }
  if (req.method === 'PUT' && sub === 'marken') {
    // Figuren-Schnellmenü (P3): Zustände, Höhe, Haltung der eigenen Figur
    const eingabe = await readBody(req);
    const ergebnis = await spielerMarken(world, sitzung.spieler, eingabe);
    weltVeraltet(world);
    figurMelden(req, world, eingabe.dok);
    return send(res, 200, ergebnis);
  }
  if (req.method === 'PUT' && sub === 'flaechen') {
    // Zauberflächen (P4): eigene Flächen setzen, ändern, entfernen
    const eingabe = await readBody(req);
    const ergebnis = await spielerFlaeche(world, sitzung.spieler, eingabe);
    weltVeraltet(world);
    figurMelden(req, world, eingabe.dok);
    return send(res, 200, ergebnis);
  }
  if (req.method === 'PUT' && sub === 'tuer') {
    // Mauern (P22): Tür neben der eigenen Figur öffnen oder schließen
    const eingabe = await readBody(req);
    const ergebnis = await spielerTuer(world, sitzung.spieler, eingabe);
    weltVeraltet(world);
    figurMelden(req, world, eingabe.dok);
    return send(res, 200, ergebnis);
  }
  // Gruppenmarker (P35): verschieben, wo die Spielleitung es erlaubt
  if (req.method === 'PUT' && sub === 'marker') return send(res, 200, await markerAendern(req, world, await readBody(req), { dm: false }));
  if (req.method === 'PUT' && sub === 'messung') {
    // Lineal (P4): laufende Messung live zeigen (nur auf der gezeigten Karte)
    messungMelden(req, world, await readBody(req), { wer: sitzung.spieler.name, spieler: true });
    return send(res, 200, { ok: true });
  }
  if (sub === 'bibliothek') {
    // Standard-Gegenstand für die eigene Figur (P13); die neue Karte gleich sichtbar machen
    weltVeraltet(world);
    return spielerBibliothek(req, res, world, sitzung.spieler, { send, readBody }).finally(() => weltVeraltet(world));
  }
  if (lesen && sub === 'audio' && datei?.startsWith('klang-')) {
    // Geräuschquelle (P31): nur, was die eigenen Figuren auf der gezeigten Karte gerade hören
    const { gezeigt } = await tischLesen(world);
    const ton = gezeigt ? await klangDatei(world, ich, gezeigt, datei) : null;
    if (!ton) throw new HttpError(404, 'Datei nicht gefunden');
    return sendeMedium(req, res, await audioInfo(world, ton));
  }
  if (sub === 'musik' || sub === 'audio') return spielerMusik(req, res, world, { sub, datei }, { send, sendeMedium }); // Musik (P9): nur hören
  if (lesen && sub === 'bilder' && datei) {
    if (!(await gefilterteWelt(world, ich)).bilder().has(datei)) throw new HttpError(404, 'Datei nicht gefunden');
    return sendeMedium(req, res, await mediumInfo(world, datei));
  }
  throw new HttpError(403, 'Nur die Spielleitung darf das');
}
