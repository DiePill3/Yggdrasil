import { useMemo, useState } from 'react';
import '../styles/arbeitsflaeche.css';
import { useDialog } from './Dialog';

interface Props {
  titel: string;
  ordner: string[];
  /** Ordner, die nicht wählbar sind (z. B. der verschobene Ordner selbst samt Unterordnern) */
  gesperrt?: (pfad: string) => boolean;
  aktuell?: string;
  onWaehlen: (pfad: string) => void;
  onSchliessen: () => void;
}

/** Dialog „In Ordner verschieben“: Liste aller Ordner mit Filter, dazu ein neuer Ordner. */
export default function OrdnerWaehlen(p: Props) {
  const dialogRef = useDialog(p.onSchliessen);
  const [filter, setFilter] = useState('');
  const [neu, setNeu] = useState('');
  const liste = useMemo(
    () => ['', ...p.ordner].filter((o) => !filter || o.toLowerCase().includes(filter.toLowerCase())),
    [p.ordner, filter],
  );

  return (
    <div className="dialog-hintergrund" onMouseDown={(e) => e.target === e.currentTarget && p.onSchliessen()}>
      <div ref={dialogRef} className="dialog ordner-waehlen">
        <div className="dialog-kopf">
          <h2>{p.titel}</h2>
          <button onClick={p.onSchliessen} title="Schließen (Esc)" aria-label="Schließen">✕</button>
        </div>
        <input className="voll" placeholder="Ordner suchen …" value={filter} autoFocus onChange={(e) => setFilter(e.target.value)} />
        <div className="ordner-liste">
          {liste.map((o) => {
            const aus = p.gesperrt?.(o) ?? false;
            return (
              <button
                key={o || '(oben)'}
                className={o === p.aktuell ? 'dialog-eintrag aktiv' : 'dialog-eintrag'}
                disabled={aus}
                style={{ paddingLeft: 8 + (o ? o.split('/').length - 1 : 0) * 16 }}
                onClick={() => p.onWaehlen(o)}
              >
                <span className="icon">{o ? '📁' : '🏠'}</span>
                {o ? o.split('/').pop() : 'Oberste Ebene'}
                {o.includes('/') && <span className="leise"> · {o.split('/').slice(0, -1).join('/')}</span>}
              </button>
            );
          })}
        </div>
        <form
          className="ordner-neu"
          onSubmit={(e) => {
            e.preventDefault();
            const pfad = neu.trim().replace(/^\/+|\/+$/g, '');
            if (pfad) p.onWaehlen(pfad);
          }}
        >
          <input placeholder="Neuer Ordner (Unterordner mit „/“)" value={neu} onChange={(e) => setNeu(e.target.value)} />
          <button type="submit" disabled={!neu.trim()}>
            Anlegen und verschieben
          </button>
        </form>
      </div>
    </div>
  );
}
