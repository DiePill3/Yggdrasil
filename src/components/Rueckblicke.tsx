// Rückblicke gespielter Sitzungen (P7): als Buch am Spieltisch (Doppelseite, blättern per Klick, Pfeiltasten,
// Wischen) und als einfache Seitenfolge im Wiki und im statischen Export. Bekommt nur Karten, die schon nach
// sichtbarkeit.mjs gefiltert sind – also keine GM-Abschnitte und keine geplanten Sitzungen.
import { weltName } from '../ich';
import type { ComponentType, MouseEvent as MausEreignis, PointerEvent as ZeigerEreignis } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Card, Dokument } from '../types';
import { typInfo } from '../types';
import type { Resolve } from '../links';
import type { Sitzung } from '../sitzungen';
import { RUECKBLICK } from '../sitzungen';
import { zerlege } from '../abschnitte';
import { wikiMarkdown } from '../wiki';
import Bloecke from './Bloecke';
import type { VorschauProps } from './DokVorschau';
import { useSchmal } from './useSchmal';
import '../styles/sitzungen.css';

export interface SeitenProps {
  resolve: Resolve;
  href: (c: Card) => string;
  bildUrl: (datei: string) => string;
  dokumente?: Dokument[];
  Vorschau?: ComponentType<VorschauProps>;
  name?: (karte: string) => string | null;
}

const KeineVorschau = () => null;

/** Überschrift einer Sitzung: „Sitzung 3“ bzw. „3 · Der Turm“ */
export const sitzungsName = (s: Sitzung) => {
  const t = s.card.meta.titel;
  if (s.nummer === null) return t;
  return new RegExp(`^sitzung\\s*${s.nummer}$`, 'i').test(t.trim()) ? `Sitzung ${s.nummer}` : `${s.nummer} · ${t}`;
};

function Namen({ namen, resolve, href }: { namen: string[]; resolve: Resolve; href: (c: Card) => string }) {
  return (
    <span className="wk-chips">
      {namen.map((n) => {
        const c = resolve(n);
        return c ? (
          <a key={n} className="wk-chip wk-link" href={href(c)}>
            {typInfo(c.meta.typ).icon} {n}
          </a>
        ) : (
          <span key={n} className="wk-chip">
            {n}
          </span>
        );
      })}
    </span>
  );
}

/** Eine Sitzung im Lesemodus: Kopf mit Daten, darunter die sichtbaren Abschnitte (der Rückblick ohne Überschrift). */
export function SitzungsSeite({ s, resolve, href, bildUrl, dokumente, Vorschau, name }: SeitenProps & { s: Sitzung }) {
  const abschnitte = zerlege(s.card.text).filter((a) => a.text);
  // Namen, die nicht (mehr) als sichtbare Karte existieren, bleiben als Text – verborgene hat der Filter schon entfernt
  const anwesend = s.anwesend;
  const orte = s.orte;
  return (
    <article className="rb-sitzung">
      <header className="rb-kopf">
        {s.nummer !== null && <span className="rb-nummer">{s.nummer}</span>}
        <div>
          <h2>
            <a href={href(s.card)}>{s.card.meta.titel}</a>
          </h2>
          <div className="rb-daten">
            {s.datum && <span title="Gespielt am">📅 {s.datum}</span>}
            {s.spieldatum && <span title="Datum im Spiel">🕯️ {s.spieldatum}</span>}
          </div>
        </div>
      </header>
      {(anwesend.length > 0 || orte.length > 0) && (
        <dl className="rb-wer">
          {anwesend.length > 0 && (
            <div>
              <dt>Dabei</dt>
              <dd>
                <Namen namen={anwesend} resolve={resolve} href={href} />
              </dd>
            </div>
          )}
          {orte.length > 0 && (
            <div>
              <dt>Orte</dt>
              <dd>
                <Namen namen={orte} resolve={resolve} href={href} />
              </dd>
            </div>
          )}
        </dl>
      )}
      {abschnitte.length === 0 && <p className="wk-leise rb-leer">Zu dieser Sitzung gibt es noch keinen Rückblick.</p>}
      {abschnitte.map((ab, i) => (
        <section key={i} className="rb-abschnitt">
          {ab.titel && ab.titel !== RUECKBLICK && <h3>{ab.titel}</h3>}
          <Bloecke
            text={ab.text}
            html={(md) => wikiMarkdown(md, resolve, href)}
            textKlasse="wk-text"
            dok={(id) => dokumente?.find((x) => x.id === id)}
            bildUrl={bildUrl}
            Vorschau={Vorschau ?? KeineVorschau}
            name={name}
            verbergen={(d) => d.verborgen === true || !Vorschau}
          />
        </section>
      ))}
    </article>
  );
}

/** Inhaltsverzeichnis; `ziel` liefert je Sitzung einen Link (Export, Wiki) oder `waehlen` springt (Buch). */
function Inhalt({ liste, ziel, waehlen }: { liste: Sitzung[]; ziel?: (s: Sitzung) => string; waehlen?: (i: number) => void }) {
  return (
    <ol className="rb-inhalt">
      {liste.map((s, i) => (
        <li key={s.card.id}>
          <a
            href={ziel?.(s)}
            onClick={
              waehlen
                ? (e) => {
                    e.preventDefault();
                    waehlen(i);
                  }
                : undefined
            }
          >
            <span className="rb-inhalt-titel">{sitzungsName(s)}</span>
            <span className="rb-inhalt-punkte" />
            <span className="wk-leise">{s.datum || s.spieldatum}</span>
          </a>
        </li>
      ))}
    </ol>
  );
}

/** Anker einer Sitzung in der Seitenfolge */
export const rueckblickAnker = (s: Sitzung) => 'sitzung-' + s.card.id.replace(/[^\w-]+/g, '-');

/**
 * Einfache Seitenfolge (Wiki, statischer Export): Inhaltsverzeichnis, dann jede Sitzung untereinander.
 * Im Export führen die Einträge über Anker (#…) zur Sitzung; im Wiki (Adresse im Hash) scrollt ein Klick dorthin.
 */
export function RueckblickFolge({ liste, anker, ...p }: SeitenProps & { liste: Sitzung[]; anker?: boolean }) {
  return (
    <div className="rb-folge">
      <h1>📖 Rückblicke</h1>
      {liste.length === 0 ? (
        <p className="wk-leer">Noch keine gespielte Sitzung.</p>
      ) : (
        <>
          <Inhalt
            liste={liste}
            ziel={anker ? (s) => '#' + rueckblickAnker(s) : undefined}
            waehlen={anker ? undefined : (i) => document.getElementById(rueckblickAnker(liste[i]))?.scrollIntoView({ behavior: 'smooth' })}
          />
          {liste.map((s) => (
            <div key={s.card.id} id={rueckblickAnker(s)} className="rb-folge-seite">
              <SitzungsSeite s={s} {...p} />
            </div>
          ))}
        </>
      )}
    </div>
  );
}

type Blatt = { art: 'titel' } | { art: 'inhalt' } | { art: 'sitzung'; s: Sitzung };

/** Das Buch am Spieltisch: Doppelseite (schmal: eine Seite), blättern per Klick auf die Seite, Pfeiltasten oder Wischen. */
export default function Rueckblickbuch({ welt, liste, ...p }: SeitenProps & { welt: string; liste: Sitzung[] }) {
  const rahmen = useRef<HTMLDivElement>(null);
  const schmal = useSchmal(rahmen, 900);
  const pro = schmal ? 1 : 2;
  const blaetter: Blatt[] = [{ art: 'titel' }, { art: 'inhalt' }, ...liste.map((s) => ({ art: 'sitzung' as const, s }))];
  const [erste, setErste] = useState(0);
  const [richtung, setRichtung] = useState<'vor' | 'zurueck' | ''>('');
  // auf den Anfang eines Aufschlags bringen (nach Wechsel Doppel-/Einzelseite oder wenn Sitzungen wegfallen)
  const start = Math.min(Math.floor(erste / pro) * pro, Math.floor((blaetter.length - 1) / pro) * pro);

  const gehe = useCallback(
    (ziel: number) => {
      const neu = Math.max(0, Math.min(Math.floor((blaetter.length - 1) / pro) * pro, Math.floor(ziel / pro) * pro));
      if (neu === start) return;
      setRichtung(neu > start ? 'vor' : 'zurueck');
      setErste(neu);
    },
    [blaetter.length, pro, start],
  );
  const vor = useCallback(() => gehe(start + pro), [gehe, start, pro]);
  const zurueck = useCallback(() => gehe(start - pro), [gehe, start, pro]);

  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input, textarea, select, [contenteditable="true"]') || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') vor();
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') zurueck();
      else if (e.key === 'Home') gehe(0);
      else if (e.key === 'End') gehe(blaetter.length - 1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', taste);
    return () => window.removeEventListener('keydown', taste);
  }, [vor, zurueck, gehe, blaetter.length]);

  // Wischen: waagerechte Bewegung über 50 px, deutlich mehr quer als hoch
  const wisch = useRef<{ x: number; y: number } | null>(null);
  const runter = (e: ZeigerEreignis) => {
    if (e.pointerType !== 'mouse') wisch.current = { x: e.clientX, y: e.clientY };
  };
  const hoch = (e: ZeigerEreignis) => {
    const w = wisch.current;
    wisch.current = null;
    if (!w) return;
    const dx = e.clientX - w.x;
    const dy = e.clientY - w.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(dy)) (dx < 0 ? vor : zurueck)();
  };
  /** Klick auf die linke Seite blättert zurück, auf die rechte vor – nicht auf Links und Knöpfe. */
  const klick = (seite: number) => (e: MausEreignis) => {
    if ((e.target as HTMLElement).closest('a, button, input, summary, video, audio, .rb-kein-blaettern')) return;
    if (window.getSelection()?.toString()) return; // Text markiert
    if (pro === 1) vor();
    else (seite === 0 ? zurueck : vor)();
  };

  const seite = (b: Blatt | undefined, i: number) => {
    const nr = start + i;
    if (!b) return <div key={'leer' + i} className="rb-blatt rb-blatt-leer" />;
    return (
      <div key={nr} className={`rb-blatt ${i === 0 && pro === 2 ? 'rb-links' : 'rb-rechts'}`} onClick={klick(i)}>
        <div className="rb-blatt-inhalt">
          {b.art === 'titel' && (
            <div className="rb-titelblatt">
              <div className="rb-zier">❦</div>
              <h1>Rückblicke</h1>
              <p>{weltName(welt)}</p>
              <p className="wk-leise">
                {liste.length === 1 ? 'Eine Sitzung' : `${liste.length} Sitzungen`}
                {liste.length ? ` · ${liste[0].datum || ''}${liste.length > 1 && liste.at(-1)!.datum ? ' – ' + liste.at(-1)!.datum : ''}` : ''}
              </p>
              <p className="wk-leise rb-tipp">Blättern: Klick auf die Seite, ← → oder wischen</p>
            </div>
          )}
          {b.art === 'inhalt' && (
            <>
              <h2 className="rb-inhalt-kopf">Inhalt</h2>
              {liste.length ? <Inhalt liste={liste} waehlen={(k) => gehe(k + 2)} /> : <p className="wk-leise">Noch keine gespielte Sitzung.</p>}
            </>
          )}
          {b.art === 'sitzung' && <SitzungsSeite s={b.s} {...p} />}
        </div>
        <div className="rb-seitenzahl">{nr + 1}</div>
      </div>
    );
  };

  return (
    <div className="rb-buch-rahmen" ref={rahmen}>
      <div
        className={`rb-buch${pro === 1 ? ' rb-einzeln' : ''}`}
        onPointerDown={runter}
        onPointerUp={hoch}
        onPointerCancel={() => (wisch.current = null)}
      >
        <div key={start} className={`rb-aufschlag${richtung ? ' rb-' + richtung : ''}`}>
          {Array.from({ length: pro }, (_, i) => seite(blaetter[start + i], i))}
        </div>
      </div>
      <nav className="rb-leiste">
        <button className="st-knopf" onClick={zurueck} disabled={start === 0} aria-label="Zurückblättern">
          ‹ Zurück
        </button>
        <button className="st-knopf" onClick={() => gehe(1)} disabled={start <= 1 && start + pro > 1}>
          Inhalt
        </button>
        <span className="wk-leise">
          Seite {start + 1}
          {pro === 2 && start + 1 < blaetter.length ? `–${start + 2}` : ''} von {blaetter.length}
        </span>
        <button className="st-knopf" onClick={vor} disabled={start + pro >= blaetter.length} aria-label="Weiterblättern">
          Weiter ›
        </button>
      </nav>
    </div>
  );
}
