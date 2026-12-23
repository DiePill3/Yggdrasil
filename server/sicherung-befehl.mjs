// Befehl `npm run sicherung -- …` (P26), im Container: docker compose exec yggdrasil node server/sicherung-befehl.mjs …
// Der Server darf dabei laufen; an einem Ziel arbeitet immer nur einer (Sperre). Ausnahme ist `alles` in den Datenordner selbst.
import fs from 'node:fs/promises';
import path from 'node:path';
import { kontenAktiv, kontenLaden } from './konten.mjs';
import { auslesen, schaeden } from './sicherungslauf.mjs';
import { merklisteGueltig, merklisteLeer, zusammenfuehren } from './merkliste.mjs';
import { schreibeDatei } from './dateien.mjs';
import { Speicher, SicherungsFehler, grundVon } from './sicherungsspeicher.mjs';
import { auftragAbwarten, kontoMitNamen, sichern, sicherungBeenden, sicherungLaden, weltZurueckholen, zielFreigeben, zielListe, zielPruefen } from './sicherung.mjs';
import { DATA_DIR } from './store.mjs';

const HILFE = `Aufruf:
  npm run sicherung -- liste                       Ziele und vorhandene Stände
  npm run sicherung -- jetzt                       jetzt sichern
  npm run sicherung -- pruefen                     alle Stände vollständig nachprüfen
  npm run sicherung -- einrichten <1|2>            leeres oder übernommenes Ziel bestätigen
  npm run sicherung -- welt <Stand> <Welt> [--konto=<Anmeldename>]
                                                   eine Welt als neue Welt daneben zurückholen (Kennung oder Name)
  npm run sicherung -- alles <Stand|letzte> [--nach=<Ordner>] [--trotzdem] [--mit-geloeschten]
                                                   den ganzen Datenordner in einen leeren Ordner zurückholen
                                                   (ohne --nach: in den Datenordner, wenn er leer ist);
                                                   seither gelöschte Konten und Welten bleiben gelöscht,
                                                   außer mit --mit-geloeschten
Mit --ziel=<Ordner> nimmt „liste“ und „alles“ ein anderes Sicherungsziel, z. B. eine angesteckte Platte.
Datenordner: ${DATA_DIR}`;

const argumente = process.argv.slice(2);
const wahl = (n) => argumente.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const [befehl, ...rest] = argumente.filter((a) => !a.startsWith('--'));
const zeit = (ms) => new Date(ms).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
const mb = (n) => `${(n / 1024 / 1024).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB`;
const abbruch = new AbortController();
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => (abbruch.abort(), void sicherungBeenden()));

let zuletzt = '';
const melde = ({ phase, erledigt, gesamt, ziel }) => {
  const text = `${ziel ? `${ziel}: ` : ''}${phase ?? ''}${gesamt ? ` ${Math.floor((erledigt / gesamt) * 10) * 10} %` : ''}`;
  if (text !== zuletzt) console.log((zuletzt = text));
};
const ziele = () => (wahl('ziel') ? [{ nr: 0, name: 'Ziel', speicher: new Speicher(wahl('ziel')) }] : zielListe());

async function standFinden(name) {
  for (const z of ziele()) {
    const s = (await z.speicher.staende().catch(() => [])).find((x) => (name === 'letzte' ? !x.kaputt && !x.schaden && x.umfang === 'alles' : x.id === name));
    if (s) return { z, s };
  }
  throw new SicherungsFehler(name === 'letzte' ? 'Es gibt noch keine Sicherung.' : `Den Stand „${name}“ gibt es nicht. Vorhandene: npm run sicherung -- liste`);
}

async function alles(name) {
  const nach = path.resolve(wahl('nach') ?? DATA_DIR);
  const drin = await fs.readdir(nach).catch((err) => (err.code === 'ENOENT' ? [] : Promise.reject(err)));
  if (drin.length) throw new SicherungsFehler(`${nach} ist nicht leer. Zurückgeholt wird nur in einen leeren Ordner, damit nichts überschrieben wird. Den alten Ordner erst umbenennen oder --nach=<neuer Ordner> angeben.`);
  const { z, s } = await standFinden(name);
  if (s.umfang !== 'alles') throw new SicherungsFehler('Dieser Stand enthält nur eine Welt.');
  console.log(`Stand ${s.id} (${zeit(s.zeit)}), ${s.welten.length} Welt(en), ${s.dateien} Dateien, ${mb(s.groesse)}\nnach ${nach}`);
  await z.speicher.mitSperre(async () => {
    const eintraege = await z.speicher.liste(s);
    const kaputt = await schaeden(z.speicher, eintraege, { melde, signal: abbruch.signal });
    if (kaputt.length) {
      console.error(`Fehlend oder beschädigt:\n  ${kaputt.slice(0, 30).join('\n  ')}${kaputt.length > 30 ? `\n  … und ${kaputt.length - 30} weitere` : ''}`);
      if (!argumente.includes('--trotzdem')) throw new SicherungsFehler('Nichts geschrieben. Einen anderen Stand oder das andere Ziel nehmen, oder mit --trotzdem alles außer diesen Dateien zurückholen.');
    }
    await fs.mkdir(nach, { recursive: true });
    await auslesen(z.speicher, eintraege, nach, { auslassen: new Set(kaputt), melde, signal: abbruch.signal });
    await loeschlisteMitnehmen(z, nach);
    console.log(`Fertig: ${s.dateien - kaputt.length} Dateien, jede mit ihrer Prüfsumme verglichen.${kaputt.length ? ` ${kaputt.length} fehlen.` : ''}`);
  }, { nurLesen: true });
}

/** Legt die Löschliste des Ziels neben den zurückgeholten Stand; angewendet wird sie beim nächsten Start (P29) */
async function loeschlisteMitnehmen(z, nach) {
  const datei = path.join(nach, '.merkliste.json');
  const lesen = async () => {
    const j = await fs.readFile(datei, 'utf8').then(JSON.parse, (err) => (err.code === 'ENOENT' ? merklisteLeer() : null));
    return merklisteGueltig(j) ? j : merklisteLeer();
  };
  let dort;
  try {
    dort = await z.speicher.loeschlisteLesen(merklisteGueltig);
  } catch (err) {
    console.error(`ACHTUNG: ${grundVon(err)} Seither gelöschte Konten und Welten könnten wieder da sein. Bitte in der Verwaltung prüfen.`);
    return;
  }
  const vorher = await lesen();
  const alle = zusammenfuehren(vorher, dort ?? merklisteLeer());
  const unveraendert = JSON.stringify(alle);
  if (argumente.includes('--mit-geloeschten')) {
    // Ausdrücklich gewollt: Einträge aufheben, sonst holte der Start sie vom Ziel zurück. Sperren bleiben.
    for (const art of ['konten', 'welten']) for (const [id, e] of Object.entries(alle[art])) alle[art][id] = { weg: true, zeit: Math.max(Date.now(), e.zeit + 1) };
    console.log('Gelöschte Konten und Welten kommen mit zurück (--mit-geloeschten).');
  } else {
    const n = (art) => Object.values(alle[art]).filter((e) => !e.weg).length;
    if (n('konten') || n('welten')) console.log(`Löschliste übernommen (${n('konten')} Konten, ${n('welten')} Welten). Was davon in diesem Stand noch da ist, entfernt Yggdrasil beim nächsten Start.`);
  }
  if (!dort && JSON.stringify(alle) === unveraendert) return; // nichts dazugekommen: Der Stand bleibt, wie er war
  await schreibeDatei(datei, JSON.stringify(alle, null, 2) + '\n', { modus: 0o600 });
}

try {
  if (befehl === 'alles' && rest[0]) await alles(rest[0]); // vor allem anderen: liest und schreibt nichts im Datenordner
  else if (['liste', 'jetzt', 'pruefen', 'einrichten', 'welt'].includes(befehl)) {
    await kontenLaden();
    await sicherungLaden();
    if (befehl === 'liste') {
      for (const z of ziele()) {
        console.log(`${z.name}: ${z.speicher.wurzel}${z.falsch ? `\n  ${z.falsch}` : ''}`);
        const zu = await z.speicher.zustand().catch((err) => ({ art: grundVon(err) }));
        if (zu.art !== 'ok') console.log(`  ${{ neu: 'noch keine Sicherung', fehlt: 'Ordner fehlt, Laufwerk eingehängt?', haengt: 'antwortet nicht', fremd: 'enthält etwas anderes' }[zu.art] ?? zu.art}`);
        else
          for (const s of await z.speicher.staende())
            console.log(s.kaputt ? `  ${s.id}  UNLESBAR` : `  ${s.id}  ${zeit(s.zeit)}  ${s.umfang === 'alles' ? `${s.welten.length} Welt(en)` : `nur ${s.welten[0]?.id}`}, ${s.dateien} Dateien, ${mb(s.groesse)}${s.schaden ? `  BESCHÄDIGT: ${s.schaden}` : ''}`);
      }
    } else if (befehl === 'jetzt') {
      const { ergebnisse, hinweis } = await sichern({ anlass: 'befehl', melde, signal: abbruch.signal });
      for (const { ziel, stand } of ergebnisse) console.log(`${ziel.name}: Stand ${stand.id}, ${stand.dateien} Dateien, ${mb(stand.groesse)}, davon neu ${mb(stand.neu)}`);
      if (hinweis) throw new SicherungsFehler(hinweis);
    } else if (befehl === 'pruefen') {
      let schlecht = 0;
      for (const z of zielListe()) {
        const n = await zielPruefen(z, { melde, signal: abbruch.signal });
        schlecht += n;
        console.log(`${z.name}: ${n ? `${n} Stand/Stände beschädigt (siehe „liste“)` : 'alle Stände in Ordnung'}`);
      }
      if (schlecht) process.exitCode = 1;
    } else if (befehl === 'einrichten') {
      const z = zielListe().find((x) => String(x.nr) === rest[0]);
      if (!z) throw new SicherungsFehler('Welches Ziel? 1 oder 2 (YGGDRASIL_SICHERUNG, YGGDRASIL_SICHERUNG2)');
      await zielFreigeben(z);
      console.log(`${z.name} ist eingerichtet: ${z.speicher.wurzel}`);
    } else {
      const { s } = await standFinden(rest[0]);
      const passend = s.welten?.filter((w) => w.id === rest[1] || w.name === rest[1]) ?? [];
      const w = passend.find((x) => x.id === rest[1]) ?? (passend.length === 1 ? passend[0] : null);
      if (!w) throw new SicherungsFehler(`${passend.length ? 'Mehrere Welten heißen so, bitte die Kennung angeben' : 'Diese Welt ist nicht im Stand'}. Enthalten:\n${(s.welten ?? []).map((x) => `  ${x.id}  (${x.name})`).join('\n')}`);
      const konto = wahl('konto') ? kontoMitNamen(wahl('konto')) : null;
      if (wahl('konto') && !konto) throw new SicherungsFehler(kontenAktiv() ? 'Dieses Konto gibt es nicht. Vorhandene: npm run konten -- liste' : 'Benutzerkonten sind nicht eingeschaltet.');
      await weltZurueckholen({ stand: s.id, welt: w.id, weise: 'neu', an: konto?.id });
      const a = await auftragAbwarten();
      if (a.fehler) throw new SicherungsFehler(a.fehler);
      console.log(`Zurückgeholt als „${a.ergebnis.name}“ [${a.ergebnis.id}]`);
    }
  } else {
    console.error(HILFE);
    process.exitCode = 1;
  }
} catch (err) {
  console.error(abbruch.signal.aborted ? 'Abgebrochen.' : err instanceof SicherungsFehler || err.status ? err.message : grundVon(err));
  process.exitCode = 1;
}
// Die Module des Servers halten Zeitgeber offen
process.exit(process.exitCode ?? 0);
