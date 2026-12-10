import { StrictMode, Suspense, lazy, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { wikiAdresse } from './wiki';
import { api, ABGEMELDET } from './api';
import './styles.css';

// Der Lesemodus wird nur nachgeladen, wenn jemand #/wiki/… öffnet.
const Wiki = lazy(() => import('./components/Wiki'));
// Die Anmeldung braucht nur, wer den Server im Netz betreibt.
const Anmelden = lazy(() => import('./components/Anmelden'));

/** #/wiki/<Welt>/… zeigt den Lesemodus für Mitspieler, alles andere die Arbeitsfläche. */
function Inhalt() {
  const [adresse, setAdresse] = useState(() => wikiAdresse());
  useEffect(() => {
    const neu = () => setAdresse(wikiAdresse());
    window.addEventListener('hashchange', neu);
    window.addEventListener('popstate', neu);
    return () => {
      window.removeEventListener('hashchange', neu);
      window.removeEventListener('popstate', neu);
    };
  }, []);
  return adresse ? (
    <Suspense fallback={<div className="leer"><p>Wiki wird geladen …</p></div>}>
      <Wiki welt={adresse.welt} id={adresse.id} />
    </Suspense>
  ) : (
    <App />
  );
}

/**
 * Prüft vor dem ersten Laden, ob der Server eine Anmeldung verlangt. Läuft eine Anmeldung später ab,
 * legt sich die Anmeldeseite über die Arbeitsfläche – offene Änderungen bleiben so erhalten.
 */
function Wurzel() {
  const [stand, setStand] = useState<'pruefen' | 'frei' | 'anmelden' | 'fehler'>('pruefen');
  const [warFrei, setWarFrei] = useState(false);
  useEffect(() => {
    api
      .zugang()
      .then((z) => setStand(z.angemeldet ? 'frei' : 'anmelden'))
      .catch(() => setStand('fehler'));
    const abgemeldet = () => setStand('anmelden');
    window.addEventListener(ABGEMELDET, abgemeldet);
    return () => window.removeEventListener(ABGEMELDET, abgemeldet);
  }, []);
  useEffect(() => {
    if (stand === 'frei') setWarFrei(true);
  }, [stand]);

  if (stand === 'pruefen') return null;
  if (stand === 'fehler')
    return (
      <div className="leer">
        <h2>Server nicht erreichbar</h2>
        <p>Läuft der Weltenbuch-Server? Seite neu laden, sobald er wieder läuft.</p>
      </div>
    );
  return (
    <>
      {(stand === 'frei' || warFrei) && <Inhalt />}
      {stand === 'anmelden' && (
        <Suspense fallback={null}>
          <Anmelden abgelaufen={warFrei} onAngemeldet={() => setStand('frei')} />
        </Suspense>
      )}
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Wurzel />
  </StrictMode>,
);
