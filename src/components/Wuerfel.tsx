// Würfelleiste (N5.b/d): 🎲-Knopf unten rechts, aufgeklappt Knöpfe w4–w100, Eingabe für Ausdrücke,
// Vorteil/Nachteil und das gemeinsame Wurfprotokoll der Welt. Am Spieltisch und auf der Arbeitsfläche der Spielleitung.
// Andere Komponenten (5e-Bogen) fordern Würfe per `wurfAnfordern` an (Event, siehe src/wuerfel.ts).
import { useEffect, useRef, useState } from 'react';
import { api, eigeneWuerfe } from '../api';
import { useLiveAbfrage } from '../live';
import type { ProtokollWurf, WurfMeldung } from '../api';
import type { Wurfart, WurfAnfrage, TabellenAnfrage } from '../wuerfel';
import { TABELLE_ANFRAGE, WUERFEL, WURF_ANFRAGE, artAusKlick, wuerfeln, wurfText } from '../wuerfel';
import type { Wurfkarte } from '../wurfkarte.mjs';
import type { WurfkartenVorlage } from '../wurfkarten';
import { WURFKARTE_NEU, WURFKARTE_VORBEREITEN } from '../wurfkarten';
import { WurfkarteAnzeige, WurfkarteDialog } from './Wurfkarte';
import '../styles/wuerfel.css';

const ART_NAME: Record<Wurfart, string> = { normal: 'Normal', vorteil: 'Vorteil', nachteil: 'Nachteil' };
let lokalZaehler = 0;

const uhrzeit = (t: number) => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

/** Ergebnis einer Zufallstabelle (P10): [[Karte|Name]] als Name */
const ohneLinks = (t: string) => t.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, a: string, b?: string) => (b ?? a).trim());

/** „[17 ~4~] + 5“: verworfene Würfe (Vorteil/Nachteil) durchgestrichen */
function Einzeln({ text }: { text: string }) {
  const teile = text.split(/~(\d+)~/);
  return (
    <span className="wf-einzeln">
      {teile.map((t, i) => (i % 2 ? <s key={i}>{t}</s> : t))}
    </span>
  );
}

/** Mobilansicht (P19): die Leiste als Blatt über den Reitern – „wuerfeln“ mit allem, „protokoll“ nur die Würfe */
export type WuerfelBlatt = 'wuerfeln' | 'protokoll' | null;

export default function Wuerfel({
  welt,
  dm,
  spielerId,
  blatt,
  onBlatt,
  onUngelesen,
}: {
  welt: string;
  dm: boolean;
  /** Spieler am Spieltisch (Wurfkarten P6) */
  spielerId?: string;
  /** Mobilansicht (P19): gesetzt (auch null) = gesteuert vom Spieltisch, ohne schwebenden 🎲-Knopf */
  blatt?: WuerfelBlatt;
  onBlatt?: (b: WuerfelBlatt) => void;
  /** Zahl neuer Würfe für den Reiter „Protokoll“ */
  onUngelesen?: (n: number) => void;
}) {
  const [offenIntern, setOffenIntern] = useState(false);
  const blattModus = blatt !== undefined;
  const offen = blattModus ? !!blatt : offenIntern;
  const steuerung = useRef({ blattModus, blatt, onBlatt });
  steuerung.current = { blattModus, blatt, onBlatt };
  /** Mobil: neuer Wurf bei geschlossenem Blatt → kurze Meldung über den Reitern statt das Blatt zu öffnen */
  const [meldungSeit, setMeldungSeit] = useState(0);
  const setOffen = (v: boolean | ((o: boolean) => boolean), wie: 'wuerfeln' | 'meldung' = 'wuerfeln') => {
    const st = steuerung.current;
    if (!st.blattModus) return setOffenIntern(v);
    const neu = typeof v === 'function' ? v(!!st.blatt) : v;
    if (!neu) return st.onBlatt?.(null);
    if (st.blatt) return;
    if (wie === 'meldung') setMeldungSeit(Date.now());
    else st.onBlatt?.(wie);
  };
  const [art, setArt] = useState<Wurfart>('normal');
  const [verdeckt, setVerdeckt] = useState(false);
  const [eingabe, setEingabe] = useState('');
  const [fehler, setFehler] = useState('');
  const [liste, setListe] = useState<ProtokollWurf[]>([]);
  /** Server nicht erreichbar: Würfe bleiben nur hier */
  const [lokal, setLokal] = useState(false);
  const [neuId, setNeuId] = useState('');
  /** Neuester Wurf beim letzten Blick ins Protokoll (für die Zahl am 🎲-Knopf) */
  const [gesehenBis, setGesehenBis] = useState<string | null | undefined>(undefined);
  // Wurfkarten (P6): offener Wurf-Dialog und Einstellung „Spieler wenden Schaden auf Gegner an“
  const [vorlage, setVorlage] = useState<WurfkartenVorlage | null>(null);
  const [spielerGegner, setSpielerGegner] = useState(false);
  const einst = useRef({ art, verdeckt });
  einst.current = { art, verdeckt };

  // Protokoll holen, sobald jemand würfelt (Live-Abgleich P1; verdeckte Würfe meldet der Server Spielern gar nicht),
  // ohne Verbindung alle 3 s, solange der Tab sichtbar ist
  const weltJetzt = useRef(welt);
  useEffect(() => {
    weltJetzt.current = welt;
    setListe([]);
    setGesehenBis(undefined);
  }, [welt]);
  useLiveAbfrage(
    welt,
    async () => {
      // Wurfkarten (P6): die Einstellung der Spielleitung gleich mit holen (sie meldet sich nicht eigens)
      api.wurfkartenEinstellung(welt).then((e) => weltJetzt.current === welt && setSpielerGegner(e.spielerGegner), () => {});
      const server = await api.wuerfe(welt);
      if (weltJetzt.current !== welt) return;
      setLokal(false);
      setListe((alt) => {
        const ids = new Set(server.map((w) => w.id));
        return [...alt.filter((w) => w.id.startsWith('lokal-') && !ids.has(w.id)), ...server];
      });
      setGesehenBis((g) => (g === undefined ? (server[0]?.id ?? null) : g));
    },
    (e) => e.art === 'wurf',
  );

  /** Würfelt, zeigt den Wurf sofort und meldet ihn ans Protokoll. false bei ungültigem Ausdruck. */
  const wuerfle = (ausdruck: string, titel?: string, vorgabe?: Wurfart, anfrage?: Pick<WurfAnfrage, 'verdeckt' | 'fertig'>) => {
    const e = wuerfeln(ausdruck, vorgabe ?? einst.current.art);
    if (!e) {
      setFehler(`„${ausdruck}“ verstehe ich nicht – z. B. 1w20+5, 2W6, d8, 4w6-1, 1w20+3 vorteil`);
      setOffen(true);
      return false;
    }
    setFehler('');
    const meldung: WurfMeldung = {
      ausdruck: e.ausdruck,
      ...(titel ? { titel } : {}),
      einzeln: wurfText(e),
      art: e.art,
      summe: e.summe,
      ...(e.krit ? { krit: e.krit } : {}),
      ...(dm && (anfrage?.verdeckt ?? einst.current.verdeckt) ? { verdeckt: true } : {}),
    };
    anfrage?.fertig?.(e.summe);
    const id = `lokal-${++lokalZaehler}`;
    setListe((l) => [{ ...meldung, id, zeit: Date.now(), wer: dm ? 'Spielleitung' : 'Ich', dm }, ...l].slice(0, 100));
    setNeuId(id);
    setOffen(true, 'meldung');
    api.wurfMelden(welt, meldung).then(
      (w) => {
        setListe((l) => l.filter((x) => x.id !== w.id).map((x) => (x.id === id ? w : x)));
        setNeuId((n) => (n === id ? w.id : n));
      },
      () => setLokal(true),
    );
    return true;
  };
  const wuerfleRef = useRef(wuerfle);
  wuerfleRef.current = wuerfle;

  // Anfragen aus dem 5e-Bogen
  useEffect(() => {
    const anfrage = (e: Event) => {
      const a = (e as CustomEvent<WurfAnfrage>).detail;
      if (a?.ausdruck) wuerfleRef.current(a.ausdruck, a.titel, a.art, a);
    };
    window.addEventListener(WURF_ANFRAGE, anfrage);
    return () => window.removeEventListener(WURF_ANFRAGE, anfrage);
  }, []);

  // Zufallstabellen (P10): der Server würfelt, die Würfe stehen gleich im eigenen Protokoll
  const weltRef = useRef(welt);
  weltRef.current = welt;
  useEffect(() => {
    const anfrage = (e: Event) => {
      const a = (e as CustomEvent<TabellenAnfrage & { angenommen: boolean }>).detail;
      if (!a?.dok) return;
      a.angenommen = true;
      const verdeckt = dm && (a.verdeckt ?? einst.current.verdeckt);
      api
        .tabelleWuerfeln(weltRef.current, {
          dok: a.dok,
          anzahl: a.anzahl,
          ohneWiederholung: a.ohneWiederholung,
          ...(dm && a.daten !== undefined ? { daten: a.daten } : {}),
          ...(verdeckt ? { verdeckt } : {}),
        })
        .then(
          (r) => {
            setListe((l) => {
              const ids = new Set(r.wuerfe.map((w) => w.id));
              return [...[...r.wuerfe].reverse(), ...l.filter((w) => !ids.has(w.id))].slice(0, 100);
            });
            setNeuId(r.wuerfe.at(-1)?.id ?? '');
            a.fertig(r.ergebnisse);
          },
          (err) => a.fehler(err instanceof Error ? err.message : String(err)),
        );
    };
    window.addEventListener(TABELLE_ANFRAGE, anfrage);
    return () => window.removeEventListener(TABELLE_ANFRAGE, anfrage);
  }, [dm]);

  // Wurfkarten (P6): Dialog aus Bogen/Wertblock, neue Karten sofort zeigen
  useEffect(() => {
    const vorbereiten = (e: Event) => {
      const v = (e as CustomEvent<WurfkartenVorlage & { angenommen: boolean }>).detail;
      if (!v?.quelle) return;
      v.angenommen = true;
      const { angenommen: _a, ...rest } = v;
      setVorlage(rest);
      setOffen(true);
    };
    const neu = (e: Event) => {
      const w = (e as CustomEvent<ProtokollWurf>).detail;
      if (!w?.id) return;
      setListe((l) => [w, ...l.filter((x) => x.id !== w.id)].slice(0, 100));
      setNeuId(w.id);
      setOffen(true, 'meldung');
    };
    window.addEventListener(WURFKARTE_VORBEREITEN, vorbereiten);
    window.addEventListener(WURFKARTE_NEU, neu);
    return () => {
      window.removeEventListener(WURFKARTE_VORBEREITEN, vorbereiten);
      window.removeEventListener(WURFKARTE_NEU, neu);
    };
  }, []);
  useEffect(() => {
    if (offen) api.wurfkartenEinstellung(welt).then((e) => setSpielerGegner(e.spielerGegner), () => {});
  }, [offen, welt]);
  const karteNeu = (w: ProtokollWurf) => setListe((l) => l.map((x) => (x.id === w.id ? w : x)));

  useEffect(() => {
    if (!offen) return;
    setGesehenBis(liste[0]?.id ?? null);
    const taste = (e: KeyboardEvent) => e.key === 'Escape' && setOffen(false);
    window.addEventListener('keydown', taste);
    return () => window.removeEventListener('keydown', taste);
  }, [offen, liste]);

  const bis = liste.findIndex((w) => w.id === gesehenBis);
  const ungelesen =
    offen || gesehenBis === undefined ? 0 : (bis < 0 ? liste : liste.slice(0, bis)).filter((w) => !w.id.startsWith('lokal-') && !eigeneWuerfe.has(w.id)).length;

  useEffect(() => onUngelesen?.(ungelesen), [ungelesen, onUngelesen]);
  useEffect(() => {
    if (!meldungSeit) return;
    const uhr = window.setTimeout(() => setMeldungSeit(0), 4500);
    return () => window.clearTimeout(uhr);
  }, [meldungSeit]);
  useEffect(() => {
    if (offen) setMeldungSeit(0);
  }, [offen]);
  const gemeldet = blattModus && meldungSeit && !offen ? liste.find((w) => w.id === neuId) : undefined;

  async function leeren() {
    if (!confirm('Wurfprotokoll für alle leeren?')) return;
    try {
      await api.wuerfeLeeren(welt);
      setListe([]);
    } catch (e) {
      setFehler(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className={'wf' + (blattModus ? ' wf-im-blatt' : '')}>
      {gemeldet && (
        <button className="wf-meldung" onClick={() => onBlatt?.('protokoll')} title="Zum Protokoll">
          🎲 <span className="wf-meldung-was">{gemeldet.titel || gemeldet.ausdruck}</span>
          <strong className={gemeldet.krit ?? ''}>{gemeldet.summe}</strong>
        </button>
      )}
      {offen && (
        <section className={'wf-leiste' + (blattModus ? ' mobil-blatt wf-blatt-' + blatt : '')} aria-label={blatt === 'protokoll' ? 'Wurfprotokoll' : 'Würfeln'}>
          <header className="wf-kopfzeile">
            <b>{blatt === 'protokoll' ? '📜 Protokoll' : '🎲 Würfeln'}</b>
            {dm && (
              <label className="wf-verdeckt" title="Verdeckte Würfe sehen nur Sie">
                <input type="checkbox" checked={verdeckt} onChange={(e) => setVerdeckt(e.target.checked)} /> 🔒 verdeckt
              </label>
            )}
            <button className="mini" onClick={() => setOffen(false)} title="Schließen (Esc)">
              ✕
            </button>
          </header>
          {vorlage && (
            <WurfkarteDialog key={JSON.stringify(vorlage.quelle)} welt={welt} dm={dm} vorlage={vorlage} verdeckt={verdeckt} onFertig={() => setVorlage(null)} />
          )}
          <div className="wf-knoepfe">
            {WUERFEL.map((s) => (
              <button
                key={s}
                className={`wf-w wf-w${s}`}
                onClick={(e) => wuerfle(`1w${s}`, undefined, artAusKlick(e))}
                title={s === 20 ? 'W20 (Umschalt: Vorteil, Strg: Nachteil)' : `W${s}`}
              >
                w{s}
              </button>
            ))}
          </div>
          <div className="wf-art" role="radiogroup" aria-label="Vorteil oder Nachteil für W20-Würfe">
            {(['nachteil', 'normal', 'vorteil'] as const).map((a) => (
              <button key={a} role="radio" aria-checked={art === a} className={art === a ? 'aktiv' : ''} onClick={() => setArt(a)}>
                {ART_NAME[a]}
              </button>
            ))}
          </div>
          <form
            className="wf-eingabe"
            onSubmit={(e) => {
              e.preventDefault();
              if (eingabe.trim() && wuerfle(eingabe)) setEingabe('');
            }}
          >
            <input
              value={eingabe}
              onChange={(e) => setEingabe(e.target.value)}
              placeholder="z. B. 2w6+3 oder 1w20+5 vorteil"
              aria-label="Würfelausdruck"
              autoFocus={!blattModus}
              enterKeyHint="go"
            />
            <button type="submit" className="primaer">
              Würfeln
            </button>
          </form>
          {fehler && <p className="wf-fehler">{fehler}</p>}
          {lokal && <p className="wf-hinweis">Server nicht erreichbar – Würfe sehen gerade nur Sie.</p>}
          <ol className="wf-protokoll">
            {!liste.length && <li className="wf-leer">Noch keine Würfe.</li>}
            {liste.map((w) => (
              <li key={w.id} className={(w.id === neuId ? 'neu ' : '') + (w.krit ?? '') + (w.verdeckt ? ' verdeckt' : '')}>
                <div className="wf-wer">
                  <b>{w.wer}</b>
                  {w.titel && <span className="wf-titel"> · {w.titel}</span>}
                  {w.verdeckt && <span title="verdeckt – Spieler sehen den Wurf nicht"> 🔒</span>}
                  <time>{uhrzeit(w.zeit)}</time>
                </div>
                <div className="wf-zeile">
                  <span className="wf-ausdruck">
                    {w.ausdruck}
                    {w.art !== 'normal' && <span className="wf-mit"> ({ART_NAME[w.art]})</span>}
                  </span>
                  <Einzeln text={w.einzeln} />
                  <strong className="wf-summe" title={w.krit === 'erfolg' ? 'Natürliche 20' : w.krit === 'patzer' ? 'Natürliche 1' : undefined}>
                    {w.summe}
                  </strong>
                </div>
                {w.ergebnis && <div className="wf-ergebnis">{ohneLinks(w.ergebnis)}</div>}
                {w.karte && (
                  <WurfkarteAnzeige
                    welt={welt}
                    wurf={w as ProtokollWurf & { karte: Wurfkarte }}
                    dm={dm}
                    spielerId={spielerId}
                    spielerGegner={spielerGegner}
                    onNeu={karteNeu}
                  />
                )}
              </li>
            ))}
          </ol>
          {dm && (
            <div className="wf-fuss">
              <label className="wkt-leise" title="Wurfkarten: Spieler dürfen Schaden und Heilung auch auf Gegner anwenden">
                <input
                  type="checkbox"
                  checked={spielerGegner}
                  onChange={(e) => api.wurfkartenEinstellen(welt, { spielerGegner: e.target.checked }).then((x) => setSpielerGegner(x.spielerGegner), (err) => setFehler(String(err)))}
                />{' '}
                Spieler wenden Schaden auf Gegner an
              </label>
              {liste.length > 0 && (
                <button className="mini wf-leeren" onClick={leeren}>
                  Protokoll leeren
                </button>
              )}
            </div>
          )}
        </section>
      )}
      {!blattModus && (
        <button
          className={'wf-knopf' + (offen ? ' aktiv' : '')}
          onClick={() => setOffen((o) => !o)}
          title={offen ? 'Würfelleiste schließen' : 'Würfeln'}
          aria-expanded={offen}
        >
          🎲{ungelesen > 0 && <span className="wf-zahl">{ungelesen}</span>}
        </button>
      )}
    </div>
  );
}
