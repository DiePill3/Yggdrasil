// Sicht der Spielfiguren (N10) und Dächer (P12) auf der Gefechtskarte – aus Gefechtskarte.tsx gelöst (P20), Verhalten unverändert.
// Liefert, wer was sieht (Blick, erkundete Felder), welche Dächer offen sind und welche Figuren, Lichter und Stempel
// gezeichnet werden. Meldet am Spieltisch neu gesehene Felder an den Server (onZug).
import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { Dokument } from '../types';
import type { Punkt } from '../hex';
import type { GefechtsDaten, GkStempel } from '../gefechtskarte';
import { LAYOUT, augeVon, sichtKarte } from '../gefechtskarte';
import { beleuchtung, erkundetErgaenzen, feldVon, sichtFelder } from '../sicht';
import { dachGesehen, dachOffen, erkundetSchluessel, verdeckteFelder } from '../stockwerke';
import type { GkDach } from '../stockwerke';
import { istGegnerMarker } from './Kampfleiste';

export interface SichtEingaben {
  daten: GefechtsDaten;
  setDaten: (x: GefechtsDaten | ((d: GefechtsDaten) => GefechtsDaten)) => void;
  /** Stempel in Zeichenreihenfolge */
  folge: GkStempel[];
  /** Editor: „Ansicht wie“ ('' = Spielleitung, '*' = alle Figuren, sonst Figur-ID) */
  ansichtWie: string;
  stock: string;
  ersteStock: string;
  nurLesen?: boolean;
  spielerId?: string;
  dokumente?: Dokument[];
  onZug?: (z: { erkundet: string[] }) => void;
}

export function useGefechtsSicht(o: SichtEingaben) {
  const { daten, setDaten, folge, ansichtWie, stock, ersteStock } = o;
  const bogenDaten = useCallback((id: string) => o.dokumente?.find((x) => x.id === id && x.art === 'charakterbogen5e')?.daten, [o.dokumente]);
  const spielerModus = !!o.nurLesen && !!o.spielerId;
  /** Wessen Sicht gilt: Spieler = eigene Figuren (ohne eigene: alle), Vorschau = alle, Editor = „Ansicht wie“ */
  const blickIds = useMemo(() => {
    if (!daten.sicht) return null;
    if (o.nurLesen) {
      const eigene = o.spielerId ? daten.figuren.filter((f) => f.spieler === o.spielerId) : [];
      return (eigene.length ? eigene : daten.figuren).map((f) => f.id);
    }
    if (!ansichtWie) return null;
    return ansichtWie === '*' ? daten.figuren.map((f) => f.id) : daten.figuren.some((f) => f.id === ansichtWie) ? [ansichtWie] : null;
  }, [daten.sicht, daten.figuren, o.nurLesen, o.spielerId, ansichtWie]);
  const sichtEingabe = useMemo(
    () => (daten.sicht ? sichtKarte(daten, bogenDaten) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [daten.sicht, daten.stempel, daten.mauern, daten.lichter, daten.figuren, daten.grundlicht, daten.breite, daten.hoehe, bogenDaten],
  );
  const licht = useMemo(() => (sichtEingabe ? beleuchtung(sichtEingabe) : null), [sichtEingabe]);
  const blick = useMemo(() => {
    if (!sichtEingabe || !licht || !blickIds) return null;
    const augen = daten.figuren.filter((f) => blickIds.includes(f.id)).map((f) => augeVon(f, bogenDaten));
    return sichtFelder(sichtEingabe, augen, licht);
  }, [sichtEingabe, licht, blickIds, daten.figuren, bogenDaten]);
  // Editor: was alle Figuren sehen, gilt als erkundet (ohne Rückgängig-Schritt, wird mitgespeichert)
  const partyBlick = useMemo(
    () => (!o.nurLesen && sichtEingabe && licht && daten.figuren.length ? sichtFelder(sichtEingabe, daten.figuren.map((f) => augeVon(f, bogenDaten)), licht) : null),
    [o.nurLesen, sichtEingabe, licht, daten.figuren, bogenDaten],
  );
  useEffect(() => {
    if (!partyBlick) return;
    setDaten((d) => {
      const neu = erkundetErgaenzen(d.erkundet, partyBlick.keys());
      return neu ? { ...d, erkundet: neu } : d;
    });
  }, [partyBlick]);
  // Spieltisch: neu Gesehenes an den Server melden (kurz gesammelt)
  const gemeldet = useRef({ stand: -1, felder: new Set<string>() });
  useEffect(() => {
    if (!spielerModus || !blick || !o.onZug) return;
    if (gemeldet.current.stand !== daten.erkundetStand) gemeldet.current = { stand: daten.erkundetStand, felder: new Set() };
    const bekannt = new Set(daten.erkundet);
    const neu = [...blick.keys()].filter((s) => !bekannt.has(s) && !gemeldet.current.felder.has(s));
    if (!neu.length) return;
    const uhr = setTimeout(() => {
      neu.forEach((s) => gemeldet.current.felder.add(s));
      // Stockwerke (P12): Felder anderer Ebenen als „<stock>|q,r“
      o.onZug?.({ erkundet: neu.map((k) => erkundetSchluessel(stock, ersteStock, k)) });
    }, 400);
    return () => clearTimeout(uhr);
  }, [spielerModus, blick, daten.erkundet, daten.erkundetStand, stock]); // eslint-disable-line react-hooks/exhaustive-deps
  const erkundet = useMemo(() => (blick ? new Set([...daten.erkundet, ...blick.keys()]) : null), [blick, daten.erkundet]);
  const siehtFeld = (pt: Punkt) => !blick || blick.has(feldVon(pt, LAYOUT));
  // ---------- Dächer (P12) ----------
  // Spielleitung (ohne „Ansicht wie“): halbtransparent. Sonst deckend, bis eine eigene (bzw. betrachtete) Figur darunter steht;
  // was unter einem geschlossenen Dach liegt (fremde Figuren, Gegner, Lichter), bleibt verborgen.
  const dachDm = !o.nurLesen && !blickIds;
  const dachAugen = o.nurLesen
    ? o.spielerId
      ? daten.figuren.filter((f) => f.spieler === o.spielerId)
      : daten.figuren
    : blickIds
      ? daten.figuren.filter((f) => blickIds.includes(f.id))
      : daten.figuren;
  const offeneDaecher = new Set(daten.daecher.filter((d) => dachOffen(d, dachAugen, LAYOUT)).map((d) => d.id));
  const unterDach = dachDm ? null : verdeckteFelder(daten.daecher, (d: GkDach) => offeneDaecher.has(d.id));
  const frei = (pt: Punkt) => !unterDach?.size || !unterDach.has(feldVon(pt, LAYOUT));
  /** Geschlossene Dächer, die man von außen sieht, liegen über dem Nebel (die Hauswände sperren sonst den Blick aufs Dach) */
  const dachUeberNebel = !dachDm && erkundet ? daten.daecher.filter((d) => !offeneDaecher.has(d.id) && dachGesehen(d, erkundet)) : [];
  const sichtbareFiguren = daten.figuren.filter(
    (f) => (!!o.spielerId && f.spieler === o.spielerId) || blickIds?.includes(f.id) || ((!blick || siehtFeld(f)) && frei(f)),
  );
  const sichtbareLichter = daten.lichter.filter((l) => (o.nurLesen ? l.an : true) && siehtFeld(l) && frei(l));
  const sichtbareStempel = folge.filter((s) => !istGegnerMarker(s.art) || ((!blick || siehtFeld(s)) && frei(s)));


  return {
    bogenDaten,
    spielerModus,
    blickIds,
    sichtEingabe,
    licht,
    blick,
    erkundet,
    siehtFeld,
    dachDm,
    offeneDaecher,
    unterDach,
    frei,
    dachUeberNebel,
    sichtbareFiguren,
    sichtbareLichter,
    sichtbareStempel,
  };
}
