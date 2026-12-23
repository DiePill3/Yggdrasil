// Verweise auf Impressum, Datenschutz und Nutzungsregeln samt „Inhalt melden“ (P29). Ohne Benutzerkonten erscheint nichts davon.
// Sie öffnen in einem neuen Tab, damit weder ein Spielabend noch ein halb ausgefülltes Formular verloren geht.
import { Suspense, lazy, useState } from 'react';
import { zugang } from '../ich';
import { seiteHref } from '../recht';
import type { MeldeZiel } from '../recht';
import { SEITEN, SEITEN_NAMEN } from '../rechtliches.mjs';
import '../styles/recht.css';

const MeldeDialog = lazy(() => import('./Melden').then((m) => ({ default: m.MeldeDialog })));

export default function RechtLinks({ konten = !!zugang()?.konten, ziel, className = '' }: { konten?: boolean; ziel?: MeldeZiel; className?: string }) {
  if (!konten) return null;
  return (
    <nav className={`re-links ${className}`} aria-label="Rechtliches">
      {SEITEN.map((s) => (
        <a key={s} href={seiteHref(s)} target="_blank" rel="noopener">
          {SEITEN_NAMEN[s]}
        </a>
      ))}
      {ziel ? (
        <MeldeKnopf ziel={ziel} className="re-link" />
      ) : (
        <a href={seiteHref('melden')} target="_blank" rel="noopener">
          Inhalt melden
        </a>
      )}
    </nav>
  );
}

/** Meldet den genannten Eintrag bzw. die Welt; öffnet einen Dialog */
export function MeldeKnopf({ ziel, className }: { ziel: MeldeZiel; className?: string }) {
  const [offen, setOffen] = useState(false);
  if (!zugang()?.konten) return null;
  return (
    <>
      <button type="button" className={className} title={`„${ziel.titel}“ dem Betreiber melden`} onClick={() => setOffen(true)}>
        ⚑ Inhalt melden
      </button>
      {offen && (
        <Suspense fallback={null}>
          <MeldeDialog ziel={ziel} onSchliessen={() => setOffen(false)} />
        </Suspense>
      )}
    </>
  );
}
