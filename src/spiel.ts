// Adresse des Spieltischs: #/spiel/<Welt>[/<Karten-ID>][?s=<Schlüssel aus dem Einladungslink>].
// Eigene kleine Datei, damit main.tsx den Spieltisch nicht fest einbinden muss.

export function spielAdresse(hash = location.hash): { welt: string; id: string; schluessel: string } | null {
  const roh = hash.slice(1);
  const frage = roh.indexOf('?');
  const pfad = frage >= 0 ? roh.slice(0, frage) : roh;
  const teile = pfad.split('/').map((t) => {
    try {
      return decodeURIComponent(t);
    } catch {
      return t;
    }
  });
  if (teile[1] !== 'spiel' || !teile[2]) return null;
  const schluessel = frage >= 0 ? (new URLSearchParams(roh.slice(frage + 1)).get('s') ?? '') : '';
  return { welt: teile[2], id: teile.slice(3).join('/'), schluessel };
}

/** Adresse einer Seite im Spieltisch (ohne Schlüssel). */
export const spielHref = (welt: string, id = '') =>
  `#/spiel/${encodeURIComponent(welt)}${id ? '/' + id.split('/').map(encodeURIComponent).join('/') : ''}`;

/** Vollständiger Einladungslink für einen Spieler. */
export const einladungsLink = (welt: string, schluessel: string) =>
  `${location.origin}${location.pathname}${spielHref(welt)}?s=${encodeURIComponent(schluessel)}`;
