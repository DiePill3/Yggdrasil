// Merkliste (P29): Was auch nach dem Zurückholen einer alten Sicherung gelten muss. <Daten>/.merkliste.json, dazu eine Kopie an jedem
// Sicherungsziel (`loeschliste.json`, sicherung.mjs), denn der zurückgeholte Datenordner enthält nur den alten Stand der Liste.
//
//   konten       { [Konto-ID]: { zeit, uebergeben?: { [Welt]: Konto-ID } } }   gelöschte Konten und wer ihre Welten bekam
//   welten       { [Kennung]: { zeit, bis? } }                                 gelöschte Welten; `bis` = liegt noch im Papierkorb der Welten
//   kontosperren { [Konto-ID]: { zeit, an } }
//   sperren      { [Kennung]: { zeit, an, stamm, besitzer, name, grund, am, meldung?, mitKonto?, stellungnahmen } }   gesperrte Welten
//
// Je Eintrag gilt beim Zusammenführen der mit der jüngeren `zeit`; `weg: true` hebt einen Eintrag auf. Konten und Welten stehen
// nur mit ihrer zufälligen Kennung darin. Ohne Benutzerkonten bleibt die Liste leer.
import { jsonDatei } from './ablage.mjs';
import { jetzt } from './uhr.mjs';

const ARTEN = ['konten', 'welten', 'kontosperren', 'sperren'];
/** So lange bleiben erledigte Einträge: länger, als sich Sicherungen höchstens aufheben lassen (60 Monate) */
export const MERK_TAGE = 6 * 365;

const objekt = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
export const merklisteLeer = () => ({ version: 1, konten: {}, welten: {}, kontosperren: {}, sperren: {} });
export const merklisteGueltig = (j) => objekt(j) && ARTEN.every((a) => objekt(j[a]) && Object.values(j[a]).every((e) => objekt(e) && Number.isFinite(e.zeit)));

const ablage = jsonDatei('.merkliste.json', { leer: merklisteLeer, gueltig: merklisteGueltig });
export const merkliste = ablage.lesen;

let melden = () => {};
/** Ruft `fn` nach jeder Änderung auf (sicherung.mjs legt dann die Kopien ab) */
export const beiMerken = (fn) => void (melden = fn);

/** Führt zwei Listen zusammen → neue Liste */
export function zusammenfuehren(a, b) {
  const aus = merklisteLeer();
  for (const art of ARTEN)
    for (const l of [a, b])
      for (const [id, e] of Object.entries(l[art])) if (!Object.hasOwn(aus[art], id) || e.zeit > aus[art][id].zeit) aus[art][id] = e;
  return aus;
}

/**
 * Ändert die Liste; `fn(setzen, liste)`, wobei `setzen(art, id, eintrag)` den Eintrag ersetzt und `null` ihn aufhebt.
 */
export async function merken(fn) {
  const ergebnis = await ablage.aendern(async (j) => {
    const setzen = (art, id, e) => void (j[art][id] = { ...(e ?? { weg: true }), zeit: Math.max(jetzt(), (Object.hasOwn(j[art], id) ? j[art][id].zeit : 0) + 1) });
    const r = await fn(setzen, j);
    const ab = jetzt() - MERK_TAGE * 864e5;
    for (const art of ARTEN) for (const [id, e] of Object.entries(j[art])) if (e.zeit < ab && !e.an) delete j[art][id];
    return r;
  });
  if (ergebnis !== false) melden();
  return ergebnis;
}

/** Nimmt eine andere Fassung der Liste auf → hat sich etwas geändert? */
export const uebernehmen = async (andere) =>
  (await ablage.aendern((j) => {
    const neu = zusammenfuehren(j, andere);
    if (JSON.stringify(neu) === JSON.stringify(zusammenfuehren(j, merklisteLeer()))) return false;
    Object.assign(j, neu);
    return true;
  })) === true;

const gilt = (l, id) => (Object.hasOwn(l, id) && !l[id].weg ? l[id] : null);
/** Geltender Eintrag oder null */
export const gemerkt = async (art, id) => gilt((await merkliste())[art], id);

// ---------- gesperrte Welten ----------

/**
 * Alle Sperren, die für diese Welt gelten: ihre eigene und die einer Welt mit demselben Ursprung und Besitzer. So hilft weder eine
 * Kopie aus einer Sicherung noch das Zurückholen aus dem Papierkorb unter einer neuen Kennung.
 */
export async function sperrenFuer({ id, stamm = id, besitzer }) {
  const { sperren } = await merkliste();
  return Object.entries(sperren)
    .filter(([k, s]) => s.an && !s.weg && (k === id || (besitzer && s.stamm === stamm && s.besitzer === besitzer)))
    .map(([k, s]) => ({ ...s, id: k }))
    .sort((a, b) => a.am - b.am);
}
export const sperreFuer = async (w) => (await sperrenFuer(w))[0] ?? null;
