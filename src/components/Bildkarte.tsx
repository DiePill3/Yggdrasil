import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, MouseEvent as RMouseEvent, PointerEvent as RPointerEvent } from 'react';
import type { Card, Dokument } from '../types';
import { typInfo } from '../types';
import type { Resolve } from '../links';
import { alsDataUrl, api } from '../api';
import type { BildkartenDaten, Ebene, Markierung, Pin, Zone } from '../bildkarte';
import {
  FARBEN,
  PIN_SYMBOLE,
  bildkartenDaten,
  bildkartenFokusHolen,
  markierungName,
  neueId,
  zonenMitte,
} from '../bildkarte';
import '../styles/bildkarte.css';
import { useAutoSpeichern } from './useAutoSpeichern';
import { useSchmal } from './useSchmal';
import ZeigenKnopf from './ZeigenKnopf';
import { useZeigen } from './Zeigen';
import { Brotkrumen, ZielWahl } from './Verschachtelt';
import { GruppeSvg, GruppenPanel, useGruppenmarker } from './Gruppenmarker';
import { elternKette, hineinzoomenSetzen, hineinzoomenStil, masseOhneUebergang, zielKarten } from '../verschachtelt';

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
  onFehler: (e: unknown) => void;
  /** Spieltisch (N11): nur ansehen – ohne Werkzeuge, Liste, Panel, Kopfzeile und Speichern; neue `dokument`-Stände werden übernommen */
  nurLesen?: boolean;
  /** Spieltisch (P35): Der Gruppenmarker lässt sich hier ziehen */
  gruppeZiehen?: boolean;
}

type Werkzeug = 'auswahl' | 'hand' | 'pin' | 'zone';
type Auswahl = { art: 'pin' | 'zone'; id: string } | null;
type Sicht = { x: number; y: number; k: number };
type Zug =
  | { art: 'pan'; sx: number; sy: number; x0: number; y0: number; bewegt: boolean; ziel?: Auswahl }
  | { art: 'pin'; id: string; dx: number; dy: number }
  | { art: 'zone'; id: string; sx: number; sy: number; punkte0: [number, number][] }
  | { art: 'punkt'; id: string; i: number };

const KLICK_TOLERANZ = 4;

/** Bildgröße einer data:-URL ermitteln */
function bildGroesse(url: string): Promise<{ b: number; h: number }> {
  return new Promise((ok, fehler) => {
    const img = new Image();
    img.onload = () => ok({ b: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => fehler(new Error('Bild konnte nicht gelesen werden'));
    img.src = url;
  });
}

export default function Bildkarte(p: Props) {
  const [daten, setDaten] = useState<BildkartenDaten>(() => bildkartenDaten(p.dokument.daten));
  const [titel, setTitel] = useState(p.dokument.titel);
  const [sicht, setSicht] = useState<Sicht>({ x: 0, y: 0, k: 1 });
  const [werkzeug, setWerkzeug] = useState<Werkzeug>(p.nurLesen ? 'hand' : 'auswahl');
  const [auswahl, setAuswahl] = useState<Auswahl>(null);
  const [aktEbene, setAktEbene] = useState(daten.ebenen[0].id);
  const [entwurf, setEntwurf] = useState<[number, number][]>([]);
  const [maus, setMaus] = useState<{ x: number; y: number } | null>(null);
  const [vorgabe, setVorgabe] = useState({ symbol: PIN_SYMBOLE[0], farbe: FARBEN[0] });
  const [listeOffen, setListeOffen] = useState(true);
  const [filter, setFilter] = useState('');
  const [laedt, setLaedt] = useState(false);
  /** Gerade angelegte Markierung – nur dann springt der Fokus ins Beschriftungsfeld */
  const [neuId, setNeuId] = useState<string | null>(null);
  const flaeche = useRef<SVGSVGElement>(null);
  // Schmale Fläche: Ebenen-Liste eingeklappt starten (bei Breitenwechsel neu gesetzt)
  const rumpf = useRef<HTMLDivElement>(null);
  const schmal = useSchmal(rumpf);
  useEffect(() => setListeOffen(!schmal), [schmal]);
  // Gruppenmarker (P35): eigener Zustand, nicht Teil von `daten`
  const gruppe = useGruppenmarker({
    welt: p.welt,
    dok: p.dokument.id,
    gruppe: (p.dokument.daten as Partial<BildkartenDaten> | null)?.gruppe,
    nurLesen: !!p.nurLesen,
    ziehbar: !p.nurLesen || !!p.gruppeZiehen,
    flaeche: daten.breite && daten.hoehe ? { b: daten.breite, h: daten.hoehe } : null,
  });
  const [gruppeOffen, setGruppeOffen] = useState(false);
  useEffect(() => {
    if (auswahl) setGruppeOffen(false);
  }, [auswahl]);
  const dateiWahl = useRef<HTMLInputElement>(null);
  const zug = useRef<Zug | null>(null);

  const sichtbar = useMemo(() => new Set(daten.ebenen.filter((e) => e.sichtbar).map((e) => e.id)), [daten.ebenen]);

  // ---------- Speichern (automatisch, kurz nach der letzten Änderung) ----------
  const status = useAutoSpeichern(p.dokument, titel, daten, p.onSpeichern, p.nurLesen);
  // Lesemodus: neuer Stand vom Server ersetzt die Daten, die Ansicht bleibt (eingepasst wird nur bei neuem Bild)
  useEffect(() => {
    if (p.nurLesen) setDaten(bildkartenDaten(p.dokument.daten));
  }, [p.nurLesen, p.dokument.daten]);
  /** Lesemodus: zuletzt angeklickte Markierung – der Doppelklick landet auf der eingefangenen Fläche */
  const geklickt = useRef<string | null>(null);

  // ---------- Ansicht ----------
  const einpassen = useCallback(() => {
    const el = flaeche.current;
    if (!el || !daten.breite || !daten.hoehe) return;
    const r = masseOhneUebergang(el);
    const k = Math.min(4, Math.max(0.05, Math.min((r.width - 40) / daten.breite, (r.height - 110) / daten.hoehe)));
    setSicht({ k, x: (r.width - daten.breite * k) / 2, y: (r.height - 60 - daten.hoehe * k) / 2 });
  }, [daten.breite, daten.hoehe]);

  const zentrieren = useCallback((x: number, y: number, kMin = 0) => {
    const el = flaeche.current;
    if (!el) return;
    const r = masseOhneUebergang(el);
    setSicht((s) => {
      const k = Math.max(s.k, kMin);
      return { k, x: r.width / 2 - x * k, y: (r.height - 60) / 2 - y * k };
    });
  }, []);

  const markierungZentrieren = useCallback(
    (a: NonNullable<Auswahl>, kMin = 0) => {
      if (a.art === 'pin') {
        const pin = daten.pins.find((x) => x.id === a.id);
        if (pin) zentrieren(pin.x, pin.y, kMin);
      } else {
        const z = daten.zonen.find((x) => x.id === a.id);
        if (z) {
          const m = zonenMitte(z);
          zentrieren(m.x, m.y, kMin);
        }
      }
    },
    [daten.pins, daten.zonen, zentrieren],
  );

  // Beim Öffnen und nach neuem Bild einpassen; ggf. auf eine Markierung springen
  useLayoutEffect(() => {
    einpassen();
    if (p.nurLesen) return;
    const fokusId = bildkartenFokusHolen(p.dokument.id);
    if (!fokusId) return;
    const art = daten.pins.some((x) => x.id === fokusId) ? 'pin' : daten.zonen.some((x) => x.id === fokusId) ? 'zone' : null;
    if (!art) return;
    const ziel = { art, id: fokusId } as const;
    setAuswahl(ziel);
    const m = art === 'pin' ? daten.pins.find((x) => x.id === fokusId)! : zonenMitte(daten.zonen.find((x) => x.id === fokusId)!);
    const el = flaeche.current;
    if (el && daten.breite && daten.hoehe) {
      const r = masseOhneUebergang(el);
      const kFit = Math.min((r.width - 40) / daten.breite, (r.height - 110) / daten.hoehe);
      const k = Math.min(4, Math.max(kFit * 2, 0.5));
      setSicht({ k, x: r.width / 2 - m.x * k, y: (r.height - 60) / 2 - m.y * k });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [daten.bild]);

  const weltPunkt = (cx: number, cy: number) => {
    const r = flaeche.current!.getBoundingClientRect();
    return { x: (cx - r.left - sicht.x) / sicht.k, y: (cy - r.top - sicht.y) / sicht.k };
  };

  const zoom = (faktor: number, cx?: number, cy?: number) => {
    const r = flaeche.current!.getBoundingClientRect();
    const mx = (cx ?? r.left + r.width / 2) - r.left;
    const my = (cy ?? r.top + r.height / 2) - r.top;
    setSicht((s) => {
      const k = Math.min(8, Math.max(0.03, s.k * faktor));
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

  // ---------- Bild ----------
  const bildGewaehlt = async (e: ChangeEvent<HTMLInputElement>) => {
    const datei = e.target.files?.[0];
    e.target.value = '';
    if (!datei) return;
    setLaedt(true);
    try {
      const url = await alsDataUrl(datei);
      const { b, h } = await bildGroesse(url);
      const { datei: name } = await api.bildHochladen(p.welt, datei.name, url);
      setDaten((d) => {
        // Beim Ersetzen Markierungen auf die neue Bildgröße umrechnen
        const fx = d.breite ? b / d.breite : 1;
        const fy = d.hoehe ? h / d.hoehe : 1;
        return {
          ...d,
          bild: name,
          breite: b,
          hoehe: h,
          pins: d.pins.map((x) => ({ ...x, x: Math.round(x.x * fx), y: Math.round(x.y * fy) })),
          zonen: d.zonen.map((z) => ({ ...z, punkte: z.punkte.map(([x, y]) => [Math.round(x * fx), Math.round(y * fy)]) })),
        };
      });
    } catch (err) {
      p.onFehler(err);
    } finally {
      setLaedt(false);
    }
  };

  // ---------- Bearbeiten ----------
  const pinAendern = (id: string, a: Partial<Pin>) => setDaten((d) => ({ ...d, pins: d.pins.map((x) => (x.id === id ? { ...x, ...a } : x)) }));
  const zoneAendern = (id: string, a: Partial<Zone>) =>
    setDaten((d) => ({ ...d, zonen: d.zonen.map((x) => (x.id === id ? { ...x, ...a } : x)) }));

  /** Neue Markierungen landen auf der aktiven Ebene – ist sie verborgen, wird sie eingeblendet. */
  const ebeneZeigen = (id: string) =>
    setDaten((d) => ({ ...d, ebenen: d.ebenen.map((e) => (e.id === id ? { ...e, sichtbar: true } : e)) }));

  const pinSetzen = (x: number, y: number) => {
    const pin: Pin = { id: neueId(), x: Math.round(x), y: Math.round(y), ebene: aktEbene, ...vorgabe };
    setDaten((d) => ({ ...d, pins: [...d.pins, pin] }));
    ebeneZeigen(aktEbene);
    setAuswahl({ art: 'pin', id: pin.id });
    setNeuId(pin.id);
    setWerkzeug('auswahl');
  };

  const zoneAbschliessen = useCallback(() => {
    if (entwurf.length < 3) return;
    const z: Zone = { id: neueId(), punkte: entwurf, ebene: aktEbene, farbe: vorgabe.farbe };
    setDaten((d) => ({ ...d, zonen: [...d.zonen, z] }));
    ebeneZeigen(aktEbene);
    setEntwurf([]);
    setAuswahl({ art: 'zone', id: z.id });
    setNeuId(z.id);
    setWerkzeug('auswahl');
  }, [entwurf, aktEbene, vorgabe.farbe]);

  const entfernen = useCallback(() => {
    if (!auswahl) return;
    if (auswahl.art === 'pin') setDaten((d) => ({ ...d, pins: d.pins.filter((x) => x.id !== auswahl.id) }));
    else setDaten((d) => ({ ...d, zonen: d.zonen.filter((x) => x.id !== auswahl.id) }));
    setAuswahl(null);
  }, [auswahl]);

  const werkzeugWaehlen = (w: Werkzeug) => {
    setWerkzeug(w);
    setEntwurf([]);
    if (w === 'pin' || w === 'zone') setAuswahl(null);
  };

  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if (p.nurLesen) return;
      const ziel = e.target as HTMLElement;
      if (ziel.closest('input, textarea, select')) {
        if (e.key === 'Escape') ziel.blur();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (werkzeug === 'zone' && entwurf.length) setEntwurf((x) => x.slice(0, -1));
        else entfernen();
      } else if (e.key === 'Escape') {
        setEntwurf([]);
        setAuswahl(null);
        setWerkzeug('auswahl');
      } else if (e.key === 'Enter' && werkzeug === 'zone') {
        e.preventDefault();
        zoneAbschliessen();
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const w = ({ v: 'auswahl', h: 'hand', p: 'pin', z: 'zone' } as const)[e.key];
        if (w && daten.bild) {
          e.preventDefault();
          werkzeugWaehlen(w);
        }
      }
    };
    window.addEventListener('keydown', taste);
    return () => window.removeEventListener('keydown', taste);
  }, [entfernen, zoneAbschliessen, werkzeug, entwurf.length, daten.bild]);

  // ---------- Zeiger ----------
  const panStarten = (e: RPointerEvent, ziel?: Auswahl) => {
    flaeche.current!.setPointerCapture(e.pointerId);
    zug.current = { art: 'pan', sx: e.clientX, sy: e.clientY, x0: sicht.x, y0: sicht.y, bewegt: false, ziel };
  };

  const flaecheDown = (e: RPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 && e.button !== 1) return;
    panStarten(e);
  };

  /** Klick (ohne Ziehen) auf die freie Fläche */
  const flaecheKlick = (cx: number, cy: number) => {
    const w = weltPunkt(cx, cy);
    const imBild = daten.breite && daten.hoehe && w.x >= 0 && w.y >= 0 && w.x <= daten.breite && w.y <= daten.hoehe;
    if (werkzeug === 'pin') {
      if (imBild) pinSetzen(w.x, w.y);
    } else if (werkzeug === 'zone') {
      if (!imBild) return;
      // Klick nahe am ersten Punkt schließt die Zone
      if (entwurf.length >= 3) {
        const [x0, y0] = entwurf[0];
        if (Math.hypot((x0 - w.x) * sicht.k, (y0 - w.y) * sicht.k) < 10) return zoneAbschliessen();
      }
      // Zweiter Klick eines Doppelklicks setzt keinen doppelten Punkt
      const letzter = entwurf[entwurf.length - 1];
      if (letzter && Math.hypot((letzter[0] - w.x) * sicht.k, (letzter[1] - w.y) * sicht.k) < 4) return;
      setEntwurf((x) => [...x, [Math.round(w.x), Math.round(w.y)]]);
    } else {
      setAuswahl(null);
      setGruppeOffen(false);
    }
  };

  const markierungDown = (e: RPointerEvent, m: Markierung) => {
    if (e.button !== 0) return;
    // Beim Zeichnen gehen Klicks auf Markierungen an die Fläche
    if (werkzeug === 'pin' || werkzeug === 'zone') return;
    e.stopPropagation();
    const ziel = { art: m.art, id: m.id } as const;
    if (werkzeug === 'hand') return panStarten(e, ziel);
    setAuswahl(ziel);
    flaeche.current!.setPointerCapture(e.pointerId);
    const w = weltPunkt(e.clientX, e.clientY);
    if (m.art === 'pin') zug.current = { art: 'pin', id: m.id, dx: w.x - m.x, dy: w.y - m.y };
    else zug.current = { art: 'zone', id: m.id, sx: w.x, sy: w.y, punkte0: m.punkte };
  };

  const punktDown = (e: RPointerEvent, z: Zone, i: number) => {
    e.stopPropagation();
    if (e.altKey && z.punkte.length > 3) {
      // Alt-Klick entfernt einen Eckpunkt
      return zoneAendern(z.id, { punkte: z.punkte.filter((_, j) => j !== i) });
    }
    flaeche.current!.setPointerCapture(e.pointerId);
    zug.current = { art: 'punkt', id: z.id, i };
  };

  /** Doppelklick auf eine Kante der gewählten Zone fügt einen Eckpunkt ein */
  const kanteDoppelklick = (e: RMouseEvent, z: Zone, i: number) => {
    e.stopPropagation();
    const w = weltPunkt(e.clientX, e.clientY);
    const punkte = [...z.punkte];
    punkte.splice(i + 1, 0, [Math.round(w.x), Math.round(w.y)]);
    zoneAendern(z.id, { punkte });
  };

  const bewegen = (e: RPointerEvent) => {
    if (werkzeug === 'zone') setMaus(weltPunkt(e.clientX, e.clientY));
    const z = zug.current;
    if (!z) return;
    if (z.art === 'pan') {
      if (!z.bewegt && Math.hypot(e.clientX - z.sx, e.clientY - z.sy) < KLICK_TOLERANZ) return;
      z.bewegt = true;
      setSicht((s) => ({ ...s, x: z.x0 + e.clientX - z.sx, y: z.y0 + e.clientY - z.sy }));
      return;
    }
    const w = weltPunkt(e.clientX, e.clientY);
    if (z.art === 'pin') pinAendern(z.id, { x: Math.round(w.x - z.dx), y: Math.round(w.y - z.dy) });
    else if (z.art === 'zone') {
      const dx = Math.round(w.x - z.sx);
      const dy = Math.round(w.y - z.sy);
      zoneAendern(z.id, { punkte: z.punkte0.map(([x, y]) => [x + dx, y + dy]) });
    } else
      setDaten((d) => ({
        ...d,
        zonen: d.zonen.map((x) =>
          x.id === z.id ? { ...x, punkte: x.punkte.map((pt, j) => (j === z.i ? [Math.round(w.x), Math.round(w.y)] : pt)) } : x,
        ),
      }));
  };

  const loslassen = (e: RPointerEvent) => {
    const z = zug.current;
    zug.current = null;
    if (z?.art !== 'pan' || z.bewegt) return;
    if (p.nurLesen) return void (geklickt.current = z.ziel?.id ?? null);
    if (z.ziel) {
      // Handwerkzeug: Klick auf eine Markierung öffnet die verknüpfte Karte
      const m = alleMarkierungen.find((x) => x.id === z.ziel!.id);
      if (m && (zielDok(m) || m.karte)) markierungOeffnen(m, e);
      else setAuswahl(z.ziel);
    } else flaecheKlick(e.clientX, e.clientY);
  };

  // ---------- Ebenen ----------
  const ebeneNeu = () => {
    const name = prompt('Name der neuen Ebene:', `Ebene ${daten.ebenen.length + 1}`)?.trim();
    if (!name) return;
    const e: Ebene = { id: neueId(), name, sichtbar: true };
    setDaten((d) => ({ ...d, ebenen: [...d.ebenen, e] }));
    setAktEbene(e.id);
  };
  const ebeneUmbenennen = (e: Ebene) => {
    const name = prompt('Neuer Name der Ebene:', e.name)?.trim();
    if (name) setDaten((d) => ({ ...d, ebenen: d.ebenen.map((x) => (x.id === e.id ? { ...x, name } : x)) }));
  };
  const ebeneLoeschen = (e: Ebene) => {
    if (daten.ebenen.length < 2) return;
    const anzahl = daten.pins.filter((x) => x.ebene === e.id).length + daten.zonen.filter((x) => x.ebene === e.id).length;
    if (!confirm(`Ebene „${e.name}“${anzahl ? ` mit ${anzahl} Markierung(en)` : ''} löschen?`)) return;
    const rest = daten.ebenen.filter((x) => x.id !== e.id);
    setDaten((d) => ({
      ...d,
      ebenen: rest,
      pins: d.pins.filter((x) => x.ebene !== e.id),
      zonen: d.zonen.filter((x) => x.ebene !== e.id),
    }));
    if (aktEbene === e.id) setAktEbene(rest[0].id);
    setAuswahl(null);
  };
  const ebeneUmschalten = (id: string) => {
    setDaten((d) => ({ ...d, ebenen: d.ebenen.map((x) => (x.id === id ? { ...x, sichtbar: !x.sichtbar } : x)) }));
    if (auswahl) {
      const m = alleMarkierungen.find((x) => x.id === auswahl.id);
      if (m?.ebene === id) setAuswahl(null);
    }
  };

  const ebeneNurDm = (id: string) =>
    setDaten((d) => ({ ...d, ebenen: d.ebenen.map((x) => (x.id === id ? { ...x, nurDm: !x.nurDm || undefined } : x)) }));
  /** Nur für die Spielleitung: selbst markiert oder auf einer „nur DM“-Ebene */
  const dmEbenen = useMemo(() => new Set(daten.ebenen.filter((e) => e.nurDm).map((e) => e.id)), [daten.ebenen]);
  const istNurDm = (m: { nurDm?: boolean; ebene: string }) => !!m.nurDm || dmEbenen.has(m.ebene);

  // ---------- Darstellung ----------
  const alleMarkierungen: Markierung[] = useMemo(
    () => [...daten.zonen.map((z) => ({ art: 'zone' as const, ...z })), ...daten.pins.map((x) => ({ art: 'pin' as const, ...x }))],
    [daten.pins, daten.zonen],
  );
  const gewaehlterPin = auswahl?.art === 'pin' ? daten.pins.find((x) => x.id === auswahl.id) : undefined;
  const gewaehlteZone = auswahl?.art === 'zone' ? daten.zonen.find((x) => x.id === auswahl.id) : undefined;
  const gewaehlt = gewaehlterPin ?? gewaehlteZone;
  const kartenTitel = useMemo(
    () =>
      [...p.cards]
        .sort((a, b) => Number(b.meta.typ === 'ort') - Number(a.meta.typ === 'ort') || a.meta.titel.localeCompare(b.meta.titel, 'de'))
        .map((c) => c.meta.titel),
    [p.cards],
  );
  const inv = 1 / sicht.k;
  // Verschachtelte Karten (N6): Ziel geht vor der verknüpften Karte
  const ziele = useMemo(() => zielKarten(p.dokumente, p.dokument.id), [p.dokumente, p.dokument.id]);
  const kette = useMemo(() => elternKette(p.dokumente, p.dokument.id), [p.dokumente, p.dokument.id]);
  const [uebergang] = useState(hineinzoomenStil);
  const zielDok = (m: { ziel?: string }) => (m.ziel ? ziele.find((d) => d.id === m.ziel) : undefined);
  const lesenDoppelklick = (e: RMouseEvent) => {
    const m = alleMarkierungen.find((x) => x.id === geklickt.current);
    if (m && (zielDok(m) || (m.karte && p.resolve(m.karte)))) markierungOeffnen(m, e);
  };
  const markierungOeffnen = (m: { ziel?: string; karte?: string }, e?: { clientX: number; clientY: number }) => {
    const z = zielDok(m);
    if (z) {
      if (e) hineinzoomenSetzen(e.clientX, e.clientY);
      p.onDokOeffnen(z.id);
    } else if (m.karte) p.onKarteOeffnen(m.karte);
  };

  const beschriftung = (text: string, farbe: string, dy: number) =>
    text ? (
      <text className="bk-beschriftung" y={dy} textAnchor="middle" fill={farbe}>
        {text}
      </text>
    ) : null;

  const hinweisTitel = (m: { karte?: string; ziel?: string }) =>
    p.nurLesen
      ? zielDok(m)
        ? `Doppelklick: hinein in „${zielDok(m)!.titel}“`
        : m.karte && p.resolve(m.karte)
          ? `Doppelklick: ${m.karte} öffnen`
          : undefined
      : zielDok(m)
      ? `${werkzeug === 'hand' ? 'Klicken' : 'Doppelklick'}: hinein in „${zielDok(m)!.titel}“`
      : m.karte
      ? werkzeug === 'hand'
        ? `Klicken: ${m.karte} öffnen`
        : `${m.karte} – Doppelklick öffnet die Karte`
      : undefined;

  const zoneZeichnen = (z: Zone) => {
    const istGewaehlt = gewaehlteZone?.id === z.id;
    const m = zonenMitte(z);
    const name = markierungName(z);
    const fehlt = !p.nurLesen && z.karte && !p.resolve(z.karte);
    return (
      <g key={z.id} className={'bk-zone' + (istGewaehlt ? ' gewaehlt' : '') + (istNurDm(z) ? ' bk-nur-dm' : '')}>
        <polygon
          points={z.punkte.map((x) => x.join(',')).join(' ')}
          fill={z.farbe}
          fillOpacity={istGewaehlt ? 0.38 : 0.26}
          stroke={z.farbe}
          strokeWidth={istGewaehlt ? 3 : 2}
          strokeDasharray={fehlt ? '6 4' : undefined}
          vectorEffect="non-scaling-stroke"
          onPointerDown={(e) => markierungDown(e, { art: 'zone', ...z })}
        >
          {hinweisTitel(z) && <title>{hinweisTitel(z)}</title>}
        </polygon>
        {name && (
          <g transform={`translate(${m.x},${m.y}) scale(${inv})`} pointerEvents="none">
            {beschriftung(name, z.farbe, 5)}
          </g>
        )}
      </g>
    );
  };

  const zonenGriffe = (z: Zone) => (
    <g className="bk-griffe">
      {z.punkte.map((pt, i) => {
        const nxt = z.punkte[(i + 1) % z.punkte.length];
        return (
          <line
            key={'k' + i}
            x1={pt[0]}
            y1={pt[1]}
            x2={nxt[0]}
            y2={nxt[1]}
            className="bk-kante"
            vectorEffect="non-scaling-stroke"
            onDoubleClick={(e) => kanteDoppelklick(e, z, i)}
          >
            <title>Doppelklick: Eckpunkt einfügen</title>
          </line>
        );
      })}
      {z.punkte.map((pt, i) => (
        <circle
          key={'p' + i}
          cx={pt[0]}
          cy={pt[1]}
          r={6 * inv}
          className="bk-punkt"
          onPointerDown={(e) => punktDown(e, z, i)}
        >
          <title>Ziehen zum Verschieben · Alt+Klick entfernt den Punkt</title>
        </circle>
      ))}
    </g>
  );

  const pinZeichnen = (pin: Pin) => {
    const istGewaehlt = gewaehlterPin?.id === pin.id;
    const fehlt = !p.nurLesen && pin.karte && !p.resolve(pin.karte);
    return (
      <g
        key={pin.id}
        className={'bk-pin' + (istGewaehlt ? ' gewaehlt' : '') + (fehlt ? ' fehlt' : '') + (istNurDm(pin) ? ' bk-nur-dm' : '')}
        transform={`translate(${pin.x},${pin.y}) scale(${inv})`}
        onPointerDown={(e) => markierungDown(e, { art: 'pin', ...pin })}
      >
        {(hinweisTitel(pin) || istNurDm(pin)) && <title>{[hinweisTitel(pin), istNurDm(pin) && 'Nur für die Spielleitung'].filter(Boolean).join(' · ')}</title>}
        <path className="bk-pin-form" d="M0 0 C-5 -10 -15 -16 -15 -27 A15 15 0 1 1 15 -27 C15 -16 5 -10 0 0 Z" fill={pin.farbe} />
        <circle cy={-27} r={11} className="bk-pin-innen" />
        <text y={-22} textAnchor="middle" className="bk-pin-symbol">
          {pin.symbol}
        </text>
        {beschriftung(markierungName(pin), pin.farbe, 16)}
      </g>
    );
  };

  const entwurfZeichnen = () => {
    if (werkzeug !== 'zone' || !entwurf.length) return null;
    const pts = maus ? [...entwurf, [maus.x, maus.y]] : entwurf;
    return (
      <g pointerEvents="none">
        <polygon points={pts.map((x) => x.join(',')).join(' ')} fill={vorgabe.farbe} fillOpacity={0.18} stroke="none" />
        <polyline
          points={pts.map((x) => x.join(',')).join(' ')}
          fill="none"
          stroke={vorgabe.farbe}
          strokeWidth={2}
          strokeDasharray="6 4"
          vectorEffect="non-scaling-stroke"
        />
        {entwurf.map((pt, i) => (
          <circle key={i} cx={pt[0]} cy={pt[1]} r={(i === 0 && entwurf.length >= 3 ? 8 : 5) * inv} className="bk-punkt" />
        ))}
      </g>
    );
  };

  const q = filter.trim().toLowerCase();
  const listeFuer = (ebene: string) =>
    alleMarkierungen
      .filter((m) => m.ebene === ebene)
      .filter((m) => !q || markierungName(m).toLowerCase().includes(q) || (m.karte ?? '').toLowerCase().includes(q))
      .sort((a, b) => markierungName(a).localeCompare(markierungName(b), 'de'));

  const listenKlick = (m: Markierung) => {
    if (!sichtbar.has(m.ebene)) ebeneZeigen(m.ebene);
    setWerkzeug('auswahl');
    setEntwurf([]);
    setAuswahl({ art: m.art, id: m.id });
    markierungZentrieren({ art: m.art, id: m.id });
  };

  // Schmal: Liste und Eigenschaften-Panel nie gleichzeitig, sonst decken sie die Karte ab
  const listeSichtbar = listeOffen && !(schmal && (gewaehlt || gruppeOffen));
  const listeUmschalten = () => {
    if (schmal && (gewaehlt || gruppeOffen)) {
      setAuswahl(null);
      setGruppeOffen(false);
      setListeOffen(true);
    } else setListeOffen(!listeOffen);
  };

  const panelKarte = (m: Pin | Zone, aendern: (a: Partial<Pin & Zone>) => void) => (
    <>
      <label>
        Beschriftung
        <input
          autoFocus={m.id === neuId}
          value={m.beschriftung ?? ''}
          placeholder={m.karte || 'Name auf der Karte'}
          onChange={(e) => aendern({ beschriftung: e.target.value || undefined })}
        />
      </label>
      <label>
        Verknüpfte Karte
        <input
          list="bk-karten"
          value={m.karte ?? ''}
          placeholder="Karte wählen …"
          onChange={(e) => aendern({ karte: e.target.value || undefined })}
        />
      </label>
      <datalist id="bk-karten">
        {kartenTitel.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      {m.karte && (
        <button onClick={() => p.onKarteOeffnen(m.karte!)}>
          {p.resolve(m.karte) ? `${typInfo(p.resolve(m.karte)!.meta.typ).icon} Karte öffnen` : '+ Karte anlegen'}
        </button>
      )}
      <ZielWahl ziel={m.ziel} ziele={ziele} onAendern={(ziel) => aendern({ ziel })} onOeffnen={() => markierungOeffnen({ ziel: m.ziel })} />
      <label>
        Farbe
        <span className="farbwahl">
          {FARBEN.map((f) => (
            <button
              key={f}
              style={{ background: f }}
              className={m.farbe === f ? 'aktiv' : ''}
              onClick={() => {
                aendern({ farbe: f });
                setVorgabe((v) => ({ ...v, farbe: f }));
              }}
              title={f}
            />
          ))}
        </span>
      </label>
      <label>
        Ebene
        <select value={m.ebene} onChange={(e) => aendern({ ebene: e.target.value })}>
          {daten.ebenen.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
              {e.nurDm ? ' 🔒' : ''}
            </option>
          ))}
        </select>
      </label>
      <label className="mini-check" title="Spieler, Wiki und Export sehen diese Markierung nicht">
        <input type="checkbox" checked={!!m.nurDm} onChange={(e) => aendern({ nurDm: e.target.checked || undefined })} /> 🔒 Nur für die Spielleitung
        {!m.nurDm && dmEbenen.has(m.ebene) && <span className="leise"> (die Ebene ist es schon)</span>}
      </label>
    </>
  );

  // Zeigen und Herholen (P5): langer Klick/Alt+Klick = Ping, Spielleitung holt alle her
  const zg = useZeigen({
    welt: p.welt,
    dok: p.dokument.id,
    sicht,
    setSicht,
    flaeche,
    darfLang: !!daten.bild && (werkzeug === 'hand' || werkzeug === 'auswahl'),
    dm: !p.nurLesen,
  });

  return (
    <div className={'werkzeug' + uebergang.className + (p.nurLesen ? ' bk-lesen' : '')} style={uebergang.style}>
      {!p.nurLesen && (
      <div className="werkzeug-kopf">
        <span className="typ-badge">🗺️ Bildkarte</span>
        <input className="werkzeug-titel" value={titel} onChange={(e) => setTitel(e.target.value)} />
        <span className={'speicher-status ' + status}>
          {status === 'gespeichert' ? '✓ gespeichert' : status === 'speichert' ? 'speichert …' : '● ungespeichert'}
        </span>
        <button onClick={listeUmschalten} className={listeSichtbar ? 'aktiv' : ''} title="Ebenen und Markierungen">
          ☰ Markierungen
        </button>
        <button onClick={() => dateiWahl.current?.click()} disabled={laedt} title="Bild hochladen oder ersetzen">
          🖼️ {daten.bild ? 'Bild ersetzen' : 'Bild hochladen'}
        </button>
        <ZeigenKnopf welt={p.welt} dokument={p.dokument} onFehler={p.onFehler} />
        {zg.knopf}
        <button className="gefahr" onClick={p.onLoeschen} title="Bildkarte in den Papierkorb">
          🗑️
        </button>
        <input ref={dateiWahl} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={bildGewaehlt} />
      </div>
      )}

      {!p.nurLesen && <Brotkrumen kette={kette} aktuell={titel} onOeffnen={p.onDokOeffnen} />}
      <div ref={rumpf} className={'werkzeug-rumpf' + (schmal ? ' bk-schmal' : '')}>
        <svg
          ref={flaeche}
          className={'bk-flaeche werkzeug-' + werkzeug}
          {...zg.handler}
          onPointerDown={flaecheDown}
          onPointerMove={bewegen}
          onPointerUp={loslassen}
          onPointerCancel={() => (zug.current = null)}
          onPointerLeave={() => setMaus(null)}
          // Der Zeiger ist auf der Fläche eingefangen, darum kommt der Doppelklick hier an (auch der auf eine Markierung)
          onDoubleClick={(e) =>
            p.nurLesen
              ? lesenDoppelklick(e)
              : werkzeug === 'zone'
                ? zoneAbschliessen()
                : werkzeug === 'auswahl' && gewaehlt && markierungOeffnen(gewaehlt, e)
          }
        >
          <g transform={`translate(${sicht.x},${sicht.y}) scale(${sicht.k})`}>
            {daten.bild && daten.breite && daten.hoehe && (
              <image
                href={api.bildUrl(p.welt, daten.bild)}
                width={daten.breite}
                height={daten.hoehe}
                className="bk-bild"
                preserveAspectRatio="none"
              />
            )}
            {daten.zonen.filter((z) => sichtbar.has(z.ebene)).map(zoneZeichnen)}
            {gewaehlteZone && sichtbar.has(gewaehlteZone.ebene) && werkzeug === 'auswahl' && zonenGriffe(gewaehlteZone)}
            {daten.pins.filter((x) => sichtbar.has(x.ebene)).map(pinZeichnen)}
            {entwurfZeichnen()}
            {daten.bild && (
              <GruppeSvg
                gruppe={gruppe}
                f={inv}
                k={sicht.k}
                durchlaessig={werkzeug === 'pin' || werkzeug === 'zone'}
                gewaehlt={gruppeOffen}
                punkt={weltPunkt}
                onKlick={p.nurLesen ? undefined : () => (setAuswahl(null), setGruppeOffen(true))}
              />
            )}
          </g>
          {zg.ebene}
        </svg>

        {!daten.bild && p.nurLesen && (
          <div className="baum-leer">
            <p>Für diese Bildkarte ist noch kein Bild hochgeladen.</p>
          </div>
        )}
        {!daten.bild && !p.nurLesen && (
          <div className="baum-leer">
            <p>Lade ein eigenes Kartenbild hoch (PNG, JPG, WEBP oder GIF).</p>
            <button className="primaer" disabled={laedt} onClick={() => dateiWahl.current?.click()}>
              {laedt ? 'Lädt …' : '🖼️ Bild hochladen'}
            </button>
            <p className="leise">Danach Orte mit 📍 markieren und Gebiete mit ⬠ als Zonen einzeichnen.</p>
          </div>
        )}

        {werkzeug === 'pin' && <div className="baum-hinweis">Auf das Bild klicken, um einen Pin zu setzen – Esc beendet.</div>}
        {werkzeug === 'zone' && (
          <div className="baum-hinweis">
            {entwurf.length < 3
              ? `Eckpunkte der Zone nacheinander anklicken (${entwurf.length}/3) – Esc bricht ab.`
              : 'Weitere Punkte setzen; ersten Punkt anklicken, Doppelklick oder Enter schließt die Zone.'}
          </div>
        )}

        {!p.nurLesen && !listeSichtbar && daten.bild && (
          <button className="bk-liste-knopf" onClick={listeUmschalten} title="Ebenen und Markierungen ausklappen">
            ☰
          </button>
        )}
        {!p.nurLesen && listeSichtbar && (
          <aside className="bk-liste">
            <div className="bk-liste-kopf">
              <h3>Ebenen</h3>
              <span>
                <button onClick={ebeneNeu} title="Neue Ebene">
                  +
                </button>
                <button className="bk-klein" onClick={() => setListeOffen(false)} title="Liste einklappen">
                  «
                </button>
              </span>
            </div>
            <input type="search" placeholder="Markierung suchen …" value={filter} onChange={(e) => setFilter(e.target.value)} />
            {daten.ebenen.map((e) => {
              const liste = listeFuer(e.id);
              return (
                <div key={e.id} className={'bk-ebene' + (e.sichtbar ? '' : ' verborgen')}>
                  <div className="bk-ebene-kopf">
                    <button
                      className="bk-auge"
                      onClick={() => ebeneUmschalten(e.id)}
                      title={e.sichtbar ? 'Ebene ausblenden' : 'Ebene einblenden'}
                    >
                      {e.sichtbar ? '👁' : '◌'}
                    </button>
                    <label className="bk-ebene-name" title="Neue Markierungen kommen auf die aktive Ebene">
                      <input type="radio" name="bk-aktiv" checked={aktEbene === e.id} onChange={() => setAktEbene(e.id)} />
                      <span onDoubleClick={() => ebeneUmbenennen(e)}>{e.name}</span>
                    </label>
                    <button
                      className={'bk-klein bk-dm' + (e.nurDm ? ' aktiv' : '')}
                      onClick={() => ebeneNurDm(e.id)}
                      title={e.nurDm ? 'Nur für die Spielleitung – Spieler, Wiki und Export sehen diese Ebene nicht. Klicken: für alle' : 'Für alle sichtbar. Klicken: nur für die Spielleitung'}
                    >
                      {e.nurDm ? '🔒' : '🔓'}
                    </button>
                    <button className="bk-klein" onClick={() => ebeneUmbenennen(e)} title="Umbenennen">
                      ✎
                    </button>
                    {daten.ebenen.length > 1 && (
                      <button className="bk-klein" onClick={() => ebeneLoeschen(e)} title="Ebene löschen">
                        ✕
                      </button>
                    )}
                  </div>
                  <ul className="panel-liste">
                    {liste.map((m) => {
                      const ziel = m.karte ? p.resolve(m.karte) : undefined;
                      return (
                        <li key={m.id} className={auswahl?.id === m.id ? 'aktiv' : ''}>
                          <button className="link-knopf bk-eintrag" onClick={() => listenKlick(m)} title="Auf der Karte zeigen">
                            <span className="bk-marke" style={{ color: m.farbe }}>
                              {m.art === 'pin' ? m.symbol : '⬠'}
                            </span>
                            {markierungName(m) || <i className="leise">ohne Namen</i>}
                            {m.nurDm && <span title="Nur für die Spielleitung"> 🔒</span>}
                          </button>
                          {m.karte && (
                            <button
                              className="bk-klein"
                              onClick={() => p.onKarteOeffnen(m.karte!)}
                              title={ziel ? `Karte „${ziel.meta.titel}“ öffnen` : `Karte „${m.karte}“ anlegen`}
                            >
                              {ziel ? typInfo(ziel.meta.typ).icon : '+'}
                            </button>
                          )}
                        </li>
                      );
                    })}
                    {!liste.length && <li className="leise bk-leer">{q ? 'keine Treffer' : 'keine Markierungen'}</li>}
                  </ul>
                </div>
              );
            })}
          </aside>
        )}

        {daten.bild && (
          <div className="baum-werkzeuge">
            {!p.nurLesen && (
            <>
            <button className={werkzeug === 'auswahl' ? 'aktiv' : ''} onClick={() => werkzeugWaehlen('auswahl')} title="Auswählen und verschieben (V)">
              ↖
            </button>
            <button
              className={werkzeug === 'hand' ? 'aktiv' : ''}
              onClick={() => werkzeugWaehlen('hand')}
              title="Ansehen: verschieben, Klick auf Markierung öffnet die Karte (H)"
            >
              ✋
            </button>
            <span className="trenner" />
            <button className={werkzeug === 'pin' ? 'aktiv' : ''} onClick={() => werkzeugWaehlen('pin')} title="Pin setzen (P)">
              📍
            </button>
            <button className={werkzeug === 'zone' ? 'aktiv' : ''} onClick={() => werkzeugWaehlen('zone')} title="Zone zeichnen (Z)">
              ⬠
            </button>
            <select
              value={aktEbene}
              onChange={(e) => setAktEbene(e.target.value)}
              title="Ebene für neue Markierungen"
              className="bk-ebenen-wahl"
            >
              {daten.ebenen.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
            <span className="trenner" />
            </>
            )}
            <button onClick={() => zoom(1 / 1.25)} title="Verkleinern">
              −
            </button>
            <span className="zoom-wert">{Math.round(sicht.k * 100)}%</span>
            <button onClick={() => zoom(1.25)} title="Vergrößern">
              +
            </button>
            <button onClick={einpassen} title="Ganzes Bild zeigen">
              ⛶
            </button>
            {gruppe.marker && !gruppe.marker.aus && (
              <button onClick={() => zentrieren(gruppe.marker!.x, gruppe.marker!.y)} title="Zur Gruppe springen" aria-label="Zur Gruppe springen">
                👥
              </button>
            )}
            {!p.nurLesen && (!gruppe.marker || gruppe.marker.aus) && (
              <button onClick={() => (setAuswahl(null), setGruppeOffen(true))} title="Marker für die Gruppe setzen" aria-label="Marker für die Gruppe setzen">
                👥+
              </button>
            )}
          </div>
        )}

        {gruppeOffen && !gewaehlt && !p.nurLesen && (
          <aside className="baum-panel">
            <GruppenPanel
              gruppe={gruppe}
              mitte={() => {
                const r = flaeche.current!.getBoundingClientRect();
                const w = weltPunkt(r.left + r.width / 2, r.top + r.height / 2);
                return { x: Math.min(daten.breite!, Math.max(0, w.x)), y: Math.min(daten.hoehe!, Math.max(0, w.y)) };
              }}
              onHin={() => gruppe.marker && zentrieren(gruppe.marker.x, gruppe.marker.y)}
              onSchliessen={() => setGruppeOffen(false)}
            />
          </aside>
        )}
        {gewaehlt && !p.nurLesen && (
          <aside className="baum-panel">
            {gewaehlterPin && (
              <>
                <h3>Pin</h3>
                {panelKarte(gewaehlterPin, (a) => pinAendern(gewaehlterPin.id, a))}
                <label>
                  Symbol
                  <span className="bk-symbole">
                    {PIN_SYMBOLE.map((s) => (
                      <button
                        key={s}
                        className={gewaehlterPin.symbol === s ? 'aktiv' : ''}
                        onClick={() => {
                          pinAendern(gewaehlterPin.id, { symbol: s });
                          setVorgabe((v) => ({ ...v, symbol: s }));
                        }}
                      >
                        {s}
                      </button>
                    ))}
                  </span>
                </label>
              </>
            )}
            {gewaehlteZone && (
              <>
                <h3>Zone</h3>
                {panelKarte(gewaehlteZone, (a) => zoneAendern(gewaehlteZone.id, a))}
                <p className="leise bk-tipp">
                  {gewaehlteZone.punkte.length} Eckpunkte · Punkte ziehen, Doppelklick auf eine Kante fügt einen ein, Alt+Klick entfernt.
                </p>
              </>
            )}
            <button className="gefahr" onClick={entfernen}>
              Entfernen <small>(Entf)</small>
            </button>
          </aside>
        )}
      </div>
    </div>
  );
}
