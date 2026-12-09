// Monatsansicht im eigenen Kalender des Zeitstrahls.
import type { Datum, Eintrag, ZeitstrahlDaten } from '../zeitstrahl';
import { datumText, jahrText, mondPhase, mondPhasenName, mondSymbol, monatsName, tagNach, tagVon, verschieben, wochentag } from '../zeitstrahl';
import { DatumEingabe } from './ZeitstrahlTeile';

interface Props {
  daten: ZeitstrahlDaten;
  monat: { j: number; m: number };
  onMonat: (m: { j: number; m: number }) => void;
  auswahlId?: string;
  onAuswahl: (id: string) => void;
  onNeu: (d: Datum) => void;
  onKarteOeffnen: (name: string) => void;
}

export default function ZeitstrahlKalender({ daten, monat, onMonat, auswahlId, onAuswahl, onNeu, onKarteOeffnen }: Props) {
  const k = daten.kalender;
  const m = Math.min(Math.max(1, monat.m), k.monate.length);
  const erster = tagVon(k, { j: monat.j, m, t: 1 });
  const anzahl = k.monate[m - 1].tage;
  const nach = erster + anzahl;
  const spalten = Math.max(1, k.wochentage.length);
  const versatz = k.wochentage.length ? (((erster + k.wochenVersatz) % spalten) + spalten) % spalten : 0;

  const bereich = (e: Eintrag) => [tagVon(k, e.start), tagNach(k, e.art === 'zeitraum' && e.ende ? e.ende : e.start)] as const;
  const imMonat = daten.eintraege.filter((e) => {
    const [a, b] = bereich(e);
    return a < nach && b > erster;
  });
  /** Einträge mit Tagesangabe, die an genau einem Tag stehen */
  const tagesEreignisse = imMonat.filter((e) => e.art === 'ereignis' && e.start.t);
  const zeitraeume = imMonat.filter((e) => e.art === 'zeitraum' && e.start.t && e.ende?.t);
  /** Einträge ohne Tagesgenauigkeit oder Zeiträume über den ganzen Monat */
  const ungenau = imMonat.filter((e) => !tagesEreignisse.includes(e) && !zeitraeume.includes(e));

  const wechsel = (n: number) => {
    const d = verschieben(k, { j: monat.j, m }, 'monat', n);
    onMonat({ j: d.j, m: d.m ?? 1 });
  };

  const eintragKnopf = (e: Eintrag, zusatz = '') => (
    <button
      key={e.id}
      className={'zs-kal-eintrag' + (e.art === 'zeitraum' ? ' zeitraum' : '') + (e.id === auswahlId ? ' gewaehlt' : '')}
      style={{ ['--farbe' as string]: e.farbe }}
      onClick={(ev) => {
        ev.stopPropagation();
        onAuswahl(e.id);
      }}
      onDoubleClick={(ev) => {
        ev.stopPropagation();
        if (e.karte) onKarteOeffnen(e.karte);
      }}
      title={`${e.titel}${e.karte ? ' · Karte: ' + e.karte : ''}`}
    >
      {e.titel || e.karte || 'Ohne Titel'}
      {zusatz}
    </button>
  );

  const zellen = [];
  for (let i = 0; i < versatz; i++) zellen.push(<div key={'l' + i} className="zs-kal-tag zs-kal-leer" />);
  for (let t = 1; t <= anzahl; t++) {
    const tag = erster + t - 1;
    const heute = tagesEreignisse.filter((e) => e.start.t === t);
    const laufend = zeitraeume.filter((e) => {
      const [a, b] = bereich(e);
      return a <= tag && tag < b;
    });
    zellen.push(
      <div key={t} className="zs-kal-tag" onDoubleClick={() => onNeu({ j: monat.j, m, t })} title={`${wochentag(k, tag)}, ${datumText(k, { j: monat.j, m, t })} – Doppelklick: neues Ereignis`}>
        <div className="zs-kal-kopf">
          <b>{t}</b>
          <span className="zs-monde">
            {k.monde.map((mo) => {
              const ph = mondPhase(mo, tag);
              return (
                <span key={mo.id} title={`${mo.name}: ${mondPhasenName(ph)}`} style={{ color: mo.farbe }}>
                  {mondSymbol(ph)}
                </span>
              );
            })}
          </span>
        </div>
        {laufend.map((e) => {
          const [a] = bereich(e);
          return eintragKnopf(e, a === tag || t === 1 ? '' : ' ›');
        })}
        {heute.map((e) => eintragKnopf(e))}
      </div>,
    );
  }

  return (
    <div className="zs-kalender">
      <div className="zs-kal-leiste">
        <button onClick={() => wechsel(-k.monate.length)} title="Ein Jahr zurück">
          «
        </button>
        <button onClick={() => wechsel(-1)} title="Vorheriger Monat">
          ‹
        </button>
        <h2>
          {monatsName(k, m)} {jahrText(k, monat.j)}
        </h2>
        <button onClick={() => wechsel(1)} title="Nächster Monat">
          ›
        </button>
        <button onClick={() => wechsel(k.monate.length)} title="Ein Jahr vor">
          »
        </button>
        <span className="leise">Springen zu</span>
        <DatumEingabe kalender={k} genauigkeit="monat" wert={{ j: monat.j, m }} onChange={(d) => onMonat({ j: d.j, m: d.m ?? 1 })} />
      </div>
      {ungenau.length > 0 && (
        <div className="zs-kal-ungenau">
          <span className="leise">In diesem Zeitraum:</span>
          {ungenau.map((e) => eintragKnopf(e, ` · ${datumText(k, e.start)}${e.art === 'zeitraum' && e.ende ? ' – ' + datumText(k, e.ende) : ''}`))}
        </div>
      )}
      <div className="zs-kal-raster" style={{ gridTemplateColumns: `repeat(${spalten}, minmax(0, 1fr))` }}>
        {k.wochentage.map((w, i) => (
          <div key={i} className="zs-kal-wochentag">
            {w}
          </div>
        ))}
        {zellen}
      </div>
    </div>
  );
}
