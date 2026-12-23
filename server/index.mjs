// Lokaler Server: liefert die Oberfläche aus und speichert die Welten als Dateien.
// Standard ist 127.0.0.1 (nur dieser Rechner); YGGDRASIL_HOST=0.0.0.0 macht ihn im Netz erreichbar,
// dann ist ein Passwort Pflicht (siehe zugang.mjs).
import http from 'node:http';
import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DATA_DIR,
  HttpError,
  listWorlds,
  createWorld,
  loadWorld,
  createFolder,
  saveCard,
  deleteCard,
  saveDokument,
  deleteDokument,
  saveImage,
  saveMedium,
  mediumInfo,
  MEDIEN_MAX,
  listTemplates,
  saveTemplate,
  deleteTemplate,
  listTypes,
  saveTypes,
  exportWiki,
  tischLesen,
  tischSchreiben,
} from './store.mjs';
import { listePapierkorb, wiederherstellen, endgueltigLoeschen, ordnerUmbenennen, ordnerLoeschen } from './arbeitsflaeche.mjs';
import { alleGeschrieben, datenordnerPruefen, resteAufraeumen, schreibFehler } from './dateien.mjs';
import { proxyEinrichten } from './proxy.mjs';
import { protokoll, protokollFehler } from './protokoll.mjs';
import { beendenEinrichten, beimBeenden } from './beenden.mjs';
import { zugangLaden, zugangRoute, sitzung, anfragePruefen } from './zugang.mjs';
import { internetRoute, internetEcho, internetEinrichten, devPfadErlaubt } from './internet.mjs';
import { spielerListe, spielerSpeichern, spielerLoeschen, spielerAnfrage, spielerUmziehen } from './spieler.mjs';
import { wuerfeRoute, wuerfeSichern } from './wuerfe.mjs';
import { gefechtVorSpeichern, nacheinander } from './gefecht.mjs';
import { alleTrennen, ereignisseRoute, aenderungMelden, tischMelden, weltMelden, messungMelden } from './ereignisse.mjs';
import { bibliothekRoute } from './bibliothek.mjs';
import { musikRoute } from './musik.mjs';
import { tonRoute } from './ton.mjs';
import { versionenRoute } from './versionen.mjs';
import { zufallRoute } from './zufall.mjs';
import { wurfkartenRoute } from './wurfkarten.mjs';
import { gruppeRoute, gruppeVorSpeichern } from './gruppe.mjs';
import { questsRoute, questNotizenUmziehen } from './quests.mjs';
import { zeigenRoute } from './zeigen.mjs';
import { fuerSpielerVerborgen } from '../src/sichtbarkeit.mjs';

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

function send(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

/** JSON-Körper lesen; `max` begrenzt die Größe (Standard 30 MB für Bilder als data-URL, Anmeldung nur 16 kB) */
async function readBody(req, max = 30 * 1024 * 1024) {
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
function sendeMedium(req, res, { pfad, mime, groesse }) {
  const kopf = { 'Content-Type': mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'max-age=31536000, immutable' };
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

/** GET /api/gesund: 200, solange der Server läuft und den Datenordner beschreiben darf; sagt sonst nichts über sich */
async function gesundheit(res) {
  const ok = await fs.access(DATA_DIR, fs.constants.R_OK | fs.constants.W_OK).then(() => true, () => false);
  res.setHeader('Cache-Control', 'no-store');
  return send(res, ok ? 200 : 503, { ok });
}

async function handleApi(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent); // ['api','welten',...]
  const [, resource, world, sub, datei] = parts;
  if (resource === 'gesund' && parts.length === 2) return gesundheit(res); // Healthcheck (P25), ohne Anmeldung
  if (resource === 'zugang' && parts.length === 2) return zugangRoute(req, res, send, readBody);
  if (resource === 'internet' && world === 'echo' && sub && req.method === 'GET') return internetEcho(req, res, sub, send); // Verbindungstest (P18)
  const wer = await sitzung(req);
  if (!wer) throw new HttpError(401, 'Bitte anmelden');
  if (resource === 'internet') {
    // Übers Internet spielen (P18): Assistent nur für die Spielleitung
    if (wer.rolle !== 'dm') throw new HttpError(403, 'Nur die Spielleitung darf das');
    return internetRoute(req, res, url, { send, readBody });
  }
  if (resource !== 'welten') throw new HttpError(404, 'Unbekannter Pfad');
  if (world && sub === 'ereignisse') return ereignisseRoute(req, res, world, wer, () => sitzung(req)); // Live-Abgleich (P1)
  if (world && sub === 'ton') return tonRoute(req, res, world, wer, { send, readBody }); // Ton teilen (P14), prüft die Rolle selbst
  if (world && sub === 'gruppe') return gruppeRoute(req, res, world, wer, { send, readBody }, url); // Gruppenkasse (P16), prüft die Rechte selbst
  if (world && sub === 'zeigen') return zeigenRoute(req, res, world, wer, { send, readBody }); // Ping und Herholen (P5), prüft die Rolle selbst
  if (world && sub === 'quests') return questsRoute(req, res, world, wer, { send, readBody }); // Questboard (P17), prüft die Rolle selbst
  if (wer.rolle === 'spieler') return spielerAnfrage(req, res, { world, sub, datei }, wer, { send, sendeMedium, readBody });

  if (!world) {
    if (req.method === 'GET') return send(res, 200, await listWorlds());
    if (req.method === 'POST') {
      const { name } = await readBody(req);
      return send(res, 201, { name: await createWorld(name) });
    }
  } else if (!sub) {
    if (req.method === 'GET') return send(res, 200, await loadWorld(world));
  } else if (sub === 'ordner' && req.method === 'POST') {
    const { pfad } = await readBody(req);
    const neu = await createFolder(world, pfad);
    await weltMelden(req, world);
    return send(res, 201, { pfad: neu });
  } else if (sub === 'cards') {
    if (req.method === 'PUT') {
      const { card } = await readBody(req);
      const gespeichert = await saveCard(world, card || {});
      await spielerUmziehen(world, card?.id, gespeichert.id); // Zuordnung „Charakter“ zieht beim Umbenennen mit
      await questNotizenUmziehen(world, card?.id, gespeichert.id); // Notizen der Spieler an Quests (P17)
      await aenderungMelden(req, world, { art: 'karte', alt: card?.id, neu: gespeichert.id, verborgen: fuerSpielerVerborgen(gespeichert.meta) });
      return send(res, 200, gespeichert);
    }
    if (req.method === 'DELETE') {
      const ergebnis = await deleteCard(world, url.searchParams.get('id'));
      await aenderungMelden(req, world, { art: 'karte', alt: url.searchParams.get('id') });
      return send(res, 200, { ok: true, ...ergebnis });
    }
  } else if (sub === 'dokumente') {
    if (req.method === 'PUT') {
      const { dokument } = await readBody(req);
      // Gefechtskarte (N10): inzwischen von Spielern gezogene Figuren und erkundete Felder nicht überschreiben
      // Gruppenkasse (P16): Inhalt ändert nur …/gruppe
      const gespeichert = await nacheinander(world, async () => saveDokument(world, await gruppeVorSpeichern(world, await gefechtVorSpeichern(world, dokument || {}))));
      await spielerUmziehen(world, dokument?.id, gespeichert.id);
      await aenderungMelden(req, world, { art: 'dokument', alt: dokument?.id, neu: gespeichert.id, verborgen: gespeichert.verborgen === true, typ: gespeichert.art });
      return send(res, 200, gespeichert);
    }
    if (req.method === 'DELETE') {
      const ergebnis = await deleteDokument(world, url.searchParams.get('id'));
      await aenderungMelden(req, world, { art: 'dokument', alt: url.searchParams.get('id') });
      return send(res, 200, { ok: true, ...ergebnis });
    }
  } else if (sub === 'bilder') {
    if (req.method === 'POST' && !datei) {
      // Video/Ton kommen als Rohdaten (?name=…), Bilder weiter als JSON mit data:-URL
      if (url.searchParams.has('name')) {
        const laenge = Number(req.headers['content-length'] || 0);
        if (laenge > MEDIEN_MAX) throw new HttpError(413, `Datei zu groß (höchstens ${MEDIEN_MAX / 1024 / 1024} MB)`);
        return send(res, 201, { datei: await saveMedium(world, url.searchParams.get('name'), req) });
      }
      const { name, daten } = await readBody(req);
      return send(res, 201, { datei: await saveImage(world, name, daten) });
    }
    if ((req.method === 'GET' || req.method === 'HEAD') && datei) return sendeMedium(req, res, await mediumInfo(world, datei));
  } else if (sub === 'ordner' && req.method === 'PATCH') {
    const { von, nach } = await readBody(req);
    const neu = await ordnerUmbenennen(world, von, nach);
    await weltMelden(req, world);
    return send(res, 200, { pfad: neu });
  } else if (sub === 'ordner' && req.method === 'DELETE') {
    const ergebnis = await ordnerLoeschen(world, url.searchParams.get('pfad'));
    await weltMelden(req, world);
    return send(res, 200, { ok: true, ...ergebnis });
  } else if (sub === 'papierkorb') {
    if (req.method === 'GET') return send(res, 200, await listePapierkorb(world));
    if (req.method === 'POST') {
      const { name } = await readBody(req);
      const ergebnis = await wiederherstellen(world, name);
      await weltMelden(req, world);
      return send(res, 200, ergebnis);
    }
    if (req.method === 'DELETE') {
      await endgueltigLoeschen(world, url.searchParams.get('name'));
      return send(res, 200, { ok: true });
    }
  } else if (sub === 'vorlagen') {
    if (req.method === 'GET') return send(res, 200, await listTemplates(world));
    if (req.method === 'PUT') {
      const { vorlage } = await readBody(req);
      return send(res, 200, await saveTemplate(world, vorlage));
    }
    if (req.method === 'DELETE') {
      await deleteTemplate(world, url.searchParams.get('id'));
      return send(res, 200, { ok: true });
    }
  } else if (sub === 'typen') {
    if (req.method === 'GET') return send(res, 200, await listTypes(world));
    if (req.method === 'PUT') {
      const { typen } = await readBody(req);
      const ergebnis = await saveTypes(world, typen);
      await weltMelden(req, world);
      return send(res, 200, ergebnis);
    }
  } else if (sub === 'spieler') {
    if (req.method === 'GET') return send(res, 200, await spielerListe(world));
    if (req.method === 'PUT') {
      const { spieler } = await readBody(req);
      return send(res, 200, await spielerSpeichern(world, spieler || {}));
    }
    if (req.method === 'DELETE') {
      await spielerLoeschen(world, url.searchParams.get('id'));
      return send(res, 200, { ok: true });
    }
  } else if (sub === 'tisch') {
    // Gezeigte Karte am Spieltisch; GET liefert das Dokument gleich mit (die Spieltisch-Vorschau fragt alle paar Sekunden)
    if (req.method === 'GET') {
      const t = await tischLesen(world);
      const dokument = t.gezeigt ? ((await loadWorld(world)).dokumente.find((d) => d.id === t.gezeigt) ?? null) : null;
      return send(res, 200, { ...t, gezeigt: dokument ? t.gezeigt : null, dokument });
    }
    if (req.method === 'PUT') {
      const { gezeigt } = await readBody(req);
      const ergebnis = await tischSchreiben(world, gezeigt);
      await tischMelden(req, world);
      return send(res, 200, ergebnis);
    }
  } else if (sub === 'messung' && req.method === 'PUT') {
    messungMelden(req, world, await readBody(req), { wer: 'Spielleitung', spieler: false }); // Lineal (P4), nur live
    return send(res, 200, { ok: true });
  } else if (sub === 'wuerfe') {
    return wuerfeRoute(req, res, world, wer, { send, readBody }); // Wurfprotokoll (N5.d)
  } else if (sub === 'zufall') {
    return zufallRoute(req, res, world, wer, await loadWorld(world), { send, readBody }); // Zufallstabellen (P10)
  } else if (sub === 'wurfkarten') {
    return wurfkartenRoute(req, res, world, wer, { send, readBody }, datei); // Wurfkarten (P6)
  } else if (sub === 'bibliothek') {
    return bibliothekRoute(req, res, world, { send, readBody, spielerListe }); // Standard-Gegenstände (P13)
  } else if (sub === 'musik' || sub === 'audio') {
    return musikRoute(req, res, world, { sub, datei, url }, { send, sendeMedium, readBody }); // Musik (P9)
  } else if (sub === 'versionen') {
    // Versionsverlauf (P11); Wiederherstellen speichert wie PUT und legt dabei selbst eine Version an
    return versionenRoute(req, res, world, url, {
      send,
      readBody,
      wiederherstellen: async (art, id, inhalt) => {
        const ordner = id.includes('/') ? id.slice(0, id.lastIndexOf('/')) : '';
        if (art === 'karte') {
          const g = await saveCard(world, { id, ordner, meta: inhalt.meta, text: inhalt.text }, { versionErzwingen: true });
          await spielerUmziehen(world, id, g.id);
          await aenderungMelden(req, world, { art: 'karte', alt: id, neu: g.id, verborgen: fuerSpielerVerborgen(g.meta) });
          return g;
        }
        const g = await saveDokument(world, { ...inhalt, id, ordner }, { versionErzwingen: true });
        await spielerUmziehen(world, id, g.id);
        await aenderungMelden(req, world, { art: 'dokument', alt: id, neu: g.id, verborgen: g.verborgen === true, typ: g.art });
        return g;
      },
    });
  } else if (sub === 'export' && req.method === 'POST') {
    const { dateien, bilder } = await readBody(req);
    return send(res, 200, { ordner: await exportWiki(world, dateien, bilder) });
  }
  throw new HttpError(405, 'Methode nicht erlaubt');
}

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
  console.log(zugang.schutz ? `Zugang mit Passwort (${zugang.quelle})` : 'Ohne Passwort – nur von diesem Rechner erreichbar');
  if (zugang.kurz) console.warn('Das Passwort ist kürzer als 8 Zeichen – für den Betrieb im Internet ein langes wählen.');
  resteAufraeumen(DATA_DIR).then((n) => n && protokoll(`${n} Zwischendatei(en) eines Abbruchs entfernt`));
});
