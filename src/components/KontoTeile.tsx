// Gemeinsame Teile der Kontenseiten (P23): Passwortfelder mit Wiederholung, Link zum Kopieren.
import { useState } from 'react';

/** Neues Passwort mit Wiederholung; `wert.ok` sagt, ob beide zusammenpassen und lang genug sind. */
export type NeuesPasswort = { neu: string; wdh: string };
export const LEER: NeuesPasswort = { neu: '', wdh: '' };
export const passwortOk = (p: NeuesPasswort, min: number) => p.neu.length >= min && p.neu === p.wdh;

export function PasswortFelder({ wert, onAendern, min }: { wert: NeuesPasswort; onAendern: (p: NeuesPasswort) => void; min: number }) {
  const anders = !!wert.wdh && !wert.neu.startsWith(wert.wdh);
  return (
    <>
      <label>
        Neues Passwort
        <input type="password" autoComplete="new-password" value={wert.neu} onChange={(e) => onAendern({ ...wert, neu: e.target.value })} />
        <small className="leise">Mindestens {min} Zeichen</small>
      </label>
      <label>
        Passwort wiederholen
        <input type="password" autoComplete="new-password" value={wert.wdh} aria-invalid={anders} onChange={(e) => onAendern({ ...wert, wdh: e.target.value })} />
        {anders && <small className="anmelden-fehler">Die beiden Passwörter stimmen nicht überein.</small>}
      </label>
    </>
  );
}

/** Einmaliger Link: Der Server zeigt ihn nur jetzt, gespeichert ist nur sein Hash. */
export function LinkZeigen({ adresse, children }: { adresse: string; children: React.ReactNode }) {
  const [kopiert, setKopiert] = useState<boolean | null>(null);
  return (
    <div className="ko-link" role="status">
      <p>{children}</p>
      <div className="ko-zeile">
        <input readOnly value={adresse} onFocus={(e) => e.target.select()} aria-label="Link" />
        <button
          onClick={() =>
            navigator.clipboard.writeText(adresse).then(
              () => setKopiert(true),
              () => setKopiert(false),
            )
          }
        >
          {kopiert ? 'Kopiert ✓' : 'Kopieren'}
        </button>
      </div>
      <p className="leise">{kopiert === false ? 'Kopieren ging nicht. Bitte markieren und selbst kopieren.' : 'Der Link gilt nur einmal und wird später nicht noch einmal angezeigt.'}</p>
    </div>
  );
}
