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
  kontenAktiv,
  kontoFreigeben,
  kontoMitId,
  kontoPasswortStimmt,
  kontoSperren,
  linkStand,
  passwortAendern,
  passwortZuruecksetzen,
  registrieren,
  registrierungArt,
  registrierungSetzen,
  ruecksetzLink,
} from './konten.mjs';
import { KONTO_PASSWORT_MIN } from './passwort.mjs';
import { eigeneWelten, kontoLoeschen, mitleitungAnnehmen, umstellen, weltZuordnen, weltenFuer, weltenVerwaltung } from './besitz.mjs';
import { cookieLoeschen, kontoCookieAusstellen, mitBremse, passwortPruefen, schutzAktiv, zugangStand } from './zugang.mjs';
import { verbindungenPruefen } from './ereignisse.mjs';
import { send, readBody } from './antworten.mjs';
import { dateienUnter, zipAntwort } from './zip.mjs';

const KLEIN = 16 * 1024;
const alsText = (v) => (typeof v === 'string' ? v : undefined);

/** Eigenes Passwort bestätigen (mit Bremse gegen Raten in einer fremden, offenen Sitzung) */
async function bestaetigen(req, konto, passwort) {
  const r = await mitBremse(req, async () => ((await kontoPasswortStimmt(konto.id, passwort)) ? {} : { raten: true }));
  if (r.raten) throw new HttpError(403, 'Das Passwort stimmt nicht.');
}

// ---------- ohne Anmeldung ----------

const nurMitKonten = () => {
  if (!kontenAktiv()) throw new HttpError(404, 'Unbekannter Pfad');
};

/** POST /api/konto/link { art, schluessel } – gilt der Link noch? */
export async function linkRoute({ req, res }) {
  nurMitKonten();
  const e = await readBody(req, KLEIN);
  const r = await mitBremse(req, async () => {
    const s = linkStand(e.art, e.schluessel);
    return s.ok ? s : { ...s, raten: true };
  });
  return send(res, 200, { ok: r.ok, ...(r.name ? { name: r.name } : {}), min: KONTO_PASSWORT_MIN });
}

/** POST /api/konto/registrieren { name, anzeige, passwort, einladung? } */
export async function registrierenRoute({ req, res }) {
  nurMitKonten();
  const e = await readBody(req, KLEIN);
  let konto;
  let fehler;
  await mitBremse(req, async () => {
    try {
      konto = await registrieren({ name: alsText(e.name), anzeige: alsText(e.anzeige), passwort: e.passwort, einladung: e.einladung });
      return {};
    } catch (err) {
      fehler = err;
      return { raten: [403, 409].includes(err.status) }; // Einladungen raten, vergebene Namen durchprobieren
    }
  });
  if (fehler) throw fehler;
  protokoll(`Konto registriert: ${konto.name}${konto.wartet ? ' (wartet auf Freigabe)' : ''}`);
  if (konto.wartet) return send(res, 202, { wartet: true });
  kontoCookieAusstellen(req, res, konto);
  return send(res, 201, zugangStand({ rolle: 'konto', konto }));
}

/** POST /api/konto/zuruecksetzen { schluessel, passwort } */
export async function zuruecksetzenRoute({ req, res }) {
  nurMitKonten();
  const e = await readBody(req, KLEIN);
  let fehler;
  let konto;
  await mitBremse(req, async () => {
    try {
      konto = await passwortZuruecksetzen(e.schluessel, e.passwort);
      return {};
    } catch (err) {
      fehler = err;
      return { raten: err.status === 403 };
    }
  });
  if (fehler) throw fehler;
  protokoll(`Passwort zurückgesetzt: ${konto.name}`);
  await verbindungenPruefen();
  if (konto.gesperrt || konto.wartet) return send(res, 200, { ok: true, gesperrt: true });
  kontoCookieAusstellen(req, res, konto);
  return send(res, 200, zugangStand({ rolle: 'konto', konto }));
}

// ---------- Konten einschalten ----------

/** POST /api/konto/einrichten { alt, name, anzeige, passwort } – nur bisherige Spielleitung, die das Passwort noch einmal nennt */
export async function einrichtenRoute({ req, res }) {
  if (kontenAktiv()) throw new HttpError(409, 'Benutzerkonten sind schon eingeschaltet.');
  const e = await readBody(req, KLEIN);
  if (schutzAktiv()) {
    const r = await mitBremse(req, async () => ({ raten: !passwortPruefen(e.alt) }));
    if (r.raten) throw new HttpError(403, 'Das bisherige Passwort stimmt nicht.');
  }
  if (typeof e.passwort !== 'string') throw new HttpError(400, 'Das neue Passwort fehlt.');
  const { konto, welten, sicherung } = await umstellen({ name: alsText(e.name), anzeige: alsText(e.anzeige), passwort: e.passwort });
  await verbindungenPruefen(); // alte Anmeldungen der Spielleitung gelten nicht mehr, Spieler bleiben verbunden
  kontoCookieAusstellen(req, res, konto);
  return send(res, 201, { ...zugangStand({ rolle: 'konto', konto }), welten, sicherung: path.basename(sicherung) });
}

// ---------- eigenes Konto ----------

export async function kontoLesen({ res, wer }) {
  const { id, name, anzeige, admin, erstellt } = wer.konto;
  return send(res, 200, { id, name, anzeige, admin: !!admin, erstellt, min: KONTO_PASSWORT_MIN, eigene: await eigeneWelten(id) });
}

/** POST /api/konto { aktion: anzeige | passwort | alleAbmelden | loeschen } */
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
    case 'alleAbmelden':
      kontoCookieAusstellen(req, res, await geraeteAbmelden(id));
      await verbindungenPruefen();
      return send(res, 200, { ok: true });
    case 'loeschen': {
      await bestaetigen(req, wer.konto, e.passwort);
      const ergebnis = await kontoLoeschen(id, e.welten);
      await verbindungenPruefen();
      protokoll(`Konto gelöscht: ${wer.konto.name} (${ergebnis.geloescht} Welt(en) gelöscht, ${ergebnis.uebergeben} übergeben)`);
      cookieLoeschen(req, res);
      return send(res, 200, { ok: true, ...ergebnis });
    }
    default:
      throw new HttpError(400, 'Unbekannte Aktion');
  }
}

/** GET /api/konto/daten – eigene Daten als ZIP: Kontoangaben und alle eigenen Welten mit Bildern, Ton und Versionen */
export async function datenRoute({ res, wer }) {
  const { id, name, anzeige, admin, erstellt } = wer.konto;
  const eigene = await eigeneWelten(id);
  const geteilt = (await weltenFuer(wer)).filter((w) => w.recht === 'mitleitung');
  async function* eintraege() {
    const konto = {
      konto: { name, anzeige, admin: !!admin, erstellt: new Date(erstellt).toISOString() },
      eigeneWelten: eigene.map((w) => ({ ordner: w.id, name: w.name, mitspielleitung: w.mitleitung.map((m) => m.anzeige) })),
      mitspielleitungIn: geteilt.map((w) => w.name),
    };
    yield { name: 'konto.json', text: JSON.stringify(konto, null, 2) + '\n' };
    yield {
      name: 'LIESMICH.txt',
      text: 'Deine Daten aus Yggdrasil: konto.json mit den Angaben zum Konto, darunter welten/<Welt>/ mit allen Karten (Markdown),\nWerkzeug-Dokumenten (.wb.json), Bildern (.bilder), Ton (.audio), Versionen und Papierkorb.\nDie Datei .spieler.json enthält die Einladungslinks deiner Spieler. Nicht weitergeben.\n',
    };
    for (const w of eigene)
      for await (const d of dateienUnter(worldDir(w.id), `welten/${w.id}`)) if (!d.name.endsWith('/.welt.json')) yield d; // Konto-IDs anderer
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
  });
  if (fehler) throw fehler;
  return send(res, 200, antwort);
}

// ---------- Verwaltung ----------

async function verwaltungStand() {
  const welten = await weltenVerwaltung();
  return {
    registrierung: registrierungArt(),
    konten: alleKonten().map((k) => {
      const eigene = welten.filter((w) => w.besitzer === k.id);
      return {
        id: k.id,
        name: k.name,
        anzeige: k.anzeige,
        admin: !!k.admin,
        gesperrt: !!k.gesperrt,
        wartet: !!k.wartet,
        ohnePasswort: !k.passwort,
        erstellt: k.erstellt,
        welten: eigene.length,
        groesse: eigene.reduce((s, w) => s + w.groesse, 0),
      };
    }),
    einladungen: alleEinladungen().map(({ id, bis, erstellt, notiz }) => ({ id, bis, erstellt, notiz })),
    welten,
  };
}

export const verwaltungLesen = async ({ res }) => send(res, 200, await verwaltungStand());

/** POST /api/verwaltung { aktion, … } → { stand, … } */
export async function verwaltungAktion({ req, res, wer }) {
  const e = await readBody(req, KLEIN);
  const wen = () => {
    const k = kontoMitId(e.id);
    if (!k) throw new HttpError(404, 'Konto nicht gefunden');
    return k.name;
  };
  const notieren = (text) => protokoll(`Verwaltung durch ${wer.konto.name}: ${text}`);
  let mehr = {};
  switch (e.aktion) {
    case 'registrierung':
      await registrierungSetzen(e.art);
      notieren(`Registrierung „${e.art}“`);
      break;
    case 'einladen':
      mehr = { einladung: await einladungNeu({ tage: e.tage, notiz: e.notiz }) };
      break;
    case 'widerrufen':
      await einladungWiderrufen(e.id);
      break;
    case 'sperren':
      wen();
      if (e.id === wer.konto.id) throw new HttpError(409, 'Dich selbst kannst du nicht sperren.');
      await kontoSperren(e.id, true);
      notieren(`Konto ${wen()} gesperrt`);
      break;
    case 'entsperren':
      await kontoSperren(e.id, false);
      notieren(`Konto ${wen()} entsperrt`);
      break;
    case 'freigeben':
      await kontoFreigeben(e.id);
      notieren(`Konto ${wen()} freigegeben`);
      break;
    case 'admin':
      await adminSetzen(e.id, e.an === true);
      notieren(`Konto ${wen()} ${e.an === true ? 'ist jetzt Admin' : 'ist kein Admin mehr'}`);
      break;
    case 'zuruecksetzen':
      mehr = { link: await ruecksetzLink(e.id) };
      notieren(`Link zum Zurücksetzen für ${mehr.link.name} erstellt`);
      break;
    case 'loeschen': {
      const name = wen();
      if (e.id === wer.konto.id) throw new HttpError(409, 'Das eigene Konto löschst du auf der Kontoseite.');
      await kontoLoeschen(e.id, {}, { nurOhneWelten: true });
      notieren(`Konto ${name} gelöscht`);
      break;
    }
    case 'zuordnen':
      await weltZuordnen(e.welt, e.id);
      notieren(`Welt ${e.welt} an ${wen()} gegeben`);
      break;
    default:
      throw new HttpError(400, 'Unbekannte Aktion');
  }
  await verbindungenPruefen();
  return send(res, 200, { stand: await verwaltungStand(), ...mehr });
}
