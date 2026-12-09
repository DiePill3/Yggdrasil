import { useState } from 'react';
import type { FormEvent } from 'react';
import type { Beziehung, Card, Typ } from '../types';
import { TYPEN } from '../types';

interface Props {
  card: Partial<Card>;
  ordner: string[];
  titel: string[];
  onSpeichern: (card: Partial<Card>) => void;
  onAbbrechen: () => void;
}

const liste = (s: string) =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

const BEZ_TRENNER = '→';

function bezZuText(b: Beziehung[] = []) {
  return b.map((x) => `${x.art} ${BEZ_TRENNER} ${x.zu}`).join('\n');
}

function textZuBez(s: string): Beziehung[] {
  return s
    .split('\n')
    .map((z) => z.split(/→|->/))
    .filter((t) => t.length === 2 && t[0].trim() && t[1].trim())
    .map(([art, zu]) => ({ art: art.trim(), zu: zu.trim() }));
}

export default function CardEditor({ card, ordner, titel, onSpeichern, onAbbrechen }: Props) {
  const m = card.meta ?? { titel: '', typ: 'person' as Typ };
  const [f, setF] = useState({
    titel: m.titel ?? '',
    typ: (m.typ ?? 'person') as Typ,
    ordner: card.ordner ?? '',
    tags: (m.tags ?? []).join(', '),
    aliase: (m.aliase ?? []).join(', '),
    verknuepfungen: (m.verknuepfungen ?? []).join(', '),
    beziehungen: bezZuText(m.beziehungen),
    liegt_in: m.liegt_in ?? '',
    besitzer: m.besitzer ?? '',
    datum: m.datum ?? '',
    text: card.text ?? '',
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  const speichern = (e: FormEvent) => {
    e.preventDefault();
    onSpeichern({
      id: card.id,
      ordner: f.ordner.trim(),
      text: f.text,
      meta: {
        ...m, // unbekannte Felder aus der Datei bleiben erhalten
        titel: f.titel.trim(),
        typ: f.typ,
        tags: liste(f.tags),
        aliase: liste(f.aliase),
        verknuepfungen: liste(f.verknuepfungen),
        beziehungen: textZuBez(f.beziehungen),
        liegt_in: f.liegt_in.trim() || undefined,
        besitzer: f.besitzer.trim() || undefined,
        datum: f.datum.trim() || undefined,
      },
    });
  };

  return (
    <form className="card editor" onSubmit={speichern}>
      <h1>{card.id ? 'Card bearbeiten' : 'Neue Card'}</h1>
      <datalist id="titel-liste">
        {titel.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      <datalist id="ordner-liste">
        {ordner.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>

      <div className="reihe">
        <label className="breit">
          Titel
          <input required autoFocus value={f.titel} onChange={set('titel')} />
        </label>
        <label>
          Typ
          <select value={f.typ} onChange={set('typ')}>
            {Object.entries(TYPEN).map(([k, t]) => (
              <option key={k} value={k}>
                {t.icon} {t.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="reihe">
        <label className="breit">
          Ordner
          <input list="ordner-liste" value={f.ordner} onChange={set('ordner')} placeholder="z. B. 05 Orte" />
        </label>
        <label className="breit">
          Tags <small>(mit Komma trennen)</small>
          <input value={f.tags} onChange={set('tags')} />
        </label>
      </div>

      <label>
        Andere Namen / Schreibweisen <small>(mit Komma trennen)</small>
        <input value={f.aliase} onChange={set('aliase')} />
      </label>

      <div className="reihe">
        <label className="breit">
          Liegt in
          <input list="titel-liste" value={f.liegt_in} onChange={set('liegt_in')} />
        </label>
        <label className="breit">
          Besitzer
          <input list="titel-liste" value={f.besitzer} onChange={set('besitzer')} />
        </label>
        <label>
          Datum
          <input value={f.datum} onChange={set('datum')} placeholder="z. B. 07.07.2026" />
        </label>
      </div>

      <label>
        Text <small>(Markdown; mit [[Name]] auf andere Cards verlinken)</small>
        <textarea rows={14} value={f.text} onChange={set('text')} />
      </label>

      <label>
        Verknüpfungen <small>(Namen anderer Cards, mit Komma trennen)</small>
        <input value={f.verknuepfungen} onChange={set('verknuepfungen')} />
      </label>

      <label>
        Beziehungen <small>(eine pro Zeile: „verheiratet mit → Astrid Falkenstieg“)</small>
        <textarea rows={4} value={f.beziehungen} onChange={set('beziehungen')} />
      </label>

      <div className="knoepfe">
        <button type="submit" className="primaer">
          Speichern
        </button>
        <button type="button" onClick={onAbbrechen}>
          Abbrechen
        </button>
      </div>
    </form>
  );
}
