// Markierten Text als eigene Karte anlegen (P30). Erst wird die Karte gespeichert, dann ersetzt der Editor den Text durch einen Link:
// Geht das Speichern schief, bleibt der Text stehen und der Dialog zeigt den Grund.
import { useState } from 'react';
import type { FormEvent } from 'react';
import type { Card, Typ } from '../types';
import { TYPEN } from '../types';
import { gleicherName, titelVorschlag, verlinkbar } from '../schreiben';
import { useDialog } from './Dialog';

interface Props {
  text: string;
  ordner: string;
  ordnerListe: string[];
  alleCards: Card[];
  /** Titel der Karte, in der gerade geschrieben wird (vielleicht noch nicht gespeichert) */
  eigenerTitel: string;
  /** Der Text war bisher geheim: Die neue Karte muss für Spieler verborgen sein */
  geheim: string | null;
  onAnlegen: (k: { titel: string; typ: Typ; ordner: string; verborgen: boolean }) => Promise<void>;
  onSchliessen: () => void;
}

const TITEL_MAX = 120;

export default function AlsKarteDialog(p: Props) {
  const [laeuft, setLaeuft] = useState(false);
  const zu = () => !laeuft && p.onSchliessen();
  const dialogRef = useDialog(zu, 'Als Karte anlegen');
  const [titel, setTitel] = useState(() => titelVorschlag(p.text));
  const [typ, setTyp] = useState<Typ>('notiz');
  const [ordner, setOrdner] = useState(p.ordner);
  const [verborgen, setVerborgen] = useState(false);
  const [fehler, setFehler] = useState('');

  const name = titel.trim();
  const schonDa = gleicherName(p.alleCards, name);
  const grund = !name
    ? ''
    : name.length > TITEL_MAX
      ? `Der Titel ist zu lang (höchstens ${TITEL_MAX} Zeichen).`
      : !verlinkbar(name)
        ? 'Der Titel darf keine eckigen Klammern und keinen senkrechten Strich enthalten.'
        : schonDa
          ? `Diesen Namen trägt schon die Karte „${schonDa.meta.titel}“. Bitte einen anderen Titel wählen.`
          : name.toLowerCase() === p.eigenerTitel.trim().toLowerCase()
            ? 'So heißt die Karte, in der du gerade schreibst. Bitte einen anderen Titel wählen.'
            : '';

  const anlegen = async (e: FormEvent) => {
    e.preventDefault();
    if (!name || grund || laeuft) return;
    setLaeuft(true);
    setFehler('');
    try {
      await p.onAnlegen({ titel: name, typ, ordner: ordner.trim(), verborgen: !!p.geheim || verborgen });
    } catch (err) {
      setFehler(`Nicht angelegt, dein Text ist unverändert. ${err instanceof Error ? err.message : String(err)}`);
      setLaeuft(false);
    }
  };

  return (
    <div className="dialog-hintergrund" onMouseDown={(e) => e.target === e.currentTarget && zu()}>
      <div ref={dialogRef} className="dialog">
        <form className="als-karte" onSubmit={anlegen}>
          <div className="dialog-kopf">
            <h2>Als Karte anlegen</h2>
            <button type="button" onClick={zu} title="Schließen (Esc)" aria-label="Schließen">
              ✕
            </button>
          </div>
          <label>
            Titel
            <input autoFocus required value={titel} onFocus={(e) => e.target.select()} onChange={(e) => setTitel(e.target.value)} aria-describedby="als-karte-grund" aria-invalid={!!grund} />
          </label>
          <p id="als-karte-grund" className="als-karte-fehler" role="status">
            {grund}
          </p>
          <div className="als-karte-reihe">
            <label>
              Typ
              <select value={typ} onChange={(e) => setTyp(e.target.value as Typ)}>
                {Object.entries(TYPEN).map(([k, t]) => (
                  <option key={k} value={k}>
                    {t.icon} {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Ordner
              <input list="als-karte-ordner" value={ordner} placeholder="oberste Ebene" onChange={(e) => setOrdner(e.target.value)} />
              <datalist id="als-karte-ordner">
                {p.ordnerListe.map((o) => (
                  <option key={o} value={o} />
                ))}
              </datalist>
            </label>
          </div>
          <label className="als-karte-haken">
            <input type="checkbox" checked={!!p.geheim || verborgen} disabled={!!p.geheim} onChange={(e) => setVerborgen(e.target.checked)} />
            Für Spieler verborgen
          </label>
          {p.geheim && <p className="leise">🔒 {p.geheim} Darum bleibt auch die neue Karte verborgen.</p>}
          <blockquote className="als-karte-text">{p.text.length > 400 ? p.text.slice(0, 400) + ' …' : p.text}</blockquote>
          <p className="leise">
            Der Text wandert in die neue Karte, hier steht danach ein Link. Strg+Z holt den Text zurück, die neue Karte bleibt dabei bestehen.
          </p>
          {fehler && (
            <p className="als-karte-fehler" role="alert">
              {fehler}
            </p>
          )}
          <div className="knoepfe">
            <button type="submit" className="primaer" disabled={!name || !!grund || laeuft}>
              {laeuft ? 'Wird angelegt …' : 'Karte anlegen'}
            </button>
            <button type="button" onClick={zu} disabled={laeuft}>
              Abbrechen
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
