// Teile der Admin-Seite (P27): Eingabe der Grenzen, Datenträger und Vorgaben, Protokoll.
import { useCallback, useEffect, useState } from 'react';
import { datumZeit, groesse, kontoApi } from '../konten';
import { SEITEN_NAMEN } from '../rechtliches.mjs';
import type { Seite } from '../rechtliches.mjs';
import type { Grenzen, Verwaltung, VerwaltungAktion, Vorgang } from '../konten';

const MB = 1024 * 1024;
const FELDER: { g: keyof Grenzen; text: string; mb?: boolean }[] = [
  { g: 'speicher', text: 'Speicherplatz (MB)', mb: true },
  { g: 'welten', text: 'Eigene Welten' },
  { g: 'spieler', text: 'Spieler je Welt' },
  { g: 'datei', text: 'Größte Datei (MB)', mb: true },
  { g: 'dokument', text: 'Größtes Dokument (MB)', mb: true },
];
const alsZahl = (v: number | null | undefined, mb?: boolean) => (v == null ? '' : String(mb ? Math.round((v / MB) * 100) / 100 : v));
const text = (v: number | null, mb?: boolean) => (v === null ? 'unbegrenzt' : mb ? groesse(v) : String(v));

type Wahl = { art: 'standard' | 'zahl' | 'frei'; zahl: string };

/**
 * Grenzen einstellen. Mit `standard` (Ausnahmen eines Kontos) gibt es je Feld auch „Standard“; das Ergebnis enthält dann nur,
 * was abweicht.
 */
export function GrenzenFelder({
  werte,
  standard,
  laeuft,
  onSpeichern,
  children,
}: {
  werte: Partial<Grenzen>;
  standard?: Grenzen;
  laeuft: boolean;
  onSpeichern: (g: Partial<Grenzen>) => void;
  children?: React.ReactNode;
}) {
  const [w, setW] = useState(() =>
    Object.fromEntries(
      FELDER.map(({ g, mb }): [string, Wahl] => {
        const v = werte[g];
        return [g, { art: v === undefined ? 'standard' : v === null ? 'frei' : 'zahl', zahl: alsZahl(v ?? standard?.[g], mb) }];
      }),
    ),
  );
  const zahlVon = (x: Wahl, mb?: boolean) => {
    const n = Number(x.zahl.replace(',', '.'));
    return x.zahl.trim() && Number.isFinite(n) && n >= 0 && (mb || Number.isInteger(n)) ? Math.round(n * (mb ? MB : 1)) : NaN;
  };
  const falsch = FELDER.some(({ g, mb }) => w[g].art === 'zahl' && Number.isNaN(zahlVon(w[g], mb)));
  return (
    <form
      className="ko-grenzen"
      onSubmit={(e) => {
        e.preventDefault();
        const aus: Partial<Grenzen> = {};
        for (const { g, mb } of FELDER) if (w[g].art !== 'standard') aus[g] = w[g].art === 'frei' ? null : zahlVon(w[g], mb);
        onSpeichern(aus);
      }}
    >
      {FELDER.map(({ g, text: name, mb }) => (
        <div key={g} className="ko-grenze">
          <span id={`gr-${g}`}>{name}</span>
          <select aria-labelledby={`gr-${g}`} value={w[g].art} onChange={(e) => setW({ ...w, [g]: { ...w[g], art: e.target.value as Wahl['art'] } })}>
            {standard && <option value="standard">Standard ({text(standard[g], mb)})</option>}
            <option value="zahl">höchstens …</option>
            <option value="frei">unbegrenzt</option>
          </select>
          {w[g].art === 'zahl' && <input inputMode="decimal" aria-label={name} aria-invalid={Number.isNaN(zahlVon(w[g], mb))} value={w[g].zahl} onChange={(e) => setW({ ...w, [g]: { ...w[g], zahl: e.target.value } })} />}
        </div>
      ))}
      <div className="knoepfe">
        <button type="submit" className="primaer" disabled={laeuft || falsch}>
          Grenzen speichern
        </button>
        {children}
      </div>
    </form>
  );
}

/** Standardgrenzen, Reserve des Datenträgers */
export function Vorgaben({ v, laeuft, los }: { v: Verwaltung; laeuft: boolean; los: (a: VerwaltungAktion) => Promise<unknown> }) {
  const [reserve, setReserve] = useState(String(Math.round((v.reserve / 1024 / MB) * 100) / 100));
  const [ok, setOk] = useState('');
  const r = Number(reserve.replace(',', '.'));
  const speichern = async (a: VerwaltungAktion, meldung: string) => {
    setOk('');
    if (await los(a)) setOk(meldung);
  };
  return (
    <>
      <h3>Datenträger</h3>
      {v.platte ? (
        <p>
          <b>{groesse(Math.max(0, v.platte.frei))}</b> von {groesse(v.platte.gesamt)} frei.
        </p>
      ) : (
        <p className="leise">Dieses Dateisystem verrät nicht, wie viel frei ist. Die Reserve wird deshalb nicht geprüft.</p>
      )}
      {v.platte && v.platte.frei < v.reserve && <p className="ko-warnung">Weniger frei als die Reserve: Neue Dateien werden gerade abgelehnt. Schaffe auf dem Server Platz.</p>}
      <form
        className="ko-zeile"
        onSubmit={(e) => {
          e.preventDefault();
          void speichern({ aktion: 'vorgaben', reserve: Math.round(r * 1024 * MB) }, 'Reserve gespeichert.');
        }}
      >
        <label>
          Mindestens frei lassen (GB)
          <input inputMode="decimal" value={reserve} onChange={(e) => setReserve(e.target.value)} />
        </label>
        <button type="submit" disabled={laeuft || !reserve.trim() || !(r >= 0)}>
          Speichern
        </button>
      </form>
      <h3>Standard für alle Konten</h3>
      <p className="leise">Gilt, wo ein Konto keine eigene Einstellung hat. Admins sind ohne eigene Einstellung unbegrenzt. Eine Welt zählt immer beim Besitzer, auch wenn eine Mitspielleitung hochlädt.</p>
      <GrenzenFelder werte={v.standard} laeuft={laeuft} onSpeichern={(g) => void speichern({ aktion: 'vorgaben', grenzen: g as Grenzen }, 'Standardgrenzen gespeichert.')} />
      {ok && (
        <p className="ko-ok" role="status">
          {ok}
        </p>
      )}
    </>
  );
}

/** Text je Vorgang; `wer` hat gehandelt, `wen` betrifft es */
const VORGAENGE: Record<string, (n: { wer: string; wen: string; welt: string; text: string }) => string> = {
  'raten-adresse': (n) => `Anmeldung für eine Adresse gesperrt (${n.text}): zu viele Fehlversuche`,
  'raten-viele': () => 'Sehr viele Fehlversuche von außen. Unbekannte Adressen haben jetzt weniger Versuche.',
  'raten-konto': (n) => `Jemand rät am Passwort von ${n.wen}. Das Konto bleibt offen, geraten werden darf nur noch langsam.`,
  registrierung: (n) => `${n.wer} hat die Registrierung auf „${n.text}“ gestellt`,
  'einladung-neu': (n) => `${n.wer} hat eine Einladung erstellt`,
  'einladung-weg': (n) => `${n.wer} hat eine Einladung widerrufen`,
  'konten-an': (n) => `${n.wer} hat die Benutzerkonten eingeschaltet`,
  'konto-neu': (n) => `${n.wen} hat sich registriert (${n.text})`,
  'konto-gesperrt': (n) => `${n.wer} hat ${n.wen} gesperrt`,
  'konto-entsperrt': (n) => `${n.wer} hat ${n.wen} entsperrt`,
  'konto-freigegeben': (n) => `${n.wer} hat ${n.wen} freigegeben`,
  'konto-geloescht': (n) => (n.wer === n.wen ? 'Jemand hat das eigene Konto gelöscht' : `${n.wer} hat ein Konto gelöscht`),
  'admin-an': (n) => `${n.wer} hat ${n.wen} zum Admin gemacht`,
  'admin-aus': (n) => `${n.wer} hat ${n.wen} die Admin-Rolle entzogen`,
  ruecksetzlink: (n) => `${n.wer} hat für ${n.wen} einen Passwort-Link erstellt`,
  'passwort-zurueckgesetzt': (n) => `${n.wen} hat über einen Link ein neues Passwort gesetzt`,
  grenzen: (n) => `${n.wer} hat die Grenzen von ${n.wen} geändert`,
  vorgaben: (n) => `${n.wer} hat Standardgrenzen, Reserve oder Aufbewahrung geändert`,
  'welt-zugeordnet': (n) => `${n.wer} hat ${n.wen} die Welt „${n.welt}“ gegeben`,
  'welt-uebergeben': (n) => `${n.wer} hat die Welt „${n.welt}“ an ${n.wen} übergeben`,
  'welt-geloescht': (n) => `${n.wer} hat eine Welt gelöscht (lässt sich zurückholen)`,
  'welt-zurueck': (n) => `${n.wer} hat die Welt „${n.welt}“ zurückgeholt`,
  'welt-endgueltig': (n) => `${n.wer} hat eine gelöschte Welt endgültig entfernt`,
  'welt-aus-sicherung': (n) => `${n.wer} hat für ${n.wen} die Welt „${n.welt}“ aus einer Sicherung geholt`,
  'welt-ersetzt': (n) => `${n.wer} hat die Welt „${n.welt}“ durch einen Stand aus der Sicherung ersetzt`,
  'sicherung-eingestellt': (n) => `${n.wer} hat den Zeitplan der Sicherung geändert`,
  'sicherung-ziel': (n) => `${n.wer} hat das Sicherungsziel ${n.text} eingerichtet`,
  rechtstext: (n) => `${n.wer} hat eine Seite veröffentlicht (${n.text.replace(/^(\w+) (\d+)$/, (_, s: string, f: string) => `${SEITEN_NAMEN[s as Seite] ?? s}, Fassung ${f}`)})`,
  'meldung-neu': (n) => `Neue Meldung ${n.text}`,
  'meldung-eingesehen': (n) => `${n.wer} hat den gemeldeten Eintrag zu ${n.text} in der Welt „${n.welt}“ geöffnet`,
  'meldung-bearbeitet': (n) => `${n.wer} hat die Meldung ${n.text} bearbeitet`,
  'meldung-erledigt': (n) => `${n.wer} hat die Meldung ${n.text} abgeschlossen`,
  'meldung-kontakt-weg': (n) => `${n.wer} hat die Kontaktangabe der Meldung ${n.text} gelöscht`,
  'meldung-geloescht': (n) => `${n.wer} hat die Meldung ${n.text} gelöscht`,
  stellungnahme: (n) => `${n.wer} hat zur Sperre der Welt „${n.welt}“ Stellung genommen`,
  'welt-gesperrt': (n) => `${n.wer} hat die Welt „${n.welt}“ gesperrt${n.text && ` (Meldung ${n.text})`}`,
  'welt-entsperrt': (n) => `${n.wer} hat die Welt „${n.welt}“ entsperrt`,
  'welten-gesperrt': (n) => `${n.wer} hat Welten von ${n.wen} mit dem Konto gesperrt (${n.text})`,
  'welten-entsperrt': (n) => `${n.wer} hat Welten von ${n.wen} mit dem Konto entsperrt (${n.text})`,
  loeschliste: (n) => `Nach dem Zurückholen einer Sicherung wurde die Löschliste angewendet (${n.text})`,
  'loeschliste-admin': () => 'Ein Konto auf der Löschliste blieb bestehen, weil es der letzte Admin ist',
  'welt-abgelaufen': (n) => `Gelöschte Welt von ${n.wen} nach Ablauf der Frist entfernt`,
};

export function Protokoll({ v, laeuft, los }: { v: Verwaltung; laeuft: boolean; los: (a: VerwaltungAktion) => Promise<unknown> }) {
  const [sicherheit, setSicherheit] = useState(false);
  const [e, setE] = useState<{ eintraege: Vorgang[]; mehr: boolean } | null>(null);
  const [fehler, setFehler] = useState('');
  const laden = useCallback(
    (nur: boolean, vor?: number) =>
      kontoApi.protokoll(nur, vor).then(
        (r) => setE((alt) => (vor && alt ? { ...r, eintraege: [...alt.eintraege, ...r.eintraege] } : r)),
        (err) => setFehler((err as Error).message),
      ),
    [],
  );
  useEffect(() => void laden(sicherheit), [laden, sicherheit]);
  const konto = (id?: string) => (id ? (v.konten.find((k) => k.id === id)?.anzeige ?? 'ein gelöschtes Konto') : 'jemand');
  const welt = (id?: string) => v.welten.find((w) => w.id === id)?.name ?? 'nicht mehr vorhanden';
  return (
    <>
      <div className="ko-zeile">
        <label className="ko-haken">
          <input type="checkbox" checked={sicherheit} onChange={(x) => setSicherheit(x.target.checked)} /> Nur Sicherheit
        </label>
        <label>
          Aufbewahren
          <select value={v.protokollTage} disabled={laeuft} onChange={(x) => void los({ aktion: 'vorgaben', tage: Number(x.target.value) }).then(() => laden(sicherheit))}>
            {[...new Set([14, 30, 90, 180, 365, v.protokollTage])]
              .sort((a, b) => a - b)
              .map((t) => (
                <option key={t} value={t}>
                  {t} Tage
                </option>
              ))}
          </select>
        </label>
      </div>
      <p className="leise">Hier stehen Vorgänge der Verwaltung und Angriffe, keine Inhalte. Adressen sind gekürzt, Namen gelöschter Konten verschwinden.</p>
      {fehler && (
        <p className="ko-fehler" role="alert">
          {fehler}
        </p>
      )}
      {!e && !fehler && <p className="leise">Lade …</p>}
      {e && !e.eintraege.length && <p className="leise">Noch keine Einträge.</p>}
      {e && (
        <ul className="ko-liste ko-protokoll">
          {e.eintraege.map((x, i) => (
            <li key={`${x.zeit}-${i}`}>
              <time className="leise" dateTime={new Date(x.zeit).toISOString()}>
                {datumZeit(x.zeit)}
              </time>
              <span className="ko-wer">{(VORGAENGE[x.art] ?? (() => x.art))({ wer: konto(x.wer), wen: konto(x.wen), welt: welt(x.welt), text: x.text ?? '' })}</span>
            </li>
          ))}
        </ul>
      )}
      {e?.mehr && <button onClick={() => void laden(sicherheit, e.eintraege[e.eintraege.length - 1].zeit)}>Ältere zeigen</button>}
    </>
  );
}
