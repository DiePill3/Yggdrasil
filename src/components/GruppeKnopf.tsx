// 💰-Knopf unten rechts neben 🎵 und 🎲 (P16): öffnet die Gruppenkasse als Feld darüber – am Spieltisch und bei der
// Spielleitung. Die Komponente selbst wird erst beim Öffnen geladen.
import { Suspense, lazy, useState } from 'react';
import '../styles/gruppe.css';

const Gruppenkasse = lazy(() => import('./Gruppenkasse'));

export default function GruppeKnopf(p: {
  welt: string;
  onKarteOeffnen?: (name: string) => void;
  /** Mobilansicht (P19): gesetzt = gesteuert vom Spieltisch (Blatt über den Reitern), ohne schwebenden 💰-Knopf */
  blatt?: boolean;
  onBlatt?: (offen: boolean) => void;
}) {
  const [offenIntern, setOffenIntern] = useState(false);
  const blattModus = p.blatt !== undefined;
  const offen = blattModus ? !!p.blatt : offenIntern;
  const setOffen = (v: boolean | ((o: boolean) => boolean)) => {
    if (!blattModus) return setOffenIntern(v);
    p.onBlatt?.(typeof v === 'function' ? v(offen) : v);
  };
  if (blattModus && !offen) return null;
  return (
    <div className={'gk-schwebe' + (blattModus ? ' gk-im-blatt' : '')}>
      {offen && (
        <section className={'gk-feld-schwebe' + (blattModus ? ' mobil-blatt' : '')} aria-label="Gruppenkasse">
          <button className="gk-zu" onClick={() => setOffen(false)} title="Schließen">
            ✕
          </button>
          <Suspense fallback={<p className="gk-leise">Lade …</p>}>
            <Gruppenkasse welt={p.welt} kompakt onKarteOeffnen={p.onKarteOeffnen} />
          </Suspense>
        </section>
      )}
      {!blattModus && <button className={`gk-knopf${offen ? ' aktiv' : ''}`} onClick={() => setOffen((o) => !o)} title="Gruppenkasse und Gruppeninventar" aria-expanded={offen}>
        💰
      </button>}
    </div>
  );
}
