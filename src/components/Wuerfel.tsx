// Würfelleiste (N5.b/d): 🎲-Knopf unten rechts, aufgeklappt Knöpfe w4–w100, Eingabe für Ausdrücke,
// Vorteil/Nachteil und das gemeinsame Wurfprotokoll der Welt. Am Spieltisch und auf der Arbeitsfläche der Spielleitung.
// Andere Komponenten (5e-Bogen) fordern Würfe per `wurfAnfordern` an (Event, siehe src/wuerfel.ts).
import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import type { ProtokollWurf, WurfMeldung } from '../api';
import type { Wurfart, WurfAnfrage } from '../wuerfel';
import { WUERFEL, WURF_ANFRAGE, artAusKlick, wuerfeln, wurfText } from '../wuerfel';
import '../styles/wuerfel.css';

const ABFRAGE_MS = 3000;
const ART_NAME: Record<Wurfart, string> = { normal: 'Normal', vorteil: 'Vorteil', nachteil: 'Nachteil' };
let lokalZaehler = 0;

const uhrzeit = (t: number) => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

/** „[17 ~4~] + 5“: verworfene Würfe (Vorteil/Nachteil) durchgestrichen */
function Einzeln({ text }: { text: string }) {
  const teile = text.split(/~(\d+)~/);
  return (
    <span className="wf-einzeln">
      {teile.map((t, i) => (i % 2 ? <s key={i}>{t}</s> : t))}
    </span>
  );
}

export default function Wuerfel({ welt, dm }: { welt: string; dm: boolean }) {
  const [offen, setOffen] = useState(false);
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
  const einst = useRef({ art, verdeckt });
  einst.current = { art, verdeckt };

  // Protokoll abfragen, solange der Tab sichtbar ist (wie die gezeigte Karte am Spieltisch)
  useEffect(() => {
    let aus = false;
    let uhr = 0;
    const holen = async () => {
      window.clearTimeout(uhr);
      if (document.visibilityState === 'visible') {
        try {
          const server = await api.wuerfe(welt);
          if (aus) return;
          setLokal(false);
          setListe((alt) => {
            const ids = new Set(server.map((w) => w.id));
            return [...alt.filter((w) => w.id.startsWith('lokal-') && !ids.has(w.id)), ...server];
          });
          setGesehenBis((g) => (g === undefined ? (server[0]?.id ?? null) : g));
        } catch {
          /* nächster Versuch beim nächsten Takt */
        }
      }
      if (!aus) uhr = window.setTimeout(holen, ABFRAGE_MS);
    };
    setListe([]);
    setGesehenBis(undefined);
    void holen();
    const sichtbar = () => document.visibilityState === 'visible' && void holen();
    document.addEventListener('visibilitychange', sichtbar);
    return () => {
      aus = true;
      window.clearTimeout(uhr);
      document.removeEventListener('visibilitychange', sichtbar);
    };
  }, [welt]);

  /** Würfelt, zeigt den Wurf sofort und meldet ihn ans Protokoll. false bei ungültigem Ausdruck. */
  const wuerfle = (ausdruck: string, titel?: string, vorgabe?: Wurfart) => {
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
      ...(dm && einst.current.verdeckt ? { verdeckt: true } : {}),
    };
    const id = `lokal-${++lokalZaehler}`;
    setListe((l) => [{ ...meldung, id, zeit: Date.now(), wer: dm ? 'Spielleitung' : 'Ich', dm }, ...l].slice(0, 100));
    setNeuId(id);
    setOffen(true);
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
      if (a?.ausdruck) wuerfleRef.current(a.ausdruck, a.titel, a.art);
    };
    window.addEventListener(WURF_ANFRAGE, anfrage);
    return () => window.removeEventListener(WURF_ANFRAGE, anfrage);
  }, []);

  useEffect(() => {
    if (!offen) return;
    setGesehenBis(liste[0]?.id ?? null);
    const taste = (e: KeyboardEvent) => e.key === 'Escape' && setOffen(false);
    window.addEventListener('keydown', taste);
    return () => window.removeEventListener('keydown', taste);
  }, [offen, liste]);

  const bis = liste.findIndex((w) => w.id === gesehenBis);
  const ungelesen =
    offen || gesehenBis === undefined ? 0 : (bis < 0 ? liste : liste.slice(0, bis)).filter((w) => !w.id.startsWith('lokal-')).length;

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
    <div className="wf">
      {offen && (
        <section className="wf-leiste" aria-label="Würfeln">
          <header className="wf-kopfzeile">
            <b>🎲 Würfeln</b>
            {dm && (
              <label className="wf-verdeckt" title="Verdeckte Würfe sehen nur Sie">
                <input type="checkbox" checked={verdeckt} onChange={(e) => setVerdeckt(e.target.checked)} /> 🔒 verdeckt
              </label>
            )}
            <button className="mini" onClick={() => setOffen(false)} title="Schließen (Esc)">
              ✕
            </button>
          </header>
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
              autoFocus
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
              </li>
            ))}
          </ol>
          {dm && liste.length > 0 && (
            <button className="mini wf-leeren" onClick={leeren}>
              Protokoll leeren
            </button>
          )}
        </section>
      )}
      <button
        className={'wf-knopf' + (offen ? ' aktiv' : '')}
        onClick={() => setOffen((o) => !o)}
        title={offen ? 'Würfelleiste schließen' : 'Würfeln'}
        aria-expanded={offen}
      >
        🎲{ungelesen > 0 && <span className="wf-zahl">{ungelesen}</span>}
      </button>
    </div>
  );
}
