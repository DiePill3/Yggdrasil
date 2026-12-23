// Benutzerkonten einschalten (P23), im Assistenten „Übers Internet spielen“, Schritt Schutz.
import { useState } from 'react';
import { kontoApi } from '../konten';
import { LEER, PasswortFelder, passwortOk } from './KontoTeile';
import '../styles/konten.css';

const MIN = 10; // wie KONTO_PASSWORT_MIN in server/passwort.mjs

export default function KontenEinrichten({ mitPasswort }: { mitPasswort: boolean }) {
  const [offen, setOffen] = useState(false);
  const [name, setName] = useState('');
  const [anzeige, setAnzeige] = useState('');
  const [alt, setAlt] = useState('');
  const [pw, setPw] = useState(LEER);
  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState(false);

  async function absenden(e: React.FormEvent) {
    e.preventDefault();
    setLaeuft(true);
    setFehler('');
    try {
      const r = await kontoApi.einrichten({ ...(mitPasswort ? { alt } : {}), name, anzeige: anzeige || name, passwort: pw.neu });
      alert(`Benutzerkonten sind eingeschaltet. Du bist Admin und Besitzer ${r.welten === 1 ? 'der vorhandenen Welt' : `der ${r.welten} vorhandenen Welten`}.`);
      location.reload();
    } catch (err) {
      setFehler((err as Error).message);
      setLaeuft(false);
    }
  }

  return (
    <div className="ko-einrichten">
      <h3>Benutzerkonten</h3>
      <p>
        Leiten mehrere Personen auf diesem Server eigene Welten? Mit Benutzerkonten meldet sich jede mit Name und Passwort an und sieht nur eigene und
        geteilte Welten. Spieler brauchen weiter nur ihren Einladungslink.
      </p>
      {!offen ? (
        <button onClick={() => setOffen(true)}>Benutzerkonten einschalten …</button>
      ) : (
        <form className="ko-form" onSubmit={absenden}>
          <p className="ko-warnung">
            Dein Konto wird Admin und übernimmt alle vorhandenen Welten.{mitPasswort && ' Das gemeinsame Passwort gilt danach nicht mehr.'} Angemeldete Spieler und
            Einladungslinks bleiben gültig. Zurückschalten kann der Assistent nicht.
          </p>
          {mitPasswort && (
            <label>
              Bisheriges Passwort der Spielleitung
              <input type="password" autoComplete="current-password" value={alt} onChange={(e) => setAlt(e.target.value)} />
            </label>
          )}
          <label>
            Anmeldename
            <input autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={32} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Anzeigename
            <input autoComplete="nickname" maxLength={60} placeholder={name} value={anzeige} onChange={(e) => setAnzeige(e.target.value)} />
          </label>
          <PasswortFelder wert={pw} onAendern={setPw} min={MIN} />
          {fehler && (
            <p className="ko-fehler" role="alert">
              {fehler}
            </p>
          )}
          <div className="knoepfe">
            <button type="button" onClick={() => setOffen(false)}>
              Abbrechen
            </button>
            <button type="submit" className="primaer" disabled={laeuft || !name.trim() || (mitPasswort && !alt) || !passwortOk(pw, MIN)}>
              Einschalten
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
