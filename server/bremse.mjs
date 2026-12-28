// Bremsen gegen Überlast und Raten (P27). Alles liegt nur im Arbeitsspeicher und in begrenzten Listen.
//
// 1. Anfragebremse: Eimer mit Marken je Person, je Besucheradresse und für teure Wege. Ist einer leer, kommt 429 mit
//    Retry-After; der Browser wartet kurz und versucht es erneut (src/api.ts).
// 2. Fehlversuche beim Anmelden: Gesperrt wird nur eine Adresse, nie ein Konto und nie „alle von außen“. Wird viel geraten,
//    sinkt für jede fremde Adresse die Zahl der erlaubten Versuche. Geräte, die sich an diesem Konto schon einmal angemeldet
//    haben (Gerätekennung in zugang.mjs), zählen für sich und kommen auch während eines Angriffs hinein.
import net from 'node:net';
import { HttpError } from './basis.mjs';
import { jetzt } from './uhr.mjs';

// ---------- Adressen ----------

/** Ein Anschluss hat bei IPv6 ein ganzes /64: Alle Adressen darin zählen als eine. `bits` 48 fasst weiter zusammen. */
export function adressNetz(adresse, bits = 64) {
  if (net.isIP(adresse) !== 6) return adresse;
  const [vorn, hinten] = adresse.split('::');
  const v = vorn ? vorn.split(':') : [];
  const h = hinten ? hinten.split(':') : [];
  const alle = adresse.includes('::') ? [...v, ...Array(Math.max(0, 8 - v.length - h.length)).fill('0'), ...h] : v;
  return `${alle.slice(0, bits / 16).join(':')}::/${bits}`;
}
/** Fürs Protokoll der Verwaltung: ohne den Teil, der einen einzelnen Anschluss benennt */
export const adresseGekuerzt = (adresse) => (net.isIP(adresse) === 4 ? adresse.replace(/\.\d+$/, '.x') : adressNetz(adresse, 48));

/** Map mit höchstens `max` Einträgen; der am längsten unbenutzte fliegt zuerst */
class Liste extends Map {
  constructor(max) {
    super();
    this.max = max;
  }
  nutzen(k, v) {
    this.delete(k);
    this.set(k, v);
    if (this.size > this.max) this.delete(this.keys().next().value);
    return v;
  }
}

// ---------- Anfragebremse ----------

/** Eimer: [Größe, Nachschub je Sekunde]. Ein Lineal schickt etwa 10 Anfragen je Sekunde, eine Runde hat bis zu 20 Geräte. */
export const EIMER = {
  adresse: [4000, 250], // alle Geräte hinter einer Adresse zusammen
  gast: [200, 5], // nicht angemeldet, je Adresse
  person: [800, 40],
  medien: [3000, 100], // Bilder und Ton, je Person
  anmelden: [60, 0.2],
  registrieren: [20, 1 / 180],
  melden: [6, 1 / 600], // Inhalte melden (P29), je Adresse
  zip: [6, 1 / 120],
  export: [10, 1 / 30],
  upload: [200, 1],
  speicher: [60, 0.5],
  welt: [20, 1 / 60],
  karte: [120, 2], // Gruppenmarker und Spielerfiguren (P35): schreibt jedes Mal die ganze Karte
  masse: [30, 0.5], // Pakete zu je 100 Karten (P30)
  vault: [30, 1 / 20], // Obsidian: hochladen, ansehen, übernehmen (P33)
};
const eimer = Object.fromEntries(Object.keys(EIMER).map((a) => [a, new Liste(10_000)]));

const zuViel = (sekunden, text = 'Zu viele Anfragen in kurzer Zeit. Bitte einen Moment warten.') =>
  new HttpError(429, text, { 'Retry-After': String(Math.max(1, Math.ceil(sekunden))) });

/** Nimmt eine Marke oder wirft 429 */
export function bremsen(art, schluessel) {
  const [groesse, nachschub] = EIMER[art];
  const zeit = jetzt();
  const e = eimer[art].get(schluessel) ?? { marken: groesse, zeit };
  e.marken = Math.min(groesse, e.marken + ((zeit - e.zeit) / 1000) * nachschub);
  e.zeit = zeit;
  eimer[art].nutzen(schluessel, e);
  if (e.marken < 1) {
    const warte = (1 - e.marken) / nachschub;
    throw zuViel(warte, warte > 30 ? `Das ging gerade zu oft hintereinander. Bitte in ${warte > 90 ? `${Math.ceil(warte / 60)} Minuten` : 'einer Minute'} noch einmal versuchen.` : undefined);
  }
  e.marken--;
}

/** Zugleich laufende teure Arbeiten: je Person und insgesamt */
const GLEICHZEITIG = { upload: [6, 60], zip: [2, 12], live: [24, 2000], vault: [1, 4] };
const laufend = { upload: new Map(), zip: new Map(), live: new Map(), vault: new Map() };
const gesamt = { upload: 0, zip: 0, live: 0, vault: 0 };
/** Belegt einen Platz oder wirft 429 → Rückruf zum Freigeben (mehrfach aufrufen schadet nicht) */
export function platzNehmen(art, person) {
  const [je, alle] = GLEICHZEITIG[art];
  const n = laufend[art].get(person) ?? 0;
  if (n >= je) throw zuViel(art === 'live' ? 30 : 5, art === 'live' ? 'Zu viele offene Fenster. Schließe eines, dann geht es hier live weiter.' : 'Es laufen schon mehrere davon. Bitte warten, bis sie fertig sind.');
  if (gesamt[art] >= alle) throw zuViel(30, 'Der Server ist gerade ausgelastet. Bitte gleich noch einmal versuchen.');
  laufend[art].set(person, n + 1);
  gesamt[art]++;
  let frei = false;
  return () => {
    if (frei) return;
    frei = true;
    gesamt[art]--;
    const m = laufend[art].get(person) - 1;
    m > 0 ? laufend[art].set(person, m) : laufend[art].delete(person);
  };
}

/** Für Prüfskripte: Zahl der gemerkten Zähler und offenen Plätze */
export const bremseStand = () => ({ eimer: Object.values(eimer).reduce((s, l) => s + l.size, 0), fehler: Object.values(fehler).reduce((s, l) => s + l.size, 0), ...gesamt });

// ---------- Fehlversuche ----------

export const SPERRE_MINUTEN = 15;
const FENSTER_MS = SPERRE_MINUTEN * 60_000;
/** Versuche je Adresse in 15 Minuten: normal, wenn von außen viel geraten wird, wenn dieses Konto das Ziel ist */
export const VERSUCHE = { normal: 10, viele: 5, ziel: 3, netz: 60 };
const VIELE_AB = 100;
const ZIEL_AB = 30;

const fehler = { adresse: new Liste(10_000), netz: new Liste(5000), geraet: new Liste(5000), ziel: new Liste(5000), aussen: new Liste(1) };
const offeneVersuche = new Map();

function stand(art, k) {
  const e = fehler[art].get(k);
  if (!e) return 0;
  if (jetzt() - e.seit <= FENSTER_MS) return e.anzahl;
  fehler[art].delete(k);
  return 0;
}
function zaehlen(art, k, ziel) {
  const anzahl = stand(art, k) + 1;
  const alt = fehler[art].get(k);
  fehler[art].nutzen(k, { anzahl, seit: alt?.seit ?? jetzt(), ziel: alt && alt.ziel !== ziel ? null : ziel });
  return anzahl;
}

/**
 * Darf hier noch geraten werden? `wer`: { adresse, aussen, ziel?, geraet? }. Ohne Erlaubnis 429 mit Restzeit.
 * → { fehlschlag(), ende(), gelungen() }; laufende Prüfungen zählen mit, sonst käme man mit gleichzeitigen Anfragen vorbei.
 */
export function versuch({ adresse, aussen, ziel, geraet }) {
  const [art, k] = geraet ? ['geraet', geraet] : ['adresse', adressNetz(adresse)];
  const netz = !geraet && net.isIP(adresse) === 6 ? adressNetz(adresse, 48) : null;
  let max = VERSUCHE.normal;
  if (!geraet && aussen) {
    if (stand('aussen', 'alle') >= VIELE_AB) max = VERSUCHE.viele;
    if (ziel && stand('ziel', ziel) >= ZIEL_AB) max = VERSUCHE.ziel;
  }
  const marke = `${art} ${k}`;
  const offen = offeneVersuche.get(marke) ?? 0;
  if (stand(art, k) + offen >= max || (netz && stand('netz', netz) >= VERSUCHE.netz)) {
    const seit = fehler[art].get(k)?.seit ?? jetzt();
    throw zuViel((seit + FENSTER_MS - jetzt()) / 1000, 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.');
  }
  offeneVersuche.set(marke, offen + 1);
  return {
    /** → { anzahl, gesperrt, viele, zielNeu }: Fehlversuche dieser Adresse und welche Schwelle gerade erreicht wurde */
    fehlschlag() {
      const anzahl = zaehlen(art, k, ziel);
      if (netz) zaehlen('netz', netz);
      return {
        anzahl,
        gesperrt: anzahl === max,
        viele: !geraet && aussen && zaehlen('aussen', 'alle') === VIELE_AB,
        zielNeu: !geraet && !!ziel && zaehlen('ziel', ziel) === ZIEL_AB,
      };
    },
    ende() {
      const n = offeneVersuche.get(marke) - 1;
      n > 0 ? offeneVersuche.set(marke, n) : offeneVersuche.delete(marke);
    },
    /** Zählt wieder von vorn, aber nur bei Vertippern am selben Konto: Sonst setzte die eigene Anmeldung das Raten an fremden zurück */
    gelungen: () => void (fehler[art].get(k)?.ziel === ziel && fehler[art].delete(k)),
  };
}
