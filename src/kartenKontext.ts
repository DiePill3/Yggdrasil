// Karten der Welt für Block-Vorschauen, die mehr als ihr eigenes Dokument brauchen (Questboard, P17).
// Arbeitsfläche: alle Karten; Wiki, Spieltisch und Export: schon gefiltert (sichtbarkeit.mjs).
import { createContext } from 'react';
import type { Card } from './types';

export const KartenKontext = createContext<Card[]>([]);
