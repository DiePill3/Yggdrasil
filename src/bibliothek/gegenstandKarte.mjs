// Aus einem Bibliothekseintrag (src/bibliothek/gegenstaende/*.json) wird eine Gegenstand-Karte (P13).
// Reines JavaScript ohne Abhängigkeiten: der Server (server/bibliothek.mjs) legt damit Karten an, der Auswahl-Dialog
// zeigt damit Preis und Werte. Typen in gegenstandKarte.d.mts.

export const QUELLE_KURZ = 'SRD 5.2.1 (CC BY 4.0)';
/** Ordner, in dem neue Gegenstand-Karten landen */
export const ORDNER = 'Gegenstände';

export const SELTENHEITEN = ['gewöhnlich', 'ungewöhnlich', 'selten', 'sehr selten', 'legendär', 'artefakt'];
/** Optionen der Eigenschaft „Seltenheit“ wie in der Kartenvorlage „Gegenstand“ */
const SELTENHEIT_OPTIONEN = ['Gewöhnlich', 'Ungewöhnlich', 'Selten', 'Sehr selten', 'Legendär', 'Artefakt'];
const gross = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** Richtwerte des SRD 5.2 für magische Gegenstände nach Seltenheit (GM); Verbrauchsgegenstände kosten die Hälfte. */
const RICHTWERT_GM = { gewöhnlich: 100, ungewöhnlich: 400, selten: 4000, 'sehr selten': 40000, legendär: 200000 };

const KP_JE = { KP: 1, SP: 10, EP: 50, GM: 100, PM: 1000 };

/** „1.500 GM“ → 150000 (Kupferstücke); unlesbar → null */
export function preisInKp(preis) {
  const m = /^\s*([\d.,]+)\s*(KP|SP|EP|GM|PM)\b/i.exec(String(preis ?? ''));
  if (!m) return null;
  const zahl = Number(m[1].replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(zahl) ? Math.round(zahl * KP_JE[m[2].toUpperCase()]) : null;
}

const tausender = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** Ausführung: Eintrag mit eingemischter Variante (Name, Seltenheit, Preis, Werte). */
export function ausfuehrung(eintrag, varianteId) {
  const v = varianteId ? (eintrag.varianten ?? []).find((x) => x.id === varianteId) : null;
  if (!v) return eintrag;
  return {
    ...eintrag,
    name: v.name,
    en: v.en,
    seltenheit: v.seltenheit ?? eintrag.seltenheit,
    preis: v.preis !== undefined ? v.preis : eintrag.preis,
    werte: { ...(eintrag.werte ?? {}), ...(v.werte ?? {}) },
  };
}

/**
 * Preis als Text und in Kupfer. Magische ohne Preis bekommen den Richtwert der Seltenheit (SRD-Tabelle
 * „Magic Item Rarities and Values“, Verbrauchsgegenstände außer Schriftrollen die Hälfte) plus den Preis des Grundgegenstands.
 */
export function preisVon(g, basisEintrag = null) {
  if (g.preis) return { text: g.preis, kp: preisInKp(g.preis), richtwert: false };
  const gm = RICHTWERT_GM[g.seltenheit];
  if (g.kategorie !== 'magisch' || !gm) return { text: '', kp: null, richtwert: false };
  const kp = (g.verbrauch && !g.id.startsWith('spell-scroll') ? gm / 2 : gm) * 100 + (preisInKp(basisEintrag?.preis) ?? 0);
  const text = kp % 100 ? `${tausender(Math.floor(kp / 100))} GM ${kp % 100} KP` : `${tausender(kp / 100)} GM`;
  return { text: `ca. ${text}`, kp, richtwert: true };
}

const UNTERTYP = {
  waffe: 'Waffe',
  ruestung: 'Rüstung',
  ausruestung: 'Ausrüstung',
  werkzeug: 'Werkzeug',
  reittier: 'Reittier',
  fahrzeug: 'Fahrzeug',
  paket: 'Ausrüstungspaket',
  magisch: 'Magischer Gegenstand',
};

/** Schlüssel für „derselbe Gegenstand“ (Eigenschaft „Bibliothek“ auf der Karte) */
export const bibSchluessel = ({ id, variante, basis }) => ['srd', id, variante || '', basis || ''].filter(Boolean).join(':');

const gewichtText = (n) => (typeof n === 'number' && n > 0 ? `${String(n).replace('.', ',')} Pfd.` : '');

/**
 * Karte (ohne ID/Ordner) zu einem Eintrag. `basisEintrag` ist der Grundgegenstand bei magischen Waffen/Rüstungen,
 * `besitzer` der Kartenname des Besitzers (leer = freie Karte).
 */
export function karteAusGegenstand(eintrag, { variante = '', basisEintrag = null, besitzer = '', anzahl = 1 } = {}) {
  const g = ausfuehrung(eintrag, variante);
  const titel = basisEintrag ? `${g.name} (${basisEintrag.name})` : g.name;
  const preis = preisVon(g, basisEintrag);
  const eig = [];
  const text = (name, wert) => wert && eig.push({ name, art: 'text', wert: String(wert) });
  eig.push({ name: 'Besitzer', art: 'verweis', wert: besitzer ? [besitzer] : [] });
  eig.push({ name: 'Anzahl', art: 'zahl', wert: String(Math.max(1, Math.round(anzahl) || 1)) });
  if (SELTENHEITEN.includes(g.seltenheit))
    eig.push({ name: 'Seltenheit', art: 'auswahl', wert: gross(g.seltenheit), optionen: SELTENHEIT_OPTIONEN });
  text('Wert', preis.text);
  text('Gewicht', gewichtText(basisEintrag?.gewicht ?? g.gewicht));
  text('Art', basisEintrag ? `${g.art} – ${basisEintrag.name}` : g.art);
  if (g.einstimmung) text('Einstimmung', g.einstimmung === 'ja' ? 'erforderlich' : `erforderlich (${g.einstimmung})`);
  // Werte des Grundgegenstands zuerst, die des magischen Gegenstands überschreiben sie
  for (const [k, w] of Object.entries({ ...(basisEintrag?.werte ?? {}), ...(g.werte ?? {}) })) text(k, w);
  text('Bibliothek', bibSchluessel({ id: eintrag.id, variante, basis: basisEintrag?.id }));

  const aliase = [...new Set([g.en, ...(basisEintrag ? [`${g.en} (${basisEintrag.en})`] : [])].filter(Boolean))];
  const teile = [`## Beschreibung`, g.text.trim()];
  if (basisEintrag?.text) teile.push(`**Grundgegenstand: ${basisEintrag.name}.** ${basisEintrag.text.trim()}`);
  teile.push(`*Quelle: ${QUELLE_KURZ}, eigene Übersetzung – „${g.en}“.*`);
  return {
    meta: {
      titel,
      typ: 'gegenstand',
      untertyp: UNTERTYP[g.kategorie] ?? 'Ausrüstung',
      aliase,
      tags: ['Bibliothek'],
      eigenschaften: eig,
    },
    text: teile.join('\n\n'),
  };
}

const norm = (s) => String(s ?? '').trim().toLowerCase();

/** Wert einer Eigenschaft (erste mit diesem Namen) */
export function eigenschaft(meta, name) {
  const e = (meta?.eigenschaften ?? []).find((x) => norm(x?.name) === norm(name));
  return e ? e.wert : undefined;
}

/** Gehört die Karte zu diesem Bibliotheks-Schlüssel und Besitzer? (Besitzer leer = freie Karte) */
export function gleicherGegenstand(card, schluessel, besitzer) {
  if (card?.meta?.typ !== 'gegenstand' || eigenschaft(card.meta, 'Bibliothek') !== schluessel) return false;
  const b = eigenschaft(card.meta, 'Besitzer');
  const namen = (Array.isArray(b) ? b : b ? [b] : []).map(norm).filter(Boolean);
  return besitzer ? namen.length === 1 && namen[0] === norm(besitzer) : namen.length === 0;
}

/** Karte um `n` Stück erhöhen (Eigenschaft „Anzahl“); gibt die geänderte Karte zurück. */
export function anzahlErhoehen(card, n = 1) {
  const eig = [...(card.meta.eigenschaften ?? [])];
  const i = eig.findIndex((x) => norm(x?.name) === 'anzahl');
  const alt = i >= 0 ? Number(String(eig[i].wert ?? '').replace(',', '.')) || 1 : 1;
  const neu = { name: 'Anzahl', art: 'zahl', wert: String(alt + Math.max(1, Math.round(n) || 1)) };
  if (i >= 0) eig[i] = { ...eig[i], ...neu };
  else eig.push(neu);
  return { ...card, meta: { ...card.meta, eigenschaften: eig } };
}
