// Musik und Geräusche (P9): 🎵-Knopf unten rechts neben der Würfelleiste. Alle hören, was die Spielleitung abspielt
// (Stand vom Server, Live-Ereignis „musik“), jeder regelt seine eigene Lautstärke. Mit `steuern` (Spielleitung auf der
// Arbeitsfläche) dazu Wiedergabelisten, Hochladen und Steuerung. Abspielen: src/musik.ts, Server: server/musik.mjs.
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import type { AudioDatei, MusikAktion, MusikListe, MusikStand, Wiederholen } from '../api';
import { useLiveAbfrage } from '../live';
import { Abspieler, zeitText } from '../musik';
import { TonFeld, useTon } from './TonTeilen';
import '../styles/musik.css';
import '../styles/ton.css';

const neueId = () => Math.random().toString(36).slice(2, 10);
const groesseText = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} kB`);
const WIEDERHOLEN: { wert: Wiederholen; text: string; titel: string }[] = [
  { wert: 'aus', text: '→', titel: 'Liste einmal spielen' },
  { wert: 'liste', text: '🔁', titel: 'Liste wiederholen' },
  { wert: 'titel', text: '🔂', titel: 'Titel wiederholen' },
];

export default function Musik({
  welt,
  steuern,
  blatt,
  onBlatt,
}: {
  welt: string;
  steuern: boolean;
  /** Mobilansicht (P19): gesetzt = gesteuert vom Spieltisch (Blatt über den Reitern), ohne schwebenden 🎵-Knopf */
  blatt?: boolean;
  onBlatt?: (offen: boolean) => void;
}) {
  const [stand, setStand] = useState<MusikStand | null>(null);
  const [offenIntern, setOffenIntern] = useState(false);
  const blattModus = blatt !== undefined;
  const offen = blattModus ? !!blatt : offenIntern;
  const setOffen = (v: boolean | ((o: boolean) => boolean)) => {
    if (!blattModus) return setOffenIntern(v);
    onBlatt?.(typeof v === 'function' ? v(offen) : v);
  };
  const [, setNeu] = useState(0);
  const [lokal, setLokalState] = useState(() => ({ lautstaerke: 0.8, stumm: false }));
  const [fehler, setFehler] = useState('');
  const [dateien, setDateien] = useState<AudioDatei[]>([]);
  const [listeId, setListeId] = useState<string | null>(null);
  const [laedt, setLaedt] = useState(0);
  const [gesamt, setGesamt] = useState<number | null>(null);
  const dateiFeld = useRef<HTMLInputElement>(null);

  const spieler = useMemo(() => new Abspieler((d) => api.audioUrl(welt, d)), [welt]);
  // Ton der Spielleitung (P14): geteilter Browser-Tab per WebRTC, gleiche eigene Lautstärke wie die Musik
  const ton = useTon(welt);
  const tonGesperrt = ton.empfaenger.gesperrt;
  const tonLaeuft = !!ton.stand?.aktiv;
  const freischalten = () => {
    spieler.freischalten();
    ton.empfaenger.freischalten();
  };

  useEffect(() => {
    setLokalState(spieler.getLokal());
    spieler.onAenderung = () => setNeu((n) => n + 1);
    return () => spieler.zerstoeren();
  }, [spieler]);

  // Nur die Spielleitung schaltet am Titelende weiter (der Server nimmt die Meldung je Titel nur einmal an)
  useEffect(() => {
    spieler.onEnde = steuern
      ? (stand, datei) => void api.musikAktion(welt, { aktion: 'ende', stand, datei }).then(uebernehmen, () => {})
      : null;
  });

  function uebernehmen(s: MusikStand, t0?: number, t1?: number) {
    spieler.anwenden(s, t0, t1);
    setStand(s);
  }

  useLiveAbfrage(
    welt,
    async () => {
      const t0 = Date.now();
      const s = await api.musik(welt);
      uebernehmen(s, t0, Date.now());
    },
    (e) => e.art === 'musik',
  );

  // Gesperrter Ton: der erste Klick oder Tastendruck irgendwo auf der Seite schaltet frei
  useEffect(() => {
    if (!spieler.gesperrt && !tonGesperrt) return;
    const frei = () => {
      spieler.freischalten();
      ton.empfaenger.freischalten();
    };
    window.addEventListener('pointerdown', frei, { once: true });
    window.addEventListener('keydown', frei, { once: true });
    return () => {
      window.removeEventListener('pointerdown', frei);
      window.removeEventListener('keydown', frei);
    };
  }, [spieler, spieler.gesperrt, ton.empfaenger, tonGesperrt]);

  // Zeitanzeige im offenen Feld
  useEffect(() => {
    if (!offen) return;
    const uhr = window.setInterval(() => setNeu((n) => n + 1), 500);
    const taste = (e: KeyboardEvent) => e.key === 'Escape' && setOffen(false);
    window.addEventListener('keydown', taste);
    return () => {
      window.clearInterval(uhr);
      window.removeEventListener('keydown', taste);
    };
  }, [offen]);

  useEffect(() => {
    if (offen && steuern) api.audioDateien(welt).then(setDateien, (e) => setFehler(String(e.message ?? e)));
  }, [offen, steuern, welt]);

  const w = stand?.wiedergabe;
  const listen = stand?.listen ?? [];
  const liste = listen.find((l) => l.id === listeId) ?? listen.find((l) => l.id === w?.liste) ?? listen[0] ?? null;
  const { pos, dauer } = spieler.zeit();
  const laeuft = !!w?.laeuft && !!stand?.titel;

  function setLokal(t: { lautstaerke: number; stumm: boolean }) {
    setLokalState(t);
    spieler.setLokal(t);
    ton.empfaenger.setLokal(t);
  }

  /** Beim Teilen läuft die Wiedergabeliste nicht weiter (zwei Musiken übereinander klingen nie gut) */
  async function musikPausieren() {
    if (!stand?.wiedergabe.laeuft) return false;
    await aktion({ aktion: 'pause' });
    return true;
  }

  async function aktion(a: MusikAktion) {
    setFehler('');
    try {
      const t0 = Date.now();
      const s = await api.musikAktion(welt, a);
      uebernehmen(s, t0, Date.now());
      spieler.freischalten(); // Klick der Spielleitung = Erlaubnis zum Abspielen
    } catch (e) {
      setFehler(e instanceof Error ? e.message : String(e));
    }
  }

  async function listenSpeichern(neu: MusikListe[]) {
    setFehler('');
    setStand((s) => (s ? { ...s, listen: neu } : s));
    try {
      uebernehmen(await api.musikListen(welt, neu));
    } catch (e) {
      setFehler(e instanceof Error ? e.message : String(e));
    }
  }

  const listeAendern = (fn: (l: MusikListe) => MusikListe) =>
    liste && listenSpeichern(listen.map((l) => (l.id === liste.id ? fn(l) : l)));

  function neueListe() {
    const name = prompt('Name der Wiedergabeliste', `Liste ${listen.length + 1}`)?.trim();
    if (!name) return;
    const l = { id: neueId(), name, titel: [] };
    setListeId(l.id);
    void listenSpeichern([...listen, l]);
  }

  function umbenennen() {
    if (!liste) return;
    const name = prompt('Neuer Name der Liste', liste.name)?.trim();
    if (name) listeAendern((l) => ({ ...l, name }));
  }

  function listeLoeschen() {
    if (!liste || !confirm(`Wiedergabeliste „${liste.name}“ löschen? Die Tondateien bleiben erhalten.`)) return;
    setListeId(null);
    void listenSpeichern(listen.filter((l) => l.id !== liste.id));
  }

  function verschieben(i: number, um: number) {
    listeAendern((l) => {
      const t = [...l.titel];
      const j = i + um;
      if (j < 0 || j >= t.length) return l;
      [t[i], t[j]] = [t[j], t[i]];
      return { ...l, titel: t };
    });
  }

  async function hochladen(liste_: FileList | null) {
    if (!liste_?.length) return;
    setFehler('');
    const neu: AudioDatei[] = [];
    setLaedt(liste_.length);
    for (const f of Array.from(liste_)) {
      try {
        neu.push(await api.audioHochladen(welt, f));
      } catch (e) {
        setFehler(`${f.name}: ${e instanceof Error ? e.message : String(e)}`);
      }
      setLaedt((n) => n - 1);
    }
    if (dateiFeld.current) dateiFeld.current.value = '';
    setDateien(await api.audioDateien(welt).catch(() => dateien));
    if (!neu.length) return;
    // Neue Titel gleich in die gewählte Liste (oder eine neue)
    const titel = neu.map((d) => ({ datei: d.datei, name: d.name }));
    if (liste) void listenSpeichern(listen.map((l) => (l.id === liste.id ? { ...l, titel: [...l.titel, ...titel] } : l)));
    else {
      const l = { id: neueId(), name: 'Liste 1', titel };
      setListeId(l.id);
      void listenSpeichern([...listen, l]);
    }
  }

  async function dateiLoeschen(d: AudioDatei) {
    if (!confirm(`Tondatei „${d.name}“ löschen? Sie verschwindet auch aus allen Listen.`)) return;
    try {
      uebernehmen(await api.audioLoeschen(welt, d.datei));
      setDateien((alt) => alt.filter((x) => x.datei !== d.datei));
    } catch (e) {
      setFehler(e instanceof Error ? e.message : String(e));
    }
  }

  const imLaufenden = (i: number) => !!liste && w?.liste === liste.id && w.index === i && !!w.datei;

  return (
    <div className={'mu' + (blattModus ? ' mu-im-blatt' : '')}>
      {offen && (
        <section className={'mu-feld' + (blattModus ? ' mobil-blatt' : '')} aria-label="Musik">
          <header className="mu-kopfzeile">
            <b>🎵 Musik</b>
            <button className="mu-zu" onClick={() => setOffen(false)} title="Schließen (Esc)">
              ✕
            </button>
          </header>

          <div className="mu-jetzt">
            <div className="mu-titel" title={stand?.titel?.name}>
              {stand?.titel ? (
                <>
                  {laeuft ? '▶' : '⏸'} {stand.titel.name}
                </>
              ) : (
                <span className="mu-leise">Gerade läuft nichts.</span>
              )}
            </div>
            {stand?.titel && (
              <div className="mu-zeitzeile">
                <span>{zeitText(pos)}</span>
                {steuern ? (
                  <input
                    type="range"
                    min={0}
                    max={Math.max(1, Math.floor(dauer))}
                    step={1}
                    value={Math.min(Math.floor(pos), Math.floor(dauer) || 1)}
                    onChange={(e) => void aktion({ aktion: 'springen', pos: Number(e.target.value) })}
                    aria-label="Stelle im Titel"
                  />
                ) : (
                  <progress max={dauer || 1} value={Math.min(pos, dauer || 1)} />
                )}
                <span>{dauer ? zeitText(dauer) : '–:––'}</span>
              </div>
            )}
          </div>

          {((spieler.gesperrt && laeuft) || tonGesperrt) && (
            <button className="mu-tonan primaer" onClick={freischalten}>
              🔈 Ton an
            </button>
          )}

          <div className="mu-lokal">
            <button
              onClick={() => setLokal({ ...lokal, stumm: !lokal.stumm })}
              title={lokal.stumm ? 'Ton einschalten' : 'Stummschalten (nur bei mir)'}
              aria-pressed={lokal.stumm}
            >
              {lokal.stumm ? '🔇' : '🔊'}
            </button>
            <label title="Nur in diesem Browser">
              Meine Lautstärke
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={lokal.lautstaerke}
                onChange={(e) => setLokal({ lautstaerke: Number(e.target.value), stumm: false })}
              />
            </label>
          </div>

          <TonFeld welt={welt} ton={ton} steuern={steuern} musikPausieren={musikPausieren} />

          {steuern && w && (
            <>
              <div className="mu-steuer">
                <button onClick={() => void aktion({ aktion: 'zurueck' })} title="Zurück (nach 3 s: an den Anfang)" disabled={!w.datei}>
                  ⏮
                </button>
                {laeuft ? (
                  <button className="mu-gross" onClick={() => void aktion({ aktion: 'pause' })} title="Pause für alle">
                    ⏸
                  </button>
                ) : (
                  <button
                    className="mu-gross"
                    onClick={() =>
                      void aktion(
                        w.datei ? { aktion: 'fortsetzen' } : liste?.titel.length ? { aktion: 'spielen', liste: liste.id, index: 0 } : { aktion: 'fortsetzen' },
                      )
                    }
                    title="Abspielen für alle"
                    disabled={!w.datei && !liste?.titel.length}
                  >
                    ▶
                  </button>
                )}
                <button onClick={() => void aktion({ aktion: 'weiter' })} title="Nächster Titel" disabled={!w.datei}>
                  ⏭
                </button>
                <button onClick={() => void aktion({ aktion: 'stopp' })} title="Anhalten und an den Anfang" disabled={!w.datei}>
                  ⏹
                </button>
                <span className="mu-trenner" />
                <button
                  onClick={() => {
                    const i = WIEDERHOLEN.findIndex((x) => x.wert === w.wiederholen);
                    void aktion({ aktion: 'einstellung', wiederholen: WIEDERHOLEN[(i + 1) % WIEDERHOLEN.length].wert });
                  }}
                  title={`${WIEDERHOLEN.find((x) => x.wert === w.wiederholen)?.titel} (klicken zum Wechseln)`}
                >
                  {WIEDERHOLEN.find((x) => x.wert === w.wiederholen)?.text}
                </button>
                <button
                  className={w.zufall ? 'aktiv' : ''}
                  onClick={() => void aktion({ aktion: 'einstellung', zufall: !w.zufall })}
                  title="Zufällige Reihenfolge"
                  aria-pressed={w.zufall}
                >
                  🔀
                </button>
                <label className="mu-blende" title="Überblenden zwischen zwei Titeln">
                  ⤨
                  <select value={w.ueberblenden} onChange={(e) => void aktion({ aktion: 'einstellung', ueberblenden: Number(e.target.value) })}>
                    {[0, 2, 4, 6, 8, 12].map((s) => (
                      <option key={s} value={s}>
                        {s ? `${s} s` : 'aus'}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="mu-gesamt" title="Lautstärke für alle (jeder regelt zusätzlich seine eigene)">
                Für alle
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={gesamt ?? w.lautstaerke}
                  onChange={(e) => setGesamt(Number(e.target.value))}
                  onPointerUp={() => gesamt !== null && void aktion({ aktion: 'einstellung', lautstaerke: gesamt }).then(() => setGesamt(null))}
                  onKeyUp={() => gesamt !== null && void aktion({ aktion: 'einstellung', lautstaerke: gesamt }).then(() => setGesamt(null))}
                />
                <span>{Math.round((gesamt ?? w.lautstaerke) * 100)} %</span>
              </label>

              <div className="mu-listenwahl">
                <select value={liste?.id ?? ''} onChange={(e) => setListeId(e.target.value)} aria-label="Wiedergabeliste">
                  {!listen.length && <option value="">– keine Liste –</option>}
                  {listen.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.id === w.liste && w.datei ? '▶ ' : ''}
                      {l.name} ({l.titel.length})
                    </option>
                  ))}
                </select>
                <button onClick={neueListe} title="Neue Wiedergabeliste">
                  ＋
                </button>
                <button onClick={umbenennen} disabled={!liste} title="Liste umbenennen">
                  ✎
                </button>
                <button onClick={listeLoeschen} disabled={!liste} title="Liste löschen">
                  🗑
                </button>
              </div>

              <ol className="mu-liste">
                {liste?.titel.map((t, i) => (
                  <li key={`${t.datei}-${i}`} className={imLaufenden(i) ? 'aktiv' : ''}>
                    <button className="mu-spielen" onClick={() => void aktion({ aktion: 'spielen', liste: liste.id, index: i })} title="Diesen Titel für alle abspielen">
                      {imLaufenden(i) && laeuft ? '🔊' : '▶'}
                    </button>
                    <span className="mu-name" title={t.name}>
                      {t.name}
                    </span>
                    <button onClick={() => verschieben(i, -1)} disabled={i === 0} title="Nach oben">
                      ↑
                    </button>
                    <button onClick={() => verschieben(i, 1)} disabled={i === liste.titel.length - 1} title="Nach unten">
                      ↓
                    </button>
                    <button onClick={() => listeAendern((l) => ({ ...l, titel: l.titel.filter((_, j) => j !== i) }))} title="Aus der Liste nehmen">
                      ✕
                    </button>
                  </li>
                ))}
                {liste && !liste.titel.length && <li className="mu-leer">Noch keine Titel – unten hinzufügen oder hochladen.</li>}
              </ol>

              <details className="mu-dateien">
                <summary>
                  Tondateien ({dateien.length}){laedt > 0 && ` · lädt hoch (${laedt}) …`}
                </summary>
                <button onClick={() => dateiFeld.current?.click()} disabled={laedt > 0}>
                  ⬆ Hochladen …
                </button>
                <span className="mu-leise"> MP3, OGG, WAV, M4A · bis 100 MB</span>
                <input
                  ref={dateiFeld}
                  type="file"
                  hidden
                  multiple
                  accept=".mp3,.ogg,.oga,.wav,.m4a,audio/mpeg,audio/ogg,audio/wav,audio/mp4"
                  onChange={(e) => void hochladen(e.target.files)}
                />
                <ul>
                  {dateien.map((d) => (
                    <li key={d.datei}>
                      <span className="mu-name" title={d.datei}>
                        {d.name}
                      </span>
                      <span className="mu-leise">{groesseText(d.groesse)}</span>
                      <button
                        onClick={() => listeAendern((l) => ({ ...l, titel: [...l.titel, { datei: d.datei, name: d.name }] }))}
                        disabled={!liste}
                        title={liste ? `In „${liste.name}“ aufnehmen` : 'Erst eine Liste anlegen'}
                      >
                        ＋
                      </button>
                      <button onClick={() => void dateiLoeschen(d)} title="Datei löschen">
                        🗑
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            </>
          )}
          {fehler && <p className="mu-fehler">{fehler}</p>}
        </section>
      )}
      <div className="mu-knopfzeile">
        {((spieler.gesperrt && laeuft) || tonGesperrt) && !offen && (
          <button className="mu-tonan primaer" onClick={freischalten} title="Der Browser spielt Ton erst nach einem Klick ab">
            🔈 Ton an
          </button>
        )}
        {!blattModus && <button
          className={`mu-knopf${offen ? ' aktiv' : ''}${laeuft || tonLaeuft ? ' laeuft' : ''}`}
          onClick={() => setOffen((o) => !o)}
          title={tonLaeuft ? 'Musik: die Spielleitung teilt Ton' : stand?.titel ? `Musik: ${stand.titel.name}${laeuft ? '' : ' (Pause)'}` : 'Musik'}
          aria-expanded={offen}
        >
          {lokal.stumm ? '🔇' : '🎵'}
        </button>}
      </div>
    </div>
  );
}
