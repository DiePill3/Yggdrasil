import { Fragment, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { Card, Dokument } from '../types';
import type { Resolve } from '../links';
import type { Attr, WertEintrag, Wertblock } from '../dnd5e';
import {
  ATTRIBUTE,
  FERTIGKEITEN,
  HG_STUFEN,
  attrKurz,
  blockWerte,
  mitVorzeichen,
  neueId,
  platzhalterErsetzen,
  wertblock,
} from '../dnd5e';
import { wertblockAktion } from '../wurfkarte.mjs';
import { zielen } from '../zielmodus';
import { KarteVerknuepfung, UebungsKnopf, WerkzeugKopf, Zahl, useAutoSpeichern } from './Werkzeug5e';

interface Props {
  welt: string;
  dokument: Dokument;
  cards: Card[];
  resolve: Resolve;
  onSpeichern: (d: Dokument) => Promise<void>;
  onKarteOeffnen: (name: string) => void;
  onLoeschen: () => void;
}

type ListenFeld = 'merkmale' | 'aktionen' | 'bonusaktionen' | 'reaktionen' | 'legendaer';

const LISTEN: { feld: ListenFeld; titel: string; neu: string }[] = [
  { feld: 'merkmale', titel: 'Merkmale', neu: 'Merkmal' },
  { feld: 'aktionen', titel: 'Aktionen', neu: 'Aktion' },
  { feld: 'bonusaktionen', titel: 'Bonusaktionen', neu: 'Bonusaktion' },
  { feld: 'reaktionen', titel: 'Reaktionen', neu: 'Reaktion' },
  { feld: 'legendaer', titel: 'Legendäre Aktionen', neu: 'Legendäre Aktion' },
];

const GROESSEN = ['Winzig', 'Klein', 'Mittelgroß', 'Groß', 'Riesig', 'Gigantisch'];

export default function Wertblock5e(p: Props) {
  const [w, setW] = useState<Wertblock>(() => wertblock(p.dokument.daten));
  const [titel, setTitel] = useState(p.dokument.titel);
  const [modus, setModus] = useState<'ansicht' | 'bearbeiten'>(() => (wertblock(p.dokument.daten).name ? 'ansicht' : 'bearbeiten'));
  const status = useAutoSpeichern(p.dokument, titel, w, p.onSpeichern);

  const set = <K extends keyof Wertblock>(k: K, v: Wertblock[K]) => setW((x) => ({ ...x, [k]: v }));

  return (
    <div className="werkzeug">
      <WerkzeugKopf badge="🐉 5e Wertblock" titel={titel} setTitel={setTitel} status={status} onLoeschen={p.onLoeschen}>
        <div className="fe-umschalter">
          <button className={modus === 'ansicht' ? 'aktiv' : ''} onClick={() => setModus('ansicht')}>
            👁 Ansicht
          </button>
          <button className={modus === 'bearbeiten' ? 'aktiv' : ''} onClick={() => setModus('bearbeiten')}>
            ✏️ Bearbeiten
          </button>
        </div>
      </WerkzeugKopf>
      <div className="fe-rumpf">
        {modus === 'ansicht' ? (
          <div className="fe-wb-ansicht">
            {w.karte && (
              <p className="fe-wb-karte">
                🔗 Verknüpft mit{' '}
                <a href="#" onClick={(e) => (e.preventDefault(), p.onKarteOeffnen(w.karte))}>
                  {w.karte}
                </a>
              </p>
            )}
            <WertblockAnsicht w={w} ersatzName={titel} dok={p.dokument.id} />
          </div>
        ) : (
          <div className="fe-wb-bearbeiten">
            <div className="fe-wb-formular">
              <KarteVerknuepfung
                wert={w.karte}
                cards={p.cards}
                resolve={p.resolve}
                onAendern={(v) => set('karte', v)}
                onOeffnen={p.onKarteOeffnen}
                onGewaehlt={(c) => setW((x) => (x.name ? x : { ...x, name: c.meta.titel }))}
              />
              <Formular w={w} set={set} setW={setW} />
            </div>
            <div className="fe-wb-vorschau">
              <div className="fe-hinweis">Vorschau</div>
              <WertblockAnsicht w={w} ersatzName={titel} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Ansicht im klassischen Wertblock-Stil
// ---------------------------------------------------------------------------

/** Sehr kleines Inline-Format: **fett**, *kursiv*, Zeilenumbrüche. */
function formatiert(text: string): ReactNode[] {
  const teile: ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*|\*([^*]+)\*|\n/g;
  let rest = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > rest) teile.push(text.slice(rest, m.index));
    if (m[1] !== undefined) teile.push(<strong key={i++}>{m[1]}</strong>);
    else if (m[2] !== undefined) teile.push(<em key={i++}>{m[2]}</em>);
    else teile.push(<br key={i++} />);
    rest = m.index + m[0].length;
  }
  if (rest < text.length) teile.push(text.slice(rest));
  return teile;
}

/** Wurf-Knopf an einem Wertblock-Eintrag, wenn es etwas zu würfeln gibt (Angriff oder Rettungswurf mit SG) */
function WbWurf(p: { e: WertEintrag; dok: string; name: string; text: string }) {
  const aktion = wertblockAktion({ ...p.e, text: p.text });
  if (!aktion) return null;
  const titel = `${p.name}: ${aktion.name}`;
  return (
    <button
      type="button"
      className="wk-wurfknopf"
      title="Wurfkarte: würfeln, Ziele wählen, Schaden anwenden"
      onClick={() =>
        zielen({
          vorlage: { quelle: { art: 'wertblock', dok: p.dok, aktion: { ...aktion, name: titel } }, name: titel, angriff: !!aktion.angriff },
          eintrag: { text: p.text, ...(p.e.angriff ? { angriff: p.e.angriff } : {}) },
        })
      }
    >
      🎲
    </button>
  );
}

function Trenner() {
  return (
    <svg className="fe-wb-trenner" viewBox="0 0 400 6" preserveAspectRatio="none" aria-hidden>
      <polygon points="0,0 400,3 0,6" />
    </svg>
  );
}

/** `dok`: Wurf-Knöpfe (Wurfkarten P6) an Angriffen und Rettungswurf-Aktionen */
export function WertblockAnsicht({ w, ersatzName, dok }: { w: Wertblock; ersatzName: string; dok?: string }) {
  const r = useMemo(() => blockWerte(w), [w]);
  const name = w.name.trim() || ersatzName;
  const txt = (t: string) => formatiert(platzhalterErsetzen(t, r.mod, r.ub));

  const zeilen: [string, ReactNode][] = [];
  if (r.rettung.length) zeilen.push(['Rettungswürfe', r.rettung.map((a) => `${a.kurz} ${mitVorzeichen(a.wert)}`).join(', ')]);
  if (r.fertigkeiten.length) zeilen.push(['Fertigkeiten', r.fertigkeiten.map((f) => `${f.name} ${mitVorzeichen(f.wert)}`).join(', ')]);
  if (w.anfaelligkeiten.trim()) zeilen.push(['Schadensanfälligkeiten', w.anfaelligkeiten]);
  if (w.resistenzen.trim()) zeilen.push(['Schadensresistenzen', w.resistenzen]);
  if (w.immunitaeten.trim()) zeilen.push(['Schadensimmunitäten', w.immunitaeten]);
  if (w.zustandsimmunitaeten.trim()) zeilen.push(['Zustandsimmunitäten', w.zustandsimmunitaeten]);
  zeilen.push(['Sinne', [w.sinne.trim(), `passive Wahrnehmung ${r.passivWahrnehmung}`].filter(Boolean).join(', ')]);
  zeilen.push(['Sprachen', w.sprachen.trim() || '–']);
  zeilen.push([
    'Herausforderung',
    `${w.hg || '0'}${r.ep !== undefined ? ` (${r.ep.toLocaleString('de-DE')} EP)` : ''} · Übungsbonus ${mitVorzeichen(r.ub)}`,
  ]);

  const legendaerEinleitung =
    w.legendaerText.trim() ||
    `${name} verfügt über ${w.legendaerAnzahl} legendäre Aktion${w.legendaerAnzahl === 1 ? '' : 'en'} pro Runde. ` +
      'Eine davon kann jeweils nach dem Zug einer anderen Kreatur eingesetzt werden; zu Beginn des eigenen Zuges sind alle wieder verfügbar.';

  const eintraege = (liste: WertEintrag[]) =>
    liste.map((e) => (
      <p key={e.id} className="fe-wb-eintrag">
        {e.name.trim() && <strong className="fe-wb-eintrag-name">{e.name.trim().replace(/\.$/, '')}. </strong>}
        {txt(e.text)}
        {dok && <WbWurf e={e} dok={dok} name={name} text={platzhalterErsetzen(e.text, r.mod, r.ub)} />}
      </p>
    ));

  return (
    <div className="fe-wb">
      <h2 className="fe-wb-name">{name}</h2>
      <p className="fe-wb-art">
        {[w.groesse, w.kreaturtyp].filter((x) => x.trim()).join(' ')}
        {w.gesinnung.trim() ? `, ${w.gesinnung}` : ''}
      </p>
      <Trenner />
      <p className="fe-wb-zeile">
        <strong>Rüstungsklasse</strong> {w.rk}
        {w.rkText.trim() ? ` (${w.rkText.trim()})` : ''}
      </p>
      <p className="fe-wb-zeile">
        <strong>Trefferpunkte</strong> {r.tp}
        {w.tpFormel.trim() ? ` (${w.tpFormel.trim()})` : ''}
      </p>
      <p className="fe-wb-zeile">
        <strong>Bewegungsrate</strong> {w.bewegung || '–'}
      </p>
      <p className="fe-wb-zeile">
        <strong>Initiative</strong> {mitVorzeichen(r.initiative)} ({10 + r.initiative})
      </p>
      <Trenner />
      <div className="fe-wb-attribute">
        {ATTRIBUTE.map((a) => (
          <div key={a.id} title={a.name}>
            <strong>{a.kurz}</strong>
            <span>
              {w.attribute[a.id]} ({mitVorzeichen(r.mod[a.id])})
            </span>
          </div>
        ))}
      </div>
      <Trenner />
      {zeilen.map(([k, v]) => (
        <p key={k} className="fe-wb-zeile">
          <strong>{k}</strong> {v}
        </p>
      ))}
      <Trenner />
      {eintraege(w.merkmale)}
      {LISTEN.filter((l) => l.feld !== 'merkmale' && w[l.feld].length).map((l) => (
        <Fragment key={l.feld}>
          <h3 className="fe-wb-abschnitt">{l.titel}</h3>
          {l.feld === 'legendaer' && <p className="fe-wb-eintrag">{txt(legendaerEinleitung)}</p>}
          {eintraege(w[l.feld])}
        </Fragment>
      ))}
      {w.beschreibung.trim() && (
        <>
          <h3 className="fe-wb-abschnitt">Beschreibung</h3>
          <p className="fe-wb-eintrag">{formatiert(w.beschreibung)}</p>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Bearbeitungsformular
// ---------------------------------------------------------------------------

function Formular({
  w,
  set,
  setW,
}: {
  w: Wertblock;
  set: <K extends keyof Wertblock>(k: K, v: Wertblock[K]) => void;
  setW: (f: (w: Wertblock) => Wertblock) => void;
}) {
  const r = blockWerte(w);
  const feld = (k: 'anfaelligkeiten' | 'resistenzen' | 'immunitaeten' | 'zustandsimmunitaeten' | 'sinne' | 'sprachen', label: string, ph = '') => (
    <label className="fe-feld breit">
      <span>{label}</span>
      <input value={w[k]} placeholder={ph} onChange={(e) => set(k, e.target.value)} />
    </label>
  );

  return (
    <>
      <section className="fe-kasten fe-grunddaten">
        <label className="fe-feld breit">
          <span>Name</span>
          <input className="fe-name" value={w.name} placeholder="Name der Kreatur" onChange={(e) => set('name', e.target.value)} />
        </label>
        <label className="fe-feld">
          <span>Größe</span>
          <input list="fe-groessen" value={w.groesse} onChange={(e) => set('groesse', e.target.value)} />
          <datalist id="fe-groessen">
            {GROESSEN.map((g) => (
              <option key={g} value={g} />
            ))}
          </datalist>
        </label>
        <label className="fe-feld">
          <span>Kreaturtyp</span>
          <input value={w.kreaturtyp} placeholder="z. B. Untote, Drache, Konstrukt" onChange={(e) => set('kreaturtyp', e.target.value)} />
        </label>
        <label className="fe-feld">
          <span>Gesinnung</span>
          <input value={w.gesinnung} onChange={(e) => set('gesinnung', e.target.value)} />
        </label>
      </section>

      <section className="fe-kasten fe-grunddaten">
        <label className="fe-feld schmal">
          <span>RK</span>
          <Zahl wert={w.rk} onAendern={(n) => set('rk', n ?? 10)} />
        </label>
        <label className="fe-feld">
          <span>RK-Zusatz</span>
          <input value={w.rkText} placeholder="z. B. Lederrüstung, Schild" onChange={(e) => set('rkText', e.target.value)} />
        </label>
        <label className="fe-feld">
          <span>TP-Formel</span>
          <input value={w.tpFormel} placeholder="z. B. 5W10+10" onChange={(e) => set('tpFormel', e.target.value)} />
        </label>
        <label className="fe-feld schmal">
          <span>TP</span>
          <Zahl
            wert={w.tp}
            leerErlaubt
            platzhalter={r.tpSchnitt !== undefined ? `Ø ${r.tpSchnitt}` : '–'}
            titel="Leer lassen für den Durchschnitt der Formel"
            onAendern={(n) => set('tp', n)}
          />
        </label>
        <label className="fe-feld schmal">
          <span>Initiative</span>
          <Zahl
            wert={w.initiative}
            leerErlaubt
            platzhalter={mitVorzeichen(r.mod.ge)}
            titel="Initiativebonus; leer lassen für den GE-Modifikator"
            onAendern={(n) => set('initiative', n)}
          />
        </label>
        <label className="fe-feld breit">
          <span>Bewegungsrate</span>
          <input value={w.bewegung} placeholder="z. B. 9 m, Fliegen 18 m" onChange={(e) => set('bewegung', e.target.value)} />
        </label>
      </section>

      <section className="fe-kasten">
        <h3>Attribute</h3>
        <div className="fe-wb-attr-eingabe">
          {ATTRIBUTE.map((a) => (
            <label key={a.id} title={a.name}>
              <span>{a.kurz}</span>
              <Zahl
                wert={w.attribute[a.id]}
                min={1}
                max={30}
                onAendern={(n) => setW((x) => ({ ...x, attribute: { ...x.attribute, [a.id]: n ?? 10 } }))}
              />
              <span className="fe-leise">{mitVorzeichen(r.mod[a.id])}</span>
            </label>
          ))}
        </div>
        <div className="fe-wb-geuebt">
          <span className="fe-etikett">Rettungswürfe</span>
          {ATTRIBUTE.map((a) => (
            <label key={a.id} className="fe-chip">
              <UebungsKnopf
                stufe={w.rettungswuerfe.includes(a.id) ? 1 : 0}
                onAendern={(s) =>
                  set('rettungswuerfe', s ? [...w.rettungswuerfe, a.id] : w.rettungswuerfe.filter((x: Attr) => x !== a.id))
                }
              />
              {a.kurz}
            </label>
          ))}
        </div>
        <div className="fe-wb-geuebt">
          <span className="fe-etikett">Fertigkeiten</span>
          {FERTIGKEITEN.map((f) => (
            <label key={f.id} className={'fe-chip' + (w.fertigkeiten[f.id] ? ' an' : '')} title={attrKurz(f.attr)}>
              <UebungsKnopf
                expertise
                stufe={w.fertigkeiten[f.id] ?? 0}
                onAendern={(s) => {
                  const neu = { ...w.fertigkeiten };
                  if (s) neu[f.id] = s;
                  else delete neu[f.id];
                  set('fertigkeiten', neu);
                }}
              />
              {f.name}
            </label>
          ))}
        </div>
      </section>

      <section className="fe-kasten fe-grunddaten">
        {feld('anfaelligkeiten', 'Schadensanfälligkeiten')}
        {feld('resistenzen', 'Schadensresistenzen')}
        {feld('immunitaeten', 'Schadensimmunitäten')}
        {feld('zustandsimmunitaeten', 'Zustandsimmunitäten')}
        {feld('sinne', 'Sinne', 'z. B. Dunkelsicht 18 m (passive Wahrnehmung wird ergänzt)')}
        {feld('sprachen', 'Sprachen')}
        <label className="fe-feld">
          <span>Herausforderungsgrad</span>
          <select value={w.hg} onChange={(e) => set('hg', e.target.value)}>
            {HG_STUFEN.map((h) => (
              <option key={h} value={h}>
                {h}
              </option>
            ))}
          </select>
        </label>
        <div className="fe-feld">
          <span>Berechnet</span>
          <div className="fe-berechnet">
            ÜB {mitVorzeichen(r.ub)} · {r.ep?.toLocaleString('de-DE') ?? '–'} EP · passive Wahrnehmung {r.passivWahrnehmung}
          </div>
        </div>
      </section>

      <p className="fe-hinweis">
        Platzhalter in Texten: <code>{'{ANG:ST}'}</code> Angriffsbonus, <code>{'{MOD:GE}'}</code> Modifikator,{' '}
        <code>{'{SG:KO}'}</code> Rettungswurf-SG, <code>{'{SCH:2W6+ST}'}</code> Schaden mit Durchschnitt, <code>{'{ÜB}'}</code>{' '}
        Übungsbonus. <code>*kursiv*</code> und <code>**fett**</code> gehen auch.
      </p>

      {LISTEN.map((l) => (
        <section key={l.feld} className="fe-kasten">
          <h3>
            {l.titel}
            <button
              className="mini"
              onClick={() =>
                set(l.feld, [
                  ...w[l.feld],
                  l.feld === 'aktionen' && !w.aktionen.length
                    ? {
                        id: neueId(),
                        name: 'Hieb',
                        text: '*Nahkampf-Waffenangriff:* {ANG:ST} zum Treffen, Reichweite 1,5 m, ein Ziel. *Treffer:* {SCH:1W8+ST} Hiebschaden.',
                      }
                    : { id: neueId(), name: '', text: '' },
                ])
              }
            >
              + {l.neu}
            </button>
          </h3>
          {l.feld === 'legendaer' && (
            <div className="fe-grunddaten">
              <label className="fe-feld schmal">
                <span>Anzahl</span>
                <Zahl wert={w.legendaerAnzahl} min={1} max={9} onAendern={(n) => set('legendaerAnzahl', n ?? 3)} />
              </label>
              <label className="fe-feld breit">
                <span>Einleitung (leer = Standardtext)</span>
                <textarea rows={2} value={w.legendaerText} onChange={(e) => set('legendaerText', e.target.value)} />
              </label>
            </div>
          )}
          {w[l.feld].map((e, i) => (
            <div key={e.id} className="fe-wb-eintrag-edit">
              <div className="fe-zeile">
                <input value={e.name} placeholder="Name" onChange={(ev) => set(l.feld, w[l.feld].map((x) => (x.id === e.id ? { ...x, name: ev.target.value } : x)))} />
                <button className="mini" disabled={i === 0} title="nach oben" onClick={() => set(l.feld, tausche(w[l.feld], i, i - 1))}>
                  ↑
                </button>
                <button
                  className="mini"
                  disabled={i === w[l.feld].length - 1}
                  title="nach unten"
                  onClick={() => set(l.feld, tausche(w[l.feld], i, i + 1))}
                >
                  ↓
                </button>
                <button className="mini" title="entfernen" onClick={() => set(l.feld, w[l.feld].filter((x) => x.id !== e.id))}>
                  ✕
                </button>
              </div>
              <textarea
                rows={3}
                value={e.text}
                placeholder="Beschreibung"
                onChange={(ev) => set(l.feld, w[l.feld].map((x) => (x.id === e.id ? { ...x, text: ev.target.value } : x)))}
              />
            </div>
          ))}
        </section>
      ))}

      <section className="fe-kasten">
        <h3>Beschreibung</h3>
        <textarea rows={4} value={w.beschreibung} placeholder="Aussehen, Verhalten, Lebensraum …" onChange={(e) => set('beschreibung', e.target.value)} />
      </section>
    </>
  );
}

function tausche<T>(liste: T[], a: number, b: number) {
  const neu = [...liste];
  [neu[a], neu[b]] = [neu[b], neu[a]];
  return neu;
}
