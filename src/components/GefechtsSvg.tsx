// Gefechtskarte (N7) als reines SVG – gemeinsam für Editor, PNG-Export und Vorschau (Wiki, Export, Spieltisch).
// Dazu Figuren, Lichtquellen und Nebel der Sicht (N10) sowie frei gezeichnete Mauern (P22).
import { useId, useMemo } from 'react';
import { hexPfad, hexSchluessel, rasterFelder } from '../hex';
import { EIGEN, FELD_PX, LAYOUT, grundGroesse, kartenPixel, zeichenFolge } from '../gefechtskarte';
import type { GefechtsDaten, GkEigenerStempel, GkFigur, GkLicht, GkStempel } from '../gefechtskarte';
import { TINTE, stempelArt } from '../stempel';
import { lichtArt } from '../sicht';
import type { Helligkeit } from '../sicht';
import { MarkenEbene } from './FigurMarken';
import { MauernSvg } from './GefechtsMauern';
import { BodenSvg, GkGrafik, GkGrafikDefs, SchattenSvg, fein, rasterDeckkraft, useGkGrafik } from './GefechtsGrafik';
import { useGrafikStufe } from '../grafik';
import type { GrafikStufe } from '../grafik';
import { aufStock, dachOffen } from '../stockwerke';
import { DachSvg, TreppenSvg } from './GefechtsStockwerke';

/** Umrisse aller Felder einer Karte als ein Pfad */
export function rasterPfad(breite: number, hoehe: number): string {
  return rasterFelder(breite, hoehe)
    .map((h) => hexPfad(h, LAYOUT))
    .join('');
}

export function RasterSvg({ breite, hoehe, pfad, deckkraft = 0.28 }: { breite: number; hoehe: number; pfad?: string; deckkraft?: number }) {
  return (
    <path
      d={pfad ?? rasterPfad(breite, hoehe)}
      fill="none"
      stroke={TINTE}
      strokeOpacity={deckkraft}
      strokeWidth={1}
      strokeLinejoin="round"
      pointerEvents="none"
    />
  );
}

const SCHRIFT = 'Georgia, "Palatino Linotype", serif';

/** Ein Stempel an seiner Stelle; `bildUrl` liefert die Adresse eines hochgeladenen Bildes */
export function StempelSvg({ s, eigene, bildUrl }: { s: GkStempel; eigene: GkEigenerStempel[]; bildUrl: (datei: string) => string }) {
  const k = (FELD_PX * s.skala) / 100;
  const { b, h } = grundGroesse(s, eigene);
  const art = stempelArt(s.art);
  const eigen = s.art.startsWith(EIGEN) ? eigene.find((e) => EIGEN + e.id === s.art) : undefined;
  const gegner = art?.gruppe === 'gegner';
  const innen = gegner && !!s.name && s.name.length <= 3;
  const schrift = Math.max(9, Math.min(b, h) * FELD_PX * s.skala * (innen ? 0.42 : 0.22));
  const g = useGkGrafik();
  // P21: Gegner mit weichem Schatten, Möbel (nur „hoch“) mit Schlagschatten
  const moebel = g.stufe === 'hoch' && fein(g) && !!art && ['tisch', 'stuhl', 'kiste', 'fass'].includes(art.gruppe);
  return (
    <>
      {gegner && <SchattenSvg r={(Math.min(b, h) * FELD_PX * s.skala) / 2} x={r1(s.x)} y={r1(s.y)} />}
      <g transform={`translate(${r1(s.x)},${r1(s.y)}) rotate(${s.drehung}) scale(${r3(k)})`} filter={moebel ? `url(#${g.id}-moebel)` : undefined}>
        {art ? (
          <g dangerouslySetInnerHTML={{ __html: art.svg({ farbe: s.farbe, offen: s.offen, beschriftet: innen }) }} />
        ) : eigen ? (
          <image href={bildUrl(eigen.bild)} x={-b * 50} y={-h * 50} width={b * 100} height={h * 100} preserveAspectRatio="xMidYMid meet" />
        ) : (
          <rect x={-50} y={-50} width={100} height={100} fill="#ccc" stroke={TINTE} strokeDasharray="6 4" />
        )}
      </g>
      {s.name && (
        <text
          x={r1(s.x)}
          y={r1(innen ? s.y + schrift * 0.36 : s.y + (Math.max(b, h) * FELD_PX * s.skala) / 2 + schrift * 1.05)}
          textAnchor="middle"
          fontFamily={SCHRIFT}
          fontWeight={700}
          fontSize={r1(schrift)}
          fill={innen ? '#fff' : TINTE}
          stroke={innen ? TINTE : '#fffdf6'}
          strokeWidth={innen ? 0.8 : 3}
          paintOrder="stroke"
          pointerEvents="none"
        >
          {s.name}
        </text>
      )}
    </>
  );
}

/**
 * Ganze Karte: Boden, Raster, sichtbare Stempel und Figuren (für Vorschau und PNG ohne Editor-Zubehör).
 * `nebel`: bei eingeschalteter Sicht (N10) nur das Erkundete grau, ohne Figuren und Gegner – so sehen es Spieler.
 */
export function GefechtsSvgInhalt({
  d: ganz,
  bildUrl,
  pfad,
  nebel,
  stufe: vorgabe,
}: {
  d: GefechtsDaten;
  bildUrl: (datei: string) => string;
  pfad?: string;
  nebel?: boolean;
  /** Grafikstufe (P21); fehlt = Einstellung dieses Geräts */
  stufe?: GrafikStufe;
}) {
  // Stockwerke (P12): eine Ansicht zeigt ihre Ebene, sonst die erste
  // (für Spieler gefiltert, P24: die erste, auf der eine der Figuren steht)
  const d = aufStock(ganz, ganz.spielersicht ? Object.keys(ganz.spielersicht.ebenen)[0] : undefined);
  const verdeckt = !!nebel && d.sicht;
  const offen = useMemo(() => new Set(d.daecher.filter((x) => !nebel && dachOffen(x, d.figuren, LAYOUT)).map((x) => x.id)), [d.daecher, d.figuren, nebel]);
  const erkundet = useMemo(() => new Set(d.erkundet), [d.erkundet]);
  const geraet = useGrafikStufe();
  const stufe = vorgabe ?? geraet;
  const id = 'gkg' + useId().replace(/[^\w-]/g, '');
  const grafik = useMemo(() => ({ stufe, id }), [stufe, id]);
  return (
    <GkGrafik.Provider value={grafik}>
      <GkGrafikDefs d={d} />
      <BodenSvg d={d} />
      {d.raster && <RasterSvg breite={d.breite} hoehe={d.hoehe} pfad={pfad} deckkraft={rasterDeckkraft(d, stufe)} />}
      {zeichenFolge(d)
        .filter((s) => !verdeckt || stempelArt(s.art)?.gruppe !== 'gegner')
        .map((s) => (
          <StempelSvg key={s.id} s={s} eigene={d.eigene} bildUrl={bildUrl} />
        ))}
      <MauernSvg mauern={d.mauern} dm={!nebel} />
      <TreppenSvg treppen={d.treppen} stock={d.stockAnsicht ?? d.stockwerke[0].id} stockwerke={d.stockwerke} />
      <DachSvg daecher={d.daecher} dm={!nebel} offen={offen} />
      {!verdeckt && d.figuren.map((f) => <FigurSvg key={f.id} f={f} bildUrl={bildUrl} />)}
      {!verdeckt && <MarkenEbene d={d} figuren={d.figuren} stempel={zeichenFolge(d)} />}
      {verdeckt && <NebelSvg breite={d.breite} hoehe={d.hoehe} sicht={KEINE_SICHT} erkundet={erkundet} />}
    </GkGrafik.Provider>
  );
}

const KEINE_SICHT = new Map<string, Helligkeit>();

// ---------- Sicht der Spielfiguren (N10) ----------

const kuerzel = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('') || '?';

/** Spielfigur: Scheibe in Farbe (oder rundes Bild), Kürzel, Name darunter */
export function FigurSvg({ f, bildUrl, markiert, eigen }: { f: GkFigur; bildUrl: (datei: string) => string; markiert?: boolean; eigen?: boolean }) {
  const r = f.groesse * FELD_PX * 0.43;
  const clip = 'gkf-' + f.id.replace(/[^\w-]/g, '');
  const schrift = Math.max(10, r * 0.62);
  return (
    <g transform={`translate(${r1(f.x)},${r1(f.y)})`} className={'gk-figur' + (eigen ? ' gk-figur-eigen' : '')} data-figur={f.id} data-hilfe={eigen ? 'figur' : undefined}>
      <SchattenSvg r={r} />
      {(markiert || eigen) && <circle r={r1(r + 5)} className={markiert ? 'gk-figur-ring' : 'gk-figur-ring-eigen'} pointerEvents="none" />}
      <circle r={r1(r)} fill={f.farbe} stroke={TINTE} strokeWidth={2.6} />
      {f.bild ? (
        <>
          <clipPath id={clip}>
            <circle r={r1(r - 2.5)} />
          </clipPath>
          <image href={bildUrl(f.bild)} x={-r} y={-r} width={2 * r} height={2 * r} clipPath={`url(#${clip})`} preserveAspectRatio="xMidYMid slice" />
        </>
      ) : (
        <text y={r1(schrift * 0.36)} textAnchor="middle" fontFamily={SCHRIFT} fontWeight={700} fontSize={r1(schrift)} fill="#fff" stroke={TINTE} strokeWidth={0.8} paintOrder="stroke" pointerEvents="none">
          {kuerzel(f.name)}
        </text>
      )}
      <circle r={r1(r - 4)} fill="none" stroke="#ffffffaa" strokeWidth={1.4} pointerEvents="none" />
      <text
        y={r1(r + 13)}
        textAnchor="middle"
        fontFamily={SCHRIFT}
        fontWeight={700}
        fontSize={11}
        fill={TINTE}
        stroke="#fffdf6"
        strokeWidth={3}
        paintOrder="stroke"
        pointerEvents="none"
      >
        {f.name}
      </text>
    </g>
  );
}

const pxFt = FELD_PX / 5;

/** Lichtquelle: kleine Scheibe mit Symbol; ausgewählt mit Ringen für hell und dämmrig */
export function LichtSvg({ l, markiert }: { l: GkLicht; markiert?: boolean }) {
  const art = lichtArt(l.art);
  return (
    <g transform={`translate(${r1(l.x)},${r1(l.y)})`} className={'gk-licht' + (l.an ? '' : ' gk-licht-aus')} data-licht={l.id}>
      {markiert && (
        <>
          <circle r={r1(Math.max(l.hell, l.daemmrig) * pxFt)} className="gk-licht-daemmrig" pointerEvents="none" />
          <circle r={r1(l.hell * pxFt)} className="gk-licht-hell" pointerEvents="none" />
        </>
      )}
      <circle r={12} className="gk-licht-scheibe" />
      <text y={5} textAnchor="middle" fontSize={14} pointerEvents="none">
        {art?.symbol ?? '💡'}
      </text>
    </g>
  );
}

/**
 * Nebel über der Karte: schwarz, wo noch nichts gesehen wurde; grau (entsättigt, abgedunkelt) über Erkundetem;
 * leicht abgedunkelt bei dämmrig/Dunkelsicht; frei bei hellem Licht. Eine Maske je Stufe, Felder als Hex-Pfade.
 */
export function NebelSvg({ breite, hoehe, sicht, erkundet }: { breite: number; hoehe: number; sicht: Map<string, Helligkeit>; erkundet: Set<string> }) {
  const roh = useId();
  const id = 'gkn' + roh.replace(/[^\w-]/g, '');
  const { b, h } = kartenPixel({ breite, hoehe });
  const pfade = useMemo(() => {
    let hell = '';
    let dim = '';
    let grau = '';
    for (const f of rasterFelder(breite, hoehe)) {
      const s = hexSchluessel(f);
      const w = sicht.get(s);
      if (w === 2) hell += hexPfad(f, LAYOUT);
      else if (w === 1) dim += hexPfad(f, LAYOUT);
      else if (erkundet.has(s)) grau += hexPfad(f, LAYOUT);
    }
    return { hell, dim, grau };
  }, [breite, hoehe, sicht, erkundet]);
  const rand = 2;
  return (
    <g pointerEvents="none" className="gk-nebel">
      <defs>
        <mask id={id + 'd'} maskUnits="userSpaceOnUse" x={-rand} y={-rand} width={b + 2 * rand} height={h + 2 * rand}>
          <rect x={-rand} y={-rand} width={b + 2 * rand} height={h + 2 * rand} fill="#fff" />
          <path d={pfade.grau} fill="#9a9a9a" stroke="#9a9a9a" strokeWidth={1.2} />
          <path d={pfade.dim} fill="#4a4a4a" stroke="#4a4a4a" strokeWidth={1.2} />
          <path d={pfade.hell} fill="#000" stroke="#000" strokeWidth={1.2} />
        </mask>
        <mask id={id + 'g'} maskUnits="userSpaceOnUse" x={-rand} y={-rand} width={b + 2 * rand} height={h + 2 * rand}>
          <path d={pfade.grau} fill="#fff" stroke="#fff" strokeWidth={1.2} />
        </mask>
      </defs>
      <rect x={-rand} y={-rand} width={b + 2 * rand} height={h + 2 * rand} fill="#808080" style={{ mixBlendMode: 'saturation' }} mask={`url(#${id}g)`} />
      <rect x={-rand} y={-rand} width={b + 2 * rand} height={h + 2 * rand} fill="#0c0b0a" mask={`url(#${id}d)`} />
    </g>
  );
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
