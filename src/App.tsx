import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from './api';
import { buildBacklinks, buildIndex } from './links';
import type { Card, Meta, Typ, Welt } from './types';
import { TYPEN } from './types';
import type { Vorlage } from './vorlagen';
import { EINGEBAUTE_VORLAGEN, alsVorlage } from './vorlagen';
import Sidebar from './components/Sidebar';
import CardView from './components/CardView';
import CardEditor from './components/CardEditor';
import NeueKarteDialog from './components/NeueKarteDialog';
import VorlagenDialog from './components/VorlagenDialog';

type Ansicht = { art: 'leer' } | { art: 'card'; id: string } | { art: 'bearbeiten'; card: Partial<Card> };

function readHash() {
  const [, welt, ...rest] = decodeURIComponent(location.hash.slice(1)).split('/');
  return { welt: welt || '', id: rest.join('/') };
}

export default function App() {
  const [welten, setWelten] = useState<string[]>([]);
  const [welt, setWelt] = useState('');
  const [daten, setDaten] = useState<Welt>({ ordner: [], cards: [] });
  const [eigeneVorlagen, setEigeneVorlagen] = useState<Vorlage[]>([]);
  const [ansicht, setAnsicht] = useState<Ansicht>({ art: 'leer' });
  const [suche, setSuche] = useState('');
  const [typFilter, setTypFilter] = useState<Typ | ''>('');
  const [fehler, setFehler] = useState('');
  const [neueKarte, setNeueKarte] = useState<{ ordner: string } | null>(null);
  const [vorlagenFuer, setVorlagenFuer] = useState<((v: Vorlage) => void) | null>(null);

  const melde = (e: unknown) => setFehler(e instanceof Error ? e.message : String(e));

  const ladeWelt = useCallback(async (name: string) => {
    if (!name) return;
    try {
      const [d, v] = await Promise.all([api.welt(name), api.vorlagen(name)]);
      setDaten(d);
      setEigeneVorlagen(v.map((x) => ({ ...x, eigene: true })));
      setFehler('');
    } catch (e) {
      melde(e);
    }
  }, []);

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

  // Beim Wechsel der Ansicht nach oben scrollen
  const ansichtSchluessel = ansicht.art === 'card' ? ansicht.id : ansicht.art;
  useEffect(() => {
    document.querySelector('.inhalt')?.scrollTo(0, 0);
  }, [ansichtSchluessel]);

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
  const alleVorlagen = useMemo(() => [...eigeneVorlagen, ...EINGEBAUTE_VORLAGEN], [eigeneVorlagen]);

  // Taste E öffnet die angezeigte Karte zum Bearbeiten, N legt eine neue an
  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      const ziel = e.target as HTMLElement;
      if (ziel.closest('input, textarea, select, [contenteditable]') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'e' && aktiveCard) {
        e.preventDefault();
        setAnsicht({ art: 'bearbeiten', card: aktiveCard });
      }
      if (e.key === 'n' && welt) {
        e.preventDefault();
        setNeueKarte({ ordner: aktiveCard?.ordner ?? '' });
      }
    };
    window.addEventListener('keydown', taste);
    return () => window.removeEventListener('keydown', taste);
  }, [aktiveCard, welt]);

  const oeffneName = (name: string, vorlage?: Partial<Card>) => {
    const c = resolve(name);
    if (c) setAnsicht({ art: 'card', id: c.id });
    else
      setAnsicht({
        art: 'bearbeiten',
        card: { ordner: vorlage?.ordner ?? '', meta: { titel: name, typ: 'notiz' }, text: '' },
      });
  };

  const neueCardAnlegen = (typ: Typ, untertyp?: string) => {
    setAnsicht({
      art: 'bearbeiten',
      card: { ordner: neueKarte?.ordner ?? '', meta: { titel: '', typ, untertyp }, text: '' },
    });
    setNeueKarte(null);
  };

  const speichern = async (card: Partial<Card>) => {
    try {
      const gespeichert = await api.speichern(welt, card);
      await ladeWelt(welt);
      setAnsicht({ art: 'card', id: gespeichert.id });
    } catch (e) {
      melde(e);
    }
  };

  const duplizieren = async (card: Card) => {
    try {
      const kopie = await api.speichern(welt, {
        ordner: card.ordner,
        text: card.text,
        meta: { ...card.meta, titel: `${card.meta.titel} (Kopie)` },
      });
      await ladeWelt(welt);
      setAnsicht({ art: 'bearbeiten', card: kopie });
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

  const alsVorlageSpeichern = async (meta: Meta, text: string) => {
    const name = prompt('Name der neuen Vorlage:', meta.untertyp || TYPEN[meta.typ]?.label || 'Vorlage')?.trim();
    if (!name) return;
    try {
      await api.vorlageSpeichern(welt, alsVorlage(meta, text, name));
      await ladeWelt(welt);
    } catch (e) {
      melde(e);
    }
  };

  const vorlageLoeschen = async (v: Vorlage) => {
    if (!confirm(`Vorlage „${v.name}“ löschen?`)) return;
    try {
      await api.vorlageLoeschen(welt, v.id);
      await ladeWelt(welt);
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
        <span className="zaehler">{daten.cards.length} Karten</span>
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
            onNeueCard={(ordner = '') => setNeueKarte({ ordner })}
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
                {daten.cards.length} Karten in {daten.ordner.length} Ordnern.
              </p>
              <div className="start-knoepfe">
                {(Object.keys(TYPEN) as Typ[]).map((t) => (
                  <button key={t} className="typ-knopf" onClick={() => neueCardAnlegen(t)}>
                    <span className="gross">{TYPEN[t].icon}</span>
                    {TYPEN[t].label}
                  </button>
                ))}
              </div>
              <p className="leise">
                Tastenkürzel: <kbd>N</kbd> neue Karte · <kbd>E</kbd> bearbeiten · <kbd>Strg</kbd>+<kbd>S</kbd> speichern
              </p>
            </div>
          )}
          {ansicht.art === 'card' && !aktiveCard && welt && (
            <div className="leer">
              <p>Diese Karte gibt es nicht (mehr).</p>
            </div>
          )}
          {aktiveCard && (
            <CardView
              welt={welt}
              card={aktiveCard}
              resolve={resolve}
              backlinks={backlinks.get(aktiveCard.id) ?? []}
              onLink={(name) => oeffneName(name, aktiveCard)}
              onOeffnen={(id) => setAnsicht({ art: 'card', id })}
              onBearbeiten={() => setAnsicht({ art: 'bearbeiten', card: aktiveCard })}
              onLoeschen={() => loeschen(aktiveCard)}
              onDuplizieren={() => duplizieren(aktiveCard)}
            />
          )}
          {ansicht.art === 'bearbeiten' && (
            <CardEditor
              key={ansicht.card.id ?? 'neu-' + ansicht.card.meta?.typ + ansicht.card.meta?.untertyp + ansicht.card.meta?.titel}
              welt={welt}
              card={ansicht.card}
              ordner={daten.ordner}
              alleCards={daten.cards}
              vorlagen={alleVorlagen}
              onSpeichern={speichern}
              onAbbrechen={() => setAnsicht(ansicht.card.id ? { art: 'card', id: ansicht.card.id } : { art: 'leer' })}
              onVorlagenOeffnen={(anwenden) => setVorlagenFuer(() => anwenden)}
              onAlsVorlage={alsVorlageSpeichern}
              onFehler={melde}
            />
          )}
        </main>
      </div>

      {neueKarte && <NeueKarteDialog onWaehlen={neueCardAnlegen} onSchliessen={() => setNeueKarte(null)} />}
      {vorlagenFuer && (
        <VorlagenDialog
          vorlagen={alleVorlagen}
          onAnwenden={(v) => {
            vorlagenFuer(v);
            setVorlagenFuer(null);
          }}
          onLoeschen={vorlageLoeschen}
          onSchliessen={() => setVorlagenFuer(null)}
        />
      )}
    </div>
  );
}
