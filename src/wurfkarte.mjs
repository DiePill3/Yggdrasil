// Wurfkarten (P6): Regeln für Angriffe und Zauber aus dem 5e-Bogen bzw. Wertblock – für Browser und Server.
// Der Server würfelt (server/wurfkarten.mjs) und trägt die Karte ins Wurfprotokoll ein; der Browser zeigt sie an
// (components/Wurfkarte.tsx). Würfelformeln wie bei den Zufallstabellen (zufall.mjs).
// Prüffälle: `npm run pruefen:wurfkarten`.
import { formelLesen, formelText, formelWuerfeln } from './zufall.mjs';

// ---------------------------------------------------------------- Schadensarten

/** IDs wie in der Bibliothek (P8, `Schadensart`) → Anzeigename */
export const SCHADENSARTEN = {
  saeure: 'Säure',
  wucht: 'Wucht',
  kaelte: 'Kälte',
  feuer: 'Feuer',
  energie: 'Energie',
  blitz: 'Blitz',
  nekrotisch: 'nekrotisch',
  stich: 'Stich',
  gift: 'Gift',
  psychisch: 'psychisch',
  gleissend: 'gleißend',
  hieb: 'Hieb',
  schall: 'Schall',
};

const ART_MUSTER = [
  [/s(ä|ae)ure/, 'saeure'],
  [/wucht/, 'wucht'],
  [/k(ä|ae)lte/, 'kaelte'],
  [/feuer/, 'feuer'],
  [/energie|kraft/, 'energie'],
  [/blitz/, 'blitz'],
  [/nekrot/, 'nekrotisch'],
  [/stich/, 'stich'],
  [/gift/, 'gift'],
  [/psych/, 'psychisch'],
  [/glei(ß|ss)|strahlend/, 'gleissend'],
  [/hieb/, 'hieb'],
  [/schall|donner/, 'schall'],
];

/** Alle Schadensarten, die in einem Text genannt werden (Resistenzen aus dem Wertblock: „Kälte, Feuer“). */
export function artenAusText(text) {
  const t = String(text ?? '').toLowerCase();
  return ART_MUSTER.filter(([re]) => re.test(t)).map(([, id]) => id);
}

/** Die zuerst genannte Schadensart („Hiebschaden“ → hieb); undefined, wenn keine. */
export function schadensart(text) {
  const t = String(text ?? '').toLowerCase();
  let beste;
  for (const [re, id] of ART_MUSTER) {
    const m = re.exec(t);
    if (m && (!beste || m.index < beste.i)) beste = { i: m.index, id };
  }
  return beste?.id;
}

// ---------------------------------------------------------------- Würfelformeln

const AUSDRUCK = String.raw`\d*[wWdD]\d+(?:\s*[+\-−]\s*\d+(?![\dwWdD]))*|\d+`;

/**
 * Schaden aus einem Text: „1W8+3 Hieb“, „1W8 Hieb + 1W6 Feuer“, Wertblock „13 (2W6 + 6) Hieb + 3 (1W6) Feuer“,
 * „21 (6W6) Giftschaden“. → [{ wuerfel: „2W6+6“, art?: „hieb“ }]
 */
export function schadenAusText(text) {
  const s = String(text ?? '').slice(0, 2000).replace(/−/g, '-'); // längere Angaben sind kein Schaden, das Suchen würde nur langsam (P28)
  const teile = [];
  if (/\(\s*\d*[wWdD]\d+/.test(s)) {
    for (const m of s.matchAll(/\d+\s*\(([^)]*)\)\s*([^\s+,.;()]*)/g)) {
      const wuerfel = m[1].replace(/\s+/g, '');
      if (formelLesen(wuerfel)) teile.push({ wuerfel, ...art(m[2]) });
    }
    return teile;
  }
  for (const seg of s.split(/\s*(?:\+|plus|und)\s*(?=\d*[wWdD]\d)/i)) {
    const m = new RegExp(`^\\s*(${AUSDRUCK})\\s*(.*)$`).exec(seg);
    if (!m) continue;
    const wuerfel = m[1].replace(/\s+/g, '');
    if (formelLesen(wuerfel)) teile.push({ wuerfel, ...art(m[2]) });
  }
  return teile;
}
const art = (t) => {
  const a = schadensart(t);
  return a ? { art: a } : {};
};

/** Formel `a` plus `n`-mal Formel `b`; gleiche Würfel werden zusammengezählt („8W6“ + 2 × „1W6“ → „10w6“). */
export function formelPlus(a, b, n = 1) {
  const fa = formelLesen(a);
  const fb = b && n > 0 ? formelLesen(b) : null;
  if (!fa) return a;
  if (!fb) return formelText(fa);
  const teile = fa.teile.map((t) => ({ ...t }));
  for (const t of fb.teile) {
    if ('wert' in t) {
      const z = teile.find((x) => 'wert' in x && x.vz === t.vz);
      if (z) z.wert += t.wert * n;
      else teile.push({ ...t, wert: t.wert * n });
      continue;
    }
    const w = teile.find((x) => !('wert' in x) && x.seiten === t.seiten && x.vz === t.vz);
    if (w) w.anzahl += t.anzahl * n;
    else teile.push({ ...t, anzahl: t.anzahl * n });
  }
  // Zahlen ans Ende („10w6+4“)
  teile.sort((x, y) => Number('wert' in x) - Number('wert' in y));
  return formelText({ teile });
}

/** Würfelt eine Formel; `kritisch` = alle Würfel doppelt so oft (kritischer Treffer). */
export function formelRollen(wuerfel, { zufall = Math.random, kritisch = false } = {}) {
  const f = formelLesen(wuerfel);
  if (!f) return null;
  const g = kritisch ? { ...f, teile: f.teile.map((t) => ('wert' in t ? t : { ...t, anzahl: t.anzahl * 2 })) } : f;
  const { summe, einzeln } = formelWuerfeln(g, zufall);
  return { ausdruck: formelText(g), einzeln, summe: Math.max(0, summe) };
}

const w20 = (zufall) => 1 + Math.min(19, Math.floor(zufall() * 20));

/** W20 mit Vorteil/Nachteil: { wurf, verworfen? } */
export function w20Rollen(art = 'normal', zufall = Math.random) {
  const a = w20(zufall);
  if (art !== 'vorteil' && art !== 'nachteil') return { wurf: a };
  const b = w20(zufall);
  const wurf = art === 'vorteil' ? Math.max(a, b) : Math.min(a, b);
  return { wurf, verworfen: wurf === a ? b : a };
}

// ---------------------------------------------------------------- Kennwerte aus Bogen und Wertblock
// Dieselben Formeln wie src/dnd5e.ts (bogenWerte, blockWerte) – hier ohne TypeScript, damit der Server sie nutzt.
// Die Prüffälle vergleichen beide.

const ATTR = ['st', 'ge', 'ko', 'in', 'we', 'ch'];
const ATTR_NAME = { st: 'Stärke', ge: 'Geschicklichkeit', ko: 'Konstitution', in: 'Intelligenz', we: 'Weisheit', ch: 'Charisma' };
export const ATTR_KURZ = { st: 'ST', ge: 'GE', ko: 'KO', in: 'IN', we: 'WE', ch: 'CH' };
export const attrName = (a) => ATTR_NAME[a] ?? a;

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const zahl = (v, std) => (typeof v === 'number' && Number.isFinite(v) ? v : std);
const text = (v) => (typeof v === 'string' ? v : '');
const modVon = (w) => Math.floor((w - 10) / 2);
const ubStufe = (s) => 2 + Math.floor((Math.min(20, Math.max(1, s || 1)) - 1) / 4);
function ubHg(hg) {
  const t = String(hg ?? '').trim().replace(',', '.');
  const b = t.match(/^(\d+)\s*\/\s*(\d+)$/);
  const z = b ? Number(b[1]) / Number(b[2] || 1) : Number(t) || 0;
  return z < 5 ? 2 : 2 + Math.ceil((Math.min(30, z) - 4) / 4);
}
const attribute = (v) => Object.fromEntries(ATTR.map((a) => [a, zahl(obj(v)[a], 10)]));
const attrListe = (v) => (Array.isArray(v) ? v.filter((a) => ATTR.includes(a)) : []);

/** Kennwerte eines 5e-Charakterbogens (Rohdaten wie gespeichert). */
export function bogenKennwerte(roh) {
  const o = obj(roh);
  const stufe = zahl(o.stufe, 1);
  const ub = typeof o.uebungsbonus === 'number' ? o.uebungsbonus : ubStufe(stufe);
  const werte = attribute(o.attribute);
  const mod = Object.fromEntries(ATTR.map((a) => [a, modVon(werte[a])]));
  const geuebt = attrListe(o.rettungswuerfe);
  const za = ATTR.includes(o.zauberAttribut) ? o.zauberAttribut : '';
  const angriffe = (Array.isArray(o.angriffe) ? o.angriffe : []).map(obj);
  const zauber = (Array.isArray(o.zauber) ? o.zauber : []).map(obj);
  return {
    name: text(o.name).trim(),
    stufe,
    ub,
    mod,
    rk: zahl(o.rk, 10),
    tpMax: zahl(o.tpMax, 8),
    tp: zahl(o.tpAktuell, zahl(o.tpMax, 8)),
    tpTemp: zahl(o.tpTemp, 0),
    rettung: (a) => mod[a] + (geuebt.includes(a) ? ub : 0),
    zauberMod: za ? mod[za] : undefined,
    zauberSg: za ? 8 + ub + mod[za] : undefined,
    zauberAngriff: za ? ub + mod[za] : undefined,
    /** Angriff `id` als Aktion (Treffer + Schaden mit Attributsmodifikator) */
    angriff(id) {
      const a = angriffe.find((x) => x.id === id);
      if (!a) return null;
      const at = ATTR.includes(a.attribut) ? a.attribut : '';
      const bonus = (at ? mod[at] : 0) + (a.geuebt !== false ? ub : 0) + zahl(a.bonus, 0);
      const sm = a.schadenMod !== false && at ? mod[at] : 0;
      const schaden = schadenAusText(text(a.schaden));
      if (schaden.length && sm) schaden[0] = { ...schaden[0], wuerfel: formelPlus(schaden[0].wuerfel, String(sm)) };
      return { art: 'angriff', name: text(a.name).trim() || 'Angriff', angriff: { bonus }, schaden };
    },
    zauberEintrag: (id) => zauber.find((x) => x.id === id) ?? null,
  };
}

/** Kennwerte eines 5e-Wertblocks: RK, Rettungswürfe, Resistenzen usw. */
export function blockKennwerte(roh) {
  const o = obj(roh);
  const ub = ubHg(text(o.hg) || '1');
  const werte = attribute(o.attribute);
  const mod = Object.fromEntries(ATTR.map((a) => [a, modVon(werte[a])]));
  const geuebt = attrListe(o.rettungswuerfe);
  return {
    name: text(o.name).trim(),
    ub,
    mod,
    rk: zahl(o.rk, 12),
    rettung: (a) => mod[a] + (geuebt.includes(a) ? ub : 0),
    abwehr: abwehrAusText({ resistenzen: o.resistenzen, anfaelligkeiten: o.anfaelligkeiten, immunitaeten: o.immunitaeten }),
  };
}

/** Resistenzen/Anfälligkeiten/Immunitäten als Listen von Schadensarten */
export function abwehrAusText(t) {
  return {
    resistenz: artenAusText(t?.resistenzen),
    anfaellig: artenAusText(t?.anfaelligkeiten),
    immun: artenAusText(t?.immunitaeten),
  };
}

// ---------------------------------------------------------------- Aktionen

/**
 * Aktion = was gewürfelt wird:
 * { art: 'angriff'|'zauber'|'aktion', name, angriff?: { bonus }, rettung?: { attr, sg, halb }, schaden: [{ wuerfel, art? }],
 *   heilung?: Formel, grad?, grundgrad?, ziele?, hinweis? }
 */
export function aktionPruefen(roh) {
  const o = obj(roh);
  const ganz = (v, min, max) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(max, Math.max(min, v))) : undefined);
  const schaden = (Array.isArray(o.schaden) ? o.schaden : [])
    .slice(0, 6)
    .map(obj)
    .filter((s) => formelLesen(text(s.wuerfel)))
    .map((s) => ({ wuerfel: text(s.wuerfel).slice(0, 40), ...(s.art in SCHADENSARTEN ? { art: s.art } : {}) }));
  const bonus = ganz(obj(o.angriff).bonus, -20, 40);
  const r = obj(o.rettung);
  const sg = ganz(r.sg, 1, 40);
  const heilung = text(o.heilung) && formelLesen(text(o.heilung)) ? text(o.heilung).slice(0, 40) : undefined;
  const grad = ganz(o.grad, 0, 9);
  const grundgrad = ganz(o.grundgrad, 0, 9);
  const ziele = ganz(o.ziele, 1, 20);
  const a = {
    art: ['angriff', 'zauber', 'aktion'].includes(o.art) ? o.art : 'aktion',
    name: text(o.name).trim().slice(0, 80) || 'Aktion',
    ...(bonus !== undefined && 'angriff' in o ? { angriff: { bonus } } : {}),
    ...(sg !== undefined && ATTR.includes(r.attr) ? { rettung: { attr: r.attr, sg, halb: r.halb === true } } : {}),
    schaden,
    ...(heilung ? { heilung } : {}),
    ...(grad !== undefined ? { grad } : {}),
    ...(grundgrad !== undefined ? { grundgrad } : {}),
    ...(ziele !== undefined ? { ziele } : {}),
    ...(text(o.hinweis) ? { hinweis: text(o.hinweis).slice(0, 300) } : {}),
  };
  return a.angriff || a.rettung || a.schaden.length || a.heilung ? a : null;
}

/** Zaubertrick-Faktor nach Charakterstufe (Stufe 5/11/17) */
export const trickFaktor = (stufe) => (stufe >= 17 ? 4 : stufe >= 11 ? 3 : stufe >= 5 ? 2 : 1);

/**
 * Zauber aus der Bibliothek (P8) als Aktion: Grad/Hochstufen aus `skalierung`, Zaubertricks nach Stufe.
 * `werte` = { grad?, stufe, sg?, angriff?, mod? } (Zauber-SG, Zauberangriff, Modifikator des Zauberattributs).
 */
export function zauberAktion(z, werte) {
  const grund = zahl(z.grad, 0);
  const grad = grund === 0 ? 0 : Math.min(9, Math.max(grund, zahl(werte?.grad, grund)));
  const sk = z.skalierung;
  const extra = sk?.art === 'grad' ? grad - grund : sk?.art === 'stufe' ? trickFaktor(zahl(werte?.stufe, 1)) - 1 : 0;
  const schaden = (Array.isArray(z.schaden) ? z.schaden : []).map((s) => ({ wuerfel: formelPlus(s.wuerfel, '', 0), ...(s.art ? { art: s.art } : {}) }));
  let heilung = z.heilung ? String(z.heilung).replace(/\s*\+\s*Mod\.?/i, () => { const m = zahl(werte?.mod, 0); return m ? (m > 0 ? `+${m}` : `${m}`) : ''; }) : undefined;
  if (extra > 0 && sk?.wuerfel) {
    if (schaden.length) schaden[0] = { ...schaden[0], wuerfel: formelPlus(schaden[0].wuerfel, sk.wuerfel, extra) };
    else if (heilung) heilung = formelPlus(heilung, sk.wuerfel, extra);
  }
  if (heilung) heilung = formelPlus(heilung, '', 0);
  const ziele = z.ziele ? z.ziele + (sk?.art === 'grad' && sk.ziele ? sk.ziele * extra : 0) : undefined;
  const halb = /hälfte|halbe[nr]? schaden/i.test(String(z.text ?? ''));
  return aktionPruefen({
    art: 'zauber',
    name: z.name,
    ...(z.angriff && typeof werte?.angriff === 'number' ? { angriff: { bonus: werte.angriff } } : {}),
    ...(z.rettungswurf && typeof werte?.sg === 'number' ? { rettung: { attr: z.rettungswurf, sg: werte.sg, halb } } : {}),
    schaden,
    ...(heilung ? { heilung } : {}),
    grad,
    grundgrad: grund,
    ...(ziele ? { ziele } : {}),
    ...(sk?.text && extra > 0 ? { hinweis: sk.text } : {}),
  });
}

/**
 * Aktion aus einem Wertblock-Eintrag (Text nach dem Ersetzen der Platzhalter): Angriff aus `angriff`,
 * sonst Rettungswurf aus dem Text („*Konstitutionsrettungswurf:* SG 11 … *Fehlschlag:* 21 (6W6) Giftschaden.
 * *Erfolg:* halber Schaden.“). null, wenn nichts zu würfeln ist.
 */
export function wertblockAktion(e) {
  const name = text(e?.name).trim().replace(/\.$/, '') || 'Aktion';
  const t = text(e?.text);
  if (e?.angriff && typeof e.angriff.bonus === 'number') {
    const treffer = t.split(/\*?Treffer:?\*?:?/i)[1] ?? '';
    const schaden = schadenAusText(e.angriff.schaden || treffer);
    return aktionPruefen({ art: 'angriff', name, angriff: { bonus: e.angriff.bonus }, schaden });
  }
  const sg = /SG\s*(\d+)/.exec(t);
  const attr = ATTR.find((a) => new RegExp(`${ATTR_NAME[a]}s?[-\\s]?rettungswurf|rettungswurf auf ${ATTR_NAME[a]}`, 'i').test(t));
  if (!sg || !attr) return null;
  const fehl = /Fehlschlag:?\*?:?(.*?)(\*?Erfolg|$)/is.exec(t);
  const erfolg = /Erfolg:?\*?:?([^*]*)/i.exec(t)?.[1] ?? '';
  return aktionPruefen({
    art: 'aktion',
    name,
    rettung: { attr, sg: Number(sg[1]), halb: /halb|hälfte/i.test(erfolg) },
    schaden: schadenAusText(fehl ? fehl[1] : t),
  });
}

// ---------------------------------------------------------------- Würfeln

/**
 * Würfelt eine Aktion: Angriffswurf (Vorteil/Nachteil; natürliche 20 = kritisch, Schadenswürfel doppelt),
 * Schaden je Art, Heilung. `art` = normal|vorteil|nachteil.
 */
export function aktionWuerfeln(aktion, { art = 'normal', zufall = Math.random } = {}) {
  let angriff;
  if (aktion.angriff) {
    const w = w20Rollen(art, zufall);
    const krit = w.wurf === 20 ? 'erfolg' : w.wurf === 1 ? 'patzer' : undefined;
    angriff = { bonus: aktion.angriff.bonus, wurf: w.wurf, ...(w.verworfen ? { verworfen: w.verworfen } : {}), art: w.verworfen ? art : 'normal', summe: w.wurf + aktion.angriff.bonus, ...(krit ? { krit } : {}) };
  }
  const kritisch = angriff?.krit === 'erfolg';
  const schaden = aktion.schaden.map((s) => ({ ...formelRollen(s.wuerfel, { zufall, kritisch }), ...(s.art ? { art: s.art } : {}) }));
  const heilung = aktion.heilung ? formelRollen(aktion.heilung, { zufall }) : undefined;
  return {
    ...(angriff ? { angriff } : {}),
    ...(aktion.rettung ? { rettung: aktion.rettung } : {}),
    schaden,
    ...(heilung ? { heilung } : {}),
    kritisch,
  };
}

/** Trifft der Angriff ein Ziel mit RK `rk`? Natürliche 20 immer, natürliche 1 nie; ohne RK undefined. */
export function trifft(angriff, rk) {
  if (!angriff) return undefined;
  if (angriff.krit === 'erfolg') return true;
  if (angriff.krit === 'patzer') return false;
  return typeof rk === 'number' ? angriff.summe >= rk : undefined;
}

/** Rettungswurf eines Ziels gegen SG */
export function rettungWuerfeln(bonus, sg, { art = 'normal', zufall = Math.random } = {}) {
  const w = w20Rollen(art, zufall);
  const summe = w.wurf + bonus;
  return { wurf: w.wurf, ...(w.verworfen ? { verworfen: w.verworfen, art } : {}), bonus, summe, geschafft: summe >= sg };
}

export const MODI = ['voll', 'halb', 'doppelt', 'kein', 'heilung'];
const FAKTOR = { voll: 1, halb: 0.5, doppelt: 2, kein: 0 };

/** Vorschlag für „anwenden“ je Ziel: Heilung, Treffer/Fehlschlag voll, geschafft halb (wenn die Daten es sagen) */
export function standardModus(karte, ziel) {
  if (!karte.schaden?.length && karte.heilung) return 'heilung';
  if (karte.angriff) return ziel?.trifft === false ? 'kein' : 'voll';
  if (karte.rettung && ziel?.rettung) return ziel.rettung.geschafft ? (karte.rettung.halb ? 'halb' : 'kein') : 'voll';
  return 'voll';
}

/**
 * Schaden für ein Ziel: je Schadensart erst der Modus (halb/doppelt), dann Immunität (0), Resistenz (½),
 * Anfälligkeit (×2); abgerundet wird am Ende. → { menge, teile: [{ art, summe, wirkung? }] }
 */
export function schadenBerechnen(schaden, modus, abwehr) {
  const f = FAKTOR[modus] ?? 1;
  let gesamt = 0;
  const teile = (schaden ?? []).map((s) => {
    let v = s.summe * f;
    let wirkung;
    if (s.art && abwehr?.immun?.includes(s.art)) {
      v = 0;
      wirkung = 'immun';
    } else {
      if (s.art && abwehr?.resistenz?.includes(s.art)) {
        v /= 2;
        wirkung = 'resistenz';
      }
      if (s.art && abwehr?.anfaellig?.includes(s.art)) {
        v *= 2;
        wirkung = wirkung ? undefined : 'anfaellig'; // beides hebt sich auf
      }
    }
    gesamt += v;
    return { ...(s.art ? { art: s.art } : {}), summe: s.summe, ...(wirkung ? { wirkung } : {}) };
  });
  return { menge: Math.floor(gesamt), teile };
}

/** TP nach Schaden (erst temporäre TP) bzw. Heilung (höchstens bis zum Maximum). */
export function tpNach({ tp, tpMax, tpTemp = 0 }, menge, heilung = false) {
  const alt = tp ?? tpMax ?? 0;
  if (heilung) {
    const neu = tpMax !== undefined && tpMax > 0 ? Math.min(tpMax, Math.max(alt, 0) + menge) : Math.max(alt, 0) + menge;
    return { tp: neu, tpTemp };
  }
  const vonTemp = Math.min(tpTemp, menge);
  return { tp: Math.max(0, alt - (menge - vonTemp)), tpTemp: tpTemp - vonTemp };
}

/** SG des Konzentrationswurfs nach Schaden (mind. 10, höchstens 30) */
export const konzentrationSg = (menge) => Math.min(30, Math.max(10, Math.floor(menge / 2)));

// ---------------------------------------------------------------- Rechte

/** Wer darf eine Wurfkarte erzeugen? Spielleitung immer, Spieler nur aus dem eigenen Bogen. */
export const darfErzeugen = ({ dm, eigenerBogen }, quelle) => dm || (quelle?.art === 'bogen' && !!eigenerBogen && quelle.dok === eigenerBogen);

/** Rettungswurf eines Ziels: Gegner würfelt die Spielleitung, eine Spielerfigur ihr Spieler (oder die Spielleitung). */
export const darfRettung = ({ dm, spielerId }, ziel) => dm || (ziel?.art === 'figur' && !!spielerId && ziel.spieler === spielerId);

/** Schaden/Heilung anwenden: Spielleitung immer; Spieler auf Spielerfiguren, auf Gegner nur mit Einstellung. */
export const darfAnwenden = ({ dm, spielerGegner }, ziel) => dm || ziel?.art === 'figur' || (ziel?.art === 'gegner' && spielerGegner === true);

// ---------------------------------------------------------------- Ziele auf der Gefechtskarte

const GEGNER_ARTEN = ['gegner', 'gegner-gross', 'gegner-riesig'];

/**
 * Mögliche Ziele auf einer Gefechtskarte: die Teilnehmer der Kampfleiste, ohne Kampf alle Figuren und Gegner-Marker.
 * `daten` für Spieler schon gefiltert (sichtbaresDokument). → [{ id, art, name, spieler? }]
 */
export function zielKandidaten(daten) {
  const d = obj(daten);
  const figuren = (Array.isArray(d.figuren) ? d.figuren : []).map(obj).filter((f) => f.id);
  const gegner = (Array.isArray(d.stempel) ? d.stempel : []).map(obj).filter((s) => s.id && GEGNER_ARTEN.includes(s.art));
  const figur = (id) => figuren.find((f) => f.id === id);
  const marker = (id) => gegner.find((s) => s.id === id);
  const eintrag = (id, art, name) => {
    const f = art === 'figur' ? figur(id) : undefined;
    return { id, art, name: String(name || (art === 'figur' ? 'Figur' : 'Gegner')).slice(0, 80), ...(f?.spieler ? { spieler: f.spieler } : {}) };
  };
  const k = obj(d.kampf);
  if (Array.isArray(k.teilnehmer) && k.teilnehmer.length) {
    return k.teilnehmer
      .map(obj)
      .filter((t) => t.id && (t.art === 'gegner' ? marker(t.id) : figur(t.id)))
      .map((t) => eintrag(t.id, t.art === 'gegner' ? 'gegner' : 'figur', t.art === 'gegner' ? t.name || marker(t.id)?.name : figur(t.id)?.name || t.name));
  }
  return [...figuren.map((f) => eintrag(f.id, 'figur', f.name)), ...gegner.map((s) => eintrag(s.id, 'gegner', s.name))];
}

// ---------------------------------------------------------------- Anzeige

export const MODUS_TEXT = { voll: 'voll', halb: 'halb', doppelt: 'doppelt', kein: 'kein Schaden', heilung: 'Heilung' };
export const WIRKUNG_TEXT = { resistenz: 'Resistenz', anfaellig: 'Anfälligkeit', immun: 'Immunität' };
export const artName = (a) => (a ? (SCHADENSARTEN[a] ?? a) : '');
