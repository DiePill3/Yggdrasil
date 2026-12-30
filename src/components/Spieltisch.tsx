// Spieltisch: Oberfläche der eingeladenen Spieler unter #/spiel/<Welt>[/<Karten-ID>].
// Baut auf dem Wiki auf (Liste, Startseite, Karte im Lesemodus) und hat keine Bearbeitungsknöpfe.
// Was Spieler sehen dürfen, filtert der Server (server/spieler.mjs); die Spielleitung bekommt hier
// dieselbe Ansicht als Vorschau, gefiltert mit denselben Regeln im Browser.
import { weltName } from '../ich';
import { Suspense, lazy, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import type { Zugang } from '../api';
import type { Card, Dokument } from '../types';
import type { GefechtsDaten } from '../gefechtskarte';
import { typInfo } from '../types';
import { buildBacklinks, buildIndex } from '../links';
import { typenAnwenden } from '../eigeneTypen';
import { wikiKarten, wikiName, wikiTrifft } from '../wiki';
import { wikiDokumente } from '../wikiDokumente';
import { besitzVon, spielHref } from '../spiel';
import { useLive, useLiveAbfrage } from '../live';
import { herholenVormerken } from './Zeigen';
import { gespielt, sitzungen } from '../sitzungen';
import { zielUmleitungSetzen, zielVormerken } from '../zielmodus';
import DokVorschau from './DokVorschau';
import WikiKarte from './WikiKarte';
import { SrdFuss, WikiListe, WikiStart } from './Wiki';
import ZoomFlaeche from './ZoomFlaeche';
import { Brotkrumen } from './Verschachtelt';
import { KartenKontext } from '../kartenKontext';
import { istQuest } from '../quests.mjs';
import { useMobil, useTastaturAbstand } from '../mobil';
import { MobilBlatt, MobilReiter } from './MobilLeiste';
import type { MobilBlattArt } from './MobilLeiste';
import '../styles/wiki.css';
import '../styles/bloecke.css';
import '../styles/spieltisch.css';
import { fehlerMelden } from '../meldungen';
import { useGesperrt } from '../recht';
import type { MeldeZiel } from '../recht';
import RechtLinks from './RechtLinks';
import { hilfeBefehle, usePalette } from '../befehle';
import { FERTIG, HilfeBereit, hilfeMerken, useHilfeStand } from '../hilfe';
import type { HilfeArt } from '../hilfe';
import '../styles/hilfe.css';
import type { Befehl } from '../befehle';

const WeltGesperrt = lazy(() => import('./WeltGesperrt'));
// Befehlspalette (P30): sucht hier nur in den für Spieler gefilterten Karten
const Befehlspalette = lazy(() => import('./Befehlspalette'));
// Einführung (P34)
const Fuehrung = lazy(() => import('./Fuehrung'));
const HilfeDialog = lazy(() => import('./HilfeDialog'));
const Charakterbogen5e = lazy(() => import('./Charakterbogen5e'));
const Wuerfel = lazy(() => import('./Wuerfel'));
const Musik = lazy(() => import('./Musik'));
// Gruppenkasse (P16): 💰 neben 🎵 und 🎲
const GruppeKnopf = lazy(() => import('./GruppeKnopf'));
// Gezeigte Karte in der Darstellung des Editors (N11), nur zum Ansehen
const Kartenmaler = lazy(() => import('./Kartenmaler'));
const Bildkarte = lazy(() => import('./Bildkarte'));
const Gefechtskarte = lazy(() => import('./Gefechtskarte'));
/** Geräusche der gezeigten Gefechtskarte (P31), auch während der Bogen offen ist */
const KartenKlang = lazy(() => import('./GefechtsGeraeusche').then((m) => ({ default: m.KartenKlang })));
// Sitzungszentrale (P7): Rückblick-Buch und „Was die Gruppe weiß“
const Rueckblickbuch = lazy(() => import('./Rueckblicke'));
const GruppenWissen = lazy(() => import('./GruppenWissen'));
// Questboard (P17): Brett mit den freigegebenen Quests, Spieler setzen Notiz und Stern
const QuestBrett = lazy(() => import('./Questboard').then((m) => ({ default: m.Brett })));
const nichts = async () => {};

/** Adresse der gezeigten Karte: #/spiel/<Welt>/~karte (Karten-IDs beginnen nie mit „~“) */
const TISCH_ID = '~karte';
/** Adresse des eigenen Charakterbogens (N4): #/spiel/<Welt>/~bogen */
const BOGEN_ID = '~bogen';
/** Rückblick-Buch (P7): #/spiel/<Welt>/~buch, „Was die Gruppe weiß“: ~wissen */
const BUCH_ID = '~buch';
const WISSEN_ID = '~wissen';
/** Questboard (P17): #/spiel/<Welt>/~quests */
const QUESTS_ID = '~quests';

const anzahlVon = (c: Card) => Number((c.meta.eigenschaften ?? []).find((e) => e.name === 'Anzahl')?.wert) || 1;

/** Gegenstände mit „Besitzer“ = eigener Charakter (N4.c); das Freitext-Inventar im Bogen bleibt daneben bestehen. */
function MeinBesitz({ karten, href }: { karten: Card[]; href: (c: Card) => string }) {
  if (!karten.length) return null;
  return (
    <section className="st-besitz">
      <h2>🗝️ Gegenstände im Besitz</h2>
      <div className="wk-chips">
        {karten.map((c) => (
          <a key={c.id} className="wk-chip wk-link" href={href(c)}>
            {typInfo(c.meta.typ).icon} {c.meta.titel}
            {c.meta.untertyp ? <span className="st-besitz-art"> · {c.meta.untertyp}</span> : null}
            {anzahlVon(c) > 1 ? <b> ×{anzahlVon(c)}</b> : null}
          </a>
        ))}
      </div>
    </section>
  );
}

/** Sperrt der Betreiber die Welt (P29), endet alles darunter samt Live-Verbindung, auch mitten im Spiel */
export default function Spieltisch(p: { welt: string; id: string; zugang: Zugang }) {
  return useGesperrt(p.welt) ? (
    <Suspense fallback={null}>
      <WeltGesperrt welt={p.welt} />
    </Suspense>
  ) : (
    <Tisch {...p} />
  );
}

function Tisch({ welt, id, zugang }: { welt: string; id: string; zugang: Zugang }) {
  const [alle, setAlle] = useState<Card[] | null>(null);
  const [dokumente, setDokumente] = useState<Dokument[]>([]);
  const [fehler, setFehler] = useState('');
  const [suche, setSuche] = useState('');
  const spieler = zugang.rolle === 'spieler';
  /** Zähler: nach „Gegenstand aus der Bibliothek“ die Welt neu laden (P13) */
  const [stand, setStand] = useState(0);
  // Eigener 5e-Bogen (N4.a/b): nur Spieler; der Server sucht ihn über die Zuordnung im Spieler-Dialog
  const [bogen, setBogen] = useState<Dokument | null | undefined>(spieler ? undefined : null);
  useEffect(() => {
    if (spieler) api.meinBogen(welt).then((r) => setBogen(r.bogen), () => setBogen(null));
  }, [welt, spieler]);
  // Den eigenen Bogen ändert auch der Server (TP aus Wurfkarten P6 bzw. der Kampfleiste P2): neu holen
  useLiveAbfrage(
    welt,
    () => api.meinBogen(welt).then((r) => r.bogen && setBogen(r.bogen)),
    (e) => e.art === 'dokument' && !!bogen && (e.id ?? e.alt) === bogen.id,
    { aktiv: spieler && !!bogen, nurLive: true },
  );

  // Welt laden; Änderungen der Spielleitung (Live-Abgleich P1) laden sie neu – für Spieler gefiltert vom Server
  const weltGeladen = useRef(false);
  useEffect(() => {
    weltGeladen.current = false;
  }, [welt]);
  useLiveAbfrage(
    welt,
    () =>
      Promise.all([api.welt(welt), api.typen(welt)])
        .then(([d, t]) => {
          typenAnwenden(t);
          setAlle(d.cards);
          setDokumente((d.dokumente ?? []).filter((x) => !x.verborgen));
          weltGeladen.current = true;
        })
        .catch((e) => {
          if (!weltGeladen.current) setFehler(e instanceof Error ? e.message : String(e));
        }),
    // Speichert die Spielleitung die gezeigte Karte (Figuren ziehen), reicht es, den Tisch neu zu holen (unten)
    (e) => e.art === 'karte' || e.art === 'welt' || (e.art === 'dokument' && (e.id ?? e.alt) !== zuletzt.current.id),
    { nurLive: true },
  );
  // Eigene Anlage aus der Bibliothek (P13): das eigene Ereignis kommt in diesem Tab nicht an, also selbst neu laden
  useEffect(() => {
    if (!stand) return;
    Promise.all([api.welt(welt), api.typen(welt)])
      .then(([d, t]) => {
        typenAnwenden(t);
        setAlle(d.cards);
        setDokumente((d.dokumente ?? []).filter((x) => !x.verborgen));
      })
      .catch(fehlerMelden('Die Welt konnte nicht geladen werden'));
  }, [welt, stand]);

  // Gezeigte Karte (N3.b/c): neu holen bei Ereignissen des Live-Abgleichs (P1), ohne Verbindung alle 3 s.
  // Zeigt die Spielleitung eine neue Karte, springt der Spieltisch dorthin.
  const [tischRoh, setTisch] = useState<Dokument | null | undefined>(undefined);
  const zuletzt = useRef<{ json: string; id: string | null | undefined }>({ json: '', id: undefined });
  useEffect(() => {
    zuletzt.current = { json: '', id: undefined };
  }, [welt]);
  const tischHolen = async () => {
    const t = await api.tisch(welt);
    // In der Vorschau der Spielleitung zählt eine verborgene Karte wie nicht gezeigt (wie beim Server-Filter)
    const dok = t.dokument && !t.dokument.verborgen ? t.dokument : null; // gefiltert wird unten (tisch)
    const json = JSON.stringify(dok);
    if (json !== zuletzt.current.json) {
      const vorher = zuletzt.current.id;
      zuletzt.current = { json, id: dok?.id ?? null };
      setTisch(dok);
      if (vorher !== undefined && dok && dok.id !== vorher) location.hash = spielHref(welt, TISCH_ID);
    }
  };
  /** Nach eigenen Aktionen auf der Karte (P24): in jedem Fall den Stand des Servers zeigen, auch wenn er gleich blieb */
  const tischErneuern = () => {
    zuletzt.current = { ...zuletzt.current, json: '' };
    void tischHolen().catch(() => {});
  };
  useLiveAbfrage(
    welt,
    tischHolen,
    (e) =>
      e.art === 'tisch' ||
      e.art === 'welt' ||
      (e.art === 'figur' && e.dok === zuletzt.current.id) ||
      (e.art === 'dokument' && !!zuletzt.current.id && (e.id === zuletzt.current.id || e.alt === zuletzt.current.id)),
  );

  useEffect(() => {
    document.title = `${weltName(welt)} – Spieltisch`;
    window.scrollTo(0, 0);
  }, [welt, id]);

  const cards = useMemo(() => wikiKarten(alle ?? []), [alle]);
  const resolve = useMemo(() => buildIndex(cards), [cards]);
  const backlinks = useMemo(() => buildBacklinks(cards, resolve), [cards, resolve]);
  const name = useMemo(() => wikiName(alle ?? [], resolve), [alle, resolve]);
  // Spieler bekommen schon gefilterte Daten vom Server; für die Vorschau der Spielleitung filtert dieselbe Regel hier.
  const doks = useMemo(() => wikiDokumente(dokumente, alle ?? []), [dokumente, alle]);
  const tisch = useMemo(() => (tischRoh ? wikiDokumente([tischRoh], alle ?? [], dokumente, true)[0] : tischRoh), [tischRoh, alle, dokumente]);
  // Verschachtelte Karten (N6.e): Doppelklick auf Pin/Zone führt in freigegebene Ziel-Karten; Brotkrumen zurück
  const [innen, setInnen] = useState<{ id: string; x: number; y: number }[]>([]);
  useEffect(() => setInnen([]), [tisch?.id]);
  // Gruppenmarker (P35): Die Spielleitung zieht ihn auch hier, Spieler nur, wo sie es erlaubt hat
  const gruppeZiehen = !spieler || !!(tisch?.daten as { gruppe?: { frei?: boolean } } | null)?.gruppe?.frei;
  // Zielmodus (P15): 🎲 im eigenen Bogen springt zur gezeigten Gefechtskarte, wenn dort die eigene Figur steht
  const eigeneFigurAufTisch =
    spieler &&
    tisch?.art === 'gefechtskarte' &&
    Array.isArray((tisch.daten as { figuren?: unknown })?.figuren) &&
    ((tisch.daten as { figuren: { spieler?: string }[] }).figuren ?? []).some((f) => f?.spieler === zugang.id);
  useEffect(() => {
    if (!eigeneFigurAufTisch) return;
    zielUmleitungSetzen((a) => {
      zielVormerken(a);
      location.hash = spielHref(welt, TISCH_ID);
      return true;
    });
    return () => zielUmleitungSetzen(null);
  }, [eigeneFigurAufTisch, welt]);
  const innenDoks = innen.map((i) => doks.find((d) => d.id === i.id)).filter((d): d is Dokument => !!d);
  const gezeigt = innenDoks.length === innen.length ? (innenDoks.at(-1) ?? tisch) : tisch;
  const href = (c: Card) => spielHref(welt, c.id);
  const aufTisch = id === TISCH_ID;
  /** Pin mit sichtbarer Karte (N11.d): Doppelklick öffnet sie hier im Spieltisch */
  const karteOeffnen = (n: string) => {
    const c = resolve(n);
    if (c) location.hash = href(c);
  };
  // Hineingehen aus dem Editor: den Übergang zeichnet das Werkzeug selbst (vk-hinein)
  const zielOeffnen = (id: string) => setInnen((alt) => [...alt, { id, x: 0, y: 0 }]);
  const aufBogen = id === BOGEN_ID;
  // „Alle hierher“ (P5): Spieler springen auf die Karte der Spielleitung, falls sie sie sehen dürfen (der Server
  // schickt es nur dann). Ist die Karte schon offen, richtet sie den Ausschnitt selbst aus (Zeigen.tsx).
  useLive(welt, (e) => {
    if (!spieler || e.art !== 'herholen' || !e.dok || !tisch) return;
    if (aufTisch && gezeigt?.id === e.dok) return;
    const ziel = e.dok === tisch.id ? null : doks.find((d) => d.id === e.dok);
    if (ziel === undefined) return;
    if (ziel && !['kartenmaler', 'bildkarte', 'gefechtskarte'].includes(ziel.art)) return;
    herholenVormerken(e);
    setInnen(ziel ? [{ id: ziel.id, x: 0, y: 0 }] : []);
    if (!aufTisch) location.hash = spielHref(welt, TISCH_ID);
  });
  const aufBuch = id === BUCH_ID;
  const aufWissen = id === WISSEN_ID;
  const aufQuests = id === QUESTS_ID;
  const sonder = aufTisch || aufBogen || aufBuch || aufWissen || aufQuests;
  const questsDa = cards.some((c) => istQuest(c.meta));
  const karte = id && !sonder ? cards.find((c) => c.id === id) : undefined;
  const rueckblicke = useMemo(() => sitzungen(cards).filter(gespielt), [cards]);
  const treffer = suche ? cards.filter((c) => wikiTrifft(c, suche)) : cards;
  // Der eigene Charakter als Karte: direkt zugeordnet oder über das Feld „Karte“ des zugeordneten Bogens
  const bogenKarte = bogen && typeof bogen.daten === 'object' ? String((bogen.daten as { karte?: unknown }).karte ?? '').trim() : '';
  const meinCharakter =
    (zugang.charakter ? cards.find((c) => c.id === zugang.charakter) : undefined) ?? (bogenKarte ? resolve(bogenKarte) : undefined);
  const besitz = useMemo(() => (meinCharakter ? besitzVon(meinCharakter, cards, resolve) : []), [meinCharakter, cards, resolve]);

  // Mobilansicht (P19): Reiter unten, Würfeln/Protokoll/Musik/Gruppe/Mehr als Blatt darüber
  const mobil = useMobil();
  const [blatt, setBlatt] = useState<MobilBlattArt>(null);
  const [neueWuerfe, setNeueWuerfe] = useState(0);
  useEffect(() => setBlatt(null), [id]);
  useEffect(() => {
    if (!mobil) setBlatt(null);
  }, [mobil]);
  useTastaturAbstand(mobil);
  const blattUm = (b: MobilBlattArt) => setBlatt((alt) => (alt === b ? null : b));
  // Einführung (P34): angeboten nur Spielern, als Zeile unter der Kopfzeile, die nichts verdeckt
  const [hilfe, setHilfe] = useState<HilfeArt>(null);
  const hilfeBereit = useContext(HilfeBereit);
  const gesehen = useHilfeStand().spieler;
  const fuehren = () => {
    setHilfe('fuehrung');
    setBlatt(null);
    // Die Schritte zu Figur und Sicht gibt es nur auf der Karte
    if (eigeneFigurAufTisch && !aufTisch) location.hash = spielHref(welt, TISCH_ID);
  };
  const mitSicht = aufTisch && gezeigt?.art === 'gefechtskarte' && (gezeigt.daten as Partial<GefechtsDaten>)?.sicht === true;
  const reiter = [
    { id: 'karte', hilfe: 'tisch-karte', icon: '🗺️', name: 'Karte', href: spielHref(welt, TISCH_ID), aktiv: aufTisch && !blatt, onTippen: () => setBlatt(null) },
    { id: 'bogen', hilfe: bogen ? 'bogen' : undefined, icon: '🧙', name: 'Bogen', href: spielHref(welt, BOGEN_ID), aktiv: aufBogen && !blatt, onTippen: () => setBlatt(null) },
    { id: 'wuerfeln', hilfe: 'wuerfeln', icon: '🎲', name: 'Würfeln', aktiv: blatt === 'wuerfeln', onTippen: () => blattUm('wuerfeln') },
    { id: 'protokoll', icon: '📜', name: 'Protokoll', aktiv: blatt === 'protokoll', zahl: neueWuerfe, onTippen: () => blattUm('protokoll') },
    { id: 'mehr', icon: '☰', name: 'Mehr', aktiv: blatt === 'mehr' || blatt === 'musik' || blatt === 'gruppe', onTippen: () => blattUm('mehr') },
  ];
  const mehrLink = (h: string, text: string, aktiv = false) => (
    <a className={'mobil-mehr-knopf' + (aktiv ? ' aktiv' : '')} href={h} onClick={() => setBlatt(null)}>
      {text}
    </a>
  );

  const meldeZiel: MeldeZiel =
    aufTisch && gezeigt
      ? { welt, art: 'dokument', id: gezeigt.id, titel: gezeigt.titel }
      : karte
        ? { welt, art: 'karte', id: karte.id, titel: karte.meta.titel }
        : { welt, titel: weltName(welt) };

  const [palette, setPalette] = usePalette(!!alle);
  const gehe = (ziel: string) => () => void (location.hash = spielHref(welt, ziel));
  const befehle = (): Befehl[] => [
    ...(tisch ? [{ id: 'karte', icon: '🗺️', label: 'Gezeigte Karte', worte: tisch.titel, tu: gehe(TISCH_ID) }] : []),
    ...(bogen ? [{ id: 'bogen', icon: '🧙', label: 'Mein Bogen', worte: 'Charakterbogen', tu: gehe(BOGEN_ID) }] : []),
    ...(meinCharakter ? [{ id: 'charakter', icon: typInfo(meinCharakter.meta.typ).icon, label: 'Mein Charakter', tu: gehe(meinCharakter.id) }] : []),
    { id: 'start', icon: '🏠', label: 'Start', worte: 'Übersicht', tu: gehe('') },
    ...(questsDa ? [{ id: 'quests', icon: '🧭', label: 'Quests', worte: 'Aufträge Questboard', tu: gehe(QUESTS_ID) }] : []),
    ...(rueckblicke.length ? [{ id: 'buch', icon: '📖', label: 'Rückblicke', worte: 'Sitzungen', tu: gehe(BUCH_ID) }] : []),
    { id: 'wissen', icon: '🧠', label: 'Was wir wissen', worte: 'freigegeben', tu: gehe(WISSEN_ID) },
    ...hilfeBefehle((was) => (was === 'fuehrung' ? fuehren() : setHilfe(was))),
  ];

  async function abmelden() {
    try {
      await api.abmelden();
    } finally {
      location.reload();
    }
  }

  return (
    <KartenKontext.Provider value={cards}>
    <div className={'wiki spieltisch' + (mobil ? ' st-mobil' : '')}>
      <header className="wiki-kopf">
        <a className="wiki-name" href={spielHref(welt)}>
          🎲 {weltName(welt)}
        </a>
        <span className="wiki-marke">{spieler ? 'Spieltisch' : 'Spieltisch · Vorschau der Spielleitung'}</span>
        {tisch && (
          <a data-hilfe="tisch-karte" className={`st-knopf st-tisch-knopf${aufTisch ? ' aktiv' : ''}`} href={spielHref(welt, TISCH_ID)} title={`Gezeigte Karte: ${tisch.titel}`}>
            🗺️ Gezeigte Karte
          </a>
        )}
        {meinCharakter && (
          <a className={`st-knopf${karte?.id === meinCharakter.id ? ' aktiv' : ''}`} href={href(meinCharakter)}>
            {typInfo(meinCharakter.meta.typ).icon} Mein Charakter
          </a>
        )}
        {bogen && (
          <a data-hilfe="bogen" className={`st-knopf${aufBogen ? ' aktiv' : ''}`} href={spielHref(welt, BOGEN_ID)} title={`Charakterbogen: ${bogen.titel}`}>
            🧙 Mein Bogen
          </a>
        )}
        {rueckblicke.length > 0 && (
          <a className={`st-knopf${aufBuch ? ' aktiv' : ''}`} href={spielHref(welt, BUCH_ID)} title="Rückblicke der gespielten Sitzungen">
            📖 Rückblicke
          </a>
        )}
        <a className={`st-knopf${aufWissen ? ' aktiv' : ''}`} href={spielHref(welt, WISSEN_ID)} title="Freigegebene Karten nach Sitzung">
          🧠 Was wir wissen
        </a>
        {questsDa && (
          <a className={`st-knopf${aufQuests ? ' aktiv' : ''}`} href={spielHref(welt, QUESTS_ID)} title="Aufträge der Gruppe als Brett">
            🧭 Quests
          </a>
        )}
        <input type="search" placeholder="Suchen …" value={suche} onChange={(e) => setSuche(e.target.value)} />
        <button className="st-knopf" onClick={() => setPalette(true)} title="Einträge und Seiten suchen (Strg+K)" aria-label="Einträge und Seiten suchen" aria-haspopup="dialog">
          🔎
        </button>
        <button data-hilfe="hilfe" className="st-knopf hi-knopf" onClick={() => setHilfe('uebersicht')} title="Hilfe: Einführung und Tasten" aria-label="Hilfe" aria-haspopup="dialog">
          ?
        </button>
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
      {spieler && hilfeBereit && gesehen !== FERTIG && hilfe !== 'fuehrung' && (
        <div className="st-hinweis hi-angebot">
          <span>Neu am Spieltisch?</span>
          <button className="st-knopf" onClick={fuehren}>
            Kurz zeigen
          </button>
          <button className="st-knopf" onClick={() => hilfeMerken({ spieler: FERTIG })} title="Nicht mehr anbieten" aria-label="Einführung nicht mehr anbieten">
            ✕
          </button>
        </div>
      )}
      <div className="wiki-rumpf">
        <nav className="wiki-nav">
          {suche && <div className="wk-gruppe">{treffer.length} Treffer</div>}
          <WikiListe cards={treffer} href={href} aktivId={karte?.id} />
          <RechtLinks ziel={meldeZiel} />
        </nav>
        <main className={'wiki-inhalt' + (aufTisch || aufQuests ? ' st-tisch-inhalt' : aufBogen ? ' st-bogen-inhalt' : '')}>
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
                {gezeigt!.art === 'kartenmaler' || gezeigt!.art === 'bildkarte' || gezeigt!.art === 'gefechtskarte' ? (
                  <div className="st-werkzeug" data-hilfe={mitSicht ? 'sicht' : undefined}>
                    <Suspense fallback={<p className="wk-leer">Lade …</p>}>
                      {gezeigt!.art === 'kartenmaler' ? (
                        <Kartenmaler
                          key={gezeigt!.id}
                          nurLesen
                          gruppeZiehen={gruppeZiehen}
                          welt={welt}
                          dokument={gezeigt!}
                          cards={cards}
                          resolve={resolve}
                          dokumente={doks}
                          onSpeichern={nichts}
                          onLoeschen={nichts}
                          onKarteOeffnen={karteOeffnen}
                          onDokOeffnen={zielOeffnen}
                        />
                      ) : gezeigt!.art === 'gefechtskarte' ? (
                        <Gefechtskarte
                          key={gezeigt!.id}
                          nurLesen
                          dokumente={bogen ? [...doks, bogen] : doks}
                          spielerId={spieler ? zugang.id : undefined}
                          onZug={
                            spieler && gezeigt!.id === tisch.id
                              ? (z) => void api.figurZiehen(welt, { dok: tisch.id, ...z }).catch(fehlerMelden('Zug nicht übernommen')).finally(tischErneuern)
                              : undefined
                          }
                          onNeuLaden={spieler && gezeigt!.id === tisch.id ? tischErneuern : undefined}
                          welt={welt}
                          dokument={gezeigt!}
                          cards={cards}
                          resolve={resolve}
                          onSpeichern={nichts}
                          onLoeschen={nichts}
                          onFehler={fehlerMelden('Nicht möglich')}
                          onKarteOeffnen={karteOeffnen}
                        />
                      ) : (
                        <Bildkarte
                          key={gezeigt!.id}
                          nurLesen
                          gruppeZiehen={gruppeZiehen}
                          welt={welt}
                          dokument={gezeigt!}
                          cards={cards}
                          resolve={resolve}
                          dokumente={doks}
                          onSpeichern={nichts}
                          onLoeschen={nichts}
                          onFehler={fehlerMelden('Nicht möglich')}
                          onKarteOeffnen={karteOeffnen}
                          onDokOeffnen={zielOeffnen}
                        />
                      )}
                    </Suspense>
                  </div>
                ) : (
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
                )}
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
          {aufBogen &&
            (bogen && alle ? (
              <>
                <Suspense fallback={<p className="wk-leer">Lade …</p>}>
                  <Charakterbogen5e
                    key={bogen.id}
                    welt={welt}
                    dokument={bogen}
                    cards={cards}
                    resolve={resolve}
                    spieler
                    onGegenstandAngelegt={() => setStand((n) => n + 1)}
                    onSpeichern={async (d) => void (await api.dokumentSpeichern(welt, d))}
                    onKarteOeffnen={(n) => {
                      const c = resolve(n);
                      if (c) location.hash = href(c);
                    }}
                  />
                </Suspense>
              </>
            ) : (
              <p className="wk-leer">
                {bogen === undefined || !alle
                  ? 'Lade …'
                  : spieler
                    ? 'Dir ist kein Charakterbogen zugeordnet.'
                    : 'Den eigenen Charakterbogen sehen nur Spieler; zuordnen im Spieler-Dialog.'}
              </p>
            ))}
          {alle && (aufBuch || aufWissen) && (
            <Suspense fallback={<p className="wk-leer">Lade …</p>}>
              {aufBuch ? (
                <Rueckblickbuch
                  welt={welt}
                  liste={rueckblicke}
                  resolve={resolve}
                  href={href}
                  bildUrl={(b) => api.bildUrl(welt, b)}
                  dokumente={doks}
                  Vorschau={DokVorschau}
                  name={name}
                />
              ) : (
                <GruppenWissen cards={cards} resolve={resolve} href={href} />
              )}
            </Suspense>
          )}
          {alle && aufQuests && (
            <Suspense fallback={<p className="wk-leer">Lade …</p>}>
              <h1 className="st-quests-titel">🧭 Questboard</h1>
              <QuestBrett
                welt={welt}
                cards={cards}
                rolle={spieler ? 'spieler' : 'vorschau'}
                link={(n) => {
                  const c = resolve(n);
                  return c ? (
                    <a className="wk-chip wk-link" href={href(c)}>
                      {typInfo(c.meta.typ).icon} {n}
                    </a>
                  ) : (
                    <span className="wk-chip">{n}</span>
                  );
                }}
                onOeffnen={(c) => (location.hash = href(c))}
              />
            </Suspense>
          )}
          {alle && id && !sonder && !karte && <p className="wk-leer">Diesen Eintrag gibt es hier nicht.</p>}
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
          {karte && karte.id === meinCharakter?.id && <MeinBesitz karten={besitz} href={href} />}
          {!aufTisch && <SrdFuss cards={cards} />}
        </main>
      </div>
      {mobil && blatt === 'mehr' && (
        <MobilBlatt titel="Mehr" onZu={() => setBlatt(null)}>
          <div className="mobil-mehr-gitter">
            {mehrLink(spielHref(welt), '🏠 Start', !id)}
            <button
              type="button"
              className="mobil-mehr-knopf"
              onClick={() => {
                setBlatt(null);
                setPalette(true);
              }}
            >
              🔎 Alles durchsuchen
            </button>
            {meinCharakter && mehrLink(href(meinCharakter), `${typInfo(meinCharakter.meta.typ).icon} Mein Charakter`, karte?.id === meinCharakter.id)}
            <button type="button" className="mobil-mehr-knopf" onClick={() => setBlatt('musik')}>
              🎵 Musik
            </button>
            <button type="button" className="mobil-mehr-knopf" onClick={() => setBlatt('gruppe')}>
              💰 Gruppe
            </button>
            {questsDa && mehrLink(spielHref(welt, QUESTS_ID), '🧭 Quests', aufQuests)}
            {rueckblicke.length > 0 && mehrLink(spielHref(welt, BUCH_ID), '📖 Rückblicke', aufBuch)}
            {mehrLink(spielHref(welt, WISSEN_ID), '🧠 Was wir wissen', aufWissen)}
          </div>
          <input
            className="mobil-mehr-suche"
            type="search"
            placeholder="Einträge suchen …"
            value={suche}
            onChange={(e) => setSuche(e.target.value)}
            enterKeyHint="search"
          />
          <nav className="mobil-mehr-liste" onClick={(e) => (e.target as Element).closest('a') && setBlatt(null)}>
            {suche && <div className="wk-gruppe">{treffer.length} Treffer</div>}
            <WikiListe cards={treffer} href={href} aktivId={karte?.id} />
          </nav>
          {spieler && (
            <p className="mobil-mehr-wer">
              👤 {zugang.name}
              <button className="st-knopf" onClick={abmelden}>
                Abmelden
              </button>
            </p>
          )}
          <RechtLinks ziel={meldeZiel} />
        </MobilBlatt>
      )}
      {hilfe === 'uebersicht' && (
        <Suspense fallback={null}>
          <HilfeDialog rolle="spieler" ansicht={aufTisch && gezeigt?.art === 'gefechtskarte' ? 'tischGefecht' : aufBuch ? 'tischBuch' : ''} onFuehrung={fuehren} onSchliessen={() => setHilfe(null)} />
        </Suspense>
      )}
      {hilfe === 'fuehrung' && hilfeBereit && (
        <Suspense fallback={null}>
          <Fuehrung rolle="spieler" merken={spieler} onEnde={() => setHilfe(null)} />
        </Suspense>
      )}
      {palette && (
        <Suspense fallback={null}>
          <Befehlspalette spieler cards={cards} befehle={befehle()} onKarte={(kid) => gehe(kid)()} onSchliessen={() => setPalette(false)} />
        </Suspense>
      )}
      {mobil && <MobilReiter eintraege={reiter} />}
      <Suspense fallback={null}>
        <Wuerfel
          welt={welt}
          dm={!spieler}
          spielerId={spieler ? zugang.id : undefined}
          {...(mobil
            ? {
                blatt: blatt === 'wuerfeln' || blatt === 'protokoll' ? blatt : null,
                onBlatt: setBlatt,
                onUngelesen: setNeueWuerfe,
              }
            : {})}
        />
        {spieler && <KartenKlang welt={welt} klaenge={tisch?.art === 'gefechtskarte' ? (tisch.daten as Partial<GefechtsDaten>)?.spielersicht?.klaenge : undefined} />}
        <Musik key={welt} welt={welt} steuern={false} {...(mobil ? { blatt: blatt === 'musik', onBlatt: (o: boolean) => setBlatt(o ? 'musik' : null) } : {})} />
        <GruppeKnopf
          key={'gk' + welt}
          {...(mobil ? { blatt: blatt === 'gruppe', onBlatt: (o: boolean) => setBlatt(o ? 'gruppe' : null) } : {})}
          welt={welt}
          onKarteOeffnen={(n) => {
            const c = resolve(n);
            if (c) location.hash = href(c);
          }}
        />
      </Suspense>
    </div>
    </KartenKontext.Provider>
  );
}
