// Seitenleisten der Gefechtskarte für die Sicht der Spielfiguren (N10):
// Sicht-Einstellungen der Karte, eine Figur, eine Lichtquelle.
import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import type { Dokument } from '../types';
import { FIGUR_FARBEN, FIGUR_GROESSEN, figurSicht } from '../gefechtskarte';
import type { GefechtsDaten, GkFigur, GkLicht } from '../gefechtskarte';
import { DUNKELSICHT_STUFEN, GRUNDLICHT, LICHT_ARTEN, lichtArt } from '../sicht';
import type { Grundlicht } from '../sicht';

export interface SpielerEintrag {
  id: string;
  name: string;
  gesperrt?: boolean;
}

const lichtText = (id: string | undefined) => lichtArt(id)?.name ?? 'kein Licht';
export const sichtText = (s: { dunkelsicht: number; licht?: string }) =>
  `${s.dunkelsicht ? `Dunkelsicht ${s.dunkelsicht} ft` : 'keine Dunkelsicht'} · ${lichtText(s.licht)}`;

function Kopf({ titel, onSchliessen }: { titel: string; onSchliessen: () => void }) {
  return (
    <div className="gk-panel-kopf">
      <h3>{titel}</h3>
      <button onClick={onSchliessen} title="Schließen">
        ✕
      </button>
    </div>
  );
}

// ---------- Sicht der Karte ----------

export function SichtPanel(p: {
  daten: GefechtsDaten;
  aendern: (f: (d: GefechtsDaten) => GefechtsDaten) => void;
  ansichtWie: string;
  setAnsichtWie: (v: string) => void;
  bogenDaten: (id: string) => unknown;
  onWaehlen: (id: string) => void;
  /** Abwesende Figur (P35) wieder auf die Karte stellen */
  onZurueck: (id: string) => void;
  onSchliessen: () => void;
}) {
  const { daten: d } = p;
  return (
    <aside className="gk-panel gk-sicht-panel">
      <Kopf titel="👁 Sicht der Figuren" onSchliessen={p.onSchliessen} />
      <label className="mini-check" title="Am Spieltisch sehen Spieler nur, was ihre Figur sieht; der Rest ist schwarz, Erkundetes grau">
        <input type="checkbox" checked={d.sicht} onChange={(e) => p.aendern((x) => ({ ...x, sicht: e.target.checked }))} /> Sicht an (Nebel am Spieltisch)
      </label>
      <label>
        Grundhelligkeit
        <select value={d.grundlicht} onChange={(e) => p.aendern((x) => ({ ...x, grundlicht: e.target.value as Grundlicht }))}>
          {GRUNDLICHT.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </label>
      <label title="Die Karte so ansehen, wie Spieler sie sehen">
        Ansicht wie
        <select value={p.ansichtWie} onChange={(e) => p.setAnsichtWie(e.target.value)} disabled={!d.sicht}>
          <option value="">Spielleitung (alles)</option>
          <option value="*">Ganze Gruppe</option>
          {d.figuren.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      </label>
      <div className="gk-zeile">
        <span className="leise gk-klein">{d.erkundet.length} Felder erkundet</span>
        <button
          disabled={!d.erkundet.length}
          onClick={() => confirm('Erkundete Felder vergessen? Spieler sehen danach nur noch, was ihre Figuren gerade sehen.') && p.aendern((x) => ({ ...x, erkundet: [], erkundetStand: x.erkundetStand + 1 }))}
        >
          Zurücksetzen
        </button>
      </div>
      <h4>Figuren</h4>
      {d.figuren.length ? (
        <ul className="gk-liste">
          {d.figuren.map((f) => (
            <li key={f.id}>
              <button className="gk-liste-name" onClick={() => p.onWaehlen(f.id)}>
                <span className="gk-punkt" style={{ background: f.farbe }} /> {f.name}
              </button>
              <span className="leise gk-klein">{sichtText(figurSicht(f, p.bogenDaten))}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="leise gk-klein">Noch keine Figuren – „Figur“ in der Palette wählen und aufs Feld klicken.</p>
      )}
      {d.abwesend.length > 0 && (
        <>
          <h4>Abwesend</h4>
          <ul className="gk-liste">
            {d.abwesend.map((f) => (
              <li key={f.id} className="gk-abwesend">
                <span className="gk-liste-name">
                  <span className="gk-punkt" style={{ background: f.farbe }} /> {f.name}
                </span>
                <button onClick={() => p.onZurueck(f.id)}>Zurückholen</button>
              </li>
            ))}
          </ul>
        </>
      )}
      <h4>Lichtquellen</h4>
      {d.lichter.length ? (
        <ul className="gk-liste">
          {d.lichter.map((l) => (
            <li key={l.id}>
              <button className="gk-liste-name" onClick={() => p.onWaehlen(l.id)}>
                {lichtArt(l.art)?.symbol ?? '💡'} {l.name || lichtArt(l.art)?.name || 'Licht'}
              </button>
              <label className="mini-check gk-klein">
                <input type="checkbox" checked={l.an} onChange={(e) => p.aendern((x) => ({ ...x, lichter: x.lichter.map((y) => (y.id === l.id ? { ...y, an: e.target.checked } : y)) }))} /> an
              </label>
            </li>
          ))}
        </ul>
      ) : (
        <p className="leise gk-klein">Keine Lichtquellen gesetzt.</p>
      )}
      <p className="leise gk-klein">
        Wände und geschlossene Türen versperren Sicht und Licht. Doppelklick auf eine Tür öffnet oder schließt sie. Im grauen, schon erkundeten Bereich
        sehen Spieler keine Figuren und Gegner.
      </p>
    </aside>
  );
}

// ---------- Figur ----------

export function FigurPanel(p: {
  f: GkFigur;
  aendern: (a: Partial<GkFigur> & { entfernen?: (keyof GkFigur)[] }) => void;
  spieler: SpielerEintrag[];
  boegen: Dokument[];
  bogenDaten: (id: string) => unknown;
  onBildHochladen: (datei: File) => Promise<string>;
  /** Figur eines Spielers ausblenden, solange er fehlt (P35) */
  onAbwesend: () => void;
  onEntfernen: () => void;
  onSchliessen: () => void;
}) {
  const { f } = p;
  const datei = useRef<HTMLInputElement>(null);
  const [laedt, setLaedt] = useState(false);
  const wirk = figurSicht(f, p.bogenDaten);
  const eigeneDv = f.dunkelsicht !== undefined && !DUNKELSICHT_STUFEN.includes(f.dunkelsicht);
  const hochladen = async (e: ChangeEvent<HTMLInputElement>) => {
    const d = e.target.files?.[0];
    e.target.value = '';
    if (!d) return;
    setLaedt(true);
    try {
      p.aendern({ bild: await p.onBildHochladen(d) });
    } finally {
      setLaedt(false);
    }
  };
  return (
    <aside className="gk-panel">
      <Kopf titel="Figur" onSchliessen={p.onSchliessen} />
      <label>
        Name
        <input value={f.name} onChange={(e) => p.aendern({ name: e.target.value })} />
      </label>
      <label>
        Farbe
        <span className="gk-farben">
          {FIGUR_FARBEN.map((c) => (
            <button key={c} style={{ background: c }} className={f.farbe === c ? 'aktiv' : ''} onClick={() => p.aendern({ farbe: c })} />
          ))}
        </span>
      </label>
      <div className="gk-zeile">
        <span className="gk-feld-titel">Bild</span>
        <button disabled={laedt} onClick={() => datei.current?.click()}>
          {laedt ? 'Lädt …' : f.bild ? 'Ändern' : 'Hochladen'}
        </button>
        {f.bild && <button onClick={() => p.aendern({ entfernen: ['bild'] })}>Entfernen</button>}
        <input ref={datei} type="file" accept="image/png,image/webp,image/gif,image/jpeg" hidden onChange={hochladen} />
      </div>
      <label>
        Größe
        <select value={f.groesse} onChange={(e) => p.aendern({ groesse: Number(e.target.value) })}>
          {FIGUR_GROESSEN.map((g) => (
            <option key={g.felder} value={g.felder}>
              {g.name}
            </option>
          ))}
        </select>
      </label>
      <label title="Dieser Spieler darf die Figur am Spieltisch ziehen und sieht, was sie sieht">
        Spieler
        <select value={f.spieler ?? ''} onChange={(e) => (e.target.value ? p.aendern({ spieler: e.target.value }) : p.aendern({ entfernen: ['spieler'] }))}>
          <option value="">– niemand (nur Spielleitung zieht) –</option>
          {p.spieler.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
          {f.spieler && !p.spieler.some((s) => s.id === f.spieler) && <option value={f.spieler}>(unbekannter Spieler)</option>}
        </select>
      </label>
      <label title="Dunkelsicht und getragenes Licht kommen aus dem Bogen, solange sie hier nicht eingestellt sind">
        5e-Charakterbogen
        <select value={f.bogen ?? ''} onChange={(e) => (e.target.value ? p.aendern({ bogen: e.target.value }) : p.aendern({ entfernen: ['bogen'] }))}>
          <option value="">– keiner –</option>
          {p.boegen.map((b) => (
            <option key={b.id} value={b.id}>
              {b.titel}
            </option>
          ))}
        </select>
      </label>
      <label>
        Dunkelsicht
        <select
          value={f.dunkelsicht === undefined ? '' : eigeneDv ? 'eigen' : String(f.dunkelsicht)}
          onChange={(e) =>
            e.target.value === ''
              ? p.aendern({ entfernen: ['dunkelsicht'] })
              : p.aendern({ dunkelsicht: e.target.value === 'eigen' ? 30 : Number(e.target.value) })
          }
        >
          <option value="">{f.bogen ? 'aus dem Bogen' : 'keine'}</option>
          {DUNKELSICHT_STUFEN.map((n) => (
            <option key={n} value={n}>
              {n ? `${n} ft` : 'keine'}
            </option>
          ))}
          <option value="eigen">andere …</option>
        </select>
      </label>
      {eigeneDv && (
        <label>
          Dunkelsicht (ft)
          <input type="number" min={0} step={5} value={f.dunkelsicht} onChange={(e) => p.aendern({ dunkelsicht: Math.max(0, Math.round(+e.target.value || 0)) })} />
        </label>
      )}
      <label>
        Getragenes Licht
        <select value={f.licht ?? ''} onChange={(e) => (e.target.value ? p.aendern({ licht: e.target.value }) : p.aendern({ entfernen: ['licht'] }))}>
          <option value="">{f.bogen ? 'aus dem Bogen' : 'keins'}</option>
          <option value="keins">keins</option>
          {LICHT_ARTEN.map((l) => (
            <option key={l.id} value={l.id}>
              {l.symbol} {l.name} ({l.hell}/{l.daemmrig} ft)
            </option>
          ))}
        </select>
      </label>
      <p className="leise gk-klein">
        Wirksam: {sichtText(wirk)}
        {f.bogen && !wirk.ausBogen && ' (Bogen nicht gefunden)'}
      </p>
      {f.spieler && (
        <button onClick={p.onAbwesend} title="Nimmt die Figur von der Karte und aus dem Kampf, bis du sie zurückholst">
          💤 Abwesend
        </button>
      )}
      <button className="gefahr" onClick={p.onEntfernen}>
        Entfernen <small>(Entf)</small>
      </button>
    </aside>
  );
}

// ---------- Lichtquelle ----------

export function LichtPanel(p: { l: GkLicht; aendern: (a: Partial<GkLicht>) => void; onEntfernen: () => void; onSchliessen: () => void }) {
  const { l } = p;
  return (
    <aside className="gk-panel">
      <Kopf titel="Lichtquelle" onSchliessen={p.onSchliessen} />
      <label className="mini-check">
        <input type="checkbox" checked={l.an} onChange={(e) => p.aendern({ an: e.target.checked })} /> Leuchtet
      </label>
      <label>
        Name
        <input value={l.name ?? ''} placeholder={lichtArt(l.art)?.name ?? 'optional'} onChange={(e) => p.aendern({ name: e.target.value || undefined })} />
      </label>
      <label>
        Art
        <select
          value={lichtArt(l.art) ? l.art : 'eigen'}
          onChange={(e) => {
            const a = lichtArt(e.target.value);
            p.aendern(a ? { art: a.id, hell: a.hell, daemmrig: a.daemmrig } : { art: 'eigen' });
          }}
        >
          {LICHT_ARTEN.map((a) => (
            <option key={a.id} value={a.id}>
              {a.symbol} {a.name}
            </option>
          ))}
          <option value="eigen">Eigene Werte</option>
        </select>
      </label>
      <div className="gk-zeile">
        <label>
          Hell (ft)
          <input type="number" min={0} step={5} value={l.hell} onChange={(e) => p.aendern({ art: 'eigen', hell: Math.max(0, Math.round(+e.target.value || 0)) })} />
        </label>
        <label>
          Dämmrig (ft)
          <input type="number" min={0} step={5} value={l.daemmrig} onChange={(e) => p.aendern({ art: 'eigen', daemmrig: Math.max(0, Math.round(+e.target.value || 0)) })} />
        </label>
      </div>
      <p className="leise gk-klein">Dämmrig zählt ab der Lichtquelle, schließt also den hellen Bereich ein.</p>
      <button className="gefahr" onClick={p.onEntfernen}>
        Entfernen <small>(Entf)</small>
      </button>
    </aside>
  );
}
