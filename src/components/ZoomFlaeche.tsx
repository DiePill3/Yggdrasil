// Fläche zum Zoomen und Verschieben einer schreibgeschützten Vorschau (Spieltisch, N3.b).
// Mausrad oder Zwei-Finger-Geste zoomt um den Zeiger, Ziehen verschiebt, Doppelklick setzt zurück.
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as RPointerEvent, ReactNode } from 'react';

type Sicht = { x: number; y: number; k: number };
const MIN = 0.5;
const MAX = 12;
const START: Sicht = { x: 0, y: 0, k: 1 };

export default function ZoomFlaeche({ children, className = '', style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  const [sicht, setSicht] = useState<Sicht>(START);
  const flaeche = useRef<HTMLDivElement>(null);
  const zeiger = useRef(new Map<number, { x: number; y: number }>());

  /** Zoomt um einen Punkt (Koordinaten relativ zur Fläche). */
  const zoomen = (f: number, px: number, py: number) =>
    setSicht((s) => {
      const k = Math.min(MAX, Math.max(MIN, s.k * f));
      return { k, x: px - ((px - s.x) * k) / s.k, y: py - ((py - s.y) * k) / s.k };
    });

  const relativ = (cx: number, cy: number) => {
    const r = flaeche.current!.getBoundingClientRect();
    return { x: cx - r.left, y: cy - r.top };
  };

  // Mausrad braucht einen nicht-passiven Listener, sonst rollt die Seite mit
  useEffect(() => {
    const el = flaeche.current;
    if (!el) return;
    const rad = (e: WheelEvent) => {
      e.preventDefault();
      const p = relativ(e.clientX, e.clientY);
      zoomen(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)), p.x, p.y);
    };
    el.addEventListener('wheel', rad, { passive: false });
    return () => el.removeEventListener('wheel', rad);
  }, []);

  function runter(e: RPointerEvent<HTMLDivElement>) {
    if ((e.target as Element).closest('button')) return;
    zeiger.current.set(e.pointerId, relativ(e.clientX, e.clientY));
  }

  function bewegen(e: RPointerEvent<HTMLDivElement>) {
    const alt = zeiger.current.get(e.pointerId);
    if (!alt) return;
    if (e.pointerType === 'mouse' && e.buttons === 0) return void zeiger.current.delete(e.pointerId);
    const neu = relativ(e.clientX, e.clientY);
    // Erst beim Ziehen einfangen – sonst erreichen Klick und Doppelklick die Markierungen darunter nicht (N6.e)
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) {
      if (Math.hypot(neu.x - alt.x, neu.y - alt.y) < 3) return;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const andere = [...zeiger.current.entries()].find(([id]) => id !== e.pointerId)?.[1];
    if (andere) {
      // Zwei Finger: Abstand ändert den Zoom, die Mitte verschiebt mit
      const d0 = Math.hypot(alt.x - andere.x, alt.y - andere.y) || 1;
      const d1 = Math.hypot(neu.x - andere.x, neu.y - andere.y) || 1;
      const m0 = { x: (alt.x + andere.x) / 2, y: (alt.y + andere.y) / 2 };
      const m1 = { x: (neu.x + andere.x) / 2, y: (neu.y + andere.y) / 2 };
      setSicht((s) => ({ ...s, x: s.x + m1.x - m0.x, y: s.y + m1.y - m0.y }));
      zoomen(d1 / d0, m1.x, m1.y);
    } else {
      setSicht((s) => ({ ...s, x: s.x + neu.x - alt.x, y: s.y + neu.y - alt.y }));
    }
    zeiger.current.set(e.pointerId, neu);
  }

  const loslassen = (e: RPointerEvent<HTMLDivElement>) => zeiger.current.delete(e.pointerId);

  const knopfZoom = (f: number) => {
    const r = flaeche.current!.getBoundingClientRect();
    zoomen(f, r.width / 2, r.height / 2);
  };

  return (
    <div
      ref={flaeche}
      className={'zoom-flaeche ' + className}
      style={style}
      onPointerDown={runter}
      onPointerMove={bewegen}
      onPointerUp={loslassen}
      onPointerCancel={loslassen}
      onDoubleClick={(e) => !(e.target as Element).closest('button') && setSicht(START)}
    >
      <div className="zoom-inhalt" style={{ transform: `translate(${sicht.x}px, ${sicht.y}px) scale(${sicht.k})` }}>
        {children}
      </div>
      <div className="zoom-knoepfe">
        <button onClick={() => knopfZoom(1.4)} title="Hineinzoomen">
          +
        </button>
        <button onClick={() => knopfZoom(1 / 1.4)} title="Herauszoomen">
          −
        </button>
        <button onClick={() => setSicht(START)} title="Ganze Karte (Doppelklick)">
          ⟲
        </button>
        <span>{Math.round(sicht.k * 100)} %</span>
      </div>
    </div>
  );
}
