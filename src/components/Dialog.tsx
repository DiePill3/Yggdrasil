import { useEffect, useRef, type HTMLAttributes } from 'react';

/**
 * Gemeinsames Verhalten aller Dialoge (P20): Esc schließt den obersten Dialog, der Fokus springt beim Öffnen
 * hinein, Tab bleibt im Dialog, beim Schließen kehrt der Fokus zurück. Rolle und `aria-modal` setzt der Hook selbst.
 *
 *   const ref = useDialog(onSchliessen);
 *   <div className="dialog-hintergrund" …><div className="dialog" ref={ref} …>…</div></div>
 *
 * Esc greift erst, wenn kein Feld im Dialog es schon verbraucht hat (`preventDefault`), und nur beim obersten
 * offenen Dialog; Tastenkürzel der Seite darunter (z. B. Esc auf der Gefechtskarte) bekommen es dann nicht mehr.
 */
const offen: object[] = [];

const FOKUSSIERBAR =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function sichtbar(el: HTMLElement) {
  return el.offsetParent !== null || el.getClientRects().length > 0;
}

export function useDialog<T extends HTMLElement = HTMLDivElement>(onSchliessen: () => void, label?: string) {
  const ref = useRef<T>(null);
  const schliessen = useRef(onSchliessen);
  schliessen.current = onSchliessen;
  // Schon beim ersten Zeichnen merken: Im Effekt läge der Fokus durch autoFocus bereits im Dialog
  const davor = useRef<Element | null | undefined>(undefined);
  if (davor.current === undefined) davor.current = document.activeElement;

  useEffect(() => {
    const ich = {};
    offen.push(ich);
    const vorher = davor.current as HTMLElement | null;
    const el = ref.current;
    if (el) {
      if (!el.getAttribute('role')) el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      if (label && !el.getAttribute('aria-label')) el.setAttribute('aria-label', label);
      if (!el.hasAttribute('tabindex')) el.tabIndex = -1;
      // autoFocus eines Feldes hat Vorrang; sonst den Dialog selbst fokussieren (Esc/Tab wirken sofort)
      if (!el.contains(document.activeElement)) el.focus({ preventScroll: true });
    }

    const taste = (e: KeyboardEvent) => {
      if (offen[offen.length - 1] !== ich) return;
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        e.preventDefault();
        e.stopPropagation();
        schliessen.current();
        return;
      }
      const el = ref.current;
      if (e.key !== 'Tab' || !el) return;
      const ziele = [...el.querySelectorAll<HTMLElement>(FOKUSSIERBAR)].filter(sichtbar);
      if (!ziele.length) return;
      const erstes = ziele[0];
      const letztes = ziele[ziele.length - 1];
      const aktiv = document.activeElement;
      if (!el.contains(aktiv)) {
        e.preventDefault();
        erstes.focus();
      } else if (e.shiftKey && (aktiv === erstes || aktiv === el)) {
        e.preventDefault();
        letztes.focus();
      } else if (!e.shiftKey && aktiv === letztes) {
        e.preventDefault();
        erstes.focus();
      }
    };
    document.addEventListener('keydown', taste);
    return () => {
      document.removeEventListener('keydown', taste);
      const i = offen.indexOf(ich);
      if (i >= 0) offen.splice(i, 1);
      // Fokus zurück, wenn er noch im (jetzt verschwundenen) Dialog lag
      if (vorher && document.contains(vorher) && (!document.activeElement || document.activeElement === document.body)) {
        vorher.focus({ preventScroll: true });
      }
    };
  }, [label]);

  return ref;
}

/** Dialogkasten mit `useDialog` – für Dialoge, die nur zeitweise in einer sonst offenen Komponente erscheinen. */
export function DialogKasten({
  onSchliessen,
  label,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { onSchliessen: () => void; label?: string }) {
  const ref = useDialog(onSchliessen, label);
  return <div ref={ref} {...rest} />;
}
