import { useEffect, useMemo, useRef, useState } from 'react';
import type { Card, Dokument, Typ, Welt } from '../types';
import { DOK_ARTEN, TYPEN } from '../types';
import type { Ziel } from '../arbeitsflaeche';
import { zielAusSchluessel, zielSchluessel } from '../arbeitsflaeche';
import '../styles/arbeitsflaeche.css';

interface Props {
  daten: Welt;
  suche: string;
  typFilter: Typ | '';
  aktivId?: string;
  aktivDokId?: string;
  onOeffnen: (id: string) => void;
  onDokOeffnen: (id: string) => void;
  onNeuerBaum: (ordner?: string) => void;
  onNeueCard: (ordner?: string) => void;
  onNeuerOrdner: () => void;
  // Arbeitsfläche
  /** Ausgewählte Elemente (Ziel-Schlüssel) */
  auswahl: Set<string>;
  onAuswahl: (s: Set<string>) => void;
  onKontext: (z: Ziel, x: number, y: number) => void;
  onNeuerTab: (z: Ziel) => void;
  /** Schlüssel des Elements, das gerade umbenannt wird */
  umbenennen: string | null;
  onUmbenennen: (z: Ziel, name: string | null) => void;
  onStart: () => void;
  onPapierkorb: () => void;
}

const nachTitel = (a: Card, b: Card) => a.meta.titel.localeCompare(b.meta.titel, 'de');

function trifft(c: Card, q: string) {
  const heuhaufen = [
    c.meta.titel,
    c.meta.untertyp ?? '',
    ...(c.meta.aliase ?? []),
    ...(c.meta.tags ?? []),
    ...(c.meta.eigenschaften ?? []).map((e) => `${e.name} ${Array.isArray(e.wert) ? e.wert.join(' ') : (e.wert ?? '')}`),
    c.text,
  ]
    .join('\n')
    .toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((wort) => heuhaufen.includes(wort));
}

/** Eingabefeld zum Umbenennen direkt in der Seitenleiste (Enter übernimmt, Esc bricht ab). */
function NamensFeld({ wert, onFertig }: { wert: string; onFertig: (name: string | null) => void }) {
  const [text, setText] = useState(wert);
  const fertig = useRef(false);
  const ende = (name: string | null) => {
    if (fertig.current) return;
    fertig.current = true;
    onFertig(name && name.trim() && name.trim() !== wert ? name.trim() : null);
  };
  return (
    <input
      className="umbenennen-feld"
      value={text}
      autoFocus
      onFocus={(e) => e.target.select()}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => ende(text)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') ende(text);
        if (e.key === 'Escape') ende(null);
        e.stopPropagation();
      }}
    />
  );
}

interface ZeileProps {
  ziel: Ziel;
  icon: string;
  titel: string;
  hinweis?: string;
  aktiv: boolean;
  verborgen?: boolean;
  angeheftet?: boolean;
  p: Props;
  klick: (z: Ziel, e: React.MouseEvent, oeffnen: () => void) => void;
  oeffnen: () => void;
}

function Zeile({ ziel, icon, titel, hinweis, aktiv, verborgen, angeheftet, p, klick, oeffnen }: ZeileProps) {
  const s = zielSchluessel(ziel);
  if (p.umbenennen === s) {
    return (
      <li>
        <div className="eintrag umbenennen">
          <span className="icon">{icon}</span>
          <NamensFeld wert={titel} onFertig={(n) => p.onUmbenennen(ziel, n)} />
        </div>
      </li>
    );
  }
  const klasse = ['eintrag', aktiv ? 'aktiv' : '', p.auswahl.has(s) ? 'gewaehlt' : '', verborgen ? 'verborgen' : '']
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (
    <li>
      <button
        className={klasse}
        title={hinweis ?? titel}
        onClick={(e) => klick(ziel, e, oeffnen)}
        onAuxClick={(e) => {
          if (e.button === 1) {
            e.preventDefault();
            p.onNeuerTab(ziel);
          }
        }}
        onMouseDown={(e) => e.button === 1 && e.preventDefault()}
        onContextMenu={(e) => {
          e.preventDefault();
          if (!p.auswahl.has(s) && p.auswahl.size) p.onAuswahl(new Set());
          p.onKontext(ziel, e.clientX, e.clientY);
        }}
      >
        <span className="icon">{icon}</span>
        {titel}
        {angeheftet && <span className="marke" title="Angeheftet">📌</span>}
        {verborgen && <span className="marke" title="Vor dem Wiki verborgen">⦸</span>}
      </button>
    </li>
  );
}

const nachDokTitel = (a: Dokument, b: Dokument) => a.titel.localeCompare(b.titel, 'de');

export default function Sidebar(p: Props) {
  const { daten, suche, typFilter, aktivId, onOeffnen, onNeueCard, onNeuerOrdner } = p;
  const [zu, setZu] = useState<Set<string>>(new Set());
  const anker = useRef<string | null>(null);

  const gefiltert = useMemo(
    () => daten.cards.filter((c) => (!typFilter || c.meta.typ === typFilter) && (!suche || trifft(c, suche))),
    [daten.cards, suche, typFilter],
  );

  const doks = useMemo(
    () => (typFilter ? [] : daten.dokumente.filter((d) => !suche || d.titel.toLowerCase().includes(suche.toLowerCase()))),
    [daten.dokumente, suche, typFilter],
  );

  // Auswahl aufheben, wenn ausgewählte Elemente verschwinden
  useEffect(() => {
    if (!p.auswahl.size) return;
    const da = new Set([
      ...daten.cards.map((c) => `k:${c.id}`),
      ...daten.dokumente.map((d) => `d:${d.id}`),
      ...daten.ordner.map((o) => `o:${o}`),
    ]);
    const rest = [...p.auswahl].filter((s) => da.has(s));
    if (rest.length !== p.auswahl.size) p.onAuswahl(new Set(rest));
  }, [daten]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (o: string) =>
    setZu((alt) => {
      const neu = new Set(alt);
      if (neu.has(o)) neu.delete(o);
      else neu.add(o);
      return neu;
    });

  /** Sichtbare Reihenfolge aller Elemente – für Umschalt-Klick. */
  const reihenfolge: string[] = [];

  /** Klick: normal öffnet, Strg wählt einzeln, Umschalt wählt einen Bereich. */
  const klick = (z: Ziel, e: React.MouseEvent, oeffnen: () => void) => {
    const s = zielSchluessel(z);
    if (e.ctrlKey || e.metaKey) {
      const neu = new Set(p.auswahl);
      if (neu.has(s)) neu.delete(s);
      else neu.add(s);
      anker.current = s;
      p.onAuswahl(neu);
      return;
    }
    if (e.shiftKey && anker.current) {
      const a = reihenfolge.indexOf(anker.current);
      const b = reihenfolge.indexOf(s);
      if (a >= 0 && b >= 0) {
        p.onAuswahl(new Set(reihenfolge.slice(Math.min(a, b), Math.max(a, b) + 1)));
        return;
      }
    }
    anker.current = s;
    if (p.auswahl.size) p.onAuswahl(new Set());
    oeffnen();
  };

  const kartenZeile = (c: Card, schluesselZusatz = '') => {
    if (!schluesselZusatz) reihenfolge.push(`k:${c.id}`);
    return (
      <Zeile
        key={schluesselZusatz + c.id}
        ziel={{ art: 'karte', id: c.id }}
        icon={TYPEN[c.meta.typ]?.icon ?? '📝'}
        titel={c.meta.titel}
        aktiv={c.id === aktivId}
        verborgen={!!c.meta.verborgen}
        angeheftet={!schluesselZusatz && !!c.meta.angeheftet}
        p={p}
        klick={klick}
        oeffnen={() => onOeffnen(c.id)}
      />
    );
  };

  const dokZeile = (d: Dokument, schluesselZusatz = '') => {
    if (!schluesselZusatz) reihenfolge.push(`d:${d.id}`);
    return (
      <Zeile
        key={schluesselZusatz + d.id}
        ziel={{ art: 'dok', id: d.id }}
        icon={DOK_ARTEN[d.art]?.icon ?? '📄'}
        titel={d.titel}
        hinweis={`${DOK_ARTEN[d.art]?.label}: ${d.titel}`}
        aktiv={d.id === p.aktivDokId}
        verborgen={!!d.verborgen}
        angeheftet={!schluesselZusatz && !!d.angeheftet}
        p={p}
        klick={klick}
        oeffnen={() => p.onDokOeffnen(d.id)}
      />
    );
  };

  const fuss = (
    <div className="seite-fuss">
      <button onClick={p.onStart} title="Startseite der Welt">
        🏠 Start
      </button>
      <button onClick={p.onPapierkorb} title="Gelöschtes wiederherstellen">
        🗑️ Papierkorb
      </button>
    </div>
  );

  // Bei Suche oder Filter: flache Trefferliste
  if (suche || typFilter) {
    return (
      <nav className="seite">
        <div className="seite-titel">{gefiltert.length + doks.length} Treffer</div>
        <ul>
          {[...doks].sort(nachDokTitel).map((d) => dokZeile(d))}
          {[...gefiltert].sort(nachTitel).map((c) => kartenZeile(c))}
        </ul>
        {fuss}
      </nav>
    );
  }

  const ordnerListe = ['', ...daten.ordner];
  const proOrdner = new Map<string, Card[]>();
  for (const c of gefiltert) proOrdner.set(c.ordner, [...(proOrdner.get(c.ordner) ?? []), c]);
  const doksProOrdner = new Map<string, Dokument[]>();
  for (const d of doks) doksProOrdner.set(d.ordner, [...(doksProOrdner.get(d.ordner) ?? []), d]);

  const angeheftetDoks = doks.filter((d) => d.angeheftet).sort(nachDokTitel);
  const angeheftetCards = gefiltert.filter((c) => c.meta.angeheftet).sort(nachTitel);

  // Ein Ordner ist versteckt, wenn einer seiner Elternordner zugeklappt ist
  const versteckt = (o: string) => {
    const teile = o.split('/');
    for (let i = 1; i < teile.length; i++) if (zu.has(teile.slice(0, i).join('/'))) return true;
    return false;
  };

  return (
    <nav className="seite">
      <div className="seite-aktionen">
        <button onClick={() => onNeueCard()}>+ Karte</button>
        <button onClick={onNeuerOrdner}>+ Ordner</button>
        <button onClick={() => p.onNeuerBaum()} title="Neuer Beziehungsbaum">
          + 🌳
        </button>
      </div>
      {p.auswahl.size > 0 && (
        <div className="auswahl-leiste">
          <span>{p.auswahl.size} ausgewählt</span>
          <button
            className="mini"
            title="Aktionen für die Auswahl"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              p.onKontext(zielAusSchluessel([...p.auswahl][0]), r.left, r.bottom);
            }}
          >
            Aktionen ▾
          </button>
          <button className="mini" title="Auswahl aufheben (Esc)" onClick={() => p.onAuswahl(new Set())}>
            ✕
          </button>
        </div>
      )}
      {angeheftetDoks.length + angeheftetCards.length > 0 && (
        <div className="ordner angeheftet">
          <div className="ordner-kopf">
            <span className="ordner-name">📌 Angeheftet</span>
          </div>
          <ul>
            {angeheftetDoks.map((d) => dokZeile(d, 'an:'))}
            {angeheftetCards.map((c) => kartenZeile(c, 'an:'))}
          </ul>
        </div>
      )}
      {ordnerListe.map((o) => {
        if (o && versteckt(o)) return null;
        const cards = (proOrdner.get(o) ?? []).sort(nachTitel);
        const ordnerDoks = (doksProOrdner.get(o) ?? []).sort(nachDokTitel);
        if (!o && cards.length === 0 && ordnerDoks.length === 0) return null;
        const tiefe = o ? o.split('/').length - 1 : 0;
        const offen = !zu.has(o);
        const ziel: Ziel = { art: 'ordner', pfad: o };
        const s = zielSchluessel(ziel);
        if (o) reihenfolge.push(s);
        return (
          <div key={o || '(oben)'} className="ordner" style={{ marginLeft: tiefe * 12 }}>
            {o && (
              <div
                className={p.auswahl.has(s) ? 'ordner-kopf gewaehlt' : 'ordner-kopf'}
                onContextMenu={(e) => {
                  e.preventDefault();
                  if (!p.auswahl.has(s) && p.auswahl.size) p.onAuswahl(new Set());
                  p.onKontext(ziel, e.clientX, e.clientY);
                }}
              >
                {p.umbenennen === s ? (
                  <div className="ordner-name umbenennen">
                    📁 <NamensFeld wert={o.split('/').pop()!} onFertig={(n) => p.onUmbenennen(ziel, n)} />
                  </div>
                ) : (
                  <button className="ordner-name" onClick={(e) => (e.ctrlKey || e.metaKey || e.shiftKey ? klick(ziel, e, () => {}) : toggle(o))}>
                    {offen ? '▾' : '▸'} 📁 {o.split('/').pop()}
                    <span className="anzahl">{cards.length + ordnerDoks.length}</span>
                  </button>
                )}
                <button className="mini" title="Neue Karte in diesem Ordner" onClick={() => onNeueCard(o)}>
                  +
                </button>
              </div>
            )}
            {offen && (
              <ul>
                {ordnerDoks.map((d) => dokZeile(d))}
                {cards.map((c) => kartenZeile(c))}
              </ul>
            )}
          </div>
        );
      })}
      {fuss}
    </nav>
  );
}
