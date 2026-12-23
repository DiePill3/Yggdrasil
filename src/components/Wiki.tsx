// Lesemodus für Mitspieler: #/wiki/<Welt>[/<Karten-ID>]. Keine Bearbeitungsknöpfe,
// keine verborgenen Karten, keine GM-Abschnitte.
import { weltName } from '../ich';
import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import type { Card, Dokument } from '../types';
import DokVorschau from './DokVorschau';
import { TYPEN, typInfo } from '../types';
import { buildBacklinks, buildIndex } from '../links';
import { typenAnwenden } from '../eigeneTypen';
import { wikiKarten, wikiName, wikiTrifft } from '../wiki';
import { wikiDokumente } from '../wikiDokumente';
import WikiKarte from './WikiKarte';
import { SRD_QUELLE, nutztSrd } from '../bibliothek/quelle';
import { gespielt, sitzungen } from '../sitzungen';
import { RueckblickFolge } from './Rueckblicke';
import GruppenWissen from './GruppenWissen';
import { KartenKontext } from '../kartenKontext';
import { useGesperrt } from '../recht';
import RechtLinks from './RechtLinks';
import WeltGesperrt from './WeltGesperrt';
import { usePalette } from '../befehle';
import '../styles/wiki.css';

// Befehlspalette (P30): sucht hier nur in den für Spieler gefilterten Karten
const Befehlspalette = lazy(() => import('./Befehlspalette'));

/** Wiki-Seiten der Sitzungszentrale (P7): Rückblicke als Seitenfolge und „Was die Gruppe weiß“ */
const RUECKBLICKE_ID = '~rueckblicke';
const WISSEN_ID = '~wissen';

/** Liste aller Karten, nach Ordnern gruppiert (Navigation und Export-Startseite). */
export function WikiListe({ cards, href, aktivId }: { cards: Card[]; href: (c: Card) => string; aktivId?: string }) {
  const gruppen = new Map<string, Card[]>();
  for (const c of [...cards].sort((a, b) => a.meta.titel.localeCompare(b.meta.titel, 'de')))
    gruppen.set(c.ordner, [...(gruppen.get(c.ordner) ?? []), c]);
  const ordner = [...gruppen.keys()].sort((a, b) => (!a ? -1 : !b ? 1 : a.localeCompare(b, 'de')));
  return (
    <>
      {ordner.map((o) => (
        <div key={o || '(oben)'} className="wk-ordner" data-ordner={o}>
          {o && <div className="wk-gruppe">{o.replace(/\//g, ' › ')}</div>}
          <ul className="wk-nav-liste">
            {gruppen.get(o)!.map((c) => (
              <li key={c.id} data-suche={[c.meta.titel, ...(c.meta.aliase ?? []), ...(c.meta.tags ?? [])].join(' ').toLowerCase()}>
                <a href={href(c)} className={c.id === aktivId ? 'aktiv' : undefined} title={c.meta.titel}>
                  <span className="icon">{typInfo(c.meta.typ).icon}</span>
                  {c.meta.titel}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}

/** Startseite: Karten nach Typ. */
export function WikiStart({ welt, cards, href }: { welt: string; cards: Card[]; href: (c: Card) => string }) {
  const typen = Object.keys(TYPEN).filter((t) => cards.some((c) => c.meta.typ === t));
  const unbekannt = cards.filter((c) => !(c.meta.typ in TYPEN));
  return (
    <div className="wk-start">
      <h1>{weltName(welt)}</h1>
      <p className="wk-leise">{cards.length} Einträge</p>
      <div className="wk-typen">
        {typen.map((t) => (
          <section key={t}>
            <h2>
              {typInfo(t).icon} {typInfo(t).label}
            </h2>
            <ul className="wk-nav-liste">
              {cards
                .filter((c) => c.meta.typ === t)
                .sort((a, b) => a.meta.titel.localeCompare(b.meta.titel, 'de'))
                .map((c) => (
                  <li key={c.id}>
                    <a href={href(c)}>{c.meta.titel}</a>
                  </li>
                ))}
            </ul>
          </section>
        ))}
        {unbekannt.length > 0 && (
          <section>
            <h2>📝 Sonstiges</h2>
            <ul className="wk-nav-liste">
              {unbekannt.map((c) => (
                <li key={c.id}>
                  <a href={href(c)}>{c.meta.titel}</a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

export default function Wiki(p: { welt: string; id: string }) {
  return useGesperrt(p.welt) ? <WeltGesperrt welt={p.welt} /> : <Lesemodus {...p} />;
}

function Lesemodus({ welt, id }: { welt: string; id: string }) {
  const [alle, setAlle] = useState<Card[] | null>(null);
  const [dokumente, setDokumente] = useState<Dokument[]>([]);
  const [fehler, setFehler] = useState('');
  const [suche, setSuche] = useState('');

  useEffect(() => {
    Promise.all([api.welt(welt), api.typen(welt)])
      .then(([d, t]) => {
        typenAnwenden(t);
        setAlle(d.cards);
        setDokumente(d.dokumente ?? []);
      })
      .catch((e) => setFehler(e instanceof Error ? e.message : String(e)));
  }, [welt]);

  useEffect(() => {
    document.title = `${weltName(welt)} – Wiki`;
    window.scrollTo(0, 0);
  }, [welt, id]);

  const cards = useMemo(() => wikiKarten(alle ?? []), [alle]);
  const resolve = useMemo(() => buildIndex(cards), [cards]);
  const backlinks = useMemo(() => buildBacklinks(cards, resolve), [cards, resolve]);
  const name = useMemo(() => wikiName(alle ?? [], resolve), [alle, resolve]);
  const doks = useMemo(() => wikiDokumente(dokumente, alle ?? []), [dokumente, alle]);
  const href = (c: Card) => `#/wiki/${encodeURIComponent(welt)}/${c.id.split('/').map(encodeURIComponent).join('/')}`;
  const karte = id ? cards.find((c) => c.id === id) : undefined;
  const rueckblicke = useMemo(() => sitzungen(cards).filter(gespielt), [cards]);
  const seiteHref = (sid: string) => `#/wiki/${encodeURIComponent(welt)}/${sid}`;
  const sonder = id === RUECKBLICKE_ID || id === WISSEN_ID;
  const [palette, setPalette] = usePalette(!!alle);
  const gehe = (ziel: string) => () => void (location.hash = ziel);
  const treffer = suche ? cards.filter((c) => wikiTrifft(c, suche)) : cards;

  return (
    <KartenKontext.Provider value={cards}>
    <div className="wiki">
      <header className="wiki-kopf">
        <a className="wiki-name" href={`#/wiki/${encodeURIComponent(welt)}`}>
          📖 {weltName(welt)}
        </a>
        <span className="wiki-marke">Wiki · Lesemodus</span>
        {rueckblicke.length > 0 && <a href={seiteHref(RUECKBLICKE_ID)}>📖 Rückblicke</a>}
        <a href={seiteHref(WISSEN_ID)}>🧠 Was die Gruppe weiß</a>
        <input type="search" placeholder="Im Wiki suchen …" value={suche} onChange={(e) => setSuche(e.target.value)} />
        <button onClick={() => setPalette(true)} title="Einträge und Seiten suchen (Strg+K)" aria-label="Einträge und Seiten suchen" aria-haspopup="dialog">
          🔎
        </button>
      </header>
      <div className="wiki-rumpf">
        <nav className="wiki-nav">
          {suche && <div className="wk-gruppe">{treffer.length} Treffer</div>}
          <WikiListe cards={treffer} href={href} aktivId={karte?.id} />
          <RechtLinks ziel={karte ? { welt, art: 'karte', id: karte.id, titel: karte.meta.titel } : { welt, titel: weltName(welt) }} />
        </nav>
        <main className="wiki-inhalt">
          {fehler && <p className="wk-leer">{fehler}</p>}
          {!fehler && alle === null && <p className="wk-leer">Lade …</p>}
          {alle && !id && <WikiStart welt={welt} cards={cards} href={href} />}
          {alle && id === RUECKBLICKE_ID && (
            <RueckblickFolge
              liste={rueckblicke}
              resolve={resolve}
              href={href}
              bildUrl={(b) => api.bildUrl(welt, b)}
              dokumente={doks}
              Vorschau={DokVorschau}
              name={name}
            />
          )}
          {alle && id === WISSEN_ID && <GruppenWissen cards={cards} resolve={resolve} href={href} />}
          {alle && id && !sonder && !karte && <p className="wk-leer">Diesen Eintrag gibt es im Wiki nicht.</p>}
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
          <SrdFuss cards={cards} />
        </main>
      </div>
      {palette && (
        <Suspense fallback={null}>
          <Befehlspalette
            spieler
            cards={cards}
            befehle={[
              { id: 'start', icon: '🏠', label: 'Start', worte: 'Übersicht', tu: gehe(`#/wiki/${encodeURIComponent(welt)}`) },
              ...(rueckblicke.length ? [{ id: 'buch', icon: '📖', label: 'Rückblicke', worte: 'Sitzungen', tu: gehe(seiteHref(RUECKBLICKE_ID)) }] : []),
              { id: 'wissen', icon: '🧠', label: 'Was die Gruppe weiß', worte: 'freigegeben', tu: gehe(seiteHref(WISSEN_ID)) },
            ]}
            onKarte={(kid) => (location.hash = href(cards.find((c) => c.id === kid)!))}
            onSchliessen={() => setPalette(false)}
          />
        </Suspense>
      )}
    </div>
    </KartenKontext.Provider>
  );
}

/** Quellenangabe (CC BY 4.0), sobald Karten aus der Bibliothek (P13) stammen */
export function SrdFuss({ cards }: { cards: Card[] }) {
  return nutztSrd(cards) ? <footer className="wk-quelle">{SRD_QUELLE}</footer> : null;
}
