// Zusätze im Hilfe-Dialog der Spielleitung und auf der Willkommensseite (P34): Beispielwelt, „Erste Schritte“ wieder zeigen.
import { useState } from 'react';
import { api } from '../api';
import type { WeltInfo } from '../api';
import { BEISPIEL_NAME, LISTE_BIS, listeMerken, useHilfeStand } from '../hilfe';
import { meinKonto, weltName } from '../ich';
import { kontoApi } from '../konten';
import '../styles/hilfe.css';

interface Props {
  /** Offene Welt, falls es eine gibt */
  welt?: string;
  anzahlKarten?: number;
  welten: WeltInfo[];
  onOeffnen: (id: string) => Promise<void>;
}

export default function HilfeExtras({ welt = '', anzahlKarten = 0, welten, onOeffnen }: Props) {
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState('');
  const listen = useHilfeStand().listen;
  const da = welten.find((w) => w.name === BEISPIEL_NAME && w.recht === 'besitzer');

  const zeigen = async () => {
    setLaeuft(true);
    setFehler('');
    try {
      const id = da ? da.id : await (await import('../beispielwelt')).beispielweltAnlegen({ ...api, weltLoeschen: kontoApi.weltLoeschen });
      await onOeffnen(id);
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setLaeuft(false);
    }
  };

  // Ohne Benutzerkonten ließe sich die Welt in der Oberfläche nicht wieder löschen
  const beispiel = !!meinKonto() && (!da || da.id !== welt);
  const liste = !!welt && listen[welt] === 'aus' && anzahlKarten <= LISTE_BIS && weltName(welt) !== BEISPIEL_NAME;
  return (
    <>
      {liste && (
        <div className="hi-weg">
          <p>Die Liste „Erste Schritte“ ist in dieser Welt ausgeblendet.</p>
          <button type="button" onClick={() => listeMerken(welt, 'offen')}>
            Wieder zeigen
          </button>
        </div>
      )}
      {beispiel && (
        <div className="hi-weg">
          <p>
            Lieber erst umsehen? Die Beispielwelt hat ein paar verlinkte Karten und eine Landkarte. Du kannst sie jederzeit wieder löschen.
            {fehler && (
              <span className="hi-fehler" role="alert">
                {' '}
                {fehler}
              </span>
            )}
          </p>
          <button type="button" onClick={zeigen} disabled={laeuft}>
            {laeuft ? 'Einen Moment …' : da ? 'Beispielwelt öffnen' : 'Beispielwelt anlegen'}
          </button>
        </div>
      )}
    </>
  );
}
