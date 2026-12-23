// Textfelder im Browser (P30): Text so einsetzen, dass Strg+Z ihn zurücknimmt, und wissen, wo die Schreibmarke auf dem Bildschirm steht.
import type { Ersatz } from './schreiben';

/**
 * Setzt Text in ein Textfeld ein, als hätte man ihn getippt: ein einziger Schritt für Strg+Z, React bekommt sein onChange. Dafür gibt es
 * nur `execCommand`; wo es fehlt, wird der Text ohne Rückgängig-Schritt gesetzt.
 */
export function ersetzeImFeld(el: HTMLTextAreaElement, e: Ersatz, auswahlBis = e.marke) {
  if (e.text !== el.value.slice(e.von, e.bis)) {
    el.focus({ preventScroll: true });
    el.setSelectionRange(e.von, e.bis);
    let da = false;
    try {
      da = e.text ? document.execCommand('insertText', false, e.text) : document.execCommand('delete');
    } catch {
      /* dann von Hand */
    }
    if (!da) {
      el.setRangeText(e.text, e.von, e.bis, 'end');
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
  el.focus({ preventScroll: true });
  el.setSelectionRange(e.marke, auswahlBis);
}

const UEBERNEHMEN = [
  'boxSizing', 'width', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderStyle',
  'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontVariant',
  'fontStretch', 'lineHeight', 'letterSpacing', 'wordSpacing', 'textIndent', 'textTransform', 'tabSize', 'direction',
] as const;

/** Stelle im Textfeld als Bildschirmkoordinaten: gemessen an einem unsichtbaren Abbild mit demselben Umbruch */
export function markenOrt(el: HTMLTextAreaElement, pos: number): { x: number; oben: number; unten: number } {
  const stil = getComputedStyle(el);
  const abbild = document.createElement('div');
  for (const k of UEBERNEHMEN) abbild.style[k] = stil[k];
  Object.assign(abbild.style, { position: 'absolute', visibility: 'hidden', top: '0', left: '-9999px', height: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'break-word' });
  abbild.textContent = el.value.slice(0, pos);
  const marke = document.createElement('span');
  marke.textContent = '\u200b';
  abbild.append(marke);
  document.body.append(abbild);
  const a = abbild.getBoundingClientRect();
  const m = marke.getBoundingClientRect();
  abbild.remove();
  const r = el.getBoundingClientRect();
  const oben = r.top + (m.top - a.top) - el.scrollTop;
  return { x: r.left + (m.left - a.left) - el.scrollLeft, oben, unten: oben + m.height };
}
