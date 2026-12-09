export type Typ = 'person' | 'ort' | 'gegenstand' | 'gruppe' | 'ereignis' | 'notiz';

export interface Beziehung {
  art: string;
  zu: string;
}

export interface Meta {
  titel: string;
  typ: Typ;
  tags?: string[];
  aliase?: string[];
  verknuepfungen?: string[];
  beziehungen?: Beziehung[];
  liegt_in?: string;
  besitzer?: string;
  datum?: string;
  [feld: string]: unknown;
}

export interface Card {
  id: string;
  ordner: string;
  meta: Meta;
  text: string;
}

export interface Welt {
  ordner: string[];
  cards: Card[];
}

export const TYPEN: Record<Typ, { label: string; icon: string }> = {
  person: { label: 'Person', icon: '👤' },
  ort: { label: 'Ort', icon: '📍' },
  gegenstand: { label: 'Gegenstand', icon: '🗝️' },
  gruppe: { label: 'Gruppe', icon: '🛡️' },
  ereignis: { label: 'Ereignis', icon: '📜' },
  notiz: { label: 'Notiz', icon: '📝' },
};
