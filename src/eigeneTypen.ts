// Eigene Kartentypen pro Welt. Sie werden direkt in TYPEN eingetragen, damit alle Auswahllisten
// (Neue Karte, Editor, Typ-Filter) sie ohne weitere Änderungen anbieten.
import type { Typ, TypInfo } from './types';
import { TYPEN } from './types';

export interface EigenerTyp {
  id: string;
  label: string;
  icon: string;
  untertypen: string[];
}

const FESTE: Record<string, TypInfo> = { ...TYPEN };
const alle = TYPEN as Record<string, TypInfo>;

export const istFesterTyp = (id: string) => id in FESTE;

/** Ersetzt die eigenen Typen der vorher geladenen Welt durch die der aktuellen. */
export function typenAnwenden(liste: EigenerTyp[]) {
  for (const k of Object.keys(alle)) if (!istFesterTyp(k)) delete alle[k];
  for (const t of liste) {
    if (!t?.id || istFesterTyp(t.id)) continue;
    alle[t.id] = { label: t.label, icon: t.icon || '🔖', untertypen: t.untertypen ?? [] };
  }
}

/** Eigene Typen haben Schlüssel außerhalb des festen `Typ`-Unions; zur Weitergabe genügt ein Cast. */
export const alsTyp = (id: string) => id as Typ;
