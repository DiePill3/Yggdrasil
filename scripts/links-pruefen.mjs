// Prüffälle für [[Wikilinks]] außerhalb von Code (src/wikilinks.ts, P20). Aufruf: `npm run pruefen:links`.
import assert from 'node:assert/strict';
import { wikilinkNamen, wikilinksErsetzen } from '../src/wikilinks.ts';

const faelle = [
  ['einfacher Link', 'Siehe [[Morwen]].', ['Morwen']],
  ['Anzeige nach |', 'Die [[Kapitänin Ilse Brandt|Kapitänin]] lacht.', ['Kapitänin Ilse Brandt']],
  ['Inline-Code bleibt Text', 'Schreib `[[Name]]` für Links, z. B. [[Morwen]].', ['Morwen']],
  ['Codeblock mit ```', 'Vorher [[A]]\n```\n[[B]] im Code\n```\nNachher [[C]]', ['A', 'C']],
  ['Codeblock mit ~~~ und Sprache', '~~~md\n[[B]]\n~~~\n[[C]]', ['C']],
  ['ungeschlossener Codeblock bis zum Ende', 'x [[A]]\n```\n[[B]]', ['A']],
  ['Backticks über Zeilen sind kein Inline-Code', 'ein ` Strich\n[[A]] und ` noch einer', ['A']],
  ['Codeblock am Textanfang', '```\n[[B]]\n```\n[[C]]', ['C']],
];
let n = 0;
for (const [name, text, erwartet] of faelle) {
  assert.deepEqual(wikilinkNamen(text), erwartet, name);
  n++;
}
// Ersetzen lässt Code unverändert
const text = 'A [[X]] `[[Y]]`\n```\n[[Z]]\n```';
assert.equal(wikilinksErsetzen(text, (name) => `<${name}>`), 'A <X> `[[Y]]`\n```\n[[Z]]\n```');
n++;
console.log(`Wikilinks: ${n} Prüffälle bestanden`);
