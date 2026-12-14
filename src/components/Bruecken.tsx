// Brücken und Fähren des Kartenmalers (N9) als reines SVG – für Editor, PNG-Export und Vorschau.
import type { Bruecke } from '../kartenmaler';
import { ZELLE } from '../kartenmaler';

const HOLZ = '#c9a476';
const KANTE = '#5b3a1e';

/** Eine Brücke: Fahrbahn mit querliegenden Bohlen, zwei Geländer, an den Enden leicht aufgeweitet */
function Bruecke1({ b, opacity }: { b: Bruecke; opacity?: number }) {
  const Z = ZELLE;
  const L = b.laenge * Z;
  const w = b.breite;
  const h = L / 2;
  const g = w / 2 + 1; // Geländer knapp außerhalb der Fahrbahn
  const auf = Math.min(3, L * 0.12); // Aufweitung an den Enden
  const gel = `M${-h - auf} ${-g - auf}L${-h} ${-g}H${h}L${h + auf} ${-g - auf}M${-h - auf} ${g + auf}L${-h} ${g}H${h}L${h + auf} ${g + auf}`;
  return (
    <g transform={`translate(${b.x * Z} ${b.y * Z}) rotate(${(b.winkel * 180) / Math.PI})`} opacity={opacity}>
      <rect x={-h} y={-w / 2} width={L} height={w} fill={HOLZ} stroke={KANTE} strokeWidth={0.6} />
      {/* Bohlen quer zur Fahrtrichtung */}
      <line x1={-h} x2={h} y1={0} y2={0} stroke={KANTE} strokeOpacity={0.45} strokeWidth={w} strokeDasharray="0.8 2" />
      <path d={gel} fill="none" stroke="#fffdf9" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
      <path d={gel} fill="none" stroke={KANTE} strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

/** Fähre: gestrichelte Strecke über das Wasser, Anleger an beiden Enden */
function Faehre({ b, opacity }: { b: Bruecke; opacity?: number }) {
  const Z = ZELLE;
  const q = b.punkte ?? [];
  if (q.length < 4) return null;
  const pkt = q.map((v) => v * Z).join(' ');
  const n = q.length;
  return (
    <g opacity={opacity}>
      <polyline points={pkt} fill="none" stroke="#fffdf9" strokeOpacity={0.75} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />
      <polyline points={pkt} fill="none" stroke={KANTE} strokeWidth={1.6} strokeDasharray="6 4" strokeLinecap="round" strokeLinejoin="round" />
      {[0, n - 2].map((i) => (
        <circle key={i} cx={q[i] * Z} cy={q[i + 1] * Z} r={2.6} fill={HOLZ} stroke={KANTE} strokeWidth={1} />
      ))}
    </g>
  );
}

/** Alle Brücken und Fähren; `dm` macht „nur DM“-Einträge halb durchsichtig (Editor). */
export function BrueckenSvg({ liste, dm }: { liste: Bruecke[]; dm?: boolean }) {
  if (!liste.length) return null;
  return (
    <g className="km-bruecken">
      {liste.map((b, i) => {
        const opacity = dm && b.nurDm ? 0.55 : undefined;
        return b.faehre ? <Faehre key={i} b={b} opacity={opacity} /> : <Bruecke1 key={i} b={b} opacity={opacity} />;
      })}
    </g>
  );
}
