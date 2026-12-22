// Ziele (Abhakliste) und Spuren einer Quest (P17). Lesemodus für Wiki, Spieltisch und Export (nur echte Links,
// keine Effekte), Bearbeiten für die Spielleitung in der Kartenansicht und im Questboard.
// Spieler bekommen die Karte schon gefiltert (nur freigegebene Ziele/Spuren, sichtbarkeit.mjs).
import { useState } from 'react';
import type { ReactNode } from 'react';
import type { Meta } from '../types';
import type { QuestAenderung } from '../quests.mjs';
import { fortschritt, questSpuren, questStatus, questZiele } from '../quests.mjs';
import '../styles/quests.css';

export const STATUS_ICON: Record<string, string> = { Gerücht: '🗣️', Angenommen: '🤝', Erledigt: '✅', Gescheitert: '✖️' };

interface Props {
  meta: Meta;
  /** Kartenname → Link oder Chip */
  link: (name: string) => ReactNode;
  /** Spielleitung: Änderung an den Server (quests.mjs); ohne = nur lesen */
  aendern?: (a: QuestAenderung) => Promise<unknown>;
  /** Vorschläge für Verweise der Spuren (Kartentitel) */
  titel?: string[];
  /** Kopfzeile (Status, Fortschritt) zeigen */
  kopf?: boolean;
}

export function Fortschritt({ meta }: { meta: Meta }) {
  const p = fortschritt(meta);
  if (!p.alle) return null;
  return (
    <span className="qb-fortschritt" title={`${p.erledigt} von ${p.alle} Zielen erledigt`}>
      <span className="qb-balken">
        <span style={{ width: `${Math.round((p.erledigt / p.alle) * 100)}%` }} />
      </span>
      {p.erledigt}/{p.alle}
    </span>
  );
}

function Neu({ platzhalter, mitKarten, titel, onNeu }: { platzhalter: string; mitKarten?: boolean; titel?: string[]; onNeu: (text: string, karten: string[]) => void }) {
  const [text, setText] = useState('');
  const [karten, setKarten] = useState('');
  const [listeId] = useState(() => 'qt-titel-' + Math.random().toString(36).slice(2, 8));
  const los = () => {
    const k = karten.split(',').map((x) => x.trim()).filter(Boolean);
    if (!text.trim() && !k.length) return;
    onNeu(text, k);
    setText('');
    setKarten('');
  };
  return (
    <form
      className="qt-neu"
      onSubmit={(e) => {
        e.preventDefault();
        los();
      }}
    >
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder={platzhalter} maxLength={300} />
      {mitKarten && (
        <>
          <input value={karten} onChange={(e) => setKarten(e.target.value)} placeholder="Karten (mit Komma)" list={listeId} className="qt-karten-feld" />
          <datalist id={listeId}>{titel?.map((t) => <option key={t} value={t} />)}</datalist>
        </>
      )}
      <button type="submit" className="mini">
        ＋
      </button>
    </form>
  );
}

export default function QuestTeil({ meta, link, aendern, titel, kopf }: Props) {
  const ziele = questZiele(meta);
  const spuren = questSpuren(meta);
  const [fehler, setFehler] = useState('');
  const dm = !!aendern;
  const los = (a: QuestAenderung) => {
    setFehler('');
    aendern?.(a).catch((e: unknown) => setFehler(e instanceof Error ? e.message : String(e)));
  };
  if (!dm && !ziele.length && !spuren.length && !kopf) return null;
  const status = questStatus(meta);
  const geheim = ziele.filter((z) => !z.frei).length + spuren.filter((s) => !s.frei).length;

  return (
    <div className={'qt' + (dm ? ' qt-dm' : '')}>
      {kopf && (
        <div className="qt-kopf">
          <span className={'qb-status qb-status-' + status}>
            {STATUS_ICON[status]} {status}
          </span>
          <Fortschritt meta={meta} />
          {dm && (ziele.length > 0 || spuren.length > 0) && (
            <span className="qt-alle">
              <button className="mini" onClick={() => los({ art: 'alleFrei', frei: true })} title="Alle Ziele und Spuren für Spieler freigeben">
                👁 alle frei
              </button>
              <button className="mini" onClick={() => los({ art: 'alleFrei', frei: false })} title="Alle Ziele und Spuren verbergen">
                🔒 alle verbergen
              </button>
            </span>
          )}
        </div>
      )}
      {(dm || ziele.length > 0) && (
        <section className="qt-block">
          <h3>🎯 Ziele</h3>
          {ziele.length ? (
            <ul className="qt-ziele">
              {ziele.map((z, i) => (
                <li key={z.id} className={(z.erledigt ? 'erledigt' : '') + (dm && !z.frei ? ' qt-geheim' : '')}>
                  {dm ? (
                    <input type="checkbox" checked={z.erledigt} onChange={() => los({ art: 'ziel', id: z.id, erledigt: !z.erledigt })} title="Erledigt" />
                  ) : (
                    <span className="qt-haken" aria-label={z.erledigt ? 'erledigt' : 'offen'}>
                      {z.erledigt ? '☑' : '☐'}
                    </span>
                  )}
                  <span className="qt-text">{z.text}</span>
                  {dm && (
                    <span className="qt-knoepfe">
                      <button
                        className={'mini' + (z.frei ? ' qt-frei' : '')}
                        onClick={() => los({ art: 'ziel', id: z.id, frei: !z.frei })}
                        title={z.frei ? 'Spieler sehen dieses Ziel – klicken zum Verbergen' : 'Nur du siehst dieses Ziel – klicken zum Freigeben'}
                      >
                        {z.frei ? '👁' : '🔒'}
                      </button>
                      {i > 0 && (
                        <button className="mini" onClick={() => los({ art: 'ziel', id: z.id, nach: i - 1 })} title="Nach oben">
                          ↑
                        </button>
                      )}
                      <button className="mini gefahr" onClick={() => los({ art: 'ziel', id: z.id, loeschen: true })} title="Ziel entfernen">
                        ×
                      </button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="qt-leer">Noch keine Ziele.</p>
          )}
          {dm && <Neu platzhalter="Neues Ziel (erst verborgen) …" onNeu={(text) => los({ art: 'ziel', text })} />}
        </section>
      )}
      {(dm || spuren.length > 0) && (
        <section className="qt-block">
          <h3>🔎 Hinweise und Spuren</h3>
          {spuren.length ? (
            <ul className="qt-spuren">
              {spuren.map((s) => (
                <li key={s.id} className={dm && !s.frei ? 'qt-geheim' : ''}>
                  {s.text && <span className="qt-text">{s.text}</span>}
                  {s.karten.length > 0 && (
                    <span className="qt-karten">
                      {s.karten.map((k) => (
                        <span key={k}>{link(k)}</span>
                      ))}
                    </span>
                  )}
                  {dm && (
                    <span className="qt-knoepfe">
                      <button
                        className={'mini' + (s.frei ? ' qt-frei' : '')}
                        onClick={() => los({ art: 'spur', id: s.id, frei: !s.frei })}
                        title={s.frei ? 'Spieler sehen diese Spur – klicken zum Verbergen' : 'Nur du siehst diese Spur – klicken zum Freigeben'}
                      >
                        {s.frei ? '👁' : '🔒'}
                      </button>
                      <button className="mini gefahr" onClick={() => los({ art: 'spur', id: s.id, loeschen: true })} title="Spur entfernen">
                        ×
                      </button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="qt-leer">Noch keine Spuren.</p>
          )}
          {dm && <Neu platzhalter="Neue Spur, z. B. „Ein Bauer sah Lichter im Moor“" mitKarten titel={titel} onNeu={(text, karten) => los({ art: 'spur', text, karten })} />}
        </section>
      )}
      {dm && geheim > 0 && <p className="qt-hinweis">🔒 {geheim} {geheim === 1 ? 'Eintrag sehen' : 'Einträge sehen'} die Spieler noch nicht.</p>}
      {fehler && <p className="qt-fehler">{fehler}</p>}
    </div>
  );
}
