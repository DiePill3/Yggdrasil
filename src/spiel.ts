// Adresse des Spieltischs: #/spiel/<Welt>[/<Karten-ID>][?s=<Schlüssel aus dem Einladungslink>].
// Eigene kleine Datei, damit main.tsx den Spieltisch nicht fest einbinden muss.
import type { Card } from './types';
import type { Resolve } from './links';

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

/**
 * Besitz einer Karte (N4.c): alle Karten mit einer Verweis-Eigenschaft „Besitzer“, die auf `karte` zeigt –
 * z. B. Gegenstand-Karten nach der Vorlage „Gegenstand“. Übergeben werden nur sichtbare Karten.
 */
export function besitzVon(karte: Card, cards: Card[], resolve: Resolve): Card[] {
  return cards
    .filter((c) =>
      (c.meta.eigenschaften ?? []).some(
        (e) =>
          e.art === 'verweis' &&
          e.name.trim().toLowerCase() === 'besitzer' &&
          (Array.isArray(e.wert) ? e.wert : e.wert ? [e.wert] : []).some((n) => !!n && resolve(n.trim())?.id === karte.id),
      ),
    )
    .sort((a, b) => a.meta.titel.localeCompare(b.meta.titel, 'de'));
}

/**
 * Besitz nach Namen (P13): Karten, deren „Besitzer“ einen der Namen nennt – direkt (z. B. Titel eines Bogens ohne Karte)
 * oder über die Karte, auf die der Name zeigt.
 */
export function besitzVonNamen(namen: string[], cards: Card[], resolve: Resolve): Card[] {
  const norm = (s: string) => s.trim().toLowerCase();
  const ziele = new Set(namen.filter(Boolean).map(norm));
  const ids = new Set(namen.map((n) => resolve(n.trim())?.id).filter(Boolean));
  return cards
    .filter((c) =>
      (c.meta.eigenschaften ?? []).some(
        (e) =>
          e.art === 'verweis' &&
          e.name.trim().toLowerCase() === 'besitzer' &&
          (Array.isArray(e.wert) ? e.wert : e.wert ? [e.wert] : []).some(
            (n) => !!n && (ziele.has(norm(n)) || ids.has(resolve(n.trim())?.id)),
          ),
      ),
    )
    .sort((a, b) => a.meta.titel.localeCompare(b.meta.titel, 'de'));
}

/** Vollständiger Einladungslink für einen Spieler; `basis` = Adresse von außen (Tunnel/Tailscale, P18), sonst die eigene. */
export const einladungsLink = (welt: string, schluessel: string, basis = '') =>
  `${basis || location.origin}${location.pathname}${spielHref(welt)}?s=${encodeURIComponent(schluessel)}`;
