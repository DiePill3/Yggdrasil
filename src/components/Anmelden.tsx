import { useEffect, useState } from 'react';
import { api } from '../api';
import type { Zugang } from '../api';
import { PasswortLink } from './KontoLinks';
import RechtLinks from './RechtLinks';
import '../styles/anmelden.css';

const OHNE_EINLADUNG = { art: 'registrieren', schluessel: '' } as const;

/** Anmeldeseite für den Betrieb im Netz. Als Überlagerung, damit eine offene Arbeitsfläche erhalten bleibt. */
export default function Anmelden({
  onAngemeldet,
  abgelaufen,
  spieler,
  hinweis,
}: {
  onAngemeldet: (z: Zugang) => void;
  abgelaufen?: boolean;
  /** Spieltisch-Adresse: Spieler melden sich nicht mit Passwort an, sondern über ihren Einladungslink */
  spieler?: boolean;
  hinweis?: string;
}) {
  // Frisch fragen: Benutzerkonten (P23) können inzwischen eingeschaltet sein
  const [stand, setStand] = useState<Zugang | null>(null);
  const [name, setName] = useState('');
  const [passwort, setPasswort] = useState('');
  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  const [neu, setNeu] = useState(false);
  useEffect(() => {
    api.zugang().then(setStand, (e) => setFehler((e as Error).message));
  }, []);

  const mitKonten = !!stand?.konten;
  const bereit = !!passwort && (!mitKonten || !!name.trim());

  async function absenden(e: React.FormEvent) {
    e.preventDefault();
    if (!bereit || laeuft) return;
    setLaeuft(true);
    setFehler('');
    try {
      onAngemeldet(await api.anmelden(passwort, mitKonten ? name : undefined));
    } catch (err) {
      setFehler((err as Error).message);
      setPasswort('');
    } finally {
      setLaeuft(false);
    }
  }

  if (!stand && !fehler) return <div className="anmelden-hintergrund" />;
  if (neu) return <PasswortLink link={OHNE_EINLADUNG} onZurueck={() => setNeu(false)} />;
  return (
    <div className="anmelden-hintergrund">
      <form className="anmelden" onSubmit={absenden}>
        <h1>📖 Yggdrasil</h1>
        <p className="anmelden-hinweis">
          {hinweis ??
            (abgelaufen
              ? 'Die Anmeldung ist abgelaufen. Bitte erneut anmelden.'
              : mitKonten
                ? 'Bitte mit deinem Konto anmelden.'
                : 'Bitte mit dem Passwort der Spielleitung anmelden.')}
        </p>
        {spieler && (
          <p className="anmelden-hinweis">
            Mitspieler: Bitte den Einladungslink der Spielleitung erneut öffnen – ein Passwort brauchst du nicht.
          </p>
        )}
        {mitKonten && (
          <label>
            Anmeldename
            <input autoFocus autoComplete="username" autoCapitalize="none" spellCheck={false} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        )}
        <label>
          Passwort
          <input
            type="password"
            autoFocus={!mitKonten}
            autoComplete="current-password"
            value={passwort}
            onChange={(e) => setPasswort(e.target.value)}
          />
        </label>
        {fehler && (
          <p className="anmelden-fehler" role="alert">
            {fehler}
          </p>
        )}
        <button type="submit" className="primaer" disabled={!bereit || laeuft}>
          {laeuft ? 'Wird geprüft …' : 'Anmelden'}
        </button>
        {mitKonten && <p className="anmelden-hinweis klein">Passwort vergessen? Ein Admin gibt dir einen Link zum Zurücksetzen.</p>}
        {mitKonten && stand?.registrierung === 'offen' && (
          <button type="button" onClick={() => setNeu(true)}>
            Neues Konto anlegen
          </button>
        )}
        <RechtLinks konten={mitKonten} />
      </form>
    </div>
  );
}
