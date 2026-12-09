import { useMemo, useState } from 'react';
import type { Card, Dokument, Typ, Welt } from '../types';
import { DOK_ARTEN, TYPEN } from '../types';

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

function Eintrag({ c, aktiv, onOeffnen }: { c: Card; aktiv: boolean; onOeffnen: (id: string) => void }) {
  return (
    <li>
      <button className={aktiv ? 'eintrag aktiv' : 'eintrag'} onClick={() => onOeffnen(c.id)} title={c.meta.titel}>
        <span className="icon">{TYPEN[c.meta.typ]?.icon ?? '📝'}</span>
        {c.meta.titel}
      </button>
    </li>
  );
}

function DokEintrag({ d, aktiv, onOeffnen }: { d: Dokument; aktiv: boolean; onOeffnen: (id: string) => void }) {
  return (
    <li>
      <button className={aktiv ? 'eintrag aktiv' : 'eintrag'} onClick={() => onOeffnen(d.id)} title={`${DOK_ARTEN[d.art]?.label}: ${d.titel}`}>
        <span className="icon">{DOK_ARTEN[d.art]?.icon ?? '📄'}</span>
        {d.titel}
      </button>
    </li>
  );
}

const nachDokTitel = (a: Dokument, b: Dokument) => a.titel.localeCompare(b.titel, 'de');

export default function Sidebar(p: Props) {
  const { daten, suche, typFilter, aktivId, onOeffnen, onNeueCard, onNeuerOrdner } = p;
  const [zu, setZu] = useState<Set<string>>(new Set());

  const gefiltert = useMemo(
    () => daten.cards.filter((c) => (!typFilter || c.meta.typ === typFilter) && (!suche || trifft(c, suche))),
    [daten.cards, suche, typFilter],
  );

  const doks = useMemo(
    () => (typFilter ? [] : daten.dokumente.filter((d) => !suche || d.titel.toLowerCase().includes(suche.toLowerCase()))),
    [daten.dokumente, suche, typFilter],
  );

  const toggle = (o: string) =>
    setZu((alt) => {
      const neu = new Set(alt);
      if (neu.has(o)) neu.delete(o);
      else neu.add(o);
      return neu;
    });

  // Bei Suche oder Filter: flache Trefferliste
  if (suche || typFilter) {
    return (
      <nav className="seite">
        <div className="seite-titel">{gefiltert.length + doks.length} Treffer</div>
        <ul>
          {[...doks].sort(nachDokTitel).map((d) => (
            <DokEintrag key={d.id} d={d} aktiv={d.id === p.aktivDokId} onOeffnen={p.onDokOeffnen} />
          ))}
          {[...gefiltert].sort(nachTitel).map((c) => (
            <Eintrag key={c.id} c={c} aktiv={c.id === aktivId} onOeffnen={onOeffnen} />
          ))}
        </ul>
      </nav>
    );
  }

  const ordnerListe = ['', ...daten.ordner];
  const proOrdner = new Map<string, Card[]>();
  for (const c of gefiltert) proOrdner.set(c.ordner, [...(proOrdner.get(c.ordner) ?? []), c]);
  const doksProOrdner = new Map<string, Dokument[]>();
  for (const d of doks) doksProOrdner.set(d.ordner, [...(doksProOrdner.get(d.ordner) ?? []), d]);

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
      {ordnerListe.map((o) => {
        if (o && versteckt(o)) return null;
        const cards = (proOrdner.get(o) ?? []).sort(nachTitel);
        const ordnerDoks = (doksProOrdner.get(o) ?? []).sort(nachDokTitel);
        if (!o && cards.length === 0 && ordnerDoks.length === 0) return null;
        const tiefe = o ? o.split('/').length - 1 : 0;
        const offen = !zu.has(o);
        return (
          <div key={o || '(oben)'} className="ordner" style={{ marginLeft: tiefe * 12 }}>
            {o && (
              <div className="ordner-kopf">
                <button className="ordner-name" onClick={() => toggle(o)}>
                  {offen ? '▾' : '▸'} 📁 {o.split('/').pop()}
                  <span className="anzahl">{cards.length + ordnerDoks.length}</span>
                </button>
                <button className="mini" title="Neue Karte in diesem Ordner" onClick={() => onNeueCard(o)}>
                  +
                </button>
              </div>
            )}
            {offen && (
              <ul>
                {ordnerDoks.map((d) => (
                  <DokEintrag key={d.id} d={d} aktiv={d.id === p.aktivDokId} onOeffnen={p.onDokOeffnen} />
                ))}
                {cards.map((c) => (
                  <Eintrag key={c.id} c={c} aktiv={c.id === aktivId} onOeffnen={onOeffnen} />
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </nav>
  );
}
