// Quellenangabe für die Inhalte der Bibliothek. Wortlaut genau so, wie ihn das SRD 5.2.1 („Legal Information“) verlangt –
// nicht übersetzen und keine weitere Nennung von Wizards ergänzen. Steht auch im README.
export const SRD_QUELLE =
  'This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC, ' +
  'available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 ' +
  'International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.';

/** Hinweis zur Übersetzung (eigener Text, gehört nicht zur Pflichtangabe) */
export const SRD_HINWEIS = 'Deutsche Übersetzung der SRD-Inhalte: eigene Übersetzung für Yggdrasil.';

/** Stammt mindestens eine Karte aus der Bibliothek? Dann gehört die Quellenangabe in den Fuß von Wiki und Export. */
export const nutztSrd = (cards: { meta: { tags?: string[]; eigenschaften?: { name: string; wert?: unknown }[] } }[]) =>
  cards.some((c) => (c.meta.eigenschaften ?? []).some((e) => e.name === 'Bibliothek' && String(e.wert ?? '').startsWith('srd')));
