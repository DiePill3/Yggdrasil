import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Dokument } from '../types';
import type { Resolve } from '../links';
import { NOTIZ_FARBEN, neueId } from '../leinwand';
import { statusText, useAutoSpeichern } from './useAutoSpeichern';
import '../styles/notizen.css';

interface Props {
  dokument: Dokument;
  resolve: Resolve;
  onSpeichern: (d: Dokument) => Promise<void>;
  onKarteOeffnen: (name: string) => void;
  onLoeschen: () => void;
}

export interface Zettel {
  id: string;
  text: string;
  farbe: string;
  angeheftet?: boolean;
  erstellt: number;
  geaendert: number;
}

export interface NotizenDaten {
  zettel: Zettel[];
  ansicht: 'raster' | 'liste';
}

export function notizenDaten(roh: unknown): NotizenDaten {
  const d = (roh ?? {}) as Partial<NotizenDaten>;
  return {
    zettel: Array.isArray(d.zettel) ? d.zettel.filter((z) => z && z.id) : [],
    ansicht: d.ansicht === 'liste' ? 'liste' : 'raster',
  };
}

const WIKILINK = /\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g;
const datum = (t: number) =>
  new Date(t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });

export default function Notizen(p: Props) {
  const [daten, setDaten] = useState<NotizenDaten>(() => notizenDaten(p.dokument.daten));
  const [titel, setTitel] = useState(p.dokument.titel);
  const [neu, setNeu] = useState('');
  const [neuFarbe, setNeuFarbe] = useState('gelb');
  const [suche, setSuche] = useState('');
  const [filterFarbe, setFilterFarbe] = useState<string | null>(null);
  const [geloescht, setGeloescht] = useState<{ z: Zettel; index: number } | null>(null);
  const status = useAutoSpeichern(p.dokument, titel, daten, p.onSpeichern);

  useEffect(() => {
    if (!geloescht) return;
    const t = setTimeout(() => setGeloescht(null), 7000);
    return () => clearTimeout(t);
  }, [geloescht]);

  const zettelAendern = (id: string, teil: Partial<Zettel>) =>
    setDaten((d) => ({ ...d, zettel: d.zettel.map((z) => (z.id === id ? { ...z, ...teil, geaendert: Date.now() } : z)) }));

  const hinzufuegen = () => {
    const text = neu.trim();
    if (!text) return;
    const jetzt = Date.now();
    setDaten((d) => ({ ...d, zettel: [{ id: neueId(), text, farbe: neuFarbe, erstellt: jetzt, geaendert: jetzt }, ...d.zettel] }));
    setNeu('');
  };

  const loeschen = (z: Zettel) => {
    setGeloescht({ z, index: daten.zettel.findIndex((x) => x.id === z.id) });
    setDaten((d) => ({ ...d, zettel: d.zettel.filter((x) => x.id !== z.id) }));
  };

  const wiederherstellen = () => {
    if (!geloescht) return;
    setDaten((d) => {
      const zettel = [...d.zettel];
      zettel.splice(Math.min(geloescht.index, zettel.length), 0, geloescht.z);
      return { ...d, zettel };
    });
    setGeloescht(null);
  };

  const q = suche.trim().toLowerCase();
  const sichtbar = daten.zettel
    .filter((z) => (!filterFarbe || z.farbe === filterFarbe) && (!q || z.text.toLowerCase().includes(q)))
    .sort((a, b) => Number(!!b.angeheftet) - Number(!!a.angeheftet) || b.geaendert - a.geaendert);
  const angeheftet = sichtbar.filter((z) => z.angeheftet);
  const andere = sichtbar.filter((z) => !z.angeheftet);

  const gruppe = (liste: Zettel[]) => (
    <div className={'nz-' + daten.ansicht}>
      {liste.map((z) => (
        <ZettelKarte
          key={z.id}
          z={z}
          resolve={p.resolve}
          onAendern={(t) => zettelAendern(z.id, t)}
          onLoeschen={() => loeschen(z)}
          onKarteOeffnen={p.onKarteOeffnen}
        />
      ))}
    </div>
  );

  return (
    <div className="werkzeug">
      <div className="werkzeug-kopf">
        <span className="typ-badge">🗒️ Notizen</span>
        <input className="werkzeug-titel" value={titel} onChange={(e) => setTitel(e.target.value)} />
        <span className={'speicher-status ' + status}>{statusText(status)}</span>
        <div className="nz-umschalter">
          <button className={daten.ansicht === 'raster' ? 'aktiv' : ''} onClick={() => setDaten((d) => ({ ...d, ansicht: 'raster' }))} title="Raster">
            ▦
          </button>
          <button className={daten.ansicht === 'liste' ? 'aktiv' : ''} onClick={() => setDaten((d) => ({ ...d, ansicht: 'liste' }))} title="Liste">
            ☰
          </button>
        </div>
        <button className="gefahr" onClick={p.onLoeschen} title="Notizsammlung in den Papierkorb">
          🗑️
        </button>
      </div>

      <div className="nz-rumpf">
        <div className="nz-neu" style={{ background: NOTIZ_FARBEN[neuFarbe] }}>
          <textarea
            placeholder="Schnelle Notiz … (Strg+Enter fügt hinzu, [[Kartenname]] verlinkt)"
            value={neu}
            rows={Math.min(8, Math.max(2, neu.split('\n').length))}
            onChange={(e) => setNeu(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                hinzufuegen();
              }
            }}
          />
          <div className="nz-neu-leiste">
            <Farben wert={neuFarbe} onWahl={setNeuFarbe} />
            <button className="primaer" onClick={hinzufuegen} disabled={!neu.trim()}>
              + Notiz
            </button>
          </div>
        </div>

        <div className="nz-filter">
          <input type="search" placeholder="Notizen durchsuchen …" value={suche} onChange={(e) => setSuche(e.target.value)} />
          <button className={'nz-alle' + (filterFarbe ? '' : ' aktiv')} onClick={() => setFilterFarbe(null)}>
            alle
          </button>
          <Farben wert={filterFarbe ?? ''} onWahl={(f) => setFilterFarbe(f === filterFarbe ? null : f)} />
          <span className="leise nz-zahl">
            {sichtbar.length} von {daten.zettel.length}
          </span>
        </div>

        {angeheftet.length > 0 && (
          <>
            <h3 className="nz-gruppe">📌 Angeheftet</h3>
            {gruppe(angeheftet)}
            {andere.length > 0 && <h3 className="nz-gruppe">Weitere</h3>}
          </>
        )}
        {gruppe(andere)}
        {!daten.zettel.length && <p className="leer">Noch keine Notizen – oben einfach lostippen.</p>}
        {daten.zettel.length > 0 && !sichtbar.length && <p className="leer">Keine Notiz passt zum Filter.</p>}
      </div>

      {geloescht && (
        <div className="nz-rueckgaengig">
          Notiz gelöscht.
          <button onClick={wiederherstellen}>Rückgängig</button>
        </div>
      )}
    </div>
  );
}

function Farben({ wert, onWahl }: { wert: string; onWahl: (f: string) => void }) {
  return (
    <span className="farbwahl nz-farben">
      {Object.entries(NOTIZ_FARBEN).map(([n, f]) => (
        <button key={n} style={{ background: f }} className={wert === n ? 'aktiv' : ''} onClick={() => onWahl(n)} title={n} />
      ))}
    </span>
  );
}

function ZettelKarte({
  z,
  resolve,
  onAendern,
  onLoeschen,
  onKarteOeffnen,
}: {
  z: Zettel;
  resolve: Resolve;
  onAendern: (t: Partial<Zettel>) => void;
  onLoeschen: () => void;
  onKarteOeffnen: (name: string) => void;
}) {
  const feld = useRef<HTMLTextAreaElement>(null);
  const [farbenOffen, setFarbenOffen] = useState(false);
  useLayoutEffect(() => {
    const el = feld.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = el.scrollHeight + 'px';
  }, [z.text]);
  const links = [...new Set([...z.text.matchAll(WIKILINK)].map((m) => m[1].trim()))];
  return (
    <div className={'nz-zettel' + (z.angeheftet ? ' angeheftet' : '')} style={{ background: NOTIZ_FARBEN[z.farbe] ?? NOTIZ_FARBEN.gelb }}>
      <div className="nz-knoepfe">
        <button className={z.angeheftet ? 'aktiv' : ''} onClick={() => onAendern({ angeheftet: !z.angeheftet })} title={z.angeheftet ? 'Lösen' : 'Anheften'}>
          📌
        </button>
        <button onClick={() => setFarbenOffen(!farbenOffen)} title="Farbe">
          🎨
        </button>
        <button onClick={onLoeschen} title="Löschen">
          ✕
        </button>
      </div>
      {farbenOffen && (
        <Farben
          wert={z.farbe}
          onWahl={(f) => {
            onAendern({ farbe: f });
            setFarbenOffen(false);
          }}
        />
      )}
      <textarea ref={feld} className="nz-text" value={z.text} rows={1} onChange={(e) => onAendern({ text: e.target.value })} />
      <div className="nz-fuss">
        {links.map((n) => (
          <button key={n} className={'chip link' + (resolve(n) ? '' : ' fehlt')} onClick={() => onKarteOeffnen(n)}>
            {n}
          </button>
        ))}
        <span className="nz-datum" title={'Erstellt ' + datum(z.erstellt)}>
          {datum(z.geaendert)}
        </span>
      </div>
    </div>
  );
}
