// Gemeinsame Helfer der Routen: JSON senden, Anfragekörper lesen, Mediendateien ausliefern.
import { createReadStream } from 'node:fs';
import { HttpError } from './basis.mjs';
import { schreibFehler } from './dateien.mjs';
import { protokollFehler } from './protokoll.mjs';

/** So lange nimmt der Server den Rest eines abgelehnten Uploads noch an */
const REST_MS = 20_000;

/** JSON-Antwort; `no-store`, damit weder Browser noch Proxy fremde Daten aufheben */
export function send(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

/**
 * Fehler als JSON { fehler } samt zusätzlichen Kopfzeilen (Retry-After, P27). Fehler des Dateisystems enthalten Pfade des
 * Servers: Die Einzelheiten stehen dann nur im Protokoll.
 */
export function fehlerSenden(req, res, err) {
  if (err instanceof URIError) err = new HttpError(400, 'Ungültige Adresse'); // kaputte %-Kodierung
  const status = err instanceof HttpError ? err.status : 500;
  const abgebrochen = req.destroyed && !req.complete; // Besucher hat mitten im Senden aufgelegt
  if (status === 500 && !abgebrochen) protokollFehler(`Fehler bei ${req.method} ${String(req.url).split('?')[0].slice(0, 300)}`, err);
  if (res.headersSent) return void res.destroy();
  for (const [k, v] of Object.entries(err.kopf ?? {})) res.setHeader(k, v);
  const text = err.syscall ? schreibFehler(err) || 'Interner Fehler – Einzelheiten stehen im Protokoll des Servers.' : err.message;
  if (req.complete || req.destroyed) return send(res, status, { fehler: text || 'Unbekannter Fehler' });
  // Upload abgelehnt, während der Browser noch sendet (P27): Antwort sofort, Verbindung erst danach zu. Sonst käme beim
  // Besucher statt der Meldung nur „Verbindung getrennt“ an.
  const koerper = Buffer.from(JSON.stringify({ fehler: text || 'Unbekannter Fehler' }));
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': koerper.length });
  res.write(koerper);
  const uhr = setTimeout(() => res.destroy(), REST_MS);
  res.once('close', () => clearTimeout(uhr));
  req.once('end', () => res.end());
  req.once('error', () => res.destroy());
  req.resume();
}

/** JSON-Körper lesen; `max` begrenzt die Größe (Standard 30 MB für Bilder als data-URL, Anmeldung nur 16 kB) */
export async function readBody(req, max = 30 * 1024 * 1024) {
  if (Number(req.headers['content-length'] || 0) > max) throw new HttpError(413, 'Anfrage zu groß');
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > max) throw new HttpError(413, 'Anfrage zu groß');
    chunks.push(c);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'Ungültiges JSON');
  }
}

/** Liefert eine Datei aus .bilder aus; Range-Anfragen (Spulen in Video/Ton) bekommen 206 mit dem Ausschnitt. */
export function sendeMedium(req, res, { pfad, mime, groesse }) {
  // private: Ein Proxy oder CDN davor (Cloudflare hebt Bilder nach der Endung auf) darf sie nicht an andere ausliefern
  const kopf = { 'Content-Type': mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=31536000, immutable' };
  let start = 0;
  let ende = groesse - 1;
  let status = 200;
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || '').trim());
  if (m && (m[1] || m[2])) {
    if (m[1]) {
      start = Number(m[1]);
      if (m[2]) ende = Math.min(Number(m[2]), groesse - 1);
    } else {
      start = Math.max(0, groesse - Number(m[2])); // bytes=-n: die letzten n Bytes
    }
    if (start > ende || start >= groesse) {
      res.writeHead(416, { 'Content-Range': `bytes */${groesse}` });
      return res.end();
    }
    status = 206;
    kopf['Content-Range'] = `bytes ${start}-${ende}/${groesse}`;
  }
  kopf['Content-Length'] = groesse ? ende - start + 1 : 0;
  res.writeHead(status, kopf);
  if (req.method === 'HEAD' || !groesse) return res.end();
  const strom = createReadStream(pfad, { start, end: ende });
  strom.on('error', () => res.destroy());
  strom.pipe(res);
}
