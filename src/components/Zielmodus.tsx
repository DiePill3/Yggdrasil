// Zielmodus der Gefechtskarte (P15): Fläche aus den Zauberdaten am Wirker bzw. an einem Punkt in Reichweite,
// Einzelziele nur in Reichweite (Rest ausgegraut mit Abstand), Zielanzahl, Filter nach Haltung (P3), dann Wurfkarte (P6).
// Die Gefechtskarte bindet `useZielmodus` ein: SVG über der Karte, Panel, Klick und Tasten. Regeln: src/zielen.ts.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Dokument } from '../types';
import type { Punkt } from '../hex';
import { FT_PRO_FELD, pxProFt } from '../hex';
import { LAYOUT, FELD_PX, neueId } from '../gefechtskarte';
import type { GefechtsDaten, GkFigur, GkStempel } from '../gefechtskarte';
import { flaechenText, getroffeneFelder, winkelZu } from '../messen';
import { FLAECHEN_FARBEN } from '../flaechen.mjs';
import type { Flaeche } from '../flaechen.mjs';
import { zielKandidaten } from '../wurfkarte.mjs';
import type { ZielKandidat } from '../wurfkarte.mjs';
import {
  dingGroesse,
  feldMitte,
  filterPasst,
  flaechenZiele,
  haltungVon,
  koerperRadius,
  ohneWirker,
  planFlaeche,
  punktAbstand,
  reichweitePruefen,
  zauberPlan,
  zielAbstand,
} from '../zielen';
import type { ZielDing, ZielFilter, ZielHaltung, ZielPlan, ZielSicht } from '../zielen';
import { zielSichtbar } from '../zielen';
import { planLaden, zielEmpfaengerAnmelden, zielVorgemerkt } from '../zielmodus';
import type { GeladenerPlan, ZielAnfrage } from '../zielmodus';
import { wurfkarteMitZielen } from '../wurfkarten';
import type { Wurfart } from '../wuerfel';
import { FlaecheSvg } from './GefechtsMessen';
import '../styles/zielen.css';

const FILTER_TEXT: Record<ZielFilter, string> = { alle: 'Alle', gegner: 'Nur Gegner', verbuendete: 'Nur Verbündete' };
const HALTUNG_TEXT: Record<ZielHaltung, string> = { freundlich: 'freundlich', neutral: 'neutral', feindlich: 'feindlich' };
const ART_TEXT: Record<Wurfart, string> = { nachteil: 'Nachteil', normal: 'Normal', vorteil: 'Vorteil' };
const fehlerText = (e: unknown) => (e instanceof Error ? e.message : String(e));

interface Zustand {
  anfrage: ZielAnfrage;
  geladen: GeladenerPlan | null;
  grad: number;
  wirker: string | null;
  filter: ZielFilter;
  /** Einzelziele; bei Geschossen mit Wiederholungen */
  gewaehlt: string[];
  /** Fläche: Ziele, die vom Vorschlag (getroffen und Filter) abweichen */
  umgeschaltet: string[];
  /** Fläche festgelegt: Punkt (Feldmitte) bzw. Richtung */
  fest: { punkt: Punkt; winkel: number } | null;
  art: Wurfart | null;
  liegen: boolean;
  verdeckt: boolean;
  laeuft: boolean;
  fehler: string;
}

export interface ZielmodusOptionen {
  welt: string;
  dokId: string;
  dm: boolean;
  spielerId?: string;
  /** Darf diese Ansicht zielen? (Spielleitung im Editor, Spieler mit eigener Figur am Spieltisch) */
  bereit: boolean;
  daten: GefechtsDaten;
  dokumente: Dokument[];
  /** Sichtbare Figuren und Stempel dieser Ansicht */
  figuren: GkFigur[];
  stempel: GkStempel[];
  istGegner: (art: string) => boolean;
  markiert: string | null;
  maus: Punkt | null;
  alt: boolean;
  inv: number;
  /** Fläche nach dem Wurf liegen lassen */
  onFlaeche: (f: Flaeche) => void;
  onStart: () => void;
  /** Mauern (P22): Sichtlinie für Einzelziele, bei `flaechen` auch für Flächen */
  sicht?: ZielSicht;
}

export interface Zielmodus {
  aktiv: boolean;
  svg: ReactNode;
  panel: ReactNode;
  /** Linksklick auf die Karte: true = verarbeitet */
  klick: (pt: Punkt, dingId: string | null) => boolean;
  /** Rechtsklick: ein Geschoss vom Ziel nehmen */
  rechtsklick: (dingId: string | null) => boolean;
  taste: (e: KeyboardEvent) => boolean;
}

export function useZielmodus(o: ZielmodusOptionen): Zielmodus {
  const [z, setZ] = useState<Zustand | null>(null);
  const oRef = useRef(o);
  oRef.current = o;

  // Wirker: Figur zum Bogen, Gegner-Marker zum Wertblock, sonst die markierte bzw. eigene Figur
  const wirkerVorschlag = (a: ZielAnfrage): string | null => {
    const { daten, markiert, spielerId, dm, stempel } = oRef.current;
    const q = a.vorlage.quelle;
    const eigene = daten.figuren.filter((f) => !dm && f.spieler === spielerId);
    if (q.art === 'bogen') {
      const f = (dm ? daten.figuren : eigene).find((x) => x.bogen === q.dok) ?? eigene[0];
      if (f) return f.id;
    }
    if (q.art === 'wertblock') {
      const passend = stempel.filter((s) => s.wertblock === q.dok);
      const p = passend.find((s) => s.id === markiert) ?? passend.find((s) => s.id === daten.kampf?.aktiv) ?? passend[0];
      if (p) return p.id;
    }
    if (!dm) return null;
    return markiert ?? null;
  };

  const starten = (a: ZielAnfrage): boolean => {
    const { dm, daten, spielerId, bereit } = oRef.current;
    if (!bereit) return false;
    // Spieler nur mit eigener Figur
    if (!dm && !daten.figuren.some((f) => f.spieler === spielerId)) return false;
    setZ({
      anfrage: a,
      geladen: null,
      grad: a.vorlage.grundgrad ?? 0,
      wirker: wirkerVorschlag(a),
      filter: 'alle',
      gewaehlt: [],
      umgeschaltet: [],
      fest: null,
      art: a.vorlage.art ?? null,
      liegen: false,
      verdeckt: false,
      laeuft: false,
      fehler: '',
    });
    oRef.current.onStart();
    planLaden(a, oRef.current.dokumente).then(
      (g) =>
        setZ((alt) =>
          alt && alt.anfrage === a
            ? {
                ...alt,
                geladen: g,
                grad: g.zauber ? Math.max(g.zauber.grad, alt.grad) : alt.grad,
                filter: g.plan.filter,
                liegen: g.plan.liegenLassen,
                // Ausstrahlung um den Wirker liegt sofort fest
                fest: g.plan.flaeche?.ursprung === 'um' ? { punkt: { x: 0, y: 0 }, winkel: 0 } : null,
              }
            : alt,
        ),
      (e) => setZ((alt) => (alt && alt.anfrage === a ? { ...alt, fehler: fehlerText(e) } : alt)),
    );
    return true;
  };

  // Als Empfänger anmelden; vorgemerkte Anfrage (Sprung vom Bogen zur Karte) abholen
  useEffect(() => {
    if (!o.bereit) return;
    const ab = zielEmpfaengerAnmelden(starten);
    const w = zielVorgemerkt();
    if (w) window.setTimeout(() => starten(w) || undefined, 0);
    return ab;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o.bereit]);

  const geladen = z?.geladen ?? null;
  // Plan mit dem gewählten Grad (Hochstufen: mehr Geschosse)
  const plan: ZielPlan | null = useMemo(
    () => (geladen ? (geladen.zauber ? zauberPlan(geladen.zauber, { grad: z!.grad, stufe: geladen.stufe }) : geladen.plan) : null),
    [geladen, z?.grad], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // Dinge der Karte (sichtbar in dieser Ansicht, also derselben Ebene) und mögliche Ziele (Kampfleiste bzw. alle).
  // Höhe (P12): Flughöhe aus dem Schnellmenü (P3) zählt beim Abstand mit
  const flug = (id: string) => {
    const h = o.daten.marken[id]?.hoehe;
    return typeof h === 'number' && Number.isFinite(h) ? h : 0;
  };
  const dinge = useMemo<(ZielDing & { art: 'figur' | 'gegner'; name: string })[]>(
    () => [
      ...o.figuren.map((f) => ({ id: f.id, x: f.x, y: f.y, n: dingGroesse(f), z: flug(f.id), art: 'figur' as const, name: f.name })),
      ...o.stempel.filter((s) => o.istGegner(s.art)).map((s) => ({ id: s.id, x: s.x, y: s.y, n: dingGroesse(s), z: flug(s.id), art: 'gegner' as const, name: s.name ?? 'Gegner' })),
    ],
    [o.figuren, o.stempel, o.daten.marken], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const kandidaten = useMemo(() => new Map<string, ZielKandidat>(zielKandidaten(o.daten).map((k) => [k.id, k])), [o.daten]);
  const wirker = z?.wirker ? (dinge.find((d) => d.id === z.wirker) ?? null) : null;

  // Bewertung je Ding: Abstand, Reichweite, Filter
  const bewertung = useMemo(() => {
    const m = new Map<string, { ft: number | null; ok: boolean; grund?: string; nachteil: boolean; haltung: ZielHaltung; name: string }>();
    if (!z || !plan) return m;
    for (const d of dinge) {
      const k = kandidaten.get(d.id);
      const haltung = haltungVon(d.id, d.art, o.daten.marken);
      const ft = wirker ? zielAbstand(wirker, d, LAYOUT) : null;
      const name = k?.name ?? d.name;
      if (!k) {
        m.set(d.id, { ft, ok: false, grund: 'nicht im Kampf', nachteil: false, haltung, name });
        continue;
      }
      if (!filterPasst(z.filter, haltung)) {
        m.set(d.id, { ft, ok: false, grund: z.filter === 'gegner' ? 'kein Gegner' : 'kein Verbündeter', nachteil: false, haltung, name });
        continue;
      }
      if (plan.art === 'einzel' && wirker && ft !== null) {
        const u = reichweitePruefen(plan, ft);
        if (u.ok && !zielSichtbar(wirker, d, LAYOUT, o.sicht)) m.set(d.id, { ft, ok: false, grund: 'hinter einer Mauer', nachteil: false, haltung, name });
        else m.set(d.id, u.ok ? { ft, ok: true, nachteil: u.nachteil, haltung, name } : { ft, ok: false, grund: u.grund, nachteil: false, haltung, name });
      } else m.set(d.id, { ft, ok: true, nachteil: false, haltung, name });
    }
    return m;
  }, [z, plan, dinge, kandidaten, wirker, o.daten.marken, o.sicht]);

  // Fläche: festgelegt oder Vorschau am Zeiger
  const flaeche = useMemo(() => {
    if (!z || !plan || plan.art !== 'flaeche' || !plan.flaeche) return null;
    const f = plan.flaeche;
    const raster = { breite: o.daten.breite, hoehe: o.daten.hoehe };
    let punkt: Punkt;
    let winkel: number;
    if (z.fest) {
      punkt = z.fest.punkt;
      winkel = z.fest.winkel;
    } else if (o.maus) {
      punkt = feldMitte(o.maus, LAYOUT);
      winkel = wirker && f.ursprung === 'selbst' ? winkelZu(wirker, o.maus, o.alt ? 0 : 30) : 0;
    } else return null;
    if (f.ursprung !== 'punkt' && !wirker) return null;
    const imBereich = f.ursprung !== 'punkt' || !wirker || plan.reichweite === null || punktAbstand(wirker, punkt, LAYOUT) <= plan.reichweite;
    const { mass, ursprung } = planFlaeche(f, wirker, punkt, winkel, LAYOUT);
    const frei = o.sicht?.flaechen ? o.sicht.frei : undefined;
    const getroffen = imBereich ? flaechenZiele(mass, ursprung, dinge, LAYOUT, raster, ohneWirker(f) ? wirker?.id : undefined, frei) : [];
    return { f, mass, ursprung, punkt, winkel, imBereich, getroffen, felder: getroffeneFelder(mass, ursprung, LAYOUT, raster, frei) };
  }, [z, plan, wirker, dinge, o.maus, o.alt, o.daten.breite, o.daten.hoehe, o.sicht]);

  /** Ziele der Fläche: getroffen und (Filter und Kampf) – abweichend umgeschaltete */
  const flaechenAuswahl = useMemo(() => {
    if (!flaeche || !z) return [];
    return flaeche.getroffen.filter((id) => (bewertung.get(id)?.ok ?? false) !== z.umgeschaltet.includes(id) && kandidaten.has(id));
  }, [flaeche, z, bewertung, kandidaten]);

  const ziele = plan?.art === 'flaeche' ? flaechenAuswahl : plan?.art === 'selbst' ? [] : (z?.gewaehlt ?? []);
  const nachteilVorschlag = plan?.art === 'einzel' && ziele.some((id) => bewertung.get(id)?.nachteil);
  const art: Wurfart = z?.art ?? (nachteilVorschlag ? 'nachteil' : 'normal');

  const abbrechen = () => setZ(null);

  const klick = (pt: Punkt, dingId: string | null): boolean => {
    if (!z) return false;
    if (!plan) return true;
    if (plan.art === 'einzel') {
      const b = dingId ? bewertung.get(dingId) : undefined;
      if (!dingId || !b) return false;
      if (!b.ok) return true;
      setZ((alt) => {
        if (!alt) return alt;
        const g = alt.gewaehlt;
        if (plan.mehrfach) return g.length < plan.anzahl ? { ...alt, gewaehlt: [...g, dingId] } : alt;
        if (g.includes(dingId)) return { ...alt, gewaehlt: g.filter((x) => x !== dingId) };
        if (plan.anzahl <= 1) return { ...alt, gewaehlt: [dingId] };
        return g.length < plan.anzahl ? { ...alt, gewaehlt: [...g, dingId] } : alt;
      });
      return true;
    }
    if (plan.art === 'flaeche' && flaeche) {
      if (z.fest && dingId && flaeche.getroffen.includes(dingId)) {
        setZ((alt) => alt && { ...alt, umgeschaltet: alt.umgeschaltet.includes(dingId) ? alt.umgeschaltet.filter((x) => x !== dingId) : [...alt.umgeschaltet, dingId] });
        return true;
      }
      if (plan.flaeche?.ursprung === 'um') return !!dingId;
      if (!flaeche.imBereich && !z.fest) return true;
      const neu = { punkt: feldMitte(pt, LAYOUT), winkel: wirker && plan.flaeche?.ursprung === 'selbst' ? winkelZu(wirker, pt, o.alt ? 0 : 30) : 0 };
      if (z.fest && plan.flaeche?.ursprung === 'punkt' && wirker && plan.reichweite !== null && punktAbstand(wirker, neu.punkt, LAYOUT) > plan.reichweite) return true;
      setZ((alt) => alt && { ...alt, fest: neu, umgeschaltet: [] });
      return true;
    }
    return true;
  };

  const rechtsklick = (dingId: string | null): boolean => {
    if (!z) return false;
    if (dingId && z.gewaehlt.includes(dingId)) {
      setZ((alt) => {
        if (!alt) return alt;
        const i = alt.gewaehlt.lastIndexOf(dingId);
        return { ...alt, gewaehlt: alt.gewaehlt.filter((_, j) => j !== i) };
      });
    }
    return true;
  };

  const taste = (e: KeyboardEvent): boolean => {
    if (!z) return false;
    if (e.key === 'Escape') {
      e.preventDefault();
      abbrechen();
      return true;
    }
    if (e.key === 'Enter' && !z.laeuft) {
      e.preventDefault();
      void wuerfeln();
      return true;
    }
    return false;
  };

  async function wuerfeln() {
    const cur = z;
    if (!cur || !plan || !geladen || cur.laeuft) return;
    if (plan.art === 'flaeche' && !flaeche) return;
    setZ({ ...cur, laeuft: true, fehler: '' });
    const v = cur.anfrage.vorlage;
    const quelle = v.quelle.art === 'bogen' && 'zauber' in v.quelle && geladen.zauber ? { ...v.quelle, grad: cur.grad } : v.quelle;
    const basis = {
      quelle,
      art: geladen.angriff ? art : ('normal' as Wurfart),
      ...(o.dm ? { dok: o.dokId } : {}),
      ...(o.dm && cur.verdeckt ? { verdeckt: true } : {}),
      ...(wirker ? { wirker: wirker.id } : {}),
    };
    try {
      if (plan.mehrfach && ziele.length) {
        // Jedes Geschoss bzw. jeder Strahl ein eigener Wurf
        for (let i = 0; i < ziele.length; i++) {
          await wurfkarteMitZielen(o.welt, { ...basis, ziele: [ziele[i]], teil: { nr: i + 1, von: ziele.length, name: plan.teilName } });
        }
      } else {
        const fl = flaeche ? { x: Math.round(flaeche.punkt.x * 10) / 10, y: Math.round(flaeche.punkt.y * 10) / 10, winkel: flaeche.winkel } : undefined;
        await wurfkarteMitZielen(o.welt, { ...basis, ziele: [...new Set(ziele)], ...(fl ? { flaeche: fl } : {}) });
      }
      if (cur.liegen && flaeche) {
        const amWirker = flaeche.f.ursprung === 'um' || (flaeche.f.form !== 'wuerfel' && flaeche.f.ursprung === 'selbst');
        o.onFlaeche({
          id: neueId(),
          form: flaeche.mass.form,
          x: Math.round(flaeche.ursprung.x * 10) / 10,
          y: Math.round(flaeche.ursprung.y * 10) / 10,
          winkel: flaeche.mass.winkel,
          groesse: flaeche.mass.groesse,
          ...(flaeche.mass.form === 'linie' ? { breite: flaeche.mass.breite } : {}),
          farbe: FLAECHEN_FARBEN[0],
          name: v.name,
          ...(amWirker && wirker ? { figur: wirker.id } : {}),
        });
      }
      setZ(null);
    } catch (e) {
      setZ((alt) => alt && { ...alt, laeuft: false, fehler: fehlerText(e) });
    }
  }

  if (!z) return { aktiv: false, svg: null, panel: null, klick, rechtsklick, taste };

  // ---------- Darstellung auf der Karte ----------
  const inv = o.inv;
  const k = pxProFt(LAYOUT);
  const radiusPx = (d: ZielDing) => d.n * FELD_PX * 0.43 + 5 * inv;
  const unterMaus = o.maus ? dinge.find((d) => Math.hypot(d.x - o.maus!.x, d.y - o.maus!.y) <= d.n * FELD_PX * 0.45) : undefined;
  const reichweiteRing = (ftWert: number, klasse: string) =>
    wirker && <circle className={klasse} cx={wirker.x} cy={wirker.y} r={(ftWert + koerperRadius(wirker.n) + FT_PRO_FELD / 2) * k} strokeWidth={2 * inv} strokeDasharray={`${8 * inv} ${5 * inv}`} />;
  const zaehler = (id: string) => ziele.filter((x) => x === id).length;
  const svg = (
    <g className="zm-ebene" pointerEvents="none">
      {plan && plan.reichweite !== null && plan.reichweite > 0 && (plan.art === 'einzel' || plan.flaeche?.ursprung === 'punkt') && reichweiteRing(plan.reichweite, 'zm-reichweite')}
      {plan?.normal !== undefined && reichweiteRing(plan.normal, 'zm-reichweite zm-normal')}
      {flaeche && (
        <g className={flaeche.imBereich ? '' : 'zm-gesperrt'}>
          <FlaecheSvg
            f={{ id: 'ziel', form: flaeche.mass.form, winkel: flaeche.mass.winkel, groesse: flaeche.mass.groesse, breite: flaeche.mass.breite, farbe: flaeche.imBereich ? FLAECHEN_FARBEN[0] : '#888888' }}
            ursprung={flaeche.ursprung}
            felder={flaeche.felder}
            inv={inv}
            geist={!z.fest}
          />
        </g>
      )}
      {plan &&
        plan.art !== 'selbst' &&
        dinge.map((d) => {
          const b = bewertung.get(d.id);
          if (!b || (plan.art === 'flaeche' && d.id === wirker?.id)) return null;
          const r = radiusPx(d);
          const imZiel = ziele.includes(d.id);
          if (plan.art === 'flaeche') {
            if (!flaeche?.getroffen.includes(d.id)) return null;
            return <circle key={d.id} className={'zm-ring zm-' + b.haltung + (imZiel ? ' zm-getroffen' : ' zm-abgewaehlt')} cx={d.x} cy={d.y} r={r} strokeWidth={(imZiel ? 4 : 2) * inv} strokeDasharray={imZiel ? undefined : `${5 * inv} ${4 * inv}`} />;
          }
          if (!b.ok) return <circle key={d.id} className="zm-grau" cx={d.x} cy={d.y} r={r} />;
          return (
            <g key={d.id}>
              <circle className={'zm-ring zm-' + b.haltung + (imZiel ? ' zm-gewaehlt' : '')} cx={d.x} cy={d.y} r={r} strokeWidth={(imZiel ? 4 : 2.5) * inv} />
              {imZiel && (
                <g transform={`translate(${d.x + r * 0.75},${d.y - r * 0.75}) scale(${inv})`}>
                  <circle className="zm-zahl-grund" r={10} />
                  <text className="zm-zahl" textAnchor="middle" dy="4">
                    {plan.mehrfach ? zaehler(d.id) : '🎯'}
                  </text>
                </g>
              )}
            </g>
          );
        })}
      {wirker && <circle className="zm-wirker" cx={wirker.x} cy={wirker.y} r={radiusPx(wirker) + 3 * inv} strokeWidth={2.5 * inv} />}
      {unterMaus && plan && plan.art !== 'selbst' && unterMaus.id !== wirker?.id && bewertung.get(unterMaus.id) && (
        <g transform={`translate(${unterMaus.x},${unterMaus.y - radiusPx(unterMaus) - 6 * inv}) scale(${inv})`}>
          {(() => {
            const b = bewertung.get(unterMaus.id)!;
            const t = [b.name, b.ft !== null ? `${b.ft} ft` : '', HALTUNG_TEXT[b.haltung], b.ok ? (b.nachteil ? 'Nachteil (lange Reichweite)' : '') : (b.grund ?? '')].filter(Boolean).join(' · ');
            const breite = t.length * 6.4 + 14;
            return (
              <>
                <rect className={'zm-tipp' + (b.ok ? '' : ' zm-tipp-aus')} x={-breite / 2} y={-22} width={breite} height={20} rx={5} />
                <text className="zm-tipp-text" textAnchor="middle" y={-8}>
                  {t}
                </text>
              </>
            );
          })()}
        </g>
      )}
    </g>
  );

  // ---------- Panel ----------
  const v = z.anfrage.vorlage;
  const wirkerWahl = o.dm ? dinge : dinge.filter((d) => o.daten.figuren.some((f) => f.id === d.id && f.spieler === o.spielerId));
  const grundgrad = geladen?.zauber?.grad ?? 0;
  const hinweis = !plan
    ? 'Daten werden geladen …'
    : plan.art === 'selbst'
      ? 'Wirkt auf dich selbst – keine Zielwahl.'
      : plan.art === 'einzel'
        ? plan.mehrfach
          ? `Klick auf ein Ziel: ein ${plan.teilName ?? 'Geschoss'} mehr (auch mehrfach dasselbe) · Rechtsklick nimmt eines weg`
          : plan.anzahl > 1
            ? `Klick wählt bis zu ${plan.anzahl} Ziele in Reichweite`
            : 'Klick wählt ein Ziel in Reichweite'
        : plan.flaeche?.ursprung === 'um'
          ? 'Die Fläche umgibt den Wirker · Klick auf getroffene Figuren wählt sie ab'
          : !wirker && plan.flaeche?.ursprung === 'selbst'
            ? 'Erst einen Wirker wählen'
            : z.fest
              ? 'Klick auf getroffene Figuren wählt sie ab/zu · Klick daneben setzt die Fläche neu'
              : plan.flaeche?.ursprung === 'selbst'
                ? 'Maus dreht die Fläche · Klick legt sie fest'
                : 'Klick setzt die Fläche an einen Punkt in Reichweite';
  const zielNamen = [...new Set(ziele)].map((id) => ({ id, name: bewertung.get(id)?.name ?? id, n: zaehler(id) }));
  const kannWuerfeln = !!plan && !z.laeuft && (plan.art !== 'flaeche' || !!(z.fest && flaeche));
  const panel = (
    <div className="zm-panel" role="dialog" aria-label={`Zielen: ${v.name}`} onPointerDown={(e) => e.stopPropagation()}>
      <div className="zm-kopf">
        <b>🎯 {v.name}</b>
        <button className="mini" onClick={abbrechen} title="Abbrechen (Esc)">
          ✕
        </button>
      </div>
      {plan && (
        <div className="zm-zeile zm-leise">
          {plan.art === 'flaeche' && plan.flaeche
            ? `${flaechenText({ form: plan.flaeche.form, winkel: 0, groesse: plan.flaeche.groesse, breite: plan.flaeche.breite })}${plan.flaeche.ursprung === 'punkt' ? ` · Reichweite ${plan.text}` : plan.flaeche.ursprung === 'um' ? ' um den Wirker' : ' vom Wirker aus'}`
            : `Reichweite: ${plan.text}${plan.art === 'einzel' && (plan.anzahl > 1 || plan.mehrfach) ? ` · ${plan.anzahl} ${plan.mehrfach ? (plan.teilName === 'Strahl' ? 'Strahlen' : 'Geschosse') : 'Ziele'}` : ''}`}
        </div>
      )}
      {(wirkerWahl.length > 1 || !wirker) && plan?.art !== 'selbst' && (
        <label className="zm-zeile">
          Wirker
          <select value={z.wirker ?? ''} onChange={(e) => setZ((alt) => alt && { ...alt, wirker: e.target.value || null, gewaehlt: [], fest: alt.fest && plan?.flaeche?.ursprung === 'um' ? alt.fest : null })}>
            <option value="">– ohne (keine Reichweite) –</option>
            {wirkerWahl.map((d) => (
              <option key={d.id} value={d.id}>
                {d.art === 'gegner' ? '👹' : '🧝'} {bewertung.get(d.id)?.name ?? d.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {grundgrad > 0 && (
        <label className="zm-zeile">
          Zauberplatz
          <select value={z.grad} onChange={(e) => setZ((alt) => alt && { ...alt, grad: Number(e.target.value), gewaehlt: [] })}>
            {Array.from({ length: 10 - grundgrad }, (_, i) => grundgrad + i).map((g) => (
              <option key={g} value={g}>
                Grad {g}
                {g > grundgrad ? ' (hochgestuft)' : ''}
              </option>
            ))}
          </select>
        </label>
      )}
      {plan && plan.art !== 'selbst' && (
        <div className="zm-filter" role="radiogroup" aria-label="Filter">
          {(['alle', 'gegner', 'verbuendete'] as const).map((f) => (
            <button key={f} role="radio" aria-checked={z.filter === f} className={z.filter === f ? 'aktiv' : ''} onClick={() => setZ((alt) => alt && { ...alt, filter: f, gewaehlt: [], umgeschaltet: [] })}>
              {FILTER_TEXT[f]}
            </button>
          ))}
        </div>
      )}
      <p className="zm-hinweis">{hinweis}</p>
      {plan && plan.art !== 'selbst' && (
        <div className="zm-ziele">
          <span className="zm-leise">
            Ziele{plan.art === 'einzel' ? ` ${ziele.length}/${plan.anzahl}` : ` (${ziele.length})`}:
          </span>
          {!zielNamen.length && <span className="zm-leise"> keine</span>}
          {zielNamen.map((x) => (
            <span key={x.id} className={'zm-chip zm-' + (bewertung.get(x.id)?.haltung ?? 'neutral')}>
              {x.name}
              {x.n > 1 ? ` ×${x.n}` : ''}
              {bewertung.get(x.id)?.ft !== null && bewertung.get(x.id)?.ft !== undefined ? ` · ${bewertung.get(x.id)!.ft} ft` : ''}
              {plan.art === 'einzel' && (
                <button className="zm-chip-weg" title="Ziel entfernen" onClick={() => rechtsklick(x.id)}>
                  ×
                </button>
              )}
            </span>
          ))}
        </div>
      )}
      {geladen?.angriff && plan?.art === 'einzel' && (
        <div className="wf-art" role="radiogroup" aria-label="Vorteil oder Nachteil">
          {(['nachteil', 'normal', 'vorteil'] as const).map((a) => (
            <button key={a} role="radio" aria-checked={art === a} className={art === a ? 'aktiv' : ''} onClick={() => setZ((alt) => alt && { ...alt, art: a })}>
              {ART_TEXT[a]}
            </button>
          ))}
        </div>
      )}
      {nachteilVorschlag && <p className="zm-hinweis zm-warn">Ziel jenseits der normalen Reichweite: Nachteil vorgeschlagen.</p>}
      {plan?.art === 'flaeche' && (
        <label className="zm-zeile zm-leise">
          <input type="checkbox" checked={z.liegen} onChange={(e) => setZ((alt) => alt && { ...alt, liegen: e.target.checked })} /> Fläche danach liegen lassen
        </label>
      )}
      {o.dm && (
        <label className="zm-zeile zm-leise">
          <input type="checkbox" checked={z.verdeckt} onChange={(e) => setZ((alt) => alt && { ...alt, verdeckt: e.target.checked })} /> 🔒 verdeckt würfeln
        </label>
      )}
      {z.fehler && <p className="wf-fehler">{z.fehler}</p>}
      <div className="zm-knoepfe">
        <button className="primaer" disabled={!kannWuerfeln} onClick={() => void wuerfeln()} title="Würfeln (Enter)">
          {z.laeuft
            ? 'Würfelt …'
            : plan?.mehrfach && ziele.length
              ? `${ziele.length} ${plan.teilName === 'Strahl' ? (ziele.length === 1 ? 'Strahl' : 'Strahlen') : ziele.length === 1 ? 'Geschoss' : 'Geschosse'} würfeln`
              : `Würfeln${ziele.length ? ` (${new Set(ziele).size} ${new Set(ziele).size === 1 ? 'Ziel' : 'Ziele'})` : ''}`}
        </button>
        <button onClick={abbrechen}>Abbrechen</button>
      </div>
    </div>
  );

  return { aktiv: true, svg, panel, klick, rechtsklick, taste };
}
