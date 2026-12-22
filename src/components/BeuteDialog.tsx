// Beute in die Gruppe legen (P16): mehrere Standard-Gegenstände aus der Bibliothek (P13), freie Gegenstände und Münzen
// in einem Schritt ins Gruppeninventar. Aufrufbar aus der Gruppenkasse und aus der Kampfleiste (P2).
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../api';
import type { BibGegenstand } from '../bibliothek';
import { KATEGORIEN, bibTrifft, ladeGegenstaende } from '../bibliothek';
import { ausfuehrung, preisVon } from '../bibliothek/gegenstandKarte.mjs';
import { SRD_QUELLE } from '../bibliothek/quelle';
import type { GruppeStand, Muenzen } from '../gruppe.mjs';
import { istLeer, kpText, leereMuenzen, muenzText } from '../gruppe.mjs';
import { MuenzEingabe } from './GruppeTeile';
import '../styles/gruppe.css';
import { useDialog } from './Dialog';

type Zeile =
  | { schluessel: string; art: 'bib'; eintrag: BibGegenstand; variante: string; menge: number }
  | { schluessel: string; art: 'frei'; name: string; menge: number; wertGm: string; gewicht: string };

interface Props {
  welt: string;
  /** Gruppenkasse (fehlt: die erste der Welt) */
  dokId?: string;
  /** Vorschlag für „wofür“, z. B. der Name der Gefechtskarte */
  anlass?: string;
  onFertig?: (stand: GruppeStand) => void;
  onSchliessen: () => void;
}

let zaehler = 0;
const neu = () => 'z' + ++zaehler;

export default function BeuteDialog(p: Props) {
  const dialogRef = useDialog(p.onSchliessen);
  const [katalog, setKatalog] = useState<BibGegenstand[] | null>(null);
  const [suche, setSuche] = useState('');
  const [zeilen, setZeilen] = useState<Zeile[]>([]);
  const [muenzen, setMuenzen] = useState<Muenzen>(leereMuenzen());
  const [text, setText] = useState(p.anlass ? `Beute: ${p.anlass}` : 'Beute');
  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState(false);

  useEffect(() => {
    ladeGegenstaende().then(setKatalog, (e) => setFehler(String(e)));
  }, []);
  const treffer = useMemo(() => (katalog && suche.trim() ? katalog.filter((e) => bibTrifft(e, suche)).slice(0, 40) : []), [katalog, suche]);

  const aendern = (s: string, teil: Partial<Zeile>) => setZeilen((z) => z.map((x) => (x.schluessel === s ? ({ ...x, ...teil } as Zeile) : x)));
  const dazu = (e: BibGegenstand) => {
    setZeilen((z) => {
      const vorhanden = z.find((x) => x.art === 'bib' && x.eintrag.id === e.id && x.variante === (e.varianten?.[0]?.id ?? ''));
      if (vorhanden) return z.map((x) => (x === vorhanden ? { ...x, menge: x.menge + 1 } : x));
      return [...z, { schluessel: neu(), art: 'bib', eintrag: e, variante: e.varianten?.[0]?.id ?? '', menge: 1 }];
    });
  };

  async function ablegen() {
    setFehler('');
    const gegenstaende = zeilen
      .map((z) =>
        z.art === 'bib'
          ? { bib: { id: z.eintrag.id, ...(z.variante ? { variante: z.variante } : {}) }, menge: z.menge }
          : {
              name: z.name.trim(),
              menge: z.menge,
              wert: z.wertGm.trim() ? Math.round(Number(z.wertGm.replace(',', '.')) * 100) : null,
              gewicht: z.gewicht.trim() ? Number(z.gewicht.replace(',', '.')) : null,
            },
      )
      .filter((g) => !('name' in g) || g.name);
    if (!gegenstaende.length && istLeer(muenzen)) return setFehler('Noch keine Beute eingetragen.');
    setLaeuft(true);
    try {
      const stand = await api.gruppeAktion(p.welt, { op: 'beute', dok: p.dokId, gegenstaende, muenzen, text });
      p.onFertig?.(stand);
      p.onSchliessen();
    } catch (e) {
      setFehler(e instanceof Error ? e.message : String(e));
    } finally {
      setLaeuft(false);
    }
  }

  return createPortal(
    <div className="dialog-hintergrund" onClick={p.onSchliessen}>
      <div ref={dialogRef} className="dialog breit gk-beute" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-kopf">
          <h2>💰 Beute in die Gruppe legen</h2>
          <button onClick={p.onSchliessen} title="Schließen">
            ✕
          </button>
        </div>
        <div className="gk-beute-rumpf">
          <section>
            <h3>📚 Aus der Bibliothek</h3>
            <input type="search" autoFocus placeholder="Gegenstand suchen (deutsch oder englisch) …" value={suche} onChange={(e) => setSuche(e.target.value)} />
            {!katalog && <p className="gk-leise">Lade Bibliothek …</p>}
            <ul className="gk-treffer">
              {treffer.map((e) => {
                const preis = preisVon(ausfuehrung(e, e.varianten?.[0]?.id)).text;
                return (
                  <li key={e.id}>
                    <button onClick={() => dazu(e)} title="Zur Beute hinzufügen">
                      ＋ {e.name}
                      <span className="gk-leise">
                        {' '}
                        · {KATEGORIEN[e.kategorie]}
                        {preis ? ` · ${preis}` : ''}
                      </span>
                    </button>
                  </li>
                );
              })}
              {katalog && suche.trim() && !treffer.length && <li className="gk-leise">Nichts gefunden.</li>}
            </ul>
            <button
              onClick={() => setZeilen((z) => [...z, { schluessel: neu(), art: 'frei', name: '', menge: 1, wertGm: '', gewicht: '' }])}
              title="Gegenstand, den es nicht in der Bibliothek gibt"
            >
              ＋ Freier Gegenstand
            </button>
          </section>
          <section>
            <h3>Beute ({zeilen.reduce((s, z) => s + z.menge, 0)} Stück)</h3>
            {!zeilen.length && <p className="gk-leise">Links suchen und anklicken – mehrere Gegenstände gehen auf einmal.</p>}
            <ul className="gk-beute-liste">
              {zeilen.map((z) => (
                <li key={z.schluessel}>
                  <input
                    type="number"
                    min={1}
                    className="gk-zahl"
                    value={z.menge}
                    onChange={(e) => aendern(z.schluessel, { menge: Math.max(1, Math.floor(Number(e.target.value)) || 1) })}
                    aria-label="Menge"
                  />
                  {z.art === 'bib' ? (
                    <>
                      <span className="gk-name">{z.eintrag.varianten?.length ? '' : z.eintrag.name}</span>
                      {!!z.eintrag.varianten?.length && (
                        <select value={z.variante} onChange={(e) => aendern(z.schluessel, { variante: e.target.value })}>
                          {z.eintrag.varianten.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.name}
                            </option>
                          ))}
                        </select>
                      )}
                      <span className="gk-leise">{kpText(preisVon(ausfuehrung(z.eintrag, z.variante)).kp ?? 0)}</span>
                    </>
                  ) : (
                    <>
                      <input placeholder="Name" value={z.name} onChange={(e) => aendern(z.schluessel, { name: e.target.value })} />
                      <input className="gk-zahl" placeholder="GM" title="Wert je Stück in GM" value={z.wertGm} onChange={(e) => aendern(z.schluessel, { wertGm: e.target.value })} />
                      <input className="gk-zahl" placeholder="Pfd." title="Gewicht je Stück in Pfund" value={z.gewicht} onChange={(e) => aendern(z.schluessel, { gewicht: e.target.value })} />
                    </>
                  )}
                  <button className="gk-mini" onClick={() => setZeilen((x) => x.filter((y) => y.schluessel !== z.schluessel))} title="Entfernen">
                    ✕
                  </button>
                </li>
              ))}
            </ul>
            <h3>Münzen</h3>
            <MuenzEingabe wert={muenzen} onAendern={setMuenzen} />
            <label className="gk-feld">
              Wofür
              <input value={text} onChange={(e) => setText(e.target.value)} />
            </label>
          </section>
        </div>
        {fehler && <p className="gk-fehler">{fehler}</p>}
        <div className="gk-beute-fuss">
          <span className="gk-leise">{istLeer(muenzen) ? '' : `+ ${muenzText(muenzen)}`}</span>
          <button onClick={p.onSchliessen}>Abbrechen</button>
          <button className="primaer" disabled={laeuft} onClick={() => void ablegen()}>
            In die Gruppe legen
          </button>
        </div>
        <p className="bib-quelle">{SRD_QUELLE}</p>
      </div>
    </div>,
    document.body,
  );
}
