// Routen /api/konto (eigenes Konto, Registrieren, Zurücksetzen, Einrichten) und /api/verwaltung (Admins), P23.
// Wer was darf, steht in der Routentabelle (routen.mjs); hier nur, was die Aktionen tun.
import path from 'node:path';
import { HttpError, worldDir } from './store.mjs';
import { protokoll } from './protokoll.mjs';
import {
  adminSetzen,
  alleEinladungen,
  alleKonten,
  anzeigeAendern,
  einladungNeu,
  einladungWiderrufen,
  geraeteAbmelden,
  grenzenVon,
  kontenAktiv,
  kontoFreigeben,
  kontoGrenzenSetzen,
  kontoMitId,
  kontoPasswortStimmt,
  kontoSperren,
  linkStand,
  passwortAendern,
  passwortZuruecksetzen,
  protokollTage,
  registrieren,
  REGISTRIERUNG_ZU,
  registrierungArt,
  registrierungGilt,
  registrierungSetzen,
  reserveBytes,
  ruecksetzLink,
  standardGrenzen,
  textMehrzeilig,
  vorgabenSetzen,
  zustimmen,
  zustimmungOffen,
} from './konten.mjs';
import { KONTO_PASSWORT_MIN } from './passwort.mjs';
import { ZURUECKHOLEN_TAGE, eigeneWelten, geloeschteWelten, kontoGeloescht, kontoLoeschen, kontoWeltenEntsperren, kontoWeltenSperren, korbAktion, mitleitungAnnehmen, sperreFuerBesitzer, stellungNehmen, umstellen, weltEntsperren, weltSperren, weltZuordnen, weltenFuer, weltenVerwaltung } from './besitz.mjs';
import { adresseBremsen, cookieLoeschen, kontoCookieAusstellen, mitBremse, passwortPruefen, schutzAktiv, sitzungsZaehler, zugangStand } from './zugang.mjs';
import { alleVerbraeuche, kontoVerbrauch, platteStand } from './verbrauch.mjs';
import { vorgaengeKuerzen, vorgaengeLesen, vorgang } from './vorgaenge.mjs';
import { verbindungenPruefen } from './ereignisse.mjs';
import { aufbewahrung } from './sicherung.mjs';
import { datenliste } from './datenliste.mjs';
import { meldungenOhneKonto, offeneMeldungen } from './meldungen.mjs';
import { fassungen, registrierungFehlt, seiteLesen, seiteSpeichern, seitenVerwaltung } from './rechtliches.mjs';
import { send, readBody } from './antworten.mjs';
import { SEITEN, SPERRGRUND_MAX, TEXT_MAX } from '../src/rechtliches.mjs';
import { dateienUnter, zipAntwort } from './zip.mjs';

const KLEIN = 16 * 1024;
const alsText = (v) => (typeof v === 'string' ? v : undefined);

/** Eigenes Passwort bestätigen (mit Bremse gegen Raten in einer fremden, offenen Sitzung) */
async function bestaetigen(req, konto, passwort) {
  const r = await mitBremse(req, async () => ((await kontoPasswortStimmt(konto.id, passwort)) ? {} : { raten: true }), { ziel: konto.id, geraet: sitzungsZaehler(req, konto) });
  if (r.raten) throw new HttpError(403, 'Das Passwort stimmt nicht.');
}

// ---------- ohne Anmeldung ----------
// Gültige Schlüssel (24 Zufallsbytes) lassen sich nicht erraten: Sie gelten auch, wenn an dieser Adresse gerade jemand rät.

const nurMitKonten = () => {
  if (!kontenAktiv()) throw new HttpError(404, 'Unbekannter Pfad');
};

/** POST /api/konto/link { art, schluessel } – gilt der Link noch? */
export async function linkRoute({ req, res }) {
  nurMitKonten();
  const e = await readBody(req, KLEIN);
  const s = linkStand(e.art, e.schluessel);
  const r = s.ok ? s : await mitBremse(req, async () => ({ ...s, raten: true }));
  // Gültige Einladung, aber die Rechtstexte fehlen noch (P29)
  if (r.ok && e.art !== 'zuruecksetzen' && (await registrierungFehlt()).length) return send(res, 200, { ok: false, grund: REGISTRIERUNG_ZU, min: KONTO_PASSWORT_MIN });
  return send(res, 200, { ok: r.ok, ...(r.name ? { name: r.name } : {}), min: KONTO_PASSWORT_MIN });
}

/** GET /api/rechtliches – aktuelle Fassungen; GET /api/rechtliches/:seite – Text für alle (P29) */
export async function rechtlichesRoute({ res, param }) {
  nurMitKonten();
  return send(res, 200, param?.seite ? await seiteLesen(param.seite) : { fassungen: await fassungen() });
}

/** POST /api/konto/registrieren { name, anzeige, passwort, einladung?, zustimmung: { regeln, datenschutz } } */
export async function registrierenRoute({ req, res }) {
  nurMitKonten();
  const e = await readBody(req, KLEIN);
  const einladungGilt = e.einladung !== undefined && linkStand('registrieren', e.einladung).ok;
  if (!einladungGilt) adresseBremsen(req, 'registrieren');
  let konto;
  let fehler;
  const versuchen = async () => {
    try {
      konto = await registrieren({ name: alsText(e.name), anzeige: alsText(e.anzeige), passwort: e.passwort, einladung: e.einladung, zustimmung: e.zustimmung });
      return {};
    } catch (err) {
      fehler = err;
      return { raten: [403, 409].includes(err.status) }; // Einladungen raten, vergebene Namen durchprobieren
    }
  };
  if (!einladungGilt) await mitBremse(req, versuchen);
  else if ((await versuchen()).raten) await mitBremse(req, async () => ({ raten: true }));
  if (fehler) throw fehler;
  void vorgang('konto-neu', { wen: konto.id, text: konto.wartet ? 'wartet auf Freigabe' : 'mit Einladung' });
  protokoll(`Konto registriert: ${konto.name}${konto.wartet ? ' (wartet auf Freigabe)' : ''}`);
  if (konto.wartet) return send(res, 202, { wartet: true });
  kontoCookieAusstellen(req, res, konto);
  return send(res, 201, await zugangStand({ rolle: 'konto', konto }));
}

/** POST /api/konto/zuruecksetzen { schluessel, passwort } */
export async function zuruecksetzenRoute({ req, res }) {
  nurMitKonten();
  const e = await readBody(req, KLEIN);
  if (!linkStand('zuruecksetzen', e.schluessel).ok) await mitBremse(req, async () => ({ raten: true }));
  const konto = await passwortZuruecksetzen(e.schluessel, e.passwort);
  void vorgang('passwort-zurueckgesetzt', { wen: konto.id });
  protokoll(`Passwort zurückgesetzt: ${konto.name}`);
  await verbindungenPruefen();
  if (konto.gesperrt || konto.wartet) return send(res, 200, { ok: true, gesperrt: true });
  kontoCookieAusstellen(req, res, konto);
  return send(res, 200, await zugangStand({ rolle: 'konto', konto }));
}

// ---------- Konten einschalten ----------

/** POST /api/konto/einrichten { alt, name, anzeige, passwort } – nur bisherige Spielleitung, die das Passwort noch einmal nennt */
export async function einrichtenRoute({ req, res }) {
  if (kontenAktiv()) throw new HttpError(409, 'Benutzerkonten sind schon eingeschaltet.');
  const e = await readBody(req, KLEIN);
  if (schutzAktiv()) {
    const r = await mitBremse(req, async () => ({ raten: !(await passwortPruefen(e.alt)) }), { ziel: 'dm', geraet: sitzungsZaehler(req) });
    if (r.raten) throw new HttpError(403, 'Das bisherige Passwort stimmt nicht.');
  }
  if (typeof e.passwort !== 'string') throw new HttpError(400, 'Das neue Passwort fehlt.');
  const { konto, welten, sicherung } = await umstellen({ name: alsText(e.name), anzeige: alsText(e.anzeige), passwort: e.passwort });
  void vorgang('konten-an', { wer: konto.id });
  await verbindungenPruefen(); // alte Anmeldungen der Spielleitung gelten nicht mehr, Spieler bleiben verbunden
  kontoCookieAusstellen(req, res, konto);
  return send(res, 201, { ...(await zugangStand({ rolle: 'konto', konto })), welten, sicherung: path.basename(sicherung) });
}

// ---------- eigenes Konto ----------

export async function kontoLesen({ res, wer }) {
  const { id, name, anzeige, admin, erstellt } = wer.konto;
  return send(res, 200, {
    id,
    name,
    anzeige,
    admin: !!admin,
    erstellt,
    min: KONTO_PASSWORT_MIN,
    eigene: await eigeneWelten(id),
    verbrauch: await kontoVerbrauch(id),
    grenzen: grenzenVon(wer.konto),
    geloeschte: await geloeschteWelten(id),
    frist: ZURUECKHOLEN_TAGE,
    aufbewahrung: await aufbewahrung(),
    zustimmung: wer.konto.zustimmung ?? null,
    zustimmen: await zustimmungOffen(wer.konto),
  });
}

/** POST /api/konto/welten { aktion: zurueckholen | endgueltig, id } – eigene gelöschte Welten (P27) */
export async function korbRoute({ req, res, wer }) {
  const { aktion, id } = await readBody(req, KLEIN);
  const ergebnis = await korbAktion(wer.konto, { aktion, id });
  void vorgang(aktion === 'endgueltig' ? 'welt-endgueltig' : 'welt-zurueck', { wer: wer.konto.id, welt: ergebnis.id });
  return send(res, 200, ergebnis);
}

/** GET und POST /api/welten/:welt/sperre – Grund und Stellungnahme, nur Besitzer (P29) */
export async function sperreRoute({ req, res, welt, wer }) {
  if (req.method === 'GET') return send(res, 200, await sperreFuerBesitzer(welt));
  const stand = await stellungNehmen(welt, (await readBody(req, 32 * 1024)).text);
  void vorgang('stellungnahme', { wer: wer.konto?.id, welt });
  return send(res, 200, stand);
}

/** POST /api/konto { aktion: anzeige | passwort | alleAbmelden | zustimmen | loeschen } */
export async function kontoAktion({ req, res, wer }) {
  const e = await readBody(req, 64 * 1024);
  const { id } = wer.konto;
  switch (e.aktion) {
    case 'anzeige':
      return send(res, 200, { anzeige: (await anzeigeAendern(id, e.anzeige)).anzeige });
    case 'passwort': {
      await bestaetigen(req, wer.konto, e.alt);
      kontoCookieAusstellen(req, res, await passwortAendern(id, e.passwort)); // dieser Tab bleibt angemeldet
      await verbindungenPruefen();
      return send(res, 200, { ok: true });
    }
    case 'zustimmen':
      await zustimmen(id, e);
      return send(res, 200, { ok: true });
    case 'alleAbmelden':
      kontoCookieAusstellen(req, res, await geraeteAbmelden(id));
      await verbindungenPruefen();
      return send(res, 200, { ok: true });
    case 'loeschen': {
      await bestaetigen(req, wer.konto, e.passwort);
      const ergebnis = await kontoLoeschen(id, e.welten);
      await verbindungenPruefen();
      await meldungenOhneKonto(id);
      void vorgang('konto-geloescht', { wer: id, wen: id });
      protokoll(`Konto gelöscht: ${wer.konto.name} (${ergebnis.geloescht} Welt(en) gelöscht, ${ergebnis.uebergeben} übergeben)`);
      cookieLoeschen(req, res);
      return send(res, 200, { ok: true, ...ergebnis });
    }
    default:
      throw new HttpError(400, 'Unbekannte Aktion');
  }
}

/** Dateien einer Welt für den Download, ohne die Angaben zum Besitz (Konto-IDs anderer) */
export async function* weltDateien(id) {
  for await (const d of dateienUnter(worldDir(id), `welten/${id}`)) if (!d.name.endsWith('/.welt.json')) yield d;
}

/** GET /api/konto/daten – eigene Daten als ZIP: Kontoangaben und alle eigenen Welten mit Bildern, Ton und Versionen */
export async function datenRoute({ res, wer }) {
  const { id, name, anzeige, admin, erstellt, zustimmung } = wer.konto;
  const eigene = await eigeneWelten(id);
  const geteilt = (await weltenFuer(wer)).filter((w) => w.recht === 'mitleitung');
  async function* eintraege() {
    const konto = {
      konto: { name, anzeige, admin: !!admin, erstellt: new Date(erstellt).toISOString(), ...(zustimmung ? { zustimmung: { nutzungsregeln: `Fassung ${zustimmung.regeln}`, datenschutzhinweise: `Fassung ${zustimmung.datenschutz}`, am: new Date(zustimmung.am).toISOString() } } : {}) },
      eigeneWelten: eigene.map((w) => ({ ordner: w.id, name: w.name, mitspielleitung: w.mitleitung.map((m) => m.anzeige) })),
      mitspielleitungIn: geteilt.map((w) => w.name),
    };
    yield { name: 'konto.json', text: JSON.stringify(konto, null, 2) + '\n' };
    yield {
      name: 'LIESMICH.txt',
      text: 'Deine Daten aus Yggdrasil: konto.json mit den Angaben zum Konto, darunter welten/<Welt>/ mit allen Karten (Markdown),\nWerkzeug-Dokumenten (.wb.json), Bildern (.bilder), Ton (.audio), Versionen und Papierkorb.\nDie Datei .spieler.json enthält die Einladungslinks deiner Spieler. Nicht weitergeben.\n',
    };
    for (const w of eigene) yield* weltDateien(w.id);
  }
  return zipAntwort(res, `yggdrasil-${name}-${new Date().toISOString().slice(0, 10)}.zip`, eintraege());
}

/** POST /api/konto/mitleitung { welt, schluessel, annehmen } – Einladung zur Mitspielleitung ansehen oder annehmen */
export async function mitleitungRoute({ req, res, wer }) {
  const e = await readBody(req, KLEIN);
  let fehler;
  let antwort;
  await mitBremse(req, async () => {
    try {
      antwort = await mitleitungAnnehmen(wer.konto, e.welt, e.schluessel, e.annehmen === true);
      return {};
    } catch (err) {
      fehler = err;
      return { raten: err.status === 404 };
    }
  }, { geraet: sitzungsZaehler(req, wer.konto) });
  if (fehler) throw fehler;
  return send(res, 200, antwort);
}

// ---------- Verwaltung ----------

async function verwaltungStand() {
  const fehlt = await registrierungFehlt();
  const heute = await fassungen();
  const geblieben = new Set();
  for (const k of alleKonten()) if (await kontoGeloescht(k.id)) geblieben.add(k.id);
  const [welten, verbrauch, platte] = [await weltenVerwaltung(), await alleVerbraeuche(), await platteStand()];
  return {
    standard: standardGrenzen(),
    reserve: reserveBytes(),
    protokollTage: protokollTage(),
    platte: Number.isFinite(platte.frei) ? platte : null,
    registrierung: registrierungArt(),
    registrierungGilt: await registrierungGilt(),
    fehlt,
    offeneMeldungen: await offeneMeldungen(),
    konten: alleKonten().map((k) => {
      const v = verbrauch.get(k.id) ?? { belegt: 0, welten: 0, korb: 0 };
      return {
        id: k.id,
        name: k.name,
        anzeige: k.anzeige,
        admin: !!k.admin,
        gesperrt: !!k.gesperrt,
        wartet: !!k.wartet,
        ohnePasswort: !k.passwort,
        erstellt: k.erstellt,
        zuletzt: k.zuletzt ?? null,
        welten: v.welten,
        geloeschte: v.korb,
        groesse: v.belegt,
        grenzen: grenzenVon(k),
        ausnahmen: k.grenzen ?? {},
        zustimmung: k.zustimmung ? { ...k.zustimmung, aktuell: heute.regeln !== null && k.zustimmung.regeln === heute.regeln } : null,
        ...(geblieben.has(k.id) ? { eigentlichGeloescht: true } : {}),
      };
    }),
    einladungen: alleEinladungen().map(({ id, bis, erstellt, notiz }) => ({ id, bis, erstellt, notiz })),
    welten,
  };
}

export const verwaltungLesen = async ({ res }) => send(res, 200, await verwaltungStand());

/** GET /api/verwaltung/protokoll?vor=<Zeit>&bereich=sicherheit – Vorgänge, neueste zuerst; Namen löst die Oberfläche auf (P27) */
export async function protokollRoute({ res, url }) {
  const vor = Number(url.searchParams.get('vor')) || undefined;
  return send(res, 200, await vorgaengeLesen({ vor, nurSicherheit: url.searchParams.get('bereich') === 'sicherheit' }));
}

/** GET /api/verwaltung/rechtliches – Texte, Entwürfe, was fehlt und die Datenliste (P29) */
const rechtlichesStand = async () => ({ ...(await seitenVerwaltung()), daten: datenliste(await aufbewahrung()) });
export async function rechtlichesLesen({ res }) {
  nurMitKonten();
  return send(res, 200, await rechtlichesStand());
}
/** POST /api/verwaltung/rechtliches { seite, text, veroeffentlichen } */
export async function rechtlichesSpeichern({ req, res, wer }) {
  nurMitKonten();
  const e = await readBody(req, TEXT_MAX * 6);
  const fassung = await seiteSpeichern(e.seite, e.text, e.veroeffentlichen === true);
  if (fassung !== null) {
    protokoll(`Verwaltung durch ${wer.konto.name}: ${e.seite} veröffentlicht, Fassung ${fassung}`);
    void vorgang('rechtstext', { wer: wer.konto.id, text: `${SEITEN.find((s) => s === e.seite)} ${fassung}` });
  }
  return send(res, 200, await rechtlichesStand());
}

/** POST /api/verwaltung { aktion, … } → { stand, … } */
export async function verwaltungAktion({ req, res, wer }) {
  const e = await readBody(req, KLEIN);
  const wen = () => {
    const k = kontoMitId(e.id);
    if (!k) throw new HttpError(404, 'Konto nicht gefunden');
    return k.name;
  };
  const notieren = (text, art, mehr = { wen: e.id }) => {
    protokoll(`Verwaltung durch ${wer.konto.name}: ${text}`);
    void vorgang(art, { wer: wer.konto.id, ...mehr });
  };
  let mehr = {};
  switch (e.aktion) {
    case 'registrierung':
      await registrierungSetzen(e.art);
      notieren(`Registrierung „${e.art}“`, 'registrierung', { text: e.art });
      break;
    case 'einladen':
      mehr = { einladung: await einladungNeu({ tage: e.tage, notiz: e.notiz }) };
      notieren('Einladung zur Registrierung erstellt', 'einladung-neu', {});
      break;
    case 'widerrufen':
      await einladungWiderrufen(e.id);
      notieren('Einladung zur Registrierung widerrufen', 'einladung-weg', {});
      break;
    case 'sperren':
      wen();
      if (e.id === wer.konto.id) throw new HttpError(409, 'Dich selbst kannst du nicht sperren.');
      if (e.welten === true && textMehrzeilig(e.grund, SPERRGRUND_MAX).length < 5) throw new HttpError(400, 'Bitte einen Grund für die Welten angeben. Der Besitzer bekommt ihn zu sehen.');
      await kontoSperren(e.id, true);
      notieren(`Konto ${wen()} gesperrt`, 'konto-gesperrt');
      if (e.welten === true) {
        const n = await kontoWeltenSperren(e.id, e.grund);
        if (n) notieren(`${n} Welt(en) von ${wen()} mitgesperrt`, 'welten-gesperrt', { wen: e.id, text: String(n) });
      }
      break;
    case 'entsperren':
      await kontoSperren(e.id, false);
      notieren(`Konto ${wen()} entsperrt`, 'konto-entsperrt');
      {
        const n = await kontoWeltenEntsperren(e.id); // nur, was mit dem Konto gesperrt wurde
        if (n) notieren(`${n} Welt(en) von ${wen()} entsperrt`, 'welten-entsperrt', { wen: e.id, text: String(n) });
      }
      break;
    case 'weltSperren':
      await weltSperren(alsText(e.welt) ?? '', e.grund, { meldung: alsText(e.meldung)?.slice(0, 20) });
      notieren(`Welt ${e.welt} gesperrt`, 'welt-gesperrt', { welt: e.welt, text: alsText(e.meldung)?.slice(0, 20) });
      break;
    case 'weltEntsperren':
      await weltEntsperren(alsText(e.welt) ?? '');
      notieren(`Welt ${e.welt} entsperrt`, 'welt-entsperrt', { welt: e.welt });
      break;
    case 'freigeben':
      await kontoFreigeben(e.id);
      notieren(`Konto ${wen()} freigegeben`, 'konto-freigegeben');
      break;
    case 'admin':
      await adminSetzen(e.id, e.an === true);
      notieren(`Konto ${wen()} ${e.an === true ? 'ist jetzt Admin' : 'ist kein Admin mehr'}`, e.an === true ? 'admin-an' : 'admin-aus');
      break;
    case 'zuruecksetzen':
      mehr = { link: await ruecksetzLink(e.id) };
      notieren(`Link zum Zurücksetzen für ${mehr.link.name} erstellt`, 'ruecksetzlink');
      break;
    case 'loeschen': {
      const name = wen();
      if (e.id === wer.konto.id) throw new HttpError(409, 'Das eigene Konto löschst du auf der Kontoseite.');
      await kontoLoeschen(e.id, {}, { nurOhneWelten: true });
      await meldungenOhneKonto(e.id);
      notieren(`Konto ${name} gelöscht`, 'konto-geloescht');
      break;
    }
    case 'zuordnen':
      await weltZuordnen(e.welt, e.id);
      notieren(`Welt ${e.welt} an ${wen()} gegeben`, 'welt-zugeordnet', { wen: e.id, welt: e.welt });
      break;
    case 'grenzen': {
      const name = wen();
      await kontoGrenzenSetzen(e.id, e.grenzen);
      notieren(`Grenzen von ${name} geändert`, 'grenzen');
      break;
    }
    case 'vorgaben':
      await vorgabenSetzen(e);
      await vorgaengeKuerzen();
      notieren('Standardgrenzen geändert', 'vorgaben', {});
      break;
    default:
      throw new HttpError(400, 'Unbekannte Aktion');
  }
  await verbindungenPruefen();
  return send(res, 200, { stand: await verwaltungStand(), ...mehr });
}
