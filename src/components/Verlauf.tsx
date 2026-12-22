// Versionsverlauf einer Karte oder eines Werkzeug-Dokuments (P11, nur Spielleitung): Liste der Fassungen,
// zeilenweiser Vergleich zweier Fassungen und „Diese Fassung wiederherstellen“.
import { useEffect, useMemo, useState } from 'react';
import type { Card, Dokument } from '../types';
import type { VerlaufArt, VersionInfo } from '../versionen';
import { diffKuerzen, diffZaehlen, zeilenDiff } from '../versionen';
import { api } from '../api';
import '../styles/verlauf.css';
import { useDialog } from './Dialog';

interface Props {
  welt: string;
  art: VerlaufArt;
  id: string;
  titel: string;
  onSchliessen: () => void;
  onWiederhergestellt: (neu: Card | Dokument) => void;
  onFehler: (e: unknown) => void;
}

const AKTUELL = '';

const zeitText = (iso: string) =>
  new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

function vorWieLange(iso: string) {
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (min < 1) return 'gerade eben';
  if (min < 60) return `vor ${min} Min.`;
  const h = Math.round(min / 60);
  if (h < 24) return `vor ${h} Std.`;
  const t = Math.round(h / 24);
  return t === 1 ? 'vor 1 Tag' : `vor ${t} Tagen`;
}

export default function Verlauf(p: Props) {
  const dialogRef = useDialog(p.onSchliessen);
  const [liste, setListe] = useState<VersionInfo[] | null>(null);
  const [roh, setRoh] = useState<Record<string, string>>({});
  const [alt, setAlt] = useState<string | null>(null);
  const [neu, setNeu] = useState<string>(AKTUELL);
  const [alles, setAlles] = useState(false);
  const [laeuft, setLaeuft] = useState(false);

  useEffect(() => {
    let aus = false;
    api
      .versionen(p.welt, p.art, p.id)
      .then((l) => {
        if (aus) return;
        setListe(l);
        setAlt(l[0]?.name ?? null);
      })
      .catch(p.onFehler);
    return () => {
      aus = true;
    };
  }, [p.welt, p.art, p.id]);

  // Rohtext der beiden verglichenen Fassungen nachladen
  useEffect(() => {
    for (const name of [alt, neu]) {
      if (name === null || name in roh) continue;
      api
        .version(p.welt, p.art, p.id, name || null)
        .then((r) => setRoh((x) => ({ ...x, [name]: r.roh })))
        .catch(p.onFehler);
    }
  }, [alt, neu, p.welt, p.art, p.id]);

  const diff = useMemo(() => (alt !== null && alt in roh && neu in roh ? zeilenDiff(roh[alt], roh[neu]) : null), [alt, neu, roh]);
  const zahl = diff ? diffZaehlen(diff) : null;
  const stuecke = diff ? (alles ? diff.map((zeile) => ({ art: 'zeile' as const, zeile })) : diffKuerzen(diff, 3)) : null;

  const info = (name: string) => liste?.find((v) => v.name === name);
  const bezeichnung = (name: string) => (name === AKTUELL ? 'Jetzige Fassung' : zeitText(info(name)?.zeit ?? ''));

  const wiederherstellen = async () => {
    if (!alt) return;
    const v = info(alt);
    if (!v || !confirm(`Fassung vom ${zeitText(v.zeit)} wiederherstellen?\nDie jetzige Fassung bleibt als Version im Verlauf.`)) return;
    setLaeuft(true);
    try {
      p.onWiederhergestellt(await api.versionWiederherstellen(p.welt, p.art, p.id, alt));
    } catch (e) {
      p.onFehler(e);
      setLaeuft(false);
    }
  };

  const auswahl = (wert: string | null, setzen: (n: string) => void, mitAktuell: boolean) => (
    <select value={wert ?? ''} onChange={(e) => setzen(e.target.value)}>
      {mitAktuell && <option value={AKTUELL}>Jetzige Fassung</option>}
      {liste?.map((v) => (
        <option key={v.name} value={v.name}>
          {zeitText(v.zeit)}
          {v.titel && v.titel !== p.titel ? ` · „${v.titel}“` : ''}
        </option>
      ))}
    </select>
  );

  return (
    <div className="dialog-hintergrund" onMouseDown={(e) => e.target === e.currentTarget && p.onSchliessen()}>
      <div ref={dialogRef}
        className="dialog breit vl-dialog"
        role="dialog"
        aria-label={`Verlauf von ${p.titel}`}
      >
        <div className="dialog-kopf">
          <h2>🕘 Verlauf · {p.titel}</h2>
          <button onClick={p.onSchliessen} title="Schließen (Esc)">
            ✕
          </button>
        </div>
        <p className="leise vl-hilfe">
          Beim Speichern wird die vorige Fassung aufgehoben (Änderungen innerhalb von 5 Minuten zählen als eine, höchstens 50 Fassungen).
          Jede Fassung zeigt den Stand, der bis zu ihrem Zeitpunkt galt. Spieler sehen den Verlauf nicht.
        </p>
        {liste === null ? (
          <p className="leise">Lädt …</p>
        ) : liste.length === 0 ? (
          <p className="leise">Noch keine früheren Fassungen – sie entstehen beim nächsten Speichern.</p>
        ) : (
          <div className="dialog-teilung">
            <div className="dialog-liste vl-liste">
              <div className="dialog-gruppe">Frühere Fassungen</div>
              {liste.map((v) => (
                <button
                  key={v.name}
                  className={'dialog-eintrag' + (alt === v.name ? ' aktiv' : '')}
                  onClick={() => {
                    setAlt(v.name);
                    setNeu(AKTUELL);
                  }}
                >
                  <span className="vl-zeit">{zeitText(v.zeit)}</span>
                  <small>
                    {vorWieLange(v.zeit)}
                    {v.titel && v.titel !== p.titel ? ` · „${v.titel}“` : ''}
                  </small>
                </button>
              ))}
            </div>
            <div className="vl-vergleich">
              <div className="vl-wahl">
                <label>
                  Von {auswahl(alt, setAlt, false)}
                </label>
                <label>
                  nach {auswahl(neu, setNeu, true)}
                </label>
                <label className="vl-alles">
                  <input type="checkbox" checked={alles} onChange={(e) => setAlles(e.target.checked)} /> alle Zeilen
                </label>
              </div>
              {zahl && (
                <div className="vl-zahl">
                  <span className="vl-weg">− {zahl.weg}</span> <span className="vl-neu">+ {zahl.neu}</span>{' '}
                  <span className="leise">
                    Zeilen von „{alt ? bezeichnung(alt) : ''}“ nach „{bezeichnung(neu)}“
                  </span>
                </div>
              )}
              <div className="vl-diff">
                {!stuecke && <p className="leise">Lädt …</p>}
                {zahl && zahl.weg + zahl.neu === 0 && <p className="leise">Keine Unterschiede.</p>}
                {stuecke &&
                  zahl &&
                  zahl.weg + zahl.neu > 0 &&
                  stuecke.map((s, i) =>
                    s.art === 'ausgelassen' ? (
                      <div key={i} className="vl-ausgelassen">
                        ⋯ {s.anzahl} unveränderte {s.anzahl === 1 ? 'Zeile' : 'Zeilen'}
                      </div>
                    ) : (
                      <div key={i} className={'vl-zeile vl-' + s.zeile.art}>
                        <span className="vl-nr">{s.zeile.a ?? ''}</span>
                        <span className="vl-nr">{s.zeile.b ?? ''}</span>
                        <span className="vl-zeichen">{s.zeile.art === 'weg' ? '−' : s.zeile.art === 'neu' ? '+' : ' '}</span>
                        <span className="vl-text">{s.zeile.text || ' '}</span>
                      </div>
                    ),
                  )}
              </div>
              <div className="knoepfe">
                <button className="primaer" disabled={!alt || laeuft} onClick={wiederherstellen}>
                  ↺ Diese Fassung wiederherstellen
                </button>
                <span className="leise">{alt ? `Fassung vom ${bezeichnung(alt)}` : ''}</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
