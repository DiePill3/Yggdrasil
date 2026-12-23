// Impressum, Datenschutz und Nutzungsregeln (P29): <Daten>/.rechtliches.json, nur mit Benutzerkonten.
// { seiten: { [Seite]: { text, stand, fassung, entwurf?, frueher: [{ fassung, stand, text }] } } }
//
// Öffentlich ist nur Veröffentlichtes, und veröffentlichen lässt sich nur eine Seite ohne Platzhalter. Solange eine der drei fehlt,
// ist die Registrierung zu, auch mit Einladung (konten.mjs fragt `registrierungFehlt`). Jede geänderte Veröffentlichung ist eine neue
// Fassung; frühere bleiben zum Nachweis, wem was vorgelegen hat.
import { jsonDatei } from './ablage.mjs';
import { HttpError } from './basis.mjs';
import { jetzt } from './uhr.mjs';
import { GLIEDERUNG, SEITEN, SEITEN_NAMEN, TEXT_MAX, seiteFehlt } from '../src/rechtliches.mjs';

const FRUEHER_MAX = 30;
const ablage = jsonDatei('.rechtliches.json', { leer: () => ({ version: 1, seiten: {} }), gueltig: (j) => !!j && typeof j.seiten === 'object' && j.seiten !== null });
export const rechtlichesLaden = ablage.lesen;

const geprueft = new Map(); // Seite → { text, ok }: Offene Seiten werden oft gelesen, geprüft wird jeder Text nur einmal
function istFertig(seite, text) {
  if (geprueft.get(seite)?.text !== text) geprueft.set(seite, { text, ok: !seiteFehlt(text) });
  return geprueft.get(seite).ok;
}
/** Veröffentlichte Seite, die auch heute noch als fertig gilt, sonst null */
function fertig(j, seite) {
  const s = j.seiten[seite];
  return s && typeof s.text === 'string' && Number.isInteger(s.fassung) && istFertig(seite, s.text) ? s : null;
}

/** Was vor der ersten Registrierung noch fehlt: ganze Sätze, leer = alles da */
export async function registrierungFehlt() {
  const j = await ablage.lesen();
  return SEITEN.filter((s) => !fertig(j, s)).map((s) => {
    const { text, entwurf } = j.seiten[s] ?? {};
    const grund = seiteFehlt(entwurf ?? text);
    return `${SEITEN_NAMEN[s]}: ${grund ? `Die Seite ${grund}.` : 'Der Entwurf ist noch nicht veröffentlicht.'}`;
  });
}

/** Aktuelle Fassungen { regeln, datenschutz }; null, solange die Seite fehlt */
export async function fassungen() {
  const j = await ablage.lesen();
  return { regeln: fertig(j, 'regeln')?.fassung ?? null, datenschutz: fertig(j, 'datenschutz')?.fassung ?? null };
}

/** Eine Seite für alle: { seite, name, text, stand, fassung } oder ohne Text, wenn sie noch fehlt */
export async function seiteLesen(seite) {
  if (!SEITEN.includes(seite)) throw new HttpError(404, 'Diese Seite gibt es nicht');
  const s = fertig(await ablage.lesen(), seite);
  return { seite, name: SEITEN_NAMEN[seite], ...(s ? { text: s.text, stand: s.stand, fassung: s.fassung } : { text: null }) };
}

export async function seitenVerwaltung() {
  const j = await ablage.lesen();
  return {
    fehlt: await registrierungFehlt(),
    seiten: SEITEN.map((seite) => {
      const s = j.seiten[seite];
      return {
        seite,
        text: s?.text ?? null,
        stand: s?.stand ?? null,
        fassung: s?.fassung ?? null,
        entwurf: s?.entwurf ?? null,
        gliederung: GLIEDERUNG[seite],
        frueher: (s?.frueher ?? []).map(({ fassung, stand, text }) => ({ fassung, stand, text })),
      };
    }),
  };
}

const textPruefen = (roh) => {
  if (typeof roh !== 'string') throw new HttpError(400, 'Der Text fehlt.');
  const text = roh.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n\t]/gu, '');
  if (text.length > TEXT_MAX) throw new HttpError(413, `Der Text ist zu lang (höchstens ${TEXT_MAX.toLocaleString('de-DE')} Zeichen).`);
  return text;
};

/** Entwurf speichern (`veroeffentlichen` false) oder eine neue Fassung öffentlich machen → Fassung oder null */
export function seiteSpeichern(seite, roh, veroeffentlichen) {
  if (!SEITEN.includes(seite)) throw new HttpError(404, 'Diese Seite gibt es nicht');
  const text = textPruefen(roh);
  if (veroeffentlichen) {
    const grund = seiteFehlt(text);
    if (grund) throw new HttpError(400, `${SEITEN_NAMEN[seite]} lässt sich noch nicht veröffentlichen: Die Seite ${grund}.`);
  }
  return ablage.aendern((j) => {
    const s = (j.seiten[seite] ??= {});
    if (!veroeffentlichen) {
      if (text === s.text) delete s.entwurf;
      else s.entwurf = text;
      return null;
    }
    delete s.entwurf;
    if (text === s.text) return s.fassung; // nichts Neues: niemanden noch einmal fragen
    if (s.text) s.frueher = [{ fassung: s.fassung, stand: s.stand, text: s.text }, ...(s.frueher ?? [])].slice(0, FRUEHER_MAX);
    Object.assign(s, { text, stand: jetzt(), fassung: (s.fassung ?? 0) + 1 });
    return s.fassung;
  });
}
