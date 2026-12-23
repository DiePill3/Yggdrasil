// Bibliothek (P13): Standard-Gegenstände aus src/bibliothek/gegenstaende/*.json als Gegenstand-Karten anlegen.
// Spielleitung: beliebiger Gegenstand, Besitzer frei (Spieler, Bogen, Kartenname oder keiner = Beute).
// Spieler: nur für die eigene Figur; optional nur gewöhnliche Gegenstände (Einstellung der Spielleitung).
import fs from 'node:fs/promises';
import path from 'node:path';
import { schreibeDatei } from './dateien.mjs';
import { fileURLToPath } from 'node:url';
import { HttpError, worldDir, exists, kartenNacheinander, loadWorld, saveCard } from './store.mjs';
import { fuerSpielerVerborgen, namensIndex, sichtbareKarten } from '../src/sichtbarkeit.mjs';
import { aenderungMelden } from './ereignisse.mjs';
import {
  ORDNER,
  anzahlErhoehen,
  bibSchluessel,
  gleicherGegenstand,
  karteAusGegenstand,
} from '../src/bibliothek/gegenstandKarte.mjs';

const DATEN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/bibliothek/gegenstaende');
const EINSTELLUNG = '.bibliothek.json';

let katalog = null; // Map id -> Eintrag
/** Katalog aller Standard-Gegenstände (Map id → Eintrag), auch für die Gruppenkasse (P16) */
export async function gegenstaende() {
  if (katalog) return katalog;
  const map = new Map();
  for (const datei of (await fs.readdir(DATEN)).filter((d) => d.endsWith('.json')).sort()) {
    for (const e of JSON.parse(await fs.readFile(path.join(DATEN, datei), 'utf8'))) map.set(e.id, e);
  }
  katalog = map;
  return map;
}

// ---------- Einstellung der Spielleitung ----------

export async function bibEinstellung(world) {
  try {
    const j = JSON.parse(await fs.readFile(path.join(worldDir(world), EINSTELLUNG), 'utf8'));
    return { nurGewoehnlich: j?.nurGewoehnlich === true };
  } catch {
    return { nurGewoehnlich: false };
  }
}

async function einstellungSpeichern(world, e) {
  if (!(await exists(worldDir(world)))) throw new HttpError(404, 'Welt nicht gefunden');
  const neu = { nurGewoehnlich: e?.nurGewoehnlich === true };
  await schreibeDatei(path.join(worldDir(world), EINSTELLUNG), JSON.stringify(neu, null, 2) + '\n');
  return neu;
}

// ---------- Besitzer ----------

/**
 * Kartenname, der als „Besitzer“ eingetragen wird: die Charakter-Karte des Spielers (direkt zugeordnet oder über das
 * Feld „Karte“ des zugeordneten Bogens), sonst der Titel des Bogens. `charakter` = Karten- oder Dok-ID.
 */
export function besitzerName(welt, charakter) {
  if (!charakter) return '';
  const karte = welt.cards.find((c) => c.id === charakter);
  if (karte) return karte.meta.titel;
  const bogen = welt.dokumente.find((d) => d.id === charakter && d.art === 'charakterbogen5e');
  if (!bogen) return '';
  const name = typeof bogen.daten?.karte === 'string' ? bogen.daten.karte.trim() : '';
  const verknuepft = name ? namensIndex(welt.cards)(name) : null;
  return verknuepft ? verknuepft.meta.titel : bogen.titel;
}

// ---------- Anlegen ----------

/**
 * Legt die Karte an oder erhöht bei gleichem Gegenstand und Besitzer die Anzahl.
 * `wunsch` = { id, variante?, basis?, anzahl?, besitzer? }; `besitzer` ist hier schon geprüft.
 * `fuerSpieler`: Eine verborgene Karte zählt nicht als vorhanden, denn von ihr weiß der Spieler nichts.
 */
export async function gegenstandAnlegen(req, world, welt, wunsch, besitzer, { fuerSpieler = false } = {}) {
  const katalog = await gegenstaende();
  const eintrag = katalog.get(String(wunsch?.id ?? ''));
  if (!eintrag) throw new HttpError(404, 'Diesen Gegenstand gibt es in der Bibliothek nicht');
  // Ohne Angabe gilt die erste Ausführung (Heiltrank, Waffe +1 …) – wie im Auswahl-Dialog
  const variante = String(wunsch.variante || eintrag.varianten?.[0]?.id || '');
  if (variante && !(eintrag.varianten ?? []).some((v) => v.id === variante)) throw new HttpError(400, 'Unbekannte Ausführung');
  const basisId = String(wunsch.basis ?? '');
  if (basisId && !(eintrag.basis ?? []).includes(basisId)) throw new HttpError(400, 'Dieser Grundgegenstand passt nicht');
  const basisEintrag = basisId ? (katalog.get(basisId) ?? null) : null;
  const anzahl = Math.min(999, Math.max(1, Math.round(Number(wunsch.anzahl) || 1)));

  const schluessel = bibSchluessel({ id: eintrag.id, variante, basis: basisEintrag?.id });
  const vorhanden = besitzer ? welt.cards.find((c) => gleicherGegenstand(c, schluessel, besitzer) && !(fuerSpieler && fuerSpielerVerborgen(c.meta))) : null;
  if (vorhanden) {
    const card = await saveCard(world, anzahlErhoehen(vorhanden, anzahl));
    await melden(req, world, card, vorhanden.id);
    return { card, neu: false };
  }
  const k = karteAusGegenstand(eintrag, { variante, basisEintrag, besitzer, anzahl });
  const card = await saveCard(world, { ordner: ORDNER, meta: k.meta, text: k.text });
  await melden(req, world, card, undefined);
  return { card, neu: true };
}

/** Live-Abgleich (P1): Spielleitung und Spieltisch sehen die Karte sofort */
const melden = (req, world, card, alt) =>
  aenderungMelden(req, world, { art: 'karte', alt, neu: card.id, verborgen: card.meta?.verborgen === true });

const istGewoehnlich = (eintrag, variante) => {
  const v = (eintrag.varianten ?? []).find((x) => x.id === (variante || eintrag.varianten?.[0]?.id));
  return (v?.seltenheit || eintrag.seltenheit) === 'gewöhnlich';
};

/** Spielleitung: GET/PUT Einstellung, POST anlegen ({ spieler?: Spieler-ID } oder { besitzer?: Kartenname }). */
export async function bibliothekRoute(req, res, world, { send, readBody, spielerListe }) {
  if (req.method === 'GET') return send(res, 200, await bibEinstellung(world));
  if (req.method === 'PUT') return send(res, 200, await einstellungSpeichern(world, await readBody(req)));
  if (req.method !== 'POST') throw new HttpError(405, 'Methode nicht erlaubt');
  const wunsch = await readBody(req);
  const ergebnis = await kartenNacheinander(world, async () => {
    const welt = await loadWorld(world);
    let besitzer = String(wunsch.besitzer ?? '').trim();
    if (wunsch.spieler) {
      const s = (await spielerListe(world)).find((x) => x.id === wunsch.spieler);
      if (!s) throw new HttpError(404, 'Spieler nicht gefunden');
      besitzer = besitzerName(welt, s.charakter);
      if (!besitzer) throw new HttpError(400, `${s.name} ist noch kein Charakter oder Bogen zugeordnet`);
    }
    return gegenstandAnlegen(req, world, welt, wunsch, besitzer);
  });
  return send(res, 201, ergebnis);
}

/** Spieler: Gegenstand für die eigene Figur. Ein abweichender Besitzer wird abgelehnt. */
export async function spielerBibliothek(req, res, world, spieler, { send, readBody }) {
  if (req.method === 'GET') return send(res, 200, await bibEinstellung(world));
  if (req.method !== 'POST') throw new HttpError(403, 'Nur die Spielleitung darf das');
  const wunsch = await readBody(req);
  return send(res, 201, await kartenNacheinander(world, () => fuerEigeneFigur(req, world, spieler, wunsch)));
}

async function fuerEigeneFigur(req, world, spieler, wunsch) {
  const welt = await loadWorld(world);
  const besitzer = besitzerName(welt, spieler.charakter);
  if (!besitzer) throw new HttpError(403, 'Dir ist noch kein Charakter zugeordnet');
  if (wunsch.spieler || (wunsch.besitzer && String(wunsch.besitzer).trim().toLowerCase() !== besitzer.toLowerCase()))
    throw new HttpError(403, 'Du darfst Gegenstände nur für deine eigene Figur anlegen');
  const eintrag = (await gegenstaende()).get(String(wunsch?.id ?? ''));
  if (eintrag && (await bibEinstellung(world)).nurGewoehnlich && !istGewoehnlich(eintrag, String(wunsch.variante ?? '')))
    throw new HttpError(403, 'Die Spielleitung erlaubt Spielern nur gewöhnliche Gegenstände');
  const { card, neu } = await gegenstandAnlegen(req, world, welt, wunsch, besitzer, { fuerSpieler: true });
  // Wie überall: ohne Abschnitte und Hinweise der Spielleitung
  const sicht = sichtbareKarten([...welt.cards.filter((c) => c.id !== card.id), card]).find((c) => c.id === card.id);
  return { card: sicht, neu };
}
