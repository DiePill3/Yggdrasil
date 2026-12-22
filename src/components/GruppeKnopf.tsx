// 💰-Knopf unten rechts neben 🎵 und 🎲 (P16): öffnet die Gruppenkasse als Feld darüber – am Spieltisch und bei der
// Spielleitung. Die Komponente selbst wird erst beim Öffnen geladen.
import { Suspense, lazy, useState } from 'react';
import '../styles/gruppe.css';

const Gruppenkasse = lazy(() => import('./Gruppenkasse'));

export default function GruppeKnopf(p: { welt: string; onKarteOeffnen?: (name: string) => void }) {
  const [offen, setOffen] = useState(false);
  return (
    <div className="gk-schwebe">
      {offen && (
        <section className="gk-feld-schwebe" aria-label="Gruppenkasse">
          <button className="gk-zu" onClick={() => setOffen(false)} title="Schließen">
            ✕
          </button>
          <Suspense fallback={<p className="gk-leise">Lade …</p>}>
            <Gruppenkasse welt={p.welt} kompakt onKarteOeffnen={p.onKarteOeffnen} />
          </Suspense>
        </section>
      )}
      <button className={`gk-knopf${offen ? ' aktiv' : ''}`} onClick={() => setOffen((o) => !o)} title="Gruppenkasse und Gruppeninventar" aria-expanded={offen}>
        💰
      </button>
    </div>
  );
}
