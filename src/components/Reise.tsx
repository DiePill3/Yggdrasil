// Reisezeit im Kartenmaler (P31): Punkte auf die Karte klicken, Reiseart wählen, Dauer ablesen. Auch am Spieltisch.
// Nur eine Ansicht: Die Route wird nicht gespeichert und niemandem sonst gezeigt. Rechnen: src/reisezeit.ts.
import { useEffect, useState } from 'react';
import { REISEARTEN, abschnitteKm, kmText, reisezeit, zeitText } from '../reisezeit';
import type { Reiseart } from '../reisezeit';
import '../styles/reise.css';

export interface ReisePunkt {
  x: number;
  y: number;
  /** Name des Ortes, auf dem der Punkt eingerastet ist */
  name?: string;
}
type Art = Reiseart['id'] | 'eigen';

/** Einstellungen bleiben, solange die Seite offen ist */
let gemerkt: { art: Art; eigen: number; stunden: Partial<Record<Art, number>> } = { art: 'fuss', eigen: 6, stunden: {} };

const MAX_PUNKTE = 100;

export function useReise(o: {
  aktiv: boolean;
  /** Bildpunkte je Zelle bei Zoom 1 und Zoom */
  zelle: number;
  k: number;
  kmProZelle: number;
  /** Die Karte hat keinen Maßstab: erst fragen, nichts erfinden */
  massstabFehlt: boolean;
  /** Breite in Zellen – daraus wird der Maßstab, wenn die Spielleitung die Breite in km nennt */
  breite: number;
  /** Gruppenmarker (P35) als möglicher Start */
  start?: ReisePunkt;
  /** Fehlt am Spieltisch: Dort legt niemand den Maßstab fest */
  onMassstab?: (kmProZelle: number) => void;
  onSchliessen: () => void;
}) {
  const [punkte, setPunkte] = useState<ReisePunkt[]>([]);
  const [wahl, setWahl] = useState(gemerkt);
  const [breiteKm, setBreiteKm] = useState('');
  const waehlen = (a: Partial<typeof gemerkt>) => setWahl((w) => (gemerkt = { ...w, ...a }));

  const { aktiv, onSchliessen } = o;
  useEffect(() => {
    if (!aktiv) return;
    const taste = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, textarea, select')) return;
      if (e.key === 'Escape') onSchliessen();
      else if (e.key === 'Backspace' || e.key === 'Delete') setPunkte((p) => p.slice(0, -1));
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', taste);
    return () => window.removeEventListener('keydown', taste);
  });

  const art = REISEARTEN.find((a) => a.id === wahl.art);
  const tempo = art ? art.tempo : wahl.eigen;
  const stunden = wahl.stunden[wahl.art] ?? art?.stunden ?? 8;
  const teile = abschnitteKm(punkte, o.kmProZelle);
  const km = teile.reduce((s, x) => s + x, 0);
  const zeit = reisezeit(km, tempo, stunden);
  const inv = 1 / o.k;
  const Z = o.zelle;

  const svg =
    aktiv && punkte.length > 0 ? (
      <g className="km-nur-ansicht km-reise-weg" pointerEvents="none">
        <polyline points={punkte.map((p) => `${p.x * Z},${p.y * Z}`).join(' ')} className="km-reise-rand" strokeWidth={7 * inv} />
        <polyline points={punkte.map((p) => `${p.x * Z},${p.y * Z}`).join(' ')} className="km-reise-linie" strokeWidth={3 * inv} strokeDasharray={`${9 * inv} ${5 * inv}`} />
        {!o.massstabFehlt &&
          teile.length > 1 &&
          teile.map((t, i) => {
            const [a, b] = [punkte[i], punkte[i + 1]];
            // Kurze Abschnitte ohne Zahl, sonst liegen sie übereinander
            if (Math.hypot(b.x - a.x, b.y - a.y) * Z * o.k < 70) return null;
            return (
              <text key={i} x={((a.x + b.x) / 2) * Z} y={((a.y + b.y) / 2) * Z - 8 * inv} fontSize={12 * inv} strokeWidth={3.5 * inv} textAnchor="middle" className="km-reise-zahl">
                {kmText(t)}
              </text>
            );
          })}
        {punkte.map((p, i) => (
          <circle key={i} cx={p.x * Z} cy={p.y * Z} r={(i === 0 || i === punkte.length - 1 ? 7 : 5) * inv} strokeWidth={2 * inv} className="km-reise-punkt" />
        ))}
      </g>
    ) : null;

  const breiteZahl = Number(breiteKm.replace(',', '.'));
  const enden = [punkte[0]?.name, punkte.length > 1 ? punkte[punkte.length - 1].name : undefined];

  const panel = aktiv ? (
    <aside className="km-panel km-reise" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} aria-label="Reisezeit">
      <div className="km-panel-kopf">
        <h3>🧭 Reisezeit</h3>
        <button onClick={onSchliessen} title="Schließen (Esc)" aria-label="Schließen">
          ✕
        </button>
      </div>
      {o.massstabFehlt ? (
        o.onMassstab ? (
          <form
            className="km-reise-frage"
            onSubmit={(e) => {
              e.preventDefault();
              if (breiteZahl > 0 && Number.isFinite(breiteZahl)) o.onMassstab!(breiteZahl / o.breite);
            }}
          >
            <p>Diese Karte hat noch keinen Maßstab. Wie breit ist sie von Rand zu Rand?</p>
            <label>
              Breite der Karte (km)
              <input inputMode="decimal" value={breiteKm} onChange={(e) => setBreiteKm(e.target.value)} placeholder="z. B. 400" autoFocus />
            </label>
            <button className="primaer" disabled={!(breiteZahl > 0 && Number.isFinite(breiteZahl))}>
              Maßstab festlegen
            </button>
          </form>
        ) : (
          <p>Diese Karte hat noch keinen Maßstab. Die Spielleitung kann ihn festlegen, dann lässt sich die Reisezeit berechnen.</p>
        )
      ) : (
        <>
          <div className="km-reise-arten" role="group" aria-label="Reiseart">
            {REISEARTEN.map((a) => (
              <button key={a.id} className={wahl.art === a.id ? 'aktiv' : ''} aria-pressed={wahl.art === a.id} onClick={() => waehlen({ art: a.id })} title={`${a.name}: ${a.tempo} km/h`}>
                <span>{a.symbol}</span>
                <small>{a.name}</small>
              </button>
            ))}
            <button className={wahl.art === 'eigen' ? 'aktiv' : ''} aria-pressed={wahl.art === 'eigen'} onClick={() => waehlen({ art: 'eigen' })} title="Tempo selbst eintragen">
              <span>✏️</span>
              <small>Eigenes</small>
            </button>
          </div>
          <div className="km-reise-werte">
            <label>
              Tempo (km/h)
              <input
                type="number"
                min={0.1}
                step="any"
                value={tempo || ''}
                onChange={(e) => waehlen({ art: 'eigen', eigen: Math.max(0, Number(e.target.value) || 0), stunden: { ...wahl.stunden, eigen: stunden } })}
              />
            </label>
            <label>
              Stunden je Tag
              <input
                type="number"
                min={1}
                max={24}
                step="any"
                value={stunden || ''}
                onChange={(e) => waehlen({ stunden: { ...wahl.stunden, [wahl.art]: Math.min(24, Math.max(0, Number(e.target.value) || 0)) } })}
              />
            </label>
          </div>
          {punkte.length < 2 ? (
            <p className="leise">{punkte.length ? 'Jetzt das Ziel oder einen Zwischenpunkt anklicken.' : 'Start auf der Karte anklicken. Orte rasten ein.'}</p>
          ) : (
            <div className="km-reise-ergebnis" aria-live="polite">
              {(enden[0] || enden[1]) && (
                <span className="leise">
                  {enden[0] || 'Start'} → {enden[1] || 'Ziel'}
                </span>
              )}
              <b>{zeit ? zeitText(zeit) : 'Tempo und Stunden je Tag angeben'}</b>
              <span>
                {kmText(km)}
                {zeit && zeit.tage > 0 && ` · ${zeit.stunden.toLocaleString('de-DE', { maximumFractionDigits: 1 })} Std. unterwegs`}
              </span>
            </div>
          )}
          {!punkte.length && o.start && <button onClick={() => setPunkte([o.start!])}>Ab der Gruppe starten</button>}
          {punkte.length > 0 && (
            <div className="reihe">
              <button onClick={() => setPunkte((p) => p.slice(0, -1))} title="Letzten Punkt entfernen (⌫)">
                ↶ Punkt
              </button>
              <button onClick={() => setPunkte([])}>Neu beginnen</button>
            </div>
          )}
        </>
      )}
    </aside>
  ) : null;

  return {
    svg,
    panel,
    dazu: (p: ReisePunkt) => !o.massstabFehlt && setPunkte((l) => (l.length < MAX_PUNKTE ? [...l, p] : l)),
    setzen: (i: number, p: ReisePunkt) => setPunkte((l) => l.map((x, j) => (j === i ? p : x))),
    /** Punkt unter dem Zeiger (Zellen), höchstens `radius` Zellen entfernt; −1 = keiner */
    bei: (p: { x: number; y: number }, radius: number) => punkte.map((x) => Math.hypot(x.x - p.x, x.y - p.y) <= radius).lastIndexOf(true),
  };
}
