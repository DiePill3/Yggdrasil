// Blöcke im Kartentext. Ein Block steht in einer eigenen Zeile des Markdowns:
//
//   {{dok:<Dokument-ID>}}                 zeigt ein Werkzeug-Dokument (Zeitstrahl, Bildkarte …)
//   {{medien:<Datei oder URL>|<Text>}}    Bild, Video, Ton oder YouTube-Video mit Bildunterschrift
//   :::notiz <Titel>                       Hinweiskasten (auch :::tipp, :::warnung, :::zitat)
//   … Markdown …
//   :::
//   :::spoiler <Titel>                     Spoiler (P11): bei Spielern unscharf, per Klick aufgedeckt. Keine
//   … Markdown, auch {{medien:…}} …       Geheimhaltung – der Inhalt geht an Spieler raus (Geheimes: GM-Abschnitt).
//   :::
//
// Innerhalb von ```-Codeblöcken wird nichts erkannt.

export type HinweisStil = 'notiz' | 'tipp' | 'warnung' | 'zitat';

export const HINWEIS_STILE: Record<HinweisStil, { label: string; icon: string }> = {
  notiz: { label: 'Notiz', icon: '📝' },
  tipp: { label: 'Tipp', icon: '💡' },
  warnung: { label: 'Warnung', icon: '⚠️' },
  zitat: { label: 'Zitat', icon: '❝' },
};

export type Teil =
  | { art: 'text'; text: string }
  | { art: 'dok'; id: string }
  | { art: 'medien'; quelle: string; text: string }
  | { art: 'hinweis'; stil: HinweisStil; titel: string; text: string }
  | { art: 'spoiler'; titel: string; text: string };

// Ohne „+?)\s*“: Bei vielen Leerzeichen dauerte das quadratisch lange (P28); getrimmt wird danach
const DOK = /^\s*\{\{dok:([^}|]+)\}\}\s*$/;
const MEDIEN = /^\s*\{\{medien:([^}|]+)(?:\|([^}]*))?\}\}\s*$/;
const HINWEIS_AUF = /^\s*:::(notiz|tipp|warnung|zitat|spoiler)\b(.*)$/;
const HINWEIS_ZU = /^\s*:::\s*$/;
const ZAUN = /^\s*(```|~~~)/;

/** Zerlegt Markdown in Text und Blöcke. */
export function zerlegeBloecke(md: string): Teil[] {
  const out: Teil[] = [];
  let text: string[] = [];
  let hinweis: { stil: HinweisStil | 'spoiler'; titel: string; zeilen: string[] } | null = null;
  let imCode = false;
  const kastenAbschliessen = (h: NonNullable<typeof hinweis>) => {
    const text = h.zeilen.join('\n').trim();
    out.push(h.stil === 'spoiler' ? { art: 'spoiler', titel: h.titel, text } : { art: 'hinweis', stil: h.stil, titel: h.titel, text });
  };
  const textAbschliessen = () => {
    const t = text.join('\n').trim();
    if (t) out.push({ art: 'text', text: t });
    text = [];
  };

  for (const zeile of (md || '').split(/\r?\n/)) {
    if (ZAUN.test(zeile)) imCode = !imCode;
    if (hinweis) {
      if (!imCode && HINWEIS_ZU.test(zeile)) {
        kastenAbschliessen(hinweis);
        hinweis = null;
      } else hinweis.zeilen.push(zeile);
      continue;
    }
    if (imCode && !ZAUN.test(zeile)) {
      text.push(zeile);
      continue;
    }
    let m: RegExpMatchArray | null;
    if ((m = zeile.match(DOK))) {
      textAbschliessen();
      out.push({ art: 'dok', id: m[1].trim() });
    } else if ((m = zeile.match(MEDIEN))) {
      textAbschliessen();
      out.push({ art: 'medien', quelle: m[1].trim(), text: (m[2] ?? '').trim() });
    } else if (!imCode && (m = zeile.match(HINWEIS_AUF))) {
      textAbschliessen();
      hinweis = { stil: m[1] as HinweisStil | 'spoiler', titel: m[2].trim(), zeilen: [] };
    } else text.push(zeile);
  }
  // nicht geschlossener Hinweis: bis zum Ende
  if (hinweis) kastenAbschliessen(hinweis);
  textAbschliessen();
  return out;
}

export const hatBloecke = (md: string) => zerlegeBloecke(md).some((t) => t.art !== 'text');

// ---------- Schreiben ----------

export const dokBlock = (id: string) => `{{dok:${id}}}`;
export const medienBlock = (quelle: string, text = '') => `{{medien:${quelle}${text.trim() ? '|' + text.trim().replace(/[{}]/g, '') : ''}}}`;
export const hinweisBlock = (stil: HinweisStil | 'spoiler', titel = '', text = '') => `:::${stil}${titel ? ' ' + titel : ''}\n${text}\n:::`;
export const spoilerBlock = (titel = '', text = '…') => hinweisBlock('spoiler', titel.trim(), text);

/** IDs von Dokumenten, die im Text eingebettet sind. */
export function eingebetteteDoks(md: string): string[] {
  return zerlegeBloecke(md).flatMap((t) => (t.art === 'dok' ? [t.id] : t.art === 'spoiler' ? eingebetteteDoks(t.text) : []));
}

/** Ersetzt Dokument-IDs in allen {{dok:…}}-Blöcken (nach Umbenennen oder Verschieben). */
export function dokIdsErsetzen(md: string, f: (id: string) => string): string {
  return md.replace(/\{\{dok:([^}|]+)\}\}/g, (ganz, id: string) => {
    const neu = f(id.trim());
    return neu === id.trim() ? ganz : dokBlock(neu);
  });
}

// ---------- Medien ----------

export type MedienArt = 'bild' | 'video' | 'ton' | 'youtube';

const istUrl = (q: string) => /^https?:\/\//i.test(q);

/** YouTube-Adresse → Einbettungsadresse (ohne Cookies) */
function youtubeId(q: string): string | undefined {
  const m =
    q.match(/youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)([\w-]{6,})/i) ?? q.match(/youtu\.be\/([\w-]{6,})/i);
  return m?.[1];
}

export function medienArt(quelle: string): MedienArt {
  if (istUrl(quelle) && youtubeId(quelle)) return 'youtube';
  const endung = quelle.split(/[?#]/)[0].split('.').pop()?.toLowerCase() ?? '';
  if (['mp4', 'webm', 'ogv', 'mov'].includes(endung)) return 'video';
  if (['mp3', 'ogg', 'oga', 'wav', 'm4a', 'flac'].includes(endung)) return 'ton';
  return 'bild';
}

/** Adresse, unter der das Medium geladen wird: URLs bleiben, Dateinamen kommen aus dem Bilderordner der Welt. */
export function medienAdresse(quelle: string, bildUrl: (datei: string) => string): string {
  if (!istUrl(quelle)) return bildUrl(quelle);
  const yt = youtubeId(quelle);
  return yt ? `https://www.youtube-nocookie.com/embed/${yt}` : quelle;
}
