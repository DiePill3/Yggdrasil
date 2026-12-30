// Knöpfe in der Kopfzeile: Wiki öffnen, Import und Export, eigene Typen verwalten.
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
  onAustausch: () => void;
  onFehler: (e: unknown) => void;
}

export default function WikiKnoepfe({ welt, cards, typen, onTypenGeaendert, onAustausch, onFehler }: Props) {
  const [dialog, setDialog] = useState(false);
  if (!welt) return null;

  return (
    <>
      <a className="knopf-link" data-hilfe="wiki" href={`#/wiki/${encodeURIComponent(welt)}`} target="_blank" rel="noopener" title="Wiki (Lesemodus für Mitspieler) in neuem Tab öffnen">
        📖<span className="wiki-knopf-text"> Wiki</span>
      </a>
      <button data-hilfe="austausch" onClick={onAustausch} title="Import und Export: Obsidian, Wiki-Seiten, ganze Welt" aria-haspopup="dialog">
        ⇄<span className="wiki-knopf-text"> Import/Export</span>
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
