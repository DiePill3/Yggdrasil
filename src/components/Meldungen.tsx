import { useEffect, useState } from 'react';
import { MELDUNG, type Meldung } from '../meldungen';

interface Eintrag extends Meldung {
  id: number;
}

let zaehler = 0;

/** Zeigt Meldungen aus `melden()` unten in der Mitte; Fehler bleiben 8 s, Hinweise 4 s, Klick schließt. */
export default function Meldungen() {
  const [liste, setListe] = useState<Eintrag[]>([]);
  useEffect(() => {
    const neu = (e: Event) => {
      const m = (e as CustomEvent<Meldung>).detail;
      const id = ++zaehler;
      // gleiche Meldung nicht stapeln
      setListe((l) => [...l.filter((x) => x.text !== m.text), { ...m, id }].slice(-4));
      window.setTimeout(() => setListe((l) => l.filter((x) => x.id !== id)), m.art === 'fehler' ? 8000 : 4000);
    };
    window.addEventListener(MELDUNG, neu);
    return () => window.removeEventListener(MELDUNG, neu);
  }, []);
  if (!liste.length) return null;
  return (
    <div className="meldungen">
      {liste.map((m) => (
        <button
          key={m.id}
          className={'meldung ' + m.art}
          role={m.art === 'fehler' ? 'alert' : 'status'}
          title="Schließen"
          onClick={() => setListe((l) => l.filter((x) => x.id !== m.id))}
        >
          {m.art === 'fehler' ? '⚠️ ' : 'ℹ️ '}
          {m.text}
        </button>
      ))}
    </div>
  );
}
