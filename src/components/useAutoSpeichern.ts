import { useEffect, useRef, useState } from 'react';
import type { Dokument } from '../types';
import { fehlerMelden } from '../meldungen';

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
  /** Lesemodus am Spieltisch (N11): nie speichern */
  aus = false,
): SpeicherStatus {
  const [status, setStatus] = useState<SpeicherStatus>('gespeichert');
  const zuletzt = useRef<string | null>(null);
  const speichernRef = useRef(onSpeichern);
  speichernRef.current = onSpeichern;
  const dokRef = useRef(dokument);
  dokRef.current = dokument;
  /** noch nicht gespeicherter Stand – wird beim Schließen sofort gesichert */
  const offen = useRef<Dokument | null>(null);

  useEffect(
    () => () => {
      if (offen.current) speichernRef.current(offen.current).catch(fehlerMelden('Letzte Änderung nicht gespeichert'));
    },
    [],
  );

  useEffect(() => {
    if (aus) return;
    const stand = JSON.stringify([titel.trim(), daten]);
    if (zuletzt.current === null) zuletzt.current = stand;
    if (stand === zuletzt.current) {
      offen.current = null;
      setStatus('gespeichert');
      return;
    }
    setStatus('ungespeichert');
    offen.current = titel.trim() ? { ...dokRef.current, titel: titel.trim(), daten } : null;
    const t = setTimeout(async () => {
      if (!titel.trim()) return;
      setStatus('speichert');
      offen.current = null;
      try {
        await speichernRef.current({ ...dokRef.current, titel: titel.trim(), daten });
        zuletzt.current = stand;
        setStatus('gespeichert');
      } catch {
        setStatus('ungespeichert');
      }
    }, 700);
    return () => clearTimeout(t);
  }, [daten, titel, aus]);

  return status;
}

export const statusText = (s: SpeicherStatus) =>
  s === 'gespeichert' ? '✓ gespeichert' : s === 'speichert' ? 'speichert …' : '● ungespeichert';
