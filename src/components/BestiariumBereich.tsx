// Bibliothek, Bereiche „Monster“ und „Zauber“ (P8): Suche (deutsch/englisch, ohne Akzente), Filter, Vorschau,
// Homebrew-Kopie als Karte und – aus dem 5e-Bogen heraus – Zauber in den Bogen übernehmen.
// Läuft im Rahmen von BibliothekDialog.tsx (Portal, Kopf mit Reitern, Quellenangabe).
import { useEffect, useMemo, useState } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { api } from '../api';
import { wertblock } from '../dnd5e';
import type { BibMonster, BibZauber, Groesse, KreaturTyp, Schule, ZauberKlasse } from '../bibliothek';
import { GROESSEN, KREATURTYPEN, SCHULEN, ZAUBER_KLASSEN, bibTrifft, ladeMonster, ladeZauber, zauberArt } from '../bibliothek';
import { ORDNER_BESTIARIUM, ORDNER_ZAUBER, hgWert, monsterKarte, wertblockAusMonster, zauberKarte, zauberKurz, zauberWerte } from '../bibliothek/bestiarium';
import { WertblockAnsicht } from './Wertblock5e';

const html = (md: string) => DOMPurify.sanitize(marked.parse(md, { async: false }) as string);
const fehlerText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** HG-Stufen für die Filter */
const HG_FILTER: { label: string; von: number; bis: number }[] = [
  { label: 'HG 0–1/2', von: 0, bis: 0.5 },
  { label: 'HG 1–4', von: 1, bis: 4 },
  { label: 'HG 5–10', von: 5, bis: 10 },
  { label: 'HG 11–16', von: 11, bis: 16 },
  { label: 'HG 17+', von: 17, bis: 99 },
];

// ---------------------------------------------------------------------------
// Monster
// ---------------------------------------------------------------------------

export function MonsterBereich(p: { welt: string; dm: boolean; onAngelegt?: (titel: string, neu: boolean) => void }) {
  const [alle, setAlle] = useState<BibMonster[] | null>(null);
  const [fehler, setFehler] = useState('');
  const [suche, setSuche] = useState('');
  const [hg, setHg] = useState(-1);
  const [typ, setTyp] = useState<KreaturTyp | ''>('');
  const [groesse, setGroesse] = useState<Groesse | ''>('');
  const [gewaehlt, setGewaehlt] = useState('');
  const [meldung, setMeldung] = useState('');
  const [laeuft, setLaeuft] = useState(false);

  useEffect(() => {
    ladeMonster().then(setAlle, (e) => setFehler(fehlerText(e)));
  }, []);

  const treffer = useMemo(() => {
    if (!alle) return [];
    const stufe = HG_FILTER[hg];
    return alle.filter((m) => {
      if (stufe && (hgWert(m.hg) < stufe.von || hgWert(m.hg) > stufe.bis)) return false;
      if (typ && m.typ !== typ) return false;
      if (groesse && !m.groessen.includes(groesse)) return false;
      return bibTrifft(m, suche);
    });
  }, [alle, hg, typ, groesse, suche]);

  const m = gewaehlt ? alle?.find((x) => x.id === gewaehlt) : undefined;
  const wb = useMemo(() => (m ? wertblock(wertblockAusMonster(m)) : null), [m]);
  useEffect(() => setMeldung(''), [gewaehlt]);

  async function kopieren() {
    if (!m) return;
    setLaeuft(true);
    setMeldung('');
    try {
      const dok = await api.dokumentSpeichern(p.welt, {
        art: 'wertblock5e',
        titel: m.name,
        ordner: ORDNER_BESTIARIUM,
        verborgen: true,
        daten: wertblockAusMonster(m, m.name),
      });
      const k = monsterKarte(m, dok.id);
      // Spieler sollen den Wertblock nicht über die Karte sehen: Karte zunächst verborgen
      const card = await api.speichern(p.welt, { ordner: ORDNER_BESTIARIUM, meta: { ...k.meta, verborgen: true }, text: k.text });
      setMeldung(`„${card.meta.titel}“ als Karte mit Wertblock angelegt (für Spieler verborgen).`);
      p.onAngelegt?.(card.meta.titel, true);
    } catch (e) {
      setMeldung(fehlerText(e));
    } finally {
      setLaeuft(false);
    }
  }

  return (
    <>
      <div className="bib-filter">
        <input type="search" autoFocus placeholder="Monster suchen (deutsch oder englisch) …" value={suche} onChange={(e) => setSuche(e.target.value)} />
        <select value={hg} onChange={(e) => setHg(Number(e.target.value))} title="Herausforderungsgrad">
          <option value={-1}>Jeder HG</option>
          {HG_FILTER.map((s, i) => (
            <option key={s.label} value={i}>
              {s.label}
            </option>
          ))}
        </select>
        <select value={typ} onChange={(e) => setTyp(e.target.value as KreaturTyp | '')} title="Kreaturtyp">
          <option value="">Jeder Typ</option>
          {(Object.keys(KREATURTYPEN) as KreaturTyp[]).map((k) => (
            <option key={k} value={k}>
              {KREATURTYPEN[k]}
            </option>
          ))}
        </select>
        <select value={groesse} onChange={(e) => setGroesse(e.target.value as Groesse | '')} title="Größe">
          <option value="">Jede Größe</option>
          {(Object.keys(GROESSEN) as Groesse[]).map((g) => (
            <option key={g} value={g}>
              {GROESSEN[g]}
            </option>
          ))}
        </select>
      </div>
      {fehler && <p className="fehler">{fehler}</p>}
      <div className="dialog-teilung">
        <div className="dialog-liste bib-liste">
          {!alle && !fehler && <p className="leise">Lade …</p>}
          {alle && <div className="dialog-gruppe">{treffer.length} Kreaturen</div>}
          {treffer.slice(0, 400).map((x) => (
            <button key={x.id} className={'dialog-eintrag' + (x.id === gewaehlt ? ' aktiv' : '')} onClick={() => setGewaehlt(x.id)} title={x.en}>
              <span className="icon">{x.tier ? '🐾' : '🐉'}</span>
              {x.name}
              <span className="bib-preis">HG {x.hg}</span>
            </button>
          ))}
        </div>
        <div className="dialog-vorschau bib-detail bib-monster">
          {!m && <p className="leise">Kreatur links wählen.</p>}
          {m && wb && (
            <>
              <p className="bib-art">
                {m.en} · {KREATURTYPEN[m.typ]}
                {m.tier ? ' · Abschnitt „Tiere“' : ''}
              </p>
              <WertblockAnsicht w={wb} ersatzName={m.name} />
            </>
          )}
        </div>
      </div>
      <div className="bib-fuss">
        {p.dm && (
          <button className="primaer" disabled={!m || laeuft} onClick={kopieren} title="Eigene Kopie: Karte (Spezies) mit eingebettetem 5e-Wertblock, frei bearbeitbar">
            📄 Als Karte kopieren (Homebrew)
          </button>
        )}
        {p.dm && <span className="leise">Auf die Gefechtskarte: dort links unter „Bestiarium“ ziehen.</span>}
        {meldung && <span className="bib-meldung">{meldung}</span>}
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Zauber
// ---------------------------------------------------------------------------

export function ZauberBereich(p: {
  welt: string;
  dm: boolean;
  onAngelegt?: (titel: string, neu: boolean) => void;
  /** Aus dem 5e-Bogen: Zauber dort eintragen */
  onZauber?: (z: BibZauber) => void;
}) {
  const [alle, setAlle] = useState<BibZauber[] | null>(null);
  const [fehler, setFehler] = useState('');
  const [suche, setSuche] = useState('');
  const [grad, setGrad] = useState(-1);
  const [schule, setSchule] = useState<Schule | ''>('');
  const [klasse, setKlasse] = useState<ZauberKlasse | ''>('');
  const [gewaehlt, setGewaehlt] = useState('');
  const [meldung, setMeldung] = useState('');
  const [laeuft, setLaeuft] = useState(false);

  useEffect(() => {
    ladeZauber().then(setAlle, (e) => setFehler(fehlerText(e)));
  }, []);

  const treffer = useMemo(() => {
    if (!alle) return [];
    return alle
      .filter((z) => {
        if (grad >= 0 && z.grad !== grad) return false;
        if (schule && z.schule !== schule) return false;
        if (klasse && !z.klassen.includes(klasse)) return false;
        return bibTrifft(z, suche);
      })
      .sort((a, b) => a.grad - b.grad || a.name.localeCompare(b.name, 'de'));
  }, [alle, grad, schule, klasse, suche]);

  const z = gewaehlt ? alle?.find((x) => x.id === gewaehlt) : undefined;
  useEffect(() => setMeldung(''), [gewaehlt]);

  async function kopieren() {
    if (!z) return;
    setLaeuft(true);
    setMeldung('');
    try {
      const k = zauberKarte(z);
      const card = await api.speichern(p.welt, { ordner: ORDNER_ZAUBER, meta: k.meta, text: k.text });
      setMeldung(`„${card.meta.titel}“ als Karte angelegt.`);
      p.onAngelegt?.(card.meta.titel, true);
    } catch (e) {
      setMeldung(fehlerText(e));
    } finally {
      setLaeuft(false);
    }
  }

  let letzterGrad = -1;
  return (
    <>
      <div className="bib-filter">
        <input type="search" autoFocus placeholder="Zauber suchen (deutsch oder englisch) …" value={suche} onChange={(e) => setSuche(e.target.value)} />
        <select value={grad} onChange={(e) => setGrad(Number(e.target.value))} title="Grad">
          <option value={-1}>Jeder Grad</option>
          {Array.from({ length: 10 }, (_, g) => (
            <option key={g} value={g}>
              {g === 0 ? 'Zaubertricks' : `${g}. Grad`}
            </option>
          ))}
        </select>
        <select value={schule} onChange={(e) => setSchule(e.target.value as Schule | '')} title="Schule">
          <option value="">Jede Schule</option>
          {(Object.keys(SCHULEN) as Schule[]).map((s) => (
            <option key={s} value={s}>
              {SCHULEN[s]}
            </option>
          ))}
        </select>
        <select value={klasse} onChange={(e) => setKlasse(e.target.value as ZauberKlasse | '')} title="Klasse">
          <option value="">Jede Klasse</option>
          {(Object.keys(ZAUBER_KLASSEN) as ZauberKlasse[]).map((k) => (
            <option key={k} value={k}>
              {ZAUBER_KLASSEN[k]}
            </option>
          ))}
        </select>
      </div>
      {fehler && <p className="fehler">{fehler}</p>}
      <div className="dialog-teilung">
        <div className="dialog-liste bib-liste">
          {!alle && !fehler && <p className="leise">Lade …</p>}
          {alle && <div className="dialog-gruppe">{treffer.length} Zauber</div>}
          {treffer.slice(0, 400).map((x) => {
            const kopf = x.grad !== letzterGrad;
            letzterGrad = x.grad;
            return (
              <div key={x.id}>
                {kopf && <div className="dialog-gruppe">{x.grad === 0 ? 'Zaubertricks' : `${x.grad}. Grad`}</div>}
                <button className={'dialog-eintrag' + (x.id === gewaehlt ? ' aktiv' : '')} onClick={() => setGewaehlt(x.id)} title={`${x.en} – ${zauberKurz(x)}`}>
                  <span className="icon">✨</span>
                  {x.name}
                  <span className="bib-preis">
                    {x.konzentration ? 'K ' : ''}
                    {x.ritual ? 'R ' : ''}
                    {SCHULEN[x.schule]}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
        <div className="dialog-vorschau bib-detail">
          {!z && <p className="leise">Zauber links wählen.</p>}
          {z && (
            <>
              <h3>
                {z.name}
                <span className="bib-en">{z.en}</span>
              </h3>
              <p className="bib-art">{zauberArt(z)}</p>
              <table className="bib-werte">
                <tbody>
                  {zauberWerte(z)
                    .filter(([k]) => k !== 'Grad' && k !== 'Schule')
                    .map(([k, w]) => (
                      <tr key={k}>
                        <th>{k}</th>
                        <td>{w}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
              <div className="bib-text" dangerouslySetInnerHTML={{ __html: html(z.text) }} />
            </>
          )}
        </div>
      </div>
      <div className="bib-fuss">
        {p.onZauber && (
          <button
            className="primaer"
            disabled={!z}
            onClick={() => {
              if (!z) return;
              p.onZauber!(z);
              setMeldung(`„${z.name}“ steht jetzt im Bogen.`);
            }}
          >
            ➕ In den Bogen
          </button>
        )}
        {p.dm && (
          <button className={p.onZauber ? '' : 'primaer'} disabled={!z || laeuft} onClick={kopieren} title="Eigene Kopie als Karte (Überlieferung › Zauber), frei bearbeitbar">
            📄 Als Karte kopieren (Homebrew)
          </button>
        )}
        {meldung && <span className="bib-meldung">{meldung}</span>}
      </div>
    </>
  );
}
