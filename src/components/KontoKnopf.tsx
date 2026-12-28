// Knöpfe der Kopfzeile rund um die Anmeldung (P23): Konto (Dialog), Welt verwalten; ohne Benutzerkonten nur „Abmelden“.
import { Suspense, lazy, useState } from 'react';
import { api } from '../api';
import { meinKonto, zugang } from '../ich';
import type { MeldeZiel } from '../recht';

const KontoDialog = lazy(() => import('./KontoDialog'));
const WeltDialog = lazy(() => import('./WeltDialog'));

export default function KontoKnopf({ onFehler }: { onFehler: (e: unknown) => void }) {
  const [offen, setOffen] = useState(false);
  const konto = meinKonto();
  if (!zugang()?.schutz) return null;

  async function abmelden() {
    try {
      await api.abmelden();
      // Neu laden, damit nichts aus der Sitzung im Browser stehen bleibt; main.tsx zeigt dann die Anmeldung.
      location.reload();
    } catch (err) {
      onFehler(err);
    }
  }

  if (!konto)
    return (
      <button onClick={abmelden} title="Abmelden (Cookie löschen)">
        🔒 Abmelden
      </button>
    );
  return (
    <>
      <button onClick={() => setOffen(true)} title={`Konto von ${konto.anzeige}: Passwort, Daten, Abmelden${konto.admin ? ', Verwaltung' : ''}`}>
        👤<span className="kopf-text ko-name"> {konto.anzeige}</span>
      </button>
      {offen && (
        <Suspense fallback={null}>
          <KontoDialog onSchliessen={() => setOffen(false)} />
        </Suspense>
      )}
    </>
  );
}

/** Welt umbenennen und Mitspielleitungen verwalten; nur mit Benutzerkonten */
export function WeltKnopf({ welt, eintrag, onGeaendert, onAustausch }: { welt: string; eintrag?: MeldeZiel; onGeaendert: () => Promise<void>; onAustausch: () => void }) {
  const [offen, setOffen] = useState(false);
  if (!welt || !meinKonto()) return null;
  return (
    <>
      <button onClick={() => setOffen(true)} title="Welt umbenennen, Mitspielleitung einladen" aria-label="Welt verwalten">
        ⚙️
      </button>
      {offen && (
        <Suspense fallback={null}>
          <WeltDialog key={welt} welt={welt} eintrag={eintrag} onSchliessen={() => setOffen(false)} onGeaendert={onGeaendert} onAustausch={() => (setOffen(false), onAustausch())} />
        </Suspense>
      )}
    </>
  );
}
