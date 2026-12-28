// Import und Export für Obsidian im Browser (P33): Vault als ZIP hochladen (aus einem Ordner baut ihn der Browser selbst),
// Vorschau, Übernehmen mit Fortschritt. Server: server/obsidianrouten.mjs, Oberfläche: components/{Austausch,ObsidianImport}.tsx
import { ApiFehler, call } from './api';
import { TAB_ID } from './live';

interface Kurz<T> {
  anzahl: number;
  /** höchstens die ersten 300 */
  liste: T[];
}
interface Bericht {
  ordner: number;
  uebersprungen: Kurz<{ rel: string; grund: string }>;
  toteLinks: Kurz<{ notiz: string; ziel: string }>;
  doppelt: Kurz<string>;
  warnungen: Kurz<string>;
}
export interface ImportVorschau extends Bericht {
  name: string;
  notizen: number;
  medien: { anzahl: number; bytes: number };
  neu: number;
  vorhanden: Kurz<{ titel: string; ordner: string; notiz: string }>;
  /** Der Platz reicht nicht: Meldung des Servers */
  platzFehler?: string;
}
export interface ImportErgebnis extends Bericht {
  welt: { id: string; name: string };
  neu: number;
  ersetzt: number;
  behalten: number;
  medien: number;
}
export interface Fortschritt {
  schritt: 'packen' | 'hochladen' | 'lesen' | 'medien' | 'karten';
  fertig: number;
  gesamt: number;
}
export type ImportZiel = { name: string } | { welt: string; ersetzen: boolean; verborgen: boolean };

const weltPfad = (welt: string) => `/api/welten/${encodeURIComponent(welt)}/obsidian`;
const importPfad = (id: string) => `/api/import/obsidian/${encodeURIComponent(id)}`;

export const vaultUrl = (welt: string, umfang: 'alles' | 'spieler') => weltPfad(welt) + (umfang === 'alles' ? '/alles' : '');
/** `welt` fehlt: Vorschau für eine neue Welt */
export const importVorschau = (id: string, welt?: string) => call<ImportVorschau>('GET', welt ? `${weltPfad(welt)}/vorschau?id=${encodeURIComponent(id)}` : importPfad(id));
export const importVerwerfen = (id: string) => call<{ ok: true }>('DELETE', importPfad(id));

// ---------- Ordner → ZIP ----------

const abbruch = () => new DOMException('Abgebrochen', 'AbortError');
export const istAbbruch = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

const CRC = new Uint32Array(256).map((_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
async function crc32(datei: Blob, signal: AbortSignal) {
  let c = 0xffffffff;
  const leser = datei.stream().getReader();
  for (;;) {
    const { done, value } = await leser.read();
    if (done) return (c ^ 0xffffffff) >>> 0;
    if (signal.aborted) {
      void leser.cancel();
      throw abbruch();
    }
    for (let i = 0; i < value.length; i++) c = CRC[(c ^ value[i]) & 255] ^ (c >>> 8);
  }
}

/** Was der Server lesen kann; alles andere schickt der Browser nur mit Namen, damit es im Bericht steht */
const NOETIG = /\.(md|png|jpe?g|webp|gif|mp4|webm|ogv|mov|mp3|ogg|oga|wav|m4a|flac)$/i;
const ANGABEN = '.yggdrasil/welt.json';

/**
 * Packt einen ausgewählten Ordner als ZIP, ohne zu verdichten: Der Blob verweist auf die Dateien, sie liegen nie ganz im Speicher.
 * Inhalte versteckter Ordner (.obsidian, .trash) verlassen den Rechner nicht.
 */
export async function ordnerPacken(dateien: File[], melden: (f: Fortschritt) => void, signal: AbortSignal): Promise<{ zip: Blob; name: string }> {
  const name = dateien[0]?.webkitRelativePath.split('/')[0] || 'Vault';
  const eintraege = new Map<string, Blob>();
  for (const d of dateien) {
    const rel = d.webkitRelativePath.split('/').slice(1).join('/');
    const teile = rel.split('/');
    const versteckt = teile.slice(0, -1).findIndex((t) => t.startsWith('.'));
    if (versteckt >= 0 && rel !== ANGABEN) eintraege.set(teile.slice(0, versteckt + 1).join('/') + '/', new Blob());
    else if (rel) eintraege.set(rel, NOETIG.test(rel) || rel === ANGABEN ? d : new Blob());
  }
  if (eintraege.size > 65_000) throw new Error('Der Ordner enthält zu viele Dateien. Wähle bitte genau den Ordner deines Vaults aus.');
  const teile: BlobPart[] = [];
  const verzeichnis: BlobPart[] = [];
  let ort = 0;
  let vGroesse = 0;
  let n = 0;
  for (const [rel, inhalt] of eintraege) {
    const pfad = new TextEncoder().encode(rel);
    const crc = inhalt.size ? await crc32(inhalt, signal) : 0;
    if (signal.aborted) throw abbruch();
    const kopf = new DataView(new ArrayBuffer(30));
    kopf.setUint32(0, 0x04034b50, true);
    const eintrag = new DataView(new ArrayBuffer(46));
    eintrag.setUint32(0, 0x02014b50, true);
    eintrag.setUint16(4, 20, true);
    // Ab „benötigte Version“ sind beide Köpfe gleich aufgebaut
    for (const [v, o] of [[kopf, 4], [eintrag, 6]] as const) {
      v.setUint16(o, 20, true);
      v.setUint16(o + 2, 0x0800, true); // Namen in UTF-8
      v.setUint16(o + 8, 0x21, true); // 1. 1. 1980
      v.setUint32(o + 10, crc, true);
      v.setUint32(o + 14, inhalt.size, true);
      v.setUint32(o + 18, inhalt.size, true);
      v.setUint16(o + 22, pfad.length, true);
    }
    eintrag.setUint32(42, ort, true);
    teile.push(kopf.buffer, pfad, inhalt);
    verzeichnis.push(eintrag.buffer, pfad);
    ort += 30 + pfad.length + inhalt.size;
    vGroesse += 46 + pfad.length;
    if (ort > 0xf0000000) throw new Error('Der Ordner ist zu groß. Lass große Anhänge weg oder teile ihn auf.');
    melden({ schritt: 'packen', fertig: ++n, gesamt: eintraege.size });
  }
  const ende = new DataView(new ArrayBuffer(22));
  ende.setUint32(0, 0x06054b50, true);
  ende.setUint16(8, eintraege.size, true);
  ende.setUint16(10, eintraege.size, true);
  ende.setUint32(12, vGroesse, true);
  ende.setUint32(16, ort, true);
  return { zip: new Blob([...teile, ...verzeichnis, ende.buffer]), name };
}

// ---------- Hochladen und Übernehmen ----------

/** Lädt das ZIP hoch → { id, name }; XMLHttpRequest, weil nur das den Fortschritt beim Senden kennt */
export function vaultHochladen(zip: Blob, name: string, melden: (f: Fortschritt) => void, signal: AbortSignal): Promise<{ id: string; name: string }> {
  return new Promise((ok, nein) => {
    const x = new XMLHttpRequest();
    x.open('POST', `/api/import/obsidian?name=${encodeURIComponent(name)}`);
    x.setRequestHeader('Content-Type', 'application/zip');
    x.setRequestHeader('X-Tab', TAB_ID);
    x.responseType = 'json';
    x.upload.onprogress = (e) => melden({ schritt: 'hochladen', fertig: e.loaded, gesamt: e.total });
    x.onload = () => (x.status === 201 ? ok(x.response) : nein(new ApiFehler(x.response?.fehler ?? `Hochladen fehlgeschlagen (${x.status})`, x.status)));
    x.onerror = () => nein(new Error('Die Verbindung ist abgebrochen. Vielleicht ist die Datei zu groß für den Server.'));
    x.onabort = () => nein(abbruch());
    if (signal.aborted) return nein(abbruch());
    signal.addEventListener('abort', () => x.abort(), { once: true });
    x.send(zip);
  });
}

/** Übernimmt den hochgeladenen Vault. Bricht `signal` ab, nimmt der Server alles zurück. */
export async function importUebernehmen(id: string, ziel: ImportZiel, melden: (f: Fortschritt) => void, signal: AbortSignal): Promise<ImportErgebnis> {
  const [url, body] = 'welt' in ziel ? [weltPfad(ziel.welt), { id, ersetzen: ziel.ersetzen, verborgen: ziel.verborgen }] : [importPfad(id), { name: ziel.name }];
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Tab': TAB_ID }, body: JSON.stringify(body), signal });
  if (!res.ok || !res.body) throw new ApiFehler((await res.json().catch(() => ({}))).fehler ?? `Import fehlgeschlagen (${res.status})`, res.status);
  const leser = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = '';
  for (;;) {
    const { done, value } = await leser.read();
    rest += value ?? '';
    const zeilen = rest.split('\n');
    rest = zeilen.pop()!;
    for (const z of zeilen) {
      const o = JSON.parse(z) as Fortschritt & { ergebnis?: ImportErgebnis; fehler?: string; abgebrochen?: boolean };
      if (o.ergebnis) return o.ergebnis;
      if (o.fehler) throw new Error(o.fehler);
      if (o.abgebrochen) throw abbruch();
      melden(o);
    }
    if (done) throw new Error('Die Verbindung ist abgebrochen. Lade die Seite neu und sieh nach, ob alles angekommen ist.');
  }
}
