// Editor: Knöpfe und Dialoge, um Blöcke in einen Abschnitt einzufügen.
import { useMemo, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import type { Dokument } from '../types';
import { DOK_ARTEN } from '../types';
import type { HinweisStil } from '../bloecke';
import { dokBlock, eingebetteteDoks, HINWEIS_STILE, hinweisBlock, medienBlock } from '../bloecke';
import { alsDataUrl, api } from '../api';
import '../styles/arbeitsflaeche.css';
import '../styles/bloecke.css';

interface Props {
  welt: string;
  dokumente: Dokument[];
  /** Text des Abschnitts – zeigt, welche Dokumente schon eingebettet sind */
  text: string;
  onEinfuegen: (block: string) => void;
  onFehler: (e: unknown) => void;
  /** Dialog geschlossen (auch ohne Einfügen) – der Editor holt sich den Fokus zurück */
  onFertig?: () => void;
}

type Dialog = null | 'dok' | 'medien';

export default function BlockEinfuegen(p: Props) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const [filter, setFilter] = useState('');
  const [quelle, setQuelle] = useState('');
  const [unterschrift, setUnterschrift] = useState('');
  const [laedt, setLaedt] = useState(false);
  const dateiRef = useRef<HTMLInputElement>(null);
  const schon = useMemo(() => new Set(eingebetteteDoks(p.text)), [p.text]);

  const liste = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return [...p.dokumente]
      .filter((d) => !f || d.titel.toLowerCase().includes(f) || DOK_ARTEN[d.art]?.label.toLowerCase().includes(f) || d.ordner.toLowerCase().includes(f))
      .sort((a, b) => a.art.localeCompare(b.art) || a.titel.localeCompare(b.titel, 'de'));
  }, [p.dokumente, filter]);

  const schliessen = () => {
    setDialog(null);
    setFilter('');
    setQuelle('');
    setUnterschrift('');
    p.onFertig?.();
  };

  const hochladen = async (datei?: File) => {
    if (!datei) return;
    setLaedt(true);
    try {
      const { datei: name } = await api.bildHochladen(p.welt, datei.name, await alsDataUrl(datei));
      setQuelle(name);
    } catch (e) {
      p.onFehler(e);
    } finally {
      setLaedt(false);
    }
  };

  const hintergrund = (inhalt: ReactElement) => (
    <div className="dialog-hintergrund" onMouseDown={(e) => e.target === e.currentTarget && schliessen()}>
      <div
        className="dialog"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            schliessen();
          }
          // Der Dialog steht im Formular des Editors: Enter darf die Karte nicht speichern
          if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') e.preventDefault();
        }}
      >
        {inhalt}
      </div>
    </div>
  );

  return (
    <div className="blk-einfuegen">
      <span className="leise">+ Block:</span>
      <button type="button" className="chip" onClick={() => setDialog('dok')} title="Werkzeug-Dokument (Zeitstrahl, Bildkarte …) in die Karte einbetten">
        🧰 Werkzeug
      </button>
      <button type="button" className="chip" onClick={() => setDialog('medien')} title="Bild, Video oder Ton einfügen">
        🖼️ Medien
      </button>
      {(Object.keys(HINWEIS_STILE) as HinweisStil[]).map((s) => (
        <button
          type="button"
          key={s}
          className="chip"
          title={`${HINWEIS_STILE[s].label}-Kasten einfügen`}
          onClick={() => p.onEinfuegen(hinweisBlock(s, '', s === 'zitat' ? '„…“' : '…'))}
        >
          {HINWEIS_STILE[s].icon} {HINWEIS_STILE[s].label}
        </button>
      ))}

      {dialog === 'dok' &&
        hintergrund(
          <>
            <div className="dialog-kopf">
              <h2>Werkzeug einbetten</h2>
              <button type="button" onClick={schliessen}>
                ✕
              </button>
            </div>
            <p className="leise">
              Die Karte zeigt eine Vorschau. Bearbeitet wird im Werkzeug selbst („Öffnen ↗“ im Block).
            </p>
            <input
              className="voll"
              placeholder="Dokument suchen …"
              value={filter}
              autoFocus
              onChange={(e) => setFilter(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (liste[0]) {
                    p.onEinfuegen(dokBlock(liste[0].id));
                    schliessen();
                  }
                }
              }}
            />
            <div className="blk-dialog-liste">
              {liste.length === 0 && (
                <p className="leise">
                  {p.dokumente.length ? 'Nichts gefunden.' : 'In dieser Welt gibt es noch keine Werkzeug-Dokumente. Anlegen über „Neue Karte → Werkzeuge“.'}
                </p>
              )}
              {liste.map((d) => (
                <button
                  type="button"
                  key={d.id}
                  className="dialog-eintrag"
                  onClick={() => {
                    p.onEinfuegen(dokBlock(d.id));
                    schliessen();
                  }}
                >
                  <span className="icon">{DOK_ARTEN[d.art]?.icon ?? '📄'}</span>
                  {d.titel}
                  <small>
                    {schon.has(d.id) ? 'schon eingebettet · ' : ''}
                    {DOK_ARTEN[d.art]?.label}
                    {d.ordner ? ` · ${d.ordner}` : ''}
                  </small>
                </button>
              ))}
            </div>
          </>,
        )}

      {dialog === 'medien' &&
        hintergrund(
          <>
            <div className="dialog-kopf">
              <h2>Medien einfügen</h2>
              <button type="button" onClick={schliessen}>
                ✕
              </button>
            </div>
            <div className="blk-dialog-reihe">
              <button type="button" onClick={() => dateiRef.current?.click()} disabled={laedt}>
                {laedt ? 'Lädt hoch …' : '📁 Bild hochladen'}
              </button>
              <span className="leise">oder Adresse:</span>
              <input
                placeholder="https://… (Bild, Video, Ton oder YouTube)"
                value={quelle}
                autoFocus
                onChange={(e) => setQuelle(e.target.value)}
              />
              <input
                ref={dateiRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                hidden
                onChange={(e) => hochladen(e.target.files?.[0])}
              />
            </div>
            <div className="blk-dialog-reihe">
              <input placeholder="Bildunterschrift (optional)" value={unterschrift} onChange={(e) => setUnterschrift(e.target.value)} />
            </div>
            <p className="leise">Hochladen geht für PNG, JPG, WEBP und GIF. Videos und Ton werden über eine Adresse eingebunden.</p>
            <div className="knoepfe">
              <button
                type="button"
                className="primaer"
                disabled={!quelle.trim() || laedt}
                onClick={() => {
                  p.onEinfuegen(medienBlock(quelle.trim(), unterschrift));
                  schliessen();
                }}
              >
                Einfügen
              </button>
              <button type="button" onClick={schliessen}>
                Abbrechen
              </button>
            </div>
          </>,
        )}
    </div>
  );
}
