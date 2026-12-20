// Zielmodus (P15) im Browser: 🎲 an Zauber/Angriff im 5e-Bogen bzw. Wertblock schickt eine Zielanfrage an die
// offene Gefechtskarte (Zielmodus auf der Karte). Ohne offene Karte springt der Spieltisch eines Spielers auf die
// gezeigte Gefechtskarte; sonst öffnet sich der Wurf-Dialog aus P6. Regeln: src/zielen.ts.
import type { Dokument } from './types';
import { charakterbogen } from './dnd5e';
import { ladeGegenstaende, ladeZauber } from './bibliothek';
import type { BibZauber } from './bibliothek/typen';
import { angriffPlan, wertblockPlan, zauberPlan } from './zielen';
import type { ZielPlan } from './zielen';
import type { WurfkartenVorlage } from './wurfkarten';
import { wurfkarteVorbereiten } from './wurfkarten';

export interface ZielAnfrage {
  vorlage: WurfkartenVorlage;
  /** Wertblock: Eintrag mit Text und Angriff (Reichweite, Fläche aus dem Text) */
  eintrag?: { text?: string; angriff?: { art?: string; reichweite?: number; fern?: number; fernMax?: number } };
}

type Empfaenger = (a: ZielAnfrage) => boolean;
const empfaenger: Empfaenger[] = [];
let umleitung: Empfaenger | null = null;
let wartend: { a: ZielAnfrage; t: number } | null = null;

/** Gefechtskarte meldet sich als Ziel für Anfragen (die zuletzt geöffnete gewinnt). Rückgabe: Abmelden. */
export function zielEmpfaengerAnmelden(f: Empfaenger): () => void {
  empfaenger.push(f);
  return () => {
    const i = empfaenger.lastIndexOf(f);
    if (i >= 0) empfaenger.splice(i, 1);
  };
}

/** Spieltisch: Anfrage annehmen, indem er zur gezeigten Gefechtskarte springt (true = übernommen) */
export function zielUmleitungSetzen(f: Empfaenger | null) {
  umleitung = f;
}

/** Anfrage für eine gleich geöffnete Gefechtskarte vormerken */
export function zielVormerken(a: ZielAnfrage) {
  wartend = { a, t: Date.now() };
}

/** Vorgemerkte Anfrage abholen (höchstens 15 s alt) */
export function zielVorgemerkt(): ZielAnfrage | null {
  const w = wartend;
  wartend = null;
  return w && Date.now() - w.t < 15000 ? w.a : null;
}

/** 🎲 an Zauber oder Angriff: Zielmodus auf der Gefechtskarte, sonst der Wurf-Dialog (P6) */
export function zielen(a: ZielAnfrage): void {
  for (let i = empfaenger.length - 1; i >= 0; i--) if (empfaenger[i](a)) return;
  if (umleitung?.(a)) return;
  wurfkarteVorbereiten(a.vorlage);
}

export interface GeladenerPlan {
  plan: ZielPlan;
  /** Zauber aus der Bibliothek (Grad, Angriff, Fläche) */
  zauber?: BibZauber;
  /** Charakterstufe (Zaubertricks) */
  stufe?: number;
  /** Mit Angriffswurf: Vorteil/Nachteil wählbar */
  angriff: boolean;
}

const OHNE_GRENZE: ZielPlan = { art: 'einzel', reichweite: null, anzahl: 1, mehrfach: false, filter: 'alle', liegenLassen: false, text: 'ohne Angabe' };

/** Zielplan zur Anfrage: Zauberdaten (P8), Bogen-Angriff (Notiz bzw. Waffenliste) oder Wertblock-Eintrag */
export async function planLaden(a: ZielAnfrage, dokumente: Dokument[]): Promise<GeladenerPlan> {
  const q = a.vorlage.quelle;
  if (q.art === 'bogen') {
    const dok = dokumente.find((d) => d.id === q.dok && d.art === 'charakterbogen5e');
    const b = dok ? charakterbogen(dok.daten) : null;
    if ('zauber' in q) {
      const z = b?.zauber.find((x) => x.id === q.zauber);
      const bib = z?.bibliothek ? (await ladeZauber()).find((x) => x.id === z.bibliothek) : undefined;
      if (!bib) return { plan: OHNE_GRENZE, angriff: a.vorlage.angriff !== false };
      return { plan: zauberPlan(bib, { grad: bib.grad, stufe: b?.stufe }), zauber: bib, stufe: b?.stufe, angriff: !!bib.angriff };
    }
    const an = b?.angriffe.find((x) => x.id === q.angriff);
    const waffen = (await ladeGegenstaende()).filter((g) => g.kategorie === 'waffe');
    return { plan: an ? angriffPlan(an, waffen) : OHNE_GRENZE, angriff: true };
  }
  if (q.art === 'wertblock') {
    const angriff = !!a.eintrag?.angriff || !!q.aktion?.angriff;
    return { plan: a.eintrag ? wertblockPlan(a.eintrag) : OHNE_GRENZE, angriff };
  }
  return { plan: OHNE_GRENZE, angriff: a.vorlage.angriff !== false };
}
