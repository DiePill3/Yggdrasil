// Geräuschquellen der Gefechtskarte (P31): Daten und Hörregeln für Browser und Server.
// Reines TypeScript mit löschbarer Typ-Syntax, Node lädt die Datei direkt. Prüffälle: `npm run pruefen:kartenfein`.
//
// Regeln:
//   – Eine laufende Quelle ist bis zu ihrer Reichweite zu hören, auf der eigenen Ebene, linear leiser mit dem Abstand
//     (Hexfelder × 5 ft). Außerhalb und auf jeder anderen Ebene ist sie stumm. Mauern und Dächer dämpfen nicht.
//   – Mehrere Ohren: die Figur, die es am lautesten hört, zählt. Dieselbe Tondatei erklingt nur einmal, so laut wie die lauteste Quelle.
import { FT_PRO_FELD, abstand, pixelZuHex } from './hex.ts';
import type { HexLayout, Punkt } from './hex.ts';
import { stockVon } from './stockwerke.ts';
import type { GkStock } from './stockwerke.ts';

export interface GkGeraeusch {
  id: string;
  /** Tondatei aus .audio; leer = noch keine gewählt (und immer leer in Daten für Spieler) */
  datei: string;
  /** Eigener Name; Spieler lesen ihn, wenn sie die Quelle sehen */
  name?: string;
  x: number;
  y: number;
  /** ft */
  reichweite: number;
  /** 0–1, an der Quelle selbst */
  lautstaerke: number;
  an: boolean;
  /** Zu hören, aber das Symbol sehen Spieler nie */
  versteckt?: boolean;
  stock?: string;
}

/** Ein hörbarer Klang: Datei (Spielleitung) bzw. Kennung (Spieler) und Lautstärke 0–1 */
export interface Klang {
  klang: string;
  laut: number;
}

export const MAX_GERAEUSCHE = 60;
/** So viele Klänge laufen höchstens gleichzeitig (die lautesten) */
export const MAX_KLAENGE = 12;
export const REICHWEITE_MAX = 1000;

const zahl = (v: unknown, std: number, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : std);

export function geraeuscheDaten(roh: unknown): GkGeraeusch[] {
  const aus: GkGeraeusch[] = [];
  const ids = new Set<string>();
  for (const g of (Array.isArray(roh) ? roh : []) as Partial<GkGeraeusch>[]) {
    if (aus.length >= MAX_GERAEUSCHE) break;
    if (!g || typeof g !== 'object' || typeof g.id !== 'string' || !/^[\w-]{1,40}$/.test(g.id) || ids.has(g.id)) continue;
    ids.add(g.id);
    aus.push({
      id: g.id,
      datei: typeof g.datei === 'string' && g.datei.length <= 250 && !/[/\\]/.test(g.datei) ? g.datei : '',
      ...(typeof g.name === 'string' && g.name ? { name: g.name.slice(0, 60) } : {}),
      x: zahl(g.x, 0, -1e5, 1e5),
      y: zahl(g.y, 0, -1e5, 1e5),
      reichweite: zahl(g.reichweite, 30, 0, REICHWEITE_MAX),
      lautstaerke: zahl(g.lautstaerke, 0.8, 0, 1),
      an: g.an !== false,
      ...(g.versteckt === true ? { versteckt: true } : {}),
      ...(typeof g.stock === 'string' && /^[\w-]{1,40}$/.test(g.stock) ? { stock: g.stock } : {}),
    });
  }
  return aus;
}

/** Lautstärke 0–1 im Abstand `ft`: an der Quelle voll, am Rand der Reichweite gerade noch zu hören, dahinter 0 */
export function lautstaerkeBei(g: Pick<GkGeraeusch, 'reichweite' | 'lautstaerke'>, ft: number): number {
  if (!(ft >= 0) || ft > g.reichweite) return 0;
  return g.lautstaerke * (1 - ft / (g.reichweite + FT_PRO_FELD));
}

type Ohr = Punkt & { stock?: string };

/** Was an den Ohren ankommt, lauteste zuerst; `ohren` null = alles in voller Stärke (Spielleitung) */
export function hoerbar(geraeusche: GkGeraeusch[], ohren: Ohr[] | null, layout: HexLayout, stockwerke: GkStock[]): Klang[] {
  const je = new Map<string, number>();
  const lagen = ohren?.map((o) => ({ h: pixelZuHex(o, layout), s: stockVon(o, stockwerke) }));
  for (const g of geraeusche) {
    if (!g.an || !g.datei) continue;
    let laut = lagen ? 0 : g.lautstaerke;
    if (lagen) {
      const h = pixelZuHex(g, layout);
      const s = stockVon(g, stockwerke);
      for (const o of lagen) if (o.s === s) laut = Math.max(laut, lautstaerkeBei(g, abstand(o.h, h) * FT_PRO_FELD));
    }
    if (laut > (je.get(g.datei) ?? 0)) je.set(g.datei, laut);
  }
  return [...je]
    .map(([klang, laut]) => ({ klang, laut }))
    .sort((a, b) => b.laut - a.laut || (a.klang < b.klang ? -1 : 1))
    .slice(0, MAX_KLAENGE);
}

/** Für Spieler: Kennung statt Dateiname, Lautstärke nur in Zehnteln, Reihenfolge ohne Bedeutung */
export const klaengeFuerSpieler = (klaenge: Klang[], kennung: (datei: string) => string): Klang[] =>
  klaenge.map((k) => ({ klang: kennung(k.klang), laut: Math.max(1, Math.round(k.laut * 10)) / 10 })).sort((a, b) => (a.klang < b.klang ? -1 : 1));
