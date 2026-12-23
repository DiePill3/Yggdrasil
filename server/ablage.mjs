// Eine JSON-Datei im Datenordner, die Server und Befehle gemeinsam benutzen (P29): Merkliste, Rechtstexte, Meldungen.
// Gelesen wird nur nach einer Änderung, geschrieben nacheinander über eine Zwischendatei. Ist die Datei kaputt, gilt der letzte
// gute Stand; ohne einen solchen wirft `lesen`. Es wird nie stillschweigend mit leerem Inhalt weitergemacht.
import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR } from './basis.mjs';
import { schreibeDatei } from './dateien.mjs';
import { protokollFehler } from './protokoll.mjs';

/** `leer()` = Inhalt ohne Datei, `gueltig(j)` = lässt sich der gelesene Inhalt benutzen? */
export function jsonDatei(name, { leer, gueltig }) {
  const datei = path.join(DATA_DIR, name);
  let wert = null;
  let merkmal = null;
  let kette = Promise.resolve();

  const merkmalLesen = () =>
    fs.stat(datei).then(
      (st) => `${st.mtimeMs}/${st.size}/${st.ino}`,
      (err) => (err.code === 'ENOENT' ? '' : Promise.reject(err)),
    );

  /** Aktueller Inhalt; nicht verändern, dafür gibt es `aendern` */
  async function lesen() {
    try {
      const m = await merkmalLesen();
      if (wert && m === merkmal) return wert;
      const j = m ? JSON.parse(await fs.readFile(datei, 'utf8')) : leer();
      if (!gueltig(j)) throw new Error('unbekannter Aufbau');
      [wert, merkmal] = [j, m];
    } catch (err) {
      const grund = err instanceof SyntaxError ? 'kein gültiges JSON' : err.message; // JSON.parse zitiert sonst den Inhalt
      if (!wert) throw new Error(`${datei} lässt sich nicht lesen: ${grund}. Eine Sicherung der Datei zurücklegen.`);
      if (merkmal !== 'fehler') protokollFehler(`${datei} nicht lesbar (${grund}); der letzte gute Stand gilt weiter`);
      merkmal = 'fehler';
    }
    return wert;
  }

  /** Ändert den Inhalt; `fn` bekommt eine Kopie, erst nach dem Schreiben gilt sie. Gibt `fn` false zurück, wird nicht geschrieben. */
  function aendern(fn) {
    const lauf = kette.then(async () => {
      const neu = structuredClone(await lesen());
      const ergebnis = await fn(neu);
      if (ergebnis === false) return ergebnis;
      await schreibeDatei(datei, JSON.stringify(neu, null, 2) + '\n', { modus: 0o600 });
      wert = neu;
      merkmal = await merkmalLesen();
      return ergebnis;
    });
    kette = lauf.catch(() => {});
    return lauf;
  }
  return { datei, lesen, aendern };
}
