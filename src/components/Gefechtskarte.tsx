// Gefechtskarte (N7): Hexfeld-Raster (ein Feld = 5 ft) mit handgezeichneten Stempeln.
// Palette → Setzen (rastet auf Feldmitte bzw. Wände/Türen auf Feldkanten ein), Drehen in 60°-Schritten, Skalieren,
// Messen in ft, eigene Stempel hochladen, PNG-Export und „Den Spielern zeigen“; am Spieltisch mit `nurLesen`.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, PointerEvent as RPointerEvent } from 'react';
import { flushSync } from 'react-dom';
import type { Card, Dokument } from '../types';
import type { Resolve } from '../links';
import { alsDataUrl, api } from '../api';
import { geheimPruefer, ohneNurDm, schwaerzen } from '../sichtbarkeit.mjs';
import { abstand, FT_PRO_FELD, hexPfad, hexZuPixel, hexZuVersatz, imRaster, linie, naechsteKante, pixelZuHex } from '../hex';
import type { Hex, Punkt } from '../hex';
import {
  BOEDEN,
  EIGEN,
  FELD_PX,
  LAYOUT,
  gefechtsDaten,
  grundGroesse,
  kartenPixel,
  neueId,
  stempelName,
  zeichenFolge,
} from '../gefechtskarte';
import type { GefechtsDaten, GkStempel } from '../gefechtskarte';
import { GEGNER_FARBEN, GRUPPEN, STEMPEL, stempelArt, stempelBildUrl } from '../stempel';
import { GefechtsSvgInhalt, RasterSvg, StempelSvg, rasterPfad } from './GefechtsSvg';
import { statusText, useAutoSpeichern } from './useAutoSpeichern';
import ZeigenKnopf from './ZeigenKnopf';
import { masseOhneUebergang } from '../verschachtelt';
import '../styles/gefechtskarte.css';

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
}

type Werkzeug = 'auswahl' | 'hand' | 'messen' | 'setzen';
type Sicht = { x: number; y: number; k: number };
type Zug =
  | { art: 'pan'; sx: number; sy: number; x0: number; y0: number }
  | { art: 'schieben'; id: string; dx: number; dy: number; bewegt: boolean }
  | { art: 'messen' };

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

async function alsDataUrlVon(url: string): Promise<string> {
  const blob = await (await fetch(url)).blob();
  return new Promise((ok, fehler) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => fehler(r.error);
    r.readAsDataURL(blob);
  });
}

const ftText = (felder: number) => `${(felder * FT_PRO_FELD).toLocaleString('de-DE')} ft`;

export default function Gefechtskarte(p: Props) {
  const [daten, setDaten] = useState<GefechtsDaten>(() => gefechtsDaten(p.dokument.daten));
  const [titel, setTitel] = useState(p.dokument.titel);
  const [sicht, setSicht] = useState<Sicht>({ x: 0, y: 0, k: 1 });
  const [werkzeug, setWerkzeug] = useState<Werkzeug>(p.nurLesen ? 'hand' : 'auswahl');
  const [setzArt, setSetzArt] = useState<string | null>(null);
  const [vorgabe, setVorgabe] = useState({ drehung: 0, skala: 1, farbe: GEGNER_FARBEN[0] });
  const [auswahl, setAuswahl] = useState<string | null>(null);
  const [einrasten, setEinrasten] = useState(true);
  const [maus, setMaus] = useState<Punkt | null>(null);
  const [alt, setAlt] = useState(false);
  const [messung, setMessung] = useState<{ a: Hex; b: Hex } | null>(null);
  const [einstellungen, setEinstellungen] = useState(false);
  const [laedt, setLaedt] = useState(false);
  const [exportDaten, setExportDaten] = useState<GefechtsDaten | null>(null);
  const flaeche = useRef<SVGSVGElement>(null);
  const exportSvg = useRef<SVGSVGElement>(null);
  const dateiWahl = useRef<HTMLInputElement>(null);
  const zug = useRef<Zug | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);

  // ---------- Speichern, Lesemodus ----------
  const status = useAutoSpeichern(p.dokument, titel, daten, p.onSpeichern, p.nurLesen);
  useEffect(() => {
    if (p.nurLesen) setDaten(gefechtsDaten(p.dokument.daten));
  }, [p.nurLesen, p.dokument.daten]);

  // ---------- Rückgängig ----------
  const datenRef = useRef(daten);
  datenRef.current = daten;
  const zurueck = useRef<GefechtsDaten[]>([]);
  const vor = useRef<GefechtsDaten[]>([]);
  const merken = useCallback(() => {
    zurueck.current.push(datenRef.current);
    if (zurueck.current.length > 60) zurueck.current.shift();
    vor.current = [];
  }, []);
  /** Änderung mit Rückgängig-Schritt */
  const aendern = useCallback(
    (f: (d: GefechtsDaten) => GefechtsDaten) => {
      merken();
      setDaten(f(datenRef.current));
    },
    [merken],
  );
  const rueckgaengig = useCallback(() => {
    const d = zurueck.current.pop();
    if (!d) return;
    vor.current.push(datenRef.current);
    setDaten(d);
  }, []);
  const wiederholen = useCallback(() => {
    const d = vor.current.pop();
    if (!d) return;
    zurueck.current.push(datenRef.current);
    setDaten(d);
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

  // ---------- Bearbeiten ----------
  const gewaehlt = daten.stempel.find((s) => s.id === auswahl) ?? null;
  const stempelAendern = (id: string, a: Partial<GkStempel>) =>
    aendern((d) => ({ ...d, stempel: d.stempel.map((s) => (s.id === id ? { ...s, ...a } : s)) }));
  const ebeneSichtbar = (id: string) => daten.ebenen.find((e) => e.id === id)?.sichtbar !== false;

  const setzen = (pt: Punkt) => {
    if (!setzArt) return;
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

  const entfernen = useCallback(() => {
    if (!auswahl) return;
    aendern((d) => ({ ...d, stempel: d.stempel.filter((s) => s.id !== auswahl) }));
    setAuswahl(null);
  }, [auswahl, aendern]);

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
    if (w !== 'messen') setMessung(null);
  };
  const artWaehlen = (art: string) => {
    if (setzArt === art) return werkzeugWaehlen('auswahl');
    setSetzArt(art);
    setWerkzeug('setzen');
    setAuswahl(null);
    setMessung(null);
    setVorgabe((v) => ({ ...v, drehung: 0 }));
  };

  // Tastatur
  useEffect(() => {
    const hoch = (e: KeyboardEvent) => e.key === 'Alt' && setAlt(false);
    const taste = (e: KeyboardEvent) => {
      if (p.nurLesen) {
        if (e.key === 'Escape') setMessung(null);
        return;
      }
      const ziel = e.target as HTMLElement;
      if (ziel.closest('input, textarea, select, [contenteditable]')) {
        if (e.key === 'Escape') ziel.blur();
        return;
      }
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
        entfernen();
      } else if (e.key === 'r' || e.key === 'R') {
        drehen(e.shiftKey ? -60 : 60);
      } else if (e.key === '+' || e.key === '=') {
        skalieren(1);
      } else if (e.key === '-') {
        skalieren(-1);
      } else if (e.key === 'Escape') {
        if (werkzeug === 'setzen' || werkzeug === 'messen') werkzeugWaehlen('auswahl');
        else setAuswahl(null);
      } else if (e.key === 'm' || e.key === 'M') {
        werkzeugWaehlen('messen');
      } else if (e.key === 'h' || e.key === 'H') {
        werkzeugWaehlen('hand');
      } else if (e.key === 'v' || e.key === 'V') {
        werkzeugWaehlen('auswahl');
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
    if (e.button === 1 || werkzeug === 'hand') return pan();
    if (werkzeug === 'setzen') {
      setzen(pt);
      return;
    }
    if (werkzeug === 'messen') {
      const h = pixelZuHex(pt, LAYOUT);
      setMessung({ a: h, b: h });
      zug.current = { art: 'messen' };
      return;
    }
    // Auswahl: Stempel getroffen?
    const id = (e.target as Element).closest('[data-stempel]')?.getAttribute('data-stempel');
    const s = id ? daten.stempel.find((x) => x.id === id) : undefined;
    if (s) {
      setAuswahl(s.id);
      zug.current = { art: 'schieben', id: s.id, dx: pt.x - s.x, dy: pt.y - s.y, bewegt: false };
      return;
    }
    setAuswahl(null);
    pan();
  };

  const bewegen = (e: RPointerEvent<SVGSVGElement>) => {
    const pt = weltPunkt(e.clientX, e.clientY);
    setMaus(pt);
    const z = zug.current;
    if (!z) return;
    if (z.art === 'pan') {
      setSicht((s) => ({ ...s, x: z.x0 + e.clientX - z.sx, y: z.y0 + e.clientY - z.sy }));
    } else if (z.art === 'messen') {
      const h = pixelZuHex(pt, LAYOUT);
      setMessung((m) => (m && (m.b.q !== h.q || m.b.r !== h.r) ? { ...m, b: h } : m));
    } else if (z.art === 'schieben') {
      const s0 = start.current;
      if (!z.bewegt) {
        if (s0 && Math.hypot(e.clientX - s0.x, e.clientY - s0.y) < KLICK_TOLERANZ) return;
        z.bewegt = true;
        merken();
      }
      setDaten((d) => ({
        ...d,
        stempel: d.stempel.map((s) => (s.id === z.id ? { ...s, ...einrastLage(s.art, { x: pt.x - z.dx, y: pt.y - z.dy }, s.drehung) } : s)),
      }));
    }
  };
  const loslassen = () => {
    zug.current = null;
    start.current = null;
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
    const benutzt = daten.stempel.filter((s) => s.art === EIGEN + id).length;
    if (benutzt && !confirm(`Dieser Stempel liegt ${benutzt}× auf der Karte. Vorlage und alle gesetzten Stempel entfernen?`)) return;
    aendern((d) => ({ ...d, eigene: d.eigene.filter((x) => x.id !== id), stempel: d.stempel.filter((s) => s.art !== EIGEN + id) }));
    if (setzArt === EIGEN + id) werkzeugWaehlen('auswahl');
  };

  // ---------- Export ----------
  const geheim = useMemo(() => geheimPruefer(p.cards), [p.cards]);
  const fuerSpieler = (d: GefechtsDaten) => gefechtsDaten(schwaerzen(ohneNurDm(d), geheim));
  const mitDm = useMemo(() => !p.nurLesen && JSON.stringify(fuerSpieler(daten)) !== JSON.stringify(gefechtsDaten(daten)), [p.nurLesen, daten, geheim]); // eslint-disable-line react-hooks/exhaustive-deps

  const pngExport = async (spieler = false) => {
    const d = spieler ? fuerSpieler(daten) : daten;
    // Hochgeladene Stempel als data:-URL, sonst fehlen sie im Bild
    const urls = new Map<string, string>();
    try {
      for (const e of d.eigene) urls.set(e.bild, await alsDataUrlVon(api.bildUrl(p.welt, e.bild)));
    } catch (err) {
      p.onFehler(err);
    }
    flushSync(() => setExportDaten(d));
    const kopie = exportSvg.current!.cloneNode(true) as SVGSVGElement;
    flushSync(() => setExportDaten(null));
    kopie.querySelectorAll('image').forEach((img) => {
      const datei = d.eigene.find((e) => img.getAttribute('href') === api.bildUrl(p.welt, e.bild))?.bild;
      if (datei && urls.has(datei)) img.setAttribute('href', urls.get(datei)!);
    });
    const faktor = 2;
    const { b, h } = kartenPixel(d);
    kopie.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    kopie.setAttribute('width', String(Math.round(b * faktor)));
    kopie.setAttribute('height', String(Math.round(h * faktor)));
    kopie.removeAttribute('class');
    kopie.removeAttribute('style');
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(kopie)], { type: 'image/svg+xml' }));
    const c = document.createElement('canvas');
    c.width = Math.round(b * faktor);
    c.height = Math.round(h * faktor);
    const ctx = c.getContext('2d')!;
    try {
      const bild = new Image();
      await new Promise((ok, fehler) => {
        bild.onload = ok;
        bild.onerror = fehler;
        bild.src = url;
      });
      ctx.drawImage(bild, 0, 0);
    } catch (err) {
      return p.onFehler(err);
    } finally {
      URL.revokeObjectURL(url);
    }
    // Maßstab unten links: 4 Felder = 20 ft
    const lang = 4 * FELD_PX * faktor;
    ctx.fillStyle = '#fffdf9dd';
    ctx.fillRect(12, c.height - 46, lang + 20, 36);
    ctx.fillStyle = '#2e261f';
    ctx.fillRect(22, c.height - 20, lang, 5);
    ctx.font = `${12 * faktor * 0.75}px Georgia, serif`;
    ctx.fillText(`${4 * FT_PRO_FELD} ft (1 Feld = ${FT_PRO_FELD} ft)`, 22, c.height - 26);
    const blob: Blob | null = await new Promise((ok) => c.toBlob(ok, 'image/png'));
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${titel.trim() || 'Gefechtskarte'}${spieler ? ' (Spieler)' : ''}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  // ---------- Darstellung ----------
  const bildUrl = useCallback((datei: string) => api.bildUrl(p.welt, datei), [p.welt]);
  const pfad = useMemo(() => rasterPfad(daten.breite, daten.hoehe), [daten.breite, daten.hoehe]);
  const folge = useMemo(() => zeichenFolge(daten), [daten]);
  const mausFeld = maus ? pixelZuHex(maus, LAYOUT) : null;
  const mausImRaster = mausFeld && imRaster(mausFeld, daten.breite, daten.hoehe);
  const inv = 1 / sicht.k;

  const geist = (() => {
    if (werkzeug !== 'setzen' || !setzArt || !maus) return null;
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

  const messFelder = messung ? linie(messung.a, messung.b) : [];
  const messAbstand = messung ? abstand(messung.a, messung.b) : 0;
  const messZiel = messung ? hexZuPixel(messung.b, LAYOUT) : null;
  const vonAuswahl = gewaehlt && mausFeld && werkzeug === 'auswahl' && !zug.current ? abstand(pixelZuHex(gewaehlt, LAYOUT), mausFeld) : null;

  const palettenArt = setzArt ? (stempelArt(setzArt) ?? null) : null;
  const istGegner = (art: string) => stempelArt(art)?.gruppe === 'gegner';
  const feldInfo = mausImRaster && mausFeld ? hexZuVersatz(mausFeld) : null;

  return (
    <div className={'werkzeug' + (p.nurLesen ? ' gk-lesen' : '')}>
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
          <button onClick={() => setEinstellungen((x) => !x)} className={einstellungen ? 'aktiv' : ''} title="Größe, Boden, Raster und Ebenen">
            ⚙️ Karte
          </button>
          <button onClick={() => void pngExport()} title="Als PNG-Bild speichern – mit allem, auch „nur DM“">
            🖼️ PNG
          </button>
          {mitDm && (
            <button onClick={() => void pngExport(true)} title="Als PNG-Bild speichern, wie Spieler die Karte sehen: ohne „nur DM“">
              🖼️ PNG für Spieler
            </button>
          )}
          <ZeigenKnopf welt={p.welt} dokument={p.dokument} onFehler={p.onFehler} />
          <button className="gefahr" onClick={p.onLoeschen} title="Gefechtskarte in den Papierkorb">
            🗑️
          </button>
          <input ref={dateiWahl} type="file" accept="image/png,image/webp,image/gif,image/jpeg" hidden onChange={eigenesHochladen} />
        </div>
      )}

      <div className="werkzeug-rumpf">
        <svg
          ref={flaeche}
          className={'gk-flaeche gk-w-' + werkzeug + (alt ? ' gk-frei' : '')}
          onPointerDown={runter}
          onPointerMove={bewegen}
          onPointerUp={loslassen}
          onPointerCancel={loslassen}
          onPointerLeave={() => setMaus(null)}
          onContextMenu={(e) => {
            if (werkzeug === 'setzen') {
              e.preventDefault();
              werkzeugWaehlen('auswahl');
            }
          }}
        >
          <g transform={`translate(${sicht.x},${sicht.y}) scale(${sicht.k})`}>
            <rect className="gk-papier" width={masse.b} height={masse.h} fill={daten.boden} />
            {daten.raster && <RasterSvg breite={daten.breite} hoehe={daten.hoehe} pfad={pfad} />}
            {mausFeld && mausImRaster && werkzeug !== 'hand' && !p.nurLesen && (
              <path className="gk-feld-hover" d={hexPfad(mausFeld, LAYOUT)} strokeWidth={2 * inv} pointerEvents="none" />
            )}
            {folge.map((s) => (
              <g key={s.id} data-stempel={s.id} className={'gk-stempel' + (s.nurDm ? ' gk-nurdm' : '')}>
                <StempelSvg s={s} eigene={daten.eigene} bildUrl={bildUrl} />
              </g>
            ))}
            {gewaehlt && ebeneSichtbar(gewaehlt.ebene) && !p.nurLesen && auswahlRahmen(gewaehlt)}
            {messFelder.length > 0 && (
              <g pointerEvents="none" className="gk-messung">
                {messFelder.map((h) => (
                  <path key={h.q + ',' + h.r} d={hexPfad(h, LAYOUT)} />
                ))}
                {messZiel && (
                  <text x={messZiel.x} y={messZiel.y - 18 * inv} fontSize={15 * inv} textAnchor="middle" strokeWidth={3 * inv}>
                    {ftText(messAbstand)}
                  </text>
                )}
              </g>
            )}
            {geist}
          </g>
        </svg>
        {/* Nur für den PNG-Export: sauber ohne Auswahl, Hover und Messung */}
        {exportDaten && (
          <svg ref={exportSvg} className="gk-export" viewBox={`0 0 ${kartenPixel(exportDaten).b} ${kartenPixel(exportDaten).h}`}>
            <GefechtsSvgInhalt d={exportDaten} bildUrl={bildUrl} />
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
              <button className={werkzeug === 'messen' ? 'aktiv' : ''} onClick={() => werkzeugWaehlen('messen')} title="Entfernung in ft messen (M)">
                📏
              </button>
              <label className="gk-einrasten" title="Stempel rasten auf Feldmitten bzw. Wände und Türen auf Feldkanten ein. Alt gedrückt halten = frei setzen.">
                <input type="checkbox" checked={einrasten} onChange={(e) => setEinrasten(e.target.checked)} /> Einrasten
              </label>
            </div>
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

        {werkzeug === 'setzen' && setzArt && !p.nurLesen && (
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
        {werkzeug === 'messen' && !messung && <div className="baum-hinweis gk-hinweis">Von einem Feld zum anderen ziehen, um die Entfernung zu messen.</div>}

        {p.nurLesen && (
          <div className="gk-lese-leiste">
            <button className={werkzeug === 'hand' ? 'aktiv' : ''} onClick={() => werkzeugWaehlen('hand')} title="Ansicht verschieben">
              ✋
            </button>
            <button className={werkzeug === 'messen' ? 'aktiv' : ''} onClick={() => werkzeugWaehlen('messen')} title="Entfernung in ft messen">
              📏
            </button>
          </div>
        )}

        <div className="gk-info">
          {feldInfo ? `Feld ${feldInfo.spalte + 1}/${feldInfo.zeile + 1}` : `${daten.breite} × ${daten.hoehe} Felder`}
          {' · 1 Feld = 5 ft'}
          {messung && ` · Messung: ${ftText(messAbstand)} (${messAbstand} ${messAbstand === 1 ? 'Feld' : 'Felder'})`}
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
              Boden
              <span className="gk-farben">
                {BOEDEN.map((b) => (
                  <button key={b.farbe} style={{ background: b.farbe }} className={daten.boden === b.farbe ? 'aktiv' : ''} onClick={() => aendern((d) => ({ ...d, boden: b.farbe }))} title={b.name} />
                ))}
              </span>
            </label>
            <label className="mini-check">
              <input type="checkbox" checked={daten.raster} onChange={(e) => aendern((d) => ({ ...d, raster: e.target.checked }))} /> Hexfeld-Raster zeigen
            </label>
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

        {!p.nurLesen && gewaehlt && !einstellungen && (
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
