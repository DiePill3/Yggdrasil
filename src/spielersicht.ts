// Was ein Spieler von einer Gefechtskarte bekommt (P24). Einzige Stelle für Nebel-, Dach- und Ebenenregeln:
// Der Server filtert damit jede Antwort an Spieler (server/kartensicht.mjs), der Browser die Vorschau der
// Spielleitung, Wiki und Export (wiki.ts); „Ansicht wie …“ im Editor nutzt dieselben Bausteine (useGefechtsSicht.ts).
// Reines TypeScript mit löschbarer Typ-Syntax, Node lädt die Datei direkt. Prüffälle: `npm run pruefen:serverfilter`.
//
// Regeln:
//   – Augen: die eigenen Figuren; wer keine eigene hat (auch Vorschau und Wiki), sieht, was die Gruppe sieht.
//     Zur Gruppe gehören die Figuren mit Spieler; NSC-Figuren der Spielleitung sehen und erkunden nichts für sie mit.
//     Nur wenn keine einzige Figur einem Spieler gehört, zählen alle.
//   – Nur Ebenen, auf denen eines der Augen steht. Von anderen bleibt an einer Treppe nur „weiter oben/unten“.
//   – Bewegliches (Figuren, Gegner, Lichter, fremde Flächen, Marken): nur auf gerade gesehenen Feldern. Im Grauen nicht.
//   – Geräuschquellen (P31): Symbol wie Bewegliches (nicht `versteckt`), ohne Datei, Reichweite und Lautstärke. Was die Augen hören,
//     steht getrennt davon in `spielersicht.klaenge` – ohne Ort und Namen, und nur, wenn der Server Kennungen vergibt.
//   – Festes (Boden, Mauern, Türen, Treppen, Einrichtung, Dächer): auf gesehenen oder erkundeten Feldern;
//     lange Mauern werden an der Grenze des Bekannten abgeschnitten.
//   – Unter geschlossenen Dächern nichts, auch nicht ohne Nebel (`sicht` aus).
//   – Abwesende Figuren (P35) und der Startbereich gehen nie hinaus; auch in der Zugfolge stehen Abwesende nicht.
//   – „Nur DM“, ausgeblendete Zeichenebenen, unsichtbare Wände und unbekannte Felder der Datei gehen nie hinaus.
import { hexSchluessel, pixelZuHex } from './hex.ts';
import type { Punkt } from './hex.ts';
import { BOEDEN, EIGEN, FELD_PX, LAYOUT, augeVon, gefechtsDaten, grundGroesse, sichtKarte } from './gefechtskarte.ts';
import type { GefechtsDaten, GkFigur, GkStempel, SpielerSicht } from './gefechtskarte.ts';
import { beleuchtung, sichtFelder } from './sicht.ts';
import type { Helligkeit, SichtKarte } from './sicht.ts';
import { stempelArt } from './stempel.ts';
import { flaechenUrsprung, getroffeneFelder } from './messen.ts';
import { segmente } from './mauern.ts';
import { hoerbar, klaengeFuerSpieler } from './geraeusche.ts';
import type { GkMauer } from './mauern.ts';
import { aufStock, dachGesehen, dachOffen, erkundetSchluessel, stockDarunter, stockVon, verdeckteFelder } from './stockwerke.ts';
import type { GkDach, GkStock, GkTreppe, TreppenEnde } from './stockwerke.ts';
import { kampfFuerSpieler, ohneNurDm } from './sichtbarkeit.mjs';

export type BogenDaten = (id: string) => unknown;
export type Blick = Map<string, Helligkeit>;

const feld = (p: Punkt) => hexSchluessel(pixelZuHex(p, LAYOUT));
export const istGegnerStempel = (art: string) => stempelArt(art)?.gruppe === 'gegner';

// ---------- Bausteine (auch für „Ansicht wie …“ im Editor) ----------

/** Figuren, deren Blick für die Gruppe zählt (erkundete Felder, „alle Figuren“, Vorschau) */
export function gruppe<F extends { spieler?: string }>(figuren: F[]): F[] {
  const mit = figuren.filter((f) => f.spieler);
  return mit.length ? mit : figuren;
}

/** Offene Dächer und die Felder, die unter geschlossenen liegen (Figuren und Dächer derselben Ebene) */
export function daecherLage(daecher: GkDach[], augen: Punkt[]): { offen: Set<string>; unterDach: Set<string> } {
  const offen = new Set(daecher.filter((d) => dachOffen(d, augen, LAYOUT)).map((d) => d.id));
  return { offen, unterDach: verdeckteFelder(daecher, (d) => offen.has(d.id)) };
}

/** Bewegliches ist nur zu sehen, wenn sein Feld gerade im Blick ist (null = kein Nebel) und unter keinem geschlossenen Dach liegt */
export function imBlick(p: Punkt, blick: ReadonlyMap<string, unknown> | null, unterDach: ReadonlySet<string> | null): boolean {
  const k = feld(p);
  return (!blick || blick.has(k)) && !unterDach?.has(k);
}

// ---------- Vorbereitung je Kartenstand ----------

/**
 * Ein Kartenstand, bereit zum Filtern. Licht je Ebene und Blick je Figur werden nur einmal berechnet
 * und gelten für alle Spieler; darum hebt der Server das Objekt auf, bis sich die Karte ändert.
 */
export interface KartenStand {
  d: GefechtsDaten;
  ebene: (stock: string) => GefechtsDaten;
  /** Blick einer Figur auf ihrer Ebene */
  blick: (f: GkFigur) => Blick;
}

/** `roh` = gespeicherte Daten der Spielleitung (ungefiltert) */
export function kartenStand(roh: unknown, bogenDaten: BogenDaten = () => undefined): KartenStand {
  const { spielersicht: _s, stockAnsicht: _a, ...rein } = gefechtsDaten(roh);
  // Reihenfolge wie in sichtbaresDokument: erst die Kampfleiste, dann „nur DM“
  const d = ohneNurDm(kampfFuerSpieler(rein as GefechtsDaten));
  const licht = new Map<string, { k: SichtKarte; hell: Map<string, Helligkeit> }>();
  const blicke = new Map<string, Blick>();
  const ebene = (s: string) => aufStock(d, s);
  return {
    d,
    ebene,
    blick(f) {
      let b = blicke.get(f.id);
      if (!b) {
        const s = stockVon(f, d.stockwerke);
        let l = licht.get(s);
        if (!l) {
          const k = sichtKarte(ebene(s), bogenDaten);
          licht.set(s, (l = { k, hell: beleuchtung(k) }));
        }
        blicke.set(f.id, (b = sichtFelder(l.k, [augeVon(f, bogenDaten)], l.hell)));
      }
      return b;
    },
  };
}

/** Blicke mehrerer Figuren zusammen: je Feld zählt der hellste */
function vereint(stand: KartenStand, augen: GkFigur[]): Blick {
  const aus: Blick = new Map();
  for (const f of augen) for (const [k, h] of stand.blick(f)) if ((aus.get(k) ?? 0) < h) aus.set(k, h);
  return aus;
}

/** Neu gesehene Felder der Gruppe bzw. nur ihrer Figur `nur` (Schlüssel wie in `erkundet`), die noch nicht erkundet sind */
export function neuErkundet(stand: KartenStand, nur?: string): string[] {
  const { d } = stand;
  if (!d.sicht) return [];
  const erste = d.stockwerke[0].id;
  const bekannt = new Set(d.erkundet);
  const aus: string[] = [];
  for (const f of gruppe(d.figuren)) {
    if (nur !== undefined && f.id !== nur) continue;
    const s = stockVon(f, d.stockwerke);
    for (const k of stand.blick(f).keys()) {
      const e = erkundetSchluessel(s, erste, k);
      if (bekannt.has(e)) continue;
      bekannt.add(e);
      aus.push(e);
    }
  }
  return aus;
}

// ---------- Festes auf bekannten Feldern ----------

type Kennt = (feld: string) => boolean;

/** Liegt ein Teil des Stempels auf einem bekannten Feld? Wände und Türen stehen auf Kanten: dort zählt jede Seite. */
function stempelBekannt(s: GkStempel, d: GefechtsDaten, kennt: Kennt): boolean {
  const g = grundGroesse(s, d.eigene);
  const kante = !!stempelArt(s.art)?.blockiert;
  const halbB = (g.b * FELD_PX * s.skala * 0.9) / 2;
  const halbH = kante ? FELD_PX * 0.3 : (g.h * FELD_PX * s.skala * 0.9) / 2;
  const w = (s.drehung * Math.PI) / 180;
  const c = Math.cos(w);
  const n = Math.sin(w);
  const schritte = (halb: number) => Math.min(60, Math.max(1, Math.ceil((2 * halb) / (FELD_PX * 0.4))));
  const nb = schritte(halbB);
  const nh = schritte(halbH);
  for (let i = 0; i <= nb; i++)
    for (let j = 0; j <= nh; j++) {
      const x = -halbB + (2 * halbB * i) / nb;
      const y = -halbH + (2 * halbH * j) / nh;
      if (kennt(feld({ x: s.x + x * c - y * n, y: s.y + x * n + y * c }))) return true;
    }
  return false;
}

/** Länge der Stücke, in denen Mauern geprüft werden, und Abstand der Prüfpunkte zu beiden Seiten */
const STUECK = FELD_PX / 4;
const SEITE = FELD_PX * 0.3;

/**
 * Mauer auf ihre bekannten Stücke kürzen: Ein Stück bleibt, wenn ein Feld links oder rechts davon bekannt ist.
 * Türen bleiben ganz (sie werden über ihre ID geschaltet). Ganz bekannte Mauern bleiben, wie sie sind.
 */
export function mauerBekannt(m: GkMauer, kennt: Kennt): GkMauer[] {
  const { t: _t, ...mauer } = m;
  const teile: Punkt[][] = [];
  let zug: Punkt[] | null = null;
  let alle = true;
  for (const { a, b } of segmente(m)) {
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    if (!l) continue;
    const n = Math.min(400, Math.max(1, Math.ceil(l / STUECK)));
    const nx = (-(b.y - a.y) / l) * SEITE;
    const ny = ((b.x - a.x) / l) * SEITE;
    const punkt = (i: number): Punkt => (i === 0 ? a : i === n ? b : { x: Math.round((a.x + ((b.x - a.x) * i) / n) * 10) / 10, y: Math.round((a.y + ((b.y - a.y) * i) / n) * 10) / 10 });
    for (let i = 0; i < n; i++) {
      const x = a.x + ((b.x - a.x) * (i + 0.5)) / n;
      const y = a.y + ((b.y - a.y) * (i + 0.5)) / n;
      if (!kennt(feld({ x: x + nx, y: y + ny })) && !kennt(feld({ x: x - nx, y: y - ny }))) {
        alle = false;
        zug = null;
        continue;
      }
      if (m.art === 'tuer') return [mauer];
      if (!zug) teile.push((zug = [punkt(i)]));
      // Gerade weiter: Endpunkt verschieben statt viele kurze Stücke
      if (i > 0 && zug.length > 1) zug[zug.length - 1] = punkt(i + 1);
      else zug.push(punkt(i + 1));
    }
  }
  if (alle) return [mauer];
  const { zu: _z, ...offen } = mauer;
  return teile.map((punkte, i) => ({ ...offen, id: i ? `${m.id}~${i}` : m.id, punkte }));
}

// ---------- Filter ----------

/** Platzhalter für Ebenen ohne eigene Figur */
export const EBENE_OBEN: GkStock = { id: 'weiter-oben', name: 'andere Ebene', hoehe: 10000 };
export const EBENE_UNTEN: GkStock = { id: 'weiter-unten', name: 'andere Ebene', hoehe: -10000 };
const EBENE_ANDERE: GkStock = { id: 'andere-ebene', name: 'andere Ebene', hoehe: -10000 };

export interface FilterOptionen {
  /** Für wen: Spieler-ID; fehlt = Sicht der Gruppe (Vorschau, Wiki, Export) */
  spielerId?: string;
  /** PNG-Export der Spielleitung: diese Ebene mitnehmen, auch wenn keine Figur darauf steht */
  stock?: string;
  /** Server: Kennung einer Tondatei (P31); fehlt = keine Klänge (Vorschau, Wiki, Export) */
  klangName?: (datei: string) => string;
}

/** Gefechtskarte, wie ein Spieler sie bekommt. Ergebnis ist neu gebaut: Was hier nicht steht, geht nicht hinaus. */
export function karteFuerSpieler(stand: KartenStand, o: FilterOptionen = {}): GefechtsDaten {
  const { d } = stand;
  const liste = d.stockwerke;
  const erste = liste[0].id;
  const eigen = (f: { spieler?: string }) => !!o.spielerId && f.spieler === o.spielerId;
  const eigene = d.figuren.filter(eigen);
  const augen = eigene.length ? eigene : gruppe(d.figuren);
  const augenIds = new Set(augen.map((f) => f.id));
  const eigeneEbenen = new Set(augen.map((f) => stockVon(f, liste)));
  if (o.stock && liste.some((s) => s.id === o.stock)) eigeneEbenen.add(o.stock);
  if (!eigeneEbenen.size) eigeneEbenen.add(erste);
  // „Durchscheinen für alle“ hat die Spielleitung ausdrücklich erlaubt: Festes der Ebene darunter, nichts Bewegliches
  const darunter = new Set<string>();
  if (d.durchscheinen === 'alle')
    for (const s of eigeneEbenen) {
      const u = stockDarunter(liste, s);
      if (u && !eigeneEbenen.has(u.id)) darunter.add(u.id);
    }

  const n: GefechtsDaten = {
    breite: d.breite,
    hoehe: d.hoehe,
    boden: eigeneEbenen.has(erste) || darunter.has(erste) ? d.boden : BOEDEN[0].farbe,
    raster: d.raster,
    ...(d.rasterDeckkraft !== undefined ? { rasterDeckkraft: d.rasterDeckkraft } : {}),
    ebenen: [],
    stempel: [],
    eigene: [],
    figuren: [],
    abwesend: [],
    lichter: [],
    geraeusche: [],
    grundlicht: d.grundlicht,
    sicht: d.sicht,
    erkundet: [],
    erkundetStand: d.erkundetStand,
    marken: {},
    flaechen: [],
    flaechenWeg: {},
    mauern: [],
    mauernFlaechen: d.mauernFlaechen,
    bodenKacheln: {},
    stockwerke: [],
    treppen: [],
    daecher: [],
    durchscheinen: d.durchscheinen,
  };
  const spielersicht: SpielerSicht = { ebenen: {} };
  const kenntJe = new Map<string, Kennt>();
  const zeichenebenen = new Set(d.ebenen.filter((e) => e.sichtbar).map((e) => e.id));

  for (const st of liste) {
    const dabei = eigeneEbenen.has(st.id);
    if (!dabei && !darunter.has(st.id)) continue;
    const v = stand.ebene(st.id);
    const hier = dabei ? v.figuren.filter((f) => augenIds.has(f.id)) : [];
    const { offen, unterDach } = daecherLage(v.daecher, hier);
    const blick = d.sicht ? vereint(stand, hier) : null;
    const gesehen = blick ? new Set([...v.erkundet, ...blick.keys()]) : null;
    const kennt: Kennt = (k) => (!gesehen || gesehen.has(k)) && !unterDach.has(k);
    if (dabei) kenntJe.set(st.id, kennt);

    // Festes
    const kacheln = Object.fromEntries(Object.entries(v.bodenKacheln).filter(([k]) => kennt(k)));
    if (st.id === erste) n.bodenKacheln = kacheln;
    n.stockwerke.push({ id: st.id, name: st.name, hoehe: st.hoehe, ...(st.id === erste ? {} : { boden: v.boden, kacheln }) });
    for (const m of v.mauern) if (m.art !== 'unsichtbar') n.mauern.push(...mauerBekannt(m, kennt));
    for (const s of v.stempel) {
      if (!zeichenebenen.has(s.ebene)) continue;
      const da = istGegnerStempel(s.art) ? dabei && imBlick(s, blick, unterDach) : stempelBekannt(s, d, kennt);
      if (da) n.stempel.push(s);
    }
    for (const x of v.daecher) if (offen.has(x.id) || !gesehen || dachGesehen(x, gesehen)) n.daecher.push(x);
    if (!dabei) continue;

    // Bewegliches
    for (const f of v.figuren) if (eigen(f) || augenIds.has(f.id) || imBlick(f, blick, unterDach)) n.figuren.push(eigen(f) ? eigeneFigur(f) : fremdeFigur(f));
    for (const l of v.lichter) if (l.an && imBlick(l, blick, unterDach)) n.lichter.push(l);
    for (const g of v.geraeusche)
      if (g.an && !g.versteckt && imBlick(g, blick, unterDach))
        n.geraeusche.push({ id: g.id, datei: '', ...(g.name ? { name: g.name } : {}), x: g.x, y: g.y, reichweite: 0, lautstaerke: 0, an: true, ...(g.stock ? { stock: g.stock } : {}) });
    if (gesehen) for (const k of gesehen) if (!unterDach.has(k)) n.erkundet.push(erkundetSchluessel(st.id, erste, k));
    const hell: string[] = [];
    const daemmrig: string[] = [];
    if (blick) for (const [k, h] of blick) if (!unterDach.has(k)) (h === 2 ? hell : daemmrig).push(k);
    spielersicht.ebenen[st.id] = { hell, daemmrig, daecherOffen: [...offen] };

    // Zauberflächen: eigene immer, fremde, wenn eines ihrer Felder gerade zu sehen ist
    const dinge = [...v.figuren, ...v.stempel];
    for (const f of v.flaechen) {
      const u = flaechenUrsprung(f, dinge);
      if (!(o.spielerId && f.von === o.spielerId)) {
        const felder = getroffeneFelder(f, u, LAYOUT, v).map(hexSchluessel);
        if (!felder.some((k) => (!blick || blick.has(k)) && !unterDach.has(k))) continue;
      }
      // An etwas Unsichtbares geheftet: nur die Stelle, nicht woran
      const traegerDa = !f.figur || n.figuren.some((x) => x.id === f.figur) || n.stempel.some((x) => x.id === f.figur);
      const { figur: _f, ...ohneFigur } = f;
      n.flaechen.push(traegerDa ? f : { ...ohneFigur, x: u.x, y: u.y });
    }
  }

  // Die erste Ebene der Liste trägt den Boden oben in den Daten und gilt für alles ohne `stock`: Platz freihalten
  if (n.stockwerke[0]?.id !== erste) n.stockwerke.unshift({ ...EBENE_ANDERE });
  n.treppen = treppenBekannt(d.treppen, liste, kenntJe);
  for (const p of [EBENE_OBEN, EBENE_UNTEN]) if (n.treppen.some((t) => t.b.stock === p.id)) n.stockwerke.push({ ...p });

  const benutzt = new Set(n.stempel.map((s) => s.ebene));
  n.ebenen = d.ebenen.filter((e) => benutzt.has(e.id));
  if (!n.ebenen.length) n.ebenen = [{ id: 'boden', name: 'Boden', sichtbar: true }];
  const arten = new Set(n.stempel.map((s) => s.art));
  n.eigene = d.eigene.filter((e) => arten.has(EIGEN + e.id));

  const da = new Set([...n.figuren, ...n.stempel].map((x) => x.id));
  n.marken = Object.fromEntries(Object.entries(d.marken).filter(([id]) => da.has(id)));
  if (d.kampf) {
    // Figuren der Mitspieler bleiben in der Reihenfolge stehen, auch außer Sicht (ohne Lage); alles andere nur, wenn es zu sehen ist
    const mitspieler = new Set(d.figuren.filter((f) => f.spieler).map((f) => f.id));
    const teilnehmer = d.kampf.teilnehmer
      .filter((t) => da.has(t.id) || mitspieler.has(t.id))
      .map((t) => (da.has(t.id) ? t : { ...t, name: d.figuren.find((f) => f.id === t.id)?.name ?? t.name }));
    const { aktiv, ...rest } = d.kampf;
    n.kampf = { ...rest, teilnehmer, ...(teilnehmer.some((t) => t.id === aktiv) ? { aktiv } : {}) };
  }
  if (o.klangName) {
    const klaenge = klaengeFuerSpieler(hoerbar(d.geraeusche, augen, LAYOUT, liste), o.klangName);
    if (klaenge.length) spielersicht.klaenge = klaenge;
  }
  n.spielersicht = spielersicht;
  return n;
}

/** Kennt der Empfänger dieser gefilterten Karte das Feld „q,r“ auf einer seiner Ebenen? (fremde Messungen) */
export function feldBekannt(d: GefechtsDaten, k: string): boolean {
  const erste = d.stockwerke[0].id;
  return Object.entries(d.spielersicht?.ebenen ?? {}).some(([s, e]) => {
    if (d.sicht) return d.erkundet.includes(erkundetSchluessel(s, erste, k));
    return !verdeckteFelder(aufStock(d, s).daecher, (x) => e.daecherOffen.includes(x.id)).has(k);
  });
}

/** Fremde Figur: ohne Verweis auf den Bogen und ohne Sichtwerte */
function fremdeFigur(f: GkFigur): GkFigur {
  const { bogen: _b, dunkelsicht: _d, licht: _l, t: _t, auto: _a, ...rest } = f;
  return rest;
}

/** Eigene Figur: ohne die Verwaltungsangaben des Servers (P35) */
function eigeneFigur(f: GkFigur): GkFigur {
  if (!f.auto) return f;
  const { auto: _a, ...rest } = f;
  return rest;
}

/** Treppen mit bekanntem Ende; ein unbekanntes Ende verrät nur, ob es hinauf oder hinunter geht */
function treppenBekannt(treppen: GkTreppe[], liste: GkStock[], kenntJe: Map<string, Kennt>): GkTreppe[] {
  const hoehe = (s: string) => liste.find((x) => x.id === s)?.hoehe ?? 0;
  const da = (e: TreppenEnde) => kenntJe.get(e.stock)?.(feld(e)) === true;
  return treppen.flatMap((t) => {
    const a = da(t.a);
    const b = da(t.b);
    if (a && b) return [t];
    if (!a && !b) return [];
    const [hier, dort] = a ? [t.a, t.b] : [t.b, t.a];
    const p = hoehe(dort.stock) >= hoehe(hier.stock) ? EBENE_OBEN : EBENE_UNTEN;
    return [{ ...t, a: hier, b: { stock: p.id, x: hier.x, y: hier.y } }];
  });
}

/**
 * Rohdaten filtern (Browser: Vorschau, Wiki, Export). Schon vom Server Gefiltertes bleibt, wie es ist –
 * nur dort fehlt nichts, was für die Sicht nötig wäre.
 */
export function gefechtFuerSpieler(roh: unknown, bogenDaten?: BogenDaten, o?: FilterOptionen): GefechtsDaten {
  if (roh && typeof roh === 'object' && 'spielersicht' in roh) return roh as GefechtsDaten;
  return karteFuerSpieler(kartenStand(roh, bogenDaten), o);
}
