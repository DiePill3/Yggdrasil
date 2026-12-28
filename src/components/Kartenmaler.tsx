import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { PointerEvent as RPointerEvent } from 'react';
import type { Card, Dokument } from '../types';
import type { Resolve } from '../links';
import type { Beschriftung, Ebene, KarteDaten, Linie, LinienArt, Pin, Region, Vorgabe } from '../kartenmaler';
import {
  FARBEN,
  GELAENDE,
  MAX_SEITE,
  MEER,
  PIN_SYMBOLE,
  VORGABEN,
  ZELLE,
  dekodieren,
  fuellen,
  glatterPfad,
  karteDaten,
  kodieren,
  linienBreite,
  neueId,
  rasterAnpassen,
  schoeneLaenge,
  schwerpunkt,
  stempeln,
  zufallsLand,
} from '../kartenmaler';
import { belegt, bruecken, mittelPfad, verlaeufe } from '../kartenlinien';
import type { Verlauf } from '../kartenlinien';
import { fernBreite } from '../linienstil';
import type { GelaendeBild } from '../kartenstil';
import { STIL_FARBE, gelaendeBild, gelaendeFormen, gelaendeMalen } from '../kartenstil';
import { gemessen, useGrafikStufe } from '../grafik';
import { GrafikWahl } from './GrafikWahl';

/** Schrift der Ortsnamen ab Stufe mittel: Buchschriften, die unter Windows/macOS/Linux meist vorhanden sind */
const KARTEN_SCHRIFT = '"Palatino Linotype", "Book Antiqua", Palatino, "URW Palladio L", Georgia, serif';
import { ORT_ARTEN, ORT_NAMEN, ortRadius, pinArt } from '../ortsgrafiken';
import type { PinArt } from '../ortsgrafiken';
import { PinGrafik } from './KartenstilSvg';
import { statusText, useAutoSpeichern } from './useAutoSpeichern';
import { useSchmal } from './useSchmal';
import ZeigenKnopf from './ZeigenKnopf';
import { useZeigen } from './Zeigen';
import { Brotkrumen, ZielWahl } from './Verschachtelt';
import { BrueckenSvg } from './Bruecken';
import { LinienSvg } from './LinienSvg';
import { elternKette, hineinzoomenSetzen, hineinzoomenStil, masseOhneUebergang, zielKarten } from '../verschachtelt';
import { geheimPruefer, ohneNurDm, schwaerzen } from '../sichtbarkeit.mjs';
import '../styles/kartenmaler.css';
import { useDialog } from './Dialog';
import { useGrob } from '../mobil';
import { MAX_ZOOM, buendelAbstand, pinFaktorBei, pinsBuendeln, zoomZumAufloesen } from '../pinbuendel';
import type { Buendel } from '../pinbuendel';
import { useReise } from './Reise';
import { GruppeSvg, GruppeZeichen, GruppenPanel, useGruppenmarker } from './Gruppenmarker';
import { gruppenName } from '../gruppenmarker';

/** 3D-Ansicht (N8) mit three.js – eigener Chunk, erst beim Umschalten geladen */
const Kartenmaler3D = lazy(() => import('./Kartenmaler3D'));

interface Props {
  welt: string;
  dokument: Dokument;
  cards: Card[];
  resolve: Resolve;
  onSpeichern: (d: Dokument) => Promise<void>;
  onKarteOeffnen: (name: string) => void;
  /** Alle Dokumente der Welt – für verschachtelte Karten (N6) */
  dokumente: Dokument[];
  onDokOeffnen: (id: string) => void;
  onLoeschen: () => void;
  /** Spieltisch (N11): nur ansehen – ohne Werkzeuge, Panels, Kopfzeile und Speichern; neue `dokument`-Stände werden übernommen */
  nurLesen?: boolean;
  /** Spieltisch (P35): Der Gruppenmarker lässt sich hier ziehen */
  gruppeZiehen?: boolean;
}

type Werkzeug = 'auswahl' | 'hand' | 'pinsel' | 'radierer' | 'fuellen' | 'fluss' | 'weg' | 'pin' | 'region' | 'text' | 'reise';
const KEINE_LINIEN: Verlauf[] = [];
const LISTE = { linie: 'linien', pin: 'pins', region: 'regionen', text: 'beschriftungen' } as const;
type ObjArt = keyof typeof LISTE;
type Auswahl = { art: ObjArt; id: string } | null;
type Objekt = Linie | Pin | Region | Beschriftung;
type Sicht = { x: number; y: number; k: number };
type Punkt = { x: number; y: number };

const WERKZEUGE: { id: Werkzeug; icon: string; name: string; taste: string }[] = [
  { id: 'auswahl', icon: '↖', name: 'Auswählen und verschieben', taste: 'v' },
  { id: 'hand', icon: '✋', name: 'Ansicht verschieben', taste: 'h' },
  { id: 'pinsel', icon: '🖌️', name: 'Gelände malen', taste: 'b' },
  { id: 'radierer', icon: '🧽', name: 'Radierer (zurück zu Meer)', taste: 'e' },
  { id: 'fuellen', icon: '🪣', name: 'Fläche füllen', taste: 'g' },
  { id: 'fluss', icon: '〰️', name: 'Fluss zeichnen', taste: 'f' },
  { id: 'weg', icon: '🥾', name: 'Weg zeichnen', taste: 'w' },
  { id: 'pin', icon: '📍', name: 'Pin setzen', taste: 'p' },
  { id: 'region', icon: '⬠', name: 'Region (Punkte anklicken, Doppelklick oder Enter schließt)', taste: 'r' },
  { id: 'text', icon: '🔤', name: 'Beschriftung', taste: 't' },
  { id: 'reise', icon: '🧭', name: 'Reisezeit zwischen Orten', taste: 'z' },
];

const r1 = (v: number) => Math.round(v * 10) / 10;
const kmGanz = (km: number) => km.toLocaleString('de-DE', { maximumFractionDigits: 2 });

function flaecheInhalt(p: number[]) {
  let s = 0;
  const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    s += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1];
  }
  return Math.abs(s / 2);
}

/** Punkt in Polygon (Zellen-Koordinaten, flache Liste x,y,x,y …) */
function imPolygon(p: number[], pt: { x: number; y: number }) {
  let drin = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const [xi, yi, xj, yj] = [p[i], p[i + 1], p[j], p[j + 1]];
    if (yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi) + xi) drin = !drin;
  }
  return drin;
}

function verschoben<T extends Objekt>(o: T, dx: number, dy: number): T {
  if ('punkte' in o) return { ...o, punkte: o.punkte.map((v, i) => r1(v + (i % 2 ? dy : dx))) };
  return { ...o, x: r1((o as Pin).x + dx), y: r1((o as Pin).y + dy) };
}

export default function Kartenmaler(p: Props) {
  const [daten, setDaten] = useState<KarteDaten>(() => karteDaten(p.dokument.daten));
  const [titel, setTitel] = useState(p.dokument.titel);
  const [werkzeug, setWerkzeug] = useState<Werkzeug>(p.nurLesen ? 'hand' : 'pinsel');
  const [gelaendeWahl, setGelaendeWahl] = useState(1);
  const [pinsel, setPinsel] = useState(6);
  const [sicht, setSicht] = useState<Sicht>({ x: 0, y: 0, k: 1 });
  const [auswahl, setAuswahl] = useState<Auswahl>(null);
  /** '' = automatisch: jede Art landet in ihrer Standard-Ebene */
  const [aktiveEbene, setAktiveEbene] = useState('');
  const [rasterLinien, setRasterLinien] = useState(false);
  const [entwurf, setEntwurf] = useState<number[] | null>(null);
  /** Kennung der Linie, die gerade gezeichnet wird: gleiche Kennung = gleicher Verlauf wie danach (P32) */
  const [entwurfId, setEntwurfId] = useState('');
  const [zeiger, setZeiger] = useState<Punkt | null>(null);
  const [einstellungen, setEinstellungen] = useState(false);
  const [dreiD, setDreiD] = useState(false);
  const status = useAutoSpeichern(p.dokument, titel, daten, p.onSpeichern, p.nurLesen);
  // Lesemodus: neuer Stand vom Server ersetzt die Daten, die Ansicht (Zoom, Ausschnitt) bleibt
  useEffect(() => {
    if (p.nurLesen) setDaten(karteDaten(p.dokument.daten));
  }, [p.nurLesen, p.dokument.daten]);
  /** PNG „wie für Spieler“ (N11.e): kurz mit gefilterten Daten zeichnen */
  const [spielerSicht, setSpielerSicht] = useState(false);
  /** PNG-Export: Ortsgrafiken in Grundgröße statt nach Zoom */
  const [exportModus, setExportModus] = useState(false);
  const geheim = useMemo(() => geheimPruefer(p.cards), [p.cards]);
  /** Daten wie für Spieler (dieselbe Regel wie Server und Wiki); das Gelände ist nie geheim */
  const fuerSpielerDaten = (d: KarteDaten): Omit<KarteDaten, 'gelaende'> => {
    const { gelaende: _g, ...rest } = d;
    return schwaerzen(ohneNurDm(rest), geheim);
  };
  const zeig = useMemo(() => (spielerSicht ? karteDaten({ ...fuerSpielerDaten(daten), gelaende: daten.gelaende }) : daten), [spielerSicht, daten, geheim]);

  const rumpf = useRef<HTMLDivElement>(null);
  // Schmale Fläche: Gelände-Palette und Ebenen-Panel eingeklappt starten (bei Breitenwechsel neu gesetzt)
  const schmal = useSchmal(rumpf);
  const [paletteOffen, setPaletteOffen] = useState(true);
  const [panelOffen, setPanelOffen] = useState(true);
  useEffect(() => {
    setPaletteOffen(!schmal);
    setPanelOffen(!schmal);
  }, [schmal]);
  const leinwand = useRef<HTMLCanvasElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const raster = useRef<Uint8Array>(new Uint8Array(0));
  const rasterStand = useRef<{ text: string; b: number; h: number } | null>(null);
  const verlauf = useRef<KarteDaten[]>([]);
  const zukunft = useRef<KarteDaten[]>([]);
  const datenRef = useRef(daten);
  datenRef.current = daten;
  const zug = useRef<
    | { art: 'pan'; sx: number; sy: number; x0: number; y0: number }
    | { art: 'malen'; letzter: Punkt; wert: number }
    | { art: 'linie'; id: string; punkte: number[] }
    | { art: 'objekt'; start: Punkt; orig: Objekt; objArt: ObjArt; bewegt: boolean }
    | { art: 'reise'; i: number }
    | null
  >(null);

  /** Klick ohne Ziehen: öffnet beim Loslassen ein Pin-Bündel bzw. setzt einen Reisepunkt (P31) */
  const grob = useGrob();
  const klick = useRef<{ x: number; y: number; buendel?: Buendel<Pin> } | null>(null);
  const buendelZeit = useRef(0);

  const { breite: B, hoehe: H } = daten;
  // Gruppenmarker (P35): eigener Zustand, nicht Teil von `daten`
  const gruppe = useGruppenmarker({
    welt: p.welt,
    dok: p.dokument.id,
    gruppe: (p.dokument.daten as Partial<KarteDaten> | null)?.gruppe,
    nurLesen: !!p.nurLesen,
    ziehbar: !p.nurLesen || !!p.gruppeZiehen,
    flaeche: { b: B, h: H },
  });
  const [gruppeOffen, setGruppeOffen] = useState(false);
  useEffect(() => {
    if (auswahl) setGruppeOffen(false);
  }, [auswahl]);

  // ---------- Rückgängig ----------
  const merken = useCallback(() => {
    verlauf.current.push(datenRef.current);
    if (verlauf.current.length > 40) verlauf.current.shift();
    zukunft.current = [];
  }, []);
  const rueckgaengig = useCallback(() => {
    const vorher = verlauf.current.pop();
    if (!vorher) return;
    zukunft.current.push(datenRef.current);
    setDaten(vorher);
    setAuswahl(null);
  }, []);
  const wiederholen = useCallback(() => {
    const nach = zukunft.current.pop();
    if (!nach) return;
    verlauf.current.push(datenRef.current);
    setDaten(nach);
  }, []);

  // ---------- Flüsse und Wege: Verläufe aus den Linien (P32) ----------
  /** Gelände wie in `zeig` gespeichert; während eines Pinselstrichs noch der Stand davor */
  const linienRaster = useMemo(() => dekodieren(zeig.gelaende, zeig.breite * zeig.hoehe), [zeig.gelaende, zeig.breite, zeig.hoehe]);
  const linienListe = useMemo(
    () => gemessen('linien', () => verlaeufe(zeig, linienRaster)),
    [zeig.linien, zeig.ebenen, linienRaster, zeig.gelaendeSichtbar],
  );
  const linienBelegt = useMemo(() => belegt(linienListe, B, H), [linienListe, B, H]);
  const linienJeEbene = useMemo(() => {
    const m = new Map<string, Verlauf[]>();
    for (const v of linienListe) m.set(v.ebene, [...(m.get(v.ebene) ?? []), v]);
    return m;
  }, [linienListe]);
  /** Mittellinien für Auswahl und Beschriftung; Schrift läuft immer von links nach rechts */
  const linienPfade = useMemo(
    () =>
      new Map(
        linienListe.map((v) => {
          const n = v.p.length;
          const mitte = mittelPfad(v.p);
          if (!v.name || v.p[0] <= v.p[n - 2]) return [v.id, { mitte, schrift: mitte }];
          const q: number[] = [];
          for (let i = n - 2; i >= 0; i -= 2) q.push(v.p[i], v.p[i + 1]);
          return [v.id, { mitte, schrift: mittelPfad(q) }];
        }),
      ),
    [linienListe],
  );
  const entwurfListe = useMemo(() => {
    if (!entwurf || entwurf.length < 4 || (werkzeug !== 'fluss' && werkzeug !== 'weg')) return null;
    const linie: Linie = { id: entwurfId, ebene: 'e', art: werkzeug, punkte: entwurf, breite: 1 };
    return verlaeufe({ ...zeig, ebenen: [{ id: 'e', name: '', sichtbar: true }], linien: [linie] }, linienRaster);
  }, [entwurf, entwurfId, werkzeug, linienRaster, zeig.gelaendeSichtbar]);

  // ---------- Gelände: Raster → geglättete Formen → Leinwand in Bildschirmauflösung (N12) ----------
  /** Geglättete Formen des aktuellen Rasters; null = neu berechnen */
  const formen = useRef<GelaendeBild | null>(null);
  /** Zusätze (P21) des Standes vor dem letzten Pinselstrich, bis sie neu berechnet sind */
  const zusatzAlt = useRef<{ b: number; h: number; zusatz: NonNullable<GelaendeBild['zusatz']> } | null>(null);
  const zusatzUhr = useRef(0);
  const [flaeche, setFlaeche] = useState({ w: 0, h: 0 });
  const stufe = useGrafikStufe();
  const pergament = !daten.pergamentAus;
  const zeichenStand = useRef({ sicht, flaeche, gelaende: daten.gelaendeSichtbar, stufe, pergament, belegt: linienBelegt });
  zeichenStand.current = { sicht, flaeche, gelaende: daten.gelaendeSichtbar, stufe, pergament, belegt: linienBelegt };
  useLayoutEffect(() => {
    const st = rasterStand.current;
    if (st && st.text === daten.gelaende && st.b === B && st.h === H) return;
    raster.current = dekodieren(daten.gelaende, B * H);
    rasterStand.current = { text: daten.gelaende, b: B, h: H };
    formen.current = null;
  }, [daten.gelaende, B, H]);
  useLayoutEffect(() => {
    const el = rumpf.current;
    if (!el) return;
    const messen = () => setFlaeche({ w: el.clientWidth, h: el.clientHeight });
    messen();
    const ro = new ResizeObserver(messen);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  /** Sichtbaren Ausschnitt neu zeichnen: Zoom × devicePixelRatio */
  const zeichnen = useCallback(() => {
    const c = leinwand.current;
    const { sicht: s, flaeche: f, gelaende, stufe: st, pergament: pg, belegt: bl } = zeichenStand.current;
    if (!c || !f.w || !f.h) return;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(f.w * dpr);
    const h = Math.round(f.h * dpr);
    if (c.width !== w) c.width = w;
    if (c.height !== h) c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    if (!formen.current || formen.current.b * formen.current.h !== raster.current.length) {
      formen.current = gelaendeBild(gelaendeFormen(raster.current, rasterStand.current?.b ?? B, rasterStand.current?.h ?? H));
      // Beim Malen Relief/Wassertiefe vom vorigen Stand weiterverwenden (spart 20–40 ms je Bild), kurz danach neu
      const alt = zusatzAlt.current;
      if (alt && alt.b === formen.current.b && alt.h === formen.current.h) {
        formen.current.zusatz = alt.zusatz;
        window.clearTimeout(zusatzUhr.current);
        zusatzUhr.current = window.setTimeout(() => {
          if (formen.current) formen.current.zusatz = undefined;
          zusatzAlt.current = null;
          zeichnen();
        }, 350);
      }
      zusatzAlt.current = null;
    }
    const bild = formen.current;
    gemessen('kartenmaler', () => gelaendeMalen(ctx, bild, { k: s.k * dpr, dx: s.x * dpr, dy: s.y * dpr, w, h, gelaende, dpr, stufe: st, pergament: pg, belegt: bl }));
  }, [B, H]);
  useLayoutEffect(zeichnen, [zeichnen, sicht, flaeche, daten.gelaendeSichtbar, daten.gelaende, stufe, pergament, linienBelegt]);
  /** Beim Malen: Formen neu und höchstens einmal je Bild zeichnen */
  const bildAnfrage = useRef(0);
  const neuZeichnen = () => {
    if (formen.current?.zusatz) zusatzAlt.current = { b: formen.current.b, h: formen.current.h, zusatz: formen.current.zusatz };
    formen.current = null;
    if (bildAnfrage.current) return;
    bildAnfrage.current = requestAnimationFrame(() => {
      bildAnfrage.current = 0;
      zeichnen();
    });
  };
  useEffect(() => () => (cancelAnimationFrame(bildAnfrage.current), window.clearTimeout(zusatzUhr.current)), []);

  const rasterUebernehmen = () => {
    const text = kodieren(raster.current);
    rasterStand.current = { text, b: B, h: H };
    setDaten((d) => ({ ...d, gelaende: text }));
  };

  const malen = (x: number, y: number, wert: number) => {
    if (stempeln(raster.current, B, H, x, y, pinsel, wert)) neuZeichnen();
  };

  // ---------- Ansicht ----------
  const einpassen = useCallback(() => {
    const el = rumpf.current;
    if (!el) return;
    const r = masseOhneUebergang(el);
    const k = Math.max(0.1, Math.min(4, Math.min((r.width - 80) / (B * ZELLE), (r.height - 120) / (H * ZELLE))));
    setSicht({ k, x: (r.width - B * ZELLE * k) / 2, y: (r.height - H * ZELLE * k) / 2 - 10 });
  }, [B, H]);
  useLayoutEffect(() => {
    einpassen();
    // nur beim Öffnen und bei Größenänderung
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [B, H]);

  /** Stelle der Karte in der Bildmitte, für einen neuen Gruppenmarker */
  const bildMitte = () => ({
    x: Math.min(B, Math.max(0, (flaeche.w / 2 - sicht.x) / (sicht.k * ZELLE))),
    y: Math.min(H, Math.max(0, (flaeche.h / 2 - sicht.y) / (sicht.k * ZELLE))),
  });

  const zoom = (faktor: number, cx?: number, cy?: number) => {
    const r = rumpf.current!.getBoundingClientRect();
    const mx = (cx ?? r.left + r.width / 2) - r.left;
    const my = (cy ?? r.top + r.height / 2) - r.top;
    setSicht((s) => {
      const k = Math.min(MAX_ZOOM, Math.max(0.08, s.k * faktor));
      return { k, x: mx - ((mx - s.x) * k) / s.k, y: my - ((my - s.y) * k) / s.k };
    });
  };
  useEffect(() => {
    const el = rumpf.current;
    if (!el) return;
    const rad = (e: WheelEvent) => {
      e.preventDefault();
      zoom(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
    };
    el.addEventListener('wheel', rad, { passive: false });
    return () => el.removeEventListener('wheel', rad);
  });

  /** Gruppenmarker in die Bildmitte holen */
  const zurGruppe = () => {
    const m = gruppe.marker;
    if (!m || m.aus) return;
    const k = Math.max(sicht.k, 1);
    setSicht({ k, x: flaeche.w / 2 - m.x * ZELLE * k, y: flaeche.h / 2 - m.y * ZELLE * k });
  };

  /** Bildschirmpunkt → Zellen-Koordinaten */
  const zellPunkt = (cx: number, cy: number): Punkt => {
    const r = rumpf.current!.getBoundingClientRect();
    return { x: (cx - r.left - sicht.x) / (sicht.k * ZELLE), y: (cy - r.top - sicht.y) / (sicht.k * ZELLE) };
  };

  // ---------- Objekte ----------
  const sichtbar = useMemo(() => new Set(daten.ebenen.filter((e) => e.sichtbar).map((e) => e.id)), [daten.ebenen]);
  const STANDARD_EBENE: Record<ObjArt, string> = { linie: 'gewaesser', region: 'regionen', pin: 'orte', text: 'orte' };
  /** Ebene für ein neues Objekt; eine ausgeblendete Ziel-Ebene wird wieder eingeblendet. */
  const zielEbene = (art: ObjArt) => {
    const gibt = (id: string) => daten.ebenen.some((e) => e.id === id);
    const id = gibt(aktiveEbene) ? aktiveEbene : gibt(STANDARD_EBENE[art]) ? STANDARD_EBENE[art] : daten.ebenen[daten.ebenen.length - 1].id;
    if (!sichtbar.has(id)) setDaten((d) => ({ ...d, ebenen: d.ebenen.map((e) => (e.id === id ? { ...e, sichtbar: true } : e)) }));
    return id;
  };

  const objektHinzu = (art: ObjArt, o: Objekt) => {
    merken();
    setDaten((d) => ({ ...d, [LISTE[art]]: [...(d[LISTE[art]] as Objekt[]), o] }));
    setAuswahl({ art, id: o.id });
  };
  const objektAendern = (art: ObjArt, id: string, a: Partial<Objekt>) =>
    setDaten((d) => ({ ...d, [LISTE[art]]: (d[LISTE[art]] as Objekt[]).map((o) => (o.id === id ? { ...o, ...a } : o)) }));
  const objektErsetzen = (art: ObjArt, neu: Objekt) =>
    setDaten((d) => ({ ...d, [LISTE[art]]: (d[LISTE[art]] as Objekt[]).map((o) => (o.id === neu.id ? neu : o)) }));
  const entfernen = useCallback(() => {
    if (!auswahl) return;
    merken();
    setDaten((d) => ({ ...d, [LISTE[auswahl.art]]: (d[LISTE[auswahl.art]] as Objekt[]).filter((o) => o.id !== auswahl.id) }));
    setAuswahl(null);
  }, [auswahl, merken]);

  const regionAbschliessen = () => {
    const e = entwurf;
    setEntwurf(null);
    if (!e || e.length < 6) return;
    const r: Region = { id: neueId(), ebene: zielEbene('region'), punkte: e.map(r1), name: 'Neue Region', farbe: FARBEN[(daten.regionen.length + 4) % FARBEN.length] };
    objektHinzu('region', r);
    setWerkzeug('auswahl');
  };

  const ausgewaehlt = useMemo(() => {
    if (!auswahl) return undefined;
    return (daten[LISTE[auswahl.art]] as Objekt[]).find((o) => o.id === auswahl.id);
  }, [auswahl, daten]);

  // ---------- Tastatur ----------
  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if (p.nurLesen || dreiD || (e.target as HTMLElement).closest('input, textarea, select')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) wiederholen();
        else rueckgaengig();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        wiederholen();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        entfernen();
      } else if (e.key === 'Escape') {
        setEntwurf(null);
        setAuswahl(null);
      } else if (e.key === 'Enter' && entwurf) {
        regionAbschliessen();
      } else if (e.key === '[' || e.key === ']') {
        setPinsel((s) => Math.max(1, Math.min(40, s + (e.key === ']' ? 1 : -1))));
      } else {
        const w = WERKZEUGE.find((x) => x.taste === e.key.toLowerCase());
        if (w) {
          e.preventDefault();
          setWerkzeug(w.id);
          setEntwurf(null);
        }
      }
    };
    window.addEventListener('keydown', taste);
    return () => window.removeEventListener('keydown', taste);
  }, [entfernen, rueckgaengig, wiederholen, entwurf, regionAbschliessen, dreiD]);

  // ---------- Zeiger ----------
  const runter = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.button !== 1) return;
    rumpf.current!.setPointerCapture(e.pointerId);
    const pt = zellPunkt(e.clientX, e.clientY);
    const drin = pt.x >= 0 && pt.y >= 0 && pt.x < B && pt.y < H;
    if (werkzeug === 'reise' && e.button === 0) {
      const i = reise.bei(pt, 14 / (sicht.k * ZELLE));
      if (i >= 0) {
        zug.current = { art: 'reise', i };
        return;
      }
      klick.current = drin ? { x: e.clientX, y: e.clientY } : null;
    }
    if (e.button === 1 || werkzeug === 'hand' || werkzeug === 'auswahl' || werkzeug === 'reise') {
      if (werkzeug === 'auswahl') {
        setAuswahl(null);
        setGruppeOffen(false);
      }
      zug.current = { art: 'pan', sx: e.clientX, sy: e.clientY, x0: sicht.x, y0: sicht.y };
      return;
    }
    if (werkzeug === 'pinsel' || werkzeug === 'radierer') {
      merken();
      const wert = werkzeug === 'radierer' ? MEER : gelaendeWahl;
      malen(pt.x, pt.y, wert);
      zug.current = { art: 'malen', letzter: pt, wert };
    } else if (werkzeug === 'fuellen' && drin) {
      merken();
      if (fuellen(raster.current, B, H, Math.floor(pt.x), Math.floor(pt.y), gelaendeWahl)) {
        neuZeichnen();
        rasterUebernehmen();
      } else verlauf.current.pop();
    } else if (werkzeug === 'fluss' || werkzeug === 'weg') {
      const id = neueId();
      zug.current = { art: 'linie', id, punkte: [pt.x, pt.y] };
      setEntwurfId(id);
      setEntwurf([pt.x, pt.y]);
    } else if (werkzeug === 'pin' && drin) {
      objektHinzu('pin', { id: neueId(), ebene: zielEbene('pin'), x: r1(pt.x), y: r1(pt.y), name: 'Neuer Ort', symbol: '📍', art: 'dorf', farbe: FARBEN[0] });
      setWerkzeug('auswahl');
    } else if (werkzeug === 'text' && drin) {
      objektHinzu('text', { id: neueId(), ebene: zielEbene('text'), x: r1(pt.x), y: r1(pt.y), text: 'Beschriftung', groesse: 2 });
      setWerkzeug('auswahl');
    } else if (werkzeug === 'region') {
      if (e.detail >= 2) return regionAbschliessen();
      const alt = entwurf ?? [];
      if (alt.length >= 6) {
        const dx = (alt[0] - pt.x) * sicht.k * ZELLE;
        const dy = (alt[1] - pt.y) * sicht.k * ZELLE;
        if (dx * dx + dy * dy < 100) return regionAbschliessen();
      }
      setEntwurf([...alt, pt.x, pt.y]);
    }
  };

  const bewegen = (e: RPointerEvent<HTMLDivElement>) => {
    const pt = zellPunkt(e.clientX, e.clientY);
    if (werkzeug === 'region' || werkzeug === 'pinsel' || werkzeug === 'radierer') setZeiger(pt);
    const kl = klick.current;
    if (kl && Math.hypot(e.clientX - kl.x, e.clientY - kl.y) >= 4) klick.current = null;
    const z = zug.current;
    if (!z) return;
    if (z.art === 'reise') reise.setzen(z.i, reiseOrt(pt));
    else if (z.art === 'pan') setSicht((s) => ({ ...s, x: z.x0 + e.clientX - z.sx, y: z.y0 + e.clientY - z.sy }));
    else if (z.art === 'malen') {
      const dx = pt.x - z.letzter.x;
      const dy = pt.y - z.letzter.y;
      const schritte = Math.max(1, Math.ceil(Math.hypot(dx, dy) / Math.max(0.5, pinsel / 3)));
      for (let i = 1; i <= schritte; i++) malen(z.letzter.x + (dx * i) / schritte, z.letzter.y + (dy * i) / schritte, z.wert);
      z.letzter = pt;
    } else if (z.art === 'linie') {
      const n = z.punkte.length;
      const abstand = Math.hypot(pt.x - z.punkte[n - 2], pt.y - z.punkte[n - 1]);
      if (abstand * sicht.k * ZELLE >= 6) {
        z.punkte.push(pt.x, pt.y);
        setEntwurf([...z.punkte]);
      }
    } else if (z.art === 'objekt') {
      const dx = pt.x - z.start.x;
      const dy = pt.y - z.start.y;
      if (!z.bewegt && Math.hypot(dx, dy) * sicht.k * ZELLE < 3) return;
      if (!z.bewegt) merken();
      z.bewegt = true;
      objektErsetzen(z.objArt, verschoben(z.orig, dx, dy));
    }
  };

  const loslassen = (e: RPointerEvent) => {
    const z = zug.current;
    zug.current = null;
    const kl = klick.current;
    klick.current = null;
    if (!z) return;
    if (kl && e.type === 'pointerup') {
      if (kl.buendel) buendelOeffnen(kl.buendel);
      else if (werkzeug === 'reise') reise.dazu(reiseOrt(zellPunkt(kl.x, kl.y)));
      return;
    }
    if (z.art === 'malen') rasterUebernehmen();
    else if (z.art === 'linie') {
      setEntwurf(null);
      if (z.punkte.length >= 4) {
        const art: LinienArt = werkzeug === 'weg' ? 'weg' : 'fluss';
        objektHinzu('linie', { id: z.id, ebene: zielEbene('linie'), art, punkte: z.punkte.map(r1), breite: 1 });
      }
    }
  };

  const objektRunter = (e: RPointerEvent, art: ObjArt, o: Objekt) => {
    if (werkzeug !== 'auswahl' || e.button !== 0) return;
    e.stopPropagation();
    rumpf.current!.setPointerCapture(e.pointerId);
    setAuswahl({ art, id: o.id });
    zug.current = { art: 'objekt', start: zellPunkt(e.clientX, e.clientY), orig: o, objArt: art, bewegt: false };
  };

  // ---------- Ebenen ----------
  const ebeneAendern = (id: string, a: Partial<Ebene>) =>
    setDaten((d) => ({ ...d, ebenen: d.ebenen.map((e) => (e.id === id ? { ...e, ...a } : e)) }));
  const ebeneNeu = () => {
    const name = prompt('Name der neuen Ebene:', `Ebene ${daten.ebenen.length + 1}`)?.trim();
    if (!name) return;
    const e: Ebene = { id: neueId(), name, sichtbar: true };
    merken();
    setDaten((d) => ({ ...d, ebenen: [...d.ebenen, e] }));
    setAktiveEbene(e.id);
  };
  const ebeneLoeschen = (eb: Ebene) => {
    if (daten.ebenen.length <= 1) return;
    const anzahl = (['linien', 'pins', 'regionen', 'beschriftungen'] as const).reduce(
      (s, l) => s + (daten[l] as Objekt[]).filter((o) => o.ebene === eb.id).length,
      0,
    );
    if (!confirm(`Ebene „${eb.name}“${anzahl ? ` mit ${anzahl} Einträgen` : ''} löschen?`)) return;
    merken();
    setDaten((d) => ({
      ...d,
      ebenen: d.ebenen.filter((e) => e.id !== eb.id),
      linien: d.linien.filter((o) => o.ebene !== eb.id),
      pins: d.pins.filter((o) => o.ebene !== eb.id),
      regionen: d.regionen.filter((o) => o.ebene !== eb.id),
      beschriftungen: d.beschriftungen.filter((o) => o.ebene !== eb.id),
    }));
    if (aktiveEbene === eb.id) setAktiveEbene('');
    setAuswahl(null);
  };
  const ebeneSchieben = (i: number, r: number) => {
    const j = i + r;
    if (j < 0 || j >= daten.ebenen.length) return;
    const neu = [...daten.ebenen];
    [neu[i], neu[j]] = [neu[j], neu[i]];
    setDaten((d) => ({ ...d, ebenen: neu }));
  };

  // ---------- Export ----------
  const pngExport = async (fuerSpieler = false) => {
    const W = B * ZELLE;
    const Hh = H * ZELLE;
    // Doppelte Auflösung, solange das Bild handlich bleibt
    const f = Math.max(1, Math.min(2, 4096 / Math.max(W, Hh)));
    const c = document.createElement('canvas');
    c.width = Math.round(W * f);
    c.height = Math.round(Hh * f);
    const ctx = c.getContext('2d')!;
    const bild = formen.current ?? gelaendeBild(gelaendeFormen(raster.current, B, H));
    // Auch die Lücken im Bewuchs dürfen keine „nur DM“-Linie verraten
    const frei = fuerSpieler ? belegt(verlaeufe({ ...karteDaten(fuerSpielerDaten(daten)), gelaende: daten.gelaende }, raster.current), B, H) : linienBelegt;
    gelaendeMalen(ctx, bild, { k: f, dx: 0, dy: 0, w: c.width, h: c.height, gelaende: daten.gelaendeSichtbar, dpr: f, stufe, pergament, belegt: frei });
    // Synchron in Exportgröße (Ortsgrafiken wie bei Zoom 1) und für Spieler mit gefilterten Daten zeichnen,
    // kopieren und zurückschalten – vor dem nächsten Bild
    flushSync(() => {
      setExportModus(true);
      if (fuerSpieler) setSpielerSicht(true);
    });
    const kopie = svg.current!.cloneNode(true) as SVGSVGElement;
    flushSync(() => {
      setExportModus(false);
      setSpielerSicht(false);
    });
    kopie.querySelectorAll('.km-nur-ansicht').forEach((el) => el.remove());
    kopie.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    kopie.setAttribute('width', String(c.width));
    kopie.setAttribute('height', String(c.height));
    kopie.removeAttribute('class');
    kopie.removeAttribute('style');
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(kopie)], { type: 'image/svg+xml' }));
    try {
      const svgBild = new Image();
      await new Promise((ok, fehler) => {
        svgBild.onload = ok;
        svgBild.onerror = fehler;
        svgBild.src = url;
      });
      ctx.drawImage(svgBild, 0, 0, c.width, c.height);
    } finally {
      URL.revokeObjectURL(url);
    }
    ctx.setTransform(f, 0, 0, f, 0, 0);
    // Maßstab unten links
    if (!daten.massstabFehlt) {
      const km = schoeneLaenge((W * 0.2 * daten.kmProZelle) / ZELLE);
      const lang = (km / daten.kmProZelle) * ZELLE;
      ctx.fillStyle = '#fbf4e2dd';
      ctx.fillRect(16, Hh - 44, lang + 16, 30);
      ctx.fillStyle = '#2b2620';
      ctx.fillRect(24, Hh - 22, lang, 4);
      ctx.font = '12px Georgia, serif';
      ctx.fillText(`${km.toLocaleString('de-DE')} km`, 24, Hh - 28);
    }
    const blob: Blob | null = await new Promise((ok) => c.toBlob(ok, 'image/png'));
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${titel.trim() || 'Karte'}${fuerSpieler ? ' (Spieler)' : ''}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  // ---------- Darstellung ----------
  const Z = ZELLE;
  const kartenTitel = useMemo(() => p.cards.map((c) => c.meta.titel).sort((a, b) => a.localeCompare(b, 'de')), [p.cards]);
  // Verschachtelte Karten (N6): Ziel geht vor der verknüpften Karte
  const ziele = useMemo(() => zielKarten(p.dokumente, p.dokument.id), [p.dokumente, p.dokument.id]);
  const kette = useMemo(() => elternKette(p.dokumente, p.dokument.id), [p.dokumente, p.dokument.id]);
  const [uebergang] = useState(hineinzoomenStil);
  /** Lesemodus: Ziel oder verknüpfte Karte, die sich öffnen lässt (Spieltisch bekommt nur Freigegebenes) */
  const oeffenbar = (o: { ziel?: string; karte?: string }) =>
    o.ziel && ziele.some((d) => d.id === o.ziel) ? 'ziel' : o.karte && p.resolve(o.karte) ? 'karte' : null;
  const lesenTitel = (o: { ziel?: string; karte?: string }) => {
    const art = p.nurLesen ? oeffenbar(o) : null;
    if (!art) return null;
    return <title>{art === 'ziel' ? `Doppelklick: hinein in „${ziele.find((d) => d.id === o.ziel)!.titel}“` : `Doppelklick: ${o.karte} öffnen`}</title>;
  };
  /** Lesemodus: oberster öffenbarer Pin (oder Region) unter dem Zeiger – der Doppelklick landet auf der Fläche */
  const trefferBei = (cx: number, cy: number): Pin | Region | undefined => {
    const pt = zellPunkt(cx, cy);
    const reihe = daten.ebenen.filter((e) => e.sichtbar).reverse();
    for (const eb of reihe) {
      const pin = daten.pins.filter((pi) => pi.ebene === eb.id && !imBuendel.has(pi.id) && oeffenbar(pi)).reverse()
        .find((pi) => Math.hypot(pi.x - pt.x, pi.y - pt.y) * ZELLE <= ortRadius(pinArt(pi)) * pinFaktor + 3 / sicht.k);
      if (pin) return pin;
    }
    for (const eb of reihe) {
      const reg = daten.regionen.filter((r) => r.ebene === eb.id && oeffenbar(r)).reverse().find((r) => imPolygon(r.punkte, pt));
      if (reg) return reg;
    }
    return undefined;
  };
  const objektOeffnen = (o: { ziel?: string; karte?: string }, e?: { clientX: number; clientY: number }) => {
    const z = o.ziel ? ziele.find((d) => d.id === o.ziel) : undefined;
    if (z) {
      if (e) hineinzoomenSetzen(e.clientX, e.clientY);
      p.onDokOeffnen(z.id);
    } else if (o.karte) p.onKarteOeffnen(o.karte);
  };
  /** Ortsgrafiken wachsen mit dem Zoom, aber gebremst (Wurzel); im PNG Grundgröße */
  const pinFaktor = exportModus ? 1 : pinFaktorBei(sicht.k);
  /** Der Gruppenmarker (P35) bleibt auch weit herausgezoomt gut zu sehen */
  const gruppenFaktor = Math.max(pinFaktor, 0.8 / sicht.k);
  // Nahe Pins bündeln (P31): nur Pins sichtbarer Ebenen zählen; der gewählte Pin bleibt einzeln, im PNG stehen alle
  const buendel = useMemo(() => {
    if (exportModus || zeig.buendelnAus) return [];
    const da = new Set(zeig.ebenen.filter((e) => e.sichtbar).map((e) => e.id));
    const gewaehlt = auswahl?.art === 'pin' ? auswahl.id : '';
    return pinsBuendeln(zeig.pins.filter((pi) => da.has(pi.ebene)), buendelAbstand(sicht.k, ZELLE), (pi) => pi.id === gewaehlt).filter((b) => b.pins.length > 1);
  }, [exportModus, zeig.buendelnAus, zeig.ebenen, zeig.pins, sicht.k, auswahl]);
  const imBuendel = useMemo(() => new Set(buendel.flatMap((b) => b.pins.map((pi) => pi.id))), [buendel]);
  /** Hineinzoomen, bis das Bündel zerfällt; seine Mitte kommt in die Bildmitte */
  const buendelOeffnen = (b: Buendel<Pin>) => {
    buendelZeit.current = Date.now();
    const k = zoomZumAufloesen(b.pins, sicht.k, ZELLE);
    setSicht({ k, x: flaeche.w / 2 - b.x * ZELLE * k, y: flaeche.h / 2 - b.y * ZELLE * k });
  };
  const reise = useReise({
    aktiv: werkzeug === 'reise' && !dreiD,
    zelle: ZELLE,
    k: sicht.k,
    kmProZelle: daten.kmProZelle,
    massstabFehlt: !!daten.massstabFehlt,
    breite: B,
    start: gruppe.marker && !gruppe.marker.aus ? { x: gruppe.marker.x, y: gruppe.marker.y, name: gruppenName(gruppe.marker) } : undefined,
    onMassstab: p.nurLesen ? undefined : (km) => (merken(), setDaten(({ massstabFehlt: _f, ...d }) => ({ ...d, kmProZelle: km, vorgabe: 'eigene' }))),
    onSchliessen: () => setWerkzeug(p.nurLesen ? 'hand' : 'auswahl'),
  });
  /** Reisepunkt: rastet auf einem Ort unter dem Zeiger ein */
  const reiseOrt = (pt: Punkt) => {
    // Der Gruppenmarker (P35) liegt obenauf: sein Tropfen oder seine Spitze
    const m = gruppe.marker;
    if (m && !m.aus && Math.hypot(m.x - pt.x, m.y - (27 * gruppenFaktor) / ZELLE - pt.y) * ZELLE <= 18 * gruppenFaktor + 4 / sicht.k) return { x: m.x, y: m.y, name: gruppenName(m) };
    const ort = zeig.pins
      .filter((pi) => sichtbar.has(pi.ebene) && !imBuendel.has(pi.id))
      .reverse()
      .find((pi) => Math.hypot(pi.x - pt.x, pi.y - pt.y) * ZELLE <= ortRadius(pinArt(pi)) * pinFaktor + 4 / sicht.k);
    return ort ? { x: ort.x, y: ort.y, ...(ort.name ? { name: ort.name } : {}) } : pt;
  };
  const istGewaehlt = (art: ObjArt, id: string) => auswahl?.art === art && auswahl.id === id;
  // Ab Stufe mittel (P21): Buchschrift und weicherer, etwas breiterer Halo
  const halo = stufe === 'niedrig'
    ? { stroke: '#fbf4e2', strokeWidth: 3, paintOrder: 'stroke' as const, strokeLinejoin: 'round' as const }
    : { stroke: '#fbf4e2', strokeOpacity: 0.88, strokeWidth: 3.6, paintOrder: 'stroke' as const, strokeLinejoin: 'round' as const };
  const schrift = stufe === 'niedrig' ? 'Georgia, serif' : KARTEN_SCHRIFT;

  // „Nur DM“ (N3.d) halb durchsichtig: die Ebene als Ganzes oder einzelne Einträge
  const dmDeckkraft = (o: { nurDm?: boolean }) => (o.nurDm ? 0.55 : undefined);
  // Brücken (N9): nur berechnet, nie gespeichert
  const brueckenListe = useMemo(
    () => bruecken(zeig, linienRaster, linienListe),
    [linienListe, linienRaster, zeig.gelaendeSichtbar, zeig.brueckenAus, zeig.kmProZelle],
  );
  const ebeneZeichnen = (eb: Ebene) => (
    <g key={eb.id} opacity={eb.nurDm ? 0.55 : undefined}>
      {zeig.regionen
        .filter((r) => r.ebene === eb.id)
        .map((r) => {
          const m = schwerpunkt(r.punkte);
          const gr = Math.max(11, Math.min(42, Math.sqrt(flaecheInhalt(r.punkte)) * Z * 0.12));
          const d = glatterPfad(r.punkte, Z, true);
          return (
            <g key={r.id} opacity={dmDeckkraft(r)} onPointerDown={(e) => objektRunter(e, 'region', r)}>
              {lesenTitel(r)}
              <path d={d} fill={r.farbe} fillOpacity={0.22} stroke={r.farbe} strokeWidth={2} strokeDasharray="7 4" strokeLinejoin="round" />
              {istGewaehlt('region', r.id) && <path className="km-nur-ansicht km-markiert" d={d} fill="none" />}
              {r.name && (
                <text
                  x={m.x * Z}
                  y={m.y * Z}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontFamily={schrift}
                  fontSize={gr}
                  letterSpacing={gr * 0.18}
                  fill={r.farbe}
                  {...halo}
                >
                  {r.name.toUpperCase()}
                </text>
              )}
            </g>
          );
        })}
      {/* Flüsse und Wege (P32): Grafik gemeinsam je Ebene, darunter je Linie Trefferfläche, Auswahl und Name */}
      <LinienSvg liste={linienJeEbene.get(eb.id) ?? KEINE_LINIEN} stufe={stufe} ueberWasser={zeig.brueckenAus} fern={exportModus ? 0 : fernBreite(sicht.k)} />
      {zeig.linien
        .filter((l) => l.ebene === eb.id)
        .map((l) => {
          const d = linienPfade.get(l.id);
          if (!d) return null;
          return (
            <g key={l.id} opacity={dmDeckkraft(l)} onPointerDown={(e) => objektRunter(e, 'linie', l)}>
              <path className="km-nur-ansicht km-treffer" d={d.mitte} fill="none" stroke="transparent" strokeWidth={Math.max(12, linienBreite(l) + 8)} />
              {istGewaehlt('linie', l.id) && <path className="km-nur-ansicht km-markiert" d={d.mitte} />}
            </g>
          );
        })}
      {/* Brücken (N9) gehören zur Ebene ihres Weges; Klicks gehen an Weg/Fluss darunter */}
      <g pointerEvents="none">
        <BrueckenSvg liste={brueckenListe.filter((b) => b.ebene === eb.id)} dm />
      </g>
      {zeig.linien
        .filter((l) => l.ebene === eb.id && l.name && linienPfade.has(l.id))
        .map((l) => (
          <g key={l.id} opacity={dmDeckkraft(l)} pointerEvents="none">
            <path id={'km-l-' + l.id} d={linienPfade.get(l.id)!.schrift} fill="none" />
            <text fontFamily={schrift} fontStyle="italic" fontSize={11} fill={l.art === 'fluss' ? '#2f5f6e' : '#5b3a1e'} dy={-linienBreite(l) / 2 - 4} {...halo}>
              <textPath href={'#km-l-' + l.id} startOffset="50%" textAnchor="middle">
                {l.name}
              </textPath>
            </text>
          </g>
        ))}
      {zeig.beschriftungen
        .filter((t) => t.ebene === eb.id)
        .map((t) => (
          <text
            key={t.id}
            x={t.x * Z}
            y={t.y * Z}
            textAnchor="middle"
            dominantBaseline="middle"
            fontFamily={schrift}
            fontStyle="italic"
            fontSize={t.groesse * Z}
            fill="#2b2620"
            {...halo}
            strokeWidth={Math.max(3, t.groesse * 1.6)}
            className={istGewaehlt('text', t.id) ? 'km-text-markiert' : undefined}
            opacity={dmDeckkraft(t)}
            onPointerDown={(e) => objektRunter(e, 'text', t)}
          >
            {t.text}
          </text>
        ))}
      {zeig.pins
        .filter((pi) => pi.ebene === eb.id && !imBuendel.has(pi.id))
        .map((pi) => (
          <g
            key={pi.id}
            transform={`translate(${pi.x * Z},${pi.y * Z})`}
            opacity={dmDeckkraft(pi)}
            onPointerDown={(e) => objektRunter(e, 'pin', pi)}
            className={p.nurLesen && oeffenbar(pi) ? 'km-oeffenbar' : undefined}
          >
            {lesenTitel(pi)}
            {istGewaehlt('pin', pi.id) && (
              <circle className="km-nur-ansicht km-markiert" r={ortRadius(pinArt(pi)) * pinFaktor + 4} fill="none" style={{ strokeWidth: 3 / sicht.k }} />
            )}
            {/* Unsichtbare Trefferfläche, damit sich auch Lücken der Grafik greifen lassen */}
            <circle className="km-nur-ansicht" r={ortRadius(pinArt(pi)) * pinFaktor} fill="transparent" />
            <PinGrafik pin={pi} f={pinFaktor} />
          </g>
        ))}
    </g>
  );

  /** Bündel über allen Ebenen; bei Werkzeugen, die auf die Karte zeichnen, gehen Klicks hindurch */
  const dmEbenen = new Set(zeig.ebenen.filter((e) => e.nurDm).map((e) => e.id));
  const buendelZeichnen = (b: Buendel<Pin>) => {
    const dm = b.pins.filter((pi) => pi.nurDm || dmEbenen.has(pi.ebene)).length;
    const namen = b.pins.slice(0, 12).map((pi) => pi.name || 'ohne Namen');
    // Anders als die Orte wird die Zahl auf weit herausgezoomten Karten nicht unlesbar klein
    const f = Math.max(pinFaktor, 0.75 / sicht.k);
    const r = 15 * f;
    const text = `${b.pins.length} Orte: ${namen.join(', ')}${b.pins.length > 12 ? ' …' : ''}${dm ? ` (${dm} nur für die Spielleitung)` : ''}`;
    const klickbar = werkzeug === 'hand' || werkzeug === 'auswahl';
    return (
      <g
        key={b.pins[0].id}
        className="km-buendel"
        transform={`translate(${b.x * Z},${b.y * Z})`}
        opacity={dm === b.pins.length ? 0.55 : undefined}
        pointerEvents={klickbar ? undefined : 'none'}
        role="button"
        tabIndex={klickbar ? 0 : -1}
        aria-label={`${text}. Hineinzoomen`}
        onPointerDown={(e) => e.button === 0 && (klick.current = { x: e.clientX, y: e.clientY, buendel: b })}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          e.stopPropagation();
          buendelOeffnen(b);
        }}
      >
        <title>{text}</title>
        {grob && <circle className="km-buendel-griff" r={22 / sicht.k} />}
        <circle className="km-buendel-ring" r={r + 4 * f} strokeWidth={3 * f} />
        <circle r={r} strokeWidth={2 * f} />
        <text textAnchor="middle" dominantBaseline="central" fontSize={(b.pins.length > 99 ? 11 : 14) * f}>
          {b.pins.length}
        </text>
      </g>
    );
  };

  const pxProKm = (Z * sicht.k) / daten.kmProZelle;
  // „PNG für Spieler“ nur anbieten, wenn es etwas zu verbergen gibt
  const mitDm = useMemo(() => {
    if (p.nurLesen) return false;
    const { gelaende: _g, ...rest } = daten;
    return !!gruppe.marker?.nurDm || JSON.stringify(fuerSpielerDaten(daten)) !== JSON.stringify(rest);
  }, [p.nurLesen, daten, geheim, gruppe.marker?.nurDm]);
  const masstabKm = schoeneLaenge(120 / pxProKm);
  const pinselKm = r1(pinsel * daten.kmProZelle);
  const malWerkzeug = werkzeug === 'pinsel' || werkzeug === 'radierer' || werkzeug === 'fuellen';
  // Zeigen und Herholen (P5): langer Klick/Alt+Klick = Ping, Spielleitung holt alle her (nicht in 3D)
  const zg = useZeigen({
    welt: p.welt,
    dok: p.dokument.id,
    sicht,
    setSicht,
    flaeche: rumpf,
    darfLang: !dreiD && (werkzeug === 'hand' || werkzeug === 'auswahl'),
    dm: !p.nurLesen,
    aus: dreiD,
  });

  return (
    <div className={'werkzeug' + uebergang.className + (p.nurLesen ? ' km-lesen' : '')} style={uebergang.style}>
      {!p.nurLesen && (
      <div className="werkzeug-kopf">
        <span className="typ-badge">🖌️ Kartenmaler</span>
        <input className="werkzeug-titel" value={titel} onChange={(e) => setTitel(e.target.value)} />
        <span className={'speicher-status ' + status}>{statusText(status)}</span>
        <button onClick={rueckgaengig} title="Rückgängig (Strg+Z)">
          ↶
        </button>
        <button onClick={wiederholen} title="Wiederholen (Strg+Y)">
          ↷
        </button>
        <button onClick={() => setEinstellungen(true)} title="Größe, Maßstab, Landmasse">
          ⚙️ Größe &amp; Maßstab
        </button>
        <button onClick={() => void pngExport()} title="Als PNG-Bild speichern – mit allem, auch „nur DM“">
          🖼️ PNG
        </button>
        {mitDm && (
          <button onClick={() => void pngExport(true)} title="Als PNG-Bild speichern, wie Spieler die Karte sehen: ohne „nur DM“, Namen verborgener Karten geschwärzt">
            🖼️ PNG für Spieler
          </button>
        )}
        <ZeigenKnopf welt={p.welt} dokument={p.dokument} />
        {!dreiD && zg.knopf}
        <button className="gefahr" onClick={p.onLoeschen} title="Karte in den Papierkorb">
          🗑️
        </button>
      </div>
      )}
      {!p.nurLesen && <Brotkrumen kette={kette} aktuell={titel} onOeffnen={p.onDokOeffnen} />}

      <div
        ref={rumpf}
        className={'werkzeug-rumpf km-flaeche km-w-' + werkzeug}
        {...zg.handler}
        onPointerDown={runter}
        onPointerMove={bewegen}
        onPointerUp={loslassen}
        onPointerCancel={loslassen}
        onPointerLeave={() => setZeiger(null)}
        // Der Zeiger ist auf der Fläche eingefangen, darum kommt der Doppelklick hier an: gewählter Pin/gewählte Region öffnet Ziel oder Karte
        onDoubleClick={(e) => {
          // Zweiter Klick auf ein gerade geöffnetes Bündel (P31) soll nicht gleich den Pin darunter öffnen
          if (werkzeug === 'reise' || Date.now() - buendelZeit.current < 600) return;
          if (p.nurLesen) {
            const o = trefferBei(e.clientX, e.clientY);
            if (o) objektOeffnen(o, e);
          } else if (werkzeug === 'auswahl' && (auswahl?.art === 'pin' || auswahl?.art === 'region') && ausgewaehlt) objektOeffnen(ausgewaehlt as Pin | Region, e);
        }}
      >
        {/* Gelände und Pergament: Leinwand über die ganze Fläche, je Ansicht neu gezeichnet (N12) */}
        <canvas ref={leinwand} className="km-gelaende" style={{ width: flaeche.w, height: flaeche.h }} />
        <div className="km-welt" style={{ transform: `translate(${sicht.x}px,${sicht.y}px) scale(${sicht.k})`, width: B * Z, height: H * Z }}>
          <svg ref={svg} className="km-objekte" width={B * Z} height={H * Z} viewBox={`0 0 ${B * Z} ${H * Z}`}>
            {rasterLinien && (
              <g className="km-nur-ansicht">
                <defs>
                  <pattern id="km-raster" width={Z} height={Z} patternUnits="userSpaceOnUse">
                    <path d={`M${Z} 0V${Z}H0`} fill="none" stroke="#0003" strokeWidth={0.5} />
                  </pattern>
                </defs>
                <rect width={B * Z} height={H * Z} fill="url(#km-raster)" />
              </g>
            )}
            {zeig.ebenen.filter((e) => e.sichtbar).map(ebeneZeichnen)}
            {buendel.map(buendelZeichnen)}
            {exportModus
              ? gruppe.marker && !gruppe.marker.aus && !(spielerSicht && gruppe.marker.nurDm) && (
                  <g transform={`translate(${gruppe.marker.x * Z} ${gruppe.marker.y * Z})`} opacity={gruppe.marker.nurDm ? 0.6 : undefined}>
                    <GruppeZeichen marker={spielerSicht ? schwaerzen(gruppe.marker, geheim) : gruppe.marker} />
                  </g>
                )
              : (
                  <GruppeSvg
                    gruppe={gruppe}
                    zelle={Z}
                    f={gruppenFaktor}
                    k={sicht.k}
                    durchlaessig={werkzeug !== 'hand' && werkzeug !== 'auswahl'}
                    gewaehlt={gruppeOffen}
                    punkt={zellPunkt}
                    onKlick={p.nurLesen ? undefined : () => (setAuswahl(null), setGruppeOffen(true))}
                  />
                )}
            {reise.svg}
            {entwurf && (
              <g className="km-nur-ansicht km-entwurf">
                {werkzeug === 'region' ? (
                  <>
                    <polyline
                      points={[...entwurf, ...(zeiger ? [zeiger.x, zeiger.y] : [])].map((v) => v * Z).join(' ')}
                      fill="#8a4b2a22"
                      stroke="#8a4b2a"
                      strokeWidth={2 / sicht.k}
                      strokeDasharray={`${6 / sicht.k} ${4 / sicht.k}`}
                    />
                    <circle cx={entwurf[0] * Z} cy={entwurf[1] * Z} r={5 / sicht.k} fill="#8a4b2a" />
                  </>
                ) : (
                  entwurfListe && <LinienSvg liste={entwurfListe} stufe={stufe} ueberWasser fern={fernBreite(sicht.k)} />
                )}
              </g>
            )}
            {zeiger && (werkzeug === 'pinsel' || werkzeug === 'radierer') && (
              <circle
                className="km-nur-ansicht"
                cx={zeiger.x * Z}
                cy={zeiger.y * Z}
                r={(Math.max(1, pinsel) * Z) / 2}
                fill="none"
                stroke="#fff"
                strokeWidth={1.5 / sicht.k}
                strokeDasharray={`${4 / sicht.k} ${3 / sicht.k}`}
              />
            )}
          </svg>
        </div>

        {!p.nurLesen && (
        <>
        {/* Werkzeugleiste links */}
        <div className="km-leiste" onPointerDown={(e) => e.stopPropagation()}>
          {WERKZEUGE.map((w) => (
            <button
              key={w.id}
              className={werkzeug === w.id ? 'aktiv' : ''}
              onClick={() => {
                setWerkzeug(w.id);
                setEntwurf(null);
              }}
              title={`${w.name} (${w.taste.toUpperCase()})`}
            >
              {w.icon}
            </button>
          ))}
        </div>

        {/* Gelände-Palette */}
        {malWerkzeug && !paletteOffen && (
          <div className="km-palette km-palette-schmal" onPointerDown={(e) => e.stopPropagation()}>
            <button className="km-einklappen" onClick={() => setPaletteOffen(true)} title="Gelände-Palette ausklappen">
              »
            </button>
            {werkzeug !== 'radierer' &&
              GELAENDE.map((g, i) => (
                <button key={g.name} className={gelaendeWahl === i ? 'aktiv' : ''} onClick={() => setGelaendeWahl(i)} title={g.name}>
                  <span className="km-farbfeld" style={{ background: STIL_FARBE[i] }} />
                </button>
              ))}
            {werkzeug !== 'fuellen' && (
              <button className="km-pinsel-wert" onClick={() => setPaletteOffen(true)} title={`Pinsel Ø ${pinsel} – zum Ändern ausklappen`}>
                Ø{pinsel}
              </button>
            )}
          </div>
        )}
        {malWerkzeug && paletteOffen && (
          <div className="km-palette" onPointerDown={(e) => e.stopPropagation()}>
            <button className="km-einklappen" onClick={() => setPaletteOffen(false)} title="Zur schmalen Leiste einklappen">
              « einklappen
            </button>
            {werkzeug !== 'radierer' &&
              GELAENDE.map((g, i) => (
                <button key={g.name} className={gelaendeWahl === i ? 'aktiv' : ''} onClick={() => setGelaendeWahl(i)}>
                  <span className="km-farbfeld" style={{ background: STIL_FARBE[i] }} />
                  {g.name}
                </button>
              ))}
            {werkzeug !== 'fuellen' && (
              <label className="km-pinsel">
                Pinsel Ø {pinsel} {pinsel === 1 ? 'Zelle' : 'Zellen'} · {pinselKm.toLocaleString('de-DE')} km
                <input type="range" min={1} max={40} value={pinsel} onChange={(e) => setPinsel(Number(e.target.value))} />
              </label>
            )}
          </div>
        )}

        {/* Ebenen oder Eigenschaften rechts */}
        {!panelOffen && werkzeug !== 'reise' && !gruppeOffen && !(ausgewaehlt && auswahl) && (
          <button className="km-panel-knopf" onPointerDown={(e) => e.stopPropagation()} onClick={() => setPanelOffen(true)} title="Ebenen-Panel ausklappen">
            ☰ Ebenen
          </button>
        )}
        {werkzeug !== 'reise' && (panelOffen || gruppeOffen || (ausgewaehlt && auswahl)) && (
        <aside className="km-panel" onPointerDown={(e) => e.stopPropagation()}>
          {ausgewaehlt && auswahl ? (
            <ObjektPanel
              art={auswahl.art}
              o={ausgewaehlt}
              ebenen={daten.ebenen}
              kartenTitel={kartenTitel}
              resolve={p.resolve}
              onAendern={(a) => objektAendern(auswahl.art, auswahl.id, a)}
              onMerken={merken}
              onKarteOeffnen={p.onKarteOeffnen}
              ziele={ziele}
              onZielOeffnen={(ziel) => objektOeffnen({ ziel })}
              onEntfernen={entfernen}
              onSchliessen={() => setAuswahl(null)}
            />
          ) : gruppeOffen ? (
            <GruppenPanel gruppe={gruppe} mitte={() => bildMitte()} onHin={zurGruppe} onSchliessen={() => setGruppeOffen(false)} />
          ) : (
            <>
              <div className="km-panel-kopf">
                <h4>Ebenen</h4>
                <button className="km-einklappen" onClick={() => setPanelOffen(false)} title="Ebenen-Panel einklappen">
                  »
                </button>
              </div>
              <ul className="km-ebenen">
                {[...daten.ebenen].reverse().map((eb) => {
                  const i = daten.ebenen.indexOf(eb);
                  return (
                    <li key={eb.id} className={eb.id === aktiveEbene ? 'aktiv' : ''}>
                      <input type="checkbox" checked={eb.sichtbar} onChange={(e) => ebeneAendern(eb.id, { sichtbar: e.target.checked })} title="Sichtbar" />
                      <button
                        className="km-ebenen-name"
                        onClick={() => setAktiveEbene((a) => (a === eb.id ? '' : eb.id))}
                        onDoubleClick={() => {
                          const name = prompt('Neuer Name:', eb.name)?.trim();
                          if (name) ebeneAendern(eb.id, { name });
                        }}
                        title="Klick: neue Einträge landen hier · Doppelklick: umbenennen"
                      >
                        {eb.name}
                      </button>
                      <button
                        className={'km-dm' + (eb.nurDm ? ' aktiv' : '')}
                        onClick={() => ebeneAendern(eb.id, { nurDm: !eb.nurDm || undefined })}
                        title={eb.nurDm ? 'Nur für die Spielleitung – Spieler, Wiki und Export sehen diese Ebene nicht. Klicken: für alle' : 'Für alle sichtbar. Klicken: nur für die Spielleitung'}
                      >
                        {eb.nurDm ? '🔒' : '🔓'}
                      </button>
                      <button onClick={() => ebeneSchieben(i, 1)} title="Nach oben" disabled={i === daten.ebenen.length - 1}>
                        ▲
                      </button>
                      <button onClick={() => ebeneSchieben(i, -1)} title="Nach unten" disabled={i === 0}>
                        ▼
                      </button>
                      <button onClick={() => ebeneLoeschen(eb)} title="Ebene löschen" disabled={daten.ebenen.length <= 1}>
                        ✕
                      </button>
                    </li>
                  );
                })}
                <li>
                  <input
                    type="checkbox"
                    checked={!!gruppe.marker && !gruppe.marker.aus}
                    onChange={(e) => gruppe.aendern(e.target.checked ? (gruppe.marker ? { aus: false } : bildMitte()) : { aus: true })}
                    title="Marker der Gruppe zeigen"
                    aria-label="Marker der Gruppe zeigen"
                  />
                  <button className="km-ebenen-name" onClick={() => setGruppeOffen(true)} title="Marker der Gruppe einstellen">
                    Gruppe{gruppe.marker?.nurDm ? ' 🔒' : ''}
                  </button>
                </li>
                <li className="km-ebene-gelaende">
                  <input
                    type="checkbox"
                    checked={daten.gelaendeSichtbar}
                    onChange={(e) => setDaten((d) => ({ ...d, gelaendeSichtbar: e.target.checked }))}
                    title="Sichtbar"
                  />
                  <span className="km-ebenen-name">Gelände</span>
                </li>
              </ul>
              <button onClick={ebeneNeu}>+ Ebene</button>
              <label className="mini-check">
                <input type="checkbox" checked={rasterLinien} onChange={(e) => setRasterLinien(e.target.checked)} /> Zellraster zeigen
              </label>
              <label className="mini-check" title="Wo Wege Flüsse oder Wasser kreuzen; über 3 km Wasser als Fähre">
                <input
                  type="checkbox"
                  checked={!daten.brueckenAus}
                  onChange={(e) => (merken(), setDaten((d) => ({ ...d, brueckenAus: e.target.checked ? undefined : true })))}
                />{' '}
                Brücken &amp; Fähren zeigen
              </label>
              <label className="mini-check" title="Pergamentkörnung und vergilbte Ränder; aus = schlichtes Papier">
                <input
                  type="checkbox"
                  checked={!daten.pergamentAus}
                  onChange={(e) => (merken(), setDaten((d) => ({ ...d, pergamentAus: e.target.checked ? undefined : true })))}
                />{' '}
                Pergamentgrund
              </label>
              <label className="mini-check" title="Beim Herauszoomen steht statt vieler naher Orte eine Zahl; ein Klick darauf zoomt hinein">
                <input
                  type="checkbox"
                  checked={!daten.buendelnAus}
                  onChange={(e) => (merken(), setDaten((d) => ({ ...d, buendelnAus: e.target.checked ? undefined : true })))}
                />{' '}
                Nahe Orte bündeln
              </label>
              <GrafikWahl />
              <p className="leise km-hinweis">
                {aktiveEbene ? 'Neue Einträge landen in der markierten Ebene (nochmal klicken: automatisch).' : 'Flüsse und Wege, Regionen sowie Orte landen automatisch in ihrer Ebene – Klick auf eine Ebene legt sie fest.'} Mit ↖ Auswählen lassen sich Einträge verschieben und bearbeiten.
              </p>
            </>
          )}
        </aside>
        )}
        </>
        )}

        {reise.panel}

        {/* Maßstab und Zoom */}
        <div className="km-masstab" onPointerDown={(e) => e.stopPropagation()}>
          {daten.massstabFehlt ? (
            <span>Kein Maßstab festgelegt</span>
          ) : (
            <>
              <div className="km-masstab-balken" style={{ width: masstabKm * pxProKm }} />
              <span>
                {masstabKm.toLocaleString('de-DE')} km · Karte {kmGanz(B * daten.kmProZelle)} × {kmGanz(H * daten.kmProZelle)} km
              </span>
            </>
          )}
        </div>
        <div className="km-zoom" onPointerDown={(e) => e.stopPropagation()}>
          {p.nurLesen && (
            <button className={werkzeug === 'reise' ? 'aktiv' : ''} aria-pressed={werkzeug === 'reise'} onClick={() => setWerkzeug((w) => (w === 'reise' ? 'hand' : 'reise'))} title="Reisezeit zwischen Orten berechnen">
              🧭
            </button>
          )}
          <button onClick={() => (setAuswahl(null), setEntwurf(null), setWerkzeug((w) => (w !== 'reise' ? w : p.nurLesen ? 'hand' : 'auswahl')), setDreiD(true))} title="3D-Ansicht: Gelände schräg von oben">
            3D
          </button>
          <button onClick={() => zoom(1 / 1.25)} title="Verkleinern">
            −
          </button>
          <span>{Math.round(sicht.k * 100)}%</span>
          <button onClick={() => zoom(1.25)} title="Vergrößern">
            +
          </button>
          <button onClick={einpassen} title="Ganze Karte zeigen">
            ⤢
          </button>
          {gruppe.marker && !gruppe.marker.aus && (
            <button onClick={zurGruppe} title="Zur Gruppe springen" aria-label="Zur Gruppe springen">
              👥
            </button>
          )}
        </div>
        {!dreiD && <svg className="zg-svg">{zg.ebene}</svg>}
        {werkzeug === 'region' && (
          <div className="km-tipp">
            {entwurf ? 'Weitere Punkte setzen · Doppelklick, Enter oder Klick auf den Startpunkt schließt · Esc bricht ab' : 'Eckpunkte der Region nacheinander anklicken'}
          </div>
        )}
        {dreiD && (
          <Suspense fallback={<div className="km-tipp">3D-Ansicht wird geladen …</div>}>
            <Kartenmaler3D daten={zeig} gruppe={gruppe.marker && !gruppe.marker.aus ? gruppe.marker : undefined} gruppeNamen={gruppe.namen} kannOeffnen={(pi) => !!oeffenbar(pi)} onOeffnen={objektOeffnen} onZweiD={() => setDreiD(false)} />
          </Suspense>
        )}
      </div>

      {einstellungen && (
        <EinstellungenDialog
          daten={daten}
          onSchliessen={() => setEinstellungen(false)}
          onUebernehmen={(b, h, km, vorgabe) => {
            merken();
            const { raster: neu, ox, oy } = rasterAnpassen(raster.current, B, H, b, h);
            const sch = <T extends Objekt>(o: T) => verschoben(o, ox, oy);
            setDaten(({ massstabFehlt: _f, ...d }) => ({
              ...d,
              breite: b,
              hoehe: h,
              kmProZelle: km,
              vorgabe,
              gelaende: kodieren(neu),
              linien: d.linien.map(sch),
              pins: d.pins.map(sch),
              regionen: d.regionen.map(sch),
              beschriftungen: d.beschriftungen.map(sch),
            }));
            setEinstellungen(false);
          }}
          onLandmasse={() => {
            if (!confirm('Das ganze Gelände durch eine zufällige Landmasse ersetzen? (Rückgängig mit Strg+Z)')) return;
            merken();
            setDaten((d) => ({ ...d, gelaende: kodieren(zufallsLand(B, H)) }));
            setEinstellungen(false);
          }}
          onLeeren={() => {
            if (!confirm('Das ganze Gelände auf Meer zurücksetzen? (Rückgängig mit Strg+Z)')) return;
            merken();
            setDaten((d) => ({ ...d, gelaende: kodieren(new Uint8Array(B * H)) }));
            setEinstellungen(false);
          }}
        />
      )}
    </div>
  );
}

// ---------- Eigenschaften des gewählten Objekts ----------

function ObjektPanel(p: {
  art: ObjArt;
  o: Objekt;
  ebenen: Ebene[];
  kartenTitel: string[];
  resolve: Resolve;
  onAendern: (a: Partial<Objekt>) => void;
  onMerken: () => void;
  onKarteOeffnen: (name: string) => void;
  ziele: Dokument[];
  onZielOeffnen: (id: string) => void;
  onEntfernen: () => void;
  onSchliessen: () => void;
}) {
  const { art, o } = p;
  const aendern = (a: Record<string, unknown>) => p.onAendern(a as Partial<Objekt>);
  const titel = { linie: (o as Linie).art === 'weg' ? 'Weg' : 'Fluss', pin: 'Pin', region: 'Region', text: 'Beschriftung' }[art];
  const karte = 'karte' in o ? (o as Pin | Region).karte : undefined;
  return (
    <>
      <div className="km-panel-kopf">
        <h3>{titel}</h3>
        <button onClick={p.onSchliessen} title="Auswahl aufheben (Esc)">
          ✕
        </button>
      </div>
      {art === 'text' ? (
        <label>
          Text
          <input value={(o as Beschriftung).text} onFocus={p.onMerken} onChange={(e) => aendern({ text: e.target.value })} autoFocus />
        </label>
      ) : (
        <label>
          Name
          <input
            value={(o as Pin).name ?? ''}
            onFocus={p.onMerken}
            onChange={(e) => aendern({ name: e.target.value })}
            placeholder={art === 'linie' ? 'ohne Beschriftung' : ''}
            autoFocus={art !== 'linie'}
          />
        </label>
      )}
      {art === 'linie' && (
        <>
          <label>
            Art
            <select value={(o as Linie).art} onChange={(e) => (p.onMerken(), aendern({ art: e.target.value }))}>
              <option value="fluss">Fluss</option>
              <option value="weg">Weg</option>
            </select>
          </label>
          <label>
            Breite
            <input
              type="range"
              min={0.5}
              max={4}
              step={0.25}
              value={(o as Linie).breite}
              onPointerDown={p.onMerken}
              onChange={(e) => aendern({ breite: Number(e.target.value) })}
            />
          </label>
        </>
      )}
      {art === 'text' && (
        <label>
          Schriftgröße
          <input
            type="range"
            min={0.8}
            max={8}
            step={0.2}
            value={(o as Beschriftung).groesse}
            onPointerDown={p.onMerken}
            onChange={(e) => aendern({ groesse: Number(e.target.value) })}
          />
        </label>
      )}
      {art === 'pin' && <PinArtWahl pin={o as Pin} onWahl={(a) => (p.onMerken(), aendern(a))} />}
      {(art === 'pin' || art === 'region') && (
        <>
          <div className="km-farben">
            {FARBEN.map((f) => (
              <button
                key={f}
                className={(o as Pin).farbe === f ? 'aktiv' : ''}
                style={{ background: f }}
                onClick={() => (p.onMerken(), aendern({ farbe: f }))}
                title={f}
              />
            ))}
          </div>
          <label>
            Verknüpfte Karte
            <input
              list="km-karten"
              value={karte ?? ''}
              onFocus={p.onMerken}
              onChange={(e) => aendern({ karte: e.target.value || undefined })}
              placeholder="Kartenname …"
            />
            <datalist id="km-karten">
              {p.kartenTitel.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </label>
          {karte && (
            <button onClick={() => p.onKarteOeffnen(karte)} disabled={!p.resolve(karte)}>
              {p.resolve(karte) ? `Karte „${karte}“ öffnen` : 'Karte nicht gefunden'}
            </button>
          )}
          <ZielWahl
            ziel={(o as Pin | Region).ziel}
            ziele={p.ziele}
            onAendern={(ziel) => (p.onMerken(), aendern({ ziel }))}
            onOeffnen={() => p.onZielOeffnen((o as Pin | Region).ziel!)}
          />
        </>
      )}
      <label>
        Ebene
        <select value={o.ebene} onChange={(e) => (p.onMerken(), aendern({ ebene: e.target.value }))}>
          {p.ebenen.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
              {e.nurDm ? ' 🔒' : ''}
            </option>
          ))}
        </select>
      </label>
      <label className="mini-check" title="Spieler, Wiki und Export sehen diesen Eintrag nicht">
        <input type="checkbox" checked={!!o.nurDm} onChange={(e) => (p.onMerken(), aendern({ nurDm: e.target.checked || undefined }))} /> 🔒 Nur für die Spielleitung
        {!o.nurDm && p.ebenen.find((e) => e.id === o.ebene)?.nurDm && <span className="leise"> (die Ebene ist es schon)</span>}
      </label>
      <button className="gefahr" onClick={p.onEntfernen}>
        Entfernen
      </button>
    </>
  );
}

/** Ortsart als Bildchen-Auswahl; „Zeichen“ = Kreis mit Emoji wie früher */
function PinArtWahl({ pin, onWahl }: { pin: Pin; onWahl: (a: Partial<Pin>) => void }) {
  const jetzt: PinArt = pinArt(pin) ?? 'zeichen';
  return (
    <div className="km-ortarten-feld">
      <span className="km-feld-titel">Art</span>
      <div className="km-ortarten">
        {ORT_ARTEN.map((a) => (
          <button key={a} className={jetzt === a ? 'aktiv' : ''} onClick={() => onWahl({ art: a })} title={ORT_NAMEN[a]}>
            <svg viewBox="-17 -21 34 36" width={34} height={34} aria-hidden>
              <PinGrafik pin={{ ...pin, art: a, name: '' }} />
            </svg>
            <small>{ORT_NAMEN[a]}</small>
          </button>
        ))}
        <button className={jetzt === 'zeichen' ? 'aktiv' : ''} onClick={() => onWahl({ art: 'zeichen' })} title="Kreis mit Zeichen (Emoji)">
          <svg viewBox="-17 -21 34 36" width={34} height={34} aria-hidden>
            <PinGrafik pin={{ ...pin, art: 'zeichen', name: '' }} />
          </svg>
          <small>Zeichen</small>
        </button>
      </div>
      {jetzt === 'zeichen' && (
        <div className="km-symbole">
          {PIN_SYMBOLE.map((s) => (
            <button key={s} className={pin.symbol === s ? 'aktiv' : ''} onClick={() => onWahl({ symbol: s })}>
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- Größe und Maßstab ----------

function EinstellungenDialog(p: {
  daten: KarteDaten;
  onSchliessen: () => void;
  onUebernehmen: (b: number, h: number, km: number, vorgabe: Vorgabe) => void;
  onLandmasse: () => void;
  onLeeren: () => void;
}) {
  const dialogRef = useDialog(p.onSchliessen);
  const [vorgabe, setVorgabe] = useState<Vorgabe>(p.daten.vorgabe);
  const [b, setB] = useState(p.daten.breite);
  const [h, setH] = useState(p.daten.hoehe);
  const [km, setKm] = useState(p.daten.massstabFehlt ? 0 : p.daten.kmProZelle);
  const waehle = (v: Vorgabe) => {
    setVorgabe(v);
    if (v !== 'eigene') {
      setB(VORGABEN[v].breite);
      setH(VORGABEN[v].hoehe);
      setKm(VORGABEN[v].kmProZelle);
    }
  };
  const gueltig = b >= 8 && h >= 8 && b <= MAX_SEITE && h <= MAX_SEITE && km > 0;
  const kleiner = b < p.daten.breite || h < p.daten.hoehe;
  return (
    <div className="dialog-hintergrund" onClick={p.onSchliessen}>
      <div ref={dialogRef} className="dialog km-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-kopf">
          <h2>Größe &amp; Maßstab</h2>
          <button onClick={p.onSchliessen} title="Schließen (Esc)" aria-label="Schließen">✕</button>
        </div>
        <div className="km-vorgaben">
          {(Object.keys(VORGABEN) as Vorgabe[]).map((v) => (
            <button key={v} className={vorgabe === v ? 'aktiv' : ''} onClick={() => waehle(v)}>
              <b>{VORGABEN[v].label}</b>
              {v !== 'eigene' && (
                <small>
                  {(VORGABEN[v].breite * VORGABEN[v].kmProZelle).toLocaleString('de-DE')} × {(VORGABEN[v].hoehe * VORGABEN[v].kmProZelle).toLocaleString('de-DE')} km
                </small>
              )}
            </button>
          ))}
        </div>
        <div className="km-felder">
          <label>
            Breite (Zellen)
            <input type="number" min={8} max={MAX_SEITE} value={b} onChange={(e) => (setVorgabe('eigene'), setB(Math.round(Number(e.target.value))))} />
          </label>
          <label>
            Höhe (Zellen)
            <input type="number" min={8} max={MAX_SEITE} value={h} onChange={(e) => (setVorgabe('eigene'), setH(Math.round(Number(e.target.value))))} />
          </label>
          <label>
            km pro Zelle
            <input type="number" min={0.01} step="any" value={km || ''} placeholder="fehlt noch" onChange={(e) => (setVorgabe('eigene'), setKm(Number(e.target.value)))} />
          </label>
        </div>
        <p className="leise">
          Gesamtfläche: {(b * km).toLocaleString('de-DE')} × {(h * km).toLocaleString('de-DE')} km. Höchstens {MAX_SEITE} Zellen je Seite.
          {kleiner && ' Beim Verkleinern wird der Rand abgeschnitten (der Inhalt bleibt mittig).'}
        </p>
        <div className="reihe">
          <button className="primaer" disabled={!gueltig} onClick={() => p.onUebernehmen(b, h, km, vorgabe)}>
            Übernehmen
          </button>
          <span className="km-abstand" />
          <button onClick={p.onLandmasse}>🎲 Zufällige Landmasse</button>
          <button onClick={p.onLeeren}>🌊 Alles Meer</button>
        </div>
      </div>
    </div>
  );
}
