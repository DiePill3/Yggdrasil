// Wiki-Ansicht (Lesemodus für Mitspieler). Was sichtbar ist, regelt sichtbarkeit.mjs – dieselbe Datei nutzt der
// Server für eingeladene Spieler (server/spieler.mjs), damit Wiki, Export, Spieltisch und Server nie auseinanderlaufen.
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import type { Card, Dokument } from './types';
import type { Resolve } from './links';
import { buildIndex } from './links';
import { geheimPruefer, sichtbaresDokument, sichtbareKarten } from './sichtbarkeit.mjs';
import { gefechtFuerSpieler } from './spielersicht';
import { wikilinksErsetzen } from './wikilinks';

export { gmListe, istGmAbschnitt, istVerborgen } from './sichtbarkeit.mjs';

/** Teilt #/wiki/<Welt>/<id> auf. */
export function wikiAdresse(hash = location.hash): { welt: string; id: string } | null {
  const teile = decodeURIComponent(hash.slice(1)).split('/');
  if (teile[1] !== 'wiki' || !teile[2]) return null;
  return { welt: teile[2], id: teile.slice(3).join('/') };
}

/**
 * Alle Karten, wie Mitspieler sie sehen: ohne verborgene Karten, ohne GM-Abschnitte und ohne
 * Verweise (Eigenschaften, Beziehungen, Verknüpfungen) auf verborgene Karten.
 */
export const wikiKarten = (cards: Card[]): Card[] => sichtbareKarten(cards);

/**
 * Namen verknüpfter Karten in Werkzeug-Vorschauen: Karten, die vor dem Wiki verborgen sind, werden
 * nicht genannt (null); freie Namen ohne Karte bleiben stehen.
 */
export function wikiName(alle: Card[], sichtbar: Resolve) {
  const jede = buildIndex(alle);
  return (name: string): string | null => (sichtbar(name) ? name : jede(name) ? null : name);
}

/**
 * Werkzeug-Dokumente, wie Mitspieler sie sehen (Wiki, Export, Spieltisch): ohne „nur DM“, Namen verborgener
 * Karten (aus `alle`) zu „…“ geschwärzt – wie der Server. Verborgene Dokumente bleiben in der Liste; die Blöcke
 * zeigen sie als verborgen an. Gefechtskarten (P24): was alle Figuren zusammen sehen; schon vom Server Gefiltertes
 * bleibt unverändert. `boegen` = Dokumente mit den 5e-Bögen der Figuren (Dunkelsicht, Licht).
 */
export function wikiDokumente(dokumente: Dokument[], alle: Card[], boegen: Dokument[] = dokumente): Dokument[] {
  const geheim = geheimPruefer(alle);
  const bogen = (id: string) => boegen.find((x) => x.id === id && x.art === 'charakterbogen5e')?.daten;
  return dokumente.map((d) => sichtbaresDokument(d, geheim, (k) => gefechtFuerSpieler(k.daten, bogen)));
}


const esc = (s: string) =>
  s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

/** Markdown in sicheres HTML; [[Name]] wird zu einem echten Link (oder zu Text, wenn die Karte nicht im Wiki ist). */
export function wikiMarkdown(text: string, resolve: Resolve, href: (c: Card) => string) {
  const pre = wikilinksErsetzen(text, (name, label) => {
    const ziel = resolve(name);
    const anzeige = esc((label ?? name).trim());
    return ziel ? `<a href="${esc(href(ziel))}" class="wikilink">${anzeige}</a>` : `<span class="wikilink-text">${anzeige}</span>`;
  });
  return DOMPurify.sanitize(marked.parse(pre, { async: false }) as string);
}

/** Dateiname einer Karte im statischen Export. */
export const exportDatei = (c: Card) => c.id.replace(/\//g, '__') + '.html';

/** Volltextsuche im Wiki (nur öffentliche Inhalte). */
export function wikiTrifft(c: Card, q: string) {
  const heu = [c.meta.titel, c.meta.untertyp ?? '', ...(c.meta.aliase ?? []), ...(c.meta.tags ?? []), c.text]
    .join('\n')
    .toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => heu.includes(w));
}
