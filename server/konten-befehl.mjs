// Befehl `npm run konten -- …` (P23), im Container: docker compose exec yggdrasil node server/konten-befehl.mjs …
// Wer ihn ausführen kann, sitzt am Rechner oder hat Zugriff auf den Datenordner. Der Server darf dabei laufen.
import { DATA_DIR } from './store.mjs';
import { alleKonten, kontenAktiv, kontenLaden, nameNormal, ruecksetzLink } from './konten.mjs';
import { umstellen, weltenVerwaltung } from './besitz.mjs';

const [befehl, name] = process.argv.slice(2);
const HILFE = `Aufruf:
  npm run konten -- einrichten <Anmeldename>   Benutzerkonten einschalten: erstes Admin-Konto, übernimmt alle vorhandenen Welten
  npm run konten -- passwort <Anmeldename>     Link erzeugen, mit dem sich das Passwort einmal neu setzen lässt
  npm run konten -- liste                      Konten und Welten anzeigen
Datenordner: ${DATA_DIR}`;

const linkZeigen = (link) =>
  console.log(`Passwort setzen: Yggdrasil im Browser öffnen und an die Adresse anhängen:\n\n  /#/zuruecksetzen?r=${link.schluessel}\n\nGilt einmal, bis ${new Date(link.bis).toLocaleString('de-DE')}. Nicht weitergeben.`);

try {
  await kontenLaden();
  if (befehl === 'einrichten' && name) {
    const { konto, welten, sicherung } = await umstellen({ name });
    console.log(`Benutzerkonten sind eingeschaltet. Admin: ${konto.name}, ${welten} Welt(en) übernommen.\nKopie der bisherigen Verwaltungsdateien: ${sicherung}\n`);
    linkZeigen(await ruecksetzLink(konto.id));
    console.log('\nDas bisherige gemeinsame Passwort gilt nicht mehr (YGGDRASIL_PASSWORT kann entfallen). Spieler bleiben angemeldet.');
  } else if (befehl === 'passwort' && name) {
    if (!kontenAktiv()) throw new Error('Benutzerkonten sind nicht eingeschaltet. Gemeinsames Passwort setzen: npm run passwort -- <Passwort>');
    const k = alleKonten().find((x) => x.name === nameNormal(name));
    if (!k) throw new Error(`Ein Konto „${name}“ gibt es nicht. Vorhandene: npm run konten -- liste`);
    linkZeigen(await ruecksetzLink(k.id));
  } else if (befehl === 'liste') {
    if (!kontenAktiv()) throw new Error('Benutzerkonten sind nicht eingeschaltet.');
    const welten = await weltenVerwaltung();
    for (const k of alleKonten()) {
      console.log(`${k.name}  (${k.anzeige})${k.admin ? '  Admin' : ''}${k.gesperrt ? '  gesperrt' : ''}${k.wartet ? '  wartet auf Freigabe' : ''}`);
      for (const w of welten.filter((x) => x.besitzer === k.id)) console.log(`    ${w.name}  [${w.id}]`);
    }
    const ohne = welten.filter((w) => !w.besitzer);
    if (ohne.length) console.log(`Ohne Besitzer (in der Verwaltung zuordnen): ${ohne.map((w) => w.id).join(', ')}`);
  } else {
    console.error(HILFE);
    process.exitCode = 1;
  }
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
}
