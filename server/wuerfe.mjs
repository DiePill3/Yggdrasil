// Gemeinsames Wurfprotokoll am Spieltisch (N5.d): die letzten Würfe je Welt. Der Browser schickt nur den
// Ausdruck („1w20+5“); gewürfelt wird hier (P24, Regeln in src/wuerfel.ts), mitgeschickte Ergebnisse zählen nicht.
// Verdeckte Würfe der Spielleitung sehen Spieler nicht. Seit P20 liegt das Protokoll auch in <Welt>/.wuerfe.json und übersteht so
// einen Neustart (geschrieben kurz nach jeder Änderung, gelesen beim ersten Zugriff).
import fs from 'node:fs/promises';
import path from 'node:path';
import { schreibeDatei } from './dateien.mjs';
import { HttpError, exists, worldDir } from './store.mjs';
import { wurfMelden } from './ereignisse.mjs';
import { wuerfeln, wurfText } from '../src/wuerfel.ts';

const DATEI = '.wuerfe.json';

export const WUERFE_MAX = 100;
const MAX = WUERFE_MAX;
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

/** Die Welt wurde durch einen Stand aus der Sicherung ersetzt (P26): Ihre Würfe stehen jetzt in der neuen Datei. */
export function wuerfeVergessen(world) {
  clearTimeout(schreibUhr.get(world));
  for (const m of [schreibUhr, protokolle, geladen]) m.delete(world);
}

/** Für Prüfskripte und das Beenden (P25): ausstehendes Schreiben noch anstoßen lassen */
export async function wuerfeSichern() {
  await new Promise((r) => setTimeout(r, 350));
}

/** Rücknahme-Daten einer Wurfkarte bleiben auf dem Server */
const ohneRueck = (w) => (w.karte ? { ...w, karte: { ...w.karte, ziele: w.karte.ziele.map(({ rueck: _r, ...z }) => z) } } : w);

const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

/** Würfelt einen Ausdruck und liefert die Felder fürs Protokoll; Fehler 400, wenn er nicht lesbar ist */
export function wurfAuswerten(ausdruck, art) {
  const e = wuerfeln(text(ausdruck, 100), ['vorteil', 'nachteil'].includes(art) ? art : 'normal');
  if (!e) throw new HttpError(400, 'Diesen Würfelausdruck verstehe ich nicht');
  return { ausdruck: e.ausdruck, einzeln: wurfText(e), art: e.art, summe: e.summe, ...(e.krit ? { krit: e.krit } : {}) };
}

/** `body` ist fertig ausgewertet und kommt vom Server selbst */
function eintragen(world, sitzung, body) {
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
    // Ergebnis einer Zufallstabelle (P10, server/zufall.mjs)
    ...(body.ergebnis ? { ergebnis: text(body.ergebnis, 600), tabelle: true } : {}),
    // Wurfkarte (P6, server/wurfkarten.mjs): Angriff/Zauber mit Zielen
    ...(body.karte ? { karte: body.karte } : {}),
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

const melden = (req, world, wurf) => wurfMelden(req, world, ohneRueck(wurf), fuerSpieler);

/** Fertigen Wurf (Zufallstabellen P10, Wurfkarten P6, Initiative P2) eintragen und live melden */
export function wurfEintragen(req, world, sitzung, body) {
  const wurf = eintragen(world, sitzung, body);
  melden(req, world, wurf);
  return wurf;
}

/** Eintrag im Protokoll (zum Ändern einer Wurfkarte, P6); undefined, wenn nicht (mehr) vorhanden */
export const wurfFinden = (world, id) => (protokolle.get(world) ?? []).find((w) => w.id === id);

/** Geänderte Wurfkarte an alle melden – auch an den eigenen Tab (req = null), der dann neu holt */
export const wurfGeaendert = (world, wurf) => {
  merken(world);
  melden(null, world, wurf);
};

/**
 * Hat dieser Spieler das Ziel gesehen, als gewürfelt wurde? `gesehen` = Spieler-IDs (P24); alte Einträge haben nur `verborgen`.
 */
export const zielSichtbarFuer = (z, spielerId) => !z.verborgen && (!Array.isArray(z.gesehen) || z.gesehen.includes(spielerId));

/**
 * Wurfkarte (P6), wie ein Spieler sie sieht: nur Ziele, die er beim Wurf gesehen hat, ohne Resistenzen und
 * Rücknahme-Daten. Einen Angreifer, den er nicht sieht, nennt die Karte nicht (P24).
 * Verdeckte Würfe kommen bei Spielern gar nicht an (siehe GET und ereignisse.mjs).
 */
export function fuerSpieler(wurf, spielerId) {
  if (!wurf?.karte) return wurf;
  const { wirkerGesehen, dokGeheim, dok, quelle, hinweis, ...k } = wurf.karte;
  const ziele = k.ziele.filter((z) => zielSichtbarFuer(z, spielerId)).map(({ rueck: _r, verborgen: _v, gesehen: _g, abwehr: _a, ...z }) => z);
  const unbekannt = Array.isArray(wirkerGesehen) && !wirkerGesehen.includes(spielerId);
  const name = unbekannt ? (k.aktion === 'angriff' ? 'Angriff aus dem Verborgenen' : 'Wirkung aus dem Verborgenen') : k.name;
  return {
    ...wurf,
    ...(unbekannt ? { titel: name } : {}),
    karte: {
      ...k,
      name,
      quelle: quelle?.art === 'bogen' && k.von === spielerId ? quelle : { art: quelle?.art ?? 'frei' },
      ...(hinweis && !unbekannt ? { hinweis } : {}),
      ...(dok && !dokGeheim ? { dok } : {}),
      ziele,
    },
  };
}

/** GET (für Spieler ohne verdeckte Würfe), POST ({ ausdruck, titel?, art?, verdeckt? } würfeln), DELETE (nur Spielleitung: Protokoll leeren) */
export async function wuerfeRoute(req, res, world, sitzung, { send, readBody }) {
  if (!(await exists(worldDir(world)))) throw new HttpError(404, 'Welt nicht gefunden');
  await laden(world);
  if (req.method === 'GET') {
    const liste = protokolle.get(world) ?? [];
    return send(res, 200, sitzung.rolle === 'dm' ? liste.map(ohneRueck) : liste.filter((w) => !w.verdeckt).map((w) => fuerSpieler(w, sitzung.spieler.id)));
  }
  if (req.method === 'POST') {
    const b = (await readBody(req)) ?? {};
    const wurf = wurfEintragen(req, world, sitzung, { ...wurfAuswerten(b.ausdruck, b.art), titel: b.titel, verdeckt: b.verdeckt === true });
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
