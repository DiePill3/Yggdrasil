// Verwaltung (P29): Impressum, Datenschutz und Nutzungsregeln ausfüllen, Datenliste, gemeldete Inhalte bearbeiten, sperren.
import { useEffect, useState } from 'react';
import { datum, datumZeit } from '../konten';
import type { VerwaltungAktion } from '../konten';
import { markdownHtml, rechtApi, seiteHref } from '../recht';
import type { GemeldeteStelle, GemeldeterEintrag, MeldungAktion, RechtStand, SeiteVerwaltung } from '../recht';
import { MELDE_ENTSCHEIDUNG, MELDE_GRUENDE, MELDE_STATUS, MELDUNG_MAX, SEITEN_NAMEN, SPERRGRUND_MAX, TEXT_MAX, seiteFehlt } from '../rechtliches.mjs';
import type { MeldeEntscheidung, MeldeStatus, Seite } from '../rechtliches.mjs';
import '../styles/recht.css';

type Los = (a: VerwaltungAktion) => Promise<unknown>;

/** Begründung für eine Sperre; `welten` = Zahl der Welten, die sich mit dem Konto sperren lassen */
export function SperrForm({ was, welten, laeuft, onSperren, onAbbrechen }: { was: string; welten?: number; laeuft: boolean; onSperren: (grund: string, mitWelten: boolean) => void; onAbbrechen: () => void }) {
  const konto = welten !== undefined;
  const [grund, setGrund] = useState('');
  const [mit, setMit] = useState(false);
  const brauchtGrund = !konto || mit;
  return (
    <form
      className="ko-grenzen-konto re-form"
      onSubmit={(e) => {
        e.preventDefault();
        onSperren(grund, mit);
      }}
    >
      <p>
        {konto ? `${was} sperren: Alle Geräte werden sofort abgemeldet, Anmelden geht nicht mehr.` : `„${was}“ sperren: Alle Verbindungen enden sofort. Spieler und Mitspielleitungen sehen nur, dass die Welt nicht verfügbar ist.`}
      </p>
      {konto && welten > 0 && (
        <label className="ko-haken">
          <input type="checkbox" checked={mit} onChange={(e) => setMit(e.target.checked)} /> Auch {welten === 1 ? 'die Welt' : `die ${welten} Welten`} dieses Kontos sperren. Ohne Haken spielen die Runden dort weiter.
        </label>
      )}
      {brauchtGrund && (
        <label>
          Grund
          <textarea rows={3} required minLength={5} maxLength={SPERRGRUND_MAX} value={grund} onChange={(e) => setGrund(e.target.value)} />
          <small className="leise">{konto ? 'Sichtbar für den Besitzer, sobald sein Konto wieder offen ist. Solange es gesperrt ist, musst du ihm den Grund selbst mitteilen.' : 'Der Besitzer bekommt diesen Text zu sehen und kann dazu Stellung nehmen.'}</small>
        </label>
      )}
      <div className="knoepfe">
        <button type="button" onClick={onAbbrechen}>
          Abbrechen
        </button>
        <button type="submit" className="ko-gefahr" disabled={laeuft || (brauchtGrund && grund.trim().length < 5)}>
          {konto ? 'Konto sperren' : 'Welt sperren'}
        </button>
      </div>
    </form>
  );
}

// ---------- Rechtstexte ----------

export function Rechtliches({ onGeaendert }: { onGeaendert: () => void }) {
  const [stand, setStand] = useState<RechtStand | null>(null);
  const [fehler, setFehler] = useState('');
  const [seite, setSeite] = useState<Seite>('impressum');
  const [ungespeichert, setUngespeichert] = useState(false);
  useEffect(() => {
    rechtApi.verwaltung().then(setStand, (e) => setFehler((e as Error).message));
  }, []);
  if (!stand) return <p className={fehler ? 'ko-fehler' : 'leise'}>{fehler || 'Lade …'}</p>;
  const s = stand.seiten.find((x) => x.seite === seite)!;
  return (
    <>
      {stand.fehlt.length > 0 ? (
        <div className="ko-warnung">
          Solange etwas fehlt, kann niemand ein neues Konto anlegen, auch nicht mit Einladung. Bestehende Konten und Einladungslinks für Spieler gelten weiter.
          <ul>
            {stand.fehlt.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="ko-ok">Alle drei Seiten sind veröffentlicht. Neue Konten sind möglich, wenn die Registrierung eingeschaltet ist.</p>
      )}
      <p>
        Yggdrasil liefert keine Rechtstexte und kann nicht beurteilen, ob deine ausreichen. Die Gliederung stellt nur Fragen. <b>Lass die fertigen Texte rechtlich prüfen, bevor du Fremde einlädst.</b>
      </p>
      <nav className="ko-reiter ko-bereiche" aria-label="Seite">
        {stand.seiten.map((x) => (
          <button
            key={x.seite}
            className={x.seite === seite ? 'aktiv' : ''}
            aria-pressed={x.seite === seite}
            onClick={() => {
              if (x.seite === seite || (ungespeichert && !confirm('Ungespeicherte Änderungen an dieser Seite verwerfen?'))) return;
              setUngespeichert(false);
              setSeite(x.seite);
            }}
          >
            {SEITEN_NAMEN[x.seite]} {x.text && !seiteFehlt(x.text) ? '✓' : '–'}
          </button>
        ))}
      </nav>
      <SeiteBearbeiten
        key={seite}
        s={s}
        onUngespeichert={setUngespeichert}
        onStand={(neu) => {
          setStand(neu);
          onGeaendert();
        }}
      />
      <Datenliste daten={stand.daten} />
    </>
  );
}

function SeiteBearbeiten({ s, onStand, onUngespeichert }: { s: SeiteVerwaltung; onStand: (r: RechtStand) => void; onUngespeichert: (ja: boolean) => void }) {
  const gespeichert = s.entwurf ?? s.text ?? s.gliederung;
  const [text, setText] = useState(gespeichert);
  const [vorschau, setVorschau] = useState(false);
  const [fehler, setFehler] = useState('');
  const [ok, setOk] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  const grund = seiteFehlt(text);
  const geaendert = text !== gespeichert;
  useEffect(() => onUngespeichert(geaendert), [geaendert, onUngespeichert]);

  async function speichern(oeffentlich: boolean) {
    if (oeffentlich && s.fassung && s.seite !== 'impressum' && !confirm('Neue Fassung veröffentlichen? Alle Konten werden danach gebeten, sie zu bestätigen.')) return;
    setLaeuft(true);
    setFehler('');
    setOk('');
    try {
      onStand(await rechtApi.speichern(s.seite, text, oeffentlich));
      setOk(oeffentlich ? 'Veröffentlicht.' : 'Entwurf gespeichert. Öffentlich ist er noch nicht.');
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setLaeuft(false);
    }
  }

  return (
    <div className="re-form re-breit">
      <p className="leise">
        {s.fassung ? (
          <>
            Öffentlich: Fassung {s.fassung} vom {datumZeit(s.stand!)}.{' '}
            <a href={seiteHref(s.seite)} target="_blank" rel="noopener">
              Ansehen
            </a>
          </>
        ) : (
          'Noch nicht veröffentlicht.'
        )}
        {s.entwurf !== null && ' Unten steht ein Entwurf, den nur Admins sehen.'}
      </p>
      <div className="ko-reiter">
        <button aria-pressed={!vorschau} className={vorschau ? '' : 'primaer'} onClick={() => setVorschau(false)}>
          Bearbeiten
        </button>
        <button aria-pressed={vorschau} className={vorschau ? 'primaer' : ''} onClick={() => setVorschau(true)}>
          Vorschau
        </button>
      </div>
      {vorschau ? (
        <div className="re-text re-vorschau" dangerouslySetInnerHTML={{ __html: markdownHtml(text) }} />
      ) : (
        <label>
          Text der Seite (Markdown)
          <textarea rows={16} maxLength={TEXT_MAX} value={text} onChange={(e) => (setText(e.target.value), setOk(''))} />
        </label>
      )}
      {grund && <p className="leise">Zum Veröffentlichen fehlt noch etwas: Die Seite {grund}.</p>}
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
      <div className="knoepfe">
        <button className="primaer" disabled={laeuft || !!grund || (text === s.text && s.entwurf === null)} onClick={() => void speichern(true)}>
          Veröffentlichen
        </button>
        <button disabled={laeuft || !geaendert} onClick={() => void speichern(false)}>
          Als Entwurf speichern
        </button>
        {text !== s.gliederung && (
          <button disabled={laeuft} onClick={() => confirm('Den Text im Feld durch die leere Gliederung ersetzen? Die veröffentlichte Seite ändert sich erst beim Veröffentlichen.') && setText(s.gliederung)}>
            Gliederung einsetzen
          </button>
        )}
      </div>
      {s.frueher.length > 0 && (
        <details>
          <summary>Frühere Fassungen ({s.frueher.length})</summary>
          {s.frueher.map((f) => (
            <details key={f.fassung}>
              <summary>
                Fassung {f.fassung} vom {datumZeit(f.stand)}
              </summary>
              <div className="re-text re-vorschau" dangerouslySetInnerHTML={{ __html: markdownHtml(f.text) }} />
            </details>
          ))}
        </details>
      )}
    </div>
  );
}

function Datenliste({ daten }: { daten: RechtStand['daten'] }) {
  return (
    <details className="re-daten">
      <summary>Welche Daten Yggdrasil speichert</summary>
      <p className="leise">
        Eine Hilfe für deine Datenschutzhinweise, kein fertiger Text. Die Fristen stammen aus dem Programm und deinen jetzigen Einstellungen. Was du außerhalb von Yggdrasil betreibst, etwa Protokolle deines Proxys, steht hier nicht.
      </p>
      <ul className="ko-liste">
        {daten.map((d) => (
          <li key={d.bereich + d.was}>
            <div className="re-datum">
              <b>{d.bereich}</b>
              <p>{d.was}</p>
              <dl>
                <dt>Zweck</dt>
                <dd>{d.zweck}</dd>
                <dt>Ort</dt>
                <dd>{d.ort}</dd>
                <dt>Dauer</dt>
                <dd>{d.dauer}</dd>
                <dt>Beleg</dt>
                <dd className="leise">{d.beleg}</dd>
              </dl>
            </div>
          </li>
        ))}
      </ul>
    </details>
  );
}

// ---------- Meldungen ----------

const VON = { konto: 'Konto', spieler: 'Spieler einer Runde', besuch: 'Besucher ohne Anmeldung' };

export function GemeldeteInhalte({ gesperrt, laeuft: sperrt, los, onGeaendert }: { gesperrt: Set<string>; laeuft: boolean; los: Los; onGeaendert: () => void }) {
  const [liste, setListe] = useState<GemeldeteStelle[] | null>(null);
  const [alle, setAlle] = useState(false);
  const [offen, setOffen] = useState('');
  const [fehler, setFehler] = useState('');
  useEffect(() => {
    rechtApi.meldungen().then((r) => setListe(r.meldungen), (e) => setFehler((e as Error).message));
  }, []);
  async function aktion(a: MeldungAktion) {
    setFehler('');
    try {
      const r = await rechtApi.meldung(a);
      setListe(r.meldungen);
      onGeaendert();
      return r;
    } catch (e) {
      setFehler((e as Error).message);
    }
  }
  if (!liste) return <p className={fehler ? 'ko-fehler' : 'leise'}>{fehler || 'Lade …'}</p>;
  const zeige = alle ? liste : liste.filter((m) => m.status !== 'erledigt');
  return (
    <>
      <label className="ko-haken">
        <input type="checkbox" checked={alle} onChange={(e) => setAlle(e.target.checked)} /> Auch erledigte zeigen
      </label>
      {fehler && (
        <p className="ko-fehler" role="alert">
          {fehler}
        </p>
      )}
      {!zeige.length && <p className="leise">{alle ? 'Es gibt keine Meldungen.' : 'Es gibt keine offenen Meldungen.'}</p>}
      <ul className="ko-liste">
        {zeige.map((m) => (
          <li key={m.nummer}>
            <span className="ko-wer">
              <b>{MELDE_GRUENDE[m.grund]}</b>
              <span className={`ko-marke${m.status === 'neu' ? ' warnt' : ''}`}>{MELDE_STATUS[m.status]}</span>
              <small className="leise">
                {m.nummer} · {datumZeit(m.am)}
              </small>
            </span>
            <button aria-expanded={offen === m.nummer} onClick={() => setOffen(offen === m.nummer ? '' : m.nummer)}>
              {offen === m.nummer ? 'Zuklappen' : 'Bearbeiten'}
            </button>
            {offen === m.nummer && <Meldung m={m} gesperrt={!!m.ort.welt && gesperrt.has(m.ort.welt)} sperrt={sperrt} los={los} aktion={aktion} />}
          </li>
        ))}
      </ul>
    </>
  );
}

function Meldung({ m, gesperrt, sperrt, los, aktion }: { m: GemeldeteStelle; gesperrt: boolean; sperrt: boolean; los: Los; aktion: (a: MeldungAktion) => Promise<{ eintrag?: GemeldeterEintrag } | undefined> }) {
  const [status, setStatus] = useState<MeldeStatus>(m.status);
  const [entscheidung, setEntscheidung] = useState<MeldeEntscheidung | ''>(m.entscheidung ?? '');
  const [notiz, setNotiz] = useState(m.notiz);
  const [eintrag, setEintrag] = useState<GemeldeterEintrag | null>(null);
  const [sperren, setSperren] = useState(false);
  const [laeuft, setLaeuft] = useState(false);
  const [ok, setOk] = useState('');
  const mach = async (a: MeldungAktion) => {
    setLaeuft(true);
    setOk('');
    const r = await aktion(a);
    setLaeuft(false);
    return r;
  };
  const { welt, id, adresse } = m.ort;
  return (
    <div className="ko-grenzen-konto re-meldung">
      <blockquote className="re-roh">{m.text}</blockquote>
      <dl>
        <dt>Von</dt>
        <dd>
          {VON[m.von.rolle]}
          {m.von.name && ` „${m.von.name}“`}
          {m.bestaetigt && ', mit Zugang zur Welt'}
        </dd>
        <dt>Welt</dt>
        <dd>{m.welt ? `„${m.welt.name}“ von ${m.welt.besitzer ?? 'niemandem'}` : welt ? `„${welt}“, gibt es nicht (mehr)` : 'nicht angegeben oder nicht erkannt'}</dd>
        {id && (
          <>
            <dt>Eintrag</dt>
            <dd>{id}</dd>
          </>
        )}
        {adresse && (
          <>
            <dt>Adresse</dt>
            <dd>{adresse}</dd>
          </>
        )}
        {m.kontakt && (
          <>
            <dt>Kontakt</dt>
            <dd>
              {m.kontakt} <small className="leise">wird am {datum(m.kontaktBis!)} gelöscht</small>{' '}
              <button disabled={laeuft} onClick={() => confirm('Die Kontaktangabe jetzt löschen?') && void mach({ aktion: 'kontaktLoeschen', nummer: m.nummer })}>
                Jetzt löschen
              </button>
            </dd>
          </>
        )}
        {m.eingesehen.length > 0 && (
          <>
            <dt>Eingesehen</dt>
            <dd>{m.eingesehen.map((x) => `${x.wer} am ${datumZeit(x.am)}`).join(', ')}</dd>
          </>
        )}
      </dl>
      <div className="knoepfe">
        {m.welt && id && !eintrag && (
          <button
            disabled={laeuft}
            onClick={() =>
              confirm('Den gemeldeten Eintrag öffnen? Du siehst nur diesen einen Eintrag, auch verborgene Teile. Das Protokoll hält fest, dass du ihn geöffnet hast.') &&
              void mach({ aktion: 'oeffnen', nummer: m.nummer }).then((r) => r?.eintrag && setEintrag(r.eintrag))
            }
          >
            Gemeldeten Eintrag öffnen
          </button>
        )}
        {welt &&
          (gesperrt ? (
            <button disabled={sperrt} onClick={() => void los({ aktion: 'weltEntsperren', welt })}>
              Welt entsperren
            </button>
          ) : (
            !sperren && (
              <button className="gefahr" disabled={sperrt} onClick={() => setSperren(true)}>
                Welt sperren …
              </button>
            )
          ))}
      </div>
      {welt && !id && <p className="leise">Gemeldet ist die ganze Welt, kein einzelner Eintrag. Öffnen lässt sie sich deshalb nicht.</p>}
      {sperren && !gesperrt && welt && (
        <SperrForm
          was={m.welt?.name ?? welt}
          laeuft={sperrt}
          onAbbrechen={() => setSperren(false)}
          onSperren={(grund) => void los({ aktion: 'weltSperren', welt, grund, meldung: m.nummer }).then((r) => r && setSperren(false))}
        />
      )}
      {eintrag && <Eintrag e={eintrag} nummer={m.nummer} />}
      <form
        className="re-form"
        onSubmit={(e) => {
          e.preventDefault();
          void mach({ aktion: 'bearbeiten', nummer: m.nummer, status, entscheidung: entscheidung || null, notiz }).then((r) => r && setOk('Gespeichert.'));
        }}
      >
        <label>
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value as MeldeStatus)}>
            {(Object.keys(MELDE_STATUS) as MeldeStatus[]).map((x) => (
              <option key={x} value={x}>
                {MELDE_STATUS[x]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Entscheidung
          <select value={entscheidung} onChange={(e) => setEntscheidung(e.target.value as MeldeEntscheidung | '')}>
            <option value="">Noch keine</option>
            {(Object.keys(MELDE_ENTSCHEIDUNG) as MeldeEntscheidung[]).map((x) => (
              <option key={x} value={x}>
                {MELDE_ENTSCHEIDUNG[x]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Notiz (nur für Admins)
          <textarea rows={3} maxLength={MELDUNG_MAX.notiz} value={notiz} onChange={(e) => setNotiz(e.target.value)} />
        </label>
        {status === 'erledigt' && !entscheidung && <p className="leise">Zum Abschließen bitte eine Entscheidung wählen.</p>}
        {ok && (
          <p className="ko-ok" role="status">
            {ok}
          </p>
        )}
        <div className="knoepfe">
          <button type="submit" className="primaer" disabled={laeuft || (status === 'erledigt' && !entscheidung)}>
            Speichern
          </button>
          {m.status === 'erledigt' && (
            <button type="button" className="gefahr" disabled={laeuft} onClick={() => confirm(`Meldung ${m.nummer} endgültig löschen?`) && void mach({ aktion: 'loeschen', nummer: m.nummer })}>
              Meldung löschen
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

/** Der gemeldete Eintrag als reiner Text: Eingebettete fremde Bilder oder Verweise lädt der Browser des Admins so nicht */
function Eintrag({ e, nummer }: { e: GemeldeterEintrag; nummer: string }) {
  return (
    <section className="re-eintrag" aria-label="Gemeldeter Eintrag">
      <h4>
        {e.titel} <small className="leise">{e.art === 'karte' ? 'Karte' : 'Werkzeug'}{e.typ && `, ${e.typ}`}</small>
      </h4>
      {e.text && <pre>{e.text}</pre>}
      {e.angaben.length > 0 && (
        <dl>
          {e.angaben.map((a, i) => (
            <div key={i}>
              <dt>{a.stelle}</dt>
              <dd>{a.text}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="re-bilder">
        {e.bilder.map((b) => {
          const url = rechtApi.meldungBild(nummer, b.datei);
          if (b.art === 'video') return <video key={b.datei} src={url} controls preload="metadata" />;
          if (b.art === 'audio') return <audio key={b.datei} src={url} controls preload="metadata" />;
          return (
            <a key={b.datei} href={url} target="_blank" rel="noopener">
              <img src={url} alt={b.datei} loading="lazy" />
            </a>
          );
        })}
      </div>
    </section>
  );
}
