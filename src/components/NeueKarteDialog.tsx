import { useState } from 'react';
import type { DokArt, Typ } from '../types';
import { DOK_ARTEN, TYPEN } from '../types';
import { useDialog } from './Dialog';

interface Props {
  onWaehlen: (typ: Typ, untertyp?: string) => void;
  onWerkzeug?: (art: DokArt) => void;
  onSchliessen: () => void;
}

export default function NeueKarteDialog({ onWaehlen, onWerkzeug, onSchliessen }: Props) {
  const dialogRef = useDialog(onSchliessen);
  const [suche, setSuche] = useState('');
  const [offen, setOffen] = useState<Typ | null>(null);
  const q = suche.toLowerCase();

  const typen = (Object.keys(TYPEN) as Typ[]).filter(
    (t) => !q || TYPEN[t].label.toLowerCase().includes(q) || TYPEN[t].untertypen.some((u) => u.toLowerCase().includes(q)),
  );

  return (
    <div className="dialog-hintergrund" onClick={onSchliessen}>
      <div ref={dialogRef} className="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-kopf">
          <h2>Neue Karte</h2>
          <button onClick={onSchliessen} title="Schließen (Esc)" aria-label="Schließen">✕</button>
        </div>
        <input
          autoFocus
          type="search"
          className="voll"
          placeholder="Typ finden …"
          value={suche}
          onChange={(e) => setSuche(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && typen[0]) onWaehlen(typen[0]);
          }}
        />
        <div className="typ-raster">
          {typen.map((t) => (
            <div key={t} className="typ-zelle">
              <button
                className={offen === t ? 'typ-knopf aktiv' : 'typ-knopf'}
                onClick={() => (TYPEN[t].untertypen.length && offen !== t ? setOffen(t) : onWaehlen(t))}
                title={TYPEN[t].untertypen.length ? 'Klicken für Untertypen, nochmal klicken zum Anlegen' : undefined}
              >
                <span className="gross">{TYPEN[t].icon}</span>
                {TYPEN[t].label}
              </button>
            </div>
          ))}
        </div>
        {offen && (
          <div className="untertypen">
            <button className="chip" onClick={() => onWaehlen(offen)}>
              {TYPEN[offen].label} (allgemein)
            </button>
            {TYPEN[offen].untertypen
              .filter((u) => !q || u.toLowerCase().includes(q) || TYPEN[offen].label.toLowerCase().includes(q))
              .map((u) => (
                <button key={u} className="chip" onClick={() => onWaehlen(offen, u)}>
                  {u}
                </button>
              ))}
          </div>
        )}
        {onWerkzeug && !q && (
          <>
            <h4 className="dialog-gruppe">Werkzeuge</h4>
            <div className="typ-raster">
              {(Object.keys(DOK_ARTEN) as DokArt[]).map((a) => (
                <div key={a} className="typ-zelle">
                  <button className="typ-knopf" onClick={() => onWerkzeug(a)}>
                    <span className="gross">{DOK_ARTEN[a].icon}</span>
                    {DOK_ARTEN[a].label}
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
