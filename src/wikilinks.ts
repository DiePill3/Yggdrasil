// [[Wikilinks]] finden und ersetzen – aber nicht in Code (P20): Codeblöcke (``` bzw. ~~~) und `Inline-Code` bleiben
// wörtlich stehen. Ohne Abhängigkeiten, damit Browser und Prüfskript (scripts/links-pruefen.mjs) es laden können.

export const WIKILINK = /\[\[([^\]|]{1,300})(?:\|([^\]]{1,300}))?\]\]/g;

/** Code-Stellen: Zaun-Blöcke (auch ungeschlossen bis zum Textende) und Inline-Code in einer Zeile */
const CODE = /(^|\n)(```|~~~)[^\n]*\n[\s\S]*?(?:\n\2[^\n]*(?=\n|$)|$)|`[^`\n]+`/g;

/** Wendet `f` nur auf die Teile außerhalb von Code an. */
function ausserhalbCode(text: string, f: (teil: string) => string): string {
  let aus = '';
  let pos = 0;
  for (const m of text.matchAll(CODE)) {
    aus += f(text.slice(pos, m.index)) + m[0];
    pos = m.index! + m[0].length;
  }
  return aus + f(text.slice(pos));
}

/** Ersetzt jeden [[Name]] bzw. [[Name|Anzeige]] außerhalb von Code. */
export function wikilinksErsetzen(text: string, f: (name: string, anzeige: string | undefined) => string): string {
  return ausserhalbCode(text, (t) => t.replace(WIKILINK, (_m, name: string, anzeige?: string) => f(name, anzeige)));
}

/** Alle verlinkten Namen außerhalb von Code (getrimmt). */
export function wikilinkNamen(text: string): string[] {
  const namen: string[] = [];
  wikilinksErsetzen(text, (name) => (namen.push(name.trim()), ''));
  return namen;
}
