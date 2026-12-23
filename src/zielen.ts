// Zauber und Angriffe zielen (P15): Regeln für Browser und Server.
// Aus Zauberdaten (P8), Bogen-Angriffen und Wertblock-Aktionen wird ein Zielplan (Einzelziele, Fläche oder selbst);
// dazu Abstände auf dem Hexraster (auch für große Figuren), getroffene Figuren einer Fläche, Filter nach Haltung (P3)
// und die Nachprüfung der Ziele auf dem Server. Reines TypeScript mit löschbarer Typ-Syntax: der Server
// (server/wurfkarten.mjs) und `npm run pruefen:zielen` laden die Datei direkt (Node ≥ 23).
//
// Regeln (Prüffälle in scripts/zielen-pruefen.mjs):
//   – Abstand zweier Figuren in ft: Feldabstand × 5 ft, abzüglich des Körperradius beider Figuren
//     (Größe n Felder → (n − 1) · 2,5 ft), aufgerundet auf volle 5 ft, mindestens 5 ft. Angrenzend = 5 ft.
//   – Berührung und Nahkampf: Reichweite 5 ft (Waffen mit „Langwaffe“ bzw. Wertblock „Reichweite 10 ft“: 10 ft).
//   – Fernkampfwaffen: bis zur langen Reichweite wählbar, jenseits der normalen Reichweite wird Nachteil vorgeschlagen.
//   – Fläche: Eine Figur ist getroffen, wenn eines der Felder, die ihr Körper berührt (Mittelfeld und Felder bis
//     (n − 1) · 2,5 + 2,5 ft Abstand), zu den getroffenen Feldern der Fläche gehört (P4-Regel, src/messen.ts).
//     Kegel, Linie und „Selbst“-Würfel gehen vom Wirker aus und treffen ihn nicht; Ausstrahlungen umgeben ihn.
//   – Punkt einer Fläche (Kugel, Würfel, Zylinder): Abstand vom Wirker höchstens die Reichweite des Zaubers.
//   – Höhe (P12): `z` = Höhe der Ebene + Flughöhe (P3) in ft. Ein Höhenunterschied zählt wie auf dem Raster
//     (5e-Grundregel, „Diagonale = 5 ft“): Abstand = größerer Wert aus waagerechtem Abstand und Höhenunterschied.
import { FT_PRO_FELD, abstand, hexAusSchluessel, hexZuPixel, hexSchluessel, pixelZuHex, pxProFt, umkreis } from './hex.ts';
import type { Hex, HexLayout, Punkt } from './hex.ts';
import { getroffeneFelder } from './messen.ts';
import type { FlaechenMass } from './messen.ts';
import type { FlaechenForm } from './flaechen.mjs';
import type { BibZauber } from './bibliothek/typen';
import { stockHoehe, stockListe, stockVon } from './stockwerke.ts';

export type ZielFilter = 'alle' | 'gegner' | 'verbuendete';
export type ZielHaltung = 'freundlich' | 'neutral' | 'feindlich';

export interface ZielFlaeche {
  form: FlaechenForm;
  /** ft: Kegel-/Linienlänge, Radius, Würfelkante */
  groesse: number;
  /** ft: Linienbreite */
  breite?: number;
  /** selbst = am Wirker angesetzt (Kegel, Linie, Würfel), punkt = Punkt in Reichweite, um = rund um den Wirker */
  ursprung: 'selbst' | 'punkt' | 'um';
}

export interface ZielPlan {
  art: 'einzel' | 'flaeche' | 'selbst';
  /** Größte Reichweite in ft (Einzelziele bzw. Punkt der Fläche); null = ohne Grenze (Sicht, unbegrenzt) */
  reichweite: number | null;
  /** Fernkampfwaffe: normale Reichweite – darüber Nachteil */
  normal?: number;
  /** Nahkampf-Reichweite (auch bei Wurfwaffen, die zugleich Fernkampf können) */
  nah?: number;
  /** Anzahl Ziele (Einzelziele); bei Geschossen/Strahlen die Anzahl der Geschosse */
  anzahl: number;
  /** Geschosse/Strahlen: dasselbe Ziel mehrfach wählbar, jeder Teil wird getrennt gewürfelt */
  mehrfach: boolean;
  /** Bezeichnung eines Teils, z. B. „Geschoss“ oder „Strahl“ */
  teilName?: string;
  /** Vorschlag für den Filter */
  filter: ZielFilter;
  flaeche?: ZielFlaeche;
  /** Vorschlag: Fläche nach dem Wurf liegen lassen (Konzentration oder Dauer) */
  liegenLassen: boolean;
  /** Kurzbeschreibung der Reichweite, z. B. „Berührung“, „120 ft“, „80/320 ft“ */
  text: string;
}

const P4_FORMEN: Record<string, FlaechenForm> = { kegel: 'kegel', kugel: 'kugel', linie: 'linie', wuerfel: 'wuerfel', zylinder: 'kugel', ausstrahlung: 'kugel' };
const MEHRFACH_IDS = new Set(['magic-missile', 'scorching-ray', 'eldritch-blast']);
const ft = (n: number) => `${n.toLocaleString('de-DE')} ft`;

/** Zaubertrick-Faktor nach Charakterstufe (Stufe 5/11/17) – wie wurfkarte.mjs */
const trickFaktor = (stufe: number) => (stufe >= 17 ? 4 : stufe >= 11 ? 3 : stufe >= 5 ? 2 : 1);

/** Zielplan eines Bibliotheks-Zaubers (P8); `grad` = Zauberplatz (Hochstufen), `stufe` = Charakterstufe */
export function zauberPlan(z: BibZauber, werte: { grad?: number; stufe?: number } = {}): ZielPlan {
  const grund = z.grad ?? 0;
  const grad = grund === 0 ? 0 : Math.min(9, Math.max(grund, werte.grad ?? grund));
  const sk = z.skalierung;
  const extra = sk?.art === 'grad' ? grad - grund : 0;
  const r = z.reichweite ?? { art: 'speziell' };
  const reichweite =
    r.art === 'ft' ? (r.ft ?? null) : r.art === 'beruehrung' ? FT_PRO_FELD : r.art === 'meilen' ? (r.meilen ?? 1) * 5280 : r.art === 'selbst' ? 0 : null;
  const reichText = r.art === 'ft' ? ft(r.ft ?? 0) : r.art === 'beruehrung' ? 'Berührung' : r.art === 'selbst' ? 'Selbst' : r.art === 'sicht' ? 'Sicht' : r.art === 'unbegrenzt' ? 'unbegrenzt' : r.art === 'meilen' ? `${r.meilen} Meile(n)` : 'speziell';
  const heilt = !!z.heilung && !z.schaden?.length;
  const feindText = /\b(Feind|Feinde|feindlich)/.test(z.text ?? '');
  const filter: ZielFilter = heilt ? 'verbuendete' : feindText ? 'gegner' : 'alle';
  const liegenLassen = !!z.konzentration || !/^sofort/i.test(z.dauer ?? 'Sofort');
  if (z.flaeche && P4_FORMEN[z.flaeche.form]) {
    const f = z.flaeche;
    const ursprung: ZielFlaeche['ursprung'] = f.form === 'ausstrahlung' ? 'um' : f.ursprung === 'punkt' && r.art !== 'selbst' ? 'punkt' : f.form === 'kugel' || f.form === 'zylinder' ? 'um' : 'selbst';
    return {
      art: 'flaeche',
      reichweite: ursprung === 'punkt' ? reichweite : 0,
      anzahl: 0,
      mehrfach: false,
      filter,
      flaeche: { form: P4_FORMEN[f.form], groesse: f.groesse, ...(f.form === 'linie' ? { breite: f.breite ?? FT_PRO_FELD } : {}), ursprung },
      liegenLassen,
      text: ursprung === 'punkt' ? reichText : 'Selbst',
    };
  }
  if (r.art === 'selbst' || z.zielArt === 'selbst') return { art: 'selbst', reichweite: 0, anzahl: 0, mehrfach: false, filter: 'alle', liegenLassen: false, text: 'Selbst' };
  let anzahl = Math.max(1, (z.ziele ?? 1) + (sk?.art === 'grad' && sk.ziele ? sk.ziele * extra : 0));
  const mehrfach = !!z.schaden?.length && (MEHRFACH_IDS.has(z.id) || /dasselbe Ziel oder auf verschiedene|dieselbe oder verschiedene Kreaturen/i.test(z.text ?? ''));
  // Schauerlicher Strahl: mehr Strahlen mit der Charakterstufe statt mehr Schaden
  if (mehrfach && sk?.art === 'stufe') anzahl = trickFaktor(werte.stufe ?? 1);
  return {
    art: 'einzel',
    reichweite,
    ...(r.art === 'beruehrung' || z.angriff === 'nah' ? { nah: reichweite ?? FT_PRO_FELD } : {}),
    anzahl,
    mehrfach,
    ...(mehrfach ? { teilName: /strahl/i.test(z.name) ? 'Strahl' : 'Geschoss' } : {}),
    filter,
    liegenLassen: false,
    text: reichText,
  };
}

/** Reichweite aus einem Text: „Reichweite 80/320“ (fern) bzw. „Reichweite 10 ft“ (nah); Langwaffe = 10 ft */
export function reichweiteAusText(t: string): { nah?: number; fern?: number; lang?: number } | null {
  const s = String(t ?? '');
  const fern = /(\d+)\s*\/\s*(\d+)/.exec(s);
  const wurf = /wurfwaffe/i.test(s);
  if (fern) return { fern: Number(fern[1]), lang: Number(fern[2]), ...(wurf || !/munition|fernkampf/i.test(s) ? { nah: /langwaffe/i.test(s) ? 10 : FT_PRO_FELD } : {}) };
  const nah = /reichweite\s*(\d+)\s*(ft|fu(ß|ss))?/i.exec(s);
  if (nah) return { nah: Number(nah[1]) };
  if (/langwaffe/i.test(s)) return { nah: 10 };
  return null;
}

export interface WaffenEintrag {
  name: string;
  en?: string;
  art?: string;
  werte?: Record<string, string>;
}

const RW_NAME = /bogen|armbrust|schleuder|blasrohr|muskete|pistole/i;
/**
 * Zielplan eines Angriffs aus dem 5e-Bogen: Reichweite aus der Notiz („Reichweite 80/320“), sonst aus der
 * Waffenliste der Bibliothek (Name), sonst Nahkampf 5 ft (Fernkampf-Namen ohne Angabe: 80/320 ft).
 */
export function angriffPlan(a: { name: string; notiz?: string }, waffen: WaffenEintrag[] = []): ZielPlan {
  const name = String(a.name ?? '').trim().toLowerCase();
  let rw = reichweiteAusText(a.notiz ?? '') ?? reichweiteAusText(a.name ?? '');
  if (!rw && name) {
    const w = waffen.find((x) => x.name.toLowerCase() === name || x.en?.toLowerCase() === name) ?? waffen.find((x) => name.includes(x.name.toLowerCase()));
    if (w) rw = reichweiteAusText(`${w.werte?.Eigenschaften ?? ''} ${w.art ?? ''}`) ?? (/fernkampf/i.test(w.art ?? '') ? { fern: 80, lang: 320 } : { nah: FT_PRO_FELD });
  }
  if (!rw) rw = RW_NAME.test(name) ? { fern: 80, lang: 320 } : { nah: FT_PRO_FELD };
  return planAusReichweite(rw);
}

function planAusReichweite(rw: { nah?: number; fern?: number; lang?: number }): ZielPlan {
  const lang = rw.lang ?? rw.fern;
  return {
    art: 'einzel',
    reichweite: Math.max(rw.nah ?? 0, lang ?? 0) || FT_PRO_FELD,
    ...(rw.nah ? { nah: rw.nah } : {}),
    ...(rw.fern && lang && lang > rw.fern ? { normal: rw.fern } : {}),
    anzahl: 1,
    mehrfach: false,
    filter: 'alle',
    liegenLassen: false,
    text: [rw.nah ? `Nahkampf ${ft(rw.nah)}` : '', rw.fern ? `Fernkampf ${rw.fern}/${lang} ft` : ''].filter(Boolean).join(' · '),
  };
}

/**
 * Zielplan einer Wertblock-Aktion: Angriff mit Reichweite aus den Daten bzw. dem Text, Rettungswurf-Aktionen mit
 * Fläche aus dem Text („30-Fuß-Kegel“, „Linie von 60 Fuß Länge und 5 Fuß Breite“, „20-Fuß-Ausstrahlung“).
 */
export function wertblockPlan(e: { text?: string; angriff?: { art?: string; reichweite?: number; fern?: number; fernMax?: number } }): ZielPlan {
  const t = String(e.text ?? '');
  const a = e.angriff;
  if (a) {
    const rw = {
      ...(a.art !== 'fern' ? { nah: a.reichweite ?? reichweiteAusText(t)?.nah ?? FT_PRO_FELD } : {}),
      ...(a.art !== 'nah' && (a.fern || reichweiteAusText(t)?.fern) ? { fern: a.fern ?? reichweiteAusText(t)?.fern, lang: a.fernMax ?? a.fern ?? reichweiteAusText(t)?.lang } : {}),
    };
    return planAusReichweite(rw);
  }
  const filter: ZielFilter = /jede[rn]? Feind/i.test(t) ? 'gegner' : 'alle';
  const basis = { art: 'flaeche' as const, anzahl: 0, mehrfach: false, filter, liegenLassen: false };
  let m = /(\d+)-Fu(ß|ss)-Kegel/i.exec(t);
  if (m) return { ...basis, reichweite: 0, flaeche: { form: 'kegel', groesse: Number(m[1]), ursprung: 'selbst' }, text: 'Selbst' };
  m = /Linie von (\d+) Fu(ß|ss) Länge und (\d+) Fu(ß|ss) Breite/i.exec(t);
  if (m) return { ...basis, reichweite: 0, flaeche: { form: 'linie', groesse: Number(m[1]), breite: Number(m[3]), ursprung: 'selbst' }, text: 'Selbst' };
  m = /(\d+)-Fu(ß|ss)-Ausstrahlung/i.exec(t);
  if (m) return { ...basis, reichweite: 0, flaeche: { form: 'kugel', groesse: Number(m[1]), ursprung: 'um' }, text: 'Selbst' };
  m = /(\d+)-Fu(ß|ss)-(Kugel|Radius)/i.exec(t) ?? /Radius von (\d+) Fu(ß|ss)/i.exec(t);
  if (m) {
    const r = /innerhalb von (\d+) Fu(ß|ss)/i.exec(t);
    return { ...basis, reichweite: r ? Number(r[1]) : null, flaeche: { form: 'kugel', groesse: Number(m[1]), ursprung: 'punkt' }, text: r ? ft(Number(r[1])) : 'Punkt' };
  }
  // Rettungswurf gegen eine Kreatur in Reichweite („eine Kreatur innerhalb von 60 Fuß“)
  const r = /innerhalb von (\d+) Fu(ß|ss)/i.exec(t);
  return { art: 'einzel', reichweite: r ? Number(r[1]) : null, anzahl: 1, mehrfach: false, filter, liegenLassen: false, text: r ? ft(Number(r[1])) : 'ohne Angabe' };
}

// ---------------------------------------------------------------- Figuren auf der Karte

/** Ding auf der Gefechtskarte: Figur oder Gegner-Marker, `n` = Größe in Feldern */
export interface ZielDing {
  id: string;
  x: number;
  y: number;
  n: number;
  /** Höhe über dem Grundboden in ft (Ebene + Flughöhe, P12); fehlt = 0 */
  z?: number;
  /** Stockwerk (P12) */
  stock?: string;
}

/** Grundgröße der Gegner-Marker in Feldern (wie src/stempel.ts) */
const GEGNER_FELDER: Record<string, number> = { gegner: 0.84, 'gegner-gross': 1.8, 'gegner-riesig': 2.8 };

/** Größe in Feldern: Figuren `groesse`, Gegner-Marker nach Art × Skala (gerundet, mindestens 1) */
const MAX_DING = 60; // Felder; größer passt auf keine Karte, und jedes Feld des Körpers wird geprüft
export function dingGroesse(d: { groesse?: unknown; art?: unknown; skala?: unknown }): number {
  if (typeof d.groesse === 'number') return Math.min(MAX_DING, Math.max(1, Math.round(d.groesse) || 1));
  const b = GEGNER_FELDER[String(d.art)] ?? 1;
  const k = typeof d.skala === 'number' && d.skala > 0 ? d.skala : 1;
  return Math.min(MAX_DING, Math.max(1, Math.round(b * k)));
}

/** Körperradius in ft über das Mittelfeld hinaus */
export const koerperRadius = (n: number) => (Math.max(1, n) - 1) * (FT_PRO_FELD / 2);

/** Abstand zweier Figuren in ft (Rand zu Rand, auf 5 ft aufgerundet, mindestens 5 ft; dieselbe Figur 0) */
export function zielAbstand(a: ZielDing, b: ZielDing, l: HexLayout): number {
  if (a.id === b.id) return 0;
  const flach = abstand(pixelZuHex(a, l), pixelZuHex(b, l)) * FT_PRO_FELD - koerperRadius(a.n) - koerperRadius(b.n);
  const d = Math.max(flach, Math.abs((a.z ?? 0) - (b.z ?? 0)));
  return Math.max(FT_PRO_FELD, Math.ceil(d / FT_PRO_FELD - 1e-9) * FT_PRO_FELD);
}

/** Abstand vom Wirker zu einem Punkt (Feld) in ft */
export function punktAbstand(w: ZielDing, p: Punkt, l: HexLayout): number {
  const d = abstand(pixelZuHex(w, l), pixelZuHex(p, l)) * FT_PRO_FELD - koerperRadius(w.n);
  return Math.max(0, Math.ceil(d / FT_PRO_FELD - 1e-9) * FT_PRO_FELD);
}

export type Reichweitenurteil = { ok: true; nachteil: boolean; nah: boolean } | { ok: false; grund: string };

/** Liegt ein Ziel im Abstand `abstandFt` in Reichweite des Plans? */
export function reichweitePruefen(plan: Pick<ZielPlan, 'reichweite' | 'normal' | 'nah'>, abstandFt: number): Reichweitenurteil {
  const nah = plan.nah !== undefined && abstandFt <= plan.nah;
  if (plan.reichweite === null) return { ok: true, nachteil: false, nah };
  if (abstandFt > plan.reichweite) return { ok: false, grund: plan.nah !== undefined && plan.reichweite === plan.nah ? (plan.nah <= FT_PRO_FELD ? 'nicht angrenzend' : `weiter als ${ft(plan.nah)}`) : 'außer Reichweite' };
  return { ok: true, nachteil: !nah && plan.normal !== undefined && abstandFt > plan.normal, nah };
}

/** Haltung (P3): Marke, sonst Spielfiguren freundlich und Gegner feindlich */
export function haltungVon(id: string, art: 'figur' | 'gegner', marken?: Record<string, { haltung?: string } | undefined>): ZielHaltung {
  const h = marken?.[id]?.haltung;
  return h === 'freundlich' || h === 'neutral' || h === 'feindlich' ? h : art === 'figur' ? 'freundlich' : 'feindlich';
}

/** Passt die Haltung zum Filter? Gegner = nicht freundlich, Verbündete = nicht feindlich */
export const filterPasst = (filter: ZielFilter, h: ZielHaltung) => filter === 'alle' || (filter === 'gegner' ? h !== 'freundlich' : h !== 'feindlich');

// ---------------------------------------------------------------- Flächen

/**
 * Fläche des Plans: Kegel/Linie mit Spitze am Wirker, „Selbst“-Würfel vor dem Wirker, Ausstrahlung um ihn,
 * sonst am Punkt. `winkel` in Grad (0 = rechts, im Uhrzeigersinn).
 */
export function planFlaeche(f: ZielFlaeche, wirker: ZielDing | null, punkt: Punkt, winkel: number, l: HexLayout): { mass: FlaechenMass; ursprung: Punkt } {
  const mass: FlaechenMass = { form: f.form, winkel: f.form === 'kugel' ? 0 : winkel, groesse: f.groesse, ...(f.form === 'linie' ? { breite: f.breite ?? FT_PRO_FELD } : {}) };
  if (!wirker || f.ursprung === 'punkt') return { mass, ursprung: punkt };
  if (f.ursprung === 'um') return { mass: { ...mass, groesse: f.groesse + koerperRadius(wirker.n) }, ursprung: { x: wirker.x, y: wirker.y } };
  if (f.form === 'wuerfel') {
    // Eine Seite des Würfels liegt am Rand des Wirkers
    const weg = (f.groesse / 2 + koerperRadius(wirker.n) + FT_PRO_FELD / 2) * pxProFt(l);
    const w = (winkel * Math.PI) / 180;
    return { mass, ursprung: { x: wirker.x + Math.cos(w) * weg, y: wirker.y + Math.sin(w) * weg } };
  }
  return { mass, ursprung: { x: wirker.x, y: wirker.y } };
}

/** Felder, die der Körper einer Figur berührt (Schlüssel „q,r“) */
export function koerperFelder(d: ZielDing, l: HexLayout): string[] {
  const mitte = pixelZuHex(d, l);
  const grenze = koerperRadius(d.n) + FT_PRO_FELD / 2;
  const n = Math.floor(grenze / FT_PRO_FELD + 1e-9);
  return umkreis(mitte, n)
    .filter((h) => abstand(h, mitte) * FT_PRO_FELD <= grenze + 1e-9)
    .map(hexSchluessel);
}

/** Getroffene Figuren einer Fläche (IDs in der Reihenfolge von `dinge`); `ohne` = Wirker bei Kegel/Linie/Würfel */
export function flaechenZiele(
  mass: FlaechenMass,
  ursprung: Punkt,
  dinge: ZielDing[],
  l: HexLayout,
  raster?: { breite: number; hoehe: number },
  ohne?: string,
  frei?: (von: Punkt, h: Hex) => boolean,
): string[] {
  const felder = new Set(getroffeneFelder(mass, ursprung, l, raster, frei).map(hexSchluessel));
  return dinge.filter((d) => d.id !== ohne && koerperFelder(d, l).some((k) => felder.has(k))).map((d) => d.id);
}

/** Schließt die Fläche den Wirker aus? (Kegel, Linie und Würfel vom Wirker aus, Ausstrahlung „um“ ihn) */
export const ohneWirker = (f: ZielFlaeche) => f.ursprung !== 'punkt';

/** Sichtprüfung (P22): `frei(von, feld)` = Sichtlinie; `flaechen` = Mauern schirmen auch Flächen ab */
export interface ZielSicht {
  frei: (von: Punkt, h: Hex) => boolean;
  flaechen?: boolean;
}

/** Sieht der Wirker das Ziel? Mindestens ein Feld seines Körpers mit Sichtlinie von der Mitte des Wirkers (volle Deckung sperrt) */
export function zielSichtbar(wirker: ZielDing, ziel: ZielDing, l: HexLayout, sicht?: ZielSicht): boolean {
  if (!sicht || wirker.id === ziel.id) return true;
  return koerperFelder(ziel, l).some((k) => sicht.frei(wirker, hexAusSchluessel(k)));
}

/** Feldmitte zu einem Bildpunkt */
export const feldMitte = (p: Punkt, l: HexLayout): Punkt => hexZuPixel(pixelZuHex(p, l), l);

// ---------------------------------------------------------------- Nachprüfung (Server)

/** Was der Zielmodus zur Wurfkarte mitschickt */
export interface ZielAngabe {
  /** Figur/Gegner-Marker, der zaubert bzw. angreift */
  wirker?: string;
  /** Gesetzte Fläche: Ursprung (Punkt-Flächen) bzw. Richtung */
  flaeche?: { x: number; y: number; winkel: number };
}

/**
 * Ziele nachprüfen: nur Ziele in Reichweite bzw. in der Fläche bleiben. `dinge` = Figuren und Gegner-Marker der Karte.
 * Ohne Wirker (Spieler ohne Figur) bleibt alles; Flächen ohne Angabe: nur Ziele in Reichweite + Flächengröße.
 */
export function zieleNachpruefen(
  plan: ZielPlan,
  dinge: ZielDing[],
  ziele: string[],
  angabe: ZielAngabe,
  l: HexLayout,
  raster?: { breite: number; hoehe: number },
  sicht?: ZielSicht,
): { ziele: string[]; abgelehnt: string[] } {
  const wirker = dinge.find((d) => d.id === angabe.wirker);
  if (!wirker) return { ziele, abgelehnt: [] };
  const ok = new Set<string>();
  if (plan.art === 'selbst') ok.add(wirker.id);
  else if (plan.art === 'einzel') {
    for (const d of dinge) if (reichweitePruefen(plan, zielAbstand(wirker, d, l)).ok && zielSichtbar(wirker, d, l, sicht)) ok.add(d.id);
  } else if (plan.flaeche) {
    const f = plan.flaeche;
    const a = angabe.flaeche;
    if (a && Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(a.winkel)) {
      const punkt = feldMitte(a, l);
      const imBereich = f.ursprung !== 'punkt' || plan.reichweite === null || punktAbstand(wirker, punkt, l) <= plan.reichweite;
      if (imBereich) {
        const { mass, ursprung } = planFlaeche(f, wirker, punkt, a.winkel, l);
        for (const id of flaechenZiele(mass, ursprung, dinge, l, raster, ohneWirker(f) ? wirker.id : undefined, sicht?.flaechen ? sicht.frei : undefined)) ok.add(id);
      }
    } else {
      const weit = (f.ursprung === 'punkt' ? (plan.reichweite ?? Infinity) : 0) + f.groesse * (f.form === 'kugel' ? 2 : 1.5);
      for (const d of dinge) if (d.id !== wirker.id && zielAbstand(wirker, d, l) <= weit) ok.add(d.id);
    }
  }
  return { ziele: ziele.filter((id) => ok.has(id)), abgelehnt: ziele.filter((id) => !ok.has(id)) };
}

/** Figuren und Gegner-Marker einer Gefechtskarte (Rohdaten) als Dinge mit Größe */
export function kartenDinge(daten: unknown): ZielDing[] {
  const d = (daten && typeof daten === 'object' ? daten : {}) as { figuren?: unknown; stempel?: unknown; marken?: unknown };
  const ebenen = stockListe(d);
  const marken = (d.marken && typeof d.marken === 'object' ? d.marken : {}) as Record<string, { hoehe?: unknown } | undefined>;
  const liste = (v: unknown) => (Array.isArray(v) ? v : []).filter((x): x is Record<string, unknown> => !!x && typeof x === 'object');
  const ding = (x: Record<string, unknown>, n: number): ZielDing | null =>
    typeof x.id === 'string' && typeof x.x === 'number' && typeof x.y === 'number'
      ? (() => {
          const stock = stockVon(x, ebenen);
          const flug = marken[x.id as string]?.hoehe;
          const z = stockHoehe(ebenen, stock) + (typeof flug === 'number' && Number.isFinite(flug) ? flug : 0);
          return { id: x.id as string, x: x.x as number, y: x.y as number, n, stock, ...(z ? { z } : {}) };
        })()
      : null;
  return [
    ...liste(d.figuren).map((f) => ding(f, dingGroesse({ groesse: typeof f.groesse === 'number' ? f.groesse : 1 }))),
    ...liste(d.stempel)
      .filter((s) => String(s.art) in GEGNER_FELDER)
      .map((s) => ding(s, dingGroesse({ art: s.art, skala: s.skala }))),
  ].filter((x): x is ZielDing => !!x);
}
