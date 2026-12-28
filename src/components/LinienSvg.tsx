// Flüsse und Wege des Kartenmalers (P32) als reines SVG – für Editor, PNG-Export, Vorschau und statischen Export.
import { memo, useMemo } from 'react';
import type { Verlauf } from '../kartenlinien';
import { linienSchichten } from '../linienstil';
import type { GrafikStufe } from '../grafik';

interface Props {
  /** Verläufe einer Ebene (stabile Liste, sonst wird neu gerechnet) */
  liste: Verlauf[];
  stufe: GrafikStufe;
  /** Eindeutig je Seite und Ebene, für die Verläufe an den Mündungen */
  id: string;
  /** Wege auch im Wasser zeigen, weil keine Brücken gezeichnet werden */
  ueberWasser?: boolean;
  /** Mindestbreite in der Übersicht großer Karten (`fernBreite`), 0 = volle Grafik */
  fern?: number;
}

export const LinienSvg = memo(function LinienSvg({ liste, stufe, id, ueberWasser, fern = 0 }: Props) {
  const gruppen = useMemo(() => linienSchichten(liste, stufe, fern ? 'fern' : 'karte', ueberWasser, fern), [liste, stufe, ueberWasser, fern]);
  if (!gruppen.length) return null;
  return (
    <g pointerEvents="none" fill="none" strokeLinecap="round" strokeLinejoin="round">
      {gruppen.map((g, i) => (
        <g key={i} opacity={g.dm ? 0.55 : undefined}>
          {g.schichten.map((s, k) => {
            const v = s.auslauf && `${id}-m${i}-${k}`;
            return (
              <g key={k}>
                {v && (
                  <linearGradient id={v} gradientUnits="userSpaceOnUse" {...rund(s.auslauf!)}>
                    <stop offset="0" stopColor={s.fuellung} />
                    <stop offset="0.4" stopColor={s.auslauf!.farbe} stopOpacity="0.47" />
                    <stop offset="1" stopColor={s.auslauf!.farbe} stopOpacity="0" />
                  </linearGradient>
                )}
                <path
                  d={s.d}
                  fill={v ? `url(#${v})` : s.fuellung}
                  stroke={s.strich}
                  strokeWidth={s.staerke}
                  strokeDasharray={s.strichelung?.join(' ')}
                  opacity={s.deckkraft}
                />
              </g>
            );
          })}
        </g>
      ))}
    </g>
  );
});

const r1 = (v: number) => Math.round(v * 10) / 10;
const rund = (a: { x0: number; y0: number; x1: number; y1: number }) => ({ x1: r1(a.x0), y1: r1(a.y0), x2: r1(a.x1), y2: r1(a.y1) });
