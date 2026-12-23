// Sicherung verwalten (P26, nur Betreiber): Zustand der Ziele, Warnungen, Zeitplan, vorhandene Stände, Welt zurückholen.
// Die Zielordner stehen nur in der Umgebung des Servers (YGGDRASIL_SICHERUNG), hier werden sie bloß angezeigt.
import { useCallback, useEffect, useState } from 'react';
import { datumZeit, groesse } from '../konten';
import { sicherungApi } from '../sicherung';
import type { Auftrag, Einstellungen, SicherungStand, Ziel } from '../sicherung';
import { useDialog } from './Dialog';
import { AuftragAnzeige, WeltZurueckholen, anlassText, useAuftrag } from './SicherungTeile';

const ZUSTAND: Record<Ziel['art'], string> = {
  ok: 'bereit',
  neu: 'noch leer',
  fehlt: 'Ordner fehlt',
  fremd: 'enthält etwas anderes',
  haengt: 'antwortet nicht',
  falsch: 'falsch eingestellt',
  fehler: 'nicht erreichbar',
};

export default function SicherungVerwaltung({ onSchliessen }: { onSchliessen: () => void }) {
  const ref = useDialog(onSchliessen, 'Sicherung');
  const [s, setS] = useState<SicherungStand | null>(null);
  const [e, setE] = useState<Einstellungen | null>(null);
  const [fehler, setFehler] = useState('');
  const [ok, setOk] = useState('');
  const [alle, setAlle] = useState(false);
  const zeigen = useCallback((neu: SicherungStand) => {
    setS(neu);
    setE(neu.einstellungen);
  }, []);
  const laden = useCallback(() => sicherungApi.stand().then((x) => (zeigen(x), x), (err: Error) => void setFehler(err.message)), [zeigen]);
  const { auftrag, setAuftrag, laeuft } = useAuftrag('betreiber', (a: Auftrag) => {
    // Ohne Konten ist die zurückgeholte Welt vielleicht gerade offen: neu laden, damit nichts Altes darüber gespeichert wird
    if (a.weise === 'ersetzen' && !a.fehler) location.reload();
    else void laden();
  });
  useEffect(() => void laden().then((x) => x?.auftrag && !x.auftrag.ende && setAuftrag(x.auftrag)), [laden, setAuftrag]);

  async function los(fn: () => Promise<unknown>, text = '') {
    setFehler('');
    setOk('');
    try {
      await fn();
      setOk(text);
    } catch (err) {
      setFehler((err as Error).message);
    }
  }
  const zahl = (k: 'tage' | 'wochen' | 'monate', von: number, bis: number, text: string) => (
    <label>
      {text}
      <input type="number" min={von} max={bis} value={e![k]} onChange={(x) => setE({ ...e!, [k]: Math.round(Number(x.target.value)) })} />
    </label>
  );
  const geaendert = !!s && !!e && JSON.stringify(e) !== JSON.stringify(s.einstellungen);

  return (
    <div className="dialog-hintergrund" onClick={onSchliessen}>
      <div ref={ref} className="dialog ko-dialog" onClick={(x) => x.stopPropagation()}>
        <div className="dialog-kopf">
          <h2>💾 Sicherung</h2>
          <button onClick={onSchliessen} title="Schließen">
            ✕
          </button>
        </div>
        {fehler && (
          <p className="ko-fehler" role="alert">
            {fehler}
          </p>
        )}
        {!s || !e ? (
          !fehler && <p className="leise">Lade …</p>
        ) : (
          <>
            {s.warnungen.length > 0 && !laeuft && (
              <ul className="ko-warnung si-warnungen">
                {s.warnungen.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            )}
            <AuftragAnzeige a={auftrag} />
            {s.ziele.length === 0 && <p className="leise">Die Sicherung ist auf dem Server abgeschaltet (YGGDRASIL_SICHERUNG).</p>}
            <ul className="ko-liste">
              {s.ziele.map((z) => (
                <li key={z.nr}>
                  <span className="ko-wer">
                    <b>{z.name}</b>
                    <span className={z.art === 'ok' && !z.fehler ? 'ko-marke' : 'ko-marke warnt'}>{ZUSTAND[z.art]}</span>
                    <small className="leise">
                      {z.erfolg ? `Letzte Sicherung ${datumZeit(z.erfolg)}` : 'Noch keine Sicherung'}
                      {z.frei !== null && ` · ${groesse(z.frei)} frei`}
                    </small>
                    <small className="leise">{z.ordner}</small>
                    {z.gleichesLaufwerk && <small className="leise">Liegt auf demselben Laufwerk wie die Welten: Hilft gegen Versehen, nicht gegen einen Plattenschaden.</small>}
                  </span>
                  {z.einrichten && (
                    <button
                      disabled={laeuft}
                      onClick={() =>
                        confirm(`„${z.ordner}“ ab jetzt für Sicherungen benutzen? Bitte vorher prüfen, dass das richtige Laufwerk eingehängt ist (freier Platz: ${z.frei === null ? 'unbekannt' : groesse(z.frei)}).`) &&
                        void los(async () => zeigen(await sicherungApi.einrichten(z.nr)), `${z.name} ist eingerichtet.`)
                      }
                    >
                      Ziel einrichten
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {ok && (
              <p className="ko-ok" role="status">
                {ok}
              </p>
            )}
            <div className="knoepfe">
              <button className="primaer" disabled={laeuft || !s.ziele.length} onClick={() => void los(async () => setAuftrag((await sicherungApi.starten('jetzt')).auftrag))}>
                Jetzt sichern
              </button>
              <button disabled={laeuft || !s.staende.length} title="Liest alle Stände vollständig und vergleicht die Prüfsummen" onClick={() => void los(async () => setAuftrag((await sicherungApi.starten('pruefen')).auftrag))}>
                Alle Stände prüfen
              </button>
            </div>
            <p className="leise">Eine Sicherung enthält alle Welten, Konten und Zugangsschlüssel. Den Ordner wie ein Passwort behandeln.</p>

            <h3>Zeitplan und Aufbewahrung</h3>
            <form
              className="ko-form"
              onSubmit={(x) => {
                x.preventDefault();
                void los(async () => zeigen(await sicherungApi.einstellen(e)), 'Einstellungen gespeichert.');
              }}
            >
              <label className="si-haken">
                <input type="checkbox" checked={e.an} onChange={(x) => setE({ ...e, an: x.target.checked })} />
                Täglich sichern
              </label>
              <div className="si-zahlen">
                <label>
                  Uhrzeit
                  <input type="time" required value={e.uhrzeit} disabled={!e.an} onChange={(x) => setE({ ...e, uhrzeit: x.target.value })} />
                </label>
                {zahl('tage', 1, 60, 'Tage')}
                {zahl('wochen', 0, 52, 'Wochen')}
                {zahl('monate', 0, 60, 'Monate')}
              </div>
              <p className="leise">
                Es bleibt je ein Stand für die letzten {e.tage} Tage, {e.wochen} Wochen und {e.monate} Monate. War Yggdrasil zur Uhrzeit aus, holt es die Sicherung nach dem Start nach.
              </p>
              <button type="submit" disabled={!geaendert}>
                Speichern
              </button>
            </form>

            <h3>Welt zurückholen</h3>
            {s.konten && <p className="leise">Die Welt geht an die Person, der sie im gewählten Stand gehört hat. Du kannst sie dadurch nicht öffnen.</p>}
            <WeltZurueckholen welten={s.welten} weg="betreiber" gesperrt={laeuft} onGestartet={setAuftrag} />

            {s.staende.length > 0 && (
              <>
                <h3>Vorhandene Stände</h3>
                <ul className="ko-liste">
                  {(alle ? s.staende : s.staende.slice(0, 6)).map((x) => (
                    <li key={`${x.ziel}/${x.id}`}>
                      <span className="ko-wer">
                        {datumZeit(x.zeit)}
                        {(x.kaputt || x.schaden) && <span className="ko-marke warnt">beschädigt</span>}
                        <small className="leise">
                          {s.ziele.length > 1 && `${s.ziele.find((z) => z.nr === x.ziel)?.name} · `}
                          {x.kaputt
                            ? `Unlesbar (${x.id})`
                            : `${anlassText(x.anlass)} · ${x.welt ? `nur „${x.welt}“` : x.welten === 1 ? '1 Welt' : `${x.welten} Welten`} · ${groesse(x.groesse!)}, davon neu ${groesse(x.neu!)}`}
                        </small>
                        {x.schaden && <small className="ko-fehler">{x.schaden}</small>}
                      </span>
                    </li>
                  ))}
                </ul>
                {!alle && s.staende.length > 6 && <button onClick={() => setAlle(true)}>Alle {s.staende.length} anzeigen</button>}
                <p className="leise">Alles auf einmal zurückholen (nach einem Plattenschaden) geht nur auf dem Server, Anleitung in docs/NAS.md.</p>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
