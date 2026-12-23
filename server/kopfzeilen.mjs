// Sicherheitskopfzeilen jeder Antwort (P28). Die Oberfläche darf nur eigene Skripte, Stile und Verbindungen laden; Antworten der API
// und hochgeladene Dateien sind nie eine Seite. Wer etwas Fremdes einbinden will (neuer Musik-Player …), ergänzt es hier.
import { sicher } from './zugang.mjs';

const zeile = (o) => Object.entries(o).map(([k, v]) => `${k} ${v}`).join('; ');

/** `dev`: Vite fügt Skripte und Stile in die Seite ein und lädt über WebSocket neu */
function seite(https, dev) {
  // Bilder und Filme in Karten dürfen von anderen Seiten kommen, unverschlüsselt nur, wenn Yggdrasil es selbst ist
  const fremd = https ? 'https:' : 'https: http:';
  return zeile({
    'default-src': "'self'",
    'script-src': dev ? "'self' 'unsafe-inline'" : "'self'",
    'style-src': dev ? "'self' 'unsafe-inline'" : "'self'",
    'style-src-attr': "'unsafe-inline'", // style="…" an Elementen; Stylesheets nur von hier
    'img-src': `'self' data: blob: ${fremd}`,
    'media-src': `'self' blob: ${fremd}`,
    'font-src': "'self'",
    'connect-src': dev ? "'self' ws: wss:" : "'self'",
    'frame-src': 'https://www.youtube-nocookie.com',
    'worker-src': "'self'",
    'object-src': "'none'",
    'base-uri': "'none'",
    'form-action': "'self'",
    'frame-ancestors': "'none'",
  });
}
const NIE_SEITE = "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; sandbox";

export function kopfzeilen(req, res, { api, dev }) {
  const https = sicher(req);
  const k = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Content-Security-Policy': api ? NIE_SEITE : seite(https, dev),
    // display-capture braucht „Ton teilen“ (P14)
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), hid=(), bluetooth=(), midi=(), display-capture=(self)',
  };
  if (!api) k['Cross-Origin-Opener-Policy'] = 'same-origin';
  if (https) k['Strict-Transport-Security'] = 'max-age=15552000'; // 180 Tage, ohne Unterdomains: Dort kann anderes laufen
  for (const [name, wert] of Object.entries(k)) res.setHeader(name, wert);
}
