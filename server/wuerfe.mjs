// Gemeinsames Wurfprotokoll am Spieltisch (N5.d): die letzten Würfe je Welt. Gewürfelt wird im Browser
// (src/wuerfel.ts), der Server prüft nur die Form, setzt Name und Zeit und blendet verdeckte Würfe der
// Spielleitung für Spieler aus. Seit P20 liegt das Protokoll auch in <Welt>/.wuerfe.json und übersteht so
// einen Neustart (geschrieben kurz nach jeder Änderung, gelesen beim ersten Zugriff).
import fs from 'node:fs/promises';
import path from 'node:path';
import { schreibeDatei } from './dateien.mjs';
import { HttpError, exists, worldDir } from './store.mjs';
import { wurfMelden } from './ereignisse.mjs';

const DATEI = '.wuerfe.json';

const MAX = 100;
/** Welt → Würfe, neueste zuerst */
const protokolle = new Map();
let zaehler = 0;
/** Welt → Promise, sobald die Datei gelesen ist */
const geladen = new Map();
/** Welt → Zeitgeber fürs verzögerte Schreiben */
const schreibUhr = new Map();

/** Liest das gespeicherte Protokoll einmal ein; schon eingetragene Würfe bleiben vorne. */
export function laden(world) {
  let p = geladen.get(world);
  if (!p) {
    p = fs
      .readFile(path.join(worldDir(world), DATEI), 'utf8')
      .then((t) => {
        const alt = JSON.parse(t);
        if (!Array.isArray(alt)) return;
        const jetzt = protokolle.get(world) ?? [];
        const ids = new Set(jetzt.map((w) => w.id));
        const gueltig = alt.filter((w) => w && typeof w.id === 'string' && Number.isFinite(w.summe) && !ids.has(w.id));
        protokolle.set(world, [...jetzt, ...gueltig].slice(0, MAX));
      })
      .catch((err) => {
        if (err.code !== 'ENOENT') console.error(`Wurfprotokoll von „${world}“ nicht lesbar:`, err.message);
      });
    geladen.set(world, p);
  }
  return p;
}

/** Schreibt das Protokoll kurz nach einer Änderung (mehrere Würfe kurz hintereinander = ein Schreibvorgang). */
function merken(world) {
  clearTimeout(schreibUhr.get(world));
  schreibUhr.set(
    world,
    setTimeout(async () => {
      schreibUhr.delete(world);
      const ziel = path.join(worldDir(world), DATEI);
      try {
        await laden(world);
        const liste = protokolle.get(world) ?? [];
        if (!liste.length) return void (await fs.rm(ziel, { force: true }));
        await schreibeDatei(ziel, JSON.stringify(liste));
      } catch (err) {
        console.error(`Wurfprotokoll von „${world}“ nicht gespeichert:`, err.message);
      }
    }, 300),
  );
}

/** Für Prüfskripte und das Beenden (P25): ausstehendes Schreiben noch anstoßen lassen */
export async function wuerfeSichern() {
  await new Promise((r) => setTimeout(r, 350));
}

/** Rücknahme-Daten einer Wurfkarte bleiben auf dem Server */
const ohneRueck = (w) => (w.karte ? { ...w, karte: { ...w.karte, ziele: w.karte.ziele.map(({ rueck: _r, ...z }) => z) } } : w);

const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

function eintragen(world, sitzung, body, intern = false) {
  const summe = Number(body?.summe);
  const ausdruck = text(body?.ausdruck, 100).trim();
  if (!ausdruck || !Number.isFinite(summe)) throw new HttpError(400, 'Ungültiger Wurf');
  const dm = sitzung.rolle === 'dm';
  const wurf = {
    id: `${Date.now().toString(36)}-${(++zaehler).toString(36)}`,
    zeit: Date.now(),
    wer: dm ? 'Spielleitung' : sitzung.spieler.name,
    dm,
    ausdruck,
    titel: text(body.titel, 80),
    einzeln: text(body.einzeln, 400),
    art: ['vorteil', 'nachteil'].includes(body.art) ? body.art : 'normal',
    summe,
    // Ergebnis einer Zufallstabelle (P10) setzt nur der Server selbst (server/zufall.mjs)
    ...(intern && body.ergebnis ? { ergebnis: text(body.ergebnis, 600), tabelle: true } : {}),
    // Wurfkarte (P6, server/wurfkarten.mjs): Angriff/Zauber mit Zielen – setzt nur der Server
    ...(intern && body.karte ? { karte: body.karte } : {}),
    ...(body.krit === 'erfolg' || body.krit === 'patzer' ? { krit: body.krit } : {}),
    // Verdeckt würfeln darf nur die Spielleitung
    ...(dm && body.verdeckt ? { verdeckt: true } : {}),
  };
  const liste = protokolle.get(world) ?? [];
  liste.unshift(wurf);
  protokolle.set(world, liste.slice(0, MAX));
  void laden(world);
  merken(world);
  return wurf;
}

/** Wurf vom Server selbst (Zufallstabellen P10, Wurfkarten P6): eintragen und live melden */
export function wurfEintragen(req, world, sitzung, body) {
  const wurf = eintragen(world, sitzung, body, true);
  wurfMelden(req, world, fuerSpieler(wurf));
  return wurf;
}

/** Eintrag im Protokoll (zum Ändern einer Wurfkarte, P6); undefined, wenn nicht (mehr) vorhanden */
export const wurfFinden = (world, id) => (protokolle.get(world) ?? []).find((w) => w.id === id);

/** Geänderte Wurfkarte an alle melden – auch an den eigenen Tab (req = null), der dann neu holt */
export const wurfGeaendert = (world, wurf) => {
  merken(world);
  wurfMelden(null, world, fuerSpieler(wurf));
};

/**
 * Wurfkarte (P6), wie Spieler sie sehen: ohne Ziele, die für sie verborgen sind, und ohne Rücknahme-Daten.
 * Verdeckte Würfe kommen bei Spielern gar nicht an (siehe GET und ereignisse.mjs).
 */
export function fuerSpieler(wurf) {
  if (!wurf?.karte) return wurf;
  const ziele = wurf.karte.ziele.filter((z) => !z.verborgen).map(({ rueck: _r, verborgen: _v, ...z }) => z);
  return { ...wurf, karte: { ...wurf.karte, ziele } };
}

/** GET (für Spieler ohne verdeckte Würfe), POST (Wurf eintragen), DELETE (nur Spielleitung: Protokoll leeren) */
export async function wuerfeRoute(req, res, world, sitzung, { send, readBody }) {
  if (!(await exists(worldDir(world)))) throw new HttpError(404, 'Welt nicht gefunden');
  await laden(world);
  if (req.method === 'GET') {
    const liste = protokolle.get(world) ?? [];
    return send(res, 200, sitzung.rolle === 'dm' ? liste.map(ohneRueck) : liste.filter((w) => !w.verdeckt).map(fuerSpieler));
  }
  if (req.method === 'POST') {
    const wurf = eintragen(world, sitzung, await readBody(req));
    wurfMelden(req, world, wurf); // Live-Abgleich (P1): verdeckte Würfe nur an die Spielleitung
    return send(res, 201, wurf);
  }
  if (req.method === 'DELETE' && sitzung.rolle === 'dm') {
    protokolle.delete(world);
    merken(world);
    wurfMelden(req, world, null);
    return send(res, 200, { ok: true });
  }
  throw new HttpError(sitzung.rolle === 'dm' ? 405 : 403, 'Nur die Spielleitung darf das');
}
