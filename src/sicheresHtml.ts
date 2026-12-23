// Markdown in HTML, das nichts ausführen und nichts vortäuschen kann (P28). Die einzige Stelle, an der Texte der Nutzer zu HTML
// werden: Karten, Wiki, Export, Bibliothek und Rechtstexte rufen `sicheresHtml` auf.
import DOMPurify from 'dompurify';
import { marked } from 'marked';

/** Gestaltung, die an ihrem Platz bleibt. Mit position, z-index oder url() ließe sich ein falsches Anmeldefenster über die Seite legen. */
const STILE = new Set(['color', 'background-color', 'text-align', 'vertical-align', 'font-weight', 'font-style', 'font-size', 'text-decoration', 'width', 'max-width', 'height', 'float']);
const KLASSEN = /^(wikilink|wikilink-text|fehlt|language-[\w-]{1,30})$/;

const reiniger = DOMPurify(window);
reiniger.addHook('uponSanitizeAttribute', (_knoten, a) => {
  if (a.attrName === 'style')
    a.attrValue = a.attrValue
      .split(';')
      .map((s) => s.split(':'))
      .filter(([name, wert, ...rest]) => wert && !rest.length && STILE.has(name.trim().toLowerCase()) && /^[\w\s#.,%()-]{1,60}$/.test(wert) && !/url|var|image/i.test(wert))
      .map(([name, wert]) => `${name.trim()}:${wert.trim()}`)
      .join(';');
  else if (a.attrName === 'class') a.attrValue = a.attrValue.split(/\s+/).filter((k) => KLASSEN.test(k)).join(' ');
  if ((a.attrName === 'style' || a.attrName === 'class') && !a.attrValue) a.keepAttr = false;
});
reiniger.addHook('uponSanitizeElement', (knoten, d) => {
  // Aufgabenlisten („- [ ] …“) ja, Eingabefelder nein
  if (d.tagName === 'input' && ((knoten as Element).getAttribute?.('type') !== 'checkbox' || !(knoten as Element).hasAttribute('disabled'))) (knoten as Element).remove();
});

export const sicheresHtml = (markdown: string): string =>
  reiniger.sanitize(marked.parse(markdown, { async: false }) as string, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['style', 'form', 'button', 'textarea', 'select', 'option', 'dialog', 'fieldset', 'label', 'meter', 'progress', 'marquee', 'map', 'area'],
    // Ids und Namen könnten Elemente der Oberfläche überdecken
    FORBID_ATTR: ['id', 'name', 'tabindex', 'accesskey', 'autofocus', 'popover', 'popovertarget', 'action', 'srcset'],
  });
