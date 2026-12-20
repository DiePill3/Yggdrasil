// „Den Spielern zeigen“ in der Kopfzeile von Bildkarte und Kartenmaler (N3.a).
// Schreibt die Dok-ID in <Welt>/.tisch.json; der Spieltisch erfährt es über den Live-Abgleich (P1).
import { useEffect, useState } from 'react';
import type { Dokument } from '../types';
import { api } from '../api';
import { useLive } from '../live';
import { spielHref } from '../spiel';
import '../styles/zeigen.css';

export default function ZeigenKnopf({ welt, dokument, onFehler }: { welt: string; dokument: Dokument; onFehler?: (e: unknown) => void }) {
  /** undefined = wird noch geladen */
  const [gezeigt, setGezeigt] = useState<string | null | undefined>(undefined);
  const [laeuft, setLaeuft] = useState(false);

  // Neu laden, wenn sich die ID ändert (Umbenennen zieht die gezeigte ID auf dem Server mit)
  useEffect(() => {
    let aus = false;
    api
      .tisch(welt)
      .then((t) => !aus && setGezeigt(t.gezeigt))
      .catch(() => !aus && setGezeigt(null));
    return () => {
      aus = true;
    };
  }, [welt, dokument.id]);

  // Live-Abgleich (P1): zeigt ein anderer Tab der Spielleitung etwas anderes, springt der Knopf mit
  useLive(welt, (e) => e.art === 'tisch' && e.gezeigt !== undefined && setGezeigt(e.gezeigt));

  const aktiv = gezeigt === dokument.id;

  async function umschalten() {
    setLaeuft(true);
    try {
      const t = await api.tischZeigen(welt, aktiv ? null : dokument.id);
      setGezeigt(t.gezeigt);
    } catch (e) {
      onFehler?.(e);
    } finally {
      setLaeuft(false);
    }
  }

  const titel = dokument.verborgen
    ? 'Diese Karte ist vor dem Wiki verborgen – Spieler sehen sie erst, wenn sie nicht mehr verborgen ist.'
    : aktiv
      ? 'Die Spieler sehen gerade diese Karte. Klicken, um sie wieder auszublenden.'
      : 'Diese Karte am Spieltisch zeigen (ersetzt eine andere gezeigte Karte)';

  return (
    <>
      <button className={'zeigen-knopf' + (aktiv ? ' aktiv' : '')} onClick={() => void umschalten()} disabled={laeuft || gezeigt === undefined} title={titel}>
        {aktiv ? '📣 Wird gezeigt' : '📣 Den Spielern zeigen'}
        {dokument.verborgen && ' ⚠️'}
      </button>
      {aktiv && (
        <a className="zeigen-vorschau" href={spielHref(welt, '~karte')} target="_blank" rel="noreferrer" title="Spieltisch-Vorschau in neuem Tab">
          ↗
        </a>
      )}
    </>
  );
}
