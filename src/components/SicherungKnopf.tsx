// Knopf „Sicherung“ (P26) für den Betreiber. In der Kopfzeile steht er ohne Benutzerkonten immer, mit Konten nur bei Warnungen;
// sonst öffnen Admins die Sicherung aus der Verwaltung (`immer`).
import { Suspense, lazy, useEffect, useState } from 'react';
import { meinKonto } from '../ich';
import { sicherungApi } from '../sicherung';
import '../styles/sicherung.css';

const SicherungVerwaltung = lazy(() => import('./SicherungVerwaltung'));
const ALLE_MS = 15 * 60_000;

export default function SicherungKnopf({ immer = false }: { immer?: boolean }) {
  const [offen, setOffen] = useState(false);
  const [warnungen, setWarnungen] = useState<string[]>([]);
  useEffect(() => {
    if (offen) return;
    const fragen = () => sicherungApi.warnungen().then(setWarnungen, () => {}); // der nächste Versuch kommt von selbst
    void fragen();
    const uhr = setInterval(fragen, ALLE_MS);
    return () => clearInterval(uhr);
  }, [offen]);
  const warnt = warnungen.length > 0;
  if (!immer && !warnt && !offen && meinKonto()) return null;
  return (
    <>
      <button className={warnt ? 'si-warnt' : ''} onClick={() => setOffen(true)} title={warnt ? warnungen.join('\n') : 'Sicherung: Stand, Zeitplan, Welt zurückholen'}>
        {warnt ? '⚠️' : '💾'}
        <span className={immer || warnt ? '' : 'kopf-text'}> {warnt ? 'Sicherung prüfen' : 'Sicherung'}</span>
      </button>
      {offen && (
        <Suspense fallback={null}>
          <SicherungVerwaltung onSchliessen={() => setOffen(false)} />
        </Suspense>
      )}
    </>
  );
}
