// Spieler auf den Karten (P35): fehlende Spielerfiguren auf Gefechtskarten ergänzen und den Gruppenmarker auf
// Weltkarten setzen und bewegen. Beides passiert nur hier auf dem Server und je Welt nacheinander (server/gefecht.mjs),
// damit zwei Fenster nichts doppelt anlegen. Regeln: src/spielerfiguren.ts und src/gruppenmarker.ts (auch im Browser).
// Prüffälle: `npm run pruefen:spielerfiguren`.
import { HttpError, loadWorld, saveDokument, tischLesen } from './store.mjs';
import { nacheinander } from './gefecht.mjs'; // Kreis-Importe hier sind unkritisch: nur zur Laufzeit benutzt
import { bogenFuerSpieler, spielerListe } from './spieler.mjs';
import { karteZuGross, mitErkundet } from './kartensicht.mjs';
import { figurMelden, markerMelden, spielerMelden } from './ereignisse.mjs';
import { figurenErgaenzen } from '../src/spielerfiguren.ts';
import { MARKER_ARTEN, markerDaten, markerFlaeche, markerPlatz } from '../src/gruppenmarker.ts';
import { fuerSpielerVerborgen, geheimPruefer, gruppeFuerSpieler, namensIndex } from '../src/sichtbarkeit.mjs';

const istObjekt = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// ---------- Figuren ----------

/**
 * Wie ein Spieler auf der Karte heißt und aussieht: Charakter-Karte (Name, Bild), sonst Titel des Bogens, sonst sein Name.
 * Aus verborgenen Karten kommt nichts – die Figur sehen auch die Mitspieler.
 */
function figurSpieler(welt, s, geheim, finde) {
  const bogen = bogenFuerSpieler(welt, s.charakter);
  const kartenName = typeof bogen?.daten?.karte === 'string' ? bogen.daten.karte.trim() : '';
  const karte = welt.cards.find((c) => c.id === s.charakter) ?? (kartenName ? finde(kartenName) : undefined);
  const offen = karte && !fuerSpielerVerborgen(karte.meta) ? karte : undefined;
  const titel = [offen?.meta.titel, bogen?.titel].find((t) => typeof t === 'string' && t.trim() && !geheim(t));
  const bild = typeof offen?.meta.bild === 'string' && offen.meta.bild ? offen.meta.bild : undefined;
  return { id: s.id, name: titel ?? s.name, ...(bild ? { bild } : {}), ...(bogen ? { bogen: bogen.id } : {}), ...(s.gesperrt ? { weg: true } : {}) };
}

/** Alle Spieler der Welt, wie sie auf der Karte stehen sollen */
export async function figurSpielerListe(world, welt) {
  const liste = await spielerListe(world);
  if (!liste.length) return [];
  const geheim = geheimPruefer(welt.cards);
  const finde = namensIndex(welt.cards);
  return liste.map((s) => figurSpieler(welt, s, geheim, finde));
}

/** Gefechtskarte mit allen Spielern; dasselbe Objekt, wenn nichts fehlt. Nur innerhalb von `nacheinander`. */
export async function mitSpielerfiguren(world, welt, daten, { alt, entfernt } = {}) {
  const spieler = await figurSpielerListe(world, welt);
  if (entfernt) spieler.push({ id: entfernt, name: '', weg: true });
  return figurenErgaenzen(daten, spieler, { alt });
}

// ---------- Karte geöffnet oder gezeigt ----------

/** Namen für den Gruppenmarker: ohne gesperrte Spieler */
export const gruppenNamen = async (world) => (await spielerListe(world)).filter((s) => !s.gesperrt).map((s) => s.name);

/**
 * Karte auf den Stand der Spieler bringen: Gefechtskarte mit allen Figuren, gemalte Karte beim Zeigen mit Gruppenmarker.
 * Gespeichert wird nur, wenn etwas fehlt. → { dok, geaendert }; dok = undefined, wenn es die Karte nicht gibt.
 */
export const karteBereitstellen = (world, id, { zeigen = false, entfernt } = {}) =>
  nacheinander(world, async () => {
    const welt = await loadWorld(world);
    const dok = welt.dokumente.find((d) => d.id === id);
    if (!dok) return { dok, geaendert: false };
    let daten = dok.daten;
    if (dok.art === 'gefechtskarte' && !karteZuGross(daten)) {
      const neu = await mitSpielerfiguren(world, welt, istObjekt(daten) ? daten : {}, { entfernt });
      if (neu !== daten && (istObjekt(daten) || neu.figuren?.length)) daten = mitErkundet(neu, welt.dokumente);
    } else if (zeigen) daten = await mitMarker(world, dok.art, daten);
    if (daten === dok.daten) return { dok, geaendert: false };
    return { dok: await saveDokument(world, { ...dok, daten }), geaendert: true };
  });

/**
 * Nach einer Änderung an den Spielern (neu, Charakter, gesperrt, entfernt): gezeigte Karte nachziehen, offene Editoren
 * holen sich Spielerliste und Karte neu. Scheitert das Nachziehen, bleibt die Änderung am Spieler trotzdem gültig.
 */
export async function spielerGeaendert(world, { entfernt } = {}) {
  await gezeigteBereitstellen(world, { entfernt });
  spielerMelden(world);
}

/** Gezeigte Karte bereitstellen und Änderungen allen melden (auch dem Tab, der sie ausgelöst hat) */
export async function gezeigteBereitstellen(world, { entfernt, zeigen = false } = {}) {
  try {
    const { gezeigt } = await tischLesen(world);
    if (!gezeigt) return;
    const { geaendert } = await karteBereitstellen(world, gezeigt, { zeigen, entfernt });
    if (geaendert) figurMelden(null, world, gezeigt);
  } catch (e) {
    console.warn('Spieler auf der gezeigten Karte nicht ergänzt:', e?.message ?? e);
  }
}

// ---------- Gruppenmarker ----------

/** Gemalte Karte ohne Marker bekommt einen, sobald die Welt Spieler hat; „ausgeblendet“ zählt als vorhanden */
async function mitMarker(world, art, daten) {
  if (art !== 'kartenmaler' || !istObjekt(daten) || markerDaten(daten.gruppe) || !(await gruppenNamen(world)).length) return daten;
  const platz = markerPlatz(art, daten);
  return platz ? { ...daten, gruppe: { ...platz, t: Date.now() } } : daten;
}

/** Größe der Karte geändert: Der Marker wandert mit dem Inhalt (gemalt: Rand dazu oder weg, wie rasterAnpassen; Bild: gestreckt) */
function mitgewachsen(art, roh, vorher, jetzt) {
  const m = markerDaten(roh);
  if (!m || !vorher || !jetzt || (vorher.b === jetzt.b && vorher.h === jetzt.h)) return m;
  const lage =
    art === 'kartenmaler'
      ? { x: m.x + Math.floor((jetzt.b - vorher.b) / 2), y: m.y + Math.floor((jetzt.h - vorher.h) / 2) }
      : { x: (m.x * jetzt.b) / vorher.b, y: (m.y * jetzt.h) / vorher.h };
  return { ...m, ...lage, t: Date.now() };
}

/**
 * Beim Speichern einer Karte durch die Spielleitung: Der Marker bleibt, wie er auf dem Server steht. Neue Karten
 * (auch Kopien) bringen ihren mit; eine neue gemalte Karte bekommt sonst einen.
 */
export async function markerVorSpeichern(world, dokument) {
  if (!MARKER_ARTEN.includes(dokument?.art) || !istObjekt(dokument.daten)) return dokument;
  const alt = dokument.id ? (await loadWorld(world)).dokumente.find((d) => d.id === dokument.id) : undefined;
  const { gruppe, ...daten } = dokument.daten;
  const flaeche = markerFlaeche(dokument.art, daten);
  const marker = markerDaten(alt ? mitgewachsen(dokument.art, alt.daten?.gruppe, markerFlaeche(dokument.art, alt.daten), flaeche) : gruppe, flaeche);
  if (marker) return { ...dokument, daten: { ...daten, gruppe: marker } };
  return { ...dokument, daten: alt ? daten : await mitMarker(world, dokument.art, daten) };
}

/**
 * Marker setzen, verschieben, einstellen: { dok, x?, y?, name?, aus?, nurDm?, frei? }. Spieler dürfen nur verschieben, nur
 * auf der gezeigten Karte und nur, wenn die Spielleitung es dort erlaubt hat. → { gruppe } samt Namen der Spieler
 */
export async function markerAendern(req, world, eingabe, { dm }) {
  const { alt, neu } = await nacheinander(world, async () => {
    const welt = await loadWorld(world);
    const dok = typeof eingabe?.dok === 'string' ? welt.dokumente.find((d) => d.id === eingabe.dok) : undefined;
    const passt = dok && MARKER_ARTEN.includes(dok.art) && istObjekt(dok.daten);
    const vorher = passt ? markerDaten(dok.daten.gruppe) : undefined;
    if (!dm) {
      const { gezeigt } = await tischLesen(world);
      // Dieselbe Meldung für fremd, verborgen und ausgeblendet: Spieler sollen daraus nichts lernen
      if (!passt || dok.id !== gezeigt || dok.verborgen === true || !gruppeFuerSpieler(vorher)) throw new HttpError(403, 'Auf dem Spieltisch liegt keine Karte mit eurer Gruppe');
      if (!vorher.frei) throw new HttpError(403, 'Die Gruppe bewegt auf dieser Karte nur die Spielleitung');
    } else if (!passt) throw new HttpError(404, 'Karte nicht gefunden');
    const flaeche = markerFlaeche(dok.art, dok.daten);
    if (!flaeche) throw new HttpError(409, 'Diese Karte hat noch kein Bild');
    const zahl = (k) => {
      if (eingabe[k] === undefined) return {};
      if (typeof eingabe[k] !== 'number' || !Number.isFinite(eingabe[k])) throw new HttpError(400, 'Ungültige Position');
      return { [k]: eingabe[k] };
    };
    const lage = { ...zahl('x'), ...zahl('y') };
    if (!dm && Object.keys(lage).length < 2) throw new HttpError(400, 'Ungültige Position');
    const einstellung = dm ? Object.fromEntries(['name', 'aus', 'nurDm', 'frei'].filter((k) => k in eingabe).map((k) => [k, eingabe[k]])) : {};
    const gruppe = markerDaten({ ...(vorher ?? markerPlatz(dok.art, dok.daten)), ...lage, ...einstellung, t: Date.now() }, flaeche);
    const { t: _a, ...ohneAlt } = vorher ?? {};
    const { t: _n, ...ohneNeu } = gruppe;
    // Nichts geändert: kein Schreibvorgang
    if (vorher && JSON.stringify(markerDaten(ohneAlt)) === JSON.stringify(ohneNeu)) return { alt: vorher, neu: vorher };
    await saveDokument(world, { ...dok, daten: { ...dok.daten, gruppe } });
    return { alt: vorher, neu: gruppe };
  });
  // Spieler hören nur davon, wenn sie den Marker sehen oder bis eben sahen, und nur bei der gezeigten Karte
  if (alt !== neu) markerMelden(req, world, eingabe.dok, !!gruppeFuerSpieler(alt) || !!gruppeFuerSpieler(neu));
  const namen = await gruppenNamen(world);
  return { gruppe: dm ? { ...neu, namen } : gruppeFuerSpieler(neu, namen) };
}
