// Questboard (P17): Quests lesen und ändern – für Browser und Server (reines JavaScript, Typen in quests.d.mts).
// Eine Quest ist eine Karte (Typ Ereignis, Untertyp „Quest“) mit Eigenschaften (Auftraggeber, Ort, Belohnung,
// Status, Priorität, Angenommen in, Erledigt in) und zwei Listen im Frontmatter: `ziele` (Abhakliste) und
// `spuren` (Hinweise mit Verweisen auf Karten). Jedes Ziel und jede Spur gibt die Spielleitung einzeln frei (`frei`).
// Was Spieler davon sehen, regelt allein sichtbarkeit.mjs (`questFuerSpieler`).
// Eigene Notizen und der Stern der Spieler liegen nicht in der Karte, sondern in <Welt>/.quests.json.

const norm = (s) => String(s ?? '').trim().toLowerCase();

export const QUEST_STATUS = ['Gerücht', 'Angenommen', 'Erledigt', 'Gescheitert'];
export const PRIORITAETEN = ['Hoch', 'Normal', 'Niedrig'];
export const QUEST_FELDER = {
  auftraggeber: 'Auftraggeber',
  ort: 'Ort',
  belohnung: 'Belohnung',
  status: 'Status',
  prioritaet: 'Priorität',
  angenommen: 'Angenommen in',
  erledigt: 'Erledigt in',
};
const MAX_TEXT = 300;
const MAX_LISTE = 60;
export const MAX_NOTIZ = 2000;

const eigenschaften = (meta) => (Array.isArray(meta?.eigenschaften) ? meta.eigenschaften : []);
const feld = (meta, name) => eigenschaften(meta).find((e) => norm(e?.name) === norm(name));
const erster = (w) => String(Array.isArray(w) ? (w[0] ?? '') : (w ?? '')).trim();
const liste = (w) => (Array.isArray(w) ? w : typeof w === 'string' && w.trim() ? w.split(/\s*,\s*/) : []).map((x) => String(x).trim()).filter(Boolean);

/**
 * Quest-Karte: Typ Ereignis mit Untertyp „Quest“/„Auftrag“, oder (ältere Vorlage „Quest“ ohne Untertyp)
 * Typ Ereignis mit einer Auswahl „Stand“/„Status“, die „Gescheitert“ kennt.
 */
export function istQuest(meta) {
  if (meta?.typ !== 'ereignis') return false;
  const u = norm(meta.untertyp);
  if (u === 'quest' || u === 'auftrag') return true;
  if (u) return false;
  const s = feld(meta, 'Stand') ?? feld(meta, 'Status');
  return !!s && Array.isArray(s.optionen) && s.optionen.some((o) => norm(o) === 'gescheitert');
}

/** Spalte des Bretts; „Offen“ (alte Vorlage) und Unbekanntes zählen als Gerücht. */
export function questStatus(meta) {
  const w = norm(erster((feld(meta, 'Status') ?? feld(meta, 'Stand'))?.wert));
  return QUEST_STATUS.find((s) => norm(s) === w) ?? 'Gerücht';
}

export function questPrioritaet(meta) {
  const w = norm(erster(feld(meta, 'Priorität')?.wert));
  return PRIORITAETEN.find((p) => norm(p) === w) ?? 'Normal';
}

/** Rang zum Sortieren: Hoch 0, Normal 1, Niedrig 2 */
export const prioritaetRang = (meta) => PRIORITAETEN.indexOf(questPrioritaet(meta));

/** Kartennamen einer Verweis-Eigenschaft (Auftraggeber, Ort, Angenommen in …) */
export const questVerweise = (meta, name) => liste(feld(meta, name)?.wert);
export const questText = (meta, name) => {
  const w = feld(meta, name)?.wert;
  return (Array.isArray(w) ? w.join(', ') : String(w ?? '')).trim();
};

const gueltigeId = (id) => typeof id === 'string' && /^[\w-]{1,40}$/.test(id);
const kurz = (s, n = MAX_TEXT) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
let zaehler = 0;
export const neueId = (vor) => vor + Date.now().toString(36) + (zaehler++ % 1296).toString(36) + Math.random().toString(36).slice(2, 5);

/** Ziele bereinigt: [{ id, text, erledigt, frei }] */
export function questZiele(meta) {
  const roh = Array.isArray(meta?.ziele) ? meta.ziele : [];
  const ids = new Set();
  const out = [];
  for (const z of roh) {
    if (!z || typeof z !== 'object' || !gueltigeId(z.id) || ids.has(z.id)) continue;
    const text = kurz(z.text);
    if (!text) continue;
    ids.add(z.id);
    out.push({ id: z.id, text, erledigt: z.erledigt === true, frei: z.frei === true });
  }
  return out;
}

/** Hinweise/Spuren bereinigt: [{ id, text, karten, frei }] */
export function questSpuren(meta) {
  const roh = Array.isArray(meta?.spuren) ? meta.spuren : [];
  const ids = new Set();
  const out = [];
  for (const s of roh) {
    if (!s || typeof s !== 'object' || !gueltigeId(s.id) || ids.has(s.id)) continue;
    const text = kurz(s.text);
    const karten = liste(s.karten).map((k) => kurz(k, 120)).slice(0, 12);
    if (!text && !karten.length) continue;
    ids.add(s.id);
    out.push({ id: s.id, text, karten, frei: s.frei === true });
  }
  return out;
}

/** Fortschritt: erledigte und alle Ziele (bei Spielern nur die freigegebenen, weil nur die ankommen). */
export function fortschritt(meta) {
  const z = questZiele(meta);
  return { erledigt: z.filter((x) => x.erledigt).length, alle: z.length };
}

/** Eigenschaft setzen (anlegen, wenn sie fehlt). `wert` = '' bzw. [] leert. */
function mitFeld(meta, name, art, wert, extra = {}) {
  const eig = [...eigenschaften(meta)];
  const i = eig.findIndex((e) => norm(e?.name) === norm(name));
  if (i >= 0) eig[i] = { ...eig[i], wert };
  else eig.push({ name, art, wert, ...extra });
  return { ...meta, eigenschaften: eig };
}

/**
 * Status setzen (Ziehen auf dem Brett). Eine alte Eigenschaft „Stand“ wird dabei zu „Status“.
 * Wechselt die Quest nach „Angenommen“ bzw. „Erledigt“/„Gescheitert“ und ist das passende Sitzungsfeld leer,
 * trägt `sitzung` (Titel einer Sitzungskarte) sich dort ein.
 */
export function statusSetzen(meta, status, sitzung) {
  const s = QUEST_STATUS.find((x) => norm(x) === norm(status));
  if (!s) throw new Error('Unbekannter Status');
  let m = { ...meta, eigenschaften: eigenschaften(meta).filter((e) => norm(e?.name) !== 'stand' || feld(meta, 'Status')) };
  m = mitFeld(m, QUEST_FELDER.status, 'auswahl', s, { optionen: [...QUEST_STATUS] });
  // Optionen alter Karten auf die vier Spalten bringen
  m.eigenschaften = m.eigenschaften.map((e) => (norm(e.name) === 'status' ? { ...e, art: 'auswahl', optionen: [...QUEST_STATUS] } : e));
  const sz = kurz(sitzung, 120);
  if (sz) {
    const name = s === 'Angenommen' ? QUEST_FELDER.angenommen : s === 'Erledigt' || s === 'Gescheitert' ? QUEST_FELDER.erledigt : '';
    if (name && !questVerweise(m, name).length) m = mitFeld(m, name, 'verweis', [sz], { verweisTyp: 'ereignis' });
  }
  return m;
}

/**
 * Änderung der Spielleitung an einer Quest (Brett, Kartenansicht). `a` =
 *  { art: 'status', status, sitzung? } · { art: 'prioritaet', wert }
 *  { art: 'ziel', id?, text?, erledigt?, frei?, loeschen?, nach? } · { art: 'spur', id?, text?, karten?, frei?, loeschen? }
 *  { art: 'alleFrei', frei } (alle Ziele und Spuren) · { art: 'freigeben', frei } (die Quest selbst, `meta.verborgen`)
 * Ohne `id` legt `ziel`/`spur` einen neuen Eintrag an; `nach` = neue Position (Umstellen).
 * Wirft Error mit verständlicher Meldung.
 */
export function questAendern(meta, a) {
  if (!a || typeof a !== 'object') throw new Error('Änderung fehlt');
  switch (a.art) {
    case 'status':
      return statusSetzen(meta, a.status, a.sitzung);
    case 'prioritaet': {
      const p = PRIORITAETEN.find((x) => norm(x) === norm(a.wert));
      if (!p) throw new Error('Unbekannte Priorität');
      return mitFeld(meta, QUEST_FELDER.prioritaet, 'auswahl', p, { optionen: [...PRIORITAETEN] });
    }
    case 'ziel':
    case 'spur': {
      const ziel = a.art === 'ziel';
      const alt = ziel ? questZiele(meta) : questSpuren(meta);
      let neu = [...alt];
      if (a.id === undefined || a.id === null || a.id === '') {
        if (neu.length >= MAX_LISTE) throw new Error('Zu viele Einträge');
        const text = kurz(a.text);
        const karten = ziel ? [] : liste(a.karten).map((k) => kurz(k, 120)).slice(0, 12);
        if (!text && !karten.length) throw new Error(ziel ? 'Ziel ohne Text' : 'Spur ohne Text');
        const e = ziel
          ? { id: neueId('z'), text, erledigt: a.erledigt === true, frei: a.frei === true }
          : { id: neueId('s'), text, karten, frei: a.frei === true };
        neu.push(e);
      } else {
        const i = neu.findIndex((x) => x.id === a.id);
        if (i < 0) throw new Error(ziel ? 'Dieses Ziel gibt es nicht' : 'Diese Spur gibt es nicht');
        if (a.loeschen === true) neu.splice(i, 1);
        else {
          const e = { ...neu[i] };
          if (a.text !== undefined) {
            e.text = kurz(a.text);
            if (!e.text && !(e.karten?.length)) throw new Error('Text fehlt');
          }
          if (ziel && a.erledigt !== undefined) e.erledigt = a.erledigt === true;
          if (a.frei !== undefined) e.frei = a.frei === true;
          if (!ziel && a.karten !== undefined) e.karten = liste(a.karten).map((k) => kurz(k, 120)).slice(0, 12);
          neu[i] = e;
          if (Number.isInteger(a.nach)) {
            const [x] = neu.splice(i, 1);
            neu.splice(Math.max(0, Math.min(neu.length, a.nach)), 0, x);
          }
        }
      }
      return { ...meta, [ziel ? 'ziele' : 'spuren']: neu };
    }
    case 'freigeben':
      // Quest selbst für Spieler freigeben bzw. verbergen (wie das Auge an der Karte)
      return a.frei === true ? (({ verborgen: _v, ...rest }) => rest)(meta) : { ...meta, verborgen: true };
    case 'alleFrei': {
      const frei = a.frei === true;
      return {
        ...meta,
        ziele: questZiele(meta).map((z) => ({ ...z, frei })),
        spuren: questSpuren(meta).map((s) => ({ ...s, frei })),
      };
    }
    default:
      throw new Error('Unbekannte Änderung');
  }
}

// ---------- Notizen und Stern der Spieler (.quests.json) ----------

/** Datei bereinigt: { notizen: { [spielerId]: { [questId]: { notiz?, stern?, t } } } } */
export function notizenStand(roh) {
  const out = {};
  const n = roh && typeof roh === 'object' && roh.notizen && typeof roh.notizen === 'object' ? roh.notizen : {};
  for (const [sp, eintraege] of Object.entries(n)) {
    if (!gueltigeId(sp) || !eintraege || typeof eintraege !== 'object') continue;
    const m = {};
    for (const [q, e] of Object.entries(eintraege)) {
      if (typeof q !== 'string' || q.length > 300 || !e || typeof e !== 'object') continue;
      const notiz = typeof e.notiz === 'string' ? e.notiz.slice(0, MAX_NOTIZ) : '';
      const stern = e.stern === true;
      if (notiz.trim() || stern) m[q] = { ...(notiz.trim() ? { notiz } : {}), ...(stern ? { stern } : {}), t: Number(e.t) || 0 };
    }
    if (Object.keys(m).length) out[sp] = m;
  }
  return { notizen: out };
}

/**
 * Eintrag eines Spielers setzen. `eingabe` = { quest, notiz?, stern? }; nur übergebene Felder ändern sich.
 * Ob der Spieler die Quest sehen darf, prüft der Aufrufer (`sichtbar`). Wirft Error.
 */
export function notizSetzen(stand, spielerId, eingabe, sichtbar) {
  if (!gueltigeId(spielerId)) throw new Error('Unbekannter Spieler');
  const quest = typeof eingabe?.quest === 'string' ? eingabe.quest : '';
  if (!quest || quest.length > 300) throw new Error('Quest fehlt');
  if (!sichtbar(quest)) throw new Error('Diese Quest ist für dich nicht freigegeben');
  if (eingabe.notiz !== undefined && typeof eingabe.notiz !== 'string') throw new Error('Notiz muss Text sein');
  if (typeof eingabe.notiz === 'string' && eingabe.notiz.length > MAX_NOTIZ) throw new Error(`Notiz zu lang (höchstens ${MAX_NOTIZ} Zeichen)`);
  if (eingabe.stern !== undefined && typeof eingabe.stern !== 'boolean') throw new Error('Stern muss an oder aus sein');
  const s = notizenStand(stand);
  const eigene = { ...(s.notizen[spielerId] ?? {}) };
  const alt = eigene[quest] ?? {};
  const notiz = eingabe.notiz !== undefined ? eingabe.notiz : (alt.notiz ?? '');
  const stern = eingabe.stern !== undefined ? eingabe.stern : alt.stern === true;
  if (notiz.trim() || stern) eigene[quest] = { ...(notiz.trim() ? { notiz } : {}), ...(stern ? { stern } : {}), t: Date.now() };
  else delete eigene[quest];
  const notizen = { ...s.notizen };
  if (Object.keys(eigene).length) notizen[spielerId] = eigene;
  else delete notizen[spielerId];
  return { notizen };
}

/** Umbenennen/Verschieben einer Quest-Karte: Einträge ziehen mit. */
export function notizenUmziehen(stand, alt, neu) {
  if (!alt || !neu || alt === neu) return stand;
  const s = notizenStand(stand);
  let geaendert = false;
  for (const m of Object.values(s.notizen))
    if (m[alt]) {
      m[neu] = m[alt];
      delete m[alt];
      geaendert = true;
    }
  return geaendert ? s : stand;
}

// ---------- Brett: Filtern und Sortieren ----------

export const SORTIERUNGEN = { prioritaet: 'Priorität', titel: 'Titel', fortschritt: 'Fortschritt', stern: 'Mein Stern' };

/**
 * Quests für das Brett: `filter` = { ort?, auftraggeber?, sitzung?, suche? } (Kartennamen bzw. Text),
 * `sortierung` aus SORTIERUNGEN, `sterne` = Menge der Quest-IDs mit Stern (eigene bzw. bei der Spielleitung alle).
 */
export function questsFuerBrett(cards, filter = {}, sortierung = 'prioritaet', sterne = new Set()) {
  const f = (w) => norm(w);
  const passt = (c) => {
    const m = c.meta;
    if (filter.ort && !questVerweise(m, QUEST_FELDER.ort).some((x) => f(x) === f(filter.ort))) return false;
    if (filter.auftraggeber && !questVerweise(m, QUEST_FELDER.auftraggeber).some((x) => f(x) === f(filter.auftraggeber))) return false;
    if (filter.sitzung && ![...questVerweise(m, QUEST_FELDER.angenommen), ...questVerweise(m, QUEST_FELDER.erledigt)].some((x) => f(x) === f(filter.sitzung)))
      return false;
    if (filter.suche) {
      const q = f(filter.suche);
      const heu = [m.titel, questText(m, QUEST_FELDER.belohnung), ...questZiele(m).map((z) => z.text), ...questSpuren(m).map((s) => s.text)].map(f).join(' ');
      if (!q.split(/\s+/).every((w) => heu.includes(w))) return false;
    }
    return true;
  };
  const titel = (a, b) => String(a.meta.titel).localeCompare(String(b.meta.titel), 'de');
  const anteil = (c) => {
    const p = fortschritt(c.meta);
    return p.alle ? p.erledigt / p.alle : -1;
  };
  const vergleich = {
    prioritaet: (a, b) => Number(sterne.has(b.id)) - Number(sterne.has(a.id)) || prioritaetRang(a.meta) - prioritaetRang(b.meta) || titel(a, b),
    titel,
    fortschritt: (a, b) => anteil(b) - anteil(a) || titel(a, b),
    stern: (a, b) => Number(sterne.has(b.id)) - Number(sterne.has(a.id)) || titel(a, b),
  }[sortierung] ?? titel;
  const spalten = Object.fromEntries(QUEST_STATUS.map((s) => [s, []]));
  for (const c of cards) if (istQuest(c.meta) && passt(c)) spalten[questStatus(c.meta)].push(c);
  for (const s of QUEST_STATUS) spalten[s].sort(vergleich);
  return spalten;
}

/** Auswahl für die Filter: alle Orte, Auftraggeber und Sitzungen, die an Quests vorkommen. */
export function filterWerte(cards) {
  const sammeln = (namen) => [...new Set(cards.filter((c) => istQuest(c.meta)).flatMap((c) => namen.flatMap((n) => questVerweise(c.meta, n))))].sort((a, b) => a.localeCompare(b, 'de'));
  return {
    ort: sammeln([QUEST_FELDER.ort]),
    auftraggeber: sammeln([QUEST_FELDER.auftraggeber]),
    sitzung: sammeln([QUEST_FELDER.angenommen, QUEST_FELDER.erledigt]),
  };
}

/** Daten des Werkzeug-Dokuments „Questboard“: gespeicherte Voreinstellung { filter, sortierung, spalten? } */
export function questboardDaten(roh) {
  const d = roh && typeof roh === 'object' ? roh : {};
  const f = d.filter && typeof d.filter === 'object' ? d.filter : {};
  const text = (w) => (typeof w === 'string' ? w.slice(0, 200) : '');
  const spalten = Array.isArray(d.spalten) ? QUEST_STATUS.filter((s) => d.spalten.includes(s)) : [...QUEST_STATUS];
  return {
    filter: { ort: text(f.ort), auftraggeber: text(f.auftraggeber), sitzung: text(f.sitzung) },
    sortierung: SORTIERUNGEN[d.sortierung] ? d.sortierung : 'prioritaet',
    spalten: spalten.length ? spalten : [...QUEST_STATUS],
  };
}
