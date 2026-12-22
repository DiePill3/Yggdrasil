// Questboard (P17): Anschlagbrett mit vier Spalten (Gerücht · Angenommen · Erledigt · Gescheitert).
// Jede Quest ist ein Zettel; die Spielleitung zieht Zettel zwischen den Spalten, gibt Quests, Ziele und Spuren frei.
// Spieler (Spieltisch) sehen nur Freigegebenes (Server-Filter, sichtbarkeit.mjs) und setzen eigene Notiz und Stern.
// `Brett` ist die Fläche (Spieltisch, Werkzeug), der Standard-Export das Werkzeug mit gespeicherter Voreinstellung.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Card, Dokument } from '../types';
import type { QuestAenderung, QuestStatus, Sortierung, NotizEintrag, QuestboardDaten } from '../quests.mjs';
import {
  QUEST_FELDER,
  QUEST_STATUS,
  PRIORITAETEN,
  SORTIERUNGEN,
  filterWerte,
  istQuest,
  questboardDaten,
  questPrioritaet,
  questStatus,
  questText,
  questVerweise,
  questZiele,
  questSpuren,
  questsFuerBrett,
} from '../quests.mjs';
import { istVerborgen } from '../sichtbarkeit.mjs';
import { api } from '../api';
import { useLiveAbfrage } from '../live';
import { heute, sitzungen, tagVon } from '../sitzungen';
import { zerlege } from '../abschnitte';
import { istGmAbschnitt } from '../sichtbarkeit.mjs';
import QuestTeil, { Fortschritt, STATUS_ICON } from './QuestTeil';
import { useGrob } from '../mobil';
import { statusText, useAutoSpeichern } from './useAutoSpeichern';
import '../styles/quests.css';

export type BrettRolle = 'dm' | 'spieler' | 'vorschau';

export interface BrettProps {
  welt: string;
  /** Spielleitung: alle Karten; Spieler/Vorschau: gefiltert wie am Spieltisch */
  cards: Card[];
  rolle: BrettRolle;
  /** Kartenname → Link/Chip (Detail) */
  link: (name: string) => ReactNode;
  onOeffnen: (c: Card) => void;
  /** nach einer Änderung der Spielleitung (eigene Ereignisse kommen im selben Tab nicht an) */
  onGeaendert?: () => void;
  onNeueQuest?: () => void;
  /** Voreinstellung aus dem Werkzeug-Dokument; Änderungen melden */
  einstellung?: QuestboardDaten;
  onEinstellung?: (e: QuestboardDaten) => void;
  kopf?: ReactNode;
}

/** Kleine, feste Neigung je Zettel (aus der ID), damit das Brett nicht wie eine Tabelle aussieht */
function neigung(id: string) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return ((Math.abs(h) % 7) - 3) * 0.45;
}

/** Sitzung, in der gerade gespielt wird: die letzte mit Datum bis heute, sonst die letzte überhaupt */
function aktuelleSitzung(cards: Card[]): string | undefined {
  const liste = sitzungen(cards);
  const tag = tagVon(heute());
  const bisHeute = liste.filter((s) => s.tag !== null && tag !== null && s.tag <= tag);
  return (bisHeute.at(-1) ?? liste.at(-1))?.card.meta.titel;
}

function Zettel({
  c,
  rolle,
  stern,
  sterneAnzahl,
  notiz,
  gewaehlt,
  onWaehlen,
  ziehbar,
}: {
  c: Card;
  rolle: BrettRolle;
  stern: boolean;
  sterneAnzahl: number;
  notiz: boolean;
  gewaehlt: boolean;
  onWaehlen: () => void;
  ziehbar: boolean;
}) {
  const m = c.meta;
  const auftraggeber = questVerweise(m, QUEST_FELDER.auftraggeber);
  const ort = questVerweise(m, QUEST_FELDER.ort);
  const belohnung = questText(m, QUEST_FELDER.belohnung);
  const prio = questPrioritaet(m);
  const verborgen = rolle === 'dm' && istVerborgen(m);
  const geheimeZiele = rolle === 'dm' ? questZiele(m).filter((z) => !z.frei).length + questSpuren(m).filter((s) => !s.frei).length : 0;
  return (
    <button
      type="button"
      className={'qb-zettel qb-prio-' + prio + (gewaehlt ? ' gewaehlt' : '') + (verborgen ? ' qb-verborgen' : '')}
      style={{ transform: `rotate(${neigung(c.id)}deg)` }}
      draggable={ziehbar}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/x-quest', c.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      onClick={onWaehlen}
      title={ziehbar ? 'Klicken für Einzelheiten, ziehen in eine andere Spalte' : 'Klicken für Einzelheiten'}
    >
      <span className="qb-nadel" aria-hidden />
      <span className="qb-zettel-titel">
        {prio === 'Hoch' && <span className="qb-dringend" title="Priorität hoch">!</span>}
        {m.titel}
      </span>
      {(auftraggeber.length > 0 || ort.length > 0) && (
        <span className="qb-zettel-zeile">
          {auftraggeber.length > 0 && <span title="Auftraggeber">👤 {auftraggeber.join(', ')}</span>}
          {ort.length > 0 && <span title="Ort">📍 {ort.join(', ')}</span>}
        </span>
      )}
      {belohnung && <span className="qb-zettel-zeile qb-lohn" title="Belohnung">💰 {belohnung}</span>}
      <span className="qb-zettel-fuss">
        <Fortschritt meta={m} />
        {verborgen && <span className="qb-marke" title="Spieler sehen diese Quest nicht">🔒 verborgen</span>}
        {geheimeZiele > 0 && !verborgen && (
          <span className="qb-marke" title="Ziele/Spuren, die Spieler noch nicht sehen">
            🔒 {geheimeZiele}
          </span>
        )}
        {notiz && <span title="Eigene Notiz">📝</span>}
        {rolle === 'spieler' && stern && <span className="qb-stern an" title="Mein Stern">★</span>}
        {rolle === 'dm' && sterneAnzahl > 0 && (
          <span className="qb-stern an" title={`${sterneAnzahl} ${sterneAnzahl === 1 ? 'Spieler hat' : 'Spieler haben'} einen Stern gesetzt`}>
            ★{sterneAnzahl}
          </span>
        )}
      </span>
    </button>
  );
}

/** Einzelheiten zu einer Quest: Eigenschaften, Auftrag, Ziele/Spuren, Notiz und Stern bzw. DM-Steuerung */
function Detail({
  c,
  p,
  alleTitel,
  eigene,
  dmNotizen,
  onNotiz,
  aendern,
  onSchliessen,
}: {
  c: Card;
  p: BrettProps;
  alleTitel: string[];
  eigene?: NotizEintrag;
  dmNotizen: { name: string; e: NotizEintrag }[];
  onNotiz: (e: { notiz?: string; stern?: boolean }) => Promise<void>;
  aendern: (a: QuestAenderung) => Promise<void>;
  onSchliessen: () => void;
}) {
  const m = c.meta;
  const dm = p.rolle === 'dm';
  // `basis` = Stand auf dem Server; gespeichert, solange das Feld ihm gleicht
  const [notiz, setNotiz] = useState(eigene?.notiz ?? '');
  const [basis, setBasis] = useState(eigene?.notiz ?? '');
  const gespeichert = notiz === basis;
  // Neuer Stand vom Server (anderer Tab): nur übernehmen, wenn hier nichts Ungespeichertes steht
  const stand = useRef({ notiz, basis });
  stand.current = { notiz, basis };
  useEffect(() => {
    const neu = eigene?.notiz ?? '';
    if (stand.current.notiz === stand.current.basis) setNotiz(neu);
    setBasis(neu);
  }, [eigene?.notiz]);
  // Notiz kurz nach dem Tippen speichern
  useEffect(() => {
    if (gespeichert) return;
    const gesendet = notiz;
    const t = setTimeout(() => void onNotiz({ notiz: gesendet }).then(() => setBasis(gesendet)), 700);
    return () => clearTimeout(t);
  }, [notiz, gespeichert]); // eslint-disable-line react-hooks/exhaustive-deps
  const auftrag = zerlege(c.text).filter((a) => !istGmAbschnitt(m, a.titel) && /^(auftrag|beschreibung|)$/i.test(a.titel.trim()))[0]?.text;
  const status = questStatus(m);
  const felder: [string, string[]][] = [
    [QUEST_FELDER.auftraggeber, questVerweise(m, QUEST_FELDER.auftraggeber)],
    [QUEST_FELDER.ort, questVerweise(m, QUEST_FELDER.ort)],
    [QUEST_FELDER.angenommen, questVerweise(m, QUEST_FELDER.angenommen)],
    [QUEST_FELDER.erledigt, questVerweise(m, QUEST_FELDER.erledigt)],
  ];
  const belohnung = questText(m, QUEST_FELDER.belohnung);
  return (
    <aside className="qb-detail" aria-label={`Quest ${m.titel}`}>
      <div className="qb-detail-kopf">
        <h2>{m.titel}</h2>
        <button className="mini" onClick={onSchliessen} title="Schließen" aria-label="Schließen">
          ✕
        </button>
      </div>
      {dm && (
        <div className="qb-detail-dm">
          <label>
            Status{' '}
            <select value={status} onChange={(e) => void aendern({ art: 'status', status: e.target.value as QuestStatus, sitzung: aktuelleSitzung(p.cards) })}>
              {QUEST_STATUS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Priorität{' '}
            <select value={questPrioritaet(m)} onChange={(e) => void aendern({ art: 'prioritaet', wert: e.target.value as (typeof PRIORITAETEN)[number] })}>
              {PRIORITAETEN.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <button
            className={istVerborgen(m) ? 'primaer' : ''}
            onClick={() => void aendern({ art: 'freigeben', frei: istVerborgen(m) })}
            title={istVerborgen(m) ? 'Spieler sehen diese Quest noch nicht' : 'Spieler sehen diese Quest (freigegebene Ziele und Spuren)'}
          >
            {istVerborgen(m) ? '👁 Für Spieler freigeben' : '🔒 Vor Spielern verbergen'}
          </button>
        </div>
      )}
      <dl className="qb-felder">
        {felder
          .filter(([, w]) => w.length)
          .map(([n, w]) => (
            <div key={n}>
              <dt>{n}</dt>
              <dd>
                {w.map((x) => (
                  <span key={x}>{p.link(x)}</span>
                ))}
              </dd>
            </div>
          ))}
        {belohnung && (
          <div>
            <dt>{QUEST_FELDER.belohnung}</dt>
            <dd>{belohnung}</dd>
          </div>
        )}
      </dl>
      {auftrag && <p className="qb-auftrag">{auftrag.length > 400 ? auftrag.slice(0, 400) + ' …' : auftrag}</p>}
      <QuestTeil meta={m} link={p.link} aendern={dm ? aendern : undefined} titel={alleTitel} kopf />
      {p.rolle === 'spieler' && (
        <section className="qb-eigenes">
          <h3>
            Meine Notiz
            <button
              className={'qb-stern-knopf' + (eigene?.stern ? ' an' : '')}
              onClick={() => void onNotiz({ stern: !eigene?.stern })}
              title={eigene?.stern ? 'Stern entfernen' : 'Mit Stern als wichtig markieren (nur für dich)'}
              aria-pressed={!!eigene?.stern}
            >
              {eigene?.stern ? '★' : '☆'}
            </button>
          </h3>
          <textarea
            value={notiz}
            maxLength={2000}
            placeholder="Nur du siehst diese Notiz (und die Spielleitung)."
            onChange={(e) => setNotiz(e.target.value)}
          />
          <span className="qt-leer">{gespeichert ? 'gespeichert' : 'ungespeichert …'}</span>
        </section>
      )}
      {dm && dmNotizen.length > 0 && (
        <section className="qb-eigenes">
          <h3>Notizen der Spieler</h3>
          <ul className="qb-spieler-notizen">
            {dmNotizen.map(({ name, e }) => (
              <li key={name}>
                <b>
                  {name}
                  {e.stern ? ' ★' : ''}
                </b>
                {e.notiz ? `: ${e.notiz}` : ''}
              </li>
            ))}
          </ul>
        </section>
      )}
      <button className="qb-oeffnen" onClick={() => p.onOeffnen(c)}>
        Ganze Karte öffnen ↗
      </button>
    </aside>
  );
}

export function Brett(p: BrettProps) {
  const dm = p.rolle === 'dm';
  // Finger (P19): Ziehen per HTML5-DnD geht auf Touch nicht – Status unter jedem Zettel wählen
  const grob = useGrob();
  const [filter, setFilter] = useState(p.einstellung?.filter ?? { ort: '', auftraggeber: '', sitzung: '' });
  const [sortierung, setSortierung] = useState<Sortierung>(p.einstellung?.sortierung ?? 'prioritaet');
  const [suche, setSuche] = useState('');
  const [gewaehlt, setGewaehlt] = useState<string | null>(null);
  const [ueber, setUeber] = useState<QuestStatus | null>(null);
  const [fehler, setFehler] = useState('');
  // Gezogene Zettel sofort in der neuen Spalte zeigen, bis der neue Stand vom Server da ist
  const [vorab, setVorab] = useState<Record<string, QuestStatus>>({});
  useEffect(() => setVorab({}), [p.cards]);

  // Notizen und Sterne (eigene bzw. bei der Spielleitung alle); live bei Ereignis „quests“
  const [eigene, setEigene] = useState<Record<string, NotizEintrag>>({});
  const [alle, setAlle] = useState<{ alle: Record<string, Record<string, NotizEintrag>>; namen: Map<string, string> }>({ alle: {}, namen: new Map() });
  useLiveAbfrage(
    p.welt,
    () =>
      api.questNotizen(p.welt).then((r) => {
        if (r.notizen) setEigene(r.notizen);
        if (r.alle) setAlle({ alle: r.alle, namen: new Map((r.spieler ?? []).map((s) => [s.id, s.name])) });
      }),
    (e) => e.art === 'quests',
    { aktiv: p.rolle !== 'vorschau', nurLive: true },
  );

  const sterne = useMemo(() => {
    if (p.rolle === 'spieler') return new Set(Object.entries(eigene).filter(([, e]) => e.stern).map(([q]) => q));
    const s = new Set<string>();
    for (const m of Object.values(alle.alle)) for (const [q, e] of Object.entries(m)) if (e.stern) s.add(q);
    return s;
  }, [eigene, alle, p.rolle]);
  const sterneAnzahl = (q: string) => Object.values(alle.alle).filter((m) => m[q]?.stern).length;

  useEffect(() => {
    p.onEinstellung?.({ filter, sortierung, spalten: p.einstellung?.spalten ?? [...QUEST_STATUS] });
  }, [filter, sortierung]); // eslint-disable-line react-hooks/exhaustive-deps

  const karten = useMemo(
    () => p.cards.map((c) => (vorab[c.id] ? { ...c, meta: { ...c.meta, eigenschaften: [...(c.meta.eigenschaften ?? []).filter((e) => !/^(status|stand)$/i.test(e.name)), { name: 'Status', art: 'auswahl' as const, wert: vorab[c.id] }] } } : c)),
    [p.cards, vorab],
  );
  const spalten = useMemo(() => questsFuerBrett(karten, { ...filter, suche }, sortierung, sterne), [karten, filter, suche, sortierung, sterne]);
  const werte = useMemo(() => filterWerte(p.cards), [p.cards]);
  const alleTitel = useMemo(() => p.cards.map((c) => c.meta.titel).sort((a, b) => a.localeCompare(b, 'de')), [p.cards]);
  const anzahl = karten.filter((c) => istQuest(c.meta)).length;
  const sichtbareSpalten = p.einstellung?.spalten?.length ? p.einstellung.spalten : QUEST_STATUS;
  const auswahl = gewaehlt ? karten.find((c) => c.id === gewaehlt) : undefined;

  const aendern = async (id: string, a: QuestAenderung) => {
    setFehler('');
    try {
      await api.questAendern(p.welt, id, a);
      p.onGeaendert?.();
    } catch (e) {
      setFehler(e instanceof Error ? e.message : String(e));
      setVorab({});
      throw e;
    }
  };
  const ablegen = (id: string, status: QuestStatus) => {
    const c = p.cards.find((x) => x.id === id);
    if (!c || questStatus(c.meta) === status) return;
    setVorab((v) => ({ ...v, [id]: status }));
    void aendern(id, { art: 'status', status, sitzung: aktuelleSitzung(p.cards) }).catch(() => {});
  };
  const notizSetzen = async (quest: string, e: { notiz?: string; stern?: boolean }) => {
    setFehler('');
    try {
      const r = await api.questNotiz(p.welt, { quest, ...e });
      setEigene(r.notizen);
    } catch (err) {
      setFehler(err instanceof Error ? err.message : String(err));
    }
  };

  const filterWahl = (art: 'ort' | 'auftraggeber' | 'sitzung', label: string) =>
    werte[art].length > 0 && (
      <label className="qb-filter">
        {label}
        <select value={filter[art]} onChange={(e) => setFilter({ ...filter, [art]: e.target.value })}>
          <option value="">alle</option>
          {werte[art].map((w) => (
            <option key={w}>{w}</option>
          ))}
        </select>
      </label>
    );

  return (
    <div className="qb">
      <div className="qb-leiste">
        {p.kopf}
        <input type="search" className="qb-suche" placeholder="Quests durchsuchen …" value={suche} onChange={(e) => setSuche(e.target.value)} />
        {filterWahl('ort', 'Ort')}
        {filterWahl('auftraggeber', 'Auftraggeber')}
        {filterWahl('sitzung', 'Sitzung')}
        <label className="qb-filter">
          Sortieren
          <select value={sortierung} onChange={(e) => setSortierung(e.target.value as Sortierung)}>
            {(Object.keys(SORTIERUNGEN) as Sortierung[])
              .filter((s) => s !== 'stern' || p.rolle !== 'vorschau')
              .map((s) => (
                <option key={s} value={s}>
                  {s === 'stern' && dm ? 'Sterne der Spieler' : SORTIERUNGEN[s]}
                </option>
              ))}
          </select>
        </label>
        {dm && p.onNeueQuest && (
          <button className="primaer" onClick={p.onNeueQuest}>
            ＋ Neue Quest
          </button>
        )}
      </div>
      {fehler && (
        <p className="qt-fehler" onClick={() => setFehler('')}>
          {fehler}
        </p>
      )}
      <div className={'qb-flaeche' + (auswahl ? ' mit-detail' : '')}>
        <div className="qb-brett" style={{ gridTemplateColumns: `repeat(${sichtbareSpalten.length}, minmax(170px, 1fr))` }}>
          {sichtbareSpalten.map((s) => (
            <section
              key={s}
              className={'qb-spalte qb-spalte-' + s + (ueber === s ? ' ueber' : '')}
              onDragOver={
                dm
                  ? (e) => {
                      if (![...e.dataTransfer.types].includes('text/x-quest')) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      setUeber(s);
                    }
                  : undefined
              }
              onDragLeave={dm ? () => setUeber((u) => (u === s ? null : u)) : undefined}
              onDrop={
                dm
                  ? (e) => {
                      e.preventDefault();
                      setUeber(null);
                      const id = e.dataTransfer.getData('text/x-quest');
                      if (id) ablegen(id, s);
                    }
                  : undefined
              }
            >
              <h3 className="qb-spalte-kopf">
                <span>
                  {STATUS_ICON[s]} {s}
                </span>
                <span className="qb-anzahl">{spalten[s].length}</span>
              </h3>
              <div className="qb-zettel-liste">
                {spalten[s].map((c) => {
                  const zettel = (
                  <Zettel
                    key={c.id}
                    c={c}
                    rolle={p.rolle}
                    stern={sterne.has(c.id)}
                    sterneAnzahl={dm ? sterneAnzahl(c.id) : 0}
                    notiz={p.rolle === 'spieler' && !!eigene[c.id]?.notiz}
                    gewaehlt={c.id === gewaehlt}
                    ziehbar={dm}
                    onWaehlen={() => setGewaehlt(c.id === gewaehlt ? null : c.id)}
                  />
                  );
                  if (!dm || !grob) return zettel;
                  return (
                    <div key={c.id} className="qb-zettel-touch">
                      {zettel}
                      <select
                        className="qb-status-wahl"
                        value={s}
                        aria-label={`Status von „${c.meta.titel}“`}
                        onChange={(e) => ablegen(c.id, e.target.value as QuestStatus)}
                      >
                        {QUEST_STATUS.map((x) => (
                          <option key={x} value={x}>
                            {STATUS_ICON[x]} {x}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
                {!spalten[s].length && <p className="qb-leer">{dm && anzahl ? (grob ? 'Status am Zettel wählen' : 'Zettel hierher ziehen') : '–'}</p>}
              </div>
            </section>
          ))}
        </div>
        {auswahl && (
          <Detail
            key={auswahl.id}
            c={auswahl}
            p={p}
            alleTitel={alleTitel}
            eigene={eigene[auswahl.id]}
            dmNotizen={
              dm
                ? Object.entries(alle.alle)
                    .filter(([, m]) => m[auswahl.id])
                    .map(([sp, m]) => ({ name: alle.namen.get(sp) ?? sp, e: m[auswahl.id] }))
                : []
            }
            onNotiz={(e) => notizSetzen(auswahl.id, e)}
            aendern={(a) => aendern(auswahl.id, a)}
            onSchliessen={() => setGewaehlt(null)}
          />
        )}
      </div>
      {anzahl === 0 && (
        <p className="qb-hilfe">
          {dm
            ? 'Noch keine Quests. „＋ Neue Quest“ legt eine Karte mit der Vorlage „Quest“ an (Ereignis › Quest).'
            : 'Die Spielleitung hat noch keine Aufträge ausgehängt.'}
        </p>
      )}
    </div>
  );
}

interface WerkzeugProps {
  welt: string;
  dokument: Dokument;
  cards: Card[];
  link: (name: string) => ReactNode;
  onSpeichern: (d: Dokument) => Promise<void>;
  onLoeschen: () => void;
  onOeffnen: (c: Card) => void;
  onGeaendert: () => void;
  onNeueQuest: () => void;
}

/** Werkzeug „Questboard“ der Arbeitsfläche: Titel und Voreinstellung (Filter, Sortierung) werden gespeichert. */
export default function Questboard(p: WerkzeugProps) {
  const [titel, setTitel] = useState(p.dokument.titel);
  const [daten, setDaten] = useState<QuestboardDaten>(() => questboardDaten(p.dokument.daten));
  const status = useAutoSpeichern(p.dokument, titel, daten, p.onSpeichern);
  const spalten = daten.spalten;
  return (
    <div className="werkzeug qb-werkzeug">
      <div className="werkzeug-kopf">
        <span className="typ-badge">📌 Questboard</span>
        <input className="werkzeug-titel" value={titel} onChange={(e) => setTitel(e.target.value)} aria-label="Titel" />
        <span className={'speicher-status ' + status}>{statusText(status)}</span>
        <span className="qb-spaltenwahl" title="Welche Spalten das Brett (und der Block in Karten) zeigt">
          {QUEST_STATUS.map((s) => (
            <label key={s}>
              <input
                type="checkbox"
                checked={spalten.includes(s)}
                onChange={() => {
                  const neu = spalten.includes(s) ? spalten.filter((x) => x !== s) : QUEST_STATUS.filter((x) => x === s || spalten.includes(x));
                  if (neu.length) setDaten({ ...daten, spalten: neu });
                }}
              />
              {s}
            </label>
          ))}
        </span>
        <button className="gefahr" onClick={p.onLoeschen} title="Questboard in den Papierkorb (die Quest-Karten bleiben)">
          🗑️
        </button>
      </div>
      <Brett
        welt={p.welt}
        cards={p.cards}
        rolle="dm"
        link={p.link}
        onOeffnen={p.onOeffnen}
        onGeaendert={p.onGeaendert}
        onNeueQuest={p.onNeueQuest}
        einstellung={daten}
        onEinstellung={(e) => setDaten((d) => (JSON.stringify(d.filter) === JSON.stringify(e.filter) && d.sortierung === e.sortierung ? d : { ...d, filter: e.filter, sortierung: e.sortierung }))}
      />
    </div>
  );
}
