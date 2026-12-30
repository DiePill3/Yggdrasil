import { weltName } from '../ich';
import type { DokArt, Typ, Welt } from '../types';
import { DOK_ARTEN, TYPEN, typInfo } from '../types';
import type { Ziel } from '../arbeitsflaeche';
import { zielAusSchluessel } from '../arbeitsflaeche';
import '../styles/arbeitsflaeche.css';
import Einstieg from './Einstieg';
import type { EinstiegProps } from './Einstieg';

interface Props {
  welt: string;
  daten: Welt;
  zuletzt: string[];
  onOeffnen: (z: Ziel, neuerTab?: boolean) => void;
  onKontext: (z: Ziel, x: number, y: number) => void;
  onNeueKarte: (typ: Typ) => void;
  onWerkzeug: (art: DokArt) => void;
  onPapierkorb: () => void;
  onAustausch: (was: 'uebersicht' | 'import') => void;
  einstieg: Omit<EinstiegProps, 'welt' | 'daten'>;
}

interface Kachel {
  ziel: Ziel;
  icon: string;
  titel: string;
  unter: string;
}

/** Startseite einer Welt: angeheftet, zuletzt geöffnet, Werkzeuge, neue Karte. */
export default function Startseite(p: Props) {
  const { daten } = p;

  const kachelFuer = (z: Ziel): Kachel | null => {
    if (z.art === 'karte') {
      const c = daten.cards.find((x) => x.id === z.id);
      if (!c) return null;
      const t = typInfo(c.meta.typ);
      return { ziel: z, icon: t.icon, titel: c.meta.titel, unter: [c.meta.untertyp || t.label, c.ordner].filter(Boolean).join(' · ') };
    }
    if (z.art === 'dok') {
      const d = daten.dokumente.find((x) => x.id === z.id);
      if (!d) return null;
      const a = DOK_ARTEN[d.art];
      return { ziel: z, icon: a?.icon ?? '📄', titel: d.titel, unter: [a?.label, d.ordner].filter(Boolean).join(' · ') };
    }
    return null;
  };

  const angeheftet = [
    ...daten.dokumente.filter((d) => d.angeheftet).map((d) => ({ art: 'dok', id: d.id }) as Ziel),
    ...daten.cards.filter((c) => c.meta.angeheftet).map((c) => ({ art: 'karte', id: c.id }) as Ziel),
  ]
    .map(kachelFuer)
    .filter((k): k is Kachel => !!k)
    .sort((a, b) => a.titel.localeCompare(b.titel, 'de'));

  const zuletzt = p.zuletzt
    .map((s) => kachelFuer(zielAusSchluessel(s)))
    .filter((k): k is Kachel => !!k)
    .slice(0, 10);

  const kachel = (k: Kachel) => (
    <button
      key={k.ziel.art + (k.ziel.art === 'ordner' ? k.ziel.pfad : k.ziel.id)}
      className="start-kachel"
      title={k.titel}
      onClick={(e) => p.onOeffnen(k.ziel, e.ctrlKey || e.metaKey)}
      onAuxClick={(e) => e.button === 1 && p.onOeffnen(k.ziel, true)}
      onContextMenu={(e) => {
        e.preventDefault();
        p.onKontext(k.ziel, e.clientX, e.clientY);
      }}
    >
      <span className="start-kachel-icon">{k.icon}</span>
      <span className="start-kachel-text">
        <b>{k.titel}</b>
        <small>{k.unter}</small>
      </span>
    </button>
  );

  const anzahlDoks = (art: DokArt) => daten.dokumente.filter((d) => d.art === art).length;

  const austausch = (
    <section>
      <h3>⇄ Import und Export</h3>
      <div className="start-raster breit">
        <button className="start-kachel" onClick={() => p.onAustausch('import')}>
          <span className="start-kachel-text">
            <b>Aus Obsidian übernehmen</b>
            <small>Notizen eines Vaults werden Karten</small>
          </span>
        </button>
        <button className="start-kachel" onClick={() => p.onAustausch('uebersicht')}>
          <span className="start-kachel-text">
            <b>Welt herunterladen</b>
            <small>Für Obsidian, als Wiki-Seiten oder als ZIP</small>
          </span>
        </button>
      </div>
    </section>
  );
  // In einer leeren Welt ist der Import der naheliegende erste Schritt, sonst steht er unten
  const leer = !daten.cards.length;

  return (
    <div className="startseite">
      <header className="start-kopf">
        <h1>{weltName(p.welt)}</h1>
        <p className="leise">
          {daten.cards.length} Karten · {daten.dokumente.length} Werkzeug-Dokumente · {daten.ordner.length} Ordner
        </p>
      </header>

      <Einstieg key={p.welt} welt={p.welt} daten={daten} {...p.einstieg} />

      {leer && austausch}

      {angeheftet.length > 0 && (
        <section>
          <h3>📌 Angeheftet</h3>
          <div className="start-raster">{angeheftet.map(kachel)}</div>
        </section>
      )}

      <section>
        <h3>🕘 Zuletzt geöffnet</h3>
        {zuletzt.length ? (
          <div className="start-raster">{zuletzt.map(kachel)}</div>
        ) : (
          <p className="leise">Noch nichts geöffnet – wähle links eine Karte oder lege unten eine an.</p>
        )}
      </section>

      <section data-hilfe="werkzeuge">
        <h3>🧰 Werkzeuge</h3>
        <div className="start-knoepfe links">
          {(Object.keys(DOK_ARTEN) as DokArt[]).map((art) => (
            <button key={art} className="typ-knopf" onClick={() => p.onWerkzeug(art)} title={`Neues Dokument: ${DOK_ARTEN[art].label}`}>
              <span className="gross">{DOK_ARTEN[art].icon}</span>
              {DOK_ARTEN[art].label}
              <small className="leise">{anzahlDoks(art)} vorhanden · + neu</small>
            </button>
          ))}
          <button className="typ-knopf" onClick={p.onPapierkorb}>
            <span className="gross">🗑️</span>
            Papierkorb
            <small className="leise">wiederherstellen</small>
          </button>
        </div>
      </section>

      <section data-hilfe="kartentypen">
        <h3>✨ Neue Karte</h3>
        <div className="start-knoepfe links">
          {(Object.keys(TYPEN) as Typ[]).map((t) => (
            <button key={t} className="typ-knopf" onClick={() => p.onNeueKarte(t)}>
              <span className="gross">{TYPEN[t].icon}</span>
              {TYPEN[t].label}
            </button>
          ))}
        </div>
      </section>

      {!leer && austausch}

      <p className="leise start-tipps">
        <kbd>N</kbd> neue Karte · <kbd>E</kbd> bearbeiten · <kbd>Strg</kbd>+<kbd>S</kbd> speichern · Rechtsklick in der
        Seitenleiste für weitere Aktionen · <kbd>Strg</kbd>/<kbd>Umschalt</kbd>+Klick wählt mehrere aus · Mittelklick öffnet in
        neuem Tab
      </p>
    </div>
  );
}
