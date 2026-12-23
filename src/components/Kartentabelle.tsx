// Karten eines Typs als Tabelle (P30): Spalten wählen, sortieren, filtern, mehrere gemeinsam ändern. Rechnen: tabelle.ts.
import { useDeferredValue, useMemo, useState } from 'react';
import type { Card, Typ } from '../types';
import { TYPEN, typInfo } from '../types';
import { ladeSpalten, merkeSpalten } from '../arbeitsflaeche';
import type { Filter } from '../tabelle';
import { LEER, filtern, sortieren, spaltenFuer, spaltenVorgabe, werte } from '../tabelle';
import KartenAendern from './KartenAendern';
import '../styles/schreiben.css';

interface Props {
  welt: string;
  typ: string;
  cards: Card[];
  onTyp: (typ: Typ) => void;
  onOeffnen: (id: string, neuerTab: boolean) => void;
  onVerlauf: (c: Card) => void;
  /** Karten wurden geändert; enthält neue Kennungen, falls sich welche geändert haben */
  onGeaendert: (umbenannt: Map<string, string>) => Promise<void>;
}

/** So viele Zeilen auf einmal; mehr auf Knopfdruck, damit große Welten flüssig bleiben */
const SEITE = 200;
/** Bis so viele verschiedene Werte gibt es eine Auswahlliste statt eines Suchfelds */
const LISTE_MAX = 25;

export default function Kartentabelle(p: Props) {
  const karten = useMemo(() => p.cards.filter((c) => c.meta.typ === p.typ), [p.cards, p.typ]);
  const alle = useMemo(() => spaltenFuer(karten), [karten]);
  const [gewaehlt, setGewaehlt] = useState<string[] | null>(() => ladeSpalten(p.welt, p.typ));
  const [suche, setSuche] = useState('');
  const spaet = useDeferredValue(suche);
  const [filter, setFilter] = useState<Record<string, Filter | undefined>>({});
  const [ordnung, setOrdnung] = useState({ spalte: 'titel', ab: false });
  const [markiert, setMarkiert] = useState<Set<string>>(new Set());
  const [zeilen, setZeilen] = useState(SEITE);
  const [aendern, setAendern] = useState(false);

  const sichtbar = gewaehlt ?? spaltenVorgabe(alle);
  const spalten = [{ id: 'titel', label: 'Titel' }, ...alle.filter((s) => sichtbar.includes(s.id))];
  // Ausgeblendete Spalten filtern nicht heimlich weiter
  const filterDa = useMemo(() => Object.fromEntries(Object.entries(filter).filter(([id]) => id === 'titel' || sichtbar.includes(id))), [filter, sichtbar.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const treffer = useMemo(() => sortieren(filtern(karten, spaet, filterDa), ordnung.spalte, ordnung.ab), [karten, spaet, filterDa, ordnung]);
  /** Geändert wird nur, was angehakt und gerade zu sehen ist */
  const auswahl = treffer.filter((c) => markiert.has(c.id));

  const verschiedene = useMemo(() => {
    const out = new Map<string, string[] | null>();
    for (const s of alle) {
      const w = new Set(karten.flatMap((c) => werte(c, s.id)));
      out.set(s.id, w.size > LISTE_MAX || s.id === 'aliase' ? null : [...w].sort((a, b) => a.localeCompare(b, 'de', { numeric: true })));
    }
    return out;
  }, [karten, alle]);

  const spalteUm = (id: string) => {
    const neu = sichtbar.includes(id) ? sichtbar.filter((x) => x !== id) : [...sichtbar, id];
    setGewaehlt(neu);
    merkeSpalten(p.welt, p.typ, neu);
  };
  const haken = (ids: string[], an: boolean) =>
    setMarkiert((alt) => {
      const neu = new Set(alt);
      for (const id of ids) an ? neu.add(id) : neu.delete(id);
      return neu;
    });
  const gefiltert = !!suche.trim() || Object.values(filterDa).some((f) => f?.wert.trim());

  return (
    <div className="kt">
      <div className="kt-kopf">
        <h2>▦ Tabelle</h2>
        <select value={p.typ} onChange={(e) => p.onTyp(e.target.value as Typ)} aria-label="Kartentyp">
          {Object.entries(TYPEN).map(([k, t]) => (
            <option key={k} value={k}>
              {t.icon} {t.label}
            </option>
          ))}
        </select>
        <input type="search" placeholder="In diesen Karten suchen …" aria-label="In diesen Karten suchen" value={suche} onChange={(e) => setSuche(e.target.value)} />
        <details className="kt-spalten" onKeyDown={(e) => e.key === 'Escape' && (e.currentTarget.open = false)}>
          <summary>Spalten</summary>
          <div>
            {alle.map((s) => (
              <label key={s.id}>
                <input type="checkbox" checked={sichtbar.includes(s.id)} onChange={() => spalteUm(s.id)} />
                {s.label}
              </label>
            ))}
          </div>
        </details>
        {gefiltert && (
          <button
            type="button"
            onClick={() => {
              setSuche('');
              setFilter({});
            }}
          >
            Filter aufheben
          </button>
        )}
        <span className="kt-zahl" role="status">
          {gefiltert ? `${treffer.length} von ${karten.length} Karten` : `${karten.length} Karten`}
        </span>
      </div>

      {karten.length === 0 ? (
        <p className="kt-leer">In dieser Welt gibt es noch keine Karten vom Typ „{typInfo(p.typ).label}“.</p>
      ) : (
        <div className="kt-flaeche">
          <table>
            <thead>
              <tr>
                <th className="kt-haken">
                  <input
                    type="checkbox"
                    aria-label="Alle gefundenen Karten auswählen"
                    checked={treffer.length > 0 && auswahl.length === treffer.length}
                    ref={(el) => {
                      if (el) el.indeterminate = auswahl.length > 0 && auswahl.length < treffer.length;
                    }}
                    onChange={(e) => haken(treffer.map((c) => c.id), e.target.checked)}
                  />
                </th>
                {spalten.map((s) => {
                  const an = ordnung.spalte === s.id;
                  return (
                    <th key={s.id} className={s.id === 'titel' ? 'kt-titel' : undefined} aria-sort={an ? (ordnung.ab ? 'descending' : 'ascending') : undefined}>
                      <button type="button" onClick={() => setOrdnung({ spalte: s.id, ab: an && !ordnung.ab })} title={`Nach „${s.label}“ sortieren`}>
                        {s.label} <span aria-hidden="true">{an ? (ordnung.ab ? '▼' : '▲') : ''}</span>
                      </button>
                    </th>
                  );
                })}
              </tr>
              <tr className="kt-filter">
                <td className="kt-haken" />
                {spalten.map((s) => {
                  const f = filter[s.id];
                  const liste = s.id === 'titel' ? null : verschiedene.get(s.id);
                  const setzen = (wert: string, genau: boolean) => setFilter({ ...filter, [s.id]: { wert, genau } });
                  return (
                    <td key={s.id} className={s.id === 'titel' ? 'kt-titel' : undefined}>
                      {liste ? (
                        <select value={f?.wert ?? ''} onChange={(e) => setzen(e.target.value, true)} aria-label={`Filter: ${s.label}`}>
                          <option value="">alle</option>
                          {s.id !== 'sicht' && <option value={LEER}>{LEER}</option>}
                          {liste.map((w) => (
                            <option key={w} value={w}>
                              {w.length > 60 ? w.slice(0, 60) + ' …' : w}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input value={f?.wert ?? ''} onChange={(e) => setzen(e.target.value, false)} placeholder="filtern …" aria-label={`Filter: ${s.label}`} title={`Teil des Textes; „${LEER}“ findet Karten ohne Angabe`} />
                      )}
                    </td>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {treffer.slice(0, zeilen).map((c) => (
                <tr key={c.id} className={markiert.has(c.id) ? 'an' : undefined}>
                  <td className="kt-haken">
                    <input type="checkbox" aria-label={`${c.meta.titel} auswählen`} checked={markiert.has(c.id)} onChange={(e) => haken([c.id], e.target.checked)} />
                  </td>
                  {spalten.map((s) =>
                    s.id === 'titel' ? (
                      <th key={s.id} scope="row" className="kt-titel">
                        <button type="button" onClick={(e) => p.onOeffnen(c.id, e.ctrlKey || e.metaKey)} onAuxClick={(e) => e.button === 1 && p.onOeffnen(c.id, true)} title="Karte öffnen (Strg+Klick: neuer Tab)">
                          {c.meta.titel}
                        </button>
                      </th>
                    ) : (
                      <td key={s.id}>
                        <span className="kt-wert">{s.id === 'sicht' ? (werte(c, 'sicht')[0] === 'verborgen' ? '⦸ verborgen' : 'sichtbar') : werte(c, s.id).join(', ')}</span>
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {treffer.length === 0 && <p className="kt-leer">Keine Karte passt zu diesen Filtern.</p>}
          {treffer.length > zeilen && (
            <p className="kt-leer">
              <button type="button" onClick={() => setZeilen(zeilen + SEITE)}>
                Weitere {Math.min(SEITE, treffer.length - zeilen)} von {treffer.length - zeilen} Karten zeigen
              </button>
            </p>
          )}
        </div>
      )}

      {auswahl.length > 0 && (
        <div className="kt-leiste">
          <span role="status">
            {auswahl.length} ausgewählt
            {auswahl.length > treffer.slice(0, zeilen).filter((c) => markiert.has(c.id)).length ? ', auch weiter unten' : ''}
          </span>
          <button type="button" className="primaer" onClick={() => setAendern(true)}>
            Gemeinsam ändern …
          </button>
          <button type="button" onClick={() => setMarkiert(new Set())}>
            Auswahl aufheben
          </button>
        </div>
      )}
      {aendern && (
        <KartenAendern
          welt={p.welt}
          typ={p.typ}
          karten={auswahl}
          alleDesTyps={karten}
          cards={p.cards}
          onVerlauf={p.onVerlauf}
          onGeaendert={async (umbenannt) => {
            if (umbenannt.size) setMarkiert((alt) => new Set([...alt].map((id) => umbenannt.get(id) ?? id)));
            await p.onGeaendert(umbenannt);
          }}
          onSchliessen={() => setAendern(false)}
        />
      )}
    </div>
  );
}
