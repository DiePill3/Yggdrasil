import { useState } from 'react';
import { api } from '../api';
import '../styles/anmelden.css';

/** Anmeldeseite für den Betrieb im Netz. Als Überlagerung, damit eine offene Arbeitsfläche erhalten bleibt. */
export default function Anmelden({
  onAngemeldet,
  abgelaufen,
  spieler,
}: {
  onAngemeldet: () => void;
  abgelaufen?: boolean;
  /** Spieltisch-Adresse: Spieler melden sich nicht mit Passwort an, sondern über ihren Einladungslink */
  spieler?: boolean;
}) {
  const [passwort, setPasswort] = useState('');
  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState(false);

  async function absenden(e: React.FormEvent) {
    e.preventDefault();
    if (!passwort || laeuft) return;
    setLaeuft(true);
    setFehler('');
    try {
      await api.anmelden(passwort);
      onAngemeldet();
    } catch (err) {
      setFehler((err as Error).message);
      setPasswort('');
    } finally {
      setLaeuft(false);
    }
  }

  return (
    <div className="anmelden-hintergrund">
      <form className="anmelden" onSubmit={absenden}>
        <h1>📖 Weltenbuch</h1>
        <p className="anmelden-hinweis">
          {abgelaufen ? 'Die Anmeldung ist abgelaufen. Bitte erneut anmelden.' : 'Bitte mit dem Passwort der Spielleitung anmelden.'}
        </p>
        {spieler && (
          <p className="anmelden-hinweis">
            Mitspieler: Bitte den Einladungslink der Spielleitung erneut öffnen – ein Passwort brauchst du nicht.
          </p>
        )}
        <label>
          Passwort
          <input
            type="password"
            autoFocus
            autoComplete="current-password"
            value={passwort}
            onChange={(e) => setPasswort(e.target.value)}
          />
        </label>
        {fehler && <p className="anmelden-fehler">{fehler}</p>}
        <button type="submit" className="primaer" disabled={!passwort || laeuft}>
          {laeuft ? 'Wird geprüft …' : 'Anmelden'}
        </button>
      </form>
    </div>
  );
}
