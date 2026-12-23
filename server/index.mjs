// Lokaler Server: liefert die Oberfläche aus und speichert die Welten als Dateien.
// Standard ist 127.0.0.1 (nur dieser Rechner); YGGDRASIL_HOST=0.0.0.0 macht ihn im Netz erreichbar,
// dann ist ein Passwort Pflicht (siehe zugang.mjs). Die API-Routen stehen in routen.mjs.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_DIR, HttpError } from './store.mjs';
import { alleGeschrieben, datenordnerPruefen, resteAufraeumen, schreibFehler } from './dateien.mjs';
import { proxyEinrichten } from './proxy.mjs';
import { protokoll, protokollFehler } from './protokoll.mjs';
import { beendenEinrichten, beimBeenden } from './beenden.mjs';
import { zugangLaden, anfragePruefen } from './zugang.mjs';
import { alleKonten, kontenAktiv, kontenAuffrischen, kontenLaden } from './konten.mjs';
import { austauschAufraeumen, geloeschteAufraeumen } from './besitz.mjs';
import { internetEinrichten, devPfadErlaubt } from './internet.mjs';
import { sicherungBeenden, sicherungEinrichten } from './sicherung.mjs';
import { wuerfeSichern } from './wuerfe.mjs';
import { alleTrennen } from './ereignisse.mjs';
import { send } from './antworten.mjs';
import { handleApi } from './routen.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEV = process.argv.includes('--dev');
const PORT = Number(process.env.PORT || 5178);
const HOST = process.env.YGGDRASIL_HOST || process.env.WELTENBUCH_HOST || '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
};

async function serveStatic(req, res, url) {
  const dist = path.join(ROOT, 'dist');
  let file = path.resolve(dist, '.' + decodeURIComponent(url.pathname));
  if (!file.startsWith(dist)) file = path.join(dist, 'index.html');
  try {
    const stat = await fs.stat(file);
    if (stat.isDirectory()) file = path.join(file, 'index.html');
  } catch {
    file = path.join(dist, 'index.html');
  }
  try {
    const data = await fs.readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Oberfläche nicht gebaut. Bitte zuerst "npm run build" ausführen.');
  }
}

let zugang;
try {
  // Im Container und hinter einem fremden Proxy ist ein Passwort immer Pflicht, auch bei lokalem Host (P25)
  const { anzahl } = proxyEinrichten();
  const pflicht = process.env.YGGDRASIL_CONTAINER === '1' ? 'Yggdrasil läuft im Container' : anzahl ? 'YGGDRASIL_PROXY ist gesetzt' : '';
  await datenordnerPruefen(DATA_DIR);
  await austauschAufraeumen();
  await kontenLaden();
  zugang = await zugangLaden(HOST, pflicht);
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

internetEinrichten({ port: PORT, host: HOST, dev: DEV });

let vite = null;

async function anfrage(req, res) {
  // Grundschutz für den Betrieb im Netz/Internet (P18): kein Einbetten in fremde Seiten, kein MIME-Raten
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'same-origin');
  try {
    const url = URL.parse(req.url, 'http://localhost');
    if (!url) throw new HttpError(400, 'Ungültige Adresse'); // z. B. „//“
    await kontenAuffrischen();
    anfragePruefen(req); // ohne Passwort nur lokal; ändernde Anfragen nur von der eigenen Seite
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    if (vite) {
      // Vite liefert sonst jede Datei im Projektordner aus (auch welten/)
      if (!devPfadErlaubt(url.pathname)) throw new HttpError(404, 'Nicht gefunden');
      return vite.middlewares(req, res);
    }
    return await serveStatic(req, res, url);
  } catch (err) {
    if (err instanceof URIError) err = new HttpError(400, 'Ungültige Adresse'); // kaputte %-Kodierung
    const status = err instanceof HttpError ? err.status : 500;
    const abgebrochen = req.destroyed && !req.complete; // Besucher hat mitten im Senden aufgelegt
    if (status === 500 && !abgebrochen) protokollFehler(`Fehler bei ${req.method} ${String(req.url).split('?')[0].slice(0, 300)}`, err);
    if (res.headersSent) return void res.destroy();
    // Fehler des Dateisystems enthalten Pfade des Servers: Einzelheiten nur ins Protokoll
    const text = err.syscall ? schreibFehler(err) || 'Interner Fehler – Einzelheiten stehen im Protokoll des Servers.' : err.message;
    send(res, status, { fehler: text || 'Unbekannter Fehler' });
  }
}

const server = http.createServer();
beendenEinrichten(server, anfrage);
// Große Uploads über langsame Leitungen (Node bricht sonst nach 5 Minuten ab); Leerlauf länger als bei Proxys üblich,
// sonst schließt der Server eine Verbindung, die der Proxy gerade wiederverwenden will (gelegentliche 502)
server.requestTimeout = 60 * 60_000;
server.keepAliveTimeout = 95_000;
beimBeenden(alleTrennen, 'anfang');
beimBeenden(sicherungBeenden, 'anfang');
beimBeenden(wuerfeSichern);
beimBeenden(alleGeschrieben);

if (DEV) {
  const { createServer } = await import('vite');
  // allowedHosts: Adressen von Cloudflare-Schnelltunnel und Tailscale (P18) zusätzlich zu localhost/IP.
  // Hot-Reload über denselben Port wie die Seite (kein eigener Port 24678, der mit anderen Vite-Prozessen kollidiert).
  vite = await createServer({
    root: ROOT,
    server: { middlewareMode: true, hmr: { server }, allowedHosts: ['.trycloudflare.com', '.ts.net'] },
    appType: 'spa',
  });
  beimBeenden(() => vite.close());
}

server.on('error', (err) => {
  const grund = err.code === 'EADDRINUSE' ? `Port ${PORT} ist schon belegt.` : err.code === 'EACCES' ? `Port ${PORT} darf dieser Benutzer nicht öffnen.` : err.message;
  protokollFehler(`Server lässt sich nicht starten: ${grund}`);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  const adresse = HOST === '127.0.0.1' || HOST === '::1' ? 'localhost' : HOST.includes(':') ? `[${HOST}]` : HOST;
  console.log(`Yggdrasil läuft auf http://${adresse}:${PORT}  (Daten: ${DATA_DIR})`);
  if (kontenAktiv()) console.log(`Zugang mit Benutzerkonten (${alleKonten().length})`);
  else console.log(zugang.schutz ? `Zugang mit Passwort (${zugang.quelle})` : 'Ohne Passwort – nur von diesem Rechner erreichbar');
  if (zugang.kurz) console.warn('Das Passwort ist kürzer als 8 Zeichen – für den Betrieb im Internet ein langes wählen.');
  void geloeschteAufraeumen();
  void sicherungEinrichten().catch((err) => protokollFehler('Sicherung nicht eingerichtet', err));
  resteAufraeumen(DATA_DIR).then((n) => n && protokoll(`${n} Zwischendatei(en) eines Abbruchs entfernt`));
});
