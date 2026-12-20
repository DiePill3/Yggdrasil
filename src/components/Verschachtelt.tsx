// Bausteine für verschachtelte Karten (N6): Brotkrumen „Land › Dorf › Haus“ und die Auswahl „Führt zu Karte …“.
import type { Dokument } from '../types';
import { DOK_ARTEN } from '../types';
import '../styles/verschachtelt.css';

export interface Krume {
  id: string;
  titel: string;
}

/** Übergeordnete Karten sind anklickbar, die aktuelle steht fett am Ende. */
export function Brotkrumen({ kette, aktuell, onOeffnen }: { kette: Krume[]; aktuell: string; onOeffnen: (id: string) => void }) {
  if (!kette.length) return null;
  return (
    <nav className="vk-krumen" aria-label="Übergeordnete Karten">
      {kette.map((k) => (
        <span key={k.id}>
          <button onClick={() => onOeffnen(k.id)} title={`Zurück zu „${k.titel}“`}>
            {k.titel}
          </button>
          <span className="vk-trenner">›</span>
        </span>
      ))}
      <b>{aktuell}</b>
    </nav>
  );
}

/** Auswahl im Bearbeiten-Panel eines Pins, einer Zone oder Region. */
export function ZielWahl(p: { ziel?: string; ziele: Dokument[]; onAendern: (ziel: string | undefined) => void; onOeffnen: () => void }) {
  const fehlt = p.ziel && !p.ziele.some((d) => d.id === p.ziel);
  return (
    <>
      <label title="Doppelklick auf die Markierung öffnet diese Karte – so entstehen Land › Dorf › Haus">
        Führt zu Karte …
        <select value={p.ziel ?? ''} onChange={(e) => p.onAendern(e.target.value || undefined)}>
          <option value="">– keine –</option>
          {p.ziele.map((d) => (
            <option key={d.id} value={d.id}>
              {DOK_ARTEN[d.art].icon} {d.titel}
            </option>
          ))}
          {fehlt && <option value={p.ziel}>(nicht mehr vorhanden)</option>}
        </select>
      </label>
      {p.ziel && !fehlt && <button onClick={p.onOeffnen}>🔍 Hineingehen</button>}
    </>
  );
}
