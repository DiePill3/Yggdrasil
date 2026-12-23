export type Typ =
  | 'charakter'
  | 'oekologie'
  | 'ereignis'
  | 'fraktion'
  | 'gegenstand'
  | 'ort'
  | 'ueberlieferung'
  | 'spezies'
  | 'notiz';

export type EigenschaftArt = 'text' | 'zahl' | 'auswahl' | 'datum' | 'verweis';

export interface Eigenschaft {
  name: string;
  art: EigenschaftArt;
  /** Text bei text/zahl/datum/auswahl, Liste von Kartennamen bei verweis */
  wert?: string | string[];
  /** Mögliche Werte bei „auswahl“ */
  optionen?: string[];
  /** Nur Karten dieses Typs vorschlagen (bei „verweis“) */
  verweisTyp?: Typ | '';
}

export interface Beziehung {
  art: string;
  zu: string;
}

export interface Meta {
  titel: string;
  typ: Typ;
  untertyp?: string;
  tags?: string[];
  aliase?: string[];
  bild?: string;
  eigenschaften?: Eigenschaft[];
  /** Abschnitte (nach Titel), die nur halb so breit sind und nebeneinander stehen */
  halb?: string[];
  /** Hinweistexte für leere Abschnitte (nach Titel) */
  hinweise?: Record<string, string>;
  verknuepfungen?: string[];
  beziehungen?: Beziehung[];
  [feld: string]: unknown;
}

export interface Card {
  id: string;
  ordner: string;
  meta: Meta;
  text: string;
}

export type DokArt = 'beziehungsbaum' | 'zeitstrahl' | 'bildkarte' | 'leinwand' | 'notizen' | 'charakterbogen5e' | 'wertblock5e' | 'kartenmaler' | 'gefechtskarte' | 'zufallstabelle' | 'gruppenkasse' | 'questboard';

/** Ein Werkzeug-Dokument (Beziehungsbaum, später Zeitstrahl, Landkarte, Leinwand …) */
export interface Dokument {
  id: string;
  ordner: string;
  art: DokArt;
  titel: string;
  daten: unknown;
  /** Oben in der Seitenleiste und auf der Startseite */
  angeheftet?: boolean;
  /** Nicht im Wiki zeigen */
  verborgen?: boolean;
}

export const DOK_ARTEN: Record<DokArt, { label: string; icon: string }> = {
  beziehungsbaum: { label: 'Beziehungsbaum', icon: '🌳' },
  zeitstrahl: { label: 'Zeitstrahl', icon: '⏳' },
  bildkarte: { label: 'Bildkarte', icon: '🗺️' },
  leinwand: { label: 'Leinwand', icon: '🎨' },
  notizen: { label: 'Notizen', icon: '🗒️' },
  charakterbogen5e: { label: '5e Charakterbogen', icon: '🧙' },
  wertblock5e: { label: '5e Wertblock', icon: '🐉' },
  kartenmaler: { label: 'Kartenmaler', icon: '🖌️' },
  gefechtskarte: { label: 'Gefechtskarte', icon: '⚔️' },
  zufallstabelle: { label: 'Zufallstabelle', icon: '📜' },
  gruppenkasse: { label: 'Gruppenkasse', icon: '💰' },
  questboard: { label: 'Questboard', icon: '🧭' },
};

/** Eingeladener Spieler einer Welt (Datei .spieler.json, nur die Spielleitung sieht die Liste) */
export interface Spieler {
  id: string;
  name: string;
  /** Geheimer Teil des Einladungslinks #/spiel/<Welt>?s=<schluessel> */
  schluessel: string;
  /** Karten- oder Dok-ID des eigenen Charakters */
  charakter?: string;
  /** P18: bis wann (ms) sich mit dem Einladungslink neu anmelden lässt; fehlt = unbegrenzt */
  linkBis?: number;
  /** P18: Link gesperrt – Anmeldung abgelehnt, laufende Sitzung beendet */
  gesperrt?: boolean;
}

export interface Welt {
  /** Angezeigter Name (P23); die Kennung der Welt kann davon abweichen */
  name?: string;
  /** Nur Spielleitung: eigenes Recht an der Welt */
  recht?: 'besitzer' | 'mitleitung' | 'alle';
  ordner: string[];
  cards: Card[];
  dokumente: Dokument[];
}

export interface TypInfo {
  label: string;
  icon: string;
  untertypen: string[];
}

export const TYPEN: Record<Typ, TypInfo> = {
  charakter: {
    label: 'Charakter',
    icon: '👤',
    untertypen: ['Held', 'Bösewicht', 'Magier', 'Gottheit', 'Titan', 'Bürger', 'Rebell', 'Amtsträger', 'Überlebender', 'Jäger', 'Heiler'],
  },
  oekologie: { label: 'Ökologie', icon: '🌿', untertypen: ['Pflanze', 'Tier', 'Biom', 'Pilz', 'Mineral'] },
  ereignis: { label: 'Ereignis', icon: '📅', untertypen: ['Schlacht', 'Fest', 'Katastrophe', 'Entdeckung', 'Vertrag', 'Sitzung', 'Quest'] },
  fraktion: {
    label: 'Fraktion',
    icon: '🛡️',
    untertypen: ['Handelshaus', 'Gilde', 'Kult', 'Orden', 'Adelshaus', 'Armee', 'Bande', 'Stadtwache'],
  },
  gegenstand: { label: 'Gegenstand', icon: '🗝️', untertypen: ['Waffe', 'Rüstung', 'Artefakt', 'Buch', 'Schmuck', 'Werkzeug', 'Schatz'] },
  ort: {
    label: 'Ort',
    icon: '📍',
    untertypen: ['Kontinent', 'Region', 'Stadt', 'Dorf', 'Gebäude', 'Taverne', 'Tempel', 'Dungeon', 'Wildnis', 'Gewässer', 'Ebene'],
  },
  ueberlieferung: { label: 'Überlieferung', icon: '📖', untertypen: ['Legende', 'Geschichte', 'Religion', 'Magie', 'Wissen', 'Prophezeiung'] },
  spezies: { label: 'Spezies', icon: '✨', untertypen: ['Volk', 'Kreatur', 'Monster', 'Geist'] },
  notiz: { label: 'Notiz', icon: '📝', untertypen: [] },
};

export const EIGENSCHAFT_ARTEN: Record<EigenschaftArt, { label: string; icon: string }> = {
  text: { label: 'Text', icon: 'Aa' },
  zahl: { label: 'Zahl', icon: '#' },
  auswahl: { label: 'Auswahl', icon: '▾' },
  datum: { label: 'Datum', icon: '📅' },
  verweis: { label: 'Verweis auf Karte', icon: '🔗' },
};

export const typInfo = (t: string) => TYPEN[t as Typ] ?? TYPEN.notiz;
