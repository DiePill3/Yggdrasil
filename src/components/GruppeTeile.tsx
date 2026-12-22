// Kleine Bausteine der Gruppenkasse (P16), geteilt von Gruppenkasse, Beute-Dialog und 💰-Knopf.
import type { Muenze, Muenzen } from '../gruppe.mjs';
import { MUENZEN, MUENZ_LANG, MUENZ_NAME } from '../gruppe.mjs';

/** Fünf Zahlenfelder KP · SP · EP · GM · PM (größte rechts wie im 5e-Bogen) */
export function MuenzEingabe(p: { wert: Muenzen; onAendern: (m: Muenzen) => void; nur?: Muenze[] }) {
  return (
    <div className="gk-muenzeingabe">
      {(p.nur ?? MUENZEN).map((k) => (
        <label key={k} title={MUENZ_LANG[k]}>
          <span className={`gk-muenze m-${k}`}>{MUENZ_NAME[k]}</span>
          <input
            type="number"
            min={0}
            value={p.wert[k] || ''}
            placeholder="0"
            onChange={(e) => p.onAendern({ ...p.wert, [k]: Math.max(0, Math.floor(Number(e.target.value)) || 0) })}
          />
        </label>
      ))}
    </div>
  );
}

/** Münzen als kleine Plaketten; leere Sorten weg (alle leer: „0 GM“) */
export function MuenzPlaketten(p: { wert: Partial<Muenzen>; vorzeichen?: 1 | -1 }) {
  const sorten = [...MUENZEN].reverse().filter((k) => Number(p.wert[k]) > 0);
  if (!sorten.length) return <span className="gk-leise">0 GM</span>;
  return (
    <span className={'gk-plaketten' + (p.vorzeichen === -1 ? ' minus' : p.vorzeichen === 1 ? ' plus' : '')}>
      {p.vorzeichen === -1 ? '−' : p.vorzeichen === 1 ? '+' : ''}
      {sorten.map((k) => (
        <span key={k} className={`gk-muenze m-${k}`} title={MUENZ_LANG[k]}>
          {p.wert[k]!.toLocaleString('de-DE')} {MUENZ_NAME[k]}
        </span>
      ))}
    </span>
  );
}
