// „Was die Gruppe weiß“ (P7): freigegebene Karten nach der Sitzung, in der sie bekannt wurden, mit Suche.
// Bekommt nur sichtbare Karten (sichtbarkeit.mjs) – geplante Sitzungen und verborgene Karten fehlen schon.
import { useMemo, useState } from 'react';
import type { Card } from '../types';
import { typInfo } from '../types';
import type { Resolve } from '../links';
import { wikiTrifft } from '../wiki';
import type { Sitzung } from '../sitzungen';
import { freigabenZuordnen, gespielt, istSitzung, sitzungen } from '../sitzungen';
import { sitzungsName } from './Rueckblicke';
import { QUEST_STATUS, istQuest, questStatus } from '../quests.mjs';
import { Fortschritt, STATUS_ICON } from './QuestTeil';

export default function GruppenWissen({ cards, resolve, href }: { cards: Card[]; resolve: Resolve; href: (c: Card) => string }) {
  const [suche, setSuche] = useState('');
  const liste = useMemo(() => sitzungen(cards).filter(gespielt), [cards]);
  const karten = useMemo(() => cards.filter((c) => !istSitzung(c.meta)), [cards]);
  const zu = useMemo(() => freigabenZuordnen(karten, liste, resolve), [karten, liste, resolve]);
  const treffer = suche.trim() ? karten.filter((c) => wikiTrifft(c, suche)) : karten;

  const gruppen: { s: Sitzung | null; karten: Card[] }[] = [...liste].reverse().map((s) => ({ s, karten: [] as Card[] }));
  const ohne: Card[] = [];
  for (const c of treffer) {
    const z = zu.get(c.id);
    const g = z && gruppen.find((x) => x.s === z.sitzung);
    if (g) g.karten.push(c);
    else ohne.push(c);
  }
  gruppen.push({ s: null, karten: ohne });
  const sichtbar = gruppen.filter((g) => g.karten.length || (!suche.trim() && g.s));
  // Questboard (P17): Aufträge nach Stand, mit Fortschritt der freigegebenen Ziele
  const quests = treffer.filter((c) => istQuest(c.meta));

  return (
    <div className="gw">
      <div className="gw-kopf">
        <h1>🧠 Was die Gruppe weiß</h1>
        <input
          type="search"
          className="gw-suche"
          placeholder="Im Wissen der Gruppe suchen …"
          value={suche}
          onChange={(e) => setSuche(e.target.value)}
        />
      </div>
      <p className="wk-leise">
        {treffer.length} {treffer.length === 1 ? 'Eintrag' : 'Einträge'}, geordnet nach der Sitzung, in der sie bekannt wurden.
      </p>
      {quests.length > 0 && (
        <section className="gw-gruppe gw-quests">
          <h2>📌 Aufträge</h2>
          {QUEST_STATUS.map((s) => {
            const liste = quests.filter((c) => questStatus(c.meta) === s);
            if (!liste.length) return null;
            return (
              <div key={s} className="wk-chips" title={s}>
                <span className={'qb-status qb-status-' + s}>
                  {STATUS_ICON[s]} {s}
                </span>
                {liste.map((c) => (
                  <a key={c.id} className="wk-chip wk-link" href={href(c)}>
                    {c.meta.titel}
                    <Fortschritt meta={c.meta} />
                  </a>
                ))}
              </div>
            );
          })}
        </section>
      )}
      {sichtbar.length === 0 && <p className="wk-leer">Nichts gefunden.</p>}
      {sichtbar.map((g) => (
        <section key={g.s?.card.id ?? '~ohne'} className="gw-gruppe">
          <h2>
            {g.s ? (
              <>
                <a href={href(g.s.card)}>{sitzungsName(g.s)}</a>
                {g.s.datum && <span className="wk-leise gw-datum"> · {g.s.datum}</span>}
              </>
            ) : (
              <span>Schon vorher bekannt</span>
            )}
          </h2>
          {g.karten.length ? (
            <div className="wk-chips">
              {[...g.karten]
                .sort((a, b) => a.meta.typ.localeCompare(b.meta.typ) || a.meta.titel.localeCompare(b.meta.titel, 'de'))
                .map((c) => (
                  <a key={c.id} className="wk-chip wk-link" href={href(c)} title={c.meta.untertyp || typInfo(c.meta.typ).label}>
                    {typInfo(c.meta.typ).icon} {c.meta.titel}
                  </a>
                ))}
            </div>
          ) : (
            <p className="wk-leise">In dieser Sitzung wurde nichts Neues freigegeben.</p>
          )}
        </section>
      ))}
    </div>
  );
}
