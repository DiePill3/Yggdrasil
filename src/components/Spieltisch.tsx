// Spieltisch: Oberfläche der eingeladenen Spieler unter #/spiel/<Welt>[/<Karten-ID>].
// Baut auf dem Wiki auf (Liste, Startseite, Karte im Lesemodus) und hat keine Bearbeitungsknöpfe.
// Was Spieler sehen dürfen, filtert der Server (server/spieler.mjs); die Spielleitung bekommt hier
// dieselbe Ansicht als Vorschau, gefiltert mit denselben Regeln im Browser.
import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import type { Zugang } from '../api';
import type { Card, Dokument } from '../types';
import { typInfo } from '../types';
import { buildBacklinks, buildIndex } from '../links';
import { typenAnwenden } from '../eigeneTypen';
import { wikiKarten, wikiName, wikiTrifft } from '../wiki';
import { spielHref } from '../spiel';
import DokVorschau from './DokVorschau';
import WikiKarte from './WikiKarte';
import { WikiListe, WikiStart } from './Wiki';
import '../styles/wiki.css';
import '../styles/spieltisch.css';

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

  useEffect(() => {
    document.title = `${welt} – Spieltisch`;
    window.scrollTo(0, 0);
  }, [welt, id]);

  const cards = useMemo(() => wikiKarten(alle ?? []), [alle]);
  const resolve = useMemo(() => buildIndex(cards), [cards]);
  const backlinks = useMemo(() => buildBacklinks(cards, resolve), [cards, resolve]);
  const name = useMemo(() => wikiName(alle ?? [], resolve), [alle, resolve]);
  const href = (c: Card) => spielHref(welt, c.id);
  const karte = id ? cards.find((c) => c.id === id) : undefined;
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
        <main className="wiki-inhalt">
          {fehler && <p className="wk-leer">{fehler}</p>}
          {!fehler && alle === null && <p className="wk-leer">Lade …</p>}
          {alle && !id && (
            <>
              {spieler && <p className="st-willkommen">Willkommen am Spieltisch, {zugang.name}!</p>}
              <WikiStart welt={welt} cards={cards} href={href} />
            </>
          )}
          {alle && id && !karte && <p className="wk-leer">Diesen Eintrag gibt es hier nicht.</p>}
          {karte && (
            <WikiKarte
              card={karte}
              resolve={resolve}
              backlinks={backlinks.get(karte.id) ?? []}
              href={href}
              bildUrl={(b) => api.bildUrl(welt, b)}
              dokumente={dokumente}
              Vorschau={DokVorschau}
              name={name}
            />
          )}
        </main>
      </div>
    </div>
  );
}
