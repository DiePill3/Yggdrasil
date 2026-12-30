// Startseite, oben (P34): bietet einmal die Führung an und zeigt „Erste Schritte“, die sich nach dem Inhalt der Welt abhaken.
// In der Beispielwelt steht hier stattdessen, was sie ist und wie man sie wieder löscht.
import { useContext, useEffect, useState } from 'react';
import { api } from '../api';
import { FERTIG, HilfeBereit, LISTE_BIS, fortschritt, istBeispielwelt, listeMerken, hilfeMerken, useHilfeStand } from '../hilfe';
import { meinKonto, weltName } from '../ich';
import { kontoApi } from '../konten';
import type { Welt } from '../types';
import '../styles/hilfe.css';

/** Meldet der Spieler-Dialog, damit sich die Liste sofort abhakt */
export const SPIELER_ANZAHL = 'yggdrasil:spieler-anzahl';

export interface EinstiegProps {
  welt: string;
  daten: Welt;
  /** Mindestens eine Karte verweist auf eine andere */
  verlinkt: boolean;
  onFuehrung: () => void;
  onKarte: () => void;
  onLink: () => void;
  onLandkarte: () => void;
  onSpieler: () => void;
  onWeltWeg: () => Promise<void>;
}

export default function Einstieg(p: EinstiegProps) {
  const { welt, daten } = p;
  const stand = useHilfeStand();
  const bereit = useContext(HilfeBereit);
  const beispiel = istBeispielwelt(weltName(welt), daten);
  const merk = stand.listen[welt];
  const listeMoeglich = !beispiel && merk !== 'aus' && (daten.cards.length <= LISTE_BIS || merk === 'offen');

  const [spieler, setSpieler] = useState<number | null>(null);
  useEffect(() => {
    if (!listeMoeglich) return;
    let weg = false;
    api.spieler(welt).then(
      (l) => !weg && setSpieler(l.length),
      () => !weg && setSpieler(0),
    );
    const neu = (e: Event) => {
      const d = (e as CustomEvent<{ welt: string; anzahl: number }>).detail;
      if (d.welt === welt) setSpieler(d.anzahl);
    };
    window.addEventListener(SPIELER_ANZAHL, neu);
    return () => {
      weg = true;
      window.removeEventListener(SPIELER_ANZAHL, neu);
    };
  }, [welt, listeMoeglich]);

  const f = fortschritt(daten, p.verlinkt, spieler ?? 0);
  const fertig = f.karte && f.link && f.landkarte && f.spieler;
  // Wer schon alles hat, sieht die Liste nie; wer sie gesehen hat, sieht auch das Ende
  const liste = listeMoeglich && spieler !== null && (!fertig || merk === 'offen');
  useEffect(() => {
    if (liste && merk !== 'offen') listeMerken(welt, 'offen');
  }, [liste, merk, welt]);

  const angebot = bereit && stand.leitung !== FERTIG;
  if (!angebot && !liste && !beispiel) return null;

  const punkte = [
    { da: f.karte, titel: 'Erste Karte schreiben', text: 'Eine Person, ein Ort oder eine Idee', tu: p.onKarte },
    { da: f.link, titel: 'Zwei Karten verlinken', text: 'Im Text @ tippen oder [[Name]] schreiben', tu: p.onLink },
    { da: f.landkarte, titel: 'Landkarte anlegen', text: 'Mit dem Kartenmaler', tu: p.onLandkarte },
    { da: f.spieler, titel: 'Spieler einladen', text: 'Per Link, ohne Konto', tu: p.onSpieler },
  ];

  return (
    <section className="hi-einstieg" aria-label="Einstieg">
      {angebot && (
        <div className="hi-weg">
          <p>{stand.leitung ? 'Du hast die Führung unterbrochen.' : 'Neu hier? Eine kurze Führung zeigt dir in etwa zwei Minuten das Wichtigste.'}</p>
          <div className="hi-knoepfe">
            <button type="button" onClick={() => hilfeMerken({ leitung: FERTIG })}>
              Nein danke
            </button>
            <button type="button" className="primaer" onClick={p.onFuehrung}>
              {stand.leitung ? 'Führung fortsetzen' : 'Führung starten'}
            </button>
          </div>
        </div>
      )}
      {beispiel && <Beispiel welt={welt} loeschbar={daten.recht === 'besitzer'} onWeg={p.onWeltWeg} />}
      {liste && (
        <>
          <div className="hi-kopf">
            <h3>{fertig ? '🎉 Erste Schritte geschafft' : `👣 Erste Schritte (${punkte.filter((x) => x.da).length}/${punkte.length})`}</h3>
            <button type="button" className="mini" onClick={() => listeMerken(welt, 'aus')}>
              Ausblenden
            </button>
          </div>
          <ul className="hi-schritte">
            {punkte.map((x) => (
              <li key={x.titel} className={x.da ? 'da' : ''}>
                <button type="button" onClick={x.tu}>
                  <span className="hi-haken" aria-hidden="true">
                    {x.da ? '✓' : ''}
                  </span>
                  <span>
                    <b>{x.titel}</b>
                    <span className="nur-vorlesen">{x.da ? ' (erledigt)' : ' (offen)'}</span>
                    <small>{x.text}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Beispiel({ welt, loeschbar, onWeg }: { welt: string; loeschbar: boolean; onWeg: () => Promise<void> }) {
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState('');
  return (
    <div className="hi-weg">
      <p>
        Das ist eine Beispielwelt. Fang mit „Start hier“ an und ändere, was du willst.
        {fehler && (
          <span className="hi-fehler" role="alert">
            {' '}
            {fehler}
          </span>
        )}
      </p>
      {loeschbar && meinKonto() && (
        <button
          type="button"
          className="gefahr"
          disabled={laeuft}
          onClick={async () => {
            if (!confirm('Beispielwelt löschen? Unter 👤 „Mein Konto“ kannst du sie danach noch eine Zeit lang zurückholen.')) return;
            setLaeuft(true);
            setFehler('');
            try {
              await kontoApi.weltLoeschen(welt, weltName(welt));
              await onWeg();
            } catch (e) {
              setFehler((e as Error).message);
              setLaeuft(false);
            }
          }}
        >
          Beispielwelt löschen
        </button>
      )}
    </div>
  );
}
