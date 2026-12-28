// Handgezeichneter Kartenstil (N12) als reines SVG: Ortsgrafiken für Editor, Vorschau und PNG,
// Gelände für die Vorschau (Wiki, statischer Export – ohne JavaScript lauffähig).
import type { Pin } from '../kartenmaler';
import { ZELLE } from '../kartenmaler';
import type { Belegt, GelaendeFormen } from '../kartenstil';
import { PAPIER, STIL, STIL_FARBE, TINTE, mischen, musterZeichen, zeichenFarben, zeichenForm } from '../kartenstil';
import { ORT_GROESSE, ORT_MASS, ORT_TINTE, ortRadius, ortSchichten, pinArt } from '../ortsgrafiken';
import { MEER } from '../kartenmaler';

/** Pin als Ortsgrafik (oder Kreis mit Emoji) samt Name; `f` = Größenfaktor (Zoom), Mittelpunkt im Ursprung */
export function PinGrafik({ pin, f = 1, halo = true }: { pin: Pin; f?: number; halo?: boolean }) {
  const a = pinArt(pin);
  const m = a ? ORT_MASS * ORT_GROESSE[a] * f : f;
  return (
    <>
      {a ? (
        <g transform={`scale(${m})`} strokeLinejoin="round" strokeLinecap="round">
          {ortSchichten(a, pin.farbe).map((s, i) => (
            <path key={i} d={s.d} fill={s.f ?? 'none'} stroke={s.s ? (s.sf ?? ORT_TINTE) : undefined} strokeWidth={s.s} />
          ))}
        </g>
      ) : (
        <g transform={`scale(${f})`}>
          <circle r={10} fill={pin.farbe} stroke="#fffdf9" strokeWidth={2} />
          <text textAnchor="middle" dominantBaseline="central" fontSize={11}>
            {pin.symbol}
          </text>
        </g>
      )}
      {pin.name && (
        <text
          y={(ortRadius(a) + 12) * f}
          textAnchor="middle"
          fontFamily="Georgia, 'Palatino Linotype', serif"
          fontWeight="bold"
          fontSize={12 * f}
          fill="#2b2620"
          stroke={halo ? '#fbf4e2' : undefined}
          strokeWidth={halo ? 3 * f : undefined}
          strokeLinejoin="round"
          paintOrder="stroke"
        >
          {pin.name}
        </text>
      )}
    </>
  );
}

/** Gelände im handgezeichneten Stil als SVG (Vorschau). `id` macht Verweise innerhalb der Seite eindeutig. */
export function GelaendeSvg({ formen, gelaende, id, belegt }: { formen: GelaendeFormen; gelaende: boolean; id: string; belegt?: Belegt }) {
  const Z = ZELLE;
  const { b, h } = formen;
  const W = b * Z;
  const H = h * Z;
  const mitLand = gelaende && !!formen.land;
  // Sehr große Karten: Muster ausdünnen, damit die Seite schlank bleibt
  const zellen = b * h;
  const zeichen = mitLand ? musterZeichen(formen.raster, b, h, 0, 0, b, h, Math.min(1, 12000 / zellen), belegt) : [];
  const vorlagen = new Map<string, (typeof zeichen)[number]>();
  for (const z of zeichen) {
    const k = `${z.muster}${z.variante}-${z.art}`;
    if (!vorlagen.has(k)) vorlagen.set(k, z);
  }
  const rand = Math.min(W, H) * 0.12;
  return (
    <g>
      <defs>
        <filter id={`${id}-papier`} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" result="korn" />
          <feColorMatrix in="korn" type="matrix" values="0 0 0 0 0.45  0 0 0 0 0.33  0 0 0 0 0.18  0 0 0 -0.55 0.32" />
        </filter>
        {mitLand && (
          <clipPath id={`${id}-land`}>
            <path d={formen.land} clipRule="evenodd" />
          </clipPath>
        )}
        {(['oben', 'unten', 'links', 'rechts'] as const).map((s) => (
          <linearGradient
            key={s}
            id={`${id}-rand-${s}`}
            x1={s === 'rechts' ? 1 : 0}
            y1={s === 'unten' ? 1 : 0}
            x2={s === 'links' ? 1 : s === 'rechts' ? 0 : 0}
            y2={s === 'oben' ? 1 : s === 'unten' ? 0 : 0}
          >
            <stop offset="0" stopColor={STIL.randFarbe} />
            <stop offset="1" stopColor="rgba(150,110,60,0)" />
          </linearGradient>
        ))}
        {[...vorlagen].map(([k, z]) => {
          const form = zeichenForm(z);
          const f = zeichenFarben(z.art);
          return (
            <g key={k} id={`${id}-z-${k}`} strokeLinejoin="round" strokeLinecap="round">
              {form.licht && <path d={form.licht} fill={f.licht} />}
              {form.schatten && <path d={form.schatten} fill={f.schatten} />}
              <path d={form.linie} fill="none" stroke={f.linie} strokeWidth={form.sw} />
            </g>
          );
        })}
      </defs>
      <rect width={W} height={H} fill={mitLand || gelaende ? STIL_FARBE[MEER] : PAPIER} />
      {mitLand && (
        <>
          <g fill="none" strokeLinejoin="round">
            {STIL.ringe.map((r, i) => (
              <g key={i}>
                <path d={formen.land} stroke={mischen(TINTE, STIL_FARBE[MEER], 0.62 + i * 0.06)} strokeWidth={2 * r * Z + 1} />
                <path d={formen.land} stroke={STIL.BAENDER[i]} strokeWidth={2 * r * Z - 1} />
              </g>
            ))}
          </g>
          <path d={formen.land} fill={STIL_FARBE[1]} fillRule="evenodd" />
          {formen.flaechen.map((f) => (
            <path
              key={f.art}
              d={f.d}
              fill={STIL_FARBE[f.art]}
              fillRule="evenodd"
              stroke={mischen(STIL_FARBE[f.art], TINTE, 0.28)}
              strokeWidth={0.7}
              strokeLinejoin="round"
            />
          ))}
          <g clipPath={`url(#${id}-land)`} fill="none">
            <path d={formen.land} stroke="rgba(74,50,32,0.05)" strokeWidth={3.2 * Z} />
            <path d={formen.land} stroke="rgba(74,50,32,0.06)" strokeWidth={1.8 * Z} />
            <path d={formen.land} stroke="rgba(74,50,32,0.07)" strokeWidth={0.8 * Z} />
          </g>
          <g>
            {zeichen.map((z, i) => {
              const m = (z.s * Z) / 10;
              return (
                <use
                  key={i}
                  href={`#${id}-z-${z.muster}${z.variante}-${z.art}`}
                  transform={`translate(${Math.round(z.x * Z * 10) / 10} ${Math.round(z.y * Z * 10) / 10}) scale(${z.spiegeln ? -Math.round(m * 100) / 100 : Math.round(m * 100) / 100} ${Math.round(m * 100) / 100})`}
                />
              );
            })}
          </g>
          <path d={formen.land} fill="none" stroke={TINTE} strokeWidth={1.5} strokeLinejoin="round" />
        </>
      )}
      <rect width={W} height={H} filter={`url(#${id}-papier)`} style={{ mixBlendMode: 'multiply' }} />
      <rect width={W} height={rand} fill={`url(#${id}-rand-oben)`} />
      <rect y={H - rand} width={W} height={rand} fill={`url(#${id}-rand-unten)`} />
      <rect width={rand} height={H} fill={`url(#${id}-rand-links)`} />
      <rect x={W - rand} width={rand} height={H} fill={`url(#${id}-rand-rechts)`} />
      <rect width={W} height={H} fill="none" stroke={TINTE} strokeWidth={2} />
      <rect x={5} y={5} width={W - 10} height={H - 10} fill="none" stroke={TINTE} strokeWidth={0.8} />
    </g>
  );
}
