// Kartentabelle (P30), nur Rechnen: Spalten, Werte, Sortieren, Filtern. Oberfläche: components/Kartentabelle.tsx.
import type { Card, Eigenschaft } from './types';
import { falte, kartePasst } from './suche.ts';
import { fuerSpielerVerborgen } from './sichtbarkeit.mjs';

export interface Spalte {
  id: string;
  label: string;
}

const norm = (s: string) => s.trim().toLowerCase();
export const eigVon = (c: Card, name: string): Eigenschaft | undefined => (c.meta.eigenschaften ?? []).find((e) => norm(String(e.name ?? '')) === norm(name));

const FEST: Spalte[] = [
  { id: 'untertyp', label: 'Untertyp' },
  { id: 'tags', label: 'Tags' },
  { id: 'aliase', label: 'Andere Namen' },
  { id: 'ordner', label: 'Ordner' },
  { id: 'sicht', label: 'Für Spieler' },
];

/** Namen aller Eigenschaften dieser Karten, die häufigsten zuerst (Groß-/Kleinschreibung gilt als gleich) */
export function eigenschaftNamen(cards: Card[]): string[] {
  const zahl = new Map<string, { name: string; n: number }>();
  for (const c of cards)
    for (const e of c.meta.eigenschaften ?? []) {
      const name = String(e.name ?? '').trim();
      if (!name) continue;
      const da = zahl.get(norm(name));
      if (da) da.n++;
      else zahl.set(norm(name), { name, n: 1 });
    }
  return [...zahl.values()].sort((a, b) => b.n - a.n).map((x) => x.name);
}

/** Alle wählbaren Spalten; der Titel steht immer vorn und gehört nicht dazu */
export const spaltenFuer = (cards: Card[]): Spalte[] => [...FEST, ...eigenschaftNamen(cards).map((name) => ({ id: 'e:' + norm(name), label: name }))];

export const spaltenVorgabe = (alle: Spalte[]) => ['untertyp', 'tags', ...alle.filter((s) => s.id.startsWith('e:')).slice(0, 4).map((s) => s.id), 'sicht'];

/** Werte einer Zelle; Tags und Verweise können mehrere sein */
export function werte(c: Card, spalte: string): string[] {
  const roh = (() => {
    switch (spalte) {
      case 'titel':
        return [c.meta.titel];
      case 'untertyp':
        return [c.meta.untertyp];
      case 'tags':
        return c.meta.tags ?? [];
      case 'aliase':
        return c.meta.aliase ?? [];
      case 'ordner':
        return [c.ordner];
      case 'sicht':
        return [fuerSpielerVerborgen(c.meta) ? 'verborgen' : 'sichtbar'];
      default: {
        const w = eigVon(c, spalte.slice(2))?.wert;
        return Array.isArray(w) ? w : [w];
      }
    }
  })();
  return roh.map((x) => String(x ?? '').trim()).filter(Boolean);
}

/** Auswahl „ohne Angabe“ in einem Spaltenfilter */
export const LEER = '(leer)';

export interface Filter {
  /** Genau dieser Wert (Auswahlliste) oder Teil des Textes (Eingabefeld) */
  wert: string;
  genau: boolean;
}

export function filtern(cards: Card[], suche: string, filter: Record<string, Filter | undefined>): Card[] {
  const aktiv = Object.entries(filter).filter((f): f is [string, Filter] => !!f[1]?.wert.trim());
  return cards.filter(
    (c) =>
      kartePasst(c, suche) &&
      aktiv.every(([spalte, f]) => {
        const w = werte(c, spalte);
        if (f.wert.trim() === LEER) return !w.length;
        return f.genau ? w.includes(f.wert) : falte(w.join(', ')).includes(falte(f.wert.trim()));
      }),
  );
}

const alsZahl = (s: string) => (/^[+-]?\d+(?:[.,]\d+)?$/.test(s) ? Number(s.replace(',', '.')) : NaN);

/** Sortiert: Zahlen nach Größe, Text nach deutscher Ordnung; Karten ohne Angabe stehen immer am Ende */
export function sortieren(cards: Card[], spalte: string, ab: boolean): Card[] {
  const titel = (a: Card, b: Card) => a.meta.titel.localeCompare(b.meta.titel, 'de', { numeric: true });
  return cards
    .map((c) => ({ c, w: werte(c, spalte).join(', ') }))
    .sort((a, b) => {
      if (!a.w || !b.w) return a.w ? -1 : b.w ? 1 : titel(a.c, b.c);
      const [x, y] = [alsZahl(a.w), alsZahl(b.w)];
      // Zahlen vor Text, damit die Ordnung auch bei gemischten Angaben eindeutig bleibt
      const v = Number.isNaN(x) !== Number.isNaN(y) ? (Number.isNaN(x) ? 1 : -1) : Number.isNaN(x) ? a.w.localeCompare(b.w, 'de', { numeric: true }) : x - y;
      return (ab ? -v : v) || titel(a.c, b.c);
    })
    .map((x) => x.c);
}
