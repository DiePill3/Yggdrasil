// Gefechtskarte (N7) als reines SVG – gemeinsam für Editor, PNG-Export und Vorschau (Wiki, Export, Spieltisch).
import { hexPfad, rasterFelder } from '../hex';
import { EIGEN, FELD_PX, LAYOUT, grundGroesse, kartenPixel, zeichenFolge } from '../gefechtskarte';
import type { GefechtsDaten, GkEigenerStempel, GkStempel } from '../gefechtskarte';
import { TINTE, stempelArt } from '../stempel';

/** Umrisse aller Felder einer Karte als ein Pfad */
export function rasterPfad(breite: number, hoehe: number): string {
  return rasterFelder(breite, hoehe)
    .map((h) => hexPfad(h, LAYOUT))
    .join('');
}

export function RasterSvg({ breite, hoehe, pfad }: { breite: number; hoehe: number; pfad?: string }) {
  return (
    <path
      d={pfad ?? rasterPfad(breite, hoehe)}
      fill="none"
      stroke={TINTE}
      strokeOpacity={0.28}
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
  return (
    <>
      <g transform={`translate(${r1(s.x)},${r1(s.y)}) rotate(${s.drehung}) scale(${r3(k)})`}>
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

/** Ganze Karte: Boden, Raster und sichtbare Stempel (für Vorschau und Lesemodus ohne Editor-Zubehör) */
export function GefechtsSvgInhalt({ d, bildUrl, pfad }: { d: GefechtsDaten; bildUrl: (datei: string) => string; pfad?: string }) {
  const { b, h } = kartenPixel(d);
  return (
    <>
      <rect width={r1(b)} height={r1(h)} fill={d.boden} />
      {d.raster && <RasterSvg breite={d.breite} hoehe={d.hoehe} pfad={pfad} />}
      {zeichenFolge(d).map((s) => (
        <StempelSvg key={s.id} s={s} eigene={d.eigene} bildUrl={bildUrl} />
      ))}
    </>
  );
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
