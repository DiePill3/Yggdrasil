import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as RMouseEvent, PointerEvent as RPointerEvent } from 'react';
import type { Card, Dokument } from '../types';
import type { Resolve } from '../links';
import type { Datum, Eintrag, EintragArt, Genauigkeit, Kalender, ZeitstrahlDaten } from '../zeitstrahl';
import {
  FARBEN,
  datumText,
  datumVon,
  eintragZeitText,
  jahrText,
  kuerzen,
  mondPhase,
  mondPhasenName,
  monatsName,
  nachbarAbstaende,
  tagNach,
  tagVon,
  tageProJahr,
  verschieben,
  wochentag,
  zeitalterSortiert,
  zeitstrahlDaten,
} from '../zeitstrahl';
import { neueId } from '../baum';
import { DatumEingabe, KartenUebernehmen, ZeitstrahlEinstellungen } from './ZeitstrahlTeile';
import ZeitstrahlKalender from './ZeitstrahlKalender';
import '../styles/zeitstrahl.css';
import { useAutoSpeichern } from './useAutoSpeichern';

interface Props {
  welt: string;
  dokument: Dokument;
  cards: Card[];
  resolve: Resolve;
  onSpeichern: (d: Dokument) => Promise<void>;
  onKarteOeffnen: (name: string) => void;
  onLoeschen: () => void;
}

type Werkzeug = 'auswahl' | 'hand';
type Sicht = { t0: number; ppt: number; y: number };
type Zug =
  | { art: 'pan'; sx: number; sy: number; t0: number; y0: number }
  | { art: 'eintrag'; id: string; modus: 'ganz' | 'ende'; sx: number; sy: number; start: Datum; ende?: Datum; spur: number; bewegt: boolean };

const ACHSE = 50;
const SPUR_H = 78;
const SCHRITTE = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 50000, 100000, 250000, 1000000];

/** Genauigkeit eines einzelnen Datums */
const genauigkeitVon = (d: Datum): Genauigkeit => (d.t ? 'tag' : d.m ? 'monat' : 'jahr');
const einheitTage = (k: Kalender, g: Genauigkeit) => (g === 'jahr' ? tageProJahr(k) : g === 'monat' ? tageProJahr(k) / k.monate.length : 1);

/** Beschriftete Striche der Zeitachse für den sichtbaren Ausschnitt */
function striche(k: Kalender, t0: number, t1: number, ppt: number) {
  const out: { tag: number; text: string; gross: boolean }[] = [];
  const tpj = tageProJahr(k);
  if (ppt >= 26) {
    for (let tag = Math.floor(t0); tag <= t1 && out.length < 1500; tag++) {
      const d = datumVon(k, tag);
      out.push({ tag, text: d.t === 1 ? `1. ${monatsName(k, d.m)} ${jahrText(k, d.j)}` : `${d.t}.`, gross: d.t === 1 });
    }
  } else if ((ppt * tpj) / k.monate.length >= 48) {
    const s = datumVon(k, t0);
    let d: Datum = { j: s.j, m: s.m };
    while (out.length < 1500) {
      const tag = tagVon(k, d);
      if (tag > t1) break;
      out.push({ tag, text: d.m === 1 ? `${monatsName(k, 1)} ${jahrText(k, d.j)}` : monatsName(k, d.m!), gross: d.m === 1 });
      d = verschieben(k, d, 'monat', 1);
    }
  } else {
    const pxJahr = ppt * tpj;
    const schritt = SCHRITTE.find((s) => s * pxJahr >= 80) ?? SCHRITTE[SCHRITTE.length - 1];
    const j0 = Math.floor(t0 / tpj);
    const j1 = Math.ceil(t1 / tpj);
    // Jedes Zeitalter zählt für sich (runde Zahlen in der eigenen Zählung), davor rückwärts ab dem ersten
    const alle = zeitalterSortiert(k);
    const abschnitte = alle.length
      ? [
          { von: -Infinity, bis: alle[0].beginn, basis: alle[0].beginn },
          ...alle.map((z, i) => ({ von: z.beginn, bis: alle[i + 1]?.beginn ?? Infinity, basis: z.beginn - 1 })),
        ]
      : [{ von: -Infinity, bis: Infinity, basis: 0 }];
    for (const a of abschnitte) {
      const von = Math.max(j0, a.von);
      const bis = Math.min(j1, a.bis - 1);
      for (let j = a.basis + Math.ceil((von - a.basis) / schritt) * schritt; j <= bis && out.length < 1500; j += schritt) {
        const tag = j * tpj;
        // an Zeitaltergrenzen keine überlappenden Beschriftungen
        if (out.length && (tag - out[out.length - 1].tag) * ppt < 60) continue;
        out.push({ tag, text: jahrText(k, j), gross: Math.round((j - a.basis) / schritt) % 5 === 0 });
      }
    }
  }
  return out;
}

export default function Zeitstrahl(p: Props) {
  const [daten, setDaten] = useState<ZeitstrahlDaten>(() => zeitstrahlDaten(p.dokument.daten));
  const [titel, setTitel] = useState(p.dokument.titel);
  const [sicht, setSicht] = useState<Sicht>({ t0: 0, ppt: 0.01, y: 0 });
  const [breite, setBreite] = useState(800);
  const [hoehe, setHoehe] = useState(500);
  const [werkzeug, setWerkzeug] = useState<Werkzeug>('auswahl');
  const [ansicht, setAnsicht] = useState<'strahl' | 'kalender'>('strahl');
  const [auswahl, setAuswahl] = useState<string | null>(null);
  const [einstellungen, setEinstellungen] = useState(false);
  const [kartenWahl, setKartenWahl] = useState(false);
  const [kalMonat, setKalMonat] = useState<{ j: number; m: number } | null>(null);
  const flaeche = useRef<HTMLDivElement>(null);
  const zug = useRef<Zug | null>(null);

  const k = daten.kalender;
  const tpj = tageProJahr(k);
  const g = k.genauigkeit;

  // ---------- Speichern (automatisch, kurz nach der letzten Änderung) ----------
  const status = useAutoSpeichern(p.dokument, titel, daten, p.onSpeichern);

  // ---------- Größe der Fläche ----------
  useLayoutEffect(() => {
    const el = flaeche.current;
    if (!el) return;
    const messen = () => {
      setBreite(el.clientWidth || 800);
      setHoehe(el.clientHeight || 500);
    };
    messen();
    const ro = new ResizeObserver(messen);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ansicht]);

  // ---------- Grenzen ----------
  const grenzen = useMemo(() => {
    let a = k.bereich.von * tpj;
    let b = (k.bereich.bis + 1) * tpj;
    for (const e of daten.eintraege) {
      a = Math.min(a, tagVon(k, e.start));
      b = Math.max(b, tagNach(k, e.ende ?? e.start));
    }
    return { a, b: Math.max(b, a + 1) };
  }, [daten.eintraege, k, tpj]);

  const maxPpt = g === 'tag' ? 120 : g === 'monat' ? 700 / (tpj / k.monate.length) : 1600 / tpj;
  const minPpt = Math.min(maxPpt, breite / ((grenzen.b - grenzen.a) * 4));
  const begrenze = useCallback(
    (s: Sicht): Sicht => {
      const ppt = Math.min(maxPpt, Math.max(minPpt, s.ppt));
      const sichtbar = breite / ppt;
      const t0 = Math.min(grenzen.b - sichtbar * 0.2, Math.max(grenzen.a - sichtbar * 0.8, s.t0));
      const minY = Math.min(0, hoehe - ACHSE - 110 - daten.spuren.length * SPUR_H);
      return { ppt, t0, y: Math.min(0, Math.max(minY, s.y)) };
    },
    [maxPpt, minPpt, breite, hoehe, grenzen, daten.spuren.length],
  );

  const einpassen = useCallback(() => {
    const w = flaeche.current?.clientWidth || breite;
    let a = Infinity;
    let b = -Infinity;
    for (const e of daten.eintraege) {
      a = Math.min(a, tagVon(k, e.start));
      b = Math.max(b, tagNach(k, e.ende ?? e.start));
    }
    if (!isFinite(a)) {
      a = k.bereich.von * tpj;
      b = (k.bereich.bis + 1) * tpj;
    }
    if (b - a < einheitTage(k, g) * 3) {
      const mitte = (a + b) / 2;
      a = mitte - einheitTage(k, g) * 5;
      b = mitte + einheitTage(k, g) * 5;
    }
    // rechts mehr Platz für die Beschriftung von Ereignissen
    const ppt = Math.min(maxPpt, Math.max(40, w - 300) / (b - a));
    const rest = w / ppt - (b - a);
    setSicht({ ppt, t0: a - Math.min(rest / 2, 80 / ppt), y: 0 });
  }, [daten.eintraege, k, tpj, g, maxPpt, breite]);

  // Ref, damit verzögerte Aufrufe die neuesten Einträge sehen
  const einpassenRef = useRef(einpassen);
  einpassenRef.current = einpassen;

  useLayoutEffect(() => {
    if (ansicht === 'strahl') einpassen();
    // nur beim Öffnen und beim Wechsel zurück zur Zeitachse
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ansicht]);

  // Bei geänderten Grenzen (z. B. neue Genauigkeit) die Sicht nachziehen
  useEffect(() => setSicht((s) => begrenze(s)), [begrenze]);

  const xVon = (tag: number) => (tag - sicht.t0) * sicht.ppt;
  const tagBei = (clientX: number) => {
    const r = flaeche.current!.getBoundingClientRect();
    return sicht.t0 + (clientX - r.left) / sicht.ppt;
  };

  const zoom = (faktor: number, cx?: number) => {
    const r = flaeche.current!.getBoundingClientRect();
    const mx = (cx ?? r.left + r.width / 2) - r.left;
    setSicht((s) => {
      const ppt = Math.min(maxPpt, Math.max(minPpt, s.ppt * faktor));
      const tag = s.t0 + mx / s.ppt;
      return begrenze({ ...s, ppt, t0: tag - mx / ppt });
    });
  };

  useEffect(() => {
    const el = flaeche.current;
    if (!el) return;
    const rad = (e: WheelEvent) => {
      e.preventDefault();
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) setSicht((s) => begrenze({ ...s, t0: s.t0 + e.deltaX / s.ppt }));
      else if (e.shiftKey) setSicht((s) => begrenze({ ...s, t0: s.t0 + e.deltaY / s.ppt }));
      else zoom(Math.exp(-e.deltaY * 0.0015), e.clientX);
    };
    el.addEventListener('wheel', rad, { passive: false });
    return () => el.removeEventListener('wheel', rad);
  });

  // ---------- Bearbeiten ----------
  const eintragAendern = useCallback(
    (id: string, a: Partial<Eintrag>) => setDaten((d) => ({ ...d, eintraege: d.eintraege.map((e) => (e.id === id ? { ...e, ...a } : e)) })),
    [],
  );

  const ausgewaehlt = daten.eintraege.find((e) => e.id === auswahl);

  const neuerEintrag = (art: EintragArt, start?: Datum, spur?: string) => {
    const mitteTag = sicht.t0 + breite / 2 / sicht.ppt;
    const s = start ?? kuerzen(datumVon(k, mitteTag), g);
    const e: Eintrag = {
      id: neueId(),
      art,
      titel: art === 'ereignis' ? 'Neues Ereignis' : 'Neuer Zeitraum',
      start: s,
      farbe: art === 'ereignis' ? FARBEN[0] : FARBEN[(daten.eintraege.length + 1) % FARBEN.length],
      spur: spur ?? ausgewaehlt?.spur ?? daten.spuren[0].id,
    };
    if (art === 'zeitraum') {
      const n = Math.max(1, Math.round(breite / 5 / sicht.ppt / einheitTage(k, g)));
      e.ende = verschieben(k, s, g, start ? 0 : n);
    }
    setDaten((d) => ({ ...d, eintraege: [...d.eintraege, e] }));
    setAuswahl(e.id);
    setWerkzeug('auswahl');
  };

  const entfernen = useCallback(() => {
    if (!auswahl) return;
    setDaten((d) => ({ ...d, eintraege: d.eintraege.filter((e) => e.id !== auswahl) }));
    setAuswahl(null);
  }, [auswahl]);

  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select') || einstellungen || kartenWahl) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        entfernen();
      } else if (e.key === 'Escape') {
        setAuswahl(null);
        setWerkzeug('auswahl');
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const aktion = { v: () => setWerkzeug('auswahl'), h: () => setWerkzeug('hand') }[e.key];
        if (aktion) {
          e.preventDefault();
          aktion();
        }
      }
    };
    window.addEventListener('keydown', taste);
    return () => window.removeEventListener('keydown', taste);
  }, [entfernen, einstellungen, kartenWahl]);

  // ---------- Zeiger ----------
  const flaecheDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.button !== 1) return;
    // Knöpfe auf der Fläche (z. B. „Erstes Ereignis“) sonst ohne Klick, weil die Fläche den Zeiger fängt
    if ((e.target as HTMLElement).closest('button, input, .zs-leer')) return;
    flaeche.current!.setPointerCapture(e.pointerId);
    zug.current = { art: 'pan', sx: e.clientX, sy: e.clientY, t0: sicht.t0, y0: sicht.y };
    setAuswahl(null);
  };

  const eintragDown = (ev: RPointerEvent, e: Eintrag, modus: 'ganz' | 'ende') => {
    ev.stopPropagation();
    if (werkzeug === 'hand' || ev.button !== 0) return flaecheDown(ev as unknown as RPointerEvent<HTMLDivElement>);
    setAuswahl(e.id);
    flaeche.current!.setPointerCapture(ev.pointerId);
    zug.current = {
      art: 'eintrag',
      id: e.id,
      modus,
      sx: ev.clientX,
      sy: ev.clientY,
      start: e.start,
      ende: e.ende,
      spur: Math.max(0, daten.spuren.findIndex((s) => s.id === e.spur)),
      bewegt: false,
    };
  };

  const bewegen = (ev: RPointerEvent) => {
    const z = zug.current;
    if (!z) return;
    if (z.art === 'pan') {
      setSicht((s) => begrenze({ ...s, t0: z.t0 - (ev.clientX - z.sx) / s.ppt, y: z.y0 + ev.clientY - z.sy }));
      return;
    }
    if (!z.bewegt && Math.hypot(ev.clientX - z.sx, ev.clientY - z.sy) < 4) return;
    z.bewegt = true;
    const bezug = z.modus === 'ende' && z.ende ? z.ende : z.start;
    const einheit = genauigkeitVon(bezug);
    const n = Math.round((ev.clientX - z.sx) / sicht.ppt / einheitTage(k, einheit));
    if (z.modus === 'ende' && z.ende) {
      let ende = verschieben(k, z.ende, einheit, n);
      if (tagVon(k, ende) < tagVon(k, z.start)) ende = { ...z.start };
      eintragAendern(z.id, { ende });
    } else {
      const spurIdx = Math.min(daten.spuren.length - 1, Math.max(0, z.spur + Math.round((ev.clientY - z.sy) / SPUR_H)));
      eintragAendern(z.id, {
        start: verschieben(k, z.start, einheit, n),
        ende: z.ende ? verschieben(k, z.ende, einheit, n) : undefined,
        spur: daten.spuren[spurIdx].id,
      });
    }
  };
  const loslassen = () => (zug.current = null);

  const doppelklick = (ev: RMouseEvent<HTMLDivElement>) => {
    if ((ev.target as HTMLElement).closest('.zs-eintrag, .zs-achse')) return;
    const r = flaeche.current!.getBoundingClientRect();
    const idx = Math.floor((ev.clientY - r.top - ACHSE - sicht.y) / SPUR_H);
    if (idx < 0 || idx >= daten.spuren.length) return;
    neuerEintrag('ereignis', kuerzen(datumVon(k, tagBei(ev.clientX)), g), daten.spuren[idx].id);
  };

  // ---------- Darstellung ----------
  const t1 = sicht.t0 + breite / sicht.ppt;
  const achsenStriche = useMemo(() => (ansicht === 'strahl' ? striche(k, sicht.t0, t1, sicht.ppt) : []), [k, sicht.t0, t1, sicht.ppt, ansicht]);
  const zeitalter = zeitalterSortiert(k);
  const spurHoehe = daten.spuren.length * SPUR_H;
  const kartenTitel = useMemo(() => p.cards.map((c) => c.meta.titel).sort((a, b) => a.localeCompare(b, 'de')), [p.cards]);
  const verknuepft = useMemo(() => new Set(daten.eintraege.map((e) => e.karte).filter(Boolean) as string[]), [daten.eintraege]);
  // Dicht liegende Ereignisse derselben Spur: Beschriftung bis zum nächsten Ereignis kürzen (voll bei Hover/Auswahl)
  const abstaende = nachbarAbstaende(
    daten.eintraege.filter((e) => e.art !== 'zeitraum').map((e) => ({ id: e.id, spur: e.spur, x: xVon(tagVon(k, e.start)) })),
  );

  const eintragZeichnen = (e: Eintrag) => {
    const spurIdx = daten.spuren.findIndex((s) => s.id === e.spur);
    if (spurIdx < 0) return null;
    const x1 = xVon(tagVon(k, e.start));
    const x2 = xVon(tagNach(k, e.art === 'zeitraum' && e.ende ? e.ende : e.start));
    if (x2 < -400 || x1 > breite + 50) return null;
    const gewaehlt = e.id === auswahl;
    const karte = e.karte ? p.resolve(e.karte) : undefined;
    const name = e.titel || e.karte || 'Ohne Titel';
    const hinweis = `${name}\n${eintragZeitText(k, e)}${e.karte ? `\nKarte: ${e.karte}${karte ? ' (Doppelklick öffnet)' : ' (fehlt)'}` : ''}`;
    const oeffnen = () => e.karte && p.onKarteOeffnen(e.karte);
    if (e.art === 'zeitraum') {
      const breiteBalken = Math.max(6, x2 - x1);
      return (
        <div
          key={e.id}
          className={'zs-eintrag zs-zeitraum' + (gewaehlt ? ' gewaehlt' : '')}
          style={{ left: x1, width: breiteBalken, top: spurIdx * SPUR_H + 42, background: e.farbe }}
          title={hinweis}
          onPointerDown={(ev) => eintragDown(ev, e, 'ganz')}
          onDoubleClick={oeffnen}
        >
          <span className="zs-balken-text" style={{ paddingLeft: Math.max(0, -x1) + 6 }}>
            {e.karte && '🔗 '}
            {name}
          </span>
          <span className="zs-griff" onPointerDown={(ev) => eintragDown(ev, e, 'ende')} title="Ende ziehen" />
        </div>
      );
    }
    // Platz bis zur Raute des rechten Nachbarn (4 px Luft); unter ~70 px (Raute + wenige Buchstaben) bleibt nur die Raute stehen
    const platz = Math.min(260, (abstaende.get(e.id)?.rechts ?? Infinity) - 4);
    return (
      <div
        key={e.id}
        className={'zs-eintrag zs-ereignis' + (gewaehlt ? ' gewaehlt' : '') + (platz < 70 ? ' eng' : '')}
        style={{ left: x1 - 7, top: spurIdx * SPUR_H + 8, ['--farbe' as string]: e.farbe, ['--platz' as string]: `${Math.max(14, platz)}px` }}
        title={hinweis}
        onPointerDown={(ev) => eintragDown(ev, e, 'ganz')}
        onDoubleClick={oeffnen}
      >
        <span className="zs-raute" />
        <span className="zs-ereignis-text">
          <b>
            {e.karte && '🔗 '}
            {name}
          </b>
          <small>{datumText(k, e.start)}</small>
        </span>
      </div>
    );
  };

  const startMonat = () => {
    const e = ausgewaehlt ?? [...daten.eintraege].sort((a, b) => tagVon(k, a.start) - tagVon(k, b.start))[0];
    const d = e ? e.start : datumVon(k, sicht.t0 + breite / 2 / sicht.ppt);
    return { j: d.j, m: d.m ?? 1 };
  };

  return (
    <div className="werkzeug zs-werkzeug">
      <div className="werkzeug-kopf">
        <span className="typ-badge">⏳ Zeitstrahl</span>
        <input className="werkzeug-titel" value={titel} onChange={(e) => setTitel(e.target.value)} />
        <span className={'speicher-status ' + status}>
          {status === 'gespeichert' ? '✓ gespeichert' : status === 'speichert' ? 'speichert …' : '● ungespeichert'}
        </span>
        <span className="zs-umschalter">
          <button className={ansicht === 'strahl' ? 'aktiv' : ''} onClick={() => setAnsicht('strahl')}>
            Zeitachse
          </button>
          <button
            className={ansicht === 'kalender' ? 'aktiv' : ''}
            onClick={() => {
              if (ansicht !== 'kalender') setKalMonat(startMonat());
              setAnsicht('kalender');
            }}
          >
            Kalender
          </button>
        </span>
        <button onClick={() => setEinstellungen(true)} title="Einstellungen: Kalender, Zeitalter, Monde, Bänder und Spuren">
          ⚙️
        </button>
        <button className="gefahr" onClick={p.onLoeschen} title="Zeitstrahl in den Papierkorb">
          🗑️
        </button>
      </div>

      <div className="werkzeug-rumpf">
        {ansicht === 'strahl' ? (
          <div
            ref={flaeche}
            className={'zs-flaeche werkzeug-' + werkzeug}
            onPointerDown={flaecheDown}
            onPointerMove={bewegen}
            onPointerUp={loslassen}
            onPointerCancel={loslassen}
            onDoubleClick={doppelklick}
          >
            {/* Gitterlinien, Bänder und Spuren */}
            <div className="zs-spuren" style={{ top: ACHSE + sicht.y, height: spurHoehe }}>
              {daten.spuren.map((s, i) => (
                <div key={s.id} className={'zs-spur' + (i % 2 ? ' ungerade' : '')} style={{ top: i * SPUR_H, height: SPUR_H }} />
              ))}
              {achsenStriche.map((s) => (
                <div key={s.tag} className={'zs-gitter' + (s.gross ? ' gross' : '')} style={{ left: xVon(s.tag) }} />
              ))}
              {daten.baender.map((b) => {
                const x1 = xVon(tagVon(k, b.von));
                const x2 = xVon(tagNach(k, b.bis));
                if (x2 < 0 || x1 > breite) return null;
                return (
                  <div
                    key={b.id}
                    className="zs-band"
                    style={{ left: x1, width: Math.max(2, x2 - x1), ['--farbe' as string]: b.farbe }}
                    title={`${b.name}: ${datumText(k, b.von)} – ${datumText(k, b.bis)}`}
                  >
                    <span style={{ paddingLeft: Math.max(0, -x1) + 4 }}>{b.name}</span>
                  </div>
                );
              })}
              {daten.eintraege.map(eintragZeichnen)}
              {daten.spuren.map((s, i) => (
                <div key={s.id} className="zs-spur-name" style={{ top: i * SPUR_H + SPUR_H - 20 }}>
                  {s.name}
                </div>
              ))}
            </div>

            {/* Achse mit Zeitaltern */}
            <div className="zs-achse" style={{ height: ACHSE }}>
              {zeitalter.map((z, i) => {
                const x1 = xVon(z.beginn * tpj);
                const ende = zeitalter[i + 1] ? zeitalter[i + 1].beginn * tpj : Math.max(grenzen.b, t1, (z.beginn + 1) * tpj);
                const x2 = xVon(ende);
                if (x2 < 0 || x1 > breite) return null;
                return (
                  <div key={z.id} className="zs-zeitalter" style={{ left: x1, width: x2 - x1, background: z.farbe }} title={`${z.name} (ab ${z.beginn})`}>
                    <span style={{ paddingLeft: Math.max(0, -x1) + 6 }}>
                      {z.name}
                      {z.kuerzel ? ` · ${z.kuerzel}` : ''}
                    </span>
                  </div>
                );
              })}
              {achsenStriche.map((s) => (
                <div key={s.tag} className={'zs-strich' + (s.gross ? ' gross' : '')} style={{ left: xVon(s.tag) }}>
                  <span>{s.text}</span>
                </div>
              ))}
            </div>

            {daten.eintraege.length === 0 && (
              <div className="baum-leer zs-leer">
                <button className="primaer" onClick={() => neuerEintrag('ereignis')}>
                  + Erstes Ereignis
                </button>
                <p className="leise">Oder doppelt in eine Spur klicken · Karten mit Datum über 📇 übernehmen.</p>
              </div>
            )}
          </div>
        ) : (
          <div className={'zs-kalender-rahmen' + (ausgewaehlt ? ' mit-panel' : '')}>
            <ZeitstrahlKalender
              daten={daten}
              monat={kalMonat ?? startMonat()}
              onMonat={setKalMonat}
              auswahlId={auswahl ?? undefined}
              onAuswahl={setAuswahl}
              onNeu={(d) => neuerEintrag('ereignis', d)}
              onKarteOeffnen={p.onKarteOeffnen}
            />
          </div>
        )}

        <div className="baum-werkzeuge">
          {ansicht === 'strahl' && (
            <>
              <button className={werkzeug === 'auswahl' ? 'aktiv' : ''} onClick={() => setWerkzeug('auswahl')} title="Auswählen und Einträge ziehen (V)">
                ↖
              </button>
              <button className={werkzeug === 'hand' ? 'aktiv' : ''} onClick={() => setWerkzeug('hand')} title="Ansicht verschieben (H)">
                ✋
              </button>
              <span className="trenner" />
            </>
          )}
          <button onClick={() => neuerEintrag('ereignis')} title="Ereignis (Zeitpunkt) hinzufügen">
            ◆ Ereignis
          </button>
          <button onClick={() => neuerEintrag('zeitraum')} title="Zeitraum (Epoche) hinzufügen">
            ▬ Zeitraum
          </button>
          <button onClick={() => setKartenWahl(true)} title="Karten mit Datum übernehmen">
            📇
          </button>
          {ansicht === 'strahl' && (
            <>
              <span className="trenner" />
              <button onClick={() => zoom(1 / 1.4)} title="Verkleinern">
                −
              </button>
              <span className="zoom-wert" title="Sichtbarer Zeitraum">
                {zeitspanneText(breite / sicht.ppt, k)}
              </span>
              <button onClick={() => zoom(1.4)} title="Vergrößern">
                +
              </button>
              <button onClick={einpassen} title="Alles zeigen">
                ⛶
              </button>
            </>
          )}
        </div>

        {ausgewaehlt && (
          <aside className="baum-panel zs-panel">
            <h3>{ausgewaehlt.art === 'ereignis' ? 'Ereignis' : 'Zeitraum'}</h3>
            <label>
              Titel
              <input value={ausgewaehlt.titel} onChange={(e) => eintragAendern(ausgewaehlt.id, { titel: e.target.value })} />
            </label>
            <label>
              Art
              <select
                value={ausgewaehlt.art}
                onChange={(e) => {
                  const art = e.target.value as EintragArt;
                  eintragAendern(ausgewaehlt.id, {
                    art,
                    ende: art === 'zeitraum' ? ausgewaehlt.ende ?? verschieben(k, ausgewaehlt.start, genauigkeitVon(ausgewaehlt.start), 1) : undefined,
                  });
                }}
              >
                <option value="ereignis">Ereignis (Zeitpunkt)</option>
                <option value="zeitraum">Zeitraum (Epoche)</option>
              </select>
            </label>
            <label>
              {ausgewaehlt.art === 'zeitraum' ? 'Beginn' : 'Zeitpunkt'}
              <DatumEingabe
                kalender={k}
                wert={ausgewaehlt.start}
                onChange={(start) => {
                  const ende = ausgewaehlt.ende && tagVon(k, ausgewaehlt.ende) < tagVon(k, start) ? start : ausgewaehlt.ende;
                  eintragAendern(ausgewaehlt.id, { start, ende });
                }}
              />
            </label>
            {ausgewaehlt.art === 'zeitraum' && ausgewaehlt.ende && (
              <label>
                Ende (einschließlich)
                <DatumEingabe kalender={k} wert={ausgewaehlt.ende} onChange={(ende) => eintragAendern(ausgewaehlt.id, { ende })} />
              </label>
            )}
            <TagesInfo kalender={k} datum={ausgewaehlt.start} />
            <label>
              Spur
              <select value={ausgewaehlt.spur} onChange={(e) => eintragAendern(ausgewaehlt.id, { spur: e.target.value })}>
                {daten.spuren.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="farbwahl">
              {FARBEN.map((f) => (
                <button key={f} style={{ background: f }} className={ausgewaehlt.farbe === f ? 'aktiv' : ''} onClick={() => eintragAendern(ausgewaehlt.id, { farbe: f })} />
              ))}
              <input type="color" value={ausgewaehlt.farbe} onChange={(e) => eintragAendern(ausgewaehlt.id, { farbe: e.target.value })} title="Eigene Farbe" />
            </div>
            <label>
              Karte
              <input
                list="zs-karten"
                value={ausgewaehlt.karte ?? ''}
                placeholder="Mit Karte verknüpfen …"
                onChange={(e) => eintragAendern(ausgewaehlt.id, { karte: e.target.value || undefined })}
              />
            </label>
            <datalist id="zs-karten">
              {kartenTitel.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
            {ausgewaehlt.karte && (
              <button onClick={() => p.onKarteOeffnen(ausgewaehlt.karte!)}>{p.resolve(ausgewaehlt.karte) ? 'Karte öffnen' : 'Karte anlegen'}</button>
            )}
            <label>
              Beschreibung
              <textarea
                rows={4}
                value={ausgewaehlt.beschreibung ?? ''}
                onChange={(e) => eintragAendern(ausgewaehlt.id, { beschreibung: e.target.value || undefined })}
              />
            </label>
            <button className="gefahr" onClick={entfernen}>
              Entfernen <small>(Entf)</small>
            </button>
          </aside>
        )}
      </div>

      {einstellungen && (
        <ZeitstrahlEinstellungen
          start={{ kalender: daten.kalender, spuren: daten.spuren, baender: daten.baender }}
          onFertig={(w) => {
            setDaten((d) => {
              const ids = new Set(w.spuren.map((s) => s.id));
              return {
                ...w,
                eintraege: d.eintraege.map((e) => (ids.has(e.spur) ? e : { ...e, spur: w.spuren[0].id })),
              };
            });
            setEinstellungen(false);
          }}
          onSchliessen={() => setEinstellungen(false)}
        />
      )}

      {kartenWahl && (
        <KartenUebernehmen
          kalender={k}
          cards={p.cards}
          vorhanden={verknuepft}
          onUebernehmen={(liste) => {
            const spur = ausgewaehlt?.spur ?? daten.spuren[0].id;
            const neu: Eintrag[] = liste.map((v) => ({
              id: neueId(),
              art: v.ende ? 'zeitraum' : 'ereignis',
              titel: v.card.meta.titel,
              karte: v.card.meta.titel,
              start: v.start,
              ende: v.ende,
              farbe: v.ende ? FARBEN[1] : FARBEN[0],
              spur,
            }));
            setDaten((d) => ({ ...d, eintraege: [...d.eintraege, ...neu] }));
            if (liste.length > 1) {
              setKartenWahl(false);
              if (ansicht === 'strahl') setTimeout(() => einpassenRef.current(), 0);
            }
          }}
          onSchliessen={() => {
            setKartenWahl(false);
            if (ansicht === 'strahl') setTimeout(() => einpassenRef.current(), 0);
          }}
        />
      )}
    </div>
  );
}

function TagesInfo({ kalender: k, datum }: { kalender: Kalender; datum: Datum }) {
  if (!datum.t || (!k.wochentage.length && !k.monde.length)) return null;
  const tag = tagVon(k, datum);
  return (
    <p className="leise zs-tagesinfo">
      {wochentag(k, tag)}
      {k.monde.map((m) => ` · ${m.name}: ${mondPhasenName(mondPhase(m, tag))}`)}
    </p>
  );
}

function zeitspanneText(tage: number, k: Kalender) {
  const tpj = tageProJahr(k);
  if (tage >= tpj * 2) {
    const j = tage / tpj;
    return `${j >= 100 ? Math.round(j).toLocaleString('de') : j.toFixed(j < 10 ? 1 : 0)} J.`;
  }
  const mt = tpj / k.monate.length;
  if (tage >= mt * 2) return `${(tage / mt).toFixed(0)} Mon.`;
  return `${Math.round(tage)} Tage`;
}
