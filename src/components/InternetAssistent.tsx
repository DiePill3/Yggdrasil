// Assistent „Übers Internet spielen“ (P18, nur Spielleitung): Weg wählen (Cloudflare-Tunnel oder Tailscale), Passwort
// setzen, Tunnel starten/stoppen bzw. Tailnet-Adresse wählen, Verbindung testen, STUN/TURN für Ton teilen (P14) eintragen,
// Hinweise zur Bandbreite. Der Server erkennt die Programme nur (nichts wird heruntergeladen): server/internet.mjs.
import { useEffect, useState } from 'react';
import { internetApi } from '../api';
import type { InternetStand, InternetTest } from '../api';
import '../styles/internet.css';
import { useDialog } from './Dialog';
import KontenEinrichten from './KontenEinrichten';

const SEITE_CLOUDFLARED = 'https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/';
const SEITE_TAILSCALE = 'https://tailscale.com/download';

type Schritt = 'weg' | 'schutz' | 'verbinden' | 'testen' | 'ton' | 'bandbreite';
const SCHRITTE: { id: Schritt; label: string }[] = [
  { id: 'weg', label: '1 · Weg' },
  { id: 'schutz', label: '2 · Schutz' },
  { id: 'verbinden', label: '3 · Verbinden' },
  { id: 'testen', label: '4 · Testen' },
  { id: 'ton', label: 'Ton (TURN)' },
  { id: 'bandbreite', label: 'Bandbreite' },
];

const mb = (b: number) => `${(b / 1024 / 1024).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB`;

async function kopieren(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function Kopierfeld({ wert }: { wert: string }) {
  const [ok, setOk] = useState<boolean | null>(null);
  return (
    <div className="in-kopier">
      <input readOnly value={wert} onFocus={(e) => e.target.select()} aria-label="Adresse" />
      <button onClick={async () => setOk(await kopieren(wert))} title="In die Zwischenablage">
        📋
      </button>
      {ok !== null && <span className="leise">{ok ? 'Kopiert ✓' : 'Markieren und kopieren'}</span>}
    </div>
  );
}

function Werkzeugzeile({ name, w, seite }: { name: string; w: { da: boolean; version?: string; pfad?: string }; seite: string }) {
  return w.da ? (
    <p className="in-ok" title={w.pfad}>
      ✓ {name} gefunden <span className="leise">({w.version || w.pfad})</span>
    </p>
  ) : (
    <p className="in-fehlt">
      ✗ {name} nicht gefunden.{' '}
      <a href={seite} target="_blank" rel="noopener noreferrer">
        Offizielle Installationsseite ↗
      </a>{' '}
      <span className="leise">– Yggdrasil lädt selbst nichts herunter. Danach „Neu prüfen“.</span>
    </p>
  );
}

export default function InternetAssistent({ welt, onSchliessen }: { welt?: string; onSchliessen: () => void }) {
  const dialogRef = useDialog(onSchliessen);
  const [stand, setStand] = useState<InternetStand | null>(null);
  const [schritt, setSchritt] = useState<Schritt>('weg');
  const [laeuft, setLaeuft] = useState('');
  const [fehler, setFehler] = useState('');
  const [pw, setPw] = useState({ alt: '', neu: '', wdh: '' });
  const [pwOk, setPwOk] = useState('');
  const [test, setTest] = useState<(InternetTest & { adresse: string }) | null>(null);
  const [testAdresse, setTestAdresse] = useState('');
  const [basis, setBasis] = useState('');
  const [ice, setIce] = useState<{ urls: string; username: string; credential: string }[]>([]);
  const [iceOk, setIceOk] = useState(false);
  const [dateien, setDateien] = useState<Awaited<ReturnType<typeof internetApi.dateien>> | null>(null);
  const [abgemeldet, setAbgemeldet] = useState(false);

  function uebernehmen(s: InternetStand) {
    setStand(s);
    setBasis(s.einstellungen.basis);
    setIce(s.einstellungen.ice.map((e) => ({ urls: String(e.urls ?? ''), username: e.username ?? '', credential: String(e.credential ?? '') })));
  }

  async function los<T>(was: string, f: () => Promise<T>): Promise<T | undefined> {
    setLaeuft(was);
    setFehler('');
    try {
      return await f();
    } catch (e) {
      setFehler(e instanceof Error ? e.message : String(e));
      return undefined;
    } finally {
      setLaeuft('');
    }
  }

  useEffect(() => {
    void los('laden', async () => {
      const s = await internetApi.stand();
      uebernehmen(s);
      if (s.einstellungen.weg) setSchritt(s.schutz.passwort ? 'verbinden' : 'schutz');
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps


  // Tunnel startet noch (Adresse fehlt): nachfragen
  const wartet = !!stand?.tunnel.laeuft && !stand.tunnel.adresse;
  useEffect(() => {
    if (!wartet) return;
    const uhr = window.setInterval(() => void internetApi.stand().then(setStand, () => {}), 1500);
    return () => window.clearInterval(uhr);
  }, [wartet]);

  useEffect(() => {
    if (schritt === 'bandbreite' && welt && !dateien) void internetApi.dateien(welt).then(setDateien, () => {});
  }, [schritt, welt, dateien]);

  if (!stand)
    return (
      <div className="dialog-hintergrund" onClick={onSchliessen}>
        <div ref={dialogRef} className="dialog in-dialog" onClick={(e) => e.stopPropagation()}>
          <p className="leise">{fehler || 'Lade …'}</p>
        </div>
      </div>
    );

  const { werkzeuge: wz, tunnel, einstellungen: e, schutz } = stand;
  const weg = e.weg;
  const ts = wz.tailscale.status;

  async function wegWaehlen(neu: InternetStand['einstellungen']['weg']) {
    const s = await los('weg', () => internetApi.aktion({ aktion: 'einstellungen', weg: neu }));
    if (s) {
      uebernehmen(s);
      setSchritt(s.schutz.passwort ? 'verbinden' : 'schutz');
    }
  }

  async function passwortSetzen(ev: React.FormEvent) {
    ev.preventDefault();
    setPwOk('');
    if (pw.neu !== pw.wdh) return setFehler('Die beiden Passwörter stimmen nicht überein.');
    const s = await los('pw', () => internetApi.aktion({ aktion: 'passwort', passwort: pw.neu, alt: schutz.passwort ? pw.alt : undefined }));
    if (s) {
      uebernehmen(s);
      setPw({ alt: '', neu: '', wdh: '' });
      setPwOk('Passwort gespeichert. Ab jetzt meldet sich die Spielleitung auf jedem Gerät damit an (dieser Tab bleibt angemeldet).');
    }
  }

  async function testen(adresse: string) {
    setTest(null);
    const r = await los('test', () => internetApi.aktion<InternetTest>({ aktion: 'testen', adresse }));
    if (r) setTest({ ...r, adresse });
  }

  const tsOptionen: { wert: string; text: string }[] = [];
  if (ts?.dns) tsOptionen.push({ wert: `https://${ts.dns}`, text: `https://${ts.dns} – mit „tailscale serve“ (HTTPS, empfohlen)` });
  if (!stand.lokal) {
    if (ts?.dns) tsOptionen.push({ wert: `http://${ts.dns}:${stand.port}`, text: `http://${ts.dns}:${stand.port} – direkt (ohne HTTPS)` });
    for (const ip of ts?.ips ?? [])
      if (!ip.includes(':')) tsOptionen.push({ wert: `http://${ip}:${stand.port}`, text: `http://${ip}:${stand.port} – direkt über die Tailnet-IP` });
  }
  const zielTest = stand.einladungsBasis || testAdresse;

  return (
    <div className="dialog-hintergrund" onClick={onSchliessen}>
      <div ref={dialogRef} className="dialog in-dialog" onClick={(ev) => ev.stopPropagation()} role="dialog" aria-label="Übers Internet spielen">
        <div className="dialog-kopf">
          <h2>🌐 Übers Internet spielen</h2>
          <button onClick={onSchliessen} title="Schließen">
            ✕
          </button>
        </div>
        <nav className="in-schritte">
          {SCHRITTE.map((s) => (
            <button key={s.id} className={schritt === s.id ? 'primaer' : ''} onClick={() => setSchritt(s.id)}>
              {s.label}
            </button>
          ))}
        </nav>
        <div className="in-status">
          <span>
            Weg: <b>{weg === 'cloudflare' ? 'Cloudflare-Tunnel' : weg === 'tailscale' ? 'Tailscale' : 'noch nicht gewählt'}</b>
          </span>
          <span className={schutz.passwort ? 'in-ok' : 'in-fehlt'}>{schutz.konten ? '🔒 Benutzerkonten' : schutz.passwort ? '🔒 Passwort gesetzt' : '🔓 kein Passwort'}</span>
          {tunnel.laeuft && <span className="in-live">● Tunnel läuft – Yggdrasil ist öffentlich erreichbar</span>}
        </div>

        {schritt === 'weg' && (
          <section>
            <p>
              Spieler außerhalb deines Netzes kommen auf zwei Wegen herein, beide ohne Freigabe im Router. Wähle einen; du kannst
              jederzeit wechseln.
            </p>
            <div className="in-wege">
              <div className={`in-weg ${weg === 'cloudflare' ? 'gewaehlt' : ''}`}>
                <h3>☁️ Cloudflare-Tunnel</h3>
                <ul className="in-plus">
                  <li>Spieler brauchen nur den Einladungslink – nichts installieren.</li>
                  <li>HTTPS ist gleich dabei (Ton teilen, Zwischenablage).</li>
                  <li>Kein Konto nötig für den „Schnellen Tunnel“.</li>
                </ul>
                <ul className="in-minus">
                  <li>Yggdrasil ist dann öffentlich im Internet erreichbar – nur mit Passwort und Einladungslinks geschützt.</li>
                  <li>Die Adresse ändert sich bei jedem Start; Links neu verschicken.</li>
                  <li>Der Verkehr läuft über Cloudflare.</li>
                </ul>
                <Werkzeugzeile name="cloudflared" w={wz.cloudflared} seite={SEITE_CLOUDFLARED} />
                <button className={weg === 'cloudflare' ? 'primaer' : ''} disabled={!!laeuft} onClick={() => void wegWaehlen('cloudflare')}>
                  {weg === 'cloudflare' ? '✓ Gewählt' : 'Diesen Weg nehmen'}
                </button>
              </div>
              <div className={`in-weg ${weg === 'tailscale' ? 'gewaehlt' : ''}`}>
                <h3>🔐 Tailscale</h3>
                <ul className="in-plus">
                  <li>Nichts ist öffentlich: nur Geräte in deinem Tailnet kommen heran.</li>
                  <li>Die Adresse bleibt immer gleich.</li>
                  <li>Mit „tailscale serve“ auch HTTPS.</li>
                </ul>
                <ul className="in-minus">
                  <li>Jeder Spieler installiert einmal die Tailscale-App und tritt deinem Tailnet bei (Einladung aus der Tailscale-Verwaltung).</li>
                  <li>Du brauchst ein Tailscale-Konto.</li>
                </ul>
                <Werkzeugzeile name="Tailscale" w={wz.tailscale} seite={SEITE_TAILSCALE} />
                <button className={weg === 'tailscale' ? 'primaer' : ''} disabled={!!laeuft} onClick={() => void wegWaehlen('tailscale')}>
                  {weg === 'tailscale' ? '✓ Gewählt' : 'Diesen Weg nehmen'}
                </button>
              </div>
            </div>
            <div className="knoepfe">
              <button disabled={!!laeuft} onClick={() => void los('neu', async () => uebernehmen(await internetApi.stand(true)))}>
                ↻ Neu prüfen
              </button>
              {weg && (
                <button className="mini" onClick={() => void wegWaehlen('')} title="Nur im eigenen Netz spielen">
                  Keinen Weg (nur eigenes Netz)
                </button>
              )}
            </div>
          </section>
        )}

        {schritt === 'schutz' && (
          <section>
            <p>
              Sobald Yggdrasil von außen erreichbar ist, braucht die Spielleitung ein Passwort – ohne Passwort wäre jeder Besucher
              Spielleitung. Den Tunnel startet der Assistent erst, wenn eines gesetzt ist.
            </p>
            {schutz.konten ? (
              <p className="in-ok">✓ Benutzerkonten sind eingeschaltet. Jede Spielleitung hat ihr eigenes Passwort; verwalten kannst du sie unter 👤 → Verwaltung.</p>
            ) : schutz.passwort ? (
              <p className="in-ok">✓ Passwort gesetzt {schutz.quelle && <span className="leise">({schutz.quelle})</span>}</p>
            ) : (
              <p className="in-fehlt">Noch kein Passwort gesetzt.</p>
            )}
            {schutz.aenderbar ? (
              <form className="in-pw" onSubmit={passwortSetzen}>
                {schutz.passwort && (
                  <input type="password" autoComplete="current-password" placeholder="Bisheriges Passwort" value={pw.alt} onChange={(ev) => setPw({ ...pw, alt: ev.target.value })} />
                )}
                <input
                  type="password"
                  autoComplete="new-password"
                  placeholder={`Neues Passwort (mind. ${schutz.min} Zeichen)`}
                  value={pw.neu}
                  onChange={(ev) => setPw({ ...pw, neu: ev.target.value })}
                />
                <input type="password" autoComplete="new-password" placeholder="Wiederholen" value={pw.wdh} onChange={(ev) => setPw({ ...pw, wdh: ev.target.value })} />
                <button type="submit" className="primaer" disabled={!!laeuft || pw.neu.length < schutz.min || !pw.wdh}>
                  {schutz.passwort ? 'Passwort ändern' : 'Passwort setzen'}
                </button>
              </form>
            ) : schutz.konten ? null : (
              <p className="leise">Das Passwort kommt aus einer Umgebungsvariable; ändern lässt es sich nur dort.</p>
            )}
            {pwOk && <p className="in-ok">{pwOk}</p>}
            {!schutz.konten && <KontenEinrichten mitPasswort={schutz.passwort} />}
            <h3>Was Yggdrasil sonst schützt</h3>
            <ul className="in-liste">
              <li>Einladungslinks mit Ablauf und Sperre (im Dialog 🎲 Spieler); gesperrte Links melden sofort ab.</li>
              <li>Bremse gegen Passwort-Raten: jede falsche Eingabe dauert länger, nach 10 Fehlversuchen 15 Minuten Sperre je Adresse.</li>
              <li>Anmelde-Cookie nur für den Server lesbar (HttpOnly), SameSite, über HTTPS mit „Secure“; Anmeldungen überstehen einen Neustart.</li>
              <li>Ändernde Anfragen nur von der eigenen Seite (Origin-Prüfung gegen fremde Webseiten).</li>
              <li>Weitergeleitete Absender-Adressen gelten nur vom Tunnel auf diesem Rechner.</li>
              <li>Größenlimits: Anmeldung 16 kB, Bilder 30 MB, Video/Ton 200 MB; Spieler dürfen nichts hochladen.</li>
            </ul>
            <div className="knoepfe">
              <button
                className="gefahr"
                disabled={!!laeuft}
                onClick={() => {
                  if (!confirm('Alle Geräte abmelden? Spieler und Spielleitung müssen sich neu anmelden (Spieler mit ihrem Link). Dieser Tab bleibt angemeldet.')) return;
                  void los('ab', async () => {
                    await internetApi.aktion({ aktion: 'alleAbmelden' });
                    setAbgemeldet(true);
                  });
                }}
              >
                Alle Geräte abmelden
              </button>
              {abgemeldet && <span className="in-ok">Erledigt – alle anderen Anmeldungen sind ungültig.</span>}
            </div>
          </section>
        )}

        {schritt === 'verbinden' && (
          <section>
            {!weg && <p className="in-fehlt">Erst einen Weg wählen (Schritt 1).</p>}
            {weg === 'cloudflare' && (
              <>
                <p>
                  Der „Schnelle Tunnel“ verbindet diesen Rechner mit Cloudflare und bekommt eine zufällige Adresse auf
                  <code> trycloudflare.com</code>. Er läuft, solange Yggdrasil läuft, und endet beim Stoppen oder Beenden.
                </p>
                <Werkzeugzeile name="cloudflared" w={wz.cloudflared} seite={SEITE_CLOUDFLARED} />
                {stand.dev && (
                  <p className="in-warnung">
                    Yggdrasil läuft im Entwicklungsmodus (<code>npm run dev</code>). Über den Tunnel ist das langsamer; für Spielabende besser{' '}
                    <code>npm run build</code> und <code>npm start</code>.
                  </p>
                )}
                {!schutz.passwort && (
                  <p className="in-fehlt">
                    Ohne Passwort startet kein Tunnel. <button onClick={() => setSchritt('schutz')}>Passwort setzen →</button>
                  </p>
                )}
                <div className="knoepfe">
                  {tunnel.laeuft ? (
                    <button className="gefahr" disabled={!!laeuft} onClick={() => void los('stopp', async () => uebernehmen(await internetApi.aktion({ aktion: 'stoppen' })))}>
                      ⏹ Tunnel stoppen
                    </button>
                  ) : (
                    <button
                      className="primaer"
                      disabled={!!laeuft || !schutz.passwort || !wz.cloudflared.da}
                      onClick={() => void los('start', async () => uebernehmen(await internetApi.aktion({ aktion: 'starten' })))}
                    >
                      {laeuft === 'start' ? 'Startet …' : '▶ Tunnel starten'}
                    </button>
                  )}
                </div>
                {tunnel.laeuft && tunnel.adresse && (
                  <>
                    <p className="in-ok">✓ Öffentliche Adresse – Einladungslinks beginnen jetzt damit:</p>
                    <Kopierfeld wert={tunnel.adresse} />
                    <p className="leise">Weiter mit Schritt 4 (Testen), dann im Dialog 🎲 Spieler die Links kopieren und verschicken.</p>
                  </>
                )}
                {wartet && <p className="leise">Warte auf die Adresse von Cloudflare …</p>}
                {tunnel.fehler && <p className="in-fehlt">{tunnel.fehler}</p>}
                {!!tunnel.ausgabe?.length && (
                  <details className="in-ausgabe">
                    <summary>Ausgabe von cloudflared</summary>
                    <pre>{tunnel.ausgabe.join('\n')}</pre>
                  </details>
                )}
              </>
            )}
            {weg === 'tailscale' && (
              <>
                <Werkzeugzeile name="Tailscale" w={wz.tailscale} seite={SEITE_TAILSCALE} />
                {ts && (
                  <p className={ts.laeuft ? 'in-ok' : 'in-fehlt'}>
                    {ts.laeuft ? '✓ Verbunden mit dem Tailnet' : `Tailscale ist nicht verbunden (${ts.zustand || 'unbekannt'}) – in der Tailscale-App anmelden.`}
                    {ts.dns && <span className="leise"> · Name: {ts.dns}</span>}
                    {!!ts.ips.length && <span className="leise"> · IP: {ts.ips.join(', ')}</span>}
                  </p>
                )}
                <ol className="in-liste">
                  <li>Jeder Spieler installiert die Tailscale-App und tritt deinem Tailnet bei (in der Tailscale-Verwaltung einladen oder das Gerät teilen).</li>
                  <li>
                    Empfohlen: HTTPS über <code>tailscale serve</code> – einmal in einem Terminal ausführen:
                    <Kopierfeld wert={`tailscale serve --bg ${stand.port}`} />
                    <span className="leise">
                      Das leitet https://{ts?.dns || '<name>.ts.net'} an diesen Yggdrasil weiter, nur innerhalb des Tailnets. HTTPS-Zertifikate müssen
                      in der Tailscale-Verwaltung erlaubt sein.
                    </span>
                  </li>
                  {stand.lokal && (
                    <li className="leise">
                      Ohne „tailscale serve“ müsste Yggdrasil im Netz lauschen (<code>YGGDRASIL_HOST=0.0.0.0</code>, siehe README).
                    </li>
                  )}
                  <li>Unten die Adresse wählen, mit der die Einladungslinks beginnen sollen, und speichern.</li>
                </ol>
                {!schutz.passwort && (
                  <p className="in-warnung">
                    Auch über Tailscale braucht die Spielleitung ein Passwort – sonst lässt Yggdrasil Anfragen aus dem Tailnet nicht herein.{' '}
                    <button onClick={() => setSchritt('schutz')}>Passwort setzen →</button>
                  </p>
                )}
                <div className="in-basis">
                  <select value={tsOptionen.some((o) => o.wert === basis) ? basis : ''} onChange={(ev) => setBasis(ev.target.value)} aria-label="Vorschlag">
                    <option value="">– Vorschlag wählen oder unten eintragen –</option>
                    {tsOptionen.map((o) => (
                      <option key={o.wert} value={o.wert}>
                        {o.text}
                      </option>
                    ))}
                  </select>
                  <input value={basis} placeholder="https://rechner.tailnet-name.ts.net" onChange={(ev) => setBasis(ev.target.value)} aria-label="Einladungsadresse" />
                  <button
                    className="primaer"
                    disabled={!!laeuft || basis === e.basis}
                    onClick={() => void los('basis', async () => uebernehmen(await internetApi.aktion({ aktion: 'einstellungen', basis })))}
                  >
                    Speichern
                  </button>
                </div>
                {e.basis && <p className="leise">Einladungslinks beginnen mit {e.basis}.</p>}
              </>
            )}
          </section>
        )}

        {schritt === 'testen' && (
          <section>
            <p>
              Der Test ruft die Einladungsadresse von diesem Rechner aus auf und prüft, ob genau dieser Yggdrasil antwortet. Beim
              Cloudflare-Tunnel geht die Anfrage dabei wirklich über das Internet; bei Tailscale über das Tailnet.
            </p>
            {stand.einladungsBasis ? (
              <p>
                Einladungsadresse: <code>{stand.einladungsBasis}</code>
              </p>
            ) : (
              <div className="in-basis">
                <input value={testAdresse} placeholder="https://…" onChange={(ev) => setTestAdresse(ev.target.value)} aria-label="Adresse zum Testen" />
              </div>
            )}
            <div className="knoepfe">
              <button className="primaer" disabled={!!laeuft || !zielTest} onClick={() => void testen(zielTest)}>
                {laeuft === 'test' ? 'Teste …' : '🔎 Von außen erreichbar?'}
              </button>
            </div>
            {test &&
              (test.ok ? (
                <p className="in-ok">
                  ✓ Erreichbar in {test.ms} ms{test.https ? ', über HTTPS' : ' – ohne HTTPS (Ton teilen und Zwischenablage gehen dann nicht)'}.
                </p>
              ) : (
                <p className="in-fehlt">✗ {test.fehler}</p>
              ))}
            {!stand.einladungsBasis && !weg && <p className="leise">Ohne gewählten Weg gelten die Links nur im eigenen Netz.</p>}
            <p className="leise">
              Danach im Dialog 🎲 Spieler die Links kopieren. Sie beginnen automatisch mit der Einladungsadresse; über den Tunnel ist ein
              Ablauf (z. B. 7 Tage) voreingestellt.
            </p>
          </section>
        )}

        {schritt === 'ton' && (
          <section>
            <p>
              Ton teilen (🎵) schickt den Ton direkt von Browser zu Browser. Im eigenen Netz klappt das immer; über das Internet
              scheitert die direkte Verbindung oft an Routern. Dann hilft ein eigener STUN-/TURN-Server (z. B. coturn auf einem
              kleinen Server). Yggdrasil baut keinen fremden Dienst fest ein – trage hier deinen ein. Spieler bekommen die Angaben
              beim Verbinden.
            </p>
            {ice.map((x, i) => (
              <div key={i} className="in-ice">
                <input value={x.urls} placeholder="turn:turn.example.org:3478" onChange={(ev) => setIce(ice.map((y, j) => (j === i ? { ...y, urls: ev.target.value } : y)))} aria-label="Server-Adresse" />
                <input value={x.username} placeholder="Benutzer (TURN)" onChange={(ev) => setIce(ice.map((y, j) => (j === i ? { ...y, username: ev.target.value } : y)))} aria-label="Benutzer" />
                <input
                  type="password"
                  value={x.credential}
                  placeholder="Kennwort (TURN)"
                  onChange={(ev) => setIce(ice.map((y, j) => (j === i ? { ...y, credential: ev.target.value } : y)))}
                  aria-label="Kennwort"
                />
                <button className="mini gefahr" onClick={() => setIce(ice.filter((_, j) => j !== i))} title="Entfernen">
                  ✕
                </button>
              </div>
            ))}
            <div className="knoepfe">
              <button onClick={() => setIce([...ice, { urls: '', username: '', credential: '' }])}>+ Server</button>
              <button
                className="primaer"
                disabled={!!laeuft}
                onClick={() =>
                  void los('ice', async () => {
                    setIceOk(false);
                    uebernehmen(
                      await internetApi.aktion({
                        aktion: 'einstellungen',
                        ice: ice.filter((x) => x.urls.trim()).map((x) => ({ urls: x.urls.trim(), ...(x.username ? { username: x.username } : {}), ...(x.credential ? { credential: x.credential } : {}) })),
                      }),
                    );
                    setIceOk(true);
                  })
                }
              >
                Speichern
              </button>
              {iceOk && <span className="in-ok">Gespeichert – gilt ab dem nächsten „Ton teilen“.</span>}
            </div>
            <p className="leise">
              Adressen beginnen mit <code>stun:</code>, <code>turn:</code> oder <code>turns:</code>. Das TURN-Kennwort sehen auch die Spieler
              (der Browser braucht es) – nimm eigene Zugangsdaten nur für diesen Zweck. Der Ton läuft über TURN durch deinen Server.
            </p>
          </section>
        )}

        {schritt === 'bandbreite' && (
          <section>
            <ul className="in-liste">
              <li>Jedes Bild auf Karten und Gefechtskarten lädt jeder Spieler über deine Leitung. Bei 5 Spielern und einem 8-MB-Bild sind das 40 MB im Upload.</li>
              <li>Bilder vor dem Hochladen verkleinern: 2000–3000 Pixel Breite und JPG/WebP reichen für Karten fast immer (oft unter 1 MB).</li>
              <li>Videos und eigene Tondateien sind groß – über das Internet sparsam einsetzen; Musik aus der Wiedergabeliste streamt jeder Spieler selbst.</li>
              <li>Bilder werden im Browser zwischengespeichert: beim zweiten Mal kosten sie nichts mehr.</li>
              <li>Ton teilen (🎵) braucht etwa 160 kbit/s je Spieler im Upload.</li>
            </ul>
            {welt ? (
              dateien ? (
                <>
                  <p>
                    Medien dieser Welt zusammen: <b>{mb(dateien.gesamt)}</b>
                    {dateien.videos > 0 && <> · {dateien.videos} Video(s)</>}
                  </p>
                  {dateien.bilder.length ? (
                    <>
                      <p>Große Bilder (ab 2 MB) – Kandidaten zum Verkleinern:</p>
                      <ul className="in-dateien">
                        {dateien.bilder.map((b) => (
                          <li key={b.datei}>
                            <span>{b.datei}</span> <span className="leise">{mb(b.groesse)}</span>
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : (
                    <p className="in-ok">✓ Keine Bilder über 2 MB.</p>
                  )}
                </>
              ) : (
                <p className="leise">Lade …</p>
              )
            ) : (
              <p className="leise">Eine Welt öffnen, um ihre großen Bilder zu sehen.</p>
            )}
          </section>
        )}

        {fehler && <p className="in-fehlt">{fehler}</p>}
        <div className="knoepfe in-fuss">
          <span style={{ flex: 1 }} />
          <button onClick={onSchliessen}>Schließen</button>
        </div>
      </div>
    </div>
  );
}
