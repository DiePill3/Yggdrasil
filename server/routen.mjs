// Alle API-Routen als Tabelle (P23). Jede Zeile nennt Methode, Pfad und genau, wer sie benutzen darf; `handleApi` prüft das
// zentral, bevor die Route läuft. Was hier nicht steht, gibt es nicht. Prüffälle über alle Zeilen: `npm run pruefen:konten`.
//
// Zugriff je Zeile (Schlüssel = Rolle, Wert = Funktion):
//   offen      – ohne Anmeldung
//   angemeldet – jede gültige Anmeldung (Konto, Spieler, Spielleitung ohne Konten)
//   konto      – jedes Benutzerkonto
//   betreiber  – wer den Server betreibt: Admin-Konto, ohne Konten die Spielleitung
//   admin      – Admin-Konto
// Ein viertes Feld nennt die Bremse der Zeile (P27, bremse.mjs): `eimer` = Zahl in kurzer Zeit, `platz` = wie viele zugleich.
// Pfade mit :welt laufen vorher durch `weltZugriff` (besitz.mjs). Dort sind nur diese drei erlaubt:
//   dm         – Besitzer und Mitspielleitung der Welt
//   besitzer   – nur der Besitzer
//   spieler    – Spieler dieser Welt
// Ein fünftes Feld `TROTZ_SPERRE` lässt den Besitzer auch in eine gesperrte Welt (P29); alle anderen Zeilen enden dort mit 423.
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DATA_DIR,
  HttpError,
  loadWorld,
  createFolder,
  saveCard,
  kartenNacheinander,
  deleteCard,
  saveDokument,
  deleteDokument,
  saveImage,
  saveMedium,
  mediumInfo,
  listTemplates,
  saveTemplate,
  deleteTemplate,
  listTypes,
  saveTypes,
  exists,
  exportWiki,
  tischLesen,
  tischSchreiben,
} from './store.mjs';
import { listePapierkorb, wiederherstellen, endgueltigLoeschen, ordnerUmbenennen, ordnerLoeschen } from './arbeitsflaeche.mjs';
import { adresseBremsen, personBremsen, personSchluessel, sitzung, vonAussen, zugangRoute } from './zugang.mjs';
import { platzNehmen } from './bremse.mjs';
import { verbrauchVeraltet } from './verbrauch.mjs';
import { bildLoeschen, verlaufLeeren, weltSpeicher } from './weltspeicher.mjs';
import { vorgang } from './vorgaenge.mjs';
import { kontenAktiv } from './konten.mjs';
import { leitungAendern, leitungStand, leitungVerlassen, weltAngaben, weltAnlegen, weltArbeit, weltInKorb, weltUmbenennen, weltZugriff, weltenFuer } from './besitz.mjs';
import {
  datenRoute,
  einrichtenRoute,
  kontoAktion,
  kontoLesen,
  korbRoute,
  linkRoute,
  mitleitungRoute,
  protokollRoute,
  rechtlichesLesen,
  rechtlichesRoute,
  rechtlichesSpeichern,
  registrierenRoute,
  sperreRoute,
  verwaltungAktion,
  verwaltungLesen,
  zuruecksetzenRoute,
} from './kontorouten.mjs';
import { internetRoute, internetEcho } from './internet.mjs';
import { spielerListe, spielerSpeichern, spielerLoeschen, spielerAnfrage, spielerUmziehen } from './spieler.mjs';
import { wuerfeRoute } from './wuerfe.mjs';
import { gefechtVorSpeichern, nacheinander } from './gefecht.mjs';
import { gezeigteBereitstellen, gruppenNamen, karteBereitstellen, markerAendern, markerVorSpeichern, spielerGeaendert } from './spielerfiguren.mjs';
import { ereignisseRoute, aenderungMelden, figurMelden, tischMelden, verbindungenPruefen, weltMelden, messungMelden } from './ereignisse.mjs';
import { bibliothekRoute } from './bibliothek.mjs';
import { musikRoute } from './musik.mjs';
import { tonRoute } from './ton.mjs';
import { versionenRoute } from './versionen.mjs';
import { zufallRoute } from './zufall.mjs';
import { wurfkartenRoute } from './wurfkarten.mjs';
import { gruppeRoute, gruppeVorSpeichern } from './gruppe.mjs';
import { questsRoute, questNotizenUmziehen } from './quests.mjs';
import { zeigenRoute } from './zeigen.mjs';
import { RUMPF, send, readBody, sendeMedium } from './antworten.mjs';
import { importInWelt, importNeu, vaultHerunterladen, vaultHochladen, vaultVerwerfen, vorschauNeu, vorschauWelt } from './obsidianrouten.mjs';
import { dateienUnter, zipAntwort } from './zip.mjs';
import { weltDateien } from './kontorouten.mjs';
import { mitSchreibschutz } from './schreibsperre.mjs';
import { eigeneSicherungen, eigeneWiederherstellen, sicherungAktion, sicherungLesen } from './sicherung.mjs';
import { meldenRoute, meldungBild, meldungenAktion, meldungenLesen } from './meldungen.mjs';
import { massenaenderung } from './massenaenderung.mjs';
import { fuerSpielerVerborgen, namensIndex } from '../src/sichtbarkeit.mjs';

const h = { send, readBody, sendeMedium, spielerListe };

// ---------- Spielleitung: Karten, Dokumente, Dateien ----------

async function karteSpeichern({ req, res, welt }) {
  const { card, nurNeu } = await readBody(req, RUMPF.text);
  const gespeichert = await kartenNacheinander(welt, async () => {
    // Markierten Text als Karte anlegen (P30): Gibt es den Namen inzwischen, führte der Link zur falschen Karte
    if (nurNeu === true && (card?.id || namensIndex((await loadWorld(welt)).cards)(card?.meta?.titel))) throw new HttpError(409, 'Eine Karte mit diesem Namen gibt es schon.');
    return saveCard(welt, card || {});
  });
  await karteUmgezogen(welt, card?.id, gespeichert.id);
  await aenderungMelden(req, welt, { art: 'karte', alt: card?.id, neu: gespeichert.id, verborgen: fuerSpielerVerborgen(gespeichert.meta) });
  return send(res, 200, gespeichert);
}

/** Zuordnung „Charakter“ (N2) und Notizen der Spieler an Quests (P17) folgen einer geänderten Kennung */
async function karteUmgezogen(welt, alt, neu) {
  await spielerUmziehen(welt, alt, neu);
  await questNotizenUmziehen(welt, alt, neu);
}

/** Mehrere Karten gemeinsam ändern (P30); ein Ereignis für alle statt eines je Karte */
async function kartenAendern({ req, res, welt }) {
  const ergebnisse = await massenaenderung(welt, await readBody(req, RUMPF.text), (alt, neu) => karteUmgezogen(welt, alt, neu));
  if (ergebnisse.some((e) => e.status === 'geaendert')) await weltMelden(req, welt);
  return send(res, 200, { ergebnisse });
}

async function dokumentSpeichern({ req, res, welt }) {
  const { dokument } = await readBody(req, RUMPF.bild); // große Gefechtskarten und Leinwände
  // Gefechtskarte (N10): inzwischen von Spielern gezogene Figuren und erkundete Felder nicht überschreiben
  // Gruppenkasse (P16): Inhalt ändert nur …/gruppe, den Gruppenmarker (P35) nur …/marker
  const gespeichert = await nacheinander(welt, async () =>
    saveDokument(welt, await markerVorSpeichern(welt, await gruppeVorSpeichern(welt, await gefechtVorSpeichern(welt, dokument || {})))),
  );
  await spielerUmziehen(welt, dokument?.id, gespeichert.id);
  await aenderungMelden(req, welt, { art: 'dokument', alt: dokument?.id, neu: gespeichert.id, verborgen: gespeichert.verborgen === true, typ: gespeichert.art });
  // Umbenannter Bogen: seine Figur auf der gezeigten Karte zieht nach (P35)
  if (gespeichert.art === 'charakterbogen5e' && dokument?.id && dokument.id !== gespeichert.id) await gezeigteBereitstellen(welt);
  return send(res, 200, gespeichert);
}

async function bildHochladen({ req, res, url, welt }) {
  // Video/Ton kommen als Rohdaten (?name=…), Bilder weiter als JSON mit data:-URL
  if (url.searchParams.has('name')) {
    return send(res, 201, { datei: await saveMedium(welt, url.searchParams.get('name'), req) });
  }
  const { name, daten } = await readBody(req, RUMPF.bild);
  return send(res, 201, { datei: await saveImage(welt, name, daten) });
}

/** Gezeigte Karte am Spieltisch; liefert das Dokument gleich mit (die Spieltisch-Vorschau fragt alle paar Sekunden) */
async function tischZeigen({ res, welt }) {
  const t = await tischLesen(welt);
  let dokument = t.gezeigt ? ((await loadWorld(welt)).dokumente.find((d) => d.id === t.gezeigt) ?? null) : null;
  // Gruppenmarker (P35): wer dazugehört, steht nicht in der Karte
  if (dokument?.daten?.gruppe) dokument = { ...dokument, daten: { ...dokument.daten, gruppe: { ...dokument.daten.gruppe, namen: await gruppenNamen(welt) } } };
  return send(res, 200, { ...t, gezeigt: dokument ? t.gezeigt : null, dokument });
}

/** Versionsverlauf (P11); Wiederherstellen speichert wie PUT und legt dabei selbst eine Version an */
function versionen({ req, res, url, welt }) {
  return versionenRoute(req, res, welt, url, {
    send,
    readBody,
    wiederherstellen: async (art, id, inhalt) => {
      const ordner = id.includes('/') ? id.slice(0, id.lastIndexOf('/')) : '';
      if (art === 'karte') {
        const g = await kartenNacheinander(welt, () => saveCard(welt, { id, ordner, meta: inhalt.meta, text: inhalt.text }, { versionErzwingen: true }));
        await spielerUmziehen(welt, id, g.id);
        await aenderungMelden(req, welt, { art: 'karte', alt: id, neu: g.id, verborgen: fuerSpielerVerborgen(g.meta) });
        return g;
      }
      const g = await nacheinander(welt, () => saveDokument(welt, { ...inhalt, id, ordner }, { versionErzwingen: true }));
      if ((await tischLesen(welt)).gezeigt === g.id) await gezeigteBereitstellen(welt); // ältere Fassung ohne neue Spieler (P35)
      await spielerUmziehen(welt, id, g.id);
      await aenderungMelden(req, welt, { art: 'dokument', alt: id, neu: g.id, verborgen: g.verborgen === true, typ: g.art });
      return g;
    },
  });
}

// ---------- Routen, die Spielleitung und Spieler teilen ----------

const spieler = (k) => spielerAnfrage(k.req, k.res, { world: k.welt, sub: k.sub, datei: k.datei }, k.wer, h);
const beide = (fn) => ({ dm: fn, spieler: fn });
const ereignisse = beide(({ req, res, welt, wer }) => ereignisseRoute(req, res, welt, wer, async () => weltZugriff(await sitzung(req), welt)));
const ton = beide(({ req, res, welt, wer }) => tonRoute(req, res, welt, wer, h));
const gruppe = beide(({ req, res, url, welt, wer }) => gruppeRoute(req, res, welt, wer, h, url));
const zeigen = beide(({ req, res, welt, wer }) => zeigenRoute(req, res, welt, wer, h));
const quests = beide(({ req, res, welt, wer }) => questsRoute(req, res, welt, wer, h));
const wuerfe = beide(({ req, res, welt, wer }) => wuerfeRoute(req, res, welt, wer, h));
const wurfkarten = beide(({ req, res, welt, wer, datei }) => wurfkartenRoute(req, res, welt, wer, h, datei));
const bibliothek = ({ req, res, welt }) => bibliothekRoute(req, res, welt, h);
const musik = ({ req, res, url, welt, sub, datei }) => musikRoute(req, res, welt, { sub, datei, url }, h);
const internet = ({ req, res, url, wer }) => internetRoute(req, res, url, wer, h);

/** GET /api/gesund: 200, solange der Server läuft und den Datenordner beschreiben darf; sagt sonst nichts über sich (P25) */
async function gesundheit({ res }) {
  const ok = await fs.access(DATA_DIR, fs.constants.R_OK | fs.constants.W_OK).then(() => true, () => false);
  return send(res, ok ? 200 : 503, { ok });
}

const UPLOAD = { eimer: 'upload', platz: 'upload' };
const ZIP = { eimer: 'zip', platz: 'zip' };
const MEDIUM = { eimer: 'medien' };
const VAULT = { eimer: 'vault', platz: 'vault' };

const TROTZ_SPERRE = { trotzSperre: true };

/** [Methode, Pfad, Zugriff, Bremse?, Sperre?] */
export const ROUTEN = [
  ['GET', '/gesund', { offen: gesundheit }],
  ...['GET', 'POST', 'DELETE'].map((m) => [m, '/zugang', { offen: ({ req, res }) => zugangRoute(req, res, send, readBody) }]),
  ['GET', '/internet/echo/:wert', { offen: ({ req, res, param }) => internetEcho(req, res, param.wert, send) }], // Verbindungstest (P18), nur mit Zufallswert
  ['GET', '/internet', { betreiber: internet }],
  ['GET', '/internet/dateien', { betreiber: internet }],
  ['POST', '/internet', { betreiber: internet }],

  ['POST', '/konto/link', { offen: linkRoute }],
  ['POST', '/konto/registrieren', { offen: registrierenRoute }],
  ['POST', '/konto/zuruecksetzen', { offen: zuruecksetzenRoute }],
  ['POST', '/konto/einrichten', { betreiber: einrichtenRoute }],
  // Rechtliches und Melden (P29), ohne Anmeldung
  ['GET', '/rechtliches', { offen: rechtlichesRoute }],
  ['GET', '/rechtliches/:seite', { offen: rechtlichesRoute }],
  ['POST', '/meldungen', { offen: meldenRoute }],
  ['GET', '/konto', { konto: kontoLesen }],
  ['POST', '/konto', { konto: kontoAktion }],
  ['GET', '/konto/daten', { konto: datenRoute }, ZIP],
  ['POST', '/konto/welten', { konto: korbRoute }], // gelöschte Welten zurückholen (P27)
  ['POST', '/konto/mitleitung', { konto: mitleitungRoute }],
  ['GET', '/verwaltung', { admin: verwaltungLesen }],
  ['POST', '/verwaltung', { admin: verwaltungAktion }],
  ['GET', '/verwaltung/protokoll', { admin: protokollRoute }],
  ['GET', '/verwaltung/rechtliches', { admin: rechtlichesLesen }],
  ['POST', '/verwaltung/rechtliches', { admin: rechtlichesSpeichern }],
  ['GET', '/verwaltung/meldungen', { admin: meldungenLesen }],
  ['POST', '/verwaltung/meldungen', { admin: meldungenAktion }],
  ['GET', '/verwaltung/meldungen/:nummer/bilder/:datei', { admin: meldungBild }],
  // Automatische Sicherung (P26): Betreiber alles, Konten nur eigene Welten
  ['GET', '/sicherung', { betreiber: sicherungLesen }],
  ['POST', '/sicherung', { betreiber: sicherungAktion }],
  ['GET', '/konto/sicherungen', { konto: eigeneSicherungen }],
  ['POST', '/konto/sicherungen', { konto: eigeneWiederherstellen }, { eimer: 'zip' }],

  ['GET', '/welten', { angemeldet: async ({ res, wer }) => send(res, 200, await weltenFuer(wer)) }],
  ['POST', '/welten', {
    angemeldet: async ({ req, res, wer }) => {
      if (wer.rolle === 'spieler') throw new HttpError(403, 'Nur die Spielleitung darf das');
      return send(res, 201, await weltAnlegen(wer, (await readBody(req, 16 * 1024)).name));
    },
  }, { eimer: 'welt' }],

  // Aus Obsidian übernehmen (P33): hochladen, ansehen, als neue Welt anlegen; Spieler lehnen die Funktionen selbst ab
  ['POST', '/import/obsidian', { angemeldet: vaultHochladen }, VAULT],
  ['GET', '/import/obsidian/:id', { angemeldet: vorschauNeu }, VAULT],
  ['POST', '/import/obsidian/:id', { angemeldet: importNeu }, VAULT],
  ['DELETE', '/import/obsidian/:id', { angemeldet: vaultVerwerfen }],

  ['GET', '/welten/:welt', {
    dm: async ({ res, welt, wer }) => send(res, 200, { ...(await loadWorld(welt)), name: (await weltAngaben(welt)).name, recht: wer.recht }),
    spieler,
  }],
  ['PATCH', '/welten/:welt', { besitzer: async ({ req, res, welt, wer }) => send(res, 200, await weltUmbenennen(welt, wer.konto, (await readBody(req, 16 * 1024)).name)) }],
  ['DELETE', '/welten/:welt', { // Welt löschen (P27): in den Papierkorb der Welten, zurückholen auf der Kontoseite
    besitzer: async ({ req, res, welt, wer }) => {
      const ergebnis = await weltInKorb(welt, wer.konto, (await readBody(req, 16 * 1024)).name);
      void vorgang('welt-geloescht', { wer: wer.konto.id, welt });
      await verbindungenPruefen();
      return send(res, 200, ergebnis);
    },
  }],
  ['GET', '/welten/:welt/daten', { // eine Welt als ZIP (P27)
    besitzer: ({ res, welt }) => zipAntwort(res, `${welt}-${new Date().toISOString().slice(0, 10)}.zip`, weltDateien(welt)),
  }, ZIP, TROTZ_SPERRE],
  // Obsidian (P33): in diese Welt übernehmen; als Vault herunterladen, mit Verborgenem nur der Besitzer wie beim ZIP der Welt
  ['GET', '/welten/:welt/obsidian/vorschau', { dm: vorschauWelt }, VAULT],
  ['POST', '/welten/:welt/obsidian', { dm: importInWelt }, VAULT],
  ['GET', '/welten/:welt/obsidian', { dm: vaultHerunterladen('spieler') }, ZIP],
  ['GET', '/welten/:welt/obsidian/alles', { besitzer: vaultHerunterladen('alles') }, ZIP],
  ['GET', '/welten/:welt/sperre', { besitzer: sperreRoute }, undefined, TROTZ_SPERRE], // Grund und Stellungnahme (P29)
  ['POST', '/welten/:welt/sperre', { besitzer: sperreRoute }, { eimer: 'welt' }, TROTZ_SPERRE],
  ['GET', '/welten/:welt/speicher', { dm: async ({ res, welt, wer }) => send(res, 200, await weltSpeicher(welt, wer)) }, { eimer: 'speicher', platz: 'zip' }],
  // Mitspielleitung (P23)
  ['GET', '/welten/:welt/leitung', { dm: async ({ res, welt, wer }) => send(res, 200, await leitungStand(welt, wer)) }],
  ['POST', '/welten/:welt/leitung', {
    besitzer: async ({ req, res, welt, wer }) => {
      const eingabe = await readBody(req, 16 * 1024);
      const ergebnis = await leitungAendern(welt, wer.konto, eingabe);
      if (eingabe.aktion === 'uebergeben') void vorgang('welt-uebergeben', { wer: wer.konto.id, wen: eingabe.id, welt });
      await verbindungenPruefen();
      return send(res, 200, ergebnis);
    },
  }],
  ['DELETE', '/welten/:welt/leitung', {
    dm: async ({ res, welt, wer }) => {
      await leitungVerlassen(welt, wer.konto);
      await verbindungenPruefen();
      return send(res, 200, { ok: true });
    },
  }],

  ['GET', '/welten/:welt/ereignisse', ereignisse, { platz: 'live' }], // Live-Abgleich (P1)
  ['GET', '/welten/:welt/ton', ton], // Ton teilen (P14)
  ['POST', '/welten/:welt/ton', ton],
  ['GET', '/welten/:welt/gruppe', gruppe], // Gruppenkasse (P16)
  ['POST', '/welten/:welt/gruppe', gruppe],
  ['POST', '/welten/:welt/zeigen', zeigen], // Ping und Herholen (P5)
  ['GET', '/welten/:welt/quests', quests], // Questboard (P17)
  ['POST', '/welten/:welt/quests', quests],
  ['GET', '/welten/:welt/wuerfe', wuerfe], // Wurfprotokoll (N5.d)
  ['POST', '/welten/:welt/wuerfe', wuerfe],
  ['DELETE', '/welten/:welt/wuerfe', wuerfe],
  ['GET', '/welten/:welt/wurfkarten/:datei', wurfkarten], // Wurfkarten (P6): einstellung, ziele
  ['PUT', '/welten/:welt/wurfkarten/:datei', wurfkarten],
  ['POST', '/welten/:welt/wurfkarten', wurfkarten],
  ['POST', '/welten/:welt/wurfkarten/:datei', wurfkarten],
  ['POST', '/welten/:welt/zufall', { // Zufallstabellen (P10)
    dm: async ({ req, res, welt, wer }) => zufallRoute(req, res, welt, wer, await loadWorld(welt), h),
    spieler,
  }],
  ['GET', '/welten/:welt/bibliothek', { dm: bibliothek, spieler }], // Standard-Gegenstände (P13)
  ['PUT', '/welten/:welt/bibliothek', { dm: bibliothek }],
  ['POST', '/welten/:welt/bibliothek', { dm: bibliothek, spieler }],
  ['GET', '/welten/:welt/musik', { dm: musik, spieler }], // Musik (P9)
  ['PUT', '/welten/:welt/musik', { dm: musik }],
  ['POST', '/welten/:welt/musik', { dm: musik }],
  ['GET', '/welten/:welt/audio', { dm: musik }],
  ['POST', '/welten/:welt/audio', { dm: musik }, UPLOAD],
  ['DELETE', '/welten/:welt/audio', { dm: musik }],
  ['GET', '/welten/:welt/audio/:datei', { dm: musik, spieler }, MEDIUM],
  ['HEAD', '/welten/:welt/audio/:datei', { dm: musik, spieler }, MEDIUM],

  // Eigene Figur und eigener Bogen der Spieler
  ['GET', '/welten/:welt/bogen', { spieler }],
  ...['figur', 'kampf', 'marken', 'flaechen', 'tuer'].map((sub) => ['PUT', `/welten/:welt/${sub}`, { spieler }]),

  ['POST', '/welten/:welt/ordner', {
    dm: async ({ req, res, welt }) => {
      const pfad = await createFolder(welt, (await readBody(req)).pfad);
      await weltMelden(req, welt);
      return send(res, 201, { pfad });
    },
  }],
  ['PATCH', '/welten/:welt/ordner', {
    dm: async ({ req, res, welt }) => {
      const { von, nach } = await readBody(req);
      const pfad = await ordnerUmbenennen(welt, von, nach);
      await weltMelden(req, welt);
      return send(res, 200, { pfad });
    },
  }],
  ['DELETE', '/welten/:welt/ordner', {
    dm: async ({ req, res, url, welt }) => {
      const ergebnis = await ordnerLoeschen(welt, url.searchParams.get('pfad'));
      await weltMelden(req, welt);
      return send(res, 200, { ok: true, ...ergebnis });
    },
  }],
  ['PUT', '/welten/:welt/cards', { dm: karteSpeichern }],
  ['POST', '/welten/:welt/cards', { dm: kartenAendern }, { eimer: 'masse' }], // Massenbearbeitung (P30)
  ['DELETE', '/welten/:welt/cards', {
    dm: async ({ req, res, url, welt }) => {
      const ergebnis = await kartenNacheinander(welt, () => deleteCard(welt, url.searchParams.get('id')));
      await aenderungMelden(req, welt, { art: 'karte', alt: url.searchParams.get('id') });
      return send(res, 200, { ok: true, ...ergebnis });
    },
  }],
  ['PUT', '/welten/:welt/dokumente', { dm: dokumentSpeichern, spieler }],
  ['DELETE', '/welten/:welt/dokumente', {
    dm: async ({ req, res, url, welt }) => {
      const ergebnis = await deleteDokument(welt, url.searchParams.get('id'));
      await aenderungMelden(req, welt, { art: 'dokument', alt: url.searchParams.get('id') });
      return send(res, 200, { ok: true, ...ergebnis });
    },
  }],
  ['POST', '/welten/:welt/bilder', { dm: bildHochladen }, UPLOAD],
  ['DELETE', '/welten/:welt/bilder', {
    dm: async ({ res, url, welt }) => {
      await bildLoeschen(welt, url.searchParams.get('datei'));
      return send(res, 200, { ok: true });
    },
  }],
  ...['GET', 'HEAD'].map((m) => [m, '/welten/:welt/bilder/:datei', {
    dm: async ({ req, res, welt, datei }) => sendeMedium(req, res, await mediumInfo(welt, datei)),
    spieler,
  }, MEDIUM]),
  ['GET', '/welten/:welt/papierkorb', { dm: async ({ res, welt }) => send(res, 200, await listePapierkorb(welt)) }],
  ['POST', '/welten/:welt/papierkorb', {
    dm: async ({ req, res, welt }) => {
      const ergebnis = await wiederherstellen(welt, (await readBody(req)).name);
      await weltMelden(req, welt);
      return send(res, 200, ergebnis);
    },
  }],
  ['DELETE', '/welten/:welt/papierkorb', {
    dm: async ({ res, url, welt }) => {
      await endgueltigLoeschen(welt, url.searchParams.get('name'));
      return send(res, 200, { ok: true });
    },
  }],
  ['GET', '/welten/:welt/vorlagen', { dm: async ({ res, welt }) => send(res, 200, await listTemplates(welt)) }],
  ['PUT', '/welten/:welt/vorlagen', { dm: async ({ req, res, welt }) => send(res, 200, await saveTemplate(welt, (await readBody(req, RUMPF.text)).vorlage)) }],
  ['DELETE', '/welten/:welt/vorlagen', {
    dm: async ({ res, url, welt }) => {
      await deleteTemplate(welt, url.searchParams.get('id'));
      return send(res, 200, { ok: true });
    },
  }],
  ['GET', '/welten/:welt/typen', { dm: async ({ res, welt }) => send(res, 200, await listTypes(welt)), spieler }],
  ['PUT', '/welten/:welt/typen', {
    dm: async ({ req, res, welt }) => {
      const ergebnis = await saveTypes(welt, (await readBody(req, RUMPF.text)).typen);
      await weltMelden(req, welt);
      return send(res, 200, ergebnis);
    },
  }],
  ['GET', '/welten/:welt/spieler', { dm: async ({ res, welt }) => send(res, 200, await spielerListe(welt)) }],
  ['PUT', '/welten/:welt/spieler', {
    dm: async ({ req, res, welt }) => {
      const s = await spielerSpeichern(welt, (await readBody(req)).spieler || {});
      await spielerGeaendert(welt); // Figuren auf der gezeigten Karte (P35)
      return send(res, 200, s);
    },
  }],
  ['DELETE', '/welten/:welt/spieler', {
    dm: async ({ res, url, welt }) => {
      await spielerLoeschen(welt, url.searchParams.get('id'));
      await spielerGeaendert(welt, { entfernt: url.searchParams.get('id') });
      return send(res, 200, { ok: true });
    },
  }],
  ['GET', '/welten/:welt/tisch', { dm: tischZeigen, spieler }],
  ['PUT', '/welten/:welt/tisch', {
    dm: async ({ req, res, welt }) => {
      const ergebnis = await tischSchreiben(welt, (await readBody(req)).gezeigt);
      await gezeigteBereitstellen(welt, { zeigen: true }); // alle Spieler stehen auf der Karte (P35)
      await tischMelden(req, welt);
      return send(res, 200, ergebnis);
    },
  }],
  // Spieler auf den Karten (P35): Karte geöffnet → fehlende Figuren ergänzen; Gruppenmarker setzen und bewegen
  ['POST', '/welten/:welt/karte', {
    dm: async ({ req, res, welt }) => {
      const { dok: id } = await readBody(req, 16 * 1024);
      const { dok, geaendert } = await karteBereitstellen(welt, typeof id === 'string' ? id : '');
      if (!dok) throw new HttpError(404, 'Karte nicht gefunden');
      if (geaendert) figurMelden(req, welt, dok.id);
      return send(res, 200, { dokument: dok, geaendert, namen: await gruppenNamen(welt) });
    },
  }, { eimer: 'karte' }],
  ['PUT', '/welten/:welt/marker', {
    dm: async ({ req, res, welt }) => send(res, 200, await markerAendern(req, welt, await readBody(req, 16 * 1024), { dm: true })),
    spieler,
  }, { eimer: 'karte' }],
  ['PUT', '/welten/:welt/messung', { // Lineal (P4), nur live
    dm: async ({ req, res, welt }) => {
      messungMelden(req, welt, await readBody(req), { wer: 'Spielleitung', spieler: false });
      return send(res, 200, { ok: true });
    },
    spieler,
  }],
  ['GET', '/welten/:welt/versionen', { dm: versionen }],
  ['POST', '/welten/:welt/versionen', { dm: versionen }],
  ['DELETE', '/welten/:welt/versionen', { // Verlauf der ganzen Welt leeren (P27)
    besitzer: async ({ res, welt }) => {
      await verlaufLeeren(welt);
      return send(res, 200, { ok: true });
    },
  }],
  ['GET', '/welten/:welt/export', { // Wiki-Export als ZIP (P23): Mit Konten kommt sonst niemand an den Ordner auf dem Server
    dm: async ({ res, welt }) => {
      const ordner = path.join(DATA_DIR, '.export', welt);
      if (!(await exists(ordner))) throw new HttpError(404, 'Noch kein Export vorhanden');
      return zipAntwort(res, `wiki-${welt}.zip`, dateienUnter(ordner, 'wiki'));
    },
  }, ZIP],
  ['POST', '/welten/:welt/export', {
    dm: async ({ req, res, welt }) => {
      const { dateien, bilder } = await readBody(req, RUMPF.bild);
      const ordner = await exportWiki(welt, dateien, bilder);
      return send(res, 200, kontenAktiv() ? { ordner: '' } : { ordner }); // Pfade des Servers gehen fremde Konten nichts an
    },
  }, { eimer: 'export', platz: 'zip' }],
];

// ---------- Tabelle prüfen und benutzen ----------

const ROLLEN = ['offen', 'angemeldet', 'konto', 'betreiber', 'admin'];
const WELT_ROLLEN = ['dm', 'besitzer', 'spieler'];

/** Wirft beim Start, wenn eine Zeile keinen oder einen unpassenden Zugriff nennt (auch von pruefen:konten benutzt). */
export function tabellePruefen(routen) {
  const da = new Set();
  for (const [m, p, zugriff] of routen) {
    const rollen = Object.keys(zugriff ?? {});
    const erlaubt = p.startsWith('/welten/') ? WELT_ROLLEN : ROLLEN;
    if (p.startsWith('/welten/') && !p.startsWith('/welten/:welt')) throw new Error(`Route ${m} ${p}: Unter /welten/ kommt immer zuerst :welt`);
    if (!rollen.length || rollen.some((r) => !erlaubt.includes(r) || typeof zugriff[r] !== 'function')) throw new Error(`Route ${m} ${p} ohne gültige Rechteprüfung`);
    if (da.has(`${m} ${p}`)) throw new Error(`Route ${m} ${p} steht doppelt in der Tabelle`);
    da.add(`${m} ${p}`);
  }
}
tabellePruefen(ROUTEN);

const TABELLE = ROUTEN.map(([methode, pfad, zugriff, bremse, sperre]) => ({ methode, teile: pfad.split('/').filter(Boolean), zugriff, bremse, trotzSperre: sperre?.trotzSperre === true }));

function passt(teile, muster) {
  if (teile.length !== muster.length) return null;
  const param = {};
  for (let i = 0; i < teile.length; i++) {
    if (muster[i].startsWith(':')) param[muster[i].slice(1)] = teile[i];
    else if (muster[i] !== teile[i]) return null;
  }
  return param;
}

const nichtAngemeldet = () => new HttpError(401, 'Bitte anmelden');

/** Zeit ohne Fortschritt, nach der ein Download abgebrochen wird und seinen Platz freigibt */
const DOWNLOAD_STILL_MS = 120_000;

/** Bremse einer Zeile für angemeldete Besucher (P27); direkt am eigenen Rechner gilt sie nicht */
function bremseAnwenden({ req, res }, wer, { eimer, platz } = {}) {
  if (!vonAussen(req)) return;
  personBremsen(req, wer, eimer === 'medien' ? 'medien' : 'person');
  if (eimer && eimer !== 'medien') personBremsen(req, wer, eimer);
  if (!platz || res.destroyed) return;
  res.once('close', platzNehmen(platz, personSchluessel(req, wer)));
  if (platz === 'zip') res.setTimeout(DOWNLOAD_STILL_MS, () => res.destroy());
}

export async function handleApi(req, res, url) {
  const teile = url.pathname.split('/').filter(Boolean).map(decodeURIComponent).slice(1); // ohne „api“
  let route = null;
  let param = null;
  let pfadDa = false;
  for (const r of TABELLE) {
    const p = passt(teile, r.teile);
    if (!p) continue;
    pfadDa = true;
    if (r.methode !== req.method) continue;
    [route, param] = [r, p];
    break;
  }
  const k = { req, res, url, param };
  adresseBremsen(req);
  if (route?.zugriff.offen) {
    adresseBremsen(req, 'gast');
    return route.zugriff.offen(k);
  }

  const wer = await sitzung(req);
  // Nach einer langsamen Übertragung (rumpf.mjs): dieselbe Person mit denselben Rechten?
  req.nachpruefen = async () => {
    const jetzt = await sitzung(req);
    if (!jetzt || jetzt.rolle !== wer.rolle || jetzt.konto?.id !== wer.konto?.id || jetzt.spieler?.id !== wer.spieler?.id || !!jetzt.konto?.admin !== !!wer.konto?.admin) throw nichtAngemeldet();
    if (k.welt !== undefined && (await weltZugriff(jetzt, k.welt, { trotzSperre: route?.trotzSperre })).recht !== k.wer.recht) throw new HttpError(403, 'Deine Rechte an dieser Welt haben sich geändert.');
  };
  if (!wer) {
    adresseBremsen(req, 'gast');
    throw nichtAngemeldet();
  }
  k.wer = wer;
  req.person = personSchluessel(req, wer);

  if (teile[0] === 'welten' && teile.length > 1) {
    // Erst das Recht an der Welt, dann alles andere: Fremde sehen immer dasselbe 404, auch bei Tippfehlern im Pfad
    k.welt = teile[1];
    k.sub = teile[2];
    k.datei = param?.datei;
    k.wer = await weltZugriff(wer, k.welt, { trotzSperre: route?.trotzSperre });
    if (!route) throw new HttpError(405, 'Methode nicht erlaubt');
    const fn = k.wer.rolle === 'spieler' ? route.zugriff.spieler : (route.zugriff.dm ?? (['besitzer', 'alle'].includes(k.wer.recht) ? route.zugriff.besitzer : undefined));
    if (!fn) throw new HttpError(403, k.wer.rolle === 'spieler' ? 'Nur die Spielleitung darf das' : route.zugriff.besitzer ? 'Nur der Besitzer der Welt darf das' : 'Nur Spieler dürfen das');
    bremseAnwenden(k, k.wer, route.bremse);
    if (['GET', 'HEAD'].includes(req.method)) return fn(k);
    // Hochladen als Rohdaten (?name=) dauert lange und zählt für die Sicherung nicht als „speichert gerade“
    const schreiben = () => mitSchreibschutz(k.welt, () => fn(k), { zaehlen: !url.searchParams.has('name') });
    if (req.method === 'DELETE' && teile.length === 2) return schreiben(); // die Welt selbst: wartet auf alle anderen (weltInKorb)
    try {
      return await weltArbeit(k.welt, schreiben);
    } finally {
      if (req.method === 'DELETE') verbrauchVeraltet(k.welt);
    }
  }

  bremseAnwenden(k, wer, route?.bremse);
  if (!route) throw new HttpError(pfadDa ? 405 : 404, pfadDa ? 'Methode nicht erlaubt' : 'Unbekannter Pfad');
  const { angemeldet, konto, betreiber, admin } = route.zugriff;
  const istAdmin = wer.rolle === 'konto' && wer.konto.admin === true;
  if (angemeldet) return angemeldet(k);
  if (konto && wer.rolle === 'konto') return konto(k);
  if (betreiber && (istAdmin || (wer.rolle === 'dm' && !kontenAktiv()))) return betreiber(k);
  if (admin && istAdmin) return admin(k);
  throw new HttpError(403, kontenAktiv() && (admin || betreiber) ? 'Nur Admins dürfen das' : 'Nur die Spielleitung darf das');
}
