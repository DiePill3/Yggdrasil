import type { BaumBezug } from '../baum';
import type { BildkartenBezug } from '../bildkarte';
import { lazy, Suspense } from 'react';
import type { MouseEvent } from 'react';
import type { Card, Dokument, Eigenschaft } from '../types';
import Bloecke from './Bloecke';
import { typInfo } from '../types';
import type { Resolve } from '../links';
import { renderMarkdown } from '../links';
import { zerlege, zeilen } from '../abschnitte';
import { api } from '../api';
import { istGmAbschnitt, istVerborgen } from '../wiki';
import { istGeplanteSitzung } from '../sichtbarkeit.mjs';
import '../styles/wiki-extras.css';
import type { ZeitBezug } from '../zeitstrahl';
import { ZeitstrahlBezuege } from './ZeitstrahlBezuege';
import { istQuest } from '../quests.mjs';
import type { QuestAenderung } from '../quests.mjs';
// Quest-Kopf (P17) nur nachladen, wenn eine Quest-Karte offen ist
const QuestTeil = lazy(() => import('./QuestTeil'));

// Vorschauen der Werkzeuge erst laden, wenn eine Karte wirklich einen Block enthält
const DokVorschau = lazy(() => import('./DokVorschau'));

interface Props {
  welt: string;
  card: Card;
  resolve: Resolve;
  backlinks: Card[];
  onLink: (name: string) => void;
  onOeffnen: (id: string) => void;
  onBearbeiten: () => void;
  onLoeschen: () => void;
  onDuplizieren: () => void;
  baumBezuege?: BaumBezug[];
  zeitBezuege?: ZeitBezug[];
  onDokOeffnen?: (id: string) => void;
  bildkartenBezuege?: BildkartenBezug[];
  onBildkarteOeffnen?: (dokId: string, markId: string) => void;
  /** Schaltet `meta.verborgen` (Auge-Symbol) */
  onSichtbarkeit?: () => void;
  /** Schaltet einen Abschnitt zwischen „für alle“ und „nur GM“ */
  onGmUmschalten?: (titel: string) => void;
  /** Werkzeug-Dokumente der Welt, für eingebettete Blöcke ({{dok:…}}) */
  dokumente?: Dokument[];
  /** Öffnet den Versionsverlauf (P11) */
  onVerlauf?: () => void;
  /** Questboard (P17): Ziele und Spuren der Quest ändern (abhaken, freigeben, anlegen) */
  onQuestAendern?: (a: QuestAenderung) => Promise<void>;
}

export function NameLink({ name, resolve, onLink }: { name: string; resolve: Resolve; onLink: (n: string) => void }) {
  const ziel = resolve(name);
  return (
    <button
      className={ziel ? 'chip link' : 'chip link fehlt'}
      onClick={() => onLink(name)}
      title={ziel ? `Öffnen: ${ziel.meta.titel}` : `„${name}“ gibt es noch nicht – klicken zum Anlegen`}
    >
      {ziel ? `${typInfo(ziel.meta.typ).icon} ${name}` : `+ ${name}`}
    </button>
  );
}

function Wert({ e, resolve, onLink }: { e: Eigenschaft; resolve: Resolve; onLink: (n: string) => void }) {
  if (e.art === 'verweis') {
    const liste = Array.isArray(e.wert) ? e.wert.filter(Boolean) : e.wert ? [e.wert] : [];
    if (!liste.length) return <span className="leise">–</span>;
    return (
      <span className="chips eng">
        {liste.map((n) => (
          <NameLink key={n} name={n} resolve={resolve} onLink={onLink} />
        ))}
      </span>
    );
  }
  const w = Array.isArray(e.wert) ? e.wert.join(', ') : e.wert;
  if (!w) return <span className="leise">–</span>;
  return e.art === 'auswahl' ? <span className="chip auswahl">{w}</span> : <span>{w}</span>;
}

export default function CardView(p: Props) {
  const { card, resolve } = p;
  const { meta } = card;
  const typ = typInfo(meta.typ);
  const abschnitte = zerlege(card.text);

  const klickImText = (e: MouseEvent<HTMLDivElement>) => {
    const a = (e.target as HTMLElement).closest('a[data-link]');
    if (!a) return;
    e.preventDefault();
    p.onLink(a.getAttribute('data-link')!);
  };

  return (
    <article className="card">
      <div className="card-oben">
        <div className="card-links">
          <div className="card-kopf">
            <h1>{meta.titel}</h1>
            <div className="knoepfe">
              {istVerborgen(meta) && <span className="badge-verborgen">Nicht im Wiki</span>}
              {!istVerborgen(meta) && istGeplanteSitzung(meta) && (
                <span className="badge-verborgen" title="Spieler sehen die Sitzung erst mit Status „Gespielt“">
                  Geplant · nicht im Wiki
                </span>
              )}
              <span className="typ-badge" title={card.ordner || undefined}>
                {typ.icon} {meta.untertyp || typ.label}
              </span>
              {p.onSichtbarkeit && (
                <button
                  className={istVerborgen(meta) ? 'sicht-aus' : undefined}
                  onClick={p.onSichtbarkeit}
                  title={istVerborgen(meta) ? 'Vor dem Wiki verborgen – klicken, um sie zu zeigen' : 'Im Wiki sichtbar – klicken, um sie zu verbergen'}
                >
                  {istVerborgen(meta) ? '🙈' : '👁️'}
                </button>
              )}
              <button onClick={p.onBearbeiten} title="Bearbeiten (E)">
                ✏️
              </button>
              <button onClick={p.onDuplizieren} title="Duplizieren">
                ⧉
              </button>
              {p.onVerlauf && (
                <button onClick={p.onVerlauf} title="Verlauf: frühere Fassungen vergleichen und wiederherstellen">
                  🕘
                </button>
              )}
              <button className="gefahr" onClick={p.onLoeschen} title="In den Papierkorb">
                🗑️
              </button>
            </div>
          </div>

          {((meta.aliase?.length ?? 0) > 0 || (meta.tags?.length ?? 0) > 0) && (
            <div className="tags">
              {meta.aliase?.map((t) => (
                <span key={'a' + t} className="chip alias" title="Anderer Name">
                  {t}
                </span>
              ))}
              {meta.tags?.map((t) => (
                <span key={'t' + t} className="chip tag">
                  #{t}
                </span>
              ))}
            </div>
          )}

          {p.bildkartenBezuege && p.bildkartenBezuege.length > 0 && (
            <div className="bk-hinweis-zeile">
              <span className="leise">Auf Karte</span>
              {p.bildkartenBezuege.map((b) => (
                <button
                  key={b.dokId + b.markId}
                  className="chip link"
                  onClick={() => p.onBildkarteOeffnen?.(b.dokId, b.markId)}
                  title={`${b.art === 'pin' ? 'Pin' : 'Zone'} „${b.name}“ auf der Bildkarte zeigen`}
                >
                  🗺️ {b.dokTitel}
                  {b.name && b.name !== meta.titel ? ` · ${b.name}` : ''}
                </button>
              ))}
            </div>
          )}

          {meta.eigenschaften && meta.eigenschaften.length > 0 && (
            <dl className="eigenschaften">
              {meta.eigenschaften.map((e) => (
                <div key={e.name}>
                  <dt>{e.name}</dt>
                  <dd>
                    <Wert e={e} resolve={resolve} onLink={p.onLink} />
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        {meta.bild && <img className="titelbild" src={api.bildUrl(p.welt, meta.bild)} alt="" />}
      </div>

      {istQuest(meta) && (
        <Suspense fallback={null}>
          <QuestTeil
            meta={meta}
            link={(n) => <NameLink name={n} resolve={resolve} onLink={p.onLink} />}
            aendern={p.onQuestAendern}
            kopf
          />
        </Suspense>
      )}

      <div className="abschnitte" onClick={klickImText}>
        {zeilen(abschnitte, meta.halb).map((zeile, i) => (
          <div key={i} className={zeile.length > 1 ? 'zeile zwei' : 'zeile'}>
            {zeile.map((ab, j) => (
              <section key={j} className={istGmAbschnitt(meta, ab.titel) ? 'abschnitt gm' : 'abschnitt'}>
                {ab.titel && (
                  <h2>
                    {ab.titel}
                    {istGmAbschnitt(meta, ab.titel) && <span className="gm-marke" title="Nur für die Spielleitung, nicht im Wiki">GM</span>}
                    {p.onGmUmschalten && (
                      <button
                        className="mini gm-schalter"
                        onClick={(e) => {
                          e.stopPropagation();
                          p.onGmUmschalten!(ab.titel);
                        }}
                        title={istGmAbschnitt(meta, ab.titel) ? 'Im Wiki zeigen' : 'Nur für die Spielleitung (im Wiki verbergen)'}
                      >
                        {istGmAbschnitt(meta, ab.titel) ? '🔓' : '🔒'}
                      </button>
                    )}
                  </h2>
                )}
                {ab.text ? (
                  <Suspense fallback={<div className="blk-leer">Vorschau wird geladen …</div>}>
                    <Bloecke
                      text={ab.text}
                      html={(md) => renderMarkdown(md, resolve)}
                      textKlasse="text"
                      dok={(id) => p.dokumente?.find((d) => d.id === id)}
                      bildUrl={(datei) => api.bildUrl(p.welt, datei)}
                      Vorschau={DokVorschau}
                      name={(n) => resolve(n)?.meta.titel ?? n}
                      onDokOeffnen={p.onDokOeffnen}
                      spoilerOffen
                    />
                  </Suspense>
                ) : (
                  <div className="text hinweis">{meta.hinweise?.[ab.titel] ?? ''}</div>
                )}
              </section>
            ))}
          </div>
        ))}
      </div>

      {meta.beziehungen && meta.beziehungen.length > 0 && (
        <section>
          <h3>Beziehungen</h3>
          <ul className="beziehungen">
            {meta.beziehungen.map((b, i) => (
              <li key={i}>
                <span className="art">{b.art}</span> <NameLink name={b.zu} resolve={resolve} onLink={p.onLink} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {p.baumBezuege && p.baumBezuege.length > 0 && (
        <section>
          <h3>Im Beziehungsbaum</h3>
          <ul className="beziehungen">
            {p.baumBezuege.map((b, i) => (
              <li key={i}>
                <span className="art" style={{ borderColor: b.art.farbe, color: b.art.farbe }}>
                  {b.art.gerichtet ? (b.vonSeite ? `${b.art.name} von` : `hat als ${b.art.name}`) : b.art.name}
                </span>{' '}
                <NameLink name={b.andere} resolve={resolve} onLink={p.onLink} />{' '}
                <button className="link-knopf leise" onClick={() => p.onDokOeffnen?.(b.baumId)}>
                  🌳 {b.baumTitel}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {p.zeitBezuege && <ZeitstrahlBezuege bezuege={p.zeitBezuege} onDokOeffnen={p.onDokOeffnen} />}

      {meta.verknuepfungen && meta.verknuepfungen.length > 0 && (
        <section>
          <h3>Verknüpfungen</h3>
          <div className="chips">
            {meta.verknuepfungen.map((v) => (
              <NameLink key={v} name={v} resolve={resolve} onLink={p.onLink} />
            ))}
          </div>
        </section>
      )}

      {p.backlinks.length > 0 && (
        <section>
          <h3>Erwähnt in</h3>
          <div className="chips">
            {[...p.backlinks]
              .sort((a, b) => a.meta.titel.localeCompare(b.meta.titel, 'de'))
              .map((c) => (
                <button key={c.id} className="chip link" onClick={() => p.onOeffnen(c.id)}>
                  {typInfo(c.meta.typ).icon} {c.meta.titel}
                </button>
              ))}
          </div>
        </section>
      )}
    </article>
  );
}
