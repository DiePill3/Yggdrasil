// Auswahl-Dialog der Bibliothek (P13): Standard-Gegenstände suchen, filtern, ansehen und als Karte anlegen.
// Spieler legen immer für die eigene Figur an (der Server prüft das), die Spielleitung wählt optional einen Besitzer.
import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { api } from '../api';
import type { BibEinstellung } from '../api';
import type { Dokument, Spieler } from '../types';
import type { BibGegenstand, GegKategorie, Seltenheit } from '../bibliothek';
import { KATEGORIEN, SELTENHEIT_NAMEN, bibTrifft, istGewoehnlich, ladeGegenstaende } from '../bibliothek';
import { ausfuehrung, preisVon } from '../bibliothek/gegenstandKarte.mjs';
import { SRD_HINWEIS, SRD_QUELLE } from '../bibliothek/quelle';
import type { BibZauber } from '../bibliothek';
import { MonsterBereich, ZauberBereich } from './BestiariumBereich';
import '../styles/bibliothek.css';
import { useDialog } from './Dialog';

/** Besitzer-Vorgabe der Spielleitung: Spieler-ID, Kartenname oder keiner */
export type BibBesitzer = { spieler?: string; besitzer?: string };

interface Props {
  welt: string;
  rolle: 'dm' | 'spieler';
  /** Spielleitung: vorgewählter Besitzer (z. B. aus einem Bogen heraus) */
  vorgabe?: BibBesitzer & { name?: string };
  /** Spielleitung: Spieler und Bögen zur Auswahl als Besitzer */
  spieler?: Spieler[];
  boegen?: Dokument[];
  onAngelegt?: (titel: string, neu: boolean) => void;
  onSchliessen: () => void;
  /** Bereich beim Öffnen (P8); Spieler sehen keine Monster */
  bereich?: BibBereich;
  /** Aus dem 5e-Bogen: Zauber dort eintragen (P8) */
  onZauber?: (z: BibZauber) => void;
}

export type BibBereich = 'gegenstaende' | 'monster' | 'zauber';
const BEREICHE: { id: BibBereich; label: string }[] = [
  { id: 'gegenstaende', label: '🎒 Gegenstände' },
  { id: 'monster', label: '🐉 Monster' },
  { id: 'zauber', label: '✨ Zauber' },
];

/** Rahmen des Dialogs mit Reitern für die Bereiche (P8); Gegenstände bleiben wie in P13 */
export default function BibliothekDialog(p: Props) {
  const dialogRef = useDialog(p.onSchliessen);
  const dm = p.rolle === 'dm';
  const [bereich, setBereich] = useState<BibBereich>(p.bereich && (dm || p.bereich !== 'monster') ? p.bereich : 'gegenstaende');
  if (bereich === 'gegenstaende') return <GegenstaendeDialog {...p} reiter={<Reiter dm={dm} bereich={bereich} setBereich={setBereich} />} />;
  return createPortal(
    <div className="dialog-hintergrund" onClick={p.onSchliessen}>
      <div ref={dialogRef} className="dialog breit bib-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-kopf">
          <h2>📚 Bibliothek</h2>
          <Reiter dm={dm} bereich={bereich} setBereich={setBereich} />
          <button onClick={p.onSchliessen} title="Schließen">
            ✕
          </button>
        </div>
        {bereich === 'monster' ? (
          <MonsterBereich welt={p.welt} dm={dm} onAngelegt={p.onAngelegt} />
        ) : (
          <ZauberBereich welt={p.welt} dm={dm} onAngelegt={p.onAngelegt} onZauber={p.onZauber} />
        )}
        <p className="bib-quelle">
          {SRD_QUELLE} {SRD_HINWEIS}
        </p>
      </div>
    </div>,
    document.body,
  );
}

function Reiter({ dm, bereich, setBereich }: { dm: boolean; bereich: BibBereich; setBereich: (b: BibBereich) => void }) {
  return (
    <div className="bib-reiter" role="tablist">
      {BEREICHE.filter((b) => dm || b.id !== 'monster').map((b) => (
        <button key={b.id} role="tab" aria-selected={b.id === bereich} className={b.id === bereich ? 'aktiv' : ''} onClick={() => setBereich(b.id)}>
          {b.label}
        </button>
      ))}
    </div>
  );
}

const PREISSTUFEN: { label: string; max: number }[] = [
  { label: 'bis 1 GM', max: 100 },
  { label: 'bis 10 GM', max: 1000 },
  { label: 'bis 100 GM', max: 10000 },
  { label: 'bis 1.000 GM', max: 100000 },
  { label: 'bis 10.000 GM', max: 1000000 },
];

const ICON: Record<GegKategorie, string> = {
  waffe: '⚔️',
  ruestung: '🛡️',
  ausruestung: '🎒',
  werkzeug: '🔧',
  reittier: '🐎',
  fahrzeug: '🛶',
  paket: '📦',
  magisch: '✨',
};

const html = (md: string) => DOMPurify.sanitize(marked.parse(md, { async: false }) as string);

function GegenstaendeDialog(p: Props & { reiter: ReactNode }) {
  const dialogRef = useDialog(p.onSchliessen);
  const [alle, setAlle] = useState<BibGegenstand[] | null>(null);
  const [fehler, setFehler] = useState('');
  const [suche, setSuche] = useState('');
  const [kategorie, setKategorie] = useState<GegKategorie | ''>('');
  const [seltenheit, setSeltenheit] = useState<Seltenheit | ''>('');
  const [preisMax, setPreisMax] = useState(0);
  const [gewaehlt, setGewaehlt] = useState<string>('');
  const [variante, setVariante] = useState('');
  const [basis, setBasis] = useState('');
  const [anzahl, setAnzahl] = useState(1);
  const [besitzer, setBesitzer] = useState(() => besitzerSchluessel(p.vorgabe));
  const [einstellung, setEinstellung] = useState<BibEinstellung>({ nurGewoehnlich: false });
  const [meldung, setMeldung] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  const dm = p.rolle === 'dm';

  useEffect(() => {
    ladeGegenstaende().then(setAlle, (e) => setFehler(String(e)));
    api.bibEinstellung(p.welt).then(setEinstellung, () => {});
  }, [p.welt]);

  const nachId = useMemo(() => new Map((alle ?? []).map((g) => [g.id, g])), [alle]);
  const treffer = useMemo(() => {
    if (!alle) return [];
    return alle.filter((g) => {
      if (kategorie && g.kategorie !== kategorie) return false;
      if (seltenheit && g.seltenheit !== seltenheit && !(g.varianten ?? []).some((v) => v.seltenheit === seltenheit)) return false;
      if (preisMax) {
        const kp = preisVon(g).kp;
        if (kp === null || kp > preisMax) return false;
      }
      return bibTrifft(g, suche);
    });
  }, [alle, kategorie, seltenheit, preisMax, suche]);

  const eintrag = gewaehlt ? nachId.get(gewaehlt) : undefined;
  useEffect(() => {
    setVariante(eintrag?.varianten?.[0]?.id ?? '');
    setBasis(eintrag?.basis?.length === 1 ? eintrag.basis[0] : '');
    setAnzahl(1);
    setMeldung('');
  }, [eintrag]);

  const g = eintrag ? ausfuehrung(eintrag, variante) : undefined;
  const basisEintrag = basis ? (nachId.get(basis) ?? null) : null;
  const preis = g ? preisVon(g, basisEintrag) : null;
  const gesperrt = !!eintrag && !dm && einstellung.nurGewoehnlich && !istGewoehnlich(eintrag, variante);
  const basisFehlt = !!eintrag?.basis?.length && !basis;

  async function anlegen() {
    if (!eintrag) return;
    setLaeuft(true);
    setMeldung('');
    try {
      const ziel = dm ? besitzerAusSchluessel(besitzer) : {};
      const r = await api.bibAnlegen(p.welt, { id: eintrag.id, variante: variante || undefined, basis: basis || undefined, anzahl, ...ziel });
      const anz = (r.card.meta.eigenschaften ?? []).find((e) => e.name === 'Anzahl')?.wert;
      setMeldung(r.neu ? `„${r.card.meta.titel}“ angelegt.` : `„${r.card.meta.titel}“: Anzahl jetzt ${anz}.`);
      p.onAngelegt?.(r.card.meta.titel, r.neu);
    } catch (e) {
      setMeldung(e instanceof Error ? e.message : String(e));
    } finally {
      setLaeuft(false);
    }
  }

  async function nurGewoehnlichSetzen(an: boolean) {
    try {
      setEinstellung(await api.bibEinstellungSpeichern(p.welt, { nurGewoehnlich: an }));
    } catch (e) {
      setMeldung(e instanceof Error ? e.message : String(e));
    }
  }

  const basisListe = (eintrag?.basis ?? []).map((id) => nachId.get(id)).filter((x): x is BibGegenstand => !!x);

  // Portal: der Dialog öffnet sich auch aus dem 5e-Bogen heraus und soll dessen Stile nicht erben
  return createPortal(
    <div className="dialog-hintergrund" onClick={p.onSchliessen}>
      <div ref={dialogRef} className="dialog breit bib-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-kopf">
          <h2>📚 Bibliothek</h2>
          {p.reiter}
          <button onClick={p.onSchliessen} title="Schließen">
            ✕
          </button>
        </div>
        <div className="bib-filter">
          <input
            type="search"
            autoFocus
            placeholder="Suchen (deutsch oder englisch) …"
            value={suche}
            onChange={(e) => setSuche(e.target.value)}
          />
          <select value={kategorie} onChange={(e) => setKategorie(e.target.value as GegKategorie | '')} title="Kategorie">
            <option value="">Alle Kategorien</option>
            {Object.entries(KATEGORIEN).map(([k, l]) => (
              <option key={k} value={k}>
                {ICON[k as GegKategorie]} {l}
              </option>
            ))}
          </select>
          <select value={seltenheit} onChange={(e) => setSeltenheit(e.target.value as Seltenheit | '')} title="Seltenheit">
            <option value="">Jede Seltenheit</option>
            {(Object.keys(SELTENHEIT_NAMEN) as Seltenheit[])
              .filter((s) => s !== 'variiert')
              .map((s) => (
                <option key={s} value={s}>
                  {SELTENHEIT_NAMEN[s]}
                </option>
              ))}
          </select>
          <select value={preisMax} onChange={(e) => setPreisMax(Number(e.target.value))} title="Preis">
            <option value={0}>Jeder Preis</option>
            {PREISSTUFEN.map((s) => (
              <option key={s.max} value={s.max}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
        {fehler && <p className="fehler">{fehler}</p>}
        <div className="dialog-teilung">
          <div className="dialog-liste bib-liste">
            {!alle && !fehler && <p className="leise">Lade …</p>}
            {alle && <div className="dialog-gruppe">{treffer.length} Gegenstände</div>}
            {treffer.slice(0, 400).map((x) => (
              <button
                key={x.id}
                className={'dialog-eintrag' + (x.id === gewaehlt ? ' aktiv' : '')}
                onClick={() => setGewaehlt(x.id)}
                title={x.en}
              >
                <span className="icon">{ICON[x.kategorie]}</span>
                {x.name}
                <span className="bib-preis">{preisVon(x).text}</span>
              </button>
            ))}
          </div>
          <div className="dialog-vorschau bib-detail">
            {!g && <p className="leise">Gegenstand links wählen.</p>}
            {g && eintrag && (
              <>
                <h3>
                  {basisEintrag ? `${g.name} (${basisEintrag.name})` : g.name}
                  <span className="bib-en">{g.en}</span>
                </h3>
                <p className="bib-art">
                  {g.art} · <span className={'bib-selten s-' + g.seltenheit.replace(' ', '-')}>{SELTENHEIT_NAMEN[g.seltenheit]}</span>
                  {g.einstimmung ? ` · Einstimmung ${g.einstimmung === 'ja' ? 'erforderlich' : g.einstimmung}` : ''}
                </p>
                {!!eintrag.varianten?.length && (
                  <label className="bib-wahl">
                    Ausführung
                    <select value={variante} onChange={(e) => setVariante(e.target.value)}>
                      {eintrag.varianten.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                          {v.seltenheit ? ` (${SELTENHEIT_NAMEN[v.seltenheit]})` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {basisListe.length > 0 && (
                  <label className="bib-wahl">
                    Grundgegenstand
                    <select value={basis} onChange={(e) => setBasis(e.target.value)}>
                      <option value="">– wählen –</option>
                      {basisListe.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <table className="bib-werte">
                  <tbody>
                    {preis?.text && (
                      <tr>
                        <th>Preis</th>
                        <td>
                          {preis.text}
                          {preis.richtwert ? ' (Richtwert nach Seltenheit)' : ''}
                        </td>
                      </tr>
                    )}
                    {(basisEintrag?.gewicht ?? g.gewicht) ? (
                      <tr>
                        <th>Gewicht</th>
                        <td>{String(basisEintrag?.gewicht ?? g.gewicht).replace('.', ',')} Pfd.</td>
                      </tr>
                    ) : null}
                    {Object.entries({ ...(basisEintrag?.werte ?? {}), ...(g.werte ?? {}) }).map(([k, w]) => (
                      <tr key={k}>
                        <th>{k}</th>
                        <td>{w}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="bib-text" dangerouslySetInnerHTML={{ __html: html(g.text) }} />
              </>
            )}
          </div>
        </div>
        <div className="bib-fuss">
          {dm && (
            <label title="Ohne Besitzer entsteht eine freie Karte, z. B. Beute">
              Für
              <select value={besitzer} onChange={(e) => setBesitzer(e.target.value)}>
                <option value="">– niemanden (freie Beute) –</option>
                {p.vorgabe?.name && !(p.vorgabe.spieler && p.spieler?.some((s) => s.id === p.vorgabe!.spieler)) && (
                  <option value={besitzerSchluessel(p.vorgabe)}>{p.vorgabe.name}</option>
                )}
                {(p.spieler ?? []).map((s) => (
                  <option key={s.id} value={'s:' + s.id} disabled={!s.charakter}>
                    👤 {s.name}
                    {s.charakter ? '' : ' (ohne Charakter)'}
                  </option>
                ))}
                {(p.boegen ?? [])
                  .filter((b) => besitzerSchluessel({ besitzer: bogenName(b) }) !== besitzerSchluessel(p.vorgabe))
                  .map((b) => (
                    <option key={b.id} value={'b:' + bogenName(b)}>
                      🧙 {b.titel}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {!dm && <span className="leise">Für deine Figur</span>}
          <label>
            Anzahl
            <input type="number" min={1} max={999} value={anzahl} onChange={(e) => setAnzahl(Math.max(1, Number(e.target.value) || 1))} />
          </label>
          <button className="primaer" disabled={!eintrag || laeuft || gesperrt || basisFehlt} onClick={anlegen}>
            {dm ? 'Als Karte anlegen' : 'Ins Inventar nehmen'}
          </button>
          {gesperrt && <span className="bib-hinweis">Nur die Spielleitung vergibt nicht-gewöhnliche Gegenstände.</span>}
          {basisFehlt && <span className="bib-hinweis">Grundgegenstand wählen.</span>}
          {meldung && <span className="bib-meldung">{meldung}</span>}
          <span style={{ flex: 1 }} />
          {dm && (
            <label className="bib-einstellung">
              <input type="checkbox" checked={einstellung.nurGewoehnlich} onChange={(e) => nurGewoehnlichSetzen(e.target.checked)} />
              Spieler dürfen nur gewöhnliche Gegenstände selbst nehmen
            </label>
          )}
        </div>
        <p className="bib-quelle">
          {SRD_QUELLE} {SRD_HINWEIS}
        </p>
      </div>
    </div>,
    document.body,
  );
}

const bogenName = (b: Dokument) => {
  const k = b.daten && typeof b.daten === 'object' ? (b.daten as { karte?: unknown }).karte : '';
  return typeof k === 'string' && k.trim() ? k.trim() : b.titel;
};
function besitzerSchluessel(v?: BibBesitzer): string {
  if (v?.spieler) return 's:' + v.spieler;
  if (v?.besitzer) return 'b:' + v.besitzer;
  return '';
}
function besitzerAusSchluessel(s: string): BibBesitzer {
  if (s.startsWith('s:')) return { spieler: s.slice(2) };
  if (s.startsWith('b:')) return { besitzer: s.slice(2) };
  return {};
}
