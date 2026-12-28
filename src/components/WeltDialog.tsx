// Dialog „Welt“ (P23, nur mit Benutzerkonten): umbenennen, Mitspielleitungen einladen, entfernen, Welt übergeben oder verlassen.
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { datumZeit, kontoApi, kontoLinkAdresse } from '../konten';
import type { Leitung, LeitungAktion, NeuerLink } from '../konten';
import { weltName } from '../ich';
import { useDialog } from './Dialog';
import { LinkZeigen } from './KontoTeile';
import { MeldeKnopf } from './RechtLinks';
import type { MeldeZiel } from '../recht';
import { WeltLoeschen, WeltSpeicher } from './WeltSpeicher';
import EigeneSicherungen from './EigeneSicherungen';
import '../styles/konten.css';

export default function WeltDialog({ welt, eintrag, onSchliessen, onGeaendert, onAustausch }: { welt: string; eintrag?: MeldeZiel; onSchliessen: () => void; onGeaendert: () => Promise<void>; onAustausch: () => void }) {
  const ref = useDialog(onSchliessen, 'Welt verwalten');
  const [l, setL] = useState<Leitung | null>(null);
  const [name, setName] = useState(weltName(welt));
  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  const [link, setLink] = useState<NeuerLink | null>(null);
  const laden = useCallback(() => kontoApi.leitung(welt).then(setL, (e) => setFehler((e as Error).message)), [welt]);
  useEffect(() => void laden(), [laden]);

  async function los<T>(fn: () => Promise<T>): Promise<T | undefined> {
    setLaeuft(true);
    setFehler('');
    try {
      return await fn();
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setLaeuft(false);
    }
  }
  const aendern = (a: LeitungAktion) =>
    los(async () => {
      await kontoApi.leitungAendern(welt, a);
      await laden();
      if (a.aktion === 'uebergeben') await onGeaendert();
    });

  const besitzer = l?.recht === 'besitzer';
  return (
    <div className="dialog-hintergrund" onClick={onSchliessen}>
      <div ref={ref} className="dialog ko-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-kopf">
          <h2>🌍 {weltName(welt)}</h2>
          <button onClick={onSchliessen} title="Schließen">
            ✕
          </button>
        </div>
        {fehler && (
          <p className="ko-fehler" role="alert">
            {fehler}
          </p>
        )}
        {!l && !fehler && <p className="leise">Lade …</p>}
        {l && besitzer && (
          <form
            className="ko-zeile"
            onSubmit={(e) => {
              e.preventDefault();
              void los(async () => {
                await api.weltUmbenennen(welt, name);
                await onGeaendert();
              });
            }}
          >
            <label>
              Name der Welt
              <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
            </label>
            <button type="submit" disabled={laeuft || !name.trim() || name.trim() === weltName(welt)}>
              Umbenennen
            </button>
          </form>
        )}
        {l && (
          <>
            <h3>Spielleitung</h3>
            <ul className="ko-liste">
              <li>
                <span className="ko-wer">
                  <b>{l.besitzer.anzeige}</b>
                  <span className="ko-marke">Besitzer</span>
                </span>
              </li>
              {l.mitleitung.map((m) => (
                <li key={m.id}>
                  <span className="ko-wer">
                    <b>{m.anzeige}</b>
                    <span className="ko-marke">Mitspielleitung</span>
                  </span>
                  {besitzer && (
                    <>
                      <button
                        disabled={laeuft}
                        onClick={() =>
                          confirm(`„${weltName(welt)}“ an ${m.anzeige} übergeben? Du bleibst Mitspielleitung; zurückgeben kann die Welt nur ${m.anzeige}.`) &&
                          void aendern({ aktion: 'uebergeben', id: m.id })
                        }
                      >
                        Welt übergeben
                      </button>
                      <button className="gefahr" disabled={laeuft} onClick={() => confirm(`${m.anzeige} den Zugang entziehen?`) && void aendern({ aktion: 'entfernen', id: m.id })}>
                        Entfernen
                      </button>
                    </>
                  )}
                </li>
              ))}
              {l.einladungen?.map((e) => (
                <li key={e.id}>
                  <span className="ko-wer leise">Offene Einladung bis {datumZeit(e.bis)}</span>
                  <button disabled={laeuft} onClick={() => void aendern({ aktion: 'widerrufen', id: e.id })}>
                    Widerrufen
                  </button>
                </li>
              ))}
            </ul>
            {besitzer ? (
              <>
                <p className="leise">
                  Eine Mitspielleitung sieht und bearbeitet alles in dieser Welt. Umbenennen, übergeben und andere Mitspielleitungen einladen kannst nur du.
                </p>
                <button
                  disabled={laeuft}
                  onClick={() =>
                    void los(async () => {
                      setLink(await kontoApi.leitungAendern<NeuerLink>(welt, { aktion: 'einladen' }));
                      await laden();
                    })
                  }
                >
                  + Mitspielleitung einladen
                </button>
                {link && (
                  <LinkZeigen key={link.id} adresse={kontoLinkAdresse({ art: 'mitleitung', welt, schluessel: link.schluessel })}>
                    Schick diesen Link der Person. Sie braucht ein eigenes Konto. Er gilt bis {datumZeit(link.bis)}.
                  </LinkZeigen>
                )}
                <h3>Aus einer Sicherung zurückholen</h3>
                <EigeneSicherungen nur={welt} />
              </>
            ) : (
              <button
                className="gefahr"
                disabled={laeuft}
                onClick={() =>
                  confirm(`„${weltName(welt)}“ verlassen? Zurück kommst du nur mit einer neuen Einladung.`) &&
                  void los(async () => {
                    await kontoApi.verlassen(welt);
                    await onGeaendert();
                    onSchliessen();
                  })
                }
              >
                Welt verlassen
              </button>
            )}
            {!besitzer && (
              <>
                <h3>Melden</h3>
                <p className="leise">{eintrag ? `Verstößt der offene Eintrag „${eintrag.titel}“ gegen Gesetze oder die Nutzungsregeln?` : 'Öffne erst den Eintrag, um ihn zu melden. Ohne offenen Eintrag geht die Meldung zur ganzen Welt.'}</p>
                <MeldeKnopf ziel={eintrag ?? { welt, titel: weltName(welt) }} />
              </>
            )}
            <h3>Import und Export</h3>
            <button onClick={onAustausch}>Aus Obsidian übernehmen, Welt herunterladen …</button>
            <h3>Speicher</h3>
            <WeltSpeicher welt={welt} besitzer={besitzer} />
            {besitzer && (
              <>
                <h3>Welt löschen</h3>
                <WeltLoeschen
                  welt={welt}
                  onGeloescht={async () => {
                    onSchliessen();
                    await onGeaendert();
                  }}
                />
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
