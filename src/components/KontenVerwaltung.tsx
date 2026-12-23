// Verwaltung für Admins (P23, P27): Konten, Einladungen und Registrierung, Grenzen, Welten (nur Name, Größe, Besitzer), Protokoll.
import { useEffect, useState } from 'react';
import { internetApi } from '../api';
import { datum, datumZeit, groesse, kontoApi, kontoLinkAdresse } from '../konten';
import type { Registrierung, Verwaltung, VerwaltungAktion, VerwaltungKonto } from '../konten';
import { meinKonto } from '../ich';
import { LinkZeigen } from './KontoTeile';
import { SpeicherBalken } from './WeltSpeicher';
import { GrenzenFelder, Protokoll, Vorgaben } from './VerwaltungTeile';
import SicherungKnopf from './SicherungKnopf';
import { GemeldeteInhalte, Rechtliches, SperrForm } from './RechtVerwaltung';

const ARTEN: { id: Registrierung; text: string }[] = [
  { id: 'aus', text: 'Aus: niemand kann ein Konto anlegen' },
  { id: 'einladung', text: 'Nur mit Einladung' },
  { id: 'offen', text: 'Offen: jeder, nach Freigabe durch einen Admin' },
];

const BEREICHE = { konten: 'Konten', einladungen: 'Einladungen', grenzen: 'Grenzen', welten: 'Welten', rechtliches: 'Rechtliches', meldungen: 'Meldungen', sicherung: 'Sicherung', protokoll: 'Protokoll' };
type Bereich = keyof typeof BEREICHE;

export default function KontenVerwaltung() {
  const [bereich, setBereich] = useState<Bereich>('konten');
  const [suche, setSuche] = useState('');
  const [grenzenVon, setGrenzenVon] = useState<string | null>(null);
  /** Konto oder Welt, deren Sperre gerade begründet wird (P29) */
  const [sperrenVon, setSperrenVon] = useState<string | null>(null);
  const [v, setV] = useState<Verwaltung | null>(null);
  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  const [link, setLink] = useState<{ adresse: string; text: string } | null>(null);
  const [tage, setTage] = useState(7);
  const [notiz, setNotiz] = useState('');
  const [basis, setBasis] = useState('');
  const ich = meinKonto()?.id;

  useEffect(() => {
    kontoApi.verwaltung().then(setV, (e) => setFehler((e as Error).message));
    // Links beginnen mit der Adresse von außen, wenn der Internet-Assistent eine kennt
    internetApi.stand().then((s) => setBasis(s.einladungsBasis), () => {});
  }, []);

  /** Nach Änderungen an Rechtstexten und Meldungen (P29): Zahlen und Hinweise nachziehen */
  const auffrischen = () => void kontoApi.verwaltung().then(setV, () => {});

  async function los(a: VerwaltungAktion) {
    setLaeuft(true);
    setFehler('');
    setLink(null);
    try {
      const r = await kontoApi.verwalten(a);
      setV(r.stand);
      return r;
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setLaeuft(false);
    }
  }

  async function zuruecksetzen(k: VerwaltungKonto) {
    const r = await los({ aktion: 'zuruecksetzen', id: k.id });
    if (r?.link)
      setLink({
        adresse: kontoLinkAdresse({ art: 'zuruecksetzen', schluessel: r.link.schluessel }, basis),
        text: `Mit diesem Link setzt ${k.anzeige} ein neues Passwort. Er gilt bis ${datumZeit(r.link.bis)}.`,
      });
  }

  if (!v) return <p className="leise">{fehler || 'Lade …'}</p>;
  const ohneBesitzer = v.welten.filter((w) => !w.besitzer);
  const wartend = v.konten.filter((k) => k.wartet).length;
  const gesucht = suche.trim().toLowerCase();
  const konten = [...v.konten]
    .filter((k) => !gesucht || k.name.includes(gesucht) || k.anzeige.toLowerCase().includes(gesucht))
    .sort((a, b) => Number(b.wartet) - Number(a.wartet) || a.name.localeCompare(b.name, 'de'));
  return (
    <>
      <nav className="ko-reiter ko-bereiche" aria-label="Bereiche der Verwaltung">
        {(Object.keys(BEREICHE) as Bereich[]).map((b) => (
          <button
            key={b}
            className={b === bereich ? 'aktiv' : ''}
            aria-pressed={b === bereich}
            onClick={() => {
              setBereich(b);
              setLink(null);
              setFehler('');
            }}
          >
            {BEREICHE[b]}
            {b === 'konten' && wartend > 0 && ` (${wartend} neu)`}
            {b === 'rechtliches' && v.fehlt.length > 0 && ' (fehlt)'}
            {b === 'meldungen' && v.offeneMeldungen > 0 && ` (${v.offeneMeldungen} offen)`}
          </button>
        ))}
      </nav>
      {fehler && (
        <p className="ko-fehler" role="alert">
          {fehler}
        </p>
      )}
      {link && <LinkZeigen key={link.adresse} adresse={link.adresse}>{link.text}</LinkZeigen>}
      {bereich === 'einladungen' && (
        <>
          <h3>Registrierung</h3>
          {v.fehlt.length > 0 && (
            <div className="ko-warnung">
              Neue Konten sind erst möglich, wenn Impressum, Datenschutz und Nutzungsregeln veröffentlicht sind. Bis dahin bleibt die Registrierung zu, auch für schon verschickte Einladungen.
              <ul>
                {v.fehlt.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
              <button onClick={() => setBereich('rechtliches')}>Seiten ausfüllen</button>
            </div>
          )}
          <select value={v.registrierung} disabled={laeuft} aria-label="Registrierung" onChange={(e) => void los({ aktion: 'registrierung', art: e.target.value as Registrierung })}>
            {ARTEN.map((a) => (
              <option key={a.id} value={a.id}>
                {a.text}
              </option>
            ))}
          </select>
          {v.registrierung !== 'aus' && (
            <form
              className="ko-zeile"
              onSubmit={async (e) => {
                e.preventDefault();
                const r = await los({ aktion: 'einladen', tage, notiz });
                if (!r?.einladung) return;
                setNotiz('');
                setLink({ adresse: kontoLinkAdresse({ art: 'registrieren', schluessel: r.einladung.schluessel }, basis), text: `Einladung für ein neues Konto, gültig bis ${datumZeit(r.einladung.bis)}.` });
              }}
            >
              <label>
                Notiz (nur für dich)
                <input value={notiz} maxLength={80} placeholder="Für wen ist die Einladung?" onChange={(e) => setNotiz(e.target.value)} />
              </label>
              <select value={tage} aria-label="Gültigkeit" onChange={(e) => setTage(Number(e.target.value))}>
                <option value={1}>1 Tag gültig</option>
                <option value={7}>7 Tage gültig</option>
                <option value={30}>30 Tage gültig</option>
              </select>
              <button type="submit" className="primaer" disabled={laeuft || v.fehlt.length > 0}>
                Einladung erstellen
              </button>
            </form>
          )}
          {v.einladungen.length > 0 && (
            <ul className="ko-liste">
              {v.einladungen.map((e) => (
                <li key={e.id}>
                  <span className="ko-wer">
                    {e.notiz || 'Einladung ohne Notiz'} <small className="leise">offen bis {datumZeit(e.bis)}</small>
                  </span>
                  <button disabled={laeuft} onClick={() => void los({ aktion: 'widerrufen', id: e.id })}>
                    Widerrufen
                  </button>
                </li>
              ))}
            </ul>
          )}

        </>
      )}

      {bereich === 'konten' && (
        <>
          <div className="ko-zeile">
            <label>
              Konto suchen
              <input type="search" value={suche} placeholder="Name" onChange={(e) => setSuche(e.target.value)} />
            </label>
          </div>
          {!konten.length && <p className="leise">Kein Konto passt dazu.</p>}
          <ul className="ko-liste">
            {konten.map((k) => (
                <li key={k.id}>
                  <span className="ko-wer">
                    <b>{k.anzeige}</b> <span className="leise">{k.name}</span>
                    {k.admin && <span className="ko-marke">Admin</span>}
                    {k.wartet && <span className="ko-marke warnt">wartet auf Freigabe</span>}
                    {k.gesperrt && <span className="ko-marke warnt">gesperrt</span>}
                    {k.eigentlichGeloescht && <span className="ko-marke warnt">steht auf der Löschliste, ist aber der letzte Admin</span>}
                    {k.ohnePasswort && <span className="ko-marke warnt">ohne Passwort</span>}
                    <small className="leise">
                      {k.welten === 1 ? '1 Welt' : `${k.welten} Welten`}
                      {k.geloeschte > 0 && ` und ${k.geloeschte} gelöschte`}, {groesse(k.groesse)}
                      {k.grenzen.speicher !== null && ` von ${groesse(k.grenzen.speicher)}`} · seit {datum(k.erstellt)} · {k.zuletzt ? `zuletzt da am ${datum(k.zuletzt)}` : 'noch nie angemeldet'}
                      {!v.fehlt.length && ` · ${k.zustimmung ? `Regeln: Fassung ${k.zustimmung.regeln} am ${datum(k.zustimmung.am)}${k.zustimmung.aktuell ? '' : ', neue offen'}` : 'Regeln noch nicht zugestimmt'}`}
                    </small>
                  </span>
                  <button aria-expanded={grenzenVon === k.id} onClick={() => setGrenzenVon(grenzenVon === k.id ? null : k.id)}>
                    Grenzen{Object.keys(k.ausnahmen).length > 0 && ' *'}
                  </button>
                  {k.wartet && (
                    <button className="primaer" disabled={laeuft} onClick={() => void los({ aktion: 'freigeben', id: k.id })}>
                      Freigeben
                    </button>
                  )}
                  {!k.wartet && (
                    <button disabled={laeuft || k.gesperrt} title="Einmaligen Link für ein neues Passwort erstellen" onClick={() => void zuruecksetzen(k)}>
                      Passwort-Link
                    </button>
                  )}
                  {!k.wartet && !k.gesperrt && (
                    <button
                      disabled={laeuft}
                      onClick={() => {
                        if (!k.admin && !confirm(`${k.anzeige} zum Admin machen? Admins verwalten Konten und den Zugang aus dem Internet.`)) return;
                        if (k.admin && k.id === ich && !confirm('Deine eigene Admin-Rolle abgeben?')) return;
                        void los({ aktion: 'admin', id: k.id, an: !k.admin }).then((r) => r && k.id === ich && location.reload());
                      }}
                    >
                      {k.admin ? 'Admin-Rolle entziehen' : 'Zum Admin machen'}
                    </button>
                  )}
                  {k.id !== ich && !k.wartet && (
                    <button
                      disabled={laeuft}
                      aria-expanded={k.gesperrt ? undefined : sperrenVon === k.id}
                      onClick={() => (k.gesperrt ? void los({ aktion: 'entsperren', id: k.id }) : setSperrenVon(sperrenVon === k.id ? null : k.id))}
                    >
                      {k.gesperrt ? 'Entsperren' : 'Sperren …'}
                    </button>
                  )}
                  {k.id !== ich && k.welten + k.geloeschte === 0 && (
                    <button className="gefahr" disabled={laeuft} onClick={() => confirm(`Konto von ${k.anzeige} endgültig löschen?`) && void los({ aktion: 'loeschen', id: k.id })}>
                      {k.wartet ? 'Ablehnen' : 'Löschen'}
                    </button>
                  )}
                  {sperrenVon === k.id && !k.gesperrt && (
                    <SperrForm
                      was={k.anzeige}
                      welten={k.welten}
                      laeuft={laeuft}
                      onAbbrechen={() => setSperrenVon(null)}
                      onSperren={(grund, mit) => void los({ aktion: 'sperren', id: k.id, ...(mit ? { welten: true, grund } : {}) }).then((r) => r && setSperrenVon(null))}
                    />
                  )}
                  {grenzenVon === k.id && (
                    <div className="ko-grenzen-konto">
                      <SpeicherBalken belegt={k.groesse} grenze={k.grenzen.speicher} hinweis={false} />
                      <GrenzenFelder
                        werte={k.ausnahmen}
                        standard={k.admin ? { speicher: null, welten: null, spieler: null, datei: null, dokument: null } : v.standard}
                        laeuft={laeuft}
                        onSpeichern={(g) => void los({ aktion: 'grenzen', id: k.id, grenzen: g }).then((r) => r && setGrenzenVon(null))}
                      >
                        <button type="button" onClick={() => setGrenzenVon(null)}>
                          Abbrechen
                        </button>
                      </GrenzenFelder>
                    </div>
                  )}
                </li>
              ))}
          </ul>
        </>
      )}

      {bereich === 'sicherung' && (
        <>
          <p className="leise">Automatische Sicherung aller Welten: Stand, Zeitplan, Welt zurückholen.</p>
          <div className="knoepfe">
            <SicherungKnopf immer />
          </div>
        </>
      )}
      {bereich === 'rechtliches' && <Rechtliches onGeaendert={auffrischen} />}
      {bereich === 'meldungen' && <GemeldeteInhalte gesperrt={new Set(v.welten.filter((w) => w.sperre).map((w) => w.id))} laeuft={laeuft} los={los} onGeaendert={auffrischen} />}
      {bereich === 'grenzen' && <Vorgaben v={v} laeuft={laeuft} los={los} />}
      {bereich === 'protokoll' && <Protokoll v={v} laeuft={laeuft} los={los} />}

      {bereich === 'welten' && (
        <>
          <p className="leise">Als Admin siehst du Name, Größe und Besitzer. Öffnen können eine Welt nur ihr Besitzer, die Mitspielleitungen und ihre Spieler.</p>
          <ul className="ko-liste">
            {[...ohneBesitzer, ...v.welten.filter((w) => w.besitzer)].map((w) => (
              <li key={w.id}>
                <span className="ko-wer">
                  <b>{w.name}</b>
                  {w.sperre && <span className="ko-marke warnt">gesperrt{w.sperre.mitKonto && ' mit dem Konto'}</span>}
                  {w.geloescht && <span className="ko-marke">vom Besitzer gelöscht</span>}
                  <small className="leise">
                    {groesse(w.groesse)} · {w.besitzer ? `gehört ${v.konten.find((k) => k.id === w.besitzer)?.anzeige ?? '?'}` : 'ohne Besitzer, für niemanden sichtbar'}
                  </small>
                </span>
                {!w.besitzer && (
                  <select value="" disabled={laeuft} aria-label={`Besitzer für „${w.name}“`} onChange={(e) => void los({ aktion: 'zuordnen', welt: w.id, id: e.target.value })}>
                    <option value="" disabled>
                      Besitzer wählen …
                    </option>
                    {v.konten
                      .filter((k) => !k.wartet)
                      .map((k) => (
                        <option key={k.id} value={k.id}>
                          {k.anzeige}
                        </option>
                      ))}
                  </select>
                )}
                {w.besitzer && (
                  <button
                    disabled={laeuft}
                    aria-expanded={w.sperre ? undefined : sperrenVon === `w:${w.id}`}
                    onClick={() => (w.sperre ? void los({ aktion: 'weltEntsperren', welt: w.id }) : setSperrenVon(sperrenVon === `w:${w.id}` ? null : `w:${w.id}`))}
                  >
                    {w.sperre ? 'Entsperren' : 'Sperren …'}
                  </button>
                )}
                {sperrenVon === `w:${w.id}` && !w.sperre && (
                  <SperrForm
                    was={w.name}
                    laeuft={laeuft}
                    onAbbrechen={() => setSperrenVon(null)}
                    onSperren={(grund) => void los({ aktion: 'weltSperren', welt: w.id, grund }).then((r) => r && setSperrenVon(null))}
                  />
                )}
                {w.sperre && (
                  <div className="ko-grenzen-konto">
                    <b>Grund</b> <small className="leise">seit {datumZeit(w.sperre.am)}</small>
                    <blockquote className="re-roh">{w.sperre.grund}</blockquote>
                    {w.sperre.stellungnahmen.map((s) => (
                      <div key={s.am}>
                        <b>Stellungnahme</b> <small className="leise">{datumZeit(s.am)}</small>
                        <blockquote className="re-roh">{s.text}</blockquote>
                      </div>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
