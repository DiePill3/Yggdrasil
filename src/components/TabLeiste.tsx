import type { Welt } from '../types';
import type { Arbeit } from '../arbeitsflaeche';
import { tabBeschriftung } from '../arbeitsflaeche';
import '../styles/arbeitsflaeche.css';

interface Props {
  arbeit: Arbeit;
  daten: Welt;
  onWaehlen: (nr: number) => void;
  onSchliessen: (nr: number) => void;
  onNeu: () => void;
  onTeilen: () => void;
}

/** Tab-Leiste über dem Inhaltsbereich. Tabs der rechten Fläche tragen eine Markierung. */
export default function TabLeiste({ arbeit, daten, onWaehlen, onSchliessen, onNeu, onTeilen }: Props) {
  const fokusNr = arbeit.fokus === 'rechts' && arbeit.rechts !== null ? arbeit.rechts : arbeit.links;
  return (
    <div className="tab-leiste" role="tablist">
      <div className="tabs">
        {arbeit.tabs.map((t) => {
          const b = tabBeschriftung(t.ansicht, daten);
          const sichtbar = t.nr === arbeit.links || t.nr === arbeit.rechts;
          const klasse = ['tab', t.nr === fokusNr ? 'aktiv' : '', sichtbar ? 'sichtbar' : ''].join(' ').trim();
          return (
            <div
              key={t.nr}
              role="tab"
              aria-selected={t.nr === fokusNr}
              className={klasse}
              title={b.titel}
              onClick={() => onWaehlen(t.nr)}
              onAuxClick={(e) => e.button === 1 && onSchliessen(t.nr)}
            >
              {arbeit.rechts !== null && sichtbar && <span className="tab-seite">{t.nr === arbeit.links ? '◧' : '◨'}</span>}
              <span className="tab-icon">{b.icon}</span>
              <span className="tab-titel">{b.titel}</span>
              <button
                className="tab-zu"
                title="Tab schließen"
                onClick={(e) => {
                  e.stopPropagation();
                  onSchliessen(t.nr);
                }}
              >
                ×
              </button>
            </div>
          );
        })}
        <button className="tab-neu" title="Neuer Tab" onClick={onNeu}>
          +
        </button>
      </div>
      <button
        className={arbeit.rechts !== null ? 'tab-teilen an' : 'tab-teilen'}
        title={arbeit.rechts !== null ? 'Geteilte Ansicht schließen' : 'Geteilte Ansicht: zwei Tabs nebeneinander'}
        onClick={onTeilen}
      >
        ◫ {arbeit.rechts !== null ? 'Einzeln' : 'Teilen'}
      </button>
    </div>
  );
}
