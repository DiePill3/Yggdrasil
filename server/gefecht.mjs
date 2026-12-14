// Gefechtskarte (N10): Spieler ziehen ihre eigene Figur, erkundete Felder wachsen.
// Figuren-Positionen und erkundete Felder können gleichzeitig vom Editor der Spielleitung und von Spielern kommen:
// beim Speichern gewinnt je Figur die neuere Bewegung (`t`), `erkundet` wird vereinigt (außer nach „Zurücksetzen“,
// erkennbar am höheren `erkundetStand`). Gegenstück im Browser: `vomServerMischen` in src/gefechtskarte.ts.
import { HttpError, loadWorld, saveDokument, tischLesen } from './store.mjs';

const FELD = /^-?\d{1,4},-?\d{1,4}$/;
const MAX_ERKUNDET = 20000;
const istObjekt = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

function vereinigen(alt, neu) {
  const menge = new Set(Array.isArray(alt) ? alt.filter((x) => typeof x === 'string') : []);
  for (const x of Array.isArray(neu) ? neu : []) {
    if (menge.size >= MAX_ERKUNDET) break;
    if (typeof x === 'string' && FELD.test(x)) menge.add(x);
  }
  return [...menge];
}

/** Daten einer gespeicherten Gefechtskarte mit neuen Daten der Spielleitung zusammenführen. */
export function gefechtMischen(alt, neu) {
  if (!istObjekt(alt) || !istObjekt(neu)) return neu;
  const altFiguren = new Map((Array.isArray(alt.figuren) ? alt.figuren : []).filter(istObjekt).map((f) => [f.id, f]));
  const figuren = Array.isArray(neu.figuren)
    ? neu.figuren.map((f) => {
        const a = istObjekt(f) ? altFiguren.get(f.id) : undefined;
        return a && (Number(a.t) || 0) > (Number(f.t) || 0) ? { ...f, x: a.x, y: a.y, t: a.t } : f;
      })
    : neu.figuren;
  const gleicherStand = (Number(alt.erkundetStand) || 0) === (Number(neu.erkundetStand) || 0);
  return { ...neu, figuren, ...(gleicherStand ? { erkundet: vereinigen(alt.erkundet, neu.erkundet) } : {}) };
}

/** Beim Speichern durch die Spielleitung (PUT dokumente): Stand auf dem Server einbeziehen. */
export async function gefechtVorSpeichern(world, dokument) {
  if (dokument?.art !== 'gefechtskarte' || !dokument.id) return dokument;
  const alt = (await loadWorld(world)).dokumente.find((d) => d.id === dokument.id);
  return alt ? { ...dokument, daten: gefechtMischen(alt.daten, dokument.daten) } : dokument;
}

/**
 * Spieler zieht eine Figur und/oder meldet erkundete Felder: { dok, figur?: { id, x, y }, erkundet?: [„q,r“] }.
 * Nur auf der gerade gezeigten, nicht verborgenen Gefechtskarte und nur die eigene Figur (Zuordnung `spieler`).
 */
export async function spielerZug(world, spieler, eingabe) {
  const t = await tischLesen(world);
  if (!eingabe || typeof eingabe.dok !== 'string' || eingabe.dok !== t.gezeigt) throw new HttpError(403, 'Diese Karte liegt nicht auf dem Spieltisch');
  const dok = (await loadWorld(world)).dokumente.find((d) => d.id === eingabe.dok);
  if (!dok || dok.verborgen || dok.art !== 'gefechtskarte' || !istObjekt(dok.daten)) throw new HttpError(404, 'Gefechtskarte nicht gefunden');
  const daten = { ...dok.daten };
  if (eingabe.figur) {
    const { id, x, y } = eingabe.figur;
    const figuren = Array.isArray(daten.figuren) ? daten.figuren : [];
    const f = figuren.find((g) => istObjekt(g) && g.id === id);
    if (!f) throw new HttpError(404, 'Figur nicht gefunden');
    if (f.spieler !== spieler.id) throw new HttpError(403, 'Du darfst nur deine eigene Figur ziehen');
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new HttpError(400, 'Ungültige Position');
    const runden = (v) => Math.round(Math.min(1e5, Math.max(-1e5, v)) * 10) / 10;
    daten.figuren = figuren.map((g) => (g === f ? { ...g, x: runden(x), y: runden(y), t: Date.now() } : g));
  }
  if (Array.isArray(eingabe.erkundet) && daten.sicht === true) daten.erkundet = vereinigen(daten.erkundet, eingabe.erkundet);
  await saveDokument(world, { ...dok, daten });
  return { ok: true };
}
