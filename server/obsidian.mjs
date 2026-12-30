// Import aus Obsidian (P33): macht aus den Notizen eines Vaults Karten. Gemeinsam für den Befehl `npm run import:obsidian`
// und den Import in der Oberfläche (obsidianrouten.mjs); hier wird nichts gelesen oder geschrieben. Was übernommen wird, steht
// in scripts/import-obsidian.mjs. Notizen aus dem eigenen Export (obsidianexport.mjs) tragen das Feld `yggdrasil` und kommen
// ohne Verlust zurück.
//
// Die Texte stammen von Fremden: Alle regulären Ausdrücke hier brauchen nur so lange, wie der Text lang ist. Deshalb schließen
// die Zeichenklassen immer auch den Anfang des eigenen Musters aus.
import path from 'node:path';
import { BILD_MIME, MEDIEN_MIME, normalizeMeta, parseCard, slugify } from './store.mjs';
import { zerlege } from '../src/sichtbarkeit.mjs';

/** Feld im Kopf einer exportierten Notiz mit allem, was Obsidian nicht kennt (JSON) */
export const EIGEN = 'yggdrasil';
/** Einstellungen des Exports im Vault: Umfang, Name der Welt, eigene Kartentypen */
export const ANGABEN_DATEI = '.yggdrasil/welt.json';
export const MARKE_ANFANG = '%% yggdrasil:anfang %%';
export const MARKE_ENDE = '%% yggdrasil:ende %%';
export const MARKE_MEDIEN = '%%medien%%';

/** Größter Kopf (Frontmatter) einer Notiz, der gelesen wird; YAML ist langsam */
export const KOPF_MAX = 64 * 1024;
const TITEL_MAX = 150;

export const klein = (s) => s.normalize('NFC').toLowerCase();

// ---------- Kartentyp aus Wörtern (Tags, Ordnernamen) ----------

// Die Schlüssel entsprechen TYPEN in src/types.ts.
const TYP_WOERTER = {
  charakter: 'charakter charaktere person personen figur figuren npc npcs nsc nscs held helden character characters people pc pcs spieler gottheit goetter',
  ort: 'ort orte location locations place places stadt staedte region regionen dungeon dungeons gebiet gebiete land laender geografie',
  fraktion: 'fraktion fraktionen faction factions gruppe gruppen group groups organisation organisationen gilde gilden orden haeuser',
  gegenstand: 'gegenstand gegenstaende item items artefakt artefakte thing things ausruestung schaetze',
  ereignis: 'ereignis ereignisse event events sitzung sitzungen session sessions chronik timeline geschichte',
  ueberlieferung: 'ueberlieferung ueberlieferungen lore legende legenden mythos mythen religion religionen magie wissen',
  spezies: 'spezies volk voelker kreatur kreaturen monster species creature creatures rasse rassen bestiarium',
  oekologie: 'oekologie flora fauna pflanze pflanzen tier tiere biom biome',
};
const TYPEN = new Set([...Object.keys(TYP_WOERTER), 'notiz']);
const WORT_TYP = new Map();
for (const [typ, woerter] of Object.entries(TYP_WOERTER)) for (const w of woerter.split(' ')) WORT_TYP.set(w, typ);

/** „05 Orte“ → ort, „#ort/stadt“ → ort */
export const typAusWort = (wort) => {
  const s = slugify(String(wort).slice(0, 200).replace(/^#/, '').split('/')[0]).replace(/^\d+-/, '').replace(/-/g, '');
  return WORT_TYP.get(s) ?? (TYPEN.has(s) ? s : undefined);
};

// ---------- Dateien einordnen ----------

/** Endung in der Schreibweise von Yggdrasil („JPEG“ → jpg) */
const endung = (rel) => {
  const e = path.posix.extname(rel).slice(1).toLowerCase();
  return e === 'jpeg' ? 'jpg' : e;
};
const BILD_ENDUNGEN = new Set([...Object.keys(BILD_MIME), ...Object.keys(MEDIEN_MIME)]);
export const istMedium = (rel) => BILD_ENDUNGEN.has(endung(rel));
/** Notiz, Zeichnung oder andere Datei? */
export const dateiArt = (rel) => (/\.excalidraw\.md$/i.test(rel) ? 'zeichnung' : /\.md$/i.test(rel) ? 'notiz' : 'datei');
export const GRUND_ZEICHNUNG = 'Excalidraw-Zeichnung';
export const GRUND_VERSTECKT = 'versteckter Ordner';

/** Notiz aus Pfad und Inhalt; die Markierung am Dateianfang (BOM) zählt nicht zum Text */
export const notiz = (rel, roh) => {
  const i = rel.lastIndexOf('/');
  return { rel, ordner: i < 0 ? '' : rel.slice(0, i), name: rel.slice(i + 1).replace(/\.md$/i, ''), roh: roh.charCodeAt(0) === 0xfeff ? roh.slice(1) : roh };
};

// ---------- Frontmatter ----------

const tagListe = (v) =>
  (Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,\s]+/) : []).map((x) => String(x ?? '').replace(/^#/, '').trim()).filter(Boolean);
const aliasListe = (v) => (Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : []).map((x) => String(x ?? '').trim()).filter(Boolean);
const IGNORIEREN = new Set(['tags', 'tag', 'aliases', 'alias', 'typ', 'type', 'cssclass', 'cssclasses', 'publish', 'position']);
/** Felder, die der eigene Export schreibt; keine Eigenschaften */
export const EIGENE_FELDER = new Set([...IGNORIEREN, 'titel', 'untertyp', 'bild', 'verborgen', 'nur spielleitung', 'verknuepfungen', 'beziehungen', EIGEN]);

/** Länge des Kopfs in Zeichen, 0 ohne Kopf */
const kopfLaenge = (roh) => (roh.startsWith('---') ? Math.max(0, roh.indexOf('\n---', 3)) : 0);

function eigeneAngaben(fm) {
  if (typeof fm[EIGEN] !== 'string') return null;
  try {
    const j = JSON.parse(fm[EIGEN]);
    return j && typeof j === 'object' && !Array.isArray(j) && j.v === 1 ? j : null;
  } catch {
    return null;
  }
}

function eigenschaftenAusKopf(fm, auslassen) {
  const aus = [];
  for (const [k, v] of Object.entries(fm)) {
    if (auslassen(k) || v === null || v === undefined || v === '') continue;
    const wert = Array.isArray(v) && v.every((x) => typeof x !== 'object') ? v.join(', ') : typeof v === 'object' ? null : String(v);
    if (wert === null) continue;
    const art = typeof v === 'number' ? 'zahl' : /^\d{4}-\d{2}-\d{2}/.test(wert) ? 'datum' : 'text';
    aus.push({ name: k, art, wert: art === 'datum' ? wert.slice(0, 10) : wert });
  }
  return aus;
}

function kopfLesen(n) {
  n.kopf = kopfLaenge(n.roh);
  let fm = {};
  if (n.kopf > KOPF_MAX) {
    n.kopfZuGross = true;
    n.text = n.roh.slice(n.kopf + 4).trim();
  } else ({ meta: fm, text: n.text } = parseCard(n.roh));
  n.fm = fm && typeof fm === 'object' && !Array.isArray(fm) ? fm : {};
  n.eigen = eigeneAngaben(n.fm);
  // Umbenannt in Obsidian: der neue Dateiname gilt, sonst der ursprüngliche Titel
  n.titel = (n.eigen && n.eigen.datei === n.name && typeof n.fm.titel === 'string' && n.fm.titel.trim()) || n.name;
  n.tags = tagListe(n.fm.tags ?? n.fm.tag);
  n.aliase = aliasListe(n.fm.aliases ?? n.fm.alias).filter((a) => a !== n.titel);

  const vorgabe = typAusWort(n.fm.typ ?? n.fm.type ?? '');
  const ausTags = n.tags.map(typAusWort).find(Boolean);
  const ordnerTeile = n.ordner ? n.ordner.split('/').reverse() : [];
  const ausOrdner = ordnerTeile.map(typAusWort).find(Boolean);
  n.typ = n.eigen ? (typeof n.fm.typ === 'string' && n.fm.typ) || 'notiz' : (vorgabe ?? ausTags ?? ausOrdner ?? 'notiz');
}

// ---------- Text ----------

const CALLOUT = {
  notiz: 'note info abstract summary tldr todo example question help faq',
  tipp: 'tip hint important success check done',
  warnung: 'warning caution attention danger error bug failure fail missing',
  zitat: 'quote cite',
};
const CALLOUT_STIL = new Map();
for (const [stil, arten] of Object.entries(CALLOUT)) for (const a of arten.split(' ')) CALLOUT_STIL.set(a, stil);

const ZAUN = /^\s*(```|~~~)/;

/** > [!note] Titel … → :::notiz Titel … ::: (außerhalb von Codeblöcken) */
function calloutsUmstellen(md, eigen) {
  const zeilen = md.split(/\r?\n/);
  const out = [];
  let imCode = false;
  for (let i = 0; i < zeilen.length; i++) {
    const z = zeilen[i];
    if (ZAUN.test(z)) imCode = !imCode;
    const m = !imCode && z.match(/^\s*>\s*\[!([\w-]+)\][+-]?\s*(.*)$/);
    if (!m) {
      out.push(z);
      continue;
    }
    const art = m[1].toLowerCase();
    const stil = CALLOUT_STIL.get(art) ?? (eigen && art === 'spoiler' ? 'spoiler' : 'notiz');
    out.push(`:::${stil}${m[2].trim() ? ' ' + m[2].trim() : ''}`);
    while (i + 1 < zeilen.length && /^\s*>/.test(zeilen[i + 1])) out.push(zeilen[++i].replace(/^\s*>\s?/, ''));
    out.push(':::');
  }
  return out.join('\n');
}

/** Teilt in Stücke außerhalb (gerade) und innerhalb (ungerade) von Codeblöcken; ein offener Zaun am Ende ist keiner */
export function codeTeile(md) {
  const zeilen = md.split('\n');
  const teile = [];
  let start = 0;
  let zaun = -1;
  for (let i = 0; i < zeilen.length; i++) {
    if (!ZAUN.test(zeilen[i])) continue;
    if (zaun < 0) zaun = i;
    else {
      teile.push(zeilen.slice(start, zaun), zeilen.slice(zaun, i + 1));
      start = i + 1;
      zaun = -1;
    }
  }
  teile.push(zeilen.slice(start));
  return teile;
}

/** Wendet f auf alles außerhalb von `Inline-Code` an */
export const ohneInlineCode = (t, f) => t.split(/(`[^`\n]*`)/).map((x, i) => (i % 2 ? x : f(x))).join('');

/** Ein Verweis: [[…]], ![[…]], [Text](Ziel), ![Text](Ziel), [Text](<Ziel>) */
const VERWEIS = /(!?)(?:\[\[([^[\]\n]+)\]\]|\[([^[\]\n]*)\]\((?:<([^<>\n]*)>|([^()<>\n]+))\))/g;
const FREMD = /^[a-z][a-z0-9+.-]*:/i;

/** Titelangabe hinter der Adresse entfernen: bild.png "Text" */
function ohneTitelangabe(ziel) {
  if (!ziel.endsWith('"')) return ziel;
  const i = ziel.lastIndexOf('"', ziel.length - 2);
  return i > 0 && /\s/.test(ziel[i - 1]) ? ziel.slice(0, i).trimEnd() : ziel;
}

function markenblockEntfernen(md) {
  const aus = [];
  let drin = false;
  for (const z of md.split('\n')) {
    const t = z.trim();
    if (t === MARKE_ANFANG) drin = true;
    else if (t === MARKE_ENDE) drin = false;
    else if (!drin) aus.push(z);
  }
  return aus.join('\n').trim();
}

/** Anzeigetext, der in einem Link stehen darf (auch vom Export benutzt) */
export const linkText = (s) => String(s).replace(/\s+/g, ' ').replace(/\[/g, '(').replace(/\]/g, ')').replace(/\|/g, '/').trim();

const dekodiert = (z) => {
  try {
    return decodeURIComponent(z);
  } catch {
    return z;
  }
};

// ---------- Alles zusammen ----------

/**
 * Wertet einen Vault aus. `notizen` aus `notiz()`, `dateien` = Pfade aller übrigen Dateien.
 *   bildUrl(name)          Adresse eines Mediums im Kartentext
 *   medienName(rel, vorschlag, belegt)  Name in .bilder; fehlt sie, gilt der Vorschlag
 *   dokDa(id)              gibt es das Werkzeug-Dokument in der Zielwelt?
 *   pause()                wird zwischen den Notizen aufgerufen (Server: andere Anfragen vorlassen, Abbruch)
 * → { notizen: [{ rel, ordner, titel, meta, text, eigen }], medien: Map rel → Name, toteLinks, doppelt, uebersprungen, warnungen }
 */
export async function vaultAuswerten({ notizen: alle, dateien }, { bildUrl, medienName, dokDa = () => false, pause } = {}) {
  const uebersprungen = [];
  const warnungen = [];
  const toteLinks = []; // { notiz, ziel }
  const nachPfad = new Map(); // „orte/hafenstadt“ → Notiz
  const nachName = new Map(); // „hafenstadt“ → Notiz (erste gewinnt)
  const nachAlias = new Map();
  const doppelt = new Set();
  const notizen = [];
  for (const n of alle) {
    await pause?.();
    kopfLesen(n);
    if (n.eigen?.hinweis === true) {
      uebersprungen.push({ rel: n.rel, grund: 'Beschreibung des Exports' });
      continue;
    }
    if (n.eigen && typeof n.eigen.dok === 'string') {
      n.dok = n.eigen.dok;
      n.dokDa = dokDa(n.dok);
      if (n.dokDa) uebersprungen.push({ rel: n.rel, grund: 'Textfassung eines Werkzeugs, das es in der Welt schon gibt' });
    }
    nachPfad.set(klein(n.rel.replace(/\.md$/i, '')), n);
    if (nachName.has(klein(n.name))) doppelt.add(n.name);
    else nachName.set(klein(n.name), n);
    notizen.push(n);
  }
  for (const n of notizen) for (const a of n.aliase) if (!nachAlias.has(klein(a))) nachAlias.set(klein(a), n);

  const dateiPfad = new Map();
  const dateiName = new Map();
  for (const rel of dateien) {
    if (!dateiPfad.has(klein(rel))) dateiPfad.set(klein(rel), rel);
    const name = klein(path.posix.basename(rel));
    if (!dateiName.has(name)) dateiName.set(name, rel);
  }

  /** Notiz zu einem Linkziel („Ordner/Notiz“, „Notiz.md“, Alias) oder undefined */
  const notizFuer = (ziel, von) => {
    const z = dekodiert(ziel.trim().replace(/\\/g, '/').replace(/\.md$/i, ''));
    if (!z) return undefined;
    const relativ = nachPfad.get(klein(path.posix.normalize(path.posix.join(von.ordner || '.', z))));
    const genau = nachPfad.get(klein(z.replace(/^\/+/, '')));
    // Der eigene Export schreibt Pfade immer ab der Wurzel
    return (von.eigen ? (genau ?? relativ) : (relativ ?? genau)) ?? nachName.get(klein(path.posix.basename(z))) ?? nachAlias.get(klein(z));
  };
  /** Datei (Bild …) zu einem Verweis: zuerst relativ zur Notiz, dann ab Vault-Wurzel, dann nur Dateiname */
  const dateiFuer = (ziel, von) => {
    const z = dekodiert(ziel.trim().replace(/\\/g, '/'));
    return (
      dateiPfad.get(klein(path.posix.normalize(path.posix.join(von.ordner || '.', z)))) ??
      dateiPfad.get(klein(z.replace(/^\/+/, ''))) ??
      dateiName.get(klein(path.posix.basename(z)))
    );
  };

  const medien = new Map(); // Vault-Pfad → Dateiname in .bilder
  const belegt = new Set();
  const nichtUnterstuetzt = new Set(); // eingebettete Dateien mit falscher Endung
  const eigenerVault = notizen.some((n) => n.eigen);
  /** Belegt für eine Vault-Datei einen Namen in .bilder (Kopieren folgt beim Schreiben). */
  const nameVon = (rel) => {
    if (medien.has(rel)) return medien.get(rel);
    const roh = path.posix.basename(rel);
    const stamm = slugify(roh.replace(/\.[^.]+$/, '')).slice(0, 100);
    const ext = endung(rel);
    // Aus dem eigenen Export behält eine Datei ihren Namen
    const basis = eigenerVault && roh === `${stamm}.${ext}` ? stamm : `obsidian-${stamm}`;
    let name = medienName?.(rel, `${basis}.${ext}`, belegt);
    if (!name) {
      name = `${basis}.${ext}`;
      for (let i = 2; belegt.has(name); i++) name = `${basis}-${i}.${ext}`;
    }
    belegt.add(name);
    medien.set(rel, name);
    return name;
  };

  const tot = (n, ziel) => void toteLinks.push({ notiz: n.rel, ziel });

  function link(n, ziel, text) {
    const [pfad, ...anker] = ziel.split('#');
    const abschnitt = anker.join('#').replace(/^\^.*/, '').trim();
    if (!pfad.trim()) return text ?? abschnitt; // [[#Abschnitt]] in derselben Notiz
    const t = notizFuer(pfad, n);
    if (!t) {
      tot(n, ziel.trim());
      // Aus dem eigenen Export: War schon in Yggdrasil offen und bleibt es
      if (n.eigen) return `[[${ziel.trim()}${text ? '|' + text : ''}]]`;
      return text ?? (abschnitt ? `${pfad.trim()} › ${abschnitt}` : pfad.trim());
    }
    // über einen Alias geschrieben ([[Morwen]]) → der geschriebene Name bleibt als Anzeigetext
    const geschrieben = path.posix.basename(pfad.trim().replace(/\\/g, '/').replace(/\.md$/i, ''));
    const anzeige = text ?? (abschnitt ? `${t.titel} › ${abschnitt}` : t.eigen && geschrieben === t.name ? t.titel : geschrieben);
    return anzeige && anzeige !== t.titel && !(t.eigen && anzeige === linkText(t.titel)) ? `[[${t.titel}|${anzeige}]]` : `[[${t.titel}]]`;
  }

  /** Medium einbetten; null = keine Datei im Vault */
  function einbetten(n, ziel, text, block) {
    const datei = dateiFuer(ziel, n);
    if (!datei) return null;
    if (!istMedium(datei)) {
      nichtUnterstuetzt.add(datei);
      return text || path.posix.basename(datei);
    }
    const name = nameVon(datei);
    if (block) return `{{medien:${name}${text ? '|' + text.replace(/[{}|]/g, '') : ''}}}`;
    return `![${text ?? ''}](${bildUrl(name)})`;
  }

  /** Ein Verweis im Text; `block`: Er steht allein in seiner Zeile */
  function verweis(n, m, block) {
    const [ganz, ausruf, wiki, text, spitz, rund] = m;
    if (wiki !== undefined) {
      const [ziel, ...rest] = wiki.replace(/\\\|/g, '|').split('|');
      const roh = rest.join('|').trim();
      if (!ausruf) return link(n, ziel, rest.length ? roh : undefined);
      const beschriftung = !n.eigen && /^\d+(x\d+)?$/.test(roh) ? '' : roh; // Größenangabe fällt weg
      const r = einbetten(n, ziel, beschriftung, block);
      if (r !== null) return r;
      const dok = notizFuer(ziel.split('#')[0], n);
      if (dok?.dokDa) return `{{dok:${dok.dok}}}`;
      if (n.eigen && !dok && istMedium(ziel.trim())) {
        tot(n, ziel.trim());
        return `{{medien:${path.posix.basename(ziel.trim())}${beschriftung ? '|' + beschriftung.replace(/[{}|]/g, '') : ''}}}`;
      }
      return link(n, ziel, beschriftung || undefined);
    }
    const ziel = ohneTitelangabe((spitz ?? rund).trim());
    if (!ausruf) return /\.md(#.*)?$/i.test(ziel) && !FREMD.test(ziel) && text ? link(n, ziel, text) : ganz;
    if (FREMD.test(ziel) || !ziel) return ganz;
    if (n.eigen && ziel.startsWith('Medien/')) return ganz; // gleich danach in `medienAdressen`
    const r = einbetten(n, ziel, text, block);
    if (r !== null) return r;
    tot(n, ziel);
    return text || path.posix.basename(ziel);
  }

  /** Adressen „Medien/…“ aus dem eigenen Export (Bild im Text, HTML, Link) wieder auf die Welt richten */
  const medienAdressen = (n, t) =>
    t.replace(/(["'(])Medien\/([^"'()<>\s]+)/g, (ganz, vor, datei) => {
      const rel = dateiFuer(`/Medien/${datei}`, n);
      if (rel && istMedium(rel)) return vor + bildUrl(nameVon(rel));
      if (!istMedium(datei)) return ganz;
      tot(n, `Medien/${datei}`); // fehlte schon beim Export: Adresse bleibt, wie sie war
      return vor + bildUrl(path.posix.basename(dekodiert(datei)));
    });

  function textUmschreiben(n) {
    let md = n.text;
    if (n.eigen) md = markenblockEntfernen(md);
    else {
      // Überschrift 1 mit dem Dateinamen ist in Obsidian üblich, die Karte zeigt den Titel schon
      const ende = md.indexOf('\n');
      if (ende > 0 && /^#\s/.test(md) && klein(md.slice(1, ende).trim()) === klein(n.name)) md = md.slice(ende + 1);
    }
    md = calloutsUmstellen(md, !!n.eigen);
    const zeile = (z) => {
      const t = z.trim();
      if (n.eigen && t.startsWith('![') && t.endsWith(MARKE_MEDIEN)) {
        const m = /^!\[([^\]]*)\]\((\S+)\)$/.exec(t.slice(0, -MARKE_MEDIEN.length).trim());
        if (m) return `{{medien:${m[2]}${m[1] ? '|' + m[1] : ''}}}`;
      }
      if (t.startsWith('!')) {
        VERWEIS.lastIndex = 0;
        const m = VERWEIS.exec(t);
        if (m && m.index === 0 && m[0].length === t.length) {
          const vor = z.slice(0, z.length - z.trimStart().length);
          return vor + medienAdressen(n, verweis(n, [...m], true));
        }
      }
      return ohneInlineCode(z, (x) => medienAdressen(n, x.replace(VERWEIS, (...a) => verweis(n, a, false))));
    };
    const teile = codeTeile(md).map((zeilen, i) => {
      if (!zeilen.length) return null; // zwei Codeblöcke direkt hintereinander
      if (i % 2) return zeilen.join('\n');
      // %% Kommentar %% entfällt; die eigenen Medien-Marken werden je Zeile gebraucht
      let t = zeilen.join('\n');
      if (n.eigen) t = t.split(` ${MARKE_MEDIEN}`).join('\u0000');
      t = ohneInlineCode(t, (x) => x.replace(/%%[\s\S]*?%%/g, ''));
      if (n.eigen) t = t.split('\u0000').join(` ${MARKE_MEDIEN}`);
      t = t.split('\n').map(zeile).join('\n');
      return n.eigen ? t.split('%\\%').join('%%') : t;
    });
    md = teile.filter((t) => t !== null).join('\n');
    return (n.eigen ? md : md.replace(/\n{3,}/g, '\n\n')).trim();
  }

  /** Karte zu einem Verweis im Kopf: "[[Datei|Anzeige]]" → Titel */
  const nameAus = (n, roh) => {
    const m = /^\s*\[\[([^\n]*)\]\]\s*$/.exec(String(roh ?? ''));
    if (!m) return String(roh ?? '').trim();
    const t = notizFuer(m[1].split('|')[0].split('#')[0], n);
    if (!t) tot(n, m[1]);
    return t ? t.titel : m[1];
  };
  const namen = (n, v) => (Array.isArray(v) ? v : v === null || v === undefined || v === '' ? [] : [v]).map((x) => nameAus(n, x)).filter(Boolean);

  function eigenesMeta(n) {
    const { fm, eigen } = n;
    const rest = eigen.rest && typeof eigen.rest === 'object' && !Array.isArray(eigen.rest) ? eigen.rest : {};
    const urspruenglich = new Map(Array.isArray(eigen.tags) ? eigen.tags.filter((t) => Array.isArray(t)).map(([a, b]) => [a, String(b)]) : []);
    const bekannt = new Set();
    const eigenschaften = [];
    for (const e of Array.isArray(eigen.eig) ? eigen.eig : []) {
      if (!e || typeof e !== 'object' || typeof e.n !== 'string') continue;
      const { n: name, k = name, a: art, ...mehr } = e;
      if (!Object.hasOwn(fm, k)) continue; // in Obsidian gelöscht
      bekannt.add(k);
      const v = fm[k];
      const wert = art === 'verweis' ? namen(n, v) : Array.isArray(v) ? v.join(', ') : v === null || v === undefined || typeof v === 'object' ? '' : textfeld(n, String(v));
      eigenschaften.push({ ...mehr, name, art: typeof art === 'string' ? art : 'text', wert });
    }
    eigenschaften.push(...eigenschaftenAusKopf(fm, (k) => bekannt.has(k) || EIGENE_FELDER.has(k.toLowerCase())));
    const gm = Array.isArray(fm['nur Spielleitung']) ? fm['nur Spielleitung'].map(String) : [];
    const bild = typeof fm.bild === 'string' ? /^\s*(?:\[\[)?([^\]|\n]+)/.exec(fm.bild)?.[1].trim() : undefined;
    const bildDatei = bild && dateiFuer(bild, n);
    if (bild && !bildDatei) tot(n, bild);
    const beziehungen = (Array.isArray(fm.beziehungen) ? fm.beziehungen : []).flatMap((b) => {
      const s = String(b);
      const i = s.lastIndexOf('[[');
      return i < 0 ? [] : [{ art: s.slice(0, i).trim(), zu: nameAus(n, s.slice(i)) }];
    });
    const meta = {
      ...rest,
      titel: n.titel,
      typ: n.typ,
      untertyp: typeof fm.untertyp === 'string' ? fm.untertyp : undefined,
      tags: n.tags.map((t) => urspruenglich.get(t) ?? t),
      aliase: n.aliase,
      bild: bildDatei && istMedium(bildDatei) ? nameVon(bildDatei) : undefined,
      verborgen: fm.verborgen === true ? true : undefined,
      gm,
      eigenschaften,
      verknuepfungen: namen(n, fm.verknuepfungen),
      beziehungen,
    };
    // Abschnitt der Spielleitung in Obsidian umbenannt: Er wäre plötzlich offen, also die Karte lieber ganz verbergen
    const da = new Set(zerlege(n.neuerText).map((a) => a.titel));
    const weg = gm.filter((g) => !da.has(g));
    if (weg.length && meta.verborgen !== true) {
      meta.verborgen = true;
      warnungen.push(`„${n.titel}“ kommt verborgen in die Welt: Der Abschnitt „${weg[0]}“ war nur für die Spielleitung und heißt jetzt anders.`);
    }
    return meta;
  }
  const textfeld = (n, s) => (s.includes('[[') ? s.replace(VERWEIS, (...a) => (a[2] !== undefined && !a[1] ? verweis(n, a, false) : a[0])) : s);

  const aus = [];
  for (const n of notizen) {
    await pause?.();
    if (n.dokDa) continue;
    if (n.kopfZuGross) warnungen.push(`„${n.titel}“: Die Angaben im Kopf sind zu umfangreich und wurden weggelassen.`);
    n.neuerText = textUmschreiben(n);
    let titel = n.titel;
    if (titel.length > TITEL_MAX || slugify(titel).length > 180) {
      titel = titel.slice(0, TITEL_MAX / 2).trim() + '…';
      warnungen.push(`„${titel}“: Der Name war zu lang und wurde gekürzt.`);
    }
    const meta = n.eigen && !n.dok
      ? { ...eigenesMeta(n), titel }
      : {
          titel,
          typ: n.dok ? 'notiz' : n.typ,
          tags: n.tags,
          aliase: n.aliase,
          ...(n.dok ? { verborgen: n.fm.verborgen === true ? true : undefined } : {}),
        };
    if (!n.eigen) {
      const eigenschaften = eigenschaftenAusKopf(n.fm, (k) => IGNORIEREN.has(k.toLowerCase()));
      if (eigenschaften.length) meta.eigenschaften = eigenschaften;
    }
    aus.push({ rel: n.rel, ordner: n.ordner, name: n.name, titel, meta: normalizeMeta(meta), text: n.neuerText, eigen: !!n.eigen && !n.dok, dok: !!n.dok, kopf: n.kopf });
    n.roh = n.text = n.neuerText = undefined; // Speicher früh freigeben
  }

  for (const rel of dateien) {
    if (medien.has(rel)) continue;
    uebersprungen.push({ rel, grund: nichtUnterstuetzt.has(rel) ? 'Dateiart nicht unterstützt' : istMedium(rel) ? 'nicht verwendet' : 'keine Notiz' });
  }
  return { notizen: aus, medien, toteLinks, doppelt: [...doppelt], uebersprungen, warnungen };
}
