// Einführung (P34): Schritte der Führung und Tastenkürzel als Daten, dazu die Lage der Erklärkarte. Ohne React und ohne DOM, damit
// `npm run pruefen:hilfe` alles gegen den Code prüfen kann. Ziele sind Elemente mit `data-hilfe="<Name>"`.
import type { Rolle } from './hilfe';

export interface SchrittZiel {
  ziel: string;
  /** Anderer Text, wenn dieses Ziel gilt */
  text?: string;
  /** Darf in den sichtbaren Bereich gescrollt werden (nie auf Kartenflächen) */
  rollen?: boolean;
}
export interface Schritt {
  id: string;
  titel: string;
  text: string;
  /** Text bei Bedienung mit dem Finger */
  finger?: string;
  /** Der Reihe nach: Das erste sichtbare Ziel gilt. Ist keines da, entfällt der Schritt. */
  ziele: SchrittZiel[];
}

export const SCHRITTE: Record<Rolle, Schritt[]> = {
  leitung: [
    {
      id: 'welt',
      titel: 'Deine Welt',
      text: 'Eine Welt enthält alles zu einer Kampagne. Hier wechselst du zwischen deinen Welten, „+ Welt“ daneben legt eine neue an.',
      ziele: [{ ziel: 'welt' }],
    },
    {
      id: 'karten',
      titel: 'Karten schreiben',
      text: 'Personen, Orte, Ereignisse: Alles steht auf Karten. Schreibst du im Text [[Name]], wird daraus ein Link zu dieser Karte.',
      ziele: [
        { ziel: 'karte-neu' },
        { ziel: 'kartentypen', rollen: true },
        { ziel: 'menue', text: 'Unter ☰ liegen deine Karten und „+ Karte“. Schreibst du im Text [[Name]], wird daraus ein Link zu dieser Karte.' },
      ],
    },
    {
      id: 'suchen',
      titel: 'Alles wiederfinden',
      text: 'Hier durchsuchst du alle Texte und startest Befehle wie „Neue Karte“. Schneller geht es mit Strg+K.',
      finger: 'Hier durchsuchst du alle Texte und startest Befehle wie „Neue Karte“.',
      ziele: [{ ziel: 'befehle' }],
    },
    {
      id: 'werkzeuge',
      titel: 'Werkzeuge',
      text: 'Landkarte malen, Zeitstrahl führen, Gefechtskarte bauen: Ein Klick legt das Werkzeug neu an.',
      ziele: [
        { ziel: 'werkzeuge', rollen: true },
        { ziel: 'karte-neu', text: 'Unter „+ Karte“ findest du auch Werkzeuge: Landkarten, Zeitstrahl, Gefechtskarten und mehr.' },
        { ziel: 'befehle', text: 'Gib hier „Werkzeug“ ein: So legst du Landkarten, Zeitstrahl, Gefechtskarten und mehr an.' },
      ],
    },
    {
      id: 'spieler',
      titel: 'Spieler einladen',
      text: 'Jeder Spieler bekommt einen eigenen Link zum Spieltisch und braucht kein Konto. Mit „Den Spielern zeigen“ über einer Landkarte erscheint sie dort.',
      ziele: [{ ziel: 'spieler' }],
    },
    {
      id: 'sicht',
      titel: 'Was Spieler sehen',
      text: 'Neue Karten sind für Spieler sofort sichtbar, das Wiki zeigt dir ihre Sicht. Geheimes verbirgst du auf der Karte mit 👁️, einzelne Abschnitte mit 🔒.',
      ziele: [{ ziel: 'wiki' }],
    },
    {
      id: 'austausch',
      titel: 'Import und Export',
      text: 'Hier übernimmst du Notizen aus Obsidian oder lädst deine Welt herunter.',
      ziele: [{ ziel: 'austausch' }],
    },
    {
      id: 'hilfe',
      titel: 'Und wenn du etwas vergisst',
      text: 'Unter „?“ findest du diese Führung und die wichtigsten Tasten wieder. Viel Spaß!',
      finger: 'Unter „?“ findest du diese Führung wieder. Viel Spaß!',
      ziele: [{ ziel: 'hilfe' }],
    },
  ],
  spieler: [
    {
      id: 'karte',
      titel: 'Die gezeigte Karte',
      text: 'Hier siehst du, was die Spielleitung gerade zeigt. Eine neue Karte öffnet sich von selbst.',
      ziele: [{ ziel: 'tisch-karte' }],
    },
    {
      id: 'figur',
      titel: 'Deine Figur',
      text: 'Zieh deine Figur mit der Maus auf ein anderes Feld. Das Mausrad zoomt.',
      finger: 'Zieh deine Figur mit dem Finger auf ein anderes Feld. Mit zwei Fingern zoomst du.',
      ziele: [{ ziel: 'figur' }],
    },
    {
      id: 'grau',
      titel: 'Grau und Schwarz',
      text: 'Graue Stellen kennt deine Gruppe schon, sieht sie aber gerade nicht. Schwarze sind noch unbekannt.',
      ziele: [{ ziel: 'sicht' }],
    },
    {
      id: 'wuerfeln',
      titel: 'Würfeln',
      text: 'Hier würfelst du. Das Ergebnis sehen alle am Tisch.',
      ziele: [{ ziel: 'wuerfeln' }],
    },
    {
      id: 'bogen',
      titel: 'Dein Bogen',
      text: 'Hier stehen deine Werte. Proben und Angriffe würfelst du direkt aus dem Bogen.',
      ziele: [{ ziel: 'bogen' }],
    },
  ],
};

/** Steht der gemerkte Schritt gerade nicht zur Verfügung, gilt der nächste vorhandene, sonst der letzte davor */
export function geltenderSchritt(alle: Schritt[], da: string[], id: string): string | undefined {
  const i = Math.max(0, alle.findIndex((s) => s.id === id));
  return (alle.slice(i).find((s) => da.includes(s.id)) ?? alle.slice(0, i).reverse().find((s) => da.includes(s.id)))?.id;
}

// ---------- Lage der Erklärkarte ----------

export type Kasten = { x: number; y: number; b: number; h: number };
const ABSTAND = 14;
const RAND = 8;

/** Neben das Ziel, ohne es zu verdecken, wenn Platz ist; sonst unten in das große Ziel hinein. Immer ganz im Fenster. */
export function lageNeben(ziel: Kasten, karte: { b: number; h: number }, fenster: { b: number; h: number }): { x: number; y: number } {
  const xFest = (x: number) => Math.max(RAND, Math.min(fenster.b - karte.b - RAND, x));
  const yFest = (y: number) => Math.max(RAND, Math.min(fenster.h - karte.h - RAND, y));
  const mitteX = xFest(ziel.x + ziel.b / 2 - karte.b / 2);
  const mitteY = yFest(ziel.y + ziel.h / 2 - karte.h / 2);
  const unten = ziel.y + ziel.h + ABSTAND;
  const oben = ziel.y - ABSTAND - karte.h;
  const rechts = ziel.x + ziel.b + ABSTAND;
  const links = ziel.x - ABSTAND - karte.b;
  if (unten + karte.h + RAND <= fenster.h) return { x: mitteX, y: Math.max(RAND, unten) };
  if (oben >= RAND) return { x: mitteX, y: Math.min(oben, yFest(oben)) };
  if (rechts + karte.b + RAND <= fenster.b) return { x: Math.max(RAND, rechts), y: mitteY };
  if (links >= RAND) return { x: xFest(links), y: mitteY };
  return { x: xFest((fenster.b - karte.b) / 2), y: yFest(ziel.y + ziel.h - karte.h - ABSTAND) };
}

// ---------- Tastenkürzel ----------

/** `tasten`: mehrere Möglichkeiten mit „ / “, zugleich gedrückte mit „+“ */
export type Kuerzel = { tasten: string; text: string };

const PALETTE: Kuerzel = { tasten: 'Strg+K', text: 'Suchen und Befehle' };
const NEU: Kuerzel = { tasten: 'N', text: 'Neue Karte' };
const LEISTE: Kuerzel[] = [
  { tasten: 'F2', text: 'Gewähltes in der Seitenleiste umbenennen' },
  { tasten: 'Entf', text: 'Gewähltes in der Seitenleiste löschen' },
];
const LOESCHEN: Kuerzel = { tasten: 'Entf', text: 'Auswahl löschen' };
const ABWAHL: Kuerzel = { tasten: 'Esc', text: 'Auswahl aufheben' };
const ZURUECK: Kuerzel[] = [
  { tasten: 'Strg+Z', text: 'Rückgängig' },
  { tasten: 'Strg+Y', text: 'Wiederholen' },
];
const WAHL: Kuerzel = { tasten: 'V', text: 'Auswählen' };
const HAND: Kuerzel = { tasten: 'H', text: 'Ansicht verschieben' };

/** Je Ansicht der Arbeitsfläche (`Ansicht.art`, bei Werkzeugen die Dokumentart) und des Spieltischs (`tisch…`) */
export const KUERZEL: Record<string, { name: string; liste: Kuerzel[] }> = {
  leer: { name: 'Startseite', liste: [NEU, ...LEISTE] },
  card: { name: 'Karte', liste: [{ tasten: 'E', text: 'Karte bearbeiten' }, NEU, ...LEISTE] },
  bearbeiten: {
    name: 'Karte bearbeiten',
    liste: [
      { tasten: 'Strg+S', text: 'Speichern' },
      { tasten: 'Esc', text: 'Abbrechen' },
      { tasten: '@', text: 'Karte verlinken (im Text)' },
      { tasten: '/', text: 'Block einfügen (im Text)' },
    ],
  },
  beziehungsbaum: { name: 'Beziehungsbaum', liste: [WAHL, HAND, { tasten: 'P', text: 'Person hinzufügen' }, { tasten: 'C', text: 'Verbinden' }, LOESCHEN, ABWAHL] },
  zeitstrahl: { name: 'Zeitstrahl', liste: [WAHL, HAND, LOESCHEN, ABWAHL] },
  bildkarte: { name: 'Bildkarte', liste: [WAHL, HAND, { tasten: 'P', text: 'Pin setzen' }, { tasten: 'Z', text: 'Zone zeichnen' }, { tasten: 'Enter', text: 'Zone schließen' }, LOESCHEN, ABWAHL] },
  leinwand: {
    name: 'Leinwand',
    liste: [
      WAHL,
      HAND,
      { tasten: 'P', text: 'Stift' },
      { tasten: 'N', text: 'Notizzettel' },
      { tasten: 'T', text: 'Text' },
      { tasten: 'R', text: 'Rechteck' },
      { tasten: 'O', text: 'Ellipse' },
      { tasten: 'D', text: 'Raute' },
      { tasten: 'A', text: 'Pfeil' },
      { tasten: 'F', text: 'Rahmen' },
      { tasten: 'I', text: 'Bild' },
      { tasten: 'K', text: 'Karte einfügen' },
      ...ZURUECK,
      { tasten: 'Strg+D', text: 'Duplizieren' },
      LOESCHEN,
    ],
  },
  notizen: { name: 'Notizen', liste: [{ tasten: 'Strg+Enter', text: 'Notiz hinzufügen' }] },
  kartenmaler: {
    name: 'Kartenmaler',
    liste: [
      WAHL,
      HAND,
      { tasten: 'B', text: 'Gelände malen' },
      { tasten: 'E', text: 'Radierer' },
      { tasten: 'G', text: 'Fläche füllen' },
      { tasten: 'F', text: 'Fluss' },
      { tasten: 'W', text: 'Weg' },
      { tasten: 'P', text: 'Pin' },
      { tasten: 'R', text: 'Region' },
      { tasten: 'T', text: 'Beschriftung' },
      { tasten: 'Z', text: 'Reisezeit' },
      { tasten: '[ / ]', text: 'Pinsel kleiner / größer' },
      ...ZURUECK,
      LOESCHEN,
    ],
  },
  gefechtskarte: {
    name: 'Gefechtskarte',
    liste: [
      WAHL,
      HAND,
      { tasten: 'M', text: 'Entfernung messen' },
      { tasten: 'F', text: 'Zauberfläche' },
      { tasten: 'W', text: 'Mauern' },
      { tasten: 'B', text: 'Boden malen' },
      { tasten: 'R', text: 'Drehen' },
      { tasten: '+ / -', text: 'Größer / kleiner' },
      { tasten: 'Bild↑ / Bild↓', text: 'Stockwerk wechseln' },
      ...ZURUECK,
      { tasten: 'Strg+D', text: 'Duplizieren' },
      LOESCHEN,
      ABWAHL,
    ],
  },
  graph: { name: 'Welt-Graph', liste: [{ tasten: 'Esc', text: 'Fokus aufheben' }, NEU] },
  tischGefecht: {
    name: 'Gefechtskarte',
    liste: [
      { tasten: 'Bild↑ / Bild↓', text: 'Stockwerk wechseln' },
      { tasten: 'Leertaste', text: 'Beim Messen: Wegpunkt setzen' },
      { tasten: 'Esc', text: 'Messen abbrechen' },
    ],
  },
  tischBuch: { name: 'Rückblicke', liste: [{ tasten: '→ / ←', text: 'Blättern' }] },
};

/** Kürzel der offenen Ansicht (`null`, wenn sie keine eigenen hat) und die, die überall gelten */
export const kuerzelFuer = (ansicht: string) => ({ hier: KUERZEL[ansicht] ?? null, ueberall: [PALETTE] });
