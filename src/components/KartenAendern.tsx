// Mehrere Karten gemeinsam ändern (P30): Änderung wählen, Vorschau je Karte, ausführen, Ergebnis je Karte. Vorschau und Server
// rechnen mit derselben Datei (massenaenderung.mjs). Der Server bekommt zu jeder Karte den Stand aus der Vorschau und lässt sie
// unverändert, wenn dort inzwischen etwas anderes steht.
import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import type { Card, EigenschaftArt, Meta } from '../types';
import { EIGENSCHAFT_ARTEN, typInfo } from '../types';
import { api } from '../api';
import type { Aenderung, AenderungErgebnis } from '../massenaenderung.mjs';
import { aenderungAnwenden, aenderungPruefen, feldStand } from '../massenaenderung.mjs';
import { eigVon, eigenschaftNamen } from '../tabelle';
import { fuerSpielerVerborgen } from '../sichtbarkeit.mjs';
import { useDialog } from './Dialog';

interface Props {
  welt: string;
  typ: string;
  karten: Card[];
  alleDesTyps: Card[];
  cards: Card[];
  onVerlauf: (c: Card) => void;
  onGeaendert: (umbenannt: Map<string, string>) => Promise<void>;
  onSchliessen: () => void;
}

const ARTEN: Record<Aenderung['art'], string> = {
  eigenschaft: 'Eigenschaft setzen',
  'eigenschaft-leeren': 'Eigenschaft leeren',
  'tag-dazu': 'Tag hinzufügen',
  'tag-weg': 'Tag entfernen',
  untertyp: 'Untertyp setzen',
  verborgen: 'Sichtbarkeit für Spieler',
};
/** Höchstens so viele Karten je Anfrage (server/massenaenderung.mjs) */
const PAKET = 100;
const VORSCHAU_MAX = 200;

const mehrzahl = (n: number) => (n === 1 ? '1 Karte' : `${n} Karten`);
const texte = (w: unknown) => (Array.isArray(w) ? w.join(', ') : String(w ?? ''));

/** Die betroffene Stelle zum Lesen */
function lesbar(meta: Meta, a: Aenderung): string {
  if (a.art === 'eigenschaft' || a.art === 'eigenschaft-leeren') return texte(eigVon({ meta } as Card, a.name)?.wert) || '(leer)';
  if (a.art === 'tag-dazu' || a.art === 'tag-weg') return (meta.tags ?? []).join(', ') || '(keine Tags)';
  if (a.art === 'untertyp') return meta.untertyp || '(leer)';
  return meta.verborgen ? 'verborgen' : 'nicht verborgen';
}

export default function KartenAendern(p: Props) {
  const [lauf, setLauf] = useState<{ fertig: number; gesamt: number } | null>(null);
  const [ergebnis, setErgebnis] = useState<{ liste: AenderungErgebnis[]; titel: Map<string, string> } | null>(null);
  const zu = () => !lauf && p.onSchliessen();
  const dialogRef = useDialog(zu, 'Karten gemeinsam ändern');

  const [art, setArt] = useState<Aenderung['art']>('eigenschaft');
  const [name, setName] = useState('');
  const [neueArt, setNeueArt] = useState<EigenschaftArt>('text');
  const [wert, setWert] = useState('');
  const [tag, setTag] = useState('');
  const [untertyp, setUntertyp] = useState('');
  const [verborgen, setVerborgen] = useState(true);

  const namen = useMemo(() => eigenschaftNamen(p.alleDesTyps), [p.alleDesTyps]);
  const tags = useMemo(() => [...new Set((art === 'tag-weg' ? p.karten : p.cards).flatMap((c) => c.meta.tags ?? []))].sort((a, b) => a.localeCompare(b, 'de')), [art, p.karten, p.cards]);
  /** Vorhandene Eigenschaft dieses Namens: gibt Art und Auswahlmöglichkeiten vor */
  const vorbild = useMemo(() => {
    const alle = p.alleDesTyps.map((c) => (name.trim() ? eigVon(c, name) : undefined)).filter((e) => !!e);
    return alle.find((e) => e.optionen?.length) ?? alle[0];
  }, [p.alleDesTyps, name]);
  const eig: EigenschaftArt = vorbild?.art ?? neueArt;

  const { aenderung, hinweis } = useMemo((): { aenderung?: Aenderung; hinweis?: string } => {
    const roh =
      art === 'eigenschaft'
        ? { art, name: vorbild?.name ?? name, wert, eig, optionen: vorbild?.optionen, verweisTyp: vorbild?.verweisTyp || undefined }
        : art === 'eigenschaft-leeren'
          ? { art, name }
          : art === 'untertyp'
            ? { art, wert: untertyp }
            : art === 'verborgen'
              ? { art, wert: verborgen }
              : { art, tag };
    try {
      return { aenderung: aenderungPruefen(roh) };
    } catch (err) {
      return { hinweis: (err as Error).message };
    }
  }, [art, name, wert, eig, vorbild, untertyp, verborgen, tag]);

  const vorschau = useMemo(
    () => (aenderung ? p.karten.flatMap((c) => { const neu = aenderungAnwenden(c.meta, aenderung); return neu ? [{ c, neu }] : []; }) : []),
    [aenderung, p.karten],
  );
  const wirdSichtbar = vorschau.filter(({ c, neu }) => fuerSpielerVerborgen(c.meta) && !fuerSpielerVerborgen(neu));

  const ausfuehren = async (e: FormEvent) => {
    e.preventDefault();
    if (!aenderung || !vorschau.length || lauf) return;
    const auftrag = vorschau.map(({ c }) => ({ id: c.id, stand: feldStand(c.meta, aenderung) }));
    const titel = new Map(vorschau.map(({ c }) => [c.id, c.meta.titel]));
    const liste: AenderungErgebnis[] = [];
    for (let i = 0; i < auftrag.length; i += PAKET) {
      setLauf({ fertig: i, gesamt: auftrag.length });
      const paket = auftrag.slice(i, i + PAKET);
      try {
        liste.push(...(await api.kartenAendern(p.welt, aenderung, paket)).ergebnisse);
      } catch (err) {
        const grund = err instanceof Error ? err.message : String(err);
        // Bei diesem Paket ist offen, was noch ankam; danach nicht weitermachen
        liste.push(...paket.map((k) => ({ id: k.id, status: 'fehler' as const, grund: `Keine Bestätigung vom Server: ${grund}` })));
        liste.push(...auftrag.slice(i + PAKET).map((k) => ({ id: k.id, status: 'fehler' as const, grund: 'Nicht mehr versucht.' })));
        break;
      }
    }
    await p.onGeaendert(new Map(liste.flatMap((r) => (r.neu && r.neu !== r.id ? [[r.id, r.neu] as const] : []))));
    setErgebnis({ liste, titel });
    setLauf(null);
  };

  const zahl = (s: AenderungErgebnis['status']) => ergebnis!.liste.filter((r) => r.status === s).length;

  return (
    <div className="dialog-hintergrund" onMouseDown={(e) => e.target === e.currentTarget && zu()}>
      <div ref={dialogRef} className="dialog kt-dialog">
        <div className="dialog-kopf">
          <h2>{ergebnis ? 'Ergebnis' : `${mehrzahl(p.karten.length)} gemeinsam ändern`}</h2>
          <button type="button" onClick={zu} disabled={!!lauf} title="Schließen (Esc)" aria-label="Schließen">
            ✕
          </button>
        </div>
        {ergebnis ? (
          <>
            <p role="status">
              <b>{mehrzahl(zahl('geaendert'))} geändert.</b>
              {zahl('gleich') > 0 && ` ${zahl('gleich')} waren schon so.`}
              {zahl('konflikt') > 0 && ` ${zahl('konflikt')} nicht geändert, weil jemand anderes schneller war.`}
              {zahl('fehler') > 0 && ` ${zahl('fehler')} mit Fehler.`}
            </p>
            <ul className="kt-ergebnis">
              {[...ergebnis.liste]
                .sort((a, b) => Number(a.status === 'geaendert') - Number(b.status === 'geaendert'))
                .slice(0, VORSCHAU_MAX)
                .map((r) => {
                  const c = p.cards.find((x) => x.id === (r.neu ?? r.id));
                  return (
                    <li key={r.id} className={r.status}>
                      <span>
                        {{ geaendert: '✓', gleich: '=', konflikt: '⚠', fehler: '✕' }[r.status]} {ergebnis.titel.get(r.id) ?? r.id}
                      </span>
                      {r.grund && <small>{r.grund}</small>}
                      {r.status === 'geaendert' && c && (
                        <button type="button" className="mini" onClick={() => p.onVerlauf(c)} title="Versionsverlauf: vorige Fassung ansehen und zurückholen">
                          🕘 Verlauf
                        </button>
                      )}
                    </li>
                  );
                })}
            </ul>
            <p className="leise">Die vorige Fassung jeder geänderten Karte steht in ihrem Verlauf und lässt sich dort zurückholen.</p>
            <div className="knoepfe">
              <button type="button" className="primaer" onClick={p.onSchliessen}>
                Fertig
              </button>
              {zahl('konflikt') + zahl('fehler') > 0 && (
                <button type="button" onClick={() => setErgebnis(null)}>
                  Neuen Stand ansehen
                </button>
              )}
            </div>
          </>
        ) : (
          <form onSubmit={ausfuehren}>
            <fieldset disabled={!!lauf} className="kt-form">
              <label>
                Was ändern?
                <select autoFocus value={art} onChange={(e) => setArt(e.target.value as Aenderung['art'])}>
                  {Object.entries(ARTEN).map(([k, t]) => (
                    <option key={k} value={k}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              {(art === 'eigenschaft' || art === 'eigenschaft-leeren') && (
                <label>
                  Eigenschaft
                  <input list="kt-namen" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name, z. B. Status" />
                  <datalist id="kt-namen">
                    {namen.map((n) => (
                      <option key={n} value={n} />
                    ))}
                  </datalist>
                </label>
              )}
              {art === 'eigenschaft' && !vorbild && name.trim() && (
                <label>
                  Art der neuen Eigenschaft
                  <select value={neueArt} onChange={(e) => setNeueArt(e.target.value as EigenschaftArt)}>
                    {Object.entries(EIGENSCHAFT_ARTEN)
                      .filter(([k]) => k !== 'auswahl')
                      .map(([k, t]) => (
                        <option key={k} value={k}>
                          {t.label}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              {art === 'eigenschaft' && (
                <label>
                  Neuer Wert
                  {eig === 'auswahl' && vorbild?.optionen?.length ? (
                    <select value={wert} onChange={(e) => setWert(e.target.value)}>
                      <option value="">– wählen –</option>
                      {vorbild.optionen.map((o) => (
                        <option key={o}>{o}</option>
                      ))}
                    </select>
                  ) : (
                    <input type={eig === 'zahl' ? 'number' : 'text'} step="any" list={eig === 'verweis' ? 'kt-karten' : undefined} value={wert} onChange={(e) => setWert(e.target.value)} placeholder={eig === 'verweis' ? 'Name(n), mit Komma getrennt' : ''} />
                  )}
                  {eig === 'verweis' && (
                    <datalist id="kt-karten">
                      {p.cards
                        .filter((c) => !vorbild?.verweisTyp || c.meta.typ === vorbild.verweisTyp)
                        .map((c) => (
                          <option key={c.id} value={c.meta.titel} />
                        ))}
                    </datalist>
                  )}
                </label>
              )}
              {(art === 'tag-dazu' || art === 'tag-weg') && (
                <label>
                  Tag
                  <input list="kt-tags" value={tag} onChange={(e) => setTag(e.target.value)} />
                  <datalist id="kt-tags">
                    {tags.map((t) => (
                      <option key={t} value={t} />
                    ))}
                  </datalist>
                </label>
              )}
              {art === 'untertyp' && (
                <label>
                  Untertyp <small>(leer lassen, um ihn zu entfernen)</small>
                  <input list="kt-untertypen" value={untertyp} onChange={(e) => setUntertyp(e.target.value)} />
                  <datalist id="kt-untertypen">
                    {typInfo(p.typ).untertypen.map((u) => (
                      <option key={u} value={u} />
                    ))}
                  </datalist>
                </label>
              )}
              {art === 'verborgen' && (
                <label>
                  Für Spieler
                  <select value={verborgen ? 'nein' : 'ja'} onChange={(e) => setVerborgen(e.target.value === 'nein')}>
                    <option value="nein">verbergen</option>
                    <option value="ja">nicht mehr verbergen</option>
                  </select>
                </label>
              )}
            </fieldset>

            <p className="kt-vorschau-zahl" role="status">
              {aenderung ? (
                <>
                  <b>{vorschau.length === 1 ? '1 Karte wird geändert' : `${vorschau.length} Karten werden geändert`}</b>
                  {p.karten.length > vorschau.length && `, ${p.karten.length - vorschau.length} ${p.karten.length - vorschau.length === 1 ? 'ist' : 'sind'} schon so`}
                </>
              ) : (
                <span className="leise">{hinweis}.</span>
              )}
            </p>
            {wirdSichtbar.length > 0 && (
              <p className="kt-warnung">
                ⚠ {mehrzahl(wirdSichtbar.length)} {wirdSichtbar.length === 1 ? 'wird' : 'werden'} dadurch für Spieler sichtbar.
              </p>
            )}
            {aenderung && vorschau.length > 0 && (
              <div className="kt-vorschau">
                <table>
                  <thead>
                    <tr>
                      <th>Karte</th>
                      <th>Jetzt</th>
                      <th>Danach</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vorschau.slice(0, VORSCHAU_MAX).map(({ c, neu }) => (
                      <tr key={c.id}>
                        <th scope="row">{c.meta.titel}</th>
                        <td>{lesbar(c.meta, aenderung)}</td>
                        <td>{lesbar(neu, aenderung)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {vorschau.length > VORSCHAU_MAX && <p className="leise">… und {vorschau.length - VORSCHAU_MAX} weitere</p>}
              </div>
            )}
            {lauf && <progress className="kt-lauf" value={lauf.fertig} max={lauf.gesamt} aria-label="Fortschritt" />}
            <div className="knoepfe">
              <button type="submit" className="primaer" disabled={!aenderung || !vorschau.length || !!lauf}>
                {lauf ? `${lauf.fertig} von ${lauf.gesamt} …` : vorschau.length ? `${mehrzahl(vorschau.length)} ändern` : 'Ändern'}
              </button>
              <button type="button" onClick={zu} disabled={!!lauf}>
                Abbrechen
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
