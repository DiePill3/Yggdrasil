// Kleine Bausteine für den Zeitstrahl: Datumseingabe, Einstellungen, Kartenauswahl, Bezüge auf Karten.
import { useState } from 'react';
import type { InputHTMLAttributes, ReactNode } from 'react';
import type { Card } from '../types';
import { typInfo } from '../types';
import type { Band, Datum, Genauigkeit, Kalender, Mond, Spur, ZeitBezug, Zeitalter } from '../zeitstrahl';
import {
  FARBEN,
  KALENDER_VORLAGEN,
  datumText,
  kartenVorschlaege,
  tageProJahr,
  zeitalterSortiert,
  zeitalterVon,
} from '../zeitstrahl';
import { neueId } from '../baum';
import { useDialog } from './Dialog';

// ---------------------------------------------------------------- Zahlenfeld

/**
 * Zahlenfeld, das sich beim Tippen leeren lässt (z. B. für „-200“), ohne sofort auf 0 zu springen.
 * Gemeldet werden nur gültige Zahlen; beim Verlassen zeigt es wieder den aktuellen Wert.
 */
export function ZahlFeld({
  wert,
  onWert,
  ganz = true,
  ...rest
}: {
  wert: number;
  onWert: (n: number) => void;
  ganz?: boolean;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'>) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      {...rest}
      type="number"
      value={text ?? String(wert)}
      onChange={(e) => {
        setText(e.target.value);
        const n = e.target.value.trim() === '' ? NaN : +e.target.value;
        if (isFinite(n)) onWert(ganz ? Math.round(n) : n);
      }}
      onBlur={(e) => {
        setText(null);
        rest.onBlur?.(e);
      }}
    />
  );
}

// ---------------------------------------------------------------- Datumseingabe

export function DatumEingabe({
  kalender: k,
  wert,
  genauigkeit,
  onChange,
}: {
  kalender: Kalender;
  wert: Datum;
  genauigkeit?: Genauigkeit;
  onChange: (d: Datum) => void;
}) {
  // Nie ungenauer als das Datum selbst, damit beim Bearbeiten nichts verloren geht
  const eigene: Genauigkeit = wert.t ? 'tag' : wert.m ? 'monat' : 'jahr';
  const rang = { jahr: 0, monat: 1, tag: 2 };
  const g = genauigkeit ?? (rang[eigene] > rang[k.genauigkeit] ? eigene : k.genauigkeit);
  const z = zeitalterVon(k, wert.j);
  const alle = zeitalterSortiert(k);
  const anzeigeJahr = z ? wert.j - z.beginn + 1 : wert.j;
  const setze = (a: Partial<Datum>) => {
    const d = { ...wert, ...a };
    if (g === 'jahr') delete d.m, delete d.t;
    if (g === 'monat') delete d.t;
    onChange(d);
  };
  return (
    <span className="zs-datum">
      {g === 'tag' && (
        <ZahlFeld
          min={1}
          max={k.monate[(wert.m ?? 1) - 1]?.tage ?? 31}
          wert={wert.t ?? 1}
          onWert={(n) => setze({ t: Math.min(Math.max(1, n), k.monate[(wert.m ?? 1) - 1]?.tage ?? 1), m: wert.m ?? 1 })}
          title="Tag"
          className="zs-tag"
        />
      )}
      {g !== 'jahr' && (
        <select value={wert.m ?? 1} onChange={(e) => setze({ m: +e.target.value })} title="Monat">
          {k.monate.map((m, i) => (
            <option key={i} value={i + 1}>
              {m.name || `Monat ${i + 1}`}
            </option>
          ))}
        </select>
      )}
      <ZahlFeld
        wert={anzeigeJahr}
        onWert={(n) => setze({ j: z ? z.beginn + n - 1 : n })}
        title="Jahr"
        className="zs-jahr"
      />
      {alle.length > 0 && (
        <select
          value={z?.id ?? ''}
          onChange={(e) => {
            const neu = alle.find((x) => x.id === e.target.value);
            setze({ j: neu ? neu.beginn + anzeigeJahr - 1 : anzeigeJahr });
          }}
          title="Zeitalter"
        >
          <option value="">absolut</option>
          {alle.map((x) => (
            <option key={x.id} value={x.id}>
              {x.kuerzel || x.name}
            </option>
          ))}
        </select>
      )}
    </span>
  );
}

// ---------------------------------------------------------------- Einstellungen

type Reiter = 'allgemein' | 'zeitalter' | 'monate' | 'woche' | 'monde' | 'baender' | 'spuren';
const REITER: [Reiter, string][] = [
  ['allgemein', 'Allgemein'],
  ['zeitalter', 'Zeitalter'],
  ['monate', 'Monate'],
  ['woche', 'Wochentage'],
  ['monde', 'Monde'],
  ['baender', 'Epochen-Bänder'],
  ['spuren', 'Spuren'],
];

export interface EinstellungsWerte {
  kalender: Kalender;
  spuren: Spur[];
  baender: Band[];
}

export function ZeitstrahlEinstellungen({
  start,
  onFertig,
  onSchliessen,
}: {
  start: EinstellungsWerte;
  onFertig: (w: EinstellungsWerte) => void;
  onSchliessen: () => void;
}) {
  const dialogRef = useDialog(onSchliessen);
  const [w, setW] = useState<EinstellungsWerte>(() => structuredClone(start));
  const [reiter, setReiter] = useState<Reiter>('allgemein');
  const k = w.kalender;
  const setK = (a: Partial<Kalender>) => setW((x) => ({ ...x, kalender: { ...x.kalender, ...a } }));
  const listeAendern = <T,>(feld: 'zeitalter' | 'monde', i: number, a: Partial<T>) =>
    setK({ [feld]: (k[feld] as T[]).map((x, j) => (j === i ? { ...x, ...a } : x)) } as Partial<Kalender>);
  const entferne = <T,>(arr: T[], i: number) => arr.filter((_, j) => j !== i);
  const tpj = tageProJahr(k);

  return (
    <div className="dialog-hintergrund" onClick={onSchliessen}>
      <div ref={dialogRef} className="dialog breit zs-einstellungen" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-kopf">
          <h2>Zeitstrahl einrichten</h2>
          <button onClick={onSchliessen}>Abbrechen</button>
          <button className="primaer" onClick={() => onFertig(bereinigt(w))}>
            Übernehmen
          </button>
        </div>
        <div className="zs-reiter">
          {REITER.map(([id, name]) => (
            <button key={id} className={reiter === id ? 'aktiv' : ''} onClick={() => setReiter(id)}>
              {name}
            </button>
          ))}
        </div>

        <div className="zs-reiter-inhalt">
          {reiter === 'allgemein' && (
            <>
              <label>
                Genauigkeit
                <select value={k.genauigkeit} onChange={(e) => setK({ genauigkeit: e.target.value as Genauigkeit })}>
                  <option value="jahr">Jahr</option>
                  <option value="monat">Monat</option>
                  <option value="tag">Tag</option>
                </select>
                <small>Bestimmt, wie genau Daten eingegeben werden und wie weit man hineinzoomen kann.</small>
              </label>
              <div className="reihe">
                <label>
                  Bereich von (Jahr)
                  <ZahlFeld wert={k.bereich.von} onWert={(von) => setK({ bereich: { ...k.bereich, von } })} />
                </label>
                <label>
                  bis (Jahr)
                  <ZahlFeld wert={k.bereich.bis} onWert={(bis) => setK({ bereich: { ...k.bereich, bis } })} />
                </label>
              </div>
              <small className="leise">Absolute Jahre. Der Bereich begrenzt das Verschieben und „Alles zeigen“ ohne Einträge.</small>
              <label>
                Kürzel für Jahre ohne Zeitalter
                <input value={k.kuerzel} placeholder="z. B. n. Gr." onChange={(e) => setK({ kuerzel: e.target.value })} />
              </label>
              <h4>Kalender-Vorlage übernehmen</h4>
              <div className="chips">
                {KALENDER_VORLAGEN.map((v) => (
                  <button
                    key={v.name}
                    className="chip"
                    onClick={() => confirm(`Monate und Wochentage durch „${v.name}“ ersetzen?`) && setK(v.kalender())}
                  >
                    {v.name}
                  </button>
                ))}
              </div>
              <p className="leise">
                Ein Jahr hat {tpj} Tage in {k.monate.length} Monaten, eine Woche {k.wochentage.length} Tage.
              </p>
            </>
          )}

          {reiter === 'zeitalter' && (
            <>
              <p className="leise">
                Jedes Zeitalter beginnt in einem absoluten Jahr mit „Jahr 1“ und gilt bis zum nächsten. Jahre davor werden als „… vor“
                dem ersten Zeitalter gezählt.
              </p>
              <div className="zs-tabelle">
                <span>Name</span>
                <span>Kürzel</span>
                <span>Beginn (absolut)</span>
                <span />
                <span />
                {k.zeitalter.map((z, i) => (
                  <Zeile key={z.id}>
                    <input value={z.name} onChange={(e) => listeAendern<Zeitalter>('zeitalter', i, { name: e.target.value })} />
                    <input value={z.kuerzel} onChange={(e) => listeAendern<Zeitalter>('zeitalter', i, { kuerzel: e.target.value })} />
                    <ZahlFeld wert={z.beginn} onWert={(beginn) => listeAendern<Zeitalter>('zeitalter', i, { beginn })} />
                    <input type="color" value={z.farbe} onChange={(e) => listeAendern<Zeitalter>('zeitalter', i, { farbe: e.target.value })} />
                    <button className="mini" onClick={() => setK({ zeitalter: entferne(k.zeitalter, i) })} title="Entfernen">
                      ✕
                    </button>
                  </Zeile>
                ))}
              </div>
              <button
                onClick={() =>
                  setK({
                    zeitalter: [
                      ...k.zeitalter,
                      {
                        id: neueId(),
                        name: `Zeitalter ${k.zeitalter.length + 1}`,
                        kuerzel: '',
                        beginn: Math.max(k.bereich.von, ...k.zeitalter.map((z) => z.beginn + 100)),
                        farbe: FARBEN[k.zeitalter.length % FARBEN.length],
                      },
                    ],
                  })
                }
              >
                + Zeitalter
              </button>
            </>
          )}

          {reiter === 'monate' && (
            <>
              <div className="zs-tabelle zwei">
                <span>Name</span>
                <span>Tage</span>
                <span />
                {k.monate.map((m, i) => (
                  <Zeile key={i}>
                    <input value={m.name} onChange={(e) => setK({ monate: k.monate.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
                    <ZahlFeld
                      min={1}
                      wert={m.tage}
                      onWert={(n) => setK({ monate: k.monate.map((x, j) => (j === i ? { ...x, tage: Math.max(1, n) } : x)) })}
                    />
                    <button className="mini" disabled={k.monate.length < 2} onClick={() => setK({ monate: entferne(k.monate, i) })} title="Entfernen">
                      ✕
                    </button>
                  </Zeile>
                ))}
              </div>
              <button onClick={() => setK({ monate: [...k.monate, { name: `Monat ${k.monate.length + 1}`, tage: 30 }] })}>+ Monat</button>
              <p className="leise">Ein Jahr hat {tpj} Tage. Schaltjahre gibt es nicht.</p>
            </>
          )}

          {reiter === 'woche' && (
            <>
              <div className="zs-tabelle eins">
                <span>Name</span>
                <span />
                {k.wochentage.map((t, i) => (
                  <Zeile key={i}>
                    <input value={t} onChange={(e) => setK({ wochentage: k.wochentage.map((x, j) => (j === i ? e.target.value : x)) })} />
                    <button className="mini" onClick={() => setK({ wochentage: entferne(k.wochentage, i) })} title="Entfernen">
                      ✕
                    </button>
                  </Zeile>
                ))}
              </div>
              <button onClick={() => setK({ wochentage: [...k.wochentage, `Tag ${k.wochentage.length + 1}`] })}>+ Wochentag</button>
              <label>
                Erster Tag des Jahres 0 ist ein
                <select value={k.wochenVersatz} onChange={(e) => setK({ wochenVersatz: +e.target.value })}>
                  {k.wochentage.map((t, i) => (
                    <option key={i} value={i}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}

          {reiter === 'monde' && (
            <>
              <div className="zs-tabelle">
                <span>Name</span>
                <span>Zyklus (Tage)</span>
                <span>Vollmond an Tag Nr.</span>
                <span />
                <span />
                {k.monde.map((m, i) => (
                  <Zeile key={m.id}>
                    <input value={m.name} onChange={(e) => listeAendern<Mond>('monde', i, { name: e.target.value })} />
                    <ZahlFeld min={1} step={0.1} ganz={false} wert={m.zyklus} onWert={(n) => listeAendern<Mond>('monde', i, { zyklus: Math.max(1, n) })} />
                    <ZahlFeld wert={m.versatz} onWert={(versatz) => listeAendern<Mond>('monde', i, { versatz })} />
                    <input type="color" value={m.farbe} onChange={(e) => listeAendern<Mond>('monde', i, { farbe: e.target.value })} />
                    <button className="mini" onClick={() => setK({ monde: entferne(k.monde, i) })} title="Entfernen">
                      ✕
                    </button>
                  </Zeile>
                ))}
              </div>
              <button onClick={() => setK({ monde: [...k.monde, { id: neueId(), name: `Mond ${k.monde.length + 1}`, zyklus: 28, versatz: 0, farbe: '#b0b8d0' }] })}>
                + Mond
              </button>
              <p className="leise">Tag Nr. 0 ist der erste Tag im Jahr 0. Die Phasen erscheinen in der Kalenderansicht.</p>
            </>
          )}

          {reiter === 'baender' && (
            <>
              <p className="leise">Bänder färben einen Zeitabschnitt über alle Spuren hinweg ein (z. B. Kriege, Herrschaften, Seuchen).</p>
              <div className="zs-baender">
                {w.baender.map((b, i) => {
                  const aendern = (a: Partial<Band>) => setW((x) => ({ ...x, baender: x.baender.map((y, j) => (j === i ? { ...y, ...a } : y)) }));
                  return (
                    <div key={b.id} className="zs-band-zeile">
                      <input value={b.name} onChange={(e) => aendern({ name: e.target.value })} />
                      <DatumEingabe kalender={k} wert={b.von} onChange={(von) => aendern({ von })} />
                      <span>bis</span>
                      <DatumEingabe kalender={k} wert={b.bis} onChange={(bis) => aendern({ bis })} />
                      <input type="color" value={b.farbe} onChange={(e) => aendern({ farbe: e.target.value })} />
                      <button className="mini" onClick={() => setW((x) => ({ ...x, baender: entferne(x.baender, i) }))} title="Entfernen">
                        ✕
                      </button>
                    </div>
                  );
                })}
              </div>
              <button
                onClick={() =>
                  setW((x) => ({
                    ...x,
                    baender: [
                      ...x.baender,
                      {
                        id: neueId(),
                        name: 'Neues Band',
                        von: { j: k.bereich.von },
                        bis: { j: Math.min(k.bereich.bis, k.bereich.von + 100) },
                        farbe: FARBEN[x.baender.length % FARBEN.length],
                      },
                    ],
                  }))
                }
              >
                + Band
              </button>
            </>
          )}

          {reiter === 'spuren' && (
            <>
              <p className="leise">Spuren sind die Zeilen des Zeitstrahls. Einträge entfernter Spuren wandern in die erste Spur.</p>
              <div className="zs-tabelle eins">
                <span>Name</span>
                <span />
                {w.spuren.map((s, i) => (
                  <Zeile key={s.id}>
                    <input value={s.name} onChange={(e) => setW((x) => ({ ...x, spuren: x.spuren.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)) }))} />
                    <span className="zs-knoepfchen">
                      <button className="mini" disabled={i === 0} onClick={() => setW((x) => ({ ...x, spuren: tausche(x.spuren, i, i - 1) }))} title="Nach oben">
                        ↑
                      </button>
                      <button className="mini" disabled={w.spuren.length < 2} onClick={() => setW((x) => ({ ...x, spuren: entferne(x.spuren, i) }))} title="Entfernen">
                        ✕
                      </button>
                    </span>
                  </Zeile>
                ))}
              </div>
              <button onClick={() => setW((x) => ({ ...x, spuren: [...x.spuren, { id: neueId(), name: `Spur ${x.spuren.length + 1}` }] }))}>+ Spur</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const Zeile = ({ children }: { children: ReactNode }) => <>{children}</>;

/** Vertauschten Bereich richten und den Wochenversatz in die (evtl. gekürzte) Woche holen */
function bereinigt(w: EinstellungsWerte): EinstellungsWerte {
  const { von, bis } = w.kalender.bereich;
  const n = w.kalender.wochentage.length;
  return {
    ...w,
    kalender: {
      ...w.kalender,
      bereich: { von: Math.min(von, bis), bis: Math.max(von, bis) },
      wochenVersatz: n ? Math.min(Math.max(0, w.kalender.wochenVersatz), n - 1) : 0,
    },
  };
}

function tausche<T>(arr: T[], a: number, b: number): T[] {
  const n = [...arr];
  [n[a], n[b]] = [n[b], n[a]];
  return n;
}

// ---------------------------------------------------------------- Karten übernehmen

export function KartenUebernehmen({
  kalender,
  cards,
  vorhanden,
  onUebernehmen,
  onSchliessen,
}: {
  kalender: Kalender;
  cards: Card[];
  vorhanden: Set<string>;
  onUebernehmen: (liste: ReturnType<typeof kartenVorschlaege>) => void;
  onSchliessen: () => void;
}) {
  const dialogRef = useDialog(onSchliessen);
  const [suche, setSuche] = useState('');
  const q = suche.toLowerCase();
  const vorschlaege = kartenVorschlaege(kalender, cards, vorhanden).filter((v) => !q || v.card.meta.titel.toLowerCase().includes(q));
  return (
    <div className="dialog-hintergrund" onClick={onSchliessen}>
      <div ref={dialogRef} className="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-kopf">
          <h2>Aus Karten übernehmen</h2>
          <button onClick={onSchliessen}>Fertig</button>
        </div>
        <p className="leise">Karten mit einer Datum-Eigenschaft (z. B. „Datum“, „Ende“). Klick übernimmt eine Karte.</p>
        <input autoFocus type="search" className="voll" placeholder="Suchen …" value={suche} onChange={(e) => setSuche(e.target.value)} />
        <div className="personen-liste">
          {vorschlaege.map((v) => (
            <button key={v.card.id} className="dialog-eintrag" onClick={() => onUebernehmen([v])}>
              <span className="icon">{typInfo(v.card.meta.typ).icon}</span>
              {v.card.meta.titel}
              <span className="leise">
                {' '}
                · {datumText(kalender, v.start)}
                {v.ende ? ` – ${datumText(kalender, v.ende)}` : ''}
              </span>
            </button>
          ))}
          {!vorschlaege.length && <p className="leise">Keine Karten mit lesbarem Datum gefunden (oder alle schon übernommen).</p>}
        </div>
        {vorschlaege.length > 1 && (
          <button className="primaer" onClick={() => onUebernehmen(vorschlaege)}>
            Alle {vorschlaege.length} übernehmen
          </button>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Abschnitt auf Karten

export function ZeitstrahlBezuege({
  bezuege,
  onDokOeffnen,
}: {
  bezuege: ZeitBezug[];
  onDokOeffnen?: (id: string) => void;
}) {
  if (!bezuege.length) return null;
  return (
    <section>
      <h3>Im Zeitstrahl</h3>
      <ul className="beziehungen">
        {bezuege.map((b, i) => (
          <li key={i}>
            <span className="art" style={{ color: b.farbe }}>
              ◆
            </span>{' '}
            <b>{b.zeit}</b> · {b.eintrag}{' '}
            <button className="link-knopf leise" onClick={() => onDokOeffnen?.(b.dokId)}>
              ⏳ {b.dokTitel}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
