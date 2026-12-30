// Sichtbarkeitsregeln: was Mitspieler sehen dürfen und was bei der Spielleitung bleibt.
// Einzige Stelle für diese Regeln – Browser (Wiki, Export, Spieltisch-Vorschau) und Server (server/spieler.mjs)
// laden dieselbe Datei. Darum reines JavaScript ohne Abhängigkeiten; die Typen stehen in sichtbarkeit.d.mts.

const norm = (s) => String(s ?? '').trim().toLowerCase();

/** Index aus Titeln und Aliasen, um Namen auf Karten aufzulösen (Titel gewinnt vor Alias). */
export function namensIndex(cards) {
  const map = new Map();
  for (const c of cards) for (const a of Array.isArray(c.meta.aliase) ? c.meta.aliase : []) if (!map.has(norm(a))) map.set(norm(a), c);
  for (const c of cards) map.set(norm(c.meta.titel), c);
  return (name) => map.get(norm(name));
}

// ---------- Abschnitte: jede Überschrift „## Titel“ beginnt einen; Text davor ist die Einleitung ----------

export function zerlege(md) {
  const out = [];
  let cur = { titel: '', text: '' };
  for (const zeile of String(md || '').split(/\r?\n/)) {
    // Ohne „(.+?)\s*$“: Das bräuchte bei vielen Leerzeichen quadratisch lange (P28)
    if (/^##\s+\S/.test(zeile)) {
      if (cur.titel || cur.text.trim()) out.push(cur);
      cur = { titel: zeile.slice(2).trim(), text: '' };
    } else cur.text += zeile + '\n';
  }
  if (cur.titel || cur.text.trim()) out.push(cur);
  return out.map((a) => ({ ...a, text: a.text.trim() }));
}

export const zusammen = (abschnitte) =>
  abschnitte
    .map((a) => [a.titel ? `## ${a.titel.trim()}` : '', a.text.trim()].filter(Boolean).join('\n\n'))
    .filter(Boolean)
    .join('\n\n');

// ---------- Karten ----------

/** Karte ist vor Mitspielern verborgen (`meta.verborgen`). */
export const istVerborgen = (meta) => meta?.verborgen === true;

// ---------- Sitzungen (P7) ----------

/** Wert einer Eigenschaft (nach Name, ohne Groß/Klein); fehlt sie, undefined. */
export function eigenschaftWert(meta, name) {
  const e = (Array.isArray(meta?.eigenschaften) ? meta.eigenschaften : []).find((x) => norm(x?.name) === norm(name));
  return e ? (e.wert ?? '') : undefined;
}

/** Sitzungskarte: Typ Ereignis, Untertyp „Sitzung“. */
export const istSitzung = (meta) => meta?.typ === 'ereignis' && norm(meta?.untertyp) === 'sitzung';

/**
 * Geplante Sitzung: Sitzungskarte mit Eigenschaft „Status“, die nicht „Gespielt“ ist (auch leer).
 * Ältere Sitzungskarten ohne „Status“ bleiben, wie sie waren.
 */
export function istGeplanteSitzung(meta) {
  if (!istSitzung(meta)) return false;
  const status = eigenschaftWert(meta, 'Status');
  return status !== undefined && norm(Array.isArray(status) ? status[0] : status) !== 'gespielt';
}

/** Mitspieler sehen die Karte nicht: verborgen oder eine geplante Sitzung. */
export const fuerSpielerVerborgen = (meta) => istVerborgen(meta) || istGeplanteSitzung(meta);

/** Titel der Abschnitte, die nur die Spielleitung sieht (`meta.gm`). */
export const gmListe = (meta) => (Array.isArray(meta?.gm) ? meta.gm : []);

/** Markierung im Titel: „[GM]“ irgendwo oder „(GM)“ am Ende. */
const GM_MARKE = /\[GM\]|\(GM\)\s*$/i;

export const istGmAbschnitt = (meta, titel) => !!titel && (gmListe(meta).includes(titel) || GM_MARKE.test(titel));

/** Abschnitte einer Karte, die Mitspieler sehen dürfen. */
export const oeffentlicheAbschnitte = (card) => zerlege(card.text).filter((a) => !istGmAbschnitt(card.meta, a.titel));

/** Prüft, ob ein Name eine verborgene Karte meint. */
export function geheimPruefer(cards) {
  const alle = namensIndex(cards);
  return (name) => fuerSpielerVerborgen(alle(name)?.meta);
}

// ---------- Quests (P17) ----------

/**
 * Quest für Mitspieler: nur freigegebene Ziele (`frei`) und Spuren, Verweise der Spuren ohne verborgene Karten.
 * Ob die Quest selbst sichtbar ist, entscheidet wie bei jeder Karte `fuerSpielerVerborgen`. Mehrfach anwendbar.
 */
export function questFuerSpieler(meta, geheim = () => false) {
  if (!meta || typeof meta !== 'object' || (!('ziele' in meta) && !('spuren' in meta))) return meta;
  const frei = (x) => !!x && typeof x === 'object' && x.frei === true;
  const out = { ...meta };
  if ('ziele' in out) out.ziele = Array.isArray(out.ziele) ? out.ziele.filter(frei) : [];
  if ('spuren' in out)
    out.spuren = Array.isArray(out.spuren)
      ? out.spuren.filter(frei).map((s) => (Array.isArray(s.karten) ? { ...s, karten: s.karten.filter((k) => !geheim(k)) } : s))
      : [];
  return out;
}

/**
 * Alle Karten, wie Mitspieler sie sehen: ohne verborgene Karten und geplante Sitzungen, ohne GM-Abschnitte, ohne GM-Liste und Hinweise,
 * bei Quests nur mit freigegebenen Zielen und Spuren (P17), und ohne Verweise (Eigenschaften, Beziehungen, Verknüpfungen) auf verborgene Karten.
 */
export function sichtbareKarten(cards) {
  const geheim = geheimPruefer(cards);
  const ohneGeheim = (liste) => (Array.isArray(liste) ? liste.filter((n) => !geheim(n)) : liste);
  return cards
    .filter((c) => !fuerSpielerVerborgen(c.meta))
    .map((c) => {
      const { gm: _gm, hinweise: _hinweise, ...ohneGm } = c.meta;
      const meta = questFuerSpieler(ohneGm, geheim); // Quests (P17): nur freigegebene Ziele und Spuren
      if (Array.isArray(meta.eigenschaften))
        meta.eigenschaften = meta.eigenschaften.map((e) => (e?.art === 'verweis' && Array.isArray(e.wert) ? { ...e, wert: ohneGeheim(e.wert) } : e));
      if (Array.isArray(meta.beziehungen)) meta.beziehungen = meta.beziehungen.filter((b) => !geheim(b?.zu));
      if (Array.isArray(meta.verknuepfungen)) meta.verknuepfungen = ohneGeheim(meta.verknuepfungen);
      return { ...c, meta, text: zusammen(oeffentlicheAbschnitte(c)) };
    });
}

// ---------- Werkzeug-Dokumente ----------

/**
 * Werkzeug-Daten ohne „nur DM“ (Bildkarte, Kartenmaler): Ebenen mit `nurDm` fallen weg, ebenso jedes Objekt mit
 * `nurDm` oder auf so einer Ebene. Objekte ohne gültige Ebene zählen zur ersten (wie beim Laden der Werkzeuge).
 */
export function ohneNurDm(daten) {
  if (!daten || typeof daten !== 'object') return daten;
  // Ohne Ebenen (alte, leere oder fremde Daten) fallen einzelne „nur DM“-Einträge trotzdem weg (P35)
  if (!Array.isArray(daten.ebenen) || !daten.ebenen.length) {
    const dmEintrag = (o) => !!o && typeof o === 'object' && o.nurDm === true;
    if (Array.isArray(daten) || !Object.values(daten).some((v) => Array.isArray(v) && v.some(dmEintrag))) return daten;
    return Object.fromEntries(Object.entries(daten).map(([k, v]) => [k, Array.isArray(v) ? v.filter((o) => !dmEintrag(o)) : v]));
  }
  const ebenen = daten.ebenen;
  const ids = new Set(ebenen.map((e) => e?.id));
  const dm = new Set(ebenen.filter((e) => e?.nurDm === true).map((e) => e.id));
  const geheim = (o) => {
    if (!o || typeof o !== 'object') return false;
    if (o.nurDm === true) return true;
    if (!('ebene' in o)) return false;
    return dm.has(ids.has(o.ebene) ? o.ebene : ebenen[0]?.id);
  };
  return Object.fromEntries(
    Object.entries(daten).map(([k, v]) => [k, k === 'ebenen' ? ebenen.filter((e) => e?.nurDm !== true) : Array.isArray(v) ? v.filter((o) => !geheim(o)) : v]),
  );
}

/**
 * Verschachtelte Karten (N6, P31): `ziel` an Pins, Zonen und Regionen nur, wenn `zielDa(id)` – sonst verriete die
 * Kennung (sie enthält den Titel), dass es dort eine verborgene Karte gibt.
 */
export function zieleFuerSpieler(daten, zielDa) {
  if (!daten || typeof daten !== 'object' || Array.isArray(daten)) return daten;
  const aus = { ...daten };
  for (const k of ['pins', 'zonen', 'regionen'])
    if (Array.isArray(aus[k]))
      aus[k] = aus[k].map((x) => {
        if (!x || typeof x !== 'object' || !('ziel' in x) || zielDa(x.ziel)) return x;
        const { ziel: _z, ...rest } = x;
        return rest;
      });
  return aus;
}

/**
 * Gruppenmarker (P35) für Spieler: ohne Verwaltungsangaben; undefined, wenn ausgeblendet oder nur für die Spielleitung.
 * `namen` = Namen der Spieler (ohne gesperrte). Mehrfach anwendbar.
 */
export function gruppeFuerSpieler(gruppe, namen) {
  if (!gruppe || typeof gruppe !== 'object' || gruppe.aus === true || gruppe.nurDm === true || !Number.isFinite(gruppe.x) || !Number.isFinite(gruppe.y)) return undefined;
  const wer = Array.isArray(namen) ? namen : gruppe.namen;
  return {
    x: gruppe.x,
    y: gruppe.y,
    ...(typeof gruppe.name === 'string' && gruppe.name ? { name: gruppe.name } : {}),
    ...(gruppe.frei === true ? { frei: true } : {}),
    ...(Array.isArray(wer) ? { namen: wer.filter((n) => typeof n === 'string') } : {}),
  };
}

const ohneGruppe = (daten) => {
  if (!daten || typeof daten !== 'object' || Array.isArray(daten) || !('gruppe' in daten)) return daten;
  const { gruppe: _g, ...rest } = daten;
  return rest;
};

/** Ersetzt in Werkzeug-Daten jeden Text, der genau eine verborgene Karte benennt, durch „…“. */
export function schwaerzen(wert, geheim) {
  if (typeof wert === 'string') return wert.length <= 200 && geheim(wert) ? '…' : wert;
  if (Array.isArray(wert)) return wert.map((w) => schwaerzen(w, geheim));
  if (wert && typeof wert === 'object') return Object.fromEntries(Object.entries(wert).map(([k, w]) => [k, schwaerzen(w, geheim)]));
  return wert;
}

// ---------- Kampfleiste der Gefechtskarte (P2) ----------

/** Grobe TP-Stufe für Spieler: unverletzt / angeschlagen (über der Hälfte) / schwer (verletzt) / besiegt. */
export function tpStufe(tp, max) {
  if (typeof tp !== 'number' || !Number.isFinite(tp)) return undefined;
  if (tp <= 0) return 'besiegt';
  if (typeof max !== 'number' || !(max > 0) || tp >= max) return 'unverletzt';
  return tp * 2 > max ? 'angeschlagen' : 'schwer';
}

const ohneWertblock = (s) => {
  if (!s || typeof s !== 'object' || !('wertblock' in s)) return s;
  const { wertblock: _w, ...rest } = s;
  return rest;
};

/**
 * Gefechtskarten-Daten für Spieler (vor `ohneNurDm`): In der Kampfleiste fehlen verborgene Teilnehmer und Gegner,
 * deren Marker „nur DM“ ist; Gegner zeigen statt Initiative, Bonus und TP nur die TP-Stufe; ist ein verborgener
 * Teilnehmer am Zug, ist für Spieler niemand am Zug. Verknüpfte Wertblöcke an Gegner-Markern fallen weg.
 */
export function kampfFuerSpieler(daten) {
  if (!daten || typeof daten !== 'object' || Array.isArray(daten)) return daten;
  const stempel = Array.isArray(daten.stempel) ? daten.stempel.map(ohneWertblock) : daten.stempel;
  // Figuren-Schnellmenü (P3): Marken (Zustände, Höhe, Haltung) nur für Figuren/Marker, die Spieler sehen
  if (daten.marken && typeof daten.marken === 'object') {
    const s = ohneNurDm({ ...daten, stempel });
    const da = new Set([...(Array.isArray(s.figuren) ? s.figuren : []), ...(Array.isArray(s.stempel) ? s.stempel : [])].map((x) => x?.id));
    daten = { ...daten, marken: Object.fromEntries(Object.entries(daten.marken).filter(([id]) => da.has(id))) };
  }
  const k = daten.kampf;
  if (!k || typeof k !== 'object' || !Array.isArray(k.teilnehmer)) return { ...daten, stempel };
  const sichtbar = ohneNurDm({ ...daten, stempel });
  const marker = new Set((Array.isArray(sichtbar.stempel) ? sichtbar.stempel : []).map((s) => s?.id));
  const teilnehmer = k.teilnehmer
    .filter((t) => t && typeof t === 'object' && t.verborgen !== true && (t.art !== 'gegner' || marker.has(t.id)))
    .map((t) => {
      if (t.art !== 'gegner') return t;
      // schon gefiltert (Wiki/Spieltisch filtern ein zweites Mal): die Stufe bleibt
      const stufe = tpStufe(t.tp, t.tpMax) ?? (typeof t.stufe === 'string' ? t.stufe : undefined);
      return { id: t.id, art: 'gegner', ...(t.name ? { name: t.name } : {}), zufall: 0, ...(stufe ? { stufe } : {}) };
    });
  const { aktiv, ...rest } = k;
  return { ...daten, stempel, kampf: { ...rest, teilnehmer, ...(teilnehmer.some((t) => t.id === aktiv) ? { aktiv } : {}) } };
}

/**
 * Ein Werkzeug-Dokument, wie Mitspieler es sehen: ohne „nur DM“, Namen verborgener Karten geschwärzt.
 * Gefechtskarten filtert `karte(d)` nach Nebel, Dächern und Ebenen (P24, src/spielersicht.ts); ohne `karte` nur
 * die Kampfleiste und „nur DM“. `zielDa` sagt, welche Dokumente es für Spieler gibt (Pflicht außerhalb der Prüfskripte). Ob das Dokument selbst verborgen ist (`verborgen`), prüft der Aufrufer.
 * Der Gruppenmarker (P35) fehlt, außer `gruppe(d)` liefert ihn: Wo die Gruppe ist, zeigt nur die Karte am Spieltisch.
 */
export const sichtbaresDokument = (d, geheim, karte, zielDa = () => false, gruppe = () => undefined) => {
  if (d.art === 'gefechtskarte') return { ...d, daten: schwaerzen(karte ? karte(d) : ohneNurDm(kampfFuerSpieler(d.daten)), geheim) };
  const daten = schwaerzen(zieleFuerSpieler(ohneNurDm(ohneGruppe(d.daten)), zielDa), geheim);
  const g = d.art === 'kartenmaler' || d.art === 'bildkarte' ? gruppe(d) : undefined;
  if (!g || !daten || typeof daten !== 'object') return { ...d, daten };
  return { ...d, daten: { ...daten, gruppe: { ...g, ...(g.name ? { name: schwaerzen(g.name, geheim) } : {}) } } };
};

/** Die Welt, wie Mitspieler sie sehen: sichtbare Karten und nicht verborgene Dokumente. `karte` filtert Gefechtskarten (Pflicht), `gruppe` siehe `sichtbaresDokument`. */
export function sichtbareWelt({ cards, dokumente }, karte, gruppe) {
  if (typeof karte !== 'function') throw new TypeError('sichtbareWelt braucht den Filter für Gefechtskarten');
  const geheim = geheimPruefer(cards);
  const offen = dokumente.filter((d) => d.verborgen !== true);
  const ids = new Set(offen.map((d) => d.id));
  return {
    cards: sichtbareKarten(cards),
    dokumente: offen.map((d) => sichtbaresDokument(d, geheim, karte, (id) => ids.has(id), gruppe)),
  };
}
