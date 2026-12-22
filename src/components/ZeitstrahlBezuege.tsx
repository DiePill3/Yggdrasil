// Abschnitt „Im Zeitstrahl“ in der Kartenansicht (aus ZeitstrahlTeile.tsx gelöst, P20: kleinerer Start-Chunk)
import type { ZeitBezug } from '../zeitstrahl';

export function ZeitstrahlBezuege({
  bezuege,
  onDokOeffnen,
}: {
  bezuege: ZeitBezug[];
  onDokOeffnen?: (id: string) => void;
}) {
  if (!bezuege.length) return null;
  return (
    <section>
      <h3>Im Zeitstrahl</h3>
      <ul className="beziehungen">
        {bezuege.map((b, i) => (
          <li key={i}>
            <span className="art" style={{ color: b.farbe }}>
              ◆
            </span>{' '}
            <b>{b.zeit}</b> · {b.eintrag}{' '}
            <button className="link-knopf leise" onClick={() => onDokOeffnen?.(b.dokId)}>
              ⏳ {b.dokTitel}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
