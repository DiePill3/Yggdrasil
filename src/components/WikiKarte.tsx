// Eine Karte im Lesemodus. Wird in der Wiki-Ansicht und für den statischen Export benutzt,
// deshalb nur echte Links (href) und keine Klick-Handler.
import type { ComponentType } from 'react';
import type { Card, Dokument, Eigenschaft } from '../types';
import { typInfo } from '../types';
import type { Resolve } from '../links';
import { zerlege, zeilen } from '../abschnitte';
import { wikiMarkdown } from '../wiki';
import Bloecke from './Bloecke';
import type { VorschauProps } from './DokVorschau';
import { istQuest } from '../quests.mjs';
import QuestTeil from './QuestTeil';

interface Props {
  card: Card;
  resolve: Resolve;
  backlinks: Card[];
  href: (c: Card) => string;
  bildUrl: (datei: string) => string;
  /** Eingebettete Werkzeug-Dokumente ({{dok:…}}), schon gefiltert mit `wikiDokumente`; verborgene werden nicht gezeigt */
  dokumente?: Dokument[];
  Vorschau?: ComponentType<VorschauProps>;
  /** Anzeigename verknüpfter Karten in Vorschauen; null = vor dem Wiki verborgen */
  name?: (karte: string) => string | null;
}

const KeineVorschau = () => null;

function Name({ name, resolve, href }: { name: string; resolve: Resolve; href: (c: Card) => string }) {
  const ziel = resolve(name);
  if (!ziel) return <span className="wk-chip">{name}</span>;
  return (
    <a className="wk-chip wk-link" href={href(ziel)}>
      {typInfo(ziel.meta.typ).icon} {name}
    </a>
  );
}

function Wert({ e, resolve, href }: { e: Eigenschaft; resolve: Resolve; href: (c: Card) => string }) {
  if (e.art === 'verweis') {
    const liste = Array.isArray(e.wert) ? e.wert.filter(Boolean) : e.wert ? [e.wert] : [];
    if (!liste.length) return <span className="wk-leise">–</span>;
    return (
      <span className="wk-chips">
        {liste.map((n) => (
          <Name key={n} name={n} resolve={resolve} href={href} />
        ))}
      </span>
    );
  }
  const w = Array.isArray(e.wert) ? e.wert.join(', ') : e.wert;
  return w ? <span>{w}</span> : <span className="wk-leise">–</span>;
}

export default function WikiKarte({ card, resolve, backlinks, href, bildUrl, dokumente, Vorschau, name }: Props) {
  const { meta } = card;
  const typ = typInfo(meta.typ);
  const eig = (meta.eigenschaften ?? []).filter((e) => (Array.isArray(e.wert) ? e.wert.some(Boolean) : !!e.wert));
  const abschnitte = zerlege(card.text).filter((a) => a.text);

  return (
    <article className="wk-karte">
      <div className="wk-oben">
        <div className="wk-links">
          <div className="wk-typ">
            {typ.icon} {meta.untertyp || typ.label}
          </div>
          <h1>{meta.titel}</h1>
          {((meta.aliase?.length ?? 0) > 0 || (meta.tags?.length ?? 0) > 0) && (
            <div className="wk-chips">
              {meta.aliase?.map((t) => (
                <span key={'a' + t} className="wk-chip wk-alias">
                  {t}
                </span>
              ))}
              {meta.tags?.map((t) => (
                <span key={'t' + t} className="wk-chip wk-tag">
                  #{t}
                </span>
              ))}
            </div>
          )}
          {eig.length > 0 && (
            <dl className="wk-eigenschaften">
              {eig.map((e) => (
                <div key={e.name}>
                  <dt>{e.name}</dt>
                  <dd>
                    <Wert e={e} resolve={resolve} href={href} />
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        {meta.bild && <img className="wk-bild" src={bildUrl(meta.bild)} alt="" />}
      </div>

      {/* Quest (P17): freigegebene Ziele und Spuren – schon gefiltert (sichtbarkeit.mjs) */}
      {istQuest(meta) && <QuestTeil meta={meta} link={(n) => <Name name={n} resolve={resolve} href={href} />} kopf />}

      {zeilen(abschnitte, meta.halb).map((zeile, i) => (
        <div key={i} className={zeile.length > 1 ? 'wk-zeile wk-zwei' : 'wk-zeile'}>
          {zeile.map((ab, j) => (
            <section key={j} className="wk-abschnitt">
              {ab.titel && <h2>{ab.titel}</h2>}
              <Bloecke
                text={ab.text}
                html={(md) => wikiMarkdown(md, resolve, href)}
                textKlasse="wk-text"
                dok={(id) => {
                  return dokumente?.find((x) => x.id === id);
                }}
                bildUrl={bildUrl}
                Vorschau={Vorschau ?? KeineVorschau}
                name={name}
                verbergen={(d) => d.verborgen === true || !Vorschau}
              />
            </section>
          ))}
        </div>
      ))}

      {meta.beziehungen && meta.beziehungen.length > 0 && (
        <section className="wk-abschnitt">
          <h2>Beziehungen</h2>
          <ul className="wk-liste">
            {meta.beziehungen.map((b, i) => (
              <li key={i}>
                <span className="wk-leise">{b.art}</span> <Name name={b.zu} resolve={resolve} href={href} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {meta.verknuepfungen && meta.verknuepfungen.length > 0 && (
        <section className="wk-abschnitt">
          <h2>Siehe auch</h2>
          <div className="wk-chips">
            {meta.verknuepfungen.map((v) => (
              <Name key={v} name={v} resolve={resolve} href={href} />
            ))}
          </div>
        </section>
      )}

      {backlinks.length > 0 && (
        <section className="wk-abschnitt">
          <h2>Erwähnt in</h2>
          <div className="wk-chips">
            {[...backlinks]
              .sort((a, b) => a.meta.titel.localeCompare(b.meta.titel, 'de'))
              .map((c) => (
                <a key={c.id} className="wk-chip wk-link" href={href(c)}>
                  {typInfo(c.meta.typ).icon} {c.meta.titel}
                </a>
              ))}
          </div>
        </section>
      )}
    </article>
  );
}
