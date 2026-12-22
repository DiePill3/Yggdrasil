// Zeigen und Herholen (P5): POST /api/welten/:w/zeigen – rein live, nichts wird gespeichert.
// { art: 'ping', dok, x, y }      – Ping an einer Stelle (Weltkoordinaten des Werkzeugs) für alle mit derselben Karte.
// { art: 'herholen', dok, x, y, k } – nur Spielleitung: alle Spieleransichten springen auf Stelle und Zoomstufe.
// Spieler dürfen nur auf Karten pingen, die sie sehen dürfen, und bekommen nur Pings/Herholen solcher Karten
// (Regel in ereignisse.mjs, `zeigenSenden`). Ein Ping verrät nichts über den Inhalt darunter (Nebel N10 bleibt).
// Gegenstück im Browser: src/components/Zeigen.tsx.
import { HttpError } from './store.mjs';
import { zeigenSenden, spielerSiehtDok } from './ereignisse.mjs';

/** Farbe der Spielleitung und der Spieler (fest je Spieler-ID, damit der Absender sie nicht frei wählt) */
export const DM_FARBE = '#e0a422';
const SPIELER_FARBEN = ['#3b8fe0', '#e0503b', '#3bb36a', '#b35ce0', '#e07b1f', '#1fb8c4', '#d64f9a', '#8a9a2a'];
export function spielerFarbe(id) {
  let h = 0;
  for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return SPIELER_FARBEN[h % SPIELER_FARBEN.length];
}

/** Drosselung: je Absender höchstens MAX Pings in FENSTER_MS, Herholen höchstens einmal je HERHOLEN_MS */
const FENSTER_MS = 3000;
const MAX = 4;
const HERHOLEN_MS = 1000;
const verlauf = new Map(); // Schlüssel → Zeitstempel

function drosseln(schluessel, fenster, max) {
  const jetzt = Date.now();
  const liste = (verlauf.get(schluessel) ?? []).filter((t) => jetzt - t < fenster);
  if (liste.length >= max) {
    verlauf.set(schluessel, liste);
    throw new HttpError(429, 'Zu viele Pings – kurz warten');
  }
  liste.push(jetzt);
  verlauf.set(schluessel, liste);
}
// Alte Einträge abräumen
setInterval(() => {
  const jetzt = Date.now();
  for (const [s, l] of verlauf) if (!l.some((t) => jetzt - t < FENSTER_MS)) verlauf.delete(s);
}, 60000).unref();

const zahl = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e6;
const tabVon = (req) => {
  const t = String(req.headers['x-tab'] ?? '');
  return /^[\w-]{1,40}$/.test(t) ? t : '';
};

export async function zeigenRoute(req, res, world, wer, { send, readBody }) {
  if (req.method !== 'POST') throw new HttpError(405, 'Methode nicht erlaubt');
  const spieler = wer.rolle === 'spieler';
  if (spieler && world !== wer.welt) throw new HttpError(403, 'Diese Welt ist für dich nicht freigegeben');
  const e = await readBody(req);
  const art = e?.art;
  if (art !== 'ping' && art !== 'herholen') throw new HttpError(400, 'Unbekannte Art');
  const dok = typeof e.dok === 'string' && e.dok.length > 0 && e.dok.length <= 300 ? e.dok : '';
  if (!dok) throw new HttpError(400, 'Karte fehlt');
  if (!zahl(e.x) || !zahl(e.y)) throw new HttpError(400, 'Ungültige Stelle');
  if (art === 'herholen') {
    if (spieler) throw new HttpError(403, 'Nur die Spielleitung darf alle herholen');
    if (!zahl(e.k) || e.k <= 0) throw new HttpError(400, 'Ungültige Zoomstufe');
  }
  if (spieler && !(await spielerSiehtDok(world, dok))) throw new HttpError(403, 'Diese Karte darfst du nicht sehen');
  const absender = spieler ? 's:' + wer.spieler.id : 'dm:' + (tabVon(req) || '-');
  if (art === 'ping') drosseln(world + '\0' + absender, FENSTER_MS, MAX);
  else drosseln(world + '\0h\0' + absender, HERHOLEN_MS, 1);
  const name = spieler ? wer.spieler.name : 'Spielleitung';
  const farbe = spieler ? spielerFarbe(wer.spieler.id) : DM_FARBE;
  const r = (v) => Math.round(v * 10) / 10;
  const daten =
    art === 'ping'
      ? { art: 'zeigen', dok, x: r(e.x), y: r(e.y), wer: name, farbe }
      : { art: 'herholen', dok, x: r(e.x), y: r(e.y), k: Math.min(10, Math.max(0.05, e.k)), wer: name, farbe };
  const erreicht = zeigenSenden(req, world, daten, { nurSpieler: art === 'herholen' });
  return send(res, 200, { ok: true, wer: name, farbe, erreicht });
}
