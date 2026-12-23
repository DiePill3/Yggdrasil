// Sicht der Spielfiguren (N10) und Dächer (P12) auf der Gefechtskarte – für das Zeichnen.
// Am Spieltisch, in Wiki und Vorschau sind die Daten schon gefiltert (P24, src/spielersicht.ts): Der Nebel kommt fertig
// berechnet in `daten.spielersicht` mit, und alles, was in den Daten steht, darf gezeigt werden. Im Editor rechnet
// „Ansicht wie …“ hier mit denselben Bausteinen.
import { useCallback, useEffect, useMemo } from 'react';
import type { Dokument } from '../types';
import type { GefechtsDaten, GkStempel } from '../gefechtskarte';
import { augeVon, sichtKarte } from '../gefechtskarte';
import { beleuchtung, erkundetErgaenzen, sichtFelder } from '../sicht';
import type { Helligkeit } from '../sicht';
import { dachGesehen } from '../stockwerke';
import { daecherLage, gruppe, imBlick, istGegnerStempel } from '../spielersicht';

export interface SichtEingaben {
  daten: GefechtsDaten;
  setDaten: (x: GefechtsDaten | ((d: GefechtsDaten) => GefechtsDaten)) => void;
  /** Stempel in Zeichenreihenfolge */
  folge: GkStempel[];
  /** Editor: „Ansicht wie“ ('' = Spielleitung, '*' = ganze Gruppe, sonst Figur-ID) */
  ansichtWie: string;
  stock: string;
  nurLesen?: boolean;
  spielerId?: string;
  dokumente?: Dokument[];
}

export function useGefechtsSicht(o: SichtEingaben) {
  const { daten, setDaten, folge, ansichtWie, stock } = o;
  const bogenDaten = useCallback((id: string) => o.dokumente?.find((x) => x.id === id && x.art === 'charakterbogen5e')?.daten, [o.dokumente]);
  const spielerModus = !!o.nurLesen && !!o.spielerId;
  const editor = !o.nurLesen;

  // ---------- Spieltisch und Vorschau: fertige Sicht aus den Daten ----------
  const fertig = daten.spielersicht?.ebenen[stock];
  const fertigerBlick = useMemo(() => {
    if (!o.nurLesen || !daten.sicht) return null;
    const m = new Map<string, Helligkeit>();
    for (const k of fertig?.daemmrig ?? []) m.set(k, 1);
    for (const k of fertig?.hell ?? []) m.set(k, 2);
    return m;
  }, [o.nurLesen, daten.sicht, fertig]);

  // ---------- Editor ----------
  /** Wessen Sicht „Ansicht wie“ zeigt; null = alles (Spielleitung) */
  const blickIds = useMemo(() => {
    if (!editor || !daten.sicht || !ansichtWie) return null;
    return ansichtWie === '*' ? gruppe(daten.figuren).map((f) => f.id) : daten.figuren.some((f) => f.id === ansichtWie) ? [ansichtWie] : null;
  }, [editor, daten.sicht, daten.figuren, ansichtWie]);
  const sichtEingabe = useMemo(
    () => (editor && daten.sicht ? sichtKarte(daten, bogenDaten) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editor, daten.sicht, daten.stempel, daten.mauern, daten.lichter, daten.figuren, daten.grundlicht, daten.breite, daten.hoehe, bogenDaten],
  );
  const licht = useMemo(() => (sichtEingabe ? beleuchtung(sichtEingabe) : null), [sichtEingabe]);
  const editorBlick = useMemo(() => {
    if (!sichtEingabe || !licht || !blickIds) return null;
    return sichtFelder(sichtEingabe, daten.figuren.filter((f) => blickIds.includes(f.id)).map((f) => augeVon(f, bogenDaten)), licht);
  }, [sichtEingabe, licht, blickIds, daten.figuren, bogenDaten]);
  // Was die Figuren der Spieler sehen, gilt als erkundet (ohne Rückgängig-Schritt, wird mitgespeichert); der Server ergänzt es ebenso
  const partyBlick = useMemo(
    () => (sichtEingabe && licht && daten.figuren.length ? sichtFelder(sichtEingabe, gruppe(daten.figuren).map((f) => augeVon(f, bogenDaten)), licht) : null),
    [sichtEingabe, licht, daten.figuren, bogenDaten],
  );
  useEffect(() => {
    if (!partyBlick) return;
    setDaten((d) => {
      const neu = erkundetErgaenzen(d.erkundet, partyBlick.keys());
      return neu ? { ...d, erkundet: neu } : d;
    });
  }, [partyBlick]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Gemeinsam ----------
  const blick = editor ? editorBlick : fertigerBlick;
  const erkundet = useMemo(() => (blick ? new Set([...daten.erkundet, ...blick.keys()]) : null), [blick, daten.erkundet]);
  // Dächer (P12): Spielleitung halbtransparent; sonst deckend, bis eine eigene (bzw. betrachtete) Figur darunter steht
  const dachDm = editor && !blickIds;
  const dach = useMemo(
    () => (editor ? daecherLage(daten.daecher, blickIds ? daten.figuren.filter((f) => blickIds.includes(f.id)) : daten.figuren) : null),
    [editor, daten.daecher, daten.figuren, blickIds],
  );
  const offeneDaecher = useMemo(() => dach?.offen ?? new Set(fertig?.daecherOffen ?? []), [dach, fertig]);
  /** Geschlossene Dächer, die man von außen sieht, liegen über dem Nebel (die Hauswände sperren sonst den Blick aufs Dach) */
  const dachUeberNebel = !dachDm && erkundet ? daten.daecher.filter((d) => !offeneDaecher.has(d.id) && (!editor || dachGesehen(d, erkundet))) : [];
  // Im Editor filtert „Ansicht wie“; gefilterte Daten enthalten nur Sichtbares
  const unterDach = dachDm ? null : (dach?.unterDach ?? null);
  const sichtbar = (p: { x: number; y: number }) => !editor || imBlick(p, blick, unterDach);
  const sichtbareFiguren = daten.figuren.filter((f) => blickIds?.includes(f.id) || sichtbar(f));
  const sichtbareLichter = daten.lichter.filter(sichtbar);
  /** Geräuschquellen (P31): „Ansicht wie …“ zeigt nur, was Spieler sähen */
  const sichtbareGeraeusche = daten.geraeusche.filter((g) => (dachDm || !editor || (g.an && !g.versteckt)) && sichtbar(g));
  const sichtbareStempel = folge.filter((s) => !istGegnerStempel(s.art) || sichtbar(s));

  return { bogenDaten, spielerModus, blick, erkundet, dachDm, offeneDaecher, dachUeberNebel, sichtbareFiguren, sichtbareLichter, sichtbareGeraeusche, sichtbareStempel };
}
