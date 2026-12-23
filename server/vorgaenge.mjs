// Protokoll der Verwaltungs- und Sicherheitsvorgänge für Admins (P27), nur mit Benutzerkonten: <Daten>/.protokoll.jsonl,
// eine Zeile je Vorgang. Darin stehen Kennungen statt Namen (ein gelöschtes Konto verschwindet damit auch hier), Adressen nur
// gekürzt, nie Passwörter, Schlüssel oder Inhalte. Ältere Einträge als die eingestellte Zahl Tage werden entfernt.
import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR } from './basis.mjs';
import { schreibeDatei } from './dateien.mjs';
import { kontenAktiv, protokollTage } from './konten.mjs';
import { protokollFehler, schwaerzen } from './protokoll.mjs';
import { jetzt } from './uhr.mjs';

const DATEI = path.join(DATA_DIR, '.protokoll.jsonl');
/** Mehr Einträge gibt es nie, egal wie lange aufbewahrt wird */
const MAX = 5000;
const TAG = 864e5;

/** Vorgänge, die mit Angriffen oder dem Zugang zu tun haben (Filter in der Verwaltung) */
const SICHERHEIT = new Set(['raten-adresse', 'raten-viele', 'raten-konto', 'konto-neu', 'konto-gesperrt', 'konto-entsperrt', 'admin-an', 'admin-aus', 'ruecksetzlink', 'passwort-zurueckgesetzt', 'registrierung', 'konten-an', 'welt-gesperrt', 'welt-entsperrt', 'welten-gesperrt', 'welten-entsperrt', 'loeschliste', 'loeschliste-admin', 'meldung-eingesehen']);

let liste = null;
let kette = Promise.resolve();
const nacheinander = (fn) => (kette = kette.then(fn, fn).catch((err) => protokollFehler('Protokoll nicht gespeichert', err)));

async function laden() {
  if (liste) return;
  const roh = await fs.readFile(DATEI, 'utf8').catch((err) => {
    if (err.code !== 'ENOENT') throw err;
    return '';
  });
  liste = roh.split('\n').flatMap((z) => {
    try {
      const e = JSON.parse(z);
      return Number.isFinite(e?.zeit) && typeof e.art === 'string' ? [e] : [];
    } catch {
      return []; // halbe Zeile nach einem Abbruch
    }
  });
}

const zeilen = (l) => l.map((e) => JSON.stringify(e) + '\n').join('');

/** Entfernt Abgelaufenes; `sofort` auch dann, wenn nur wenige Einträge zu alt sind */
async function kuerzen(sofort) {
  const ab = jetzt() - protokollTage() * TAG;
  const bleibt = liste.filter((e) => e.zeit >= ab).slice(-MAX);
  if (bleibt.length === liste.length || (!sofort && liste.length < MAX + 500)) return;
  await schreibeDatei(DATEI, zeilen(bleibt), { modus: 0o600 });
  liste = bleibt;
}
export const vorgaengeKuerzen = () => (kontenAktiv() ? nacheinander(async () => (await laden(), await kuerzen(true))) : undefined);

/** Hält einen Vorgang fest: `wer`/`wen` = Konto-IDs, `welt` = Kennung, `text` = kurze Einzelheit ohne Personenbezug. */
export function vorgang(art, { wer, wen, welt, text } = {}) {
  if (!kontenAktiv()) return;
  const e = { zeit: jetzt(), art, ...(wer ? { wer } : {}), ...(wen ? { wen } : {}), ...(welt ? { welt } : {}), ...(text ? { text: schwaerzen(text).slice(0, 200) } : {}) };
  return nacheinander(async () => {
    await laden();
    liste.push(e);
    await fs.appendFile(DATEI, zeilen([e]), { mode: 0o600 });
    await kuerzen(false);
  });
}

/** Neueste zuerst: { eintraege, mehr }; `vor` = Zeit des ältesten schon gezeigten Eintrags */
export async function vorgaengeLesen({ vor = Infinity, nurSicherheit = false, anzahl = 100 } = {}) {
  await nacheinander(laden);
  const ab = jetzt() - protokollTage() * TAG;
  const passend = (liste ?? []).filter((e) => e.zeit < vor && e.zeit >= ab && (!nurSicherheit || SICHERHEIT.has(e.art)));
  return { eintraege: passend.slice(-anzahl).reverse(), mehr: passend.length > anzahl };
}
