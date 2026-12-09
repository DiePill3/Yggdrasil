import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import Wiki, { wikiAdresse } from './components/Wiki';
import './styles.css';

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
  return adresse ? <Wiki welt={adresse.welt} id={adresse.id} /> : <App />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Wurzel />
  </StrictMode>,
);
