// Hilfe (P34, Knopf „?“ und Befehlspalette): Führung starten, Tasten der offenen Ansicht.
import { Fragment } from 'react';
import type { ReactNode } from 'react';
import { istMac } from '../befehle';
import type { Kuerzel } from '../fuehrung';
import { SCHRITTE, kuerzelFuer } from '../fuehrung';
import type { Rolle } from '../hilfe';
import { FERTIG, useHilfeStand } from '../hilfe';
import { useGrob } from '../mobil';
import { useDialog } from './Dialog';
import { tastenHalten } from './hilfeTasten';
import '../styles/hilfe.css';

const TASTE: Record<string, string> = istMac ? { Strg: '⌘' } : {};

function Tasten({ liste }: { liste: Kuerzel[] }) {
  return (
    <dl className="hi-tasten">
      {liste.map((k) => (
        <div key={k.tasten}>
          <dt>
            {k.tasten.split(' / ').map((t, i) => (
              <Fragment key={t}>
                {i > 0 && ' '}
                {(t.length > 1 ? t.split('+') : [t]).map((x, j) => (
                  <Fragment key={x}>
                    {j > 0 && '+'}
                    <kbd>{TASTE[x] ?? x}</kbd>
                  </Fragment>
                ))}
              </Fragment>
            ))}
          </dt>
          <dd>{k.text}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function HilfeDialog({ rolle, ansicht, onFuehrung, onSchliessen, children }: { rolle: Rolle; /** Schlüssel in KUERZEL */ ansicht: string; /** Fehlt, solange es keine Welt gibt: Dann ist noch kaum etwas zu zeigen */ onFuehrung?: () => void; onSchliessen: () => void; children?: ReactNode }) {
  const ref = useDialog(onSchliessen, 'Hilfe');
  const grob = useGrob();
  const stand = useHilfeStand()[rolle];
  const { hier, ueberall } = kuerzelFuer(ansicht);
  return (
    <div className="dialog-hintergrund" onClick={(e) => e.target === e.currentTarget && onSchliessen()}>
      <div ref={ref} className="dialog hi-dialog" onKeyDown={tastenHalten}>
        <div className="dialog-kopf">
          <h2>Hilfe</h2>
          <button type="button" onClick={onSchliessen} title="Schließen (Esc)" aria-label="Schließen">
            ✕
          </button>
        </div>
        <div className="hi-weg">
          <p>{!onFuehrung ? 'Leg zuerst eine Welt an. Danach zeigt dir hier eine kurze Führung das Wichtigste.' : rolle === 'spieler' ? 'Das Wichtigste am Spieltisch in unter einer Minute.' : 'Das Wichtigste in etwa zwei Minuten.'}</p>
          {onFuehrung && (
            <button type="button" className="primaer" onClick={onFuehrung}>
              {stand && stand !== FERTIG ? 'Führung fortsetzen' : 'Führung starten'}
            </button>
          )}
        </div>
        {children}
        {/* Am Spieltisch auch ohne gezeigte Karte nachzulesen; die Führung zeigt diese Schritte nur, wenn es etwas zu zeigen gibt */}
        {rolle === 'spieler' &&
          SCHRITTE.spieler
            .filter((s) => s.id === 'figur' || s.id === 'grau')
            .map((s) => (
              <Fragment key={s.id}>
                <h3>{s.titel}</h3>
                <p>{grob && s.finger ? s.finger : s.text}</p>
              </Fragment>
            ))}
        {onFuehrung && (!grob || rolle === 'leitung') && (
          <>
            {hier && (
              <>
                <h3>Tasten: {hier.name}</h3>
                <Tasten liste={hier.liste} />
              </>
            )}
            <h3>Tasten: überall</h3>
            <Tasten liste={ueberall} />
          </>
        )}
      </div>
    </div>
  );
}
