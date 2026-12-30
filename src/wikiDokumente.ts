// Werkzeug-Dokumente für Vorschau am Spieltisch, Wiki und Export. Eigene Datei, damit die Kartenlogik
// (spielersicht.ts → gefechtskarte.ts, Stempel) nicht im Startteil der App landet.
import type { Card, Dokument } from './types';
import { geheimPruefer, gruppeFuerSpieler, sichtbaresDokument } from './sichtbarkeit.mjs';
import { gefechtFuerSpieler } from './spielersicht';

/**
 * Werkzeug-Dokumente, wie Mitspieler sie sehen (Wiki, Export, Spieltisch): ohne „nur DM“, Namen verborgener
 * Karten (aus `alle`) zu „…“ geschwärzt – wie der Server. Verborgene Dokumente bleiben in der Liste; die Blöcke
 * zeigen sie als verborgen an. Gefechtskarten (P24): was die Gruppe sieht; schon vom Server Gefiltertes
 * bleibt unverändert. `welt` = alle Dokumente der Welt: 5e-Bögen der Figuren (Dunkelsicht, Licht) und
 * Ziele verschachtelter Karten (auf verborgene zeigt nichts). `mitGruppe` = die gezeigte Karte am Spieltisch: nur sie
 * trägt den Gruppenmarker (P35).
 */
export function wikiDokumente(dokumente: Dokument[], alle: Card[], welt: Dokument[] = dokumente, mitGruppe = false): Dokument[] {
  const geheim = geheimPruefer(alle);
  const bogen = (id: string) => welt.find((x) => x.id === id && x.art === 'charakterbogen5e')?.daten;
  const offen = new Set<unknown>(welt.filter((d) => !d.verborgen).map((d) => d.id));
  return dokumente.map((d) => sichtbaresDokument(d, geheim, (k) => gefechtFuerSpieler(k.daten, bogen), (id) => offen.has(id), mitGruppe ? (k) => gruppeFuerSpieler((k.daten as { gruppe?: unknown } | null)?.gruppe) : undefined));
}
