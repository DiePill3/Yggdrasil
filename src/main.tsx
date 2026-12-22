import { StrictMode, Suspense, lazy, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import Meldungen from './components/Meldungen';
import { wikiAdresse } from './wiki';
import { api, ABGEMELDET, wiederAngemeldet } from './api';
import type { Zugang } from './api';
import { spielAdresse, spielHref } from './spiel';
import './styles.css';
// Mobilansicht (P19): sichere Ränder, Blätter, Tippflächen – für Spieltisch und Arbeitsfläche
import './styles/mobil.css';

// Der Lesemodus wird nur nachgeladen, wenn jemand #/wiki/… öffnet.
const Wiki = lazy(() => import('./components/Wiki'));
// Der Spieltisch (#/spiel/…) ist die Oberfläche der eingeladenen Spieler.
const Spieltisch = lazy(() => import('./components/Spieltisch'));
// Die Anmeldung braucht nur, wer den Server im Netz betreibt.
const Anmelden = lazy(() => import('./components/Anmelden'));

/**
 * Beim Start einmal prüfen, wer angemeldet ist. Kommt jemand über einen Einladungslink (#/spiel/<Welt>?s=…),
 * meldet ihn das als Spieler an; der Schlüssel verschwindet sofort aus der Adresse (und dem Verlauf).
 * Liegt außerhalb der Komponente, damit StrictMode die Anmeldung nicht doppelt startet.
 */
const startPruefung: Promise<{ zugang: Zugang } | { einladung: string }> = (async () => {
  const sp = spielAdresse();
  if (!sp?.schluessel) return { zugang: await api.zugang() };
  history.replaceState(history.state, '', location.pathname + location.search + spielHref(sp.welt, sp.id));
  try {
    return { zugang: await api.spielerAnmelden(sp.welt, sp.schluessel) };
  } catch (err) {
    return { einladung: (err as Error).message };
  }
})();

// Einladungslink in einen schon offenen Tab eingefügt: neu laden, damit die Anmeldung beim Start läuft.
window.addEventListener('hashchange', () => {
  if (spielAdresse()?.schluessel) location.reload();
});

/** Aktuelle Adresse: Spieltisch, Wiki oder Arbeitsfläche. */
function useAdresse() {
  const lies = () => ({ spiel: spielAdresse(), wiki: wikiAdresse() });
  const [adresse, setAdresse] = useState(lies);
  useEffect(() => {
    const neu = () => setAdresse(lies());
    window.addEventListener('hashchange', neu);
    window.addEventListener('popstate', neu);
    return () => {
      window.removeEventListener('hashchange', neu);
      window.removeEventListener('popstate', neu);
    };
  }, []);
  return adresse;
}

/**
 * #/spiel/<Welt>/… zeigt den Spieltisch, #/wiki/<Welt>/… den Lesemodus, alles andere die Arbeitsfläche.
 * Spieler kommen nur an Spieltisch und Wiki ihrer eigenen Welt; alles andere führt zum Spieltisch.
 */
function Inhalt({ zugang }: { zugang: Zugang }) {
  const { spiel, wiki } = useAdresse();
  const spielerWelt = zugang.rolle === 'spieler' ? zugang.welt! : null;
  const umleiten = spielerWelt !== null && (spiel ? spiel.welt : wiki?.welt) !== spielerWelt;
  useEffect(() => {
    if (umleiten) location.replace(spielHref(spielerWelt!));
  }, [umleiten, spielerWelt]);
  if (umleiten) return null;
  if (spiel)
    return (
      <Suspense fallback={<div className="leer"><p>Spieltisch wird geladen …</p></div>}>
        <Spieltisch welt={spiel.welt} id={spiel.id} zugang={zugang} />
      </Suspense>
    );
  return wiki ? (
    <Suspense fallback={<div className="leer"><p>Wiki wird geladen …</p></div>}>
      <Wiki welt={wiki.welt} id={wiki.id} />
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
  const [stand, setStand] = useState<'pruefen' | 'frei' | 'anmelden' | 'fehler' | 'einladung'>('pruefen');
  const [zugang, setZugang] = useState<Zugang | null>(null);
  const [einladungFehler, setEinladungFehler] = useState('');
  const [warFrei, setWarFrei] = useState(false);
  useEffect(() => {
    startPruefung
      .then((r) => {
        if ('einladung' in r) {
          setEinladungFehler(r.einladung);
          setStand('einladung');
          return;
        }
        setZugang(r.zugang);
        setStand(r.zugang.angemeldet ? 'frei' : 'anmelden');
      })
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
        <p>Läuft der Yggdrasil-Server? Seite neu laden, sobald er wieder läuft.</p>
      </div>
    );
  if (stand === 'einladung')
    return (
      <div className="leer">
        <h2>Einladung nicht gültig</h2>
        <p>{einladungFehler}</p>
      </div>
    );
  return (
    <>
      {(stand === 'frei' || warFrei) && zugang && <Inhalt zugang={zugang} />}
      <Meldungen />
      {stand === 'anmelden' && (
        <Suspense fallback={null}>
          <Anmelden
            abgelaufen={warFrei}
            spieler={!!spielAdresse() || zugang?.rolle === 'spieler'}
            onAngemeldet={async () => {
              // Neu fragen: nach einer Spieler-Sitzung kann jetzt die Spielleitung angemeldet sein
              setZugang(await api.zugang().catch(() => zugang));
              setStand('frei');
              // Abgelehnte Anfragen erst mit dem neuen Zugang wiederholen (Papierkorb, Speichern …)
              wiederAngemeldet();
            }}
          />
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
