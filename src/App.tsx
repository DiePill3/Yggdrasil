import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from './api';
import { buildBacklinks, buildIndex } from './links';
import type { Card, DokArt, Dokument, Meta, Typ, Welt } from './types';
import { TYPEN } from './types';
import type { Vorlage } from './vorlagen';
import { EINGEBAUTE_VORLAGEN, alsVorlage } from './vorlagen';
import Sidebar from './components/Sidebar';
import CardView from './components/CardView';
import CardEditor from './components/CardEditor';
import NeueKarteDialog from './components/NeueKarteDialog';
import VorlagenDialog from './components/VorlagenDialog';
import Beziehungsbaum from './components/Beziehungsbaum';
import BaumEinrichten from './components/BaumEinrichten';
import { baumDaten, bezuegeFuerKarte, neuerBaum } from './baum';
import Bildkarte from './components/Bildkarte';
import { bildkartenDaten, bildkartenFokusSetzen, bildkartenFuerKarte, neueBildkarte } from './bildkarte';

type Ansicht =
  | { art: 'leer' }
  | { art: 'card'; id: string }
  | { art: 'bearbeiten'; card: Partial<Card> }
  | { art: 'dok'; id: string; schluessel: string };

/** Adresse: #/<Welt>/<Karten-ID> oder #/<Welt>/~/<Dokument-ID> */
function readHash() {
  const [, welt, ...rest] = decodeURIComponent(location.hash.slice(1)).split('/');
  const dok = rest[0] === '~';
  return { welt: welt || '', id: (dok ? rest.slice(1) : rest).join('/'), dok };
}

const ansichtAusHash = (h: ReturnType<typeof readHash>): Ansicht =>
  !h.id ? { art: 'leer' } : h.dok ? { art: 'dok', id: h.id, schluessel: h.id } : { art: 'card', id: h.id };

export default function App() {
  const [welten, setWelten] = useState<string[]>([]);
  const [welt, setWelt] = useState('');
  const [daten, setDaten] = useState<Welt>({ ordner: [], cards: [], dokumente: [] });
  const [eigeneVorlagen, setEigeneVorlagen] = useState<Vorlage[]>([]);
  const [ansicht, setAnsicht] = useState<Ansicht>({ art: 'leer' });
  const [suche, setSuche] = useState('');
  const [typFilter, setTypFilter] = useState<Typ | ''>('');
  const [fehler, setFehler] = useState('');
  const [neueKarte, setNeueKarte] = useState<{ ordner: string } | null>(null);
  const [baumNeu, setBaumNeu] = useState<{ ordner: string } | null>(null);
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
        if (h.id && start === h.welt) setAnsicht(ansichtAusHash(h));
      })
      .catch(melde);
  }, []);

  useEffect(() => {
    void ladeWelt(welt);
  }, [welt, ladeWelt]);

  // Beim Wechsel der Ansicht nach oben scrollen
  const ansichtSchluessel = ansicht.art === 'card' || ansicht.art === 'dok' ? ansicht.id : ansicht.art;
  useEffect(() => {
    document.querySelector('.inhalt')?.scrollTo(0, 0);
  }, [ansichtSchluessel]);

  useEffect(() => {
    if (!welt) return;
    const ziel = `#/${welt}${ansicht.art === 'card' ? '/' + ansicht.id : ansicht.art === 'dok' ? '/~/' + ansicht.id : ''}`;
    if (decodeURIComponent(location.hash) !== ziel) history.pushState(null, '', ziel);
  }, [welt, ansicht]);

  useEffect(() => {
    const onPop = () => {
      const h = readHash();
      if (h.welt && h.welt !== welt) setWelt(h.welt);
      setAnsicht(ansichtAusHash(h));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [welt]);

  const resolve = useMemo(() => buildIndex(daten.cards), [daten.cards]);
  const backlinks = useMemo(() => buildBacklinks(daten.cards, resolve), [daten.cards, resolve]);
  const aktiveCard = ansicht.art === 'card' ? daten.cards.find((c) => c.id === ansicht.id) : undefined;
  const aktivesDok = ansicht.art === 'dok' ? daten.dokumente.find((d) => d.id === ansicht.id) : undefined;
  const baeume = useMemo(
    () =>
      daten.dokumente
        .filter((d) => d.art === 'beziehungsbaum')
        .map((d) => ({ id: d.id, titel: d.titel, daten: baumDaten(d.daten) })),
    [daten.dokumente],
  );
  const baumBezuege = useMemo(
    () => (aktiveCard ? bezuegeFuerKarte(aktiveCard.meta.titel, baeume, (name) => resolve(name)?.id === aktiveCard.id) : []),
    [aktiveCard, baeume, resolve],
  );
  const alleVorlagen = useMemo(() => [...eigeneVorlagen, ...EINGEBAUTE_VORLAGEN], [eigeneVorlagen]);
  const bildkartenBezuege = useMemo(() => {
    if (!aktiveCard) return [];
    const bildkarten = daten.dokumente
      .filter((d) => d.art === 'bildkarte')
      .map((d) => ({ id: d.id, titel: d.titel, daten: bildkartenDaten(d.daten) }));
    return bildkartenFuerKarte(bildkarten, (name) => resolve(name)?.id === aktiveCard.id);
  }, [aktiveCard, daten.dokumente, resolve]);

  // Taste E öffnet die angezeigte Karte zum Bearbeiten, N legt eine neue an
  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      const ziel = e.target as HTMLElement;
      if (ziel.closest('input, textarea, select, [contenteditable]') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'e' && aktiveCard) {
        e.preventDefault();
        setAnsicht({ art: 'bearbeiten', card: aktiveCard });
      }
      if (e.key === 'n' && welt && ansicht.art !== 'dok') {
        e.preventDefault();
        setNeueKarte({ ordner: aktiveCard?.ordner ?? '' });
      }
    };
    window.addEventListener('keydown', taste);
    return () => window.removeEventListener('keydown', taste);
  }, [aktiveCard, welt, ansicht.art]);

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

  const werkzeugAnlegen = (art: DokArt) => {
    if (art === 'beziehungsbaum') setBaumNeu({ ordner: neueKarte?.ordner ?? '' });
    if (art === 'bildkarte') void bildkarteAnlegen(neueKarte?.ordner ?? '');
    setNeueKarte(null);
  };

  const bildkarteAnlegen = async (ordner: string) => {
    try {
      const d = await api.dokumentSpeichern(welt, { art: 'bildkarte', titel: 'Neue Bildkarte', ordner, daten: neueBildkarte() });
      await ladeWelt(welt);
      setAnsicht({ art: 'dok', id: d.id, schluessel: d.id });
    } catch (e) {
      melde(e);
    }
  };

  const baumAnlegen = async (arten: Parameters<typeof neuerBaum>[0]) => {
    try {
      const d = await api.dokumentSpeichern(welt, {
        art: 'beziehungsbaum',
        titel: 'Neuer Beziehungsbaum',
        ordner: baumNeu?.ordner ?? '',
        daten: neuerBaum(arten),
      });
      setBaumNeu(null);
      await ladeWelt(welt);
      setAnsicht({ art: 'dok', id: d.id, schluessel: d.id });
    } catch (e) {
      melde(e);
    }
  };

  /** Speichert ein Werkzeug-Dokument, ohne die Ansicht neu aufzubauen. */
  const dokSpeichern = async (d: Dokument) => {
    try {
      const neu = await api.dokumentSpeichern(welt, d);
      setDaten((alt) => ({ ...alt, dokumente: [...alt.dokumente.filter((x) => x.id !== d.id), neu] }));
      if (neu.id !== d.id) setAnsicht((a) => (a.art === 'dok' && a.id === d.id ? { ...a, id: neu.id } : a));
    } catch (e) {
      melde(e);
      throw e;
    }
  };

  const dokLoeschen = async (d: Dokument) => {
    if (!confirm(`„${d.titel}“ in den Papierkorb der Welt verschieben?`)) return;
    try {
      await api.dokumentLoeschen(welt, d.id);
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
            aktivDokId={aktivesDok?.id}
            onOeffnen={(id) => setAnsicht({ art: 'card', id })}
            onDokOeffnen={(id) => setAnsicht({ art: 'dok', id, schluessel: id })}
            onNeuerBaum={(ordner = '') => setBaumNeu({ ordner })}
            onNeueCard={(ordner = '') => setNeueKarte({ ordner })}
            onNeuerOrdner={ordnerAnlegen}
          />
        ) : null}

        <main className={ansicht.art === 'dok' ? 'inhalt voll' : 'inhalt'}>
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
                <button className="typ-knopf" onClick={() => setBaumNeu({ ordner: '' })}>
                  <span className="gross">🌳</span>
                  Beziehungsbaum
                </button>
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
              baumBezuege={baumBezuege}
              onDokOeffnen={(id) => setAnsicht({ art: 'dok', id, schluessel: id })}
              bildkartenBezuege={bildkartenBezuege}
              onBildkarteOeffnen={(id, markId) => {
                bildkartenFokusSetzen(id, markId);
                setAnsicht({ art: 'dok', id, schluessel: id + '#' + markId });
              }}
            />
          )}
          {ansicht.art === 'dok' && !aktivesDok && welt && (
            <div className="leer">
              <p>Dieses Dokument gibt es nicht (mehr).</p>
            </div>
          )}
          {ansicht.art === 'dok' && aktivesDok?.art === 'beziehungsbaum' && (
            <Beziehungsbaum
              key={ansicht.schluessel}
              welt={welt}
              dokument={aktivesDok}
              cards={daten.cards}
              resolve={resolve}
              onSpeichern={dokSpeichern}
              onKarteOeffnen={(name) => oeffneName(name)}
              onLoeschen={() => dokLoeschen(aktivesDok)}
            />
          )}
          {ansicht.art === 'dok' && aktivesDok?.art === 'bildkarte' && (
            <Bildkarte
              key={ansicht.schluessel}
              welt={welt}
              dokument={aktivesDok}
              cards={daten.cards}
              resolve={resolve}
              onSpeichern={dokSpeichern}
              onKarteOeffnen={(name) => oeffneName(name)}
              onLoeschen={() => dokLoeschen(aktivesDok)}
              onFehler={melde}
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

      {neueKarte && (
        <NeueKarteDialog onWaehlen={neueCardAnlegen} onWerkzeug={werkzeugAnlegen} onSchliessen={() => setNeueKarte(null)} />
      )}
      {baumNeu && <BaumEinrichten onFertig={baumAnlegen} onSchliessen={() => setBaumNeu(null)} />}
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
