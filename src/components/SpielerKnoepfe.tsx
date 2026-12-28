// Knöpfe „Spieler“ und „Internet“ der Kopfzeile (P20: aus SpielerDialog.tsx gelöst – die Dialoge laden erst beim Öffnen nach)
import { Suspense, lazy, useState } from 'react';
import type { Welt } from '../types';

const SpielerDialog = lazy(() => import('./SpielerDialog'));
const InternetAssistent = lazy(() => import('./InternetAssistent'));

/** Knopf „Internet“ für die Kopfzeile der Arbeitsfläche (P18). */
export function InternetKnopf({ welt }: { welt: string }) {
  const [offen, setOffen] = useState(false);
  return (
    <>
      <button onClick={() => setOffen(true)} title="Übers Internet spielen: Cloudflare-Tunnel oder Tailscale einrichten">
        🌐<span className="wiki-knopf-text"> Internet</span>
      </button>
      {offen && (
        <Suspense fallback={null}>
          <InternetAssistent welt={welt || undefined} onSchliessen={() => setOffen(false)} />
        </Suspense>
      )}
    </>
  );
}

/** Knopf „Spieler“ für die Kopfzeile der Arbeitsfläche. */
export function SpielerKnopf({ welt, daten, offen, onOffen: setOffen, onFehler }: { welt: string; daten: Welt; offen: boolean; onOffen: (o: boolean) => void; onFehler: (e: unknown) => void }) {
  if (!welt) return null;
  return (
    <>
      <button data-hilfe="spieler" onClick={() => setOffen(true)} title="Spieler einladen und verwalten">
        👥<span className="wiki-knopf-text"> Spieler</span>
      </button>
      {offen && (
        <Suspense fallback={null}>
          <SpielerDialog welt={welt} daten={daten} onSchliessen={() => setOffen(false)} onFehler={onFehler} />
        </Suspense>
      )}
    </>
  );
}
