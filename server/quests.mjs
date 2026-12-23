// Questboard (P17): Route /api/welten/:w/quests für Spielleitung und Spieler.
//  GET   – Notizen/Sterne: Spieler nur die eigenen { notizen }, Spielleitung alle { alle, spieler: [{ id, name }] }
//  POST  – Spielleitung: { id, aenderung } ändert eine Quest-Karte (Status, Priorität, Ziele, Spuren; quests.mjs)
//          Spieler: { quest, notiz?, stern? } – eigener Eintrag, nur an Quests, die er sehen darf
// Regeln: src/quests.mjs (Daten) und src/sichtbarkeit.mjs (was Spieler sehen).
import fs from 'node:fs/promises';
import path from 'node:path';
import { schreibeDatei } from './dateien.mjs';
import { HttpError, exists, worldDir, loadWorld, saveCard } from './store.mjs';
import { fuerSpielerVerborgen, sichtbareKarten } from '../src/sichtbarkeit.mjs';
import { istQuest, notizenStand, notizSetzen, notizenUmziehen, questAendern } from '../src/quests.mjs';
import { aenderungMelden, anAlle } from './ereignisse.mjs';
import { spielerListe } from './spieler.mjs';

const DATEI = '.quests.json';

async function lesen(world) {
  try {
    return notizenStand(JSON.parse(await fs.readFile(path.join(worldDir(world), DATEI), 'utf8')));
  } catch {
    return { notizen: {} };
  }
}

// Schreibzugriffe je Welt nacheinander, damit zwei Spieler sich nicht gegenseitig überschreiben
const ketten = new Map();
function nacheinander(world, fn) {
  const vorher = ketten.get(world) ?? Promise.resolve();
  const lauf = vorher.then(fn, fn);
  ketten.set(world, lauf.catch(() => {}));
  return lauf;
}

async function schreiben(world, stand) {
  await schreibeDatei(path.join(worldDir(world), DATEI), JSON.stringify(stand, null, 2) + '\n');
}

/** Einträge ziehen mit, wenn eine Quest umbenannt/verschoben wird (aufgerufen nach dem Speichern einer Karte). */
export async function questNotizenUmziehen(world, alt, neu) {
  if (!alt || !neu || alt === neu) return;
  await nacheinander(world, async () => {
    const stand = await lesen(world);
    const neuStand = notizenUmziehen(stand, alt, neu);
    if (neuStand !== stand) await schreiben(world, neuStand);
  });
}

export async function questsRoute(req, res, world, wer, { send, readBody }) {
  if (wer.rolle === 'spieler' && world !== wer.welt) throw new HttpError(403, 'Diese Welt ist für dich nicht freigegeben');
  if (!(await exists(worldDir(world)))) throw new HttpError(404, 'Welt nicht gefunden');
  const spieler = wer.rolle === 'spieler' ? wer.spieler : null;

  if (req.method === 'GET') {
    const stand = await lesen(world);
    if (spieler) return send(res, 200, { notizen: stand.notizen[spieler.id] ?? {} });
    const liste = (await spielerListe(world)).map((s) => ({ id: s.id, name: s.name }));
    return send(res, 200, { alle: stand.notizen, spieler: liste });
  }
  if (req.method !== 'POST') throw new HttpError(405, 'Methode nicht erlaubt');
  const eingabe = await readBody(req);

  if (spieler) {
    if (eingabe?.aenderung !== undefined || eingabe?.id !== undefined) throw new HttpError(403, 'Quests ändert nur die Spielleitung');
    const welt = await loadWorld(world);
    const sichtbar = new Set(sichtbareKarten(welt.cards).filter((c) => istQuest(c.meta)).map((c) => c.id));
    const eigene = await nacheinander(world, async () => {
      let neu;
      try {
        neu = notizSetzen(await lesen(world), spieler.id, eingabe, (q) => sichtbar.has(q));
      } catch (e) {
        throw new HttpError(sichtbar.has(eingabe?.quest) ? 400 : 403, e.message);
      }
      await schreiben(world, neu);
      return neu.notizen[spieler.id] ?? {};
    });
    anAlle(world, { art: 'quests', spieler: spieler.id }); // nur ein Anstoß ohne Inhalt; jeder holt die eigenen
    return send(res, 200, { notizen: eigene });
  }

  // Spielleitung: Quest-Karte ändern
  const id = typeof eingabe?.id === 'string' ? eingabe.id : '';
  const welt = await loadWorld(world);
  const karte = welt.cards.find((c) => c.id === id);
  if (!karte) throw new HttpError(404, 'Quest nicht gefunden');
  if (!istQuest(karte.meta)) throw new HttpError(400, 'Diese Karte ist keine Quest');
  let meta;
  try {
    meta = questAendern(karte.meta, eingabe.aenderung);
  } catch (e) {
    throw new HttpError(400, e.message);
  }
  const gespeichert = await saveCard(world, { id: karte.id, ordner: karte.ordner, meta, text: karte.text });
  await aenderungMelden(req, world, { art: 'karte', alt: karte.id, neu: gespeichert.id, verborgen: fuerSpielerVerborgen(gespeichert.meta) });
  return send(res, 200, gespeichert);
}
