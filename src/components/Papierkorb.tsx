import { useCallback, useEffect, useState } from 'react';
import type { PapierkorbEintrag } from '../api';
import { api } from '../api';
import type { Ziel } from '../arbeitsflaeche';
import { DOK_ARTEN, type DokArt } from '../types';
import '../styles/arbeitsflaeche.css';

interface Props {
  welt: string;
  /** ändert sich, wenn woanders gelöscht oder wiederhergestellt wurde */
  stand: number;
  /** `name` ist der Papierkorb-Eintrag, damit die Rückgängig-Leiste ihn vergessen kann */
  onWiederhergestellt: (z: Ziel, name: string) => void;
  /** Eintrag endgültig gelöscht; ohne Namen der ganze Papierkorb */
  onEndgueltig?: (name?: string) => void;
  onFehler: (e: unknown) => void;
}

const ICON = { karte: '📝', dokument: '🧰', ordner: '📁' } as const;
const ART = { karte: 'Karte', dokument: 'Werkzeug-Dokument', ordner: 'Ordner' } as const;

function datum(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  return isNaN(+d) ? '' : d.toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
}

/** Papierkorb der Welt: wiederherstellen oder endgültig löschen. */
export default function Papierkorb({ welt, stand, onWiederhergestellt, onEndgueltig, onFehler }: Props) {
  const [liste, setListe] = useState<PapierkorbEintrag[] | null>(null);

  const laden = useCallback(() => {
    api.papierkorb(welt).then(setListe).catch(onFehler);
  }, [welt, onFehler]);

  useEffect(laden, [laden, stand]);

  const zurueck = async (e: PapierkorbEintrag) => {
    try {
      const r = await api.wiederherstellen(welt, e.name);
      laden();
      onWiederhergestellt(r.art === 'karte' ? { art: 'karte', id: r.id } : r.art === 'dokument' ? { art: 'dok', id: r.id } : { art: 'ordner', pfad: r.id }, e.name);
    } catch (err) {
      onFehler(err);
    }
  };

  const weg = async (e?: PapierkorbEintrag) => {
    const frage = e
      ? `„${e.titel}“ endgültig löschen? Das lässt sich nicht rückgängig machen.`
      : `Alle ${liste?.length ?? 0} Einträge im Papierkorb endgültig löschen? Das lässt sich nicht rückgängig machen.`;
    if (!confirm(frage)) return;
    try {
      await api.endgueltigLoeschen(welt, e?.name);
      onEndgueltig?.(e?.name);
      laden();
    } catch (err) {
      onFehler(err);
    }
  };

  return (
    <div className="papierkorb">
      <div className="papierkorb-kopf">
        <h1>🗑️ Papierkorb</h1>
        {liste && liste.length > 0 && (
          <button className="gefahr" onClick={() => weg()}>
            Papierkorb leeren
          </button>
        )}
      </div>
      <p className="leise">
        Gelöschte Karten, Dokumente und Ordner landen hier im versteckten Ordner <code>.papierkorb</code> der Welt und lassen sich
        an ihren alten Ort zurückholen.
      </p>
      {liste === null && <p className="leise">Lade …</p>}
      {liste?.length === 0 && <p className="leer">Der Papierkorb ist leer.</p>}
      {liste && liste.length > 0 && (
        <ul className="papierkorb-liste">
          {liste.map((e) => (
            <li key={e.name}>
              <span className="papierkorb-icon" title={ART[e.art]}>
                {(e.dokArt && DOK_ARTEN[e.dokArt as DokArt]?.icon) || ICON[e.art]}
              </span>
              <span className="papierkorb-text">
                <b>{e.titel}</b>
                <small className="leise">
                  {(e.dokArt && DOK_ARTEN[e.dokArt as DokArt]?.label) || ART[e.art]}
                  {e.anzahl !== undefined && ` mit ${e.anzahl} Dateien`} · {e.pfad.includes('/') ? e.pfad.split('/').slice(0, -1).join('/') : 'oberste Ebene'}
                  {e.geloescht && ` · gelöscht ${datum(e.geloescht)}`}
                </small>
              </span>
              <button onClick={() => zurueck(e)}>↩ Wiederherstellen</button>
              <button className="gefahr" onClick={() => weg(e)} title="Endgültig löschen">
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
