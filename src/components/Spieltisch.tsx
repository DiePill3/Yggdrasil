// Spieltisch: Oberfläche der eingeladenen Spieler unter #/spiel/<Welt>[/<Karten-ID>].
// Baut auf dem Wiki auf (Liste, Startseite, Karte im Lesemodus) und hat keine Bearbeitungsknöpfe.
// Was Spieler sehen dürfen, filtert der Server (server/spieler.mjs); die Spielleitung bekommt hier
// dieselbe Ansicht als Vorschau, gefiltert mit denselben Regeln im Browser.
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import type { Zugang } from '../api';
import type { Card, Dokument } from '../types';
import { typInfo } from '../types';
import { buildBacklinks, buildIndex } from '../links';
import { typenAnwenden } from '../eigeneTypen';
import { wikiDokumente, wikiKarten, wikiName, wikiTrifft } from '../wiki';
import { spielHref } from '../spiel';
import DokVorschau from './DokVorschau';
import WikiKarte from './WikiKarte';
import { WikiListe, WikiStart } from './Wiki';
import ZoomFlaeche from './ZoomFlaeche';
import { Brotkrumen } from './Verschachtelt';
import '../styles/wiki.css';
import '../styles/bloecke.css';
import '../styles/spieltisch.css';

/** Adresse der gezeigten Karte: #/spiel/<Welt>/~karte (Karten-IDs beginnen nie mit „~“) */
const TISCH_ID = '~karte';
const ABFRAGE_MS = 3000;

export default function Spieltisch({ welt, id, zugang }: { welt: string; id: string; zugang: Zugang }) {
  const [alle, setAlle] = useState<Card[] | null>(null);
  const [dokumente, setDokumente] = useState<Dokument[]>([]);
  const [fehler, setFehler] = useState('');
  const [suche, setSuche] = useState('');
  const spieler = zugang.rolle === 'spieler';

  useEffect(() => {
    Promise.all([api.welt(welt), api.typen(welt)])
      .then(([d, t]) => {
        typenAnwenden(t);
        setAlle(d.cards);
        setDokumente((d.dokumente ?? []).filter((x) => !x.verborgen));
      })
      .catch((e) => setFehler(e instanceof Error ? e.message : String(e)));
  }, [welt]);

  // Gezeigte Karte (N3.b/c): alle paar Sekunden nachfragen, solange der Tab sichtbar ist (keine WebSockets).
  // Zeigt die Spielleitung eine neue Karte, springt der Spieltisch dorthin.
  const [tischRoh, setTisch] = useState<Dokument | null | undefined>(undefined);
  const zuletzt = useRef<{ json: string; id: string | null | undefined }>({ json: '', id: undefined });
  useEffect(() => {
    let aus = false;
    let uhr = 0;
    const holen = async () => {
      window.clearTimeout(uhr);
      if (document.visibilityState === 'visible') {
        try {
          const t = await api.tisch(welt);
          // In der Vorschau der Spielleitung zählt eine verborgene Karte wie nicht gezeigt (wie beim Server-Filter)
          const dok = t.dokument && !t.dokument.verborgen ? t.dokument : null; // gefiltert wird unten (tisch)
          const json = JSON.stringify(dok);
          if (!aus && json !== zuletzt.current.json) {
            const vorher = zuletzt.current.id;
            zuletzt.current = { json, id: dok?.id ?? null };
            setTisch(dok);
            if (vorher !== undefined && dok && dok.id !== vorher) location.hash = spielHref(welt, TISCH_ID);
          }
        } catch {
          /* nächster Versuch beim nächsten Takt */
        }
      }
      if (!aus) uhr = window.setTimeout(holen, ABFRAGE_MS);
    };
    void holen();
    const sichtbar = () => document.visibilityState === 'visible' && void holen();
    document.addEventListener('visibilitychange', sichtbar);
    return () => {
      aus = true;
      window.clearTimeout(uhr);
      document.removeEventListener('visibilitychange', sichtbar);
    };
  }, [welt]);

  useEffect(() => {
    document.title = `${welt} – Spieltisch`;
    window.scrollTo(0, 0);
  }, [welt, id]);

  const cards = useMemo(() => wikiKarten(alle ?? []), [alle]);
  const resolve = useMemo(() => buildIndex(cards), [cards]);
  const backlinks = useMemo(() => buildBacklinks(cards, resolve), [cards, resolve]);
  const name = useMemo(() => wikiName(alle ?? [], resolve), [alle, resolve]);
  // Spieler bekommen schon gefilterte Daten vom Server; für die Vorschau der Spielleitung filtert dieselbe Regel hier.
  const doks = useMemo(() => wikiDokumente(dokumente, alle ?? []), [dokumente, alle]);
  const tisch = useMemo(() => (tischRoh ? wikiDokumente([tischRoh], alle ?? [])[0] : tischRoh), [tischRoh, alle]);
  // Verschachtelte Karten (N6.e): Doppelklick auf Pin/Zone führt in freigegebene Ziel-Karten; Brotkrumen zurück
  const [innen, setInnen] = useState<{ id: string; x: number; y: number }[]>([]);
  useEffect(() => setInnen([]), [tisch?.id]);
  const innenDoks = innen.map((i) => doks.find((d) => d.id === i.id)).filter((d): d is Dokument => !!d);
  const gezeigt = innenDoks.length === innen.length ? (innenDoks.at(-1) ?? tisch) : tisch;
  const href = (c: Card) => spielHref(welt, c.id);
  const aufTisch = id === TISCH_ID;
  const karte = id && !aufTisch ? cards.find((c) => c.id === id) : undefined;
  const treffer = suche ? cards.filter((c) => wikiTrifft(c, suche)) : cards;
  // Der eigene Charakter als Karte; ein zugeordneter Charakterbogen (Dokument) folgt mit N4.
  const meinCharakter = zugang.charakter ? cards.find((c) => c.id === zugang.charakter) : undefined;

  async function abmelden() {
    try {
      await api.abmelden();
    } finally {
      location.reload();
    }
  }

  return (
    <div className="wiki spieltisch">
      <header className="wiki-kopf">
        <a className="wiki-name" href={spielHref(welt)}>
          🎲 {welt}
        </a>
        <span className="wiki-marke">{spieler ? 'Spieltisch' : 'Spieltisch · Vorschau der Spielleitung'}</span>
        {tisch && (
          <a className={`st-knopf st-tisch-knopf${aufTisch ? ' aktiv' : ''}`} href={spielHref(welt, TISCH_ID)} title={`Gezeigte Karte: ${tisch.titel}`}>
            🗺️ Gezeigte Karte
          </a>
        )}
        {meinCharakter && (
          <a className={`st-knopf${karte?.id === meinCharakter.id ? ' aktiv' : ''}`} href={href(meinCharakter)}>
            {typInfo(meinCharakter.meta.typ).icon} Mein Charakter
          </a>
        )}
        <input type="search" placeholder="Suchen …" value={suche} onChange={(e) => setSuche(e.target.value)} />
        {spieler && (
          <span className="st-wer">
            <span title="Angemeldet als">👤 {zugang.name}</span>
            <button className="st-knopf" onClick={abmelden} title="Auf diesem Gerät abmelden">
              Abmelden
            </button>
          </span>
        )}
      </header>
      {!spieler && (
        <div className="st-hinweis">
          So sehen eingeladene Spieler diese Welt: ohne verborgene Karten, GM-Abschnitte und verborgene Dokumente.
        </div>
      )}
      <div className="wiki-rumpf">
        <nav className="wiki-nav">
          {suche && <div className="wk-gruppe">{treffer.length} Treffer</div>}
          <WikiListe cards={treffer} href={href} aktivId={karte?.id} />
        </nav>
        <main className={'wiki-inhalt' + (aufTisch ? ' st-tisch-inhalt' : '')}>
          {fehler && <p className="wk-leer">{fehler}</p>}
          {!fehler && alle === null && <p className="wk-leer">Lade …</p>}
          {aufTisch &&
            (tisch ? (
              <section className="st-tisch">
                <h1>{gezeigt!.titel}</h1>
                <Brotkrumen
                  kette={innen.length && gezeigt !== tisch ? [tisch, ...innenDoks.slice(0, -1)] : []}
                  aktuell={gezeigt!.titel}
                  onOeffnen={(id) => setInnen((alt) => alt.slice(0, alt.findIndex((i) => i.id === id) + 1))}
                />
                <ZoomFlaeche
                  key={gezeigt!.id}
                  className={'st-tisch-flaeche' + (innen.length ? ' vk-hinein' : '')}
                  style={innen.length ? { transformOrigin: `${innen.at(-1)!.x}px ${innen.at(-1)!.y}px` } : undefined}
                >
                  <DokVorschau
                    dok={gezeigt!}
                    bildUrl={(b) => api.bildUrl(welt, b)}
                    name={name}
                    ziel={{
                      offen: (id) => doks.some((d) => d.id === id),
                      oeffnen: (id, e) => {
                        const r = e.currentTarget.closest('.zoom-flaeche')?.getBoundingClientRect();
                        setInnen((alt) => [...alt, { id, x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) }]);
                      },
                    }}
                  />
                </ZoomFlaeche>
              </section>
            ) : (
              <p className="wk-leer">{tisch === undefined ? 'Lade …' : 'Die Spielleitung zeigt gerade keine Karte.'}</p>
            ))}
          {alle && !id && (
            <>
              {spieler && <p className="st-willkommen">Willkommen am Spieltisch, {zugang.name}!</p>}
              {tisch && (
                <a className="st-tisch-hinweis" href={spielHref(welt, TISCH_ID)}>
                  🗺️ Die Spielleitung zeigt gerade: <b>{tisch.titel}</b>
                </a>
              )}
              <WikiStart welt={welt} cards={cards} href={href} />
            </>
          )}
          {alle && id && !aufTisch && !karte && <p className="wk-leer">Diesen Eintrag gibt es hier nicht.</p>}
          {karte && (
            <WikiKarte
              card={karte}
              resolve={resolve}
              backlinks={backlinks.get(karte.id) ?? []}
              href={href}
              bildUrl={(b) => api.bildUrl(welt, b)}
              dokumente={doks}
              Vorschau={DokVorschau}
              name={name}
            />
          )}
        </main>
      </div>
    </div>
  );
}
