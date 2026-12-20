// Knopf „📚 Bibliothek“ für die Kopfzeile der Arbeitsfläche (P13). Der Dialog und die Daten werden erst beim Öffnen geladen.
import { Suspense, lazy, useEffect, useState } from 'react';
import { api } from '../api';
import type { Dokument, Spieler } from '../types';

const BibliothekDialog = lazy(() => import('./BibliothekDialog'));

/** Knopf „Bibliothek“ für die Kopfzeile der Arbeitsfläche (Spielleitung). */
export function BibliothekKnopf({ welt, boegen, onAngelegt }: { welt: string; boegen: Dokument[]; onAngelegt: () => void }) {
  const [offen, setOffen] = useState(false);
  const [spieler, setSpieler] = useState<Spieler[]>([]);
  useEffect(() => {
    if (offen) api.spieler(welt).then(setSpieler, () => setSpieler([]));
  }, [offen, welt]);
  if (!welt) return null;
  return (
    <>
      <button onClick={() => setOffen(true)} title="Standard-Gegenstände aus den 5e-Grundregeln (SRD 5.2.1) als Karte anlegen">
        📚<span className="wiki-knopf-text"> Bibliothek</span>
      </button>
      {offen && (
        <Suspense fallback={null}>
          <BibliothekDialog
            welt={welt}
            rolle="dm"
            spieler={spieler}
            boegen={boegen.filter((d) => d.art === 'charakterbogen5e')}
            onAngelegt={onAngelegt}
            onSchliessen={() => setOffen(false)}
          />
        </Suspense>
      )}
    </>
  );
}
