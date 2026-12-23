// Befehlspalette (P30, Strg+K): Karten und Werkzeuge öffnen, Befehle ausführen, im Text suchen. Durchsucht nur, was ihr übergeben
// wird – Spieltisch und Wiki geben ausschließlich für Spieler gefilterte Karten hinein. Suche: suche.ts, Befehle: befehle.ts.
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import type { Card, Dokument } from '../types';
import { DOK_ARTEN, typInfo } from '../types';
import type { TextTeil } from '../suche';
import { dokPasst, kartenSuchen, markieren, namenSuchen, suchWoerter } from '../suche';
import type { Befehl } from '../befehle';
import { useDialog } from './Dialog';
import '../styles/schreiben.css';

export interface PaletteProps {
  cards: Card[];
  dokumente?: Dokument[];
  befehle: Befehl[];
  /** Zuletzt Geöffnetes, für die leere Eingabe */
  zuletzt?: { art: 'karte' | 'dok'; id: string }[];
  /** Sicht der Spieler: ohne Spoilerinhalt und Verweisziele */
  spieler?: boolean;
  onKarte: (id: string, neuerTab: boolean) => void;
  onDok?: (id: string, neuerTab: boolean) => void;
  onSchliessen: () => void;
}

interface Zeile {
  id: string;
  icon: string;
  titel: TextTeil[];
  neben?: string;
  verborgen?: boolean;
  fund?: ReactNode;
  tastatur?: string;
  tu: (neuerTab: boolean) => void;
}

interface Gruppe {
  name: string;
  zeilen: Zeile[];
}

const MAX_NAMEN = 12;
const MAX_TEXT = 20;
const istMac = /Mac|iPhone|iPad/.test(navigator.userAgent);
export const PALETTE_TASTE = istMac ? '⌘K' : 'Strg+K';

const Teile = ({ teile }: { teile: TextTeil[] }) => <>{teile.map((t, i) => (t.treffer ? <mark key={i}>{t.text}</mark> : t.text))}</>;

export default function Befehlspalette(p: PaletteProps) {
  const dialogRef = useDialog(p.onSchliessen, 'Suchen und Befehle');
  const [eingabe, setEingabe] = useState('');
  const spaet = useDeferredValue(eingabe);
  const [aktiv, setAktiv] = useState(0);
  const kennung = useId();
  const listeRef = useRef<HTMLDivElement>(null);
  const { cards, dokumente = [], befehle, spieler = false, zuletzt = [] } = p;

  const gruppen = useMemo<Gruppe[]>(() => {
    const nurBefehle = spaet.trimStart().startsWith('>');
    const q = (nurBefehle ? spaet.trimStart().slice(1) : spaet).trim();
    const woerter = suchWoerter(q);
    const karte = (c: Card, titel: TextTeil[], neben: string, fund?: ReactNode): Zeile => ({
      id: 'k-' + c.id,
      icon: typInfo(c.meta.typ).icon,
      titel,
      neben,
      verborgen: !spieler && c.meta.verborgen === true,
      fund,
      tu: (tab) => p.onKarte(c.id, tab),
    });
    const artVon = (c: Card) => c.meta.untertyp || typInfo(c.meta.typ).label;
    const dok = (d: Dokument): Zeile => ({
      id: 'd-' + d.id,
      icon: DOK_ARTEN[d.art]?.icon ?? '📄',
      titel: markieren(d.titel, woerter),
      neben: DOK_ARTEN[d.art]?.label ?? '',
      verborgen: !spieler && d.verborgen === true,
      tu: (tab) => p.onDok?.(d.id, tab),
    });
    const befehl = (b: Befehl): Zeile => ({ id: 'b-' + b.id, icon: b.icon, titel: markieren(b.label, woerter), tastatur: b.tastatur, tu: () => b.tu() });

    const out: Gruppe[] = [];
    const dazu = (name: string, zeilen: Zeile[]) => zeilen.length && out.push({ name, zeilen });
    if (nurBefehle) dazu('Befehle', namenSuchen(befehle, q).map(befehl));
    else if (!q) {
      const zeilen = zuletzt.slice(0, 6).flatMap((z): Zeile[] => {
        if (z.art === 'karte') {
          const c = cards.find((x) => x.id === z.id);
          return c ? [karte(c, [{ text: c.meta.titel, treffer: false }], artVon(c))] : [];
        }
        const d = dokumente.find((x) => x.id === z.id);
        return d ? [dok(d)] : [];
      });
      dazu('Zuletzt geöffnet', zeilen);
      dazu('Befehle', befehle.map(befehl));
    } else {
      const treffer = kartenSuchen(cards, q, { spieler, max: 200 });
      const namen = treffer.filter((t) => !t.fund).slice(0, MAX_NAMEN);
      dazu('Karten', namen.map((t) => karte(t.card, t.titel, t.alias ? `auch: ${t.alias}` : artVon(t.card))));
      dazu('Werkzeuge', dokumente.filter((d) => dokPasst(d, q)).slice(0, MAX_NAMEN).map(dok));
      dazu('Befehle', namenSuchen(befehle, q).slice(0, 8).map(befehl));
      dazu(
        'Im Inhalt',
        treffer
          .filter((t) => t.fund)
          .slice(0, MAX_TEXT)
          .map((t) =>
            karte(
              t.card,
              t.titel,
              artVon(t.card),
              <>
                {t.fund!.gm && <span title="Abschnitt nur für die Spielleitung">🔒 </span>}
                {t.fund!.ort && <b>{t.fund!.ort}: </b>}
                <Teile teile={t.fund!.teile} />
              </>,
            ),
          ),
      );
    }
    return out;
  }, [spaet, cards, dokumente, befehle, zuletzt, spieler]); // eslint-disable-line react-hooks/exhaustive-deps

  const zeilen = gruppen.flatMap((g) => g.zeilen);
  const nr = Math.min(aktiv, zeilen.length - 1);
  const optId = (i: number) => `${kennung}-o${i}`;

  useEffect(() => setAktiv(0), [spaet]);
  useEffect(() => {
    // Beim ersten Eintrag ganz nach oben, damit auch die Gruppenüberschrift zu sehen ist
    if (nr <= 0) listeRef.current?.scrollTo(0, 0);
    else document.getElementById(optId(nr))?.scrollIntoView({ block: 'nearest' });
  }, [nr, spaet]); // eslint-disable-line react-hooks/exhaustive-deps

  const waehlen = (z: Zeile | undefined, neuerTab: boolean) => {
    if (!z) return;
    p.onSchliessen();
    z.tu(neuerTab);
  };

  // Sehr schnell getippt: Die Liste gehört noch zur vorigen Eingabe. Dann erst öffnen, wenn sie stimmt.
  const enterWartet = useRef<{ neuerTab: boolean } | null>(null);
  useEffect(() => {
    if (!enterWartet.current || spaet !== eingabe) return;
    const { neuerTab } = enterWartet.current;
    enterWartet.current = null;
    waehlen(zeilen[0], neuerTab);
  });

  // Am Handy nur so hoch, wie über der Bildschirmtastatur Platz ist
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const messen = () => dialogRef.current?.style.setProperty('--sicht-hoehe', `${Math.round(vv.height)}px`);
    messen();
    vv.addEventListener('resize', messen);
    return () => vv.removeEventListener('resize', messen);
  }, [dialogRef]);

  const tasten = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    const schritt = ({ ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 } as Record<string, number>)[e.key];
    if (schritt && zeilen.length) {
      e.preventDefault();
      const ziel = nr + schritt;
      setAktiv(Math.abs(schritt) === 1 ? (ziel + zeilen.length) % zeilen.length : Math.max(0, Math.min(zeilen.length - 1, ziel)));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (spaet === eingabe) waehlen(zeilen[nr], e.ctrlKey || e.metaKey);
      else enterWartet.current = { neuerTab: e.ctrlKey || e.metaKey };
    }
  };

  let lauf = -1;
  return (
    <div className="dialog-hintergrund palette-grund" onMouseDown={(e) => e.target === e.currentTarget && p.onSchliessen()}>
      <div ref={dialogRef} className="dialog palette">
        <div className="palette-kopf">
          <input
            autoFocus
            type="text"
            role="combobox"
            aria-expanded={zeilen.length > 0}
            aria-controls={kennung}
            aria-autocomplete="list"
            aria-activedescendant={nr >= 0 ? optId(nr) : undefined}
            aria-label={spieler ? 'Einträge und Seiten suchen' : 'Karten, Werkzeuge und Befehle suchen'}
            placeholder={spieler ? 'Eintrag oder Seite suchen …' : 'Karte, Werkzeug oder Befehl suchen …'}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="go"
            value={eingabe}
            onChange={(e) => setEingabe(e.target.value)}
            onKeyDown={tasten}
          />
          <button type="button" onClick={p.onSchliessen} title="Schließen (Esc)" aria-label="Schließen">
            ✕
          </button>
        </div>
        <div ref={listeRef} className="palette-liste" id={kennung} role="listbox" aria-label="Treffer">
          {gruppen.map((g, gi) => (
            <div key={g.name} role="group" aria-labelledby={`${kennung}-g${gi}`}>
              <div className="palette-gruppe" id={`${kennung}-g${gi}`} role="presentation">
                {g.name}
              </div>
              {g.zeilen.map((z) => {
                const i = ++lauf;
                return (
                  <div
                    key={z.id}
                    id={optId(i)}
                    role="option"
                    aria-selected={i === nr}
                    className={'palette-zeile' + (i === nr ? ' aktiv' : '')}
                    onMouseMove={() => i !== nr && setAktiv(i)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={(e) => waehlen(z, e.ctrlKey || e.metaKey)}
                  >
                    <span className="palette-icon" aria-hidden="true">
                      {z.icon}
                    </span>
                    <span className="palette-titel">
                      <Teile teile={z.titel} />
                      {z.verborgen && (
                        <span className="palette-geheim" title="Für Spieler verborgen" aria-label="für Spieler verborgen">
                          {' '}
                          ⦸
                        </span>
                      )}
                    </span>
                    {z.neben && <small>{z.neben}</small>}
                    {z.tastatur && <kbd>{z.tastatur}</kbd>}
                    {z.fund && <span className="palette-fund">{z.fund}</span>}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        {!zeilen.length && <p className="palette-leer">Nichts gefunden.</p>}
        <div className="nur-vorlesen" role="status">
          {spaet.trim() ? (zeilen.length ? `${zeilen.length} Treffer` : 'Nichts gefunden') : ''}
        </div>
        <p className="palette-fuss">
          <kbd>↑</kbd> <kbd>↓</kbd> wählen · <kbd>Enter</kbd> öffnen
          {!spieler && (
            <>
              {' '}
              · <kbd>{istMac ? '⌘' : 'Strg'}</kbd>+<kbd>Enter</kbd> neuer Tab · <kbd>&gt;</kbd> nur Befehle
            </>
          )}
        </p>
      </div>
    </div>
  );
}
