import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as RPointerEvent } from 'react';
import type { Card, Dokument, Typ } from '../types';
import { TYPEN, typInfo } from '../types';
import type { Resolve } from '../links';
import type { GraphKante, KantenQuelle } from '../graph';
import { KANTEN_QUELLEN, Simulation, baueNetz, typFarbe, umgebung } from '../graph';
import '../styles/weltgraph.css';

interface Props {
  cards: Card[];
  dokumente: Dokument[];
  ordner: string[];
  resolve: Resolve;
  /** Karte, deren Nachbarschaft hervorgehoben wird */
  fokus?: string;
  onFokus: (id: string | undefined) => void;
  onOeffnen: (id: string) => void;
}

type Sicht = { x: number; y: number; k: number };

const radius = (grad: number) => 7 + 2.5 * Math.sqrt(grad);
const norm = (s: string) => s.trim().toLowerCase();

export default function WeltGraph({ cards, dokumente, ordner, resolve, fokus, onFokus, onOeffnen }: Props) {
  const [typen, setTypen] = useState<Set<Typ>>(() => new Set(Object.keys(TYPEN) as Typ[]));
  const [ordnerFilter, setOrdnerFilter] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const [quellen, setQuellen] = useState<Set<KantenQuelle>>(() => new Set(Object.keys(KANTEN_QUELLEN) as KantenQuelle[]));
  const [einzelneZeigen, setEinzelneZeigen] = useState(true);
  const [tiefe, setTiefe] = useState(1);
  const [nurUmgebung, setNurUmgebung] = useState(false);
  const [suche, setSuche] = useState('');
  const [hover, setHover] = useState<string | undefined>();

  const leinwand = useRef<HTMLCanvasElement>(null);
  const huelle = useRef<HTMLDivElement>(null);
  const sim = useRef(new Simulation());
  const sicht = useRef<Sicht>({ x: 0, y: 0, k: 1 });
  const groesse = useRef({ b: 0, h: 0 });
  const neuZeichnen = useRef(true);
  const eingepasst = useRef(false);
  /** false, sobald jemand selbst zoomt oder verschiebt */
  const selbstEinpassen = useRef(true);

  const cardNachId = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const netz = useMemo(() => baueNetz(cards, dokumente, resolve), [cards, dokumente, resolve]);
  const alleTags = useMemo(
    () => [...new Set(cards.flatMap((c) => c.meta.tags ?? []))].sort((a, b) => a.localeCompare(b, 'de')),
    [cards],
  );
  const typAnzahl = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of cards) m.set(c.meta.typ, (m.get(c.meta.typ) ?? 0) + 1);
    return m;
  }, [cards]);

  // Sichtbare Knoten und Kanten nach Filtern
  const sichtbar = useMemo(() => {
    let ids = cards
      .filter(
        (c) =>
          typen.has(c.meta.typ in TYPEN ? c.meta.typ : 'notiz') &&
          (!ordnerFilter || c.ordner === ordnerFilter || c.ordner.startsWith(ordnerFilter + '/')) &&
          (!tagFilter || (c.meta.tags ?? []).includes(tagFilter)),
      )
      .map((c) => c.id);
    let erlaubt = new Set(ids);
    // nur eingeschaltete Quellen behalten – sonst zeichnet eine Link+Baum-Kante bei ausgeblendeten Links als Link
    let kanten = netz.kanten
      .filter((k) => erlaubt.has(k.a) && erlaubt.has(k.b) && [...k.quellen].some((q) => quellen.has(q)))
      .map((k) => ([...k.quellen].every((q) => quellen.has(q)) ? k : { ...k, quellen: new Set([...k.quellen].filter((q) => quellen.has(q))) }));
    const nachbarn = new Map<string, Set<string>>(ids.map((id) => [id, new Set<string>()]));
    for (const k of kanten) {
      nachbarn.get(k.a)!.add(k.b);
      nachbarn.get(k.b)!.add(k.a);
    }
    if (nurUmgebung && fokus && erlaubt.has(fokus)) {
      const um = umgebung(fokus, nachbarn, tiefe);
      ids = ids.filter((id) => um.has(id));
    } else if (!einzelneZeigen) {
      ids = ids.filter((id) => nachbarn.get(id)!.size > 0 || id === fokus);
    }
    erlaubt = new Set(ids);
    kanten = kanten.filter((k) => erlaubt.has(k.a) && erlaubt.has(k.b));
    return { ids, erlaubt, kanten, nachbarn };
  }, [cards, netz, typen, ordnerFilter, tagFilter, quellen, einzelneZeigen, nurUmgebung, fokus, tiefe]);

  // Hervorhebung: Fokus-Umgebung bzw. Suchtreffer
  const fokusUmgebung = useMemo(
    () => (fokus && sichtbar.erlaubt.has(fokus) ? umgebung(fokus, sichtbar.nachbarn, tiefe) : undefined),
    [fokus, sichtbar, tiefe],
  );
  const treffer = useMemo(() => {
    const q = norm(suche);
    if (!q) return undefined;
    return new Set(
      sichtbar.ids.filter((id) => {
        const m = cardNachId.get(id)?.meta;
        return m && (norm(m.titel).includes(q) || (m.aliase ?? []).some((a) => norm(a).includes(q)));
      }),
    );
  }, [suche, sichtbar.ids, cardNachId]);

  // Alles, was die Zeichenfunktion braucht, in einer Ref (der Zeichen-Loop läuft außerhalb von React)
  const zustand = useRef({ sichtbar, fokusUmgebung, treffer, hover, fokus, cardNachId });
  zustand.current = { sichtbar, fokusUmgebung, treffer, hover, fokus, cardNachId };
  useEffect(() => {
    neuZeichnen.current = true;
  });

  // Simulation mit den sichtbaren Knoten füttern
  useEffect(() => {
    const s = sim.current;
    s.setze(sichtbar.ids, sichtbar.kanten);
    if (!eingepasst.current && groesse.current.b) {
      // Erste Anordnung vorab rechnen, damit der Graph nicht „explodiert“
      const schritte = s.knoten.length > 600 ? 80 : 250;
      for (let i = 0; i < schritte && s.schritt(); i++);
      einpassen();
      eingepasst.current = true;
    }
    neuZeichnen.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sichtbar]);

  const einpassen = (nurIds?: Iterable<string>) => {
    const s = sim.current;
    const liste = nurIds ? [...nurIds].map((id) => s.get(id)).filter((k) => !!k) : s.knoten;
    const { h } = groesse.current;
    // Rechts liegt bei Fokus die Seitenleiste über dem Graph (nur auf breiten Flächen)
    const b = zustand.current.fokus && groesse.current.b > 700 ? groesse.current.b - 304 : groesse.current.b;
    if (!liste.length || !b) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const k of liste) {
      x0 = Math.min(x0, k.x);
      y0 = Math.min(y0, k.y);
      x1 = Math.max(x1, k.x);
      y1 = Math.max(y1, k.y);
    }
    const rand = 70;
    const k = Math.min(2, (b - 2 * rand) / Math.max(x1 - x0, 1), (h - 2 * rand) / Math.max(y1 - y0, 1));
    sicht.current = { k, x: b / 2 - ((x0 + x1) / 2) * k, y: h / 2 - ((y0 + y1) / 2) * k };
    neuZeichnen.current = true;
  };

  // Größe der Zeichenfläche verfolgen
  useEffect(() => {
    const el = huelle.current!;
    const ro = new ResizeObserver(() => {
      const { width, height } = el.getBoundingClientRect();
      const alt = groesse.current;
      groesse.current = { b: width, h: height };
      const c = leinwand.current!;
      const dpr = window.devicePixelRatio || 1;
      c.width = Math.round(width * dpr);
      c.height = Math.round(height * dpr);
      if (!eingepasst.current) {
        const s = sim.current;
        const schritte = s.knoten.length > 600 ? 80 : 250;
        for (let i = 0; i < schritte && s.schritt(); i++);
        einpassen();
        eingepasst.current = s.knoten.length > 0;
      } else {
        sicht.current.x += (width - alt.b) / 2;
        sicht.current.y += (height - alt.h) / 2;
      }
      neuZeichnen.current = true;
    });
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Zeichen- und Simulationsschleife
  useEffect(() => {
    let rahmen = 0;
    let warBewegt = false;
    const loop = () => {
      rahmen = requestAnimationFrame(loop);
      const bewegt = sim.current.schritt();
      // Kommt das Layout zur Ruhe und hat niemand die Sicht verschoben, wird neu eingepasst
      if (warBewegt && !bewegt && selbstEinpassen.current) einpassen();
      warBewegt = bewegt;
      if (!bewegt && !neuZeichnen.current) return;
      neuZeichnen.current = false;
      zeichnen();
    };
    rahmen = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rahmen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const zeichnen = () => {
    const c = leinwand.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    const { b, h } = groesse.current;
    const dpr = window.devicePixelRatio || 1;
    const stil = getComputedStyle(c);
    const farbeText = stil.getPropertyValue('--text').trim() || '#222';
    const farbeLeise = stil.getPropertyValue('--leise').trim() || '#888';
    const farbeGrund = stil.getPropertyValue('--bg').trim() || '#fff';
    const farbeAkzent = stil.getPropertyValue('--akzent').trim() || '#a50';
    const { sichtbar: sb, fokusUmgebung: fu, treffer: tr, hover: hv, fokus: fk, cardNachId: cm } = zustand.current;
    const { x: vx, y: vy, k } = sicht.current;
    const s = sim.current;

    const hell = (id: string) => (fu ? fu.has(id) : tr ? tr.has(id) : true);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, b, h);
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * vx, dpr * vy);

    // Kanten
    const kanteZeichnen = (kante: GraphKante, betont: boolean) => {
      const a = s.get(kante.a);
      const z = s.get(kante.b);
      if (!a || !z) return;
      const quelle: KantenQuelle = kante.quellen.has('link') ? 'link' : kante.quellen.has('verweis') ? 'verweis' : 'baum';
      ctx.setLineDash((KANTEN_QUELLEN[quelle].strich ?? []).map((v) => v / k));
      ctx.strokeStyle = kante.farbe && quelle === 'baum' ? kante.farbe : betont ? farbeAkzent : farbeLeise;
      ctx.lineWidth = (betont ? 2 : 1) / k;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(z.x, z.y);
      ctx.stroke();
    };
    const gedimmt = !!(fu || tr);
    ctx.globalAlpha = gedimmt ? 0.12 : 0.55;
    const betonteKanten: GraphKante[] = [];
    for (const kante of sb.kanten) {
      const betont =
        (fu && fu.has(kante.a) && fu.has(kante.b)) || (hv !== undefined && (kante.a === hv || kante.b === hv));
      if (betont) betonteKanten.push(kante);
      else kanteZeichnen(kante, false);
    }
    ctx.globalAlpha = 0.9;
    for (const kante of betonteKanten) kanteZeichnen(kante, true);
    ctx.setLineDash([]);

    // Knoten
    const beschriften: { x: number; y: number; r: number; text: string; stark: boolean }[] = [];
    for (const n of s.knoten) {
      const card = cm.get(n.id);
      if (!card) continue;
      const istHell = hell(n.id) || n.id === hv;
      const r = radius(n.grad);
      ctx.globalAlpha = istHell ? 1 : 0.18;
      ctx.fillStyle = typFarbe(card.meta.typ);
      ctx.beginPath();
      ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 1.5 / k;
      ctx.strokeStyle = farbeGrund;
      ctx.stroke();
      if (n.id === fk || n.id === hv || (tr && tr.has(n.id))) {
        ctx.lineWidth = 3 / k;
        ctx.strokeStyle = farbeAkzent;
        ctx.beginPath();
        ctx.arc(n.x, n.y, r + 3 / k, 0, Math.PI * 2);
        ctx.stroke();
      }
      const wichtig = n.id === fk || n.id === hv || (tr?.has(n.id) ?? false) || (fu?.has(n.id) ?? false);
      if (istHell && (wichtig || k * (r + 4) > 9 || k > 0.45)) beschriften.push({ x: n.x, y: n.y, r, text: card.meta.titel, stark: wichtig });
    }

    // Beschriftungen in Bildschirmkoordinaten, damit die Schrift lesbar bleibt
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.lineJoin = 'round';
    for (const l of beschriften) {
      ctx.globalAlpha = 1;
      ctx.font = `${l.stark ? 600 : 400} 12px system-ui, 'Segoe UI', sans-serif`;
      const sx = l.x * k + vx;
      const sy = (l.y + l.r) * k + vy + 4;
      if (sx < -100 || sx > b + 100 || sy < -20 || sy > h + 20) continue;
      ctx.lineWidth = 3;
      ctx.strokeStyle = farbeGrund;
      ctx.strokeText(l.text, sx, sy);
      ctx.fillStyle = l.stark ? farbeText : farbeLeise;
      ctx.fillText(l.text, sx, sy);
    }
    ctx.globalAlpha = 1;
  };

  // ---------- Maus ----------
  const welt = (e: { clientX: number; clientY: number }) => {
    const r = leinwand.current!.getBoundingClientRect();
    const { x, y, k } = sicht.current;
    return { x: (e.clientX - r.left - x) / k, y: (e.clientY - r.top - y) / k };
  };
  const treffe = (e: { clientX: number; clientY: number }) => {
    const p = welt(e);
    const k = sicht.current.k;
    let best: string | undefined;
    let bestD = Infinity;
    for (const n of sim.current.knoten) {
      const d = Math.hypot(n.x - p.x, n.y - p.y);
      if (d < radius(n.grad) + 5 / k && d < bestD) {
        best = n.id;
        bestD = d;
      }
    }
    return best;
  };

  const ziehen = useRef<
    | { art: 'knoten'; id: string; sx: number; sy: number; bewegt: boolean }
    | { art: 'flaeche'; sx: number; sy: number; ox: number; oy: number; bewegt: boolean }
    | null
  >(null);

  const runter = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const id = treffe(e);
    if (id) ziehen.current = { art: 'knoten', id, sx: e.clientX, sy: e.clientY, bewegt: false };
    else ziehen.current = { art: 'flaeche', sx: e.clientX, sy: e.clientY, ox: sicht.current.x, oy: sicht.current.y, bewegt: false };
  };
  const bewegen = (e: RPointerEvent<HTMLCanvasElement>) => {
    const z = ziehen.current;
    if (!z) {
      const id = treffe(e);
      if (id !== hover) setHover(id);
      return;
    }
    if (!z.bewegt && Math.hypot(e.clientX - z.sx, e.clientY - z.sy) < 4) return;
    z.bewegt = true;
    selbstEinpassen.current = false;
    if (z.art === 'flaeche') {
      sicht.current.x = z.ox + e.clientX - z.sx;
      sicht.current.y = z.oy + e.clientY - z.sy;
    } else {
      const n = sim.current.get(z.id);
      if (n) {
        const p = welt(e);
        Object.assign(n, { x: p.x, y: p.y, fest: true });
        sim.current.alpha = Math.max(sim.current.alpha, 0.25);
      }
    }
    neuZeichnen.current = true;
  };
  const hoch = () => {
    const z = ziehen.current;
    ziehen.current = null;
    if (!z) return;
    if (z.art === 'knoten') {
      const n = sim.current.get(z.id);
      if (n) n.fest = false;
      if (!z.bewegt && z.id !== fokus) onFokus(z.id);
    } else if (!z.bewegt && fokus) onFokus(undefined);
  };

  // Mausrad zoomt (nicht-passiver Listener, damit die Seite nicht mitscrollt)
  useEffect(() => {
    const c = leinwand.current!;
    const rad = (e: WheelEvent) => {
      e.preventDefault();
      selbstEinpassen.current = false;
      const r = c.getBoundingClientRect();
      const mx = e.clientX - r.left;
      const my = e.clientY - r.top;
      const v = sicht.current;
      const k = Math.min(6, Math.max(0.05, v.k * Math.exp(-e.deltaY * 0.0015)));
      sicht.current = { k, x: mx - ((mx - v.x) / v.k) * k, y: my - ((my - v.y) / v.k) * k };
      neuZeichnen.current = true;
    };
    c.addEventListener('wheel', rad, { passive: false });
    return () => c.removeEventListener('wheel', rad);
  }, []);

  // Esc hebt den Fokus auf
  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && fokus && !(e.target as HTMLElement).closest('input, select, textarea')) onFokus(undefined);
    };
    window.addEventListener('keydown', taste);
    return () => window.removeEventListener('keydown', taste);
  }, [fokus, onFokus]);

  const zentrieren = (id: string) => {
    const n = sim.current.get(id);
    const { h } = groesse.current;
    const b = groesse.current.b > 700 ? groesse.current.b - 304 : groesse.current.b;
    if (!n) return;
    const k = Math.max(sicht.current.k, 1);
    sicht.current = { k, x: b / 2 - n.x * k, y: h / 2 - n.y * k };
    neuZeichnen.current = true;
  };

  const sucheBestaetigen = () => {
    const erster = treffer && [...treffer][0];
    if (!erster) return;
    onFokus(erster);
    zentrieren(erster);
  };

  const fokusCard = fokus ? cardNachId.get(fokus) : undefined;
  const fokusNachbarn = useMemo(() => {
    if (!fokus) return [];
    const kanten = netz.kanten.filter((k) => k.a === fokus || k.b === fokus);
    return kanten
      .map((k) => ({ card: cardNachId.get(k.a === fokus ? k.b : k.a)!, kante: k }))
      .filter((x) => x.card)
      .sort((a, b) => a.card.meta.titel.localeCompare(b.card.meta.titel, 'de'));
  }, [fokus, netz, cardNachId]);

  const typUmschalten = (t: Typ, nurDieser: boolean) =>
    setTypen((alt) => {
      if (nurDieser) return alt.size === 1 && alt.has(t) ? new Set(Object.keys(TYPEN) as Typ[]) : new Set([t]);
      const neu = new Set(alt);
      if (neu.has(t)) neu.delete(t);
      else neu.add(t);
      return neu;
    });

  const hoverCard = hover ? cardNachId.get(hover) : undefined;

  return (
    <div className="weltgraph">
      <div className="werkzeug-kopf graph-kopf">
        <strong className="graph-titel">🕸️ Welt-Graph</strong>
        <input
          type="search"
          placeholder="Im Graph suchen …"
          value={suche}
          onChange={(e) => setSuche(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && sucheBestaetigen()}
          aria-label="Im Graph suchen"
        />
        {treffer && <span className="leise">{treffer.size} Treffer</span>}
        <select value={ordnerFilter} onChange={(e) => setOrdnerFilter(e.target.value)} aria-label="Ordner-Filter">
          <option value="">Alle Ordner</option>
          {ordner.map((o) => (
            <option key={o} value={o}>
              {'  '.repeat(o.split('/').length - 1)}📁 {o.split('/').pop()}
            </option>
          ))}
        </select>
        <select value={tagFilter} onChange={(e) => setTagFilter(e.target.value)} aria-label="Tag-Filter">
          <option value="">Alle Tags</option>
          {alleTags.map((t) => (
            <option key={t} value={t}>
              #{t}
            </option>
          ))}
        </select>
        <span className="graph-abstand" />
        <span className="leise">
          {sichtbar.ids.length} Karten · {sichtbar.kanten.length} Verbindungen
        </span>
        <button
          onClick={() => {
            selbstEinpassen.current = true;
            einpassen();
          }}
          title="Ganzen Graph einpassen"
        >
          ⤢ Einpassen
        </button>
        <button
          onClick={() => {
            sim.current.alpha = 1;
            for (const n of sim.current.knoten) {
              n.x += Math.random() * 60 - 30;
              n.y += Math.random() * 60 - 30;
            }
          }}
          title="Layout neu durchschütteln"
        >
          ↻ Neu anordnen
        </button>
      </div>

      <div className="graph-leiste">
        {(Object.keys(TYPEN) as Typ[]).map((t) => (
          <button
            key={t}
            className={typen.has(t) ? 'graph-chip an' : 'graph-chip'}
            onClick={(e) => typUmschalten(t, e.altKey || e.shiftKey)}
            title="Klick: ein-/ausblenden · Umschalt-Klick: nur diesen Typ"
          >
            <span className="graph-punkt" style={{ background: typFarbe(t) }} />
            {TYPEN[t].label}
            <small>{typAnzahl.get(t) ?? 0}</small>
          </button>
        ))}
        <span className="graph-trenner" />
        {(Object.keys(KANTEN_QUELLEN) as KantenQuelle[]).map((q) => (
          <label key={q} className="graph-check" title={KANTEN_QUELLEN[q].label}>
            <input
              type="checkbox"
              checked={quellen.has(q)}
              onChange={() =>
                setQuellen((alt) => {
                  const neu = new Set(alt);
                  if (neu.has(q)) neu.delete(q);
                  else neu.add(q);
                  return neu;
                })
              }
            />
            <span className={'graph-linie ' + q} />
            {KANTEN_QUELLEN[q].label}
          </label>
        ))}
        <label className="graph-check">
          <input type="checkbox" checked={einzelneZeigen} onChange={(e) => setEinzelneZeigen(e.target.checked)} />
          Unverbundene zeigen
        </label>
      </div>

      <div className="graph-flaeche" ref={huelle}>
        <canvas
          ref={leinwand}
          className={hover ? 'zeiger' : ziehen.current?.art === 'flaeche' ? 'greifen' : ''}
          onPointerDown={runter}
          onPointerMove={bewegen}
          onPointerUp={hoch}
          onPointerCancel={hoch}
          onPointerLeave={() => setHover(undefined)}
          onDoubleClick={(e) => {
            const id = treffe(e);
            if (id) onOeffnen(id);
          }}
        />
        {sichtbar.ids.length === 0 && (
          <div className="graph-hinweis">Keine Karten passen zu den Filtern.</div>
        )}
        {hoverCard && hover !== fokus && (
          <div className="graph-tipp">
            {typInfo(hoverCard.meta.typ).icon} {hoverCard.meta.titel}
            <small>
              {' '}
              · {sichtbar.nachbarn.get(hoverCard.id)?.size ?? 0} Verbindungen · Doppelklick öffnet
            </small>
          </div>
        )}

        {fokusCard && (
          <aside className="graph-fokus">
            <div className="graph-fokus-kopf">
              <span className="graph-punkt gross" style={{ background: typFarbe(fokusCard.meta.typ) }} />
              <div>
                <h3>{fokusCard.meta.titel}</h3>
                <div className="leise">
                  {typInfo(fokusCard.meta.typ).label}
                  {fokusCard.meta.untertyp ? ` · ${fokusCard.meta.untertyp}` : ''}
                  {fokusCard.ordner ? ` · 📁 ${fokusCard.ordner}` : ''}
                </div>
              </div>
              <button className="graph-zu" onClick={() => onFokus(undefined)} title="Fokus aufheben (Esc)">
                ✕
              </button>
            </div>
            <div className="graph-fokus-knoepfe">
              <button className="primaer" onClick={() => onOeffnen(fokusCard.id)}>
                Karte öffnen
              </button>
              <button onClick={() => zentrieren(fokusCard.id)}>Zentrieren</button>
              <button onClick={() => fokusUmgebung && einpassen(fokusUmgebung.keys())}>Umgebung einpassen</button>
            </div>
            <div className="graph-fokus-optionen">
              <label>
                Tiefe{' '}
                <select value={tiefe} onChange={(e) => setTiefe(Number(e.target.value))}>
                  <option value={1}>1 Schritt</option>
                  <option value={2}>2 Schritte</option>
                  <option value={3}>3 Schritte</option>
                </select>
              </label>
              <label className="graph-check">
                <input type="checkbox" checked={nurUmgebung} onChange={(e) => setNurUmgebung(e.target.checked)} />
                Nur Umgebung zeigen
              </label>
            </div>
            <h4>Verbunden mit ({fokusNachbarn.length})</h4>
            {fokusNachbarn.length === 0 && <p className="leise">Keine Verbindungen.</p>}
            <ul>
              {fokusNachbarn.map(({ card, kante }) => (
                <li key={card.id}>
                  <button className="graph-nachbar" onClick={() => onFokus(card.id)} onDoubleClick={() => onOeffnen(card.id)}>
                    <span className="graph-punkt" style={{ background: typFarbe(card.meta.typ) }} />
                    <span className="graph-nachbar-name">{card.meta.titel}</span>
                    <small className="leise">
                      {[...kante.beschriftungen].join(', ') ||
                        [...kante.quellen].map((q) => (q === 'link' ? 'Link' : q === 'verweis' ? 'Verweis' : 'Baum')).join(', ')}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
          </aside>
        )}
      </div>
    </div>
  );
}
