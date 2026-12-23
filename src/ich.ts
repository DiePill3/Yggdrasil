// Wer ist in diesem Browser angemeldet, und wie heißen die Welten? (P23)
// Gefüllt von main.tsx bzw. api.ts, bevor die Oberfläche erscheint; wechselt das Konto, lädt main.tsx die Seite neu.
import type { WeltInfo, Zugang } from './api';

let aktuell: Zugang | null = null;
export const zugangMerken = (z: Zugang) => void (aktuell = z);
export const zugang = () => aktuell;

/** Benutzerkonto dieses Browsers oder undefined (Server ohne Konten, Spieler) */
export const meinKonto = () => aktuell?.konto;
/** Darf den Server verwalten (Internet-Assistent): Admin, ohne Konten jede Spielleitung */
export const istBetreiber = () => aktuell?.rolle !== 'spieler' && (!aktuell?.konten || !!aktuell.konto?.admin);

/** Kennung der Person: ändert sie sich, gehört der offene Stand jemand anderem */
export const personVon = (z: Zugang) => (z.konto ? 'k:' + z.konto.id : z.rolle === 'spieler' ? `s:${z.welt}/${z.id}` : (z.rolle ?? ''));

const namen = new Map<string, string>();
export const weltNamenMerken = (welten: Pick<WeltInfo, 'id' | 'name'>[]) => welten.forEach((w) => namen.set(w.id, w.name));
/** Angezeigter Name einer Welt; ihre Kennung (Ordner, Adresse) kann davon abweichen */
export const weltName = (id: string) => namen.get(id) ?? id;
