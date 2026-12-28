// Gruppenmarker auf Kartenmaler- und Bildkarten (P35): Zustand samt Server-Abgleich, Zeichnung, Einstellungen.
// Der Marker gehört nicht zum Verlauf und nicht zum automatischen Speichern der Karte – siehe src/gruppenmarker.ts.
import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as RPointerEvent } from 'react';
import { api } from '../api';
import type { GruppenMarker } from '../gruppenmarker';
import { GRUPPE_NAME, gruppenName } from '../gruppenmarker';
import { GRUPPE_HOCH, GRUPPE_MITTE, GRUPPE_TEILE } from '../gruppenzeichen';
import { useLiveAbfrage } from '../live';
import { fehlerMelden } from '../meldungen';
import '../styles/gruppenmarker.css';

type Punkt = { x: number; y: number };
/** So oft sehen die anderen beim Ziehen die neue Stelle */
const ZUG_TAKT_MS = 700;

export interface Gruppe {
  marker: GruppenMarker | undefined;
  /** Namen der Spieler, ohne gesperrte */
  namen: string[];
  ziehbar: boolean;
  zieht: boolean;
  ziehen: (p: Punkt) => void;
  fertig: () => void;
  aendern: (a: Partial<Pick<GruppenMarker, 'x' | 'y' | 'name' | 'aus' | 'nurDm' | 'frei'>>) => void;
}

/**
 * `gruppe` = Marker aus dem Dokument. Im Editor holt sich der Marker Änderungen selbst, am Spieltisch (`nurLesen`)
 * kommen sie mit der gezeigten Karte. `ziehbar`: Darf hier jemand ziehen? Entscheidend prüft es der Server.
 */
export function useGruppenmarker(o: { welt: string; dok: string; gruppe: unknown; nurLesen: boolean; ziehbar: boolean; flaeche: { b: number; h: number } | null }): Gruppe {
  const { welt, dok, nurLesen } = o;
  const vomServer = o.gruppe as GruppenMarker | undefined;
  const [marker, setMarker] = useState(vomServer);
  const [namen, setNamen] = useState<string[]>(vomServer?.namen ?? []);
  const [zieht, setZieht] = useState(false);
  const jetzt = useRef(marker);
  /** Letzter bestätigter Stand: dahin zurück, wenn der Server ablehnt */
  const sicher = useRef(marker);
  const offen = useRef(0);
  const zug = useRef<{ uhr: number; punkt: Punkt | null } | null>(null);
  const setze = (m: GruppenMarker | undefined) => {
    jetzt.current = m;
    setMarker(m);
  };
  const uebernehmen = (m: GruppenMarker | undefined) => {
    // Während eigener Änderungen zählt deren Antwort; ältere Stände kommen im Editor nicht mehr durch
    if (zug.current || offen.current || (!nurLesen && (m?.t ?? 0) < (sicher.current?.t ?? 0))) return;
    sicher.current = m;
    if (m?.namen) setNamen(m.namen);
    setze(m);
  };
  const text = JSON.stringify(vomServer ?? null);
  useEffect(() => uebernehmen(vomServer), [text]);
  useLiveAbfrage(
    welt,
    async () => {
      const r = await api.karteOeffnen(welt, dok);
      setNamen(r.namen);
      uebernehmen((r.dokument.daten as { gruppe?: GruppenMarker } | null)?.gruppe);
    },
    (e) => e.art === 'spieler' || (e.art === 'figur' && e.dok === dok),
    { aktiv: !nurLesen, nurLive: true },
  );

  const senden = async (a: Parameters<Gruppe['aendern']>[0]) => {
    offen.current++;
    try {
      const { gruppe } = await api.markerAendern(welt, { dok, ...a });
      sicher.current = gruppe;
      if (gruppe?.namen) setNamen(gruppe.namen);
    } catch (e) {
      fehlerMelden('Gruppe nicht geändert')(e);
    } finally {
      offen.current--;
      if (!offen.current && !zug.current) setze(sicher.current);
    }
  };
  const zugSenden = () => {
    const z = zug.current;
    if (!z?.punkt) return;
    const p = z.punkt;
    z.punkt = null;
    void senden(p);
  };
  useEffect(() => () => window.clearInterval(zug.current?.uhr), []);

  return {
    marker,
    namen,
    zieht,
    ziehbar: o.ziehbar && !!marker && !marker.aus,
    ziehen: (p) => {
      const m = jetzt.current;
      if (!m) return;
      const f = o.flaeche;
      const punkt = f ? { x: Math.min(f.b, Math.max(0, p.x)), y: Math.min(f.h, Math.max(0, p.y)) } : p;
      zug.current ??= { uhr: window.setInterval(() => !offen.current && zugSenden(), ZUG_TAKT_MS), punkt: null };
      zug.current.punkt = punkt;
      setZieht(true);
      setze({ ...m, ...punkt });
    },
    fertig: () => {
      if (!zug.current) return;
      window.clearInterval(zug.current.uhr);
      zugSenden();
      zug.current = null;
      setZieht(false);
      if (!offen.current) setze(sicher.current);
    },
    aendern: (a) => {
      if (jetzt.current) setze({ ...jetzt.current, ...a });
      void senden(a);
    },
  };
}

/** Nur die Zeichnung mit Name; für Vorschau, PNG und als Teil von `GruppeSvg` */
export function GruppeZeichen({ marker, f = 1 }: { marker: GruppenMarker; f?: number }) {
  return (
    <g transform={`scale(${f})`} fillRule="nonzero" strokeLinejoin="round">
      {GRUPPE_TEILE.map((t, i) => (
        <path key={i} d={t.d} fill={t.fill ?? 'none'} stroke={t.stroke} strokeWidth={t.w} />
      ))}
      <text y={15} textAnchor="middle" fontFamily='"Palatino Linotype", Palatino, Georgia, serif' fontWeight="bold" fontSize={13} fill="#5c1420" stroke="#fff6e0" strokeWidth={3.6} strokeLinejoin="round" paintOrder="stroke">
        {gruppenName(marker)}
      </text>
    </g>
  );
}

export function GruppeSvg(p: {
  gruppe: Gruppe;
  /** Einheiten der Karte → SVG */
  zelle?: number;
  f: number;
  /** Bildpunkte des Bildschirms je SVG-Einheit */
  k: number;
  /** Werkzeug zeichnet gerade auf die Karte: Klicks gehen hindurch */
  durchlaessig?: boolean;
  gewaehlt?: boolean;
  punkt: (cx: number, cy: number) => Punkt;
  onKlick?: () => void;
}) {
  const { marker: m, namen, ziehbar } = p.gruppe;
  const Z = p.zelle ?? 1;
  const [offen, setOffen] = useState(false);
  const griff = useRef<{ sx: number; sy: number; dx: number; dy: number; bewegt: boolean; offen: boolean } | null>(null);
  if (!m || m.aus) return null;
  const name = gruppenName(m);
  const los = (e: RPointerEvent, klick: boolean) => {
    const g = griff.current;
    griff.current = null;
    if (!g) return;
    e.stopPropagation();
    if (g.bewegt) p.gruppe.fertig();
    else if (klick) {
      setOffen(!g.offen);
      p.onKlick?.();
    }
  };
  const zeilen = namen.length > 10 ? [...namen.slice(0, 9), `und ${namen.length - 9} weitere`] : namen;
  const breit = Math.max(70, ...zeilen.map((z) => z.length * 7.4 + 22));
  return (
    <g className={'gm' + (ziehbar ? ' gm-ziehbar' : '') + (p.gruppe.zieht ? ' gm-zieht' : '')} style={{ transform: `translate(${m.x * Z}px,${m.y * Z}px)` }}>
      <g
        className="gm-griff"
        opacity={m.nurDm ? 0.6 : undefined}
        pointerEvents={p.durchlaessig ? 'none' : undefined}
        role="button"
        tabIndex={p.durchlaessig ? -1 : 0}
        aria-label={`${name}${namen.length ? ': ' + namen.join(', ') : ''}${m.nurDm ? ' (nur für die Spielleitung)' : ''}`}
        onPointerEnter={(e) => e.pointerType === 'mouse' && setOffen(true)}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setOffen(false)}
        onFocus={() => !griff.current && setOffen(true)}
        onBlur={() => setOffen(false)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          e.stopPropagation();
          setOffen((x) => !x);
          p.onKlick?.();
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          const w = p.punkt(e.clientX, e.clientY);
          griff.current = { sx: e.clientX, sy: e.clientY, dx: m.x - w.x, dy: m.y - w.y, bewegt: false, offen: offen && e.pointerType !== 'mouse' };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const g = griff.current;
          if (!g) return;
          e.stopPropagation();
          if (!g.bewegt && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < 5) return;
          if (!ziehbar) return;
          g.bewegt = true;
          setOffen(false);
          const w = p.punkt(e.clientX, e.clientY);
          p.gruppe.ziehen({ x: w.x + g.dx, y: w.y + g.dy });
        }}
        onPointerUp={(e) => los(e, true)}
        onPointerCancel={(e) => los(e, false)}
      >
        {/* Trefferfläche: auf dem Bildschirm nie kleiner als ein Finger */}
        <circle className="km-nur-ansicht" cy={GRUPPE_MITTE * p.f} r={Math.max(20 * p.f, 22 / p.k)} fill="transparent" />
        {p.gewaehlt && <circle className="km-nur-ansicht gm-gewaehlt" cy={GRUPPE_MITTE * p.f} r={24 * p.f} style={{ strokeWidth: 3 / p.k }} />}
        <GruppeZeichen marker={m} f={p.f} />
      </g>
      {offen && !p.gruppe.zieht && zeilen.length > 0 && (
        <g className="km-nur-ansicht gm-namen" pointerEvents="none" transform={`translate(0 ${-GRUPPE_HOCH * p.f}) scale(${1 / p.k})`}>
          <rect x={-breit / 2} y={-zeilen.length * 18 - 16} width={breit} height={zeilen.length * 18 + 10} rx={6} />
          {zeilen.map((z, i) => (
            <text key={i} y={(i - zeilen.length) * 18 + 4} textAnchor="middle">
              {z}
            </text>
          ))}
        </g>
      )}
    </g>
  );
}

/** Einstellungen der Spielleitung; `mitte` = Stelle für einen neuen Marker */
export function GruppenPanel(p: { gruppe: Gruppe; mitte: () => Punkt; onHin: () => void; onSchliessen: () => void }) {
  const { marker: m, namen, aendern } = p.gruppe;
  const [name, setName] = useState(m?.name ?? '');
  useEffect(() => setName(m?.name ?? ''), [m?.name]);
  const nameFertig = () => name.trim() !== (m?.name ?? '') && aendern({ name: name.trim() });
  return (
    <>
      <div className="km-panel-kopf">
        <h3>Gruppe</h3>
        <button onClick={p.onSchliessen} title="Schließen" aria-label="Schließen">
          ✕
        </button>
      </div>
      {!m || m.aus ? (
        <>
          <p className="leise gm-hinweis">Ein Marker für die ganze Gruppe. Am Spieltisch sehen ihn alle und verfolgen jede Bewegung.</p>
          <button className="primaer" onClick={() => aendern(m ? { aus: false } : p.mitte())}>
            {m ? 'Marker wieder zeigen' : 'Marker setzen'}
          </button>
        </>
      ) : (
        <>
          <label>
            Name
            <input value={name} maxLength={60} placeholder={GRUPPE_NAME} onChange={(e) => setName(e.target.value)} onBlur={nameFertig} onKeyDown={(e) => e.key === 'Enter' && nameFertig()} />
          </label>
          <p className="leise gm-hinweis">{namen.length ? namen.join(', ') : 'Noch keine Spieler in dieser Welt.'}</p>
          <label className="mini-check" title="Gilt nur für diese Karte, solange sie am Spieltisch liegt">
            <input type="checkbox" checked={!!m.frei} onChange={(e) => aendern({ frei: e.target.checked })} /> Spieler dürfen ihn bewegen
          </label>
          <label className="mini-check" title="Spieler sehen den Marker nicht">
            <input type="checkbox" checked={!!m.nurDm} onChange={(e) => aendern({ nurDm: e.target.checked })} /> 🔒 Nur für die Spielleitung
          </label>
          <button onClick={p.onHin}>Zur Gruppe springen</button>
          <button onClick={() => aendern({ aus: true })}>Ausblenden</button>
        </>
      )}
    </>
  );
}
