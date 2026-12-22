import { useState } from 'react';
import type { BeziehungsArt, LinienStil } from '../baum';
import { BAUM_VORLAGEN, STRICH, neueId } from '../baum';
import { useDialog } from './Dialog';

interface Props {
  /** Vorhandene Arten: dann wird direkt die Liste bearbeitet (Einstellungen eines bestehenden Baums) */
  arten?: BeziehungsArt[];
  onFertig: (arten: BeziehungsArt[]) => void;
  onSchliessen: () => void;
}

function Linie({ a }: { a: BeziehungsArt }) {
  return (
    <svg width="44" height="12" className="linien-muster">
      <line x1="2" y1="6" x2={a.gerichtet ? 34 : 42} y2="6" stroke={a.farbe} strokeWidth="2.5" strokeDasharray={STRICH[a.stil]} />
      {a.gerichtet && <path d="M34 1 L42 6 L34 11 Z" fill={a.farbe} />}
    </svg>
  );
}

export default function BaumEinrichten({ arten: start, onFertig, onSchliessen }: Props) {
  const dialogRef = useDialog(onSchliessen);
  const [vorlage, setVorlage] = useState(BAUM_VORLAGEN[0].id);
  const [arten, setArten] = useState<BeziehungsArt[] | null>(start ?? null);

  const aendern = (i: number, a: Partial<BeziehungsArt>) => setArten(arten!.map((x, j) => (i === j ? { ...x, ...a } : x)));

  return (
    <div className="dialog-hintergrund" onClick={onSchliessen}>
      <div ref={dialogRef} className="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-kopf">
          {arten && !start && (
            <button onClick={() => setArten(null)} title="Zurück">
              ←
            </button>
          )}
          <h2>{start ? 'Beziehungsarten' : 'Beziehungsbaum'}</h2>
          <button onClick={onSchliessen} title="Schließen (Esc)" aria-label="Schließen">✕</button>
        </div>

        {!arten && (
          <>
            <p className="leise">Welche Art von Baum möchtest du anlegen?</p>
            <div className="vorlagen-liste">
              {BAUM_VORLAGEN.map((v) => (
                <button
                  key={v.id}
                  className={vorlage === v.id ? 'vorlage-zeile aktiv' : 'vorlage-zeile'}
                  onClick={() => setVorlage(v.id)}
                  onDoubleClick={() => setArten(v.arten())}
                >
                  <span className="gross">{v.icon}</span>
                  <span>
                    <b>{v.name}</b>
                    <br />
                    <small className="leise">
                      {v
                        .arten()
                        .map((a) => a.name)
                        .join(' · ')}
                    </small>
                  </span>
                </button>
              ))}
            </div>
            <div className="knoepfe rechts">
              <button className="primaer" onClick={() => setArten(BAUM_VORLAGEN.find((v) => v.id === vorlage)!.arten())}>
                Weiter
              </button>
            </div>
          </>
        )}

        {arten && (
          <>
            <p className="leise">
              Passe die Beziehungsarten an. <b>Gerichtet</b> heißt: „A ist … von B“ – wird als Pfeil gezeichnet und beim
              automatischen Anordnen als Ebene genutzt (z. B. Eltern über Kindern).
            </p>
            <div className="arten-liste">
              {arten.map((a, i) => (
                <div key={a.id} className="art-zeile">
                  <Linie a={a} />
                  <input value={a.name} onChange={(e) => aendern(i, { name: e.target.value })} />
                  <input type="color" value={a.farbe} onChange={(e) => aendern(i, { farbe: e.target.value })} title="Farbe" />
                  <select value={a.stil} onChange={(e) => aendern(i, { stil: e.target.value as LinienStil })} title="Linienart">
                    <option value="durchgezogen">durchgezogen</option>
                    <option value="gestrichelt">gestrichelt</option>
                    <option value="gepunktet">gepunktet</option>
                  </select>
                  <label className="mini-check" title="Gerichtet (Pfeil)">
                    <input type="checkbox" checked={a.gerichtet} onChange={(e) => aendern(i, { gerichtet: e.target.checked })} />→
                  </label>
                  <button className="mini" onClick={() => setArten(arten.filter((_, j) => j !== i))} title="Entfernen">
                    ✕
                  </button>
                </div>
              ))}
            </div>
            <button
              onClick={() => setArten([...arten, { id: neueId(), name: 'Neue Beziehung', farbe: '#8a8f98', stil: 'durchgezogen', gerichtet: false }])}
            >
              + Beziehung hinzufügen
            </button>
            <div className="knoepfe rechts">
              <button className="primaer" disabled={!arten.length} onClick={() => onFertig(arten.filter((a) => a.name.trim()))}>
                {start ? 'Übernehmen' : 'Baum erstellen'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
