// Gefechtskarte (N7): Hexfeld-Raster (ein Feld = 5 ft) mit handgezeichneten Stempeln.
// Palette → Setzen (rastet auf Feldmitte bzw. Wände/Türen auf Feldkanten ein), Drehen in 60°-Schritten, Skalieren,
// Messen in ft, eigene Stempel hochladen, PNG-Export und „Den Spielern zeigen“; am Spieltisch mit `nurLesen`.
// Sicht der Spielfiguren (N10): Figuren und Lichtquellen setzen, Nebel (sicht.ts), Spieler ziehen ihre eigene Figur.
// Lineal und Zauberflächen (P4): Messen mit Wegpunkten (live für alle), Figur entlang des Wegs, Flächen in ft (GefechtsMessen.tsx).
// Zielmodus (P15): 🎲 an Zauber/Angriff zielt hier – Fläche bzw. Einzelziele in Reichweite (Zielmodus.tsx).
// Geräuschquellen (P31): setzen, Reichweite, „Hören ab …“ (GefechtsGeraeusche.tsx, geraeusche.ts).
// Mauern frei setzen (P22): Werkzeug „Mauern“ (W), Türen schalten, Figuren und Lineal halten an Mauern (GefechtsMauern.tsx, mauern.ts).
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, MouseEvent as RMouseEvent, PointerEvent as RPointerEvent } from 'react';
import { flushSync } from 'react-dom';
import type { Card, Dokument } from '../types';
import type { Resolve } from '../links';
import { ApiFehler, alsDataUrl, api } from '../api';
import { useLive, useLiveAbfrage } from '../live';
import { useZeigen } from './Zeigen';
import { handlerVerbinden, useKartenTouch } from './KartenTouch';
import { useGrob } from '../mobil';
import { geheimPruefer, ohneNurDm, schwaerzen } from '../sichtbarkeit.mjs';
import { abstand, FT_PRO_FELD, hexGleich, hexPfad, hexZuPixel, hexZuVersatz, imRaster, naechsteKante, pixelZuHex, umkreis } from '../hex';
import type { Hex, Punkt } from '../hex';
import {
  BOEDEN,
  EIGEN,
  FELD_PX,
  FIGUR_FARBEN,
  LAYOUT,
  gefechtsDaten,
  grundGroesse,
  kartenPixel,
  neueId,
  sperren,
  stempelName,
  vomServerMischen,
  zeichenFolge,
} from '../gefechtskarte';
import type { GefechtsDaten, GkFigur, GkLicht, GkStempel } from '../gefechtskarte';
import { GEGNER_FARBEN, GRUPPEN, STEMPEL, stempelArt, stempelBildUrl } from '../stempel';
import { LICHT_ARTEN, lichtArt } from '../sicht';
import { FigurSvg, GefechtsSvgInhalt, LichtSvg, NebelSvg, RasterSvg, StempelSvg, rasterPfad } from './GefechtsSvg';
import { BodenProbe, BodenSvg, GkGrafik, GkGrafikDefs, rasterDeckkraft, useBodenWerkzeug } from './GefechtsGrafik';
import { BODEN_ARTEN } from '../bodenkacheln';
import { useGrafikStufe } from '../grafik';
import { GrafikWahl } from './GrafikWahl';
import { FigurPanel, LichtPanel, SichtPanel } from './GefechtsSichtPanels';
import type { SpielerEintrag } from './GefechtsSichtPanels';
import { statusText, useAutoSpeichern } from './useAutoSpeichern';
import ZeigenKnopf from './ZeigenKnopf';
import { elternKette, hineinzoomenStil, masseOhneUebergang } from '../verschachtelt';
import { Brotkrumen } from './Verschachtelt';
import { MAX_GERAEUSCHE, hoerbar } from '../geraeusche';
import type { GkGeraeusch } from '../geraeusche';
import { GeraeuschPanel, GeraeuschSvg, HoerWahl, KartenKlang } from './GefechtsGeraeusche';
import Kampfleiste, { iniBonus, istGegnerMarker, teilnehmerFuer, teilnehmerName, wertblockTp } from './Kampfleiste';
import type { KampfAenderung } from './Kampfleiste';
import type { MenuePunkt } from './KontextMenue';
import FigurMenue from './FigurMenue';
import { MarkenEbene } from './FigurMarken';
import { markeAendern, markenNeuStempeln } from '../marken.mjs';
import type { MarkenAenderung } from '../marken.mjs';
import { neuerKampf, ordnen, teilnehmerDazu, teilnehmerWeg, tpAenderung } from '../kampf';
import type { KampfTeilnehmer } from '../kampf';
import { charakterbogen } from '../dnd5e';
import { FlaecheSvg, FlaechenPanel, MessungSvg } from './GefechtsMessen';
import type { FlaechenVorgabe } from './GefechtsMessen';
import { flaeche as flaecheBereinigen, flaechenNachRueckgaengig, FLAECHEN_FARBEN } from '../flaechen.mjs';
import type { Flaeche } from '../flaechen.mjs';
import { STANDARD_GROESSE, flaechenUrsprung, ftText, getroffeneFelder, wegAbschnitte, wegFelder, wegpunktDazu, winkelZu } from '../messen';
import BestiariumPalette, { MONSTER_ZIEHEN } from './BestiariumPalette';
import type { BibMonster } from '../bibliothek';
import { ladeMonster } from '../bibliothek';
import { ORDNER_BESTIARIUM, gegnerMarkerFuer, monsterSchluessel, wertblockAusMonster } from '../bibliothek/bestiarium';
import { wertblock } from '../dnd5e';
import { wurfZeigen, zieleMarkieren } from '../wurfkarten';
import { useZielmodus } from './Zielmodus';
import { MauernSvg, useMauerWerkzeug } from './GefechtsMauern';
import { erreichbar, sichtlinie, wegKuerzen } from '../mauern';
import { WandIndex } from '../sicht';
import type { ZielSicht } from '../zielen';
import { hexSchluessel } from '../hex';
import { aufEbene, aufStock, stockDarunter, stockFolge, stockVon, vonStock } from '../stockwerke';
import type { TreppenEnde } from '../stockwerke';
import { DachSvg, StockUmschalter, TreppenSvg, treppenZiele, useStockWerkzeug } from './GefechtsStockwerke';
import '../styles/gefechtskarte.css';
import '../styles/sicht.css';
import { fehlerMelden, melden } from '../meldungen';
import { useGefechtsSicht } from './useGefechtsSicht';
import { gefechtFuerSpieler } from '../spielersicht';
import { START_RADIUS_MAX, abwesendSetzen, figurenVomServer, zurueckholen } from '../spielerfiguren';
import { gefechtskartePng } from './gefechtsPng';

/** Zug eines Spielers (N10): eigene Figur auf ein Feld ihrer Ebene oder über eine Treppe (P12); was sie dort sieht, berechnet der Server (P24) */
export interface GefechtsZug {
  figur: { id: string; x: number; y: number } | { id: string; treppe: string };
}

interface Props {
  welt: string;
  dokument: Dokument;
  cards: Card[];
  resolve: Resolve;
  onSpeichern: (d: Dokument) => Promise<void>;
  onKarteOeffnen: (name: string) => void;
  onLoeschen: () => void;
  onFehler: (e: unknown) => void;
  /** Spieltisch: nur ansehen und messen – ohne Kopfzeile, Palette, Panel und Speichern */
  nurLesen?: boolean;
  /** Alle Dokumente der Welt: verknüpfte 5e-Bögen der Figuren (Dunkelsicht, Licht) */
  dokumente?: Dokument[];
  /** Spieltisch eines Spielers: seine ID – er sieht, was seine Figuren sehen, und zieht nur sie */
  spielerId?: string;
  /** Spieltisch: Zug an den Server melden */
  onZug?: (z: GefechtsZug) => void;
  /** Spieltisch: Karte frisch vom Server holen (P24: nach eigenen Aktionen ändert sich, was man sieht) */
  onNeuLaden?: () => void;
  /** Bestiarium (P8): neues Dokument (Wertblock) anlegen und in die Welt übernehmen */
  onDokAnlegen?: (d: Partial<Dokument>) => Promise<Dokument>;
  /** Editor: übergeordnete Karte öffnen (Brotkrumen, P31) */
  onDokOeffnen?: (id: string) => void;
}

type Werkzeug = 'auswahl' | 'hand' | 'messen' | 'setzen' | 'flaeche' | 'mauer' | 'boden' | 'dach' | 'treppe' | 'start';
type Sicht = { x: number; y: number; k: number };
type Ding = 'stempel' | 'figur' | 'licht' | 'geraeusch';
type Zug =
  | { art: 'pan'; sx: number; sy: number; x0: number; y0: number }
  | { art: 'schieben'; ding: Ding; id: string; dx: number; dy: number; bewegt: boolean; felder?: Set<string> }
  | { art: 'messen' }
  | { art: 'flaeche'; ursprung: Punkt; figur?: string; bewegt: boolean; winkel: number }
  | { art: 'flaecheSchieben'; id: string; dx: number; dy: number; bewegt: boolean };
/** Lineal (P4): feste Wegpunkte, Feld unter dem Zeiger, Art der Bedienung und ggf. mitgezogene Figur */
type Lineal = { punkte: Hex[]; ende: Hex; modus: 'ziehen' | 'klicken'; figur?: string };
const MAX_WEGPUNKTE = 60;

/** Setz-Arten außer Stempeln: „figur“ und „licht:<LICHT_ARTEN-ID>“ */
const FIGUR = 'figur';
const LICHT = 'licht:';
const GERAEUSCH = 'geraeusch';
/** „Alles“ oder „nichts“ hören gilt für die nächste geöffnete Karte weiter */
let letztesHoeren = 'alles';

const SKALEN = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
const KLICK_TOLERANZ = 3;

function bildGroesse(url: string): Promise<{ b: number; h: number }> {
  return new Promise((ok, fehler) => {
    const img = new Image();
    img.onload = () => ok({ b: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => fehler(new Error('Bild konnte nicht gelesen werden'));
    img.src = url;
  });
}

/** Rückgängig/Wiederholen: geänderte Marken (P3) und Flächen (P4) neu stempeln, sonst hielte der Server sie für veraltet */
function mitNeuenMarken(d: GefechtsDaten, aktuell: GefechtsDaten): GefechtsDaten {
  const t = Date.now();
  let n = d.marken === aktuell.marken ? d : { ...d, marken: markenNeuStempeln(d.marken, aktuell.marken, t) };
  if (d.flaechen !== aktuell.flaechen || d.flaechenWeg !== aktuell.flaechenWeg) n = { ...n, ...flaechenNachRueckgaengig(d, aktuell, t) };
  // Spielerfiguren (P35), die der Server inzwischen ergänzt hat, bleiben stehen
  return figurenVomServer(n, aktuell);
}

export default function Gefechtskarte(p: Props) {
  // Stockwerke (P12): `ganz` = alle Ebenen (gespeichert), `daten` = Ansicht der gezeigten Ebene. Alle Werkzeuge
  // arbeiten auf der Ansicht; `setDaten` schreibt sie zurück (stockwerke.ts: aufStock/vonStock).
  const [ganz, setGanz] = useState<GefechtsDaten>(() => gefechtsDaten(p.dokument.daten));
  const [stockWahl, setStockWahl] = useState('');
  const ersteStock = ganz.stockwerke[0].id;
  /** Spieltisch: nur Ebenen, die der Server mitschickt (P24: dort steht eine eigene Figur) */
  const eigeneStocks = useMemo(() => (p.nurLesen && ganz.spielersicht ? Object.keys(ganz.spielersicht.ebenen) : null), [p.nurLesen, ganz.spielersicht]);
  const stock = eigeneStocks
    ? eigeneStocks.includes(stockWahl)
      ? stockWahl
      : (eigeneStocks[0] ?? ersteStock)
    : ganz.stockwerke.some((s) => s.id === stockWahl)
      ? stockWahl
      : ersteStock;
  const stockRef = useRef(stock);
  stockRef.current = stock;
  const daten = useMemo(() => aufStock(ganz, stock), [ganz, stock]);
  const setDaten = useCallback((x: GefechtsDaten | ((d: GefechtsDaten) => GefechtsDaten)) => {
    setGanz((g) => {
      const s = stockRef.current;
      const n = typeof x === 'function' ? x(aufStock(g, s)) : x;
      // Eine Ansicht gehört zu ihrer Ebene (auch wenn inzwischen umgeschaltet wurde); ganze Daten ersetzen alles
      if (typeof n.stockAnsicht !== 'string') return n;
      return vonStock(g, n, n.stockAnsicht);
    });
  }, []);
  const [titel, setTitel] = useState(p.dokument.titel);
  const [sicht, setSicht] = useState<Sicht>({ x: 0, y: 0, k: 1 });
  const [werkzeug, setWerkzeug] = useState<Werkzeug>(p.nurLesen ? 'hand' : 'auswahl');
  const [setzArt, setSetzArt] = useState<string | null>(null);
  const [vorgabe, setVorgabe] = useState({ drehung: 0, skala: 1, farbe: GEGNER_FARBEN[0] });
  const [auswahl, setAuswahl] = useState<string | null>(null);
  const [einrasten, setEinrasten] = useState(true);
  const [maus, setMaus] = useState<Punkt | null>(null);
  const [alt, setAlt] = useState(false);
  const [lineal, setLineal] = useState<Lineal | null>(null);
  const linealRef = useRef(lineal);
  linealRef.current = lineal;
  /** Lineal: Figur folgt dem gemessenen Weg */
  const [linealFigur, setLinealFigur] = useState(true);
  /** Messungen der anderen (live), Schlüssel = Tab */
  const [fremde, setFremde] = useState<Record<string, { wer: string; punkte: Hex[]; t: number }>>({});
  const [flaechenOffen, setFlaechenOffen] = useState(false);
  const [flaecheId, setFlaecheId] = useState<string | null>(null);
  const [flaechenGeist, setFlaechenGeist] = useState<{ ursprung: Punkt; figur?: string; winkel: number } | null>(null);
  const [vorgabeFl, setVorgabeFl] = useState<FlaechenVorgabe>({
    form: 'kegel',
    groesse: { ...STANDARD_GROESSE },
    breite: 5,
    farbe: FLAECHEN_FARBEN[0],
    anheften: true,
    nurDm: false,
    winkel: 30,
  });
  const [einstellungen, setEinstellungen] = useState(false);
  /** Panel „Stockwerke“ (P12) */
  const [stockPanel, setStockPanel] = useState(false);
  const [laedt, setLaedt] = useState(false);
  const [exportDaten, setExportDaten] = useState<{ d: GefechtsDaten; nebel: boolean } | null>(null);
  const [sichtPanel, setSichtPanel] = useState(false);
  /** DM: '' = alles, '*' = ganze Gruppe, sonst Figur-ID */
  const [ansichtWie, setAnsichtWie] = useState('');
  /** Spielleitung hört 'alles', 'nichts' oder ab der Figur mit dieser ID (P31) */
  const [hoeren, setHoeren] = useState(letztesHoeren);
  const [spielerListe, setSpielerListe] = useState<SpielerEintrag[]>([]);
  // Kampfleiste (P2): offen, solange ein Kampf läuft; „zentrieren“ gilt nur für diese Ansicht
  const [kampfOffen, setKampfOffen] = useState(() => !!gefechtsDaten(p.dokument.daten).kampf);
  const [zentrieren, setZentrieren] = useState(false);
  const [menue, setMenue] = useState<{ x: number; y: number; id: string; art: KampfTeilnehmer['art'] } | null>(null);
  const menueZu = useCallback(() => setMenue(null), []);
  const flaeche = useRef<SVGSVGElement>(null);
  const exportSvg = useRef<SVGSVGElement>(null);
  const dateiWahl = useRef<HTMLInputElement>(null);
  const zug = useRef<Zug | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  /** Zielmodus (P15): Klick, der beim Loslassen ohne Bewegung zählt */
  const zielKlick = useRef<{ pt: Punkt; ding: string | null } | null>(null);
  /** Lineal (P4): Figur läuft gerade den gemessenen Weg ab */
  const laeuft = useRef(false);
  const laufUhr = useRef(0);
  useEffect(() => () => window.clearTimeout(laufUhr.current), []);

  // ---------- Speichern, Lesemodus ----------
  const status = useAutoSpeichern(p.dokument, titel, ganz, p.onSpeichern, p.nurLesen);
  /** Während des Ziehens ausgelassener Stand vom Server */
  const verpasst = useRef(false);
  /** Figur, die gerade eine Treppe nimmt: die Ansicht folgt ihr, sobald der Server die neue Ebene schickt */
  const aufTreppe = useRef<string | null>(null);
  useEffect(() => {
    if (!p.nurLesen) return;
    // Während ein Spieler seine Figur zieht, nicht vom Abfrage-Takt zurücksetzen lassen
    if (zug.current?.art === 'schieben' || zug.current?.art === 'flaecheSchieben' || laeuft.current) {
      verpasst.current = true;
      return;
    }
    const neu = gefechtsDaten(p.dokument.daten);
    setGanz(neu);
    const f = aufTreppe.current && neu.figuren.find((x) => x.id === aufTreppe.current);
    if (f) setStockWahl(stockVon(f, neu.stockwerke));
    aufTreppe.current = null;
  }, [p.nurLesen, p.dokument.daten]);
  /** Aktion eines Spielers: danach (auch nach einer Ablehnung) gilt der Stand des Servers */
  const mitNeuLaden = <T,>(v: Promise<T>): Promise<T> => v.finally(() => p.onNeuLaden?.());

  // ---------- Rückgängig ----------
  const datenRef = useRef(daten);
  datenRef.current = daten;
  const ganzRef = useRef(ganz);
  ganzRef.current = ganz;
  // Rückgängig über die ganzen Daten (auch über einen Ebenenwechsel hinweg)
  const zurueck = useRef<GefechtsDaten[]>([]);
  const vor = useRef<GefechtsDaten[]>([]);
  // Gleichartige Änderungen kurz hintereinander (z. B. Tippen im Namensfeld) ergeben einen Schritt (P20)
  const letzteGruppe = useRef<{ gruppe: string; zeit: number } | null>(null);
  const merken = useCallback((gruppe?: string) => {
    const jetzt = Date.now();
    const l = letzteGruppe.current;
    letzteGruppe.current = gruppe ? { gruppe, zeit: jetzt } : null;
    if (gruppe && l && l.gruppe === gruppe && jetzt - l.zeit < 2000) return;
    zurueck.current.push(ganzRef.current);
    if (zurueck.current.length > 60) zurueck.current.shift();
    vor.current = [];
  }, []);
  /** Änderung mit Rückgängig-Schritt */
  const aendern = useCallback(
    (f: (d: GefechtsDaten) => GefechtsDaten) => {
      merken();
      setDaten(f(datenRef.current));
    },
    [merken, setDaten],
  );
  /** Änderung der ganzen Daten (alle Ebenen) mit Rückgängig-Schritt; gleiche `gruppe` kurz hintereinander = ein Schritt */
  const aendernGanz = useCallback(
    (f: (d: GefechtsDaten) => GefechtsDaten, gruppe?: string) => {
      merken(gruppe);
      setGanz(f(ganzRef.current));
    },
    [merken],
  );
  const rueckgaengig = useCallback(() => {
    const d = zurueck.current.pop();
    if (!d) return;
    vor.current.push(ganzRef.current);
    setGanz(mitNeuenMarken(d, ganzRef.current));
  }, []);
  const wiederholen = useCallback(() => {
    const d = vor.current.pop();
    if (!d) return;
    zurueck.current.push(ganzRef.current);
    setGanz(mitNeuenMarken(d, ganzRef.current));
  }, []);

  // ---------- Ansicht ----------
  const masse = kartenPixel(daten);
  const einpassen = useCallback(() => {
    const el = flaeche.current;
    if (!el) return;
    const r = masseOhneUebergang(el);
    const rand = p.nurLesen ? 20 : 40;
    // Im Editor liegt links die Palette (236 px) über der Fläche
    const links = p.nurLesen || r.width < 700 ? 0 : 236;
    const k = Math.min(3, Math.max(0.1, Math.min((r.width - links - 2 * rand) / masse.b, (r.height - 2 * rand - 40) / masse.h)));
    setSicht({ k, x: links + (r.width - links - masse.b * k) / 2, y: (r.height - 40 - masse.h * k) / 2 });
  }, [masse.b, masse.h, p.nurLesen]);
  useLayoutEffect(() => {
    einpassen();
    // nur bei anderer Kartengröße neu einpassen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [daten.breite, daten.hoehe]);

  const weltPunkt = (cx: number, cy: number): Punkt => {
    const r = flaeche.current!.getBoundingClientRect();
    return { x: (cx - r.left - sicht.x) / sicht.k, y: (cy - r.top - sicht.y) / sicht.k };
  };
  const zoom = (faktor: number, cx?: number, cy?: number) => {
    const r = flaeche.current!.getBoundingClientRect();
    const mx = (cx ?? r.left + r.width / 2) - r.left;
    const my = (cy ?? r.top + r.height / 2) - r.top;
    setSicht((s) => {
      const k = Math.min(6, Math.max(0.08, s.k * faktor));
      return { k, x: mx - ((mx - s.x) * k) / s.k, y: my - ((my - s.y) * k) / s.k };
    });
  };
  useEffect(() => {
    const el = flaeche.current;
    if (!el) return;
    const rad = (e: WheelEvent) => {
      e.preventDefault();
      zoom(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
    };
    el.addEventListener('wheel', rad, { passive: false });
    return () => el.removeEventListener('wheel', rad);
  });

  // ---------- Einrasten ----------
  /** Lage eines Stempels nach dem Einrasten: Feldmitte, bei Wänden/Türen die nächste Feldkante samt Winkel */
  const einrastLage = (art: string, pt: Punkt, drehung: number): { x: number; y: number; drehung: number } => {
    if (!einrasten || alt) return { x: Math.round(pt.x), y: Math.round(pt.y), drehung };
    if (stempelArt(art)?.einrasten === 'kante') {
      const k = naechsteKante(pt, LAYOUT);
      const umgedreht = (((drehung % 360) + 360) % 360) >= 180;
      return { x: r1(k.x), y: r1(k.y), drehung: k.winkel + (umgedreht ? 180 : 0) };
    }
    const m = hexZuPixel(pixelZuHex(pt, LAYOUT), LAYOUT);
    return { x: r1(m.x), y: r1(m.y), drehung };
  };
  /** Figuren und Lichter rasten auf Feldmitten ein (Alt = frei); Figuren am Spieltisch immer */
  const mitteLage = (pt: Punkt, immer = false): Punkt => {
    if (!immer && (!einrasten || alt)) return { x: Math.round(pt.x), y: Math.round(pt.y) };
    const m = hexZuPixel(pixelZuHex(pt, LAYOUT), LAYOUT);
    return { x: r1(m.x), y: r1(m.y) };
  };

  // ---------- Mauern (P22): Sperren für Sicht/Flächen und Bewegung ----------
  const sperrIdx = useMemo(() => {
    const s = sperren(daten);
    return { sicht: new WandIndex(s.sicht), bewegung: new WandIndex(s.bewegung) };
  }, [daten.stempel, daten.mauern]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Flächen und Ziele nur mit Sichtlinie (Einstellung „Mauern schirmen Zauberflächen ab“) */
  const flaechenFrei = useMemo(
    () => (daten.mauernFlaechen && sperrIdx.sicht.waende.length ? (von: Punkt, h: Hex) => sichtlinie(von, h, LAYOUT, sperrIdx.sicht) : undefined),
    [daten.mauernFlaechen, sperrIdx],
  );
  /** Zielwahl (P15): Ziele hinter voller Deckung nicht wählbar; Flächen je nach Einstellung */
  const zielSicht = useMemo<ZielSicht | undefined>(
    () => (sperrIdx.sicht.waende.length ? { frei: (von: Punkt, h: Hex) => sichtlinie(von, h, LAYOUT, sperrIdx.sicht), flaechen: daten.mauernFlaechen } : undefined),
    [sperrIdx, daten.mauernFlaechen],
  );
  /** Felder, die eine Figur von hier aus erreicht, oder undefined, wenn nichts sperrt */
  const erreichbarVon = (pt: Punkt): Set<string> | undefined => {
    if (!sperrIdx.bewegung.waende.length) return undefined;
    const h = pixelZuHex(pt, LAYOUT);
    if (!imRaster(h, daten.breite, daten.hoehe)) return undefined;
    return erreichbar(h, sperrIdx.bewegung, LAYOUT, daten);
  };

  // ---------- Bearbeiten ----------
  const gewaehlt = daten.stempel.find((s) => s.id === auswahl) ?? null;
  const stempelAendern = (id: string, a: Partial<GkStempel>) =>
    aendern((d) => ({ ...d, stempel: d.stempel.map((s) => (s.id === id ? { ...s, ...a } : s)) }));
  const ebeneSichtbar = (id: string) => daten.ebenen.find((e) => e.id === id)?.sichtbar !== false;

  const gewaehlteFigur = daten.figuren.find((f) => f.id === auswahl) ?? null;
  // Wurfkarten (P6): markierte Figur bzw. Gegner-Marker wird im Wurf-Dialog als Ziel vorgewählt
  const markiertesZiel = gewaehlteFigur || (gewaehlt && istGegnerMarker(gewaehlt.art)) ? auswahl : null;
  useEffect(() => {
    if (!p.nurLesen) zieleMarkieren(p.dokument.id, markiertesZiel ? [markiertesZiel] : []);
  }, [p.nurLesen, p.dokument.id, markiertesZiel]);
  const gewaehltesLicht = daten.lichter.find((l) => l.id === auswahl) ?? null;
  const gewaehltesGeraeusch = daten.geraeusche.find((g) => g.id === auswahl) ?? null;
  const gewaehlteQuelle = gewaehltesLicht ?? gewaehltesGeraeusch;
  const figurAendern = (id: string, a: Partial<GkFigur> & { entfernen?: (keyof GkFigur)[] }) =>
    aendern((d) => ({
      ...d,
      figuren: d.figuren.map((f) => {
        if (f.id !== id) return f;
        const { entfernen: weg, ...rest } = a;
        const neu: GkFigur = { ...f, ...rest };
        for (const k of weg ?? []) delete neu[k];
        return neu;
      }),
    }));
  const lichtAendern = (id: string, a: Partial<GkLicht>) => aendern((d) => ({ ...d, lichter: d.lichter.map((l) => (l.id === id ? { ...l, ...a } : l)) }));

  const geraeuschAendern = (id: string, a: Partial<GkGeraeusch>) =>
    aendernGanz((d) => ({ ...d, geraeusche: d.geraeusche.map((g) => (g.id === id ? { ...g, ...a } : g)) }), `geraeusch-${id}-${Object.keys(a).join()}`);

  const setzen = (pt: Punkt) => {
    if (!setzArt) return;
    if (setzArt === FIGUR) {
      const lage = mitteLage(pt);
      const n = daten.figuren.length;
      const f: GkFigur = { id: neueId(), name: `Figur ${n + 1}`, ...lage, groesse: 1, farbe: FIGUR_FARBEN[n % FIGUR_FARBEN.length], t: Date.now() };
      aendern((d) => ({ ...d, figuren: [...d.figuren, f] }));
      werkzeugWaehlen('auswahl');
      setAuswahl(f.id);
      return;
    }
    if (setzArt === GERAEUSCH) {
      if (ganz.geraeusche.length >= MAX_GERAEUSCHE) return p.onFehler(new Error(`Mehr als ${MAX_GERAEUSCHE} Geräuschquellen je Karte gehen nicht`));
      const g: GkGeraeusch = { id: neueId(), datei: '', ...mitteLage(pt), reichweite: 30, lautstaerke: 0.8, an: true };
      aendern((d) => ({ ...d, geraeusche: [...d.geraeusche, g] }));
      werkzeugWaehlen('auswahl');
      setAuswahl(g.id);
      return;
    }
    if (setzArt.startsWith(LICHT)) {
      const art = lichtArt(setzArt.slice(LICHT.length)) ?? LICHT_ARTEN[1];
      const l: GkLicht = { id: neueId(), art: art.id, ...mitteLage(pt), hell: art.hell, daemmrig: art.daemmrig, an: true };
      aendern((d) => ({ ...d, lichter: [...d.lichter, l] }));
      return;
    }
    const katalog = stempelArt(setzArt);
    const ebeneId = daten.ebenen.some((e) => e.id === katalog?.ebene) ? katalog!.ebene : daten.ebenen.find((e) => e.id === 'einrichtung')?.id ?? daten.ebenen[0].id;
    const lage = einrastLage(setzArt, pt, vorgabe.drehung);
    const gleicheArt = daten.stempel.filter((s) => s.art === setzArt).length;
    const s: GkStempel = {
      id: neueId(),
      art: setzArt,
      ...lage,
      skala: vorgabe.skala,
      ebene: ebeneId,
      ...(katalog?.gruppe === 'gegner' ? { farbe: vorgabe.farbe, name: String(gleicheArt + 1) } : {}),
    };
    aendern((d) => ({ ...d, stempel: [...d.stempel, s], ebenen: d.ebenen.map((e) => (e.id === ebeneId ? { ...e, sichtbar: true } : e)) }));
  };

  /**
   * Bestiarium (P8): Kreatur als Gegner-Marker setzen. Der Wertblock (Dokument mit `bibliothek` = srd:monster:<id>)
   * wird wiederverwendet oder einmal angelegt; Marker-Größe nach der Größe der Kreatur, Beschriftung fortlaufend.
   */
  const monsterSetzen = async (m: BibMonster, pt: Punkt) => {
    try {
      const schluessel = monsterSchluessel(m.id);
      let wb = (p.dokumente ?? []).find((d) => d.art === 'wertblock5e' && wertblock(d.daten).bibliothek === schluessel);
      if (!wb) {
        if (!p.onDokAnlegen) return;
        wb = await p.onDokAnlegen({ art: 'wertblock5e', titel: m.name, ordner: ORDNER_BESTIARIUM, verborgen: true, daten: wertblockAusMonster(m) });
      }
      const wbId = wb.id;
      const { art, skala } = gegnerMarkerFuer(m);
      const katalog = stempelArt(art);
      const lage = einrastLage(art, pt, 0);
      const id = neueId();
      aendern((d) => {
        const ebeneId = d.ebenen.some((e) => e.id === katalog?.ebene) ? katalog!.ebene : d.ebenen[0].id;
        const nr = d.stempel.filter((x) => x.wertblock === wbId).length + 1;
        const neu: GkStempel = { id, art, ...lage, skala, ebene: ebeneId, farbe: vorgabe.farbe, name: String(nr), wertblock: wbId };
        return { ...d, stempel: [...d.stempel, neu], ebenen: d.ebenen.map((e) => (e.id === ebeneId ? { ...e, sichtbar: true } : e)) };
      });
      werkzeugWaehlen('auswahl');
      setAuswahl(id);
    } catch (e) {
      p.onFehler(e);
    }
  };
  const ansichtsMitte = (): Punkt => {
    const r = flaeche.current!.getBoundingClientRect();
    return weltPunkt(r.left + r.width / 2, r.top + r.height / 2);
  };

  /** Figur eines Spielers ausblenden bzw. zurückholen (P35): ganze Daten, sie kann auf jeder Ebene stehen */
  const abwesend = (id: string) => {
    aendernGanz((d) => abwesendSetzen(d, id));
    if (ansichtWie === id) setAnsichtWie('');
    if (auswahl === id) setAuswahl(null);
    melden('Die Figur ist ausgeblendet. Zurückholen kannst du sie unter „👁 Sicht der Figuren“.');
  };
  const zurueckVonAbwesend = (id: string) => {
    const d = zurueckholen(ganzRef.current, id);
    aendernGanz(() => d);
    const f = d.figuren.find((x) => x.id === id);
    if (f) setStockWahl(stockVon(f, d.stockwerke));
  };

  const entfernen = useCallback(() => {
    if (!auswahl) return;
    // Jeder Spieler hat immer eine Figur (P35): Der Server setzt seine letzte gleich wieder ein
    const f = ganzRef.current.figuren.find((x) => x.id === auswahl);
    if (f?.spieler && spielerListe.some((s) => s.id === f.spieler && !s.gesperrt) && ![...ganzRef.current.figuren, ...ganzRef.current.abwesend].some((x) => x.id !== f.id && x.spieler === f.spieler))
      melden(`„${f.name}“ gehört einem Spieler und kommt deshalb wieder. Fehlt er heute, wähle an der Figur „Abwesend“.`);
    aendern((d) => ({
      ...d,
      stempel: d.stempel.filter((s) => s.id !== auswahl),
      figuren: d.figuren.filter((f) => f.id !== auswahl),
      lichter: d.lichter.filter((l) => l.id !== auswahl),
      geraeusche: d.geraeusche.filter((g) => g.id !== auswahl),
      ...(d.kampf ? { kampf: teilnehmerWeg(d.kampf, auswahl) } : {}),
    }));
    if (ansichtWie === auswahl) setAnsichtWie('');
    setAuswahl(null);
  }, [auswahl, aendern, ansichtWie, spielerListe]);

  const drehen = useCallback(
    (schritt: number) => {
      if (werkzeug === 'setzen') return setVorgabe((v) => ({ ...v, drehung: (v.drehung + schritt + 360) % 360 }));
      const s = datenRef.current.stempel.find((x) => x.id === auswahl);
      if (s) stempelAendern(s.id, { drehung: (((s.drehung + schritt) % 360) + 360) % 360 });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [werkzeug, auswahl, aendern],
  );
  const skalieren = useCallback(
    (richtung: 1 | -1) => {
      const naechste = (k: number) =>
        richtung > 0 ? (SKALEN.find((x) => x > k + 1e-6) ?? SKALEN.at(-1)!) : ([...SKALEN].reverse().find((x) => x < k - 1e-6) ?? SKALEN[0]);
      if (werkzeug === 'setzen') return setVorgabe((v) => ({ ...v, skala: naechste(v.skala) }));
      const s = datenRef.current.stempel.find((x) => x.id === auswahl);
      if (s) stempelAendern(s.id, { skala: naechste(s.skala) });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [werkzeug, auswahl, aendern],
  );
  const duplizieren = useCallback(() => {
    const s = datenRef.current.stempel.find((x) => x.id === auswahl);
    if (!s) return;
    const n = hexZuPixel({ q: 1, r: 0 }, { groesse: LAYOUT.groesse, x0: 0, y0: 0 });
    const kopie = { ...s, id: neueId(), x: r1(s.x + n.x), y: r1(s.y + n.y) };
    aendern((d) => ({ ...d, stempel: [...d.stempel, kopie] }));
    setAuswahl(kopie.id);
  }, [auswahl, aendern]);
  const nachVorne = (vorne: boolean) =>
    gewaehlt &&
    aendern((d) => {
      const rest = d.stempel.filter((s) => s.id !== gewaehlt.id);
      return { ...d, stempel: vorne ? [...rest, gewaehlt] : [gewaehlt, ...rest] };
    });

  const werkzeugWaehlen = (w: Werkzeug) => {
    setWerkzeug(w);
    if (w !== 'setzen') setSetzArt(null);
    if (w !== 'messen') setLineal(null);
    if (w !== 'mauer') mw.abbrechen();
    // Dächer und Treppen (P12) liegen im Panel „Stockwerke“
    if (w === 'dach' || w === 'treppe') setStockPanel(true);
    if (w === 'flaeche' || w === 'mauer' || w === 'boden') setStockPanel(false);
    // Mauern und Boden malen (P21) haben ein eigenes Panel
    if (w === 'mauer' || w === 'boden' || w === 'dach' || w === 'treppe') {
      setAuswahl(null);
      setEinstellungen(false);
      setSichtPanel(false);
      setFlaechenOffen(false);
    }
    if (w !== 'flaeche') setFlaechenGeist(null);
    else {
      setFlaechenOffen(true);
      setAuswahl(null);
      setEinstellungen(false);
      setSichtPanel(false);
    }
  };
  const artWaehlen = (art: string) => {
    if (setzArt === art) return werkzeugWaehlen('auswahl');
    setSetzArt(art);
    setWerkzeug('setzen');
    setAuswahl(null);
    setLineal(null);
    setVorgabe((v) => ({ ...v, drehung: 0 }));
  };

  // ---------- Lineal (P4) ----------
  const spielerModusFrueh = !!p.nurLesen && !!p.spielerId;
  /** Darf diese Ansicht die Figur bewegen? Spielleitung jede, Spieler nur die eigene */
  const darfZiehen = (f: GkFigur | undefined): f is GkFigur => !!f && (!p.nurLesen || (spielerModusFrueh && !!p.onZug && f.spieler === p.spielerId));
  /** Figur läuft Feld für Feld den Weg ab; Spieler melden am Ende die neue Lage */
  const wegLaufen = (id: string, alle: Hex[]) => {
    // Mauern (P22): die Figur bleibt vor der ersten Sperre stehen (Spielleitung mit Alt: frei)
    const felder = p.nurLesen || !alt ? wegKuerzen(alle, sperrIdx.bewegung, LAYOUT) : alle;
    if (felder.length < 2) return;
    window.clearTimeout(laufUhr.current);
    if (!p.nurLesen) merken();
    laeuft.current = true;
    let i = 1;
    const schritt = () => {
      const m = hexZuPixel(felder[i], LAYOUT);
      const lage = { x: r1(m.x), y: r1(m.y) };
      setDaten((d) => ({ ...d, figuren: d.figuren.map((f) => (f.id === id ? { ...f, ...lage, t: Date.now() } : f)) }));
      i++;
      if (i < felder.length) laufUhr.current = window.setTimeout(schritt, 90);
      else {
        laeuft.current = false;
        if (p.nurLesen && p.onZug) p.onZug({ figur: { id, ...lage } });
      }
    };
    schritt();
  };
  const linealBeenden = () => {
    const l = linealRef.current;
    if (!l) return;
    setLineal(null);
    if (l.figur && linealFigur) wegLaufen(l.figur, wegFelder(wegpunktDazu(l.punkte, l.ende)));
  };
  const wegpunktSetzen = () =>
    setLineal((l) => (l && l.punkte.length < MAX_WEGPUNKTE ? { ...l, punkte: wegpunktDazu(l.punkte, l.ende) } : l));
  /** Tasten während einer Messung: Leertaste = Wegpunkt, Enter = fertig, Esc = abbrechen */
  const linealTaste = (e: KeyboardEvent) => {
    if (!linealRef.current) return false;
    if (e.key === 'Escape') setLineal(null);
    else if (e.key === ' ') wegpunktSetzen();
    else if (e.key === 'Enter') linealBeenden();
    else return false;
    e.preventDefault();
    return true;
  };
  // Live (P1-Ereignisse): eigene Messung an alle anderen, höchstens etwa zehnmal je Sekunde
  const kannSenden = !p.nurLesen || (spielerModusFrueh && !!p.onZug);
  const senden = useRef({ letzte: 0, uhr: 0, aktiv: false, aus: false });
  useEffect(() => {
    const s = senden.current;
    if (!kannSenden || s.aus || (!lineal && !s.aktiv)) return;
    s.aktiv = !!lineal;
    const nutz = lineal
      ? { dok: p.dokument.id, punkte: wegpunktDazu(lineal.punkte, lineal.ende).map((h): [number, number] => [h.q, h.r]), ...(lineal.figur && linealFigur ? { figur: lineal.figur } : {}) }
      : { dok: p.dokument.id, punkte: null };
    const los = () => {
      s.letzte = Date.now();
      api.messung(p.welt, nutz).catch((e) => {
        if (e instanceof ApiFehler && e.status === 429) return; // kurz zu viel auf einmal, die nächste Messung geht wieder
        s.aus = true; // z. B. Karte liegt nicht (mehr) auf dem Spieltisch – nicht weiter versuchen
      });
    };
    window.clearTimeout(s.uhr);
    const warte = lineal ? Math.max(0, 100 - (Date.now() - s.letzte)) : 0;
    if (warte === 0) los();
    else s.uhr = window.setTimeout(los, warte);
  }, [lineal, linealFigur, kannSenden, p.welt, p.dokument.id]);
  useEffect(
    () => () => {
      const s = senden.current;
      window.clearTimeout(s.uhr);
      if (s.aktiv && !s.aus) api.messung(p.welt, { dok: p.dokument.id, punkte: null }).catch(() => {});
    },
    [p.welt, p.dokument.id],
  );
  // Messungen der anderen empfangen; ohne Nachricht verschwinden sie nach 20 s
  useLive(p.welt, (e) => {
    if (e.art !== 'messung' || e.dok !== p.dokument.id) return;
    const schluessel = e.quelle ?? e.wer ?? '?';
    setFremde((m) => {
      const n = { ...m };
      if (!e.punkte) delete n[schluessel];
      else n[schluessel] = { wer: e.wer ?? '?', punkte: e.punkte.map(([q, r]) => ({ q, r })), t: Date.now() };
      return n;
    });
  });
  const fremdeDa = Object.keys(fremde).length > 0;
  useEffect(() => {
    if (!fremdeDa) return;
    const uhr = window.setInterval(() => {
      const grenze = Date.now() - 20000;
      setFremde((m) => (Object.values(m).some((x) => x.t < grenze) ? Object.fromEntries(Object.entries(m).filter(([, x]) => x.t >= grenze)) : m));
    }, 5000);
    return () => window.clearInterval(uhr);
  }, [fremdeDa]);

  // ---------- Zauberflächen (P4) ----------
  const flaechenSpieler = spielerModusFrueh && !!p.onZug;
  /** Spielleitung: alle Flächen; Spieler: eigene */
  const darfFlaeche = (f: Flaeche) => !p.nurLesen || (flaechenSpieler && f.von === p.spielerId);
  const darfFlaechenSetzen = !p.nurLesen || flaechenSpieler;
  /** Setzen oder ändern: Spielleitung mit Rückgängig-Schritt, Spieler über den Server */
  const flaecheSpeichern = (roh: Flaeche) => {
    const neu = flaecheBereinigen({ ...roh, t: Date.now(), ...(p.nurLesen ? { von: p.spielerId } : {}) });
    if (!neu) return;
    const einsetzen = (d: GefechtsDaten): GefechtsDaten => ({
      ...d,
      flaechen: d.flaechen.some((x) => x.id === neu.id) ? d.flaechen.map((x) => (x.id === neu.id ? neu : x)) : [...d.flaechen, neu],
    });
    if (!p.nurLesen) return aendern(einsetzen);
    if (!flaechenSpieler) return;
    setDaten(einsetzen);
    mitNeuLaden(api.flaecheAktion(p.welt, { dok: p.dokument.id, flaeche: neu })).catch(p.onFehler);
  };
  const flaecheAendern = (id: string, a: Partial<Flaeche>) => {
    const f = datenRef.current.flaechen.find((x) => x.id === id);
    if (f && darfFlaeche(f)) flaecheSpeichern({ ...f, ...a });
  };
  const flaecheEntfernen = (id: string) => {
    const f = datenRef.current.flaechen.find((x) => x.id === id);
    if (!f || !darfFlaeche(f)) return;
    if (flaecheId === id) setFlaecheId(null);
    const weg = (d: GefechtsDaten): GefechtsDaten => ({ ...d, flaechen: d.flaechen.filter((x) => x.id !== id), flaechenWeg: { ...d.flaechenWeg, [id]: Date.now() } });
    if (!p.nurLesen) return aendern(weg);
    setDaten(weg);
    mitNeuLaden(api.flaecheAktion(p.welt, { dok: p.dokument.id, loeschen: id })).catch(p.onFehler);
  };
  /** Ziele zum Anheften: Spielleitung = Figuren und Gegner-Marker, Spieler = eigene Figuren */
  const anheftZiele = useMemo(
    () =>
      p.nurLesen
        ? daten.figuren.filter((f) => flaechenSpieler && f.spieler === p.spielerId).map((f) => ({ id: f.id, name: f.name }))
        : [
            ...daten.figuren.map((f) => ({ id: f.id, name: f.name })),
            ...daten.stempel.filter((s) => istGegnerMarker(s.art)).map((s) => ({ id: s.id, name: stempelName(s, daten.eigene) })),
          ],
    [p.nurLesen, p.spielerId, flaechenSpieler, daten.figuren, daten.stempel, daten.eigene],
  );
  const dingeLage = useMemo(() => [...daten.figuren, ...daten.stempel], [daten.figuren, daten.stempel]);
  const flaechenAnzeige = useMemo(
    () =>
      daten.flaechen.map((f) => {
        const u = flaechenUrsprung(f, dingeLage);
        return { f, u, felder: getroffeneFelder(f, u, LAYOUT, { breite: daten.breite, hoehe: daten.hoehe }, flaechenFrei) };
      }),
    [daten.flaechen, dingeLage, daten.breite, daten.hoehe, flaechenFrei],
  );
  const gewaehlteFlaeche = daten.flaechen.find((f) => f.id === flaecheId && darfFlaeche(f)) ?? null;

  // Tastatur
  useEffect(() => {
    const hoch = (e: KeyboardEvent) => e.key === 'Alt' && setAlt(false);
    const taste = (e: KeyboardEvent) => {
      const ziel = e.target as HTMLElement;
      if (ziel.closest('input, textarea, select, [contenteditable]')) {
        if (e.key === 'Escape') ziel.blur();
        return;
      }
      if (zm.taste(e)) return;
      if (linealTaste(e)) return;
      // Stockwerke (P12): Bild↑/Bild↓ wechselt die Ebene
      if ((e.key === 'PageUp' || e.key === 'PageDown') && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        stockSchritt(e.key === 'PageUp' ? 1 : -1);
        return;
      }
      if (sw.taste(e)) return;
      if (p.nurLesen) {
        if (e.key === 'Escape') setFlaecheId(null);
        return;
      }
      if (mw.taste(e)) return;
      if (e.key === 'Alt') {
        setAlt(true);
        e.preventDefault();
        return;
      }
      const strg = e.ctrlKey || e.metaKey;
      if (strg && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) wiederholen();
        else rueckgaengig();
      } else if (strg && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        wiederholen();
      } else if (strg && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        duplizieren();
      } else if (strg) {
        return;
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (flaecheId) flaecheEntfernen(flaecheId);
        else entfernen();
      } else if (e.key === 'r' || e.key === 'R') {
        drehen(e.shiftKey ? -60 : 60);
      } else if (e.key === '+' || e.key === '=') {
        skalieren(1);
      } else if (e.key === '-') {
        skalieren(-1);
      } else if (e.key === 'Escape') {
        if (flaecheId) setFlaecheId(null);
        else if (werkzeug === 'setzen' || werkzeug === 'messen' || werkzeug === 'flaeche' || werkzeug === 'mauer' || werkzeug === 'boden' || werkzeug === 'dach' || werkzeug === 'treppe') werkzeugWaehlen('auswahl');
        else setAuswahl(null);
      } else if (e.key === 'f' || e.key === 'F') {
        werkzeugWaehlen('flaeche');
      } else if (e.key === 'm' || e.key === 'M') {
        werkzeugWaehlen('messen');
      } else if (e.key === 'h' || e.key === 'H') {
        werkzeugWaehlen('hand');
      } else if (e.key === 'v' || e.key === 'V') {
        werkzeugWaehlen('auswahl');
      } else if (e.key === 'w' || e.key === 'W') {
        werkzeugWaehlen('mauer');
      } else if (e.key === 'b' || e.key === 'B') {
        werkzeugWaehlen(werkzeug === 'boden' ? 'auswahl' : 'boden');
      }
    };
    window.addEventListener('keydown', taste);
    window.addEventListener('keyup', hoch);
    return () => {
      window.removeEventListener('keydown', taste);
      window.removeEventListener('keyup', hoch);
    };
  });

  // ---------- Zeiger ----------
  const runter = (e: RPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 && e.button !== 1) return;
    const pt = weltPunkt(e.clientX, e.clientY);
    start.current = { x: e.clientX, y: e.clientY };
    const pan = () => {
      zug.current = { art: 'pan', sx: e.clientX, sy: e.clientY, x0: sicht.x, y0: sicht.y };
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    const ziel = e.target as Element;
    const figurId = ziel.closest('[data-figur]')?.getAttribute('data-figur');
    const figur = figurId ? daten.figuren.find((f) => f.id === figurId) : undefined;
    const griffId = ziel.closest('[data-flaeche]')?.getAttribute('data-flaeche');
    const griff = griffId ? daten.flaechen.find((f) => f.id === griffId && darfFlaeche(f)) : undefined;
    /** Fläche am Griff wählen und verschieben (löst sie von einer Figur) */
    const flaecheGreifen = (f: Flaeche) => {
      setFlaecheId(f.id);
      setFlaechenOffen(true);
      setAuswahl(null);
      setEinstellungen(false);
      setSichtPanel(false);
      zug.current = { art: 'flaecheSchieben', id: f.id, dx: pt.x - f.x, dy: pt.y - f.y, bewegt: false };
    };
    // Zielmodus (P15): Klick (ohne Bewegung) wählt Ziele bzw. setzt die Fläche; Ziehen verschiebt die Ansicht
    if (zm.aktiv && e.button === 0) {
      zielKlick.current = { pt, ding: figur?.id ?? ziel.closest('[data-stempel]')?.getAttribute('data-stempel') ?? null };
      return pan();
    }
    // Mauern (P22): Zeichenwerkzeug der Spielleitung; Spieler merken sich einen Klick auf eine Tür
    if (mw.runter(e, pt)) return;
    // Boden malen (P21)
    if (bw.runter(e, pt)) return;
    // Dächer malen, Treppen setzen (P12)
    if (sw.runter(e, pt)) return;
    // Spieltisch: Spieler ziehen nur ihre eigene Figur (der Server prüft das noch einmal)
    if (p.nurLesen) {
      if (e.button === 0 && werkzeug !== 'messen' && werkzeug !== 'flaeche' && figur && p.spielerId && figur.spieler === p.spielerId && p.onZug) {
        zug.current = { art: 'schieben', ding: 'figur', id: figur.id, dx: pt.x - figur.x, dy: pt.y - figur.y, bewegt: false, felder: erreichbarVon(figur) };
        return;
      }
    }
    if (e.button === 1 || werkzeug === 'hand') return pan();
    // Startbereich der Spieler (P35)
    if (werkzeug === 'start' && e.button === 0) {
      const feld = pixelZuHex(pt, LAYOUT);
      if (imRaster(feld, daten.breite, daten.hoehe)) {
        const m = hexZuPixel(feld, LAYOUT);
        aendern((d) => ({ ...d, start: aufEbene({ x: r1(m.x), y: r1(m.y), r: d.start?.r ?? 2 }, stockRef.current, ganzRef.current.stockwerke) }));
      }
      werkzeugWaehlen('auswahl');
      return;
    }
    if (werkzeug === 'setzen') {
      setzen(pt);
      return;
    }
    if (werkzeug === 'flaeche' && e.button === 0) {
      if (griff) return flaecheGreifen(griff);
      if (!darfFlaechenSetzen) return;
      // Ursprung: angeheftet an die Figur (bzw. den Gegner-Marker) unter dem Zeiger, sonst Feldmitte
      const stempelId = ziel.closest('[data-stempel]')?.getAttribute('data-stempel');
      const anker = vorgabeFl.anheften
        ? anheftZiele.find((z) => z.id === figur?.id || (!p.nurLesen && z.id === stempelId))
        : undefined;
      const lage = anker ? dingeLage.find((d) => d.id === anker.id) : undefined;
      const ursprung = lage ? { x: lage.x, y: lage.y } : mitteLage(pt);
      zug.current = { art: 'flaeche', ursprung, ...(lage ? { figur: lage.id } : {}), bewegt: false, winkel: vorgabeFl.winkel };
      setFlaechenGeist({ ursprung, ...(lage ? { figur: lage.id } : {}), winkel: vorgabeFl.winkel });
      setFlaecheId(null);
      return;
    }
    if (werkzeug === 'messen') {
      const h = pixelZuHex(pt, LAYOUT);
      const l = linealRef.current;
      if (l && l.modus === 'klicken') {
        // Klick = Wegpunkt; Klick aufs letzte Feld (oder Doppelklick) beendet
        if (hexGleich(h, l.punkte[l.punkte.length - 1])) linealBeenden();
        else setLineal({ ...l, punkte: l.punkte.length < MAX_WEGPUNKTE ? wegpunktDazu(l.punkte, h) : l.punkte, ende: h });
        return;
      }
      const mitFigur = linealFigur && darfZiehen(figur) ? figur : undefined;
      const anfang = mitFigur ? pixelZuHex(mitFigur, LAYOUT) : h;
      setLineal({ punkte: [anfang], ende: h, modus: 'ziehen', ...(mitFigur ? { figur: mitFigur.id } : {}) });
      zug.current = { art: 'messen' };
      return;
    }
    if (griff && werkzeug === 'auswahl' && !p.nurLesen) return flaecheGreifen(griff);
    // Auswahl: Figur, Licht oder Stempel getroffen?
    if (figur) {
      setAuswahl(figur.id);
      zug.current = { art: 'schieben', ding: 'figur', id: figur.id, dx: pt.x - figur.x, dy: pt.y - figur.y, bewegt: false, felder: erreichbarVon(figur) };
      return;
    }
    const lichtId = ziel.closest('[data-licht]')?.getAttribute('data-licht');
    const licht = lichtId ? daten.lichter.find((l) => l.id === lichtId) : undefined;
    if (licht) {
      setAuswahl(licht.id);
      zug.current = { art: 'schieben', ding: 'licht', id: licht.id, dx: pt.x - licht.x, dy: pt.y - licht.y, bewegt: false };
      return;
    }
    const geraeuschId = ziel.closest('[data-geraeusch]')?.getAttribute('data-geraeusch');
    const geraeusch = geraeuschId ? daten.geraeusche.find((g) => g.id === geraeuschId) : undefined;
    if (geraeusch) {
      setAuswahl(geraeusch.id);
      zug.current = { art: 'schieben', ding: 'geraeusch', id: geraeusch.id, dx: pt.x - geraeusch.x, dy: pt.y - geraeusch.y, bewegt: false };
      return;
    }
    const id = ziel.closest('[data-stempel]')?.getAttribute('data-stempel');
    const s = id ? daten.stempel.find((x) => x.id === id) : undefined;
    if (s) {
      setAuswahl(s.id);
      zug.current = { art: 'schieben', ding: 'stempel', id: s.id, dx: pt.x - s.x, dy: pt.y - s.y, bewegt: false };
      return;
    }
    setAuswahl(null);
    pan();
  };

  const bewegen = (e: RPointerEvent<SVGSVGElement>) => {
    const pt = weltPunkt(e.clientX, e.clientY);
    setMaus(pt);
    if (linealRef.current && werkzeug === 'messen') {
      const h = pixelZuHex(pt, LAYOUT);
      setLineal((l) => (l && !hexGleich(l.ende, h) ? { ...l, ende: h } : l));
    }
    const s0 = start.current;
    const weg = !!s0 && Math.hypot(e.clientX - s0.x, e.clientY - s0.y) >= KLICK_TOLERANZ;
    if (weg) zielKlick.current = null;
    if (mw.bewegen(e, pt, weg)) return;
    if (bw.bewegen(pt)) return;
    if (sw.bewegen(pt)) return;
    const z = zug.current;
    if (!z) return;
    if (z.art === 'pan') {
      setSicht((s) => ({ ...s, x: z.x0 + e.clientX - z.sx, y: z.y0 + e.clientY - z.sy }));
    } else if (z.art === 'flaeche') {
      if (!z.bewegt && !weg) return;
      z.bewegt = true;
      z.winkel = winkelZu(z.ursprung, pt, alt ? 0 : 30);
      const winkel = z.winkel;
      setFlaechenGeist((g) => (g && g.winkel !== winkel ? { ...g, winkel } : g));
    } else if (z.art === 'flaecheSchieben') {
      if (!z.bewegt) {
        if (!weg) return;
        z.bewegt = true;
        if (!p.nurLesen) merken();
      }
      const lage = mitteLage({ x: pt.x - z.dx, y: pt.y - z.dy });
      const t = Date.now();
      setDaten((d) => ({ ...d, flaechen: d.flaechen.map((f) => (f.id === z.id ? (flaecheBereinigen({ ...f, ...lage, figur: undefined, t }) ?? f) : f)) }));
    } else if (z.art === 'schieben') {
      const s0 = start.current;
      if (!z.bewegt) {
        if (s0 && Math.hypot(e.clientX - s0.x, e.clientY - s0.y) < KLICK_TOLERANZ) return;
        z.bewegt = true;
        if (!p.nurLesen) merken();
      }
      const ziel = { x: pt.x - z.dx, y: pt.y - z.dy };
      if (z.ding === 'figur') {
        const lage = mitteLage(ziel, p.nurLesen);
        // Mauern (P22): nur auf erreichbare Felder (Spielleitung mit Alt: frei)
        if (z.felder && (p.nurLesen || !alt) && !z.felder.has(hexSchluessel(pixelZuHex(lage, LAYOUT)))) return;
        setDaten((d) => ({ ...d, figuren: d.figuren.map((f) => (f.id === z.id ? { ...f, ...lage, t: Date.now() } : f)) }));
      } else if (z.ding === 'licht') {
        const lage = mitteLage(ziel);
        setDaten((d) => ({ ...d, lichter: d.lichter.map((l) => (l.id === z.id ? { ...l, ...lage } : l)) }));
      } else if (z.ding === 'geraeusch') {
        const lage = mitteLage(ziel);
        setDaten((d) => ({ ...d, geraeusche: d.geraeusche.map((g) => (g.id === z.id ? { ...g, ...lage } : g)) }));
      } else {
        setDaten((d) => ({
          ...d,
          stempel: d.stempel.map((s) => (s.id === z.id ? { ...s, ...einrastLage(s.art, ziel, s.drehung) } : s)),
        }));
      }
    }
  };
  const loslassen = () => {
    const z = zug.current;
    zug.current = null;
    start.current = null;
    const zk = zielKlick.current;
    zielKlick.current = null;
    if (mw.loslassen()) return;
    if (bw.loslassen()) return;
    if (sw.loslassen()) return;
    if (zk && zm.aktiv) {
      zm.klick(zk.pt, zk.ding);
      return;
    }
    if (z?.art === 'messen') {
      // Gezogen: Messung endet beim Loslassen; nur geklickt: weiter mit Klick-Wegpunkten
      const l = linealRef.current;
      if (l && l.modus === 'ziehen') {
        if (l.punkte.length > 1 || !hexGleich(l.punkte[0], l.ende)) linealBeenden();
        else setLineal({ ...l, modus: 'klicken' });
      }
      return;
    }
    if (z?.art === 'flaeche') {
      const form = vorgabeFl.form;
      const winkel = z.bewegt ? z.winkel : vorgabeFl.winkel;
      setVorgabeFl((v) => ({ ...v, winkel }));
      setFlaechenGeist(null);
      flaecheSpeichern({
        id: neueId(),
        form,
        x: r1(z.ursprung.x),
        y: r1(z.ursprung.y),
        winkel,
        groesse: vorgabeFl.groesse[form],
        ...(form === 'linie' ? { breite: vorgabeFl.breite } : {}),
        farbe: vorgabeFl.farbe,
        ...(z.figur ? { figur: z.figur } : {}),
        ...(!p.nurLesen && vorgabeFl.nurDm ? { nurDm: true } : {}),
      });
      return;
    }
    if (z?.art === 'flaecheSchieben') {
      const f = datenRef.current.flaechen.find((x) => x.id === z.id);
      if (z.bewegt && f && p.nurLesen && flaechenSpieler) mitNeuLaden(api.flaecheAktion(p.welt, { dok: p.dokument.id, flaeche: f })).catch(p.onFehler);
      return;
    }
    if (p.nurLesen && z?.art === 'schieben' && z.bewegt && p.onZug) {
      const f = datenRef.current.figuren.find((x) => x.id === z.id);
      if (f) p.onZug({ figur: { id: f.id, x: f.x, y: f.y } });
    } else if (verpasst.current) p.onNeuLaden?.();
    verpasst.current = false;
  };
  /** Doppelklick auf eine Tür: öffnen/schließen (Spielleitung) */
  const doppelklick = (e: RMouseEvent<SVGSVGElement>) => {
    if (p.nurLesen) return;
    if (mw.doppelklick(e, weltPunkt(e.clientX, e.clientY))) return;
    // Wegen setPointerCapture zielt der Doppelklick auf die Fläche selbst: Element unter dem Zeiger suchen
    const id = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-stempel]')?.getAttribute('data-stempel');
    const s = id ? daten.stempel.find((x) => x.id === id) : undefined;
    if (s && stempelArt(s.art)?.gruppe === 'tuer') stempelAendern(s.id, { offen: s.offen ? undefined : true });
  };

  // ---------- Eigene Stempel ----------
  const eigenesHochladen = async (e: ChangeEvent<HTMLInputElement>) => {
    const datei = e.target.files?.[0];
    e.target.value = '';
    if (!datei) return;
    setLaedt(true);
    try {
      const url = await alsDataUrl(datei);
      const { b, h } = await bildGroesse(url);
      const { datei: name } = await api.bildHochladen(p.welt, datei.name, url);
      // Längere Seite = 1 Feld; danach frei skalierbar
      const m = Math.max(b, h) || 1;
      const eigen = { id: neueId(), name: datei.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Eigener Stempel', bild: name, b: r2(b / m), h: r2(h / m) };
      aendern((d) => ({ ...d, eigene: [...d.eigene, eigen] }));
      artWaehlen(EIGEN + eigen.id);
    } catch (err) {
      p.onFehler(err);
    } finally {
      setLaedt(false);
    }
  };
  const eigenesEntfernen = (id: string) => {
    const benutzt = ganz.stempel.filter((s) => s.art === EIGEN + id).length;
    if (benutzt && !confirm(`Dieser Stempel liegt ${benutzt}× auf der Karte. Vorlage und alle gesetzten Stempel entfernen?`)) return;
    // Alle Ebenen (P12)
    aendernGanz((d) => ({ ...d, eigene: d.eigene.filter((x) => x.id !== id), stempel: d.stempel.filter((s) => s.art !== EIGEN + id) }));
    if (setzArt === EIGEN + id) werkzeugWaehlen('auswahl');
  };

  // ---------- Export ----------
  const geheim = useMemo(() => geheimPruefer(p.cards), [p.cards]);
  const mitDm = useMemo(
    () => !p.nurLesen && (daten.sicht || daten.daecher.length > 0 || JSON.stringify(gefechtsDaten(schwaerzen(ohneNurDm(daten), geheim))) !== JSON.stringify(gefechtsDaten(daten))),
    [p.nurLesen, daten, geheim],
  );

  const pngExport = async (spieler = false) => {
    // Für Spieler: derselbe Filter wie am Spieltisch (P24), mit dem, was die Gruppe sieht
    const d = spieler ? aufStock(gefechtsDaten(schwaerzen(gefechtFuerSpieler(ganz, bogenDaten, { stock }), geheim)), stock) : daten;
    await gefechtskartePng({
      d,
      welt: p.welt,
      dateiname: `${titel.trim() || 'Gefechtskarte'}${spieler ? ' (Spieler)' : ''}.png`,
      // Die Export-SVG wird kurz mit den gewünschten Daten gezeichnet und kopiert
      svgFuer: (x) => {
        flushSync(() => setExportDaten({ d: x, nebel: spieler }));
        const kopie = exportSvg.current!.cloneNode(true) as SVGSVGElement;
        flushSync(() => setExportDaten(null));
        return kopie;
      },
      onFehler: p.onFehler,
    });
  };

  // ---------- Darstellung ----------
  const bildUrl = useCallback((datei: string) => api.bildUrl(p.welt, datei), [p.welt]);
  const pfad = useMemo(() => rasterPfad(daten.breite, daten.hoehe), [daten.breite, daten.hoehe]);
  const folge = useMemo(() => zeichenFolge(daten), [daten]);
  // ---------- Sicht (N10) und Dächer (P12): components/useGefechtsSicht.ts ----------
  const {
    bogenDaten,
    spielerModus,
    blick,
    erkundet,
    dachDm,
    offeneDaecher,
    dachUeberNebel,
    sichtbareFiguren,
    sichtbareLichter,
    sichtbareGeraeusche,
    sichtbareStempel,
  } = useGefechtsSicht({ daten, setDaten, folge, ansichtWie, stock, nurLesen: p.nurLesen, spielerId: p.spielerId, dokumente: p.dokumente });

  // ---------- Geräuschquellen (P31): was die Spielleitung hört ----------
  const hoerFigur = ganz.figuren.find((f) => f.id === hoeren);
  const hoerWert = hoerFigur || hoeren === 'nichts' ? hoeren : 'alles';
  const klaenge = useMemo(
    () => (p.nurLesen || hoerWert === 'nichts' ? [] : hoerbar(ganz.geraeusche, hoerFigur ? [hoerFigur] : null, LAYOUT, ganz.stockwerke)),
    [p.nurLesen, hoerWert, hoerFigur, ganz.geraeusche, ganz.stockwerke],
  );

  // ---------- Verschachtelte Karten (P31): Gefechtskarte als Ziel ----------
  const kette = useMemo(() => (p.nurLesen ? [] : elternKette(p.dokumente ?? [], p.dokument.id)), [p.nurLesen, p.dokumente, p.dokument.id]);
  const [uebergang] = useState(hineinzoomenStil);

  // ---------- Zielmodus (P15) ----------
  const zm = useZielmodus({
    welt: p.welt,
    dokId: p.dokument.id,
    dm: !p.nurLesen,
    spielerId: p.spielerId,
    bereit: !p.nurLesen || (spielerModusFrueh && !!p.onZug),
    daten,
    dokumente: p.dokumente ?? [],
    figuren: sichtbareFiguren,
    stempel: sichtbareStempel,
    istGegner: istGegnerMarker,
    markiert: markiertesZiel,
    maus,
    alt,
    inv: 1 / sicht.k,
    onFlaeche: flaecheSpeichern,
    sicht: zielSicht,
    onStart: () => {
      setLineal(null);
      setFlaechenGeist(null);
      setMenue(null);
      if (werkzeug === 'setzen' || werkzeug === 'flaeche') werkzeugWaehlen('auswahl');
    },
  });

  /** Stand vom Server: erst ergänzte Spielerfiguren (P35), damit ihre Marken erhalten bleiben, dann alles Übrige */
  const mitServer = (d: GefechtsDaten, server: GefechtsDaten): GefechtsDaten => {
    const f = figurenVomServer(d, server);
    return vomServerMischen(f, server) ?? f;
  };
  // Editor: Beim Öffnen und wenn sich die Spieler ändern, ergänzt der Server fehlende Figuren (P35); dazu die Spielerliste
  useLiveAbfrage(
    p.welt,
    async () => {
      const [r, l] = await Promise.all([api.karteOeffnen(p.welt, p.dokument.id), api.spieler(p.welt)]);
      setSpielerListe(l.map((s) => ({ id: s.id, name: s.name, ...(s.gesperrt ? { gesperrt: true } : {}) })));
      const server = gefechtsDaten(r.dokument.daten);
      setGanz((d) => mitServer(d, server));
    },
    (e) => e.art === 'spieler',
    { aktiv: !p.nurLesen, nurLive: true },
  );
  // Antwort nach dem Speichern: Darin steht, was der Server ergänzt hat (z. B. eine gelöschte Spielerfigur)
  useEffect(() => {
    if (p.nurLesen) return;
    const server = gefechtsDaten(p.dokument.daten);
    setGanz((d) => figurenVomServer(d, server));
  }, [p.nurLesen, p.dokument.daten]);
  // Figuren, die Spieler gezogen haben, vom Server übernehmen
  // Live-Abgleich (P1): bei jedem Spielerzug auf dieser Karte, ohne Verbindung alle 3 s
  const mitSpielerFiguren = !p.nurLesen && ganz.figuren.some((f) => f.spieler);
  useLiveAbfrage(
    p.welt,
    async () => {
      const t = await api.tisch(p.welt);
      if (t.dokument && t.dokument.id === p.dokument.id) {
        const server = gefechtsDaten(t.dokument.daten);
        setGanz((d) => {
          const neu = mitServer(d, server);
          // Kampfleiste (P2): würfeln Spieler vor dem Start selbst, gleich neu sortieren
          if (!neu.kampf || neu.kampf === d.kampf || neu.kampf.runde > 0) return neu;
          return { ...neu, kampf: { ...neu.kampf, teilnehmer: ordnen(neu.kampf.teilnehmer, (x) => iniBonus(x, neu, p.dokumente ?? []).wert) } };
        });
      }
    },
    (e) => e.art === 'figur' && e.dok === p.dokument.id,
    { aktiv: mitSpielerFiguren || spielerListe.length > 0, sofort: false },
  );

  // ---------- Kampfleiste (P2) ----------
  const doks = useMemo(() => p.dokumente ?? [], [p.dokumente]);
  const kampfDa = !!daten.kampf;
  useEffect(() => {
    setKampfOffen(kampfDa); // öffnet bei Kampfbeginn, klappt nach „Kampf beenden“ ein
  }, [kampfDa]);
  const kampfAendern = useCallback(
    (f: KampfAenderung) =>
      // Ganze Daten: Teilnehmer auf allen Ebenen (P12)
      aendernGanz((d) => {
        const kampf = f(d.kampf, d);
        return kampf === d.kampf ? d : { ...d, kampf };
      }),
    [aendernGanz],
  );
  // Spielleitung: Namen für Spieler mitführen und TP von Figuren mit 5e-Bogen aus dem Bogen spiegeln
  // (nur wenn sich der Bogen geändert hat – sonst würde ein gerade hier gesetzter Wert zurückspringen)
  const bogenGesehen = useRef(new Map<string, string>());
  useEffect(() => {
    // Ganze Daten: Teilnehmer können auf allen Ebenen stehen (P12)
    const d = ganzRef.current;
    if (p.nurLesen || !d.kampf) return;
    {
      let geaendert = false;
      const teilnehmer = d.kampf.teilnehmer.map((t) => {
        let n = t;
        const name = teilnehmerName(t, d, doks);
        if (name !== t.name) n = { ...n, name };
        const bogenId = t.art === 'figur' ? d.figuren.find((f) => f.id === t.id)?.bogen : undefined;
        const bogen = bogenId ? doks.find((x) => x.id === bogenId && x.art === 'charakterbogen5e') : undefined;
        if (bogen) {
          const b = charakterbogen(bogen.daten);
          const schluessel = `${b.tpAktuell}/${b.tpMax}`;
          if (bogenGesehen.current.get(bogen.id) !== schluessel || n.tp === undefined || n.tpMax === undefined) {
            bogenGesehen.current.set(bogen.id, schluessel);
            if (n.tp !== b.tpAktuell || n.tpMax !== b.tpMax) n = { ...n, tp: b.tpAktuell, tpMax: b.tpMax, t: Date.now() };
          }
        }
        if (t.art === 'gegner' && n.tp === undefined && n.tpMax === undefined) {
          const tp = wertblockTp(doks, d.stempel.find((s) => s.id === t.id)?.wertblock);
          if (tp !== undefined) n = { ...n, tp, tpMax: tp, t: Date.now() };
        }
        if (n !== t) geaendert = true;
        return n;
      });
      // Kein Rückgängig-Schritt; hat sich der Kampf inzwischen geändert, läuft der Abgleich danach erneut
      const kampf = d.kampf;
      if (geaendert) setGanz((cur) => (cur.kampf === kampf ? { ...cur, kampf: { ...kampf, teilnehmer } } : cur));
    }
  }, [p.nurLesen, ganz.kampf, ganz.figuren, ganz.stempel, doks]);
  const bogenTp = (bogenId: string, tp: number) => {
    const bogen = doks.find((x) => x.id === bogenId && x.art === 'charakterbogen5e');
    if (!bogen) return;
    const daten = bogen.daten && typeof bogen.daten === 'object' ? (bogen.daten as Record<string, unknown>) : {};
    bogenGesehen.current.set(bogenId, `${tp}/${charakterbogen(daten).tpMax}`);
    p.onSpeichern({ ...bogen, daten: { ...daten, tpAktuell: tp } }).catch(fehlerMelden('TP im Charakterbogen nicht gespeichert'));
  };
  // Spieler: eigene Initiative/TP – sofort anzeigen, der Server prüft und verteilt
  const spielerAktion = (a: { id: string; tp: number } | { id: string; iniWuerfeln: true }) => {
    if ('tp' in a)
      setDaten((d) =>
        d.kampf ? { ...d, kampf: { ...d.kampf, teilnehmer: d.kampf.teilnehmer.map((t) => (t.id === a.id ? { ...t, tp: a.tp } : t)) } } : d,
      );
    mitNeuLaden(api.kampfAktion(p.welt, { dok: p.dokument.id, ...a })).then((r) => r.wurf && wurfZeigen(r.wurf), p.onFehler);
  };
  /** Lage eines Teilnehmers auf der Karte (nur, wenn er in dieser Ansicht zu sehen ist) und Radius für den Ring */
  const teilnehmerLage = (id: string | undefined): (Punkt & { r: number }) | null => {
    if (!id) return null;
    const f = sichtbareFiguren.find((x) => x.id === id);
    if (f) return { x: f.x, y: f.y, r: f.groesse * FELD_PX * 0.43 + 7 };
    const s = sichtbareStempel.find((x) => x.id === id);
    if (!s) return null;
    const g = grundGroesse(s, daten.eigene);
    return { x: s.x, y: s.y, r: (Math.max(g.b, g.h) * FELD_PX * s.skala) / 2 + 7 };
  };
  const zentrierenAuf = (pt: Punkt) => {
    const el = flaeche.current;
    if (!el) return;
    const r = masseOhneUebergang(el);
    setSicht((s) => ({ ...s, x: r.width / 2 - pt.x * s.k, y: r.height / 2 - pt.y * s.k }));
  };
  const aktivLage = teilnehmerLage(daten.kampf?.aktiv);
  const aktivSchluessel = daten.kampf?.aktiv ? `${daten.kampf.runde}:${daten.kampf.aktiv}` : '';
  useEffect(() => {
    if (zentrieren && aktivLage) zentrierenAuf(aktivLage);
    // nur beim Zugwechsel (oder Einschalten), nicht bei jeder Bewegung
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aktivSchluessel, zentrieren]);
  /**
   * Rechtsklick auf Figur oder Gegner-Marker: Figuren-Schnellmenü (P3) mit den Kampf-Punkten aus P2.
   * Spieler am Spieltisch nur auf ihrer eigenen Figur (der Server prüft das noch einmal).
   */
  const kontextMenue = (e: RMouseEvent<SVGSVGElement>) => {
    if (menueOeffnen(e.clientX, e.clientY)) e.preventDefault();
  };
  /** Schnellmenü an einer Bildschirmstelle öffnen (Rechtsklick, langer Fingerdruck P19); false = keine Figur dort */
  const menueOeffnen = (cx: number, cy: number): boolean => {
    const el = document.elementFromPoint(cx, cy);
    const figurId = el?.closest('[data-figur]')?.getAttribute('data-figur');
    const stempelId = el?.closest('[data-stempel]')?.getAttribute('data-stempel');
    const s = stempelId ? daten.stempel.find((x) => x.id === stempelId) : undefined;
    const ziel = figurId ? { id: figurId, art: 'figur' as const } : s && istGegnerMarker(s.art) ? { id: s.id, art: 'gegner' as const } : null;
    if (!ziel) return false;
    if (p.nurLesen && !(spielerModus && p.onZug && ziel.art === 'figur' && daten.figuren.find((f) => f.id === ziel.id)?.spieler === p.spielerId)) return false;
    setMenue({ x: cx, y: cy, ...ziel });
    return true;
  };
  /** Marken einer Figur ändern: Spielleitung mit Rückgängig-Schritt, Spieler über den Server (eigene Figur) */
  const markenAendern = (id: string, a: MarkenAenderung) => {
    const jetzt = Date.now();
    if (!p.nurLesen) {
      aendern((d) => ({ ...d, marken: { ...d.marken, [id]: markeAendern(d.marken[id], a, jetzt) } }));
      return;
    }
    if (!spielerModus || !p.onZug) return;
    setDaten((d) => ({ ...d, marken: { ...d.marken, [id]: markeAendern(d.marken[id], a, jetzt) } }));
    mitNeuLaden(api.markenAktion(p.welt, { dok: p.dokument.id, id, ...a })).catch(p.onFehler);
  };
  /** TP aus dem Schnellmenü – dieselben Daten wie die Kampfleiste (bei Figuren mit 5e-Bogen auch dorthin) */
  const tpSetzen = (id: string, eingabe: string) => {
    const t = daten.kampf?.teilnehmer.find((x) => x.id === id);
    const a = t && tpAenderung(t, eingabe);
    if (!t || !a) return;
    if (p.nurLesen) {
      if (spielerModus && p.onZug) spielerAktion({ id, tp: a.tp });
      return;
    }
    kampfAendern((alt) => alt && { ...alt, teilnehmer: alt.teilnehmer.map((x) => (x.id === id ? { ...x, ...a, t: Date.now() } : x)) });
    const bogen = t.art === 'figur' ? daten.figuren.find((f) => f.id === id)?.bogen : undefined;
    if (bogen) bogenTp(bogen, a.tp);
  };
  /** Stockwerke (P12): Figur bzw. Gegner auf ein Feld einer anderen Ebene stellen (Treppe; Spielleitung auch frei) */
  const treppeNehmen = (m: { id: string; art: KampfTeilnehmer['art'] }, nach: TreppenEnde, treppe?: string) => {
    const t = Date.now();
    const setze = <X extends { x: number; y: number; stock?: string }>(x: X, mitT: boolean): X =>
      aufEbene({ ...x, x: nach.x, y: nach.y, ...(mitT ? { t } : {}) }, nach.stock, ganzRef.current.stockwerke);
    const f = (g: GefechtsDaten): GefechtsDaten =>
      m.art === 'figur' ? { ...g, figuren: g.figuren.map((x) => (x.id === m.id ? setze(x, true) : x)) } : { ...g, stempel: g.stempel.map((x) => (x.id === m.id ? setze(x, false) : x)) };
    if (!p.nurLesen) {
      aendernGanz(f);
      setStockWahl(nach.stock);
      setAuswahl(m.id);
      return;
    }
    // Spieler: Wohin die Treppe führt, weiß nur der Server (P24)
    if (!spielerModus || !p.onZug || m.art !== 'figur' || !treppe) return;
    aufTreppe.current = m.id;
    p.onZug({ figur: { id: m.id, treppe } });
  };
  const menuePunkte = (m: NonNullable<typeof menue>): MenuePunkt[] => {
    const punkte: MenuePunkt[] = [];
    const ding = m.art === 'figur' ? daten.figuren.find((f) => f.id === m.id) : daten.stempel.find((s) => s.id === m.id);
    if (ding) for (const z of treppenZiele(ganz, stock, ding)) punkte.push({ label: z.text, icon: z.hoch ? '⬆' : '⬇', onClick: () => treppeNehmen(m, z.nach, z.treppe.id) });
    if (p.nurLesen) return punkte;
    if (ding && ganz.stockwerke.length > 1)
      for (const s of [...stockFolge(ganz.stockwerke)].reverse())
        if (s.id !== stock) punkte.push({ label: `Auf „${s.name}“ stellen (gleiches Feld)`, icon: '🏢', onClick: () => treppeNehmen(m, { stock: s.id, x: ding.x, y: ding.y }) });
    if (ding && 'spieler' in ding && ding.spieler) punkte.push({ label: 'Abwesend (ausblenden)', icon: '💤', onClick: () => abwesend(m.id) });
    const t = daten.kampf?.teilnehmer.find((x) => x.id === m.id);
    const offeneGegner = daten.stempel.filter((x) => istGegnerMarker(x.art) && !daten.kampf?.teilnehmer.some((y) => y.id === x.id));
    if (!t)
      punkte.push({
        label: 'In den Kampf',
        icon: '⚔️',
        onClick: () => {
          kampfAendern((alt, d) => teilnehmerDazu(alt ?? neuerKampf(), [teilnehmerFuer(m, d, doks)]));
          setKampfOffen(true);
        },
      });
    else {
      punkte.push({ label: 'Aus dem Kampf nehmen', icon: '✕', onClick: () => kampfAendern((alt) => alt && teilnehmerWeg(alt, m.id)) });
      punkte.push({
        label: t.verborgen ? 'Für Spieler zeigen' : 'Vor Spielern verbergen',
        icon: t.verborgen ? '👁' : '🙈',
        onClick: () => kampfAendern((alt) => alt && { ...alt, teilnehmer: alt.teilnehmer.map((x) => (x.id === m.id ? { ...x, verborgen: x.verborgen ? undefined : true } : x)) }),
      });
    }
    if (m.art === 'gegner' && offeneGegner.length > (t ? 0 : 1))
      punkte.push({
        label: `Alle Gegner in den Kampf (${offeneGegner.length})`,
        icon: '◆',
        onClick: () => {
          kampfAendern((alt, d) => teilnehmerDazu(alt ?? neuerKampf(), offeneGegner.map((x) => teilnehmerFuer({ id: x.id, art: 'gegner' }, d, doks))));
          setKampfOffen(true);
        },
      });
    return punkte;
  };

  const mausFeld = maus ? pixelZuHex(maus, LAYOUT) : null;
  const mausImRaster = mausFeld && imRaster(mausFeld, daten.breite, daten.hoehe);
  const inv = 1 / sicht.k;

  // ---------- Mauern (P22) ----------
  const mw = useMauerWerkzeug({
    daten,
    dm: !p.nurLesen,
    aktiv: !p.nurLesen && werkzeug === 'mauer',
    einrastenAn: einrasten,
    aendern,
    setDaten,
    merken,
    inv,
    maus,
    spielerId: spielerModus && p.onZug ? p.spielerId : undefined,
    onTuerSpieler: (id, zustand) => mitNeuLaden(api.tuerAktion(p.welt, { dok: p.dokument.id, id, zustand })),
    onFehler: p.onFehler,
    onSchliessen: () => werkzeugWaehlen('auswahl'),
  });

  // ---------- Kartengrafik (P21) ----------
  const stufe = useGrafikStufe();
  const grafikId = 'gkg' + useId().replace(/[^\w-]/g, '');
  const grafik = useMemo(() => ({ stufe, id: grafikId }), [stufe, grafikId]);
  const bw = useBodenWerkzeug({
    daten,
    aktiv: !p.nurLesen && werkzeug === 'boden',
    setDaten,
    merken,
    maus,
    inv,
    onSchliessen: () => werkzeugWaehlen('auswahl'),
  });

  // ---------- Stockwerke und Dächer (P12) ----------
  const sw = useStockWerkzeug({
    daten,
    ganz,
    stock,
    setStock: setStockWahl,
    werkzeug: !p.nurLesen && (werkzeug === 'dach' || werkzeug === 'treppe') ? werkzeug : null,
    setWerkzeug: (w) => werkzeugWaehlen(w ?? 'auswahl'),
    offen: !p.nurLesen && stockPanel && !einstellungen && !sichtPanel && !gewaehlteFigur && !gewaehlteQuelle && !gewaehlt && werkzeug !== 'mauer' && werkzeug !== 'boden',
    setOffen: setStockPanel,
    setDaten,
    aendernGanz,
    merken,
    maus,
    inv,
  });
  /** Wählbare Ebenen: Spieler nur mit eigener Figur */
  const stockErlaubt = eigeneStocks ? new Set(eigeneStocks.length ? eigeneStocks : [ersteStock]) : undefined;
  const stockSchritt = (richtung: 1 | -1) => {
    const folge = stockFolge(ganz.stockwerke).filter((s) => !stockErlaubt || stockErlaubt.has(s.id));
    const i = folge.findIndex((s) => s.id === stock);
    const n = folge[i + richtung];
    if (n) setStockWahl(n.id);
  };
  const darunter = stockDarunter(ganz.stockwerke, stock);
  const unten = darunter && !daten.boden && (ganz.durchscheinen === 'alle' || (ganz.durchscheinen === 'dm' && !p.spielerId)) ? aufStock(ganz, darunter.id) : null;

  const geist = (() => {
    if (werkzeug !== 'setzen' || !setzArt || !maus) return null;
    if (setzArt === GERAEUSCH)
      return (
        <g className="gk-geist" pointerEvents="none">
          <GeraeuschSvg g={{ id: 'geist', datei: '', ...mitteLage(maus), reichweite: 30, lautstaerke: 1, an: true }} markiert />
        </g>
      );
    if (setzArt === FIGUR || setzArt.startsWith(LICHT)) {
      const m = mitteLage(maus);
      const art = lichtArt(setzArt.slice(LICHT.length));
      return (
        <g className="gk-geist" pointerEvents="none">
          {setzArt === FIGUR ? (
            <FigurSvg f={{ id: 'geist', name: `Figur ${daten.figuren.length + 1}`, ...m, groesse: 1, farbe: FIGUR_FARBEN[daten.figuren.length % FIGUR_FARBEN.length] }} bildUrl={bildUrl} />
          ) : (
            <LichtSvg l={{ id: 'geist', art: art?.id ?? 'eigen', ...m, hell: art?.hell ?? 20, daemmrig: art?.daemmrig ?? 40, an: true }} markiert />
          )}
        </g>
      );
    }
    const lage = einrastLage(setzArt, maus, vorgabe.drehung);
    const s: GkStempel = { id: 'geist', art: setzArt, ...lage, skala: vorgabe.skala, ebene: '', farbe: vorgabe.farbe };
    return (
      <g className="gk-geist" pointerEvents="none">
        <StempelSvg s={s} eigene={daten.eigene} bildUrl={bildUrl} />
      </g>
    );
  })();

  const auswahlRahmen = (s: GkStempel) => {
    const { b, h } = grundGroesse(s, daten.eigene);
    const w = b * FELD_PX * s.skala + 8 * inv;
    const hh = h * FELD_PX * s.skala + 8 * inv;
    return (
      <rect
        className="gk-markiert"
        transform={`translate(${s.x},${s.y}) rotate(${s.drehung})`}
        x={-w / 2}
        y={-hh / 2}
        width={w}
        height={hh}
        strokeWidth={2 * inv}
        strokeDasharray={`${6 * inv} ${4 * inv}`}
        pointerEvents="none"
      />
    );
  };

  const linealWeg = lineal ? wegpunktDazu(lineal.punkte, lineal.ende) : [];
  const linealMass = wegAbschnitte(linealWeg);
  /** Vorschau einer neuen Fläche: beim Ziehen die gezogene, sonst am Zeiger */
  const flaechenVorschau = (() => {
    if (werkzeug !== 'flaeche' || !darfFlaechenSetzen) return null;
    const g = flaechenGeist ?? (maus && !zug.current ? { ursprung: mitteLage(maus), winkel: vorgabeFl.winkel } : null);
    if (!g) return null;
    const f = { id: 'geist', form: vorgabeFl.form, winkel: g.winkel, groesse: vorgabeFl.groesse[vorgabeFl.form], breite: vorgabeFl.breite, farbe: vorgabeFl.farbe };
    return <FlaecheSvg f={f} ursprung={g.ursprung} felder={getroffeneFelder(f, g.ursprung, LAYOUT, { breite: daten.breite, hoehe: daten.hoehe }, flaechenFrei)} inv={inv} geist />;
  })();
  const flaechenSichtbar = flaechenOffen && (p.nurLesen ? flaechenSpieler : !einstellungen && !sichtPanel && !gewaehlteFigur && !gewaehlteQuelle && !gewaehlt);
  const kannFigurZiehen = !p.nurLesen || (flaechenSpieler && daten.figuren.some((f) => f.spieler === p.spielerId));
  const vonAuswahl = gewaehlt && mausFeld && werkzeug === 'auswahl' && !zug.current ? abstand(pixelZuHex(gewaehlt, LAYOUT), mausFeld) : null;

  const palettenArt = setzArt ? (stempelArt(setzArt) ?? null) : null;
  const istGegner = (art: string) => stempelArt(art)?.gruppe === 'gegner';
  const feldInfo = mausImRaster && mausFeld ? hexZuVersatz(mausFeld) : null;
  // Zeigen und Herholen (P5): langer Klick/Alt+Klick = Ping, Spielleitung holt alle her
  const zg = useZeigen({
    welt: p.welt,
    dok: p.dokument.id,
    sicht,
    setSicht,
    flaeche,
    darfLang: !zm.aktiv && (werkzeug === 'hand' || werkzeug === 'auswahl'),
    dm: !p.nurLesen,
  });
  const grob = useGrob();
  // Touch (P19): zwei Finger zoomen, langer Druck = Schnellmenü (Figur) bzw. Ping (frei), Doppeltipp = Tür oder Zoom
  const touch = useKartenTouch({
    flaeche,
    setSicht,
    abbrechen: () => {
      const z = zug.current;
      zielKlick.current = null;
      // Schon bewegte Figur, Licht, Stempel oder Fläche: dort ablegen, wo sie gerade ist
      if (z && (z.art === 'schieben' || z.art === 'flaecheSchieben') && z.bewegt) return loslassen();
      zug.current = null;
      start.current = null;
      if (z?.art === 'flaeche') setFlaechenGeist(null);
      if (z?.art === 'messen') setLineal((l) => (l && l.modus === 'ziehen' && l.punkte.length === 1 ? null : l));
      // Mal-/Zeichenwerkzeuge (Mauer, Boden, Dach) schließen ihren Strich ab
      if (!mw.loslassen() && !bw.loslassen()) sw.loslassen();
    },
    langDruck: (cx, cy) => {
      const el = document.elementFromPoint(cx, cy);
      if (zm.aktiv) return zm.rechtsklick(el?.closest('[data-figur]')?.getAttribute('data-figur') ?? el?.closest('[data-stempel]')?.getAttribute('data-stempel') ?? null);
      if (werkzeug === 'messen' && linealRef.current) return wegpunktSetzen();
      if (werkzeug !== 'hand' && werkzeug !== 'auswahl') return;
      if (!menueOeffnen(cx, cy)) zg.ping(cx, cy);
    },
    doppelTipp: (cx, cy) => {
      const el = document.elementFromPoint(cx, cy);
      if (!p.nurLesen) {
        if (mw.doppelklick({ clientX: cx, clientY: cy } as RMouseEvent<SVGSVGElement>, weltPunkt(cx, cy))) return true;
        const sid = el?.closest('[data-stempel]')?.getAttribute('data-stempel');
        const s = sid ? daten.stempel.find((x) => x.id === sid) : undefined;
        if (s && stempelArt(s.art)?.gruppe === 'tuer') {
          stempelAendern(s.id, { offen: s.offen ? undefined : true });
          return true;
        }
      }
      if (zm.aktiv || (werkzeug !== 'hand' && werkzeug !== 'auswahl')) return false;
      if (el?.closest('[data-figur], [data-stempel], [data-licht], [data-geraeusch], [data-flaeche], [data-mauer]')) return false;
      if (sicht.k >= 3) einpassen();
      else zoom(2, cx, cy);
      return true;
    },
  });

  return (
    <div className={'werkzeug' + uebergang.className + (p.nurLesen ? ' gk-lesen' : '')} style={uebergang.style}>
      {!p.nurLesen && <KartenKlang welt={p.welt} klaenge={klaenge} />}
      {!p.nurLesen && (
        <div className="werkzeug-kopf">
          <span className="typ-badge">⚔️ Gefechtskarte</span>
          <input className="werkzeug-titel" value={titel} onChange={(e) => setTitel(e.target.value)} />
          <span className={'speicher-status ' + status}>{statusText(status)}</span>
          <button onClick={rueckgaengig} title="Rückgängig (Strg+Z)">
            ↶
          </button>
          <button onClick={wiederholen} title="Wiederholen (Strg+Y)">
            ↷
          </button>
          <button
            onClick={() => {
              setEinstellungen((x) => !x);
              setSichtPanel(false);
            }}
            className={einstellungen ? 'aktiv' : ''}
            title="Größe, Boden, Raster und Ebenen"
          >
            ⚙️ Karte
          </button>
          <button
            onClick={() => {
              setSichtPanel((x) => !x);
              setEinstellungen(false);
            }}
            className={sichtPanel ? 'aktiv' : ''}
            title="Sicht der Figuren: Nebel, Grundhelligkeit, Ansicht wie eine Figur"
          >
            👁 Sicht{daten.sicht ? ' an' : ''}
          </button>
          {daten.sicht && ansichtWie && (
            <span className="gk-ansicht-hinweis" title="So sieht es am Spieltisch aus">
              Ansicht: {ansichtWie === '*' ? 'ganze Gruppe' : (daten.figuren.find((f) => f.id === ansichtWie)?.name ?? '?')}
              <button onClick={() => setAnsichtWie('')} title="Wieder alles zeigen">
                ✕
              </button>
            </span>
          )}
          {ganz.geraeusche.length > 0 && (
            <HoerWahl
              wert={hoerWert}
              figuren={ganz.figuren}
              onWahl={(w) => {
                setHoeren(w);
                if (w === 'alles' || w === 'nichts') letztesHoeren = w;
              }}
            />
          )}
          <button onClick={() => void pngExport()} title="Als PNG-Bild speichern – mit allem, auch „nur DM“">
            🖼️ PNG
          </button>
          {mitDm && (
            <button onClick={() => void pngExport(true)} title="Als PNG-Bild speichern, wie Spieler die Karte sehen: ohne „nur DM“">
              🖼️ PNG für Spieler
            </button>
          )}
          <ZeigenKnopf welt={p.welt} dokument={p.dokument} onFehler={p.onFehler} />
          {zg.knopf}
          <button className="gefahr" onClick={p.onLoeschen} title="Gefechtskarte in den Papierkorb">
            🗑️
          </button>
          <input ref={dateiWahl} type="file" accept="image/png,image/webp,image/gif,image/jpeg" hidden onChange={eigenesHochladen} />
        </div>
      )}
      {!p.nurLesen && p.onDokOeffnen && <Brotkrumen kette={kette} aktuell={titel} onOeffnen={p.onDokOeffnen} />}

      <div className="werkzeug-rumpf">
        <svg
          ref={flaeche}
          className={'gk-flaeche gk-w-' + (zm.aktiv ? 'zielen' : werkzeug) + (alt ? ' gk-frei' : '')}
          {...handlerVerbinden(zg.handler, touch.handler)}
          onPointerDown={runter}
          onPointerMove={bewegen}
          onPointerUp={loslassen}
          onPointerCancel={loslassen}
          onPointerLeave={() => setMaus(null)}
          onDoubleClick={(e) => !touch.kuerzlich() && doppelklick(e)}
          onDragOver={(e) => {
            if (p.nurLesen || !e.dataTransfer.types.includes(MONSTER_ZIEHEN)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
          }}
          onDrop={(e) => {
            const id = e.dataTransfer.getData(MONSTER_ZIEHEN);
            if (p.nurLesen || !id) return;
            e.preventDefault();
            const pt = weltPunkt(e.clientX, e.clientY);
            void ladeMonster().then((alle) => {
              const m = alle.find((x) => x.id === id);
              if (m) void monsterSetzen(m, pt);
            });
          }}
          onContextMenu={(e) => {
            if (zm.aktiv) {
              e.preventDefault();
              const el = document.elementFromPoint(e.clientX, e.clientY);
              zm.rechtsklick(el?.closest('[data-figur]')?.getAttribute('data-figur') ?? el?.closest('[data-stempel]')?.getAttribute('data-stempel') ?? null);
            } else if (werkzeug === 'mauer') {
              mw.rechtsklick(e);
            } else if (werkzeug === 'messen' && linealRef.current) {
              e.preventDefault();
              wegpunktSetzen();
            } else if (werkzeug === 'flaeche') {
              e.preventDefault();
            } else if (werkzeug === 'setzen') {
              e.preventDefault();
              werkzeugWaehlen('auswahl');
            } else kontextMenue(e);
          }}
        >
          <GkGrafik.Provider value={grafik}>
          <GkGrafikDefs d={daten} />
          {unten && <GkGrafikDefs d={unten} />}
          <g transform={`translate(${sicht.x},${sicht.y}) scale(${sicht.k})`}>
            {/* Stockwerke (P12): die Ebene darunter blass, wo diese Ebene keinen Grundboden hat */}
            {unten && (
              <g className="gk-unten" opacity={0.38}>
                <BodenSvg d={unten} />
                {zeichenFolge(unten)
                  .filter((s) => !istGegnerMarker(s.art))
                  .map((s) => (
                    <StempelSvg key={s.id} s={s} eigene={daten.eigene} bildUrl={bildUrl} />
                  ))}
                <MauernSvg mauern={unten.mauern} dm={!p.nurLesen} />
                {/* Dächer unten: für Spieler geschlossen, damit nichts darunter durchscheint */}
                <DachSvg daecher={unten.daecher} dm={!p.spielerId} />
              </g>
            )}
            <BodenSvg d={daten} />
            {daten.raster && <RasterSvg breite={daten.breite} hoehe={daten.hoehe} pfad={pfad} deckkraft={rasterDeckkraft(daten, stufe)} />}
            {bw.vorschau}
            {/* Startbereich der Spieler (P35): nur beim Einstellen der Karte zu sehen */}
            {!p.nurLesen && ganz.start && (einstellungen || werkzeug === 'start') && stockVon(ganz.start, ganz.stockwerke) === stock && (
              <g className="gk-start" pointerEvents="none">
                {umkreis(pixelZuHex(ganz.start, LAYOUT), ganz.start.r)
                  .filter((h) => imRaster(h, daten.breite, daten.hoehe))
                  .map((h) => (
                    <path key={hexSchluessel(h)} d={hexPfad(h, LAYOUT)} strokeWidth={1.5 * inv} />
                  ))}
              </g>
            )}
            {mausFeld && mausImRaster && werkzeug !== 'hand' && werkzeug !== 'mauer' && werkzeug !== 'boden' && werkzeug !== 'dach' && werkzeug !== 'treppe' && !p.nurLesen && (
              <path className="gk-feld-hover" d={hexPfad(mausFeld, LAYOUT)} strokeWidth={2 * inv} pointerEvents="none" />
            )}
            {sichtbareStempel.map((s) => (
              <g key={s.id} data-stempel={s.id} className={'gk-stempel' + (s.nurDm ? ' gk-nurdm' : '')}>
                <StempelSvg s={s} eigene={daten.eigene} bildUrl={bildUrl} />
              </g>
            ))}
            <MauernSvg mauern={daten.mauern} dm={!p.nurLesen} inv={inv} treffer={!p.nurLesen && werkzeug === 'mauer' ? 'alle' : 'tueren'} />
            <TreppenSvg treppen={daten.treppen} stock={stock} stockwerke={ganz.stockwerke} markiert={sw.markierteTreppe} />
            {sichtbareLichter.map((l) => (
              <LichtSvg key={l.id} l={l} markiert={!p.nurLesen && l.id === auswahl} />
            ))}
            {sichtbareGeraeusche.map((g) => (
              <GeraeuschSvg key={g.id} g={g} markiert={!p.nurLesen && g.id === auswahl} />
            ))}
            {flaechenAnzeige.map(({ f, u, felder }) => (
              <FlaecheSvg
                key={f.id}
                f={f}
                ursprung={u}
                felder={felder}
                inv={inv}
                markiert={f.id === flaecheId}
                griff={(werkzeug === 'flaeche' || (!p.nurLesen && werkzeug === 'auswahl')) && darfFlaeche(f)}
              />
            ))}
            {flaechenVorschau}
            <DachSvg daecher={daten.daecher} dm={dachDm} offen={offeneDaecher} inv={inv} markiert={sw.markiertesDach} />
            {sw.vorschau}
            {blick && erkundet && <NebelSvg breite={daten.breite} hoehe={daten.hoehe} sicht={blick} erkundet={erkundet} />}
            {dachUeberNebel.length > 0 && <DachSvg daecher={dachUeberNebel} dm={false} />}
            {sichtbareFiguren.map((f) => (
              <FigurSvg
                key={f.id}
                f={f}
                bildUrl={bildUrl}
                markiert={!p.nurLesen && f.id === auswahl}
                eigen={spielerModus && f.spieler === p.spielerId}
              />
            ))}
            <MarkenEbene d={daten} figuren={sichtbareFiguren} stempel={sichtbareStempel} />
            {zm.svg}
            {aktivLage && (
              <g className="kl-ring" transform={`translate(${aktivLage.x},${aktivLage.y})`} pointerEvents="none">
                <circle className="kl-ring-puls" r={aktivLage.r} />
                <circle className="kl-ring-fest" r={aktivLage.r} />
              </g>
            )}
            {gewaehlt && ebeneSichtbar(gewaehlt.ebene) && !p.nurLesen && auswahlRahmen(gewaehlt)}
            {Object.entries(fremde).map(([k, m]) => (
              <MessungSvg key={k} punkte={m.punkte} inv={inv} fremd wer={m.wer} />
            ))}
            {lineal && <MessungSvg punkte={linealWeg} inv={inv} />}
            {geist}
            {mw.svg}
            {mw.griffe}
          </g>
          </GkGrafik.Provider>
          {zg.ebene}
        </svg>
        {/* Nur für den PNG-Export: sauber ohne Auswahl, Hover und Messung */}
        {exportDaten && (
          <svg ref={exportSvg} className="gk-export" viewBox={`0 0 ${kartenPixel(exportDaten.d).b} ${kartenPixel(exportDaten.d).h}`}>
            <GefechtsSvgInhalt d={exportDaten.d} bildUrl={bildUrl} nebel={exportDaten.nebel} />
          </svg>
        )}

        {!p.nurLesen && (
          <aside className="gk-palette" aria-label="Stempel">
            <div className="gk-werkzeuge">
              <button className={werkzeug === 'auswahl' ? 'aktiv' : ''} onClick={() => werkzeugWaehlen('auswahl')} title="Auswählen und verschieben (V)">
                ↖
              </button>
              <button className={werkzeug === 'hand' ? 'aktiv' : ''} onClick={() => werkzeugWaehlen('hand')} title="Ansicht verschieben (H)">
                ✋
              </button>
              <button className={werkzeug === 'messen' ? 'aktiv' : ''} onClick={() => werkzeugWaehlen('messen')} title="Entfernung in ft messen, mit Wegpunkten (M)">
                📏
              </button>
              <button className={werkzeug === 'flaeche' ? 'aktiv' : ''} onClick={() => werkzeugWaehlen('flaeche')} title="Zauberflächen: Kegel, Kugel, Linie, Würfel (F)">
                ✨
              </button>
              <button className={werkzeug === 'mauer' ? 'aktiv' : ''} onClick={() => werkzeugWaehlen(werkzeug === 'mauer' ? 'auswahl' : 'mauer')} title="Mauern, Türen und Fenster frei zeichnen (W)">
                🧱
              </button>
              <button className={werkzeug === 'boden' ? 'aktiv' : ''} onClick={() => werkzeugWaehlen(werkzeug === 'boden' ? 'auswahl' : 'boden')} title="Boden malen: Steinplatten, Holz, Gras, Erde, Wasser, Sand … (B)">
                🎨
              </button>
              <label className="gk-einrasten" title="Stempel rasten auf Feldmitten bzw. Wände und Türen auf Feldkanten ein. Alt gedrückt halten = frei setzen.">
                <input type="checkbox" checked={einrasten} onChange={(e) => setEinrasten(e.target.checked)} /> Einrasten
              </label>
            </div>
            <section>
              <h4>Figuren, Licht, Geräusche</h4>
              <div className="gk-kacheln">
                <button className={setzArt === FIGUR ? 'aktiv' : ''} onClick={() => artWaehlen(FIGUR)} title="Spielfigur setzen">
                  <span className="gross gk-figur-kachel">●</span>
                  <span>Figur</span>
                </button>
                {LICHT_ARTEN.map((l) => (
                  <button key={l.id} className={setzArt === LICHT + l.id ? 'aktiv' : ''} onClick={() => artWaehlen(LICHT + l.id)} title={`${l.name} setzen (${l.hell}/${l.daemmrig} ft)`}>
                    <span className="gross">{l.symbol}</span>
                    <span>{l.name}</span>
                  </button>
                ))}
                <button className={setzArt === GERAEUSCH ? 'aktiv' : ''} onClick={() => artWaehlen(GERAEUSCH)} title="Geräuschquelle setzen: Spieler hören sie leiser, je weiter ihre Figur entfernt ist">
                  <span className="gross">🔊</span>
                  <span>Geräusch</span>
                </button>
              </div>
            </section>
            {p.onDokAnlegen && <BestiariumPalette onWaehlen={(m) => void monsterSetzen(m, ansichtsMitte())} />}
            {GRUPPEN.map((g) => (
              <section key={g.id}>
                <h4>{g.name}</h4>
                <div className="gk-kacheln">
                  {STEMPEL.filter((s) => s.gruppe === g.id).map((s) => (
                    <button key={s.id} className={setzArt === s.id ? 'aktiv' : ''} onClick={() => artWaehlen(s.id)} title={`${s.name} setzen`}>
                      <img src={stempelBildUrl(s, { farbe: g.id === 'gegner' ? vorgabe.farbe : undefined })} alt="" draggable={false} />
                      <span>{s.name}</span>
                    </button>
                  ))}
                </div>
              </section>
            ))}
            <section>
              <h4>Eigene Stempel</h4>
              <div className="gk-kacheln">
                {daten.eigene.map((e) => (
                  <span key={e.id} className="gk-eigen">
                    <button className={setzArt === EIGEN + e.id ? 'aktiv' : ''} onClick={() => artWaehlen(EIGEN + e.id)} title={`${e.name} setzen`}>
                      <img src={bildUrl(e.bild)} alt="" draggable={false} />
                      <span>{e.name}</span>
                    </button>
                    <button className="gk-eigen-weg" onClick={() => eigenesEntfernen(e.id)} title="Eigenen Stempel entfernen">
                      ×
                    </button>
                  </span>
                ))}
                <button className="gk-hochladen" disabled={laedt} onClick={() => dateiWahl.current?.click()} title="Bild als eigenen Stempel hochladen (PNG mit Transparenz eignet sich am besten)">
                  <span className="gross">{laedt ? '…' : '＋'}</span>
                  <span>{laedt ? 'Lädt …' : 'Hochladen'}</span>
                </button>
              </div>
            </section>
          </aside>
        )}

        {werkzeug === 'setzen' && setzArt && !p.nurLesen && (setzArt === FIGUR || setzArt === GERAEUSCH || setzArt.startsWith(LICHT)) && (
          <div className="baum-hinweis gk-hinweis">
            {setzArt === FIGUR ? 'Klick setzt eine Spielfigur auf die Feldmitte' : setzArt === GERAEUSCH ? 'Klick setzt die Geräuschquelle' : 'Klick setzt die Lichtquelle (mehrfach möglich)'} · Esc oder Rechtsklick beendet
          </div>
        )}
        {werkzeug === 'setzen' && setzArt && !p.nurLesen && setzArt !== FIGUR && setzArt !== GERAEUSCH && !setzArt.startsWith(LICHT) && (
          <div className="baum-hinweis gk-hinweis">
            {palettenArt?.einrasten === 'kante' && einrasten ? 'Klick setzt auf die nächste Feldkante' : 'Klick setzt den Stempel'} · R dreht um 60° · +/− Größe
            ({Math.round(vorgabe.skala * 100)} %) · Esc oder Rechtsklick beendet
            {istGegner(setzArt) && (
              <span className="gk-farben gk-farben-klein">
                {GEGNER_FARBEN.map((f) => (
                  <button key={f} style={{ background: f }} className={vorgabe.farbe === f ? 'aktiv' : ''} onClick={() => setVorgabe((v) => ({ ...v, farbe: f }))} title="Farbe neuer Gegner" />
                ))}
              </span>
            )}
          </div>
        )}
        {zm.panel}
        {mw.hinweis}
        {mw.panel}
        {bw.panel}
        {sw.hinweis}
        {sw.panel}
        <StockUmschalter
          stockwerke={ganz.stockwerke}
          aktiv={stock}
          erlaubt={stockErlaubt}
          onWahl={setStockWahl}
          onPanel={
            p.nurLesen
              ? undefined
              : () => {
                  const auf = !stockPanel;
                  setStockPanel(auf);
                  if (auf) {
                    setEinstellungen(false);
                    setSichtPanel(false);
                    setAuswahl(null);
                    setFlaechenOffen(false);
                    if (werkzeug === 'mauer' || werkzeug === 'boden' || werkzeug === 'flaeche') werkzeugWaehlen('auswahl');
                  } else if (werkzeug === 'dach' || werkzeug === 'treppe') werkzeugWaehlen('auswahl');
                }
          }
        />
        {werkzeug === 'messen' && (
          <div className="baum-hinweis gk-hinweis">
            {grob
              ? !lineal
                ? 'Tippen startet eine Messung mit Wegpunkten · Ziehen misst die Strecke'
                : lineal.modus === 'ziehen'
                  ? 'Langer Druck: Wegpunkt · Loslassen beendet'
                  : 'Tippen: Wegpunkt · letztes Feld noch einmal tippen beendet'
              : !lineal
                ? 'Ziehen misst die Strecke · einfacher Klick startet eine Messung mit Wegpunkten'
                : lineal.modus === 'ziehen'
                  ? 'Leertaste oder Rechtsklick: Wegpunkt · Loslassen beendet · Esc bricht ab'
                  : 'Klick: Wegpunkt · Klick aufs letzte Feld oder Enter beendet · Esc bricht ab'}
            {kannFigurZiehen && (
              <label className="gk-lineal-option" title={p.nurLesen ? 'Messung an deiner Figur beginnen: sie läuft den Weg danach ab' : 'Messung an einer Figur beginnen: sie läuft den Weg danach ab'}>
                <input type="checkbox" checked={linealFigur} onChange={(e) => setLinealFigur(e.target.checked)} /> Figur entlang des Wegs ziehen
              </label>
            )}
          </div>
        )}

        {p.nurLesen && (
          <div className="gk-lese-leiste">
            <button className={werkzeug === 'hand' ? 'aktiv' : ''} onClick={() => werkzeugWaehlen('hand')} title="Ansicht verschieben">
              ✋
            </button>
            <button className={werkzeug === 'messen' ? 'aktiv' : ''} onClick={() => werkzeugWaehlen('messen')} title="Entfernung in ft messen, mit Wegpunkten">
              📏
            </button>
            {flaechenSpieler && (
              <button
                className={werkzeug === 'flaeche' ? 'aktiv' : ''}
                onClick={() => werkzeugWaehlen(werkzeug === 'flaeche' ? 'hand' : 'flaeche')}
                title="Zauberflächen setzen: Kegel, Kugel, Linie, Würfel"
              >
                ✨
              </button>
            )}
            {spielerModus && !p.onZug && <span className="gk-lese-tipp">Nur ansehen: Figuren ziehst du auf der gezeigten Karte</span>}
            {spielerModus && p.onZug && daten.figuren.some((f) => f.spieler === p.spielerId) && <span className="gk-lese-tipp">Eigene Figur ziehen, um sie zu bewegen</span>}
          </div>
        )}

        <div className="gk-info">
          {feldInfo ? `Feld ${feldInfo.spalte + 1}/${feldInfo.zeile + 1}` : `${daten.breite} × ${daten.hoehe} Felder`}
          {' · 1 Feld = 5 ft'}
          {lineal &&
            ` · Weg: ${ftText(linealMass.gesamt)} (${linealMass.gesamt} ${linealMass.gesamt === 1 ? 'Feld' : 'Felder'}${linealMass.abschnitte.length > 1 ? `, ${linealMass.abschnitte.length} Abschnitte` : ''})`}
          {vonAuswahl !== null && ` · vom gewählten Stempel: ${ftText(vonAuswahl)}`}
        </div>
        <div className="gk-zoom">
          <button onClick={() => zoom(1 / 1.25)} title="Verkleinern">
            −
          </button>
          <span>{Math.round(sicht.k * 100)}%</span>
          <button onClick={() => zoom(1.25)} title="Vergrößern">
            +
          </button>
          <button onClick={einpassen} title="Ganze Karte zeigen">
            ⛶
          </button>
        </div>

        <Kampfleiste
          welt={p.welt}
          daten={ganz}
          dokumente={doks}
          dm={!p.nurLesen}
          spielerId={p.spielerId}
          offen={kampfOffen}
          setOffen={setKampfOffen}
          neben={flaechenSichtbar || (!p.nurLesen && (werkzeug === 'mauer' || werkzeug === 'boden' || stockPanel || einstellungen || sichtPanel || !!gewaehlteFigur || !!gewaehlteQuelle || !!gewaehlt))}
          zentrieren={zentrieren}
          setZentrieren={setZentrieren}
          kampfAendern={p.nurLesen ? undefined : kampfAendern}
          onWertblock={(id, wb) => stempelAendern(id, { wertblock: wb })}
          onBogenTp={bogenTp}
          onSpielerAktion={spielerModus && p.onZug ? spielerAktion : undefined}
          onZeigen={(id) => {
            // Stockwerke (P12): Teilnehmer auf einer anderen Ebene – dorthin wechseln (Spieler nur mit eigener Figur dort)
            const ding = ganz.figuren.find((x) => x.id === id) ?? ganz.stempel.find((x) => x.id === id);
            const ebene = ding ? stockVon(ding, ganz.stockwerke) : stock;
            if (ding && ebene !== stock && (!stockErlaubt || stockErlaubt.has(ebene))) {
              setStockWahl(ebene);
              zentrierenAuf(ding);
              if (!p.nurLesen) setAuswahl(id);
              return;
            }
            const lage = teilnehmerLage(id);
            if (lage) zentrierenAuf(lage);
            if (!p.nurLesen) setAuswahl(id);
          }}
        />
        {flaechenSichtbar && (
          <FlaechenPanel
            dm={!p.nurLesen}
            vorgabe={vorgabeFl}
            setVorgabe={setVorgabeFl}
            flaechen={daten.flaechen.filter(darfFlaeche)}
            fremdeAnzahl={daten.flaechen.filter((f) => !darfFlaeche(f)).length}
            gewaehlt={gewaehlteFlaeche}
            onWaehlen={setFlaecheId}
            onAendern={flaecheAendern}
            onEntfernen={flaecheEntfernen}
            ziele={anheftZiele}
            spielerName={(id) => spielerListe.find((x) => x.id === id)?.name ?? 'Spieler'}
            onSchliessen={() => {
              setFlaechenOffen(false);
              setFlaecheId(null);
              if (werkzeug === 'flaeche') werkzeugWaehlen(p.nurLesen ? 'hand' : 'auswahl');
            }}
          />
        )}
        {menue && (
          <FigurMenue
            x={menue.x}
            y={menue.y}
            titel={p.nurLesen ? (daten.figuren.find((f) => f.id === menue.id)?.name ?? 'Figur') : teilnehmerName(menue, daten, doks)}
            punkte={menuePunkte(menue)}
            tp={daten.kampf?.teilnehmer.find((x) => x.id === menue.id)}
            onTp={(eingabe) => tpSetzen(menue.id, eingabe)}
            marken={daten.marken[menue.id] ?? {}}
            onMarken={(a) => markenAendern(menue.id, a)}
            onSchliessen={menueZu}
          />
        )}

        {!p.nurLesen && einstellungen && (
          <aside className="gk-panel">
            <div className="gk-panel-kopf">
              <h3>Karte</h3>
              <button onClick={() => setEinstellungen(false)} title="Schließen">
                ✕
              </button>
            </div>
            <div className="gk-zeile">
              <label>
                Breite (Felder)
                <input
                  type="number"
                  min={2}
                  max={120}
                  value={daten.breite}
                  onChange={(e) => aendern((d) => ({ ...d, breite: Math.max(2, Math.min(120, Math.round(+e.target.value || 2))) }))}
                />
              </label>
              <label>
                Höhe (Felder)
                <input
                  type="number"
                  min={2}
                  max={120}
                  value={daten.hoehe}
                  onChange={(e) => aendern((d) => ({ ...d, hoehe: Math.max(2, Math.min(120, Math.round(+e.target.value || 2))) }))}
                />
              </label>
            </div>
            <p className="leise gk-klein">
              ≈ {Math.round((masse.b / FELD_PX) * FT_PRO_FELD)} × {Math.round((masse.h / FELD_PX) * FT_PRO_FELD)} ft
            </p>
            <label>
              Grundboden
              <span className={stufe === 'niedrig' ? 'gk-farben' : 'gk-boeden-grund'}>
                {stufe === 'niedrig'
                  ? BOEDEN.map((b) => (
                      <button key={b.farbe} style={{ background: b.farbe }} className={daten.boden === b.farbe ? 'aktiv' : ''} onClick={() => aendern((d) => ({ ...d, boden: b.farbe }))} title={b.name} />
                    ))
                  : BODEN_ARTEN.map((b) => (
                      <button key={b.id} className={daten.boden === b.farbe ? 'aktiv' : ''} onClick={() => aendern((d) => ({ ...d, boden: b.farbe }))} title={b.name}>
                        <BodenProbe art={b.id} />
                      </button>
                    ))}
              </span>
            </label>
            <p className="leise gk-klein">Einzelne Felder bemalt das Werkzeug 🎨 (B).</p>
            <label className="mini-check">
              <input type="checkbox" checked={daten.raster} onChange={(e) => aendern((d) => ({ ...d, raster: e.target.checked }))} /> Hexfeld-Raster zeigen
            </label>
            {daten.raster && (
              <label title="Wie deutlich das Hexraster zu sehen ist">
                Raster-Deckkraft
                <input
                  type="range"
                  min={0.04}
                  max={0.6}
                  step={0.02}
                  value={rasterDeckkraft(daten, stufe)}
                  onChange={(e) => setDaten((d) => ({ ...d, rasterDeckkraft: Number(e.target.value) }))}
                  onPointerDown={() => merken()}
                />
              </label>
            )}
            <GrafikWahl />
            <h4>Startbereich der Spieler</h4>
            <p className="leise gk-klein">Hier erscheinen die Figuren neuer Spieler. Ohne Startbereich sucht die Karte selbst einen freien Platz.</p>
            <div className="gk-zeile">
              <button className={werkzeug === 'start' ? 'aktiv' : ''} aria-pressed={werkzeug === 'start'} onClick={() => werkzeugWaehlen(werkzeug === 'start' ? 'auswahl' : 'start')}>
                {ganz.start ? 'Verlegen' : 'Festlegen'}
              </button>
              {ganz.start && <button onClick={() => aendernGanz((d) => ({ ...d, start: undefined }))}>Entfernen</button>}
            </div>
            {ganz.start && (
              <label>
                Größe (Felder um die Mitte)
                <input
                  type="range"
                  min={0}
                  max={START_RADIUS_MAX}
                  value={ganz.start.r}
                  aria-valuetext={`${ganz.start.r} Felder`}
                  onChange={(e) => aendernGanz((d) => (d.start ? { ...d, start: { ...d.start, r: Number(e.target.value) } } : d), 'start')}
                />
              </label>
            )}
            <h4>Ebenen</h4>
            <ul className="gk-ebenen">
              {daten.ebenen.map((eb) => (
                <li key={eb.id}>
                  <button
                    onClick={() => aendern((d) => ({ ...d, ebenen: d.ebenen.map((x) => (x.id === eb.id ? { ...x, sichtbar: !x.sichtbar } : x)) }))}
                    title={eb.sichtbar ? 'Ausblenden' : 'Einblenden'}
                  >
                    {eb.sichtbar ? '👁' : '◌'}
                  </button>
                  <span className="gk-ebenen-name">{eb.name}</span>
                  <span className="leise">{daten.stempel.filter((s) => s.ebene === eb.id).length}</span>
                  <button
                    className={eb.nurDm ? 'aktiv' : ''}
                    onClick={() => aendern((d) => ({ ...d, ebenen: d.ebenen.map((x) => (x.id === eb.id ? { ...x, nurDm: x.nurDm ? undefined : true } : x)) }))}
                    title={eb.nurDm ? 'Nur für die Spielleitung – klicken, um sie Spielern zu zeigen' : 'Für Spieler sichtbar – klicken für „nur DM“'}
                  >
                    {eb.nurDm ? '🔒' : '🔓'}
                  </button>
                </li>
              ))}
            </ul>
            <p className="leise gk-klein">Neue Wände, Türen und Möbel landen auf „Einrichtung“, Gegner auf „Gegner“, Blut auf „Boden“.</p>
          </aside>
        )}

        {!p.nurLesen && sichtPanel && !einstellungen && (
          <SichtPanel
            daten={daten}
            aendern={aendern}
            ansichtWie={ansichtWie}
            setAnsichtWie={setAnsichtWie}
            bogenDaten={bogenDaten}
            onWaehlen={(id) => {
              setAuswahl(id);
              setSichtPanel(false);
            }}
            onZurueck={zurueckVonAbwesend}
            onSchliessen={() => setSichtPanel(false)}
          />
        )}

        {!p.nurLesen && gewaehlteFigur && !einstellungen && !sichtPanel && (
          <FigurPanel
            key={gewaehlteFigur.id}
            f={gewaehlteFigur}
            aendern={(a) => figurAendern(gewaehlteFigur.id, a)}
            spieler={spielerListe}
            boegen={(p.dokumente ?? []).filter((x) => x.art === 'charakterbogen5e')}
            bogenDaten={bogenDaten}
            onBildHochladen={async (datei) => {
              try {
                return (await api.bildHochladen(p.welt, datei.name, await alsDataUrl(datei))).datei;
              } catch (err) {
                p.onFehler(err);
                throw err;
              }
            }}
            onAbwesend={() => abwesend(gewaehlteFigur.id)}
            onEntfernen={entfernen}
            onSchliessen={() => setAuswahl(null)}
          />
        )}

        {!p.nurLesen && gewaehltesLicht && !einstellungen && !sichtPanel && (
          <LichtPanel l={gewaehltesLicht} aendern={(a) => lichtAendern(gewaehltesLicht.id, a)} onEntfernen={entfernen} onSchliessen={() => setAuswahl(null)} />
        )}

        {!p.nurLesen && gewaehltesGeraeusch && !einstellungen && !sichtPanel && (
          <GeraeuschPanel
            key={gewaehltesGeraeusch.id}
            welt={p.welt}
            g={gewaehltesGeraeusch}
            aendern={(a) => geraeuschAendern(gewaehltesGeraeusch.id, a)}
            onEntfernen={entfernen}
            onSchliessen={() => setAuswahl(null)}
            onFehler={p.onFehler}
          />
        )}

        {!p.nurLesen && gewaehlt && !einstellungen && !sichtPanel && (
          <aside className="gk-panel">
            <div className="gk-panel-kopf">
              <h3>{stempelName({ ...gewaehlt, name: undefined }, daten.eigene)}</h3>
              <button onClick={() => setAuswahl(null)} title="Auswahl aufheben (Esc)">
                ✕
              </button>
            </div>
            <label>
              Beschriftung
              <input
                value={gewaehlt.name ?? ''}
                placeholder={istGegner(gewaehlt.art) ? 'z. B. 1, G2 oder Goblin' : 'optional'}
                onChange={(e) => stempelAendern(gewaehlt.id, { name: e.target.value || undefined })}
              />
            </label>
            {istGegner(gewaehlt.art) && (
              <label>
                Farbe
                <span className="gk-farben">
                  {GEGNER_FARBEN.map((f) => (
                    <button
                      key={f}
                      style={{ background: f }}
                      className={(gewaehlt.farbe ?? GEGNER_FARBEN[0]) === f ? 'aktiv' : ''}
                      onClick={() => {
                        stempelAendern(gewaehlt.id, { farbe: f });
                        setVorgabe((v) => ({ ...v, farbe: f }));
                      }}
                    />
                  ))}
                </span>
              </label>
            )}
            {istGegner(gewaehlt.art) && (
              <label title="Kampfleiste: Initiative (GE) und TP kommen aus dem Wertblock">
                Wertblock
                <select value={gewaehlt.wertblock ?? ''} onChange={(e) => stempelAendern(gewaehlt.id, { wertblock: e.target.value || undefined })}>
                  <option value="">– keiner –</option>
                  {doks
                    .filter((x) => x.art === 'wertblock5e')
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.titel}
                      </option>
                    ))}
                </select>
              </label>
            )}
            {stempelArt(gewaehlt.art)?.gruppe === 'tuer' && (
              <label className="mini-check">
                <input type="checkbox" checked={!!gewaehlt.offen} onChange={(e) => stempelAendern(gewaehlt.id, { offen: e.target.checked || undefined })} /> Tür offen
              </label>
            )}
            <div className="gk-zeile">
              <span className="gk-feld-titel">Drehung</span>
              <button onClick={() => drehen(-60)} title="60° gegen den Uhrzeigersinn (Umschalt+R)">
                ⟲
              </button>
              <span className="gk-wert">{Math.round(gewaehlt.drehung)}°</span>
              <button onClick={() => drehen(60)} title="60° im Uhrzeigersinn (R)">
                ⟳
              </button>
            </div>
            <div className="gk-zeile">
              <span className="gk-feld-titel">Größe</span>
              <button onClick={() => skalieren(-1)} title="Kleiner (−)">
                −
              </button>
              <span className="gk-wert">{Math.round(gewaehlt.skala * 100)} %</span>
              <button onClick={() => skalieren(1)} title="Größer (+)">
                +
              </button>
            </div>
            <label>
              Ebene
              <select value={gewaehlt.ebene} onChange={(e) => stempelAendern(gewaehlt.id, { ebene: e.target.value })}>
                {daten.ebenen.map((eb) => (
                  <option key={eb.id} value={eb.id}>
                    {eb.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="mini-check" title="Spieler, Wiki und „PNG für Spieler“ sehen diesen Stempel nicht">
              <input type="checkbox" checked={!!gewaehlt.nurDm} onChange={(e) => stempelAendern(gewaehlt.id, { nurDm: e.target.checked || undefined })} /> 🔒 Nur für die Spielleitung
            </label>
            <div className="gk-zeile">
              <button onClick={() => nachVorne(true)} title="Über alle anderen Stempel der Ebene">
                ⤒ Vorne
              </button>
              <button onClick={() => nachVorne(false)} title="Unter alle anderen Stempel der Ebene">
                ⤓ Hinten
              </button>
              <button onClick={duplizieren} title="Kopie daneben (Strg+D)">
                ⧉
              </button>
            </div>
            <button className="gefahr" onClick={entfernen}>
              Entfernen <small>(Entf)</small>
            </button>
          </aside>
        )}
      </div>
    </div>
  );
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;
