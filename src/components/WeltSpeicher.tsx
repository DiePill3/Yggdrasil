// Speicherplatz (P27): Balken für ein Konto, Aufräumen einer Welt (Medien, Verlauf, Papierkorb) und „Welt löschen“.
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { datum, groesse, kontoApi } from '../konten';
import type { Medium, WeltSpeicher as Stand } from '../konten';
import { weltName } from '../ich';
import { aufbewahrungText } from '../rechtliches.mjs';

export function SpeicherBalken({ belegt, grenze, hinweis = true }: { belegt: number; grenze: number | null; hinweis?: boolean }) {
  if (grenze === null) return <p>{groesse(belegt)} belegt, ohne Grenze</p>;
  const anteil = grenze ? belegt / grenze : 1;
  const text = `${groesse(belegt)} von ${groesse(grenze)} belegt`;
  return (
    <div className="ko-speicher">
      <span>
        {text} ({Math.round(anteil * 100)} %)
      </span>
      <div className={`ko-balken ${anteil >= 1 ? 'voll' : anteil >= 0.9 ? 'knapp' : ''}`} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(anteil * 100))} aria-valuetext={text}>
        <i style={{ width: `${Math.min(100, anteil * 100)}%` }} />
      </div>
      {hinweis && anteil >= 0.9 && (
        <p className="ko-warnung">
          {anteil >= 1 ? 'Der Speicherplatz ist aufgebraucht. Neues lässt sich erst wieder speichern, wenn Platz frei ist.' : 'Der Speicherplatz wird knapp.'} Lesen, Löschen und
          Herunterladen gehen immer. Platz schaffst du je Welt unter ⚙️ → „Speicher“.
        </p>
      )}
    </div>
  );
}

const TEILE: [keyof Stand['teile'], string][] = [
  ['texte', 'Karten und Dokumente'],
  ['medien', 'Bilder und Videos'],
  ['musik', 'Musik'],
  ['versionen', 'Frühere Fassungen'],
  ['papierkorb', 'Papierkorb'],
];
const ORT = { welt: 'wird benutzt', papierkorb: 'nur noch im Papierkorb', versionen: 'nur noch in früheren Fassungen' };
const SEITE = 30;

export function WeltSpeicher({ welt, besitzer }: { welt: string; besitzer: boolean }) {
  const [s, setS] = useState<Stand | null>(null);
  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  const [zeige, setZeige] = useState(false);
  const [nurFrei, setNurFrei] = useState(true);
  const [anzahl, setAnzahl] = useState(SEITE);
  const laden = useCallback(() => kontoApi.speicher(welt).then(setS, (e) => setFehler((e as Error).message)), [welt]);
  useEffect(() => void laden(), [laden]);

  async function los(fn: () => Promise<unknown>) {
    setLaeuft(true);
    setFehler('');
    try {
      await fn();
    } catch (e) {
      setFehler((e as Error).message);
    }
    await laden();
    setLaeuft(false);
  }

  if (!s) return <p className="leise">{fehler || 'Speicher wird berechnet …'}</p>;
  // Musik ohne Playlist ist nicht „übrig“: Sie liegt in der Musikverwaltung zur Auswahl bereit
  const frei = (m: Medium) => m.art === 'bild' && m.ort === null;
  const uebrig = s.medien.filter(frei);
  const liste = nurFrei ? uebrig : s.medien;
  return (
    <>
      {s.konto && <SpeicherBalken belegt={s.konto.belegt} grenze={s.konto.grenze} />}
      <p>
        Diese Welt belegt <b>{groesse(s.gesamt)}</b>
        {!besitzer && ', gezählt beim Besitzer'}.
      </p>
      <ul className="ko-liste ko-teile">
        {TEILE.map(([t, text]) => (
          <li key={t}>
            <span className="ko-wer">{text}</span>
            <span>{groesse(s.teile[t])}</span>
            {t === 'papierkorb' && s.teile.papierkorb > 0 && (
              <button disabled={laeuft} onClick={() => confirm('Den Papierkorb dieser Welt leeren? Das lässt sich nicht rückgängig machen.') && void los(() => kontoApi.papierkorbLeeren(welt))}>
                Leeren
              </button>
            )}
            {t === 'versionen' && besitzer && s.teile.versionen > 0 && (
              <button
                disabled={laeuft}
                onClick={() => confirm('Alle früheren Fassungen dieser Welt löschen? Die jetzigen Karten und Dokumente bleiben. Das lässt sich nicht rückgängig machen.') && void los(() => kontoApi.verlaufLeeren(welt))}
              >
                Löschen
              </button>
            )}
          </li>
        ))}
      </ul>
      {fehler && (
        <p className="ko-fehler" role="alert">
          {fehler}
        </p>
      )}
      {s.medien.length > 0 && (
        <button aria-expanded={zeige} onClick={() => setZeige(!zeige)}>
          {zeige ? '▾' : '▸'} Dateien aufräumen
        </button>
      )}
      {zeige && (
        <>
          <label className="ko-haken">
            <input type="checkbox" checked={nurFrei} onChange={(e) => setNurFrei(e.target.checked)} /> Nur Bilder und Videos, die nirgends mehr vorkommen
          </label>
          {!liste.length && <p className="leise">Davon gibt es keine.</p>}
          <ul className="ko-liste ko-dateien">
            {liste.slice(0, anzahl).map((m) => (
              <li key={m.art + m.datei}>
                {m.art === 'bild' && /\.(png|jpe?g|webp|gif)$/i.test(m.datei) ? <img className="ko-vorschau" src={api.bildUrl(welt, m.datei)} alt="" loading="lazy" /> : <span className="ko-vorschau">{m.art === 'musik' ? '🎵' : '🎬'}</span>}
                <span className="ko-wer">
                  {m.datei.replace(/^\d+-/, '')}
                  <small className="leise">
                    {groesse(m.groesse)} · {datum(m.zeit)} · {m.ort ? ORT[m.ort] : m.art === 'musik' ? 'in keiner Playlist' : 'wird nirgends benutzt'}
                  </small>
                </span>
                <a className="knopf-link" href={m.art === 'bild' ? api.bildUrl(welt, m.datei) : `/api/welten/${encodeURIComponent(welt)}/audio/${encodeURIComponent(m.datei)}`} download title="Herunterladen" aria-label={`${m.datei} herunterladen`}>
                  ⇩
                </a>
                <button
                  className="gefahr"
                  disabled={laeuft}
                  onClick={() => (frei(m) || confirm(`„${m.datei.replace(/^\d+-/, '')}“ löschen? Die Datei ${m.ort ? ORT[m.ort] : 'gehört zur Musik dieser Welt'}. Das lässt sich nicht rückgängig machen.`)) && void los(() => kontoApi.mediumLoeschen(welt, m))}
                >
                  Löschen
                </button>
              </li>
            ))}
          </ul>
          <div className="knoepfe">
            {liste.length > anzahl && <button onClick={() => setAnzahl(anzahl + SEITE)}>Weitere {Math.min(SEITE, liste.length - anzahl)} zeigen</button>}
            {uebrig.length > 1 && (
              <button
                className="gefahr"
                disabled={laeuft}
                onClick={() =>
                  confirm(`Alle ${uebrig.length} unbenutzten Bilder und Videos löschen (${groesse(uebrig.reduce((n, m) => n + m.groesse, 0))})? Das lässt sich nicht rückgängig machen.`) &&
                  void los(async () => {
                    for (const m of uebrig) await kontoApi.mediumLoeschen(welt, m);
                  })
                }
              >
                Alle {uebrig.length} unbenutzten löschen
              </button>
            )}
          </div>
        </>
      )}
    </>
  );
}

/** Welt löschen: erst herunterladen anbieten, dann den Namen eintippen lassen */
export function WeltLoeschen({ welt, onGeloescht }: { welt: string; onGeloescht: () => Promise<void> }) {
  const [offen, setOffen] = useState(false);
  const [name, setName] = useState('');
  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  const [sicherungen, setSicherungen] = useState('');
  useEffect(() => {
    if (offen) kontoApi.speicher(welt).then((s) => setSicherungen(aufbewahrungText(s.aufbewahrung)), () => setSicherungen(aufbewahrungText(null)));
  }, [offen, welt]);
  const soll = weltName(welt);
  if (!offen)
    return (
      <button className="gefahr" onClick={() => setOffen(true)}>
        Welt löschen …
      </button>
    );
  return (
    <form
      className="ko-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setLaeuft(true);
        setFehler('');
        try {
          await kontoApi.weltLoeschen(welt, name);
        } catch (err) {
          setFehler((err as Error).message);
          return setLaeuft(false);
        }
        await onGeloescht();
      }}
    >
      <p className="ko-warnung">
        Die Welt verschwindet sofort für dich, die Mitspielleitungen und alle Spieler. 30 Tage lang kannst du sie unter 👤 „Mein Konto“ zurückholen, danach ist sie endgültig weg. Bis dahin
        belegt sie weiter Speicherplatz.
      </p>
      {sicherungen && <p className="ko-warnung">{sicherungen}</p>}
      <a className="knopf-link" href={kontoApi.weltDatenUrl(welt)} download>
        ⇩ Vorher als ZIP herunterladen
      </a>
      <label>
        Zur Bestätigung den Namen „{soll}“ eintippen
        <input value={name} autoComplete="off" onChange={(e) => setName(e.target.value)} />
      </label>
      {fehler && (
        <p className="ko-fehler" role="alert">
          {fehler}
        </p>
      )}
      <div className="knoepfe">
        <button type="button" onClick={() => (setOffen(false), setName(''), setFehler(''))}>
          Abbrechen
        </button>
        <button type="submit" className="ko-gefahr" disabled={laeuft || name.trim() !== soll.trim()}>
          Welt löschen
        </button>
      </div>
    </form>
  );
}
