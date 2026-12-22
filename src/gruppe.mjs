// Gruppenkasse und Gruppeninventar (P16): Regeln für Browser und Server (reines JavaScript, Typen in gruppe.d.mts).
// Münzen wie im 5e-Bogen: KP (Kupfer), SP (Silber), EP (Elektrum), GM (Gold), PM (Platin); 5e-Kurse 1 : 10 : 50 : 100 : 1000 KP.
// Gespeichert wird ein Werkzeug-Dokument der Art „gruppenkasse“; ändern darf es nur der Server (server/gruppe.mjs).

export const MUENZEN = ['kp', 'sp', 'ep', 'gm', 'pm'];
export const MUENZ_NAME = { kp: 'KP', sp: 'SP', ep: 'EP', gm: 'GM', pm: 'PM' };
export const MUENZ_LANG = { kp: 'Kupferstücke', sp: 'Silberstücke', ep: 'Elektrumstücke', gm: 'Goldmünzen', pm: 'Platinmünzen' };
/** Wert einer Münze in Kupferstücken */
export const KP_WERT = { kp: 1, sp: 10, ep: 50, gm: 100, pm: 1000 };

/** Rechte der Spieler: nur ansehen · buchen (Kasse, eigene Figur) · alles (auch aufteilen, löschen, andere Figuren) */
export const RECHTE = ['ansehen', 'buchen', 'alles'];
export const RECHTE_NAME = { ansehen: 'nur ansehen', buchen: 'buchen', alles: 'alles' };

/** Höchstens so viele Verlaufseinträge bleiben im Dokument (älteste fallen weg) */
export const MAX_VERLAUF = 500;
export const MAX_INVENTAR = 1000;
const MAX_ANZAHL = 1e9;

const ganz = (v, max = MAX_ANZAHL) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0;
};
const text = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export const leereMuenzen = () => ({ kp: 0, sp: 0, ep: 0, gm: 0, pm: 0 });

/** Münzen bereinigen: ganze Zahlen ≥ 0, fehlende = 0 */
export function muenzen(roh) {
  const m = leereMuenzen();
  if (roh && typeof roh === 'object') for (const k of MUENZEN) m[k] = ganz(roh[k]);
  return m;
}

/** Gesamtwert in Kupferstücken */
export const wertKp = (m) => MUENZEN.reduce((s, k) => s + (Number(m?.[k]) || 0) * KP_WERT[k], 0);

export const istLeer = (m) => MUENZEN.every((k) => !(Number(m?.[k]) > 0));

const tausender = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** „3 GM 5 SP“ (größte zuerst), leer → „0 GM“ */
export function muenzText(m) {
  const teile = [...MUENZEN].reverse().filter((k) => Number(m?.[k]) > 0).map((k) => `${tausender(m[k])} ${MUENZ_NAME[k]}`);
  return teile.length ? teile.join(' ') : '0 GM';
}

/**
 * Kupferwert in möglichst wenige Münzen zerlegen (ohne EP, wie beim Wechseln üblich).
 * `groesste` = höchste Münze, die entstehen darf (Vorgabe GM: „alles in Gold“).
 */
export function zerlegen(kp, groesste = 'gm') {
  const m = leereMuenzen();
  let rest = Math.max(0, Math.floor(kp));
  const reihe = ['pm', 'gm', 'sp', 'kp'].filter((k) => KP_WERT[k] <= KP_WERT[groesste]);
  for (const k of reihe) {
    m[k] = Math.floor(rest / KP_WERT[k]);
    rest -= m[k] * KP_WERT[k];
  }
  return m;
}

/** Wert als Text in Gold: 1234 KP → „12 GM 3 SP 4 KP“ */
export const kpText = (kp) => muenzText(zerlegen(kp));

export function summe(a, b) {
  const m = leereMuenzen();
  for (const k of MUENZEN) m[k] = (Number(a?.[k]) || 0) + (Number(b?.[k]) || 0);
  return m;
}

/**
 * `anzahl` Münzen der Sorte `von` in `nach` umtauschen (5e-Kurse). Bleibt beim Hochtauschen ein Rest, der keine
 * ganze Münze ergibt, bleibt er als `von` liegen (15 SP → 1 GM, 5 SP bleiben). Alle Kurse sind Vielfache
 * voneinander, deshalb geht es immer ohne Bruchteile auf. Fehler als Text in `fehler`.
 */
export function umrechnen(kasse, von, nach, anzahl) {
  if (!MUENZEN.includes(von) || !MUENZEN.includes(nach) || von === nach) return { fehler: 'Ungültige Münzsorte' };
  const n = ganz(anzahl);
  if (!n) return { fehler: 'Anzahl fehlt' };
  const k = muenzen(kasse);
  if (k[von] < n) return { fehler: `Nur ${k[von]} ${MUENZ_NAME[von]} in der Kasse` };
  const erhalten = Math.floor((n * KP_WERT[von]) / KP_WERT[nach]);
  if (!erhalten) return { fehler: `${n} ${MUENZ_NAME[von]} ergeben noch keine ganze ${MUENZ_NAME[nach]}` };
  const verbraucht = (erhalten * KP_WERT[nach]) / KP_WERT[von];
  k[von] -= verbraucht;
  k[nach] += erhalten;
  return { kasse: k, erhalten, verbraucht };
}

/** Alles in möglichst wenige Münzen bis `groesste` (Vorgabe GM) – der Wert bleibt gleich. */
export const zusammenfassen = (kasse, groesste = 'gm') => zerlegen(wertKp(kasse), groesste);

/**
 * `betrag` aus `kasse` bezahlen. Erst die genannten Münzen, fehlt eine Sorte, zahlt die Gruppe mit den übrigen
 * Münzen (kleinste zuerst) und bekommt Wechselgeld in den Sorten unter der zuletzt gegebenen Münze zurück.
 * Rückgabe: neue Kasse oder null, wenn der Gesamtwert nicht reicht.
 */
export function bezahlen(kasse, betrag) {
  const k = muenzen(kasse);
  const b = muenzen(betrag);
  if (wertKp(k) < wertKp(b)) return null;
  let offen = 0; // noch zu zahlen in KP
  for (const s of MUENZEN) {
    const direkt = Math.min(k[s], b[s]);
    k[s] -= direkt;
    offen += (b[s] - direkt) * KP_WERT[s];
  }
  if (!offen) return k;
  // Mit den übrigen Münzen zahlen, kleinste Sorte zuerst
  let letzte = 'kp';
  for (const s of MUENZEN) {
    if (offen <= 0) break;
    const noetig = Math.ceil(offen / KP_WERT[s]);
    const gib = Math.min(k[s], noetig);
    if (!gib) continue;
    k[s] -= gib;
    offen -= gib * KP_WERT[s];
    letzte = s;
  }
  if (offen > 0) return null; // kann wegen der Prüfung oben nicht passieren
  // Wechselgeld (offen ≤ 0) in Sorten unter der letzten Münze
  const zurueck = zerlegen(-offen, MUENZEN[Math.max(0, MUENZEN.indexOf(letzte) - 1)]);
  return summe(k, zurueck);
}

/**
 * Gleichmäßig auf `n` Figuren aufteilen. `art` = 'gm' (nur die Goldmünzen) oder 'alle' (jede Sorte für sich).
 * Jeder bekommt `anteil`, was nicht aufgeht, bleibt in der Kasse (`rest`).
 */
export function aufteilen(kasse, n, art = 'gm') {
  const k = muenzen(kasse);
  const anteil = leereMuenzen();
  const rest = { ...k };
  const zahl = ganz(n, 1000);
  if (!zahl) return { anteil, rest };
  for (const s of art === 'alle' ? MUENZEN : ['gm']) {
    anteil[s] = Math.floor(k[s] / zahl);
    rest[s] = k[s] - anteil[s] * zahl;
  }
  return { anteil, rest };
}

// ---------- Inventar ----------

/** Bibliotheks-Schlüssel wie auf der Gegenstand-Karte (P13): srd:<id>[:<variante>][:<basis>] */
export const bibSchluesselVon = (bib) =>
  bib ? ['srd', bib.id, bib.variante || '', bib.basis || ''].filter(Boolean).join(':') : '';

/** „srd:longsword“ / „srd:potion-of-healing:greater“ … → { id, variante?, basis? }; anderes → null */
export function bibAusSchluessel(s) {
  const t = String(s ?? '').split(':');
  if (t[0] !== 'srd' || !t[1]) return null;
  // Variante und Basis lassen sich nur mit dem Katalog sicher trennen; der Server prüft beides
  return { id: t[1], ...(t[2] ? { variante: t[2] } : {}), ...(t[3] ? { basis: t[3] } : {}) };
}

const zahlOderNull = (v, max = 1e9) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.min(Math.round(n * 100) / 100, max) : null;
};

/** Ein Inventareintrag, bereinigt. `wert` in KP je Stück, `gewicht` in Pfund je Stück. */
export function eintragNormal(e) {
  const bib = e?.bib && typeof e.bib === 'object' && typeof e.bib.id === 'string' && e.bib.id
    ? { id: e.bib.id.slice(0, 80), ...(e.bib.variante ? { variante: String(e.bib.variante).slice(0, 80) } : {}), ...(e.bib.basis ? { basis: String(e.bib.basis).slice(0, 80) } : {}) }
    : undefined;
  return {
    id: text(e?.id, 40),
    name: text(e?.name) || 'Gegenstand',
    ...(bib ? { bib } : {}),
    ...(text(e?.karte, 300) ? { karte: text(e.karte, 300) } : {}),
    menge: ganz(e?.menge, 1e6) || 1,
    gewicht: zahlOderNull(e?.gewicht, 1e6),
    wert: zahlOderNull(e?.wert),
    traeger: text(e?.traeger, 120),
    lagerort: text(e?.lagerort, 120),
    notiz: text(e?.notiz, 1000),
  };
}

/** Gleicher Gegenstand am gleichen Platz → zusammenlegen (Menge erhöhen) statt neuer Zeile */
const gleicherPlatz = (a, b) =>
  a.traeger.toLowerCase() === b.traeger.toLowerCase() && a.lagerort.toLowerCase() === b.lagerort.toLowerCase();
export function gleicherEintrag(a, b) {
  if (a.karte || b.karte) return false; // Karten bleiben eigene Zeilen
  if (a.bib || b.bib) return bibSchluesselVon(a.bib) === bibSchluesselVon(b.bib) && gleicherPlatz(a, b);
  return a.name.toLowerCase() === b.name.toLowerCase() && a.wert === b.wert && a.gewicht === b.gewicht && !a.notiz && !b.notiz && gleicherPlatz(a, b);
}

/** Eintrag aufnehmen; gleicher Gegenstand am gleichen Platz erhöht die Menge. Gibt { inventar, eintrag } zurück. */
export function hinzufuegen(inventar, roh, neueId) {
  const e = eintragNormal({ ...roh, id: roh?.id || neueId() });
  const i = inventar.findIndex((x) => gleicherEintrag(x, e));
  if (i >= 0) {
    const neu = { ...inventar[i], menge: inventar[i].menge + e.menge };
    return { inventar: inventar.map((x, j) => (j === i ? neu : x)), eintrag: neu };
  }
  return { inventar: [...inventar, e], eintrag: e };
}

/** Summen: Stückzahl, Gewicht (Pfund), Wert (KP); `ohneAngabe` = Zeilen ohne Gewicht bzw. Wert */
export function summen(inventar) {
  let stueck = 0, gewicht = 0, wert = 0, ohneGewicht = 0, ohneWert = 0;
  for (const e of inventar ?? []) {
    stueck += e.menge;
    if (e.gewicht === null || e.gewicht === undefined) ohneGewicht++;
    else gewicht += e.gewicht * e.menge;
    if (e.wert === null || e.wert === undefined) ohneWert++;
    else wert += e.wert * e.menge;
  }
  return { stueck, gewicht: Math.round(gewicht * 100) / 100, wert: Math.round(wert), ohneGewicht, ohneWert };
}

export const gewichtText = (n) => (typeof n === 'number' ? `${String(Math.round(n * 100) / 100).replace('.', ',')} Pfd.` : '–');

/** Gewicht aus einer Karten-Eigenschaft „1,5 Pfd.“ → 1.5; sonst null */
export function gewichtLesen(s) {
  const m = /([\d.,]+)/.exec(String(s ?? ''));
  if (!m) return null;
  const n = Number(m[1].replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/** Wert aus „15 GM“, „ca. 4.000 GM“, „2 GM 5 SP“ → KP; sonst null */
export function wertLesen(s) {
  const t = String(s ?? '').replace(/^\s*ca\.?\s*/i, '');
  const re = /([\d.,]+)\s*(KP|SP|EP|GM|PM)\b/gi;
  let kp = 0, treffer = false, m;
  while ((m = re.exec(t))) {
    const n = Number(m[1].replace(/\./g, '').replace(',', '.'));
    if (!Number.isFinite(n)) continue;
    kp += n * KP_WERT[m[2].toLowerCase()];
    treffer = true;
  }
  return treffer ? Math.round(kp) : null;
}

// ---------- Dokument ----------

/** Daten des Werkzeug-Dokuments bereinigen (fehlende Felder auffüllen) */
export function gruppeDaten(roh) {
  const d = roh && typeof roh === 'object' ? roh : {};
  const verlauf = Array.isArray(d.verlauf) ? d.verlauf.filter((v) => v && typeof v === 'object').slice(-MAX_VERLAUF) : [];
  return {
    kasse: muenzen(d.kasse),
    inventar: Array.isArray(d.inventar) ? d.inventar.slice(0, MAX_INVENTAR).map(eintragNormal).filter((e) => e.id) : [],
    verlauf: verlauf.map((v) => ({
      id: text(v.id, 40),
      zeit: text(v.zeit, 40),
      wer: text(v.wer, 80),
      art: text(v.art, 20),
      text: text(v.text, 300),
      ...(v.betrag ? { betrag: muenzen(v.betrag) } : {}),
      ...(v.vorzeichen === 1 || v.vorzeichen === -1 ? { vorzeichen: v.vorzeichen } : {}),
      ...(text(v.figur, 120) ? { figur: text(v.figur, 120) } : {}),
    })),
    rechte: RECHTE.includes(d.rechte) ? d.rechte : 'buchen',
    mitglieder: Array.isArray(d.mitglieder) ? [...new Set(d.mitglieder.filter((x) => typeof x === 'string' && x))].slice(0, 50) : [],
  };
}

export const leereGruppe = () => gruppeDaten({});

// ---------- Rechte ----------

/** Aktionen, die Spieler mit „buchen“ dürfen (eigene Figur), und die nur mit „alles“ */
const BUCHEN = new Set(['buchen', 'umrechnen', 'zusammenfassen', 'einzahlen', 'auszahlen', 'hinzu', 'beute', 'geben', 'zurueck', 'aendern']);
const ALLES = new Set([...BUCHEN, 'aufteilen', 'entfernen']);
/** Felder eines Eintrags, die Spieler schon mit „buchen“ ändern dürfen */
export const FELDER_BUCHEN = ['traeger', 'lagerort', 'notiz'];

/**
 * Darf jemand diese Aktion? Rückgabe: null = ja, sonst der Grund.
 * `o.eigen` = betroffene Figur ist die eigene (bei einzahlen/auszahlen/geben/zurueck), `o.felder` = geänderte Felder (aendern).
 */
export function darfAktion(rolle, rechte, aktion, o = {}) {
  if (rolle === 'dm') return null;
  if (aktion === 'einstellung' || aktion === 'anlegen') return 'Nur die Spielleitung darf die Gruppenkasse einrichten';
  const r = RECHTE.includes(rechte) ? rechte : 'ansehen';
  if (r === 'ansehen') return 'Die Spielleitung erlaubt euch nur das Ansehen der Gruppenkasse';
  if (!ALLES.has(aktion)) return 'Unbekannte Aktion';
  // Münzen aus einem fremden Bogen nehmen darf nur die Spielleitung
  if (aktion === 'einzahlen' && !o.eigen) return 'Du kannst nur aus deinem eigenen Bogen einzahlen';
  if (r === 'alles') return null;
  if (!BUCHEN.has(aktion)) return 'Das darf nur die Spielleitung (oder mit dem Recht „alles“)';
  if ((aktion === 'auszahlen' || aktion === 'geben' || aktion === 'zurueck') && !o.eigen)
    return 'Mit dem Recht „buchen“ nur für deine eigene Figur';
  if (aktion === 'aendern' && (o.felder ?? []).some((f) => !FELDER_BUCHEN.includes(f)))
    return 'Mit dem Recht „buchen“ nur Träger, Lagerort und Notiz ändern';
  return null;
}
