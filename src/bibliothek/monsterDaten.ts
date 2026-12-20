// Alle Monster und Tiere der Bibliothek (P8). Wird nur über `ladeMonster()` (index.ts) nachgeladen → eigener Chunk.
import type { BibMonster } from './typen';

const teile = import.meta.glob<BibMonster[]>('./monster/*.json', { eager: true, import: 'default' });

export const MONSTER: BibMonster[] = Object.values(teile)
  .flat()
  .sort((a, b) => a.name.localeCompare(b.name, 'de'));
