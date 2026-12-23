// Protokoll auf der Konsole (P25), in Docker über `docker compose logs`. Jede Zeile läuft durch `schwaerzen`, damit
// Einladungsschlüssel, Cookies und Passwörter nie im Protokoll landen, auch nicht in Fehlertexten.

const GEHEIM = '(schluessel|passwort|password|geheim|credential|token|alt)';

/** Entfernt Geheimnisse aus einem Text und hält ihn in einer Zeile (keine untergeschobenen Protokollzeilen). */
export function schwaerzen(text) {
  return String(text ?? '')
    .replace(/scrypt\$[\w-]+\$[\w-]+/g, 'scrypt$…')
    .replace(/\bwb_zugang=[^;\s"']*/gi, 'wb_zugang=…')
    .replace(/((?:set-)?cookie|authorization)(["']?\s*:\s*)[^\r\n]*/gi, '$1$2…')
    .replace(new RegExp(`(["']?)\\b${GEHEIM}\\1(\\s*[:=]\\s*)("(?:[^"\\\\]|\\\\.)*"?|'(?:[^'\\\\]|\\\\.)*'?|[^\\s,;&}]+)`, 'gi'), '$1$2$1$3…')
    .replace(/([?&]s=)[^&\s"']+/g, '$1…')
    .replace(/[\r\n]+\s*/g, ' ⏎ ')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .slice(0, 4000);
}

const zeile = (text) => `${new Date().toISOString()} ${schwaerzen(text)}`;

export const protokoll = (text) => console.log(zeile(text));
export const protokollFehler = (text, err) => console.error(zeile(err ? `${text}: ${err.stack ?? err}` : text));
