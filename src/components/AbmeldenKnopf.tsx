import { useEffect, useState } from 'react';
import { api } from '../api';

/** Abmelden in der Kopfzeile – nur sichtbar, wenn der Server ein Passwort verlangt. */
export default function AbmeldenKnopf({ onFehler }: { onFehler: (text: string) => void }) {
  const [schutz, setSchutz] = useState(false);
  useEffect(() => {
    api
      .zugang()
      .then((z) => setSchutz(z.schutz))
      .catch(() => {});
  }, []);
  if (!schutz) return null;

  async function abmelden() {
    try {
      await api.abmelden();
      // Neu laden, damit nichts aus der Sitzung im Browser stehen bleibt; main.tsx zeigt dann die Anmeldung.
      location.reload();
    } catch (err) {
      onFehler((err as Error).message);
    }
  }

  return (
    <button onClick={abmelden} title="Abmelden (Cookie löschen)">
      🔒 Abmelden
    </button>
  );
}
