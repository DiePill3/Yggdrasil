// Neue Fassung von Nutzungsregeln oder Datenschutzhinweisen (P29): fragt am Rand nach und sperrt nichts. „Später“ gilt bis zum
// nächsten Laden der Seite.
import { useState } from 'react';
import { kontoApi } from '../konten';
import { fehlerMelden } from '../meldungen';
import { seiteHref } from '../recht';
import '../styles/recht.css';

export default function ZustimmenLeiste({ neu, onFertig }: { neu: { regeln?: number; datenschutz?: number }; onFertig: () => void }) {
  const [laeuft, setLaeuft] = useState(false);
  const { regeln, datenschutz } = neu;
  const verweis = (s: 'regeln' | 'datenschutz', text: string) => (
    <a href={seiteHref(s)} target="_blank" rel="noopener">
      {text}
    </a>
  );
  return (
    <aside className="re-leiste" aria-label="Neue Nutzungsregeln oder Datenschutzhinweise">
      <p>
        {regeln && datenschutz ? (
          <>
            Es gibt neue {verweis('regeln', 'Nutzungsregeln')} und {verweis('datenschutz', 'Datenschutzhinweise')}.
          </>
        ) : regeln ? (
          <>Es gibt neue {verweis('regeln', 'Nutzungsregeln')}.</>
        ) : (
          <>Es gibt neue {verweis('datenschutz', 'Datenschutzhinweise')}.</>
        )}
      </p>
      <div className="knoepfe">
        <button type="button" onClick={onFertig}>
          Später
        </button>
        <button
          type="button"
          className="primaer"
          disabled={laeuft}
          onClick={() => {
            setLaeuft(true);
            kontoApi
              .zustimmen(neu)
              .then(onFertig, fehlerMelden('Nicht gespeichert'))
              .finally(() => setLaeuft(false));
          }}
        >
          {regeln ? (datenschutz ? 'Gelesen, ich stimme den Regeln zu' : 'Ich stimme zu') : 'Zur Kenntnis genommen'}
        </button>
      </div>
    </aside>
  );
}
