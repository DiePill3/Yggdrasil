// Spieler einer Welt verwalten (nur Spielleitung): anlegen, Einladungslink kopieren, Charakter zuordnen, entfernen.
import { Suspense, lazy, useEffect, useState } from 'react';
import type { Spieler, Welt } from '../types';
import { DOK_ARTEN } from '../types';
import { api, internetApi } from '../api';
import { einladungsLink, spielHref } from '../spiel';
import '../styles/spieler.css';

// Assistent „Übers Internet spielen“ (P18) – nur nachladen, wenn ihn jemand öffnet
const InternetAssistent = lazy(() => import('./InternetAssistent'));

/** Wählbare Gültigkeit der Einladungslinks (Tage, 0 = unbegrenzt) */
const GUELTIG = [
  { tage: 0, text: 'unbegrenzt' },
  { tage: 1, text: '1 Tag' },
  { tage: 7, text: '7 Tage' },
  { tage: 30, text: '30 Tage' },
];
const datum = (ms: number) => new Date(ms).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

interface Props {
  welt: string;
  daten: Welt;
  onSchliessen: () => void;
  onFehler: (e: unknown) => void;
}

async function inZwischenablage(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false; // z. B. über http im Netz: dann bleibt der Link zum Markieren stehen
  }
}

export default function SpielerDialog({ welt, daten, onSchliessen, onFehler }: Props) {
  const [liste, setListe] = useState<Spieler[] | null>(null);
  const [namen, setNamen] = useState<Record<string, string>>({});
  const [neu, setNeu] = useState('');
  const [link, setLink] = useState<{ id: string; kopiert: boolean } | null>(null);
  const [schutz, setSchutz] = useState(true);
  const [laeuft, setLaeuft] = useState(false);
  // P18: Einladungsadresse von außen (Tunnel/Tailscale) und ob Yggdrasil gerade öffentlich ist
  const [basis, setBasis] = useState('');
  const [oeffentlich, setOeffentlich] = useState(false);
  const [neuTage, setNeuTage] = useState<number | null>(null);
  const [assistent, setAssistent] = useState(false);
  const linkVon = (s: Spieler) => einladungsLink(welt, s.schluessel, basis);

  useEffect(() => {
    api.spieler(welt).then(setListe, (e) => {
      onFehler(e);
      setListe([]);
    });
    api.zugang().then((z) => setSchutz(z.schutz), () => {});
    internetApi.stand().then(
      (s) => {
        setBasis(s.einladungsBasis);
        setOeffentlich(s.tunnel.laeuft);
      },
      () => {},
    );
  }, [welt, assistent]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const taste = (e: KeyboardEvent) => e.key === 'Escape' && onSchliessen();
    window.addEventListener('keydown', taste);
    return () => window.removeEventListener('keydown', taste);
  }, [onSchliessen]);

  const charaktere = daten.cards
    .filter((c) => c.meta.typ === 'charakter' || liste?.some((s) => s.charakter === c.id))
    .sort((a, b) => a.meta.titel.localeCompare(b.meta.titel, 'de'));
  const boegen = daten.dokumente
    .filter((d) => d.art === 'charakterbogen5e')
    .sort((a, b) => a.titel.localeCompare(b.titel, 'de'));
  const bekannt = (id: string) => daten.cards.some((c) => c.id === id) || daten.dokumente.some((d) => d.id === id);

  async function speichern(s: Partial<Spieler> & { name: string; neuerSchluessel?: boolean; linkTage?: number | null }) {
    setLaeuft(true);
    try {
      const gespeichert = await api.spielerSpeichern(welt, s);
      setListe((l) => {
        const alt = l ?? [];
        return alt.some((x) => x.id === gespeichert.id) ? alt.map((x) => (x.id === gespeichert.id ? gespeichert : x)) : [...alt, gespeichert];
      });
      return gespeichert;
    } catch (e) {
      onFehler(e);
      return null;
    } finally {
      setLaeuft(false);
    }
  }

  async function anlegen(e: React.FormEvent) {
    e.preventDefault();
    if (!neu.trim()) return;
    // Über den Tunnel (öffentlich) bekommen neue Links standardmäßig 7 Tage Gültigkeit
    const tage = neuTage ?? (oeffentlich ? 7 : 0);
    const s = await speichern({ name: neu.trim(), linkTage: tage || null });
    if (s) {
      setNeu('');
      setLink({ id: s.id, kopiert: await inZwischenablage(linkVon(s)) });
    }
  }

  async function umbenennen(s: Spieler) {
    const name = (namen[s.id] ?? s.name).trim();
    setNamen(({ [s.id]: _weg, ...rest }) => rest);
    if (name && name !== s.name) await speichern({ ...s, name });
  }

  async function neuerLink(s: Spieler) {
    if (!confirm(`Neuen Einladungslink für „${s.name}“ erzeugen? Der alte Link gilt dann nicht mehr und ${s.name} wird abgemeldet.`)) return;
    const g = await speichern({ ...s, neuerSchluessel: true });
    if (g) setLink({ id: g.id, kopiert: await inZwischenablage(linkVon(g)) });
  }

  async function sperren(s: Spieler) {
    if (!s.gesperrt && !confirm(`Einladungslink von „${s.name}“ sperren? ${s.name} wird sofort abgemeldet und kommt erst nach „Freigeben“ oder mit einem neuen Link wieder herein.`)) return;
    await speichern({ ...s, gesperrt: !s.gesperrt });
  }

  async function entfernen(s: Spieler) {
    if (!confirm(`„${s.name}“ entfernen? Der Einladungslink gilt dann nicht mehr.`)) return;
    try {
      await api.spielerLoeschen(welt, s.id);
      setListe((l) => (l ?? []).filter((x) => x.id !== s.id));
    } catch (e) {
      onFehler(e);
    }
  }

  return (
    <div className="dialog-hintergrund" onClick={onSchliessen}>
      <div className="dialog spieler-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-kopf">
          <h2>Spieler</h2>
          <button onClick={onSchliessen} title="Schließen">
            ✕
          </button>
        </div>
        <p className="leise">
          Jeder Spieler bekommt einen eigenen Einladungslink. Damit sieht er den Spieltisch dieser Welt – nur lesen, ohne
          verborgene Karten, GM-Abschnitte und verborgene Dokumente.
        </p>
        {!schutz && !basis && (
          <p className="spieler-warnung">
            Der Server hat kein Passwort und ist nur auf diesem Rechner erreichbar. Damit Spieler den Link öffnen können,
            den Server im Netz betreiben (siehe README „Auf Server/NAS betreiben“) oder{' '}
            <button className="link-knopf" onClick={() => setAssistent(true)}>
              übers Internet spielen
            </button>
            .
          </p>
        )}
        {basis && (
          <p className="spieler-basis">
            🌐 Links beginnen mit <code>{basis}</code>
            {oeffentlich ? ' (Tunnel läuft – öffentlich erreichbar)' : ''}.{' '}
            <button className="link-knopf" onClick={() => setAssistent(true)}>
              Einstellungen
            </button>
          </p>
        )}
        {liste === null && <p className="leise">Lade …</p>}
        {liste?.length === 0 && <p className="leise">Noch keine Spieler eingeladen.</p>}
        {liste?.map((s) => (
          <div key={s.id} className="spieler-eintrag">
            <div className="spieler-zeile">
              <input
                value={namen[s.id] ?? s.name}
                onChange={(e) => setNamen({ ...namen, [s.id]: e.target.value })}
                onBlur={() => umbenennen(s)}
                onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                aria-label="Name"
              />
              <select
                value={s.charakter ?? ''}
                onChange={(e) => speichern({ ...s, charakter: e.target.value })}
                aria-label="Charakter"
                title="Eigener Charakter (Karte oder 5e-Charakterbogen)"
              >
                <option value="">– kein Charakter –</option>
                {s.charakter && !bekannt(s.charakter) && <option value={s.charakter}>{s.charakter} (fehlt)</option>}
                {charaktere.length > 0 && (
                  <optgroup label="Karten">
                    {charaktere.map((c) => (
                      <option key={c.id} value={c.id}>
                        👤 {c.meta.titel}
                        {c.meta.verborgen ? ' (verborgen)' : ''}
                      </option>
                    ))}
                  </optgroup>
                )}
                {boegen.length > 0 && (
                  <optgroup label={DOK_ARTEN.charakterbogen5e.label}>
                    {boegen.map((d) => (
                      <option key={d.id} value={d.id}>
                        {DOK_ARTEN.charakterbogen5e.icon} {d.titel}
                        {d.verborgen ? ' (verborgen)' : ''}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              <button
                onClick={async () => setLink({ id: s.id, kopiert: await inZwischenablage(linkVon(s)) })}
                title="Einladungslink kopieren"
              >
                🔗 Link
              </button>
              <button className="mini" onClick={() => neuerLink(s)} disabled={laeuft} title="Neuer Link (alter wird ungültig)">
                ↻
              </button>
              <button className="mini gefahr" onClick={() => entfernen(s)} title="Spieler entfernen">
                ✕
              </button>
            </div>
            <div className="spieler-gueltig">
              <label>
                Link gültig{' '}
                <select
                  value=""
                  onChange={(e) => void speichern({ ...s, linkTage: Number(e.target.value) || null })}
                  aria-label={`Gültigkeit des Links von ${s.name}`}
                  title="Wie lange sich mit diesem Link noch neu anmelden lässt (ab jetzt)"
                >
                  <option value="" disabled>
                    {s.linkBis ? (s.linkBis < Date.now() ? 'abgelaufen' : `bis ${datum(s.linkBis)}`) : 'unbegrenzt'}
                  </option>
                  {GUELTIG.map((g) => (
                    <option key={g.tage} value={g.tage}>
                      {g.tage ? `ab jetzt ${g.text}` : 'unbegrenzt'}
                    </option>
                  ))}
                </select>
              </label>
              {s.linkBis && s.linkBis < Date.now() && <span className="spieler-abgelaufen">abgelaufen – neu anmelden geht nicht mehr</span>}
              {s.gesperrt && <span className="spieler-abgelaufen">🚫 gesperrt</span>}
              <button className="mini" onClick={() => void sperren(s)} disabled={laeuft} title={s.gesperrt ? 'Link wieder freigeben' : 'Link sperren und Spieler abmelden'}>
                {s.gesperrt ? '✓ Freigeben' : '🚫 Sperren'}
              </button>
            </div>
            {link?.id === s.id && (
              <div className="spieler-link">
                <input readOnly value={linkVon(s)} onFocus={(e) => e.target.select()} autoFocus />
                <span className="leise">{link.kopiert ? 'Kopiert ✓' : 'Markieren und kopieren'}</span>
              </div>
            )}
          </div>
        ))}
        <form className="spieler-zeile spieler-neu" onSubmit={anlegen}>
          <input value={neu} placeholder="Name des Spielers" onChange={(e) => setNeu(e.target.value)} aria-label="Neuer Spieler" />
          <select value={neuTage ?? (oeffentlich ? 7 : 0)} onChange={(e) => setNeuTage(Number(e.target.value))} aria-label="Gültigkeit des neuen Links" title="Gültigkeit des Einladungslinks">
            {GUELTIG.map((g) => (
              <option key={g.tage} value={g.tage}>
                Link {g.text}
              </option>
            ))}
          </select>
          <button type="submit" className="primaer" disabled={!neu.trim() || laeuft}>
            + Spieler
          </button>
        </form>
        <div className="knoepfe spieler-fuss">
          <a className="knopf-link" href={spielHref(welt)} target="_blank" rel="noopener" title="So sehen Spieler die Welt">
            🎲 Spieltisch-Vorschau ↗
          </a>
          <button onClick={() => setAssistent(true)} title="Spieler außerhalb des eigenen Netzes einladen (Cloudflare-Tunnel oder Tailscale)">
            🌐 Übers Internet …
          </button>
          <span style={{ flex: 1 }} />
          <button onClick={onSchliessen}>Schließen</button>
        </div>
      </div>
      {assistent && (
        <Suspense fallback={null}>
          <div onClick={(e) => e.stopPropagation()}>
            <InternetAssistent welt={welt} onSchliessen={() => setAssistent(false)} />
          </div>
        </Suspense>
      )}
    </div>
  );
}

/** Knopf „Internet“ für die Kopfzeile der Arbeitsfläche (P18). */
export function InternetKnopf({ welt }: { welt: string }) {
  const [offen, setOffen] = useState(false);
  return (
    <>
      <button onClick={() => setOffen(true)} title="Übers Internet spielen: Cloudflare-Tunnel oder Tailscale einrichten">
        🌐<span className="wiki-knopf-text"> Internet</span>
      </button>
      {offen && (
        <Suspense fallback={null}>
          <InternetAssistent welt={welt || undefined} onSchliessen={() => setOffen(false)} />
        </Suspense>
      )}
    </>
  );
}

/** Knopf „Spieler“ für die Kopfzeile der Arbeitsfläche. */
export function SpielerKnopf({ welt, daten, onFehler }: { welt: string; daten: Welt; onFehler: (e: unknown) => void }) {
  const [offen, setOffen] = useState(false);
  if (!welt) return null;
  return (
    <>
      <button onClick={() => setOffen(true)} title="Spieler einladen und verwalten">
        🎲<span className="wiki-knopf-text"> Spieler</span>
      </button>
      {offen && <SpielerDialog welt={welt} daten={daten} onSchliessen={() => setOffen(false)} onFehler={onFehler} />}
    </>
  );
}
