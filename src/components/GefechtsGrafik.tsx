// Kartengrafik der Gefechtskarte (P21): Bodentexturen und gemalte Bodenkacheln, Schatten, Mauerstein –
// als reines SVG (Editor, PNG-Export, Vorschau). Dazu das Werkzeug „Boden malen“ der Spielleitung.
// Muster und Verläufe liegen je SVG in eigenen <defs> (IDs per useId), weil ein verstecktes Export-SVG
// seine Muster sonst nicht findet.
import { createContext, useContext, useMemo, useRef, useState } from 'react';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { hexAusSchluessel, hexPfad, hexSchluessel, imRaster, pixelZuHex, umkreis } from '../hex';
import type { Punkt } from '../hex';
import { FELD_PX, LAYOUT, kartenPixel } from '../gefechtskarte';
import type { GefechtsDaten } from '../gefechtskarte';
import { BODEN_ARTEN, KACHEL, bodenArtAusFarbe, bodenInfo, bodenMuster, mauerMusterInhalt } from '../bodenkacheln';
import type { BodenArt } from '../bodenkacheln';
import type { GrafikStufe } from '../grafik';
import '../styles/gefechtsgrafik.css';

export interface GkGrafikWert {
  stufe: GrafikStufe;
  /** Vorsilbe der IDs in den <defs> dieses SVG */
  id: string;
}
export const GkGrafik = createContext<GkGrafikWert>({ stufe: 'niedrig', id: '' });
export const useGkGrafik = () => useContext(GkGrafik);
export const fein = (g: GkGrafikWert) => g.stufe !== 'niedrig' && !!g.id;

/** Deckkraft des Hexrasters: gespeichert oder nach Stufe (niedrig wie früher 0,28; sonst dezenter) */
export const rasterDeckkraft = (d: Pick<GefechtsDaten, 'rasterDeckkraft'>, stufe: GrafikStufe) => d.rasterDeckkraft ?? (stufe === 'niedrig' ? 0.28 : 0.2);

/** Welche Bodenarten die Karte braucht (Grund + gemalte Kacheln) */
function benutzteArten(d: GefechtsDaten): BodenArt[] {
  const s = new Set<BodenArt>();
  const grund = bodenArtAusFarbe(d.boden);
  if (grund && grund !== 'pergament') s.add(grund);
  for (const a of Object.values(d.bodenKacheln)) if (a !== 'pergament') s.add(a);
  return [...s];
}

/** <defs> der Kartengrafik: Bodenmuster, Mauerstein, weicher Schatten, rauer Rand (nur „hoch“) */
export function GkGrafikDefs({ d }: { d: GefechtsDaten }) {
  const g = useGkGrafik();
  const arten = useMemo(() => benutzteArten(d), [d.boden, d.bodenKacheln]);
  if (!fein(g)) return null;
  return (
    <defs>
      {arten.map((a) => (
        <pattern key={a} id={`${g.id}-b-${a}`} patternUnits="userSpaceOnUse" width={KACHEL} height={KACHEL} dangerouslySetInnerHTML={{ __html: bodenMuster(a) }} />
      ))}
      <pattern
        id={`${g.id}-mauer`}
        patternUnits="userSpaceOnUse"
        width={KACHEL}
        height={KACHEL}
        patternTransform="scale(0.5)"
        dangerouslySetInnerHTML={{ __html: mauerStein() }}
      />
      <radialGradient id={`${g.id}-schatten`}>
        <stop offset="0.55" stopColor="#000" stopOpacity="0.42" />
        <stop offset="1" stopColor="#000" stopOpacity="0" />
      </radialGradient>
      {g.stufe === 'hoch' && (
        <>
          <filter id={`${g.id}-rau`} x="-5%" y="-5%" width="110%" height="110%">
            <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="2" seed="7" result="r" />
            <feDisplacementMap in="SourceGraphic" in2="r" scale="7" xChannelSelector="R" yChannelSelector="G" />
          </filter>
          <filter id={`${g.id}-moebel`} x="-30%" y="-30%" width="160%" height="160%">
            <feDropShadow dx="2.5" dy="3.5" stdDeviation="2.2" floodColor="#000" floodOpacity="0.3" />
          </filter>
        </>
      )}
    </defs>
  );
}
let mauerSteinText = '';
const mauerStein = () => (mauerSteinText ||= mauerMusterInhalt());

/** Füllung einer Bodenart: Muster (mittel/hoch) oder Grundfarbe */
const fuellung = (g: GkGrafikWert, art: BodenArt | undefined, farbe: string) =>
  fein(g) && art && art !== 'pergament' ? `url(#${g.id}-b-${art})` : farbe;

/** Grundboden und gemalte Bodenkacheln */
export function BodenSvg({ d }: { d: GefechtsDaten }) {
  const g = useGkGrafik();
  const { b, h } = kartenPixel(d);
  const grund = bodenArtAusFarbe(d.boden);
  const pfade = useMemo(() => {
    const je = new Map<BodenArt, string>();
    for (const [k, a] of Object.entries(d.bodenKacheln)) {
      const hx = hexAusSchluessel(k);
      if (!imRaster(hx, d.breite, d.hoehe)) continue;
      je.set(a, (je.get(a) ?? '') + hexPfad(hx, LAYOUT));
    }
    return [...je.entries()];
  }, [d.bodenKacheln, d.breite, d.hoehe]);
  const rau = g.stufe === 'hoch' && fein(g);
  return (
    <g className="gk-boden" pointerEvents="none">
      {/* Obere Ebenen (P12) ohne Grundboden: darunter scheint die Ebene darunter durch */}
      {d.boden && <rect className="gk-papier" width={r1(b)} height={r1(h)} fill={fuellung(g, grund, d.boden)} />}
      {pfade.length > 0 && (
        // Der weiche Saum darf nicht über den Kartenrand hinausragen (sonst lugt er unter dem Nebel hervor)
        <g clipPath={`url(#${g.id}-rand)`}>
        <clipPath id={`${g.id}-rand`}>
          <rect width={r1(b)} height={r1(h)} />
        </clipPath>
        <g filter={rau ? `url(#${g.id}-rau)` : undefined}>
          {pfade.map(([a, p]) => {
            const f = fuellung(g, a, bodenInfo(a)?.farbe ?? '#ccc');
            return (
              <g key={a}>
                {/* Weicher Rand: dieselbe Füllung als halb durchsichtiger Saum über die Feldgrenze */}
                {fein(g) && <path d={p} fill="none" stroke={f} strokeWidth={7} strokeOpacity={0.55} strokeLinejoin="round" />}
                <path d={p} fill={f} stroke={f} strokeWidth={1.2} strokeLinejoin="round" />
                {a === 'wasser' && fein(g) && <path d={p} fill="none" stroke="#2c5468" strokeOpacity={0.18} strokeWidth={3} strokeLinejoin="round" />}
              </g>
            );
          })}
        </g>
        </g>
      )}
    </g>
  );
}

/** Weicher Schatten unter Figuren und Gegnern (Licht von links oben) */
export function SchattenSvg({ r, x = 0, y = 0 }: { r: number; x?: number; y?: number }) {
  const g = useGkGrafik();
  if (!fein(g)) return null;
  return <ellipse cx={r1(x + r * 0.12)} cy={r1(y + r * 0.2)} rx={r1(r * 1.12)} ry={r1(r * 1.06)} fill={`url(#${g.id}-schatten)`} pointerEvents="none" />;
}

// ---------- Werkzeug „Boden malen“ ----------

/** Radierer: entfernt gemalte Kacheln (zeigt den Grundboden) */
export const RADIERER = 'weg';

interface Optionen {
  daten: GefechtsDaten;
  aktiv: boolean;
  setDaten: Dispatch<SetStateAction<GefechtsDaten>>;
  merken: () => void;
  maus: Punkt | null;
  inv: number;
  onSchliessen: () => void;
}

export function useBodenWerkzeug(o: Optionen) {
  const [art, setArt] = useState<BodenArt | typeof RADIERER>('stein');
  const [pinsel, setPinsel] = useState(0);
  /** Letzter Malpunkt, solange gemalt wird */
  const malt = useRef<Punkt | null>(null);

  const felderBei = (pt: Punkt) => umkreis(pixelZuHex(pt, LAYOUT), pinsel).filter((h) => imRaster(h, o.daten.breite, o.daten.hoehe));
  const malen = (pt: Punkt) => {
    // Zwischen zwei Zeigerpunkten in kleinen Schritten malen, damit schnelle Striche keine Lücken lassen
    const von = malt.current ?? pt;
    const schritte = Math.max(1, Math.ceil(Math.hypot(pt.x - von.x, pt.y - von.y) / (FELD_PX * 0.4)));
    const felder = new Map<string, ReturnType<typeof pixelZuHex>>();
    for (let i = 1; i <= schritte; i++) {
      const t = i / schritte;
      for (const h of felderBei({ x: von.x + (pt.x - von.x) * t, y: von.y + (pt.y - von.y) * t })) felder.set(hexSchluessel(h), h);
    }
    malt.current = pt;
    o.setDaten((d) => {
      let neu: Record<string, BodenArt> | null = null;
      for (const k of felder.keys()) {
        const alt = d.bodenKacheln[k];
        if (art === RADIERER ? alt === undefined : alt === art) continue;
        neu ??= { ...d.bodenKacheln };
        if (art === RADIERER) delete neu[k];
        else neu[k] = art;
      }
      return neu ? { ...d, bodenKacheln: neu } : d;
    });
  };
  const runter = (e: React.PointerEvent, pt: Punkt) => {
    if (!o.aktiv || e.button !== 0) return false;
    o.merken();
    malt.current = pt;
    malen(pt);
    return true;
  };
  const bewegen = (pt: Punkt) => {
    if (!o.aktiv || !malt.current) return false;
    malen(pt);
    return true;
  };
  const loslassen = () => {
    if (!malt.current) return false;
    malt.current = null;
    return true;
  };

  const vorschau: ReactNode =
    o.aktiv && o.maus ? (
      <path
        className="gk-boden-pinsel"
        d={felderBei(o.maus)
          .map((h) => hexPfad(h, LAYOUT))
          .join('')}
        strokeWidth={2 * o.inv}
        pointerEvents="none"
      />
    ) : null;

  const anzahl = Object.keys(o.daten.bodenKacheln).length;
  const panel: ReactNode = o.aktiv ? (
    <aside className="gk-panel gk-boden-panel" onPointerDown={(e) => e.stopPropagation()}>
      <div className="gk-panel-kopf">
        <h3>Boden malen</h3>
        <button onClick={o.onSchliessen} title="Werkzeug beenden (Esc)">
          ✕
        </button>
      </div>
      <div className="gk-boden-arten">
        {BODEN_ARTEN.filter((b) => b.id !== 'pergament').map((b) => (
          <button key={b.id} className={art === b.id ? 'aktiv' : ''} onClick={() => setArt(b.id)} title={b.name}>
            <BodenProbe art={b.id} />
            <span>{b.name}</span>
          </button>
        ))}
        <button className={art === RADIERER ? 'aktiv' : ''} onClick={() => setArt(RADIERER)} title="Gemalte Felder entfernen (Grundboden bleibt)">
          <span className="gk-boden-probe gk-boden-radierer">⌫</span>
          <span>Radierer</span>
        </button>
      </div>
      <div className="gk-zeile gk-boden-pinselwahl">
        {[0, 1, 2].map((n) => (
          <button key={n} className={pinsel === n ? 'aktiv' : ''} onClick={() => setPinsel(n)} title={`${[1, 7, 19][n]} Feld${n ? 'er' : ''}`}>
            {['● 1 Feld', '⬢ 7', '⬢ 19'][n]}
          </button>
        ))}
      </div>
      <p className="leise gk-klein">Klicken oder ziehen malt Felder · Grundboden unter „Karte“ · {anzahl} gemalte Felder</p>
      {anzahl > 0 && (
        <button
          onClick={() => {
            o.merken();
            o.setDaten((d) => ({ ...d, bodenKacheln: {} }));
          }}
        >
          Alle gemalten Felder entfernen
        </button>
      )}
    </aside>
  ) : null;

  return { runter, bewegen, loslassen, vorschau, panel };
}

/** Kleine Probe eines Bodens (für Paletten) als eigenständiges SVG */
export function BodenProbe({ art }: { art: BodenArt }) {
  const url = useMemo(() => {
    const info = bodenInfo(art);
    const inhalt = bodenMuster(art) || `<rect width="${KACHEL}" height="${KACHEL}" fill="${info?.farbe ?? '#ccc'}"/>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60">${inhalt}</svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }, [art]);
  return <img className="gk-boden-probe" src={url} alt="" draggable={false} />;
}

const r1 = (v: number) => Math.round(v * 10) / 10;
