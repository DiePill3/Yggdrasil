// Lineal und Zauberflächen (P4) auf der Gefechtskarte: SVG-Teile und das Flächen-Panel.
// Geometrie in src/messen.ts, Datenregeln in src/flaechen.mjs; Zustand und Zeiger in Gefechtskarte.tsx.
import { useState } from 'react';
import type { Hex, Punkt } from '../hex';
import { hexPfad, hexZuPixel } from '../hex';
import { LAYOUT } from '../gefechtskarte';
import { FLAECHEN_FARBEN, FORMEN } from '../flaechen.mjs';
import type { Flaeche, FlaechenForm } from '../flaechen.mjs';
import { FORM_NAMEN, FORM_SYMBOLE, flaechenText, ftText, umriss, wegAbschnitte, wegFelder } from '../messen';
import '../styles/messen.css';

const r1 = (v: number) => Math.round(v * 10) / 10;

/** Laufende Messung: Felder entlang des Wegs, Linie durch die Wegpunkte, ft je Abschnitt und gesamt */
export function MessungSvg({ punkte, inv, fremd, wer }: { punkte: Hex[]; inv: number; fremd?: boolean; wer?: string }) {
  if (!punkte.length) return null;
  const felder = wegFelder(punkte);
  const { abschnitte, gesamt } = wegAbschnitte(punkte);
  const mitten = punkte.map((h) => hexZuPixel(h, LAYOUT));
  const ziel = mitten[mitten.length - 1];
  const schrift = 15 * inv;
  return (
    <g pointerEvents="none" className={'gk-messung' + (fremd ? ' gk-messung-fremd' : '')}>
      {felder.map((h, i) => (
        <path key={i} d={hexPfad(h, LAYOUT)} />
      ))}
      <polyline className="gk-messung-linie" points={mitten.map((m) => `${r1(m.x)},${r1(m.y)}`).join(' ')} strokeWidth={3 * inv} />
      {mitten.slice(0, -1).map((m, i) => (
        <circle key={i} className="gk-messung-punkt" cx={m.x} cy={m.y} r={5 * inv} strokeWidth={1.5 * inv} />
      ))}
      {abschnitte.length > 1 &&
        abschnitte.map((n, i) => {
          const a = mitten[i];
          const b = mitten[i + 1];
          return (
            <text key={i} className="gk-messung-abschnitt" x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 6 * inv} fontSize={12 * inv} textAnchor="middle" strokeWidth={3 * inv}>
              {ftText(n)}
            </text>
          );
        })}
      <text x={ziel.x} y={ziel.y - 18 * inv} fontSize={schrift} textAnchor="middle" strokeWidth={3 * inv}>
        {abschnitte.length > 1 ? `Σ ${ftText(gesamt)}` : ftText(gesamt)}
      </text>
      {wer && (
        <text className="gk-messung-wer" x={mitten[0].x} y={mitten[0].y + 26 * inv} fontSize={11 * inv} textAnchor="middle" strokeWidth={3 * inv}>
          📏 {wer}
        </text>
      )}
    </g>
  );
}

/** Eine Zauberfläche: getroffene Felder, Umriss und (wenn `griff`) ein Griff im Ursprung zum Auswählen */
export function FlaecheSvg({
  f,
  ursprung,
  felder,
  inv,
  markiert,
  griff,
  geist,
}: {
  f: Pick<Flaeche, 'id' | 'form' | 'winkel' | 'groesse' | 'breite' | 'farbe'>;
  ursprung: Punkt;
  felder: Hex[];
  inv: number;
  markiert?: boolean;
  griff?: boolean;
  geist?: boolean;
}) {
  const u = umriss(f, ursprung, LAYOUT);
  const strich = { stroke: f.farbe, strokeWidth: (markiert ? 3 : 2) * inv, strokeDasharray: `${7 * inv} ${4 * inv}` };
  return (
    <g className={'gk-zf' + (geist ? ' gk-zf-geist' : '') + (markiert ? ' gk-zf-markiert' : '')} style={{ color: f.farbe }}>
      <g pointerEvents="none">
        {felder.map((h) => (
          <path key={h.q + ',' + h.r} className="gk-zf-feld" d={hexPfad(h, LAYOUT)} fill={f.farbe} stroke={f.farbe} strokeWidth={1.2 * inv} />
        ))}
        {'r' in u ? (
          <circle className="gk-zf-umriss" cx={ursprung.x} cy={ursprung.y} r={u.r} {...strich} />
        ) : (
          <polygon className="gk-zf-umriss" points={u.punkte.map((p) => `${r1(p.x)},${r1(p.y)}`).join(' ')} {...strich} />
        )}
      </g>
      <circle
        className={'gk-zf-griff' + (griff ? ' aktiv' : '')}
        data-flaeche={griff ? f.id : undefined}
        cx={ursprung.x}
        cy={ursprung.y}
        r={(griff ? 7 : 4) * inv}
        fill={f.farbe}
        strokeWidth={2 * inv}
        pointerEvents={griff ? 'all' : 'none'}
      />
    </g>
  );
}

export interface FlaechenVorgabe {
  form: FlaechenForm;
  groesse: Record<FlaechenForm, number>;
  breite: number;
  farbe: string;
  /** Klick auf eine Figur heftet die neue Fläche an sie */
  anheften: boolean;
  nurDm: boolean;
  /** Richtung der letzten Fläche (Vorschau beim Zeigen) */
  winkel: number;
}

export const SCHNELL_GROESSEN = [5, 10, 15, 20, 30, 60];

/** Panel „Zauberflächen“: Vorgaben für neue Flächen, gewählte Fläche bearbeiten, liegende Flächen */
export function FlaechenPanel(p: {
  dm: boolean;
  vorgabe: FlaechenVorgabe;
  setVorgabe: (f: (v: FlaechenVorgabe) => FlaechenVorgabe) => void;
  /** Liegende Flächen, die bearbeitet werden dürfen (Spieler: eigene) */
  flaechen: Flaeche[];
  /** Weitere liegende Flächen (nur zur Info) */
  fremdeAnzahl: number;
  gewaehlt: Flaeche | null;
  onWaehlen: (id: string | null) => void;
  onAendern: (id: string, a: Partial<Flaeche> & { figur?: string | undefined }) => void;
  onEntfernen: (id: string) => void;
  /** Mögliche Ziele zum Anheften: Spieler = eigene Figuren, DM = Figuren und Gegner */
  ziele: { id: string; name: string }[];
  spielerName: (id: string) => string;
  onSchliessen: () => void;
}) {
  const v = p.vorgabe;
  const g = p.gewaehlt;
  const zielName = (id?: string) => (id ? (p.ziele.find((z) => z.id === id)?.name ?? 'Figur') : '');
  return (
    <aside className="gk-panel gk-flaechen-panel" aria-label="Zauberflächen">
      <div className="gk-panel-kopf">
        <h3>✨ Zauberflächen</h3>
        <button onClick={p.onSchliessen} title="Schließen">
          ✕
        </button>
      </div>
      {g ? (
        <FlaecheBearbeiten key={g.id} f={g} dm={p.dm} ziele={p.ziele} onAendern={(a) => p.onAendern(g.id, a)} onEntfernen={() => p.onEntfernen(g.id)} onFertig={() => p.onWaehlen(null)} />
      ) : (
        <>
          <div className="gk-flaechen-formen" role="radiogroup" aria-label="Form">
            {FORMEN.map((form) => (
              <button
                key={form}
                className={v.form === form ? 'aktiv' : ''}
                onClick={() => p.setVorgabe((x) => ({ ...x, form }))}
                title={FORM_NAMEN[form]}
                aria-checked={v.form === form}
                role="radio"
              >
                <span className="gross">{FORM_SYMBOLE[form]}</span>
                <span>{FORM_NAMEN[form]}</span>
              </button>
            ))}
          </div>
          <FtFeld
            titel={v.form === 'kugel' ? 'Radius (ft)' : v.form === 'wuerfel' ? 'Kante (ft)' : 'Länge (ft)'}
            wert={v.groesse[v.form]}
            onWert={(n) => p.setVorgabe((x) => ({ ...x, groesse: { ...x.groesse, [x.form]: n } }))}
          />
          {v.form === 'linie' && <FtFeld titel="Breite (ft)" wert={v.breite} onWert={(n) => p.setVorgabe((x) => ({ ...x, breite: n }))} ohneSchnell />}
          <Farben wert={v.farbe} onWert={(farbe) => p.setVorgabe((x) => ({ ...x, farbe }))} />
          {p.ziele.length > 0 && (
            <label className="mini-check" title="Klick auf eine Figur setzt den Ursprung dorthin; die Fläche wandert mit">
              <input type="checkbox" checked={v.anheften} onChange={(e) => p.setVorgabe((x) => ({ ...x, anheften: e.target.checked }))} /> An Figur heften
            </label>
          )}
          {p.dm && (
            <label className="mini-check" title="Spieler sehen diese Fläche nicht">
              <input type="checkbox" checked={v.nurDm} onChange={(e) => p.setVorgabe((x) => ({ ...x, nurDm: e.target.checked }))} /> 🔒 Nur für die Spielleitung
            </label>
          )}
          <p className="leise gk-klein">
            Klick setzt den Ursprung (Feldmitte), Ziehen dreht die Richtung in 30°-Schritten{p.dm ? ', Alt = frei' : ''}. Ein Feld zählt, wenn seine Mitte in der Fläche liegt.
          </p>
        </>
      )}
      <h4>
        Liegende Flächen{p.flaechen.length ? ` (${p.flaechen.length})` : ''}
        {!p.dm && p.fremdeAnzahl > 0 && <span className="leise"> · {p.fremdeAnzahl} von anderen</span>}
      </h4>
      {p.flaechen.length === 0 && <p className="leise gk-klein">{p.dm ? 'Noch keine.' : 'Du hast noch keine Fläche gesetzt.'}</p>}
      <ul className="gk-flaechen-liste">
        {p.flaechen.map((f) => (
          <li key={f.id} className={g?.id === f.id ? 'aktiv' : ''}>
            <button className="gk-flaechen-eintrag" onClick={() => p.onWaehlen(g?.id === f.id ? null : f.id)} title="Bearbeiten">
              <span className="gk-flaechen-punkt" style={{ background: f.farbe }} />
              <span>
                {f.name ? `${f.name} · ` : ''}
                {flaechenText(f)}
                {f.figur && <small className="leise"> · an {zielName(f.figur)}</small>}
                {p.dm && f.von && <small className="leise"> · {p.spielerName(f.von)}</small>}
                {f.nurDm && <small> 🔒</small>}
              </span>
            </button>
            <button className="gk-flaechen-weg" onClick={() => p.onEntfernen(f.id)} title="Fläche entfernen">
              ✕
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}

function FlaecheBearbeiten(p: {
  f: Flaeche;
  dm: boolean;
  ziele: { id: string; name: string }[];
  onAendern: (a: Partial<Flaeche> & { figur?: string | undefined }) => void;
  onEntfernen: () => void;
  onFertig: () => void;
}) {
  const f = p.f;
  const [name, setName] = useState(f.name ?? '');
  return (
    <div className="gk-zf-bearbeiten">
      <h4>Gewählt: {flaechenText(f)}</h4>
      <label>
        Name
        <input value={name} placeholder="z. B. Feuerball" onChange={(e) => setName(e.target.value)} onBlur={() => name !== (f.name ?? '') && p.onAendern({ name: name.trim() || undefined })} />
      </label>
      <label>
        Form
        <select value={f.form} onChange={(e) => p.onAendern({ form: e.target.value as FlaechenForm, ...(e.target.value === 'linie' && !f.breite ? { breite: 5 } : {}) })}>
          {FORMEN.map((x) => (
            <option key={x} value={x}>
              {FORM_NAMEN[x]}
            </option>
          ))}
        </select>
      </label>
      <FtFeld titel={f.form === 'kugel' ? 'Radius (ft)' : f.form === 'wuerfel' ? 'Kante (ft)' : 'Länge (ft)'} wert={f.groesse} onWert={(groesse) => p.onAendern({ groesse })} />
      {f.form === 'linie' && <FtFeld titel="Breite (ft)" wert={f.breite ?? 5} onWert={(breite) => p.onAendern({ breite })} ohneSchnell />}
      {f.form !== 'kugel' && (
        <div className="gk-zeile">
          <span className="gk-feld-titel">Richtung</span>
          <button onClick={() => p.onAendern({ winkel: (f.winkel + 330) % 360 })} title="30° gegen den Uhrzeigersinn">
            ⟲
          </button>
          <span className="gk-wert">{Math.round(f.winkel)}°</span>
          <button onClick={() => p.onAendern({ winkel: (f.winkel + 30) % 360 })} title="30° im Uhrzeigersinn">
            ⟳
          </button>
        </div>
      )}
      <Farben wert={f.farbe} onWert={(farbe) => p.onAendern({ farbe })} />
      {(p.ziele.length > 0 || f.figur) && (
        <label title="Der Ursprung wandert mit der Figur">
          Angeheftet an
          <select value={f.figur ?? ''} onChange={(e) => p.onAendern({ figur: e.target.value || undefined })}>
            <option value="">– frei liegend –</option>
            {f.figur && !p.ziele.some((z) => z.id === f.figur) && <option value={f.figur}>(unbekannt)</option>}
            {p.ziele.map((z) => (
              <option key={z.id} value={z.id}>
                {z.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {p.dm && (
        <label className="mini-check" title="Spieler sehen diese Fläche nicht">
          <input type="checkbox" checked={!!f.nurDm} onChange={(e) => p.onAendern({ nurDm: e.target.checked || undefined })} /> 🔒 Nur für die Spielleitung
        </label>
      )}
      <div className="gk-zeile">
        <button onClick={p.onFertig}>Fertig</button>
        <button className="gefahr" onClick={p.onEntfernen}>
          Entfernen
        </button>
      </div>
    </div>
  );
}

function FtFeld({ titel, wert, onWert, ohneSchnell }: { titel: string; wert: number; onWert: (n: number) => void; ohneSchnell?: boolean }) {
  const [text, setText] = useState(String(wert));
  const [alt, setAlt] = useState(wert);
  if (alt !== wert) {
    setAlt(wert);
    setText(String(wert));
  }
  const uebernehmen = (s: string) => {
    const n = Math.round(Number(s.replace(',', '.')));
    if (Number.isFinite(n) && n >= 5 && n <= 1000 && n !== wert) onWert(n);
  };
  return (
    <label>
      {titel}
      <span className="gk-ft-feld">
        <input
          type="number"
          min={5}
          max={1000}
          step={5}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            uebernehmen(e.target.value);
          }}
        />
        {!ohneSchnell &&
          SCHNELL_GROESSEN.map((n) => (
            <button key={n} type="button" className={n === wert ? 'aktiv' : ''} onClick={() => onWert(n)}>
              {n}
            </button>
          ))}
      </span>
    </label>
  );
}

function Farben({ wert, onWert }: { wert: string; onWert: (f: string) => void }) {
  return (
    <label>
      Farbe
      <span className="gk-farben">
        {FLAECHEN_FARBEN.map((f) => (
          <button key={f} type="button" style={{ background: f }} className={wert === f ? 'aktiv' : ''} onClick={() => onWert(f)} title={f} />
        ))}
      </span>
    </label>
  );
}
