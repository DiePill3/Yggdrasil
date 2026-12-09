import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as RPointerEvent } from 'react';
import type { Card, Dokument } from '../types';
import { typInfo } from '../types';
import type { Resolve } from '../links';
import { api } from '../api';
import type { BaumDaten, Blatt, Kante, Knoten, KnotenArt } from '../baum';
import { KNOTEN_GROESSE, STRICH, anordnen, baumDaten, knotenName, neueId } from '../baum';
import BaumEinrichten from './BaumEinrichten';

interface Props {
  welt: string;
  dokument: Dokument;
  cards: Card[];
  resolve: Resolve;
  onSpeichern: (d: Dokument) => Promise<void>;
  onKarteOeffnen: (name: string) => void;
  onLoeschen: () => void;
}

type Werkzeug = 'auswahl' | 'hand' | 'verbinden';
type Auswahl = { art: 'knoten'; id: string } | { art: 'kante'; id: string } | null;
type Sicht = { x: number; y: number; k: number };

const NOTIZ_FARBEN: Record<string, string> = {
  gelb: '#f3e3a1',
  gruen: '#bfe3c6',
  blau: '#bcd5f0',
  rosa: '#f2c4d0',
};

const mitte = (k: Knoten) => {
  const g = KNOTEN_GROESSE[k.art];
  return { x: k.x + g.b / 2, y: k.y + g.h / 2 };
};

/** Punkt auf dem Rand des Knotens in Richtung (dx, dy) */
function randPunkt(k: Knoten, dx: number, dy: number) {
  const g = KNOTEN_GROESSE[k.art];
  const m = mitte(k);
  if (!dx && !dy) return m;
  const t = Math.min(g.b / 2 / Math.abs(dx || 1e-9), g.h / 2 / Math.abs(dy || 1e-9));
  return { x: m.x + dx * t, y: m.y + dy * t };
}

export default function Beziehungsbaum(p: Props) {
  const [daten, setDaten] = useState<BaumDaten>(() => baumDaten(p.dokument.daten));
  const [titel, setTitel] = useState(p.dokument.titel);
  const [blattId, setBlattId] = useState(daten.blaetter[0].id);
  const [sicht, setSicht] = useState<Sicht>({ x: 0, y: 0, k: 1 });
  const [werkzeug, setWerkzeug] = useState<Werkzeug>('auswahl');
  const [aktArt, setAktArt] = useState(daten.arten[0]?.id ?? '');
  const [auswahl, setAuswahl] = useState<Auswahl>(null);
  const [verbindenVon, setVerbindenVon] = useState<string | null>(null);
  const [einstellungen, setEinstellungen] = useState(false);
  const [personWahl, setPersonWahl] = useState(false);
  const [status, setStatus] = useState<'gespeichert' | 'ungespeichert' | 'speichert'>('gespeichert');
  const flaeche = useRef<SVGSVGElement>(null);
  const zug = useRef<
    { art: 'pan'; sx: number; sy: number; x0: number; y0: number } | { art: 'knoten'; id: string; dx: number; dy: number } | null
  >(null);
  const zuletztGespeichert = useRef(JSON.stringify([p.dokument.titel, p.dokument.daten]));

  const blatt = daten.blaetter.find((b) => b.id === blattId) ?? daten.blaetter[0];
  const knotenMap = useMemo(() => new Map(blatt.knoten.map((k) => [k.id, k])), [blatt]);

  // ---------- Speichern (automatisch, kurz nach der letzten Änderung) ----------
  const speichernRef = useRef(p.onSpeichern);
  speichernRef.current = p.onSpeichern;
  const dokRef = useRef(p.dokument);
  dokRef.current = p.dokument;
  useEffect(() => {
    const stand = JSON.stringify([titel.trim(), daten]);
    if (stand === zuletztGespeichert.current) return;
    setStatus('ungespeichert');
    const t = setTimeout(async () => {
      if (!titel.trim()) return;
      setStatus('speichert');
      try {
        await speichernRef.current({ ...dokRef.current, titel: titel.trim(), daten });
        zuletztGespeichert.current = stand;
        setStatus('gespeichert');
      } catch {
        setStatus('ungespeichert');
      }
    }, 700);
    return () => clearTimeout(t);
  }, [daten, titel]);

  const setBlatt = useCallback(
    (f: (b: Blatt) => Blatt) => setDaten((d) => ({ ...d, blaetter: d.blaetter.map((b) => (b.id === blattId ? f(b) : b)) })),
    [blattId],
  );

  // ---------- Ansicht ----------
  const einpassen = useCallback(() => {
    const el = flaeche.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (!blatt.knoten.length) return setSicht({ x: r.width / 2, y: r.height / 3, k: 1 });
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const k of blatt.knoten) {
      const g = KNOTEN_GROESSE[k.art];
      x1 = Math.min(x1, k.x);
      y1 = Math.min(y1, k.y);
      x2 = Math.max(x2, k.x + g.b);
      y2 = Math.max(y2, k.y + g.h);
    }
    const k = Math.min(1.4, Math.max(0.2, Math.min((r.width - 120) / (x2 - x1 || 1), (r.height - 160) / (y2 - y1 || 1))));
    setSicht({ k, x: r.width / 2 - ((x1 + x2) / 2) * k, y: r.height / 2 - ((y1 + y2) / 2) * k - 20 });
  }, [blatt.knoten]);

  useLayoutEffect(() => {
    einpassen();
    // nur beim Öffnen und beim Blattwechsel einpassen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blattId]);

  const weltPunkt = (cx: number, cy: number) => {
    const r = flaeche.current!.getBoundingClientRect();
    return { x: (cx - r.left - sicht.x) / sicht.k, y: (cy - r.top - sicht.y) / sicht.k };
  };
  const sichtMitte = () => {
    const r = flaeche.current!.getBoundingClientRect();
    return weltPunkt(r.left + r.width / 2, r.top + r.height / 2);
  };

  const zoom = (faktor: number, cx?: number, cy?: number) => {
    const r = flaeche.current!.getBoundingClientRect();
    const mx = (cx ?? r.left + r.width / 2) - r.left;
    const my = (cy ?? r.top + r.height / 2) - r.top;
    setSicht((s) => {
      const k = Math.min(3, Math.max(0.15, s.k * faktor));
      return { k, x: mx - ((mx - s.x) * k) / s.k, y: my - ((my - s.y) * k) / s.k };
    });
  };

  useEffect(() => {
    const el = flaeche.current;
    if (!el) return;
    const rad = (e: WheelEvent) => {
      e.preventDefault();
      zoom(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
    };
    el.addEventListener('wheel', rad, { passive: false });
    return () => el.removeEventListener('wheel', rad);
  });

  // ---------- Bearbeiten ----------
  const knotenNeu = (art: KnotenArt, extra: Partial<Knoten> = {}, versatz = 0) => {
    const m = sichtMitte();
    const g = KNOTEN_GROESSE[art];
    const k: Knoten = { id: neueId(), art, x: m.x - g.b / 2 + versatz, y: m.y - g.h / 2 + versatz, ...extra };
    setBlatt((b) => ({ ...b, knoten: [...b.knoten, k] }));
    setAuswahl({ art: 'knoten', id: k.id });
    setWerkzeug('auswahl');
    return k;
  };

  const knotenAendern = (id: string, a: Partial<Knoten>) =>
    setBlatt((b) => ({ ...b, knoten: b.knoten.map((k) => (k.id === id ? { ...k, ...a } : k)) }));
  const kanteAendern = (id: string, a: Partial<Kante>) =>
    setBlatt((b) => ({ ...b, kanten: b.kanten.map((k) => (k.id === id ? { ...k, ...a } : k)) }));

  const entfernen = useCallback(() => {
    if (!auswahl) return;
    if (auswahl.art === 'knoten')
      setBlatt((b) => ({
        ...b,
        knoten: b.knoten.filter((k) => k.id !== auswahl.id),
        kanten: b.kanten.filter((k) => k.von !== auswahl.id && k.zu !== auswahl.id),
      }));
    else setBlatt((b) => ({ ...b, kanten: b.kanten.filter((k) => k.id !== auswahl.id) }));
    setAuswahl(null);
  }, [auswahl, setBlatt]);

  const verbinde = (von: string, zu: string) => {
    if (von === zu || !aktArt) return;
    const k: Kante = { id: neueId(), von, zu, art: aktArt };
    setBlatt((b) => ({ ...b, kanten: [...b.kanten, k] }));
    setAuswahl({ art: 'kante', id: k.id });
  };

  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select')) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        entfernen();
      } else if (e.key === 'Escape') {
        setVerbindenVon(null);
        setAuswahl(null);
        setWerkzeug('auswahl');
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const aktion = { v: () => setWerkzeug('auswahl'), h: () => setWerkzeug('hand'), c: () => setWerkzeug('verbinden'), p: () => setPersonWahl(true) }[e.key];
        if (aktion) {
          e.preventDefault();
          aktion();
        }
      }
    };
    window.addEventListener('keydown', taste);
    return () => window.removeEventListener('keydown', taste);
  }, [entfernen]);

  // ---------- Zeiger ----------
  const flaecheDown = (e: RPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 && e.button !== 1) return;
    flaeche.current!.setPointerCapture(e.pointerId);
    zug.current = { art: 'pan', sx: e.clientX, sy: e.clientY, x0: sicht.x, y0: sicht.y };
    setAuswahl(null);
    setVerbindenVon(null);
  };

  const knotenDown = (e: RPointerEvent, k: Knoten) => {
    e.stopPropagation();
    if (werkzeug === 'hand') return flaecheDown(e as unknown as RPointerEvent<SVGSVGElement>);
    if (werkzeug === 'verbinden' && k.art === 'person') {
      if (!verbindenVon) setVerbindenVon(k.id);
      else {
        verbinde(verbindenVon, k.id);
        setVerbindenVon(null);
      }
      return;
    }
    setAuswahl({ art: 'knoten', id: k.id });
    flaeche.current!.setPointerCapture(e.pointerId);
    const w = weltPunkt(e.clientX, e.clientY);
    zug.current = { art: 'knoten', id: k.id, dx: w.x - k.x, dy: w.y - k.y };
  };

  const bewegen = (e: RPointerEvent) => {
    const z = zug.current;
    if (!z) return;
    if (z.art === 'pan') setSicht((s) => ({ ...s, x: z.x0 + e.clientX - z.sx, y: z.y0 + e.clientY - z.sy }));
    else {
      const w = weltPunkt(e.clientX, e.clientY);
      knotenAendern(z.id, { x: Math.round(w.x - z.dx), y: Math.round(w.y - z.dy) });
    }
  };
  const loslassen = () => (zug.current = null);

  // ---------- Darstellung ----------
  const ausgewaehlterKnoten = auswahl?.art === 'knoten' ? knotenMap.get(auswahl.id) : undefined;
  const ausgewaehlteKante = auswahl?.art === 'kante' ? blatt.kanten.find((k) => k.id === auswahl.id) : undefined;
  const artVon = (id: string) => daten.arten.find((a) => a.id === id);
  const personenTitel = p.cards.map((c) => c.meta.titel).sort((a, b) => a.localeCompare(b, 'de'));

  const kanteZeichnen = (k: Kante) => {
    const a = knotenMap.get(k.von);
    const b = knotenMap.get(k.zu);
    const art = artVon(k.art);
    if (!a || !b) return null;
    const ma = mitte(a);
    const mb = mitte(b);
    const dx = mb.x - ma.x;
    const dy = mb.y - ma.y;
    const s = randPunkt(a, dx, dy);
    const t = randPunkt(b, -dx, -dy);
    const farbe = art?.farbe ?? '#888';
    const gewaehlt = auswahl?.art === 'kante' && auswahl.id === k.id;
    const lx = (s.x + t.x) / 2;
    const ly = (s.y + t.y) / 2;
    const label = k.beschriftung || art?.name || '';
    return (
      <g
        key={k.id}
        className="baum-kante"
        onPointerDown={(e) => {
          e.stopPropagation();
          setAuswahl({ art: 'kante', id: k.id });
        }}
      >
        <line x1={s.x} y1={s.y} x2={t.x} y2={t.y} stroke="transparent" strokeWidth={14} />
        <line
          x1={s.x}
          y1={s.y}
          x2={t.x}
          y2={t.y}
          stroke={farbe}
          strokeWidth={gewaehlt ? 4 : 2.5}
          strokeDasharray={art ? STRICH[art.stil] : undefined}
          markerEnd={art?.gerichtet ? `url(#pfeil-${art.id})` : undefined}
        />
        {label && (
          <g transform={`translate(${lx},${ly})`}>
            <rect x={-label.length * 3.4 - 6} y={-9} width={label.length * 6.8 + 12} height={18} rx={9} className="kanten-label-bg" />
            <text textAnchor="middle" dy="4" fill={farbe} className="kanten-label">
              {label}
            </text>
          </g>
        )}
      </g>
    );
  };

  const knotenZeichnen = (k: Knoten) => {
    const g = KNOTEN_GROESSE[k.art];
    const gewaehlt = auswahl?.art === 'knoten' && auswahl.id === k.id;
    const quelle = verbindenVon === k.id;
    let inhalt;
    if (k.art === 'person') {
      const c = k.karte ? p.resolve(k.karte) : undefined;
      const info = c ? typInfo(c.meta.typ) : undefined;
      inhalt = (
        <div
          className={'baum-person' + (gewaehlt ? ' gewaehlt' : '') + (quelle ? ' quelle' : '') + (k.karte && !c ? ' fehlt' : '')}
          onDoubleClick={() => k.karte && p.onKarteOeffnen(k.karte)}
          title={k.karte ? 'Doppelklick: Karte öffnen' : undefined}
        >
          {c?.meta.bild ? (
            <img src={api.bildUrl(p.welt, c.meta.bild)} alt="" />
          ) : (
            <span className="avatar">{info?.icon ?? '👤'}</span>
          )}
          <span className="namen">
            <b>{knotenName(k)}</b>
            <small>{c?.meta.untertyp || info?.label || (k.karte ? 'Karte fehlt' : 'ohne Karte')}</small>
            {k.schlagworte?.length ? <small className="schlagworte">{k.schlagworte.map((s) => '#' + s).join(' ')}</small> : null}
          </span>
        </div>
      );
    } else if (k.art === 'notiz') {
      inhalt = (
        <div className={'baum-notiz' + (gewaehlt ? ' gewaehlt' : '')} style={{ background: NOTIZ_FARBEN[k.farbe ?? 'gelb'] }}>
          {k.text || <i>Notiz …</i>}
        </div>
      );
    } else {
      inhalt = <div className={'baum-text' + (gewaehlt ? ' gewaehlt' : '')}>{k.text || <i>Text …</i>}</div>;
    }
    return (
      <foreignObject key={k.id} x={k.x} y={k.y} width={g.b} height={g.h} onPointerDown={(e) => knotenDown(e, k)}>
        {inhalt}
      </foreignObject>
    );
  };

  const blattAktion = (aktion: 'neu' | 'umbenennen' | 'loeschen', b?: Blatt) => {
    if (aktion === 'neu') {
      const name = prompt('Name des neuen Blatts:', `Blatt ${daten.blaetter.length + 1}`)?.trim();
      if (!name) return;
      const neu: Blatt = { id: neueId(), name, knoten: [], kanten: [] };
      setDaten((d) => ({ ...d, blaetter: [...d.blaetter, neu] }));
      setBlattId(neu.id);
    } else if (aktion === 'umbenennen' && b) {
      const name = prompt('Neuer Name:', b.name)?.trim();
      if (name) setDaten((d) => ({ ...d, blaetter: d.blaetter.map((x) => (x.id === b.id ? { ...x, name } : x)) }));
    } else if (aktion === 'loeschen' && b && daten.blaetter.length > 1) {
      if (!confirm(`Blatt „${b.name}“ mit allen Einträgen löschen?`)) return;
      const rest = daten.blaetter.filter((x) => x.id !== b.id);
      setDaten((d) => ({ ...d, blaetter: rest }));
      setBlattId(rest[0].id);
    }
  };

  return (
    <div className="werkzeug">
      <div className="werkzeug-kopf">
        <span className="typ-badge">🌳 Beziehungsbaum</span>
        <input className="werkzeug-titel" value={titel} onChange={(e) => setTitel(e.target.value)} />
        <span className={'speicher-status ' + status}>
          {status === 'gespeichert' ? '✓ gespeichert' : status === 'speichert' ? 'speichert …' : '● ungespeichert'}
        </span>
        <button onClick={() => setEinstellungen(true)} title="Beziehungsarten bearbeiten">
          ⚙️ Beziehungsarten
        </button>
        <button className="gefahr" onClick={p.onLoeschen} title="Baum in den Papierkorb">
          🗑️
        </button>
      </div>

      <div className="werkzeug-rumpf">
        <svg
          ref={flaeche}
          className={'baum-flaeche werkzeug-' + werkzeug}
          onPointerDown={flaecheDown}
          onPointerMove={bewegen}
          onPointerUp={loslassen}
          onPointerCancel={loslassen}
        >
          <defs>
            <pattern id="punkte" width={24 * sicht.k} height={24 * sicht.k} patternUnits="userSpaceOnUse" x={sicht.x} y={sicht.y}>
              <circle cx={1} cy={1} r={1} className="punkt" />
            </pattern>
            {daten.arten.map((a) => (
              <marker key={a.id} id={`pfeil-${a.id}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0 0 L10 5 L0 10 Z" fill={a.farbe} />
              </marker>
            ))}
          </defs>
          <rect width="100%" height="100%" fill="url(#punkte)" />
          <g transform={`translate(${sicht.x},${sicht.y}) scale(${sicht.k})`}>
            {blatt.kanten.map(kanteZeichnen)}
            {blatt.knoten.map(knotenZeichnen)}
          </g>
        </svg>

        {blatt.knoten.length === 0 && (
          <div className="baum-leer">
            <button className="primaer" onClick={() => setPersonWahl(true)}>
              + Personen hinzufügen
            </button>
            <p className="leise">Dann mit 🔗 Verbinden zwei Personen nacheinander anklicken.</p>
          </div>
        )}

        {werkzeug === 'verbinden' && (
          <div className="baum-hinweis">
            {verbindenVon
              ? `Jetzt die zweite Person anklicken (${artVon(aktArt)?.name ?? ''}).`
              : `Erste Person anklicken: „A ist ${artVon(aktArt)?.name ?? '…'} von B“ – Esc beendet.`}
          </div>
        )}

        <div className="baum-legende">
          {daten.arten.map((a) => (
            <button
              key={a.id}
              className={aktArt === a.id && werkzeug === 'verbinden' ? 'aktiv' : ''}
              onClick={() => {
                setAktArt(a.id);
                setWerkzeug('verbinden');
              }}
              title="Mit dieser Beziehung verbinden"
            >
              <svg width="30" height="10">
                <line x1="1" y1="5" x2="29" y2="5" stroke={a.farbe} strokeWidth="2.5" strokeDasharray={STRICH[a.stil]} />
              </svg>
              {a.name}
              {a.gerichtet ? ' →' : ''}
            </button>
          ))}
        </div>

        <div className="baum-werkzeuge">
          <button className={werkzeug === 'auswahl' ? 'aktiv' : ''} onClick={() => setWerkzeug('auswahl')} title="Auswählen und verschieben (V)">
            ↖
          </button>
          <button className={werkzeug === 'hand' ? 'aktiv' : ''} onClick={() => setWerkzeug('hand')} title="Ansicht verschieben (H)">
            ✋
          </button>
          <span className="trenner" />
          <button onClick={() => setPersonWahl(true)} title="Person hinzufügen (P)">
            👤+
          </button>
          <button onClick={() => knotenNeu('notiz', { text: '', farbe: 'gelb' })} title="Notiz hinzufügen">
            📝
          </button>
          <button onClick={() => knotenNeu('text', { text: 'Text' })} title="Text hinzufügen">
            T
          </button>
          <span className="trenner" />
          <button
            className={werkzeug === 'verbinden' ? 'aktiv' : ''}
            onClick={() => setWerkzeug(werkzeug === 'verbinden' ? 'auswahl' : 'verbinden')}
            title="Verbinden (C)"
          >
            🔗
          </button>
          <select value={aktArt} onChange={(e) => setAktArt(e.target.value)} title="Beziehungsart zum Verbinden">
            {daten.arten.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <span className="trenner" />
          <button onClick={() => setBlatt((b) => anordnen(b, daten.arten))} title="Automatisch anordnen">
            ⤢ Anordnen
          </button>
          <button onClick={() => zoom(1 / 1.25)} title="Verkleinern">
            −
          </button>
          <span className="zoom-wert">{Math.round(sicht.k * 100)}%</span>
          <button onClick={() => zoom(1.25)} title="Vergrößern">
            +
          </button>
          <button onClick={einpassen} title="Alles zeigen">
            ⛶
          </button>
        </div>

        <div className="baum-blaetter">
          {daten.blaetter.map((b) => (
            <button
              key={b.id}
              className={b.id === blatt.id ? 'aktiv' : ''}
              onClick={() => {
                setBlattId(b.id);
                setAuswahl(null);
              }}
              onDoubleClick={() => blattAktion('umbenennen', b)}
              onContextMenu={(e) => {
                e.preventDefault();
                blattAktion('loeschen', b);
              }}
              title="Doppelklick: umbenennen · Rechtsklick: löschen"
            >
              {b.name}
            </button>
          ))}
          <button onClick={() => blattAktion('neu')} title="Neues Blatt">
            +
          </button>
        </div>

        {(ausgewaehlterKnoten || ausgewaehlteKante) && (
          <aside className="baum-panel">
            {ausgewaehlterKnoten?.art === 'person' && (
              <>
                <h3>Person</h3>
                <label>
                  Karte
                  <input
                    list="baum-karten"
                    value={ausgewaehlterKnoten.karte ?? ''}
                    placeholder="Karte wählen …"
                    onChange={(e) => knotenAendern(ausgewaehlterKnoten.id, { karte: e.target.value || undefined })}
                  />
                </label>
                <datalist id="baum-karten">
                  {personenTitel.map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
                {!ausgewaehlterKnoten.karte && (
                  <label>
                    Name (ohne Karte)
                    <input value={ausgewaehlterKnoten.name ?? ''} onChange={(e) => knotenAendern(ausgewaehlterKnoten.id, { name: e.target.value })} />
                  </label>
                )}
                <label>
                  Schlagworte <small>(mit Komma)</small>
                  <input
                    defaultValue={(ausgewaehlterKnoten.schlagworte ?? []).join(', ')}
                    key={ausgewaehlterKnoten.id}
                    onBlur={(e) =>
                      knotenAendern(ausgewaehlterKnoten.id, {
                        schlagworte: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                      })
                    }
                  />
                </label>
                {ausgewaehlterKnoten.karte && (
                  <button onClick={() => p.onKarteOeffnen(ausgewaehlterKnoten.karte!)}>
                    {p.resolve(ausgewaehlterKnoten.karte) ? 'Karte öffnen' : 'Karte anlegen'}
                  </button>
                )}
                <h4>Beziehungen</h4>
                <ul className="panel-liste">
                  {blatt.kanten
                    .filter((k) => k.von === ausgewaehlterKnoten.id || k.zu === ausgewaehlterKnoten.id)
                    .map((k) => {
                      const andere = knotenMap.get(k.von === ausgewaehlterKnoten.id ? k.zu : k.von);
                      const a = artVon(k.art);
                      return (
                        <li key={k.id}>
                          <button className="link-knopf" onClick={() => setAuswahl({ art: 'kante', id: k.id })}>
                            <span style={{ color: a?.farbe }}>■</span>{' '}
                            {k.von === ausgewaehlterKnoten.id || !a?.gerichtet
                              ? `${a?.name ?? '?'}${a?.gerichtet ? ' von' : ''} ${andere ? knotenName(andere) : '?'}`
                              : `${andere ? knotenName(andere) : '?'} ist ${a.name}`}
                          </button>
                        </li>
                      );
                    })}
                </ul>
              </>
            )}
            {ausgewaehlterKnoten?.art === 'notiz' && (
              <>
                <h3>Notiz</h3>
                <textarea
                  rows={6}
                  autoFocus
                  value={ausgewaehlterKnoten.text ?? ''}
                  onChange={(e) => knotenAendern(ausgewaehlterKnoten.id, { text: e.target.value })}
                />
                <div className="farbwahl">
                  {Object.entries(NOTIZ_FARBEN).map(([n, f]) => (
                    <button
                      key={n}
                      style={{ background: f }}
                      className={(ausgewaehlterKnoten.farbe ?? 'gelb') === n ? 'aktiv' : ''}
                      onClick={() => knotenAendern(ausgewaehlterKnoten.id, { farbe: n })}
                      title={n}
                    />
                  ))}
                </div>
              </>
            )}
            {ausgewaehlterKnoten?.art === 'text' && (
              <>
                <h3>Text</h3>
                <input autoFocus value={ausgewaehlterKnoten.text ?? ''} onChange={(e) => knotenAendern(ausgewaehlterKnoten.id, { text: e.target.value })} />
              </>
            )}
            {ausgewaehlteKante && (
              <>
                <h3>Beziehung</h3>
                <p>
                  <b>{knotenMap.get(ausgewaehlteKante.von) ? knotenName(knotenMap.get(ausgewaehlteKante.von)!) : '?'}</b>
                  {' → '}
                  <b>{knotenMap.get(ausgewaehlteKante.zu) ? knotenName(knotenMap.get(ausgewaehlteKante.zu)!) : '?'}</b>
                </p>
                <label>
                  Art
                  <select value={ausgewaehlteKante.art} onChange={(e) => kanteAendern(ausgewaehlteKante.id, { art: e.target.value })}>
                    {daten.arten.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Eigene Beschriftung
                  <input
                    value={ausgewaehlteKante.beschriftung ?? ''}
                    placeholder={artVon(ausgewaehlteKante.art)?.name}
                    onChange={(e) => kanteAendern(ausgewaehlteKante.id, { beschriftung: e.target.value || undefined })}
                  />
                </label>
                <button onClick={() => kanteAendern(ausgewaehlteKante.id, { von: ausgewaehlteKante.zu, zu: ausgewaehlteKante.von })}>
                  ⇄ Richtung umkehren
                </button>
              </>
            )}
            <button className="gefahr" onClick={entfernen}>
              Entfernen <small>(Entf)</small>
            </button>
          </aside>
        )}
      </div>

      {einstellungen && (
        <BaumEinrichten
          arten={daten.arten}
          onFertig={(arten) => {
            setDaten((d) => {
              const ids = new Set(arten.map((a) => a.id));
              return {
                arten,
                blaetter: d.blaetter.map((b) => ({ ...b, kanten: b.kanten.filter((k) => ids.has(k.art)) })),
              };
            });
            if (!arten.some((a) => a.id === aktArt)) setAktArt(arten[0]?.id ?? '');
            setEinstellungen(false);
          }}
          onSchliessen={() => setEinstellungen(false)}
        />
      )}

      {personWahl && (
        <PersonenWahl
          cards={p.cards}
          vorhanden={new Set(blatt.knoten.map((k) => k.karte).filter(Boolean) as string[])}
          onWaehlen={(titel, i) => knotenNeu('person', titel.karte ? { karte: titel.karte } : { name: titel.name }, i * 24)}
          onSchliessen={() => setPersonWahl(false)}
        />
      )}
    </div>
  );
}

function PersonenWahl({
  cards,
  vorhanden,
  onWaehlen,
  onSchliessen,
}: {
  cards: Card[];
  vorhanden: Set<string>;
  onWaehlen: (w: { karte?: string; name?: string }, i: number) => void;
  onSchliessen: () => void;
}) {
  const [suche, setSuche] = useState('');
  const [alle, setAlle] = useState(false);
  const [zaehler, setZaehler] = useState(0);
  const [frei, setFrei] = useState('');
  const q = suche.toLowerCase();
  const liste = cards
    .filter((c) => (alle || c.meta.typ === 'charakter') && !vorhanden.has(c.meta.titel))
    .filter((c) => !q || c.meta.titel.toLowerCase().includes(q) || c.ordner.toLowerCase().includes(q))
    .sort((a, b) => a.meta.titel.localeCompare(b.meta.titel, 'de'));

  const nimm = (w: { karte?: string; name?: string }) => {
    onWaehlen(w, zaehler);
    setZaehler(zaehler + 1);
  };

  return (
    <div className="dialog-hintergrund" onClick={onSchliessen}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-kopf">
          <h2>Personen hinzufügen</h2>
          <button onClick={onSchliessen}>Fertig</button>
        </div>
        <input autoFocus type="search" className="voll" placeholder="Suchen …" value={suche} onChange={(e) => setSuche(e.target.value)} />
        <label className="mini-check">
          <input type="checkbox" checked={alle} onChange={(e) => setAlle(e.target.checked)} /> auch andere Kartentypen zeigen
        </label>
        <div className="personen-liste">
          {liste.map((c) => (
            <button key={c.id} className="dialog-eintrag" onClick={() => nimm({ karte: c.meta.titel })}>
              <span className="icon">{typInfo(c.meta.typ).icon}</span>
              {c.meta.titel}
              <span className="leise"> · {c.ordner || 'ohne Ordner'}</span>
            </button>
          ))}
          {!liste.length && <p className="leise">Keine passenden Karten (oder alle schon im Blatt).</p>}
        </div>
        <form
          className="reihe"
          onSubmit={(e) => {
            e.preventDefault();
            if (frei.trim()) nimm({ name: frei.trim() });
            setFrei('');
          }}
        >
          <input placeholder="Oder freier Name ohne Karte …" value={frei} onChange={(e) => setFrei(e.target.value)} />
          <button type="submit">Hinzufügen</button>
        </form>
      </div>
    </div>
  );
}
