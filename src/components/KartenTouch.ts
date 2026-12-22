// Touch-Gesten für Kartenflächen (P19), zuerst die Gefechtskarte. Hängt sich als Capture-Handler vor die
// vorhandenen Zeiger-Handler der Fläche und lässt Maus und Stift unberührt.
//
// Festlegung (dokumentiert in docs/TECHNIK.md):
// - ein Finger: wie die Maus – auf der eigenen Figur ziehen = Figur ziehen, sonst Karte verschieben bzw. Werkzeug
// - zwei Finger: Zoomen und Verschieben; die angefangene Ein-Finger-Aktion wird abgebrochen
//   (eine schon bewegte Figur wird dort abgelegt, wo sie gerade steht)
// - langer Druck (0,5 s ruhig): auf Figur/Gegner = Schnellmenü, auf freiem Feld = Ping (P5);
//   im Lineal = Wegpunkt, im Zielmodus = wie Rechtsklick
// - Doppeltipp: Tür bzw. Mauer wie Doppelklick, sonst auf die Stelle zoomen (ab 300 % ganze Karte)
// Das Kontextmenü des Browsers bei langem Fingerdruck wird unterdrückt.
import { useEffect, useRef } from 'react';
import type { Dispatch, PointerEvent as ReactPointerEvent, RefObject, SetStateAction, SyntheticEvent } from 'react';

export type TouchSicht = { x: number; y: number; k: number };

const LANG_MS = 500;
const RUHE_PX = 9;
const TIPP_MS = 300;
const DOPPEL_MS = 330;
const DOPPEL_PX = 32;

type Punkt = { x: number; y: number };

export function useKartenTouch(o: {
  flaeche: RefObject<Element | null>;
  setSicht: Dispatch<SetStateAction<TouchSicht>>;
  /** Laufende Ein-Finger-Aktion verwerfen bzw. abschließen (zweiter Finger, langer Druck, Doppeltipp) */
  abbrechen: () => void;
  langDruck: (cx: number, cy: number) => void;
  /** true = verarbeitet (dann bekommt die Fläche das Loslassen nicht mehr) */
  doppelTipp: (cx: number, cy: number) => boolean;
  min?: number;
  max?: number;
}) {
  const aktuell = useRef(o);
  aktuell.current = o;
  const finger = useRef(new Map<number, Punkt>());
  const geste = useRef<{ d: number; m: Punkt } | null>(null);
  const eins = useRef<{ id: number; x: number; y: number; t: number; bewegt: boolean; uhr: number; lang: boolean } | null>(null);
  const tipp = useRef<{ t: number; x: number; y: number } | null>(null);
  const zuletzt = useRef(0);

  const uhrWeg = () => {
    if (eins.current) window.clearTimeout(eins.current.uhr);
  };
  useEffect(() => uhrWeg, []);

  const relativ = (p: Punkt): Punkt => {
    const r = aktuell.current.flaeche.current?.getBoundingClientRect();
    return { x: p.x - (r?.left ?? 0), y: p.y - (r?.top ?? 0) };
  };
  const zweiMessen = () => {
    const [a, b] = [...finger.current.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, m: relativ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }) };
  };

  const istTouch = (e: ReactPointerEvent) => e.pointerType === 'touch';
  const halt = (e: SyntheticEvent) => e.stopPropagation();

  const handler = {
    onPointerDownCapture: (e: ReactPointerEvent) => {
      if (!istTouch(e)) return;
      zuletzt.current = Date.now();
      if ((e.target as Element).closest?.('button, input, select, textarea, .zg-pfeil')) return;
      finger.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (finger.current.size === 1) {
        const d = { id: e.pointerId, x: e.clientX, y: e.clientY, t: Date.now(), bewegt: false, uhr: 0, lang: false };
        d.uhr = window.setTimeout(() => {
          if (eins.current !== d || d.bewegt || finger.current.size !== 1) return;
          d.lang = true;
          tipp.current = null;
          aktuell.current.abbrechen();
          navigator.vibrate?.(12);
          aktuell.current.langDruck(d.x, d.y);
        }, LANG_MS);
        eins.current = d;
        return;
      }
      // Zweiter Finger: Zwei-Finger-Geste statt Ein-Finger-Aktion
      uhrWeg();
      if (!geste.current) aktuell.current.abbrechen();
      eins.current = null;
      tipp.current = null;
      if (finger.current.size === 2) geste.current = zweiMessen();
      halt(e);
    },
    onPointerMoveCapture: (e: ReactPointerEvent) => {
      if (!istTouch(e) || !finger.current.has(e.pointerId)) return;
      finger.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const d = eins.current;
      if (d && d.id === e.pointerId && !d.bewegt && Math.hypot(e.clientX - d.x, e.clientY - d.y) > RUHE_PX) {
        d.bewegt = true;
        uhrWeg();
      }
      if (d?.lang) return halt(e);
      const g = geste.current;
      if (!g) return;
      halt(e);
      if (finger.current.size < 2) return;
      const neu = zweiMessen();
      const { min = 0.08, max = 6 } = aktuell.current;
      aktuell.current.setSicht((s) => {
        const k = Math.min(max, Math.max(min, (s.k * neu.d) / g.d));
        const f = k / s.k;
        return { k, x: neu.m.x - (g.m.x - s.x) * f, y: neu.m.y - (g.m.y - s.y) * f };
      });
      geste.current = neu;
    },
    onPointerUpCapture: (e: ReactPointerEvent) => {
      if (!istTouch(e)) return;
      zuletzt.current = Date.now();
      const hatte = finger.current.delete(e.pointerId);
      if (geste.current) {
        if (hatte) halt(e);
        // Ein Finger bleibt: er bewegt nichts mehr, bis alle Finger weg sind oder ein zweiter dazukommt
        const rest = finger.current.size;
        geste.current = rest >= 2 ? zweiMessen() : rest === 1 ? geste.current : null;
        return;
      }
      const d = eins.current;
      if (!d || d.id !== e.pointerId) return;
      uhrWeg();
      eins.current = null;
      if (d.lang) return halt(e);
      const jetzt = Date.now();
      if (d.bewegt || jetzt - d.t > TIPP_MS) {
        tipp.current = null;
        return;
      }
      const t = tipp.current;
      if (t && jetzt - t.t < DOPPEL_MS && Math.hypot(t.x - e.clientX, t.y - e.clientY) < DOPPEL_PX) {
        tipp.current = null;
        if (aktuell.current.doppelTipp(e.clientX, e.clientY)) {
          aktuell.current.abbrechen();
          halt(e);
        }
        return;
      }
      tipp.current = { t: jetzt, x: e.clientX, y: e.clientY };
    },
    onPointerCancelCapture: (e: ReactPointerEvent) => {
      if (!istTouch(e)) return;
      finger.current.delete(e.pointerId);
      if (!finger.current.size) geste.current = null;
      if (eins.current?.id === e.pointerId) {
        uhrWeg();
        eins.current = null;
      }
    },
    /** Langer Fingerdruck öffnet sonst das Kontextmenü des Browsers (und unser Rechtsklick-Menü doppelt) */
    onContextMenuCapture: (e: SyntheticEvent) => {
      if (finger.current.size || Date.now() - zuletzt.current < 1500) {
        e.preventDefault();
        halt(e);
      }
    },
  };

  /** Kam die letzte Eingabe gerade vom Finger? (nativer Doppelklick nach Doppeltipp nicht doppelt auswerten) */
  const kuerzlich = () => Date.now() - zuletzt.current < 1000;
  return { handler, kuerzlich };
}

type Handler = Partial<Record<string, (e: never) => void>>;
/** Zwei Sätze Ereignis-Handler auf einem Element zusammenführen (erst a, dann b) */
export function handlerVerbinden<A extends Handler, B extends Handler>(a: A, b: B): A & B {
  const aus: Record<string, (e: never) => void> = { ...(a as Record<string, (e: never) => void>) };
  for (const [k, f] of Object.entries(b as Record<string, (e: never) => void>)) {
    const vorher = aus[k];
    aus[k] = vorher ? (e: never) => (vorher(e), f(e)) : f;
  }
  return aus as A & B;
}
