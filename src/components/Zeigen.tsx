// Zeigen und Herholen (P5) für Gefechtskarte, Kartenmaler und Bildkarte.
// Langer Klick (0,5 s ohne Bewegung) oder Alt+Klick setzt einen Ping, den alle mit derselben Karte sehen
// (pulsierender Ring in der Farbe des Absenders, mit Namen, nach 4 s weg). Liegt er außerhalb des eigenen
// Ausschnitts, zeigt ein Pfeil am Rand die Richtung; Klick darauf springt hin. Die Spielleitung holt mit
// Umschalt+langem Klick oder dem Knopf 📣 alle Spieleransichten auf diese Stelle und Zoomstufe.
// Alles ist flüchtig (POST …/zeigen, server/zeigen.mjs) – der Server prüft Rechte, Namen und Farbe.
// Abgrenzung: Langer Klick nur im Hand-/Auswahlwerkzeug und nur, solange der Zeiger ruht – Ziehen und Malen
// bleiben unberührt; öffnet der Browser bei langem Fingerdruck ein Kontextmenü (Schnellmenü P3), gewinnt das.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent, RefObject } from 'react';
import { api } from '../api';
import { useLive } from '../live';
import '../styles/ping.css';

export type ZeigenSicht = { x: number; y: number; k: number };
type Ping = { n: number; x: number; y: number; wer: string; farbe: string; hier?: boolean };

/** Wie lange ein Ping sichtbar bleibt */
const DAUER_MS = 5000;
/** Ab wann ein ruhender Druck als „lang“ gilt */
const LANG_MS = 500;
/** So weit darf der Zeiger wackeln, ohne dass es als Ziehen zählt */
const RUHE_PX = 6;
/** Eigene Pings höchstens so oft (der Server drosselt zusätzlich) */
const ABSTAND_MS = 350;
const MAX_PINGS = 12;

// Herholen auf eine Karte, die erst noch geöffnet wird (Spieltisch springt hin, die Karte holt es sich beim Laden)
let vorgemerkt: { dok: string; x: number; y: number; k: number; t: number } | null = null;
export function herholenVormerken(e: { dok?: string; x?: number; y?: number; k?: number }) {
  if (e.dok && typeof e.x === 'number' && typeof e.y === 'number' && typeof e.k === 'number')
    vorgemerkt = { dok: e.dok, x: e.x, y: e.y, k: e.k, t: Date.now() };
}

let zaehler = 0;

export function useZeigen({
  welt,
  dok,
  sicht,
  setSicht,
  flaeche,
  darfLang,
  dm,
  aus = false,
}: {
  welt: string;
  dok: string;
  sicht: ZeigenSicht;
  setSicht: (s: ZeigenSicht) => void;
  /** Element, dessen linke obere Ecke der Ursprung von `sicht` ist */
  flaeche: RefObject<Element | null>;
  /** Langer Klick / Alt+Klick im aktuellen Werkzeug erlaubt (Hand, Auswahl) */
  darfLang: boolean;
  /** Spielleitung im Editor: Knopf und Umschalt+langer Klick holen alle her */
  dm: boolean;
  aus?: boolean;
}) {
  const [pings, setPings] = useState<Ping[]>([]);
  const [masse, setMasse] = useState({ w: 0, h: 0 });
  const sichtRef = useRef(sicht);
  sichtRef.current = sicht;
  const eigeneFarbe = useRef<string | null>(null);
  const zuletzt = useRef(0);

  useEffect(() => {
    const el = flaeche.current;
    if (!el) return;
    const messen = () => {
      const r = el.getBoundingClientRect();
      setMasse((m) => (m.w === r.width && m.h === r.height ? m : { w: r.width, h: r.height }));
    };
    messen();
    const ro = new ResizeObserver(messen);
    ro.observe(el);
    return () => ro.disconnect();
  }, [flaeche]);

  const hinzu = useCallback((p: Omit<Ping, 'n'>) => {
    const n = ++zaehler;
    setPings((alt) => [...alt.slice(-(MAX_PINGS - 1)), { ...p, n }]);
    window.setTimeout(() => setPings((alt) => alt.filter((x) => x.n !== n)), DAUER_MS);
  }, []);

  /** Ausschnitt so legen, dass die Weltstelle (x, y) in der Mitte liegt */
  const springen = useCallback(
    (x: number, y: number, k: number) => {
      const r = flaeche.current?.getBoundingClientRect();
      if (!r) return;
      const kk = Math.min(6, Math.max(0.08, k));
      setSicht({ k: kk, x: r.width / 2 - x * kk, y: r.height / 2 - y * kk });
    },
    [flaeche, setSicht],
  );

  // Vorgemerktes Herholen beim Öffnen der Karte (nach dem ersten Einpassen)
  useEffect(() => {
    const v = vorgemerkt;
    if (!v || v.dok !== dok || Date.now() - v.t > 15000) return;
    // Erst im verzögerten Schritt verbrauchen (StrictMode räumt den ersten Effektlauf gleich wieder ab)
    const uhr = window.setTimeout(() => {
      if (vorgemerkt !== v) return;
      vorgemerkt = null;
      springen(v.x, v.y, v.k);
      hinzu({ x: v.x, y: v.y, wer: 'Spielleitung: hierher', farbe: '#e0a422', hier: true });
    }, 60);
    return () => window.clearTimeout(uhr);
  }, [dok, springen, hinzu]);

  useLive(welt, (e) => {
    if (aus || e.dok !== dok || typeof e.x !== 'number' || typeof e.y !== 'number') return;
    if (e.art === 'zeigen') hinzu({ x: e.x, y: e.y, wer: e.wer ?? '?', farbe: e.farbe ?? '#e0a422' });
    else if (e.art === 'herholen' && typeof e.k === 'number') {
      springen(e.x, e.y, e.k);
      hinzu({ x: e.x, y: e.y, wer: (e.wer ?? 'Spielleitung') + ': hierher', farbe: e.farbe ?? '#e0a422', hier: true });
    }
  });

  const senden = useCallback(
    (art: 'ping' | 'herholen', x: number, y: number) => {
      const jetzt = Date.now();
      if (art === 'ping' && jetzt - zuletzt.current < ABSTAND_MS) return;
      zuletzt.current = jetzt;
      const k = sichtRef.current.k;
      api
        .zeigen(welt, { art, dok, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, ...(art === 'herholen' ? { k } : {}) })
        .then((r) => {
          eigeneFarbe.current = r.farbe;
          hinzu(
            art === 'ping'
              ? { x, y, wer: r.wer, farbe: r.farbe }
              : { x, y, wer: `Alle hierher · ${r.erreicht} ${r.erreicht === 1 ? 'Ansicht' : 'Ansichten'}`, farbe: r.farbe, hier: true },
          );
        })
        .catch(() => {
          /* gedrosselt oder nicht erlaubt: kein Ping */
        });
    },
    [welt, dok, hinzu],
  );

  const weltVon = (cx: number, cy: number) => {
    const r = flaeche.current!.getBoundingClientRect();
    const s = sichtRef.current;
    return { x: (cx - r.left - s.x) / s.k, y: (cy - r.top - s.y) / s.k };
  };

  /** Alle Spieleransichten auf die Mitte des eigenen Ausschnitts holen (Knopf) */
  const herholen = () => {
    const r = flaeche.current?.getBoundingClientRect();
    if (!r) return;
    const p = weltVon(r.left + r.width / 2, r.top + r.height / 2);
    senden('herholen', p.x, p.y);
  };

  // ---------- Langer Klick / Alt+Klick ----------
  const druck = useRef<{ id: number; cx: number; cy: number; alt: boolean; uhr: number; fertig: boolean } | null>(null);
  const abbrechen = () => {
    if (druck.current) window.clearTimeout(druck.current.uhr);
    druck.current = null;
  };
  useEffect(() => abbrechen, []);
  const ausloesen = (cx: number, cy: number, umschalt: boolean) => {
    if (!flaeche.current) return;
    const p = weltVon(cx, cy);
    senden(umschalt && dm ? 'herholen' : 'ping', p.x, p.y);
  };
  const handler = {
    onPointerDownCapture: (e: ReactPointerEvent) => {
      abbrechen();
      // Finger: den langen Druck wertet die Karte selbst aus (KartenTouch, P19: Figur = Schnellmenü, frei = Ping)
      if (aus || !darfLang || e.button !== 0 || e.ctrlKey || e.metaKey || e.pointerType === 'touch') return;
      // Bedienelemente auf der Fläche (Leisten, Pfeile) nicht
      if ((e.target as Element).closest?.('button, input, select, textarea, .zg-pfeil')) return;
      const d = { id: e.pointerId, cx: e.clientX, cy: e.clientY, alt: e.altKey, uhr: 0, fertig: false };
      if (!e.altKey) {
        const umschalt = e.shiftKey;
        d.uhr = window.setTimeout(() => {
          d.fertig = true;
          ausloesen(d.cx, d.cy, umschalt);
        }, LANG_MS);
      }
      druck.current = d;
    },
    onPointerMoveCapture: (e: ReactPointerEvent) => {
      const d = druck.current;
      if (d && d.id === e.pointerId && Math.hypot(e.clientX - d.cx, e.clientY - d.cy) > RUHE_PX) abbrechen();
    },
    onPointerUpCapture: (e: ReactPointerEvent) => {
      const d = druck.current;
      if (!d || d.id !== e.pointerId) return;
      if (d.alt && !d.fertig) ausloesen(d.cx, d.cy, false);
      abbrechen();
    },
    onPointerCancelCapture: abbrechen,
    onContextMenuCapture: abbrechen,
  };

  // ---------- Zeichnen (Bildschirmkoordinaten der Fläche) ----------
  const { w, h } = masse;
  const ebene = (
    <g className="zg-ebene">
      {pings.map((p) => {
        const sx = p.x * sicht.k + sicht.x;
        const sy = p.y * sicht.k + sicht.y;
        const stil = { '--zg-farbe': p.farbe } as CSSProperties;
        if (!w || (sx >= 0 && sx <= w && sy >= 0 && sy <= h))
          return (
            <g key={p.n} className={'zg-ping' + (p.hier ? ' zg-hier' : '')} transform={`translate(${sx},${sy})`} style={stil} pointerEvents="none">
              <circle className="zg-welle" r={26} />
              <circle className="zg-welle zg-welle-2" r={26} />
              <circle className="zg-kern" r={6} />
              <text className="zg-name" y={-34} textAnchor="middle">
                {p.wer}
              </text>
            </g>
          );
        // Außerhalb: Pfeil am Rand in Richtung des Pings
        const dx = sx - w / 2;
        const dy = sy - h / 2;
        const rand = 30;
        const t = Math.min(Math.abs(dx) > 0 ? (w / 2 - rand) / Math.abs(dx) : Infinity, Math.abs(dy) > 0 ? (h / 2 - rand) / Math.abs(dy) : Infinity);
        const ax = w / 2 + dx * t;
        const ay = h / 2 + dy * t;
        const grad = (Math.atan2(dy, dx) * 180) / Math.PI;
        // Name innen neben dem Pfeil: rechts am Rand linksbündig davor, links dahinter, oben/unten darunter/darüber
        const cos = Math.cos((grad * Math.PI) / 180);
        const sin = Math.sin((grad * Math.PI) / 180);
        const anker = cos > 0.6 ? 'end' : cos < -0.6 ? 'start' : 'middle';
        const tx = anker === 'end' ? ax - 24 : anker === 'start' ? ax + 24 : Math.max(60, Math.min(w - 60, ax));
        const ty = anker === 'middle' ? ay - sin * 32 + 4 : ay + 4;
        return (
          <g
            key={p.n}
            className={'zg-pfeil' + (p.hier ? ' zg-hier' : '')}
            style={stil}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              springen(p.x, p.y, sicht.k);
            }}
          >
            <title>{`${p.wer} – hierhin springen`}</title>
            <g transform={`translate(${ax},${ay}) rotate(${grad})`}>
              <circle className="zg-pfeil-grund" r={17} />
              <path className="zg-pfeil-spitze" d="M12 0 L-7 -9 L-3 0 L-7 9 Z" />
            </g>
            <text className="zg-name" x={tx} y={ty} textAnchor={anker}>
              {p.wer}
            </text>
          </g>
        );
      })}
    </g>
  );

  const knopf = dm ? (
    <button
      className="zg-knopf"
      onClick={herholen}
      title="Alle hierher: alle Spieleransichten springen auf die Mitte dieses Ausschnitts und diese Zoomstufe (Umschalt + langer Klick: auf eine bestimmte Stelle)"
    >
      📣 Alle hierher
    </button>
  ) : null;

  /** Ping an einer Bildschirmstelle (langer Fingerdruck, P19) */
  const ping = (cx: number, cy: number) => {
    if (!aus) ausloesen(cx, cy, false);
  };
  return { handler, ebene, knopf, herholen, pings, ping };
}
