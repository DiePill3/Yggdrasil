// Vault aus Obsidian übernehmen (P33): auswählen → Vorschau und Ziel → Fortschritt → Ergebnis. Steckt im Dialog „Import und Export“.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { WeltInfo } from '../api';
import { useMobil } from '../mobil';
import type { Fortschritt, ImportErgebnis, ImportVorschau } from '../obsidian';
import { importUebernehmen, importVerwerfen, importVorschau, istAbbruch, ordnerPacken, vaultHochladen } from '../obsidian';

const zahl = (n: number, eins: string, viele: string) => `${n.toLocaleString('de-DE')} ${n === 1 ? eins : viele}`;
const groesse = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(b / 1024))} kB`);
const SCHRITT: Record<Fortschritt['schritt'], string> = {
  packen: 'Ordner wird gelesen',
  hochladen: 'Vault wird hochgeladen',
  lesen: 'Notizen werden gelesen',
  medien: 'Bilder und Medien werden übernommen',
  karten: 'Karten werden angelegt',
};

/** Aufklappbare Liste im Bericht */
function Liste({ titel, anzahl, children }: { titel: string; anzahl: number; children: ReactNode[] }) {
  if (!anzahl) return null;
  return (
    <details className="au-liste">
      <summary>
        {titel} <b>{anzahl.toLocaleString('de-DE')}</b>
      </summary>
      <ul>
        {children}
        {anzahl > children.length && <li className="leise">… und {(anzahl - children.length).toLocaleString('de-DE')} weitere</li>}
      </ul>
    </details>
  );
}

function Einzelheiten({ b }: { b: ImportVorschau | ImportErgebnis }) {
  return (
    <>
      {b.warnungen.liste.map((w) => (
        <p key={w} className="au-warnung">
          {w}
        </p>
      ))}
      <Liste titel="Nicht übernommen" anzahl={b.uebersprungen.anzahl}>
        {b.uebersprungen.liste.map((u, i) => (
          <li key={i}>
            {u.rel} <span className="leise">– {u.grund}</span>
          </li>
        ))}
      </Liste>
      <Liste titel="Links ohne Ziel" anzahl={b.toteLinks.anzahl}>
        {b.toteLinks.liste.map((l, i) => (
          <li key={i}>
            „{l.ziel}“ <span className="leise">in {l.notiz}</span>
          </li>
        ))}
      </Liste>
      <Liste titel="Mehrfach vergebene Namen" anzahl={b.doppelt.anzahl}>
        {b.doppelt.liste.map((d) => (
          <li key={d}>{d}</li>
        ))}
      </Liste>
    </>
  );
}

interface Props {
  welt: string;
  welten: WeltInfo[];
  /** Läuft gerade etwas? Dann fragt der Dialog vor dem Schließen nach */
  onLaeuft: (l: boolean) => void;
  /** Übernommen: Weltliste und offene Welt neu laden */
  onFertig: (welt: string) => Promise<void>;
  onOeffnen: (welt: string) => void;
}

export default function ObsidianImport({ welt, welten, onLaeuft, onFertig, onOeffnen }: Props) {
  const mobil = useMobil();
  const ziele = welten.filter((w) => !w.gesperrt);
  const [id, setId] = useState('');
  const [v, setV] = useState<ImportVorschau | null>(null);
  const [neu, setNeu] = useState(!ziele.some((w) => w.id === welt));
  const [name, setName] = useState('');
  const [ziel, setZiel] = useState(ziele.some((w) => w.id === welt) ? welt : (ziele[0]?.id ?? ''));
  const [ersetzen, setErsetzen] = useState(false);
  const [verborgen, setVerborgen] = useState(true);
  const [stand, setStand] = useState<Fortschritt | null>(null);
  const [ergebnis, setErgebnis] = useState<ImportErgebnis | null>(null);
  const [fehler, setFehler] = useState('');
  const ab = useRef<AbortController | null>(null);
  const hochgeladen = useRef('');

  useEffect(() => onLaeuft(!!stand), [stand, onLaeuft]);
  // Beim Schließen: Laufendes abbrechen, Hochgeladenes löschen
  useEffect(
    () => () => {
      ab.current?.abort();
      if (hochgeladen.current) void importVerwerfen(hochgeladen.current).catch(() => {});
    },
    [],
  );

  async function los(fn: (signal: AbortSignal) => Promise<void>) {
    const c = (ab.current = new AbortController());
    setFehler('');
    try {
      await fn(c.signal);
    } catch (e) {
      if (!istAbbruch(e)) setFehler((e as Error).message);
      else setFehler('Abgebrochen. Es wurde nichts übernommen.');
    } finally {
      setStand(null);
    }
  }

  const waehlen = (dateien: FileList | null, ordner: boolean) => {
    const liste = [...(dateien ?? [])];
    if (!liste.length) return;
    void los(async (signal) => {
      setStand({ schritt: ordner ? 'packen' : 'hochladen', fertig: 0, gesamt: 1 });
      const p = ordner ? await ordnerPacken(liste, setStand, signal) : { zip: liste[0] as Blob, name: liste[0].name };
      const r = await vaultHochladen(p.zip, p.name, setStand, signal);
      hochgeladen.current = r.id;
      setName(r.name);
      setId(r.id);
    });
  };

  // Vorschau, sobald hochgeladen und bei jedem anderen Ziel neu
  const fuer = neu ? undefined : ziel;
  useEffect(() => {
    if (!id) return;
    let aktuell = true;
    setV(null);
    setFehler('');
    importVorschau(id, fuer).then(
      (x) => aktuell && setV(x),
      (e) => aktuell && setFehler((e as Error).message),
    );
    return () => void (aktuell = false);
  }, [id, fuer]);

  const vonVorn = () => {
    if (hochgeladen.current) void importVerwerfen(hochgeladen.current).catch(() => {});
    hochgeladen.current = '';
    setId('');
    setV(null);
    setFehler('');
  };

  const uebernehmen = () =>
    los(async (signal) => {
      setStand({ schritt: 'lesen', fertig: 0, gesamt: 1 });
      const r = await importUebernehmen(id, neu ? { name: name.trim() } : { welt: ziel, ersetzen, verborgen }, setStand, signal);
      hochgeladen.current = '';
      setErgebnis(r);
      await onFertig(r.welt.id);
    });

  const meldung = fehler && (
    <p className="au-fehler" role="alert">
      {fehler}
    </p>
  );

  if (ergebnis)
    return (
      <div className="au-import">
        <p role="status">
          <b>Fertig.</b> In „{ergebnis.welt.name}“: {zahl(ergebnis.neu, 'neue Karte', 'neue Karten')}
          {ergebnis.ersetzt > 0 && `, ${ergebnis.ersetzt.toLocaleString('de-DE')} ersetzt`}
          {ergebnis.behalten > 0 && `, ${ergebnis.behalten.toLocaleString('de-DE')} unverändert behalten`}
          {ergebnis.medien > 0 && `, dazu ${zahl(ergebnis.medien, 'neue Datei', 'neue Dateien')} mit Bild oder Ton`}.
        </p>
        {ergebnis.ersetzt > 0 && <p className="leise">Den alten Text einer ersetzten Karte findest du an der Karte unter „Verlauf“.</p>}
        <Einzelheiten b={ergebnis} />
        {meldung}
        <div className="au-knoepfe">
          <button className="primaer" onClick={() => onOeffnen(ergebnis.welt.id)}>
            Welt öffnen
          </button>
        </div>
      </div>
    );

  if (stand)
    return (
      <div className="au-import">
        <p>{SCHRITT[stand.schritt]} …</p>
        <progress value={stand.fertig} max={Math.max(1, stand.gesamt)} aria-label={SCHRITT[stand.schritt]} />
        <p className="leise">Brichst du ab, bleibt alles, wie es war.</p>
        <div className="au-knoepfe">
          <button onClick={() => ab.current?.abort()}>Abbrechen</button>
        </div>
      </div>
    );

  if (!id)
    return (
      <div className="au-import">
        <p>
          Wähle deinen Vault aus. Aus jeder Notiz wird eine Karte; Ordner, Links, Schlagwörter und Bilder kommen mit. Vor dem Übernehmen siehst du, was ankommt.
        </p>
        <div className="au-wahl">
          {!mobil && 'webkitdirectory' in HTMLInputElement.prototype && (
            <label className="au-datei">
              <input type="file" onChange={(e) => waehlen(e.target.files, true)} {...{ webkitdirectory: '' }} />
              <b>📁 Ordner auswählen</b>
              <small>Den Ordner, in dem deine Notizen liegen. Der Browser fragt vorher nach.</small>
            </label>
          )}
          <label className="au-datei">
            <input type="file" accept=".zip,application/zip" onChange={(e) => waehlen(e.target.files, false)} />
            <b>🗜️ ZIP auswählen</b>
            <small>Der Vault als ZIP, ohne Passwort, höchstens 500 MB.</small>
          </label>
        </div>
        {meldung}
        <p className="leise">
          Nicht übernommen werden Zeichnungen (Excalidraw, Canvas), PDF- und SVG-Dateien, Einstellungen, Erweiterungen und Kommentare zwischen %%. An deinem Vault ändert sich nichts.
        </p>
      </div>
    );

  return (
    <form
      className="au-import"
      onSubmit={(e) => {
        e.preventDefault();
        void uebernehmen();
      }}
    >
      <fieldset>
        <legend>Wohin?</legend>
        <label className="au-haken">
          <input type="radio" name="ziel" checked={neu} onChange={() => setNeu(true)} />
          In eine neue Welt
        </label>
        {neu && (
          <label className="au-feld">
            Name der neuen Welt
            <input value={name} maxLength={80} required onChange={(e) => setName(e.target.value)} />
          </label>
        )}
        {ziele.length > 0 && (
          <label className="au-haken">
            <input type="radio" name="ziel" checked={!neu} onChange={() => setNeu(false)} />
            In eine vorhandene Welt
          </label>
        )}
        {!neu && (
          <label className="au-feld">
            Welt
            <select value={ziel} onChange={(e) => setZiel(e.target.value)}>
              {ziele.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                  {w.besitzer ? ` (${w.besitzer})` : ''}
                </option>
              ))}
            </select>
          </label>
        )}
      </fieldset>

      {!v && !fehler && <p className="leise">Vorschau wird erstellt …</p>}
      {v && (
        <>
          <p className="au-summe" role="status">
            <b>{zahl(v.notizen, 'Notiz', 'Notizen')}</b> in {zahl(v.ordner, 'Ordner', 'Ordnern')}
            {v.medien.anzahl > 0 && `, dazu ${zahl(v.medien.anzahl, 'neue Datei', 'neue Dateien')} mit Bild oder Ton (${groesse(v.medien.bytes)})`}.
          </p>
          {v.vorhanden.anzahl > 0 && (
            <fieldset>
              <legend>{zahl(v.vorhanden.anzahl, 'Karte gibt', 'Karten gibt')} es schon</legend>
              <label className="au-haken">
                <input type="radio" name="vorhandene" checked={!ersetzen} onChange={() => setErsetzen(false)} />
                Vorhandene Karten behalten
              </label>
              <label className="au-haken">
                <input type="radio" name="vorhandene" checked={ersetzen} onChange={() => setErsetzen(true)} />
                Durch die Notizen ersetzen (der alte Text bleibt unter „Verlauf“)
              </label>
              <Liste titel="Welche?" anzahl={v.vorhanden.anzahl}>
                {v.vorhanden.liste.map((k, i) => (
                  <li key={i}>
                    {k.titel} {k.ordner && <span className="leise">in {k.ordner}</span>}
                  </li>
                ))}
              </Liste>
            </fieldset>
          )}
          {!neu && v.neu > 0 && (
            <label className="au-haken">
              <input type="checkbox" checked={verborgen} onChange={(e) => setVerborgen(e.target.checked)} />
              Neue Karten zuerst vor Spielern verbergen
            </label>
          )}
          <Einzelheiten b={v} />
          {v.platzFehler && (
            <p className="au-fehler" role="alert">
              {v.platzFehler}
            </p>
          )}
        </>
      )}
      {meldung}
      <div className="au-knoepfe">
        <button type="button" onClick={vonVorn}>
          Anderen Vault wählen
        </button>
        <button type="submit" className="primaer" disabled={!v || !!v.platzFehler || (neu && !name.trim())}>
          Übernehmen
        </button>
      </div>
    </form>
  );
}
