import { useEffect, useRef, useState } from 'react';
import type { Dokument } from '../types';

export type SpeicherStatus = 'gespeichert' | 'ungespeichert' | 'speichert';

/**
 * Speichert Titel und Daten eines Werkzeug-Dokuments kurz nach der letzten Änderung.
 * Vergleichsstand ist der erste Stand nach dem Öffnen (also die bereits normalisierten Daten),
 * damit ein Dokument mit leeren oder alten `daten` nicht schon beim Öffnen als geändert gilt.
 */
export function useAutoSpeichern(
  dokument: Dokument,
  titel: string,
  daten: unknown,
  onSpeichern: (d: Dokument) => Promise<void>,
): SpeicherStatus {
  const [status, setStatus] = useState<SpeicherStatus>('gespeichert');
  const zuletzt = useRef<string | null>(null);
  const speichernRef = useRef(onSpeichern);
  speichernRef.current = onSpeichern;
  const dokRef = useRef(dokument);
  dokRef.current = dokument;

  useEffect(() => {
    const stand = JSON.stringify([titel.trim(), daten]);
    if (zuletzt.current === null) zuletzt.current = stand;
    if (stand === zuletzt.current) {
      setStatus('gespeichert');
      return;
    }
    setStatus('ungespeichert');
    const t = setTimeout(async () => {
      if (!titel.trim()) return;
      setStatus('speichert');
      try {
        await speichernRef.current({ ...dokRef.current, titel: titel.trim(), daten });
        zuletzt.current = stand;
        setStatus('gespeichert');
      } catch {
        setStatus('ungespeichert');
      }
    }, 700);
    return () => clearTimeout(t);
  }, [daten, titel]);

  return status;
}

export const statusText = (s: SpeicherStatus) =>
  s === 'gespeichert' ? '✓ gespeichert' : s === 'speichert' ? 'speichert …' : '● ungespeichert';
