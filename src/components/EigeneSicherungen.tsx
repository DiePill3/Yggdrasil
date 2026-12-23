// Eigene Welten aus einer Sicherung zurückholen (P26, mit Benutzerkonten): auf der Kontoseite und im Dialog einer Welt (`nur`).
import { useCallback, useEffect, useState } from 'react';
import { sicherungApi } from '../sicherung';
import type { WeltSicherung } from '../sicherung';
import { AuftragAnzeige, WeltZurueckholen, useAuftrag } from './SicherungTeile';

export default function EigeneSicherungen({ nur }: { nur?: string }) {
  const [welten, setWelten] = useState<WeltSicherung[] | null>(null);
  const [fehler, setFehler] = useState('');
  const laden = useCallback(() => sicherungApi.eigene().then((r) => (setWelten(r.welten), r.auftrag), (e: Error) => void setFehler(e.message)), []);
  const { auftrag, setAuftrag, laeuft } = useAuftrag('eigene', () => void laden());
  useEffect(() => void laden().then((a) => a && !a.ende && setAuftrag(a)), [laden, setAuftrag]);
  const fertig = !!auftrag?.ende && !!auftrag.ergebnis;
  if (!welten) return <p className={fehler ? 'ko-fehler' : 'leise'}>{fehler || 'Lade …'}</p>;
  return (
    <>
      <AuftragAnzeige a={auftrag} />
      {fertig ? (
        <button
          className="primaer"
          onClick={() => {
            location.hash = `#/${encodeURIComponent(auftrag.ergebnis!.id)}`;
            location.reload();
          }}
        >
          Welt öffnen
        </button>
      ) : (
        <WeltZurueckholen welten={welten} weg="eigene" nur={nur} gesperrt={laeuft} onGestartet={setAuftrag} />
      )}
    </>
  );
}
