// Wiki-Ansicht (Lesemodus für Mitspieler): was ist sichtbar, was bleibt beim Spielleiter.
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import type { Card, Dokument, Meta } from './types';
import type { Abschnitt } from './abschnitte';
import { zerlege, zusammen } from './abschnitte';
import type { Resolve } from './links';
import { buildIndex } from './links';

/** Teilt #/wiki/<Welt>/<id> auf. */
export function wikiAdresse(hash = location.hash): { welt: string; id: string } | null {
  const teile = decodeURIComponent(hash.slice(1)).split('/');
  if (teile[1] !== 'wiki' || !teile[2]) return null;
  return { welt: teile[2], id: teile.slice(3).join('/') };
}

/** Karte ist vor dem Wiki verborgen (`meta.verborgen`). */
export const istVerborgen = (meta: Meta) => meta.verborgen === true;

/** Titel der Abschnitte, die nur der Spielleiter sieht (`meta.gm`). */
export const gmListe = (meta: Meta): string[] => (Array.isArray(meta.gm) ? (meta.gm as string[]) : []);

/** Markierung im Titel: „[GM]“ irgendwo oder „(GM)“ am Ende. */
const GM_MARKE = /\[GM\]|\(GM\)\s*$/i;

export const istGmAbschnitt = (meta: Meta, titel: string) =>
  !!titel && (gmListe(meta).includes(titel) || GM_MARKE.test(titel));

/** Abschnitte, die Mitspieler sehen dürfen. */
export const oeffentlicheAbschnitte = (card: Card): Abschnitt[] =>
  zerlege(card.text).filter((a) => !istGmAbschnitt(card.meta, a.titel));

/**
 * Alle Karten, wie Mitspieler sie sehen: ohne verborgene Karten, ohne GM-Abschnitte und ohne
 * Verweise (Eigenschaften, Beziehungen, Verknüpfungen) auf verborgene Karten.
 */
export function wikiKarten(cards: Card[]): Card[] {
  const resolve = buildIndex(cards);
  const geheim = (name: string) => {
    const c = resolve(name);
    return !!c && istVerborgen(c.meta);
  };
  return cards
    .filter((c) => !istVerborgen(c.meta))
    .map((c) => ({
      ...c,
      text: zusammen(oeffentlicheAbschnitte(c)),
      meta: {
        ...c.meta,
        eigenschaften: c.meta.eigenschaften?.map((e) =>
          e.art === 'verweis' && Array.isArray(e.wert) ? { ...e, wert: e.wert.filter((n) => !geheim(n)) } : e,
        ),
        beziehungen: c.meta.beziehungen?.filter((b) => !geheim(b.zu)),
        verknuepfungen: c.meta.verknuepfungen?.filter((v) => !geheim(v)),
      },
    }));
}

/**
 * Namen verknüpfter Karten in Werkzeug-Vorschauen: Karten, die vor dem Wiki verborgen sind, werden
 * nicht genannt (null); freie Namen ohne Karte bleiben stehen.
 */
export function wikiName(alle: Card[], sichtbar: Resolve) {
  const jede = buildIndex(alle);
  return (name: string): string | null => (sichtbar(name) ? name : jede(name) ? null : name);
}

/**
 * Werkzeug-Daten ohne „nur DM“ (Bildkarte, Kartenmaler): Ebenen mit `nurDm` fallen weg, ebenso jedes Objekt mit
 * `nurDm` oder auf so einer Ebene. Objekte ohne gültige Ebene zählen zur ersten (wie beim Laden der Werkzeuge).
 * Gleiche Regel auf dem Server: `ohneNurDm` in server/spieler.mjs.
 */
export function ohneNurDm<T>(daten: T): T {
  const d = daten as Record<string, unknown> | null;
  if (!d || typeof d !== 'object' || !Array.isArray(d.ebenen) || !d.ebenen.length) return daten;
  const ebenen = d.ebenen as { id?: string; nurDm?: boolean }[];
  const ids = new Set(ebenen.map((e) => e?.id));
  const dm = new Set(ebenen.filter((e) => e?.nurDm === true).map((e) => e.id));
  const geheim = (o: unknown) => {
    if (!o || typeof o !== 'object') return false;
    const x = o as { nurDm?: boolean; ebene?: string };
    if (x.nurDm === true) return true;
    if (!('ebene' in x)) return false;
    return dm.has(ids.has(x.ebene) ? x.ebene : ebenen[0]?.id);
  };
  const aus: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(d)) aus[k] = k === 'ebenen' ? ebenen.filter((e) => e?.nurDm !== true) : Array.isArray(v) ? v.filter((o) => !geheim(o)) : v;
  return aus as T;
}

/** Ein Werkzeug-Dokument, wie Mitspieler es sehen (Wiki, Export, Spieltisch). */
export const wikiDokument = (d: Dokument): Dokument => ({ ...d, daten: ohneNurDm(d.daten) });

const WIKILINK =/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

/** Markdown in sicheres HTML; [[Name]] wird zu einem echten Link (oder zu Text, wenn die Karte nicht im Wiki ist). */
export function wikiMarkdown(text: string, resolve: Resolve, href: (c: Card) => string) {
  const pre = text.replace(WIKILINK, (_m, name: string, label?: string) => {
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
