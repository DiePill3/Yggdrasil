import { useMemo, useState } from 'react';
import type { Vorlage } from '../vorlagen';
import { EIGENSCHAFT_ARTEN, typInfo } from '../types';
import { useDialog } from './Dialog';

interface Props {
  vorlagen: Vorlage[];
  onAnwenden: (v: Vorlage) => void;
  onLoeschen: (v: Vorlage) => void;
  onSchliessen: () => void;
}

export default function VorlagenDialog({ vorlagen, onAnwenden, onLoeschen, onSchliessen }: Props) {
  const dialogRef = useDialog(onSchliessen);
  const [suche, setSuche] = useState('');
  const [auswahl, setAuswahl] = useState<Vorlage | null>(null);

  const gefiltert = useMemo(() => {
    const q = suche.toLowerCase();
    return vorlagen.filter(
      (v) => !q || v.name.toLowerCase().includes(q) || typInfo(v.typ).label.toLowerCase().includes(q),
    );
  }, [vorlagen, suche]);

  const eigene = gefiltert.filter((v) => v.eigene);
  const eingebaut = gefiltert.filter((v) => !v.eigene);

  const Liste = ({ titel, liste }: { titel: string; liste: Vorlage[] }) =>
    liste.length ? (
      <>
        <div className="dialog-gruppe">{titel}</div>
        {liste.map((v) => (
          <button
            key={(v.eigene ? 'e:' : 'b:') + v.id}
            className={auswahl === v ? 'dialog-eintrag aktiv' : 'dialog-eintrag'}
            onClick={() => setAuswahl(v)}
            onDoubleClick={() => onAnwenden(v)}
          >
            <span className="icon">{typInfo(v.typ).icon}</span>
            {v.name}
            {v.untertyp && <span className="leise"> · {v.untertyp}</span>}
          </button>
        ))}
      </>
    ) : null;

  return (
    <div className="dialog-hintergrund" onClick={onSchliessen}>
      <div ref={dialogRef} className="dialog breit" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-kopf">
          <h2>Vorlagen</h2>
          <input autoFocus type="search" placeholder="Vorlage suchen …" value={suche} onChange={(e) => setSuche(e.target.value)} />
          <button onClick={onSchliessen} title="Schließen (Esc)" aria-label="Schließen">✕</button>
        </div>
        <div className="dialog-teilung">
          <div className="dialog-liste">
            <Liste titel="Eigene" liste={eigene} />
            <Liste titel="Mitgeliefert" liste={eingebaut} />
          </div>
          <div className="dialog-vorschau">
            {!auswahl && <p className="leise">Wähle links eine Vorlage, um eine Vorschau zu sehen.</p>}
            {auswahl && (
              <>
                <div className="vorschau-kopf">
                  <h3>{auswahl.name}</h3>
                  <div className="knoepfe">
                    {auswahl.eigene && (
                      <button className="gefahr" onClick={() => onLoeschen(auswahl)}>
                        Löschen
                      </button>
                    )}
                    <button className="primaer" onClick={() => onAnwenden(auswahl)}>
                      Vorlage verwenden
                    </button>
                  </div>
                </div>
                {auswahl.beschreibung && <p className="leise">{auswahl.beschreibung}</p>}
                {auswahl.eigenschaften.length > 0 && (
                  <dl className="eigenschaften vorschau">
                    {auswahl.eigenschaften.map((e) => (
                      <div key={e.name}>
                        <dt>{e.name}</dt>
                        <dd className="leise">
                          {EIGENSCHAFT_ARTEN[e.art]?.label}
                          {e.verweisTyp ? ` (${typInfo(e.verweisTyp).label})` : ''}
                          {e.optionen?.length ? `: ${e.optionen.join(' / ')}` : ''}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
                <div className="vorschau-abschnitte">
                  {auswahl.abschnitte.map((a) => (
                    <div key={a.titel} className={a.halb ? 'halb' : ''}>
                      <h4>{a.titel}</h4>
                      <p className="hinweis">{a.hinweis}</p>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
