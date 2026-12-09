import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from './api';
import { buildBacklinks, buildIndex } from './links';
import type { Card, Typ, Welt } from './types';
import { TYPEN } from './types';
import Sidebar from './components/Sidebar';
import CardView from './components/CardView';
import CardEditor from './components/CardEditor';

type Ansicht = { art: 'leer' } | { art: 'card'; id: string } | { art: 'bearbeiten'; card: Partial<Card> };

function readHash() {
  const [, welt, ...rest] = decodeURIComponent(location.hash.slice(1)).split('/');
  return { welt: welt || '', id: rest.join('/') };
}

export default function App() {
  const [welten, setWelten] = useState<string[]>([]);
  const [welt, setWelt] = useState('');
  const [daten, setDaten] = useState<Welt>({ ordner: [], cards: [] });
  const [ansicht, setAnsicht] = useState<Ansicht>({ art: 'leer' });
  const [suche, setSuche] = useState('');
  const [typFilter, setTypFilter] = useState<Typ | ''>('');
  const [fehler, setFehler] = useState('');

  const melde = (e: unknown) => setFehler(e instanceof Error ? e.message : String(e));

  const ladeWelt = useCallback(async (name: string) => {
    if (!name) return;
    try {
      setDaten(await api.welt(name));
      setFehler('');
    } catch (e) {
      melde(e);
    }
  }, []);

  // Start: Welten laden, Auswahl aus der Adresszeile übernehmen
  useEffect(() => {
    api
      .welten()
      .then((liste) => {
        setWelten(liste);
        const h = readHash();
        const start = liste.includes(h.welt) ? h.welt : liste[0] || '';
        setWelt(start);
        if (h.id && start === h.welt) setAnsicht({ art: 'card', id: h.id });
      })
      .catch(melde);
  }, []);

  useEffect(() => {
    void ladeWelt(welt);
  }, [welt, ladeWelt]);

  // Adresszeile mitführen, damit Zurück/Vor im Browser funktioniert
  useEffect(() => {
    if (!welt) return;
    const ziel = `#/${welt}${ansicht.art === 'card' ? '/' + ansicht.id : ''}`;
    if (decodeURIComponent(location.hash) !== ziel) history.pushState(null, '', ziel);
  }, [welt, ansicht]);

  useEffect(() => {
    const onPop = () => {
      const h = readHash();
      if (h.welt && h.welt !== welt) setWelt(h.welt);
      setAnsicht(h.id ? { art: 'card', id: h.id } : { art: 'leer' });
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [welt]);

  const resolve = useMemo(() => buildIndex(daten.cards), [daten.cards]);
  const backlinks = useMemo(() => buildBacklinks(daten.cards, resolve), [daten.cards, resolve]);
  const aktiveCard = ansicht.art === 'card' ? daten.cards.find((c) => c.id === ansicht.id) : undefined;

  const oeffneName = (name: string, vorlage?: Partial<Card>) => {
    const c = resolve(name);
    if (c) setAnsicht({ art: 'card', id: c.id });
    else
      setAnsicht({
        art: 'bearbeiten',
        card: { ordner: vorlage?.ordner ?? '', meta: { titel: name, typ: 'notiz' }, text: '' },
      });
  };

  const neueCard = (ordner = '') =>
    setAnsicht({ art: 'bearbeiten', card: { ordner, meta: { titel: '', typ: 'person' }, text: '' } });

  const speichern = async (card: Partial<Card>) => {
    try {
      const gespeichert = await api.speichern(welt, card);
      await ladeWelt(welt);
      setAnsicht({ art: 'card', id: gespeichert.id });
    } catch (e) {
      melde(e);
    }
  };

  const loeschen = async (card: Card) => {
    if (!confirm(`„${card.meta.titel}“ in den Papierkorb der Welt verschieben?`)) return;
    try {
      await api.loeschen(welt, card.id);
      await ladeWelt(welt);
      setAnsicht({ art: 'leer' });
    } catch (e) {
      melde(e);
    }
  };

  const weltAnlegen = async () => {
    const name = prompt('Name der neuen Welt:')?.trim();
    if (!name) return;
    try {
      const { name: angelegt } = await api.weltAnlegen(name);
      setWelten(await api.welten());
      setWelt(angelegt);
      setAnsicht({ art: 'leer' });
    } catch (e) {
      melde(e);
    }
  };

  const ordnerAnlegen = async () => {
    const pfad = prompt('Name des neuen Ordners (Unterordner mit „/“ trennen):')?.trim();
    if (!pfad) return;
    try {
      await api.ordnerAnlegen(welt, pfad);
      await ladeWelt(welt);
    } catch (e) {
      melde(e);
    }
  };

  return (
    <div className="app">
      <header className="kopf">
        <span className="logo">📖 Weltenbuch</span>
        <select
          value={welt}
          onChange={(e) => {
            setWelt(e.target.value);
            setAnsicht({ art: 'leer' });
          }}
          aria-label="Welt wählen"
        >
          {welten.length === 0 && <option value="">– keine Welt –</option>}
          {welten.map((w) => (
            <option key={w}>{w}</option>
          ))}
        </select>
        <button onClick={weltAnlegen}>+ Welt</button>
        <input
          className="suche"
          type="search"
          placeholder="Suchen …"
          value={suche}
          onChange={(e) => setSuche(e.target.value)}
        />
        <select value={typFilter} onChange={(e) => setTypFilter(e.target.value as Typ | '')} aria-label="Typ-Filter">
          <option value="">Alle Typen</option>
          {Object.entries(TYPEN).map(([k, t]) => (
            <option key={k} value={k}>
              {t.icon} {t.label}
            </option>
          ))}
        </select>
        <span className="zaehler">{daten.cards.length} Cards</span>
      </header>

      {fehler && (
        <div className="fehler" onClick={() => setFehler('')}>
          {fehler} <small>(klicken zum Schließen)</small>
        </div>
      )}

      <div className="rumpf">
        {welt ? (
          <Sidebar
            daten={daten}
            suche={suche}
            typFilter={typFilter}
            aktivId={aktiveCard?.id}
            onOeffnen={(id) => setAnsicht({ art: 'card', id })}
            onNeueCard={neueCard}
            onNeuerOrdner={ordnerAnlegen}
          />
        ) : null}

        <main className="inhalt">
          {!welt && (
            <div className="leer">
              <h2>Willkommen im Weltenbuch</h2>
              <p>Lege eine erste Welt an, um loszulegen.</p>
              <button onClick={weltAnlegen}>+ Welt anlegen</button>
            </div>
          )}
          {welt && ansicht.art === 'leer' && (
            <div className="leer">
              <h2>{welt}</h2>
              <p>
                {daten.cards.length} Cards in {daten.ordner.length} Ordnern. Wähle links eine Card oder lege eine neue
                an.
              </p>
              <button onClick={() => neueCard()}>+ Neue Card</button>
            </div>
          )}
          {ansicht.art === 'card' && !aktiveCard && welt && (
            <div className="leer">
              <p>Diese Card gibt es nicht (mehr).</p>
            </div>
          )}
          {aktiveCard && (
            <CardView
              card={aktiveCard}
              resolve={resolve}
              backlinks={backlinks.get(aktiveCard.id) ?? []}
              onLink={(name) => oeffneName(name, aktiveCard)}
              onOeffnen={(id) => setAnsicht({ art: 'card', id })}
              onBearbeiten={() => setAnsicht({ art: 'bearbeiten', card: aktiveCard })}
              onLoeschen={() => loeschen(aktiveCard)}
            />
          )}
          {ansicht.art === 'bearbeiten' && (
            <CardEditor
              key={ansicht.card.id ?? 'neu'}
              card={ansicht.card}
              ordner={daten.ordner}
              titel={daten.cards.map((c) => c.meta.titel)}
              onSpeichern={speichern}
              onAbbrechen={() =>
                setAnsicht(ansicht.card.id ? { art: 'card', id: ansicht.card.id } : { art: 'leer' })
              }
            />
          )}
        </main>
      </div>
    </div>
  );
}
