// Inhalte melden (P29): Formular für die offene Seite #/melden (mit Adresse) und als Dialog am Eintrag (ohne).
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { rechtApi } from '../recht';
import type { MeldeZiel } from '../recht';
import { MELDE_GRUENDE, MELDUNG_FRISTEN, MELDUNG_MAX } from '../rechtliches.mjs';
import type { MeldeGrund } from '../rechtliches.mjs';
import { useDialog } from './Dialog';
import '../styles/recht.css';

export function MeldeFormular({ ziel, onFertig }: { ziel?: MeldeZiel; onFertig?: () => void }) {
  const [grund, setGrund] = useState<MeldeGrund | ''>('');
  const [text, setText] = useState('');
  const [adresse, setAdresse] = useState('');
  const [kontakt, setKontakt] = useState('');
  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  const [nummer, setNummer] = useState('');

  if (nummer)
    return (
      <div className="re-form" role="status">
        <p>Danke, deine Meldung ist eingegangen. Deine Eingangsnummer:</p>
        <p className="re-nummer">{nummer}</p>
        <p className="leise">Notiere sie dir. Mit ihr kannst du dich beim Betreiber auf diese Meldung beziehen. Den Kontakt findest du im Impressum.</p>
        {onFertig && (
          <button type="button" className="primaer" onClick={onFertig}>
            Fertig
          </button>
        )}
      </div>
    );

  return (
    <form
      className="re-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setLaeuft(true);
        setFehler('');
        try {
          const ort = ziel ? { welt: ziel.welt, art: ziel.art, id: ziel.id } : { adresse };
          setNummer((await rechtApi.melden({ grund, text, kontakt, ...ort })).nummer);
        } catch (err) {
          setFehler((err as Error).message);
        } finally {
          setLaeuft(false);
        }
      }}
    >
      {ziel && (
        <p>
          Du meldest <b>„{ziel.titel}“</b>. Die Meldung geht an den Betreiber dieser Seite, nicht an die Spielleitung.
        </p>
      )}
      <label>
        Worum geht es?
        <select value={grund} required onChange={(e) => setGrund(e.target.value as MeldeGrund)}>
          <option value="" disabled>
            Bitte wählen …
          </option>
          {(Object.keys(MELDE_GRUENDE) as MeldeGrund[]).map((g) => (
            <option key={g} value={g}>
              {MELDE_GRUENDE[g]}
            </option>
          ))}
        </select>
      </label>
      {!ziel && (
        <label>
          Adresse der Seite
          <input value={adresse} maxLength={MELDUNG_MAX.adresse} autoComplete="off" onChange={(e) => setAdresse(e.target.value)} />
          <small className="leise">Am besten aus der Adresszeile kopiert. Kennst du sie nicht, beschreibe unten, wo der Inhalt steht.</small>
        </label>
      )}
      <label>
        Was ist das Problem?
        <textarea rows={5} required minLength={10} maxLength={MELDUNG_MAX.text} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <label>
        Kontakt für Rückfragen (freiwillig)
        <input value={kontakt} maxLength={MELDUNG_MAX.kontakt} autoComplete="email" onChange={(e) => setKontakt(e.target.value)} />
        <small className="leise">
          Wird {MELDUNG_FRISTEN.kontaktNachAbschluss} Tage nach Abschluss gelöscht, spätestens nach {MELDUNG_FRISTEN.kontaktHoechstens} Tagen.
        </small>
      </label>
      {fehler && (
        <p className="re-fehler" role="alert">
          {fehler}
        </p>
      )}
      <button type="submit" className="primaer" disabled={laeuft || !grund || text.trim().length < 10}>
        {laeuft ? 'Wird gesendet …' : 'Meldung absenden'}
      </button>
    </form>
  );
}

export function MeldeDialog({ ziel, onSchliessen }: { ziel: MeldeZiel; onSchliessen: () => void }) {
  const ref = useDialog(onSchliessen, 'Inhalt melden');
  // An den Rand der Seite gehängt: Der Knopf steht oft in schmalen, scrollenden Leisten
  return createPortal(
    <div className="dialog-hintergrund re-dialog-hintergrund" onClick={onSchliessen}>
      <div ref={ref} className="dialog re-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-kopf">
          <h2>⚑ Inhalt melden</h2>
          <button onClick={onSchliessen} title="Schließen">
            ✕
          </button>
        </div>
        <MeldeFormular ziel={ziel} onFertig={onSchliessen} />
      </div>
    </div>,
    document.body,
  );
}
