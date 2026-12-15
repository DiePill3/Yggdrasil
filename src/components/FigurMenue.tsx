// Figuren-Schnellmenü (P3): Rechtsklick auf eine Figur oder einen Gegner-Marker der Gefechtskarte.
// Oben die Kampf-Punkte aus P2 (in den Kampf nehmen …), dann TP mit ±-Eingabe (Daten der Kampfleiste),
// Zustände, Erschöpfung, Höhe und Haltung. Ohne `onMarken`/`onTp` nur zum Ansehen.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MenuePunkt } from './KontextMenue';
import type { KampfTeilnehmer } from '../kampf';
import { STUFEN_TEXT, tpAnteil } from '../kampf';
import { HALTUNGEN, HOEHE_GRENZE, MAX_ERSCHOEPFUNG } from '../marken.mjs';
import type { Haltung, Marken, MarkenAenderung, ZustandId } from '../marken.mjs';
import { ERSCHOEPFT, HALTUNG_INFO, ZUSTAENDE } from '../zustaende';
import { HOEHE_TEXT, ZustandIcon } from './FigurMarken';
import '../styles/arbeitsflaeche.css';
import '../styles/figurmenue.css';

interface Props {
  x: number;
  y: number;
  titel: string;
  /** Kampf-Punkte (Spielleitung) – wie im Kontextmenü von P2 */
  punkte: MenuePunkt[];
  /** Teilnehmer der Kampfleiste; fehlt = nicht im Kampf */
  tp?: Pick<KampfTeilnehmer, 'tp' | 'tpMax' | 'stufe'>;
  /** TP ändern („12“, „+5“, „-7“); fehlt = nur ansehen */
  onTp?: (eingabe: string) => void;
  marken: Marken;
  onMarken?: (a: MarkenAenderung) => void;
  onSchliessen: () => void;
}

export default function FigurMenue(p: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: p.x, y: p.y });
  const [tpText, setTpText] = useState('');
  const [hoeheText, setHoeheText] = useState<string | null>(null);
  const m = p.marken;
  const aendern = p.onMarken;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({ x: Math.max(4, Math.min(p.x, window.innerWidth - r.width - 4)), y: Math.max(4, Math.min(p.y, window.innerHeight - r.height - 4)) });
  }, [p.x, p.y]);

  const { onSchliessen } = p;
  useEffect(() => {
    const weg = (e: Event) => {
      if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return;
      onSchliessen();
    };
    const taste = (e: KeyboardEvent) => e.key === 'Escape' && onSchliessen();
    window.addEventListener('mousedown', weg, true);
    window.addEventListener('contextmenu', weg, true);
    window.addEventListener('keydown', taste);
    window.addEventListener('resize', onSchliessen);
    return () => {
      window.removeEventListener('mousedown', weg, true);
      window.removeEventListener('contextmenu', weg, true);
      window.removeEventListener('keydown', taste);
      window.removeEventListener('resize', onSchliessen);
    };
  }, [onSchliessen]);

  const zustaende = m.zustaende ?? [];
  const umschalten = (z: ZustandId) =>
    aendern?.({ zustaende: zustaende.includes(z) ? zustaende.filter((x) => x !== z) : [...zustaende, z] });
  const erschoepfung = m.erschoepfung ?? 0;
  const hoehe = m.hoehe ?? 0;
  const hoeheSetzen = (v: number) => {
    setHoeheText(null);
    if (!Number.isFinite(v)) return;
    const n = Math.round(Math.max(-HOEHE_GRENZE, Math.min(HOEHE_GRENZE, v)));
    if (n !== hoehe) aendern?.({ hoehe: n || null });
  };
  const anteil = p.tp ? tpAnteil(p.tp) : undefined;
  const tpAnwenden = () => {
    if (tpText.trim()) p.onTp?.(tpText);
    setTpText('');
  };

  return (
    <div ref={ref} className="kontext-menue fm-menue" role="dialog" aria-label={`Schnellmenü ${p.titel}`} style={{ left: pos.x, top: pos.y }} onContextMenu={(e) => e.preventDefault()}>
      <div className="kontext-kopf">{p.titel}</div>
      {p.punkte.map((x, i) =>
        'trenner' in x ? (
          <hr key={i} />
        ) : 'kopf' in x ? null : (
          <button
            key={i}
            className={x.gefahr ? 'gefahr' : undefined}
            disabled={x.aus}
            onClick={() => {
              onSchliessen();
              x.onClick();
            }}
          >
            <span className="kontext-icon">{x.icon ?? ''}</span>
            <span className="kontext-label">{x.label}</span>
          </button>
        ),
      )}
      {p.punkte.length > 0 && <hr />}

      {/* TP – Daten der Kampfleiste (P2) */}
      <div className="fm-zeile">
        <span className="fm-titel">TP</span>
        {p.tp && anteil !== undefined ? (
          <>
            <span className="fm-tp-balken" title={p.tp.stufe ? STUFEN_TEXT[p.tp.stufe] : undefined}>
              <i style={{ width: `${anteil * 100}%` }} className={anteil > 0.5 ? '' : anteil > 0 ? 'fm-mittel' : 'fm-null'} />
            </span>
            <span className="fm-tp-zahl">{p.tp.tp !== undefined ? `${p.tp.tp}${p.tp.tpMax ? ' / ' + p.tp.tpMax : ''}` : p.tp.stufe ? STUFEN_TEXT[p.tp.stufe] : ''}</span>
          </>
        ) : (
          <span className="fm-leise">{p.tp ? 'noch keine' : 'erst im Kampf'}</span>
        )}
      </div>
      {p.tp && p.onTp && (
        <form
          className="fm-zeile fm-tp-eingabe"
          onSubmit={(e) => {
            e.preventDefault();
            tpAnwenden();
          }}
        >
          <input
            value={tpText}
            onChange={(e) => setTpText(e.target.value)}
            placeholder="−7 Schaden · +5 Heilung · 12"
            aria-label="TP ändern"
            inputMode="numeric"
          />
          <button type="submit" disabled={!tpText.trim()}>
            OK
          </button>
        </form>
      )}

      {/* Zustände */}
      <div className="fm-titel fm-abschnitt">Zustände</div>
      <div className="fm-zustaende">
        {ZUSTAENDE.map((z) => {
          const an = zustaende.includes(z.id as ZustandId);
          return (
            <button key={z.id} className={'fm-z' + (an ? ' an' : '')} disabled={!aendern} onClick={() => umschalten(z.id as ZustandId)} title={`${z.name}: ${z.hinweis}`} aria-pressed={an}>
              <ZustandIcon z={z} groesse={20} />
              <span>{z.name}</span>
            </button>
          );
        })}
      </div>
      <div className="fm-zeile" title={ERSCHOEPFT.hinweis}>
        <ZustandIcon z={ERSCHOEPFT} groesse={20} zahl={erschoepfung || undefined} />
        <span className="fm-titel">Erschöpfung</span>
        <button className="fm-klein" disabled={!aendern || erschoepfung <= 0} onClick={() => aendern?.({ erschoepfung: erschoepfung - 1 || null })} aria-label="Erschöpfung senken">
          −
        </button>
        <b className="fm-wert">{erschoepfung || '–'}</b>
        <button className="fm-klein" disabled={!aendern || erschoepfung >= MAX_ERSCHOEPFUNG} onClick={() => aendern?.({ erschoepfung: erschoepfung + 1 })} aria-label="Erschöpfung erhöhen">
          +
        </button>
      </div>

      {/* Höhe */}
      <div className="fm-zeile">
        <span className="fm-titel">Höhe</span>
        <button className="fm-klein" disabled={!aendern} onClick={() => hoeheSetzen(hoehe - 5)} aria-label="5 ft tiefer">
          −5
        </button>
        <input
          className="fm-hoehe"
          type="number"
          step={5}
          disabled={!aendern}
          value={hoeheText ?? String(hoehe)}
          onChange={(e) => setHoeheText(e.target.value)}
          onBlur={() => hoeheText !== null && hoeheSetzen(Number(hoeheText))}
          onKeyDown={(e) => e.key === 'Enter' && hoeheText !== null && hoeheSetzen(Number(hoeheText))}
          aria-label="Höhe in ft"
        />
        <span className="fm-leise">ft</span>
        <button className="fm-klein" disabled={!aendern} onClick={() => hoeheSetzen(hoehe + 5)} aria-label="5 ft höher">
          +5
        </button>
        {!!hoehe && (
          <button className="fm-klein" disabled={!aendern} onClick={() => hoeheSetzen(0)} title={`${HOEHE_TEXT(hoehe)} – zurück auf den Boden`}>
            ✕
          </button>
        )}
      </div>

      {/* Haltung */}
      <div className="fm-zeile fm-haltung">
        <span className="fm-titel">Haltung</span>
        {([undefined, ...HALTUNGEN] as (Haltung | undefined)[]).map((h) => (
          <button
            key={h ?? 'keine'}
            className={'fm-h' + (m.haltung === h ? ' an' : '')}
            disabled={!aendern}
            onClick={() => aendern?.({ haltung: h ?? null })}
            style={h ? { borderColor: HALTUNG_INFO[h].farbe } : undefined}
            aria-pressed={m.haltung === h}
          >
            {h ? HALTUNG_INFO[h].name : 'keine'}
          </button>
        ))}
      </div>
    </div>
  );
}
