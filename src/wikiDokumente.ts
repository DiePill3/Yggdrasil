// Werkzeug-Dokumente für Vorschau am Spieltisch, Wiki und Export. Eigene Datei, damit die Kartenlogik
// (spielersicht.ts → gefechtskarte.ts, Stempel) nicht im Startteil der App landet.
import type { Card, Dokument } from './types';
import { geheimPruefer, sichtbaresDokument } from './sichtbarkeit.mjs';
import { gefechtFuerSpieler } from './spielersicht';

/**
 * Werkzeug-Dokumente, wie Mitspieler sie sehen (Wiki, Export, Spieltisch): ohne „nur DM“, Namen verborgener
 * Karten (aus `alle`) zu „…“ geschwärzt – wie der Server. Verborgene Dokumente bleiben in der Liste; die Blöcke
 * zeigen sie als verborgen an. Gefechtskarten (P24): was die Gruppe sieht; schon vom Server Gefiltertes
 * bleibt unverändert. `boegen` = Dokumente mit den 5e-Bögen der Figuren (Dunkelsicht, Licht).
 */
export function wikiDokumente(dokumente: Dokument[], alle: Card[], boegen: Dokument[] = dokumente): Dokument[] {
  const geheim = geheimPruefer(alle);
  const bogen = (id: string) => boegen.find((x) => x.id === id && x.art === 'charakterbogen5e')?.daten;
  return dokumente.map((d) => sichtbaresDokument(d, geheim, (k) => gefechtFuerSpieler(k.daten, bogen)));
}
