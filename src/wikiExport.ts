// Statischer HTML-Export des Wikis: eine Startseite plus eine Seite pro Karte, alles relativ verlinkt.
// Die Seiten werden hier erzeugt und vom Server in <Daten>/.export/<Welt>/ geschrieben.
import { weltName } from './ich';
import { createElement } from 'react';
import type { Card } from './types';
import { buildBacklinks, buildIndex } from './links';
import { exportDatei, wikiKarten, wikiName } from './wiki';
import { wikiDokumente } from './wikiDokumente';
import { api } from './api';
import { SRD_QUELLE, nutztSrd } from './bibliothek/quelle';
import gestaltungCss from './styles/gestaltung.css?raw';
import wikiCss from './styles/wiki.css?raw';
import bloeckeCss from './styles/bloecke.css?raw';
import fuenfeCss from './styles/fuenfe.css?raw';
import sitzungenCss from './styles/sitzungen.css?raw';
import questsCss from './styles/quests.css?raw';
import { KartenKontext } from './kartenKontext';
import { gespielt, sitzungen } from './sitzungen';

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

// Kleine Suche auf der Startseite: blendet Einträge aus, die nicht passen.
const SUCHE_JS = `document.getElementById('suche').addEventListener('input',function(e){var q=e.target.value.toLowerCase().split(/\\s+/).filter(Boolean);document.querySelectorAll('.wk-ordner').forEach(function(o){var n=0;o.querySelectorAll('li').forEach(function(li){var t=li.getAttribute('data-suche');var ok=q.every(function(w){return t.indexOf(w)>=0});li.style.display=ok?'':'none';if(ok)n++});o.style.display=n?'':'none'})});`;

function seite(welt: string, titel: string, rumpf: string, suche = false, fuss = '', rueckblicke = false) {
  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titel)}</title><link rel="stylesheet" href="wiki.css">
<style>body{margin:0}</style></head>
<body><div class="wiki">
<header class="wiki-kopf"><a class="wiki-name" href="index.html">📖 ${esc(weltName(welt))}</a><span class="wiki-marke">Wiki</span>${
    rueckblicke ? '<a href="~rueckblicke.html">📖 Rückblicke</a>' : ''
  }${
    suche ? '<input type="search" id="suche" placeholder="Suchen …">' : ''
  }</header>
${rumpf}${fuss}
</div>${suche ? `<script>${SUCHE_JS}</script>` : ''}</body></html>
`;
}

/** Erzeugt alle Dateien und lässt sie vom Server schreiben. Gibt den Zielordner zurück. */
export async function wikiExportieren(welt: string, alle: Card[]): Promise<{ ordner: string; anzahl: number }> {
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { default: WikiKarte } = await import('./components/WikiKarte');
  const { WikiListe, WikiStart } = await import('./components/Wiki');
  const { RueckblickFolge } = await import('./components/Rueckblicke');
  const { default: Vorschau } = await import('./components/DokVorschau');
  // eingebettete Werkzeug-Dokumente ({{dok:…}}) im aktuellen Stand
  const dokumente = wikiDokumente((await api.welt(welt)).dokumente, alle);

  const cards = wikiKarten(alle);
  const resolve = buildIndex(cards);
  const backlinks = buildBacklinks(cards, resolve);
  const name = wikiName(alle, resolve);
  const href = (c: Card) => encodeURI(exportDatei(c));
  const bilder = new Set<string>();
  // jedes benutzte Bild (Titelbild, Medienblock, Bildkarte, Leinwand) wird mitkopiert
  const bildUrl = (b: string) => (bilder.add(b), 'bilder/' + encodeURIComponent(b));

  // Bilder, die im Text über die Server-Adresse eingebunden sind, mitnehmen
  const lokalBilder = (html: string) =>
    html.replace(/(["'(])\/api\/welten\/[^/"')]+\/bilder\/([^"')]+)/g, (_m, vor: string, datei: string) => {
      bilder.add(decodeURIComponent(datei));
      return `${vor}bilder/${datei}`;
    });
  const dateien: Record<string, string> = { 'wiki.css': gestaltungCss + '\n' + wikiCss + '\n' + bloeckeCss + '\n' + fuenfeCss + '\n' + sitzungenCss + '\n' + questsCss + '\n.blk-zt-knopf { display: none; }' };
  // Rückblicke gespielter Sitzungen als eine Seite (P7)
  const rueckblicke = sitzungen(cards).filter(gespielt);
  const mitRb = rueckblicke.length > 0;

  const start = renderToStaticMarkup(
    createElement(
      'div',
      { className: 'wiki-rumpf' },
      createElement('nav', { className: 'wiki-nav' }, createElement(WikiListe, { cards, href })),
      createElement('main', { className: 'wiki-inhalt' }, createElement(WikiStart, { welt, cards, href })),
    ),
  );
  // Quellenangabe (CC BY 4.0), sobald Karten aus der Bibliothek stammen (P13)
  const fuss = nutztSrd(cards) ? `<footer class="wk-quelle">${esc(SRD_QUELLE)}</footer>` : '';
  dateien['index.html'] = seite(welt, `${weltName(welt)} – Wiki`, start, true, fuss, mitRb);
  if (mitRb) {
    const rb = renderToStaticMarkup(
      createElement(
        KartenKontext.Provider,
        { value: cards },
        createElement(
          'main',
          { className: 'wiki-inhalt' },
          createElement(RueckblickFolge, { liste: rueckblicke, anker: true, resolve, href, bildUrl, dokumente, Vorschau, name }),
        ),
      ),
    );
    // eigener Name mit „~“: Karten-IDs beginnen nie damit, also keine Verwechslung mit einer Karte „Rückblicke“
    dateien['~rueckblicke.html'] = seite(welt, `Rückblicke – ${weltName(welt)}`, lokalBilder(rb), false, fuss, true);
  }

  for (const c of cards) {
    if (c.meta.bild) bilder.add(c.meta.bild);
    const html = renderToStaticMarkup(
      // Questboard-Blöcke (P17) brauchen die (gefilterten) Karten der Welt
      createElement(
        KartenKontext.Provider,
        { value: cards },
        createElement(
          'main',
          { className: 'wiki-inhalt' },
          createElement(WikiKarte, { card: c, resolve, backlinks: backlinks.get(c.id) ?? [], href, bildUrl, dokumente, Vorschau, name }),
        ),
      ),
    );
    const lokal = lokalBilder(html);
    dateien[exportDatei(c)] = seite(welt, `${c.meta.titel} – ${weltName(welt)}`, lokal, false, fuss, mitRb);
  }

  const { ordner } = await api.wikiExport(welt, dateien, [...bilder]);
  return { ordner, anzahl: cards.length };
}
