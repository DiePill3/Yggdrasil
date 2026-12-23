// Textfeld eines Abschnitts im Karteneditor (P30): wächst mit dem Inhalt, „/“ öffnet das Block-Menü, „@“ schlägt Karten vor.
// Wann die Menüs aufgehen, steht in schreiben.ts (geprüft mit `npm run pruefen:schreiben`).
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import type { Card } from '../types';
import { typInfo } from '../types';
import type { Ausloeser } from '../schreiben';
import { ausloeserFinden, kartenVorschlagen } from '../schreiben';
import { namenSuchen } from '../suche';
import { ersetzeImFeld, markenOrt } from '../textfeld';
import '../styles/schreiben.css';

export interface BlockEintrag {
  id: string;
  icon: string;
  label: string;
  worte?: string;
}

interface Props {
  value: string;
  label: string;
  placeholder?: string;
  onChange: (v: string) => void;
  /** Schreibmarke oder Markierung hat sich geändert */
  onAuswahl: (von: number, bis: number) => void;
  /** Gibt das Textfeld nach außen */
  feldRef: (el: HTMLTextAreaElement | null) => void;
  cards: Card[];
  resolve: (name: string) => Card | undefined;
  bloecke: BlockEintrag[];
  /** Block aus dem „/“-Menü gewählt; das getippte „/wort“ steht noch im Feld */
  onBlock: (id: string, a: Ausloeser) => void;
}

interface Punkt {
  id: string;
  icon: string;
  label: string;
  neben?: string;
  geheim?: boolean;
  tu: () => void;
}

export default function Schreibfeld(p: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const menueRef = useRef<HTMLDivElement>(null);
  const kennung = useId();
  const [auf, setAuf] = useState<Ausloeser | null>(null);
  const [aktiv, setAktiv] = useState(0);
  /** Mit Esc abgelehnt: an dieser Stelle nicht noch einmal aufgehen */
  const abgelehnt = useRef(-1);
  const { feldRef } = p;

  useEffect(() => {
    feldRef(ref.current);
    return () => feldRef(null);
  }, [feldRef]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = el.scrollHeight + 2 + 'px';
  }, [p.value]);

  const punkte = useMemo<Punkt[]>(() => {
    if (!auf) return [];
    if (auf.art === 'block') return namenSuchen(p.bloecke, auf.suche).map((b) => ({ id: b.id, icon: b.icon, label: b.label, tu: () => p.onBlock(b.id, auf) }));
    return kartenVorschlagen(p.cards, p.resolve, auf.suche).map((v) => ({
      id: v.card.id,
      icon: typInfo(v.card.meta.typ).icon,
      label: v.alias ?? v.card.meta.titel,
      neben: v.alias ? `→ ${v.card.meta.titel}` : v.card.meta.untertyp || typInfo(v.card.meta.typ).label,
      geheim: v.card.meta.verborgen === true,
      tu: () => ersetzeImFeld(ref.current!, { von: auf.von, bis: auf.von + 1 + auf.suche.length, text: v.link, marke: auf.von + v.link.length }),
    }));
  }, [auf, p.cards, p.bloecke]); // eslint-disable-line react-hooks/exhaustive-deps
  const offen = punkte.length > 0;
  const nr = Math.min(aktiv, punkte.length - 1);

  const pruefen = (el: HTMLTextAreaElement, darfOeffnen: boolean) => {
    const a = el.selectionStart === el.selectionEnd ? ausloeserFinden(el.value, el.selectionEnd) : null;
    if (!a) abgelehnt.current = -1;
    const zeigen = a && a.von !== abgelehnt.current && (darfOeffnen || auf?.von === a.von) ? a : null;
    if (zeigen?.von !== auf?.von || zeigen?.suche !== auf?.suche) {
      setAuf(zeigen);
      setAktiv(0);
    }
  };

  const geaendert = (e: ChangeEvent<HTMLTextAreaElement>) => {
    p.onChange(e.target.value);
    // Nur beim Tippen öffnen, nicht beim Einfügen aus der Zwischenablage oder bei Strg+Z
    const art = (e.nativeEvent as InputEvent).inputType ?? '';
    pruefen(e.target, art === 'insertText' || art === 'insertCompositionText');
  };

  const waehlen = (x: Punkt) => {
    setAuf(null);
    x.tu();
  };

  const tasten = (e: KeyboardEvent) => {
    if (!offen || e.nativeEvent.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') setAktiv((nr + (e.key === 'ArrowDown' ? 1 : -1) + punkte.length) % punkte.length);
    else if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey) waehlen(punkte[nr]);
    else if (e.key === 'Escape') {
      abgelehnt.current = auf!.von;
      setAuf(null);
    } else return;
    e.preventDefault();
    e.stopPropagation(); // Esc bräche sonst das Bearbeiten der ganzen Karte ab
  };

  // Menü an die Schreibmarke setzen; reicht der Platz unten nicht, geht es nach oben auf
  useLayoutEffect(() => {
    if (!offen) return;
    const setzen = () => {
      const el = ref.current;
      const m = menueRef.current;
      if (!el || !m || !auf) return;
      const ort = markenOrt(el, auf.von);
      const vv = window.visualViewport;
      const oben = vv?.offsetTop ?? 0;
      const unten = oben + (vv?.height ?? window.innerHeight);
      const platzUnten = unten - ort.unten - 12;
      const platzOben = ort.oben - oben - 12;
      const nachUnten = platzUnten >= Math.min(m.scrollHeight, 220) || platzUnten >= platzOben;
      m.style.maxHeight = `${Math.max(90, Math.min(320, nachUnten ? platzUnten : platzOben))}px`;
      m.style.left = `${Math.max(8, Math.min(ort.x, window.innerWidth - m.offsetWidth - 8))}px`;
      m.style.top = `${nachUnten ? ort.unten + 4 : ort.oben - m.offsetHeight - 4}px`;
    };
    setzen();
    window.addEventListener('scroll', setzen, true);
    window.addEventListener('resize', setzen);
    window.visualViewport?.addEventListener('resize', setzen);
    return () => {
      window.removeEventListener('scroll', setzen, true);
      window.removeEventListener('resize', setzen);
      window.visualViewport?.removeEventListener('resize', setzen);
    };
  }, [offen, auf, punkte.length]);
  useEffect(() => {
    if (offen) document.getElementById(`${kennung}-${nr}`)?.scrollIntoView({ block: 'nearest' });
  }, [offen, nr, kennung]);

  return (
    <>
      <textarea
        ref={ref}
        rows={3}
        value={p.value}
        placeholder={p.placeholder}
        aria-label={p.label}
        aria-autocomplete="list"
        aria-controls={offen ? kennung : undefined}
        aria-activedescendant={offen ? `${kennung}-${nr}` : undefined}
        onChange={geaendert}
        onSelect={(e) => {
          const el = e.currentTarget;
          p.onAuswahl(el.selectionStart, el.selectionEnd);
          if (auf) pruefen(el, false);
        }}
        onKeyDown={tasten}
        onBlur={() => setAuf(null)}
      />
      <span className="nur-vorlesen" role="status">
        {offen ? `${punkte.length} ${auf?.art === 'block' ? 'Blöcke' : 'Karten'} zur Auswahl, Pfeiltasten und Enter` : ''}
      </span>
      {offen &&
        createPortal(
          <div ref={menueRef} className="schreib-menue" id={kennung} role="listbox" aria-label={auf?.art === 'block' ? 'Block einfügen' : 'Karte verlinken'}>
            {punkte.map((x, i) => (
              <div
                key={x.id}
                id={`${kennung}-${i}`}
                role="option"
                aria-selected={i === nr}
                className={'schreib-punkt' + (i === nr ? ' aktiv' : '')}
                onMouseMove={() => i !== nr && setAktiv(i)}
                onMouseDown={(e) => e.preventDefault()} // Fokus bleibt im Text
                onClick={() => waehlen(x)}
              >
                <span aria-hidden="true">{x.icon}</span>
                <span className="schreib-name">
                  {x.label}
                  {x.geheim && (
                    <span className="palette-geheim" title="Für Spieler verborgen" aria-label="für Spieler verborgen">
                      {' '}
                      ⦸
                    </span>
                  )}
                </span>
                {x.neben && <small>{x.neben}</small>}
              </div>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
