// Sauberes Beenden (P25): Bei SIGTERM (docker stop), SIGINT (Strg+C), SIGHUP und SIGBREAK nimmt der Server nichts Neues
// mehr an, schließt die Live-Verbindungen, lässt laufende Anfragen zu Ende speichern und beendet sich erst dann.
import { protokoll, protokollFehler } from './protokoll.mjs';

/** So lange dürfen laufende Anfragen noch arbeiten; compose.yaml wartet mit stop_grace_period länger. */
const FRIST_MS = Number(process.env.YGGDRASIL_FRIST_MS ?? 15_000);

const amAnfang = [];
const amEnde = [];
/** Aufgabe fürs Herunterfahren: 'anfang' = sofort (Verbindungen schließen), 'ende' = nach der letzten Anfrage */
export const beimBeenden = (fn, wann = 'ende') => void (wann === 'anfang' ? amAnfang : amEnde).push(fn);

const alleAusfuehren = async (liste) => {
  for (const fn of liste)
    try {
      await fn();
    } catch (err) {
      protokollFehler('Beenden', err);
    }
};

/** Hängt die Anfrage-Funktion an den Server und zählt mit, was noch läuft (auch wenn der Besucher schon weg ist). */
export function beendenEinrichten(server, anfrage) {
  const laufend = new Set();
  let schluss = false;

  server.on('request', (req, res) => {
    if (schluss) {
      res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8', Connection: 'close', 'Retry-After': '5' });
      return void res.end(JSON.stringify({ fehler: 'Yggdrasil wird gerade neu gestartet.' }));
    }
    const p = Promise.resolve(anfrage(req, res))
      .catch((err) => {
        protokollFehler('Anfrage', err);
        res.destroy();
      })
      .finally(() => laufend.delete(p));
    laufend.add(p);
  });

  async function beenden(signal) {
    if (schluss) return process.exit(1); // zweites Signal: sofort
    schluss = true;
    protokoll(`${signal}: Yggdrasil wird beendet …`);
    const zu = new Promise((r) => server.close(r));
    await alleAusfuehren(amAnfang);
    server.closeIdleConnections();
    let uhr;
    const frist = new Promise((r) => (uhr = setTimeout(r, FRIST_MS, 'frist')));
    if ((await Promise.race([Promise.all(laufend), frist])) === 'frist') {
      // Hängende Uploads abbrechen; ihre Zwischendateien räumt die Fehlerbehandlung weg
      protokoll(`${laufend.size} Anfrage(n) nach ${FRIST_MS / 1000} s abgebrochen`);
      server.closeAllConnections();
      await Promise.race([Promise.all(laufend), new Promise((r) => setTimeout(r, 1000))]);
    }
    clearTimeout(uhr);
    await alleAusfuehren(amAnfang); // Live-Verbindungen, die gerade noch entstanden sind
    await alleAusfuehren(amEnde);
    // Antworten noch zustellen, dann übrige Verbindungen kappen
    server.closeIdleConnections();
    await Promise.race([zu, new Promise((r) => setTimeout(r, 1000))]);
    protokoll('Beendet, alles gespeichert.');
    process.exit(0);
  }
  for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP', 'SIGBREAK']) process.on(s, () => void beenden(s));
}
