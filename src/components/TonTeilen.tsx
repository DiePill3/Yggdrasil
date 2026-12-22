// Ton der Spielleitung übertragen (P14) im 🎵-Feld: Die Spielleitung teilt den Ton eines Browser-Tabs, Spieler hören mit
// ihrer eigenen Lautstärke aus dem Musikfeld (P9). `useTon` hält Sender/Empfänger und hört auf die Live-Ereignisse
// „ton“ (Freigabe läuft/endet) und „tonsignal“ (Verbindungsaufbau, nur an diesen Tab). Technik: src/ton.ts.
import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import type { TonStand } from '../api';
import { useLive, useLiveAbfrage } from '../live';
import { lokalLaden } from '../musik';
import { TonEmpfaenger, TonSender, iceSetzen, mitIce, probeTon, tabTonHolen } from '../ton';
import type { HoererZustand } from '../ton';

export type Ton = ReturnType<typeof useTon>;

export function useTon(welt: string) {
  const [stand, setStand] = useState<TonStand | null>(null);
  const [, setNeu] = useState(0);
  const sender = useMemo(() => new TonSender(welt), [welt]);
  const empfaenger = useMemo(() => new TonEmpfaenger(welt, lokalLaden()), [welt]);

  useEffect(() => {
    const neu = () => setNeu((n) => n + 1);
    sender.onAenderung = neu;
    empfaenger.onAenderung = neu;
    // Freigabe in der Browser-Leiste beendet oder geteilten Tab geschlossen
    sender.onEnde = () => void sender.beenden().catch(() => {}).finally(() => setStand((s) => (s ? { ...s, aktiv: false, hier: false } : s)));
    // Tab geschlossen oder neu geladen: der Server beendet die Freigabe, wenn der Live-Kanal 15 s weg bleibt
    return () => {
      // Komponente weg (Weltwechsel, Abmelden): Freigabe dieses Tabs beenden
      if (sender.aktiv) void sender.beenden().catch(() => {});
      empfaenger.zerstoeren();
    };
  }, [welt, sender, empfaenger]);

  useLiveAbfrage(
    welt,
    async () => {
      const s = await api.ton(welt);
      iceSetzen(s.ice); // STUN/TURN aus „Übers Internet spielen“ (P18)
      setStand(s);
      if (s.hoeren) empfaenger.setFreigabe(s.aktiv && s.id ? s.id : null);
      else if (sender.aktiv && (!s.aktiv || s.id !== sender.id)) sender.lokalBeenden(); // anderer Tab hat übernommen oder beendet
    },
    (e) => e.art === 'ton',
  );

  useLive(welt, (e) => {
    if (e.art !== 'tonsignal') return;
    sender.signal(e);
    void empfaenger.signal(e);
  });

  return { stand, setStand, sender, empfaenger };
}

const ZUSTAND: Record<HoererZustand, string> = { verbindet: 'verbindet …', verbunden: 'hört zu', getrennt: 'getrennt' };

/** Hinweis, wenn die direkte Verbindung scheitert (P18): über das Internet braucht es meist einen TURN-Server */
function TurnHinweis({ dm }: { dm: boolean }) {
  return (
    <p className="mu-leise ton-text ton-turn">
      {mitIce()
        ? 'Die Verbindung kommt nicht zustande – Adresse und Zugangsdaten des TURN-Servers prüfen (🌐 Internet › Ton über das Internet).'
        : dm
          ? 'Keine direkte Verbindung. Sitzt der Spieler in einem anderen Netz, braucht Ton teilen meist einen eigenen TURN-Server: 🌐 Internet › Ton über das Internet.'
          : 'Keine direkte Verbindung zur Spielleitung. Über das Internet braucht es meist einen TURN-Server – die Spielleitung kann ihn unter „Übers Internet spielen“ eintragen.'}
    </p>
  );
}

/** Abschnitt im 🎵-Feld. `steuern`: Spielleitung (teilen, beenden); sonst Anzeige für Spieler mit Pegel. */
export function TonFeld({ welt, ton, steuern, musikPausieren }: { welt: string; ton: Ton; steuern: boolean; musikPausieren: () => Promise<boolean> }) {
  const { stand, setStand, sender, empfaenger } = ton;
  const [fehler, setFehler] = useState('');
  const [hinweis, setHinweis] = useState('');
  const [pegel, setPegel] = useState(0);

  // Pegel beim Spieler, solange das Feld offen ist (zeigt, dass Ton ankommt)
  const hoeren = !!stand?.hoeren && !!stand.aktiv;
  useEffect(() => {
    if (!hoeren) return;
    const uhr = window.setInterval(() => void empfaenger.pegel().then(setPegel, () => setPegel(0)), 250);
    return () => window.clearInterval(uhr);
  }, [hoeren, empfaenger]);

  async function teilen(probe: boolean) {
    setFehler('');
    setHinweis('');
    try {
      let quelle;
      if (probe) {
        const p = probeTon();
        quelle = { stream: p.stream, quelle: 'Probeton (A-Dur)', stoppen: p.stoppen };
      } else quelle = { ...(await tabTonHolen()), stoppen: undefined };
      await sender.starten(quelle.stream, quelle.quelle, quelle.stoppen);
      setHinweis((await musikPausieren()) ? 'Die Wiedergabeliste wurde pausiert, damit nicht zwei Musiken gleichzeitig laufen.' : '');
      setStand(await api.ton(welt));
    } catch (e) {
      // Abbrechen im Auswahlfenster meldet der Browser genauso wie eine Sperre – daher nur ein leiser Hinweis
      if (e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'AbortError'))
        return setHinweis('Keine Freigabe – abgebrochen oder vom Browser nicht erlaubt (Chrome oder Edge nutzen).');
      setFehler(e instanceof Error ? e.message : String(e));
    }
  }

  async function beenden() {
    setFehler('');
    setHinweis('');
    try {
      await sender.beenden(true);
      setStand(await api.ton(welt));
    } catch (e) {
      setFehler(e instanceof Error ? e.message : String(e));
    }
  }

  if (!steuern) {
    if (!hoeren) return null;
    const z = empfaenger.zustand;
    return (
      <div className="ton ton-hoeren">
        <div className="ton-zeile">
          <span className={`ton-punkt ${z}`} />
          <span className="mu-name">
            Die Spielleitung teilt Ton
            <span className="mu-leise"> · {z === 'verbunden' ? 'verbunden' : z === 'verbindet' ? 'verbindet …' : 'getrennt, neuer Versuch …'}</span>
          </span>
        </div>
        <div className="ton-pegel" title="Pegel des empfangenen Tons" aria-label="Empfangspegel">
          <span style={{ width: `${Math.round(Math.min(1, pegel * 1.6) * 100)}%` }} />
        </div>
        {z === 'getrennt' && <TurnHinweis dm={false} />}
      </div>
    );
  }

  const hier = sender.aktiv;
  const woanders = !hier && !!stand?.aktiv;
  const hoerer = [...sender.hoerer.values()];
  return (
    <div className="ton">
      <div className="ton-zeile">
        <b className="mu-name">Ton aus einem Browser-Tab</b>
        {hier && <span className="ton-live">● teilt</span>}
      </div>
      {hier ? (
        <>
          <div className="mu-leise ton-quelle" title={sender.quelle}>
            Quelle: {sender.quelle}
          </div>
          <ul className="ton-hoerer">
            {hoerer.map((h) => (
              <li key={h.tab}>
                <span className={`ton-punkt ${h.zustand}`} />
                <span className="mu-name">{h.name}</span>
                <span className="mu-leise">{ZUSTAND[h.zustand]}</span>
              </li>
            ))}
            {!hoerer.length && <li className="mu-leise">Noch kein Spieler verbunden – wer den Spieltisch öffnet, wird automatisch verbunden.</li>}
          </ul>
          {hoerer.some((h) => h.zustand === 'getrennt') && <TurnHinweis dm />}
          <button onClick={() => void beenden()}>⏹ Freigabe beenden</button>
        </>
      ) : (
        <>
          {woanders && (
            <div className="ton-zeile">
              <span className="mu-name mu-leise">Ein anderer Tab der Spielleitung teilt gerade Ton.</span>
              <button onClick={() => void beenden()}>⏹ Beenden</button>
            </div>
          )}
          <div className="ton-zeile">
            <button className="primaer" onClick={() => void teilen(false)} title="Einen Browser-Tab wählen und seinen Ton an alle Spieler senden">
              🎵 Ton teilen
            </button>
            <button onClick={() => void teilen(true)} title="Kurzer Dreiklang zum Prüfen, ob bei allen etwas ankommt">
              🔔 Probeton
            </button>
          </div>
          <p className="mu-leise ton-text">
            Musik in einem anderen Tab starten (z. B. Spotify oder YouTube), dann „Ton teilen“, den Tab wählen und „Tab-Audio teilen“
            anhaken. Gesendet wird nur der Ton, das Bild wird sofort verworfen.
          </p>
          <details className="ton-grenzen">
            <summary>Grenzen und Hinweise</summary>
            <ul>
              <li>Tab-Ton geben Chrome und Edge frei; Firefox nur eingeschränkt, Safari gar nicht.</li>
              <li>Die Freigabe muss in jeder Sitzung (nach jedem Neuladen) neu bestätigt werden.</li>
              <li>Teilen geht nur, wenn Yggdrasil über localhost (am Server-Rechner) oder HTTPS geöffnet ist.</li>
              <li>Spieler hören mit kurzer Verzögerung; Lautstärke und Stumm regelt jeder selbst.</li>
              <li>Der Ton geht direkt von Browser zu Browser im eigenen Netz, ohne fremde Server. Aus anderen Netzen (über das Internet) klappt die Verbindung meist nur mit einem eigenen TURN-Server (🌐 Internet › Ton über das Internet).</li>
              <li>Nichts wird aufgenommen, heruntergeladen oder gespeichert.</li>
              <li>Läuft eine Wiedergabeliste, wird sie beim Teilen pausiert.</li>
            </ul>
          </details>
          <p className="mu-leise ton-text ton-recht">
            Streamingdienste erlauben laut ihren Nutzungsbedingungen meist nur das Hören für dich selbst. Ob du den Ton in deiner
            privaten Runde teilen darfst, liegt in deiner Verantwortung.
          </p>
        </>
      )}
      {hinweis && <p className="mu-leise ton-text">{hinweis}</p>}
      {fehler && <p className="mu-fehler">{fehler}</p>}
    </div>
  );
}
