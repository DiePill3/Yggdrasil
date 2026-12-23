// Importiert eine Card-Anleitung im Markdown-Format in eine Welt.
//
//   npm run import -- <datei.md> <weltname> [--ersetzen] [--konto=<Anmeldename>]
//
// Mit Benutzerkonten (P23) ist <weltname> der Name oder die Kennung einer vorhandenen Welt; --konto wählt bei gleichen
// Namen den Besitzer und legt sonst eine neue Welt für dieses Konto an.
//
// Erkanntes Format:
//   ## Abschnitt (Ordner `05`, Kategorie Places)   -> Ordner „05 Abschnitt“, Typ aus der Kategorie
//   ### Name                                       -> eine Card, mit
//   - **Tags:** `a`, `b`                              Tags,
//   - **Verknüpfungen:** X, Y                         Verknüpfungen
//   ```text … ```                                     und dem Text aus dem Codeblock
//   ### Gruppe (Liegt in: X)                       -> folgende Tabellenzeilen bekommen „Liegt in: X“
//   | Titel | Tags | Text zum Kopieren | … |       -> eine Card pro Tabellenzeile
//   | Von | Beziehung | Zu |                       -> Beziehungen an bestehende Cards
//
// Bereits vorhandene Cards (gleicher Titel) werden übersprungen, außer mit --ersetzen.
import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR, loadWorld, saveCard } from '../server/store.mjs';
import { weltFuerImport } from './import-welt.mjs';

const [datei, weltEingabe, ...flags] = process.argv.slice(2);
if (!datei || !weltEingabe) {
  console.error('Aufruf: npm run import -- <datei.md> <weltname> [--ersetzen] [--konto=<Anmeldename>]');
  process.exit(1);
}
const welt = await weltFuerImport(weltEingabe, flags);
const ERSETZEN = flags.includes('--ersetzen');

const KATEGORIE = { People: 'charakter', Places: 'ort', Things: 'gegenstand', Groups: 'fraktion', Events: 'ereignis' };
const UEBERSPRINGEN = /Vorbereitung|Karte|Optional|Checkliste/i;

const leer = (s) => !s || s === '–' || s === '-';
const liste = (s) => (leer(s) ? [] : s.split(',').map((x) => x.replace(/`/g, '').trim()).filter(Boolean));
const zellen = (zeile) => zeile.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((z) => z.trim());

function abschnittLesen(kopf) {
  // „Schritt 5 – Orte (Ordner `05`, Kategorie Places)“
  const ohneSchritt = kopf.replace(/^Schritt\s+\d+\s*[–-]\s*/, '');
  const name = ohneSchritt.replace(/\s*\(.*$/, '').replace(/[„“"]/g, '').trim();
  const nr = kopf.match(/Ordner `(\d+)`/)?.[1];
  const kat = kopf.match(/Kategorie (\w+)/)?.[1];
  let typ = KATEGORIE[kat] ?? 'notiz';
  if (/Timeline/i.test(kopf)) typ = 'ereignis';
  const ordner = /Timeline/i.test(kopf) ? 'Chronik' : nr ? `${nr} ${name}` : name;
  return {
    ordner,
    typ,
    beziehungen: /Verknüpfungen|World Graph/i.test(kopf),
    ueberspringen: UEBERSPRINGEN.test(kopf),
  };
}

const quelle = await fs.readFile(datei, 'utf8');
const zeilen = quelle.split(/\r?\n/);

const cards = []; // { ordner, meta, text }
const beziehungen = []; // { von, art, zu }

let abschnitt = { ordner: '', typ: 'notiz', ueberspringen: true };
let unter = { liegtIn: undefined, typ: undefined };
let offeneCard = null;

for (let i = 0; i < zeilen.length; i++) {
  const z = zeilen[i];

  if (z.startsWith('## ')) {
    abschnitt = abschnittLesen(z.slice(3).trim());
    unter = {};
    offeneCard = null;
    continue;
  }
  if (abschnitt.ueberspringen) continue;

  if (z.startsWith('### ')) {
    const kopf = z.slice(4).trim();
    const titel = kopf.replace(/\s*\(.*\)\s*$/, '').trim();
    const liegtIn = kopf.match(/Liegt in:\s*([^)]+)\)/)?.[1]?.trim();
    const kat = kopf.match(/Kategorie (\w+)/)?.[1];
    // Schauen, ob bis zur nächsten Überschrift eine Tabelle kommt (dann ist es eine Gruppe, keine Card)
    let istTabelle = false;
    for (let j = i + 1; j < zeilen.length && !zeilen[j].startsWith('#'); j++) {
      if (zeilen[j].startsWith('```')) break;
      if (zeilen[j].startsWith('|')) {
        istTabelle = true;
        break;
      }
    }
    if (istTabelle) {
      unter = { liegtIn, typ: KATEGORIE[kat] };
      offeneCard = null;
    } else {
      offeneCard = {
        ordner: abschnitt.ordner,
        meta: { titel, typ: KATEGORIE[kat] ?? abschnitt.typ, liegt_in: liegtIn ?? unter.liegtIn },
        text: '',
      };
      cards.push(offeneCard);
    }
    continue;
  }

  // Eine Tabelle beendet eine offene Card
  if (offeneCard && z.startsWith('|') && zeilen[i + 1]?.startsWith('|---')) offeneCard = null;

  if (offeneCard) {
    const tags = z.match(/^- \*\*Tags:\*\*\s*(.*)$/);
    if (tags) offeneCard.meta.tags = liste(tags[1]);
    const verk = z.match(/^- \*\*Verknüpfungen:\*\*\s*(.*)$/);
    if (verk) offeneCard.meta.verknuepfungen = liste(verk[1]);
    if (z.startsWith('```')) {
      const block = [];
      for (i++; i < zeilen.length && !zeilen[i].startsWith('```'); i++) block.push(zeilen[i]);
      offeneCard.text = block.join('\n').trim();
    }
    continue;
  }

  // Tabelle: Kopfzeile erkennen und alle Datenzeilen lesen
  if (z.startsWith('|') && zeilen[i + 1]?.startsWith('|---')) {
    const kopf = zellen(z);
    const spalte = (name) => kopf.findIndex((k) => k.toLowerCase().startsWith(name.toLowerCase()));
    const s = {
      titel: spalte('Titel'),
      tags: spalte('Tags'),
      text: spalte('Text'),
      verk: spalte('Verknüpfungen'),
      liegt: spalte('Liegt in'),
      besitzer: spalte('Besitzer'),
      datum: spalte('Datum'),
      beteiligt: spalte('Beteiligt'),
      von: spalte('Von'),
      art: spalte('Beziehung'),
      zu: spalte('Zu'),
    };
    for (i += 2; i < zeilen.length && zeilen[i].startsWith('|'); i++) {
      const c = zellen(zeilen[i]);
      const wert = (idx) => (idx >= 0 && !leer(c[idx]) ? c[idx] : undefined);

      if (s.von >= 0 && s.art >= 0 && s.zu >= 0) {
        for (const zu of liste(c[s.zu])) beziehungen.push({ von: c[s.von], art: c[s.art], zu });
        continue;
      }
      if (s.titel < 0 || !wert(s.titel)) continue;
      const text = wert(s.text) ?? '';
      cards.push({
        ordner: abschnitt.ordner,
        meta: {
          titel: wert(s.titel),
          typ: unter.typ ?? abschnitt.typ,
          tags: liste(wert(s.tags)),
          verknuepfungen: [...liste(wert(s.verk)), ...liste(wert(s.beteiligt))],
          liegt_in: wert(s.liegt) ?? unter.liegtIn,
          besitzer: wert(s.besitzer),
          datum: wert(s.datum),
        },
        text,
      });
    }
    i--; // die Schleife zählt gleich wieder hoch
  }
}

// Beziehungen an die Cards hängen
const nachTitel = new Map(cards.map((c) => [c.meta.titel.toLowerCase(), c]));
let ohneZiel = 0;
for (const b of beziehungen) {
  const c = nachTitel.get(b.von.toLowerCase());
  if (!c) {
    ohneZiel++;
    console.warn(`  ! Beziehung ohne Card „${b.von}“: ${b.art} → ${b.zu}`);
    continue;
  }
  (c.meta.beziehungen ??= []).push({ art: b.art, zu: b.zu });
}

// Schreiben
await fs.mkdir(path.join(DATA_DIR, welt), { recursive: true });
const vorhanden = new Map((await loadWorld(welt)).cards.map((c) => [c.meta.titel.toLowerCase(), c]));
let neu = 0;
let ersetzt = 0;
let uebersprungen = 0;
for (const c of cards) {
  const alt = vorhanden.get(c.meta.titel.toLowerCase());
  if (alt && !ERSETZEN) {
    uebersprungen++;
    continue;
  }
  await saveCard(welt, { ...c, id: alt?.id });
  alt ? ersetzt++ : neu++;
}

console.log(`Welt „${welt}“ in ${path.join(DATA_DIR, welt)}`);
console.log(`  ${neu} neu, ${ersetzt} ersetzt, ${uebersprungen} übersprungen (gab es schon)`);
console.log(`  ${beziehungen.length - ohneZiel} Beziehungen zugeordnet`);
