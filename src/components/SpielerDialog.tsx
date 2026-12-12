// Spieler einer Welt verwalten (nur Spielleitung): anlegen, Einladungslink kopieren, Charakter zuordnen, entfernen.
import { useEffect, useState } from 'react';
import type { Spieler, Welt } from '../types';
import { DOK_ARTEN } from '../types';
import { api } from '../api';
import { einladungsLink, spielHref } from '../spiel';
import '../styles/spieler.css';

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

  useEffect(() => {
    api.spieler(welt).then(setListe, (e) => {
      onFehler(e);
      setListe([]);
    });
    api.zugang().then((z) => setSchutz(z.schutz), () => {});
  }, [welt]); // eslint-disable-line react-hooks/exhaustive-deps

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

  async function speichern(s: Partial<Spieler> & { name: string; neuerSchluessel?: boolean }) {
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
    const s = await speichern({ name: neu.trim() });
    if (s) {
      setNeu('');
      setLink({ id: s.id, kopiert: await inZwischenablage(einladungsLink(welt, s.schluessel)) });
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
    if (g) setLink({ id: g.id, kopiert: await inZwischenablage(einladungsLink(welt, g.schluessel)) });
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
        {!schutz && (
          <p className="spieler-warnung">
            Der Server hat kein Passwort und ist nur auf diesem Rechner erreichbar. Damit Spieler den Link öffnen können,
            den Server im Netz betreiben (siehe README „Auf Server/NAS betreiben“).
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
                onClick={async () => setLink({ id: s.id, kopiert: await inZwischenablage(einladungsLink(welt, s.schluessel)) })}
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
            {link?.id === s.id && (
              <div className="spieler-link">
                <input readOnly value={einladungsLink(welt, s.schluessel)} onFocus={(e) => e.target.select()} autoFocus />
                <span className="leise">{link.kopiert ? 'Kopiert ✓' : 'Markieren und kopieren'}</span>
              </div>
            )}
          </div>
        ))}
        <form className="spieler-zeile spieler-neu" onSubmit={anlegen}>
          <input value={neu} placeholder="Name des Spielers" onChange={(e) => setNeu(e.target.value)} aria-label="Neuer Spieler" />
          <button type="submit" className="primaer" disabled={!neu.trim() || laeuft}>
            + Spieler
          </button>
        </form>
        <div className="knoepfe spieler-fuss">
          <a className="knopf-link" href={spielHref(welt)} target="_blank" rel="noopener" title="So sehen Spieler die Welt">
            🎲 Spieltisch-Vorschau ↗
          </a>
          <span style={{ flex: 1 }} />
          <button onClick={onSchliessen}>Schließen</button>
        </div>
      </div>
    </div>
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
