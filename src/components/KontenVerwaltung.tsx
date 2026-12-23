// Einfache Kontenverwaltung für Admins (P23; Ausbau in P27): Registrierung, Einladungen, Konten, Welten mit Größe und Besitzer.
import { useEffect, useState } from 'react';
import { internetApi } from '../api';
import { datum, datumZeit, groesse, kontoApi, kontoLinkAdresse } from '../konten';
import type { Registrierung, Verwaltung, VerwaltungAktion, VerwaltungKonto } from '../konten';
import { meinKonto } from '../ich';
import { LinkZeigen } from './KontoTeile';
import SicherungKnopf from './SicherungKnopf';

const ARTEN: { id: Registrierung; text: string }[] = [
  { id: 'aus', text: 'Aus: niemand kann ein Konto anlegen' },
  { id: 'einladung', text: 'Nur mit Einladung' },
  { id: 'offen', text: 'Offen: jeder, nach Freigabe durch einen Admin' },
];

export default function KontenVerwaltung() {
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
  return (
    <>
      {fehler && (
        <p className="ko-fehler" role="alert">
          {fehler}
        </p>
      )}
      <div className="knoepfe">
        <SicherungKnopf immer />
      </div>
      <h3>Registrierung</h3>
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
          <button type="submit" className="primaer" disabled={laeuft}>
            Einladung erstellen
          </button>
        </form>
      )}
      {link && <LinkZeigen key={link.adresse} adresse={link.adresse}>{link.text}</LinkZeigen>}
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

      <h3>Konten</h3>
      <ul className="ko-liste">
        {[...v.konten]
          .sort((a, b) => Number(b.wartet) - Number(a.wartet) || a.name.localeCompare(b.name, 'de'))
          .map((k) => (
            <li key={k.id}>
              <span className="ko-wer">
                <b>{k.anzeige}</b> <span className="leise">{k.name}</span>
                {k.admin && <span className="ko-marke">Admin</span>}
                {k.wartet && <span className="ko-marke warnt">wartet auf Freigabe</span>}
                {k.gesperrt && <span className="ko-marke warnt">gesperrt</span>}
                {k.ohnePasswort && <span className="ko-marke warnt">ohne Passwort</span>}
                <small className="leise">
                  {k.welten === 1 ? '1 Welt' : `${k.welten} Welten`}, {groesse(k.groesse)} · seit {datum(k.erstellt)}
                </small>
              </span>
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
                  onClick={() => {
                    if (!k.gesperrt && !confirm(`${k.anzeige} sperren? Alle Geräte werden sofort abgemeldet. Spieler und Mitspielleitungen der Welten behalten ihren Zugang.`)) return;
                    void los({ aktion: k.gesperrt ? 'entsperren' : 'sperren', id: k.id });
                  }}
                >
                  {k.gesperrt ? 'Entsperren' : 'Sperren'}
                </button>
              )}
              {k.id !== ich && k.welten === 0 && (
                <button className="gefahr" disabled={laeuft} onClick={() => confirm(`Konto von ${k.anzeige} endgültig löschen?`) && void los({ aktion: 'loeschen', id: k.id })}>
                  {k.wartet ? 'Ablehnen' : 'Löschen'}
                </button>
              )}
            </li>
          ))}
      </ul>

      <h3>Welten</h3>
      <p className="leise">Als Admin siehst du Name, Größe und Besitzer. Öffnen können eine Welt nur ihr Besitzer, die Mitspielleitungen und ihre Spieler.</p>
      <ul className="ko-liste">
        {[...ohneBesitzer, ...v.welten.filter((w) => w.besitzer)].map((w) => (
          <li key={w.id}>
            <span className="ko-wer">
              <b>{w.name}</b>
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
          </li>
        ))}
      </ul>
    </>
  );
}
