// Dialog „Import und Export“ (P33): aus Obsidian übernehmen und die drei Wege hinaus (Obsidian, Wiki-Seiten, ganze Welt),
// je mit einem Satz, wofür er gut ist. Dazu der kleine Dialog „Neue Welt“.
import { useCallback, useState } from 'react';
import { api } from '../api';
import type { WeltInfo } from '../api';
import { weltName } from '../ich';
import { kontoApi } from '../konten';
import { vaultUrl } from '../obsidian';
import type { Card } from '../types';
import { useDialog } from './Dialog';
import ObsidianImport from './ObsidianImport';
import '../styles/austausch.css';

interface Props {
  /** Offene Welt oder '' */
  welt: string;
  welten: WeltInfo[];
  cards: Card[];
  /** Gleich mit dem Import beginnen */
  gleichImport: boolean;
  onSchliessen: () => void;
  onImportiert: (welt: string) => Promise<void>;
  onOeffnen: (welt: string) => void;
}

export default function Austausch({ welt, welten, cards, gleichImport, onSchliessen, onImportiert, onOeffnen }: Props) {
  const [importieren, setImportieren] = useState(gleichImport || !welt);
  const [laeuft, setLaeuft] = useState(false);
  const zu = () => {
    if (!laeuft || confirm('Der Import läuft noch. Abbrechen und schließen? Es wird dann nichts übernommen.')) onSchliessen();
  };
  const ref = useDialog(zu, 'Import und Export');
  const laeuftMelden = useCallback((l: boolean) => setLaeuft(l), []);

  return (
    <div className="dialog-hintergrund" onClick={(e) => e.target === e.currentTarget && !importieren && zu()}>
      <div ref={ref} className="dialog au-dialog">
        <div className="dialog-kopf">
          <h2>{importieren ? 'Aus Obsidian übernehmen' : 'Import und Export'}</h2>
          <button onClick={zu} title="Schließen" aria-label="Schließen">
            ✕
          </button>
        </div>
        {importieren ? (
          <ObsidianImport welt={welt} welten={welten} onLaeuft={laeuftMelden} onFertig={onImportiert} onOeffnen={onOeffnen} />
        ) : (
          <Uebersicht welt={welt} recht={welten.find((w) => w.id === welt)?.recht} cards={cards} onImport={() => setImportieren(true)} />
        )}
      </div>
    </div>
  );
}

function Uebersicht({ welt, recht, cards, onImport }: { welt: string; recht?: string; cards: Card[]; onImport: () => void }) {
  const voll = recht !== 'mitleitung';
  const [umfang, setUmfang] = useState<'spieler' | 'alles'>(voll ? 'alles' : 'spieler');
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState('');
  const [ordner, setOrdner] = useState<{ ordner: string; anzahl: number } | null>(null);

  const wiki = async () => {
    setLaeuft(true);
    setFehler('');
    setOrdner(null);
    try {
      const { wikiExportieren } = await import('../wikiExport');
      const r = await wikiExportieren(welt, cards);
      if (r.ordner) return setOrdner(r);
      // Mit Benutzerkonten: Der Ordner liegt auf dem Server, also als ZIP herunterladen
      const a = document.createElement('a');
      a.href = api.wikiZipUrl(welt);
      a.download = '';
      a.click();
    } catch (e) {
      setFehler((e as Error).message);
    } finally {
      setLaeuft(false);
    }
  };

  return (
    <>
      <h3>Hinein</h3>
      <section className="au-weg">
        <div>
          <h4>Aus Obsidian übernehmen</h4>
          <p>Macht aus den Notizen eines Vaults Karten, in einer neuen Welt oder in dieser.</p>
        </div>
        <button className="primaer" onClick={onImport}>
          Vault auswählen
        </button>
      </section>

      <h3>Hinaus aus „{weltName(welt)}“</h3>
      <section className="au-weg">
        <div>
          <h4>Für Obsidian</h4>
          <p>Zum Weiterschreiben in Obsidian oder jedem anderen Programm für Markdown. Du kannst es später wieder übernehmen.</p>
          <label className="au-haken">
            <input type="radio" name="umfang" checked={umfang === 'alles'} disabled={!voll} onChange={() => setUmfang('alles')} />
            Alles, für dich selbst
          </label>
          <label className="au-haken">
            <input type="radio" name="umfang" checked={umfang === 'spieler'} onChange={() => setUmfang('spieler')} />
            Nur was Spieler sehen dürfen
          </label>
          {!voll && <p className="leise">Alles herunterladen kann nur, wem die Welt gehört.</p>}
          {umfang === 'alles' && (
            <p className="au-warnung">
              <b>Nicht an Spieler weitergeben:</b> Darin stehen auch verborgene Karten und die Abschnitte der Spielleitung.
            </p>
          )}
        </div>
        <a className="knopf-link" href={vaultUrl(welt, umfang)} download>
          Vault herunterladen
        </a>
      </section>
      <section className="au-weg">
        <div>
          <h4>Wiki-Seiten</h4>
          <p>Zum Lesen im Browser, auch ohne Yggdrasil. Enthält nur, was Spieler sehen dürfen, und eignet sich zum Weitergeben.</p>
          {ordner && (
            <p className="au-ok" role="status">
              {ordner.anzahl} Einträge liegen in <code>{ordner.ordner}</code>. Öffne darin index.html oder gib den Ordner weiter.
            </p>
          )}
          {fehler && (
            <p className="au-fehler" role="alert">
              {fehler}
            </p>
          )}
        </div>
        <button onClick={() => void wiki()} disabled={laeuft}>
          {laeuft ? 'Wird erstellt …' : 'Wiki erstellen'}
        </button>
      </section>
      {voll && (
        <section className="au-weg">
          <div>
            <h4>Ganze Welt als ZIP</h4>
            <p>Zum Aufheben oder Umziehen auf einen anderen Rechner: alle Dateien so, wie Yggdrasil sie speichert, mit Werkzeugen, Musik und früheren Fassungen.</p>
          </div>
          <a className="knopf-link" href={kontoApi.weltDatenUrl(welt)} download>
            Welt herunterladen
          </a>
        </section>
      )}
    </>
  );
}

/** Name der neuen Welt, oder doch aus Obsidian? */
export function NeueWelt({ onAnlegen, onImport, onSchliessen }: { onAnlegen: (name: string) => Promise<void>; onImport: () => void; onSchliessen: () => void }) {
  const ref = useDialog(onSchliessen, 'Neue Welt');
  const [name, setName] = useState('');
  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  return (
    <div className="dialog-hintergrund" onClick={(e) => e.target === e.currentTarget && onSchliessen()}>
      <div ref={ref} className="dialog au-dialog">
        <div className="dialog-kopf">
          <h2>Neue Welt</h2>
          <button onClick={onSchliessen} title="Schließen" aria-label="Schließen">
            ✕
          </button>
        </div>
        <form
          className="au-import"
          onSubmit={(e) => {
            e.preventDefault();
            setLaeuft(true);
            setFehler('');
            onAnlegen(name.trim()).catch((x) => {
              setFehler((x as Error).message);
              setLaeuft(false);
            });
          }}
        >
          <label className="au-feld">
            Name der Welt
            <input value={name} maxLength={80} autoFocus onChange={(e) => setName(e.target.value)} />
          </label>
          {fehler && (
            <p className="au-fehler" role="alert">
              {fehler}
            </p>
          )}
          <div className="au-knoepfe">
            <button type="submit" className="primaer" disabled={laeuft || !name.trim()}>
              Leere Welt anlegen
            </button>
          </div>
        </form>
        <section className="au-weg">
          <div>
            <h4>Du hast schon Notizen in Obsidian?</h4>
            <p>Dann mach daraus gleich eine Welt.</p>
          </div>
          <button onClick={onImport}>Aus Obsidian übernehmen</button>
        </section>
      </div>
    </div>
  );
}
