/**
 * Datenmodell und Rechenregeln für die 5e-Werkzeuge (Charakterbogen und Wertblock).
 * Nur Spielmechanik (Formeln, Tabellen) – keine Texte aus fremden Quellen.
 */

export type Attr = 'st' | 'ge' | 'ko' | 'in' | 'we' | 'ch';

export const ATTRIBUTE: { id: Attr; kurz: string; name: string }[] = [
  { id: 'st', kurz: 'ST', name: 'Stärke' },
  { id: 'ge', kurz: 'GE', name: 'Geschicklichkeit' },
  { id: 'ko', kurz: 'KO', name: 'Konstitution' },
  { id: 'in', kurz: 'IN', name: 'Intelligenz' },
  { id: 'we', kurz: 'WE', name: 'Weisheit' },
  { id: 'ch', kurz: 'CH', name: 'Charisma' },
];

export const attrKurz = (a: Attr | '') => ATTRIBUTE.find((x) => x.id === a)?.kurz ?? '–';

export const FERTIGKEITEN: { id: string; name: string; attr: Attr }[] = [
  { id: 'akrobatik', name: 'Akrobatik', attr: 'ge' },
  { id: 'arkane', name: 'Arkane Kunde', attr: 'in' },
  { id: 'athletik', name: 'Athletik', attr: 'st' },
  { id: 'auftreten', name: 'Auftreten', attr: 'ch' },
  { id: 'einschuechtern', name: 'Einschüchtern', attr: 'ch' },
  { id: 'fingerfertigkeit', name: 'Fingerfertigkeit', attr: 'ge' },
  { id: 'geschichte', name: 'Geschichte', attr: 'in' },
  { id: 'heilkunde', name: 'Heilkunde', attr: 'we' },
  { id: 'heimlichkeit', name: 'Heimlichkeit', attr: 'ge' },
  { id: 'tiere', name: 'Mit Tieren umgehen', attr: 'we' },
  { id: 'motiv', name: 'Motiv erkennen', attr: 'we' },
  { id: 'nachforschungen', name: 'Nachforschungen', attr: 'in' },
  { id: 'naturkunde', name: 'Naturkunde', attr: 'in' },
  { id: 'religion', name: 'Religion', attr: 'in' },
  { id: 'taeuschen', name: 'Täuschen', attr: 'ch' },
  { id: 'ueberleben', name: 'Überlebenskunst', attr: 'we' },
  { id: 'ueberzeugen', name: 'Überzeugen', attr: 'ch' },
  { id: 'wahrnehmung', name: 'Wahrnehmung', attr: 'we' },
];

/** 0 = ungeübt, 1 = geübt, 2 = Expertise (doppelter Übungsbonus) */
export type Uebung = 0 | 1 | 2;

export type Attributwerte = Record<Attr, number>;

// ---------- Rechenregeln ----------

export const modifikator = (wert: number) => Math.floor((wert - 10) / 2);
export const mitVorzeichen = (n: number) => (n >= 0 ? '+' + n : '−' + Math.abs(n));
export const uebungsbonusFuerStufe = (stufe: number) => 2 + Math.floor((Math.min(20, Math.max(1, stufe || 1)) - 1) / 4);

/** Herausforderungsgrad als Zahl (z. B. „1/4“ → 0,25) */
export function hgZahl(hg: string): number {
  const t = hg.trim().replace(',', '.');
  const bruch = t.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (bruch) return Number(bruch[1]) / Number(bruch[2] || 1);
  const n = Number(t);
  return Number.isFinite(n) ? n : 0;
}

export const uebungsbonusFuerHg = (hg: string) => {
  const z = hgZahl(hg);
  return z < 5 ? 2 : 2 + Math.ceil((Math.min(30, z) - 4) / 4);
};

const EP_NACH_HG: Record<string, number> = {
  '0': 10, '0.125': 25, '0.25': 50, '0.5': 100, '1': 200, '2': 450, '3': 700, '4': 1100, '5': 1800,
  '6': 2300, '7': 2900, '8': 3900, '9': 5000, '10': 5900, '11': 7200, '12': 8400, '13': 10000,
  '14': 11500, '15': 13000, '16': 15000, '17': 18000, '18': 20000, '19': 22000, '20': 25000,
  '21': 33000, '22': 41000, '23': 50000, '24': 62000, '25': 75000, '26': 90000, '27': 105000,
  '28': 120000, '29': 135000, '30': 155000,
};
export const epFuerHg = (hg: string): number | undefined => EP_NACH_HG[String(hgZahl(hg))];

export const HG_STUFEN = ['0', '1/8', '1/4', '1/2', ...Array.from({ length: 30 }, (_, i) => String(i + 1))];

/** Durchschnitt einer Würfelformel wie „4W8+8“ oder „2d6 - 1“ (abgerundet); undefined, wenn nicht lesbar */
export function wuerfelSchnitt(formel: string): number | undefined {
  const t = formel.replace(/\s+/g, '').toLowerCase();
  if (!t) return undefined;
  let summe = 0;
  for (const teil of t.match(/[+-]?[^+-]+/g) ?? []) {
    const vz = teil.startsWith('-') ? -1 : 1;
    const ohne = teil.replace(/^[+-]/, '');
    const w = ohne.match(/^(\d*)[wd](\d+)$/);
    if (w) summe += vz * (Number(w[1] || 1) * (Number(w[2]) + 1)) / 2;
    else if (/^\d+$/.test(ohne)) summe += vz * Number(ohne);
    else return undefined;
  }
  return Math.floor(summe);
}

export const neueId = () => Math.random().toString(36).slice(2, 10);

const zahl = (v: unknown, std: number) => (typeof v === 'number' && Number.isFinite(v) ? v : std);
const text = (v: unknown, std = '') => (typeof v === 'string' ? v : std);
const liste = <T,>(v: unknown, f: (x: Record<string, unknown>) => T): T[] =>
  Array.isArray(v) ? v.filter((x) => x && typeof x === 'object').map((x) => f(x as Record<string, unknown>)) : [];

function attributwerte(v: unknown): Attributwerte {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return Object.fromEntries(ATTRIBUTE.map((a) => [a.id, zahl(o[a.id], 10)])) as Attributwerte;
}
function uebungen(v: unknown): Record<string, Uebung> {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const r: Record<string, Uebung> = {};
  for (const f of FERTIGKEITEN) if (o[f.id] === 1 || o[f.id] === 2) r[f.id] = o[f.id] as Uebung;
  return r;
}
const attrListe = (v: unknown): Attr[] =>
  Array.isArray(v) ? (v.filter((a) => ATTRIBUTE.some((x) => x.id === a)) as Attr[]) : [];
const attrOderLeer = (v: unknown): Attr | '' => (ATTRIBUTE.some((x) => x.id === v) ? (v as Attr) : '');

// ---------- Charakterbogen ----------

export interface Angriff {
  id: string;
  name: string;
  attribut: Attr | '';
  geuebt: boolean;
  /** zusätzlicher Bonus auf Treffer (z. B. magische Waffe) */
  bonus: number;
  schaden: string;
  /** Attributsmodifikator zum Schaden addieren */
  schadenMod: boolean;
  notiz: string;
}

export interface Zauber {
  id: string;
  grad: number;
  name: string;
  vorbereitet: boolean;
  notiz: string;
  /** ID des Zaubers in der Bibliothek (P8), z. B. „fireball“ – für Zielen/Würfe (P15) */
  bibliothek?: string;
}

export interface Gegenstand {
  id: string;
  name: string;
  anzahl: number;
  gewicht: string;
  notiz: string;
}

export interface Charakterbogen {
  karte: string;
  name: string;
  klasse: string;
  stufe: number;
  volk: string;
  hintergrund: string;
  gesinnung: string;
  ep: number;
  attribute: Attributwerte;
  rettungswuerfe: Attr[];
  fertigkeiten: Record<string, Uebung>;
  /** leer = aus der Stufe berechnet */
  uebungsbonus: number | null;
  rk: number;
  initiativeBonus: number;
  bewegung: string;
  tpMax: number;
  tpAktuell: number;
  tpTemp: number;
  trefferwuerfel: string;
  todesErfolge: number;
  todesFehlschlaege: number;
  inspiration: boolean;
  angriffe: Angriff[];
  zauberAttribut: Attr | '';
  zauberplaetze: { max: number; verbraucht: number }[];
  zauber: Zauber[];
  ausruestung: Gegenstand[];
  muenzen: { kp: number; sp: number; ep: number; gm: number; pm: number };
  uebungenSprachen: string;
  merkmale: string;
  notizen: string;
}

export function charakterbogen(v: unknown): Charakterbogen {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const m = (o.muenzen && typeof o.muenzen === 'object' ? o.muenzen : {}) as Record<string, unknown>;
  const plaetze = Array.isArray(o.zauberplaetze) ? o.zauberplaetze : [];
  return {
    karte: text(o.karte),
    name: text(o.name),
    klasse: text(o.klasse),
    stufe: zahl(o.stufe, 1),
    volk: text(o.volk),
    hintergrund: text(o.hintergrund),
    gesinnung: text(o.gesinnung),
    ep: zahl(o.ep, 0),
    attribute: attributwerte(o.attribute),
    rettungswuerfe: attrListe(o.rettungswuerfe),
    fertigkeiten: uebungen(o.fertigkeiten),
    uebungsbonus: typeof o.uebungsbonus === 'number' ? o.uebungsbonus : null,
    rk: zahl(o.rk, 10),
    initiativeBonus: zahl(o.initiativeBonus, 0),
    bewegung: text(o.bewegung, '9 m'),
    tpMax: zahl(o.tpMax, 8),
    tpAktuell: zahl(o.tpAktuell, zahl(o.tpMax, 8)),
    tpTemp: zahl(o.tpTemp, 0),
    trefferwuerfel: text(o.trefferwuerfel, '1W8'),
    todesErfolge: zahl(o.todesErfolge, 0),
    todesFehlschlaege: zahl(o.todesFehlschlaege, 0),
    inspiration: o.inspiration === true,
    angriffe: liste(o.angriffe, (a) => ({
      id: text(a.id) || neueId(),
      name: text(a.name),
      attribut: attrOderLeer(a.attribut),
      geuebt: a.geuebt !== false,
      bonus: zahl(a.bonus, 0),
      schaden: text(a.schaden),
      schadenMod: a.schadenMod !== false,
      notiz: text(a.notiz),
    })),
    zauberAttribut: attrOderLeer(o.zauberAttribut),
    zauberplaetze: Array.from({ length: 9 }, (_, i) => {
      const p = (plaetze[i] && typeof plaetze[i] === 'object' ? plaetze[i] : {}) as Record<string, unknown>;
      return { max: zahl(p.max, 0), verbraucht: zahl(p.verbraucht, 0) };
    }),
    zauber: liste(o.zauber, (z) => ({
      id: text(z.id) || neueId(),
      grad: zahl(z.grad, 0),
      name: text(z.name),
      vorbereitet: z.vorbereitet === true,
      notiz: text(z.notiz),
      ...(text(z.bibliothek) ? { bibliothek: text(z.bibliothek) } : {}),
    })),
    ausruestung: liste(o.ausruestung, (g) => ({
      id: text(g.id) || neueId(),
      name: text(g.name),
      anzahl: zahl(g.anzahl, 1),
      gewicht: text(g.gewicht),
      notiz: text(g.notiz),
    })),
    muenzen: { kp: zahl(m.kp, 0), sp: zahl(m.sp, 0), ep: zahl(m.ep, 0), gm: zahl(m.gm, 0), pm: zahl(m.pm, 0) },
    uebungenSprachen: text(o.uebungenSprachen),
    merkmale: text(o.merkmale),
    notizen: text(o.notizen),
  };
}

/** Alle automatisch berechneten Werte eines Charakterbogens */
export function bogenWerte(b: Charakterbogen) {
  const ub = b.uebungsbonus ?? uebungsbonusFuerStufe(b.stufe);
  const mod = Object.fromEntries(ATTRIBUTE.map((a) => [a.id, modifikator(b.attribute[a.id])])) as Record<Attr, number>;
  const rettung = Object.fromEntries(
    ATTRIBUTE.map((a) => [a.id, mod[a.id] + (b.rettungswuerfe.includes(a.id) ? ub : 0)]),
  ) as Record<Attr, number>;
  const fertigkeit = Object.fromEntries(
    FERTIGKEITEN.map((f) => [f.id, mod[f.attr] + (b.fertigkeiten[f.id] ?? 0) * ub]),
  ) as Record<string, number>;
  const zm = b.zauberAttribut ? mod[b.zauberAttribut] : undefined;
  return {
    ub,
    mod,
    rettung,
    fertigkeit,
    passivWahrnehmung: 10 + fertigkeit.wahrnehmung,
    passivMotiv: 10 + fertigkeit.motiv,
    passivNachforschung: 10 + fertigkeit.nachforschungen,
    initiative: mod.ge + b.initiativeBonus,
    zauberSg: zm === undefined ? undefined : 8 + ub + zm,
    zauberAngriff: zm === undefined ? undefined : ub + zm,
    angriff: (a: Angriff) => ({
      treffer: (a.attribut ? mod[a.attribut] : 0) + (a.geuebt ? ub : 0) + a.bonus,
      schaden: schadenText(a.schaden, a.schadenMod && a.attribut ? mod[a.attribut] : 0),
    }),
  };
}

function schadenText(schaden: string, mod: number) {
  const s = schaden.trim();
  if (!s || !mod) return s;
  // Modifikator direkt hinter die Würfelangabe setzen: „1W8 Hieb“ → „1W8+3 Hieb“
  const m = s.match(/^(\d*[wWdD]\d+)(.*)$/);
  return m ? `${m[1]}${mod > 0 ? '+' : '−'}${Math.abs(mod)}${m[2]}` : `${s} (${mitVorzeichen(mod)})`;
}

// ---------- Wertblock ----------

/** Angriff eines Wertblock-Eintrags, maschinenlesbar (Bibliothek P8, später Würfe/Zielen P6/P15). Reichweiten in ft. */
export interface WertAngriff {
  art: 'nah' | 'fern' | 'nahfern';
  bonus: number;
  reichweite?: number;
  fern?: number;
  fernMax?: number;
  schaden?: string;
}

export interface WertEintrag {
  id: string;
  name: string;
  text: string;
  angriff?: WertAngriff;
}

export interface Wertblock {
  karte: string;
  name: string;
  groesse: string;
  kreaturtyp: string;
  gesinnung: string;
  rk: number;
  rkText: string;
  tpFormel: string;
  /** leer = Durchschnitt der Formel */
  tp: number | null;
  bewegung: string;
  /** Initiativebonus; leer = GE-Modifikator */
  initiative: number | null;
  attribute: Attributwerte;
  rettungswuerfe: Attr[];
  fertigkeiten: Record<string, Uebung>;
  anfaelligkeiten: string;
  resistenzen: string;
  immunitaeten: string;
  zustandsimmunitaeten: string;
  sinne: string;
  sprachen: string;
  hg: string;
  merkmale: WertEintrag[];
  aktionen: WertEintrag[];
  bonusaktionen: WertEintrag[];
  reaktionen: WertEintrag[];
  legendaerAnzahl: number;
  legendaerText: string;
  legendaer: WertEintrag[];
  beschreibung: string;
  /** Herkunft aus der Bibliothek (P8), z. B. „srd:goblin-warrior“; leer = eigener Wertblock */
  bibliothek: string;
}

function wertAngriff(v: unknown): WertAngriff | undefined {
  const a = (v && typeof v === 'object' ? v : null) as Record<string, unknown> | null;
  if (!a || !['nah', 'fern', 'nahfern'].includes(a.art as string) || typeof a.bonus !== 'number') return undefined;
  const ft = (x: unknown) => (typeof x === 'number' && x > 0 ? x : undefined);
  const r: WertAngriff = { art: a.art as WertAngriff['art'], bonus: a.bonus };
  if (ft(a.reichweite)) r.reichweite = ft(a.reichweite);
  if (ft(a.fern)) r.fern = ft(a.fern);
  if (ft(a.fernMax)) r.fernMax = ft(a.fernMax);
  if (text(a.schaden)) r.schaden = text(a.schaden);
  return r;
}

const eintraege = (v: unknown) =>
  liste(v, (e) => {
    const angriff = wertAngriff(e.angriff);
    return { id: text(e.id) || neueId(), name: text(e.name), text: text(e.text), ...(angriff ? { angriff } : {}) };
  });

export function wertblock(v: unknown): Wertblock {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return {
    karte: text(o.karte),
    name: text(o.name),
    groesse: text(o.groesse, 'Mittelgroß'),
    kreaturtyp: text(o.kreaturtyp, 'Humanoide'),
    gesinnung: text(o.gesinnung, 'neutral'),
    rk: zahl(o.rk, 12),
    rkText: text(o.rkText),
    tpFormel: text(o.tpFormel, '3W8'),
    tp: typeof o.tp === 'number' ? o.tp : null,
    bewegung: text(o.bewegung, '9 m'),
    initiative: typeof o.initiative === 'number' && Number.isFinite(o.initiative) ? o.initiative : null,
    attribute: attributwerte(o.attribute),
    rettungswuerfe: attrListe(o.rettungswuerfe),
    fertigkeiten: uebungen(o.fertigkeiten),
    anfaelligkeiten: text(o.anfaelligkeiten),
    resistenzen: text(o.resistenzen),
    immunitaeten: text(o.immunitaeten),
    zustandsimmunitaeten: text(o.zustandsimmunitaeten),
    sinne: text(o.sinne),
    sprachen: text(o.sprachen),
    hg: text(o.hg, '1'),
    merkmale: eintraege(o.merkmale),
    aktionen: eintraege(o.aktionen),
    bonusaktionen: eintraege(o.bonusaktionen),
    reaktionen: eintraege(o.reaktionen),
    legendaerAnzahl: zahl(o.legendaerAnzahl, 3),
    legendaerText: text(o.legendaerText),
    legendaer: eintraege(o.legendaer),
    beschreibung: text(o.beschreibung),
    bibliothek: text(o.bibliothek),
  };
}

export function blockWerte(w: Wertblock) {
  const ub = uebungsbonusFuerHg(w.hg);
  const mod = Object.fromEntries(ATTRIBUTE.map((a) => [a.id, modifikator(w.attribute[a.id])])) as Record<Attr, number>;
  const rettung = ATTRIBUTE.filter((a) => w.rettungswuerfe.includes(a.id)).map((a) => ({
    ...a,
    wert: mod[a.id] + ub,
  }));
  const fertigkeiten = FERTIGKEITEN.filter((f) => w.fertigkeiten[f.id]).map((f) => ({
    ...f,
    wert: mod[f.attr] + (w.fertigkeiten[f.id] ?? 0) * ub,
  }));
  const wahrnehmung = mod.we + (w.fertigkeiten.wahrnehmung ?? 0) * ub;
  const tpSchnitt = wuerfelSchnitt(w.tpFormel);
  return {
    ub,
    mod,
    rettung,
    fertigkeiten,
    passivWahrnehmung: 10 + wahrnehmung,
    tp: w.tp ?? tpSchnitt ?? 0,
    tpSchnitt,
    initiative: w.initiative ?? mod.ge,
    ep: epFuerHg(w.hg),
  };
}

/**
 * Ersetzt Platzhalter in Aktionstexten durch berechnete Werte:
 * {ANG:ST} → Angriffsbonus mit Stärke (+Übungsbonus), {MOD:GE} → Modifikator,
 * {SG:KO} → Rettungswurf-SG (8 + ÜB + Mod), {ÜB} → Übungsbonus,
 * {SCH:2W6+ST} → „10 (2W6 + 3)“ (Durchschnitt mit eingesetztem Modifikator).
 */
export function platzhalterErsetzen(text: string, mod: Record<Attr, number>, ub: number) {
  const attr = (k: string) => ATTRIBUTE.find((a) => a.kurz === k.toUpperCase())?.id;
  return text
    .replace(/\{SCH:([^}]+)\}/gi, (ganz, formel: string) => {
      const eingesetzt = formel
        .replace(/\s+/g, '')
        .replace(/([+-]?)(ST|GE|KO|IN|WE|CH)\b/gi, (_t, vz: string, k: string) => {
          const n = (vz === '-' ? -1 : 1) * mod[attr(k)!];
          return n < 0 ? String(n) : '+' + n;
        })
        .replace(/^\+/, '');
      const schnitt = wuerfelSchnitt(eingesetzt);
      if (schnitt === undefined) return ganz;
      const anzeige = eingesetzt
        .replace(/[+-]0(?!\d)/g, '')
        .replace(/\+/g, ' + ')
        .replace(/-/g, ' − ');
      return `${Math.max(1, schnitt)} (${anzeige})`;
    })
    .replace(/\{(ANG|MOD|SG):(ST|GE|KO|IN|WE|CH)\}|\{ÜB\}/gi, (ganz, art: string | undefined, k: string | undefined) => {
    if (!art || !k) return mitVorzeichen(ub);
    const a = attr(k);
    if (!a) return ganz;
    const A = art.toUpperCase();
    if (A === 'ANG') return mitVorzeichen(mod[a] + ub);
    if (A === 'MOD') return mitVorzeichen(mod[a]);
    return String(8 + ub + mod[a]);
  });
}
