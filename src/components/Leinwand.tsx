import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, DragEvent, PointerEvent as RPointerEvent, ReactNode } from 'react';
import type { Card, Dokument } from '../types';
import { typInfo } from '../types';
import type { Resolve } from '../links';
import { alsDataUrl, api } from '../api';
import type { Anker, FormArt, Kasten, KastenObjekt, LeinwandDaten, Objekt, ObjektMap, Pfeil, Punkt } from '../leinwand';
import {
  NOTIZ_FARBEN,
  STRICH_FARBEN,
  auszug,
  enthaelt,
  farbeVon,
  istKasten,
  kastenAus,
  kopien,
  leinwandDaten,
  neueId,
  objektAn,
  ohneObjekte,
  pfeilPunkte,
  schneidet,
  skaliert,
  stiftAus,
  stiftPfad,
  umriss,
  verschoben,
} from '../leinwand';
import { statusText, useAutoSpeichern } from './useAutoSpeichern';
import '../styles/leinwand.css';
import { useDialog } from './Dialog';

interface Props {
  welt: string;
  dokument: Dokument;
  cards: Card[];
  resolve: Resolve;
  onSpeichern: (d: Dokument) => Promise<void>;
  onKarteOeffnen: (name: string) => void;
  onLoeschen: () => void;
  onFehler?: (e: unknown) => void;
}

type Werkzeug = 'auswahl' | 'hand' | 'stift' | 'notiz' | 'text' | 'rechteck' | 'ellipse' | 'raute' | 'pfeil' | 'rahmen';
type Sicht = { x: number; y: number; k: number };
type Griff = 'nw' | 'n' | 'no' | 'o' | 'so' | 's' | 'sw' | 'w';
type Zug =
  | { art: 'pan'; sx: number; sy: number; x0: number; y0: number }
  | { art: 'bewegen'; start: Punkt; orig: Objekt[]; geaendert: boolean }
  | { art: 'groesse'; griff: Griff; orig: KastenObjekt; geaendert: boolean }
  | { art: 'ende'; id: string; ende: 'von' | 'zu'; geaendert: boolean }
  | { art: 'stift'; punkte: number[] }
  | { art: 'aufziehen'; start: Punkt }
  | { art: 'lasso'; start: Punkt; vorher: string[] };

const FORMEN: FormArt[] = ['rechteck', 'ellipse', 'raute'];
const GRIFFE: Griff[] = ['nw', 'n', 'no', 'o', 'so', 's', 'sw', 'w'];
const MIN = 12;

const WERKZEUGE: { w: Werkzeug; icon: string; titel: string; taste: string }[] = [
  { w: 'auswahl', icon: '↖', titel: 'Auswählen und verschieben', taste: 'v' },
  { w: 'hand', icon: '✋', titel: 'Ansicht verschieben (oder Leertaste halten)', taste: 'h' },
  { w: 'stift', icon: '✏️', titel: 'Stift', taste: 'p' },
  { w: 'notiz', icon: '🗒️', titel: 'Notizzettel', taste: 'n' },
  { w: 'text', icon: 'T', titel: 'Text', taste: 't' },
  { w: 'rechteck', icon: '▭', titel: 'Rechteck', taste: 'r' },
  { w: 'ellipse', icon: '◯', titel: 'Ellipse', taste: 'o' },
  { w: 'raute', icon: '◇', titel: 'Raute', taste: 'd' },
  { w: 'pfeil', icon: '➝', titel: 'Pfeil / Verbinder – auf Objekten beginnen oder enden lassen, um sie zu verbinden', taste: 'a' },
  { w: 'rahmen', icon: '⬚', titel: 'Rahmen (nimmt beim Verschieben seinen Inhalt mit)', taste: 'f' },
];

const ecke = (k: Kasten, g: Griff): Punkt => ({
  x: g.includes('w') ? k.x : g.includes('o') ? k.x + k.b : k.x + k.b / 2,
  y: g.startsWith('n') ? k.y : g.startsWith('s') ? k.y + k.h : k.y + k.h / 2,
});

export default function Leinwand(p: Props) {
  const [daten, setDaten] = useState<LeinwandDaten>(() => leinwandDaten(p.dokument.daten));
  const [titel, setTitel] = useState(p.dokument.titel);
  const [sicht, setSicht] = useState<Sicht>({ x: 0, y: 0, k: 1 });
  const [werkzeug, setWerkzeug] = useState<Werkzeug>('auswahl');
  const [auswahl, setAuswahl] = useState<string[]>([]);
  const [bearbeitet, setBearbeitet] = useState<string | null>(null);
  const [entwurf, setEntwurf] = useState<Objekt | null>(null);
  const [lasso, setLasso] = useState<Kasten | null>(null);
  const [stiftFarbe, setStiftFarbe] = useState('text');
  const [stiftStaerke, setStiftStaerke] = useState(3);
  const [kartenWahl, setKartenWahl] = useState(false);
  const [leertaste, setLeertaste] = useState(false);
  const [, setVerlaufStand] = useState(0);
  const status = useAutoSpeichern(p.dokument, titel, daten, p.onSpeichern);

  const flaeche = useRef<SVGSVGElement>(null);
  const dateiWahl = useRef<HTMLInputElement>(null);
  const zug = useRef<Zug | null>(null);
  const datenRef = useRef(daten);
  datenRef.current = daten;
  const verlauf = useRef<{ zurueck: LeinwandDaten[]; vor: LeinwandDaten[]; schluessel?: string; zeit: number }>({ zurueck: [], vor: [], zeit: 0 });
  const letzterKlick = useRef<{ id: string | null; zeit: number }>({ id: null, zeit: 0 });
  const ablage = useRef<Objekt[]>([]);
  const musterId = 'lw-punkte-' + useId().replace(/[^a-zA-Z0-9]/g, '');

  const objekte = daten.objekte;
  const map: ObjektMap = useMemo(() => new Map(objekte.map((o) => [o.id, o])), [objekte]);

  // ---------- Verlauf (Rückgängig / Wiederholen) ----------
  /** Merkt den aktuellen Stand vor einer Änderung. Gleicher Schlüssel kurz hintereinander = ein Schritt (z. B. Tippen). */
  const merken = useCallback((schluessel?: string) => {
    const v = verlauf.current;
    const jetzt = Date.now();
    if (schluessel && v.schluessel === schluessel && jetzt - v.zeit < 1500) {
      v.zeit = jetzt;
      return;
    }
    v.zurueck.push(datenRef.current);
    if (v.zurueck.length > 150) v.zurueck.shift();
    v.vor = [];
    v.schluessel = schluessel;
    v.zeit = jetzt;
    setVerlaufStand((n) => n + 1);
  }, []);
  const verwerfeLetztes = () => {
    verlauf.current.zurueck.pop();
    setVerlaufStand((n) => n + 1);
  };
  const roh = useCallback((f: (o: Objekt[]) => Objekt[]) => setDaten((d) => ({ ...d, objekte: f(d.objekte) })), []);
  const aendern = useCallback(
    (f: (o: Objekt[]) => Objekt[], schluessel?: string) => {
      merken(schluessel);
      roh(f);
    },
    [merken, roh],
  );
  const springe = useCallback((richtung: 'zurueck' | 'vor') => {
    const v = verlauf.current;
    const ziel = richtung === 'zurueck' ? v.zurueck.pop() : v.vor.pop();
    if (!ziel) return;
    (richtung === 'zurueck' ? v.vor : v.zurueck).push(datenRef.current);
    v.schluessel = undefined;
    setDaten(ziel);
    setAuswahl((a) => a.filter((id) => ziel.objekte.some((o) => o.id === id)));
    setBearbeitet(null);
    setVerlaufStand((n) => n + 1);
  }, []);

  // ---------- Ansicht ----------
  const einpassen = useCallback(() => {
    const el = flaeche.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const os = datenRef.current.objekte;
    if (!os.length) return setSicht({ x: r.width / 2, y: r.height / 2, k: 1 });
    const m: ObjektMap = new Map(os.map((o) => [o.id, o]));
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const o of os) {
      const u = umriss(o, m);
      x1 = Math.min(x1, u.x);
      y1 = Math.min(y1, u.y - (o.art === 'rahmen' ? 30 : 0));
      x2 = Math.max(x2, u.x + u.b);
      y2 = Math.max(y2, u.y + u.h);
    }
    const k = Math.min(1.5, Math.max(0.1, Math.min((r.width - 120) / (x2 - x1 || 1), (r.height - 160) / (y2 - y1 || 1))));
    setSicht({ k, x: r.width / 2 - ((x1 + x2) / 2) * k, y: r.height / 2 - ((y1 + y2) / 2) * k - 20 });
  }, []);
  useLayoutEffect(() => einpassen(), [einpassen]);

  const weltPunkt = (cx: number, cy: number): Punkt => {
    const r = flaeche.current!.getBoundingClientRect();
    return { x: (cx - r.left - sicht.x) / sicht.k, y: (cy - r.top - sicht.y) / sicht.k };
  };
  const sichtMitte = () => {
    const r = flaeche.current!.getBoundingClientRect();
    return weltPunkt(r.left + r.width / 2, r.top + r.height / 2);
  };
  const zoom = (faktor: number, cx?: number, cy?: number) => {
    const r = flaeche.current!.getBoundingClientRect();
    const mx = (cx ?? r.left + r.width / 2) - r.left;
    const my = (cy ?? r.top + r.height / 2) - r.top;
    setSicht((s) => {
      const k = Math.min(4, Math.max(0.1, s.k * faktor));
      return { k, x: mx - ((mx - s.x) * k) / s.k, y: my - ((my - s.y) * k) / s.k };
    });
  };
  useEffect(() => {
    const el = flaeche.current;
    if (!el) return;
    const rad = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest('textarea')) return;
      e.preventDefault();
      zoom(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
    };
    el.addEventListener('wheel', rad, { passive: false });
    return () => el.removeEventListener('wheel', rad);
  });

  // ---------- Objekte anlegen / ändern ----------
  const hinzufuegen = (neu: Objekt[], bearbeiten = false) => {
    if (!neu.length) return;
    aendern((o) => [...o, ...neu]);
    setAuswahl(neu.map((o) => o.id));
    setBearbeitet(bearbeiten ? neu[0].id : null);
  };

  const setzen = (ids: string[], teil: Partial<Objekt>, schluessel = Object.keys(teil).join(',')) =>
    aendern((os) => os.map((o) => (ids.includes(o.id) ? ({ ...o, ...teil } as Objekt) : o)), 'setzen:' + ids.join() + schluessel);

  const entfernen = useCallback(() => {
    if (!auswahl.length) return;
    const weg = new Set(auswahl);
    aendern((os) => ohneObjekte(os, weg));
    setAuswahl([]);
    setBearbeitet(null);
  }, [auswahl, aendern]);

  const duplizieren = useCallback(
    (quelle?: Objekt[], versatz = 24) => {
      const os = quelle ?? datenRef.current.objekte.filter((o) => auswahl.includes(o.id));
      if (!os.length) return;
      const neu = kopien(os, versatz, versatz);
      aendern((alt) => [...alt, ...neu]);
      setAuswahl(neu.map((o) => o.id));
    },
    [auswahl, aendern],
  );

  const ebene = (richtung: 'vorne' | 'hinten') => {
    const ids = new Set(auswahl);
    aendern((os) => {
      const gew = os.filter((o) => ids.has(o.id));
      const rest = os.filter((o) => !ids.has(o.id));
      return richtung === 'vorne' ? [...rest, ...gew] : [...gew, ...rest];
    });
  };

  const bildEinfuegen = async (dateien: File[], wo?: Punkt) => {
    const bilder = dateien.filter((f) => f.type.startsWith('image/'));
    if (!bilder.length) return;
    const ort = wo ?? sichtMitte();
    try {
      const neu: Objekt[] = [];
      for (const [i, f] of bilder.entries()) {
        const url = await alsDataUrl(f);
        const { datei } = await api.bildHochladen(p.welt, f.name || 'leinwand.png', url);
        const img = new Image();
        img.src = url;
        await img.decode().catch(() => undefined);
        const nb = img.naturalWidth || 320;
        const nh = img.naturalHeight || 240;
        const s = Math.min(1, 480 / Math.max(nb, nh));
        const b = Math.round(nb * s);
        const h = Math.round(nh * s);
        neu.push({ id: neueId(), art: 'bild', datei, x: Math.round(ort.x - b / 2 + i * 24), y: Math.round(ort.y - h / 2 + i * 24), b, h });
      }
      hinzufuegen(neu);
      setWerkzeug('auswahl');
    } catch (e) {
      p.onFehler?.(e);
    }
  };

  const karteEinfuegen = (name: string) => {
    const m = sichtMitte();
    hinzufuegen([{ id: neueId(), art: 'karte', karte: name, x: Math.round(m.x - 130), y: Math.round(m.y - 80), b: 260, h: 160 }]);
    setWerkzeug('auswahl');
  };

  // ---------- Tastatur und Zwischenablage ----------
  useEffect(() => {
    const runter = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return;
      if (document.querySelector('.dialog-hintergrund')) return;
      const strg = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (e.code === 'Space') {
        e.preventDefault();
        setLeertaste(true);
        return;
      }
      if (strg && key === 'z') {
        e.preventDefault();
        springe(e.shiftKey ? 'vor' : 'zurueck');
      } else if (strg && key === 'y') {
        e.preventDefault();
        springe('vor');
      } else if (strg && key === 'd') {
        e.preventDefault();
        duplizieren();
      } else if (strg && key === 'a') {
        e.preventDefault();
        setAuswahl(datenRef.current.objekte.map((o) => o.id));
      } else if (strg && (key === 'c' || key === 'x')) {
        const os = datenRef.current.objekte.filter((o) => auswahl.includes(o.id));
        if (!os.length) return;
        ablage.current = structuredClone(os);
        if (key === 'x') entfernen();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        entfernen();
      } else if (e.key === 'Escape') {
        setAuswahl([]);
        setBearbeitet(null);
        setWerkzeug('auswahl');
      } else if (e.key === 'Enter' && auswahl.length === 1) {
        e.preventDefault();
        setBearbeitet(auswahl[0]);
      } else if (e.key.startsWith('Arrow') && auswahl.length) {
        e.preventDefault();
        const d = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -d : e.key === 'ArrowRight' ? d : 0;
        const dy = e.key === 'ArrowUp' ? -d : e.key === 'ArrowDown' ? d : 0;
        const ids = new Set(auswahl);
        aendern((os) => os.map((o) => (ids.has(o.id) ? verschoben(o, dx, dy) : o)), 'pfeiltasten');
      } else if (!strg && !e.altKey) {
        if (key === 'i' || key === 'k') {
          e.preventDefault();
          return key === 'i' ? dateiWahl.current?.click() : setKartenWahl(true);
        }
        const w = WERKZEUGE.find((x) => x.taste === key);
        if (w) {
          e.preventDefault();
          setWerkzeug(w.w);
        }
      }
    };
    const hoch = (e: KeyboardEvent) => {
      if (e.code === 'Space') setLeertaste(false);
    };
    const einfuegen = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, textarea, select')) return;
      const dateien = [...(e.clipboardData?.files ?? [])];
      if (dateien.some((f) => f.type.startsWith('image/'))) {
        e.preventDefault();
        void bildEinfuegen(dateien);
      } else if (ablage.current.length) {
        e.preventDefault();
        duplizieren(ablage.current, 24);
        ablage.current = ablage.current.map((o) => verschoben(o, 24, 24));
      }
    };
    window.addEventListener('keydown', runter);
    window.addEventListener('keyup', hoch);
    window.addEventListener('paste', einfuegen);
    return () => {
      window.removeEventListener('keydown', runter);
      window.removeEventListener('keyup', hoch);
      window.removeEventListener('paste', einfuegen);
    };
  });

  // ---------- Zeiger ----------
  const unten = (e: RPointerEvent<SVGSVGElement>) => {
    const ziel = e.target as globalThis.Element;
    if (ziel.closest('textarea, input')) return;
    e.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur?.();
    const w = weltPunkt(e.clientX, e.clientY);
    flaeche.current!.setPointerCapture(e.pointerId);

    if (e.button === 1 || (e.button === 0 && (werkzeug === 'hand' || leertaste))) {
      zug.current = { art: 'pan', sx: e.clientX, sy: e.clientY, x0: sicht.x, y0: sicht.y };
      return;
    }
    if (e.button !== 0) return;

    const griff = ziel.closest('[data-griff]')?.getAttribute('data-griff');
    const id = ziel.closest('[data-id]')?.getAttribute('data-id') ?? null;
    const jetzt = Date.now();
    const doppel = !!id && letzterKlick.current.id === id && jetzt - letzterKlick.current.zeit < 400;
    letzterKlick.current = { id, zeit: jetzt };

    if (griff && auswahl.length === 1) {
      const o = map.get(auswahl[0]);
      if (o?.art === 'pfeil' && (griff === 'von' || griff === 'zu')) {
        merken();
        zug.current = { art: 'ende', id: o.id, ende: griff, geaendert: false };
        return;
      }
      if (o && istKasten(o)) {
        merken();
        zug.current = { art: 'groesse', griff: griff as Griff, orig: o, geaendert: false };
        return;
      }
    }

    if (werkzeug === 'auswahl' || werkzeug === 'hand') {
      if (!id) {
        if (bearbeitet) setBearbeitet(null);
        const vorher = e.shiftKey ? auswahl : [];
        if (!e.shiftKey) setAuswahl([]);
        zug.current = { art: 'lasso', start: w, vorher };
        return;
      }
      const o = map.get(id);
      if (!o) return;
      if (doppel) return doppelklick(o);
      if (bearbeitet && bearbeitet !== id) setBearbeitet(null);
      let neu = auswahl;
      if (e.shiftKey) {
        neu = auswahl.includes(id) ? auswahl.filter((x) => x !== id) : [...auswahl, id];
        setAuswahl(neu);
        if (!neu.includes(id)) return;
      } else if (!auswahl.includes(id)) {
        neu = [id];
        setAuswahl(neu);
      }
      // Rahmen nehmen ihren Inhalt mit
      const ids = new Set(neu);
      for (const r of objekte)
        if (ids.has(r.id) && r.art === 'rahmen')
          for (const x of objekte) if (!ids.has(x.id) && enthaelt(r, umriss(x, map))) ids.add(x.id);
      merken();
      zug.current = { art: 'bewegen', start: w, orig: objekte.filter((x) => ids.has(x.id)), geaendert: false };
      return;
    }

    setBearbeitet(null);
    if (werkzeug === 'stift') {
      zug.current = { art: 'stift', punkte: [w.x, w.y] };
      setEntwurf({ ...stiftAus([w.x, w.y], stiftFarbe, stiftStaerke), x: 0, y: 0, punkte: [w.x, w.y] });
    } else if (werkzeug === 'notiz') {
      hinzufuegen([{ id: neueId(), art: 'notiz', text: '', farbe: 'gelb', x: Math.round(w.x - 90), y: Math.round(w.y - 70), b: 180, h: 140 }], true);
      setWerkzeug('auswahl');
    } else if (werkzeug === 'text') {
      hinzufuegen([{ id: neueId(), art: 'text', text: '', groesse: 20, farbe: 'text', x: Math.round(w.x), y: Math.round(w.y - 14), b: 240, h: 34 }], true);
      setWerkzeug('auswahl');
    } else {
      zug.current = { art: 'aufziehen', start: w };
    }
  };

  const entwurfAus = (start: Punkt, w: Punkt, klein: boolean): Objekt | null => {
    const k = kastenAus(start, w);
    if (werkzeug === 'pfeil') {
      if (klein) return null;
      const a = objektAn(start, objekte);
      const b = objektAn(w, objekte, a?.id);
      const von: Anker = { x: start.x, y: start.y, ...(a ? { id: a.id } : {}) };
      const zu: Anker = { x: w.x, y: w.y, ...(b ? { id: b.id } : {}) };
      return { id: neueId(), art: 'pfeil', von, zu, farbe: stiftFarbe, staerke: 2, spitze: 'ende', linie: 'voll' };
    }
    if (werkzeug === 'rahmen') {
      const kk = klein ? { x: start.x - 200, y: start.y - 150, b: 400, h: 300 } : k;
      return { id: neueId(), art: 'rahmen', titel: 'Rahmen', farbe: 'text', ...kk };
    }
    const form = werkzeug as FormArt;
    const kk = klein ? { x: start.x - 70, y: start.y - 45, b: 140, h: 90 } : k;
    return { id: neueId(), art: 'form', form, farbe: stiftFarbe, staerke: 2, gefuellt: false, ...kk };
  };

  const bewegen = (e: RPointerEvent) => {
    const z = zug.current;
    if (!z) return;
    if (z.art === 'pan') {
      setSicht((s) => ({ ...s, x: z.x0 + e.clientX - z.sx, y: z.y0 + e.clientY - z.sy }));
      return;
    }
    const w = weltPunkt(e.clientX, e.clientY);
    if (z.art === 'bewegen') {
      const dx = w.x - z.start.x;
      const dy = w.y - z.start.y;
      if (!z.geaendert && Math.hypot(dx, dy) * sicht.k < 3) return;
      z.geaendert = true;
      const neu = new Map(z.orig.map((o) => [o.id, verschoben(o, dx, dy)]));
      roh((os) => os.map((o) => neu.get(o.id) ?? o));
    } else if (z.art === 'groesse') {
      const o = z.orig;
      const g = z.griff;
      let x = o.x, y = o.y, b = o.b, h = o.h;
      const r = o.x + o.b, u = o.y + o.h;
      if (g.includes('w')) { x = Math.min(w.x, r - MIN); b = r - x; }
      if (g.includes('o')) b = Math.max(MIN, w.x - o.x);
      if (g.startsWith('n')) { y = Math.min(w.y, u - MIN); h = u - y; }
      if (g.startsWith('s')) h = Math.max(MIN, w.y - o.y);
      if (g.length === 2 && (e.shiftKey || o.art === 'bild') && o.h > 0) {
        const v = o.b / o.h;
        if (b / h > v) b = h * v;
        else h = b / v;
        if (g.includes('w')) x = r - b;
        if (g.startsWith('n')) y = u - h;
      }
      z.geaendert = true;
      const neu = skaliert(o, { x, y, b, h });
      roh((os) => os.map((x2) => (x2.id === o.id ? neu : x2)));
    } else if (z.art === 'ende') {
      z.geaendert = true;
      roh((os) => os.map((o) => (o.id === z.id && o.art === 'pfeil' ? { ...o, [z.ende]: { x: w.x, y: w.y } } : o)));
    } else if (z.art === 'stift') {
      const n = z.punkte.length;
      if (Math.hypot(w.x - z.punkte[n - 2], w.y - z.punkte[n - 1]) * sicht.k < 2) return;
      z.punkte.push(Math.round(w.x * 10) / 10, Math.round(w.y * 10) / 10);
      setEntwurf((alt) => (alt?.art === 'stift' ? { ...alt, punkte: [...z.punkte] } : alt));
    } else if (z.art === 'aufziehen') {
      const klein = Math.hypot(w.x - z.start.x, w.y - z.start.y) * sicht.k < 6;
      setEntwurf(klein ? null : entwurfAus(z.start, w, false));
    } else if (z.art === 'lasso') {
      const k = kastenAus(z.start, w);
      setLasso(k);
      const treffer = objekte
        .filter((o) => {
          const u = umriss(o, map);
          return o.art === 'rahmen' ? enthaelt(k, u) : schneidet(k, u);
        })
        .map((o) => o.id);
      setAuswahl([...new Set([...z.vorher, ...treffer])]);
    }
  };

  const loslassen = (e: RPointerEvent) => {
    const z = zug.current;
    zug.current = null;
    if (!z) return;
    const w = weltPunkt(e.clientX, e.clientY);
    if ((z.art === 'bewegen' || z.art === 'groesse' || z.art === 'ende') && !z.geaendert) verwerfeLetztes();
    if (z.art === 'ende' && z.geaendert) {
      const ziel = objektAn(w, objekte);
      if (ziel) roh((os) => os.map((o) => (o.id === z.id && o.art === 'pfeil' ? { ...o, [z.ende]: { x: w.x, y: w.y, id: ziel.id } } : o)));
    } else if (z.art === 'stift') {
      hinzufuegen([stiftAus(z.punkte, stiftFarbe, stiftStaerke)]);
      setAuswahl([]);
      setEntwurf(null);
    } else if (z.art === 'aufziehen') {
      const klein = Math.hypot(w.x - z.start.x, w.y - z.start.y) * sicht.k < 6;
      const neu = entwurfAus(z.start, w, klein);
      setEntwurf(null);
      if (neu) {
        hinzufuegen([neu]);
        setWerkzeug('auswahl');
      }
    } else if (z.art === 'lasso') setLasso(null);
  };

  const doppelklick = (o: Objekt) => {
    if (o.art === 'karte') return p.onKarteOeffnen(o.karte);
    if (o.art === 'notiz' || o.art === 'text' || o.art === 'form' || o.art === 'rahmen' || o.art === 'pfeil') {
      setAuswahl([o.id]);
      setBearbeitet(o.id);
    }
  };

  const ablegen = (e: DragEvent) => {
    const dateien = [...e.dataTransfer.files];
    if (!dateien.length) return;
    e.preventDefault();
    void bildEinfuegen(dateien, weltPunkt(e.clientX, e.clientY));
  };

  // ---------- Darstellung ----------
  const textFeld = (o: Objekt & { text?: string }, klasse: string, platzhalter: string, stil?: CSSProperties) => (
    <textarea
      className={klasse + ' lw-eingabe'}
      style={stil}
      autoFocus
      value={o.text ?? ''}
      placeholder={platzhalter}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={() => setBearbeitet(null)}
      onKeyDown={(e) => {
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
          e.preventDefault();
          setBearbeitet(null);
        }
      }}
      onChange={(e) => {
        const text = e.target.value;
        const el = e.target;
        aendern(
          (os) =>
            os.map((x) => {
              if (x.id !== o.id) return x;
              const neu = { ...x, text } as Objekt;
              if ((neu.art === 'text' || neu.art === 'notiz') && el.scrollHeight > neu.h) neu.h = el.scrollHeight + 2;
              return neu;
            }),
          'text:' + o.id,
        );
      }}
    />
  );

  const pfeilZeichnen = (o: Pfeil, gewaehlt: boolean, entwurfModus = false) => {
    const { a, b } = pfeilPunkte(o, map);
    const farbe = farbeVon(o.farbe);
    const laenge = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const ux = (b.x - a.x) / laenge;
    const uy = (b.y - a.y) / laenge;
    const sp = 8 + o.staerke * 2.5;
    const spitze = (q: Punkt, r: number) => {
      const bx = q.x - ux * sp * r;
      const by = q.y - uy * sp * r;
      return `${q.x},${q.y} ${bx - uy * sp * 0.5},${by + ux * sp * 0.5} ${bx + uy * sp * 0.5},${by - ux * sp * 0.5}`;
    };
    const ende = o.spitze !== 'keine' ? { x: b.x - ux * sp * 0.7, y: b.y - uy * sp * 0.7 } : b;
    const anfang = o.spitze === 'beide' ? { x: a.x + ux * sp * 0.7, y: a.y + uy * sp * 0.7 } : a;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    return (
      <g key={o.id} data-id={entwurfModus ? undefined : o.id} className={'lw-pfeil' + (gewaehlt ? ' gewaehlt' : '')}>
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={Math.max(14 / sicht.k, o.staerke + 8)} />
        <line
          x1={anfang.x}
          y1={anfang.y}
          x2={ende.x}
          y2={ende.y}
          style={{ stroke: farbe }}
          strokeWidth={o.staerke}
          strokeLinecap="round"
          strokeDasharray={o.linie === 'strich' ? `${o.staerke * 4} ${o.staerke * 3}` : undefined}
        />
        {o.spitze !== 'keine' && <polygon points={spitze(b, 1)} style={{ fill: farbe }} />}
        {o.spitze === 'beide' && <polygon points={spitze(a, -1)} style={{ fill: farbe }} />}
        {bearbeitet === o.id ? (
          <foreignObject x={mx - 90} y={my - 16} width={180} height={32}>
            <input
              className="lw-pfeil-eingabe"
              autoFocus
              value={o.text ?? ''}
              placeholder="Beschriftung"
              onBlur={() => setBearbeitet(null)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === 'Escape') && setBearbeitet(null)}
              onChange={(e) => setzen([o.id], { text: e.target.value })}
            />
          </foreignObject>
        ) : (
          o.text && (
            <foreignObject x={mx - 120} y={my - 14} width={240} height={28} className="lw-ueberlauf">
              <div className="lw-pfeil-text">
                <span style={{ color: farbe }}>{o.text}</span>
              </div>
            </foreignObject>
          )
        )}
      </g>
    );
  };

  const zeichne = (o: Objekt, entwurfModus = false): ReactNode => {
    const gewaehlt = auswahl.includes(o.id);
    const dataId = entwurfModus ? undefined : o.id;
    const edit = bearbeitet === o.id;
    switch (o.art) {
      case 'pfeil':
        return pfeilZeichnen(o, gewaehlt, entwurfModus);
      case 'stift':
        return (
          <g key={o.id} data-id={dataId} transform={`translate(${o.x},${o.y})`} className="lw-stift">
            <path d={stiftPfad(o.punkte)} fill="none" stroke="transparent" strokeWidth={Math.max(12 / sicht.k, o.staerke + 8)} strokeLinecap="round" strokeLinejoin="round" />
            <path d={stiftPfad(o.punkte)} fill="none" style={{ stroke: farbeVon(o.farbe) }} strokeWidth={o.staerke} strokeLinecap="round" strokeLinejoin="round" />
          </g>
        );
      case 'rahmen':
        return (
          <g key={o.id} data-id={dataId} className="lw-rahmen">
            <rect x={o.x} y={o.y} width={o.b} height={o.h} rx={6} className="lw-rahmen-flaeche" style={{ stroke: farbeVon(o.farbe) }} />
            <rect x={o.x} y={o.y} width={o.b} height={o.h} rx={6} fill="none" stroke="transparent" strokeWidth={14 / sicht.k} className="lw-rahmen-rand" />
            <foreignObject x={o.x} y={o.y - 30} width={Math.max(o.b, 160)} height={28} className="lw-ueberlauf">
              {edit ? (
                <input
                  className="lw-rahmen-eingabe"
                  autoFocus
                  value={o.titel}
                  onFocus={(e) => e.currentTarget.select()}
                  onBlur={() => setBearbeitet(null)}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === 'Escape') && setBearbeitet(null)}
                  onChange={(e) => setzen([o.id], { titel: e.target.value })}
                />
              ) : (
                <div className="lw-rahmen-titel" style={{ color: farbeVon(o.farbe) }}>
                  {o.titel || 'Rahmen'}
                </div>
              )}
            </foreignObject>
          </g>
        );
      case 'form': {
        const stil = { stroke: farbeVon(o.farbe), fill: o.gefuellt ? farbeVon(o.farbe) : 'transparent', fillOpacity: o.gefuellt ? 0.18 : 1 };
        const s = o.staerke;
        const form =
          o.form === 'ellipse' ? (
            <ellipse cx={o.x + o.b / 2} cy={o.y + o.h / 2} rx={Math.max(1, o.b / 2 - s / 2)} ry={Math.max(1, o.h / 2 - s / 2)} style={stil} strokeWidth={s} />
          ) : o.form === 'raute' ? (
            <polygon
              points={`${o.x + o.b / 2},${o.y + s} ${o.x + o.b - s},${o.y + o.h / 2} ${o.x + o.b / 2},${o.y + o.h - s} ${o.x + s},${o.y + o.h / 2}`}
              style={stil}
              strokeWidth={s}
              strokeLinejoin="round"
            />
          ) : (
            <rect x={o.x + s / 2} y={o.y + s / 2} width={Math.max(1, o.b - s)} height={Math.max(1, o.h - s)} rx={6} style={stil} strokeWidth={s} />
          );
        return (
          <g key={o.id} data-id={dataId} className="lw-form">
            {form}
            {(edit || o.text) && (
              <foreignObject x={o.x} y={o.y} width={o.b} height={o.h}>
                {edit ? textFeld(o, 'lw-form-text', 'Text …') : <div className="lw-form-text">{o.text}</div>}
              </foreignObject>
            )}
          </g>
        );
      }
      case 'notiz':
        return (
          <foreignObject key={o.id} data-id={dataId} x={o.x} y={o.y} width={o.b} height={o.h}>
            <div className="lw-notiz" style={{ background: NOTIZ_FARBEN[o.farbe ?? 'gelb'] ?? o.farbe }}>
              {edit ? textFeld(o, 'lw-notiz-text', 'Notiz …') : o.text || <i className="lw-platzhalter">Doppelklick zum Schreiben</i>}
            </div>
          </foreignObject>
        );
      case 'text': {
        const stil = { fontSize: o.groesse, color: farbeVon(o.farbe) };
        return (
          <foreignObject key={o.id} data-id={dataId} x={o.x} y={o.y} width={o.b} height={o.h} className="lw-ueberlauf">
            {edit ? (
              textFeld(o, 'lw-text', 'Text …', stil)
            ) : (
              <div className="lw-text" style={stil}>
                {o.text || <i className="lw-platzhalter">Text</i>}
              </div>
            )}
          </foreignObject>
        );
      }
      case 'bild':
        return (
          <g key={o.id} data-id={dataId}>
            <image href={api.bildUrl(p.welt, o.datei)} x={o.x} y={o.y} width={o.b} height={o.h} preserveAspectRatio="none" className="lw-bild" />
          </g>
        );
      case 'karte': {
        const c = p.resolve(o.karte);
        const info = c ? typInfo(c.meta.typ) : undefined;
        return (
          <foreignObject key={o.id} data-id={dataId} x={o.x} y={o.y} width={o.b} height={o.h}>
            <div className={'lw-karte' + (c ? '' : ' fehlt')} title="Doppelklick: Karte öffnen">
              {c?.meta.bild && <img src={api.bildUrl(p.welt, c.meta.bild)} alt="" />}
              <div className="lw-karte-rumpf">
                <div className="lw-karte-kopf">
                  <span>{info?.icon ?? '📄'}</span>
                  <b>{c?.meta.titel ?? o.karte}</b>
                </div>
                <small>{c ? c.meta.untertyp || info?.label : 'Karte fehlt'}</small>
                {c && <p>{auszug(c.text)}</p>}
              </div>
            </div>
          </foreignObject>
        );
      }
    }
  };

  const auswahlEbene = () => {
    const s = 9 / sicht.k;
    const rand = 4 / sicht.k;
    const els = auswahl.map((id) => map.get(id)).filter(Boolean) as Objekt[];
    return (
      <g className="lw-auswahl-ebene">
        {els.map((o) => {
          if (o.art === 'pfeil') return null;
          const u = umriss(o, map);
          return <rect key={o.id} x={u.x - rand} y={u.y - rand} width={u.b + 2 * rand} height={u.h + 2 * rand} className="lw-auswahl-rand" />;
        })}
        {els.length === 1 && els[0].art === 'pfeil' && (() => {
          const { a, b } = pfeilPunkte(els[0], map);
          return (
            <>
              <circle cx={a.x} cy={a.y} r={s / 1.6} data-griff="von" className="lw-griff" />
              <circle cx={b.x} cy={b.y} r={s / 1.6} data-griff="zu" className="lw-griff" />
            </>
          );
        })()}
        {els.length === 1 && istKasten(els[0]) && !bearbeitet &&
          GRIFFE.map((g) => {
            const q = ecke(els[0] as Kasten, g);
            return <rect key={g} x={q.x - s / 2} y={q.y - s / 2} width={s} height={s} data-griff={g} className={'lw-griff g-' + g} />;
          })}
        {lasso && <rect x={lasso.x} y={lasso.y} width={lasso.b} height={lasso.h} className="lw-lasso" />}
      </g>
    );
  };

  const reihenfolge = [...objekte.filter((o) => o.art === 'rahmen'), ...objekte.filter((o) => o.art !== 'rahmen' && o.art !== 'pfeil'), ...objekte.filter((o) => o.art === 'pfeil')];
  const gewaehlt = auswahl.map((id) => map.get(id)).filter(Boolean) as Objekt[];
  const einzeln = gewaehlt.length === 1 ? gewaehlt[0] : undefined;
  const kannZurueck = verlauf.current.zurueck.length > 0;
  const kannVor = verlauf.current.vor.length > 0;
  const zeigtStiftOptionen = ['stift', 'pfeil', 'rechteck', 'ellipse', 'raute'].includes(werkzeug);

  return (
    <div className="werkzeug">
      <div className="werkzeug-kopf">
        <span className="typ-badge">🎨 Leinwand</span>
        <input className="werkzeug-titel" value={titel} onChange={(e) => setTitel(e.target.value)} />
        <span className={'speicher-status ' + status}>{statusText(status)}</span>
        <button className="gefahr" onClick={p.onLoeschen} title="Leinwand in den Papierkorb">
          🗑️
        </button>
      </div>

      <div className="werkzeug-rumpf" onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()} onDrop={ablegen}>
        <svg
          ref={flaeche}
          className={'lw-flaeche lw-w-' + (leertaste ? 'hand' : werkzeug)}
          onPointerDown={unten}
          onPointerMove={bewegen}
          onPointerUp={loslassen}
          onPointerCancel={loslassen}
        >
          <defs>
            <pattern id={musterId} width={24 * sicht.k} height={24 * sicht.k} patternUnits="userSpaceOnUse" x={sicht.x} y={sicht.y}>
              <circle cx={1} cy={1} r={1} className="lw-punkt" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill={`url(#${musterId})`} />
          <g transform={`translate(${sicht.x},${sicht.y}) scale(${sicht.k})`}>
            {reihenfolge.map((o) => zeichne(o))}
            {entwurf && <g className="lw-entwurf">{zeichne(entwurf, true)}</g>}
            {auswahlEbene()}
          </g>
        </svg>

        {objekte.length === 0 && !entwurf && (
          <div className="lw-leer">
            <p>Leere Leinwand</p>
            <p className="leise">
              Unten ein Werkzeug wählen – oder Bilder hineinziehen bzw. mit <kbd>Strg</kbd>+<kbd>V</kbd> einfügen.
            </p>
          </div>
        )}

        {zeigtStiftOptionen && (
          <div className="lw-stiftleiste">
            {STRICH_FARBEN.map((f) => (
              <button
                key={f}
                className={'lw-farbe' + (stiftFarbe === f ? ' aktiv' : '')}
                style={{ background: farbeVon(f) }}
                onClick={() => setStiftFarbe(f)}
                title="Farbe"
              />
            ))}
            {werkzeug === 'stift' && (
              <>
                <span className="trenner" />
                {[2, 3, 6, 12].map((s) => (
                  <button key={s} className={'lw-staerke' + (stiftStaerke === s ? ' aktiv' : '')} onClick={() => setStiftStaerke(s)} title={`Strichstärke ${s}`}>
                    <span style={{ width: s + 2, height: s + 2 }} />
                  </button>
                ))}
              </>
            )}
          </div>
        )}

        <div className="baum-werkzeuge lw-werkzeuge">
          {WERKZEUGE.map((x, i) => (
            <span key={x.w} className="lw-gruppe">
              {(i === 2 || i === 5) && <span className="trenner" />}
              <button className={werkzeug === x.w ? 'aktiv' : ''} onClick={() => setWerkzeug(x.w)} title={`${x.titel} (${x.taste.toUpperCase()})`}>
                {x.icon}
              </button>
            </span>
          ))}
          <button onClick={() => dateiWahl.current?.click()} title="Bild einfügen (I)">
            🖼️
          </button>
          <button onClick={() => setKartenWahl(true)} title="Karten-Kachel einfügen (K)">
            🃏
          </button>
          <span className="trenner" />
          <button onClick={() => springe('zurueck')} disabled={!kannZurueck} title="Rückgängig (Strg+Z)">
            ↶
          </button>
          <button onClick={() => springe('vor')} disabled={!kannVor} title="Wiederholen (Strg+Y)">
            ↷
          </button>
          <span className="trenner" />
          <button onClick={() => zoom(1 / 1.25)} title="Verkleinern">
            −
          </button>
          <span className="zoom-wert">{Math.round(sicht.k * 100)}%</span>
          <button onClick={() => zoom(1.25)} title="Vergrößern">
            +
          </button>
          <button onClick={einpassen} title="Alles zeigen">
            ⛶
          </button>
        </div>
        <input
          ref={dateiWahl}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            void bildEinfuegen([...(e.target.files ?? [])]);
            e.target.value = '';
          }}
        />

        {gewaehlt.length > 0 && !zug.current && (
          <aside className="baum-panel lw-panel">
            {einzeln ? (
              <EinzelPanel o={einzeln} setzen={(t) => setzen([einzeln.id], t)} cards={p.cards} resolve={p.resolve} onKarteOeffnen={p.onKarteOeffnen} onBearbeiten={() => setBearbeitet(einzeln.id)} />
            ) : (
              <>
                <h3>{gewaehlt.length} Objekte</h3>
                <div className="farbwahl lw-farbwahl">
                  {STRICH_FARBEN.map((f) => (
                    <button
                      key={f}
                      style={{ background: farbeVon(f) }}
                      onClick={() =>
                        setzen(
                          gewaehlt.filter((o) => o.art !== 'notiz' && o.art !== 'bild' && o.art !== 'karte').map((o) => o.id),
                          { farbe: f },
                        )
                      }
                      title="Strichfarbe für alle"
                    />
                  ))}
                </div>
              </>
            )}
            <div className="lw-knopfreihe">
              <button onClick={() => duplizieren()} title="Duplizieren (Strg+D)">
                ⧉ Duplizieren
              </button>
              <button onClick={() => ebene('vorne')} title="Nach vorne">
                ⤒
              </button>
              <button onClick={() => ebene('hinten')} title="Nach hinten">
                ⤓
              </button>
            </div>
            <button className="gefahr" onClick={entfernen}>
              Entfernen <small>(Entf)</small>
            </button>
          </aside>
        )}
      </div>

      {kartenWahl && (
        <KartenWahl
          cards={p.cards}
          onWaehlen={(name) => {
            karteEinfuegen(name);
            setKartenWahl(false);
          }}
          onSchliessen={() => setKartenWahl(false)}
        />
      )}
    </div>
  );
}

function EinzelPanel({
  o,
  setzen,
  cards,
  resolve,
  onKarteOeffnen,
  onBearbeiten,
}: {
  o: Objekt;
  setzen: (t: Partial<Objekt>) => void;
  cards: Card[];
  resolve: Resolve;
  onKarteOeffnen: (name: string) => void;
  onBearbeiten: () => void;
}) {
  const NAMEN: Record<Objekt['art'], string> = {
    stift: 'Linie',
    notiz: 'Notizzettel',
    text: 'Text',
    form: 'Form',
    rahmen: 'Rahmen',
    bild: 'Bild',
    karte: 'Karten-Kachel',
    pfeil: 'Pfeil',
  };
  const strichFarben = (
    <div className="farbwahl lw-farbwahl">
      {STRICH_FARBEN.map((f) => (
        <button key={f} style={{ background: farbeVon(f) }} className={(o.farbe ?? 'text') === f ? 'aktiv' : ''} onClick={() => setzen({ farbe: f })} title="Farbe" />
      ))}
    </div>
  );
  const staerke = 'staerke' in o && (
    <label>
      Strichstärke
      <input type="range" min={1} max={16} value={o.staerke} onChange={(e) => setzen({ staerke: Number(e.target.value) } as Partial<Objekt>)} />
    </label>
  );
  return (
    <>
      <h3>{NAMEN[o.art]}</h3>
      {o.art === 'notiz' && (
        <>
          <div className="farbwahl">
            {Object.entries(NOTIZ_FARBEN).map(([n, f]) => (
              <button key={n} style={{ background: f }} className={(o.farbe ?? 'gelb') === n ? 'aktiv' : ''} onClick={() => setzen({ farbe: n })} title={n} />
            ))}
          </div>
          <button onClick={onBearbeiten}>✎ Text bearbeiten</button>
        </>
      )}
      {o.art === 'text' && (
        <>
          {strichFarben}
          <label>
            Schriftgröße
            <select value={o.groesse} onChange={(e) => setzen({ groesse: Number(e.target.value) } as Partial<Objekt>)}>
              {[14, 16, 20, 28, 40, 64].map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </label>
          <button onClick={onBearbeiten}>✎ Text bearbeiten</button>
        </>
      )}
      {o.art === 'form' && (
        <>
          <div className="lw-knopfreihe">
            {FORMEN.map((f) => (
              <button key={f} className={o.form === f ? 'aktiv' : ''} onClick={() => setzen({ form: f } as Partial<Objekt>)} title={f}>
                {f === 'rechteck' ? '▭' : f === 'ellipse' ? '◯' : '◇'}
              </button>
            ))}
          </div>
          {strichFarben}
          <label className="mini-check">
            <input type="checkbox" checked={!!o.gefuellt} onChange={(e) => setzen({ gefuellt: e.target.checked } as Partial<Objekt>)} /> gefüllt
          </label>
          {staerke}
          <button onClick={onBearbeiten}>✎ Beschriftung</button>
        </>
      )}
      {o.art === 'stift' && (
        <>
          {strichFarben}
          {staerke}
        </>
      )}
      {o.art === 'pfeil' && (
        <>
          {strichFarben}
          {staerke}
          <label>
            Spitzen
            <select value={o.spitze} onChange={(e) => setzen({ spitze: e.target.value } as Partial<Objekt>)}>
              <option value="ende">am Ende</option>
              <option value="beide">an beiden Enden</option>
              <option value="keine">keine</option>
            </select>
          </label>
          <label>
            Linie
            <select value={o.linie} onChange={(e) => setzen({ linie: e.target.value } as Partial<Objekt>)}>
              <option value="voll">durchgezogen</option>
              <option value="strich">gestrichelt</option>
            </select>
          </label>
          <label>
            Beschriftung
            <input value={o.text ?? ''} onChange={(e) => setzen({ text: e.target.value || undefined } as Partial<Objekt>)} />
          </label>
          <p className="leise lw-hinweis">
            {o.von.id || o.zu.id ? 'Verbunden – folgt den Objekten.' : 'Enden auf ein Objekt ziehen, um es anzudocken.'}
          </p>
        </>
      )}
      {o.art === 'rahmen' && (
        <>
          <label>
            Titel
            <input value={o.titel} onChange={(e) => setzen({ titel: e.target.value } as Partial<Objekt>)} />
          </label>
          {strichFarben}
        </>
      )}
      {o.art === 'bild' && <p className="leise lw-hinweis">Ecken ziehen ändert die Größe (Seitenverhältnis bleibt).</p>}
      {o.art === 'karte' && (
        <>
          <label>
            Karte
            <input list="lw-karten" value={o.karte} onChange={(e) => setzen({ karte: e.target.value } as Partial<Objekt>)} />
          </label>
          <datalist id="lw-karten">
            {cards.map((c) => (
              <option key={c.id} value={c.meta.titel} />
            ))}
          </datalist>
          <button onClick={() => onKarteOeffnen(o.karte)}>{resolve(o.karte) ? 'Karte öffnen' : 'Karte anlegen'}</button>
        </>
      )}
    </>
  );
}

function KartenWahl({ cards, onWaehlen, onSchliessen }: { cards: Card[]; onWaehlen: (name: string) => void; onSchliessen: () => void }) {
  const dialogRef = useDialog(onSchliessen);
  const [suche, setSuche] = useState('');
  const q = suche.toLowerCase();
  const liste = cards
    .filter((c) => !q || c.meta.titel.toLowerCase().includes(q) || c.ordner.toLowerCase().includes(q) || (c.meta.aliase ?? []).some((a) => a.toLowerCase().includes(q)))
    .sort((a, b) => a.meta.titel.localeCompare(b.meta.titel, 'de'))
    .slice(0, 200);
  return (
    <div className="dialog-hintergrund" onClick={onSchliessen}>
      <div ref={dialogRef} className="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-kopf">
          <h2>Karte auf die Leinwand legen</h2>
          <button onClick={onSchliessen}>Abbrechen</button>
        </div>
        <input
          autoFocus
          type="search"
          className="voll"
          placeholder="Suchen …"
          value={suche}
          onChange={(e) => setSuche(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && liste[0] && onWaehlen(liste[0].meta.titel)}
        />
        <div className="personen-liste">
          {liste.map((c) => (
            <button key={c.id} className="dialog-eintrag" onClick={() => onWaehlen(c.meta.titel)}>
              <span className="icon">{typInfo(c.meta.typ).icon}</span>
              {c.meta.titel}
              <span className="leise"> · {c.ordner || 'ohne Ordner'}</span>
            </button>
          ))}
          {!liste.length && <p className="leise">Keine passenden Karten.</p>}
        </div>
      </div>
    </div>
  );
}
