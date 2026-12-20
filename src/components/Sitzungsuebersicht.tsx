// Sitzungsübersicht der Spielleitung (P7): Zeitachse aller Sitzungskarten mit Schnellaktionen
// (neue Sitzung, als gespielt markieren, Rückblick schreiben) und dem, was in jeder Sitzung freigegeben wurde.
// Adresse #/<Welt>/~sitzungen. Daten sind die Karten der Welt; Änderungen kommen über den Live-Abgleich (P1).
import { useMemo, useState } from 'react';
import type { Card } from '../types';
import { typInfo } from '../types';
import type { Resolve } from '../links';
import { spielHref } from '../spiel';
import type { Sitzung } from '../sitzungen';
import { alsGespielt, freigabenZuordnen, istSitzung, mitRueckblick, rueckblickVon, sitzungen, spielerSehen } from '../sitzungen';
import { sitzungsName } from './Rueckblicke';
import '../styles/sitzungen.css';

interface Props {
  welt: string;
  cards: Card[];
  resolve: Resolve;
  onOeffnen: (id: string) => void;
  onNeu: () => void;
  onSpeichern: (card: Card) => Promise<void>;
  onFehler: (e: unknown) => void;
}

/** Erste Zeichen eines Markdown-Texts ohne Auszeichnung */
const kurz = (md: string, n = 260) => {
  const t = md
    .replace(/\{\{[^}]*\}\}/g, '')
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, a: string, b?: string) => b ?? a)
    .replace(/[#*_>`~-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > n ? t.slice(0, n).replace(/\s\S*$/, '') + ' …' : t;
};

function Eintrag({ s, p, auto }: { s: Sitzung; p: Props; auto: Card[] }) {
  const [schreiben, setSchreiben] = useState<string | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const rb = rueckblickVon(s.card);
  const ausfuehren = async (neu: Card) => {
    setLaeuft(true);
    try {
      await p.onSpeichern(neu);
      setSchreiben(null);
    } catch (e) {
      p.onFehler(e);
    } finally {
      setLaeuft(false);
    }
  };
  const chip = (name: string) => {
    const c = p.resolve(name);
    const verborgen = c && !spielerSehen(c);
    return (
      <button
        key={name}
        className={'sz-chip' + (verborgen ? ' sz-verborgen' : '') + (c ? '' : ' sz-fehlt')}
        onClick={() => c && p.onOeffnen(c.id)}
        title={verborgen ? 'Steht unter „Enthüllt“, ist für Spieler aber noch verborgen' : c ? 'Unter „Enthüllt“ eingetragen' : 'Keine Karte mit diesem Namen'}
      >
        {verborgen ? '🙈' : c ? typInfo(c.meta.typ).icon : '❔'} {name}
      </button>
    );
  };
  return (
    <li className={`sz-eintrag sz-${s.status ?? 'alt'}`}>
      <div className="sz-marke">{s.nummer ?? '·'}</div>
      <div className="sz-karte">
        <div className="sz-zeile">
          <button className="sz-titel" onClick={() => p.onOeffnen(s.card.id)} title="Karte öffnen">
            {sitzungsName(s)}
          </button>
          <span className={`sz-status sz-status-${s.status ?? 'alt'}`}>
            {s.status === 'geplant' ? 'Geplant' : s.status === 'gespielt' ? 'Gespielt' : 'ohne Status'}
          </span>
          {s.datum && <span className="sz-leise">📅 {s.datum}</span>}
          {s.spieldatum && <span className="sz-leise">🕯️ {s.spieldatum}</span>}
          <span className="sz-aktionen">
            {s.status !== 'gespielt' && (
              <button disabled={laeuft} onClick={() => void ausfuehren(alsGespielt(s.card))} title="Status „Gespielt“: Spieler sehen die Sitzung und ihren Rückblick">
                ✔ Als gespielt markieren
              </button>
            )}
            <button disabled={laeuft} onClick={() => setSchreiben(schreiben === null ? rb : null)}>
              ✍️ {rb ? 'Rückblick bearbeiten' : 'Rückblick schreiben'}
            </button>
          </span>
        </div>
        {(s.orte.length > 0 || s.anwesend.length > 0) && (
          <div className="sz-leise sz-wer">
            {s.anwesend.length > 0 && <span>👥 {s.anwesend.join(', ')}</span>}
            {s.orte.length > 0 && <span>📍 {s.orte.join(', ')}</span>}
          </div>
        )}
        {schreiben !== null ? (
          <form
            className="sz-schreiben"
            onSubmit={(e) => {
              e.preventDefault();
              void ausfuehren(mitRueckblick(s.card, schreiben));
            }}
          >
            <textarea
              autoFocus
              rows={8}
              value={schreiben}
              placeholder="Was hat die Gruppe erlebt? [[Namen]] werden zu Links ins Spieler-Wiki."
              onChange={(e) => setSchreiben(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && (e.key === 'Enter' || e.key.toLowerCase() === 's')) {
                  e.preventDefault();
                  void ausfuehren(mitRueckblick(s.card, schreiben));
                }
                if (e.key === 'Escape') setSchreiben(null);
              }}
            />
            <div className="sz-knoepfe">
              <button type="submit" className="primaer" disabled={laeuft}>
                Speichern
              </button>
              <button type="button" onClick={() => setSchreiben(null)}>
                Abbrechen
              </button>
              <span className="sz-leise">Strg+Enter speichert · der Rückblick ist für Spieler sichtbar, sobald die Sitzung gespielt ist</span>
            </div>
          </form>
        ) : (
          <p className={rb ? 'sz-rueckblick' : 'sz-rueckblick sz-leise'}>{rb ? kurz(rb) : 'Noch kein Rückblick.'}</p>
        )}
        {(s.enthuellt.length > 0 || auto.length > 0) && (
          <div className="sz-freigabe">
            <span className="sz-leise">Freigegeben:</span>
            {s.enthuellt.map(chip)}
            {auto.map((c) => (
              <button
                key={c.id}
                className="sz-chip sz-auto"
                onClick={() => p.onOeffnen(c.id)}
                title={`Am ${String(c.meta.freigegeben)} für Spieler sichtbar geworden`}
              >
                {typInfo(c.meta.typ).icon} {c.meta.titel}
              </button>
            ))}
          </div>
        )}
      </div>
    </li>
  );
}

export default function Sitzungsuebersicht(p: Props) {
  const [neuesteOben, setNeuesteOben] = useState(true);
  const liste = useMemo(() => sitzungen(p.cards), [p.cards]);
  // Automatisch zugeordnet nur Karten, die Spieler jetzt sehen und die keine Sitzung selbst sind
  const zu = useMemo(
    () => freigabenZuordnen(p.cards.filter((c) => !istSitzung(c.meta) && spielerSehen(c)), liste, p.resolve),
    [p.cards, liste, p.resolve],
  );
  const autoFuer = (s: Sitzung) =>
    p.cards.filter((c) => {
      const z = zu.get(c.id);
      return z?.wie === 'datum' && z.sitzung === s;
    });
  const geplant = liste.filter((s) => s.status === 'geplant').length;
  const reihe = neuesteOben ? [...liste].reverse() : liste;

  return (
    <div className="sz">
      <div className="sz-kopf">
        <h1>📅 Sitzungen</h1>
        <span className="sz-leise">
          {liste.length - geplant} gespielt · {geplant} geplant
        </span>
        <span className="sz-kopf-rechts">
          <button onClick={() => setNeuesteOben(!neuesteOben)} title="Reihenfolge umkehren">
            {neuesteOben ? '↓ Neueste oben' : '↑ Älteste oben'}
          </button>
          <a className="knopf" href={spielHref(p.welt, '~buch')} target="_blank" rel="noreferrer" title="Rückblick-Buch, wie Spieler es sehen">
            📖 Rückblick-Buch
          </a>
          <a className="knopf" href={spielHref(p.welt, '~wissen')} target="_blank" rel="noreferrer" title="„Was die Gruppe weiß“, wie Spieler es sehen">
            🧠 Was die Gruppe weiß
          </a>
          <button className="primaer" onClick={p.onNeu}>
            ＋ Neue Sitzung
          </button>
        </span>
      </div>
      {liste.length === 0 ? (
        <div className="sz-leer">
          <p>Noch keine Sitzung angelegt.</p>
          <p className="sz-leise">
            Eine Sitzung ist eine Karte vom Typ Ereignis › Sitzung. „Neue Sitzung“ füllt Nummer, Datum und Status vor; Planung und
            vorbereitete Szenen sind GM-Abschnitte, der Rückblick ist für Spieler.
          </p>
          <button className="primaer" onClick={p.onNeu}>
            ＋ Erste Sitzung anlegen
          </button>
        </div>
      ) : (
        <ol className="sz-achse">
          {reihe.map((s) => (
            <Eintrag key={s.card.id} s={s} p={p} auto={autoFuer(s)} />
          ))}
        </ol>
      )}
      <p className="sz-leise sz-fuss">
        „Freigegeben“ zeigt die Karten aus der Eigenschaft „Enthüllt“ und – gestrichelt – Karten, die zwischen diesem und dem nächsten
        Sitzungsdatum für Spieler sichtbar wurden. Geplante Sitzungen sehen Spieler nicht.
      </p>
    </div>
  );
}
