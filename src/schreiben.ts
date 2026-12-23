// Schreibhilfen im Karteneditor (P30), nur Rechnen mit Text: wann „/“ und „@“ ihr Menü öffnen, was eingesetzt wird und wie aus
// markiertem Text eine Karte wird. Oberfläche: components/{Schreibfeld,AlsKarteDialog}.tsx, Prüffälle `npm run pruefen:schreiben`.
import type { Card } from './types';
import { falte } from './suche.ts';
import { zerlege } from './sichtbarkeit.mjs';

// ---------- Auslöser ----------

export interface Ausloeser {
  art: 'block' | 'karte';
  /** Stelle des „/“ bzw. „@“ */
  von: number;
  /** Was dahinter schon getippt ist */
  suche: string;
}

/** Steht die Stelle in einem ```-Block oder in `Code`? Dort bleibt alles wörtlich. */
export function imCode(text: string, pos: number): boolean {
  const zeilen = text.slice(0, pos).split('\n');
  const letzte = zeilen.pop()!;
  let zaun = '';
  for (const z of zeilen) {
    const m = /^\s*(```|~~~)/.exec(z);
    if (m) zaun = !zaun ? m[1] : zaun === m[1] ? '' : zaun;
  }
  return !!zaun || (letzte.match(/`/g)?.length ?? 0) % 2 === 1;
}

const SUCHE_MAX = 40;

/**
 * Öffnet die Schreibmarke gerade ein Menü? „/“ nur am Zeilenanfang oder nach einem Leerzeichen und nur, solange Buchstaben
 * folgen („und/oder“, „https://…“, „1/2“, „/pfad/datei“ stören nicht). „@“ auch nach Klammer oder Anführungszeichen, aber nie
 * mitten in einem Wort (E-Mail-Adressen); der Name dahinter darf Leerzeichen enthalten.
 */
export function ausloeserFinden(text: string, pos: number): Ausloeser | null {
  const anfang = Math.max(text.lastIndexOf('\n', pos - 1) + 1, pos - SUCHE_MAX - 1);
  const stueck = text.slice(anfang, pos);
  const zeilenanfang = anfang === 0 || text[anfang - 1] === '\n';
  const treffer = /(^|\s)\/(\p{L}*)$/u.exec(stueck) ?? /(^|[\s([„“"'‚‘«»*_>])@((?:[\p{L}\p{N}][\p{L}\p{N}\p{M}'’., -]*)?)$/u.exec(stueck);
  if (!treffer) return null;
  if (!treffer[1] && !zeilenanfang) return null;
  const von = anfang + treffer.index + treffer[1].length;
  if (imCode(text, von)) return null;
  return { art: text[von] === '/' ? 'block' : 'karte', von, suche: treffer[2] };
}

// ---------- Verlinken ----------

/** Zeichen, mit denen [[Name]] nicht mehr funktioniert */
const LINK_STOERT = /[[\]|\n]/;
export const verlinkbar = (name: string) => !!name.trim() && name.length <= 300 && !LINK_STOERT.test(name);

/** [[Titel]] oder [[Titel|Anzeige]] */
export const linkText = (titel: string, anzeige?: string) => (anzeige && anzeige !== titel && verlinkbar(anzeige) ? `[[${titel}|${anzeige}]]` : `[[${titel}]]`);

export interface KartenVorschlag {
  card: Card;
  /** gefundener Alias, wenn es nicht der Titel ist */
  alias?: string;
  link: string;
}

/**
 * Vorschläge für „@…“ aus Titeln und Aliasnamen. Nur Namen, die wirklich zu dieser Karte führen: Bei doppelten Titeln gewinnt
 * in `resolve` eine Karte, die andere wird über einen Alias verlinkt oder nicht angeboten.
 */
export function kartenVorschlagen(cards: Card[], resolve: (name: string) => Card | undefined, suche: string, max = 8): KartenVorschlag[] {
  const q = falte(suche).replace(/\s+/g, ' ');
  // Nach einem Leerzeichen gilt es nur weiter als Name, wenn wirklich einer so weitergeht („@Ilse kommt“, „@Ilse “ + Enter)
  const streng = /\s/.test(suche);
  const out: (KartenVorschlag & { rang: number })[] = [];
  const rang = (name: string): number | undefined => {
    const n = falte(name);
    if (!q) return 2;
    if (n === q) return 0;
    if (n.startsWith(q)) return 1;
    const i = n.indexOf(q);
    if (i < 0) return undefined;
    return /[\p{L}\p{N}]/u.test(n[i - 1]) ? (streng ? undefined : 3) : 2;
  };
  for (const card of cards) {
    const titel = card.meta.titel;
    const fuehrtHin = (name: string) => verlinkbar(name) && resolve(name)?.id === card.id;
    const ziel = [titel, ...(card.meta.aliase ?? [])].find(fuehrtHin);
    if (!ziel) continue;
    let bester: { rang: number; alias?: string } | undefined;
    const t = rang(titel);
    if (t !== undefined) bester = { rang: t };
    if (q) {
      for (const alias of card.meta.aliase ?? []) {
        const r = rang(String(alias));
        if (r !== undefined && r + 0.5 < (bester?.rang ?? 9)) bester = { rang: r + 0.5, alias: String(alias) };
      }
    }
    if (bester) out.push({ card, rang: bester.rang, link: linkText(ziel, bester.alias), ...(bester.alias ? { alias: bester.alias } : {}) });
  }
  return out
    .sort((a, b) => a.rang - b.rang || a.card.meta.titel.length - b.card.meta.titel.length || a.card.meta.titel.localeCompare(b.card.meta.titel, 'de'))
    .slice(0, max)
    .map(({ rang: _r, ...v }) => v);
}

// ---------- Einsetzen ----------

/** Eine einzelne Ersetzung im Text und wo die Schreibmarke danach steht */
export interface Ersatz {
  von: number;
  bis: number;
  text: string;
  marke: number;
}

/** Kürzeste Ersetzung, die `alt` in `neu` verwandelt: So bleibt es im Textfeld ein einziger Schritt für Strg+Z. */
export function kleinsterErsatz(alt: string, neu: string, marke: number): Ersatz {
  const kurz = Math.min(alt.length, neu.length);
  let a = 0;
  while (a < kurz && alt[a] === neu[a]) a++;
  let e = 0;
  while (e < kurz - a && alt[alt.length - 1 - e] === neu[neu.length - 1 - e]) e++;
  return { von: a, bis: alt.length - e, text: neu.slice(a, neu.length - e), marke };
}

export const einsetzen = (text: string, e: Ersatz) => text.slice(0, e.von) + e.text + text.slice(e.bis);

/** Setzt einen Block als eigenen Absatz hinter die Zeile mit der Schreibmarke (ohne Marke: ans Ende). */
export function blockErsatz(text: string, block: string, pos?: number): Ersatz {
  // Kästen lassen sich nicht schachteln: Ein neuer kommt hinter den, in dem die Schreibmarke steht
  const kasten = pos !== undefined && block.startsWith(':::') ? kaesten(text).find((k) => k.von <= pos! && pos! <= k.bis) : undefined;
  if (kasten) pos = kasten.bis;
  const zeilenende = pos === undefined ? -1 : text.indexOf('\n', pos);
  const ende = zeilenende < 0 ? text.length : zeilenende;
  const vor = text.slice(0, ende).trimEnd();
  const nach = text.slice(ende).trimStart();
  return kleinsterErsatz(text, [vor, block, nach].filter(Boolean).join('\n\n'), (vor ? vor.length + 2 : 0) + block.length);
}

/** Wie `blockErsatz`, nimmt dabei das getippte „/wort“ mit weg */
export function blockStattAusloeser(text: string, a: Ausloeser, block: string): Ersatz {
  const ohne = text.slice(0, a.von) + text.slice(a.von + 1 + a.suche.length);
  const e = blockErsatz(ohne, block, a.von);
  return kleinsterErsatz(text, einsetzen(ohne, e), e.marke);
}

// ---------- Markierten Text als Karte anlegen ----------

export interface Markierung {
  von: number;
  bis: number;
  text: string;
}

/** Ränder ohne Leerraum: Der Abstand zum übrigen Text bleibt stehen. */
export function markierungVon(text: string, von: number, bis: number): Markierung | null {
  while (von < bis && /\s/.test(text[von])) von++;
  while (bis > von && /\s/.test(text[bis - 1])) bis--;
  return bis > von ? { von, bis, text: text.slice(von, bis) } : null;
}

const KASTEN_AUF = /^\s*:::(notiz|tipp|warnung|zitat|spoiler)\b/;
const KASTEN_ZU = /^\s*:::\s*$/;

interface Bereich {
  von: number;
  bis: number;
}

/** Hinweis- und Spoilerkästen mit ihren Grenzen; `innen` ist der Text zwischen Kopfzeile und „:::“. */
function kaesten(text: string): (Bereich & { art: string; innen: Bereich })[] {
  const out: (Bereich & { art: string; innen: Bereich })[] = [];
  let offen: { art: string; von: number; innen: number } | null = null;
  let start = 0;
  let zaun = false;
  for (const zeile of text.split('\n')) {
    const ende = start + zeile.length;
    if (/^\s*(```|~~~)/.test(zeile)) zaun = !zaun;
    const auf = zaun ? null : KASTEN_AUF.exec(zeile);
    if (offen && !zaun && KASTEN_ZU.test(zeile)) {
      out.push({ art: offen.art, von: offen.von, bis: ende, innen: { von: offen.innen, bis: start } });
      offen = null;
    } else if (!offen && auf) offen = { art: auf[1], von: start, innen: ende + 1 };
    start = ende + 1;
  }
  if (offen) out.push({ art: offen.art, von: offen.von, bis: text.length, innen: { von: offen.innen, bis: text.length } });
  return out;
}

const getrennt = (m: Bereich, b: Bereich) => m.bis <= b.von || m.von >= b.bis;
const enthaelt = (aussen: Bereich, innen: Bereich) => aussen.von <= innen.von && innen.bis <= aussen.bis;

/** Warum sich diese Markierung nicht herauslösen lässt (sonst null): Sie darf keinen Link, Kasten oder Codeblock zerschneiden. */
export function markierungGrund(text: string, m: Markierung): string | null {
  if (imCode(text, m.von) || imCode(text, m.bis)) return 'Die Markierung liegt in einem Codeblock oder schneidet ihn an.';
  for (const t of text.matchAll(/\[\[[^\]\n]{1,620}\]\]|\{\{[^}\n]{1,2000}\}\}/g)) {
    const b = { von: t.index, bis: t.index + t[0].length };
    if (!getrennt(m, b) && !enthaelt(m, b)) return 'Die Markierung schneidet einen Link oder Block an. Bitte ganz oder gar nicht markieren.';
  }
  if (kaesten(text).some((k) => !getrennt(m, k) && !enthaelt(m, k) && !enthaelt(k.innen, m))) return 'Die Markierung schneidet einen Kasten an. Bitte den ganzen Kasten oder nur Text darin markieren.';
  return null;
}

/** Liegt die Markierung in einem Spoiler? Ohne den Kasten wäre der Text sofort lesbar. */
export const inSpoiler = (text: string, m: Markierung) => kaesten(text).some((k) => k.art === 'spoiler' && enthaelt(k.innen, m));

const TITEL_MAX = 80;

/** Vorschlag für den Titel: erste Zeile ohne Auszeichnung, höchstens der erste Satz */
export function titelVorschlag(text: string): string {
  const zeile = text.split('\n').map((z) => z.trim()).find((z) => z && !KASTEN_AUF.test(z) && !z.startsWith('{{')) ?? '';
  const glatt = zeile
    .slice(0, 400)
    .replace(/\[\[([^\]|]{1,300})(?:\|([^\]]{1,300}))?\]\]/g, (_m, n: string, a?: string) => a ?? n)
    .replace(/^(?:#{1,6}|>|[-*+]|\d{1,3}\.)\s+/, '')
    .replace(/\*{1,3}|~~|`|__|[[\]|]/g, '')
    .trim();
  const satz = /^(.{3,}?)[.!?:](?:\s|$)/.exec(glatt)?.[1] ?? glatt;
  if (satz.length <= TITEL_MAX) return satz;
  const luecke = satz.lastIndexOf(' ', TITEL_MAX);
  return satz.slice(0, luecke > 20 ? luecke : TITEL_MAX);
}

/** Karte mit gleichem Namen (Titel oder Alias, ohne Rücksicht auf Akzente und Groß/Klein) */
export function gleicherName(cards: Card[], titel: string): Card | undefined {
  const t = falte(titel.trim());
  return t ? (cards.find((c) => falte(c.meta.titel.trim()) === t) ?? cards.find((c) => (c.meta.aliase ?? []).some((a) => falte(String(a).trim()) === t))) : undefined;
}

/** Überschriften im Text, die in der alten Karte nur für die Spielleitung waren, bleiben es */
export const gmMitnehmen = (text: string, gm: string[]) => zerlege(text).map((a) => a.titel).filter((t) => t && gm.includes(t));

/** Text durch den Link ersetzen – nur wenn er noch genau dort oder genau einmal woanders steht, sonst null. */
export function markierungErsetzen(text: string, m: Markierung, link: string): Ersatz | null {
  let von = m.von;
  if (text.slice(m.von, m.bis) !== m.text) {
    von = text.indexOf(m.text);
    if (von < 0 || text.indexOf(m.text, von + 1) >= 0) return null;
  }
  return { von, bis: von + m.text.length, text: link, marke: von + link.length };
}
