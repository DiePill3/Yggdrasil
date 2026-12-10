// Datenmodell und Hilfsfunktionen für den Beziehungsbaum.

export type LinienStil = 'durchgezogen' | 'gestrichelt' | 'gepunktet';

export interface BeziehungsArt {
  id: string;
  name: string;
  farbe: string;
  stil: LinienStil;
  /** Gerichtet: „A ist <Art> von B“, wird als Pfeil gezeichnet und bestimmt die Ebenen beim Anordnen */
  gerichtet: boolean;
}

export type KnotenArt = 'person' | 'notiz' | 'text';

export interface Knoten {
  id: string;
  art: KnotenArt;
  x: number;
  y: number;
  /** Titel einer Karte (bei Personen) */
  karte?: string;
  /** Freier Name, wenn keine Karte verknüpft ist */
  name?: string;
  text?: string;
  farbe?: string;
  schlagworte?: string[];
}

export interface Kante {
  id: string;
  von: string;
  zu: string;
  art: string;
  beschriftung?: string;
}

export interface Blatt {
  id: string;
  name: string;
  knoten: Knoten[];
  kanten: Kante[];
}

export interface BaumDaten {
  arten: BeziehungsArt[];
  blaetter: Blatt[];
}

export const neueId = () => Math.random().toString(36).slice(2, 10);

const art = (name: string, farbe: string, stil: LinienStil = 'durchgezogen', gerichtet = false): BeziehungsArt => ({
  id: neueId(),
  name,
  farbe,
  stil,
  gerichtet,
});

export interface BaumVorlage {
  id: string;
  name: string;
  icon: string;
  arten: () => BeziehungsArt[];
}

const BLAU = '#4f8fe0';
const ROT = '#e0566b';
const GRUEN = '#3fae7a';
const GOLD = '#d7a33c';
const LILA = '#9a6be0';
const GRAU = '#8a8f98';

export const BAUM_VORLAGEN: BaumVorlage[] = [
  {
    id: 'familie',
    name: 'Familie',
    icon: '🏠',
    arten: () => [
      art('Elternteil', BLAU, 'durchgezogen', true),
      art('Partner', ROT),
      art('Ex', ROT, 'gestrichelt'),
      art('Geschwister', GRUEN),
      art('Halbgeschwister', GRUEN, 'gestrichelt'),
      art('Adoptiert', BLAU, 'gestrichelt', true),
      art('Stiefelternteil', BLAU, 'gepunktet', true),
    ],
  },
  {
    id: 'kampagne',
    name: 'Kampagne',
    icon: '🎲',
    arten: () => [
      art('Verbündet', GRUEN),
      art('Feind', ROT),
      art('Rivale', ROT, 'gestrichelt'),
      art('Auftraggeber von', GOLD, 'durchgezogen', true),
      art('Arbeitet für', GOLD, 'gestrichelt', true),
      art('Verheiratet', LILA),
      art('Kennt', GRAU, 'gepunktet'),
    ],
  },
  {
    id: 'unternehmen',
    name: 'Handelshaus / Gilde',
    icon: '🏛️',
    arten: () => [
      art('Vorgesetzter von', GOLD, 'durchgezogen', true),
      art('Kollege', GRUEN),
      art('Mentor von', BLAU, 'gestrichelt', true),
      art('Geschäftspartner', LILA),
      art('Konkurrent', ROT, 'gestrichelt'),
    ],
  },
  {
    id: 'militaer',
    name: 'Militär',
    icon: '⚔️',
    arten: () => [
      art('Befehlshaber von', GOLD, 'durchgezogen', true),
      art('Kamerad', GRUEN),
      art('Ausbilder von', BLAU, 'gestrichelt', true),
      art('Rivale', ROT, 'gestrichelt'),
    ],
  },
  {
    id: 'hof',
    name: 'Königshof',
    icon: '👑',
    arten: () => [
      art('Lehnsherr von', GOLD, 'durchgezogen', true),
      art('Erbe von', BLAU, 'gestrichelt', true),
      art('Gemahl', ROT),
      art('Berater von', LILA, 'gestrichelt', true),
      art('Intrigiert gegen', ROT, 'gepunktet', true),
    ],
  },
  { id: 'leer', name: 'Leer starten', icon: '➕', arten: () => [art('Beziehung', GRAU)] },
];

export function neuerBaum(arten: BeziehungsArt[]): BaumDaten {
  return { arten, blaetter: [{ id: neueId(), name: 'Haupt', knoten: [], kanten: [] }] };
}

/** Stellt sicher, dass geladene Daten vollständig sind. */
export function baumDaten(roh: unknown): BaumDaten {
  const d = (roh ?? {}) as Partial<BaumDaten>;
  const blaetter = Array.isArray(d.blaetter) && d.blaetter.length ? d.blaetter : [{ id: neueId(), name: 'Haupt', knoten: [], kanten: [] }];
  return {
    arten: Array.isArray(d.arten) ? d.arten : [],
    blaetter: blaetter.map((b) => ({ ...b, knoten: b.knoten ?? [], kanten: b.kanten ?? [] })),
  };
}

export const STRICH: Record<LinienStil, string | undefined> = {
  durchgezogen: undefined,
  gestrichelt: '8 5',
  gepunktet: '2 5',
};

export const knotenName = (k: Knoten) => k.karte || k.name || (k.art === 'person' ? 'Unbenannt' : '');

export const KNOTEN_GROESSE: Record<KnotenArt, { b: number; h: number }> = {
  person: { b: 170, h: 56 },
  notiz: { b: 180, h: 90 },
  text: { b: 200, h: 30 },
};

/**
 * Freie Stelle für einen neuen Knoten: Beginnt bei `wunsch` (linke obere Ecke) und sucht in Ringen
 * eines Rasters ringsum die nächstgelegene Stelle, die keinen vorhandenen Knoten berührt.
 */
export function freiePosition(knoten: Knoten[], art: KnotenArt, wunsch: { x: number; y: number }) {
  const g = KNOTEN_GROESSE[art];
  const luft = 24;
  const frei = (x: number, y: number) =>
    knoten.every((k) => {
      const o = KNOTEN_GROESSE[k.art];
      return x + g.b + luft <= k.x || k.x + o.b + luft <= x || y + g.h + luft <= k.y || k.y + o.h + luft <= y;
    });
  const sx = g.b + luft;
  const sy = g.h + luft;
  for (let r = 0; r <= 30; r++) {
    const ringe: { x: number; y: number; d: number }[] = [];
    for (let i = -r; i <= r; i++)
      for (let j = -r; j <= r; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        // Abstand in Pixeln, waagerecht bevorzugt (Personen stehen eher nebeneinander), rechts vor links
        ringe.push({ x: wunsch.x + i * sx, y: wunsch.y + j * sy, d: Math.hypot(i * sx, j * sy * 3) - (i > 0 ? 1 : 0) });
      }
    ringe.sort((a, b) => a.d - b.d);
    for (const p of ringe) if (frei(p.x, p.y)) return { x: Math.round(p.x), y: Math.round(p.y) };
  }
  return { x: Math.round(wunsch.x), y: Math.round(wunsch.y) };
}

/**
 * Ordnet die Knoten eines Blatts in Ebenen an: Gerichtete Beziehungen (z. B. Elternteil → Kind)
 * bestimmen die Ebene, ungerichtete (z. B. Partner) ziehen Knoten auf dieselbe Ebene.
 */
export function anordnen(blatt: Blatt, arten: BeziehungsArt[]): Blatt {
  const gerichtet = new Set(arten.filter((a) => a.gerichtet).map((a) => a.id));
  const personen = blatt.knoten.filter((k) => k.art === 'person');
  if (!personen.length) return blatt;
  const ebene = new Map<string, number>(personen.map((k) => [k.id, 0]));

  // Ebenen per wiederholter Lockerung bestimmen (verträgt auch Zyklen)
  for (let runde = 0; runde < personen.length + 2; runde++) {
    let geaendert = false;
    for (const k of blatt.kanten) {
      if (!ebene.has(k.von) || !ebene.has(k.zu)) continue;
      const ev = ebene.get(k.von)!;
      const ez = ebene.get(k.zu)!;
      if (gerichtet.has(k.art)) {
        if (ez < ev + 1 && ev + 1 < personen.length + 1) {
          ebene.set(k.zu, ev + 1);
          geaendert = true;
        }
      } else if (ev !== ez) {
        const m = Math.max(ev, ez);
        ebene.set(k.von, m);
        ebene.set(k.zu, m);
        geaendert = true;
      }
    }
    if (!geaendert) break;
  }

  // Innerhalb einer Ebene: verbundene Personen nebeneinander
  const nachEbene = new Map<number, string[]>();
  const besucht = new Set<string>();
  const nachbarn = (id: string) =>
    blatt.kanten.filter((k) => !gerichtet.has(k.art) && (k.von === id || k.zu === id)).map((k) => (k.von === id ? k.zu : k.von));
  for (const p of personen) {
    if (besucht.has(p.id)) continue;
    const stapel = [p.id];
    while (stapel.length) {
      const id = stapel.shift()!;
      if (besucht.has(id) || !ebene.has(id)) continue;
      besucht.add(id);
      const e = ebene.get(id)!;
      nachEbene.set(e, [...(nachEbene.get(e) ?? []), id]);
      stapel.push(...nachbarn(id).filter((n) => ebene.get(n) === e));
    }
  }

  const { b, h } = KNOTEN_GROESSE.person;
  const pos = new Map<string, { x: number; y: number }>();
  for (const [e, ids] of nachEbene) {
    const breite = ids.length * (b + 40) - 40;
    ids.forEach((id, i) => pos.set(id, { x: -breite / 2 + i * (b + 40), y: e * (h + 90) }));
  }
  return { ...blatt, knoten: blatt.knoten.map((k) => (pos.has(k.id) ? { ...k, ...pos.get(k.id)! } : k)) };
}

export interface BaumBezug {
  baumId: string;
  baumTitel: string;
  art: BeziehungsArt;
  andere: string;
  /** true: die Karte ist „von“ der Beziehung (z. B. „Elternteil von X“) */
  vonSeite: boolean;
}

/** Alle Beziehungen aus Beziehungsbäumen, an denen eine Karte (über ihren Titel) beteiligt ist. */
export function bezuegeFuerKarte(
  titel: string,
  baeume: { id: string; titel: string; daten: BaumDaten }[],
  gleich: (a: string, b: string) => boolean,
): BaumBezug[] {
  const out: BaumBezug[] = [];
  for (const baum of baeume) {
    for (const blatt of baum.daten.blaetter) {
      const knoten = new Map(blatt.knoten.map((k) => [k.id, k]));
      for (const k of blatt.kanten) {
        const von = knoten.get(k.von);
        const zu = knoten.get(k.zu);
        const art = baum.daten.arten.find((a) => a.id === k.art);
        if (!von || !zu || !art) continue;
        if (von.karte && gleich(von.karte, titel)) out.push({ baumId: baum.id, baumTitel: baum.titel, art, andere: knotenName(zu), vonSeite: true });
        if (zu.karte && gleich(zu.karte, titel)) out.push({ baumId: baum.id, baumTitel: baum.titel, art, andere: knotenName(von), vonSeite: false });
      }
    }
  }
  return out;
}
