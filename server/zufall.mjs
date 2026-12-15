// Zufallstabellen (P10): Würfeln auf dem Server, damit Spieler nur freigegebene Tabellen nutzen und das Ergebnis
// nicht selbst bestimmen. Regeln in src/zufall.mjs; das Ergebnis geht mit Wurfweg ins Wurfprotokoll (wuerfe.mjs).
import crypto from 'node:crypto';
import { HttpError } from './store.mjs';
import { wurfEintragen } from './wuerfe.mjs';
import { tabellenFinder, tabelleWuerfeln, wegText } from '../src/zufall.mjs';

const zufall = () => crypto.randomInt(0, 2 ** 32) / 2 ** 32;

/**
 * POST `…/zufall` `{dok, anzahl?, ohneWiederholung?, verdeckt?, daten?}` → `{ergebnisse, wuerfe}`.
 * `welt` ist für Spieler schon gefiltert (keine verborgenen Tabellen, auch nicht als Verweis).
 * Die Spielleitung darf den ungespeicherten Stand der Tabelle mitschicken (`daten`) und verdeckt würfeln.
 */
export async function zufallRoute(req, res, world, sitzung, welt, { send, readBody }) {
  if (req.method !== 'POST') throw new HttpError(405, 'Nur POST');
  const body = await readBody(req);
  const dm = sitzung.rolle === 'dm';
  const tabelle = welt.dokumente.find((d) => d.id === body?.dok && d.art === 'zufallstabelle');
  if (!tabelle) throw new HttpError(404, 'Zufallstabelle nicht gefunden');
  const dok = dm && body.daten && typeof body.daten === 'object' ? { ...tabelle, daten: body.daten } : tabelle;
  const ergebnisse = tabelleWuerfeln(dok, {
    finde: tabellenFinder(welt.dokumente),
    zufall,
    anzahl: body.anzahl,
    ohneWiederholung: body.ohneWiederholung === true,
  });
  const verdeckt = dm && body.verdeckt === true;
  const wuerfe = ergebnisse.map((e, i) =>
    wurfEintragen(req, world, sitzung, {
      ausdruck: e.formel || '–',
      titel: `${tabelle.titel}${ergebnisse.length > 1 ? ` (${i + 1}/${ergebnisse.length})` : ''}`,
      einzeln: wegText(e.weg),
      summe: e.wurf,
      ergebnis: e.text || '–',
      verdeckt,
    }),
  );
  return send(res, 200, { ergebnisse, wuerfe });
}
