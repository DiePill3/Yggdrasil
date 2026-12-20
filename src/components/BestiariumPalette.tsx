// Bestiarium in der Palette der Gefechtskarte (P8): Kreatur suchen und auf die Karte ziehen (oder anklicken = Mitte der
// Ansicht). Die Gefechtskarte legt dann einen Gegner-Marker mit verknüpftem 5e-Wertblock an (siehe `monsterSetzen`).
import { useEffect, useMemo, useState } from 'react';
import type { BibMonster } from '../bibliothek';
import { bibTrifft, ladeMonster } from '../bibliothek';
import { hgWert } from '../bibliothek/bestiarium';
import '../styles/bibliothek.css';

/** Daten-Art beim Ziehen: Monster-ID */
export const MONSTER_ZIEHEN = 'application/x-yggdrasil-monster';

export default function BestiariumPalette({ onWaehlen }: { onWaehlen: (m: BibMonster) => void }) {
  const [alle, setAlle] = useState<BibMonster[] | null>(null);
  const [offen, setOffen] = useState(false);
  const [suche, setSuche] = useState('');
  useEffect(() => {
    if (offen && !alle) ladeMonster().then(setAlle, () => setAlle([]));
  }, [offen, alle]);
  const treffer = useMemo(
    () => (alle ?? []).filter((m) => bibTrifft(m, suche)).sort((a, b) => hgWert(a.hg) - hgWert(b.hg) || a.name.localeCompare(b.name, 'de')),
    [alle, suche],
  );
  return (
    <section className="gk-bestiarium">
      <h4>
        <button className="mini" onClick={() => setOffen(!offen)} title="Kreaturen aus dem SRD 5.2.1 als Gegner mit Wertblock setzen">
          {offen ? '▾' : '▸'} 🐉 Bestiarium
        </button>
      </h4>
      {offen && (
        <>
          <input type="search" placeholder="Kreatur suchen …" value={suche} onChange={(e) => setSuche(e.target.value)} />
          <div className="gk-bestiarium-liste">
            {!alle && <span className="leise">Lade …</span>}
            {treffer.slice(0, 80).map((m) => (
              <button
                key={m.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(MONSTER_ZIEHEN, m.id);
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                onClick={() => onWaehlen(m)}
                title={`${m.en} – auf die Karte ziehen oder anklicken (Mitte der Ansicht)`}
              >
                <span>{m.name}</span>
                <small>HG {m.hg}</small>
              </button>
            ))}
            {alle && treffer.length > 80 && <span className="leise">… weitere: Suche eingrenzen</span>}
          </div>
        </>
      )}
    </section>
  );
}
