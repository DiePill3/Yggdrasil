import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Card, Dokument } from '../types';
import type { Resolve } from '../links';
import '../styles/fuenfe.css';

export type Status = 'gespeichert' | 'ungespeichert' | 'speichert';

/** Gemeinsames Autospeichern der 5e-Werkzeuge (wie im Beziehungsbaum: kurz nach der letzten Änderung). */
export function useAutoSpeichern<T>(dokument: Dokument, titel: string, daten: T, onSpeichern: (d: Dokument) => Promise<void>) {
  const [status, setStatus] = useState<Status>('gespeichert');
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

export function WerkzeugKopf(p: {
  badge: string;
  titel: string;
  setTitel: (t: string) => void;
  status: Status;
  onLoeschen: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="werkzeug-kopf">
      <span className="typ-badge">{p.badge}</span>
      <input className="werkzeug-titel" value={p.titel} onChange={(e) => p.setTitel(e.target.value)} />
      <span className={'speicher-status ' + p.status}>
        {p.status === 'gespeichert' ? '✓ gespeichert' : p.status === 'speichert' ? 'speichert …' : '● ungespeichert'}
      </span>
      {p.children}
      <button className="gefahr" onClick={p.onLoeschen} title="In den Papierkorb">
        🗑️
      </button>
    </div>
  );
}

/** Optionale Verknüpfung mit einer Karte (bevorzugt Charakter-Karten). */
export function KarteVerknuepfung(p: {
  wert: string;
  cards: Card[];
  resolve: Resolve;
  onAendern: (name: string) => void;
  onOeffnen: (name: string) => void;
  /** wird aufgerufen, wenn eine vorhandene Karte gewählt wurde */
  onGewaehlt?: (card: Card) => void;
}) {
  const ziel = p.wert.trim() ? p.resolve(p.wert.trim()) : undefined;
  const vorschlaege = [...p.cards].sort(
    (a, b) => Number(b.meta.typ === 'charakter') - Number(a.meta.typ === 'charakter') || a.meta.titel.localeCompare(b.meta.titel),
  );
  return (
    <div className="fe-verknuepfung">
      <span className="fe-etikett">🔗 Karte</span>
      <input
        list="fe-karten"
        placeholder="Charakter-Karte verknüpfen (optional) …"
        value={p.wert}
        onChange={(e) => {
          p.onAendern(e.target.value);
          const c = p.resolve(e.target.value.trim());
          if (c && p.onGewaehlt) p.onGewaehlt(c);
        }}
      />
      <datalist id="fe-karten">
        {vorschlaege.map((c) => (
          <option key={c.id} value={c.meta.titel} />
        ))}
      </datalist>
      {p.wert.trim() &&
        (ziel ? (
          <button className="mini" onClick={() => p.onOeffnen(ziel.meta.titel)} title="Karte öffnen">
            ↗ öffnen
          </button>
        ) : (
          <span className="fe-fehlt" title="Keine Karte mit diesem Namen">
            nicht gefunden
          </span>
        ))}
      {p.wert && (
        <button className="mini" onClick={() => p.onAendern('')} title="Verknüpfung lösen">
          ✕
        </button>
      )}
    </div>
  );
}

/** Zahlenfeld, das leere Eingaben zulässt, ohne den Wert sofort zu überschreiben. */
export function Zahl(p: {
  wert: number | null;
  onAendern: (n: number | null) => void;
  leerErlaubt?: boolean;
  platzhalter?: string;
  className?: string;
  min?: number;
  max?: number;
  titel?: string;
}) {
  const [roh, setRoh] = useState(p.wert === null ? '' : String(p.wert));
  useEffect(() => {
    const n = roh.trim() === '' ? null : Number(roh);
    if (n !== p.wert) setRoh(p.wert === null ? '' : String(p.wert));
    // nur äußere Änderungen übernehmen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.wert]);
  return (
    <input
      className={'fe-zahl ' + (p.className ?? '')}
      type="number"
      inputMode="numeric"
      value={roh}
      min={p.min}
      max={p.max}
      title={p.titel}
      placeholder={p.platzhalter}
      onChange={(e) => {
        setRoh(e.target.value);
        if (e.target.value.trim() === '') {
          if (p.leerErlaubt) p.onAendern(null);
          return;
        }
        const n = Number(e.target.value);
        if (Number.isFinite(n)) p.onAendern(n);
      }}
      onBlur={() => {
        if (roh.trim() === '' && !p.leerErlaubt) setRoh(String(p.wert ?? 0));
      }}
    />
  );
}

/** Wechselt reihum 0 → 1 → 2 (→ 0), für Übung/Expertise */
export function UebungsKnopf(p: { stufe: 0 | 1 | 2; expertise?: boolean; onAendern: (s: 0 | 1 | 2) => void; titel?: string }) {
  const naechste = (((p.stufe + 1) % (p.expertise ? 3 : 2)) as 0 | 1 | 2);
  return (
    <button
      className={'fe-uebung s' + p.stufe}
      onClick={() => p.onAendern(naechste)}
      title={p.titel ?? (p.stufe === 2 ? 'Expertise' : p.stufe === 1 ? 'geübt' : 'nicht geübt')}
    >
      {p.stufe === 2 ? '◆' : p.stufe === 1 ? '●' : '○'}
    </button>
  );
}
