import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import '../styles/arbeitsflaeche.css';

export type MenuePunkt =
  | { label: string; icon?: string; gefahr?: boolean; tastatur?: string; aus?: boolean; onClick: () => void }
  | { trenner: true }
  | { kopf: string };

interface Props {
  x: number;
  y: number;
  punkte: MenuePunkt[];
  onSchliessen: () => void;
}

/** Schwebendes Kontextmenü an der Mausposition; schließt bei Klick daneben, Esc, Scrollen. */
export default function KontextMenue({ x, y, punkte, onSchliessen }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });

  // Im Fenster halten
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({
      x: Math.max(4, Math.min(x, window.innerWidth - r.width - 4)),
      y: Math.max(4, Math.min(y, window.innerHeight - r.height - 4)),
    });
    el.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  }, [x, y]);

  useEffect(() => {
    const weg = (e: Event) => {
      if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return;
      onSchliessen();
    };
    const taste = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onSchliessen();
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const knoepfe = [...(ref.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
        const i = knoepfe.indexOf(document.activeElement as HTMLButtonElement);
        const n = knoepfe.length;
        knoepfe[(i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n]?.focus();
      }
    };
    window.addEventListener('mousedown', weg, true);
    window.addEventListener('contextmenu', weg, true);
    window.addEventListener('keydown', taste);
    window.addEventListener('resize', onSchliessen);
    window.addEventListener('blur', onSchliessen);
    return () => {
      window.removeEventListener('mousedown', weg, true);
      window.removeEventListener('contextmenu', weg, true);
      window.removeEventListener('keydown', taste);
      window.removeEventListener('resize', onSchliessen);
      window.removeEventListener('blur', onSchliessen);
    };
  }, [onSchliessen]);

  return (
    <div ref={ref} className="kontext-menue" role="menu" style={{ left: pos.x, top: pos.y }} onContextMenu={(e) => e.preventDefault()}>
      {punkte.map((p, i) =>
        'trenner' in p ? (
          <hr key={i} />
        ) : 'kopf' in p ? (
          <div key={i} className="kontext-kopf">
            {p.kopf}
          </div>
        ) : (
          <button
            key={i}
            role="menuitem"
            className={p.gefahr ? 'gefahr' : undefined}
            disabled={p.aus}
            onClick={() => {
              onSchliessen();
              p.onClick();
            }}
          >
            <span className="kontext-icon">{p.icon ?? ''}</span>
            <span className="kontext-label">{p.label}</span>
            {p.tastatur && <kbd>{p.tastatur}</kbd>}
          </button>
        ),
      )}
    </div>
  );
}
