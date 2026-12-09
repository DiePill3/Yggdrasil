// Datenmodell und kraftbasiertes Layout für den Welt-Graphen.
import type { Card, Dokument, Typ } from './types';
import type { Resolve } from './links';
import { baumDaten } from './baum';

/** Woher eine Verbindung stammt */
export type KantenQuelle = 'link' | 'verweis' | 'baum';

export const KANTEN_QUELLEN: Record<KantenQuelle, { label: string; strich?: number[] }> = {
  link: { label: '[[Links]] im Text' },
  verweis: { label: 'Verweis-Eigenschaften', strich: [6, 4] },
  baum: { label: 'Beziehungsbäume', strich: [2, 4] },
};

export const TYP_FARBEN: Record<Typ, string> = {
  charakter: '#d9734e',
  oekologie: '#5fa85a',
  ereignis: '#c9a227',
  fraktion: '#c1505f',
  gegenstand: '#8e6cc7',
  ort: '#3f8fc4',
  ueberlieferung: '#a2794e',
  spezies: '#3aa8a0',
  notiz: '#8a8f98',
};

export const typFarbe = (t: string) => TYP_FARBEN[t as Typ] ?? TYP_FARBEN.notiz;

export interface GraphKante {
  a: string;
  b: string;
  quellen: Set<KantenQuelle>;
  /** Namen der Beziehungsarten aus Beziehungsbäumen bzw. Namen der Verweis-Eigenschaften */
  beschriftungen: Set<string>;
  /** Farbe der ersten Beziehungsart (für Baum-Kanten) */
  farbe?: string;
}

export interface Netz {
  kanten: GraphKante[];
  /** Nachbarn je Karten-ID */
  nachbarn: Map<string, Set<string>>;
}

const WIKILINK = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;

/** Sammelt alle Verbindungen zwischen Karten (ungerichtet, zusammengefasst je Kartenpaar). */
export function baueNetz(cards: Card[], dokumente: Dokument[], resolve: Resolve): Netz {
  const kanten = new Map<string, GraphKante>();
  const nachbarn = new Map<string, Set<string>>(cards.map((c) => [c.id, new Set<string>()]));

  const hinzu = (vonId: string, zuName: string | undefined, quelle: KantenQuelle, beschriftung?: string, farbe?: string) => {
    if (!zuName) return;
    const ziel = resolve(zuName);
    if (!ziel || ziel.id === vonId || !nachbarn.has(vonId)) return;
    const [a, b] = vonId < ziel.id ? [vonId, ziel.id] : [ziel.id, vonId];
    const schluessel = a + '\u0000' + b;
    let k = kanten.get(schluessel);
    if (!k) {
      k = { a, b, quellen: new Set(), beschriftungen: new Set() };
      kanten.set(schluessel, k);
      nachbarn.get(a)!.add(b);
      nachbarn.get(b)!.add(a);
    }
    k.quellen.add(quelle);
    if (beschriftung) k.beschriftungen.add(beschriftung);
    if (farbe && !k.farbe) k.farbe = farbe;
  };

  for (const c of cards) {
    for (const m of c.text.matchAll(WIKILINK)) hinzu(c.id, m[1].trim(), 'link');
    for (const v of c.meta.verknuepfungen ?? []) hinzu(c.id, v, 'link');
    for (const b of c.meta.beziehungen ?? []) hinzu(c.id, b?.zu, 'verweis', b?.art);
    for (const e of c.meta.eigenschaften ?? []) {
      if (e.art !== 'verweis') continue;
      const werte = Array.isArray(e.wert) ? e.wert : e.wert ? [e.wert] : [];
      for (const n of werte) hinzu(c.id, n, 'verweis', e.name);
    }
  }

  for (const d of dokumente) {
    if (d.art !== 'beziehungsbaum') continue;
    const baum = baumDaten(d.daten);
    for (const blatt of baum.blaetter) {
      const knoten = new Map(blatt.knoten.map((k) => [k.id, k]));
      for (const k of blatt.kanten) {
        const von = knoten.get(k.von)?.karte;
        const zu = knoten.get(k.zu)?.karte;
        const vonCard = von ? resolve(von) : undefined;
        if (!vonCard || !zu) continue;
        const art = baum.arten.find((x) => x.id === k.art);
        hinzu(vonCard.id, zu, 'baum', k.beschriftung || art?.name, art?.farbe);
      }
    }
  }

  return { kanten: [...kanten.values()], nachbarn };
}

/** Alle Karten-IDs bis zu einer Entfernung von `tiefe` Schritten um `start`. */
export function umgebung(start: string, nachbarn: Map<string, Set<string>>, tiefe: number): Map<string, number> {
  const abstand = new Map<string, number>([[start, 0]]);
  let rand = [start];
  for (let s = 1; s <= tiefe && rand.length; s++) {
    const neu: string[] = [];
    for (const id of rand)
      for (const n of nachbarn.get(id) ?? [])
        if (!abstand.has(n)) {
          abstand.set(n, s);
          neu.push(n);
        }
    rand = neu;
  }
  return abstand;
}

// ---------- Kraftbasiertes Layout ----------

export interface SimKnoten {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Festgehalten (beim Ziehen) */
  fest?: boolean;
  grad: number;
}

export interface SimKante {
  a: SimKnoten;
  b: SimKnoten;
}

export class Simulation {
  knoten: SimKnoten[] = [];
  kanten: SimKante[] = [];
  /** „Temperatur“: fällt mit der Zeit, bei 0 steht das Layout */
  alpha = 1;
  private nachId = new Map<string, SimKnoten>();

  /** Übernimmt neue Knoten/Kanten; vorhandene Positionen bleiben erhalten. */
  setze(ids: string[], kanten: { a: string; b: string }[]) {
    const alt = this.nachId;
    this.nachId = new Map();
    const grad = new Map<string, number>();
    for (const k of kanten) {
      grad.set(k.a, (grad.get(k.a) ?? 0) + 1);
      grad.set(k.b, (grad.get(k.b) ?? 0) + 1);
    }
    let neue = 0;
    this.knoten = ids.map((id, i) => {
      const vorher = alt.get(id);
      const k: SimKnoten = vorher ?? {
        id,
        // Startpositionen auf einer Spirale, damit nichts übereinanderliegt
        x: Math.cos(i * 2.4) * 12 * Math.sqrt(i + 1),
        y: Math.sin(i * 2.4) * 12 * Math.sqrt(i + 1),
        vx: 0,
        vy: 0,
        grad: 0,
      };
      if (!vorher) neue++;
      k.grad = grad.get(id) ?? 0;
      this.nachId.set(id, k);
      return k;
    });
    // Neue Knoten in die Nähe eines bereits platzierten Nachbarn setzen
    for (const k of kanten) {
      const a = this.nachId.get(k.a);
      const b = this.nachId.get(k.b);
      if (!a || !b) continue;
      if (!alt.has(a.id) && alt.has(b.id)) Object.assign(a, { x: b.x + Math.random() * 40 - 20, y: b.y + Math.random() * 40 - 20 });
      if (!alt.has(b.id) && alt.has(a.id)) Object.assign(b, { x: a.x + Math.random() * 40 - 20, y: a.y + Math.random() * 40 - 20 });
    }
    this.kanten = kanten
      .map((k) => ({ a: this.nachId.get(k.a)!, b: this.nachId.get(k.b)! }))
      .filter((k) => k.a && k.b);
    this.alpha = Math.max(this.alpha, neue ? 1 : 0.3);
  }

  get(id: string) {
    return this.nachId.get(id);
  }

  /** Ein Simulationsschritt. Gibt false zurück, wenn das Layout zur Ruhe gekommen ist. */
  schritt(): boolean {
    if (this.alpha < 0.005) return false;
    const n = this.knoten;
    const alpha = this.alpha;
    const abstossung = 350;
    const federLaenge = 90;
    const federKraft = 0.3;

    // Abstoßung zwischen allen Knotenpaaren (mit Raster, damit große Welten flüssig bleiben)
    const zelle = 240;
    const raster = new Map<string, SimKnoten[]>();
    for (const k of n) {
      const s = Math.floor(k.x / zelle) + ',' + Math.floor(k.y / zelle);
      const l = raster.get(s);
      if (l) l.push(k);
      else raster.set(s, [k]);
    }
    for (const k of n) {
      const cx = Math.floor(k.x / zelle);
      const cy = Math.floor(k.y / zelle);
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++) {
          const l = raster.get(cx + dx + ',' + (cy + dy));
          if (!l) continue;
          for (const o of l) {
            if (o === k) continue;
            let x = k.x - o.x;
            let y = k.y - o.y;
            let d2 = x * x + y * y;
            if (d2 < 0.01) {
              x = Math.random() - 0.5;
              y = Math.random() - 0.5;
              d2 = 0.25;
            }
            const f = (abstossung * alpha) / d2;
            k.vx += x * f * 0.5;
            k.vy += y * f * 0.5;
          }
        }
    }

    // Federn entlang der Kanten
    for (const { a, b } of this.kanten) {
      const x = b.x - a.x;
      const y = b.y - a.y;
      const d = Math.sqrt(x * x + y * y) || 1;
      const soll = federLaenge + 6 * Math.sqrt(a.grad + b.grad);
      const f = ((d - soll) / d) * federKraft * alpha;
      const ga = b.grad / (a.grad + b.grad || 1);
      const gb = 1 - ga;
      a.vx += x * f * ga;
      a.vy += y * f * ga;
      b.vx -= x * f * gb;
      b.vy -= y * f * gb;
    }

    // Leichter Zug zur Mitte (hält unverbundene Teile zusammen)
    for (const k of n) {
      k.vx -= k.x * 0.02 * alpha;
      k.vy -= k.y * 0.02 * alpha;
    }

    for (const k of n) {
      if (k.fest) {
        k.vx = k.vy = 0;
        continue;
      }
      k.vx *= 0.6;
      k.vy *= 0.6;
      const v = Math.hypot(k.vx, k.vy);
      if (v > 40) {
        k.vx *= 40 / v;
        k.vy *= 40 / v;
      }
      k.x += k.vx;
      k.y += k.vy;
    }
    this.alpha *= 0.978;
    return true;
  }
}
