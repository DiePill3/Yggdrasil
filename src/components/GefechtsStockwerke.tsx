// Dächer und Stockwerke (P12) auf der Gefechtskarte: Umschalter der Ebene, Panel „Ebenen“ (Ebenen, Durchscheinen,
// Treppen, Dächer), Werkzeuge „Dach malen“ und „Treppe setzen“ sowie die Zeichnung von Dächern und Treppen.
// Regeln (Ansicht je Ebene, Treppenzug, offenes Dach) stehen in src/stockwerke.ts.
import { useMemo, useRef, useState } from 'react';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { hexAusSchluessel, hexPfad, hexSchluessel, hexZuPixel, imRaster, kante, nachbar, pixelZuHex, umkreis } from '../hex';
import type { Punkt } from '../hex';
import { FELD_PX, LAYOUT, neueId } from '../gefechtskarte';
import type { GefechtsDaten } from '../gefechtskarte';
import { BODEN_ARTEN } from '../bodenkacheln';
import { DACH_ARTEN, TREPPEN_ARTEN, stockEntfernen, stockFolge, treppenBei } from '../stockwerke';
import type { DachArt, Durchscheinen, GkDach, GkStock, GkTreppe, TreppenArt, TreppenEnde } from '../stockwerke';
import { BodenProbe, fein, useGkGrafik } from './GefechtsGrafik';
import '../styles/stockwerke.css';

const r1 = (v: number) => Math.round(v * 10) / 10;
const mitte = (pt: Punkt): Punkt => {
  const m = hexZuPixel(pixelZuHex(pt, LAYOUT), LAYOUT);
  return { x: r1(m.x), y: r1(m.y) };
};
const hoeheText = (h: number) => (h > 0 ? `+${h} ft` : `${h} ft`);

// ---------- Umschalter ----------

/** Ebenen zum Umschalten (oben nach unten); Spieler nur die mit eigener Figur */
export function StockUmschalter({
  stockwerke,
  aktiv,
  erlaubt,
  onWahl,
  onPanel,
}: {
  stockwerke: GkStock[];
  aktiv: string;
  /** Wählbare Ebenen (Spieler: mit eigener Figur); fehlt = alle */
  erlaubt?: Set<string>;
  onWahl: (id: string) => void;
  /** Spielleitung: Panel „Ebenen“ öffnen */
  onPanel?: () => void;
}) {
  if (stockwerke.length < 2 && !onPanel) return null;
  const folge = [...stockFolge(stockwerke)].reverse();
  return (
    <div className="gk-stockwahl" role="group" aria-label="Stockwerk" onPointerDown={(e) => e.stopPropagation()}>
      {stockwerke.length > 1 &&
        folge.map((s) => {
          const darf = !erlaubt || erlaubt.has(s.id);
          if (!darf && s.id !== aktiv && erlaubt) return null;
          return (
            <button key={s.id} className={s.id === aktiv ? 'aktiv' : ''} disabled={!darf} onClick={() => onWahl(s.id)} title={`${s.name} (${hoeheText(s.hoehe)})`}>
              {s.name}
              <small>{hoeheText(s.hoehe)}</small>
            </button>
          );
        })}
      {onPanel && (
        <button className="gk-stockwahl-panel" onClick={onPanel} title="Stockwerke, Treppen und Dächer (Bild↑/Bild↓ wechselt die Ebene)">
          🏢{stockwerke.length < 2 ? ' Ebenen' : ''}
        </button>
      )}
    </div>
  );
}

// ---------- Zeichnung ----------

/** Kachel eines Dachs (SVG-Markup, 40 px, kachelbar): Reihen mit versetzten Fugen, je Art leicht anders */
function dachMuster(art: DachArt): string {
  const a = DACH_ARTEN.find((x) => x.id === art) ?? DACH_ARTEN[0];
  const w = 40;
  let s = `<rect width="${w}" height="${w}" fill="${a.farbe}"/>`;
  const reihe = art === 'stroh' ? 8 : 10;
  for (let y = 0; y < w; y += reihe) {
    s += `<path d="M0 ${y + reihe - 0.6}H${w}" stroke="${a.fuge}" stroke-width="1.3" opacity=".75"/>`;
    s += `<path d="M0 ${y + 1.2}H${w}" stroke="#fff" stroke-width=".8" opacity=".12"/>`;
    if (art === 'stroh') {
      for (let x = (y / reihe) % 2 ? 2 : 5; x < w; x += 6) s += `<path d="M${x} ${y + 1}l1 ${reihe - 2}" stroke="${a.fuge}" stroke-width=".7" opacity=".5"/>`;
    } else {
      const versatz = (y / reihe) % 2 ? w / 4 : 0;
      const breite = art === 'schiefer' ? w / 3 : w / 2;
      for (let x = versatz; x < w + breite; x += breite) s += `<path d="M${r1(x % w)} ${y}v${reihe}" stroke="${a.fuge}" stroke-width="1" opacity=".7"/>`;
      if (art === 'ziegel') s += `<path d="M0 ${y + reihe / 2}H${w}" stroke="#000" stroke-width="3" opacity=".06"/>`;
    }
  }
  return s;
}

/** Umriss einer Feldmenge: Kanten ohne Nachbarn in der Menge */
function umriss(felder: Set<string>): string {
  let d = '';
  for (const k of felder) {
    const h = hexAusSchluessel(k);
    for (let i = 0; i < 6; i++) {
      if (felder.has(hexSchluessel(nachbar(h, i)))) continue;
      const [a, b] = kante(h, i, LAYOUT);
      d += `M${r1(a.x)} ${r1(a.y)}L${r1(b.x)} ${r1(b.y)}`;
    }
  }
  return d;
}

/**
 * Dächer: `dm` = halbtransparent mit gestricheltem Umriss (alle), sonst deckend; `offen` = IDs, die ausgeblendet sind.
 * Unter den Nebel legen; Figuren darunter blendet die Gefechtskarte selbst aus.
 */
export function DachSvg({ daecher, dm, offen, inv = 1, markiert, treffer }: { daecher: GkDach[]; dm: boolean; offen?: Set<string>; inv?: number; markiert?: string | null; treffer?: boolean }) {
  const g = useGkGrafik();
  const formen = useMemo(
    () =>
      daecher.map((d) => {
        const s = new Set(d.felder);
        return { d, flaeche: d.felder.map((k) => hexPfad(hexAusSchluessel(k), LAYOUT)).join(''), rand: umriss(s) };
      }),
    [daecher],
  );
  const arten = [...new Set(daecher.map((d) => d.art))];
  const sichtbar = formen.filter(({ d }) => dm || !offen?.has(d.id));
  if (!sichtbar.length) return null;
  return (
    <g className={'gk-daecher' + (dm ? ' gk-daecher-dm' : '')} pointerEvents={treffer ? undefined : 'none'}>
      {fein(g) && (
        <defs>
          {arten.map((a) => (
            <pattern key={a} id={`${g.id}-dach-${a}`} patternUnits="userSpaceOnUse" width={40} height={40} dangerouslySetInnerHTML={{ __html: dachMuster(a) }} />
          ))}
        </defs>
      )}
      {sichtbar.map(({ d, flaeche, rand }) => {
        const info = DACH_ARTEN.find((x) => x.id === d.art) ?? DACH_ARTEN[0];
        const auf = dm && offen?.has(d.id);
        return (
          <g key={d.id} data-dach={d.id} className={'gk-dach' + (auf ? ' gk-dach-offen' : '') + (d.id === markiert ? ' gk-dach-markiert' : '') + (d.nurDm ? ' gk-nurdm' : '')}>
            <path d={flaeche} fill={fein(g) ? `url(#${g.id}-dach-${d.art})` : info.farbe} stroke={fein(g) ? 'none' : info.farbe} strokeWidth={1.2} />
            {fein(g) && <path d={rand} fill="none" stroke="#000" strokeOpacity={0.28} strokeWidth={9} strokeLinecap="round" pointerEvents="none" />}
            <path d={rand} fill="none" stroke={info.fuge} strokeWidth={(dm ? 2.5 : 3) * Math.max(1, inv * 0.6)} strokeLinecap="round" strokeDasharray={dm ? `${8 * inv} ${5 * inv}` : undefined} pointerEvents="none" />
          </g>
        );
      })}
    </g>
  );
}

const TREPPE_SYMBOL: Record<TreppenArt, string> = { treppe: '▤', leiter: '☷', falltuer: '▣' };

/** Treppen-Enden der gezeigten Ebene: Zeichen im Feld und Ziel („▲ 1. OG“) */
export function TreppenSvg({ treppen, stock, stockwerke, markiert }: { treppen: GkTreppe[]; stock: string; stockwerke: GkStock[]; markiert?: string | null }) {
  const g = useGkGrafik();
  const enden = treppen.flatMap((t) => [
    ...(t.a.stock === stock ? [{ t, von: t.a, nach: t.b }] : []),
    ...(t.b.stock === stock ? [{ t, von: t.b, nach: t.a }] : []),
  ]);
  if (!enden.length) return null;
  const hoehe = (id: string) => stockwerke.find((s) => s.id === id)?.hoehe ?? 0;
  const k = FELD_PX * 0.36;
  return (
    <g className="gk-treppen" pointerEvents="none">
      {enden.map(({ t, von, nach }) => {
        const hoch = hoehe(nach.stock) >= hoehe(von.stock);
        const ziel = stockwerke.find((s) => s.id === nach.stock)?.name ?? '?';
        return (
          <g key={t.id + von.stock} transform={`translate(${r1(von.x)},${r1(von.y)})`} className={'gk-treppe gk-treppe-' + t.art + (t.id === markiert ? ' gk-treppe-markiert' : '') + (t.nurDm ? ' gk-nurdm' : '')} data-treppe={t.id}>
            {fein(g) && <ellipse cx={2} cy={4} rx={k * 1.15} ry={k * 1.05} fill="#000" opacity={0.18} />}
            <rect x={-k} y={-k} width={2 * k} height={2 * k} rx={4} className="gk-treppe-grund" />
            {t.art === 'treppe' &&
              [0, 1, 2, 3, 4].map((i) => (
                <rect key={i} x={-k + 3} y={-k + 3 + i * ((2 * k - 6) / 5)} width={2 * k - 6} height={(2 * k - 6) / 5 - 1.2} className="gk-treppe-stufe" opacity={hoch ? 0.45 + i * 0.12 : 1 - i * 0.12} />
              ))}
            {t.art === 'leiter' && (
              <path
                d={`M${-k * 0.45} ${-k + 3}V${k - 3}M${k * 0.45} ${-k + 3}V${k - 3}` + [0, 1, 2, 3].map((i) => `M${-k * 0.45} ${r1(-k + 6 + i * ((2 * k - 12) / 3))}H${k * 0.45}`).join('')}
                className="gk-treppe-linie"
              />
            )}
            {t.art === 'falltuer' && (
              <>
                <path d={`M${-k + 4} ${-k / 3}H${k - 4}M${-k + 4} ${k / 3}H${k - 4}`} className="gk-treppe-linie" />
                <circle cx={k * 0.4} cy={0} r={3} className="gk-treppe-ring" />
              </>
            )}
            <text y={k + 12} textAnchor="middle" className="gk-treppe-text">
              {(hoch ? '▲ ' : '▼ ') + ziel}
            </text>
            <title>{`${TREPPEN_ARTEN.find((a) => a.id === t.art)?.name ?? 'Treppe'} ${TREPPE_SYMBOL[t.art]} → ${ziel}${t.name ? ` (${t.name})` : ''}`}</title>
          </g>
        );
      })}
    </g>
  );
}

// ---------- Werkzeuge und Panel ----------

interface Optionen {
  /** Ansicht der gezeigten Ebene */
  daten: GefechtsDaten;
  /** Ganze Daten (alle Ebenen) */
  ganz: GefechtsDaten;
  stock: string;
  setStock: (id: string) => void;
  /** Werkzeug „Dach“ bzw. „Treppe“ aktiv */
  werkzeug: 'dach' | 'treppe' | null;
  setWerkzeug: (w: 'dach' | 'treppe' | null) => void;
  offen: boolean;
  setOffen: (x: boolean) => void;
  /** Änderung der Ansicht (ohne Rückgängig-Schritt) */
  setDaten: Dispatch<SetStateAction<GefechtsDaten>>;
  /** Änderung der ganzen Daten mit Rückgängig-Schritt */
  aendernGanz: (f: (d: GefechtsDaten) => GefechtsDaten, gruppe?: string) => void;
  merken: () => void;
  maus: Punkt | null;
  inv: number;
}

export function useStockWerkzeug(o: Optionen) {
  const [dachId, setDachId] = useState<string | null>(null);
  const [dachArt, setDachArt] = useState<DachArt>('ziegel');
  const [pinsel, setPinsel] = useState(0);
  const [radieren, setRadieren] = useState(false);
  const [treppenArt, setTreppenArt] = useState<TreppenArt>('treppe');
  const [treppenZiel, setTreppenZiel] = useState<string>('');
  const [entwurf, setEntwurf] = useState<TreppenEnde | null>(null);
  const [treppeId, setTreppeId] = useState<string | null>(null);
  const malt = useRef<{ pt: Punkt; id: string; weg: boolean } | null>(null);

  const d = o.daten;
  const liste = o.ganz.stockwerke;
  const folge = stockFolge(liste);
  const andere = liste.filter((s) => s.id !== o.stock);
  /** Ziel neuer Treppen: gewählt, sonst die nächsthöhere Ebene, sonst die nächsttiefere */
  const ziel = (() => {
    if (andere.some((s) => s.id === treppenZiel)) return treppenZiel;
    const i = folge.findIndex((s) => s.id === o.stock);
    return (folge[i + 1] ?? folge[i - 1])?.id ?? '';
  })();
  const dachHier = d.daecher.find((x) => x.id === dachId) ?? null;

  const felderBei = (pt: Punkt) => umkreis(pixelZuHex(pt, LAYOUT), pinsel).filter((h) => imRaster(h, d.breite, d.hoehe));
  const malen = (pt: Punkt) => {
    const m = malt.current;
    if (!m) return;
    const von = m.pt;
    const schritte = Math.max(1, Math.ceil(Math.hypot(pt.x - von.x, pt.y - von.y) / (FELD_PX * 0.4)));
    const felder = new Set<string>();
    for (let i = 1; i <= schritte; i++) {
      const t = i / schritte;
      for (const h of felderBei({ x: von.x + (pt.x - von.x) * t, y: von.y + (pt.y - von.y) * t })) felder.add(hexSchluessel(h));
    }
    m.pt = pt;
    o.setDaten((alt) => {
      let geaendert = false;
      const daecher = alt.daecher.map((x) => {
        if (m.weg ? false : x.id !== m.id) return x;
        const s = new Set(x.felder);
        const vorher = s.size;
        for (const k of felder) {
          if (m.weg) s.delete(k);
          else s.add(k);
        }
        if (s.size === vorher && !m.weg) return x;
        if (m.weg && s.size === vorher) return x;
        geaendert = true;
        return { ...x, felder: [...s] };
      });
      return geaendert ? { ...alt, daecher } : alt;
    });
  };

  const runter = (e: React.PointerEvent, pt: Punkt) => {
    if (!o.werkzeug || e.button !== 0) return false;
    if (o.werkzeug === 'treppe') {
      if (!ziel) return true;
      const lage = mitte(pt);
      if (!imRaster(pixelZuHex(lage, LAYOUT), d.breite, d.hoehe)) return true;
      if (!entwurf) {
        // Erstes Ende hier, dann das zweite auf der Ziel-Ebene setzen
        setEntwurf({ stock: o.stock, ...lage });
        o.setStock(ziel);
        return true;
      }
      if (entwurf.stock === o.stock) {
        setEntwurf({ stock: o.stock, ...lage });
        return true;
      }
      const t: GkTreppe = { id: neueId(), art: treppenArt, a: entwurf, b: { stock: o.stock, ...lage } };
      o.aendernGanz((g) => ({ ...g, treppen: [...g.treppen, t] }));
      setEntwurf(null);
      setTreppeId(t.id);
      return true;
    }
    // Dach: Klick auf ein anderes Dach wählt es; sonst malen (neues Dach, wenn keins gewählt ist)
    const k = hexSchluessel(pixelZuHex(pt, LAYOUT));
    const getroffen = d.daecher.find((x) => x.felder.includes(k));
    const weg = radieren || e.altKey;
    if (!weg && getroffen && getroffen.id !== dachHier?.id) {
      setDachId(getroffen.id);
      setDachArt(getroffen.art);
      return true;
    }
    o.merken();
    let id = dachHier?.id;
    if (!id && !weg) {
      id = neueId();
      const neu: GkDach = { id, felder: [], art: dachArt };
      o.setDaten((alt) => ({ ...alt, daecher: [...alt.daecher, neu] }));
      setDachId(id);
    }
    malt.current = { pt, id: id ?? '', weg };
    malen(pt);
    return true;
  };
  const bewegen = (pt: Punkt) => {
    if (!o.werkzeug || !malt.current) return false;
    malen(pt);
    return true;
  };
  const loslassen = () => {
    if (!malt.current) return false;
    malt.current = null;
    // Leer gewordene Dächer fallen weg
    o.setDaten((alt) => (alt.daecher.some((x) => !x.felder.length) ? { ...alt, daecher: alt.daecher.filter((x) => x.felder.length) } : alt));
    return true;
  };
  const taste = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && entwurf) {
      o.setStock(entwurf.stock);
      setEntwurf(null);
      e.preventDefault();
      return true;
    }
    return false;
  };

  const vorschau: ReactNode = (() => {
    if (!o.werkzeug || !o.maus) return null;
    if (o.werkzeug === 'treppe') {
      const m = mitte(o.maus);
      return (
        <g pointerEvents="none">
          {entwurf && entwurf.stock === o.stock && <path className="gk-treppe-entwurf" d={hexPfad(pixelZuHex(entwurf, LAYOUT), LAYOUT)} strokeWidth={2 * o.inv} />}
          <path className="gk-treppe-zeiger" d={hexPfad(pixelZuHex(m, LAYOUT), LAYOUT)} strokeWidth={2.5 * o.inv} />
        </g>
      );
    }
    return (
      <path
        className={'gk-dach-pinsel' + (radieren ? ' gk-dach-radierer' : '')}
        d={felderBei(o.maus)
          .map((h) => hexPfad(h, LAYOUT))
          .join('')}
        strokeWidth={2 * o.inv}
        pointerEvents="none"
      />
    );
  })();

  const hinweis: ReactNode =
    o.werkzeug === 'treppe' ? (
      <div className="baum-hinweis gk-hinweis">
        {!ziel
          ? 'Für eine Treppe braucht es eine zweite Ebene (unten im Panel „＋“).'
          : !entwurf
            ? `Klick setzt das erste Ende auf „${liste.find((s) => s.id === o.stock)?.name}“ – danach das zweite auf „${liste.find((s) => s.id === ziel)?.name}“`
            : entwurf.stock === o.stock
              ? 'Wähle oben die Ziel-Ebene und klicke dort auf das zweite Feld · Esc bricht ab'
              : `Klick auf das Feld, an dem die ${TREPPEN_ARTEN.find((a) => a.id === treppenArt)?.name} auf „${liste.find((s) => s.id === o.stock)?.name}“ ankommt · Esc bricht ab`}
      </div>
    ) : o.werkzeug === 'dach' ? (
      <div className="baum-hinweis gk-hinweis">
        {radieren ? 'Ziehen entfernt Dachfelder' : dachHier ? 'Ziehen erweitert das gewählte Dach · Klick auf ein anderes Dach wählt es' : 'Ziehen malt ein neues Dach'} · Alt = radieren · Esc beendet
      </div>
    ) : null;

  // ---------- Panel ----------
  const stockAendern = (id: string, a: Partial<GkStock>, gruppe?: string) =>
    o.aendernGanz((g) => ({ ...g, stockwerke: g.stockwerke.map((s) => (s.id === id ? { ...s, ...a } : s)) }), gruppe);
  const stockDazu = (oben: boolean) => {
    const hoehen = liste.map((s) => s.hoehe);
    const hoehe = oben ? Math.max(...hoehen) + 10 : Math.min(...hoehen) - 10;
    const n = liste.filter((s) => (oben ? s.hoehe > 0 : s.hoehe < 0)).length + 1;
    const erde = BODEN_ARTEN.find((b) => b.id === 'erde')?.farbe ?? BODEN_ARTEN[0].farbe;
    const neu: GkStock = { id: neueId(), name: oben ? `${n}. OG` : n > 1 ? `${n}. Keller` : 'Keller', hoehe, boden: oben ? '' : erde, kacheln: {} };
    o.aendernGanz((g) => ({ ...g, stockwerke: [...g.stockwerke, neu] }));
    o.setStock(neu.id);
  };
  const stockWeg = (s: GkStock) => {
    const anzahl = ['stempel', 'mauern', 'lichter', 'geraeusche', 'figuren', 'daecher'].reduce(
      (n, k) => n + ((o.ganz as unknown as Record<string, { stock?: string }[]>)[k] ?? []).filter((x) => (x.stock ?? liste[0].id) === s.id).length,
      0,
    );
    if (!confirm(`Ebene „${s.name}“ entfernen?${anzahl ? ` Dabei fallen ${anzahl} Dinge darauf (Stempel, Mauern, Figuren …) und ihre Treppen weg.` : ''}`)) return;
    o.aendernGanz((g) => stockEntfernen(g, s.id));
    if (o.stock === s.id) o.setStock(liste.find((x) => x.id !== s.id)!.id);
  };
  const treppenHier = o.ganz.treppen.filter((t) => t.a.stock === o.stock || t.b.stock === o.stock);
  const treppeAendern = (id: string, a: Partial<GkTreppe>) => o.aendernGanz((g) => ({ ...g, treppen: g.treppen.map((t) => (t.id === id ? { ...t, ...a } : t)) }));
  const dachAendern = (id: string, a: Partial<GkDach>) => {
    o.merken();
    o.setDaten((alt) => ({ ...alt, daecher: alt.daecher.map((x) => (x.id === id ? { ...x, ...a } : x)) }));
  };
  const name = (id: string) => liste.find((s) => s.id === id)?.name ?? '?';

  const panel: ReactNode = o.offen ? (
    <aside className="gk-panel gk-stock-panel" onPointerDown={(e) => e.stopPropagation()}>
      <div className="gk-panel-kopf">
        <h3>Stockwerke</h3>
        <button
          onClick={() => {
            o.setOffen(false);
            o.setWerkzeug(null);
            setEntwurf(null);
          }}
          title="Schließen"
        >
          ✕
        </button>
      </div>
      <ul className="gk-stock-liste">
        {[...folge].reverse().map((s) => {
          const erste = s.id === liste[0].id;
          return (
            <li key={s.id} className={s.id === o.stock ? 'aktiv' : ''}>
              <button className="gk-stock-wahl" onClick={() => o.setStock(s.id)} title="Diese Ebene zeigen">
                {s.id === o.stock ? '◉' : '○'}
              </button>
              <input value={s.name} onChange={(e) => stockAendern(s.id, { name: e.target.value.slice(0, 40) }, 'name:' + s.id)} aria-label="Name der Ebene" />
              <label className="gk-stock-hoehe" title="Höhe des Bodens dieser Ebene in ft">
                <input type="number" step={5} value={s.hoehe} onChange={(e) => stockAendern(s.id, { hoehe: Math.round(+e.target.value || 0) })} />
                ft
              </label>
              {liste.length > 1 && (
                <button className="gefahr" onClick={() => stockWeg(s)} title="Ebene entfernen">
                  ×
                </button>
              )}
              {!erste && s.id === o.stock && (
                <span className="gk-stock-boden">
                  <button className={!s.boden ? 'aktiv' : ''} onClick={() => stockAendern(s.id, { boden: '' })} title="Kein Grundboden: nur gemalte Felder (🎨) tragen, darunter scheint die Ebene darunter durch">
                    <span className="gk-boden-probe gk-stock-luft">∅</span>
                  </button>
                  {BODEN_ARTEN.filter((b) => b.id !== 'pergament').map((b) => (
                    <button key={b.id} className={s.boden === b.farbe ? 'aktiv' : ''} onClick={() => stockAendern(s.id, { boden: b.farbe })} title={`Grundboden: ${b.name}`}>
                      <BodenProbe art={b.id} />
                    </button>
                  ))}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <div className="gk-zeile">
        <button onClick={() => stockDazu(true)} title="Neue Ebene über der höchsten (+10 ft)">
          ＋ Ebene darüber
        </button>
        <button onClick={() => stockDazu(false)} title="Neue Ebene unter der tiefsten (−10 ft)">
          ＋ Keller
        </button>
      </div>
      <label title="Die nächsttiefere Ebene blass unter der gezeigten (wo diese keinen Boden hat)">
        Ebene darunter durchscheinen
        <select value={o.ganz.durchscheinen} onChange={(e) => o.aendernGanz((g) => ({ ...g, durchscheinen: e.target.value as Durchscheinen }))}>
          <option value="dm">nur für die Spielleitung</option>
          <option value="alle">für alle (auch Spieler)</option>
          <option value="aus">aus</option>
        </select>
      </label>

      <h4>Treppen, Leitern, Falltüren</h4>
      <div className="gk-zeile">
        <select value={treppenArt} onChange={(e) => setTreppenArt(e.target.value as TreppenArt)} aria-label="Art">
          {TREPPEN_ARTEN.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        {andere.length > 0 && (
          <select value={ziel} onChange={(e) => setTreppenZiel(e.target.value)} aria-label="Ziel-Ebene" title="Wohin die neue Treppe führt">
            {andere.map((s) => (
              <option key={s.id} value={s.id}>
                → {s.name}
              </option>
            ))}
          </select>
        )}
        <button className={o.werkzeug === 'treppe' ? 'aktiv' : ''} disabled={!andere.length} onClick={() => o.setWerkzeug(o.werkzeug === 'treppe' ? null : 'treppe')} title="Zwei Felder verbinden: hier und auf der Ziel-Ebene">
          🪜 Setzen
        </button>
      </div>
      {treppenHier.length > 0 && (
        <ul className="gk-stock-dinge">
          {treppenHier.map((t) => {
            const nach = t.a.stock === o.stock ? t.b : t.a;
            return (
              <li key={t.id} className={t.id === treppeId ? 'aktiv' : ''}>
                <select value={t.art} onChange={(e) => treppeAendern(t.id, { art: e.target.value as TreppenArt })} aria-label="Art">
                  {TREPPEN_ARTEN.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <button onClick={() => o.setStock(nach.stock)} title="Zum anderen Ende">
                  → {name(nach.stock)}
                </button>
                <button className={t.nurDm ? 'aktiv' : ''} onClick={() => treppeAendern(t.id, { nurDm: t.nurDm ? undefined : true })} title={t.nurDm ? 'Geheim: Spieler sehen und benutzen sie nicht' : 'Für Spieler sichtbar'}>
                  {t.nurDm ? '🔒' : '🔓'}
                </button>
                <button className="gefahr" onClick={() => o.aendernGanz((g) => ({ ...g, treppen: g.treppen.filter((x) => x.id !== t.id) }))} title="Entfernen">
                  ×
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <h4>Dächer auf „{name(o.stock)}“</h4>
      <div className="gk-zeile">
        <button className={o.werkzeug === 'dach' ? 'aktiv' : ''} onClick={() => o.setWerkzeug(o.werkzeug === 'dach' ? null : 'dach')} title="Dachfelder malen">
          🏠 Dach malen
        </button>
        {o.werkzeug === 'dach' && (
          <>
            <button
              onClick={() => {
                setDachId(null);
                setRadieren(false);
              }}
              title="Der nächste Strich beginnt ein neues Dach"
            >
              ＋ Neues
            </button>
            <button className={radieren ? 'aktiv' : ''} onClick={() => setRadieren((x) => !x)} title="Dachfelder entfernen (oder Alt halten)">
              ⌫
            </button>
            {[0, 1].map((n) => (
              <button key={n} className={pinsel === n ? 'aktiv' : ''} onClick={() => setPinsel(n)} title={n ? '7 Felder' : '1 Feld'}>
                {n ? '⬢ 7' : '● 1'}
              </button>
            ))}
          </>
        )}
      </div>
      {d.daecher.length > 0 && (
        <ul className="gk-stock-dinge">
          {d.daecher.map((x) => (
            <li key={x.id} className={x.id === dachHier?.id ? 'aktiv' : ''}>
              <button className="gk-stock-wahl" onClick={() => setDachId(x.id === dachHier?.id ? null : x.id)} title="Wählen (zum Erweitern)">
                {x.id === dachHier?.id ? '◉' : '○'}
              </button>
              <select
                value={x.art}
                onChange={(e) => {
                  dachAendern(x.id, { art: e.target.value as DachArt });
                  setDachArt(e.target.value as DachArt);
                }}
                aria-label="Dachart"
              >
                {DACH_ARTEN.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <span className="leise">{x.felder.length} Felder</span>
              <button className={x.nurDm ? 'aktiv' : ''} onClick={() => dachAendern(x.id, { nurDm: x.nurDm ? undefined : true })} title={x.nurDm ? 'Nur für die Spielleitung' : 'Für Spieler sichtbar'}>
                {x.nurDm ? '🔒' : '🔓'}
              </button>
              <button
                className="gefahr"
                onClick={() => {
                  o.merken();
                  o.setDaten((alt) => ({ ...alt, daecher: alt.daecher.filter((y) => y.id !== x.id) }));
                }}
                title="Dach entfernen"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="leise gk-klein">Spieler sehen ein Dach geschlossen, bis eine ihrer Figuren darunter steht; was darunter liegt, bleibt so lange verborgen.</p>
    </aside>
  ) : null;

  return { runter, bewegen, loslassen, taste, vorschau, hinweis, panel, markiertesDach: o.werkzeug === 'dach' ? (dachHier?.id ?? null) : null, markierteTreppe: o.offen ? treppeId : null, entwurf };
}

/** Menüpunkte „hoch/runter“ für eine Figur auf einem Treppenfeld */
export function treppenZiele(d: Pick<GefechtsDaten, 'treppen' | 'stockwerke'>, stock: string, pt: Punkt) {
  return treppenBei(d.treppen, stock, pt, LAYOUT).map(({ treppe, von, nach }) => {
    const h = (id: string) => d.stockwerke.find((s) => s.id === id)?.hoehe ?? 0;
    const hoch = h(nach.stock) >= h(von.stock);
    const art = TREPPEN_ARTEN.find((a) => a.id === treppe.art)?.name ?? 'Treppe';
    return { treppe, nach, hoch, text: `${hoch ? 'Hoch' : 'Runter'}: ${d.stockwerke.find((s) => s.id === nach.stock)?.name ?? '?'} (${art})` };
  });
}
