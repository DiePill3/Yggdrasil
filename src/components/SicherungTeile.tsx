// Gemeinsame Teile der Sicherung (P26): laufenden Auftrag verfolgen und anzeigen, eine Welt aus einem Stand zurückholen.
import { useCallback, useEffect, useRef, useState } from 'react';
import { datumZeit, groesse } from '../konten';
import { ANLASS, auftragLesen, wiederherstellen } from '../sicherung';
import type { Auftrag, WeltSicherung, Weg } from '../sicherung';
import '../styles/konten.css';
import '../styles/sicherung.css';

/** Verfolgt den laufenden Auftrag; `fertig` wird einmal gerufen, wenn er endet. */
export function useAuftrag(weg: Weg, fertig: (a: Auftrag) => void) {
  const [auftrag, setAuftrag] = useState<Auftrag | null>(null);
  const melden = useRef(fertig);
  melden.current = fertig;
  const laeuft = !!auftrag && !auftrag.ende;
  useEffect(() => {
    if (!laeuft) return;
    let weg_ = false;
    let uhr = 0;
    const naechster = () => (uhr = window.setTimeout(fragen, 1000));
    const fragen = () =>
      auftragLesen(weg).then(
        (a) => {
          if (weg_) return;
          // Verschwindet der Auftrag eines anderen, ist er fertig
          const neu = a ?? { ...auftrag!, ende: Date.now() };
          setAuftrag(neu);
          if (neu.ende) melden.current(neu);
          else naechster();
        },
        () => void (weg_ || naechster()),
      );
    naechster();
    return () => {
      weg_ = true;
      clearTimeout(uhr);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [laeuft, weg]);
  return { auftrag, setAuftrag, laeuft };
}

export function AuftragAnzeige({ a }: { a: Auftrag | null }) {
  if (!a) return null;
  if (a.art === 'anderer') return a.ende ? null : <p className="leise" role="status">Gerade läuft eine Sicherung oder eine andere Wiederherstellung. Bitte warten, bis sie fertig ist.</p>;
  const titel = a.name ? `${a.art} „${a.name}“` : a.art;
  if (!a.ende)
    return (
      <div className="si-auftrag" role="status">
        <span>
          {titel}: {a.ziel ? `${a.ziel}, ` : ''}
          {a.phase} …
        </span>
        <progress {...(a.gesamt ? { value: a.erledigt, max: a.gesamt } : {})} aria-label="Fortschritt" />
      </div>
    );
  if (a.fehler)
    return (
      <p className="ko-fehler" role="alert">
        {titel} fehlgeschlagen. {a.fehler}
      </p>
    );
  return (
    <p className={a.art === 'Sicherung' && a.hinweis ? 'ko-warnung' : 'ko-ok'} role="status">
      {titel} fertig{a.ergebnis && a.weise === 'neu' ? `: neue Welt „${a.ergebnis.name}“` : ''}
      {a.art === 'Sicherung' ? (a.hinweis ? ', aber nicht auf allen Zielen.' : '.') : `. ${a.hinweis ?? ''}`}
    </p>
  );
}

/**
 * Welt und Stand wählen, dann daneben zurückholen (Standard) oder ersetzen. `nur` beschränkt auf eine Welt (Dialog der Welt).
 * `onGestartet` bekommt den Auftrag; der Aufrufer zeigt ihn an.
 */
export function WeltZurueckholen({ welten, weg, nur, gesperrt, onGestartet }: { welten: WeltSicherung[]; weg: Weg; nur?: string; gesperrt: boolean; onGestartet: (a: Auftrag | null) => void }) {
  const liste = nur ? welten.filter((w) => w.id === nur) : welten;
  const [weltId, setWeltId] = useState('');
  const [standId, setStandId] = useState('');
  const [weise, setWeise] = useState<'neu' | 'ersetzen'>('neu');
  const [name, setName] = useState('');
  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  const welt = liste.find((w) => w.id === weltId) ?? liste[0];
  const stand = welt?.staende.find((s) => s.id === standId) ?? welt?.staende[0];
  const zuruecksetzen = useCallback(() => {
    setWeise('neu');
    setName('');
    setFehler('');
  }, []);

  if (!welt || !stand) return <p className="leise">{nur ? 'Von dieser Welt gibt es noch keine Sicherung, in der sie dir gehört hat.' : 'Noch keine Welt in den Sicherungen.'}</p>;
  const ersetzen = weise === 'ersetzen';
  return (
    <form
      className="ko-form si-zurueck"
      onSubmit={(e) => {
        e.preventDefault();
        setLaeuft(true);
        setFehler('');
        wiederherstellen(weg, { stand: stand.id, welt: welt.id, weise, ...(ersetzen ? { bestaetigung: name } : {}) })
          .then((r) => {
            zuruecksetzen();
            onGestartet(r.auftrag);
          })
          .catch((err: Error) => setFehler(err.message))
          .finally(() => setLaeuft(false));
      }}
    >
      {!nur && (
        <label>
          Welt
          <select
            value={welt.id}
            onChange={(e) => {
              setWeltId(e.target.value);
              setStandId('');
              zuruecksetzen();
            }}
          >
            {liste.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
                {w.staende[0].besitzer ? ` (${w.staende[0].besitzer})` : ''}
                {w.da ? '' : weg === 'eigene' ? ' – nicht mehr bei dir' : ' – gelöscht'}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Stand
        <select
          value={stand.id}
          onChange={(e) => {
            setStandId(e.target.value);
            zuruecksetzen();
          }}
        >
          {welt.staende.map((s) => (
            <option key={s.id} value={s.id}>
              {datumZeit(s.zeit)}
              {s.anlass === 'vor-ersetzen' ? ', vor einem Ersetzen' : ''} · {groesse(s.groesse)}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="si-weise">
        <legend>Wie zurückholen?</legend>
        <label>
          <input type="radio" name="si-weise" checked={!ersetzen} disabled={!stand.neu} onChange={() => setWeise('neu')} />
          <span>
            Als neue Welt daneben
            <small className="leise">
              Die jetzige bleibt, wie sie ist. Die Kopie gehört {weg === 'eigene' ? 'dir' : stand.besitzer ? stand.besitzer : 'dem Besitzer der Welt'}, hat keine Mitspielleitungen und neue Einladungslinks.
            </small>
          </span>
        </label>
        <label>
          <input type="radio" name="si-weise" checked={ersetzen} disabled={!stand.ersetzen} onChange={() => setWeise('ersetzen')} />
          <span>
            Jetzige Welt ersetzen
            <small className="leise">{stand.ersetzen ? 'Alles seit diesem Stand geht verloren. Vorher wird der jetzige Stand gesichert (30 Tage aufbewahrt).' : 'Geht nicht: Die Welt gibt es nicht mehr, oder sie hat heute einen anderen Besitzer.'}</small>
          </span>
        </label>
      </fieldset>
      {!stand.neu && !stand.ersetzen && <p className="ko-warnung">Das Konto, dem diese Welt gehört hat, gibt es nicht mehr. Zurückholen geht nur mit dem Befehl auf dem Server.</p>}
      {ersetzen && (
        <label>
          Zur Bestätigung den Namen der Welt eingeben: „{welt.name}“
          <input value={name} autoComplete="off" onChange={(e) => setName(e.target.value)} />
          <small className="leise">Alle anderen sollten die Welt vorher schließen, sonst speichert ihr Browser vielleicht alte Fassungen darüber.</small>
        </label>
      )}
      {fehler && (
        <p className="ko-fehler" role="alert">
          {fehler}
        </p>
      )}
      <button type="submit" className={ersetzen ? 'ko-gefahr' : 'primaer'} disabled={gesperrt || laeuft || (ersetzen ? name.trim() !== welt.name : !stand.neu)}>
        {ersetzen ? 'Jetzige Welt ersetzen' : 'Als neue Welt zurückholen'}
      </button>
    </form>
  );
}

export const anlassText = (a?: string) => (a ? (ANLASS[a] ?? a) : '');
