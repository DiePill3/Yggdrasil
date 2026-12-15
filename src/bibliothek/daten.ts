// Alle Gegenstände der Bibliothek in einem Modul. Wird nur über `ladeGegenstaende()` (index.ts) nachgeladen
// und landet so in einem eigenen Chunk.
import type { BibGegenstand } from './typen';

const teile = import.meta.glob<BibGegenstand[]>('./gegenstaende/*.json', { eager: true, import: 'default' });

export const GEGENSTAENDE: BibGegenstand[] = Object.values(teile)
  .flat()
  .sort((a, b) => a.name.localeCompare(b.name, 'de'));
