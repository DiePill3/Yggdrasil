// Ton der Spielleitung übertragen (P14): Die Spielleitung teilt den Ton eines Browser-Tabs (Spotify, YouTube …),
// der Ton geht per WebRTC direkt von ihrem Browser zu jedem Spieler. Der Server vermittelt nur den Verbindungsaufbau
// (Angebot/Antwort mit den ICE-Kandidaten) und merkt sich im Speicher, welcher Tab gerade teilt – nichts wird
// gespeichert, kein Ton läuft über den Server. Signalisierung geht gezielt an genau einen Tab (`anTab` in
// ereignisse.mjs), nie an alle. Gegenstück im Browser: src/ton.ts, components/TonTeilen.tsx.
import crypto from 'node:crypto';
import { HttpError } from './store.mjs';
import { anAlle, anTab, tabKunde, beiTrennung } from './ereignisse.mjs';
import { iceServer } from './internet.mjs';

/** Welt → { id, tab, seit } der laufenden Freigabe */
const freigaben = new Map();
/** Welt → Uhr, die eine Freigabe beendet, wenn der teilende Tab weg bleibt */
const nachlauf = new Map();
/** So lange darf der teilende Tab die Live-Verbindung verlieren (Neuverbinden), bevor die Freigabe endet */
const NACHLAUF_MS = Number(process.env.YGGDRASIL_TON_NACHLAUF_MS) || 15000; // kürzer nur in scripts/ton-pruefen.mjs
/** Größte Signalisierungsnachricht (SDP mit Kandidaten ist meist 2–6 kB) */
const SIGNAL_MAX = 20000;

const tabVon = (req) => {
  const t = String(req.headers['x-tab'] ?? '');
  return /^[\w-]{1,40}$/.test(t) ? t : '';
};

const oeffentlich = (f) => (f ? { aktiv: true, id: f.id, seit: f.seit } : { aktiv: false });

function beenden(world) {
  freigaben.delete(world);
  clearTimeout(nachlauf.get(world));
  nachlauf.delete(world);
  anAlle(world, { art: 'ton', aktiv: false });
}

// Tab trennt sich vom Live-Kanal: teilender Tab → nach Nachlauf beenden; Spieler → der Spielleitung sagen, dass er weg ist
beiTrennung((world, kunde) => {
  const f = freigaben.get(world);
  if (!f || !kunde.tab) return;
  if (kunde.tab === f.tab) {
    clearTimeout(nachlauf.get(world));
    nachlauf.set(
      world,
      setTimeout(() => {
        nachlauf.delete(world);
        if (freigaben.get(world) === f && !tabKunde(world, f.tab)) beenden(world);
      }, NACHLAUF_MS).unref(),
    );
  } else if (kunde.rolle === 'spieler' && !tabKunde(world, kunde.tab)) {
    anTab(world, f.tab, { art: 'tonsignal', typ: 'weg', von: kunde.tab, id: f.id });
  }
});

/** Prüft die Signalisierungsdaten: nur Angebot/Antwort mit SDP-Text */
function signalDaten(d) {
  if (!d || typeof d !== 'object' || !['angebot', 'antwort'].includes(d.typ) || typeof d.sdp !== 'string') throw new HttpError(400, 'Ungültige Nachricht');
  if (d.sdp.length > SIGNAL_MAX) throw new HttpError(413, 'Nachricht zu groß');
  return { typ: d.typ, sdp: d.sdp };
}

/**
 * GET/POST /api/welten/:w/ton – für Spielleitung und Spieler (`wer` aus der Anmeldung).
 * GET: { aktiv, id?, seit?, hoeren (Spieler), hier (dieser Tab teilt) }.
 * POST { aktion }: `start`/`stopp` nur Spielleitung; `bereit` nur Spieler (an den teilenden Tab);
 * `signal` { an, id, daten } – Spielleitung nur vom teilenden Tab an einen verbundenen Spieler-Tab, Spieler nur an
 * den teilenden Tab. Der Absender-Tab (Kopf X-Tab) muss als Live-Verbindung dieser Sitzung bestehen.
 */
export async function tonRoute(req, res, world, wer, { send, readBody }) {
  if (wer.rolle === 'spieler' && world !== wer.welt) throw new HttpError(403, 'Diese Welt ist für dich nicht freigegeben');
  const tab = tabVon(req);
  const f = freigaben.get(world);
  // ice: STUN/TURN aus den Einstellungen (P18), damit Ton auch über das Internet ankommt; leer = nur eigenes Netz
  if (req.method === 'GET') return send(res, 200, { ...oeffentlich(f), hoeren: wer.rolle === 'spieler', hier: !!f && !!tab && f.tab === tab, ice: await iceServer() });
  if (req.method !== 'POST') throw new HttpError(405, 'Methode nicht erlaubt');
  const eingabe = await readBody(req);
  const ich = tab ? tabKunde(world, tab) : undefined;
  // Absender muss mit genau dieser Rolle (und als Spieler mit derselben Person) live verbunden sein
  const echt = !!ich && ich.rolle === wer.rolle && (wer.rolle !== 'spieler' || ich.spielerId === wer.spieler?.id);
  if (!echt) throw new HttpError(409, 'Keine Live-Verbindung – Seite neu laden');
  const dm = wer.rolle === 'dm';

  switch (eingabe?.aktion) {
    case 'start': {
      if (!dm) throw new HttpError(403, 'Nur die Spielleitung teilt Ton');
      if (f) anAlle(world, { art: 'ton', aktiv: false }); // eine alte Freigabe (anderer Tab) endet
      const neu = { id: crypto.randomBytes(6).toString('hex'), tab, seit: Date.now() };
      freigaben.set(world, neu);
      clearTimeout(nachlauf.get(world));
      nachlauf.delete(world);
      anAlle(world, { art: 'ton', ...oeffentlich(neu) });
      return send(res, 200, { ...oeffentlich(neu), hoeren: false, hier: true });
    }
    case 'stopp':
      if (!dm) throw new HttpError(403, 'Nur die Spielleitung beendet die Freigabe');
      if (f) beenden(world);
      return send(res, 200, { aktiv: false, hoeren: false, hier: false });
    case 'bereit':
      // Spieler möchte hören (beim Laden, nach Abbruch): die teilende Spielleitung schickt daraufhin ein Angebot
      if (dm) throw new HttpError(403, 'Nur Spieler hören zu');
      if (!f || eingabe.id !== f.id) throw new HttpError(409, 'Diese Freigabe ist beendet');
      anTab(world, f.tab, { art: 'tonsignal', typ: 'bereit', von: tab, name: wer.spieler?.name ?? 'Spieler', id: f.id });
      return send(res, 200, { ok: true });
    case 'signal': {
      if (!f || eingabe.id !== f.id) throw new HttpError(409, 'Diese Freigabe ist beendet');
      const an = typeof eingabe.an === 'string' ? eingabe.an : '';
      const daten = signalDaten(eingabe.daten);
      if (dm) {
        if (tab !== f.tab) throw new HttpError(403, 'Nur der teilende Tab verbindet');
        if (daten.typ !== 'angebot') throw new HttpError(400, 'Ungültige Nachricht');
        if (tabKunde(world, an)?.rolle !== 'spieler') throw new HttpError(404, 'Dieser Spieler ist nicht verbunden');
      } else {
        if (an !== f.tab || daten.typ !== 'antwort') throw new HttpError(403, 'Nur an die Spielleitung');
      }
      anTab(world, an, { art: 'tonsignal', ...daten, von: tab, id: f.id });
      return send(res, 200, { ok: true });
    }
    default:
      throw new HttpError(400, 'Unbekannte Aktion');
  }
}
