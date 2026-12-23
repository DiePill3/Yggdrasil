// Zeigt den Text eines Abschnitts mit eingebetteten Blöcken (Werkzeug-Dokumente, Medien, Hinweise).
// Wird in der Kartenansicht, im Wiki und im statischen Export benutzt.
import { Component, useId } from 'react';
import type { ComponentType, ReactNode } from 'react';
import type { Dokument } from '../types';
import { DOK_ARTEN } from '../types';
import type { Teil } from '../bloecke';
import { HINWEIS_STILE, medienAdresse, medienArt, zerlegeBloecke } from '../bloecke';
import type { VorschauProps } from './DokVorschau';
import '../styles/bloecke.css';

export interface BloeckeProps {
  text: string;
  /** Markdown → sicheres HTML (mit [[Links]]) */
  html: (md: string) => string;
  textKlasse: string;
  dok: (id: string) => Dokument | undefined;
  bildUrl: (datei: string) => string;
  /** Vorschau-Komponente (in der Arbeitsfläche nachgeladen, im Export direkt) */
  Vorschau: ComponentType<VorschauProps>;
  /** Anzeigename verknüpfter Karten in Vorschauen; null = verbergen */
  name?: (karte: string) => string | null;
  /** Ohne: Lesemodus ohne Öffnen-Knopf */
  onDokOeffnen?: (id: string) => void;
  /** Dokument nicht zeigen (z. B. vor dem Wiki verborgen) */
  verbergen?: (d: Dokument) => boolean;
  /** Spoiler offen zeigen (Kartenansicht der Spielleitung); sonst unscharf, bis man draufklickt (Wiki, Spieler, Export) */
  spoilerOffen?: boolean;
}

class Fehlerfang extends Component<{ children: ReactNode }, { fehler: boolean }> {
  state = { fehler: false };
  static getDerivedStateFromError() {
    return { fehler: true };
  }
  render() {
    return this.state.fehler ? <div className="blk-leer">Die Vorschau ließ sich nicht zeichnen.</div> : this.props.children;
  }
}

function Medien({ quelle, text, bildUrl }: { quelle: string; text: string; bildUrl: (d: string) => string }) {
  const art = medienArt(quelle);
  const src = medienAdresse(quelle, bildUrl);
  return (
    <figure className={'blk-medien blk-medien-' + art}>
      {art === 'bild' && <img src={src} alt={text} loading="lazy" />}
      {art === 'video' && <video src={src} controls preload="metadata" />}
      {art === 'ton' && <audio src={src} controls preload="metadata" />}
      {art === 'youtube' && (
        <div className="blk-video-rahmen">
          <iframe src={src} title={text || 'Video'} loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin" />
        </div>
      )}
      {text && <figcaption>{text}</figcaption>}
    </figure>
  );
}

function DokBlock(p: BloeckeProps & { id: string }) {
  const d = p.dok(p.id);
  // im Lesemodus (Wiki, Export) still weglassen – der Hinweis ist nur für die Spielleitung nützlich
  if (!d && !p.onDokOeffnen) return null;
  if (!d)
    return (
      <div className="blk blk-fehlt">
        <div className="blk-kopf">
          <span>📄 Dokument „{p.id}“ gibt es nicht (mehr).</span>
        </div>
      </div>
    );
  if (p.verbergen?.(d)) return null;
  const info = DOK_ARTEN[d.art];
  const V = p.Vorschau;
  const inhalt = (
    <div className={'blk-rumpf blk-art-' + d.art}>
      <V dok={d} bildUrl={p.bildUrl} name={p.name} />
    </div>
  );
  return (
    <div className="blk blk-dok" data-dok={d.id}>
      <div className="blk-kopf">
        <span className="blk-titel">
          {info?.icon ?? '📄'} {d.titel}
        </span>
        <span className="blk-leise">{info?.label}</span>
        {p.onDokOeffnen && (
          <button
            className="mini blk-oeffnen"
            onClick={(e) => {
              e.stopPropagation();
              p.onDokOeffnen!(d.id);
            }}
            title="Im Werkzeug öffnen und bearbeiten"
          >
            Öffnen ↗
          </button>
        )}
      </div>
      {p.onDokOeffnen ? <Fehlerfang>{inhalt}</Fehlerfang> : inhalt}
    </div>
  );
}

/**
 * Spoiler (P11): unscharf, bis man klickt – nur im eigenen Browser. Ohne JavaScript (statischer Export) über ein
 * Kästchen mit zwei Beschriftungen (Kopf und Decke über dem Inhalt) und CSS; ein zweiter Klick auf den Kopf deckt wieder zu.
 */
function Spoiler(p: BloeckeProps & { titel: string; text: string }) {
  const id = useId();
  const kopf = <>🫣 {p.titel || 'Spoiler'}</>;
  if (p.spoilerOffen)
    return (
      <div className="blk-spoiler blk-spoiler-dm">
        <div className="blk-spoiler-kopf" title="Spieler sehen diesen Inhalt unscharf und decken ihn per Klick auf. Er wird trotzdem an sie übertragen – Geheimes gehört in einen GM-Abschnitt.">
          {kopf} <span className="blk-leise">· Spoiler, bei Spielern unscharf</span>
        </div>
        {p.text && <Bloecke {...p} text={p.text} />}
      </div>
    );
  return (
    <div className="blk-spoiler">
      <input type="checkbox" id={id} className="blk-spoiler-schalter" />
      <label htmlFor={id} className="blk-spoiler-kopf" title="Aufdecken bzw. wieder verdecken">
        {kopf} <span className="blk-leise blk-spoiler-zu">· zum Aufdecken klicken</span>
        <span className="blk-leise blk-spoiler-auf">· zum Verdecken klicken</span>
      </label>
      <div className="blk-spoiler-rumpf">
        <div className="blk-spoiler-inhalt">
          {p.text && <Bloecke {...p} text={p.text} />}
        </div>
        <label htmlFor={id} className="blk-spoiler-decke" aria-label="Spoiler aufdecken" />
      </div>
    </div>
  );
}

function TeilAnzeige(p: BloeckeProps & { teil: Teil }) {
  const t = p.teil;
  switch (t.art) {
    case 'text':
      return <div className={p.textKlasse} dangerouslySetInnerHTML={{ __html: p.html(t.text) }} />;
    case 'dok':
      return <DokBlock {...p} id={t.id} />;
    case 'medien':
      return <Medien quelle={t.quelle} text={t.text} bildUrl={p.bildUrl} />;
    case 'hinweis': {
      const s = HINWEIS_STILE[t.stil];
      return (
        <aside className={'blk-hinweis blk-hinweis-' + t.stil}>
          {(t.titel || t.stil !== 'zitat') && (
            <div className="blk-hinweis-titel">
              {s.icon} {t.titel || s.label}
            </div>
          )}
          {t.text && <div className={p.textKlasse} dangerouslySetInnerHTML={{ __html: p.html(t.text) }} />}
        </aside>
      );
    }
    case 'spoiler':
      return <Spoiler {...p} titel={t.titel} text={t.text} />;
  }
}

export default function Bloecke(p: BloeckeProps) {
  const teile = zerlegeBloecke(p.text);
  // reiner Text: genau wie bisher, ohne zusätzliche Hülle
  if (teile.length === 1 && teile[0].art === 'text') return <TeilAnzeige {...p} teil={teile[0]} />;
  return (
    <div className="blk-folge">
      {teile.map((t, i) => (
        <TeilAnzeige key={i} {...p} teil={t} />
      ))}
    </div>
  );
}
