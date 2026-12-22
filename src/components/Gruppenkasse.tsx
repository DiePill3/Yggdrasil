// Gruppenkasse und Gruppeninventar (P16): Werkzeug der Spielleitung und Feld am Spieltisch (💰-Knopf, `kompakt`).
// Jede Änderung ist eine Aktion an den Server (…/gruppe, server/gruppe.mjs) – er prüft die Rechte, schreibt Kasse,
// Bögen und Gegenstand-Karten und meldet es live (P1). Regeln (Umrechnen, Aufteilen, Rechte) in src/gruppe.mjs.
import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { api } from '../api';
import { useLiveAbfrage } from '../live';
import type { GruppeAktion, GruppeFigur, GruppeStand, InventarEintrag, Muenze, Muenzen, Rechte } from '../gruppe.mjs';
import {
  MUENZEN,
  MUENZ_LANG,
  MUENZ_NAME,
  RECHTE,
  RECHTE_NAME,
  aufteilen,
  darfAktion,
  gewichtText,
  istLeer,
  kpText,
  leereMuenzen,
  muenzText,
  summen,
  umrechnen,
  wertKp,
} from '../gruppe.mjs';
import { MuenzEingabe, MuenzPlaketten } from './GruppeTeile';
import '../styles/gruppe.css';

const BeuteDialog = lazy(() => import('./BeuteDialog'));

interface Props {
  welt: string;
  /** Gruppenkasse (fehlt: die erste der Welt; mehrere wählbar) */
  dokId?: string;
  /** Feld am Spieltisch: Reiter statt Spalten */
  kompakt?: boolean;
  /** Name einer Karte öffnen (Figur, Gegenstand) */
  onKarteOeffnen?: (name: string) => void;
  /** Werkzeug der Spielleitung: in den Papierkorb */
  onLoeschen?: () => void;
  /** Gruppenkasse wurde angelegt (Werkzeug-Liste neu laden) */
  onAngelegt?: (id: string) => void;
}

type Reiter = 'kasse' | 'inventar' | 'verlauf';
const ART_ICON: Record<string, string> = {
  einnahme: '➕',
  ausgabe: '➖',
  umrechnen: '⇄',
  aufteilen: '➗',
  einzahlen: '⬆️',
  auszahlen: '⬇️',
  inventar: '🎒',
  beute: '💰',
  einstellung: '⚙️',
};
const zeitText = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};
const gmText = (kp: number | null) => (kp === null ? '' : String(Math.round(kp) / 100).replace('.', ','));
const gmLesen = (s: string) => (s.trim() ? Math.max(0, Math.round(Number(s.replace(',', '.')) * 100)) || 0 : null);
const zahlLesen = (s: string) => (s.trim() ? Math.max(0, Number(s.replace(',', '.'))) || 0 : null);

export default function Gruppenkasse(p: Props) {
  const [stand, setStand] = useState<GruppeStand | null>(null);
  const [gewaehlt, setGewaehlt] = useState(p.dokId);
  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  const [reiter, setReiter] = useState<Reiter>('kasse');
  const [beute, setBeute] = useState(false);

  // Live (P1): Gruppenkasse, Bögen (Münzen) und Gegenstand-Karten (Besitz) ändern sich auch in anderen Tabs
  useLiveAbfrage(
    p.welt,
    () =>
      api.gruppe(p.welt, gewaehlt).then(
        (s) => setStand(s),
        (e) => setFehler(e instanceof Error ? e.message : String(e)),
      ),
    (e) => e.art === 'karte' || e.art === 'welt' || (e.art === 'dokument' && (!e.typ || e.typ === 'gruppenkasse' || e.typ === 'charakterbogen5e')),
  );

  // Andere Gruppe gewählt: gleich laden (die Live-Abfrage oben holt nur bei Ereignissen)
  const erstes = useRef(true);
  useEffect(() => {
    if (erstes.current) return void (erstes.current = false);
    api.gruppe(p.welt, gewaehlt).then(setStand, (e) => setFehler(e instanceof Error ? e.message : String(e)));
  }, [p.welt, gewaehlt]);

  async function tun(a: GruppeAktion): Promise<boolean> {
    if (!stand) return false;
    setFehler('');
    setLaeuft(true);
    try {
      const neu = await api.gruppeAktion(p.welt, { ...a, dok: stand.dok?.id });
      setStand(neu);
      if (a.op === 'anlegen' && neu.dok) {
        setGewaehlt(neu.dok.id);
        p.onAngelegt?.(neu.dok.id);
      }
      return true;
    } catch (e) {
      setFehler(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setLaeuft(false);
    }
  }

  if (!stand) return <div className="gk gk-leer">{fehler || 'Lade Gruppenkasse …'}</div>;
  const dm = stand.rolle === 'dm';
  if (!stand.dok || !stand.daten)
    return (
      <div className="gk gk-leer">
        <p>{dm ? 'In dieser Welt gibt es noch keine Gruppenkasse.' : 'Die Spielleitung hat noch keine Gruppenkasse angelegt.'}</p>
        {dm && (
          <button className="primaer" disabled={laeuft} onClick={() => void tun({ op: 'anlegen' })}>
            💰 Gruppenkasse anlegen
          </button>
        )}
        {fehler && <p className="gk-fehler">{fehler}</p>}
      </div>
    );

  const d = stand.daten;
  const kann = (aktion: string, o?: { eigen?: boolean; felder?: string[] }) => darfAktion(stand.rolle, d.rechte, aktion, o) === null;
  const ctx: Ctx = { stand, kann, tun, laeuft, onKarteOeffnen: p.onKarteOeffnen, beuteOeffnen: () => setBeute(true) };

  const kopf = (
    <div className="gk-kopf">
      <span className="typ-badge">💰 Gruppenkasse</span>
      {stand.gruppen.length > 1 ? (
        <select value={stand.dok.id} onChange={(e) => setGewaehlt(e.target.value)} title="Gruppe wählen">
          {stand.gruppen.map((g) => (
            <option key={g.id} value={g.id}>
              {g.titel}
            </option>
          ))}
        </select>
      ) : (
        <b className="gk-titel">{stand.dok.titel}</b>
      )}
      {stand.dok.verborgen && <span className="gk-marke" title="Spieler sehen diese Gruppenkasse nicht">verborgen</span>}
      <span className="gk-leise gk-recht" title="Was Spieler hier dürfen (stellt die Spielleitung ein)">
        Spieler: {RECHTE_NAME[d.rechte]}
      </span>
      {p.onLoeschen && (
        <button className="gefahr" onClick={p.onLoeschen} title="In den Papierkorb">
          🗑️
        </button>
      )}
    </div>
  );

  return (
    <div className={'gk' + (p.kompakt ? ' kompakt' : '')}>
      {kopf}
      {fehler && (
        <p className="gk-fehler" role="alert">
          {fehler} <button className="gk-mini" onClick={() => setFehler('')}>✕</button>
        </p>
      )}
      {!dm && stand.recht === 'ansehen' && <p className="gk-kasse-hinweis">Die Spielleitung erlaubt euch hier nur das Ansehen.</p>}
      {p.kompakt ? (
        <>
          <div className="gk-reiter" role="tablist">
            {(['kasse', 'inventar', 'verlauf'] as const).map((r) => (
              <button key={r} role="tab" aria-selected={reiter === r} className={reiter === r ? 'aktiv' : ''} onClick={() => setReiter(r)}>
                {r === 'kasse' ? `🪙 ${kpText(wertKp(d.kasse))}` : r === 'inventar' ? `🎒 Inventar (${d.inventar.length})` : '📜 Verlauf'}
              </button>
            ))}
          </div>
          {reiter === 'kasse' && (
            <>
              <Kasse {...ctx} />
              <Figuren {...ctx} />
            </>
          )}
          {reiter === 'inventar' && <Inventar {...ctx} />}
          {reiter === 'verlauf' && <Verlauf {...ctx} />}
        </>
      ) : (
        <div className="gk-spalten">
          <div className="gk-spalte">
            <Kasse {...ctx} />
            <Figuren {...ctx} />
            {dm && <Einstellungen {...ctx} />}
          </div>
          <div className="gk-spalte breit">
            <Inventar {...ctx} />
            <Verlauf {...ctx} />
          </div>
        </div>
      )}
      {beute && (
        <Suspense fallback={null}>
          <BeuteDialog welt={p.welt} dokId={stand.dok.id} onFertig={setStand} onSchliessen={() => setBeute(false)} />
        </Suspense>
      )}
    </div>
  );
}

interface Ctx {
  stand: GruppeStand;
  kann: (aktion: string, o?: { eigen?: boolean; felder?: string[] }) => boolean;
  tun: (a: GruppeAktion) => Promise<boolean>;
  laeuft: boolean;
  onKarteOeffnen?: (name: string) => void;
  beuteOeffnen: () => void;
}

function Kasten(p: { titel: ReactNode; children: ReactNode; className?: string; rechts?: ReactNode }) {
  return (
    <section className={'gk-kasten ' + (p.className ?? '')}>
      <h3>
        <span>{p.titel}</span>
        {p.rechts}
      </h3>
      {p.children}
    </section>
  );
}

// ---------- Kasse ----------

function Kasse({ stand, kann, tun, laeuft }: Ctx) {
  const d = stand.daten!;
  const [betrag, setBetrag] = useState<Muenzen>(leereMuenzen());
  const [text, setText] = useState('');
  const [von, setVon] = useState<Muenze>('sp');
  const [nach, setNach] = useState<Muenze>('gm');
  const [anzahl, setAnzahl] = useState('');
  const buchen = async (art: 'einnahme' | 'ausgabe') => {
    if (await tun({ op: 'buchen', art, betrag, text })) {
      setBetrag(leereMuenzen());
      setText('');
    }
  };
  const vorschau = anzahl ? umrechnen(d.kasse, von, nach, Number(anzahl)) : null;
  return (
    <Kasten titel="🪙 Kasse" rechts={<span className="gk-gesamt" title="Gesamtwert in Gold">≈ {kpText(wertKp(d.kasse))}</span>}>
      <div className="gk-kasse">
        {[...MUENZEN].reverse().map((k) => (
          <div key={k} className={`gk-stapel m-${k}`} title={MUENZ_LANG[k]}>
            <b>{d.kasse[k].toLocaleString('de-DE')}</b>
            <span>{MUENZ_NAME[k]}</span>
          </div>
        ))}
      </div>
      {kann('buchen') && (
        <div className="gk-buchen">
          <MuenzEingabe wert={betrag} onAendern={setBetrag} />
          <div className="gk-kasse-zeile">
            <input placeholder="Wofür? (z. B. Belohnung, Zimmer im Gasthaus)" value={text} onChange={(e) => setText(e.target.value)} />
            <button disabled={laeuft || istLeer(betrag)} onClick={() => void buchen('einnahme')} title="Betrag in die Kasse">
              ➕ Einnahme
            </button>
            <button disabled={laeuft || istLeer(betrag)} onClick={() => void buchen('ausgabe')} title="Betrag aus der Kasse (fehlt eine Sorte, wird gewechselt)">
              ➖ Ausgabe
            </button>
          </div>
        </div>
      )}
      {kann('umrechnen') && (
        <details className="gk-umrechnen">
          <summary>⇄ Umrechnen</summary>
          <div className="gk-kasse-zeile">
            <input className="gk-zahl" type="number" min={1} placeholder="Anzahl" value={anzahl} onChange={(e) => setAnzahl(e.target.value)} />
            <select value={von} onChange={(e) => setVon(e.target.value as Muenze)}>
              {MUENZEN.map((k) => (
                <option key={k} value={k}>
                  {MUENZ_NAME[k]}
                </option>
              ))}
            </select>
            in
            <select value={nach} onChange={(e) => setNach(e.target.value as Muenze)}>
              {MUENZEN.map((k) => (
                <option key={k} value={k}>
                  {MUENZ_NAME[k]}
                </option>
              ))}
            </select>
            <button
              disabled={laeuft || !vorschau || !!vorschau.fehler}
              onClick={async () => (await tun({ op: 'umrechnen', von, nach, anzahl: Number(anzahl) })) && setAnzahl('')}
            >
              Tauschen
            </button>
          </div>
          <p className="gk-leise">
            {vorschau
              ? vorschau.fehler ?? `${vorschau.verbraucht} ${MUENZ_NAME[von]} → ${vorschau.erhalten} ${MUENZ_NAME[nach]}`
              : 'Kurse: 1 PM = 10 GM = 20 EP = 100 SP = 1.000 KP'}
          </p>
          {kann('zusammenfassen') && (
            <button disabled={laeuft || istLeer(d.kasse)} onClick={() => void tun({ op: 'zusammenfassen' })} title="Gleicher Wert in möglichst wenigen Münzen bis Gold (ohne EP und PM)">
              Alles in Gold umrechnen
            </button>
          )}
        </details>
      )}
    </Kasten>
  );
}

// ---------- Figuren: Münzen im Bogen, Aufteilen, Besitz ----------

function Figuren({ stand, kann, tun, laeuft, onKarteOeffnen }: Ctx) {
  const d = stand.daten!;
  const [auswahl, setAuswahl] = useState<Set<string> | null>(null);
  const [teilArt, setTeilArt] = useState<'gm' | 'alle'>('gm');
  const [figur, setFigur] = useState<string>('');
  const [betrag, setBetrag] = useState<Muenzen>(leereMuenzen());
  const gewaehlt = auswahl ?? new Set(stand.figuren.map((f) => f.id));
  const teil = aufteilen(d.kasse, gewaehlt.size, teilArt);
  const fuerGeld = stand.figuren.filter((f) => kann('auszahlen', { eigen: f.eigen }) || kann('einzahlen', { eigen: f.eigen }));
  const aktiv = stand.figuren.find((f) => f.id === figur) ?? fuerGeld.find((f) => f.eigen) ?? fuerGeld[0];

  if (!stand.figuren.length)
    return (
      <Kasten titel="🧙 Figuren">
        <p className="gk-leise">
          {stand.rolle === 'dm'
            ? 'Noch keine Figuren: Spielern einen 5e-Bogen zuordnen oder unten Mitglieder wählen.'
            : 'Dir ist noch kein Charakterbogen zugeordnet.'}
        </p>
      </Kasten>
    );

  return (
    <Kasten titel="🧙 Figuren">
      <ul className="gk-figuren">
        {stand.figuren.map((f) => (
          <li key={f.id} className={f.eigen ? 'eigen' : ''}>
            {kann('aufteilen') && (
              <input
                type="checkbox"
                checked={gewaehlt.has(f.id)}
                title="Beim Aufteilen berücksichtigen"
                onChange={(e) => {
                  const n = new Set(gewaehlt);
                  if (e.target.checked) n.add(f.id);
                  else n.delete(f.id);
                  setAuswahl(n);
                }}
              />
            )}
            <button className="gk-link" onClick={() => onKarteOeffnen?.(f.name)} disabled={!onKarteOeffnen}>
              {f.name}
            </button>
            {f.eigen && <span className="gk-marke">du</span>}
            <span className="gk-rechts">{f.muenzen ? <MuenzPlaketten wert={f.muenzen} /> : <span className="gk-leise">–</span>}</span>
          </li>
        ))}
      </ul>
      {kann('aufteilen') && (
        <div className="gk-aufteilen">
          <div className="gk-kasse-zeile">
            <select value={teilArt} onChange={(e) => setTeilArt(e.target.value as 'gm' | 'alle')}>
              <option value="gm">Gold</option>
              <option value="alle">alle Münzen</option>
            </select>
            <button
              disabled={laeuft || !gewaehlt.size || istLeer(teil.anteil)}
              onClick={() => void tun({ op: 'aufteilen', figuren: [...gewaehlt], art: teilArt })}
              title="Gleichmäßig auf die angehakten Figuren; was nicht aufgeht, bleibt in der Kasse"
            >
              ➗ Gleichmäßig aufteilen
            </button>
          </div>
          <p className="gk-leise">
            {gewaehlt.size
              ? istLeer(teil.anteil)
                ? `Zu wenig für ${gewaehlt.size} Figuren.`
                : `Je ${muenzText(teil.anteil)} an ${gewaehlt.size} Figuren${istLeer(teil.rest) ? '' : `, Rest in der Kasse: ${muenzText(teil.rest)}`}.`
              : 'Keine Figur angehakt.'}
          </p>
        </div>
      )}
      {aktiv && (
        <div className="gk-geld">
          <div className="gk-kasse-zeile">
            <select value={aktiv.id} onChange={(e) => setFigur(e.target.value)} aria-label="Figur">
              {fuerGeld.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
            <span className="gk-leise">Bogen ↔ Kasse</span>
          </div>
          <MuenzEingabe wert={betrag} onAendern={setBetrag} />
          <div className="gk-kasse-zeile">
            {kann('einzahlen', { eigen: aktiv.eigen }) && (
              <button
                disabled={laeuft || istLeer(betrag)}
                onClick={async () => (await tun({ op: 'einzahlen', figur: aktiv.id, betrag })) && setBetrag(leereMuenzen())}
                title="Münzen aus dem Bogen in die Gruppenkasse"
              >
                ⬆️ Aus dem Bogen einzahlen
              </button>
            )}
            {kann('auszahlen', { eigen: aktiv.eigen }) && (
              <button
                disabled={laeuft || istLeer(betrag)}
                onClick={async () => (await tun({ op: 'auszahlen', figur: aktiv.id, betrag })) && setBetrag(leereMuenzen())}
                title="Münzen aus der Gruppenkasse in den Bogen"
              >
                ⬇️ In den Bogen auszahlen
              </button>
            )}
          </div>
        </div>
      )}
    </Kasten>
  );
}

// ---------- Inventar ----------

function Inventar(ctx: Ctx) {
  const { stand, kann, tun, laeuft } = ctx;
  const d = stand.daten!;
  const s = summen(d.inventar);
  const [neu, setNeu] = useState({ name: '', menge: '1', wert: '', gewicht: '' });
  const namen = stand.figuren.map((f) => f.name);
  return (
    <Kasten
      titel="🎒 Gruppeninventar"
      rechts={
        kann('beute') && (
          <button className="gk-kasse-klein" onClick={ctx.beuteOeffnen} title="Mehrere Gegenstände aus der Bibliothek und Münzen auf einmal">
            📚 Beute / Bibliothek
          </button>
        )
      }
    >
      <datalist id="gk-namen">
        {namen.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      {d.inventar.length ? (
        <div className="gk-tabelle-rahmen">
          <table className="gk-tabelle">
            <thead>
              <tr>
                <th>Gegenstand</th>
                <th title="Menge">Anz.</th>
                <th title="Gewicht je Stück">Pfd.</th>
                <th title="Wert je Stück in GM">GM</th>
                <th>Träger</th>
                <th>Lagerort</th>
                <th>Notiz</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {d.inventar.map((e) => (
                <InventarZeile key={e.id} e={e} ctx={ctx} />
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Summe</td>
                <td>{s.stueck}</td>
                <td title={s.ohneGewicht ? `${s.ohneGewicht} Zeilen ohne Gewicht` : undefined}>{gewichtText(s.gewicht)}</td>
                <td colSpan={5} title={s.ohneWert ? `${s.ohneWert} Zeilen ohne Wert` : undefined}>
                  ≈ {kpText(s.wert)}
                  {s.ohneWert ? <span className="gk-leise"> (+ {s.ohneWert} ohne Wert)</span> : null}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      ) : (
        <p className="gk-leise">Noch nichts im Gruppeninventar.</p>
      )}
      {kann('hinzu') && (
        <form
          className="gk-kasse-zeile gk-neu"
          onSubmit={async (ev) => {
            ev.preventDefault();
            const ok = await tun({
              op: 'hinzu',
              eintrag: { name: neu.name, menge: Math.max(1, Number(neu.menge) || 1), wert: gmLesen(neu.wert), gewicht: zahlLesen(neu.gewicht) },
            });
            if (ok) setNeu({ name: '', menge: '1', wert: '', gewicht: '' });
          }}
        >
          <input required placeholder="Freier Gegenstand …" value={neu.name} onChange={(e) => setNeu({ ...neu, name: e.target.value })} />
          <input className="gk-zahl" type="number" min={1} title="Menge" value={neu.menge} onChange={(e) => setNeu({ ...neu, menge: e.target.value })} />
          <input className="gk-zahl" placeholder="Pfd." title="Gewicht je Stück (Pfund)" value={neu.gewicht} onChange={(e) => setNeu({ ...neu, gewicht: e.target.value })} />
          <input className="gk-zahl" placeholder="GM" title="Wert je Stück (GM)" value={neu.wert} onChange={(e) => setNeu({ ...neu, wert: e.target.value })} />
          <button disabled={laeuft || !neu.name.trim()}>＋ Aufnehmen</button>
        </form>
      )}
      <Besitz {...ctx} />
    </Kasten>
  );
}

/** Feld, das beim Verlassen speichert (nur wenn geändert) */
function Feld(p: { wert: string; onFertig: (s: string) => void; aus?: boolean; className?: string; liste?: string; titel?: string }) {
  const [t, setT] = useState(p.wert);
  const [alt, setAlt] = useState(p.wert);
  if (alt !== p.wert) {
    // von außen geändert (live)
    setAlt(p.wert);
    setT(p.wert);
  }
  if (p.aus) return <span className={p.className}>{p.wert || <span className="gk-leise">–</span>}</span>;
  return (
    <input
      className={p.className}
      value={t}
      list={p.liste}
      title={p.titel}
      onChange={(e) => setT(e.target.value)}
      onBlur={() => t !== p.wert && p.onFertig(t)}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
}

function InventarZeile({ e, ctx }: { e: InventarEintrag; ctx: Ctx }) {
  const { stand, kann, tun, laeuft, onKarteOeffnen } = ctx;
  const [geben, setGeben] = useState<{ figur: string; menge: number } | null>(null);
  const aendern = (teil: Partial<InventarEintrag>) => void tun({ op: 'aendern', id: e.id, teil });
  const darf = (f: string) => kann('aendern', { felder: [f] });
  const empfaenger = stand.figuren.filter((f) => kann('geben', { eigen: f.eigen }));
  const quelle = e.bib ? 'Bibliothek' : e.karte ? 'Karte' : '';
  return (
    <>
      <tr>
        <td>
          {darf('name') && !e.bib ? (
            <Feld wert={e.name} onFertig={(name) => aendern({ name })} className="gk-in-name" />
          ) : (
            <button className="gk-link" disabled={!onKarteOeffnen || !e.karte} onClick={() => onKarteOeffnen?.(e.name)}>
              {e.name}
            </button>
          )}
          {quelle && <span className="gk-quelle" title={e.bib ? 'Standard-Gegenstand aus der Bibliothek' : 'Mit einer Gegenstand-Karte verknüpft'}>{e.bib ? '📚' : '🗝️'}</span>}
        </td>
        <td>
          <Feld aus={!darf('menge')} wert={String(e.menge)} className="gk-zahl" onFertig={(s) => aendern({ menge: Math.max(1, Math.floor(Number(s)) || 1) })} />
        </td>
        <td>
          <Feld aus={!darf('gewicht')} wert={e.gewicht === null ? '' : String(e.gewicht).replace('.', ',')} className="gk-zahl" onFertig={(s) => aendern({ gewicht: zahlLesen(s) })} />
        </td>
        <td>
          <Feld aus={!darf('wert')} wert={gmText(e.wert)} className="gk-zahl" onFertig={(s) => aendern({ wert: gmLesen(s) })} />
        </td>
        <td>
          <Feld aus={!darf('traeger')} wert={e.traeger} liste="gk-namen" className="gk-in-kurz" titel="Wer trägt es (gehört weiter der Gruppe)" onFertig={(traeger) => aendern({ traeger })} />
        </td>
        <td>
          <Feld aus={!darf('lagerort')} wert={e.lagerort} className="gk-in-kurz" onFertig={(lagerort) => aendern({ lagerort })} />
        </td>
        <td>
          <Feld aus={!darf('notiz')} wert={e.notiz} onFertig={(notiz) => aendern({ notiz })} />
        </td>
        <td className="gk-knoepfe">
          {empfaenger.length > 0 && (
            <button
              className="gk-mini"
              title="An eine Figur geben: Gegenstand-Karte mit Besitzer, erscheint im Bogen"
              onClick={() => setGeben(geben ? null : { figur: (empfaenger.find((f) => f.eigen) ?? empfaenger[0]).id, menge: e.menge })}
            >
              🤝
            </button>
          )}
          {kann('entfernen') && (
            <button
              className="gk-mini"
              title="Aus dem Inventar entfernen (verkauft, verbraucht, verloren)"
              onClick={() => confirm(`„${e.name}“ (${e.menge}×) aus dem Gruppeninventar entfernen?`) && void tun({ op: 'entfernen', id: e.id })}
            >
              🗑
            </button>
          )}
        </td>
      </tr>
      {geben && (
        <tr className="gk-geben">
          <td colSpan={8}>
            An
            <select value={geben.figur} onChange={(ev) => setGeben({ ...geben, figur: ev.target.value })}>
              {empfaenger.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
            <input
              className="gk-zahl"
              type="number"
              min={1}
              max={e.menge}
              value={geben.menge}
              onChange={(ev) => setGeben({ ...geben, menge: Math.min(e.menge, Math.max(1, Math.floor(Number(ev.target.value)) || 1)) })}
            />
            von {e.menge}
            <button
              className="primaer"
              disabled={laeuft}
              onClick={async () => (await tun({ op: 'geben', id: e.id, figur: geben.figur, menge: geben.menge })) && setGeben(null)}
            >
              Geben
            </button>
            <button onClick={() => setGeben(null)}>Abbrechen</button>
          </td>
        </tr>
      )}
    </>
  );
}

/** Gegenstand-Karten im Besitz der Figuren: „zurück in die Gruppe“ */
function Besitz({ stand, kann, tun, laeuft, onKarteOeffnen }: Ctx) {
  const mit = stand.figuren.filter((f): f is GruppeFigur & { besitz: NonNullable<GruppeFigur['besitz']> } => !!f.besitz?.length);
  if (!mit.length) return null;
  return (
    <details className="gk-besitz" open={!stand.daten!.inventar.length || undefined}>
      <summary>Bei den Figuren ({mit.reduce((s, f) => s + f.besitz.length, 0)})</summary>
      {mit.map((f) => (
        <div key={f.id} className="gk-besitz-figur">
          <b>{f.name}</b>
          <ul>
            {f.besitz.map((b) => (
              <li key={b.id}>
                <button className="gk-link" disabled={!onKarteOeffnen} onClick={() => onKarteOeffnen?.(b.titel)}>
                  {b.titel}
                </button>
                {b.anzahl > 1 && <span className="gk-leise"> ×{b.anzahl}</span>}
                {kann('zurueck', { eigen: f.eigen }) && (
                  <button
                    className="gk-mini"
                    disabled={laeuft}
                    title={b.anzahl > 1 ? 'Ein Stück zurück in die Gruppe (Umschalt: alle)' : 'Zurück in die Gruppe'}
                    onClick={(e) => void tun({ op: 'zurueck', figur: f.id, karte: b.id, menge: e.shiftKey ? b.anzahl : 1 })}
                  >
                    ↩ Gruppe
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </details>
  );
}

// ---------- Verlauf ----------

function Verlauf({ stand }: Ctx) {
  const [alle, setAlle] = useState(false);
  const liste = [...stand.daten!.verlauf].reverse();
  const zeigen = alle ? liste : liste.slice(0, 30);
  return (
    <Kasten titel="📜 Verlauf" className="gk-verlauf">
      {!liste.length && <p className="gk-leise">Noch keine Buchungen.</p>}
      <ol>
        {zeigen.map((v) => (
          <li key={v.id}>
            <span className="gk-v-art" title={v.art}>
              {ART_ICON[v.art] ?? '•'}
            </span>
            <span className="gk-v-text">
              {v.text}
              <small>
                {zeitText(v.zeit)} · {v.wer}
              </small>
            </span>
            {v.betrag && !istLeer(v.betrag) && <MuenzPlaketten wert={v.betrag} vorzeichen={v.vorzeichen} />}
          </li>
        ))}
      </ol>
      {liste.length > zeigen.length && (
        <button className="gk-kasse-klein" onClick={() => setAlle(true)}>
          Alle {liste.length} Einträge zeigen
        </button>
      )}
    </Kasten>
  );
}

// ---------- Einstellungen (nur Spielleitung) ----------

function Einstellungen({ stand, tun, laeuft }: Ctx) {
  const d = stand.daten!;
  const boegen = stand.boegen ?? [];
  const mitglieder = new Set(d.mitglieder);
  const setzen = (id: string, an: boolean) => {
    const n = new Set(d.mitglieder.length ? d.mitglieder : stand.figuren.map((f) => f.id));
    if (an) n.add(id);
    else n.delete(id);
    void tun({ op: 'einstellung', mitglieder: [...n] });
  };
  return (
    <Kasten titel="⚙️ Einstellungen">
      <label className="gk-feld">
        Spieler dürfen
        <select value={d.rechte} disabled={laeuft} onChange={(e) => void tun({ op: 'einstellung', rechte: e.target.value as Rechte })}>
          {RECHTE.map((r) => (
            <option key={r} value={r}>
              {RECHTE_NAME[r]}
            </option>
          ))}
        </select>
      </label>
      <p className="gk-leise">
        „buchen“: Einnahmen/Ausgaben, Umrechnen, Beute, mit der eigenen Figur ein- und auszahlen, geben und zurücknehmen. „alles“: zusätzlich
        aufteilen, entfernen, alle Felder ändern und an andere Figuren geben.
      </p>
      <div className="gk-feld">
        Mitglieder {d.mitglieder.length ? '' : <span className="gk-leise">(Vorgabe: Bögen der eingeladenen Spieler)</span>}
        <ul className="gk-mitglieder">
          {boegen.map((b) => (
            <li key={b.id}>
              <label>
                <input
                  type="checkbox"
                  disabled={laeuft}
                  checked={d.mitglieder.length ? mitglieder.has(b.id) : stand.figuren.some((f) => f.id === b.id)}
                  onChange={(e) => setzen(b.id, e.target.checked)}
                />
                {b.titel}
              </label>
            </li>
          ))}
          {!boegen.length && <li className="gk-leise">Noch keine 5e-Bögen in dieser Welt.</li>}
        </ul>
        {d.mitglieder.length > 0 && (
          <button className="gk-kasse-klein" disabled={laeuft} onClick={() => void tun({ op: 'einstellung', mitglieder: [] })}>
            Zurück zur Vorgabe
          </button>
        )}
      </div>
    </Kasten>
  );
}
