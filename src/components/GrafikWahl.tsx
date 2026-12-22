// Auswahl der Qualitätsstufe der Kartengrafik (P21) – im Kartenmaler, auf der Gefechtskarte und in der 3D-Ansicht.
import { GRAFIK_STUFEN, grafikStufeSetzen, useGrafikStufe } from '../grafik';
import type { GrafikStufe } from '../grafik';

export function GrafikWahl({ kurz }: { kurz?: boolean }) {
  const stufe = useGrafikStufe();
  return (
    <label className="grafik-wahl" title={'Grafikqualität auf diesem Gerät: ' + GRAFIK_STUFEN.map((s) => `${s.name} – ${s.hinweis}`).join(' · ')}>
      {kurz ? '✨' : 'Grafik'}
      <select value={stufe} onChange={(e) => grafikStufeSetzen(e.target.value as GrafikStufe)}>
        {GRAFIK_STUFEN.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    </label>
  );
}
