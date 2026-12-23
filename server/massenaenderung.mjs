// Mehrere Karten gemeinsam ändern (P30): POST /api/welten/:w/cards, nur Spielleitung.
//   { aenderung, karten: [{ id, stand }] } → { ergebnisse: [{ id, neu?, status, grund? }] }
// Jede Karte läuft für sich: neuesten Stand lesen, nur die eine Stelle ändern, mit Eintrag im Versionsverlauf speichern. Hat dort
// inzwischen jemand anderes etwas geändert (`stand` passt nicht mehr), bleibt die Karte, wie sie ist (`konflikt`). Ein Fehler bei einer
// Karte hält die anderen nicht auf. Rechnen: src/massenaenderung.mjs, dieselbe Datei wie die Vorschau im Browser.
import fs from 'node:fs/promises';
import path from 'node:path';
import { HttpError, cleanRel, kartenNacheinander, normalizeMeta, parseCard, saveCard, worldDir } from './store.mjs';
import { schreibFehler } from './dateien.mjs';
import { aenderungAnwenden, aenderungPruefen, feldStand } from '../src/massenaenderung.mjs';

/** So viele Karten je Anfrage; die Oberfläche schickt mehr in Paketen nacheinander */
export const PAKET_MAX = 100;

async function eineKarte(world, id, stand, aenderung) {
  const roh = await fs.readFile(path.join(worldDir(world), `${id}.md`), 'utf8').catch((err) => {
    if (err.code === 'ENOENT') throw new HttpError(404, 'Diese Karte gibt es nicht mehr.');
    throw err;
  });
  const gelesen = parseCard(roh);
  // Ein unlesbarer Kopf käme leer an und würde beim Speichern überschrieben
  if (!Object.keys(gelesen.meta).length && /^---\r?\n\s*\S/.test(roh)) throw new HttpError(422, 'Die Angaben dieser Karte sind beschädigt.');
  const meta = normalizeMeta(gelesen.meta);
  if (!meta.titel) meta.titel = id.split('/').pop();
  const neu = aenderungAnwenden(meta, aenderung);
  if (!neu) return { id, status: 'gleich' };
  if (stand !== feldStand(meta, aenderung)) return { id, status: 'konflikt', grund: 'Jemand hat diese Angabe inzwischen geändert.' };
  const ordner = id.includes('/') ? id.slice(0, id.lastIndexOf('/')) : '';
  const card = await saveCard(world, { id, ordner, meta: neu, text: gelesen.text }, { versionErzwingen: true });
  return { id, neu: card.id, status: 'geaendert' };
}

/** `umgezogen(alt, neu)`: Hat das Speichern die Kennung einer Karte geändert, ziehen Zuordnungen mit. */
export async function massenaenderung(world, eingabe, umgezogen) {
  let aenderung;
  try {
    aenderung = aenderungPruefen(eingabe?.aenderung);
  } catch (err) {
    throw new HttpError(400, err.message);
  }
  const karten = eingabe.karten;
  if (!Array.isArray(karten) || !karten.length) throw new HttpError(400, 'Keine Karten ausgewählt');
  if (karten.length > PAKET_MAX) throw new HttpError(400, `Höchstens ${PAKET_MAX} Karten auf einmal`);
  const ergebnisse = [];
  const schon = new Set();
  for (const k of karten) {
    const roh = typeof k?.id === 'string' ? k.id.slice(0, 500) : '';
    try {
      const id = cleanRel(roh);
      if (schon.has(id)) continue;
      schon.add(id);
      const r = await kartenNacheinander(world, () => eineKarte(world, id, k.stand, aenderung));
      if (r.neu && r.neu !== id) await umgezogen(id, r.neu);
      ergebnisse.push(r);
    } catch (err) {
      if (!(err instanceof HttpError)) console.error('Massenänderung:', err);
      ergebnisse.push({ id: roh, status: 'fehler', grund: err instanceof HttpError ? err.message : schreibFehler(err) || 'Speichern fehlgeschlagen.' });
    }
  }
  return ergebnisse;
}
