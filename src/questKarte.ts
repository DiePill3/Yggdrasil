// Neue Quest-Karte (P17) mit der Vorlage „Quest“; startet für Spieler verborgen und als Gerücht.
import type { Card } from './types';
import { EINGEBAUTE_VORLAGEN, vorlageAnwenden } from './vorlagen';
import { istQuest, statusSetzen } from './quests.mjs';

export function neueQuestKarte(cards: Card[], ordner?: string): Partial<Card> {
  const v = EINGEBAUTE_VORLAGEN.find((x) => x.id === 'quest')!;
  const r = vorlageAnwenden({ titel: '', typ: 'ereignis', untertyp: 'Quest', verborgen: true }, '', v);
  const vorbild = [...cards].reverse().find((c) => istQuest(c.meta));
  return { ordner: ordner ?? vorbild?.ordner ?? 'Quests', meta: statusSetzen(r.meta, 'Gerücht'), text: r.text };
}
