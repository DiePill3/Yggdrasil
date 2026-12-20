// Figuren-Schnellmenü (P3): was an einer Figur bzw. einem Gegner-Marker auf der Gefechtskarte steht –
// Haltung als Randfarbe, Zustände als kleine Symbole am oberen Rand, Höhe als Plakette, TP-Balken darunter.
// Reines SVG (auch im PNG-Export und in der Vorschau). Die Gruppe trägt data-figur/data-stempel,
// damit Ziehen und Rechtsklick auf den Symbolen genauso wirken wie auf der Figur.
import type { Marken } from '../marken.mjs';
import { FELD_PX, grundGroesse } from '../gefechtskarte';
import type { GefechtsDaten, GkFigur, GkStempel } from '../gefechtskarte';
import { stempelArt } from '../stempel';
import type { KampfTeilnehmer } from '../kampf';
import { STUFEN_TEXT, tpAnteil } from '../kampf';
import { ERSCHOEPFT, HALTUNG_INFO, zustandInfo } from '../zustaende';
import type { ZustandInfo } from '../zustaende';

const r1 = (v: number) => Math.round(v * 10) / 10;

/** Ein Zustands-Symbol als Scheibe (für SVG-Karte und Menü-Knöpfe) */
export function ZustandScheibe({ z, x = 0, y = 0, r = 7, zahl }: { z: ZustandInfo; x?: number; y?: number; r?: number; zahl?: number }) {
  const k = r / 10.5;
  return (
    <g transform={`translate(${r1(x)},${r1(y)})`} className="fm-zustand">
      <title>{zahl ? `${z.name} (Stufe ${zahl})` : z.name}</title>
      <circle r={r} fill={z.farbe} stroke="#fffdf6" strokeWidth={1.2} />
      {zahl ? (
        <text y={r * 0.38} textAnchor="middle" fontSize={r * 1.15} fontWeight={700} fill="#fff" fontFamily="Georgia, serif">
          {zahl}
        </text>
      ) : (
        <g transform={`scale(${r1(k * 100) / 100})`} stroke="#fff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: z.svg }} />
      )}
    </g>
  );
}

/** Symbol als eigenständiges kleines SVG (Menü) */
export function ZustandIcon({ z, groesse = 22, zahl }: { z: ZustandInfo; groesse?: number; zahl?: number }) {
  return (
    <svg width={groesse} height={groesse} viewBox="-11 -11 22 22" aria-hidden>
      <ZustandScheibe z={z} r={10.5} zahl={zahl} />
    </svg>
  );
}

export const HOEHE_TEXT = (ft: number) => `${ft > 0 ? '↑' : '↓'} ${Math.abs(ft).toLocaleString('de-DE')} ft`;

interface Props {
  id: string;
  art: 'figur' | 'stempel';
  x: number;
  y: number;
  /** Radius der Figur bzw. des Markers */
  r: number;
  marken?: Marken;
  /** Kampfteilnehmer (TP oder, bei Spielern, die grobe Stufe) */
  tp?: Pick<KampfTeilnehmer, 'tp' | 'tpMax' | 'stufe'>;
  /** TP-Zahlen im Titel nennen (Spielleitung, eigene Figur) */
  zahlen?: boolean;
  /** Abstand des TP-Balkens unter der Mitte (unter einem Namen); fehlt = knapp unter dem Rand */
  balkenY?: number;
}

export default function MarkenSvg({ id, art, x, y, r, marken: m, tp, zahlen, balkenY: unten }: Props) {
  const symbole: { z: ZustandInfo; zahl?: number }[] = [
    ...(m?.zustaende ?? []).flatMap((zid) => {
      const z = zustandInfo(zid);
      return z ? [{ z }] : [];
    }),
    ...(m?.erschoepfung ? [{ z: ERSCHOEPFT, zahl: m.erschoepfung }] : []),
  ];
  const anteil = tp ? tpAnteil(tp) : undefined;
  if (!symbole.length && !m?.hoehe && !m?.haltung && anteil === undefined) return null;

  // Symbole auf einem Bogen um die Spitze (zwischen 200° und 340°); was nicht passt, zählt „+n“
  const ir = Math.max(6, Math.min(9, r * 0.3));
  const bogenR = r + 1;
  const schritt = (2 * ir + 1.5) / bogenR;
  const start = (200 * Math.PI) / 180;
  const ende = (340 * Math.PI) / 180 + 0.0001;
  const platz = Math.max(1, Math.floor((ende - start) / schritt) + 1);
  const zeigen = symbole.length > platz ? symbole.slice(0, platz - 1) : symbole;
  const rest = symbole.length - zeigen.length;
  const anfang = 1.5 * Math.PI - ((zeigen.length + (rest > 0 ? 1 : 0) - 1) / 2) * schritt;
  const lage = (i: number) => ({ x: bogenR * Math.cos(anfang + i * schritt), y: bogenR * Math.sin(anfang + i * schritt) });

  const haltung = m?.haltung ? HALTUNG_INFO[m.haltung] : undefined;
  const balkenB = Math.max(30, 2 * r * 0.9);
  const balkenY = unten ?? r + 5;
  const farbe = anteil === undefined ? '' : anteil > 0.5 ? '#3f9a3a' : anteil > 0 ? '#d08a1c' : '#b23a2e';
  const tpTitel = tp
    ? zahlen && tp.tp !== undefined
      ? `TP ${tp.tp}${tp.tpMax ? ' / ' + tp.tpMax : ''}`
      : tp.stufe
        ? STUFEN_TEXT[tp.stufe]
        : ''
    : '';
  const daten = art === 'figur' ? { 'data-figur': id } : { 'data-stempel': id };

  return (
    <g transform={`translate(${r1(x)},${r1(y)})`} className="fm-marken" {...daten}>
      {haltung && (
        <g pointerEvents="none">
          <title>{haltung.name}</title>
          <circle r={r1(r + 3)} fill="none" stroke="#fffdf6" strokeWidth={7} />
          <circle r={r1(r + 3)} fill="none" stroke={haltung.farbe} strokeWidth={4} />
        </g>
      )}
      {anteil !== undefined && (
        <g transform={`translate(${r1(-balkenB / 2)},${r1(balkenY)})`} className="fm-tp">
          <title>{tpTitel}</title>
          <rect width={r1(balkenB)} height={5} rx={2.5} fill="#2a2622" fillOpacity={0.75} stroke="#fffdf6" strokeWidth={1} />
          {anteil > 0 && <rect x={1} y={1} width={r1(Math.max(2, (balkenB - 2) * anteil))} height={3} rx={1.5} fill={farbe} />}
        </g>
      )}
      {zeigen.map((s, i) => {
        const p = lage(i);
        return <ZustandScheibe key={s.z.id} z={s.z} x={p.x} y={p.y} r={ir} zahl={s.zahl} />;
      })}
      {rest > 0 && (
        <g transform={`translate(${r1(lage(zeigen.length).x)},${r1(lage(zeigen.length).y)})`}>
          <title>{symbole.slice(zeigen.length).map((s) => s.z.name).join(', ')}</title>
          <circle r={ir} fill="#2a2622" stroke="#fffdf6" strokeWidth={1.2} />
          <text y={ir * 0.36} textAnchor="middle" fontSize={ir} fontWeight={700} fill="#fff">
            +{rest}
          </text>
        </g>
      )}
      {!!m?.hoehe && (
        <g transform={`translate(${r1(r * 0.62)},${r1(r * 0.62)})`} className="fm-hoehe">
          <title>{`Höhe ${m.hoehe} ft`}</title>
          <rect x={-2} y={-8} width={HOEHE_TEXT(m.hoehe).length * 5.6 + 4} height={13} rx={6.5} fill="#1f4f7a" stroke="#fffdf6" strokeWidth={1.2} />
          <text x={HOEHE_TEXT(m.hoehe).length * 2.8} y={2} textAnchor="middle" fontSize={9.5} fontWeight={700} fill="#fff" fontFamily="system-ui, sans-serif">
            {HOEHE_TEXT(m.hoehe)}
          </text>
        </g>
      )}
    </g>
  );
}

/** Radius einer Figur bzw. eines Stempels auf der Karte (wie der Ring der Kampfleiste, ohne Abstand) */
export const figurRadius = (f: Pick<GkFigur, 'groesse'>) => f.groesse * FELD_PX * 0.43;
export const stempelRadius = (s: GkStempel, d: Pick<GefechtsDaten, 'eigene'>) => {
  const g = grundGroesse(s, d.eigene);
  return (Math.max(g.b, g.h) * FELD_PX * s.skala) / 2;
};

/** TP-Balken unter einem Stempel: unter dem Namen, wenn der unter dem Stempel steht (wie in StempelSvg) */
function stempelBalkenY(s: GkStempel, d: Pick<GefechtsDaten, 'eigene'>) {
  const g = grundGroesse(s, d.eigene);
  const r = stempelRadius(s, d);
  const innen = stempelArt(s.art)?.gruppe === 'gegner' && !!s.name && s.name.length <= 3;
  if (!s.name || innen) return r + 5;
  const schrift = Math.max(9, Math.min(g.b, g.h) * FELD_PX * s.skala * 0.22);
  return r + schrift * 1.35 + 2;
}

/** Alle Marken der gezeigten Figuren und Stempel (Editor, Spieltisch, PNG, Vorschau) */
export function MarkenEbene({ d, figuren, stempel }: { d: GefechtsDaten; figuren: GkFigur[]; stempel: GkStempel[] }) {
  const tn = new Map((d.kampf?.teilnehmer ?? []).map((t) => [t.id, t]));
  const marken = d.marken ?? {};
  return (
    <>
      {stempel
        .filter((s) => marken[s.id] || tn.has(s.id))
        .map((s) => (
          <MarkenSvg key={s.id} id={s.id} art="stempel" x={s.x} y={s.y} r={stempelRadius(s, d)} marken={marken[s.id]} tp={tn.get(s.id)} zahlen balkenY={stempelBalkenY(s, d)} />
        ))}
      {figuren
        .filter((f) => marken[f.id] || tn.has(f.id))
        .map((f) => (
          <MarkenSvg key={f.id} id={f.id} art="figur" x={f.x} y={f.y} r={figurRadius(f)} marken={marken[f.id]} tp={tn.get(f.id)} zahlen balkenY={figurRadius(f) + 17} />
        ))}
    </>
  );
}
