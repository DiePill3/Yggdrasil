// Kontoseite (P23): eigenes Konto verwalten; für Admins daneben die einfache Verwaltung (KontenVerwaltung.tsx).
import { useEffect, useState } from 'react';
import { api } from '../api';
import { datum, groesse, kontoApi } from '../konten';
import type { KontoStand } from '../konten';
import { meinKonto } from '../ich';
import { useDialog } from './Dialog';
import KontenVerwaltung from './KontenVerwaltung';
import EigeneSicherungen from './EigeneSicherungen';
import { LEER, PasswortFelder, passwortOk } from './KontoTeile';
import RechtLinks from './RechtLinks';
import { aufbewahrungText } from '../rechtliches.mjs';
import { SpeicherBalken } from './WeltSpeicher';
import '../styles/konten.css';

export default function KontoDialog({ onSchliessen }: { onSchliessen: () => void }) {
  const ref = useDialog(onSchliessen, 'Konto');
  const admin = !!meinKonto()?.admin;
  const [seite, setSeite] = useState<'konto' | 'verwaltung'>('konto');
  return (
    <div className="dialog-hintergrund" onClick={onSchliessen}>
      <div ref={ref} className="dialog ko-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-kopf">
          <h2>👤 {seite === 'konto' ? 'Mein Konto' : 'Verwaltung'}</h2>
          <button onClick={onSchliessen} title="Schließen">
            ✕
          </button>
        </div>
        {admin && (
          <nav className="ko-reiter">
            <button className={seite === 'konto' ? 'primaer' : ''} aria-pressed={seite === 'konto'} onClick={() => setSeite('konto')}>
              Mein Konto
            </button>
            <button className={seite === 'verwaltung' ? 'primaer' : ''} aria-pressed={seite === 'verwaltung'} onClick={() => setSeite('verwaltung')}>
              Verwaltung
            </button>
          </nav>
        )}
        {seite === 'konto' ? <MeinKonto /> : <KontenVerwaltung />}
      </div>
    </div>
  );
}

function MeinKonto() {
  const [k, setK] = useState<KontoStand | null>(null);
  const [anzeige, setAnzeige] = useState('');
  const [alt, setAlt] = useState('');
  const [pw, setPw] = useState(LEER);
  const [fehler, setFehler] = useState('');
  const [ok, setOk] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  const [loeschen, setLoeschen] = useState(false);

  useEffect(() => {
    kontoApi.stand().then(
      (s) => {
        setK(s);
        setAnzeige(s.anzeige);
      },
      (e) => setFehler((e as Error).message),
    );
  }, []);

  async function los(fn: () => Promise<unknown>, text = '') {
    setLaeuft(true);
    setFehler('');
    setOk('');
    try {
      await fn();
      setOk(text);
      return true;
    } catch (e) {
      setFehler((e as Error).message);
      return false;
    } finally {
      setLaeuft(false);
    }
  }

  if (!k) return <p className="leise">{fehler || 'Lade …'}</p>;
  if (loeschen) return <KontoLoeschen k={k} onZurueck={() => setLoeschen(false)} />;
  return (
    <>
      <p className="leise">
        Anmeldename <b>{k.name}</b>
        {k.admin && ' · Admin'} · seit {datum(k.erstellt)}
      </p>
      {fehler && (
        <p className="ko-fehler" role="alert">
          {fehler}
        </p>
      )}
      {ok && (
        <p className="ko-ok" role="status">
          {ok}
        </p>
      )}
      <h3>Speicherplatz</h3>
      <SpeicherBalken belegt={k.verbrauch.belegt} grenze={k.grenzen.speicher} />
      <p className="leise">
        {k.verbrauch.welten === 1 ? 'Eine eigene Welt' : `${k.verbrauch.welten} eigene Welten`}
        {k.grenzen.welten !== null && ` von ${k.grenzen.welten}`}
        {k.grenzen.spieler !== null && ` · bis ${k.grenzen.spieler} Spieler je Welt`}
        {k.grenzen.datei !== null && ` · Dateien bis ${groesse(k.grenzen.datei)}`}
      </p>
      {k.geloeschte.length > 0 && (
        <>
          <h3>Gelöschte Welten</h3>
          <ul className="ko-liste">
            {k.geloeschte.map((w) => (
              <li key={w.id}>
                <span className="ko-wer">
                  <b>{w.name}</b>
                  <small className="leise">
                    {groesse(w.groesse)}
                    {w.gesperrt ? ' · vom Betreiber gesperrt' : w.bis && ` · zurückholen bis ${datum(w.bis)}`}
                  </small>
                </span>
                <button
                  className="primaer"
                  disabled={laeuft || w.gesperrt}
                  onClick={() =>
                    void los(async () => {
                      const { id } = await kontoApi.geloeschteWelt('zurueckholen', w.id);
                      location.hash = `#/${encodeURIComponent(id)}`;
                      location.reload();
                    })
                  }
                >
                  Zurückholen
                </button>
                <button
                  className="gefahr"
                  disabled={laeuft || w.gesperrt}
                  onClick={() =>
                    confirm(`„${w.name}“ jetzt endgültig löschen? Das lässt sich nicht rückgängig machen. ${aufbewahrungText(k.aufbewahrung)}`) &&
                    void los(async () => {
                      await kontoApi.geloeschteWelt('endgueltig', w.id);
                      setK(await kontoApi.stand());
                    }, 'Endgültig gelöscht.')
                  }
                >
                  Endgültig löschen
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <h3>Anzeigename</h3>
      <form
        className="ko-zeile"
        onSubmit={(e) => {
          e.preventDefault();
          void los(async () => setK({ ...k, anzeige: (await kontoApi.anzeige(anzeige)).anzeige }), 'Anzeigename gespeichert.');
        }}
      >
        <label>
          So sehen dich andere
          <input value={anzeige} maxLength={60} onChange={(e) => setAnzeige(e.target.value)} />
        </label>
        <button type="submit" disabled={laeuft || !anzeige.trim() || anzeige === k.anzeige}>
          Speichern
        </button>
      </form>

      <h3>Passwort ändern</h3>
      <form
        className="ko-form"
        onSubmit={(e) => {
          e.preventDefault();
          void los(() => kontoApi.passwort(alt, pw.neu), 'Passwort geändert. Alle anderen Geräte sind abgemeldet.').then((gut) => {
            if (gut) setPw(LEER);
            setAlt('');
          });
        }}
      >
        <input type="hidden" autoComplete="username" value={k.name} />
        <label>
          Bisheriges Passwort
          <input type="password" autoComplete="current-password" value={alt} onChange={(e) => setAlt(e.target.value)} />
        </label>
        <PasswortFelder wert={pw} onAendern={setPw} min={k.min} />
        <button type="submit" disabled={laeuft || !alt || !passwortOk(pw, k.min)}>
          Passwort ändern
        </button>
      </form>

      <h3>Anmeldungen</h3>
      <div className="knoepfe">
        <button
          disabled={laeuft}
          onClick={() =>
            void los(async () => {
              await api.abmelden();
              location.reload();
            })
          }
        >
          🔒 Abmelden
        </button>
        <button disabled={laeuft} onClick={() => void los(kontoApi.alleAbmelden, 'Alle anderen Geräte sind abgemeldet.')}>
          Alle anderen Geräte abmelden
        </button>
      </div>

      <h3>Meine Daten</h3>
      <p>Ein ZIP mit deinen Kontoangaben und allen Welten, die dir gehören, samt Bildern, Ton und Versionen.</p>
      <div className="knoepfe">
        <a className="knopf-link" href="/api/konto/daten" download>
          ⇩ Daten herunterladen
        </a>
        <span style={{ flex: 1 }} />
        <button className="gefahr" onClick={() => setLoeschen(true)}>
          Konto löschen …
        </button>
      </div>

      <h3>Welt aus einer Sicherung zurückholen</h3>
      <EigeneSicherungen />

      <h3>Rechtliches</h3>
      <p className="leise">{k.zustimmung ? `Den Nutzungsregeln (Fassung ${k.zustimmung.regeln}) hast du am ${datum(k.zustimmung.am)} zugestimmt.` : 'Den Nutzungsregeln hast du noch nicht zugestimmt.'}</p>
      <RechtLinks className="re-links-seite" />
    </>
  );
}

function KontoLoeschen({ k, onZurueck }: { k: KontoStand; onZurueck: () => void }) {
  const [wahl, setWahl] = useState<Record<string, string>>(() => Object.fromEntries(k.eigene.filter((w) => !w.mitleitung.length || w.gesperrt).map((w) => [w.id, 'loeschen'])));
  const [passwort, setPasswort] = useState('');
  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  const weg = k.eigene.filter((w) => wahl[w.id] === 'loeschen');
  const offen = k.eigene.some((w) => !wahl[w.id]);

  async function absenden(e: React.FormEvent) {
    e.preventDefault();
    setLaeuft(true);
    setFehler('');
    try {
      await kontoApi.loeschen(passwort, wahl);
      history.replaceState(null, '', location.pathname);
      location.reload();
    } catch (err) {
      setFehler((err as Error).message);
      setPasswort('');
      setLaeuft(false);
    }
  }

  return (
    <form className="ko-form" onSubmit={absenden}>
      <h3>Konto „{k.name}“ löschen</h3>
      <p className="ko-warnung">
        Das lässt sich nicht rückgängig machen. Gelöschte Welten sind sofort weg, auch für ihre Spieler, und lassen sich nicht zurückholen{k.geloeschte.length > 0 && ', ebenso die Welten, die schon gelöscht bereitliegen'}. Lade
        vorher deine Daten herunter, wenn du sie behalten willst.
      </p>
      <p className="ko-warnung">{aufbewahrungText(k.aufbewahrung)} Eine Löschliste sorgt dafür, dass dein Konto nach dem Zurückholen einer alten Sicherung wieder gelöscht wird.
      </p>
      {k.eigene.length > 0 && (
        <ul className="ko-liste">
          {k.eigene.map((w) => (
            <li key={w.id}>
              <b>{w.name}</b>
              {w.mitleitung.length && !w.gesperrt ? (
                <select value={wahl[w.id] ?? ''} aria-label={`Was geschieht mit „${w.name}“?`} onChange={(e) => setWahl({ ...wahl, [w.id]: e.target.value })}>
                  <option value="" disabled>
                    Bitte wählen …
                  </option>
                  {w.mitleitung.map((m) => (
                    <option key={m.id} value={m.id}>
                      an {m.anzeige} übergeben
                    </option>
                  ))}
                  <option value="loeschen">löschen</option>
                </select>
              ) : (
                <span>wird gelöscht{w.gesperrt && ' (gesperrt, lässt sich nicht übergeben)'}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      <label>
        Zur Bestätigung dein Passwort
        <input type="password" autoComplete="current-password" value={passwort} onChange={(e) => setPasswort(e.target.value)} />
      </label>
      {fehler && (
        <p className="ko-fehler" role="alert">
          {fehler}
        </p>
      )}
      <div className="knoepfe">
        <button type="button" onClick={onZurueck}>
          Abbrechen
        </button>
        <button type="submit" className="ko-gefahr" disabled={laeuft || offen || !passwort}>
          {weg.length ? `Konto und ${weg.length === 1 ? 'eine Welt' : `${weg.length} Welten`} endgültig löschen` : 'Konto endgültig löschen'}
        </button>
      </div>
    </form>
  );
}
