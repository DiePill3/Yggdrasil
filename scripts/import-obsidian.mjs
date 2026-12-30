// Importiert einen Obsidian-Ordner (Vault) in eine Welt.
//
//   npm run import:obsidian -- <vault-ordner> <weltname> [--ersetzen] [--konto=<Anmeldename>]   (--konto: siehe import-markdown.mjs)
//
// Was übernommen wird:
//   Notiz.md (Dateiname = Titel)        -> eine Karte; Unterordner werden zu Ordnern
//   Frontmatter tags / aliases          -> Tags / andere Namen; typ/type, sonst Typ aus Tags oder Ordnernamen
//   übrige einfache Frontmatter-Felder  -> Text-Eigenschaften der Karte
//   [[Notiz]], [[Notiz|Text]], [[Notiz#Abschnitt]], [Text](Notiz.md)
//                                        -> [[Titel]] bzw. [[Titel|Text]] auf die importierte Karte
//   ![[bild.png]], ![](pfad/bild.png)   -> Datei nach .bilder der Welt; eigene Zeile = Medienblock, sonst Bild im Text
//   ![[Notiz]] (eingebettete Notiz)     -> Verweis auf die Karte
//   > [!note] Titel / > [!tip] / …      -> :::notiz Titel … ::: (auch tipp, warnung, zitat)
//   %% Kommentar %%                     -> entfällt
//
// Übersprungen werden .obsidian/, .trash/ und andere Punkt-Ordner sowie alles, was weder Notiz noch benutztes
// Bild/Video/Ton ist. Nicht auflösbare Links bleiben als Text stehen. Am Ende steht ein Bericht.
// Dieselbe Logik benutzt der Import in der Oberfläche: server/obsidian.mjs.
// Bereits vorhandene Karten (gleicher Titel) werden übersprungen, außer mit --ersetzen.
import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR, loadWorld, saveCard, worldDir } from '../server/store.mjs';
import { GRUND_VERSTECKT, GRUND_ZEICHNUNG, dateiArt, klein, notiz, vaultAuswerten } from '../server/obsidian.mjs';
import { weltFuerImport } from './import-welt.mjs';
import { reservieren, verbrauchVeraltet } from '../server/verbrauch.mjs';

const [vault, weltEingabe, ...flags] = process.argv.slice(2);
if (!vault || !weltEingabe) {
  console.error('Aufruf: npm run import:obsidian -- <vault-ordner> <weltname> [--ersetzen] [--konto=<Anmeldename>]');
  process.exit(1);
}
const welt = await weltFuerImport(weltEingabe, flags);
const ERSETZEN = flags.includes('--ersetzen');
const VAULT = path.resolve(vault);

// ---------- Vault durchgehen ----------

const notizen = [];
const dateien = new Map(); // rel (POSIX) -> absoluter Pfad, alle Nicht-Notizen
const uebersprungen = []; // { rel, grund }

async function walk(rel) {
  const eintraege = await fs.readdir(path.join(VAULT, rel), { withFileTypes: true });
  for (const e of eintraege) {
    const kind = rel ? `${rel}/${e.name}` : e.name;
    if (e.name.startsWith('.')) {
      if (e.isDirectory()) uebersprungen.push({ rel: kind + '/', grund: GRUND_VERSTECKT });
      continue;
    }
    if (e.isDirectory()) await walk(kind);
    else if (e.isFile()) {
      const art = dateiArt(kind);
      if (art === 'zeichnung') uebersprungen.push({ rel: kind, grund: GRUND_ZEICHNUNG });
      else if (art === 'notiz') notizen.push(notiz(kind, await fs.readFile(path.join(VAULT, kind), 'utf8')));
      else dateien.set(kind, path.join(VAULT, kind));
    }
  }
}

try {
  if (!(await fs.stat(VAULT)).isDirectory()) throw new Error();
} catch {
  console.error(`Kein Ordner: ${VAULT}`);
  process.exit(1);
}
await walk('');

// ---------- Schreiben ----------

const root = worldDir(welt);
await fs.mkdir(root, { recursive: true });
const { cards, dokumente } = await loadWorld(welt);
const doks = new Set(dokumente.map((d) => d.id));
const v = await vaultAuswerten(
  { notizen, dateien: [...dateien.keys()] },
  { bildUrl: (datei) => `/api/welten/${encodeURIComponent(welt)}/bilder/${encodeURIComponent(datei)}`, dokDa: (id) => doks.has(id) },
);
uebersprungen.push(...v.uebersprungen);

const vorhanden = new Map(cards.map((c) => [klein(c.meta.titel), c]));
let neu = 0;
let ersetzt = 0;
let schonDa = 0;
for (const n of v.notizen) {
  const alt = vorhanden.get(klein(n.titel));
  if (alt && !ERSETZEN) {
    schonDa++;
    continue;
  }
  try {
    await saveCard(welt, { id: alt?.id, ordner: n.ordner, meta: n.meta, text: n.text });
    alt ? ersetzt++ : neu++;
  } catch (err) {
    uebersprungen.push({ rel: n.rel, grund: err.message });
  }
}

const bilderDir = path.join(root, '.bilder');
await fs.mkdir(bilderDir, { recursive: true });
for (const [rel, name] of v.medien) {
  // Zählt zum Speicherplatz des Besitzers (P27); ist er voll, bricht der Import mit der Meldung ab
  const { size } = await fs.stat(dateien.get(rel));
  const platz = await reservieren(worldDir(welt), size, 'upload');
  await fs.copyFile(dateien.get(rel), path.join(bilderDir, name));
  platz.fertig(size);
}
verbrauchVeraltet(welt);

// ---------- Bericht ----------

console.log(`Welt „${welt}“ in ${path.join(DATA_DIR, welt)}`);
console.log(`  Karten: ${neu} neu, ${ersetzt} ersetzt, ${schonDa} übersprungen (gab es schon)`);
console.log(`  Bilder/Medien: ${v.medien.size} nach .bilder kopiert`);
console.log(`  Ordner: ${new Set(v.notizen.map((n) => n.ordner).filter(Boolean)).size}`);
if (v.doppelt.length) console.log(`  ! Mehrere Notizen gleichen Namens (Links gehen auf die erste): ${v.doppelt.join(', ')}`);
for (const w of v.warnungen) console.log(`  ! ${w}`);
console.log(`  Übersprungene Dateien: ${uebersprungen.length}`);
for (const u of uebersprungen) console.log(`    - ${u.rel} (${u.grund})`);
console.log(`  Tote Links (als Text stehen gelassen): ${v.toteLinks.length}`);
for (const t of v.toteLinks) console.log(`    - ${t.notiz}: ${t.ziel}`);
