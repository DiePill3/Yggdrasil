// Reisezeit im Kartenmaler (P31): Strecke über Zwischenpunkte, Maßstab der Karte, Tempo und Stunden je Tag.
// Der Kartenmaler rechnet in Kilometern (`kmProZelle`), darum auch hier. Prüffälle: `npm run pruefen:kartenfein`.

export interface Reiseart {
  id: 'fuss' | 'pferd' | 'wagen' | 'schiff';
  name: string;
  symbol: string;
  /** km je Stunde auf ordentlichem Weg */
  tempo: number;
  /** Übliche Reisestunden je Tag; ein Schiff segelt auch nachts */
  stunden: number;
}
export const REISEARTEN: Reiseart[] = [
  { id: 'fuss', name: 'Zu Fuß', symbol: '🥾', tempo: 5, stunden: 8 },
  { id: 'pferd', name: 'Pferd', symbol: '🐎', tempo: 8, stunden: 8 },
  { id: 'wagen', name: 'Wagen', symbol: '🛒', tempo: 4, stunden: 8 },
  { id: 'schiff', name: 'Schiff', symbol: '⛵', tempo: 9, stunden: 24 },
];

type Punkt = { x: number; y: number };

/** Länge der Abschnitte zwischen den Punkten in km (Punkte in Zellen) */
export const abschnitteKm = (punkte: Punkt[], kmProZelle: number): number[] =>
  punkte.slice(1).map((p, i) => Math.hypot(p.x - punkte[i].x, p.y - punkte[i].y) * kmProZelle);

export interface Reisezeit {
  /** Reisestunden ohne Rast */
  stunden: number;
  /** Volle Reisetage und Rest, gerundet auf eine Genauigkeit, die zur Länge passt */
  tage: number;
  restMinuten: number;
}

/** null, wenn Tempo oder Stunden je Tag keine brauchbaren Zahlen sind */
export function reisezeit(km: number, tempo: number, stundenJeTag: number): Reisezeit | null {
  if (!(km >= 0) || !(tempo > 0) || !(stundenJeTag > 0) || stundenJeTag > 24 || !Number.isFinite(km / tempo)) return null;
  const stunden = km / tempo;
  const tag = stundenJeTag * 60;
  const roh = stunden * 60;
  const schritt = roh < 60 ? 1 : roh < tag ? 5 : 30;
  // Erst runden, dann teilen: sonst stünde da „1 Tag und 8 Stunden“ statt „2 Tage“
  let minuten = Math.round(roh / schritt) * schritt;
  if (roh > 0) minuten = Math.max(1, minuten);
  const tage = Math.floor(minuten / tag + 1e-9);
  return { stunden, tage, restMinuten: Math.max(0, Math.round(minuten - tage * tag)) };
}

const zahl = (v: number) => v.toLocaleString('de-DE');

/** „2 Tage 3 Std. 30 Min.“ */
export function zeitText(z: Reisezeit): string {
  const std = Math.floor(z.restMinuten / 60);
  const min = z.restMinuten % 60;
  const teile = [
    z.tage ? `${zahl(z.tage)} ${z.tage === 1 ? 'Tag' : 'Tage'}` : '',
    std ? `${std} Std.` : '',
    min ? `${min} Min.` : '',
  ].filter(Boolean);
  return teile.join(' ') || '0 Min.';
}

/** Kilometer mit so vielen Stellen, wie der Maßstab hergibt */
export const kmText = (km: number) => `${km.toLocaleString('de-DE', { maximumFractionDigits: km < 1 ? 2 : km < 100 ? 1 : 0 })} km`;
