// Führung (P34): hebt nacheinander Bereiche hervor und erklärt sie. Schritte und Texte stehen in fuehrung.ts.
// Arbeitsfläche (`ruhig` aus): Dialog über abgedunkelter Seite. Spieltisch (`ruhig`): kleine Karte am Rand, darunter läuft das Spiel
// weiter; sie verschwindet, solange ein Blatt, ein Feld oder ein Dialog offen ist.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode, RefObject } from 'react';
import type { Kasten, Schritt, SchrittZiel } from '../fuehrung';
import { SCHRITTE, geltenderSchritt, lageNeben } from '../fuehrung';
import type { Rolle } from '../hilfe';
import { FERTIG, hilfeMerken, hilfeStand } from '../hilfe';
import { useGrob } from '../mobil';
import { useDialog } from './Dialog';
import { tastenHalten } from './hilfeTasten';
import '../styles/hilfe.css';

const TAKT_MS = 200;
/** Offenes am Spieltisch, dem die Karte Platz macht */
const PAUSE = '[aria-modal="true"], .mobil-blatt, .wf-leiste, .mu-feld, .gk-feld-schwebe, .kontext-menue, .gk-w-zielen, .mobil-tastatur-offen';

type Fund = { el: Element; ziel: SchrittZiel; kasten: Kasten };

/** Erstes Ziel des Schritts, das wirklich zu sehen ist (oder in Sicht gescrollt werden darf) */
function finden(s: Schritt): Fund | null {
  for (const ziel of s.ziele)
    for (const el of document.querySelectorAll(`[data-hilfe="${ziel.ziel}"]`)) {
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4 || getComputedStyle(el).visibility === 'hidden') continue;
      // Figuren können aus dem Ausschnitt der Karte geschoben sein
      const rahmen = el.closest('.st-werkzeug')?.getBoundingClientRect() ?? { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
      const mx = r.left + r.width / 2;
      const my = r.top + r.height / 2;
      if (!ziel.rollen && (mx < rahmen.left || mx > rahmen.right || my < rahmen.top || my > rahmen.bottom)) continue;
      return { el, ziel, kasten: { x: r.left, y: r.top, b: r.width, h: r.height } };
    }
  return null;
}

/** Auf den sichtbaren Teil beschnitten, mit etwas Luft */
function ringKasten(k: Kasten): Kasten {
  const x = Math.max(3, k.x - 5);
  const y = Math.max(3, k.y - 5);
  return { x, y, b: Math.max(8, Math.min(innerWidth - 3, k.x + k.b + 5) - x), h: Math.max(8, Math.min(innerHeight - 3, k.y + k.h + 5) - y) };
}

type Sicht = { id: string; ziel: SchrittZiel; ring: Kasten; da: string[] };

export default function Fuehrung({ rolle, merken = true, onEnde }: { rolle: Rolle; /** Fortschritt auf dem Gerät merken */ merken?: boolean; onEnde: () => void }) {
  const ruhig = rolle === 'spieler';
  const alle = SCHRITTE[rolle];
  const grob = useGrob();
  const [wunsch, setWunsch] = useState(() => {
    const s = merken ? hilfeStand()[rolle] : undefined;
    return s && s !== FERTIG ? s : alle[0].id;
  });
  const [sicht, setSicht] = useState<Sicht | null>(null);
  const kartenRef = useRef<HTMLElement>(null);
  const [lage, setLage] = useState<{ x: number; y: number } | null>(null);

  // Die Ziele wandern (Fenster, Seitenleiste, Kartenausschnitt, Live-Änderungen): regelmäßig nachsehen statt jede Ursache zu kennen
  useEffect(() => {
    let gerollt = '';
    const messen = () => {
      if (ruhig && document.querySelector(PAUSE)) return setSicht(null);
      const da = alle.filter(finden).map((s) => s.id);
      const id = geltenderSchritt(alle, da, wunsch);
      let fund = id ? finden(alle.find((s) => s.id === id)!) : null;
      if (!id || !fund) return setSicht(null);
      if (fund.ziel.rollen && gerollt !== id) {
        gerollt = id;
        fund.el.scrollIntoView({ block: fund.kasten.h > innerHeight * 0.5 ? 'start' : 'center' });
        fund = finden(alle.find((s) => s.id === id)!) ?? fund;
      }
      const neu: Sicht = { id, ziel: fund.ziel, ring: ringKasten(fund.kasten), da };
      setSicht((alt) => (alt && JSON.stringify(alt) === JSON.stringify(neu) ? alt : neu));
    };
    messen();
    const uhr = window.setInterval(messen, TAKT_MS);
    window.addEventListener('resize', messen);
    window.addEventListener('scroll', messen, true);
    return () => {
      window.clearInterval(uhr);
      window.removeEventListener('resize', messen);
      window.removeEventListener('scroll', messen, true);
    };
  }, [alle, ruhig, wunsch]);

  // Nach jedem Zeichnen: Die Höhe der Erklärkarte hängt vom Text ab
  useLayoutEffect(() => {
    const el = kartenRef.current;
    if (!el || !sicht) return;
    const neu = lageNeben(sicht.ring, { b: el.offsetWidth, h: el.offsetHeight }, { b: innerWidth, h: innerHeight });
    if (neu.x !== lage?.x || neu.y !== lage.y) setLage(neu);
  });

  const ende = () => {
    if (merken) hilfeMerken({ [rolle]: FERTIG });
    onEnde();
    // Der Startknopf im Hilfe-Dialog oder in der Angebotszeile ist weg: Fokus auf „?“ statt an den Seitenanfang
    window.setTimeout(() => {
      if (document.activeElement === document.body) document.querySelector<HTMLElement>('[data-hilfe="hilfe"]')?.focus({ preventScroll: true });
    });
  };
  if (!sicht) return null;

  const schritt = alle.find((s) => s.id === sicht.id)!;
  const nr = sicht.da.indexOf(sicht.id);
  const letzter = nr === sicht.da.length - 1;
  const gehe = (d: 1 | -1) => {
    const id = sicht.da[nr + d];
    if (!id) return d > 0 ? ende() : undefined;
    if (merken) hilfeMerken({ [rolle]: id });
    setWunsch(id);
    // „Zurück“ verschwindet beim ersten Schritt: Fokus nicht verlieren
    if (d < 0 && nr === 1) kartenRef.current?.focus({ preventScroll: true });
  };
  const tasten = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      gehe(e.key === 'ArrowRight' ? 1 : -1);
    } else if (ruhig && e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      return ende();
    }
    tastenHalten(e);
  };

  const Rahmen = ruhig ? RandKarte : DialogKarte;
  return (
    <div className={'hi-fuehrung' + (ruhig ? ' ruhig' : '')}>
      <div className="hi-ring" aria-hidden="true" style={{ left: sicht.ring.x, top: sicht.ring.y, width: sicht.ring.b, height: sicht.ring.h }} />
      <Rahmen innen={kartenRef} onSchliessen={ende} onKeyDown={tasten} lage={lage}>
        <div className="hi-kopf">
          <small>
            Schritt {nr + 1} von {sicht.da.length}
          </small>
          <button type="button" className="hi-zu" onClick={ende} title="Führung beenden (Esc)" aria-label="Führung beenden">
            ✕
          </button>
        </div>
        <div aria-live="polite">
          <h2>{schritt.titel}</h2>
          <p>{sicht.ziel.text ?? (grob && schritt.finger ? schritt.finger : schritt.text)}</p>
          {ruhig && letzter && <p className="hi-klein">Unter „?“ oben findest du das wieder.</p>}
        </div>
        <div className="hi-knoepfe">
          {!letzter && (
            <button type="button" className="hi-ueberspringen" onClick={ende}>
              Überspringen
            </button>
          )}
          {nr > 0 && (
            <button type="button" onClick={() => gehe(-1)}>
              Zurück
            </button>
          )}
          <button type="button" key="weiter" className="primaer" onClick={() => gehe(1)}>
            {letzter ? 'Fertig' : 'Weiter'}
          </button>
        </div>
      </Rahmen>
    </div>
  );
}

interface RahmenProps {
  innen: RefObject<HTMLElement | null>;
  onSchliessen: () => void;
  onKeyDown: (e: KeyboardEvent) => void;
  lage: { x: number; y: number } | null;
  children: ReactNode;
}
const stil = (lage: RahmenProps['lage']) => (lage ? { left: lage.x, top: lage.y } : { opacity: 0 });

function DialogKarte({ innen, onSchliessen, onKeyDown, lage, children }: RahmenProps) {
  const ref = useDialog<HTMLElement>(onSchliessen, 'Führung');
  return (
    <section ref={(el) => void ((ref.current = el), (innen.current = el))} className="hi-karte" onKeyDown={onKeyDown} style={stil(lage)}>
      {children}
    </section>
  );
}

function RandKarte({ innen, onKeyDown, lage, children }: RahmenProps) {
  return (
    <section ref={innen} className="hi-karte" aria-label="Einführung" tabIndex={-1} onKeyDown={onKeyDown} style={stil(lage)}>
      {children}
    </section>
  );
}
