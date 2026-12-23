// Knöpfe in der Kopfzeile: Wiki öffnen, Wiki exportieren, eigene Typen verwalten.
import { Suspense, lazy, useState } from 'react';
import type { Card } from '../types';
import type { EigenerTyp } from '../eigeneTypen';
import { api } from '../api';
const TypenDialog = lazy(() => import('./TypenDialog'));
import '../styles/wiki-extras.css';

interface Props {
  welt: string;
  cards: Card[];
  typen: EigenerTyp[];
  onTypenGeaendert: () => void;
  onFehler: (e: unknown) => void;
}

export default function WikiKnoepfe({ welt, cards, typen, onTypenGeaendert, onFehler }: Props) {
  const [dialog, setDialog] = useState(false);
  const [laeuft, setLaeuft] = useState(false);
  if (!welt) return null;

  const exportieren = async () => {
    setLaeuft(true);
    try {
      const { wikiExportieren } = await import('../wikiExport');
      const r = await wikiExportieren(welt, cards);
      if (!r.ordner) {
        // Mit Benutzerkonten: Der Ordner liegt auf dem Server, also als ZIP herunterladen
        const a = document.createElement('a');
        a.href = api.wikiZipUrl(welt);
        a.download = '';
        a.click();
        return;
      }
      alert(`Wiki exportiert: ${r.anzahl} Einträge.\n\nOrdner:\n${r.ordner}\n\nDarin index.html öffnen oder den Ordner weitergeben.`);
    } catch (e) {
      onFehler(e);
    } finally {
      setLaeuft(false);
    }
  };

  return (
    <>
      <a className="knopf-link" href={`#/wiki/${encodeURIComponent(welt)}`} target="_blank" rel="noopener" title="Wiki (Lesemodus für Mitspieler) in neuem Tab öffnen">
        📖<span className="wiki-knopf-text"> Wiki</span>
      </a>
      <button onClick={exportieren} disabled={laeuft} title="Wiki als statische HTML-Seiten exportieren">
        {laeuft ? '…' : '⇩'}
        <span className="wiki-knopf-text"> Export</span>
      </button>
      <button onClick={() => setDialog(true)} title="Eigene Kartentypen dieser Welt">
        🏷️<span className="wiki-knopf-text"> Typen</span>
      </button>
      {dialog && (
        <Suspense fallback={null}>
        <TypenDialog
          typen={typen}
          cards={cards}
          onSchliessen={() => setDialog(false)}
          onSpeichern={async (neu) => {
            try {
              await api.typenSpeichern(welt, neu);
              onTypenGeaendert();
            } catch (e) {
              onFehler(e);
              throw e;
            }
          }}
        />
        </Suspense>
      )}
    </>
  );
}
