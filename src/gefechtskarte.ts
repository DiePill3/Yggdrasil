// Datenmodell der Gefechtskarte (N7): Hexfeld-Raster (ein Feld = 5 ft) mit Stempeln auf Ebenen.
// Sicht der Spielfiguren (N10): Figuren, Lichtquellen, Grundhelligkeit, Sicht an/aus und erkundete Felder;
// die Berechnung steht in sicht.ts, Wände/Türen kommen aus den Stempeln (`stempelArt(art).blockiert`) und den Mauern (P22, mauern.ts).
// Zauberflächen (P4): `flaechen`/`flaechenWeg`, Regeln in flaechen.mjs, Felder in messen.ts.
import { kartenLayout, kartenMasse } from './hex.ts';
import type { HexLayout } from './hex.ts';
import { stempelArt } from './stempel.ts';
import { bogenSicht, lichtArt } from './sicht.ts';
import type { Auge, Grundlicht, Lichtquelle, SichtKarte } from './sicht.ts';
import { kampfDaten, kampfMischen } from './kampf.ts';
import type { KampfDaten, KampfTeilnehmer } from './kampf.ts';
import { dingIds, markenDaten, markenMischen } from './marken.mjs';
import type { Marken } from './marken.mjs';
import { flaechenDaten, flaechenMischen, wegDaten } from './flaechen.mjs';
import type { Flaeche, FlaechenWeg } from './flaechen.mjs';
import { mauernDaten, mauernMischen, sperrStrecken } from './mauern.ts';
import type { GkMauer } from './mauern.ts';
import type { Strecke } from './sicht.ts';
import { BODEN_ARTEN, bodenKachelnDaten } from './bodenkacheln.ts';
import type { BodenArt } from './bodenkacheln.ts';
import { ERKUNDET, daecherDaten, durchscheinenDaten, stockwerkeDaten, treppenDaten } from './stockwerke.ts';
import type { Durchscheinen, GkDach, GkStock, GkTreppe } from './stockwerke.ts';
import { geraeuscheDaten } from './geraeusche.ts';
import type { GkGeraeusch, Klang } from './geraeusche.ts';

/** Mitte → Ecke eines Feldes in Bildpunkten bei Zoom 1 (Feldbreite ≈ 52 px = 5 ft) */
export const HEX_GROESSE = 30;
export const LAYOUT: HexLayout = kartenLayout(HEX_GROESSE);
/** Bildpunkte je Feld (Kante zu Kante) */
export const FELD_PX = HEX_GROESSE * Math.sqrt(3);

export interface GkEbene {
  id: string;
  name: string;
  sichtbar: boolean;
  /** Spieler, Wiki und „PNG für Spieler“ sehen die Ebene nicht (gefiltert durch `ohneNurDm`) */
  nurDm?: boolean;
}

export interface GkStempel {
  id: string;
  /** Katalog-ID aus stempel.ts oder „eigen:<id>“ für hochgeladene Stempel */
  art: string;
  /** Mittelpunkt in Bildpunkten bei Zoom 1 */
  x: number;
  y: number;
  /** Grad, im Editor in 60°-Schritten */
  drehung: number;
  /** Faktor auf die Grundgröße */
  skala: number;
  ebene: string;
  /** Beschriftung (z. B. „Goblin 2“), bei Gegnern in der Scheibe */
  name?: string;
  farbe?: string;
  /** Tür offen (N10: offene Türen blockieren nicht) */
  offen?: boolean;
  nurDm?: boolean;
  /** Gegner-Marker (P2): Dok-ID eines verknüpften 5e-Wertblocks (Initiative, TP) */
  wertblock?: string;
  /** Stockwerk (P12); fehlt = erste Ebene */
  stock?: string;
}

/** Hochgeladene Stempel-Vorlage (Bild in .bilder) */
export interface GkEigenerStempel {
  id: string;
  name: string;
  bild: string;
  /** Grundgröße in Feldern */
  b: number;
  h: number;
}

export interface GefechtsDaten {
  /** Größe in Feldern (Spalten × Zeilen) */
  breite: number;
  hoehe: number;
  boden: string;
  raster: boolean;
  ebenen: GkEbene[];
  stempel: GkStempel[];
  eigene: GkEigenerStempel[];
  /** Spielfiguren (N10) */
  figuren: GkFigur[];
  /** Ausgeblendete Spielfiguren (P35): nicht auf der Karte, bis sie zurückgeholt werden; Regeln in spielerfiguren.ts */
  abwesend: GkFigur[];
  /** Startbereich (P35): dort setzt der Server fehlende Spielerfiguren; fehlt = sinnvoller freier Platz */
  start?: GkStart;
  /** Lichtquellen auf der Karte (N10) */
  lichter: GkLicht[];
  /** Geräuschquellen (P31); Hörregeln in geraeusche.ts */
  geraeusche: GkGeraeusch[];
  grundlicht: Grundlicht;
  /** Sicht der Figuren aktiv: Spieler sehen nur, was ihre Figur sieht */
  sicht: boolean;
  /** Schon gesehene Felder („q,r“), grau sichtbar */
  erkundet: string[];
  /** Zähler fürs Zurücksetzen: Server und Editor vereinigen `erkundet` nur bei gleichem Stand */
  erkundetStand: number;
  /** Kampfleiste (P2); fehlt = kein Kampf */
  kampf?: KampfDaten;
  /** Figuren-Schnellmenü (P3): Zustände, Höhe, Haltung je Figur- bzw. Stempel-ID */
  marken: Record<string, Marken>;
  /** Zauberflächen (P4), bleiben liegen, bis sie entfernt werden */
  flaechen: Flaeche[];
  /** Entfernte Flächen { id: Zeitpunkt } – damit das Zusammenführen sie nicht zurückbringt */
  flaechenWeg: FlaechenWeg;
  /** Frei gezeichnete Mauern, Türen, Fenster (P22); alte Wand-/Türstempel wirken daneben weiter */
  mauern: GkMauer[];
  /** Mauern schirmen Zauberflächen ab: Felder ohne Sichtlinie vom Ursprung zählen nicht (P22) */
  mauernFlaechen: boolean;
  /** Gemalte Bodenfelder { "q,r": Bodenart } über dem Grundboden (P21) */
  bodenKacheln: Record<string, BodenArt>;
  /** Deckkraft des Hexrasters 0,04–0,6; fehlt = nach Grafikstufe (P21) */
  rasterDeckkraft?: number;
  /** Stockwerke (P12): erste = Grundebene (Boden oben in den Daten); Regeln in stockwerke.ts */
  stockwerke: GkStock[];
  /** Treppen, Leitern, Falltüren zwischen zwei Ebenen */
  treppen: GkTreppe[];
  /** Dächer: verdecken das Innere, bis eine eigene Figur darunter steht */
  daecher: GkDach[];
  /** Wer die Ebene darunter blass durchscheinen sieht */
  durchscheinen: Durchscheinen;
  /** Nur in einer Ansicht (`aufStock`): die gezeigte Ebene */
  stockAnsicht?: string;
  /** Nur in gefilterten Daten für Spieler (P24, spielersicht.ts): fertig berechnete Sicht; nie gespeichert */
  spielersicht?: SpielerSicht;
}

/** Was ein Spieler gerade sieht (P24): berechnet der Server, der Browser zeichnet daraus den Nebel */
export interface SpielerSicht {
  /** Je Ebene mit eigener Figur: hell/dämmrig gesehene Felder „q,r“ und offene Dächer */
  ebenen: Record<string, { hell: string[]; daemmrig: string[]; daecherOffen: string[] }>;
  /** Was die Figuren des Spielers gerade hören (P31): Kennungen statt Dateinamen; nur vom Server */
  klaenge?: Klang[];
}

/** Spielfigur (N10): Position in Bildpunkten (Feldmitte), Größe in Feldern */
export interface GkFigur {
  id: string;
  name: string;
  x: number;
  y: number;
  /** 1 = klein/mittel, 2 = groß, 3 = riesig, 4 = gigantisch */
  groesse: number;
  farbe: string;
  /** Bild aus .bilder, rund zugeschnitten */
  bild?: string;
  /** ID des Spielers, der die Figur ziehen darf */
  spieler?: string;
  /** Dok-ID eines verknüpften 5e-Charakterbogens */
  bogen?: string;
  /** Dunkelsicht in ft; fehlt = aus dem Bogen (sonst keine) */
  dunkelsicht?: number;
  /** Getragenes Licht: LICHT_ARTEN-ID oder „keins“; fehlt = aus dem Bogen (sonst keins) */
  licht?: string;
  /** Zeitpunkt der letzten Bewegung (ms): beim Abgleich mit dem Server gewinnt die neuere Position */
  t?: number;
  /** Stockwerk (P12); fehlt = erste Ebene. Wechselt mit der Position (gleiches `t`) */
  stock?: string;
  /** Vom Server verwaltet (P35): automatisch eingetragene Werte ('' = nichts), `weg` = ausgeblendet, weil der Spieler fehlt */
  auto?: { name?: string; bild?: string; bogen?: string; weg?: boolean };
  /** Nur in `abwesend` (P35): Platz in der Zugfolge für die Rückkehr */
  pause?: KampfTeilnehmer;
}

/** Startbereich (P35): Mitte in Bildpunkten, Radius in Feldern */
export interface GkStart {
  x: number;
  y: number;
  r: number;
  stock?: string;
}

/** Lichtquelle (N10): Radien in ft */
export interface GkLicht {
  id: string;
  /** LICHT_ARTEN-ID oder „eigen“ */
  art: string;
  x: number;
  y: number;
  hell: number;
  daemmrig: number;
  an: boolean;
  name?: string;
  stock?: string;
}

export const FIGUR_GROESSEN: { felder: number; name: string }[] = [
  { felder: 1, name: 'Klein/Mittelgroß (1 Feld)' },
  { felder: 2, name: 'Groß (2 Felder)' },
  { felder: 3, name: 'Riesig (3 Felder)' },
  { felder: 4, name: 'Gigantisch (4 Felder)' },
];
export const FIGUR_FARBEN = ['#2f6f9e', '#3f7a3a', '#c07a1c', '#7a3fa0', '#b23a2e', '#1f8a8a', '#8a6a1f', '#4b4b4b'];

/** Grundböden (P21: aus den Bodenarten, mit Textur ab Grafikstufe mittel; alte Farben bleiben gleich) */
export const BOEDEN: { name: string; farbe: string }[] = BODEN_ARTEN.map((b) => ({ name: b.name, farbe: b.farbe }));

export const STANDARD_EBENEN: GkEbene[] = [
  { id: 'boden', name: 'Boden', sichtbar: true },
  { id: 'einrichtung', name: 'Einrichtung', sichtbar: true },
  { id: 'gegner', name: 'Gegner', sichtbar: true },
];

export const neueId = () => Math.random().toString(36).slice(2, 10);

export function neueGefechtskarte(): GefechtsDaten {
  return {
    breite: 24,
    hoehe: 16,
    boden: BOEDEN[0].farbe,
    raster: true,
    ebenen: STANDARD_EBENEN.map((e) => ({ ...e })),
    stempel: [],
    eigene: [],
    figuren: [],
    abwesend: [],
    lichter: [],
    geraeusche: [],
    grundlicht: 'hell',
    sicht: false,
    erkundet: [],
    erkundetStand: 0,
    marken: {},
    flaechen: [],
    flaechenWeg: {},
    mauern: [],
    mauernFlaechen: false,
    bodenKacheln: {},
    stockwerke: stockwerkeDaten(undefined),
    treppen: [],
    daecher: [],
    durchscheinen: 'dm',
  };
}

const stockFeld = (v: unknown) => (typeof v === 'string' && /^[\w-]{1,40}$/.test(v) ? { stock: v } : {});

const zahl = (v: unknown, std: number, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : std;
const text = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

/** Verwaltungsangaben einer Spielerfigur (P35) */
function autoFeld(roh: unknown): { auto?: NonNullable<GkFigur['auto']> } {
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return {};
  const a = roh as Record<string, unknown>;
  const auto: NonNullable<GkFigur['auto']> = {};
  for (const k of ['name', 'bild', 'bogen'] as const) if (typeof a[k] === 'string') auto[k] = a[k];
  if (a.weg === true) auto.weg = true;
  return { auto };
}

/** Startbereich (P35) bereinigen; undefined = keiner */
export function startDaten(roh: unknown): GkStart | undefined {
  if (!roh || typeof roh !== 'object') return undefined;
  const s = roh as Record<string, unknown>;
  if (typeof s.x !== 'number' || typeof s.y !== 'number' || !Number.isFinite(s.x) || !Number.isFinite(s.y)) return undefined;
  return { x: zahl(s.x, 0, -1e5, 1e5), y: zahl(s.y, 0, -1e5, 1e5), r: Math.round(zahl(s.r, 2, 0, 10)), ...stockFeld(s.stock) };
}

/** Gespeicherte (auch alte oder fremde) Daten auf das aktuelle Modell bringen */
export function gefechtsDaten(roh: unknown): GefechtsDaten {
  const d = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>;
  const n = neueGefechtskarte();
  const ebenen: GkEbene[] = Array.isArray(d.ebenen)
    ? (d.ebenen as Partial<GkEbene>[])
        .filter((e) => e && typeof e.id === 'string')
        .map((e) => ({ id: e.id!, name: text(e.name) ?? 'Ebene', sichtbar: e.sichtbar !== false, ...(e.nurDm === true ? { nurDm: true } : {}) }))
    : [];
  if (!ebenen.length) ebenen.push(...n.ebenen);
  const ids = new Set(ebenen.map((e) => e.id));
  const stempel: GkStempel[] = Array.isArray(d.stempel)
    ? (d.stempel as Partial<GkStempel>[])
        .filter((s) => s && typeof s.id === 'string' && typeof s.art === 'string')
        .map((s) => ({
          id: s.id!,
          art: s.art!,
          x: zahl(s.x, 0, -1e5, 1e5),
          y: zahl(s.y, 0, -1e5, 1e5),
          drehung: zahl(s.drehung, 0, -3600, 3600),
          skala: zahl(s.skala, 1, 0.1, 10),
          ebene: s.ebene && ids.has(s.ebene) ? s.ebene : ebenen[0].id,
          ...(text(s.name) ? { name: s.name } : {}),
          ...(text(s.farbe) ? { farbe: s.farbe } : {}),
          ...(s.offen === true ? { offen: true } : {}),
          ...(s.nurDm === true ? { nurDm: true } : {}),
          ...(text(s.wertblock) ? { wertblock: s.wertblock } : {}),
          ...stockFeld(s.stock),
        }))
    : [];
  const eigene: GkEigenerStempel[] = Array.isArray(d.eigene)
    ? (d.eigene as Partial<GkEigenerStempel>[])
        .filter((e) => e && typeof e.id === 'string' && typeof e.bild === 'string')
        .map((e) => ({ id: e.id!, name: text(e.name) ?? 'Eigener Stempel', bild: e.bild!, b: zahl(e.b, 1, 0.1, 20), h: zahl(e.h, 1, 0.1, 20) }))
    : [];
  const figurenVon = (liste: unknown): GkFigur[] =>
    (Array.isArray(liste) ? (liste as Partial<GkFigur>[]) : [])
        .filter((f) => f && typeof f.id === 'string')
        .map((f) => ({
          id: f.id!,
          name: text(f.name) ?? 'Figur',
          x: zahl(f.x, 0, -1e5, 1e5),
          y: zahl(f.y, 0, -1e5, 1e5),
          groesse: Math.round(zahl(f.groesse, 1, 1, 4)),
          farbe: text(f.farbe) ?? FIGUR_FARBEN[0],
          ...(text(f.bild) ? { bild: f.bild } : {}),
          ...(text(f.spieler) ? { spieler: f.spieler } : {}),
          ...(text(f.bogen) ? { bogen: f.bogen } : {}),
          ...(typeof f.dunkelsicht === 'number' ? { dunkelsicht: zahl(f.dunkelsicht, 0, 0, 1000) } : {}),
          ...(text(f.licht) ? { licht: f.licht } : {}),
          ...(typeof f.t === 'number' ? { t: f.t } : {}),
          ...stockFeld(f.stock),
          ...autoFeld(f.auto),
        }));
  const figuren = figurenVon(d.figuren);
  const da = new Set(figuren.map((f) => f.id));
  const abwesend = figurenVon(d.abwesend)
    .filter((f) => !da.has(f.id))
    .map((f) => {
      const pause = kampfDaten({ teilnehmer: [(d.abwesend as Partial<GkFigur>[]).find((x) => x?.id === f.id)?.pause] })?.teilnehmer[0];
      return pause?.id === f.id ? { ...f, pause } : f;
    });
  const start = startDaten(d.start);
  const lichter: GkLicht[] = Array.isArray(d.lichter)
    ? (d.lichter as Partial<GkLicht>[])
        .filter((l) => l && typeof l.id === 'string')
        .map((l) => {
          const vorlage = lichtArt(l.art);
          return {
            id: l.id!,
            art: text(l.art) ?? 'eigen',
            x: zahl(l.x, 0, -1e5, 1e5),
            y: zahl(l.y, 0, -1e5, 1e5),
            hell: zahl(l.hell, vorlage?.hell ?? 20, 0, 1000),
            daemmrig: zahl(l.daemmrig, vorlage?.daemmrig ?? 40, 0, 1000),
            an: l.an !== false,
            ...(text(l.name) ? { name: l.name } : {}),
            ...stockFeld(l.stock),
          };
        })
    : [];
  const stockwerke = stockwerkeDaten(d.stockwerke, bodenKachelnDaten);
  return {
    ...d,
    figuren,
    abwesend,
    start,
    lichter,
    geraeusche: geraeuscheDaten(d.geraeusche),
    grundlicht: d.grundlicht === 'dunkel' || d.grundlicht === 'daemmrig' ? d.grundlicht : 'hell',
    sicht: d.sicht === true,
    erkundet: Array.isArray(d.erkundet) ? (d.erkundet as unknown[]).filter((x): x is string => typeof x === 'string' && ERKUNDET.test(x)) : [],
    erkundetStand: Math.round(zahl(d.erkundetStand, 0, 0, 1e9)),
    breite: Math.round(zahl(d.breite, n.breite, 2, 120)),
    hoehe: Math.round(zahl(d.hoehe, n.hoehe, 2, 120)),
    // Ansicht einer oberen Ebene (P12): '' = durchsichtiger Grundboden
    boden: typeof d.boden === 'string' && (d.boden || typeof d.stockAnsicht === 'string') ? d.boden : n.boden,
    raster: d.raster !== false,
    ebenen,
    stempel,
    eigene,
    kampf: kampfDaten(d.kampf),
    marken: markenDaten(d.marken, dingIds({ figuren, abwesend, stempel })),
    flaechen: flaechenDaten(d.flaechen),
    flaechenWeg: wegDaten(d.flaechenWeg),
    mauern: mauernDaten(d.mauern),
    mauernFlaechen: d.mauernFlaechen === true,
    bodenKacheln: bodenKachelnDaten(d.bodenKacheln),
    rasterDeckkraft: typeof d.rasterDeckkraft === 'number' && Number.isFinite(d.rasterDeckkraft) ? Math.min(0.6, Math.max(0.04, d.rasterDeckkraft)) : undefined,
    stockwerke,
    treppen: treppenDaten(d.treppen, stockwerke),
    daecher: daecherDaten(d.daecher),
    durchscheinen: durchscheinenDaten(d.durchscheinen),
  };
}

/** Sperrsegmente (P22): alte Wand-/Türstempel und Mauern – für Sicht/Licht und für Bewegung */
export const sperren = (d: Pick<GefechtsDaten, 'stempel' | 'mauern'>): { sicht: Strecke[]; bewegung: Strecke[] } => sperrStrecken(d, stempelArt, FELD_PX);

/** Größe der Karte in Bildpunkten bei Zoom 1 */
export const kartenPixel = (d: { breite: number; hoehe: number }) => kartenMasse(d.breite, d.hoehe, HEX_GROESSE);

export const EIGEN = 'eigen:';
/** Grundgröße eines Stempels in Feldern (Katalog oder eigener Stempel) */
export function grundGroesse(s: Pick<GkStempel, 'art'>, eigene: GkEigenerStempel[]): { b: number; h: number } {
  if (s.art.startsWith(EIGEN)) {
    const e = eigene.find((x) => EIGEN + x.id === s.art);
    return e ? { b: e.b, h: e.h } : { b: 1, h: 1 };
  }
  const k = stempelArt(s.art);
  return k ? { b: k.b, h: k.h } : { b: 1, h: 1 };
}

/** Anzeigename eines Stempels */
export function stempelName(s: GkStempel, eigene: GkEigenerStempel[]): string {
  if (s.name) return s.name;
  if (s.art.startsWith(EIGEN)) return eigene.find((x) => EIGEN + x.id === s.art)?.name ?? 'Eigener Stempel';
  return stempelArt(s.art)?.name ?? 'Stempel';
}

/** Stempel in Zeichenreihenfolge: nach Ebenen (erste unten), sonst in Listenreihenfolge */
export function zeichenFolge(d: Pick<GefechtsDaten, 'ebenen' | 'stempel'>, nurSichtbare = true): GkStempel[] {
  const rang = new Map(d.ebenen.map((e, i) => [e.id, i]));
  const sichtbar = new Set(d.ebenen.filter((e) => e.sichtbar || !nurSichtbare).map((e) => e.id));
  return d.stempel
    .filter((s) => sichtbar.has(s.ebene))
    .map((s, i) => ({ s, i }))
    .sort((a, b) => (rang.get(a.s.ebene) ?? 0) - (rang.get(b.s.ebene) ?? 0) || a.i - b.i)
    .map((x) => x.s);
}

// ---------- Sicht (N10) ----------

/** Dunkelsicht und getragenes Licht einer Figur: an der Figur eingestellt, sonst aus dem verknüpften Bogen */
export function figurSicht(f: GkFigur, bogenDaten: (id: string) => unknown): { dunkelsicht: number; licht?: string; ausBogen: boolean } {
  const roh = f.bogen ? bogenDaten(f.bogen) : undefined;
  const b = roh !== undefined ? bogenSicht(roh) : undefined;
  const dunkelsicht = f.dunkelsicht ?? b?.dunkelsicht ?? 0;
  const licht = f.licht === 'keins' ? undefined : (f.licht ?? b?.licht);
  return { dunkelsicht, ...(licht && lichtArt(licht) ? { licht } : {}), ausBogen: !!b };
}

/** Eingabe für sicht.ts: Wände/geschlossene Türen aus den Stempeln, eingeschaltete Lichter und getragenes Licht */
export function sichtKarte(d: GefechtsDaten, bogenDaten: (id: string) => unknown): SichtKarte {
  const lichter: Lichtquelle[] = d.lichter.filter((l) => l.an).map((l) => ({ x: l.x, y: l.y, hell: l.hell, daemmrig: l.daemmrig }));
  for (const f of d.figuren) {
    const art = lichtArt(figurSicht(f, bogenDaten).licht);
    if (art) lichter.push({ x: f.x, y: f.y, hell: art.hell, daemmrig: art.daemmrig });
  }
  return {
    breite: d.breite,
    hoehe: d.hoehe,
    layout: LAYOUT,
    grundlicht: d.grundlicht,
    waende: sperren(d).sicht,
    lichter,
  };
}

export const augeVon = (f: GkFigur, bogenDaten: (id: string) => unknown): Auge => ({ x: f.x, y: f.y, dunkelsicht: figurSicht(f, bogenDaten).dunkelsicht });

/**
 * Stand vom Server übernehmen, ohne eigene Änderungen zu verlieren: Figuren-Positionen mit neuerem `t`
 * und (bei gleichem Stand) erkundete Felder. Null, wenn sich nichts ändert. Gegenstück: server/gefecht.mjs.
 */
export function vomServerMischen(lokal: GefechtsDaten, server: GefechtsDaten): GefechtsDaten | null {
  let geaendert = false;
  const figuren = lokal.figuren.map((f) => {
    const s = server.figuren.find((x) => x.id === f.id);
    if (!s || (s.t ?? 0) <= (f.t ?? 0) || (s.x === f.x && s.y === f.y && s.stock === f.stock)) return f;
    geaendert = true;
    const { stock: _s, ...rest } = f;
    return { ...rest, x: s.x, y: s.y, t: s.t, ...(s.stock ? { stock: s.stock } : {}) };
  });
  let erkundet = lokal.erkundet;
  if (server.erkundetStand === lokal.erkundetStand) {
    const bekannt = new Set(lokal.erkundet);
    const dazu = server.erkundet.filter((x) => !bekannt.has(x));
    if (dazu.length) {
      erkundet = [...lokal.erkundet, ...dazu];
      geaendert = true;
    }
  }
  // Kampfleiste (P2): Initiative/TP, die Spieler für ihre Figur gesetzt haben
  const kampf = kampfMischen(lokal.kampf, server.kampf);
  if (kampf) geaendert = true;
  // Marken (P3): was Spieler an ihrer Figur geändert haben (neueres `t`)
  let marken = lokal.marken;
  const gemischt = markenMischen(server.marken, lokal.marken, dingIds(lokal));
  if (JSON.stringify(gemischt) !== JSON.stringify(lokal.marken)) {
    marken = gemischt;
    geaendert = true;
  }
  // Zauberflächen (P4): von Spielern gesetzte/entfernte Flächen
  let flaechen = lokal.flaechen;
  let flaechenWeg = lokal.flaechenWeg;
  const fm = flaechenMischen(server, lokal);
  if (JSON.stringify(fm.flaechen) !== JSON.stringify(lokal.flaechen) || JSON.stringify(fm.flaechenWeg) !== JSON.stringify(lokal.flaechenWeg)) {
    ({ flaechen, flaechenWeg } = fm);
    geaendert = true;
  }
  // Mauern (P22): Türen, die Spieler geöffnet oder geschlossen haben (neueres `t`)
  let mauern = lokal.mauern;
  const mm = mauernMischen(server.mauern, lokal.mauern);
  if (JSON.stringify(mm) !== JSON.stringify(lokal.mauern)) {
    mauern = mm;
    geaendert = true;
  }
  return geaendert ? { ...lokal, figuren, erkundet, marken, flaechen, flaechenWeg, mauern, ...(kampf ? { kampf } : {}) } : null;
}
