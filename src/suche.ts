// Suche über Karten und Werkzeuge (P30): für Befehlspalette, Seitenleiste, Wiki und Spieltisch. Unabhängig von Groß-/Kleinschreibung,
// Akzenten und Umlauten; „muehle“ und „muhle“ finden „Mühle“. Gesucht wird in dem, was man auch lesen kann: Klartext statt Markdown.
//
// Was Spieler sehen dürfen, entscheidet nicht diese Datei. Sie bekommt nur Karten, die schon durch `sichtbareKarten`
// (sichtbarkeit.mjs) gegangen sind. Mit `spieler: true` fehlt zusätzlich alles, was die Seite zwar enthält, aber nicht zeigt:
// der Inhalt von Spoilern und die Ziele von [[Name|Anzeige]].
import type { Card, Dokument } from './types';
import { DOK_ARTEN, typInfo } from './types.ts';
import { zerlegeBloecke } from './bloecke.ts';
import { istGmAbschnitt, zerlege } from './sichtbarkeit.mjs';
import { wikilinkNamen, wikilinksErsetzen } from './wikilinks.ts';

// ---------- Text vergleichbar machen ----------

const SONDER: Record<string, string> = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', đ: 'd', ð: 'd', ł: 'l', þ: 'th', ı: 'i', ς: 'σ', '’': "'", '‘': "'", ʼ: "'", '‐': '-', '‑': '-', '–': '-' };

/** Klein, ohne Akzente und Umlautpunkte, ß → ss. Zeichen für Zeichen dasselbe wie am Stück (darauf baut `markieren`). */
export const falte = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[ßæœøđðłþıς’‘ʼ‐‑–]/g, (z) => SONDER[z]);

/** Ein Suchwort in allen Schreibweisen, die als gleich gelten */
type Wort = string[];

/** Zerlegt eine Eingabe in Wörter; jedes kennt auch die Schreibweise mit ae/oe/ue bzw. ohne. */
export function suchWoerter(eingabe: string): Wort[] {
  return eingabe
    .normalize('NFC')
    .split(/\s+/)
    .filter(Boolean)
    .map((roh) => {
      const glatt = falte(roh);
      const lang = falte(roh.toLowerCase().replace(/[äöü]/g, (z) => ({ ä: 'ae', ö: 'oe', ü: 'ue' })[z]!));
      const kurz = glatt.replace(/([aou])e/g, '$1');
      return [...new Set([glatt, lang, ...(kurz.length >= 3 ? [kurz] : [])])].filter(Boolean);
    })
    .filter((w) => w.length);
}

const steckt = (heu: string, w: Wort) => w.some((v) => heu.includes(v));
const alle = (heu: string, woerter: Wort[]) => woerter.every((w) => steckt(heu, w));

export interface TextTeil {
  text: string;
  treffer: boolean;
}

/** Teilt `text` so auf, dass gefundene Stellen hervorgehoben werden können. */
export function markieren(text: string, woerter: Wort[]): TextTeil[] {
  let gefaltet = '';
  const ort: number[] = [];
  let i = 0;
  for (const z of text) {
    const f = falte(z);
    for (let k = 0; k < f.length; k++) ort.push(i);
    gefaltet += f;
    i += z.length;
  }
  ort.push(text.length);
  const an = new Uint8Array(text.length);
  for (const v of woerter.flat()) {
    for (let p = gefaltet.indexOf(v); p >= 0; p = gefaltet.indexOf(v, p + v.length)) an.fill(1, ort[p], Math.max(ort[p + v.length], ort[p + v.length - 1] + 1));
  }
  const out: TextTeil[] = [];
  for (let a = 0; a < text.length; ) {
    let b = a + 1;
    while (b < text.length && an[b] === an[a]) b++;
    out.push({ text: text.slice(a, b), treffer: an[a] === 1 });
    a = b;
  }
  return out;
}

// ---------- Markdown zu Klartext ----------

/** Der lesbare Text eines Abschnitts. `spoiler: false` lässt den Inhalt von Spoilern weg (nur ihr Titel bleibt). */
export function klartext(md: string, { spoiler = true } = {}, tiefe = 0): string {
  // Schachteln geht nur ein paar Ebenen: böswillig tiefer Text darf die Suche nicht zum Absturz bringen (P28)
  if (tiefe > 5) return spoiler ? ohneAuszeichnung(md) : '';
  return zerlegeBloecke(md)
    .map((t) => {
      if (t.art === 'dok') return '';
      if (t.art === 'medien') return t.text;
      if (t.art === 'hinweis') return [t.titel, klartext(t.text, { spoiler }, tiefe + 1)].filter(Boolean).join('\n');
      if (t.art === 'spoiler') return [t.titel, spoiler ? klartext(t.text, { spoiler }, tiefe + 1) : ''].filter(Boolean).join('\n');
      return ohneAuszeichnung(t.text);
    })
    .filter(Boolean)
    .join('\n');
}

// Alle Muster mit fester Obergrenze: Kartentext kann beliebig aussehen und die Laufzeit soll nur mitwachsen (P28)
const ohneAuszeichnung = (text: string) =>
  wikilinksErsetzen(text.replace(/<!--[\s\S]*?(?:-->|$)/g, ''), (name, anzeige) => (anzeige ?? name).trim())
    .replace(/<\/?[a-z][^<>\n]{0,300}>/gi, '')
    .replace(/!?\[([^\][\n]{0,300})\]\([^()\n]{0,500}\)/g, '$1')
    .replace(/^[ \t]{0,20}(?:#{1,6}[ \t]|>[ \t]?|[-*+][ \t]|\|?[ \t]*:?-{3,}[-:| \t]{0,300}$)/gm, '')
    .replace(/\*{1,3}|~~|`{1,3}|__/g, '')
    .replace(/[ \t]*\|[ \t]*/g, ' ')
    .trim();

// ---------- Index ----------

interface Feld {
  /** Überschrift des Abschnitts bzw. Name der Angabe */
  titel: string;
  text: string;
  /** Abschnitt nur für die Spielleitung */
  gm?: boolean;
  gefaltet: string;
}

interface Eintrag {
  titel: string;
  aliase: { name: string; gefaltet: string }[];
  felder: Feld[];
  /** Alles zusammen, für „kommt jedes Wort irgendwo vor?“ */
  alles: string;
}

const cache = { leitung: new WeakMap<Card, Eintrag>(), spieler: new WeakMap<Card, Eintrag>() };

const texte = (w: unknown): string[] => (Array.isArray(w) ? w.flatMap(texte) : w === null || w === undefined || typeof w === 'object' ? [] : [String(w)]);

function eintrag(c: Card, spieler: boolean): Eintrag {
  const speicher = spieler ? cache.spieler : cache.leitung;
  const da = speicher.get(c);
  if (da) return da;
  const m = c.meta;
  const feld = (titel: string, text: string, gm?: boolean): Feld => ({ titel, text, gefaltet: falte(`${titel}\n${text}`), ...(gm ? { gm } : {}) });
  const liste = (w: unknown) => (Array.isArray(w) ? w : []).filter((x) => x && typeof x === 'object') as Record<string, unknown>[];
  const felder: Feld[] = [
    feld('Art', [m.untertyp, typInfo(m.typ).label].filter(Boolean).join(' · ')),
    feld('Tags', texte(m.tags).join(', ')),
    ...liste(m.eigenschaften).map((e) => feld(String(e.name ?? ''), texte(e.wert).join(', '))),
    ...liste(m.beziehungen).map((b) => feld('Beziehung', `${b.art ?? ''} ${b.zu ?? ''}`)),
    feld('Verknüpft', texte(m.verknuepfungen).join(', ')),
    ...liste(m.ziele).map((z) => feld('Ziel', texte(z.text).join(' '))),
    ...liste(m.spuren).map((s) => feld('Spur', texte(s.text).join(' '))),
    ...zerlege(c.text).map((a) => feld(a.titel, klartext(a.text, { spoiler: !spieler }), istGmAbschnitt(m, a.titel))),
  ].filter((f) => f.text || f.titel);
  const titel = falte(String(m.titel ?? ''));
  const aliase = texte(m.aliase).map((name) => ({ name, gefaltet: falte(name) }));
  const alles = [titel, ...aliase.map((a) => a.gefaltet), ...felder.map((f) => f.gefaltet), ...(spieler ? [] : [falte(wikilinkNamen(c.text).join('\n'))])].join('\n');
  const neu = { titel, aliase, felder, alles };
  speicher.set(c, neu);
  return neu;
}

/** Kommen alle Wörter irgendwo in der Karte vor? (Seitenleiste, Wiki) */
export function kartePasst(c: Card, eingabe: string, { spieler = false } = {}): boolean {
  const woerter = suchWoerter(eingabe);
  return !woerter.length || alle(eintrag(c, spieler).alles, woerter);
}

/** Werkzeuge findet man über Titel und Art; ihr Inhalt wird nicht durchsucht. */
export function dokPasst(d: Dokument, eingabe: string): boolean {
  const woerter = suchWoerter(eingabe);
  return !woerter.length || alle(falte(`${d.titel}\n${DOK_ARTEN[d.art]?.label ?? ''}`), woerter);
}

// ---------- Suchen mit Rang und Ausschnitt ----------

export interface Fund {
  /** Abschnitt oder Angabe, in der die Stelle steht; leer = Einleitung */
  ort: string;
  gm: boolean;
  teile: TextTeil[];
}

export interface KartenTreffer {
  card: Card;
  titel: TextTeil[];
  /** Name, über den die Karte gefunden wurde, wenn es nicht der Titel ist */
  alias?: string;
  fund?: Fund;
}

const VORHER = 40;
const LAENGE = 170;

/** Ausschnitt um die erste Fundstelle, an Wortgrenzen geschnitten */
function ausschnitt(text: string, woerter: Wort[]): TextTeil[] {
  const eng = text.replace(/\s+/g, ' ').trim();
  // Lange Texte erst grob eingrenzen, damit nicht alles einzeln gefaltet wird
  let start = 0;
  for (const t of markieren(eng, woerter)) {
    if (t.treffer) break;
    start += t.text.length;
  }
  if (start >= eng.length) start = 0;
  let von = Math.max(0, start - VORHER);
  if (von > 0) {
    const luecke = eng.indexOf(' ', von);
    von = luecke >= 0 && luecke < start ? luecke + 1 : von;
  }
  let bis = Math.min(eng.length, von + LAENGE);
  if (bis < eng.length) {
    const luecke = eng.lastIndexOf(' ', bis);
    if (luecke > start + 10) bis = luecke;
  }
  return markieren((von > 0 ? '… ' : '') + eng.slice(von, bis) + (bis < eng.length ? ' …' : ''), woerter);
}

/** Rang eines Namens: 0 gleich, 1 fängt so an, 2 alle Wörter am Wortanfang, 3 alle Wörter irgendwo; sonst undefined */
function namensRang(name: string, ganz: Wort, woerter: Wort[]): number | undefined {
  if (ganz.includes(name)) return 0;
  if (ganz.some((g) => name.startsWith(g))) return 1;
  if (!alle(name, woerter)) return undefined;
  return woerter.every((w) => w.some((v) => name.startsWith(v) || new RegExp(`[^\\p{L}\\p{N}]${v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u').test(name))) ? 2 : 3;
}

/** Beste Karten zuerst: Name vor Alias vor Fund im Text. */
export function kartenSuchen(cards: Card[], eingabe: string, { spieler = false, max = 30 } = {}): KartenTreffer[] {
  const woerter = suchWoerter(eingabe);
  if (!woerter.length) return [];
  const ganz = [...new Set([0, 1, 2].map((i) => woerter.map((w) => w[Math.min(i, w.length - 1)]).join(' ')))];
  const gefunden: { card: Card; rang: number; alias?: string }[] = [];
  for (const card of cards) {
    const e = eintrag(card, spieler);
    if (!alle(e.alles, woerter)) continue;
    let rang = namensRang(e.titel, ganz, woerter) ?? 9;
    let alias: string | undefined;
    if (rang > 3)
      for (const a of e.aliase) {
        const r = namensRang(a.gefaltet, ganz, woerter);
        if (r !== undefined && r + 0.5 < rang) [rang, alias] = [r + 0.5, a.name];
      }
    if (rang === 9) rang = 9 - woerter.filter((w) => steckt(e.titel, w)).length / woerter.length;
    gefunden.push({ card, rang, alias });
  }
  return gefunden
    .sort((a, b) => a.rang - b.rang || a.card.meta.titel.localeCompare(b.card.meta.titel, 'de'))
    .slice(0, max)
    .map(({ card, rang, alias }) => {
      const treffer: KartenTreffer = { card, titel: markieren(card.meta.titel, woerter), ...(alias ? { alias } : {}) };
      if (rang < 5) return treffer;
      let bestes: Feld | undefined;
      let zahl = 0;
      for (const f of eintrag(card, spieler).felder) {
        const n = woerter.filter((w) => steckt(f.gefaltet, w)).length;
        if (n > zahl) [bestes, zahl] = [f, n];
      }
      if (bestes) treffer.fund = { ort: bestes.titel, gm: !!bestes.gm, teile: ausschnitt(bestes.text, woerter) };
      return treffer;
    });
}

// ---------- Befehle ----------

/** Passt der Name eines Befehls? Jedes Wort muss vorkommen; am Wortanfang zählt mehr. Reihenfolge sonst wie übergeben. */
export function namenSuchen<T extends { label: string; worte?: string }>(liste: T[], eingabe: string): T[] {
  const woerter = suchWoerter(eingabe);
  if (!woerter.length) return liste;
  return liste
    .map((b, i) => {
      const name = falte(b.label);
      const rang = namensRang(name, [falte(eingabe.trim())], woerter) ?? (alle(`${name} ${falte(b.worte ?? '')}`, woerter) ? 4 : 9);
      return { b, i, rang };
    })
    .filter((x) => x.rang < 9)
    .sort((a, b) => a.rang - b.rang || a.i - b.i)
    .map((x) => x.b);
}
