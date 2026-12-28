import { Suspense, lazy, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ApiFehler, api } from './api';
import type { WeltInfo } from './api';
import { buildBacklinks, buildIndex } from './links';
import type { Card, DokArt, Dokument, Meta, Typ, Welt } from './types';
import { TYPEN, typInfo } from './types';
import type { Vorlage } from './vorlagen';
import { EINGEBAUTE_VORLAGEN, alsVorlage } from './vorlagen';
import Sidebar from './components/Sidebar';
import CardView from './components/CardView';
// Karten-Editor (mit Blöcke-Einfügen) erst beim Bearbeiten laden (P20)
const WeltGesperrt = lazy(() => import('./components/WeltGesperrt'));
const CardEditor = lazy(() => import('./components/CardEditor'));
import NeueKarteDialog from './components/NeueKarteDialog';
import KontextMenue from './components/KontextMenue';
import type { MenuePunkt } from './components/KontextMenue';
import OrdnerWaehlen from './components/OrdnerWaehlen';
import Startseite from './components/Startseite';
import Papierkorb from './components/Papierkorb';
import TabLeiste from './components/TabLeiste';
import { baumDaten, bezuegeFuerKarte, neuerBaum } from './baum';
import { zieleErsetzen } from './verschachtelt';
import { bildkartenDaten, bildkartenFokusSetzen, bildkartenFuerKarte, neueBildkarte } from './bildkarte';
import WikiKnoepfe from './components/WikiKnoepfe';
import type { EigenerTyp } from './eigeneTypen';
import { typenAnwenden } from './eigeneTypen';
import { gmListe, istGmAbschnitt } from './wiki';
import { dokIdsErsetzen } from './bloecke';
import KontoKnopf, { WeltKnopf } from './components/KontoKnopf';
import { useGesperrt } from './recht';
import { befehleLeitung, usePalette } from './befehle';
import SicherungKnopf from './components/SicherungKnopf';
import { kontoLinkAusAdresse } from './konten';
import { istBetreiber, meinKonto, weltName } from './ich';
import { useLiveAbfrage } from './live';
import { HilfeBereit } from './hilfe';
import { melden } from './meldungen';
import type { HilfeArt } from './hilfe';
import { neueSitzungsKarte } from './sitzungen';
import { neueQuestKarte } from './questKarte';
import { KartenKontext } from './kartenKontext';
import { NameLink } from './components/CardView';
import { SpielerKnopf, InternetKnopf } from './components/SpielerKnoepfe';
import { BibliothekKnopf } from './components/BibliothekKnopf';
import { neuerZeitstrahl, zeitBezuegeFuerKarte, zeitstrahlDaten } from './zeitstrahl';
import type { Ansicht, Arbeit, Seite, Ziel } from './arbeitsflaeche';
import {
  ansichtFuerZiel,
  ladeArbeit,
  ladeZuletzt,
  merkeZuletzt,
  neueArbeit,
  speichereArbeit,
  zielAusSchluessel,
  zielSchluessel,
} from './arbeitsflaeche';

// Werkzeuge und Welt-Graph erst laden, wenn sie geöffnet werden (kleinerer Start-Chunk).
const Beziehungsbaum = lazy(() => import('./components/Beziehungsbaum'));
const Bildkarte = lazy(() => import('./components/Bildkarte'));
const WeltGraph = lazy(() => import('./components/WeltGraph'));
const Zeitstrahl = lazy(() => import('./components/Zeitstrahl'));
const Leinwand = lazy(() => import('./components/Leinwand'));
const Notizen = lazy(() => import('./components/Notizen'));
const Charakterbogen5e = lazy(() => import('./components/Charakterbogen5e'));
const Wertblock5e = lazy(() => import('./components/Wertblock5e'));
const Kartenmaler = lazy(() => import('./components/Kartenmaler'));
const Gefechtskarte = lazy(() => import('./components/Gefechtskarte'));
const Wuerfel = lazy(() => import('./components/Wuerfel'));
const Zufallstabelle = lazy(() => import('./components/Zufallstabelle'));
const Gruppenkasse = lazy(() => import('./components/Gruppenkasse'));
const GruppeKnopf = lazy(() => import('./components/GruppeKnopf'));
const Musik = lazy(() => import('./components/Musik'));
const Sitzungsuebersicht = lazy(() => import('./components/Sitzungsuebersicht'));
const Verlauf = lazy(() => import('./components/Verlauf'));
const Questboard = lazy(() => import('./components/Questboard'));
// Selten gebrauchte Dialoge erst beim Öffnen laden (P20: kleinerer Start-Chunk)
const Austausch = lazy(() => import('./components/Austausch'));
const NeueWelt = lazy(() => import('./components/Austausch').then((m) => ({ default: m.NeueWelt })));
const VorlagenDialog = lazy(() => import('./components/VorlagenDialog'));
// Schreiben und Finden (P30)
const Befehlspalette = lazy(() => import('./components/Befehlspalette'));
const Kartentabelle = lazy(() => import('./components/Kartentabelle'));
// Einführung (P34)
const Fuehrung = lazy(() => import('./components/Fuehrung'));
const HilfeDialog = lazy(() => import('./components/HilfeDialog'));
const HilfeExtras = lazy(() => import('./components/HilfeExtras'));
const BaumEinrichten = lazy(() => import('./components/BaumEinrichten'));

const Laedt = () => (
  <div className="leer">
    <p>Wird geladen …</p>
  </div>
);

/** Adresse: #/<Welt>/<Karten-ID>, #/<Welt>/~/<Dokument-ID>, #/<Welt>/~graph[/<Karten-ID>], #/<Welt>/~sitzungen oder #/<Welt>/~tabelle/<Typ> */
function readHash() {
  const [, welt, ...rest] = decodeURIComponent(location.hash.slice(1)).split('/');
  const dok = rest[0] === '~';
  const graph = rest[0] === '~graph';
  const sitzungen = rest[0] === '~sitzungen';
  const tabelle = rest[0] === '~tabelle';
  return { welt: welt || '', id: (dok || graph || sitzungen || tabelle ? rest.slice(1) : rest).join('/'), dok, graph, sitzungen, tabelle };
}

const ansichtAusHash = (h: ReturnType<typeof readHash>): Ansicht =>
  h.graph
    ? { art: 'graph', fokus: h.id || undefined }
    : h.sitzungen
      ? { art: 'sitzungen' }
      : !h.id
      ? { art: 'leer' }
      : h.tabelle
        ? { art: 'tabelle', typ: h.id }
      : h.dok
        ? { art: 'dok', id: h.id, schluessel: h.id }
        : { art: 'card', id: h.id };

const fokusTab = (a: Arbeit) => (a.fokus === 'rechts' && a.rechts !== null ? a.rechts : a.links);
const SCHMAL = '(max-width: 760px)';
const istSchmal = () => window.matchMedia(SCHMAL).matches;

export default function App() {
  const [welten, setWelten] = useState<WeltInfo[]>([]);
  const [welt, setWelt] = useState('');
  const [daten, setDaten] = useState<Welt>({ ordner: [], cards: [], dokumente: [] });
  const [eigeneVorlagen, setEigeneVorlagen] = useState<Vorlage[]>([]);
  const [eigeneTypen, setEigeneTypen] = useState<EigenerTyp[]>([]);
  const [arbeit, setArbeit] = useState<Arbeit>(neueArbeit);
  const [suche, setSuche] = useState('');
  const [typFilter, setTypFilter] = useState<Typ | ''>('');
  const [fehler, setFehler] = useState('');
  const [neueKarte, setNeueKarte] = useState<{ ordner: string } | null>(null);
  const [baumNeu, setBaumNeu] = useState<{ ordner: string } | null>(null);
  const [vorlagenFuer, setVorlagenFuer] = useState<((v: Vorlage) => void) | null>(null);
  // Arbeitsfläche
  const [seiteOffen, setSeiteOffen] = useState(() => !istSchmal());
  const [auswahl, setAuswahl] = useState<Set<string>>(new Set());
  const [menue, setMenue] = useState<{ x: number; y: number; punkte: MenuePunkt[] } | null>(null);
  const [umbenennen, setUmbenennen] = useState<string | null>(null);
  const [verschieben, setVerschieben] = useState<Ziel[] | null>(null);
  /** Hilfe und Führung (P34) */
  const [hilfe, setHilfe] = useState<HilfeArt>(null);
  const hilfeBereit = useContext(HilfeBereit);
  // Selbst gestartet, während die Zustimmung zu neuen Regeln aussteht: sagen, worauf die Führung wartet
  useEffect(() => {
    if (hilfe === 'fuehrung' && !hilfeBereit) melden('Die Führung startet, sobald du bei den neuen Regeln gewählt hast.');
  }, [hilfe, hilfeBereit]);
  const [spielerOffen, setSpielerOffen] = useState(false);
  /** Versionsverlauf (P11) einer Karte oder eines Werkzeug-Dokuments */
  const [verlauf, setVerlauf] = useState<{ art: 'karte' | 'dokument'; id: string; titel: string } | null>(null);
  const [rueckgaengig, setRueckgaengig] = useState<{ text: string; namen: string[] } | null>(null);
  /** Dokument-IDs bzw. Ordner (mit „/“), die gerade gelöscht werden */
  const wirdGeloescht = useRef(new Set<string>());
  const [papierkorbStand, setPapierkorbStand] = useState(0);
  const [zuletzt, setZuletzt] = useState<string[]>([]);

  const melde = useCallback((e: unknown) => setFehler(e instanceof Error ? e.message : String(e)), []);

  const ansicht: Ansicht = arbeit.tabs.find((t) => t.nr === fokusTab(arbeit))?.ansicht ?? { art: 'leer' };

  /** Setzt die Ansicht des Tabs in der Fläche, die gerade den Fokus hat. */
  const setAnsicht = useCallback(
    (a: Ansicht | ((alt: Ansicht) => Ansicht)) =>
      setArbeit((alt) => {
        const nr = fokusTab(alt);
        return { ...alt, tabs: alt.tabs.map((t) => (t.nr === nr ? { ...t, ansicht: typeof a === 'function' ? a(t.ansicht) : a } : t)) };
      }),
    [],
  );

  /** Ändert alle Tabs (z. B. wenn eine Karte umbenannt oder gelöscht wurde). */
  const alleTabs = (f: (a: Ansicht) => Ansicht) => setArbeit((alt) => ({ ...alt, tabs: alt.tabs.map((t) => ({ ...t, ansicht: f(t.ansicht) })) }));

  const setFokus = (seite: Seite) => setArbeit((alt) => (alt.fokus === seite || (seite === 'rechts' && alt.rechts === null) ? alt : { ...alt, fokus: seite }));

  const wechsleWelt = useCallback((name: string, start?: Ansicht) => {
    const a = ladeArbeit(name);
    if (start) {
      const nr = fokusTab(a);
      a.tabs = a.tabs.map((t) => (t.nr === nr ? { ...t, ansicht: start } : t));
    }
    setWelt(name);
    setArbeit(a);
    setZuletzt(ladeZuletzt(name));
    setAuswahl(new Set());
  }, []);

  const ladeWelt = useCallback(
    async (name: string) => {
      if (!name) return;
      try {
        const [d, v, t] = await Promise.all([api.welt(name), api.vorlagen(name), api.typen(name)]);
        typenAnwenden(t);
        setEigeneTypen(t);
        setDaten(d);
        setEigeneVorlagen(v.map((x) => ({ ...x, eigene: true })));
        setFehler('');
      } catch (e) {
        if (!(e instanceof ApiFehler && e.status === 423)) melde(e);
      }
    },
    [melde],
  );

  useEffect(() => {
    api
      .welten()
      .then((liste) => {
        setWelten(liste);
        const h = readHash();
        const start = liste.some((w) => w.id === h.welt) ? h.welt : liste[0]?.id || '';
        if (start) wechsleWelt(start, (h.id || h.graph || h.sitzungen) && start === h.welt ? ansichtAusHash(h) : undefined);
      })
      .catch(melde);
  }, [wechsleWelt, melde]);

  // Live-Abgleich (P1): Änderungen aus anderen Tabs (Karten, Dokumente, Spieler-Bögen, Ordner) neu laden
  const gesperrt = useGesperrt(welt); // vom Betreiber gesperrt (P29): Kopfzeile bleibt, alles zur Welt verschwindet
  const offeneWelt = gesperrt ? '' : welt;
  useLiveAbfrage(offeneWelt, () => ladeWelt(welt), (e) => e.art === 'karte' || e.art === 'dokument' || e.art === 'welt', { nurLive: true });

  useEffect(() => {
    if (welt) speichereArbeit(welt, arbeit);
  }, [welt, arbeit]);

  // Beim Wechsel der Ansicht nach oben scrollen; zuletzt Geöffnetes merken
  const ansichtSchluessel = ansicht.art === 'card' || ansicht.art === 'dok' ? ansicht.id : ansicht.art;
  useEffect(() => {
    document.querySelector('.inhalt.fokus')?.scrollTo(0, 0);
    if (welt && (ansicht.art === 'card' || ansicht.art === 'dok')) {
      const s = zielSchluessel(ansicht.art === 'card' ? { art: 'karte', id: ansicht.id } : { art: 'dok', id: ansicht.id });
      setZuletzt((z) => (z[0] === s ? z : merkeZuletzt(welt, z, s)));
    }
  }, [ansichtSchluessel]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!welt) return;
    const ziel = `#/${welt}${
      ansicht.art === 'card'
        ? '/' + ansicht.id
        : ansicht.art === 'dok'
          ? '/~/' + ansicht.id
          : ansicht.art === 'graph'
            ? '/~graph' + (ansicht.fokus ? '/' + ansicht.fokus : '')
            : ansicht.art === 'sitzungen'
              ? '/~sitzungen'
              : ansicht.art === 'tabelle'
                ? '/~tabelle/' + ansicht.typ
                : ''
    }`;
    if (decodeURIComponent(location.hash) !== ziel) history.pushState(null, '', ziel);
  }, [welt, ansicht]);

  useEffect(() => {
    const onPop = () => {
      if (location.hash.startsWith('#/wiki/') || kontoLinkAusAdresse()) return; // übernimmt main.tsx
      const h = readHash();
      if (h.welt && h.welt !== welt) wechsleWelt(h.welt, ansichtAusHash(h));
      else setAnsicht(ansichtAusHash(h));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [welt, wechsleWelt, setAnsicht]);

  // Rückgängig-Leiste verschwindet nach einer Weile
  useEffect(() => {
    if (!rueckgaengig) return;
    const t = setTimeout(() => setRueckgaengig(null), 12000);
    return () => clearTimeout(t);
  }, [rueckgaengig]);

  const resolve = useMemo(() => buildIndex(daten.cards), [daten.cards]);
  const backlinks = useMemo(() => buildBacklinks(daten.cards, resolve), [daten.cards, resolve]);
  const aktiveCard = ansicht.art === 'card' ? daten.cards.find((c) => c.id === ansicht.id) : undefined;
  const aktivesDok = ansicht.art === 'dok' ? daten.dokumente.find((d) => d.id === ansicht.id) : undefined;

  // Fenstertitel passend zur Ansicht (überschreibt auch „<Welt> – Wiki“ nach dem Lesemodus)
  const titelTeil =
    aktiveCard?.meta.titel ??
    aktivesDok?.titel ??
    (ansicht.art === 'graph' ? 'Welt-Graph' : ansicht.art === 'papierkorb' ? 'Papierkorb' : ansicht.art === 'sitzungen' ? 'Sitzungen' : ansicht.art === 'tabelle' ? `Tabelle: ${typInfo(ansicht.typ).label}` : '');
  useEffect(() => {
    document.title = [titelTeil, welt && weltName(welt), 'Yggdrasil'].filter(Boolean).join(' – ');
  }, [titelTeil, welt]);
  const baeume = useMemo(
    () =>
      daten.dokumente
        .filter((d) => d.art === 'beziehungsbaum')
        .map((d) => ({ id: d.id, titel: d.titel, daten: baumDaten(d.daten) })),
    [daten.dokumente],
  );
  const baumBezuegeFuer = (card: Card) => bezuegeFuerKarte(card.meta.titel, baeume, (name) => resolve(name)?.id === card.id);
  const zeitstrahlen = useMemo(
    () =>
      daten.dokumente
        .filter((d) => d.art === 'zeitstrahl')
        .map((d) => ({ id: d.id, titel: d.titel, daten: zeitstrahlDaten(d.daten) })),
    [daten.dokumente],
  );
  const zeitBezuegeFuer = (card: Card) => zeitBezuegeFuerKarte(card.meta.titel, zeitstrahlen, (name) => resolve(name)?.id === card.id);
  const alleVorlagen = useMemo(() => [...eigeneVorlagen, ...EINGEBAUTE_VORLAGEN], [eigeneVorlagen]);
  const bildkarten = useMemo(
    () =>
      daten.dokumente
        .filter((d) => d.art === 'bildkarte')
        .map((d) => ({ id: d.id, titel: d.titel, daten: bildkartenDaten(d.daten) })),
    [daten.dokumente],
  );
  const bildkartenBezuegeFuer = (card: Card) => bildkartenFuerKarte(bildkarten, (name) => resolve(name)?.id === card.id);

  // Taste E öffnet die angezeigte Karte zum Bearbeiten, N legt eine neue an, Esc hebt die Auswahl auf
  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      const ziel = e.target instanceof Element ? e.target : document.body;
      if (ziel.closest('input, textarea, select, [contenteditable]') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'e' && aktiveCard) {
        e.preventDefault();
        setAnsicht({ art: 'bearbeiten', card: aktiveCard });
      }
      if (e.key === 'n' && welt && ansicht.art !== 'dok') {
        e.preventDefault();
        setNeueKarte({ ordner: aktiveCard?.ordner ?? '' });
      }
      if (e.key === 'Escape' && auswahl.size) setAuswahl(new Set());
    };
    window.addEventListener('keydown', taste);
    return () => window.removeEventListener('keydown', taste);
  }, [aktiveCard, welt, ansicht.art, auswahl.size, setAnsicht]);

  // ---------- Tabs und geteilte Ansicht ----------

  const neuerTab = (a: Ansicht = { art: 'leer' }) =>
    setArbeit((alt) => {
      const nr = alt.naechste;
      const tabs = [...alt.tabs, { nr, ansicht: a }];
      return { ...alt, tabs, naechste: nr + 1, ...(alt.fokus === 'rechts' && alt.rechts !== null ? { rechts: nr } : { links: nr }) };
    });

  const geteiltOeffnen = (a: Ansicht) =>
    setArbeit((alt) => {
      const nr = alt.naechste;
      return { ...alt, tabs: [...alt.tabs, { nr, ansicht: a }], naechste: nr + 1, rechts: nr, fokus: 'rechts' };
    });

  const tabWaehlen = (nr: number) =>
    setArbeit((alt) => {
      if (nr === alt.links) return { ...alt, fokus: 'links' };
      if (nr === alt.rechts) return { ...alt, fokus: 'rechts' };
      return alt.fokus === 'rechts' && alt.rechts !== null ? { ...alt, rechts: nr } : { ...alt, links: nr };
    });

  const tabSchliessen = (nr: number) =>
    setArbeit((alt) => {
      const i = alt.tabs.findIndex((t) => t.nr === nr);
      const tabs = alt.tabs.filter((t) => t.nr !== nr);
      if (tabs.length === 0) return { ...neueArbeit(), naechste: alt.naechste + 1, tabs: [{ nr: alt.naechste, ansicht: { art: 'leer' } }], links: alt.naechste };
      if (nr === alt.rechts) return { ...alt, tabs, rechts: null, fokus: 'links' };
      if (nr === alt.links) {
        if (alt.rechts !== null) return { ...alt, tabs, links: alt.rechts, rechts: null, fokus: 'links' };
        const nachbar = tabs[Math.min(i, tabs.length - 1)];
        return { ...alt, tabs, links: nachbar.nr };
      }
      return { ...alt, tabs };
    });

  const teilenUmschalten = () =>
    setArbeit((alt) => {
      if (alt.rechts !== null) return { ...alt, rechts: null, fokus: 'links' };
      const andere = alt.tabs.filter((t) => t.nr !== alt.links);
      if (andere.length) return { ...alt, rechts: andere[andere.length - 1].nr, fokus: 'rechts' };
      const nr = alt.naechste;
      return { ...alt, tabs: [...alt.tabs, { nr, ansicht: { art: 'leer' } }], naechste: nr + 1, rechts: nr, fokus: 'rechts' };
    });

  /** Nach dem Öffnen aus der Seitenleiste: auf schmalen Fenstern die Leiste einklappen. */
  const oeffneZiel = (z: Ziel, wie: 'hier' | 'tab' | 'geteilt' = 'hier') => {
    if (z.art === 'ordner') return;
    const a = ansichtFuerZiel(z);
    if (wie === 'tab') neuerTab(a);
    else if (wie === 'geteilt') geteiltOeffnen(a);
    else setAnsicht(a);
    if (istSchmal()) setSeiteOffen(false);
  };

  // ---------- Karten und Dokumente ----------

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
      // Sitzung (P7): gleich mit Vorlage, nächster Nummer und Datum
      card:
        typ === 'ereignis' && untertyp === 'Sitzung'
          ? neueSitzungsKarte(daten.cards, neueKarte?.ordner || undefined)
          : typ === 'ereignis' && untertyp === 'Quest'
            ? neueQuestKarte(daten.cards, neueKarte?.ordner || undefined) // Questboard (P17)
            : { ordner: neueKarte?.ordner ?? '', meta: { titel: '', typ, untertyp }, text: '' },
    });
    setNeueKarte(null);
  };

  const speichern = async (card: Partial<Card>) => {
    try {
      const gespeichert = await api.speichern(welt, card);
      await ladeWelt(welt);
      setAnsicht({ art: 'card', id: gespeichert.id });
      if (card.id && card.id !== gespeichert.id) idsErsetzen((id) => (id === card.id ? gespeichert.id : id), 'karte');
    } catch (e) {
      melde(e);
    }
  };

  const duplizieren = async (card: Card) => {
    try {
      const kopie = await api.speichern(welt, {
        ordner: card.ordner,
        text: card.text,
        meta: { ...card.meta, titel: `${card.meta.titel} (Kopie)`, angeheftet: undefined },
      });
      await ladeWelt(welt);
      setAnsicht({ art: 'bearbeiten', card: kopie });
    } catch (e) {
      melde(e);
    }
  };

  const werkzeugAnlegen = (art: DokArt) => {
    if (art === 'beziehungsbaum') setBaumNeu({ ordner: neueKarte?.ordner ?? '' });
    if (art === 'zeitstrahl') void zeitstrahlAnlegen(neueKarte?.ordner ?? '');
    if (art === 'bildkarte') void bildkarteAnlegen(neueKarte?.ordner ?? '');
    if (art === 'leinwand' || art === 'notizen' || art === 'zufallstabelle' || art === 'questboard') void leeresDokAnlegen(art, neueKarte?.ordner ?? '');
    if (art === 'charakterbogen5e' || art === 'wertblock5e') void dok5eAnlegen(art, neueKarte?.ordner ?? '');
    if (art === 'kartenmaler') void kartenmalerAnlegen(neueKarte?.ordner ?? '');
    if (art === 'gefechtskarte') void gefechtskarteAnlegen(neueKarte?.ordner ?? '');
    if (art === 'gruppenkasse') void gruppenkasseAnlegen();
    setNeueKarte(null);
  };

  /** 5e-Charakterbogen oder -Wertblock mit leeren Daten anlegen (die Komponente füllt Standardwerte auf) */
  const dok5eAnlegen = async (art: 'charakterbogen5e' | 'wertblock5e', ordner: string) => {
    try {
      const titel = art === 'charakterbogen5e' ? 'Neuer Charakterbogen' : 'Neuer Wertblock';
      const d = await api.dokumentSpeichern(welt, { art, titel, ordner, daten: {} });
      await ladeWelt(welt);
      setAnsicht({ art: 'dok', id: d.id, schluessel: d.id });
    } catch (e) {
      melde(e);
    }
  };

  const zeitstrahlAnlegen = async (ordner: string) => {
    try {
      const d = await api.dokumentSpeichern(welt, { art: 'zeitstrahl', titel: 'Neuer Zeitstrahl', ordner, daten: neuerZeitstrahl() });
      await ladeWelt(welt);
      setAnsicht({ art: 'dok', id: d.id, schluessel: d.id });
    } catch (e) {
      melde(e);
    }
  };

  const kartenmalerAnlegen = async (ordner: string) => {
    try {
      const d = await api.dokumentSpeichern(welt, { art: 'kartenmaler', titel: 'Neue Landkarte', ordner, daten: (await import('./kartenmaler')).neueMalkarte('land') });
      await ladeWelt(welt);
      setAnsicht({ art: 'dok', id: d.id, schluessel: d.id });
    } catch (e) {
      melde(e);
    }
  };

  /** Gefechtskarte (N7) mit leeren Daten – die Komponente füllt Größe, Boden und Ebenen auf */
  const gefechtskarteAnlegen = async (ordner: string) => {
    try {
      const d = await api.dokumentSpeichern(welt, { art: 'gefechtskarte', titel: 'Neue Gefechtskarte', ordner, daten: {} });
      await ladeWelt(welt);
      setAnsicht({ art: 'dok', id: d.id, schluessel: d.id });
    } catch (e) {
      melde(e);
    }
  };

  /** Gruppenkasse (P16): legt der Server an (Inhalt ändert nur …/gruppe) */
  const gruppenkasseAnlegen = async () => {
    try {
      const s = await api.gruppeAktion(welt, { op: 'anlegen', titel: daten.dokumente.some((d) => d.art === 'gruppenkasse') ? 'Weitere Gruppenkasse' : 'Gruppenkasse' });
      await ladeWelt(welt);
      if (s.dok) setAnsicht({ art: 'dok', id: s.dok.id, schluessel: s.dok.id });
    } catch (e) {
      melde(e);
    }
  };

  const leeresDokAnlegen = async (art: 'leinwand' | 'notizen' | 'zufallstabelle' | 'questboard', ordner: string) => {
    try {
      const titel = art === 'leinwand' ? 'Neue Leinwand' : art === 'zufallstabelle' ? 'Neue Zufallstabelle' : art === 'questboard' ? 'Questboard' : 'Notizen';
      const daten =
        art === 'leinwand'
          ? { objekte: [] }
          : art === 'zufallstabelle'
            ? { formel: '', bereiche: false, eintraege: [] }
            : art === 'questboard'
              ? {}
              : { zettel: [], ansicht: 'raster' };
      const d = await api.dokumentSpeichern(welt, { art, titel, ordner, daten });
      await ladeWelt(welt);
      setAnsicht({ art: 'dok', id: d.id, schluessel: d.id });
    } catch (e) {
      melde(e);
    }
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
    // Sofort-Speichern beim Schließen eines gerade gelöschten Dokuments würde es neu anlegen
    if ([...wirdGeloescht.current].some((w) => (w.endsWith('/') ? d.id.startsWith(w) : d.id === w))) return;
    // sofort übernehmen: ein gleich danach geöffneter Tab mit demselben Dokument sieht schon den neuen Stand
    setDaten((alt) => ({ ...alt, dokumente: alt.dokumente.map((x) => (x.id === d.id ? d : x)) }));
    try {
      const neu = await api.dokumentSpeichern(welt, d);
      setDaten((alt) => {
        const dokumente = [...alt.dokumente.filter((x) => x.id !== d.id), neu];
        return { ...alt, dokumente: neu.id !== d.id ? zieleErsetzen(dokumente, d.id, neu.id) : dokumente };
      });
      if (neu.id !== d.id) alleTabs((a) => (a.art === 'dok' && a.id === d.id ? { ...a, id: neu.id } : a));
    } catch (e) {
      melde(e);
      throw e;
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

  /** Offener Dialog: neue Welt, Import und Export oder gleich der Import aus Obsidian (P33) */
  const [austausch, setAustausch] = useState<'neueWelt' | 'uebersicht' | 'import' | null>(null);
  const weltAnlegen = () => setAustausch('neueWelt');
  const weltAnlegenMit = async (name: string) => {
    const { id } = await api.weltAnlegen(name);
    setWelten(await api.welten());
    setAustausch(null);
    wechsleWelt(id);
  };
  /** Beispielwelt (P34): schon da oder gerade angelegt, dann öffnen */
  const beispielOeffnen = async (id: string) => {
    setWelten(await api.welten());
    setHilfe(null);
    wechsleWelt(id);
  };
  /** Umbenannt, übergeben oder verlassen (P23): Liste neu holen; ist die offene Welt weg, die nächste öffnen */
  const weltenNeu = async () => {
    const liste = await api.welten();
    setWelten(liste);
    if (!liste.some((w) => w.id === welt)) wechsleWelt(liste[0]?.id ?? '');
  };

  const ordnerAnlegen = async (eltern = '') => {
    const name = prompt(
      eltern ? `Neuer Unterordner in „${eltern}“:` : 'Name des neuen Ordners (Unterordner mit „/“ trennen):',
    )?.trim();
    if (!name) return;
    try {
      await api.ordnerAnlegen(welt, eltern ? `${eltern}/${name}` : name);
      await ladeWelt(welt);
    } catch (e) {
      melde(e);
    }
  };

  // ---------- Arbeitsfläche: Umbenennen, Verschieben, Anheften, Verbergen, Löschen ----------

  const karte = (id: string) => daten.cards.find((c) => c.id === id);
  const dokument = (id: string) => daten.dokumente.find((d) => d.id === id);
  const zielTitel = (z: Ziel) =>
    z.art === 'karte' ? (karte(z.id)?.meta.titel ?? z.id) : z.art === 'dok' ? (dokument(z.id)?.titel ?? z.id) : z.pfad.split('/').pop()!;

  /** Passt geöffnete Tabs an geänderte IDs an (Umbenennen, Verschieben). */
  function idsErsetzen(f: (id: string) => string, nur?: 'karte' | 'dok', neuAufbauen = false) {
    alleTabs((a) => {
      if (a.art === 'card' && nur !== 'dok') return { ...a, id: f(a.id) };
      if (a.art === 'dok' && nur !== 'karte') {
        const id = f(a.id);
        return id === a.id ? a : { ...a, id, schluessel: neuAufbauen ? id : a.schluessel };
      }
      if (a.art === 'bearbeiten' && a.card.id && nur !== 'dok') return { ...a, card: { ...a.card, id: f(a.card.id) } };
      return a;
    });
    setZuletzt((z) => {
      const neu = z.map((s) => {
        const ziel = zielAusSchluessel(s);
        if (ziel.art === 'ordner' || (nur && (ziel.art === 'karte') !== (nur === 'karte'))) return s;
        return zielSchluessel({ ...ziel, id: f(ziel.id) });
      });
      return neu.every((s, i) => s === z[i]) ? z : (merkeZuletzt(welt, neu.slice(1), neu[0]), neu);
    });
  }

  /** Hält eingebettete Blöcke ({{dok:…}}) in Karten aktuell, wenn sich Dokument-IDs ändern. */
  async function dokVerweiseAnpassen(...wechsel: ((id: string) => string)[]) {
    if (!wechsel.length) return;
    const f = (id: string) => wechsel.reduce((x, g) => g(x), id);
    // frisch laden: Karten-IDs können sich beim Ordner-Umbenennen mitgeändert haben
    const { cards } = await api.welt(welt);
    for (const c of cards) {
      if (!c.text.includes('{{dok:')) continue;
      const text = dokIdsErsetzen(c.text, f);
      if (text !== c.text) await api.speichern(welt, { ...c, text });
    }
  }

  const ordnerPrefix = (von: string, nach: string) => (id: string) => (id.startsWith(von + '/') ? nach + id.slice(von.length) : id);

  const umbenennenFertig = async (z: Ziel, name: string | null) => {
    setUmbenennen(null);
    if (!name) return;
    try {
      if (z.art === 'karte') {
        const c = karte(z.id);
        if (!c) return;
        // Der alte Titel bleibt als Alias erhalten, damit bestehende [[Links]] weiter funktionieren
        const aliase = [...(c.meta.aliase ?? [])];
        if (!aliase.includes(c.meta.titel) && c.meta.titel.toLowerCase() !== name.toLowerCase()) aliase.push(c.meta.titel);
        const neu = await api.speichern(welt, { ...c, meta: { ...c.meta, titel: name, aliase } });
        idsErsetzen((id) => (id === c.id ? neu.id : id), 'karte');
      } else if (z.art === 'dok') {
        const d = dokument(z.id);
        if (!d) return;
        const neu = await api.dokumentSpeichern(welt, { ...d, titel: name });
        idsErsetzen((id) => (id === d.id ? neu.id : id), 'dok', true);
        await dokVerweiseAnpassen((id) => (id === d.id ? neu.id : id));
      } else {
        const eltern = z.pfad.split('/').slice(0, -1).join('/');
        const nach = await api.ordnerUmbenennen(welt, z.pfad, eltern ? `${eltern}/${name}` : name);
        idsErsetzen(ordnerPrefix(z.pfad, nach.pfad), undefined, true);
        await dokVerweiseAnpassen(ordnerPrefix(z.pfad, nach.pfad));
      }
      await ladeWelt(welt);
    } catch (e) {
      melde(e);
    }
  };

  /** Nach „Diese Fassung wiederherstellen“ (P11): neu laden, geänderte ID nachziehen, offene Werkzeuge neu aufbauen. */
  const nachWiederherstellen = async (v: { art: 'karte' | 'dokument'; id: string }, neu: { id: string }) => {
    setVerlauf(null);
    try {
      if (v.art === 'dokument') {
        if (neu.id !== v.id) await dokVerweiseAnpassen((id) => (id === v.id ? neu.id : id));
        // erst den neuen Stand laden, dann mit neuem Schlüssel neu aufbauen – das Werkzeug hält sonst den alten
        await ladeWelt(welt);
        const frisch = '@' + Date.now();
        alleTabs((a) => (a.art === 'dok' && a.id === v.id ? { ...a, id: neu.id, schluessel: neu.id + frisch } : a));
        return;
      }
      if (neu.id !== v.id) idsErsetzen((id) => (id === v.id ? neu.id : id), 'karte');
      await ladeWelt(welt);
    } catch (e) {
      melde(e);
    }
  };

  /** Entfernt Ziele, die in einem ebenfalls gewählten Ordner liegen (die wandern mit). */
  const ohneEnthaltene = (ziele: Ziel[]) => {
    const ordner = ziele.filter((z) => z.art === 'ordner').map((z) => (z as { pfad: string }).pfad);
    const pfadVon = (z: Ziel) => (z.art === 'ordner' ? z.pfad : z.id);
    return ziele.filter((z) => !ordner.some((o) => pfadVon(z).startsWith(o + '/')));
  };

  const verschiebenNach = async (ziel: string) => {
    const ziele = ohneEnthaltene(verschieben ?? []);
    setVerschieben(null);
    setAuswahl(new Set());
    const wechsel: ((id: string) => string)[] = [];
    try {
      for (const z of ziele) {
        if (z.art === 'karte') {
          const c = karte(z.id);
          if (!c || c.ordner === ziel) continue;
          const neu = await api.speichern(welt, { ...c, ordner: ziel });
          idsErsetzen((id) => (id === c.id ? neu.id : id), 'karte');
        } else if (z.art === 'dok') {
          const d = dokument(z.id);
          if (!d || d.ordner === ziel) continue;
          const neu = await api.dokumentSpeichern(welt, { ...d, ordner: ziel });
          idsErsetzen((id) => (id === d.id ? neu.id : id), 'dok', true);
          wechsel.push((id) => (id === d.id ? neu.id : id));
        } else {
          const name = z.pfad.split('/').pop()!;
          const nach = ziel ? `${ziel}/${name}` : name;
          if (nach === z.pfad) continue;
          const r = await api.ordnerUmbenennen(welt, z.pfad, nach);
          idsErsetzen(ordnerPrefix(z.pfad, r.pfad), undefined, true);
          wechsel.push(ordnerPrefix(z.pfad, r.pfad));
        }
      }
      // erst nach allen Verschiebungen: einmal frisch laden und alle Blöcke anpassen
      await dokVerweiseAnpassen(...wechsel);
    } catch (e) {
      melde(e);
    }
    await ladeWelt(welt);
  };

  /** Schaltet einen Abschnitt zwischen „für alle“ und „nur Spielleitung“ (meta.gm). */
  const gmUmschalten = async (c: Card, titel: string) => {
    const gm = gmListe(c.meta);
    if (!gm.includes(titel) && istGmAbschnitt(c.meta, titel)) {
      melde(new Error('Dieser Abschnitt ist über „[GM]“ / „(GM)“ im Titel markiert – zum Zeigen die Markierung im Titel entfernen.'));
      return;
    }
    try {
      const neu = gm.includes(titel) ? gm.filter((x) => x !== titel) : [...gm, titel];
      await api.speichern(welt, { ...c, meta: { ...c.meta, gm: neu.length ? neu : undefined } });
    } catch (e) {
      melde(e);
    }
    await ladeWelt(welt);
  };

  const merkerSetzen = async (ziele: Ziel[], feld: 'angeheftet' | 'verborgen', wert: boolean) => {
    try {
      for (const z of ziele) {
        if (z.art === 'karte') {
          const c = karte(z.id);
          if (c && !!c.meta[feld] !== wert) await api.speichern(welt, { ...c, meta: { ...c.meta, [feld]: wert || undefined } });
        } else if (z.art === 'dok') {
          const d = dokument(z.id);
          if (d && !!d[feld] !== wert) await api.dokumentSpeichern(welt, { ...d, [feld]: wert || undefined });
        }
      }
    } catch (e) {
      melde(e);
    }
    await ladeWelt(welt);
  };

  /** Verschiebt in den Papierkorb und bietet „Rückgängig“ an. */
  const loeschen = async (ziele: Ziel[]) => {
    const liste = ohneEnthaltene(ziele);
    const namen: string[] = [];
    const weg: string[] = [];
    setAuswahl(new Set());
    const sperre = liste.filter((z) => z.art !== 'karte').map((z) => (z.art === 'ordner' ? z.pfad + '/' : z.id));
    for (const s of sperre) wirdGeloescht.current.add(s);
    try {
      for (const z of liste) {
        const r =
          z.art === 'karte'
            ? await api.loeschen(welt, z.id)
            : z.art === 'dok'
              ? await api.dokumentLoeschen(welt, z.id)
              : await api.ordnerLoeschen(welt, z.pfad);
        namen.push(r.papierkorb);
        weg.push(z.art === 'ordner' ? z.pfad + '/' : z.id);
      }
    } catch (e) {
      melde(e);
    }
    const betroffen = (id: string) => weg.some((w) => (w.endsWith('/') ? id.startsWith(w) : id === w));
    alleTabs((a) =>
      (a.art === 'card' || a.art === 'dok') && betroffen(a.id) ? { art: 'leer' } : a.art === 'bearbeiten' && a.card.id && betroffen(a.card.id) ? { art: 'leer' } : a,
    );
    if (namen.length) {
      setRueckgaengig({
        text: namen.length === 1 ? `„${zielTitel(liste[0])}“ liegt im Papierkorb.` : `${namen.length} Einträge liegen im Papierkorb.`,
        namen,
      });
    }
    setPapierkorbStand((n) => n + 1);
    await ladeWelt(welt);
    for (const s of sperre) wirdGeloescht.current.delete(s);
  };

  /** Ein Eintrag hat den Papierkorb anders verlassen – die Rückgängig-Leiste vergisst ihn (ohne Namen: alle). */
  const vergissImPapierkorb = (name?: string) =>
    setRueckgaengig((r) => {
      if (!r || !name) return null;
      const namen = r.namen.filter((n) => n !== name);
      return namen.length === r.namen.length ? r : namen.length ? { ...r, namen } : null;
    });

  const rueckgaengigMachen = async () => {
    if (!rueckgaengig) return;
    setRueckgaengig(null);
    try {
      for (const n of [...rueckgaengig.namen].reverse()) await api.wiederherstellen(welt, n);
    } catch (e) {
      melde(e);
    }
    setPapierkorbStand((n) => n + 1);
    await ladeWelt(welt);
  };

  /** Kontextmenü für ein Element der Seitenleiste oder für die ganze Auswahl. */
  const kontext = (z: Ziel, x: number, y: number) => {
    const s = zielSchluessel(z);
    const punkte: MenuePunkt[] = [];
    if (auswahl.has(s) && auswahl.size > 1) {
      const ziele = [...auswahl].map(zielAusSchluessel);
      const ohneOrdner = ziele.filter((x) => x.art !== 'ordner');
      punkte.push(
        { kopf: `${ziele.length} ausgewählt` },
        { icon: '📂', label: 'In Ordner verschieben …', onClick: () => setVerschieben(ziele) },
        { icon: '📌', label: 'Alle anheften', aus: !ohneOrdner.length, onClick: () => merkerSetzen(ohneOrdner, 'angeheftet', true) },
        { icon: '📍', label: 'Alle lösen', aus: !ohneOrdner.length, onClick: () => merkerSetzen(ohneOrdner, 'angeheftet', false) },
        { icon: '⦸', label: 'Alle vor Wiki verbergen', aus: !ohneOrdner.length, onClick: () => merkerSetzen(ohneOrdner, 'verborgen', true) },
        { icon: '👁', label: 'Alle im Wiki zeigen', aus: !ohneOrdner.length, onClick: () => merkerSetzen(ohneOrdner, 'verborgen', false) },
        { trenner: true },
        { icon: '✕', label: 'Auswahl aufheben', tastatur: 'Esc', onClick: () => setAuswahl(new Set()) },
        { icon: '🗑️', label: `${ziele.length} Einträge löschen`, gefahr: true, onClick: () => loeschen(ziele) },
      );
    } else if (z.art === 'ordner') {
      punkte.push(
        { kopf: z.pfad.split('/').pop()! },
        { icon: '➕', label: 'Neue Karte hier', onClick: () => setNeueKarte({ ordner: z.pfad }) },
        { icon: '📁', label: 'Neuer Unterordner …', onClick: () => ordnerAnlegen(z.pfad) },
        { trenner: true },
        { icon: '✏️', label: 'Umbenennen', tastatur: 'F2', onClick: () => setUmbenennen(s) },
        { icon: '📂', label: 'In Ordner verschieben …', onClick: () => setVerschieben([z]) },
        { trenner: true },
        { icon: '🗑️', label: 'Ordner löschen', gefahr: true, onClick: () => loeschen([z]) },
      );
    } else {
      const c = z.art === 'karte' ? karte(z.id) : undefined;
      const d = z.art === 'dok' ? dokument(z.id) : undefined;
      if (!c && !d) return;
      const angeheftet = !!(c ? c.meta.angeheftet : d?.angeheftet);
      const verborgen = !!(c ? c.meta.verborgen : d?.verborgen);
      punkte.push(
        { icon: '📄', label: 'Öffnen', onClick: () => oeffneZiel(z) },
        { icon: '🗂️', label: 'In neuem Tab öffnen', tastatur: 'Mittelklick', onClick: () => oeffneZiel(z, 'tab') },
        { icon: '◫', label: 'In geteilter Ansicht öffnen', onClick: () => oeffneZiel(z, 'geteilt') },
        { trenner: true },
        { icon: '✏️', label: 'Umbenennen', tastatur: 'F2', onClick: () => setUmbenennen(s) },
        ...(c ? [{ icon: '📝', label: 'Bearbeiten', tastatur: 'E', onClick: () => setAnsicht({ art: 'bearbeiten', card: c }) }] : []),
        {
          icon: '⧉',
          label: 'Duplizieren',
          onClick: async () => {
            if (c) return duplizieren(c);
            try {
              const kopie = await api.dokumentSpeichern(welt, { art: d!.art, titel: `${d!.titel} (Kopie)`, ordner: d!.ordner, daten: d!.daten });
              await ladeWelt(welt);
              setAnsicht({ art: 'dok', id: kopie.id, schluessel: kopie.id });
            } catch (e) {
              melde(e);
            }
          },
        },
        { icon: '📂', label: 'In Ordner verschieben …', onClick: () => setVerschieben([z]) },
        {
          icon: '🕘',
          label: 'Verlauf …',
          onClick: () => setVerlauf(c ? { art: 'karte', id: c.id, titel: c.meta.titel } : { art: 'dokument', id: d!.id, titel: d!.titel }),
        },
        { trenner: true },
        { icon: angeheftet ? '📍' : '📌', label: angeheftet ? 'Lösen' : 'Anheften', onClick: () => merkerSetzen([z], 'angeheftet', !angeheftet) },
        { icon: verborgen ? '👁' : '⦸', label: verborgen ? 'Im Wiki zeigen' : 'Vor Wiki verbergen', onClick: () => merkerSetzen([z], 'verborgen', !verborgen) },
        { trenner: true },
        { icon: '🗑️', label: 'Löschen', tastatur: 'Entf', gefahr: true, onClick: () => loeschen([z]) },
      );
    }
    setMenue({ x, y, punkte });
  };

  // F2 benennt um, Entf löscht – bezogen auf Auswahl oder geöffnetes Element in der Seitenleiste
  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      const ziel = e.target instanceof Element ? e.target : document.body;
      if (ziel.closest('input, textarea, select, [contenteditable]') || !ziel.closest('.seite')) return;
      const gewaehlt = [...auswahl].map(zielAusSchluessel);
      if (e.key === 'Delete' && gewaehlt.length) {
        e.preventDefault();
        void loeschen(gewaehlt);
      }
      if (e.key === 'F2' && gewaehlt.length === 1) {
        e.preventDefault();
        setUmbenennen(zielSchluessel(gewaehlt[0]));
      }
    };
    window.addEventListener('keydown', taste);
    return () => window.removeEventListener('keydown', taste);
  });

  // ---------- Befehlspalette (P30) ----------

  const [palette, setPalette] = usePalette(!!offeneWelt);
  /** Je Hälfte: Hat der Editor dort ungespeicherte Änderungen? */
  const ungespeichert = useRef<Partial<Record<Seite, () => boolean>>>({});
  const darfWeg = () =>
    ansicht.art !== 'bearbeiten' ||
    !ungespeichert.current[arbeit.rechts === null ? 'links' : arbeit.fokus]?.() ||
    confirm('Die Karte ist noch nicht gespeichert. Trotzdem verlassen und die Änderungen verwerfen?');
  const befehle = () =>
    befehleLeitung({
      daten,
      welt,
      welten,
      karteOffen: !!aktiveCard,
      verlaufDa: !!(aktiveCard || aktivesDok),
      geteilt: arbeit.rechts !== null,
      zeige: (art) => setAnsicht({ art }),
      tabelle: (typ) => setAnsicht({ art: 'tabelle', typ }),
      neueKarte: neueCardAnlegen,
      neueKarteDialog: () => setNeueKarte({ ordner: aktiveCard?.ordner ?? '' }),
      werkzeug: werkzeugAnlegen,
      neuerOrdner: () => void ordnerAnlegen(),
      bearbeiten: () => aktiveCard && setAnsicht({ art: 'bearbeiten', card: aktiveCard }),
      duplizieren: () => aktiveCard && void duplizieren(aktiveCard),
      verlauf: () =>
        aktiveCard
          ? setVerlauf({ art: 'karte', id: aktiveCard.id, titel: aktiveCard.meta.titel })
          : aktivesDok && setVerlauf({ art: 'dokument', id: aktivesDok.id, titel: aktivesDok.titel }),
      seitenleiste: () => setSeiteOffen((o) => !o),
      teilen: teilenUmschalten,
      neuerTab: () => neuerTab(),
      weltWechseln: (id) => wechsleWelt(id),
      austausch: setAustausch,
      hilfe: setHilfe,
    }).map((b) => (['seite', 'wiki', 'spieltisch', 'hilfe', 'fuehrung'].includes(b.id) ? b : { ...b, tu: () => darfWeg() && b.tu() }));

  // ---------- Darstellung einer Fläche ----------

  const flaeche = (seite: Seite, nr: number) => {
    const a = arbeit.tabs.find((t) => t.nr === nr)?.ansicht ?? ({ art: 'leer' } as Ansicht);
    const card = a.art === 'card' ? daten.cards.find((c) => c.id === a.id) : undefined;
    const dok = a.art === 'dok' ? daten.dokumente.find((d) => d.id === a.id) : undefined;
    const fokus = seite === arbeit.fokus || arbeit.rechts === null;
    // dasselbe Dokument links und rechts bearbeitbar hieße: zwei Stände, die sich gegenseitig überschreiben
    const links = arbeit.tabs.find((t) => t.nr === arbeit.links)?.ansicht;
    const doppelt = seite === 'rechts' && a.art === 'dok' && links?.art === 'dok' && links.id === a.id;
    if (doppelt) {
      return (
        <main key={seite} className={['inhalt', fokus ? 'fokus' : ''].join(' ').trim()} onMouseDownCapture={() => setFokus(seite)}>
          <div className="leer">
            <p>
              „{dok?.titel ?? a.id}“ ist schon in der linken Hälfte geöffnet. Zwei bearbeitbare Ansichten desselben Dokuments würden
              sich gegenseitig überschreiben.
            </p>
            <button onClick={teilenUmschalten}>Geteilte Ansicht beenden</button>
          </div>
        </main>
      );
    }
    return (
      <main
        key={seite}
        className={['inhalt', a.art === 'dok' || a.art === 'graph' || a.art === 'tabelle' ? 'voll' : '', fokus ? 'fokus' : ''].join(' ').trim()}
        onMouseDownCapture={() => setFokus(seite)}
        onFocusCapture={() => setFokus(seite)}
      >
        <Suspense fallback={<Laedt />}>
        {a.art === 'leer' && (
          <Startseite
            welt={welt}
            daten={daten}
            zuletzt={zuletzt}
            onOeffnen={(z, tab) => oeffneZiel(z, tab ? 'tab' : 'hier')}
            onKontext={kontext}
            onNeueKarte={(t) => neueCardAnlegen(t)}
            onWerkzeug={werkzeugAnlegen}
            onPapierkorb={() => setAnsicht({ art: 'papierkorb' })}
            onAustausch={setAustausch}
            einstieg={{
              verlinkt: backlinks.size > 0,
              onFuehrung: () => setHilfe('fuehrung'),
              onKarte: () => setNeueKarte({ ordner: '' }),
              // Weiterschreiben, wo zuletzt gearbeitet wurde; ohne Karte erst eine anlegen
              onLink: () => {
                const offen = zuletzt.map((z) => daten.cards.find((c) => zielSchluessel({ art: 'karte', id: c.id }) === z)).find(Boolean);
                const card = offen ?? daten.cards[0];
                if (card) setAnsicht({ art: 'bearbeiten', card });
                else setNeueKarte({ ordner: '' });
              },
              onLandkarte: () => werkzeugAnlegen('kartenmaler'),
              onSpieler: () => setSpielerOffen(true),
              onWeltWeg: weltenNeu,
            }}
          />
        )}
        {a.art === 'papierkorb' && (
          <Papierkorb
            welt={welt}
            stand={papierkorbStand}
            onFehler={melde}
            onEndgueltig={vergissImPapierkorb}
            onWiederhergestellt={async (z, name) => {
              vergissImPapierkorb(name);
              await ladeWelt(welt);
              if (z.art !== 'ordner') oeffneZiel(z);
            }}
          />
        )}
        {a.art === 'card' && !card && (
          <div className="leer">
            <p>Diese Karte gibt es nicht (mehr).</p>
          </div>
        )}
        {card && (
          <CardView
            welt={welt}
            card={card}
            resolve={resolve}
            backlinks={backlinks.get(card.id) ?? []}
            onLink={(name) => oeffneName(name, card)}
            onOeffnen={(id) => setAnsicht({ art: 'card', id })}
            onBearbeiten={() => setAnsicht({ art: 'bearbeiten', card })}
            onLoeschen={() => loeschen([{ art: 'karte', id: card.id }])}
            onDuplizieren={() => duplizieren(card)}
            onSichtbarkeit={() => merkerSetzen([{ art: 'karte', id: card.id }], 'verborgen', !card.meta.verborgen)}
            onGmUmschalten={(titel) => gmUmschalten(card, titel)}
            onVerlauf={() => setVerlauf({ art: 'karte', id: card.id, titel: card.meta.titel })}
            onQuestAendern={async (a) => {
              await api.questAendern(welt, card.id, a); // Questboard (P17): Ziele/Spuren abhaken und freigeben
              await ladeWelt(welt);
            }}
            baumBezuege={baumBezuegeFuer(card)}
            zeitBezuege={zeitBezuegeFuer(card)}
            onDokOeffnen={(id) => setAnsicht({ art: 'dok', id, schluessel: id })}
            dokumente={daten.dokumente}
            bildkartenBezuege={bildkartenBezuegeFuer(card)}
            onBildkarteOeffnen={(id, markId) => {
              bildkartenFokusSetzen(id, markId);
              setAnsicht({ art: 'dok', id, schluessel: id + '#' + markId });
            }}
          />
        )}
        {a.art === 'dok' && !dok && (
          <div className="leer">
            <p>Dieses Dokument gibt es nicht (mehr).</p>
          </div>
        )}
        {a.art === 'dok' && dok?.art === 'beziehungsbaum' && (
          <Beziehungsbaum
            key={a.schluessel}
            welt={welt}
            dokument={dok}
            cards={daten.cards}
            resolve={resolve}
            onSpeichern={dokSpeichern}
            onKarteOeffnen={(name) => oeffneName(name)}
            onLoeschen={() => loeschen([{ art: 'dok', id: dok.id }])}
          />
        )}
        {a.art === 'dok' && dok?.art === 'zeitstrahl' && (
          <Zeitstrahl
            key={a.schluessel}
            welt={welt}
            dokument={dok}
            cards={daten.cards}
            resolve={resolve}
            onSpeichern={dokSpeichern}
            onKarteOeffnen={(name) => oeffneName(name)}
            onLoeschen={() => loeschen([{ art: 'dok', id: dok.id }])}
          />
        )}
        {a.art === 'dok' && dok?.art === 'bildkarte' && (
          <Bildkarte
            key={a.schluessel}
            welt={welt}
            dokument={dok}
            cards={daten.cards}
            resolve={resolve}
            onSpeichern={dokSpeichern}
            onKarteOeffnen={(name) => oeffneName(name)}
            dokumente={daten.dokumente}
            onDokOeffnen={(id) => setAnsicht({ art: 'dok', id, schluessel: id })}
            onLoeschen={() => loeschen([{ art: 'dok', id: dok.id }])}
            onFehler={melde}
          />
        )}
        {a.art === 'dok' && dok?.art === 'leinwand' && (
          <Leinwand
            key={a.schluessel}
            welt={welt}
            dokument={dok}
            cards={daten.cards}
            resolve={resolve}
            onSpeichern={dokSpeichern}
            onKarteOeffnen={(name) => oeffneName(name)}
            onLoeschen={() => loeschen([{ art: 'dok', id: dok.id }])}
            onFehler={melde}
          />
        )}
        {a.art === 'dok' && dok?.art === 'notizen' && (
          <Notizen
            key={a.schluessel}
            dokument={dok}
            resolve={resolve}
            onSpeichern={dokSpeichern}
            onKarteOeffnen={(name) => oeffneName(name)}
            onLoeschen={() => loeschen([{ art: 'dok', id: dok.id }])}
          />
        )}
        {a.art === 'dok' && dok?.art === 'zufallstabelle' && (
          <Zufallstabelle
            key={a.schluessel}
            welt={welt}
            dokument={dok}
            dokumente={daten.dokumente}
            resolve={resolve}
            onSpeichern={dokSpeichern}
            onKarteOeffnen={(name) => oeffneName(name)}
            onDokOeffnen={(id) => setAnsicht({ art: 'dok', id, schluessel: id })}
            onNeueTabelle={async (titel, inhalt) => {
              await api.dokumentSpeichern(welt, { art: 'zufallstabelle', titel, ordner: dok.ordner, daten: inhalt });
              await ladeWelt(welt);
            }}
            onLoeschen={() => loeschen([{ art: 'dok', id: dok.id }])}
          />
        )}
        {a.art === 'dok' && dok?.art === 'gruppenkasse' && (
          <div className="werkzeug">
            <Gruppenkasse
              key={a.schluessel}
              welt={welt}
              dokId={dok.id}
              onKarteOeffnen={(name) => oeffneName(name)}
              onLoeschen={() => loeschen([{ art: 'dok', id: dok.id }])}
            />
          </div>
        )}
        {a.art === 'dok' && dok?.art === 'charakterbogen5e' && (
          <Charakterbogen5e
            key={a.schluessel}
            welt={welt}
            dokument={dok}
            cards={daten.cards}
            resolve={resolve}
            onSpeichern={dokSpeichern}
            onKarteOeffnen={(name) => oeffneName(name)}
            onLoeschen={() => loeschen([{ art: 'dok', id: dok.id }])}
            onGegenstandAngelegt={() => ladeWelt(welt)}
          />
        )}
        {a.art === 'dok' && dok?.art === 'wertblock5e' && (
          <Wertblock5e
            key={a.schluessel}
            welt={welt}
            dokument={dok}
            cards={daten.cards}
            resolve={resolve}
            onSpeichern={dokSpeichern}
            onKarteOeffnen={(name) => oeffneName(name)}
            onLoeschen={() => loeschen([{ art: 'dok', id: dok.id }])}
          />
        )}
        {a.art === 'dok' && dok?.art === 'kartenmaler' && (
          <Kartenmaler
            key={a.schluessel}
            welt={welt}
            dokument={dok}
            cards={daten.cards}
            resolve={resolve}
            onSpeichern={dokSpeichern}
            onKarteOeffnen={(name) => oeffneName(name)}
            dokumente={daten.dokumente}
            onDokOeffnen={(id) => setAnsicht({ art: 'dok', id, schluessel: id })}
            onLoeschen={() => loeschen([{ art: 'dok', id: dok.id }])}
          />
        )}
        {a.art === 'dok' && dok?.art === 'gefechtskarte' && (
          <Gefechtskarte
            key={a.schluessel}
            dokumente={daten.dokumente}
            welt={welt}
            dokument={dok}
            cards={daten.cards}
            resolve={resolve}
            onSpeichern={dokSpeichern}
            onKarteOeffnen={(name) => oeffneName(name)}
            onLoeschen={() => loeschen([{ art: 'dok', id: dok.id }])}
            onFehler={melde}
            onDokAnlegen={async (d) => {
              const neu = await api.dokumentSpeichern(welt, d); // Bestiarium (P8): Wertblock eines Gegners
              setDaten((alt) => ({ ...alt, dokumente: [...alt.dokumente, neu] }));
              return neu;
            }}
            onDokOeffnen={(id) => setAnsicht({ art: 'dok', id, schluessel: id })}
          />
        )}
        {a.art === 'dok' && dok?.art === 'questboard' && (
          <Questboard
            key={a.schluessel}
            welt={welt}
            dokument={dok}
            cards={daten.cards}
            link={(n) => <NameLink name={n} resolve={resolve} onLink={(x) => oeffneName(x)} />}
            onSpeichern={dokSpeichern}
            onLoeschen={() => loeschen([{ art: 'dok', id: dok.id }])}
            onOeffnen={(c) => setAnsicht({ art: 'card', id: c.id })}
            onGeaendert={() => void ladeWelt(welt)}
            onNeueQuest={() => setAnsicht({ art: 'bearbeiten', card: neueQuestKarte(daten.cards) })}
          />
        )}
        {a.art === 'sitzungen' && (
          <Sitzungsuebersicht
            welt={welt}
            cards={daten.cards}
            resolve={resolve}
            onOeffnen={(id) => setAnsicht({ art: 'card', id })}
            onNeu={() => setAnsicht({ art: 'bearbeiten', card: neueSitzungsKarte(daten.cards) })}
            onSpeichern={async (c) => {
              await api.speichern(welt, c);
              await ladeWelt(welt);
            }}
            onFehler={melde}
          />
        )}
        {a.art === 'tabelle' && (
          <Kartentabelle
            key={welt + a.typ}
            welt={welt}
            typ={a.typ}
            cards={daten.cards}
            onTyp={(typ) => setAnsicht({ art: 'tabelle', typ })}
            onOeffnen={(id, tab) => oeffneZiel({ art: 'karte', id }, tab ? 'tab' : 'hier')}
            onVerlauf={(c) => setVerlauf({ art: 'karte', id: c.id, titel: c.meta.titel })}
            onGeaendert={async (umbenannt) => {
              if (umbenannt.size) idsErsetzen((id) => umbenannt.get(id) ?? id, 'karte');
              await ladeWelt(welt);
            }}
          />
        )}
        {a.art === 'graph' && (
          <WeltGraph
            cards={daten.cards}
            dokumente={daten.dokumente}
            ordner={daten.ordner}
            resolve={resolve}
            fokus={a.fokus}
            onFokus={(f) => setAnsicht({ art: 'graph', fokus: f })}
            onOeffnen={(id) => setAnsicht({ art: 'card', id })}
          />
        )}
        {a.art === 'bearbeiten' && (
          <CardEditor
            key={a.card.id ?? 'neu-' + a.card.meta?.typ + a.card.meta?.untertyp + a.card.meta?.titel}
            welt={welt}
            card={a.card}
            ordner={daten.ordner}
            alleCards={daten.cards}
            dokumente={daten.dokumente}
            vorlagen={alleVorlagen}
            onSpeichern={speichern}
            onAbbrechen={() => setAnsicht(a.card.id ? { art: 'card', id: a.card.id } : { art: 'leer' })}
            onVorlagenOeffnen={(anwenden) => setVorlagenFuer(() => anwenden)}
            onAlsVorlage={alsVorlageSpeichern}
            onFehler={melde}
            onKarteAnlegen={async (c) => {
              const neu = await api.karteAnlegen(welt, c);
              await ladeWelt(welt);
              return neu;
            }}
            ungespeichert={(f) => (ungespeichert.current[seite] = f)}
          />
        )}
        </Suspense>
      </main>
    );
  };

  const verschiebeOrdner = (verschieben ?? []).filter((z) => z.art === 'ordner').map((z) => (z as { pfad: string }).pfad);
  const einzelnerOrdner =
    verschieben?.length === 1
      ? verschieben[0].art === 'karte'
        ? karte(verschieben[0].id)?.ordner
        : verschieben[0].art === 'dok'
          ? dokument(verschieben[0].id)?.ordner
          : verschieben[0].pfad.split('/').slice(0, -1).join('/')
      : undefined;

  return (
    <KartenKontext.Provider value={daten.cards}>
    <div className="app">
      <header className="kopf">
        {offeneWelt && (
          <button
            className="seite-knopf"
            data-hilfe="menue"
            onClick={() => setSeiteOffen((o) => !o)}
            title={seiteOffen ? 'Seitenleiste einklappen' : 'Seitenleiste ausklappen'}
            aria-expanded={seiteOffen}
          >
            ☰
          </button>
        )}
        <span className="logo">📖<span className="logo-text"> Yggdrasil</span></span>
        <select data-hilfe="welt" value={welt} onChange={(e) => wechsleWelt(e.target.value)} aria-label="Welt wählen">
          {welten.length === 0 && <option value="">– keine Welt –</option>}
          {(['eigene', 'geteilt'] as const).map((gruppe) => {
            const teil = welten.filter((w) => (w.recht === 'mitleitung') === (gruppe === 'geteilt'));
            const optionen = teil.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
                {w.besitzer ? ` (${w.besitzer})` : ''}
                {w.gesperrt ? ' – gesperrt' : ''}
              </option>
            ));
            if (!meinKonto()) return optionen;
            return teil.length > 0 && <optgroup key={gruppe} label={gruppe === 'eigene' ? 'Meine Welten' : 'Mit mir geteilt'}>{optionen}</optgroup>;
          })}
        </select>
        <button onClick={weltAnlegen} title="Neue Welt anlegen">+<span className="kopf-text"> Welt</span></button>
        <WeltKnopf
          welt={offeneWelt}
          eintrag={
            aktiveCard
              ? { welt, art: 'karte', id: aktiveCard.id, titel: aktiveCard.meta.titel }
              : aktivesDok && { welt, art: 'dokument', id: aktivesDok.id, titel: aktivesDok.titel }
          }
          onGeaendert={weltenNeu}
          onAustausch={() => setAustausch('uebersicht')}
        />
        <input
          className="suche"
          type="search"
          placeholder="Suchen …"
          value={suche}
          onChange={(e) => {
            setSuche(e.target.value);
            if (e.target.value) setSeiteOffen(true);
          }}
        />
        {offeneWelt && (
          <button data-hilfe="befehle" onClick={() => setPalette(true)} title="Suchen und Befehle (Strg+K)" aria-label="Suchen und Befehle" aria-haspopup="dialog">
            🔎<span className="kopf-text"> Befehle</span>
          </button>
        )}
        <select value={typFilter} onChange={(e) => setTypFilter(e.target.value as Typ | '')} aria-label="Typ-Filter">
          <option value="">Alle Typen</option>
          {Object.entries(TYPEN).map(([k, t]) => (
            <option key={k} value={k}>
              {t.icon} {t.label}
            </option>
          ))}
        </select>
        <span className="zaehler">{daten.cards.length} Karten</span>
        {offeneWelt && (
          <button
            className={ansicht.art === 'graph' ? 'primaer' : ''}
            onClick={() => setAnsicht(ansicht.art === 'graph' ? { art: 'leer' } : { art: 'graph', fokus: aktiveCard?.id })}
            title="Welt-Graph: alle Karten und ihre Verbindungen"
          >
            🕸️<span className="kopf-text"> Graph</span>
          </button>
        )}
        {offeneWelt && (
          <button
            className={ansicht.art === 'sitzungen' ? 'primaer' : ''}
            onClick={() => setAnsicht(ansicht.art === 'sitzungen' ? { art: 'leer' } : { art: 'sitzungen' })}
            title="Sitzungen planen, als gespielt markieren, Rückblicke schreiben"
          >
            📅<span className="kopf-text"> Sitzungen</span>
          </button>
        )}
        {offeneWelt && (
          <button
            className={ansicht.art === 'tabelle' ? 'primaer' : ''}
            onClick={() => setAnsicht(ansicht.art === 'tabelle' ? { art: 'leer' } : { art: 'tabelle', typ: typFilter || aktiveCard?.meta.typ || 'charakter' })}
            title="Karten eines Typs als Tabelle: sortieren, filtern, mehrere gemeinsam ändern"
          >
            ▦<span className="kopf-text"> Tabelle</span>
          </button>
        )}
        <WikiKnoepfe welt={offeneWelt} cards={daten.cards} typen={eigeneTypen} onTypenGeaendert={() => ladeWelt(welt)} onAustausch={() => setAustausch('uebersicht')} onFehler={melde} />
        <SpielerKnopf welt={offeneWelt} daten={daten} offen={spielerOffen} onOffen={setSpielerOffen} onFehler={melde} />
        {istBetreiber() && <InternetKnopf welt={offeneWelt} />}
        {istBetreiber() && <SicherungKnopf />}
        <BibliothekKnopf welt={offeneWelt} boegen={daten.dokumente} onAngelegt={() => ladeWelt(welt)} />
        <button data-hilfe="hilfe" onClick={() => setHilfe('uebersicht')} title="Hilfe: Führung und Tasten" aria-label="Hilfe" aria-haspopup="dialog">
          ?
        </button>
        <KontoKnopf onFehler={melde} />
      </header>

      {fehler && (
        <div className="fehler" onClick={() => setFehler('')}>
          {fehler} <small>(klicken zum Schließen)</small>
        </div>
      )}

      <div className={seiteOffen ? 'rumpf' : 'rumpf seite-zu'}>
        {offeneWelt ? (
          <Sidebar
            daten={daten}
            suche={suche}
            typFilter={typFilter}
            aktivId={aktiveCard?.id}
            aktivDokId={aktivesDok?.id}
            onOeffnen={(id) => oeffneZiel({ art: 'karte', id })}
            onDokOeffnen={(id) => oeffneZiel({ art: 'dok', id })}
            onNeuerBaum={(ordner = '') => setBaumNeu({ ordner })}
            onNeueCard={(ordner = '') => setNeueKarte({ ordner })}
            onNeuerOrdner={() => ordnerAnlegen()}
            auswahl={auswahl}
            onAuswahl={setAuswahl}
            onKontext={kontext}
            onNeuerTab={(z) => oeffneZiel(z, 'tab')}
            umbenennen={umbenennen}
            onUmbenennen={umbenennenFertig}
            onStart={() => {
              setAnsicht({ art: 'leer' });
              if (istSchmal()) setSeiteOffen(false);
            }}
            onPapierkorb={() => {
              setAnsicht({ art: 'papierkorb' });
              if (istSchmal()) setSeiteOffen(false);
            }}
          />
        ) : null}

        {gesperrt ? (
          <Suspense fallback={null}>
            <WeltGesperrt key={welt} welt={welt} besitzer={welten.find((w) => w.id === welt)?.recht === 'besitzer'} />
          </Suspense>
        ) : !welt ? (
          <main className="inhalt">
            <div className="leer">
              <h2>Willkommen bei Yggdrasil</h2>
              <p>Hier sammelst du alles zu deiner Kampagne: Personen, Orte, Karten und Sitzungen. Lege eine erste Welt an, um loszulegen.</p>
              <div className="leer-knoepfe">
                <button onClick={weltAnlegen}>+ Welt anlegen</button>
                <button onClick={() => setAustausch('import')}>Aus Obsidian übernehmen</button>
              </div>
              {meinKonto() && (
                <Suspense fallback={null}>
                  <HilfeExtras welten={welten} onOeffnen={beispielOeffnen} />
                </Suspense>
              )}
            </div>
          </main>
        ) : (
          <div className="arbeitsbereich">
            <TabLeiste
              arbeit={arbeit}
              daten={daten}
              onWaehlen={tabWaehlen}
              onSchliessen={tabSchliessen}
              onNeu={() => neuerTab()}
              onTeilen={teilenUmschalten}
            />
            <div className={arbeit.rechts !== null ? 'flaechen geteilt' : 'flaechen'}>
              {flaeche('links', arbeit.links)}
              {arbeit.rechts !== null && flaeche('rechts', arbeit.rechts)}
            </div>
          </div>
        )}
      </div>

      {austausch && (
        <Suspense fallback={null}>
          {austausch === 'neueWelt' ? (
            <NeueWelt onAnlegen={weltAnlegenMit} onImport={() => setAustausch('import')} onSchliessen={() => setAustausch(null)} />
          ) : (
            <Austausch
              welt={offeneWelt}
              welten={welten}
              cards={daten.cards}
              gleichImport={austausch === 'import'}
              onSchliessen={() => setAustausch(null)}
              onImportiert={async (id) => {
                setWelten(await api.welten());
                if (id === welt) await ladeWelt(welt);
              }}
              onOeffnen={(id) => {
                setAustausch(null);
                if (id !== welt) wechsleWelt(id);
                else setAnsicht({ art: 'leer' });
              }}
            />
          )}
        </Suspense>
      )}
      {neueKarte && (
        <NeueKarteDialog onWaehlen={neueCardAnlegen} onWerkzeug={werkzeugAnlegen} onSchliessen={() => setNeueKarte(null)} />
      )}
      {baumNeu && (
        <Suspense fallback={null}>
          <BaumEinrichten onFertig={baumAnlegen} onSchliessen={() => setBaumNeu(null)} />
        </Suspense>
      )}
      {vorlagenFuer && (
        <Suspense fallback={null}>
        <VorlagenDialog
          vorlagen={alleVorlagen}
          onAnwenden={(v) => {
            vorlagenFuer(v);
            setVorlagenFuer(null);
          }}
          onLoeschen={vorlageLoeschen}
          onSchliessen={() => setVorlagenFuer(null)}
        />
        </Suspense>
      )}
      {verlauf && (
        <Suspense fallback={null}>
          <Verlauf
            key={verlauf.art + verlauf.id}
            welt={offeneWelt}
            {...verlauf}
            onSchliessen={() => setVerlauf(null)}
            onWiederhergestellt={(neu) => nachWiederherstellen(verlauf, neu)}
            onFehler={melde}
          />
        </Suspense>
      )}
      {palette && offeneWelt && (
        <Suspense fallback={null}>
          <Befehlspalette
            cards={daten.cards}
            dokumente={daten.dokumente}
            befehle={befehle()}
            zuletzt={zuletzt.map(zielAusSchluessel).filter((z) => z.art !== 'ordner')}
            onKarte={(id, tab) => darfWeg() && oeffneZiel({ art: 'karte', id }, tab ? 'tab' : 'hier')}
            onDok={(id, tab) => darfWeg() && oeffneZiel({ art: 'dok', id }, tab ? 'tab' : 'hier')}
            onSchliessen={() => setPalette(false)}
          />
        </Suspense>
      )}
      {hilfe === 'uebersicht' && (
        <Suspense fallback={null}>
          <HilfeDialog rolle="leitung" ansicht={aktivesDok?.art ?? ansicht.art} onFuehrung={offeneWelt ? () => setHilfe('fuehrung') : undefined} onSchliessen={() => setHilfe(null)}>
            <HilfeExtras welt={offeneWelt} anzahlKarten={daten.cards.length} welten={welten} onOeffnen={beispielOeffnen} />
          </HilfeDialog>
        </Suspense>
      )}
      {/* Anmeldung, neue Regeln und Sperrhinweis gehen vor */}
      {hilfe === 'fuehrung' && hilfeBereit && offeneWelt && (
        <Suspense fallback={null}>
          <Fuehrung rolle="leitung" onEnde={() => setHilfe(null)} />
        </Suspense>
      )}
      {menue && <KontextMenue x={menue.x} y={menue.y} punkte={menue.punkte} onSchliessen={() => setMenue(null)} />}
      {verschieben && (
        <OrdnerWaehlen
          titel={verschieben.length === 1 ? `„${zielTitel(verschieben[0])}“ verschieben` : `${verschieben.length} Einträge verschieben`}
          ordner={daten.ordner}
          aktuell={einzelnerOrdner}
          gesperrt={(o) => verschiebeOrdner.some((v) => o === v || o.startsWith(v + '/'))}
          onWaehlen={verschiebenNach}
          onSchliessen={() => setVerschieben(null)}
        />
      )}
      {offeneWelt && (
        <Suspense fallback={null}>
          <Wuerfel welt={offeneWelt} dm />
          <Musik key={welt} welt={offeneWelt} steuern />
          <GruppeKnopf key={'gk' + welt} welt={offeneWelt} onKarteOeffnen={(name) => oeffneName(name)} />
        </Suspense>
      )}
      {rueckgaengig && (
        <div className="rueckgaengig-leiste" role="status">
          <span>🗑️ {rueckgaengig.text}</span>
          <button className="primaer" onClick={rueckgaengigMachen}>
            ↩ Rückgängig
          </button>
          <button onClick={() => setAnsicht({ art: 'papierkorb' })}>Papierkorb</button>
          <button onClick={() => setRueckgaengig(null)} title="Schließen">
            ✕
          </button>
        </div>
      )}
    </div>
    </KartenKontext.Provider>
  );
}
