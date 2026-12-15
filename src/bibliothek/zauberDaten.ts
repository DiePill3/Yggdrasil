// Alle Zauber der Bibliothek (P8). Wird nur über `ladeZauber()` (index.ts) nachgeladen → eigener Chunk.
import type { BibZauber } from './typen';

const teile = import.meta.glob<BibZauber[]>('./zauber/*.json', { eager: true, import: 'default' });

export const ZAUBER: BibZauber[] = Object.values(teile)
  .flat()
  .sort((a, b) => a.name.localeCompare(b.name, 'de'));
