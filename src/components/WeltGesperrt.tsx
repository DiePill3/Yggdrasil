// Vom Betreiber gesperrte Welt (P29). Der Besitzer sieht den Grund, kann seine Daten herunterladen und Stellung nehmen; alle
// anderen sehen nur, dass die Welt gerade nicht verfügbar ist.
import { useEffect, useState } from 'react';
import { datumZeit, kontoApi } from '../konten';
import { rechtApi } from '../recht';
import type { SperreStand } from '../recht';
import { STELLUNGNAHME_MAX } from '../rechtliches.mjs';
import RechtLinks from './RechtLinks';
import '../styles/recht.css';

export default function WeltGesperrt({ welt, besitzer = false }: { welt: string; besitzer?: boolean }) {
  const [s, setS] = useState<SperreStand | null>(null);
  const [text, setText] = useState('');
  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  useEffect(() => {
    if (besitzer) rechtApi.sperre(welt).then(setS, (e) => setFehler((e as Error).message));
  }, [welt, besitzer]);

  const neuLaden = (
    <button type="button" onClick={() => location.reload()}>
      Erneut versuchen
    </button>
  );
  if (!besitzer || (s && !s.gesperrt))
    return (
      <main className="re-gesperrt">
        <h2>Diese Welt ist zurzeit nicht verfügbar</h2>
        <p>{s ? 'Die Sperre ist aufgehoben. Lade die Seite neu.' : 'Bitte versuche es später noch einmal.'}</p>
        {neuLaden}
        <RechtLinks />
      </main>
    );
  return (
    <main className="re-gesperrt">
      <h2>Der Betreiber hat diese Welt gesperrt</h2>
      {fehler && (
        <p className="re-fehler" role="alert">
          {fehler}
        </p>
      )}
      {!s && !fehler && <p className="leise">Lade …</p>}
      {s && (
        <>
          <p className="leise">„{s.name}“, gesperrt am {datumZeit(s.am)}</p>
          <h3>Grund</h3>
          <blockquote className="re-roh">{s.grund}</blockquote>
          <p>
            Spieler und Mitspielleitungen sehen nur, dass die Welt nicht verfügbar ist. Solange die Sperre gilt, lässt sich nichts ändern, übergeben oder löschen. Deine Daten kannst du
            herunterladen.
          </p>
          <a className="knopf-link" href={kontoApi.weltDatenUrl(welt)} download>
            ⇩ Welt als ZIP herunterladen
          </a>
          <h3>Stellungnahme</h3>
          {s.stellungnahmen.map((x) => (
            <blockquote key={x.am} className="re-roh">
              <small className="leise">{datumZeit(x.am)}</small>
              {'\n'}
              {x.text}
            </blockquote>
          ))}
          {s.frei > 0 ? (
            <form
              className="re-form"
              onSubmit={async (e) => {
                e.preventDefault();
                setLaeuft(true);
                setFehler('');
                try {
                  setS(await rechtApi.stellungnahme(welt, text));
                  setText('');
                } catch (err) {
                  setFehler((err as Error).message);
                } finally {
                  setLaeuft(false);
                }
              }}
            >
              <label>
                {s.stellungnahmen.length ? 'Etwas ergänzen' : 'Deine Sicht für den Betreiber'}
                <textarea rows={5} maxLength={STELLUNGNAHME_MAX} value={text} onChange={(e) => setText(e.target.value)} />
              </label>
              <button type="submit" className="primaer" disabled={laeuft || !text.trim()}>
                Stellungnahme absenden
              </button>
            </form>
          ) : (
            <p className="leise">Weitere Stellungnahmen bitte direkt an den Betreiber, siehe Impressum.</p>
          )}
        </>
      )}
      {neuLaden}
      <RechtLinks />
    </main>
  );
}
