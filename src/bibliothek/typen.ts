// Datenmodell der Bibliothek (P13, Grundlage für P8 Monster und Zauber).
// Inhalte aus dem SRD 5.2 in eigener deutscher Übersetzung; Begriffe siehe glossar.md, Quelle siehe quelle.ts.

/** Gemeinsamer Kern jedes Bibliothekseintrags (Gegenstand, später auch Monster und Zauber). */
export interface BibEintrag {
  /** Stabile ID: englischer Name als Slug (klein, ASCII, Bindestriche, „+“ → „plus“), z. B. „longsword“. */
  id: string;
  /** Deutscher Name (eigene Übersetzung) */
  name: string;
  /** Englischer Originalname aus dem SRD 5.2 – Alias für die Suche */
  en: string;
  /** Deutscher Beschreibungstext in Markdown (Absätze durch Leerzeile, Tabellen als Markdown-Tabelle) */
  text: string;
}

export type GegKategorie = 'waffe' | 'ruestung' | 'ausruestung' | 'werkzeug' | 'reittier' | 'fahrzeug' | 'paket' | 'magisch';

export type Seltenheit = 'gewöhnlich' | 'ungewöhnlich' | 'selten' | 'sehr selten' | 'legendär' | 'artefakt' | 'variiert';

/** Abweichende Ausführung eines Eintrags (Waffe +1/+2/+3, Trank-Stufen, Zauberschriftrolle je Grad …). */
export interface GegVariante {
  id: string;
  name: string;
  en: string;
  seltenheit?: Seltenheit;
  preis?: string | null;
  werte?: Record<string, string>;
}

export interface BibGegenstand extends BibEintrag {
  kategorie: GegKategorie;
  /** Gattung als Text, z. B. „Kriegswaffe (Nahkampf)“, „Wundersamer Gegenstand“, „Rüstung (beliebige mittelschwere)“ */
  art: string;
  seltenheit: Seltenheit;
  /** „15 GM“, „5 SP“; null = im SRD ohne Preis (magische Gegenstände: Richtwert aus der Seltenheit) */
  preis: string | null;
  /** Pfund wie im SRD; null = ohne Angabe */
  gewicht: number | null;
  /** Einstimmung: fehlt/leer = keine, „ja“ oder Bedingung wie „durch einen Zauberwirker“ */
  einstimmung?: string;
  /** Spielwerte mit deutschen Schlüsseln (Schaden, Eigenschaften, Meisterschaft, RK, Stärke, Heimlichkeit, …) */
  werte?: Record<string, string>;
  varianten?: GegVariante[];
  /** IDs nicht-magischer Grundgegenstände, auf denen der Gegenstand beruhen kann (magische Waffen/Rüstungen) */
  basis?: string[];
  /** Verbrauchsgegenstand (Trank, Schriftrolle, Munition): Richtpreis halbiert */
  verbrauch?: boolean;
}
