// Eigene Kartentypen einer Welt verwalten (Name, Symbol, Untertypen).
import { useState } from 'react';
import type { Card } from '../types';
import type { EigenerTyp } from '../eigeneTypen';
import '../styles/wiki-extras.css';
import { useDialog } from './Dialog';

interface Props {
  typen: EigenerTyp[];
  cards: Card[];
  onSpeichern: (typen: EigenerTyp[]) => Promise<void>;
  onSchliessen: () => void;
}

interface Zeile {
  id: string;
  label: string;
  icon: string;
  untertypen: string;
}

export default function TypenDialog({ typen, cards, onSpeichern, onSchliessen }: Props) {
  const dialogRef = useDialog(onSchliessen);
  const [zeilen, setZeilen] = useState<Zeile[]>(() =>
    typen.map((t) => ({ id: t.id, label: t.label, icon: t.icon, untertypen: t.untertypen.join(', ') })),
  );
  const [laeuft, setLaeuft] = useState(false);

  const setze = (i: number, z: Partial<Zeile>) => setZeilen(zeilen.map((x, j) => (i === j ? { ...x, ...z } : x)));
  const anzahl = (id: string) => (id ? cards.filter((c) => c.meta.typ === id).length : 0);

  const speichern = async () => {
    setLaeuft(true);
    try {
      await onSpeichern(
        zeilen
          .filter((z) => z.label.trim())
          .map((z) => ({
            id: z.id,
            label: z.label.trim(),
            icon: z.icon.trim() || '🔖',
            untertypen: z.untertypen.split(',').map((u) => u.trim()).filter(Boolean),
          })),
      );
      onSchliessen();
    } finally {
      setLaeuft(false);
    }
  };

  return (
    <div className="dialog-hintergrund" onClick={onSchliessen}>
      <div ref={dialogRef} className="dialog typen-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-kopf">
          <h2>Eigene Kartentypen</h2>
          <button onClick={onSchliessen} title="Schließen">
            ✕
          </button>
        </div>
        <p className="leise">
          Gelten nur für diese Welt und erscheinen bei „Neue Karte“, im Editor und im Typ-Filter. Untertypen mit Komma trennen.
        </p>
        {zeilen.length === 0 && <p className="leise">Noch keine eigenen Typen.</p>}
        {zeilen.map((z, i) => (
          <div key={i} className="typ-zeile">
            <input className="typ-icon" value={z.icon} placeholder="🔖" onChange={(e) => setze(i, { icon: e.target.value })} aria-label="Symbol" />
            <input value={z.label} placeholder="Name, z. B. Schiff" onChange={(e) => setze(i, { label: e.target.value })} aria-label="Name" />
            <input
              className="typ-unter"
              value={z.untertypen}
              placeholder="Untertypen, z. B. Galeere, Kogge"
              onChange={(e) => setze(i, { untertypen: e.target.value })}
              aria-label="Untertypen"
            />
            <button
              className="mini gefahr"
              title={anzahl(z.id) ? `${anzahl(z.id)} Karten nutzen diesen Typ – sie werden danach als Notiz angezeigt` : 'Entfernen'}
              onClick={() => {
                if (anzahl(z.id) && !confirm(`${anzahl(z.id)} Karten nutzen „${z.label}“. Trotzdem entfernen?`)) return;
                setZeilen(zeilen.filter((_, j) => j !== i));
              }}
            >
              ✕
            </button>
          </div>
        ))}
        <div className="knoepfe typen-fuss">
          <button onClick={() => setZeilen([...zeilen, { id: '', label: '', icon: '🔖', untertypen: '' }])}>+ Neuer Typ</button>
          <span style={{ flex: 1 }} />
          <button onClick={onSchliessen}>Abbrechen</button>
          <button className="primaer" onClick={speichern} disabled={laeuft}>
            Speichern
          </button>
        </div>
      </div>
    </div>
  );
}
