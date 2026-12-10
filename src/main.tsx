import { StrictMode, Suspense, lazy, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { wikiAdresse } from './wiki';
import './styles.css';

// Der Lesemodus wird nur nachgeladen, wenn jemand #/wiki/… öffnet.
const Wiki = lazy(() => import('./components/Wiki'));

/** #/wiki/<Welt>/… zeigt den Lesemodus für Mitspieler, alles andere die Arbeitsfläche. */
function Wurzel() {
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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Wurzel />
  </StrictMode>,
);
