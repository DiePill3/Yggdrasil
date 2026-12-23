// Seiten für Links rund um Benutzerkonten (P23): Registrieren, Passwort zurücksetzen, Einladung zur Mitspielleitung.
import { useEffect, useState } from 'react';
import { kontoApi } from '../konten';
import type { KontoLink } from '../konten';
import { rechtApi, seiteHref } from '../recht';
import type { Fassungen } from '../recht';
import RechtLinks from './RechtLinks';
import { LEER, PasswortFelder, passwortOk } from './KontoTeile';
import '../styles/anmelden.css';

/** Zur Arbeitsfläche und alles frisch laden (neue Anmeldung) */
function neuStarten(ziel = '') {
  history.replaceState(null, '', location.pathname + location.search + ziel);
  location.reload();
}

function Rahmen({ titel, children, onSubmit }: { titel: string; children: React.ReactNode; onSubmit?: (e: React.FormEvent) => void }) {
  return (
    <div className="anmelden-hintergrund">
      <form
        className="anmelden"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit?.(e);
        }}
      >
        <h1>📖 {titel}</h1>
        {children}
        <RechtLinks konten />
      </form>
    </div>
  );
}

/** Führt eine Aktion aus und merkt sich Fehler und „läuft“ */
function useAktion() {
  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  const los = async (fn: () => Promise<void>) => {
    if (laeuft) return;
    setLaeuft(true);
    setFehler('');
    try {
      await fn();
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setLaeuft(false);
    }
  };
  return { fehler, laeuft, los };
}

export function PasswortLink({ link, onZurueck }: { link: Exclude<KontoLink, { art: 'mitleitung' }>; onZurueck?: () => void }) {
  const registrieren = link.art === 'registrieren';
  const [stand, setStand] = useState<{ ok: boolean; name?: string; min: number; grund?: string } | null>(null);
  // Zustimmung zu genau den Fassungen, die beim Öffnen galten (P29)
  const [fassungen, setFassungen] = useState<Fassungen | null>(null);
  const [regeln, setRegeln] = useState(false);
  const [datenschutz, setDatenschutz] = useState(false);
  const [name, setName] = useState('');
  const [anzeige, setAnzeige] = useState('');
  const [pw, setPw] = useState(LEER);
  const [fertig, setFertig] = useState('');
  const { fehler, laeuft, los } = useAktion();
  const [ladeFehler, setLadeFehler] = useState('');

  useEffect(() => {
    kontoApi.link(link.art, link.schluessel).then(setStand, (e) => setLadeFehler((e as Error).message));
    if (link.art === 'registrieren') rechtApi.fassungen().then(setFassungen, (e) => setLadeFehler((e as Error).message));
  }, [link]);

  const titel = registrieren ? 'Konto anlegen' : 'Neues Passwort';
  const zurueck = (
    <button type="button" onClick={() => (onZurueck ? onZurueck() : neuStarten())}>
      Zur Anmeldung
    </button>
  );
  if (fertig || ladeFehler)
    return (
      <Rahmen titel={titel}>
        <p className={ladeFehler ? 'anmelden-fehler' : 'anmelden-hinweis'} role="status">
          {fertig || ladeFehler}
        </p>
        {zurueck}
      </Rahmen>
    );
  if (!stand || (registrieren && !fassungen)) return null;
  if (!stand.ok && link.schluessel)
    return (
      <Rahmen titel={titel}>
        <p className="anmelden-hinweis">
          {stand.grund ?? (registrieren ? 'Diese Einladung gilt nicht mehr. Bitte einen Admin um eine neue.' : 'Dieser Link gilt nicht mehr. Bitte einen Admin um einen neuen.')}
        </p>
        {zurueck}
      </Rahmen>
    );

  const absenden = () =>
    los(async () => {
      if (registrieren) {
        const r = await kontoApi.registrieren({ name, anzeige: anzeige || name, passwort: pw.neu, zustimmung: { regeln: fassungen!.regeln!, datenschutz: fassungen!.datenschutz! }, ...(link.schluessel ? { einladung: link.schluessel } : {}) });
        if ('wartet' in r) return setFertig('Dein Konto ist angelegt. Ein Admin muss es noch freigeben, danach kannst du dich anmelden.');
      } else {
        const r = await kontoApi.zuruecksetzen(link.schluessel, pw.neu);
        if ('gesperrt' in r) return setFertig('Das Passwort ist gesetzt. Das Konto ist aber gesperrt oder noch nicht freigegeben. Bitte an einen Admin wenden.');
      }
      neuStarten();
    });

  return (
    <Rahmen titel={titel} onSubmit={absenden}>
      {registrieren ? (
        <>
          {!link.schluessel && <p className="anmelden-hinweis">Nach dem Anlegen gibt ein Admin dein Konto frei.</p>}
          <label>
            Anmeldename
            <input autoFocus autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={32} value={name} onChange={(e) => setName(e.target.value)} />
            <small className="leise">3 bis 32 Zeichen, ohne Leerzeichen. Lässt sich später nicht ändern.</small>
          </label>
          <label>
            Anzeigename
            <input autoComplete="nickname" maxLength={60} placeholder={name} value={anzeige} onChange={(e) => setAnzeige(e.target.value)} />
            <small className="leise">So sehen dich andere Spielleitungen.</small>
          </label>
        </>
      ) : (
        <>
          <p className="anmelden-hinweis">
            Neues Passwort für <b>{stand.name}</b>. Alle angemeldeten Geräte werden dabei abgemeldet.
          </p>
          <input type="hidden" autoComplete="username" value={stand.name ?? ''} />
        </>
      )}
      <PasswortFelder wert={pw} onAendern={setPw} min={stand.min} />
      {registrieren && (
        <>
          <label className="re-haken">
            <input type="checkbox" checked={regeln} onChange={(e) => setRegeln(e.target.checked)} />
            <span>
              Ich stimme den{' '}
              <a href={seiteHref('regeln')} target="_blank" rel="noopener">
                Nutzungsregeln
              </a>{' '}
              zu.
            </span>
          </label>
          <label className="re-haken">
            <input type="checkbox" checked={datenschutz} onChange={(e) => setDatenschutz(e.target.checked)} />
            <span>
              Ich habe die{' '}
              <a href={seiteHref('datenschutz')} target="_blank" rel="noopener">
                Datenschutzhinweise
              </a>{' '}
              zur Kenntnis genommen.
            </span>
          </label>
        </>
      )}
      {fehler && (
        <p className="anmelden-fehler" role="alert">
          {fehler}
        </p>
      )}
      <button type="submit" className="primaer" disabled={laeuft || !passwortOk(pw, stand.min) || (registrieren && (!name.trim() || !regeln || !datenschutz))}>
        {laeuft ? 'Einen Moment …' : registrieren ? 'Konto anlegen' : 'Passwort setzen'}
      </button>
      {zurueck}
    </Rahmen>
  );
}

/** Einladung zur Mitspielleitung ansehen und annehmen (angemeldet mit einem Konto) */
export function MitleitungLink({ link, onAblehnen }: { link: Extract<KontoLink, { art: 'mitleitung' }>; onAblehnen: () => void }) {
  const [stand, setStand] = useState<{ id: string; name: string; von: string; schon: boolean } | null>(null);
  const [ladeFehler, setLadeFehler] = useState('');
  const { fehler, laeuft, los } = useAktion();
  useEffect(() => {
    kontoApi.mitleitung(link.welt, link.schluessel, false).then(setStand, (e) => setLadeFehler((e as Error).message));
  }, [link]);
  const oeffnen = () => neuStarten(`#/${encodeURIComponent(link.welt)}`);
  if (ladeFehler)
    return (
      <Rahmen titel="Einladung" onSubmit={onAblehnen}>
        <p className="anmelden-hinweis">{ladeFehler}</p>
        <button type="submit">Weiter zu Yggdrasil</button>
      </Rahmen>
    );
  if (!stand) return null;
  if (stand.schon)
    return (
      <Rahmen titel="Einladung" onSubmit={oeffnen}>
        <p className="anmelden-hinweis">Du leitest „{stand.name}“ schon.</p>
        <button type="submit" className="primaer">
          Welt öffnen
        </button>
      </Rahmen>
    );
  return (
    <Rahmen
      titel="Einladung"
      onSubmit={() =>
        los(async () => {
          await kontoApi.mitleitung(link.welt, link.schluessel, true);
          oeffnen();
        })
      }
    >
      <p className="anmelden-hinweis">
        <b>{stand.von}</b> lädt dich ein, die Welt <b>„{stand.name}“</b> mitzuleiten. Du siehst und bearbeitest dann alles darin, auch Verborgenes.
      </p>
      {fehler && (
        <p className="anmelden-fehler" role="alert">
          {fehler}
        </p>
      )}
      <button type="submit" className="primaer" disabled={laeuft}>
        Annehmen
      </button>
      <button type="button" onClick={onAblehnen}>
        Nicht jetzt
      </button>
    </Rahmen>
  );
}
