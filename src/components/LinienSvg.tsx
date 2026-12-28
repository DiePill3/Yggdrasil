// Flüsse und Wege des Kartenmalers (P32) als reines SVG – für Editor, PNG-Export, Vorschau und statischen Export.
import { memo, useMemo } from 'react';
import type { Verlauf } from '../kartenlinien';
import { linienSchichten } from '../linienstil';
import type { GrafikStufe } from '../grafik';

interface Props {
  /** Verläufe einer Ebene (stabile Liste, sonst wird neu gerechnet) */
  liste: Verlauf[];
  stufe: GrafikStufe;
  /** Wege auch im Wasser zeigen, weil keine Brücken gezeichnet werden */
  ueberWasser?: boolean;
  /** Mindestbreite in der Übersicht großer Karten (`fernBreite`), 0 = volle Grafik */
  fern?: number;
}

export const LinienSvg = memo(function LinienSvg({ liste, stufe, ueberWasser, fern = 0 }: Props) {
  const gruppen = useMemo(() => linienSchichten(liste, stufe, fern ? 'fern' : 'karte', ueberWasser, fern), [liste, stufe, ueberWasser, fern]);
  if (!gruppen.length) return null;
  return (
    <g pointerEvents="none" fill="none" strokeLinecap="round" strokeLinejoin="round">
      {gruppen.map((g, i) => (
        <g key={i} opacity={g.dm ? 0.55 : undefined}>
          {g.schichten.map((s, k) => (
            <path key={k} d={s.d} fill={s.fuellung} stroke={s.strich} strokeWidth={s.staerke} strokeDasharray={s.strichelung?.join(' ')} opacity={s.deckkraft} />
          ))}
        </g>
      ))}
    </g>
  );
});
