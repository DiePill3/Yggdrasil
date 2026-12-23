// Geräuschquellen der Gefechtskarte (P31): Symbol, Panel, „Hören ab …“ und Abspielen. Regeln: geraeusche.ts, Ton: klangkulisse.ts.
import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import type { AudioDatei } from '../api';
import { hexZuPixel } from '../hex';
import { FELD_PX, LAYOUT } from '../gefechtskarte';
import type { GkFigur } from '../gefechtskarte';
import { REICHWEITE_MAX } from '../geraeusche';
import type { GkGeraeusch, Klang } from '../geraeusche';
import { Klangkulisse } from '../klangkulisse';
import '../styles/geraeusche.css';

const RICHTUNGEN = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
];

/** Scheibe mit Lautsprecher; ausgewählt mit dem Sechseck, in dem die Quelle zu hören ist */
export function GeraeuschSvg({ g, markiert }: { g: GkGeraeusch; markiert?: boolean }) {
  const n = g.reichweite / 5 + 0.5;
  const ecken = RICHTUNGEN.map(([q, r]) => hexZuPixel({ q: q * n, r: r * n }, { ...LAYOUT, x0: 0, y0: 0 }));
  return (
    <g transform={`translate(${g.x},${g.y})`} className={'gk-geraeusch' + (g.an ? '' : ' gk-geraeusch-aus') + (g.versteckt ? ' gk-nurdm' : '')} data-geraeusch={g.id}>
      {markiert && <polygon className="gk-geraeusch-reichweite" points={ecken.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(' ')} pointerEvents="none" />}
      <title>{g.name || 'Geräusch'}</title>
      <circle r={12} className="gk-geraeusch-scheibe" />
      <text y={5} textAnchor="middle" fontSize={14} pointerEvents="none">
        {g.an ? '🔊' : '🔇'}
      </text>
      {g.name && (
        <text y={FELD_PX * 0.55} textAnchor="middle" className="gk-geraeusch-name" pointerEvents="none">
          {g.name}
        </text>
      )}
    </g>
  );
}

export function GeraeuschPanel(p: {
  welt: string;
  g: GkGeraeusch;
  aendern: (a: Partial<GkGeraeusch>) => void;
  onEntfernen: () => void;
  onSchliessen: () => void;
  onFehler: (e: unknown) => void;
}) {
  const { g } = p;
  const [dateien, setDateien] = useState<AudioDatei[] | null>(null);
  const [laedt, setLaedt] = useState(false);
  const wahl = useRef<HTMLInputElement>(null);
  const { welt, onFehler } = p;
  useEffect(() => {
    api.audioDateien(welt).then(setDateien, onFehler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [welt]);
  const hochladen = async (datei: File | undefined) => {
    if (!datei) return;
    setLaedt(true);
    try {
      const neu = await api.audioHochladen(welt, datei);
      setDateien((alt) => [...(alt ?? []), neu]);
      p.aendern({ datei: neu.datei, an: true });
    } catch (e) {
      onFehler(e);
    } finally {
      setLaedt(false);
      if (wahl.current) wahl.current.value = '';
    }
  };
  const fehlt = !!g.datei && !!dateien && !dateien.some((d) => d.datei === g.datei);
  return (
    <aside className="gk-panel gk-geraeusch-panel">
      <div className="gk-panel-kopf">
        <h3>Geräuschquelle</h3>
        <button onClick={p.onSchliessen} title="Auswahl aufheben (Esc)">
          ✕
        </button>
      </div>
      <label className="mini-check">
        <input type="checkbox" checked={g.an} onChange={(e) => p.aendern({ an: e.target.checked })} /> Klingt
      </label>
      <label>
        Klang
        <select value={g.datei} onChange={(e) => p.aendern({ datei: e.target.value })}>
          <option value="">– noch keiner –</option>
          {fehlt && <option value={g.datei}>(nicht mehr vorhanden)</option>}
          {!dateien && g.datei && <option value={g.datei}>…</option>}
          {dateien?.map((d) => (
            <option key={d.datei} value={d.datei}>
              {d.name}
            </option>
          ))}
        </select>
      </label>
      <button disabled={laedt} onClick={() => wahl.current?.click()} title="MP3, OGG, WAV oder M4A; liegt danach auch bei der Musik">
        {laedt ? 'Lädt …' : '＋ Tondatei hochladen'}
      </button>
      <input ref={wahl} type="file" accept=".mp3,.ogg,.oga,.wav,.m4a" hidden onChange={(e) => void hochladen(e.target.files?.[0])} />
      <label>
        Name
        <input value={g.name ?? ''} maxLength={60} placeholder="optional" onChange={(e) => p.aendern({ name: e.target.value || undefined })} />
      </label>
      <p className="leise gk-klein">Spieler lesen den Namen nur, wenn sie die Quelle sehen – den Namen der Tondatei nie.</p>
      <label>
        Reichweite (ft)
        <input
          type="number"
          min={0}
          max={REICHWEITE_MAX}
          step={5}
          value={g.reichweite}
          onChange={(e) => p.aendern({ reichweite: Math.min(REICHWEITE_MAX, Math.max(0, Math.round(+e.target.value || 0))) })}
        />
      </label>
      <label>
        Lautstärke {Math.round(g.lautstaerke * 100)} %
        <input type="range" min={0} max={1} step={0.05} value={g.lautstaerke} onChange={(e) => p.aendern({ lautstaerke: Number(e.target.value) })} />
      </label>
      <label className="mini-check" title="Zu hören ist die Quelle trotzdem">
        <input type="checkbox" checked={!!g.versteckt} onChange={(e) => p.aendern({ versteckt: e.target.checked || undefined })} /> 🔒 Symbol vor Spielern verbergen
      </label>
      <p className="leise gk-klein">Wird mit dem Abstand zur Figur leiser. Auf anderen Ebenen ist nichts zu hören; Mauern dämpfen nicht.</p>
      <button className="gefahr" onClick={p.onEntfernen}>
        Entfernen <small>(Entf)</small>
      </button>
    </aside>
  );
}

/** Spielleitung: was sie selbst hört */
export function HoerWahl({ wert, figuren, onWahl }: { wert: string; figuren: GkFigur[]; onWahl: (w: string) => void }) {
  return (
    <label className="gk-hoerwahl" title="Geräusche der Karte: Was hörst du selbst? Spieler hören immer das, was bei ihren Figuren ankommt.">
      👂
      <select value={wert} onChange={(e) => onWahl(e.target.value)} aria-label="Geräusche der Karte hören">
        <option value="alles">Alles hören</option>
        <option value="nichts">Nichts hören</option>
        {figuren.map((f) => (
          <option key={f.id} value={f.id}>
            Wie {f.name}
          </option>
        ))}
      </select>
    </label>
  );
}

const KEINE: Klang[] = [];

/** Spielt die Klänge ab und zeigt, wenn der Browser den Ton noch sperrt, einen Knopf zum Einschalten */
export function KartenKlang({ welt, klaenge = KEINE }: { welt: string; klaenge?: Klang[] }) {
  const kulisse = useRef<Klangkulisse | null>(null);
  const [gesperrt, setGesperrt] = useState(false);
  useEffect(() => {
    const k = new Klangkulisse((klang) => api.audioUrl(welt, klang));
    kulisse.current = k;
    k.onAenderung = () => setGesperrt(k.gesperrt);
    return () => {
      kulisse.current = null;
      setGesperrt(false);
      k.zerstoeren();
    };
  }, [welt]);
  const stand = JSON.stringify(klaenge);
  useEffect(() => kulisse.current?.setzen(JSON.parse(stand) as Klang[]), [stand, welt]);
  if (!gesperrt) return null;
  return (
    <button className="gk-ton-an" onClick={() => kulisse.current?.freischalten()} title="Browser spielen Ton erst nach einem Klick ab">
      🔈 Auf dieser Karte ist etwas zu hören – <b>Ton an</b>
    </button>
  );
}
