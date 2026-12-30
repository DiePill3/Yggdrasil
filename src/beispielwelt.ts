// Kleine Beispielwelt zum Ausprobieren (P34), nur mit Benutzerkonten: Nur dort lässt sich eine Welt in der Oberfläche auch wieder
// löschen. Angelegt wird sie über die üblichen Wege, es gelten also Weltenzahl, Speicher und Rechte des Kontos.
import { BEISPIEL_NAME } from './hilfe.ts';
import type { Beschriftung, KarteDaten, Linie, Pin } from './kartenmaler';
import { kodieren, neueMalkarte, stempeln } from './kartenmaler.ts';
import type { Card, Dokument } from './types';

const KARTE = 'Insel Grauklipp';

/** Gemalt wie mit dem Pinsel: [Gelände, x, y, Durchmesser] – Gelände wie in GELAENDE (kartenmaler.ts) */
const FLECKEN: [number, number, number, number][] = [
  [1, 30, 32, 26], [1, 42, 28, 28], [1, 52, 33, 22], [1, 38, 40, 18], [1, 60, 27, 13], [1, 22, 27, 12],
  [2, 31, 37, 8], [2, 27, 33, 6],
  [5, 44, 35, 11], [5, 50, 38, 9], [6, 36, 21, 8], [6, 43, 19, 7],
  [10, 48, 25, 9], [10, 54, 28, 6],
  [8, 38, 44, 6],
];

export function beispielKarte(): KarteDaten {
  const k = neueMalkarte('insel');
  const raster = new Uint8Array(k.breite * k.hoehe);
  for (const [art, x, y, d] of FLECKEN) stempeln(raster, k.breite, k.hoehe, x, y, d, art);
  const pins: Pin[] = [
    { id: 'hafen', ebene: 'orte', x: 24, y: 36, name: 'Nebelhafen', symbol: '⚓', farbe: '#2f6fa8', art: 'hafen', karte: 'Nebelhafen' },
    { id: 'turm', ebene: 'orte', x: 62, y: 26, name: 'Alter Leuchtturm', symbol: '🗼', farbe: '#b23b3b', art: 'turm', karte: 'Alter Leuchtturm' },
  ];
  const linien: Linie[] = [
    { id: 'bach', ebene: 'gewaesser', art: 'fluss', punkte: [47, 27, 42, 31, 38, 36, 38, 43, 37, 51], breite: 1, name: 'Klippbach' },
    { id: 'pfad', ebene: 'gewaesser', art: 'weg', punkte: [24, 36, 31, 31, 40, 28, 47, 31, 55, 32, 62, 26], breite: 1 },
  ];
  const beschriftungen: Beschriftung[] = [{ id: 'wald', ebene: 'orte', x: 47, y: 38, text: 'Flüsterwald', groesse: 2 }];
  return { ...k, gelaende: kodieren(raster), pins, linien, beschriftungen };
}

/** `karteId`: gespeicherte Landkarte, die auf der ersten Karte als Vorschau steht */
export const beispielKarten = (karteId: string): Pick<Card, 'ordner' | 'meta' | 'text'>[] => [
  {
    ordner: '',
    meta: { titel: 'Start hier', typ: 'notiz', angeheftet: true, beispielwelt: true },
    text: `Auf der Insel Grauklipp ist das Licht im [[Alter Leuchtturm|alten Leuchtturm]] ausgegangen. In [[Nebelhafen]] sucht [[Mira Tann]] Leute, die nachsehen.

{{dok:${karteId}}}

## Zum Ausprobieren

- Klick auf einen Link oder öffne die Landkarte.
- Drück **E** oder ✏️ und schreib etwas dazu. Mit \`@\` verlinkst du eine andere Karte.
- Öffne oben 📖 Wiki: [[Was im Nebel wartet]] fehlt dort, weil die Karte verborgen ist.`,
  },
  {
    ordner: 'Orte',
    meta: { titel: 'Nebelhafen', typ: 'ort', untertyp: 'Dorf' },
    text: `Dreißig Häuser, ein Steg und immer feuchte Wäsche. Seit der [[Alter Leuchtturm|Leuchtturm]] dunkel ist, bleiben die Händler aus. Den Hafen leitet [[Mira Tann]].`,
  },
  {
    ordner: 'Orte',
    meta: { titel: 'Alter Leuchtturm', typ: 'ort', untertyp: 'Gebäude' },
    text: `Steht auf der Ostspitze, einen halben Tag von [[Nebelhafen]] entfernt. Die Tür ist von innen verriegelt.

## Was dahintersteckt (GM)

Diesen Abschnitt siehst nur du. [[Was im Nebel wartet]] hat sich im Lampenraum eingenistet und mag kein Licht.`,
  },
  {
    ordner: 'Personen',
    meta: { titel: 'Mira Tann', typ: 'charakter', untertyp: 'Amtsträger', beziehungen: [{ art: 'leitet', zu: 'Nebelhafen' }] },
    text: `Hafenmeisterin, spricht leise und rechnet schnell. Sie zahlt jedem 20 Silber, der das Licht im [[Alter Leuchtturm|Leuchtturm]] wieder anzündet.`,
  },
  {
    ordner: 'Personen',
    meta: { titel: 'Was im Nebel wartet', typ: 'spezies', untertyp: 'Geist', verborgen: true },
    text: `Ein alter Seegeist, der sich vor hellem Licht fürchtet. Spieler sehen diese Karte erst, wenn du sie mit 🙈 freigibst.`,
  },
];

export interface BeispielWege {
  weltAnlegen: (name: string) => Promise<{ id: string; name: string }>;
  dokumentSpeichern: (welt: string, d: Partial<Dokument>) => Promise<Dokument>;
  speichern: (welt: string, c: Partial<Card>) => Promise<Card>;
  weltLoeschen: (welt: string, name: string) => Promise<unknown>;
}

/** Legt die Welt an → ihre Kennung. Misslingt unterwegs etwas, verschwindet sie wieder. */
export async function beispielweltAnlegen(w: BeispielWege): Promise<string> {
  const { id, name } = await w.weltAnlegen(BEISPIEL_NAME);
  try {
    const karte = await w.dokumentSpeichern(id, { art: 'kartenmaler', titel: KARTE, ordner: 'Orte', daten: beispielKarte() });
    for (const c of beispielKarten(karte.id)) await w.speichern(id, c);
  } catch (e) {
    await w.weltLoeschen(id, name).catch(() => {});
    throw e;
  }
  return id;
}
