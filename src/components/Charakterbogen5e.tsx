import { Suspense, lazy, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Card, Dokument } from '../types';
import type { Resolve } from '../links';
import type { Angriff, Attr, Charakterbogen, Gegenstand, Zauber } from '../dnd5e';
import { ATTRIBUTE, FERTIGKEITEN, attrKurz, bogenWerte, charakterbogen, mitVorzeichen, neueId, uebungsbonusFuerStufe } from '../dnd5e';
import { KarteVerknuepfung, UebungsKnopf, WerkzeugKopf, Zahl, useAutoSpeichern } from './Werkzeug5e';
import { artAusKlick, w20Mit, wurfAmAnfang, wurfAnfordern } from '../wuerfel';
import { besitzVonNamen } from '../spiel';
import { zielen } from '../zielmodus';
import { ladeZauber } from '../bibliothek';

const BibliothekDialog = lazy(() => import('./BibliothekDialog'));
import { bogenZauber } from '../bibliothek/bestiarium';

interface Props {
  welt: string;
  dokument: Dokument;
  cards: Card[];
  resolve: Resolve;
  onSpeichern: (d: Dokument) => Promise<void>;
  onKarteOeffnen: (name: string) => void;
  /** ohne: kein Papierkorb-Knopf */
  onLoeschen?: () => void;
  /** Spieltisch (N4): Titel und Karten-Verknüpfung legt die Spielleitung fest, der Spieler pflegt den Rest */
  spieler?: boolean;
  /** Bibliothek (P13): nach dem Anlegen eines Standard-Gegenstands (Welt neu laden) */
  onGegenstandAngelegt?: () => void;
}

/**
 * Anklickbarer Wert (N5.c): würfelt über die Würfelleiste (Wuerfel.tsx). Ohne `ausdruck` ein W20 mit `mod`.
 * Umschalt = Vorteil, Strg/Alt = Nachteil, sonst gilt die Einstellung der Würfelleiste.
 */
function Wurf(p: { mod?: number; ausdruck?: string; titel: string; className?: string; children: ReactNode }) {
  const ausdruck = p.ausdruck ?? w20Mit(p.mod ?? 0);
  return (
    <button
      type="button"
      className={'fe-wuerfelbar' + (p.className ? ' ' + p.className : '')}
      title={`${p.titel}: ${ausdruck} würfeln${p.ausdruck ? '' : ' (Umschalt: Vorteil, Strg: Nachteil)'}`}
      onClick={(e) => wurfAnfordern({ ausdruck, titel: p.titel, art: p.ausdruck ? undefined : artAusKlick(e) })}
    >
      {p.children}
    </button>
  );
}

const GRAD_NAME = (g: number) => (g === 0 ? 'Zaubertricks' : `Grad ${g}`);

export default function Charakterbogen5e(p: Props) {
  const [b, setB] = useState<Charakterbogen>(() => charakterbogen(p.dokument.daten));
  const [titel, setTitel] = useState(p.dokument.titel);
  const status = useAutoSpeichern(p.dokument, titel, b, p.onSpeichern);
  const w = useMemo(() => bogenWerte(b), [b]);
  // TP, die von außen kommen (Wurfkarten P6, Kampfleiste P2 – der Server schreibt den Bogen), übernehmen,
  // damit das nächste Speichern sie nicht zurücksetzt
  const tpAussen = useRef(`${b.tpAktuell}/${b.tpTemp}`);
  useEffect(() => {
    const n = charakterbogen(p.dokument.daten);
    const neu = `${n.tpAktuell}/${n.tpTemp}`;
    if (neu === tpAussen.current) return;
    tpAussen.current = neu;
    setB((x) => (x.tpAktuell === n.tpAktuell && x.tpTemp === n.tpTemp ? x : { ...x, tpAktuell: n.tpAktuell, tpTemp: n.tpTemp }));
  }, [p.dokument.daten]);
  // Ebenso Münzen aus der Gruppenkasse (P16: einzahlen, auszahlen, aufteilen)
  const muenzenAussen = useRef(JSON.stringify(b.muenzen));
  useEffect(() => {
    const n = charakterbogen(p.dokument.daten).muenzen;
    const neu = JSON.stringify(n);
    if (neu === muenzenAussen.current) return;
    muenzenAussen.current = neu;
    setB((x) => (JSON.stringify(x.muenzen) === neu ? x : { ...x, muenzen: n }));
  }, [p.dokument.daten]);

  const set = <K extends keyof Charakterbogen>(k: K, v: Charakterbogen[K]) => setB((x) => ({ ...x, [k]: v }));
  const setAttr = (a: Attr, v: number) => setB((x) => ({ ...x, attribute: { ...x.attribute, [a]: v } }));
  const listeAendern = <K extends 'angriffe' | 'zauber' | 'ausruestung'>(
    k: K,
    id: string,
    teil: Partial<Charakterbogen[K][number]> | null,
  ) =>
    setB((x) => ({
      ...x,
      [k]: teil === null ? x[k].filter((e) => e.id !== id) : x[k].map((e) => (e.id === id ? { ...e, ...teil } : e)),
    }));

  /** Titel im Wurfprotokoll: „Name: Heimlichkeit“ */
  const wt = (was: string) => (b.name.trim() ? `${b.name.trim()}: ${was}` : was);

  // Gegenstand-Karten mit „Besitzer“ = verknüpfte Karte oder dieser Bogen (P13): Inventar und Karten bleiben verknüpft
  const besitzerName = (b.karte.trim() && p.resolve(b.karte.trim())?.meta.titel) || p.dokument.titel;
  const besitz = useMemo(() => besitzVonNamen([besitzerName], p.cards, p.resolve), [besitzerName, p.cards, p.resolve]);
  const [bibOffen, setBibOffen] = useState<false | 'gegenstaende' | 'zauber'>(false);

  const tpAnteil = b.tpMax > 0 ? Math.max(0, Math.min(1, b.tpAktuell / b.tpMax)) : 0;
  const zauberNachGrad = Array.from({ length: 10 }, (_, g) => b.zauber.filter((z) => z.grad === g));

  return (
    <div className="werkzeug">
      <WerkzeugKopf
        badge="🧙 5e Charakterbogen"
        titel={titel}
        setTitel={setTitel}
        titelFest={p.spieler}
        status={status}
        onLoeschen={p.onLoeschen}
      />
      <div className="fe-rumpf">
        <div className="fe-seite">
          {!p.spieler && (
            <KarteVerknuepfung
              wert={b.karte}
              cards={p.cards}
              resolve={p.resolve}
              onAendern={(v) => set('karte', v)}
              onOeffnen={p.onKarteOeffnen}
              onGewaehlt={(c) => setB((x) => (x.name ? x : { ...x, name: c.meta.titel }))}
            />
          )}

          {/* ---------- Grunddaten ---------- */}
          <section className="fe-kasten fe-grunddaten">
            <label className="fe-feld breit">
              <span>Name</span>
              <input className="fe-name" value={b.name} placeholder="Name des Charakters" onChange={(e) => set('name', e.target.value)} />
            </label>
            <label className="fe-feld">
              <span>Klasse</span>
              <input value={b.klasse} onChange={(e) => set('klasse', e.target.value)} />
            </label>
            <label className="fe-feld schmal">
              <span>Stufe</span>
              <Zahl wert={b.stufe} min={1} max={20} onAendern={(n) => set('stufe', Math.max(1, Math.min(20, n ?? 1)))} />
            </label>
            <label className="fe-feld">
              <span>Volk</span>
              <input value={b.volk} onChange={(e) => set('volk', e.target.value)} />
            </label>
            <label className="fe-feld">
              <span>Hintergrund</span>
              <input value={b.hintergrund} onChange={(e) => set('hintergrund', e.target.value)} />
            </label>
            <label className="fe-feld">
              <span>Gesinnung</span>
              <input value={b.gesinnung} onChange={(e) => set('gesinnung', e.target.value)} />
            </label>
            <label className="fe-feld schmal">
              <span>EP</span>
              <Zahl wert={b.ep} min={0} onAendern={(n) => set('ep', n ?? 0)} />
            </label>
            <label className="fe-feld schmal fe-haken">
              <span>Inspiration</span>
              <input type="checkbox" checked={b.inspiration} onChange={(e) => set('inspiration', e.target.checked)} />
            </label>
          </section>

          <div className="fe-spalten">
            {/* ---------- Spalte 1: Attribute, Rettungswürfe, Fertigkeiten ---------- */}
            <div className="fe-spalte">
              <section className="fe-kasten">
                <h3>Attribute</h3>
                <div className="fe-attribute">
                  {ATTRIBUTE.map((a) => (
                    <div key={a.id} className="fe-attr" title={a.name}>
                      <div className="fe-attr-name">{a.name}</div>
                      <Wurf className="fe-attr-mod" mod={w.mod[a.id]} titel={wt(`${a.name}-Probe`)}>
                        {mitVorzeichen(w.mod[a.id])}
                      </Wurf>
                      <Zahl className="fe-attr-wert" wert={b.attribute[a.id]} min={1} max={30} onAendern={(n) => setAttr(a.id, n ?? 10)} />
                    </div>
                  ))}
                </div>
                <div className="fe-zeile fe-ub">
                  <span className="fe-wert-gross">{mitVorzeichen(w.ub)}</span>
                  <span>Übungsbonus</span>
                  <Zahl
                    wert={b.uebungsbonus}
                    leerErlaubt
                    platzhalter={`auto (${uebungsbonusFuerStufe(b.stufe)})`}
                    titel="Leer lassen, um ihn aus der Stufe zu berechnen"
                    onAendern={(n) => set('uebungsbonus', n)}
                  />
                </div>
              </section>

              <section className="fe-kasten">
                <h3>Rettungswürfe</h3>
                {ATTRIBUTE.map((a) => (
                  <div key={a.id} className="fe-wurf">
                    <UebungsKnopf
                      stufe={b.rettungswuerfe.includes(a.id) ? 1 : 0}
                      onAendern={(s) =>
                        set('rettungswuerfe', s ? [...b.rettungswuerfe, a.id] : b.rettungswuerfe.filter((x) => x !== a.id))
                      }
                    />
                    <Wurf className="fe-wurf-wert" mod={w.rettung[a.id]} titel={wt(`Rettungswurf ${a.name}`)}>
                      {mitVorzeichen(w.rettung[a.id])}
                    </Wurf>
                    <span>{a.name}</span>
                  </div>
                ))}
              </section>

              <section className="fe-kasten">
                <h3>Fertigkeiten</h3>
                <p className="fe-hinweis">Klick: ○ ungeübt → ● geübt → ◆ Expertise</p>
                {FERTIGKEITEN.map((f) => (
                  <div key={f.id} className="fe-wurf">
                    <UebungsKnopf
                      expertise
                      stufe={b.fertigkeiten[f.id] ?? 0}
                      onAendern={(s) => {
                        const neu = { ...b.fertigkeiten };
                        if (s) neu[f.id] = s;
                        else delete neu[f.id];
                        set('fertigkeiten', neu);
                      }}
                    />
                    <Wurf className="fe-wurf-wert" mod={w.fertigkeit[f.id]} titel={wt(f.name)}>
                      {mitVorzeichen(w.fertigkeit[f.id])}
                    </Wurf>
                    <span>
                      {f.name} <span className="fe-leise">({attrKurz(f.attr)})</span>
                    </span>
                  </div>
                ))}
              </section>

              <section className="fe-kasten fe-passiv">
                <div>
                  <span className="fe-wert-gross">{w.passivWahrnehmung}</span> Passive Wahrnehmung
                </div>
                <div>
                  <span className="fe-wert-gross">{w.passivMotiv}</span> Passives Motiv erkennen
                </div>
                <div>
                  <span className="fe-wert-gross">{w.passivNachforschung}</span> Passive Nachforschungen
                </div>
              </section>
            </div>

            {/* ---------- Spalte 2: Kampf, Angriffe ---------- */}
            <div className="fe-spalte">
              <section className="fe-kasten">
                <h3>Kampf</h3>
                <div className="fe-kampf">
                  <div className="fe-schild" title="Rüstungsklasse">
                    <span>RK</span>
                    <Zahl wert={b.rk} onAendern={(n) => set('rk', n ?? 10)} />
                  </div>
                  <div className="fe-box" title={`GE-Modifikator ${mitVorzeichen(w.mod.ge)} + Zusatz`}>
                    <span>Initiative</span>
                    <Wurf mod={w.initiative} titel={wt('Initiative')}>
                      <strong>{mitVorzeichen(w.initiative)}</strong>
                    </Wurf>
                    <label className="fe-zusatz">
                      Zusatz <Zahl wert={b.initiativeBonus} onAendern={(n) => set('initiativeBonus', n ?? 0)} />
                    </label>
                  </div>
                  <div className="fe-box">
                    <span>Bewegung</span>
                    <input value={b.bewegung} onChange={(e) => set('bewegung', e.target.value)} />
                  </div>
                </div>

                <div className="fe-tp">
                  <div className="fe-tp-balken" title={`${b.tpAktuell} / ${b.tpMax}`}>
                    <div
                      style={{ width: `${tpAnteil * 100}%` }}
                      className={tpAnteil <= 0.25 ? 'kritisch' : tpAnteil <= 0.5 ? 'halb' : ''}
                    />
                  </div>
                  <div className="fe-tp-felder">
                    <div className="fe-tp-feld">
                      Aktuelle TP
                      <span className="fe-tp-steuer">
                        <button className="mini" title="1 TP weniger" aria-label="1 TP weniger" onClick={() => set('tpAktuell', Math.max(0, b.tpAktuell - 1))}>
                          −
                        </button>
                        <Zahl wert={b.tpAktuell} onAendern={(n) => set('tpAktuell', n ?? 0)} />
                        <button className="mini" title="1 TP mehr" aria-label="1 TP mehr" onClick={() => set('tpAktuell', Math.min(b.tpMax, b.tpAktuell + 1))}>
                          +
                        </button>
                      </span>
                    </div>
                    <label>
                      Maximum
                      <Zahl wert={b.tpMax} min={0} onAendern={(n) => set('tpMax', n ?? 0)} />
                    </label>
                    <label>
                      Temporär
                      <Zahl wert={b.tpTemp} min={0} onAendern={(n) => set('tpTemp', n ?? 0)} />
                    </label>
                    <label>
                      Trefferwürfel
                      <input value={b.trefferwuerfel} onChange={(e) => set('trefferwuerfel', e.target.value)} />
                    </label>
                  </div>
                </div>

                <div className="fe-tod">
                  <span>Todesrettungswürfe</span>
                  <Punkte
                    anzahl={b.todesErfolge}
                    klasse="erfolg"
                    titel="Erfolge"
                    onAendern={(n) => set('todesErfolge', n)}
                  />
                  <Punkte
                    anzahl={b.todesFehlschlaege}
                    klasse="fehlschlag"
                    titel="Fehlschläge"
                    onAendern={(n) => set('todesFehlschlaege', n)}
                  />
                </div>
              </section>

              <section className="fe-kasten">
                <h3>
                  Angriffe
                  <button
                    className="mini"
                    onClick={() =>
                      set('angriffe', [
                        ...b.angriffe,
                        { id: neueId(), name: '', attribut: 'st', geuebt: true, bonus: 0, schaden: '1W6', schadenMod: true, notiz: '' },
                      ])
                    }
                  >
                    + Angriff
                  </button>
                </h3>
                {!b.angriffe.length && <p className="fe-hinweis">Noch keine Angriffe.</p>}
                {b.angriffe.map((a) => (
                  <AngriffZeile
                    key={a.id}
                    a={a}
                    werte={w.angriff(a)}
                    titel={wt(a.name.trim() || 'Angriff')}
                    onAendern={(t) => listeAendern('angriffe', a.id, t)}
                    onWurfkarte={() => zielen({ vorlage: { quelle: { art: 'bogen', dok: p.dokument.id, angriff: a.id }, name: a.name.trim() || 'Angriff' } })}
                  />
                ))}
              </section>

              <section className="fe-kasten">
                <h3>Übungen und Sprachen</h3>
                <textarea
                  rows={4}
                  value={b.uebungenSprachen}
                  placeholder="Rüstungen, Waffen, Werkzeuge, Sprachen …"
                  onChange={(e) => set('uebungenSprachen', e.target.value)}
                />
              </section>

              <section className="fe-kasten">
                <h3>Merkmale und Fähigkeiten</h3>
                <textarea
                  rows={8}
                  value={b.merkmale}
                  placeholder="Klassenmerkmale, Volksmerkmale, Talente …"
                  onChange={(e) => set('merkmale', e.target.value)}
                />
              </section>
            </div>

            {/* ---------- Spalte 3: Zauber, Ausrüstung ---------- */}
            <div className="fe-spalte">
              <section className="fe-kasten">
                <h3>Zauberwirken</h3>
                <div className="fe-kampf">
                  <div className="fe-box">
                    <span>Attribut</span>
                    <select value={b.zauberAttribut} onChange={(e) => set('zauberAttribut', e.target.value as Attr | '')}>
                      <option value="">–</option>
                      {ATTRIBUTE.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="fe-box" title="8 + Übungsbonus + Modifikator">
                    <span>Zauber-SG</span>
                    <strong>{w.zauberSg ?? '–'}</strong>
                  </div>
                  <div className="fe-box" title="Übungsbonus + Modifikator">
                    <span>Zauberangriff</span>
                    {w.zauberAngriff === undefined ? (
                      <strong>–</strong>
                    ) : (
                      <Wurf mod={w.zauberAngriff} titel={wt('Zauberangriff')}>
                        <strong>{mitVorzeichen(w.zauberAngriff)}</strong>
                      </Wurf>
                    )}
                  </div>
                </div>

                <div className="fe-plaetze">
                  {b.zauberplaetze.map((pl, i) => (
                    <div key={i} className="fe-platz">
                      <span className="fe-leise">{i + 1}</span>
                      <Zahl
                        wert={pl.max}
                        min={0}
                        max={9}
                        titel={`Plätze Grad ${i + 1}`}
                        onAendern={(n) =>
                          set(
                            'zauberplaetze',
                            b.zauberplaetze.map((x, j) => (j === i ? { max: Math.max(0, n ?? 0), verbraucht: Math.min(x.verbraucht, Math.max(0, n ?? 0)) } : x)),
                          )
                        }
                      />
                      <Punkte
                        anzahl={pl.verbraucht}
                        max={pl.max}
                        klasse="platz"
                        titel="verbrauchte Plätze"
                        onAendern={(n) => set('zauberplaetze', b.zauberplaetze.map((x, j) => (j === i ? { ...x, verbraucht: n } : x)))}
                      />
                    </div>
                  ))}
                </div>
                <button
                  className="mini"
                  onClick={() => set('zauberplaetze', b.zauberplaetze.map((x) => ({ ...x, verbraucht: 0 })))}
                  title="Alle Zauberplätze wieder auffüllen"
                >
                  ↺ Lange Rast
                </button>

                {zauberNachGrad.map((liste, g) =>
                  liste.length ? (
                    <div key={g} className="fe-zauber-grad">
                      <h4>{GRAD_NAME(g)}</h4>
                      {liste.map((z) => (
                        <ZauberZeile
                          key={z.id}
                          z={z}
                          onAendern={(t) => listeAendern('zauber', z.id, t)}
                          onWurfkarte={async () => {
                            // Vorteil/Nachteil nur bei Zaubern mit Angriffswurf anbieten (P20; Rettungswurf-Zauber ohne)
                            const bib = z.bibliothek ? (await ladeZauber().catch(() => [])).find((x) => x.id === z.bibliothek) : undefined;
                            zielen({
                              vorlage: {
                                quelle: { art: 'bogen', dok: p.dokument.id, zauber: z.id },
                                name: z.name.trim() || 'Zauber',
                                grundgrad: z.grad,
                                ...(bib ? { angriff: !!bib.angriff } : {}),
                              },
                            });
                          }}
                        />
                      ))}
                    </div>
                  ) : null,
                )}
                <button
                  className="mini"
                  onClick={() => set('zauber', [...b.zauber, { id: neueId(), grad: 0, name: '', vorbereitet: false, notiz: '' }])}
                >
                  + Zauber
                </button>
                <button className="fe-bib-knopf" onClick={() => setBibOffen('zauber')} title="Zauber aus den 5e-Grundregeln (SRD 5.2.1) in den Bogen übernehmen">
                  📚 Zauber aus der Bibliothek
                </button>
              </section>

              <section className="fe-kasten">
                <h3>
                  Ausrüstung
                  <button
                    className="mini"
                    onClick={() => set('ausruestung', [...b.ausruestung, { id: neueId(), name: '', anzahl: 1, gewicht: '', notiz: '' }])}
                  >
                    + Gegenstand
                  </button>
                </h3>
                <button className="fe-bib-knopf" onClick={() => setBibOffen('gegenstaende')} title="Standard-Gegenstand aus den 5e-Grundregeln als Karte anlegen">
                  📚 Gegenstand aus der Bibliothek
                </button>
                {besitz.length > 0 && (
                  <div className="fe-besitz" title="Gegenstand-Karten mit diesem Charakter als Besitzer">
                    {besitz.map((c) => {
                      const anzahl = (c.meta.eigenschaften ?? []).find((e) => e.name === 'Anzahl')?.wert;
                      return (
                        <button key={c.id} className="fe-besitz-karte" onClick={() => p.onKarteOeffnen(c.meta.titel)} title="Gegenstand-Karte öffnen">
                          🗝️ {c.meta.titel}
                          {anzahl && anzahl !== '1' ? <b> ×{String(anzahl)}</b> : null}
                        </button>
                      );
                    })}
                  </div>
                )}
                {bibOffen && (
                  <Suspense fallback={null}>
                    <BibliothekDialog
                      welt={p.welt}
                      rolle={p.spieler ? 'spieler' : 'dm'}
                      vorgabe={p.spieler ? undefined : { besitzer: besitzerName, name: '🧙 ' + besitzerName }}
                      onAngelegt={() => p.onGegenstandAngelegt?.()}
                      bereich={bibOffen}
                      onZauber={(z) => setB((x) => ({ ...x, zauber: [...x.zauber, bogenZauber(z)] }))}
                      onSchliessen={() => setBibOffen(false)}
                    />
                  </Suspense>
                )}
                {b.ausruestung.map((g) => (
                  <GegenstandZeile key={g.id} g={g} onAendern={(t) => listeAendern('ausruestung', g.id, t)} />
                ))}
                <div className="fe-muenzen">
                  {(['kp', 'sp', 'ep', 'gm', 'pm'] as const).map((m) => (
                    <label key={m}>
                      {m.toUpperCase()}
                      <Zahl wert={b.muenzen[m]} min={0} onAendern={(n) => set('muenzen', { ...b.muenzen, [m]: n ?? 0 })} />
                    </label>
                  ))}
                </div>
              </section>

              <section className="fe-kasten">
                <h3>Notizen</h3>
                <textarea rows={6} value={b.notizen} onChange={(e) => set('notizen', e.target.value)} />
              </section>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Reihe anklickbarer Punkte (Todesrettungswürfe, verbrauchte Zauberplätze) */
function Punkte(p: { anzahl: number; max?: number; klasse: string; titel: string; onAendern: (n: number) => void }) {
  const max = p.max ?? 3;
  if (!max) return <span className="fe-leise">–</span>;
  return (
    <span className={'fe-punkte ' + p.klasse} title={p.titel}>
      {Array.from({ length: max }, (_, i) => (
        <button
          key={i}
          className={i < p.anzahl ? 'voll' : ''}
          onClick={() => p.onAendern(i < p.anzahl ? i : i + 1)}
          aria-label={`${p.titel}: ${i + 1}`}
        />
      ))}
    </span>
  );
}

function AngriffZeile(p: {
  a: Angriff;
  werte: { treffer: number; schaden: string };
  /** Titel im Wurfprotokoll */
  titel: string;
  onAendern: (t: Partial<Angriff> | null) => void;
  /** Wurfkarte (P6): Angriff mit Zielen und Schaden über die Würfelleiste */
  onWurfkarte: () => void;
}) {
  const { a } = p;
  const schadenWurf = wurfAmAnfang(p.werte.schaden);
  return (
    <div className="fe-angriff">
      <div className="fe-angriff-kopf">
        <input className="fe-angriff-name" value={a.name} placeholder="Waffe oder Angriff" onChange={(e) => p.onAendern({ name: e.target.value })} />
        <Wurf className="fe-angriff-treffer" mod={p.werte.treffer} titel={`${p.titel} – Angriff`}>
          <strong>{mitVorzeichen(p.werte.treffer)}</strong>
        </Wurf>
        {schadenWurf ? (
          <Wurf className="fe-angriff-schaden" ausdruck={schadenWurf} titel={`${p.titel} – Schaden`}>
            {p.werte.schaden}
          </Wurf>
        ) : (
          <span className="fe-angriff-schaden" title="Schaden">
            {p.werte.schaden || '–'}
          </span>
        )}
        <button type="button" className="wk-wurfknopf" onClick={p.onWurfkarte} title="Wurfkarte: Angriff und Schaden würfeln, Ziele wählen">
          🎲
        </button>
        <button className="mini" onClick={() => p.onAendern(null)} title="Angriff entfernen">
          ✕
        </button>
      </div>
      <div className="fe-angriff-einst">
        <select value={a.attribut} onChange={(e) => p.onAendern({ attribut: e.target.value as Attr | '' })} title="Attribut">
          <option value="">kein Attribut</option>
          {ATTRIBUTE.map((x) => (
            <option key={x.id} value={x.id}>
              {x.kurz}
            </option>
          ))}
        </select>
        <label>
          <input type="checkbox" checked={a.geuebt} onChange={(e) => p.onAendern({ geuebt: e.target.checked })} /> geübt
        </label>
        <label title="Zusätzlicher Bonus auf den Treffer">
          Bonus <Zahl wert={a.bonus} onAendern={(n) => p.onAendern({ bonus: n ?? 0 })} />
        </label>
        <input value={a.schaden} placeholder="Schaden, z. B. 1W8 Hieb" onChange={(e) => p.onAendern({ schaden: e.target.value })} />
        <label title="Attributsmodifikator zum Schaden addieren">
          <input type="checkbox" checked={a.schadenMod} onChange={(e) => p.onAendern({ schadenMod: e.target.checked })} /> +Mod
        </label>
      </div>
      <input className="fe-angriff-notiz" value={a.notiz} placeholder="Notiz (Reichweite, Eigenschaften …)" onChange={(e) => p.onAendern({ notiz: e.target.value })} />
    </div>
  );
}

function ZauberZeile(p: { z: Zauber; onAendern: (t: Partial<Zauber> | null) => void; onWurfkarte: () => void }) {
  const { z } = p;
  return (
    <div className="fe-zauber">
      <input
        type="checkbox"
        checked={z.vorbereitet}
        title="vorbereitet"
        onChange={(e) => p.onAendern({ vorbereitet: e.target.checked })}
        disabled={z.grad === 0}
      />
      <input className="fe-zauber-name" value={z.name} placeholder="Zaubername" onChange={(e) => p.onAendern({ name: e.target.value })} />
      <select value={z.grad} onChange={(e) => p.onAendern({ grad: Number(e.target.value) })} title="Grad">
        {Array.from({ length: 10 }, (_, g) => (
          <option key={g} value={g}>
            {g === 0 ? 'Trick' : `Grad ${g}`}
          </option>
        ))}
      </select>
      <input className="fe-zauber-notiz" value={z.notiz} placeholder="Notiz" onChange={(e) => p.onAendern({ notiz: e.target.value })} />
      {z.bibliothek && (
        <button type="button" className="wk-wurfknopf" onClick={p.onWurfkarte} title="Wurfkarte: Zauber wirken (Grad, Ziele, Schaden/Rettungswurf)">
          🎲
        </button>
      )}
      <button className="mini" onClick={() => p.onAendern(null)} title="Zauber entfernen">
        ✕
      </button>
    </div>
  );
}

function GegenstandZeile(p: { g: Gegenstand; onAendern: (t: Partial<Gegenstand> | null) => void }) {
  const { g } = p;
  return (
    <div className="fe-gegenstand">
      <Zahl wert={g.anzahl} min={0} titel="Anzahl" onAendern={(n) => p.onAendern({ anzahl: n ?? 0 })} />
      <input value={g.name} placeholder="Gegenstand" onChange={(e) => p.onAendern({ name: e.target.value })} />
      <input className="fe-gewicht" value={g.gewicht} placeholder="Gewicht" onChange={(e) => p.onAendern({ gewicht: e.target.value })} />
      <button className="mini" onClick={() => p.onAendern(null)} title="Gegenstand entfernen">
        ✕
      </button>
    </div>
  );
}
