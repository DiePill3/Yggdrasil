import { useEffect, useRef, useState } from 'react';
import type { Dokument } from '../types';

export type SpeicherStatus = 'gespeichert' | 'ungespeichert' | 'speichert';

/** Speichert Titel und Daten eines Werkzeug-Dokuments kurz nach der letzten Änderung. */
export function useAutoSpeichern(
  dokument: Dokument,
  titel: string,
  daten: unknown,
  onSpeichern: (d: Dokument) => Promise<void>,
): SpeicherStatus {
  const [status, setStatus] = useState<SpeicherStatus>('gespeichert');
  const zuletzt = useRef(JSON.stringify([dokument.titel, dokument.daten]));
  const speichernRef = useRef(onSpeichern);
  speichernRef.current = onSpeichern;
  const dokRef = useRef(dokument);
  dokRef.current = dokument;

  useEffect(() => {
    const stand = JSON.stringify([titel.trim(), daten]);
    if (stand === zuletzt.current) return;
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
