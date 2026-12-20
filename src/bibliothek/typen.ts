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

// ---------------------------------------------------------------------------
// Zauber (P8). Felder so, dass P15 (Zielen auf der Gefechtskarte) sie direkt nutzen kann.
// ---------------------------------------------------------------------------

export type Schule = 'bannmagie' | 'beschwoerung' | 'erkenntnis' | 'verzauberung' | 'hervorrufung' | 'illusion' | 'nekromantie' | 'verwandlung';

export type ZauberKlasse = 'barde' | 'kleriker' | 'druide' | 'paladin' | 'waldlaeufer' | 'zauberer' | 'hexenmeister' | 'magier';

export type AttrKurz = 'st' | 'ge' | 'ko' | 'in' | 'we' | 'ch';

export type Schadensart =
  | 'saeure' | 'wucht' | 'kaelte' | 'feuer' | 'energie' | 'blitz' | 'nekrotisch' | 'stich' | 'gift' | 'psychisch' | 'gleissend' | 'hieb' | 'schall';

/** Flächenform; kegel/kugel/linie/wuerfel gibt es auch auf der Gefechtskarte (P4). */
export type FlaechenForm = 'kegel' | 'kugel' | 'linie' | 'wuerfel' | 'zylinder' | 'ausstrahlung';

export interface ZauberFlaeche {
  form: FlaechenForm;
  /** ft: Kegel-Länge, Kugel-/Zylinder-/Ausstrahlungs-Radius, Linien-Länge, Würfel-Kante */
  groesse: number;
  /** Linie: Breite in ft (sonst 5); Zylinder: Höhe in ft */
  breite?: number;
  hoehe?: number;
  /** selbst = am Zaubernden angesetzt (Kegel, Linie, Ausstrahlung), punkt = Punkt in Reichweite */
  ursprung: 'selbst' | 'punkt';
}

export interface ZauberSchaden {
  /** Würfel in deutscher Schreibweise, z. B. „8W6“, „1W10“, „4W4+4“ */
  wuerfel: string;
  art: Schadensart;
}

export interface BibZauber extends BibEintrag {
  /** 0 = Zaubertrick */
  grad: number;
  schule: Schule;
  klassen: ZauberKlasse[];
  ritual: boolean;
  /** Zeitaufwand als Text, z. B. „Aktion“, „Bonusaktion“, „Reaktion, wenn …“, „1 Minute“ */
  zeit: string;
  zeitArt: 'aktion' | 'bonusaktion' | 'reaktion' | 'laenger';
  /** Reichweite: ft = Zahl in `ft`; sonst selbst/berührung/sicht/unbegrenzt/meilen (Zahl in `meilen`)/speziell */
  reichweite: { art: 'ft' | 'selbst' | 'beruehrung' | 'sicht' | 'unbegrenzt' | 'meilen' | 'speziell'; ft?: number; meilen?: number };
  flaeche?: ZauberFlaeche;
  /** Anzahl Ziele bei Einzelzielen (z. B. 3 Geschosse); fehlt = keine Zielwahl (Fläche, selbst) */
  ziele?: number;
  /** Was gezielt wird */
  zielArt?: 'kreatur' | 'gegenstand' | 'kreatur-oder-gegenstand' | 'punkt' | 'selbst';
  angriff?: 'nah' | 'fern';
  rettungswurf?: AttrKurz;
  schaden?: ZauberSchaden[];
  /** Heilung als Würfel (Modifikator des Zauberattributs als „+Mod.“), z. B. „2W8+Mod.“ */
  heilung?: string;
  /** Höherer Grad/höhere Stufe: grad = je Grad über dem Grundgrad, stufe = Zaubertrick bei Stufe 5/11/17 */
  skalierung?: { art: 'grad' | 'stufe'; wuerfel?: string; ziele?: number; text: string };
  konzentration: boolean;
  /** Wirkungsdauer, z. B. „Sofort“, „bis zu 1 Minute“, „8 Stunden“ */
  dauer: string;
  komponenten: { v: boolean; g: boolean; m?: string; kosten?: number; verbraucht?: boolean };
}

// ---------------------------------------------------------------------------
// Monster (P8): Wertblock in der Form des 5e-Wertblocks (`src/dnd5e.ts`).
// ---------------------------------------------------------------------------

export type Groesse = 'winzig' | 'klein' | 'mittelgross' | 'gross' | 'riesig' | 'gigantisch';

export type KreaturTyp =
  | 'aberration' | 'tier' | 'himmlischer' | 'konstrukt' | 'drache' | 'elementar' | 'feenwesen' | 'unhold' | 'riese'
  | 'humanoide' | 'monstrositaet' | 'schlick' | 'pflanze' | 'untoter';

/** Angriff einer Aktion, maschinenlesbar (für Würfe und P15). Reichweiten in ft. */
export interface MonsterAngriff {
  art: 'nah' | 'fern' | 'nahfern';
  /** Trefferbonus wie im SRD */
  bonus: number;
  /** Nahkampf-Reichweite in ft */
  reichweite?: number;
  /** Fernkampf: normale und große Reichweite in ft */
  fern?: number;
  fernMax?: number;
  /** Schaden mit Durchschnitt wie im Wertblock, z. B. „13 (2W6 + 6) Hieb + 3 (1W6) Feuer“ */
  schaden?: string;
}

export interface MonsterEintrag {
  name: string;
  text: string;
  angriff?: MonsterAngriff;
}

export interface BibMonster extends BibEintrag {
  /** Für die Filter */
  typ: KreaturTyp;
  groessen: Groesse[];
  /** Abschnitt „Animals“ im SRD */
  tier?: boolean;
  /** Text wie im Wertblock: „Mittelgroß oder klein“, „Drache (chromatisch)“ */
  groesse: string;
  kreaturtyp: string;
  gesinnung: string;
  rk: number;
  rkText: string;
  tp: number;
  tpFormel: string;
  bewegung: string;
  /** Initiativebonus wie im SRD (kann über GE-Mod. liegen) */
  initiative: number;
  attribute: Record<AttrKurz, number>;
  rettungswuerfe: AttrKurz[];
  /** Fertigkeits-IDs wie in dnd5e.ts: 1 = geübt, 2 = Expertise */
  fertigkeiten: Record<string, 1 | 2>;
  anfaelligkeiten: string;
  resistenzen: string;
  immunitaeten: string;
  zustandsimmunitaeten: string;
  sinne: string;
  sprachen: string;
  hg: string;
  /** Ausrüstung (2024: „Gear“), z. B. „Kettenhemd, Langschwert“ */
  ausruestung?: string;
  merkmale: MonsterEintrag[];
  aktionen: MonsterEintrag[];
  bonusaktionen: MonsterEintrag[];
  reaktionen: MonsterEintrag[];
  legendaerAnzahl?: number;
  legendaerText?: string;
  legendaer: MonsterEintrag[];
}
