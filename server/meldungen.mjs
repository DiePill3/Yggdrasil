// Gemeldete Inhalte (P29): <Daten>/.meldungen.json, nur mit Benutzerkonten. Melden kann jeder, auch ohne Anmeldung. Die Antwort ist
// immer dieselbe Eingangsnummer: Ob es die genannte Welt gibt, erfährt niemand.
//
// { nummer, am, grund, text, ort: { welt?, art?, id?, adresse? }, von: { rolle, konto? }, bestaetigt?, kontakt?, status, notiz, entscheidung,
//   erledigt?, eingesehen: [{ am, wer }] }
//
// Admins lesen einen gemeldeten Eintrag nur, wenn sie ihn zur Meldung ausdrücklich öffnen. Sie bekommen dann genau diesen einen
// Eintrag mit seinen Bildern, und das Protokoll hält es fest.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { jsonDatei } from './ablage.mjs';
import { send, readBody, sendeMedium } from './antworten.mjs';
import { weltAngaben, weltZugriff } from './besitz.mjs';
import { kontenAktiv, kontoMitId, textMehrzeilig, textSauber } from './konten.mjs';
import { HttpError, exists, loadWorld, mediumInfo, worldDir } from './store.mjs';
import { jetzt } from './uhr.mjs';
import { vorgang } from './vorgaenge.mjs';
import { adresseBremsen, sitzung } from './zugang.mjs';
import { MELDE_ENTSCHEIDUNG, MELDE_GRUENDE, MELDE_STATUS, MELDUNG_FRISTEN, MELDUNG_MAX } from '../src/rechtliches.mjs';

const TAG = 864e5;
/** Mehr Meldungen hebt der Server nicht auf; so viele davon dürfen unbearbeitet sein */
const GESAMT_MAX = 2000;
const OFFEN_MAX = 500;
/** So lange nach dem Öffnen liefert der Server die Bilder des Eintrags */
const EINSICHT_MS = 60 * 60_000;

const ablage = jsonDatei('.meldungen.json', { leer: () => ({ version: 1, meldungen: [] }), gueltig: (j) => Array.isArray(j?.meldungen) && j.meldungen.every((m) => m && typeof m.nummer === 'string') });

const nurMitKonten = () => {
  if (!kontenAktiv()) throw new HttpError(404, 'Unbekannter Pfad');
};

const ZEICHEN = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // ohne 0, 1, I und O
function neueNummer(da) {
  for (;;) {
    const z = [...crypto.randomBytes(8)].map((b) => ZEICHEN[b % ZEICHEN.length]).join('');
    const nummer = `M-${z.slice(0, 4)}-${z.slice(4)}`;
    if (!da.some((m) => m.nummer === nummer)) return nummer;
  }
}

/** Schlüssel aus kopierten Einladungslinks haben in einer Meldung nichts verloren */
const ohneSchluessel = (t) => t.replace(/([?&][serm]=)[^&\s"']+/g, '$1…');

/** Welt und Eintrag aus einer kopierten Adresse; ob es sie gibt, wird nicht geprüft */
export function ortAusAdresse(adresse) {
  const roh = /#\/([^\s?]+)/.exec(adresse)?.[1];
  if (!roh) return {};
  let teile = roh.split('/').map((t) => {
    try {
      return decodeURIComponent(t);
    } catch {
      return t;
    }
  });
  if (['wiki', 'spiel'].includes(teile[0])) teile = teile.slice(1);
  const [welt, ...rest] = teile;
  if (!welt || ['registrieren', 'zuruecksetzen', 'mitleiten', 'impressum', 'datenschutz', 'regeln', 'melden'].includes(welt)) return {};
  const dok = rest[0] === '~';
  const id = (dok ? rest.slice(1) : rest).join('/');
  return { welt: textSauber(welt, 120), ...(id ? { id: textSauber(id, 300), ...(dok ? { art: 'dokument' } : {}) } : {}) };
}

/** POST /api/meldungen { grund, text, kontakt?, adresse? | welt, art, id } – offen für alle, → { nummer } */
export async function meldenRoute({ req, res }) {
  nurMitKonten();
  adresseBremsen(req, 'melden');
  const e = await readBody(req, 32 * 1024);
  if (!Object.hasOwn(MELDE_GRUENDE, e.grund)) throw new HttpError(400, 'Bitte auswählen, worum es geht.');
  const text = ohneSchluessel(textMehrzeilig(e.text, MELDUNG_MAX.text));
  if (text.length < 10) throw new HttpError(400, 'Bitte kurz beschreiben, was du meldest.');
  const adresse = ohneSchluessel(textSauber(e.adresse, MELDUNG_MAX.adresse));
  const kontakt = textSauber(e.kontakt, MELDUNG_MAX.kontakt);
  const wer = await sitzung(req);
  const ort = typeof e.welt === 'string' && e.welt ? { welt: textSauber(e.welt, 120), ...(typeof e.id === 'string' && e.id ? { id: textSauber(e.id, 300) } : {}), ...(['karte', 'dokument'].includes(e.art) ? { art: e.art } : {}) } : ortAusAdresse(adresse);
  // Kam sie von jemandem, der die Welt öffnen darf? Nur für die Verwaltung, die Antwort verrät es nicht
  const bestaetigt = !!wer && !!ort.welt && (await weltZugriff(wer, ort.welt).then(() => true, () => false));
  const nummer = await ablage.aendern((j) => {
    if (j.meldungen.filter((m) => m.status !== 'erledigt').length >= OFFEN_MAX) throw new HttpError(503, 'Gerade liegen zu viele unbearbeitete Meldungen vor. Bitte wende dich direkt an den Betreiber, siehe Impressum.');
    while (j.meldungen.length >= GESAMT_MAX) j.meldungen.splice(j.meldungen.findIndex((m) => m.status === 'erledigt'), 1); // die älteste erledigte; offene gibt es weniger als GESAMT_MAX
    const n = neueNummer(j.meldungen);
    j.meldungen.push({
      nummer: n,
      am: jetzt(),
      grund: e.grund,
      text,
      ort: { ...ort, ...(adresse ? { adresse } : {}) },
      von: wer?.konto ? { rolle: 'konto', konto: wer.konto.id } : { rolle: wer?.rolle === 'spieler' ? 'spieler' : 'besuch' },
      ...(bestaetigt ? { bestaetigt: true } : {}),
      ...(kontakt ? { kontakt } : {}),
      status: 'neu',
      notiz: '',
      entscheidung: null,
      eingesehen: [],
    });
    return n;
  });
  void vorgang('meldung-neu', { text: nummer });
  return send(res, 201, { nummer });
}

// ---------- Verwaltung ----------

/** Wann die Kontaktangabe gelöscht wird */
const kontaktBis = (m) => Math.min(m.am + MELDUNG_FRISTEN.kontaktHoechstens * TAG, (m.erledigt ?? Infinity) + MELDUNG_FRISTEN.kontaktNachAbschluss * TAG);

export const offeneMeldungen = async () => (await ablage.lesen()).meldungen.filter((m) => m.status !== 'erledigt').length;

async function liste() {
  const { meldungen } = await ablage.lesen();
  const welten = new Map();
  const aus = [];
  for (const m of [...meldungen].reverse()) {
    const id = m.ort.welt;
    if (id && !welten.has(id)) {
      // Nur Name und Besitzer, wie sie Admins auch in der Weltliste sehen
      const a = (await exists(await ordner(id))) ? await weltAngaben(id) : null;
      welten.set(id, a ? { name: a.name, besitzer: kontoMitId(a.besitzer)?.anzeige ?? null } : null);
    }
    aus.push({ ...m, von: { rolle: m.von.rolle, ...(m.von.konto ? { name: kontoMitId(m.von.konto)?.anzeige ?? null } : {}) }, welt: welten.get(id) ?? null, ...(m.kontakt ? { kontaktBis: kontaktBis(m) } : {}), eingesehen: m.eingesehen.map((x) => ({ am: x.am, wer: kontoMitId(x.wer)?.anzeige ?? 'gelöschtes Konto' })) });
  }
  return { meldungen: aus };
}
async function ordner(welt) {
  try {
    return worldDir(welt);
  } catch {
    return '\0'; // ungültiger Name: gibt es nicht
  }
}

const finden = (j, nummer) => {
  const m = j.meldungen.find((x) => x.nummer === nummer);
  if (!m) throw new HttpError(404, 'Diese Meldung gibt es nicht (mehr).');
  return m;
};

/** Der eine gemeldete Eintrag → { art, id, titel, … } oder null, wenn es ihn nicht (mehr) gibt */
async function eintragLaden({ welt, art, id }) {
  if (!welt || !id || !(await exists(await ordner(welt)))) return null;
  const { cards, dokumente } = await loadWorld(welt);
  const karte = art !== 'dokument' && cards.find((c) => c.id === id);
  if (karte) return { art: 'karte', eintrag: karte };
  const dok = art !== 'karte' && dokumente.find((d) => d.id === id);
  return dok ? { art: 'dokument', eintrag: dok } : null;
}

const DATEINAME = /[\p{L}\p{N}_.%-]+\.(?:png|jpe?g|webp|gif|mp4|webm|ogv|mov|mp3|og[ga]|wav|m4a|flac)/giu;
function medienNamen(eintrag) {
  const aus = new Set();
  for (const [n] of JSON.stringify(eintrag).matchAll(DATEINAME))
    try {
      aus.add(decodeURIComponent(n));
    } catch {
      aus.add(n);
    }
  return aus;
}

/** Alle lesbaren Texte eines Werkzeug-Dokuments mit ihrer Stelle */
function texteAus(daten) {
  const aus = [];
  let laenge = 0;
  const lauf = (wert, stelle) => {
    if (aus.length >= 3000 || laenge > 300_000) return;
    if (typeof wert === 'string') {
      if (!/\p{L}/u.test(wert) || /^data:/.test(wert)) return;
      const text = wert.slice(0, 20_000);
      laenge += text.length;
      aus.push({ stelle, text });
    } else if (wert && typeof wert === 'object') for (const [k, v] of Object.entries(wert)) lauf(v, Array.isArray(wert) ? `${stelle} ${Number(k) + 1}` : stelle ? `${stelle} › ${k}` : k);
  };
  lauf(daten, '');
  return aus;
}

async function einsehen(nummer, wer) {
  const m = finden(await ablage.lesen(), nummer);
  if (!m.ort.welt || !m.ort.id) throw new HttpError(409, 'Zu dieser Meldung gehört kein bestimmter Eintrag, den man öffnen könnte.');
  const da = await eintragLaden(m.ort);
  if (!da) throw new HttpError(404, 'Den gemeldeten Eintrag gibt es nicht (mehr). Vielleicht wurde er umbenannt, verschoben oder gelöscht.');
  // Erst festhalten, dann zeigen
  await ablage.aendern((j) => void finden(j, nummer).eingesehen.push({ am: jetzt(), wer: wer.konto.id }));
  await vorgang('meldung-eingesehen', { wer: wer.konto.id, welt: m.ort.welt, text: nummer });
  const bilder = [];
  for (const datei of medienNamen(da.eintrag)) {
    const info = await mediumInfo(m.ort.welt, datei).catch(() => null);
    if (info) bilder.push({ datei, art: info.mime.split('/')[0] });
  }
  const { eintrag } = da;
  return da.art === 'karte'
    ? { art: 'karte', titel: eintrag.meta.titel, typ: eintrag.meta.typ ?? null, text: eintrag.text, angaben: texteAus({ ...eintrag.meta, titel: undefined }), bilder }
    : { art: 'dokument', titel: eintrag.titel, typ: eintrag.art ?? null, text: null, angaben: texteAus(eintrag.daten), bilder };
}

/** GET /api/verwaltung/meldungen */
export async function meldungenLesen({ res }) {
  nurMitKonten();
  return send(res, 200, await liste());
}

/** POST /api/verwaltung/meldungen { aktion: bearbeiten | oeffnen | kontaktLoeschen | loeschen, nummer, … } */
export async function meldungenAktion({ req, res, wer }) {
  nurMitKonten();
  const e = await readBody(req, 32 * 1024);
  const notieren = (art) => void vorgang(art, { wer: wer.konto.id, text: String(e.nummer).slice(0, 20) });
  switch (e.aktion) {
    case 'oeffnen':
      return send(res, 200, { eintrag: await einsehen(e.nummer, wer), ...(await liste()) });
    case 'bearbeiten': {
      if (!Object.hasOwn(MELDE_STATUS, e.status)) throw new HttpError(400, 'Unbekannter Status');
      const entscheidung = e.entscheidung || null;
      if (entscheidung && !Object.hasOwn(MELDE_ENTSCHEIDUNG, entscheidung)) throw new HttpError(400, 'Unbekannte Entscheidung');
      if (e.status === 'erledigt' && !entscheidung) throw new HttpError(400, 'Zum Abschließen bitte eine Entscheidung wählen.');
      await ablage.aendern((j) => {
        const m = finden(j, e.nummer);
        if (e.status !== 'erledigt') delete m.erledigt;
        else if (m.status !== 'erledigt') m.erledigt = jetzt();
        Object.assign(m, { status: e.status, entscheidung, notiz: textMehrzeilig(e.notiz, MELDUNG_MAX.notiz) });
      });
      notieren(e.status === 'erledigt' ? 'meldung-erledigt' : 'meldung-bearbeitet');
      break;
    }
    case 'kontaktLoeschen':
      await ablage.aendern((j) => void delete finden(j, e.nummer).kontakt);
      notieren('meldung-kontakt-weg');
      break;
    case 'loeschen':
      await ablage.aendern((j) => void (j.meldungen = j.meldungen.filter((m) => m !== finden(j, e.nummer))));
      notieren('meldung-geloescht');
      break;
    default:
      throw new HttpError(400, 'Unbekannte Aktion');
  }
  return send(res, 200, await liste());
}

/** GET /api/verwaltung/meldungen/:nummer/bilder/:datei – nur aus dem Eintrag, den dieser Admin gerade geöffnet hat */
export async function meldungBild({ req, res, wer, param }) {
  nurMitKonten();
  const m = finden(await ablage.lesen(), param.nummer);
  if (!m.eingesehen.some((x) => x.wer === wer.konto.id && jetzt() - x.am < EINSICHT_MS)) throw new HttpError(403, 'Erst den gemeldeten Eintrag öffnen.');
  const da = await eintragLaden(m.ort);
  if (!da || !medienNamen(da.eintrag).has(param.datei)) throw new HttpError(404, 'Datei nicht gefunden');
  return sendeMedium(req, res, await mediumInfo(m.ort.welt, param.datei));
}

// ---------- Fristen ----------

/** Stündlich: abgelaufene Kontaktangaben und alte erledigte Meldungen entfernen */
export async function meldungenAufraeumen() {
  if (!kontenAktiv()) return;
  const alt = (m) => m.erledigt && m.erledigt + MELDUNG_FRISTEN.nachAbschluss * TAG <= jetzt();
  const kontaktAlt = (m) => m.kontakt && kontaktBis(m) <= jetzt();
  if (!(await ablage.lesen()).meldungen.some((m) => alt(m) || kontaktAlt(m))) return;
  await ablage.aendern((j) => {
    j.meldungen = j.meldungen.filter((m) => !alt(m));
    for (const m of j.meldungen) if (kontaktAlt(m)) delete m.kontakt;
  });
}
/** Konto gelöscht: Seine Meldungen bleiben, aber ohne Bezug zur Person */
export const meldungenOhneKonto = (kontoId) =>
  ablage.aendern((j) => {
    const eigene = j.meldungen.filter((m) => m.von.konto === kontoId);
    if (!eigene.length) return false;
    for (const m of eigene) {
      m.von = { rolle: 'konto' };
      delete m.kontakt;
    }
    return true;
  });
