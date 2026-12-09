import type { MouseEvent } from 'react';
import type { Card } from '../types';
import { TYPEN } from '../types';
import type { Resolve } from '../links';
import { renderMarkdown } from '../links';

interface Props {
  card: Card;
  resolve: Resolve;
  backlinks: Card[];
  onLink: (name: string) => void;
  onOeffnen: (id: string) => void;
  onBearbeiten: () => void;
  onLoeschen: () => void;
}

function NameLink({ name, resolve, onLink }: { name: string; resolve: Resolve; onLink: (n: string) => void }) {
  const ziel = resolve(name);
  return (
    <button
      className={ziel ? 'chip link' : 'chip link fehlt'}
      onClick={() => onLink(name)}
      title={ziel ? `Öffnen: ${ziel.meta.titel}` : `„${name}“ gibt es noch nicht – klicken zum Anlegen`}
    >
      {ziel ? `${TYPEN[ziel.meta.typ]?.icon ?? ''} ${name}` : `+ ${name}`}
    </button>
  );
}

export default function CardView({ card, resolve, backlinks, onLink, onOeffnen, onBearbeiten, onLoeschen }: Props) {
  const { meta } = card;
  const typ = TYPEN[meta.typ] ?? TYPEN.notiz;

  const klickImText = (e: MouseEvent<HTMLDivElement>) => {
    const a = (e.target as HTMLElement).closest('a[data-link]');
    if (!a) return;
    e.preventDefault();
    onLink(a.getAttribute('data-link')!);
  };

  const felder: [string, string | undefined, boolean][] = [
    ['Datum', meta.datum, false],
    ['Liegt in', meta.liegt_in, true],
    ['Besitzer', meta.besitzer, true],
  ];

  return (
    <article className="card">
      <div className="card-kopf">
        <div>
          <div className="typ">
            {typ.icon} {typ.label}
            {card.ordner && <span className="pfad"> · {card.ordner}</span>}
          </div>
          <h1>{meta.titel}</h1>
          {meta.aliase && meta.aliase.length > 0 && <div className="aliase">auch: {meta.aliase.join(', ')}</div>}
        </div>
        <div className="knoepfe">
          <button onClick={onBearbeiten}>✏️ Bearbeiten</button>
          <button className="gefahr" onClick={onLoeschen}>
            🗑️
          </button>
        </div>
      </div>

      {meta.tags && meta.tags.length > 0 && (
        <div className="tags">
          {meta.tags.map((t) => (
            <span key={t} className="chip tag">
              #{t}
            </span>
          ))}
        </div>
      )}

      {felder.some(([, v]) => v) && (
        <dl className="felder">
          {felder.map(([label, wert, verlinken]) =>
            wert ? (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{verlinken ? <NameLink name={wert} resolve={resolve} onLink={onLink} /> : wert}</dd>
              </div>
            ) : null,
          )}
        </dl>
      )}

      <div
        className="text"
        onClick={klickImText}
        dangerouslySetInnerHTML={{ __html: renderMarkdown(card.text, resolve) }}
      />

      {meta.beziehungen && meta.beziehungen.length > 0 && (
        <section>
          <h3>Beziehungen</h3>
          <ul className="beziehungen">
            {meta.beziehungen.map((b, i) => (
              <li key={i}>
                <span className="art">{b.art}</span> <NameLink name={b.zu} resolve={resolve} onLink={onLink} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {meta.verknuepfungen && meta.verknuepfungen.length > 0 && (
        <section>
          <h3>Verknüpfungen</h3>
          <div className="chips">
            {meta.verknuepfungen.map((v) => (
              <NameLink key={v} name={v} resolve={resolve} onLink={onLink} />
            ))}
          </div>
        </section>
      )}

      {backlinks.length > 0 && (
        <section>
          <h3>Erwähnt in</h3>
          <div className="chips">
            {[...backlinks]
              .sort((a, b) => a.meta.titel.localeCompare(b.meta.titel, 'de'))
              .map((c) => (
                <button key={c.id} className="chip link" onClick={() => onOeffnen(c.id)}>
                  {TYPEN[c.meta.typ]?.icon} {c.meta.titel}
                </button>
              ))}
          </div>
        </section>
      )}
    </article>
  );
}
