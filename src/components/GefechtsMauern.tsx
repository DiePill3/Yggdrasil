// Mauern frei setzen (P22): Darstellung der Linienzüge (auch für PNG/Vorschau), Zeichenwerkzeug der Spielleitung
// (Linienzug, Rechteck, Kreis; Einrasten an Hexecken/-mitten/Kantenmitten, Umschalt oder Alt = frei),
// Punkte ziehen, Segmente teilen/löschen/abtrennen, Türen schalten (Spielleitung: Doppelklick; Spieler: Klick neben der Figur).
// Regeln und Datenmodell in src/mauern.ts.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import type { Punkt } from '../hex';
import { FELD_PX, LAYOUT, neueId } from '../gefechtskarte';
import type { GefechtsDaten } from '../gefechtskarte';
import {
  MAUER_ARTEN,
  TUER_ZUSTAENDE,
  einrasten,
  kreis,
  mauerArt,
  naechstesSegment,
  punktEinfuegen,
  punktEntfernen,
  rechteck,
  segmentAbtrennen,
  segmentAnzahl,
  segmentEntfernen,
  segmente,
  spielerTuerAnwenden,
  stempelZuMauern,
  tuerZustand,
} from '../mauern';
import type { GkMauer, MauerArt, TuerZustand } from '../mauern';
import { stempelArt } from '../stempel';
import { fein, useGkGrafik } from './GefechtsGrafik';
import '../styles/mauern.css';

const pfad = (m: Pick<GkMauer, 'punkte' | 'zu'>) =>
  'M' + m.punkte.map((p) => `${p.x},${p.y}`).join('L') + (m.zu && m.punkte.length >= 3 ? 'Z' : '');
const BREITE = FELD_PX * 0.16;

/** Segment in eigenen Koordinaten: x längs (−L/2 … L/2), y quer; `f(L)` zeichnet */
function AmSegment({ a, b, f }: { a: Punkt; b: Punkt; f: (L: number) => ReactNode }) {
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  const w = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  return <g transform={`translate(${r1((a.x + b.x) / 2)},${r1((a.y + b.y) / 2)}) rotate(${r1(w)})`}>{f(L)}</g>;
}
const TINTE = '#2e261f';
const SCHATTEN = 'translate(2.5,3.5)';

/** Mauer mit Tiefe (P21, ab Stufe mittel): Schlagschatten, Bruchstein, Lichtkante; Türen und Fenster als Symbole */
function MauerFeinSvg({ m, dm, id }: { m: GkMauer; dm: boolean; id: string }) {
  const d = pfad(m);
  const z = tuerZustand(m);
  const segs = segmente(m);
  const pfosten = (L: number, hoch: number) => (
    <>
      <rect x={-L / 2 - 1} y={-hoch / 2} width={BREITE * 0.9} height={hoch} rx={1.5} style={{ fill: `url(#${id}-mauer)`, stroke: TINTE, strokeWidth: 1.6 }} />
      <rect x={L / 2 + 1 - BREITE * 0.9} y={-hoch / 2} width={BREITE * 0.9} height={hoch} rx={1.5} style={{ fill: `url(#${id}-mauer)`, stroke: TINTE, strokeWidth: 1.6 }} />
    </>
  );
  switch (m.art) {
    case 'tuer':
      return (
        <g className={'gk-mauer gk-mauer-tuer gk-tuer-' + z}>
          {segs.map((s, i) => (
            <AmSegment
              key={i}
              a={s.a}
              b={s.b}
              f={(L) => {
                const p = BREITE * 0.9;
                const blatt = L - 2 * p + 2;
                const dick = BREITE * 0.85;
                const holz = z === 'verschlossen' ? '#7c4f22' : '#a8743d';
                const tuerblatt = (
                  <>
                    <rect x={0} y={-dick / 2} width={blatt} height={dick} rx={1.2} style={{ fill: holz, stroke: TINTE, strokeWidth: 1.6 }} />
                    <path d={`M2,${r1(-dick * 0.15)}H${r1(blatt - 2)}M2,${r1(dick * 0.15)}H${r1(blatt - 2)}`} style={{ stroke: '#5a3a1c', strokeWidth: 0.7, opacity: 0.8 }} />
                  </>
                );
                return (
                  <>
                    <rect x={-L / 2} y={-BREITE * 0.7} width={L} height={BREITE * 1.4} transform={SCHATTEN} style={{ fill: '#000', opacity: z === 'offen' ? 0.12 : 0.25 }} />
                    {z === 'offen' ? (
                      <>
                        {/* Schwenkbogen und aufgeschwungenes Türblatt an der linken Angel */}
                        <path d={`M${r1(L / 2 - p)},0A${r1(blatt)} ${r1(blatt)} 0 0 0 ${r1(-L / 2 + p)},${r1(-blatt)}`} style={{ stroke: TINTE, strokeWidth: 1, strokeDasharray: '3 3', opacity: 0.7 }} />
                        <g transform={`translate(${r1(-L / 2 + p)},0) rotate(-90)`}>{tuerblatt}</g>
                      </>
                    ) : (
                      <g transform={`translate(${r1(-L / 2 + p - 1)},0)`}>
                        {tuerblatt}
                        <circle cx={r1(blatt - 5)} cy={0} r={1.8} style={{ fill: '#d9b45a', stroke: TINTE, strokeWidth: 0.8 }} />
                      </g>
                    )}
                    {pfosten(L, BREITE * 1.7)}
                  </>
                );
              }}
            />
          ))}
          {z === 'verschlossen' && segs[0] && (
            <g transform={`translate(${(segs[0].a.x + segs[0].b.x) / 2},${(segs[0].a.y + segs[0].b.y) / 2})`} className="gk-tuer-schloss">
              <circle r={BREITE * 0.75} />
              <rect x={-BREITE * 0.3} y={-BREITE * 0.15} width={BREITE * 0.6} height={BREITE * 0.5} rx={1} />
            </g>
          )}
        </g>
      );
    case 'fenster':
      return (
        <g className="gk-mauer gk-mauer-fenster">
          {segs.map((s, i) => (
            <AmSegment
              key={i}
              a={s.a}
              b={s.b}
              f={(L) => {
                const p = BREITE * 0.9;
                const dick = BREITE * 0.95;
                const innen = L - 2 * p;
                const sprossen = Math.max(1, Math.round(innen / (FELD_PX * 0.55)));
                return (
                  <>
                    <rect x={-L / 2} y={-BREITE * 0.6} width={L} height={BREITE * 1.2} transform={SCHATTEN} style={{ fill: '#000', opacity: 0.16 }} />
                    <rect x={-L / 2 + p - 1} y={-dick / 2} width={innen + 2} height={dick} style={{ fill: '#cfe8f3', stroke: TINTE, strokeWidth: 1.6 }} />
                    {Array.from({ length: sprossen - 1 }, (_, k) => {
                      const x = -innen / 2 + ((k + 1) * innen) / sprossen;
                      return <path key={k} d={`M${r1(x)},${r1(-dick / 2)}V${r1(dick / 2)}`} style={{ stroke: TINTE, strokeWidth: 1.4 }} />;
                    })}
                    <path d={`M${r1(-innen / 2 + 2)},0H${r1(innen / 2 - 2)}`} style={{ stroke: TINTE, strokeWidth: 0.8, opacity: 0.7 }} />
                    <path d={`M${r1(-innen / 2 + 3)},${r1(dick * 0.3)}l${r1(dick * 0.5)},${r1(-dick * 0.6)}`} style={{ stroke: '#ffffff', strokeWidth: 1.2, opacity: 0.8 }} />
                    {pfosten(L, BREITE * 1.6)}
                  </>
                );
              }}
            />
          ))}
        </g>
      );
    case 'unsichtbar':
      return dm ? (
        <g className="gk-mauer gk-mauer-unsichtbar">
          <path d={d} strokeWidth={BREITE * 0.4} strokeDasharray={`${BREITE * 0.6} ${BREITE * 0.5}`} />
        </g>
      ) : null;
    case 'niedrig':
      return (
        <g className="gk-mauer gk-mauer-niedrig">
          <path d={d} transform="translate(1.5,2)" style={{ stroke: '#000', opacity: 0.18 }} strokeWidth={BREITE * 0.8} />
          <path className="gk-mauer-rand" d={d} strokeWidth={BREITE * 0.75} />
          <path d={d} style={{ stroke: `url(#${id}-mauer)` }} strokeWidth={BREITE * 0.5} />
          <path className="gk-niedrig-kern" d={d} strokeWidth={BREITE * 0.2} strokeDasharray={`${BREITE * 0.7} ${BREITE * 0.35}`} style={{ opacity: 0.6 }} />
        </g>
      );
    default:
      return (
        <g className="gk-mauer gk-mauer-voll">
          <path d={d} transform={SCHATTEN} style={{ stroke: '#000', opacity: 0.28 }} strokeWidth={BREITE * 1.6 + 2} />
          <path className="gk-mauer-rand" d={d} strokeWidth={BREITE * 1.6} />
          <path d={d} style={{ stroke: `url(#${id}-mauer)` }} strokeWidth={BREITE * 1.25} />
          <path d={d} transform="translate(-1,-1.4)" style={{ stroke: '#ffffff', opacity: 0.25 }} strokeWidth={BREITE * 0.2} />
        </g>
      );
  }
}
const r1 = (v: number) => Math.round(v * 10) / 10;

/** Eine Mauer als SVG (Breiten in Kartenpunkten, damit sie mit der Karte skalieren) */
function MauerSvg({ m, dm }: { m: GkMauer; dm: boolean }) {
  const g = useGkGrafik();
  if (fein(g)) return <MauerFeinSvg m={m} dm={dm} id={g.id} />;
  const d = pfad(m);
  const z = tuerZustand(m);
  switch (m.art) {
    case 'tuer': {
      const mitte = segmente(m).map((s) => ({ x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 }))[0];
      return (
        <g className={'gk-mauer gk-mauer-tuer gk-tuer-' + z}>
          {z === 'offen' ? (
            <path className="gk-tuer-offen" d={d} strokeWidth={BREITE * 0.55} strokeDasharray={`${BREITE * 0.9} ${BREITE * 0.9}`} />
          ) : (
            <>
              <path className="gk-mauer-rand" d={d} strokeWidth={BREITE * 1.15} />
              <path className="gk-tuer-blatt" d={d} strokeWidth={BREITE * 0.75} />
            </>
          )}
          {z === 'verschlossen' && mitte && (
            <g transform={`translate(${mitte.x},${mitte.y})`} className="gk-tuer-schloss">
              <circle r={BREITE * 0.75} />
              <rect x={-BREITE * 0.3} y={-BREITE * 0.15} width={BREITE * 0.6} height={BREITE * 0.5} rx={1} />
            </g>
          )}
        </g>
      );
    }
    case 'fenster':
      return (
        <g className="gk-mauer gk-mauer-fenster">
          <path className="gk-mauer-rand" d={d} strokeWidth={BREITE * 0.95} />
          <path className="gk-fenster-glas" d={d} strokeWidth={BREITE * 0.5} />
        </g>
      );
    case 'unsichtbar':
      return dm ? (
        <g className="gk-mauer gk-mauer-unsichtbar">
          <path d={d} strokeWidth={BREITE * 0.4} strokeDasharray={`${BREITE * 0.6} ${BREITE * 0.5}`} />
        </g>
      ) : null;
    case 'niedrig':
      return (
        <g className="gk-mauer gk-mauer-niedrig">
          <path className="gk-mauer-rand" d={d} strokeWidth={BREITE * 0.75} />
          <path className="gk-niedrig-kern" d={d} strokeWidth={BREITE * 0.45} strokeDasharray={`${BREITE * 0.7} ${BREITE * 0.35}`} />
        </g>
      );
    default:
      return (
        <g className="gk-mauer gk-mauer-voll">
          <path className="gk-mauer-rand" d={d} strokeWidth={BREITE * 1.2} />
          <path className="gk-mauer-kern" d={d} strokeWidth={BREITE * 0.62} />
        </g>
      );
  }
}

/**
 * Alle Mauern; `treffer` legt unsichtbare, breite Trefferflächen darüber (alle = Zeichenwerkzeug, tueren = Türen schalten).
 * `dm` = Spielleitung: unsichtbare Wände gestrichelt, „nur DM“ blass.
 */
export function MauernSvg({ mauern, dm, treffer, inv = 1 }: { mauern: GkMauer[]; dm: boolean; treffer?: 'alle' | 'tueren'; inv?: number }) {
  if (!mauern.length) return null;
  return (
    <g className="gk-mauern">
      {mauern.map((m) => (
        <g key={m.id} className={m.nurDm ? 'gk-nurdm' : undefined}>
          <MauerSvg m={m} dm={dm} />
        </g>
      ))}
      {treffer &&
        mauern
          .filter((m) => treffer === 'alle' || m.art === 'tuer')
          .map((m) => (
            <path
              key={'t' + m.id}
              className={'gk-mauer-treffer' + (m.art === 'tuer' ? ' gk-tuer-treffer' : '')}
              d={pfad(m)}
              strokeWidth={Math.max(BREITE * 1.4, 14 * inv)}
              data-mauer={m.id}
              {...(m.art === 'tuer' ? { 'data-tuer': m.id } : {})}
            >
              {m.art === 'tuer' && <title>{dm ? 'Doppelklick: Tür öffnen/schließen' : tuerZustand(m) === 'verschlossen' ? 'Verschlossen' : 'Klick: Tür öffnen/schließen (Figur muss daneben stehen)'}</title>}
            </path>
          ))}
    </g>
  );
}

type Form = 'linie' | 'rechteck' | 'kreis';
export interface MauerVorgabe {
  art: MauerArt;
  form: Form;
  ecken: number;
}
type Auswahl = { id: string; seg: number } | null;

interface Optionen {
  daten: GefechtsDaten;
  /** Spielleitung (Editor) */
  dm: boolean;
  /** Werkzeug „Mauern“ aktiv */
  aktiv: boolean;
  /** Einrasten eingeschaltet (Kopfleiste der Palette) */
  einrastenAn: boolean;
  aendern: (f: (d: GefechtsDaten) => GefechtsDaten) => void;
  setDaten: Dispatch<SetStateAction<GefechtsDaten>>;
  merken: () => void;
  inv: number;
  maus: Punkt | null;
  /** Spieler am Spieltisch: Tür über den Server schalten */
  spielerId?: string;
  onTuerSpieler?: (id: string, zustand: 'offen' | 'zu') => Promise<unknown>;
  onFehler: (e: unknown) => void;
  onSchliessen: () => void;
}

/** Zeichenwerkzeug und Türschalter; die Gefechtskarte reicht Zeiger- und Tastaturereignisse durch. */
export function useMauerWerkzeug(o: Optionen) {
  const [vorgabe, setVorgabe] = useState<MauerVorgabe>({ art: 'mauer', form: 'linie', ecken: 16 });
  const [entwurf, setEntwurf] = useState<Punkt[] | null>(null);
  const [zieh, setZieh] = useState<Punkt | null>(null);
  const [auswahl, setAuswahl] = useState<Auswahl>(null);
  const [frei, setFrei] = useState(false);
  const griff = useRef<{ id: string; i: number; bewegt: boolean } | null>(null);
  const tuerKlick = useRef<string | null>(null);
  /** Kurze Meldung für Spieler (der Spieltisch zeigt Fehler sonst nicht an) */
  const [meldung, setMeldung] = useState('');
  useEffect(() => {
    if (!meldung) return;
    const uhr = window.setTimeout(() => setMeldung(''), 3500);
    return () => window.clearTimeout(uhr);
  }, [meldung]);
  const fehlerMelden = (e: unknown) => {
    setMeldung(e instanceof Error ? e.message : String(e));
    o.onFehler(e);
  };
  const mauern = o.daten.mauern;
  const gewaehlt = auswahl ? (mauern.find((m) => m.id === auswahl.id) ?? null) : null;

  /** Alle Mauerpunkte als zusätzliche Fangpunkte (ohne die gerade gezogene Mauer) */
  const fang = useMemo(() => mauern.flatMap((m) => m.punkte), [mauern]);
  const fangen = (p: Punkt, ohne?: string, freiJetzt = frei) =>
    einrasten(p, LAYOUT, { frei: freiJetzt || !o.einrastenAn, extra: ohne ? mauern.filter((m) => m.id !== ohne).flatMap((m) => m.punkte) : fang });

  const neueMauer = (punkte: Punkt[], zu: boolean) => {
    const sauber = punkte.filter((p, i) => i === 0 || p.x !== punkte[i - 1].x || p.y !== punkte[i - 1].y);
    if (zu && sauber.length > 3 && sauber[0].x === sauber[sauber.length - 1].x && sauber[0].y === sauber[sauber.length - 1].y) sauber.pop();
    if (sauber.length < 2) return;
    const m: GkMauer = { id: neueId(), art: vorgabe.art, punkte: sauber, ...(zu && sauber.length >= 3 ? { zu: true } : {}) };
    o.aendern((d) => ({ ...d, mauern: [...d.mauern, m] }));
    setAuswahl({ id: m.id, seg: 0 });
  };
  const fertig = (zu = false) => {
    if (entwurf) neueMauer(entwurf, zu);
    setEntwurf(null);
  };
  const mauerAendern = (id: string, f: (m: GkMauer) => GkMauer | GkMauer[] | null) =>
    o.aendern((d) => ({ ...d, mauern: d.mauern.flatMap((m) => (m.id === id ? (f(m) ?? []) : [m])) }));
  const entfernen = (id: string) => {
    mauerAendern(id, () => null);
    setAuswahl(null);
  };
  /** Spielleitung: Tür auf/zu (verschlossen → offen) */
  const tuerUmschalten = (m: GkMauer) =>
    mauerAendern(m.id, (x) => {
      const n: GkMauer = { ...x, t: Date.now() };
      if (tuerZustand(x) === 'offen') delete n.tuer;
      else n.tuer = 'offen';
      return n;
    });
  const tuerSetzen = (id: string, z: TuerZustand) =>
    mauerAendern(id, (x) => {
      const n: GkMauer = { ...x, t: Date.now() };
      if (z === 'zu') delete n.tuer;
      else n.tuer = z;
      return n;
    });
  /** Spieler: Tür neben der eigenen Figur schalten (der Server prüft noch einmal) */
  const tuerSpieler = (id: string) => {
    if (!o.spielerId || !o.onTuerSpieler) return;
    const m = mauern.find((x) => x.id === id);
    if (!m) return;
    const zustand = tuerZustand(m) === 'offen' ? 'zu' : 'offen';
    const e = spielerTuerAnwenden(o.daten, o.spielerId, { id, zustand }, Date.now(), FELD_PX);
    if ('fehler' in e) return fehlerMelden(new Error(e.fehler));
    o.setDaten((d) => ({ ...d, mauern: e.mauern }));
    o.onTuerSpieler(id, zustand).catch(fehlerMelden);
  };

  const zielVon = (e: { target: EventTarget | null }) => e.target as Element;

  /** Zeiger gedrückt: true = verbraucht */
  const runter = (e: React.PointerEvent, pt: Punkt): boolean => {
    const ziel = zielVon(e);
    tuerKlick.current = null;
    if (!o.dm) {
      const t = ziel.closest('[data-tuer]')?.getAttribute('data-tuer');
      if (t && e.button === 0) tuerKlick.current = t;
      return false;
    }
    if (!o.aktiv || e.button !== 0) return false;
    const f = e.shiftKey || e.altKey;
    setFrei(f);
    const h = ziel.closest('[data-mauer-punkt]')?.getAttribute('data-mauer-punkt');
    if (h && !entwurf) {
      const [id, i] = h.split('|');
      griff.current = { id, i: Number(i), bewegt: false };
      return true;
    }
    const p = fangen(pt, undefined, f);
    if (entwurf) {
      const erster = entwurf[0];
      const letzter = entwurf[entwurf.length - 1];
      if (entwurf.length >= 3 && Math.hypot(p.x - erster.x, p.y - erster.y) < 8 * o.inv) {
        fertig(true);
        return true;
      }
      if (p.x !== letzter.x || p.y !== letzter.y) setEntwurf([...entwurf, p]);
      return true;
    }
    const id = ziel.closest('[data-mauer]')?.getAttribute('data-mauer');
    const m = id ? mauern.find((x) => x.id === id) : undefined;
    if (m) {
      setAuswahl({ id: m.id, seg: naechstesSegment(m, pt).i });
      return true;
    }
    setAuswahl(null);
    if (vorgabe.form === 'linie') setEntwurf([p]);
    else setZieh(p);
    return true;
  };

  const bewegen = (e: React.PointerEvent, pt: Punkt, weg: boolean): boolean => {
    if (weg) tuerKlick.current = null;
    if (!o.dm) return false;
    const f = e.shiftKey || e.altKey;
    if (f !== frei) setFrei(f);
    const g = griff.current;
    if (g) {
      if (!g.bewegt) {
        if (!weg) return true;
        g.bewegt = true;
        o.merken();
      }
      const p = fangen(pt, g.id, f);
      o.setDaten((d) => ({ ...d, mauern: d.mauern.map((m) => (m.id === g.id ? { ...m, punkte: m.punkte.map((q, i) => (i === g.i ? p : q)) } : m)) }));
      return true;
    }
    return !!zieh;
  };

  const loslassen = (): boolean => {
    const t = tuerKlick.current;
    tuerKlick.current = null;
    if (t) {
      tuerSpieler(t);
      return true;
    }
    if (griff.current) {
      griff.current = null;
      return true;
    }
    if (zieh && o.maus) {
      const b = fangen(o.maus);
      const a = zieh;
      setZieh(null);
      if (Math.hypot(b.x - a.x, b.y - a.y) < 4) return true;
      neueMauer(vorgabe.form === 'kreis' ? kreis(a, b, vorgabe.ecken) : rechteck(a, b), true);
      return true;
    }
    if (zieh) setZieh(null);
    return false;
  };

  const doppelklick = (e: React.MouseEvent, pt: Punkt): boolean => {
    if (!o.dm) return false;
    if (entwurf) {
      fertig(false);
      return true;
    }
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const tid = el?.closest('[data-tuer]')?.getAttribute('data-tuer');
    const tuer = tid ? mauern.find((m) => m.id === tid) : undefined;
    if (tuer) {
      tuerUmschalten(tuer);
      return true;
    }
    if (!o.aktiv) return false;
    const id = el?.closest('[data-mauer]')?.getAttribute('data-mauer');
    const m = id ? mauern.find((x) => x.id === id) : undefined;
    if (m) {
      // Doppelklick auf ein Segment: dort einen Punkt einfügen
      const s = naechstesSegment(m, pt);
      mauerAendern(m.id, (x) => punktEinfuegen(x, s.i, fangen(s.q, x.id)));
      setAuswahl({ id: m.id, seg: s.i });
      return true;
    }
    return false;
  };

  /** Tastatur: true = verbraucht */
  const taste = (e: KeyboardEvent): boolean => {
    if (!o.dm) return false;
    if (entwurf) {
      if (e.key === 'Enter') fertig(false);
      else if (e.key === 'Escape') setEntwurf(null);
      else if (e.key === 'Backspace' || e.key === 'Delete') setEntwurf(entwurf.length > 1 ? entwurf.slice(0, -1) : null);
      else return false;
      e.preventDefault();
      return true;
    }
    if (zieh && e.key === 'Escape') {
      setZieh(null);
      return true;
    }
    if (!o.aktiv) return false;
    if (auswahl && (e.key === 'Delete' || e.key === 'Backspace')) {
      e.preventDefault();
      entfernen(auswahl.id);
      return true;
    }
    if (auswahl && e.key === 'Escape') {
      setAuswahl(null);
      return true;
    }
    const n = Number(e.key);
    if (n >= 1 && n <= MAUER_ARTEN.length && !e.ctrlKey && !e.metaKey) {
      setVorgabe((v) => ({ ...v, art: MAUER_ARTEN[n - 1].id }));
      return true;
    }
    return false;
  };

  // ---------- Darstellung ----------
  const mausFang = o.aktiv && o.dm && o.maus ? fangen(o.maus) : null;
  const svg: ReactNode = o.dm && (o.aktiv || entwurf) && (
    <g className="gk-mauer-werkzeug" pointerEvents="none">
      {gewaehlt && (
        <>
          <path className="gk-mauer-gewaehlt" d={pfad(gewaehlt)} strokeWidth={BREITE * 1.9} />
          {(() => {
            const s = segmente(gewaehlt)[auswahl!.seg];
            return s ? <path className="gk-mauer-segment" d={`M${s.a.x},${s.a.y}L${s.b.x},${s.b.y}`} strokeWidth={BREITE * 1.2} /> : null;
          })()}
        </>
      )}
      {entwurf && (
        <>
          <path className="gk-mauer-entwurf" d={pfad({ punkte: mausFang ? [...entwurf, mausFang] : entwurf })} strokeWidth={BREITE} />
          {entwurf.map((p, i) => (
            <circle key={i} className="gk-mauer-entwurf-punkt" cx={p.x} cy={p.y} r={(i === 0 ? 5 : 3.5) * o.inv} strokeWidth={1.5 * o.inv} />
          ))}
        </>
      )}
      {zieh && mausFang && (
        <path className="gk-mauer-entwurf" d={pfad({ punkte: vorgabe.form === 'kreis' ? kreis(zieh, mausFang, vorgabe.ecken) : rechteck(zieh, mausFang), zu: true })} strokeWidth={BREITE} />
      )}
      {mausFang && !griff.current && <circle className={'gk-mauer-fang' + (frei ? ' frei' : '')} cx={mausFang.x} cy={mausFang.y} r={4 * o.inv} strokeWidth={1.5 * o.inv} />}
    </g>
  );
  /** Ziehpunkte der gewählten Mauer (bekommen Zeigerereignisse) */
  const griffe: ReactNode =
    o.dm && o.aktiv && gewaehlt && !entwurf ? (
      <g className="gk-mauer-griffe">
        {gewaehlt.punkte.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={6 * o.inv} strokeWidth={2 * o.inv} data-mauer-punkt={`${gewaehlt.id}|${i}`}>
            <title>Ziehen verschiebt den Punkt · Rechtsklick entfernt ihn</title>
          </circle>
        ))}
      </g>
    ) : null;
  /** Rechtsklick auf einen Ziehpunkt: Punkt entfernen */
  const rechtsklick = (e: React.MouseEvent): boolean => {
    if (!o.dm || !o.aktiv) return false;
    if (entwurf) {
      e.preventDefault();
      fertig(false);
      return true;
    }
    const h = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-mauer-punkt]')?.getAttribute('data-mauer-punkt');
    e.preventDefault();
    if (!h) return true;
    const [id, i] = h.split('|');
    mauerAendern(id, (m) => punktEntfernen(m, Number(i)));
    return true;
  };

  const wandStempel = o.daten.stempel.filter((s) => stempelArt(s.art)?.blockiert).length;
  const umwandeln = () => {
    o.aendern((d) => {
      const { mauern: neu, rest } = stempelZuMauern(d.stempel, stempelArt, FELD_PX);
      return { ...d, stempel: rest, mauern: [...d.mauern, ...neu] };
    });
  };

  const panel: ReactNode =
    o.dm && o.aktiv ? (
      <aside className="gk-panel gk-mauer-panel" onPointerDown={(e) => e.stopPropagation()}>
        <div className="gk-panel-kopf">
          <h3>Mauern</h3>
          <button onClick={o.onSchliessen} title="Werkzeug beenden (Esc)">
            ✕
          </button>
        </div>
        <div className="gk-mauer-arten">
          {MAUER_ARTEN.map((a, i) => (
            <button key={a.id} className={vorgabe.art === a.id ? 'aktiv' : ''} onClick={() => setVorgabe((v) => ({ ...v, art: a.id }))} title={`${a.name}: ${a.hinweis} (Taste ${i + 1})`}>
              <span className={'gk-mauer-muster gk-muster-' + a.id} />
              <span>{a.kurz}</span>
            </button>
          ))}
        </div>
        <div className="gk-zeile gk-mauer-formen">
          {(
            [
              ['linie', '⟋ Linienzug'],
              ['rechteck', '▭ Raum'],
              ['kreis', '◯ Turm'],
            ] as [Form, string][]
          ).map(([f, t]) => (
            <button key={f} className={vorgabe.form === f ? 'aktiv' : ''} onClick={() => setVorgabe((v) => ({ ...v, form: f }))}>
              {t}
            </button>
          ))}
        </div>
        {vorgabe.form === 'kreis' && (
          <label>
            Ecken des Kreises
            <input type="number" min={6} max={48} value={vorgabe.ecken} onChange={(e) => setVorgabe((v) => ({ ...v, ecken: Math.max(6, Math.min(48, Math.round(+e.target.value || 16))) }))} />
          </label>
        )}
        <p className="leise gk-klein">
          {vorgabe.form === 'linie'
            ? 'Klick setzt Punkte · Doppelklick, Enter oder Rechtsklick beendet · Klick auf den ersten Punkt schließt · Esc bricht ab'
            : vorgabe.form === 'kreis'
              ? 'Von der Mitte aus ziehen (Radius)'
              : 'Von Ecke zu Ecke ziehen'}
          . Punkte rasten an Hexecken, Feldmitten und Kantenmitten ein, Umschalt oder Alt = frei.
        </p>
        <label className="mini-check" title="Felder ohne Sichtlinie vom Ursprung zählen nicht zur Fläche (volle Deckung)">
          <input type="checkbox" checked={o.daten.mauernFlaechen} onChange={(e) => o.aendern((d) => ({ ...d, mauernFlaechen: e.target.checked }))} /> Mauern schirmen
          Zauberflächen ab
        </label>
        {wandStempel > 0 && (
          <button onClick={umwandeln} title="Kantenwände (Stempel) wirken auch so weiter. Umgewandelt werden sie zu Mauern, die sich frei bearbeiten lassen; die Stempel verschwinden dabei (Strg+Z macht es rückgängig).">
            {wandStempel} Wand-/Türstempel umwandeln
          </button>
        )}
        <p className="leise gk-klein">
          {mauern.length} {mauern.length === 1 ? 'Linienzug' : 'Linienzüge'}, {mauern.reduce((n, m) => n + segmentAnzahl(m), 0)} Segmente
        </p>
        {gewaehlt && auswahl && (
          <div className="gk-mauer-auswahl">
            <h4>Gewählt: {mauerArt(gewaehlt.art).name}</h4>
            <label>
              Art
              <select value={gewaehlt.art} onChange={(e) => mauerAendern(gewaehlt.id, (m) => ({ ...m, art: e.target.value as MauerArt, tuer: undefined }))}>
                {MAUER_ARTEN.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            {gewaehlt.art === 'tuer' && (
              <div className="gk-zeile gk-tuer-knoepfe">
                {TUER_ZUSTAENDE.map((z) => (
                  <button key={z.id} className={tuerZustand(gewaehlt) === z.id ? 'aktiv' : ''} onClick={() => tuerSetzen(gewaehlt.id, z.id)}>
                    {z.name}
                  </button>
                ))}
              </div>
            )}
            {gewaehlt.punkte.length >= 3 && (
              <label className="mini-check">
                <input type="checkbox" checked={!!gewaehlt.zu} onChange={(e) => mauerAendern(gewaehlt.id, (m) => ({ ...m, zu: e.target.checked || undefined }))} /> Geschlossen
                (Ring)
              </label>
            )}
            <label className="mini-check" title="Spieler sehen diese Mauer nicht, und für sie wirkt sie nicht">
              <input type="checkbox" checked={!!gewaehlt.nurDm} onChange={(e) => mauerAendern(gewaehlt.id, (m) => ({ ...m, nurDm: e.target.checked || undefined }))} /> 🔒 Nur
              für die Spielleitung
            </label>
            <h4>
              Segment {auswahl.seg + 1} von {segmentAnzahl(gewaehlt)}
            </h4>
            <div className="gk-zeile gk-mauer-seg">
              <button
                title="Punkt in der Mitte einfügen (auch: Doppelklick aufs Segment)"
                onClick={() => {
                  const s = segmente(gewaehlt)[auswahl.seg];
                  if (s) mauerAendern(gewaehlt.id, (m) => punktEinfuegen(m, auswahl.seg, { x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 }));
                }}
              >
                ✂ Teilen
              </button>
              <button
                title="Nur dieses Segment entfernen"
                onClick={() => {
                  mauerAendern(gewaehlt.id, (m) => segmentEntfernen(m, auswahl.seg, neueId));
                  setAuswahl(null);
                }}
              >
                ✕ Segment
              </button>
            </div>
            <label>
              Segment abtrennen als
              <select
                value=""
                onChange={(e) => {
                  const art = e.target.value as MauerArt;
                  if (!art) return;
                  let neu: GkMauer | null = null;
                  mauerAendern(gewaehlt.id, (m) => {
                    const r = segmentAbtrennen(m, auswahl.seg, art, neueId);
                    neu = r.neu;
                    return r.teile;
                  });
                  window.setTimeout(() => neu && setAuswahl({ id: (neu as GkMauer).id, seg: 0 }), 0);
                }}
              >
                <option value="">– wählen –</option>
                {MAUER_ARTEN.filter((a) => a.id !== gewaehlt.art).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <button className="gefahr" onClick={() => entfernen(gewaehlt.id)}>
              Linienzug entfernen <small>(Entf)</small>
            </button>
          </div>
        )}
      </aside>
    ) : null;

  const hinweis: ReactNode = meldung ? (
    <div className="baum-hinweis gk-hinweis gk-mauer-meldung" role="status">
      🚪 {meldung}
    </div>
  ) : o.dm && o.aktiv ? (
      <div className="baum-hinweis gk-hinweis">
        {entwurf
          ? `${entwurf.length} ${entwurf.length === 1 ? 'Punkt' : 'Punkte'} · Doppelklick oder Enter beendet · Rücktaste nimmt den letzten zurück · Esc bricht ab`
          : `${mauerArt(vorgabe.art).name}: ${mauerArt(vorgabe.art).hinweis} · Klick auf eine Mauer wählt sie · Tasten 1–5 wechseln die Art`}
      </div>
    ) : null;

  return {
    runter,
    bewegen,
    loslassen,
    doppelklick,
    rechtsklick,
    taste,
    svg,
    griffe,
    panel,
    hinweis,
    beschaeftigt: !!entwurf || !!zieh || !!griff.current,
    abbrechen: () => {
      setEntwurf(null);
      setZieh(null);
      setAuswahl(null);
    },
  };
}
