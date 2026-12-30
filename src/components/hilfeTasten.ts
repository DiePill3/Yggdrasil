import type { KeyboardEvent } from 'react';

/**
 * Hält einfache Tasten in Hilfe und Führung fest: Wer dort ein Kürzel ausprobiert, soll nicht unbemerkt das Werkzeug darunter
 * umschalten. Esc und Tab braucht `useDialog`, Strg-Kombinationen der Browser.
 */
export function tastenHalten(e: KeyboardEvent) {
  if (e.key !== 'Escape' && e.key !== 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) e.stopPropagation();
}
