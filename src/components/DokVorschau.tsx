// Schreibgeschützte Vorschau eines Werkzeug-Dokuments für Blöcke in Karten ({{dok:…}}).
// Bearbeitet wird immer im Werkzeug selbst – so gibt es nie zwei Stände desselben Dokuments.
// Reines SVG/HTML ohne Effekte, damit es auch im statischen Wiki-Export funktioniert.
import { Fragment, useId, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import type { Dokument } from '../types';
import { baumDaten, KNOTEN_GROESSE, knotenName, STRICH } from '../baum';
import type { BeziehungsArt, Blatt } from '../baum';
import { bildkartenDaten, markierungName as markierungNameRoh, zonenMitte } from '../bildkarte';
import { leinwandDaten, farbeVon, NOTIZ_FARBEN, pfeilPunkte, stiftPfad, umriss } from '../leinwand';
import type { Objekt } from '../leinwand';
import { dekodieren, glatterPfad, karteDaten, schwerpunkt, ZELLE } from '../kartenmaler';
import { belegt, bruecken, verlaeufe } from '../kartenlinien';
import { fernBreite } from '../linienstil';
import { useGrafikStufe } from '../grafik';
import { gelaendeFormen } from '../kartenstil';
import { BrueckenSvg } from './Bruecken';
import { GruppeZeichen } from './Gruppenmarker';
import { markerDaten } from '../gruppenmarker';
import type { GruppenMarker } from '../gruppenmarker';
import { GelaendeSvg, PinGrafik } from './KartenstilSvg';
import { LinienSvg } from './LinienSvg';
import { GefechtsSvgInhalt } from './GefechtsSvg';
import { gefechtsDaten, kartenPixel } from '../gefechtskarte';
import { eintragZeitText, jahrText, nachbarAbstaende, tageProJahr, tagNach, tagVon, zeitstrahlDaten } from '../zeitstrahl';
import { notizenDaten } from './Notizen';
import { ATTRIBUTE, bogenWerte, charakterbogen, mitVorzeichen, wertblock } from '../dnd5e';
import { WertblockAnsicht } from './Wertblock5e';
import { tabelleBereiche, tabellenDaten, wegText } from '../zufall.mjs';
import type { TabellenErgebnis } from '../zufall.mjs';
import { tabelleAnfordern } from '../wuerfel';
import { MUENZEN, MUENZ_NAME, gewichtText, gruppeDaten, kpText, muenzText, summen, wertKp } from '../gruppe.mjs';
import { useContext } from 'react';
import { KartenKontext } from '../kartenKontext';
import { QUEST_FELDER, questboardDaten, questsFuerBrett, questText, questVerweise } from '../quests.mjs';
import { istVerborgen } from '../sichtbarkeit.mjs';
import { Fortschritt, STATUS_ICON } from './QuestTeil';

export interface VorschauProps {
  dok: Dokument;
  bildUrl: (datei: string) => string;
  /** Anzeigename einer verknüpften Karte; null = nicht zeigen (z. B. vor dem Wiki verborgen) */
  name?: (karte: string) => string | null;
  /** Verschachtelte Karten (N6, Spieltisch): Doppelklick auf Pin/Zone/Region mit freigegebenem Ziel */
  ziel?: { offen: (id: string) => boolean; oeffnen: (id: string, e: ReactMouseEvent) => void };
}

/** Ereignisse und Hinweis für eine Markierung, die in eine andere Karte führt */
function zielAttr(ziel: VorschauProps['ziel'], m: { ziel?: string }) {
  if (!ziel || !m.ziel || !ziel.offen(m.ziel)) return {};
  const id = m.ziel;
  return {
    className: 'vk-ziel',
    onDoubleClick: (e: ReactMouseEvent) => {
      e.stopPropagation();
      ziel.oeffnen(id, e);
    },
  };
}
const zielTitel = (ziel: VorschauProps['ziel'], m: { ziel?: string }) =>
  ziel && m.ziel && ziel.offen(m.ziel) ? <title>Doppelklick: hineingehen</title> : null;

const RAND = 24;
type Box = { x1: number; y1: number; x2: number; y2: number };
const leereBox = (): Box => ({ x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity });
const dazu = (b: Box, x: number, y: number, w = 0, h = 0) => {
  b.x1 = Math.min(b.x1, x);
  b.y1 = Math.min(b.y1, y);
  b.x2 = Math.max(b.x2, x + w);
  b.y2 = Math.max(b.y2, y + h);
};
const viewBox = (b: Box, rand = RAND) =>
  `${b.x1 - rand} ${b.y1 - rand} ${Math.max(1, b.x2 - b.x1) + 2 * rand} ${Math.max(1, b.y2 - b.y1) + 2 * rand}`;

function Leer({ children }: { children: ReactNode }) {
  return <div className="blk-leer">{children}</div>;
}

function Flaeche({ box, children, rand }: { box: Box; children: ReactNode; rand?: number }) {
  return (
    <svg className="blk-svg" viewBox={viewBox(box, rand)} preserveAspectRatio="xMidYMid meet" role="img">
      {children}
    </svg>
  );
}

// ---------------------------------------------------------------- Beziehungsbaum

// Mehrere Blätter: Reiter aus Radio-Knöpfen + CSS, damit die Auswahl auch im statischen Export ohne JavaScript geht.
function BaumVorschau({ dok, name }: VorschauProps) {
  const d = baumDaten(dok.daten);
  const gruppe = 'blk-blatt-' + useId().replace(/[^a-zA-Z0-9]/g, '');
  if (!d.blaetter.some((b) => b.knoten.length)) return <Leer>Noch keine Personen im Beziehungsbaum.</Leer>;
  const arten = new Map(d.arten.map((a) => [a.id, a]));
  if (d.blaetter.length === 1) return <BlattBild blatt={d.blaetter[0]} arten={arten} name={name} />;
  const start = Math.max(0, d.blaetter.findIndex((b) => b.knoten.length));
  return (
    <div className="blk-blaetter">
      {d.blaetter.map((b, i) => (
        <Fragment key={b.id}>
          <input type="radio" name={gruppe} id={`${gruppe}-${i}`} defaultChecked={i === start} />
          <label htmlFor={`${gruppe}-${i}`}>
            {b.name || `Blatt ${i + 1}`} <small>{b.knoten.length}</small>
          </label>
          <div className="blk-blatt">
            {b.knoten.length ? <BlattBild blatt={b} arten={arten} name={name} /> : <Leer>Auf diesem Blatt stehen noch keine Personen.</Leer>}
          </div>
        </Fragment>
      ))}
    </div>
  );
}

function BlattBild({ blatt, arten, name }: { blatt: Blatt; arten: Map<string, BeziehungsArt>; name?: VorschauProps['name'] }) {
  const knoten = new Map(blatt.knoten.map((k) => [k.id, k]));
  const box = leereBox();
  for (const k of blatt.knoten) {
    const g = KNOTEN_GROESSE[k.art] ?? KNOTEN_GROESSE.person;
    dazu(box, k.x, k.y, g.b, g.h);
  }
  const mitte = (id: string) => {
    const k = knoten.get(id)!;
    const g = KNOTEN_GROESSE[k.art] ?? KNOTEN_GROESSE.person;
    return { x: k.x + g.b / 2, y: k.y + g.h / 2 };
  };
  return (
    <Flaeche box={box}>
      {blatt.kanten
        .filter((k) => knoten.has(k.von) && knoten.has(k.zu))
        .map((k) => {
          const a = mitte(k.von);
          const b = mitte(k.zu);
          const art = arten.get(k.art);
          return (
            <line
              key={k.id}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke={art?.farbe ?? '#8a8f98'}
              strokeWidth={2.5}
              strokeDasharray={art ? STRICH[art.stil] : undefined}
            />
          );
        })}
      {blatt.knoten.map((k) => {
        const g = KNOTEN_GROESSE[k.art] ?? KNOTEN_GROESSE.person;
        const roh = knotenName(k);
        const anzeige = k.karte ? (name ? name(k.karte) : k.karte) ?? '…' : roh;
        if (k.art === 'text')
          return (
            <text key={k.id} x={k.x + g.b / 2} y={k.y + g.h / 2} className="blk-text" textAnchor="middle" dominantBaseline="central" fontSize={16}>
              {k.text || roh}
            </text>
          );
        return (
          <g key={k.id}>
            <rect x={k.x} y={k.y} width={g.b} height={g.h} rx={10} className={k.art === 'notiz' ? 'blk-notiz' : 'blk-knoten'} style={k.farbe ? { stroke: k.farbe } : undefined} />
            <text x={k.x + g.b / 2} y={k.y + (k.art === 'notiz' ? 22 : g.h / 2)} className="blk-text" textAnchor="middle" dominantBaseline="central" fontSize={15} fontWeight={600}>
              {(k.art === 'notiz' ? k.text || anzeige : anzeige).slice(0, 22)}
            </text>
          </g>
        );
      })}
    </Flaeche>
  );
}

// ---------------------------------------------------------------- Zeitstrahl

function ZeitstrahlVorschau({ dok }: VorschauProps) {
  const d = zeitstrahlDaten(dok.daten);
  const k = d.kalender;
  if (!d.eintraege.length) return <Leer>Noch keine Einträge im Zeitstrahl.</Leer>;
  let von = Infinity;
  let bis = -Infinity;
  for (const e of d.eintraege) {
    von = Math.min(von, tagVon(k, e.start));
    bis = Math.max(bis, tagNach(k, e.ende ?? e.start));
  }
  const tpj = tageProJahr(k);
  const spanne = Math.max(tpj, bis - von);
  von -= spanne * 0.04;
  bis += spanne * 0.04;
  const B = 640; // etwa die Breite einer Karte – Schrift bleibt lesbar
  const x = (tag: number) => ((tag - von) / (bis - von)) * B;
  const spuren = d.spuren.filter((s) => d.eintraege.some((e) => e.spur === s.id));
  const ZH = 60;
  const H = spuren.length * ZH + 34;

  // Jahresmarken: etwa 6 runde Schritte
  const jahre = (bis - von) / tpj;
  const roh = jahre / 6;
  const e10 = Math.pow(10, Math.floor(Math.log10(Math.max(roh, 1))));
  const schritt = Math.max(1, [1, 2, 5, 10].map((f) => f * e10).find((s) => s >= roh) ?? 10 * e10);
  const marken: number[] = [];
  for (let j = Math.ceil(von / tpj / schritt) * schritt; j * tpj <= bis; j += schritt) marken.push(j);

  // Beschriftung der Ereignisse: je Spur von links nach rechts, bis zum nächsten Punkt gekürzt.
  // Am rechten Rand steht sie links vom Punkt, ohne die Beschriftung des Vorgängers zu überdecken.
  const ZB = 7; // ungefähre Zeichenbreite bei 12 px
  const ereignisse = d.eintraege.filter((e) => !(e.art === 'zeitraum' && e.ende));
  const abst = nachbarAbstaende(ereignisse.map((e) => ({ id: e.id, spur: e.spur, x: x(tagVon(k, e.start)) })));
  const beschriftung = new Map<string, { text: string; links: boolean }>();
  const belegtBis = new Map<string, number>();
  // Spuren mit Ereignissen: Zeitraum-Balken darunter, damit sie keine Beschriftung verdecken (wie im Werkzeug)
  const mitEreignis = new Set(ereignisse.map((e) => e.spur));
  for (const e of [...ereignisse].sort((a, b) => tagVon(k, a.start) - tagVon(k, b.start))) {
    const a = x(tagVon(k, e.start));
    const voll = e.titel || e.karte || '';
    const { links: l, rechts: r } = abst.get(e.id) ?? { links: Infinity, rechts: Infinity };
    const zeichenRechts = Math.floor((Math.min(a + r - 10, B + 10) - (a + 10)) / ZB);
    const zeichenLinks = Math.floor((a - 10 - Math.max(belegtBis.get(e.spur) ?? -Infinity, a - l + 10)) / ZB);
    const links = a > B * 0.75 && zeichenRechts < Math.min(26, voll.length) && zeichenLinks > zeichenRechts;
    const n = Math.min(26, Math.max(0, links ? zeichenLinks : zeichenRechts));
    const text = n >= voll.length ? voll : n >= 3 ? voll.slice(0, n - 1) + '…' : '';
    beschriftung.set(e.id, { text, links });
    belegtBis.set(e.spur, links ? a + 6 : a + 10 + text.length * ZB);
  }

  return (
    <svg className="blk-svg" viewBox={`-10 0 ${B + 20} ${H}`} preserveAspectRatio="xMidYMid meet" role="img">
      {d.baender.map((b) => (
        <rect key={b.id} x={x(tagVon(k, b.von))} y={0} width={Math.max(1, x(tagNach(k, b.bis)) - x(tagVon(k, b.von)))} height={H - 26} fill={b.farbe} opacity={0.14} />
      ))}
      {marken.map((j) => (
        <g key={j}>
          <line x1={x(j * tpj)} x2={x(j * tpj)} y1={0} y2={H - 26} className="blk-gitter" />
          <text x={x(j * tpj)} y={H - 8} textAnchor="middle" fontSize={13} className="blk-leise">
            {jahrText(k, j)}
          </text>
        </g>
      ))}
      {spuren.map((s, i) => (
        <text key={s.id} x={0} y={i * ZH + 12} fontSize={11} className="blk-leise">
          {s.name}
        </text>
      ))}
      {d.eintraege.map((e) => {
        const zeile = Math.max(0, spuren.findIndex((s) => s.id === e.spur));
        const y = zeile * ZH + 18;
        const a = x(tagVon(k, e.start));
        const titel = `${e.titel || e.karte || ''} · ${eintragZeitText(k, e)}`;
        if (e.art === 'zeitraum' && e.ende) {
          const w = Math.max(4, x(tagNach(k, e.ende)) - a);
          const yb = mitEreignis.has(e.spur) ? y + 24 : y;
          return (
            <g key={e.id}>
              <title>{titel}</title>
              <rect x={a} y={yb} width={w} height={20} rx={5} fill={e.farbe} opacity={0.85} />
              <text x={a + 6} y={yb + 14} fontSize={12} fill="#fff">
                {(e.titel || e.karte || '').slice(0, Math.max(1, Math.floor(w / 7)))}
              </text>
            </g>
          );
        }
        const b = beschriftung.get(e.id);
        return (
          <g key={e.id}>
            <title>{titel}</title>
            <circle cx={a} cy={y + 11} r={6} fill={e.farbe} />
            {b?.text && (
              <text x={b.links ? a - 10 : a + 10} y={y + 15} fontSize={12} className="blk-text" textAnchor={b.links ? 'end' : 'start'}>
                {b.text}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

// ---------------------------------------------------------------- Bildkarte

function BildkartenVorschau({ dok, bildUrl, name, ziel }: VorschauProps) {
  const d = bildkartenDaten(dok.daten);
  // Ohne eigene Beschriftung steht der Kartenname da – verborgene Karten werden zu „…“ (wie im Wiki)
  const markierungName = (m: { beschriftung?: string; karte?: string }) =>
    m.beschriftung || (m.karte && name ? (name(m.karte) ?? '…') : markierungNameRoh(m));
  if (!d.bild) return <Leer>Für diese Bildkarte ist noch kein Bild hochgeladen.</Leer>;
  const sichtbar = new Set(d.ebenen.filter((e) => e.sichtbar).map((e) => e.id));
  const b = d.breite ?? 1000;
  const h = d.hoehe ?? 700;
  const s = Math.max(b, h) / 32; // Pins wachsen mit dem Bild, damit sie in der Vorschau lesbar bleiben
  return (
    <svg className="blk-svg" viewBox={`0 0 ${b} ${h}`} preserveAspectRatio="xMidYMid meet" role="img">
      <image href={bildUrl(d.bild)} x={0} y={0} width={b} height={h} />
      {d.zonen
        .filter((z) => sichtbar.has(z.ebene))
        .map((z) => {
          const m = zonenMitte(z);
          return (
            <g key={z.id} {...zielAttr(ziel, z)}>
              {zielTitel(ziel, z)}
              <polygon points={z.punkte.map((p) => p.join(',')).join(' ')} fill={z.farbe} fillOpacity={0.25} stroke={z.farbe} strokeWidth={s / 6} />
              {markierungName(z) && (
                <text x={m.x} y={m.y} textAnchor="middle" fontSize={s * 0.9} className="blk-halo">
                  {markierungName(z)}
                </text>
              )}
            </g>
          );
        })}
      {d.pins
        .filter((p) => sichtbar.has(p.ebene))
        .map((p) => (
          <g key={p.id} transform={`translate(${p.x} ${p.y})`} {...zielAttr(ziel, p)}>
            {zielTitel(ziel, p)}
            <circle r={s * 0.7} fill={p.farbe} stroke="#fff" strokeWidth={s / 8} />
            <text textAnchor="middle" dominantBaseline="central" fontSize={s * 0.75}>
              {p.symbol}
            </text>
            {markierungName(p) && (
              <text y={s * 1.6} textAnchor="middle" fontSize={s * 0.8} className="blk-halo">
                {markierungName(p)}
              </text>
            )}
          </g>
        ))}
      <GruppeVorschau gruppe={d.gruppe} f={s / 22} />
    </svg>
  );
}

/** Gruppenmarker (P35); Spieler bekommen ihn nur auf der gezeigten Karte */
function GruppeVorschau({ gruppe, f, z = 1 }: { gruppe?: GruppenMarker; f: number; z?: number }) {
  const m = markerDaten(gruppe);
  if (!m || m.aus) return null;
  return (
    <g transform={`translate(${m.x * z} ${m.y * z})`} opacity={m.nurDm ? 0.6 : undefined}>
      <GruppeZeichen marker={m} f={f} />
    </g>
  );
}

// ---------------------------------------------------------------- Leinwand

function LeinwandVorschau({ dok, bildUrl, name }: VorschauProps) {
  const { objekte } = leinwandDaten(dok.daten);
  if (!objekte.length) return <Leer>Die Leinwand ist noch leer.</Leer>;
  const map = new Map(objekte.map((o) => [o.id, o]));
  const box = leereBox();
  for (const o of objekte) {
    const u = umriss(o, map);
    dazu(box, u.x, u.y, u.b, u.h);
  }
  const reihe = [...objekte.filter((o) => o.art === 'rahmen'), ...objekte.filter((o) => o.art !== 'rahmen' && o.art !== 'pfeil'), ...objekte.filter((o) => o.art === 'pfeil')];
  const zeichne = (o: Objekt): ReactNode => {
    switch (o.art) {
      case 'pfeil': {
        const { a, b } = pfeilPunkte(o, map);
        const f = farbeVon(o.farbe);
        const spitze = (von: { x: number; y: number }, zu: { x: number; y: number }) => {
          const w = Math.atan2(zu.y - von.y, zu.x - von.x);
          const l = 8 + o.staerke * 2.5;
          const p = (dw: number) => `${zu.x - l * Math.cos(w + dw)},${zu.y - l * Math.sin(w + dw)}`;
          return <polygon points={`${zu.x},${zu.y} ${p(0.45)} ${p(-0.45)}`} fill={f} />;
        };
        return (
          <g key={o.id}>
            <line
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke={f}
              strokeWidth={o.staerke}
              strokeDasharray={o.linie === 'strich' ? `${o.staerke * 3} ${o.staerke * 2}` : undefined}
            />
            {o.spitze !== 'keine' && spitze(a, b)}
            {o.spitze === 'beide' && spitze(b, a)}
          </g>
        );
      }
      case 'stift':
        return (
          <path
            key={o.id}
            transform={`translate(${o.x} ${o.y})`}
            d={stiftPfad(o.punkte)}
            fill="none"
            stroke={farbeVon(o.farbe)}
            strokeWidth={o.staerke}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      case 'rahmen':
        return (
          <g key={o.id}>
            <rect x={o.x} y={o.y} width={o.b} height={o.h} rx={8} className="blk-rahmen" />
            <text x={o.x + 8} y={o.y - 8} fontSize={14} className="blk-leise">
              {o.titel}
            </text>
          </g>
        );
      case 'form': {
        const f = farbeVon(o.farbe);
        const fuell = o.gefuellt ? f : 'none';
        const fo = o.gefuellt ? 0.18 : 1;
        const form =
          o.form === 'ellipse' ? (
            <ellipse cx={o.x + o.b / 2} cy={o.y + o.h / 2} rx={o.b / 2} ry={o.h / 2} fill={fuell} fillOpacity={fo} stroke={f} strokeWidth={o.staerke} />
          ) : o.form === 'raute' ? (
            <polygon
              points={`${o.x + o.b / 2},${o.y} ${o.x + o.b},${o.y + o.h / 2} ${o.x + o.b / 2},${o.y + o.h} ${o.x},${o.y + o.h / 2}`}
              fill={fuell}
              fillOpacity={fo}
              stroke={f}
              strokeWidth={o.staerke}
            />
          ) : (
            <rect x={o.x} y={o.y} width={o.b} height={o.h} rx={6} fill={fuell} fillOpacity={fo} stroke={f} strokeWidth={o.staerke} />
          );
        return (
          <g key={o.id}>
            {form}
            {o.text && (
              <foreignObject x={o.x} y={o.y} width={o.b} height={o.h}>
                <div className="blk-fo blk-fo-mitte">{o.text}</div>
              </foreignObject>
            )}
          </g>
        );
      }
      case 'notiz':
        return (
          <foreignObject key={o.id} x={o.x} y={o.y} width={o.b} height={o.h}>
            <div className="blk-fo blk-fo-notiz" style={{ background: NOTIZ_FARBEN[o.farbe ?? 'gelb'] ?? o.farbe }}>
              {o.text}
            </div>
          </foreignObject>
        );
      case 'text':
        return (
          <foreignObject key={o.id} x={o.x} y={o.y} width={o.b} height={o.h}>
            <div className="blk-fo" style={{ fontSize: o.groesse, color: farbeVon(o.farbe) }}>
              {o.text}
            </div>
          </foreignObject>
        );
      case 'bild':
        return <image key={o.id} href={bildUrl(o.datei)} x={o.x} y={o.y} width={o.b} height={o.h} preserveAspectRatio="none" />;
      case 'karte': {
        const titel = name ? name(o.karte) : o.karte;
        return (
          <foreignObject key={o.id} x={o.x} y={o.y} width={o.b} height={o.h}>
            <div className="blk-fo blk-fo-karte">📄 {titel ?? '…'}</div>
          </foreignObject>
        );
      }
    }
  };
  return (
    <Flaeche box={box}>
      {reihe.map(zeichne)}
    </Flaeche>
  );
}

// ---------------------------------------------------------------- Kartenmaler

function KartenmalerVorschau({ dok, ziel }: VorschauProps) {
  const d = karteDaten(dok.daten);
  const Z = ZELLE;
  const sichtbar = new Set(d.ebenen.filter((e) => e.sichtbar).map((e) => e.id));
  const raster = dekodieren(d.gelaende, d.breite * d.hoehe);
  // Handgezeichneter Stil (N12): geglättete Formen, Muster, Pergament – reines SVG
  const formen = gelaendeFormen(raster, d.breite, d.hoehe);
  const id = 'kmv' + useId().replace(/[^a-zA-Z0-9]/g, '');
  // Flüsse und Wege im Gelände (P32)
  const stufe = useGrafikStufe();
  const linien = verlaeufe(d, raster);
  // Die Vorschau ist etwa 700 Bildpunkte groß
  const fern = fernBreite(700 / (Math.max(d.breite, d.hoehe) * Z));
  // Ortsgrafiken wachsen mit großen Karten, damit sie in der verkleinerten Vorschau lesbar bleiben
  const pf = Math.max(1, Math.min(2.2, Math.sqrt((Math.max(d.breite, d.hoehe) * Z) / 1200)));
  return (
    <svg className="blk-svg" viewBox={`0 0 ${d.breite * Z} ${d.hoehe * Z}`} preserveAspectRatio="xMidYMid meet" role="img">
      <GelaendeSvg formen={formen} gelaende={d.gelaendeSichtbar} id={id} belegt={belegt(linien, d.breite, d.hoehe)} />
      {d.regionen
        .filter((r) => sichtbar.has(r.ebene) && r.punkte.length >= 6)
        .map((r) => {
          const m = schwerpunkt(r.punkte);
          return (
            <g key={r.id} {...zielAttr(ziel, r)}>
              {zielTitel(ziel, r)}
              <path d={glatterPfad(r.punkte, Z, true)} fill={r.farbe} fillOpacity={0.22} stroke={r.farbe} strokeWidth={2} strokeDasharray="7 4" />
              {r.name && (
                <text x={m.x * Z} y={m.y * Z} textAnchor="middle" fontSize={16} fontFamily="Georgia, serif" className="blk-halo">
                  {r.name}
                </text>
              )}
            </g>
          );
        })}
      {d.ebenen
        .filter((e) => e.sichtbar)
        .map((e) => (
          <LinienSvg key={e.id} liste={linien.filter((l) => l.ebene === e.id)} stufe={stufe} ueberWasser={d.brueckenAus} fern={fern} />
        ))}
      <BrueckenSvg liste={bruecken(d, raster, linien)} />
      {d.beschriftungen
        .filter((t) => sichtbar.has(t.ebene))
        .map((t) => (
          <text key={t.id} x={t.x * Z} y={t.y * Z} textAnchor="middle" fontSize={t.groesse * Z} fontFamily="Georgia, serif" className="blk-halo">
            {t.text}
          </text>
        ))}
      {d.pins
        .filter((p) => sichtbar.has(p.ebene))
        .map((p) => (
          <g key={p.id} transform={`translate(${p.x * Z} ${p.y * Z})`} {...zielAttr(ziel, p)}>
            {zielTitel(ziel, p)}
            <PinGrafik pin={p} f={pf} />
          </g>
        ))}
      <GruppeVorschau gruppe={d.gruppe} f={pf} z={Z} />
    </svg>
  );
}

// ---------------------------------------------------------------- Notizen

function NotizenVorschau({ dok }: VorschauProps) {
  const { zettel } = notizenDaten(dok.daten);
  if (!zettel.length) return <Leer>Noch keine Notizzettel.</Leer>;
  const sortiert = [...zettel].sort((a, b) => Number(!!b.angeheftet) - Number(!!a.angeheftet) || b.geaendert - a.geaendert);
  const zeigen = sortiert.slice(0, 9);
  return (
    <div className="blk-zettel-raster">
      {zeigen.map((z) => (
        <div key={z.id} className="blk-zettel" style={{ background: NOTIZ_FARBEN[z.farbe] ?? z.farbe }}>
          {z.angeheftet && <span className="blk-nadel">📌</span>}
          {z.text.length > 220 ? z.text.slice(0, 220) + ' …' : z.text}
        </div>
      ))}
      {sortiert.length > zeigen.length && <div className="blk-leise blk-mehr">+ {sortiert.length - zeigen.length} weitere</div>}
    </div>
  );
}

// ---------------------------------------------------------------- 5e

function CharakterbogenVorschau({ dok }: VorschauProps) {
  const b = charakterbogen(dok.daten);
  const r = bogenWerte(b);
  const unter = [b.volk, b.klasse && `${b.klasse} ${b.stufe}`, b.hintergrund, b.gesinnung].filter(Boolean).join(' · ');
  return (
    <div className="blk-bogen">
      <div className="blk-bogen-kopf">
        <strong>{b.name || dok.titel}</strong>
        {unter && <span className="blk-leise">{unter}</span>}
      </div>
      <div className="blk-bogen-werte">
        <span>
          <b>RK</b> {b.rk}
        </span>
        <span>
          <b>TP</b> {b.tpAktuell}/{b.tpMax}
          {b.tpTemp ? ` (+${b.tpTemp})` : ''}
        </span>
        <span>
          <b>Initiative</b> {mitVorzeichen(r.initiative)}
        </span>
        <span>
          <b>Bewegung</b> {b.bewegung || '–'}
        </span>
        <span>
          <b>Übungsbonus</b> {mitVorzeichen(r.ub)}
        </span>
        <span>
          <b>Passive Wahrnehmung</b> {r.passivWahrnehmung}
        </span>
      </div>
      <div className="blk-attribute">
        {ATTRIBUTE.map((a) => (
          <div key={a.id} title={a.name}>
            <b>{a.kurz}</b>
            <span>{b.attribute[a.id]}</span>
            <small>{mitVorzeichen(r.mod[a.id])}</small>
          </div>
        ))}
      </div>
      {b.angriffe.length > 0 && (
        <ul className="blk-liste">
          {b.angriffe.slice(0, 5).map((a) => {
            const w = r.angriff(a);
            return (
              <li key={a.id}>
                <b>{a.name || 'Angriff'}</b> {mitVorzeichen(w.treffer)} · {w.schaden || '–'}
              </li>
            );
          })}
          {b.angriffe.length > 5 && <li className="blk-leise">+ {b.angriffe.length - 5} weitere</li>}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Gefechtskarte

function GefechtskartenVorschau({ dok, bildUrl }: VorschauProps) {
  const d = gefechtsDaten(dok.daten);
  const { b, h } = kartenPixel(d);
  return (
    <svg className="blk-svg" viewBox={`0 0 ${Math.round(b)} ${Math.round(h)}`} preserveAspectRatio="xMidYMid meet" role="img">
      <GefechtsSvgInhalt d={d} bildUrl={bildUrl} nebel />
    </svg>
  );
}

function WertblockVorschau({ dok }: VorschauProps) {
  return (
    <div className="blk-wertblock">
      <WertblockAnsicht w={wertblock(dok.daten)} ersatzName={dok.titel} />
    </div>
  );
}

// ---------------------------------------------------------------- Zufallstabelle (P10)

/** [[Karte|Name]] als Name; verborgene Karten (name → null) als „…“ */
function ohneLinks(text: string, name?: VorschauProps['name']) {
  return text.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, ziel: string, anzeige?: string) => {
    const n = name ? name(ziel.trim()) : ziel.trim();
    return n === null ? '…' : (anzeige ?? n).trim();
  });
}

// Der Würfelknopf geht über die Würfelleiste (Spieltisch, Arbeitsfläche); im statischen Export blendet CSS ihn aus.
function ZufallstabellenVorschau({ dok, name }: VorschauProps) {
  const d = tabellenDaten(dok.daten);
  const { formel, bereiche } = tabelleBereiche(d);
  const [ergebnis, setErgebnis] = useState<TabellenErgebnis[] | null>(null);
  const [hinweis, setHinweis] = useState('');
  if (!d.eintraege.length) return <Leer>Noch keine Einträge in der Zufallstabelle.</Leer>;
  const getroffen = new Set(ergebnis?.map((e) => e.eintrag));
  const zeigen = d.eintraege.slice(0, 20);
  const wuerfeln = () => {
    setHinweis('');
    const ok = tabelleAnfordern({ dok: dok.id, fertig: setErgebnis, fehler: setHinweis });
    if (!ok) setHinweis('Würfeln geht am Spieltisch und auf der Arbeitsfläche.');
  };
  return (
    <div className="blk-zt">
      <div className="blk-zt-kopf">
        <button className="mini blk-zt-knopf" onClick={wuerfeln} disabled={!formel} title="Auf dieser Tabelle würfeln (Ergebnis ins Wurfprotokoll)">
          🎲 Würfeln
        </button>
        {formel && <span className="blk-leise">{formel.teile.map((t, i) => (t.vz < 0 ? '−' : i ? '+' : '') + ('wert' in t ? t.wert : `${t.anzahl}W${t.seiten}`)).join('')}</span>}
        {hinweis && <span className="blk-zt-hinweis">{hinweis}</span>}
      </div>
      {ergebnis?.map((e, i) => (
        <div key={i} className="blk-zt-ergebnis">
          <b>{e.wurf}:</b> {ohneLinks(e.text, name)}
          <small>{wegText(e.weg)}</small>
        </div>
      ))}
      <table className="blk-zt-liste">
        <tbody>
          {zeigen.map((e, i) => {
            const b = bereiche[i];
            return (
              <tr key={e.id} className={getroffen.has(i) ? 'getroffen' : undefined}>
                <td>{b ? (b[0] === b[1] ? b[0] : `${b[0]}–${b[1]}`) : '–'}</td>
                <td>
                  {ohneLinks(e.text, name)}
                  {e.tabelle && <span className="blk-leise"> → {e.tabelle}</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {d.eintraege.length > zeigen.length && <div className="blk-leise">+ {d.eintraege.length - zeigen.length} weitere</div>}
    </div>
  );
}

// ---------------------------------------------------------------- Gruppenkasse (P16)

/** Kasse, Inventar mit Summen und die letzten Buchungen; bearbeitet wird im Werkzeug bzw. über den 💰-Knopf */
function GruppenkassenVorschau({ dok }: VorschauProps) {
  const d = gruppeDaten(dok.daten);
  const s = summen(d.inventar);
  const zeigen = d.inventar.slice(0, 15);
  return (
    <div className="blk-zt blk-gk">
      <div className="blk-zt-kopf">
        <b>🪙 {[...MUENZEN].reverse().map((k) => `${d.kasse[k].toLocaleString('de-DE')} ${MUENZ_NAME[k]}`).join(' · ')}</b>
        <span className="blk-leise">≈ {kpText(wertKp(d.kasse))}</span>
      </div>
      {d.inventar.length ? (
        <table className="blk-zt-liste">
          <tbody>
            {zeigen.map((e) => (
              <tr key={e.id}>
                <td>{e.menge}×</td>
                <td>
                  {e.name}
                  {(e.traeger || e.lagerort) && <span className="blk-leise"> · {[e.traeger, e.lagerort].filter(Boolean).join(', ')}</span>}
                </td>
                <td className="blk-leise">{e.wert === null ? '' : kpText(e.wert * e.menge)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="blk-leise">Das Gruppeninventar ist leer.</div>
      )}
      {d.inventar.length > zeigen.length && <div className="blk-leise">+ {d.inventar.length - zeigen.length} weitere</div>}
      {d.inventar.length > 0 && (
        <div className="blk-leise">
          Summe: {s.stueck} Stück · {gewichtText(s.gewicht)} · ≈ {kpText(s.wert)}
        </div>
      )}
      {d.verlauf.length > 0 && (
        <div className="blk-leise">
          Zuletzt:{' '}
          {d.verlauf
            .slice(-3)
            .reverse()
            .map((v) => `${v.text}${v.betrag ? ` (${v.vorzeichen === -1 ? '−' : '+'}${muenzText(v.betrag)})` : ''} – ${v.wer}`)
            .join(' · ')}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Questboard (P17)

/**
 * Brett mit den Quests der Welt (Karten aus `KartenKontext`: Arbeitsfläche alle, Wiki/Spieltisch/Export gefiltert),
 * mit den Filtern und Spalten, die im Werkzeug gespeichert sind. Reines HTML, auch im Export.
 */
function QuestboardVorschau({ dok, name }: VorschauProps) {
  const karten = useContext(KartenKontext);
  const d = questboardDaten(dok.daten);
  const spalten = questsFuerBrett(karten, d.filter, d.sortierung === 'stern' ? 'prioritaet' : d.sortierung);
  const anzeigen = (n: string) => (name ? name(n) : n);
  const MAX = 6;
  if (!d.spalten.some((s) => spalten[s].length)) return <Leer>Keine Quests auf diesem Brett.</Leer>;
  return (
    <div className="blk-qb">
      <div className="qb-brett" style={{ gridTemplateColumns: `repeat(${d.spalten.length}, minmax(140px, 1fr))` }}>
        {d.spalten.map((s) => (
          <section key={s} className={'qb-spalte qb-spalte-' + s}>
            <h3 className="qb-spalte-kopf">
              <span>
                {STATUS_ICON[s]} {s}
              </span>
              <span className="qb-anzahl">{spalten[s].length}</span>
            </h3>
            <div className="qb-zettel-liste">
              {spalten[s].slice(0, MAX).map((c) => {
                const wer = questVerweise(c.meta, QUEST_FELDER.auftraggeber).map(anzeigen).filter(Boolean);
                const ort = questVerweise(c.meta, QUEST_FELDER.ort).map(anzeigen).filter(Boolean);
                const lohn = questText(c.meta, QUEST_FELDER.belohnung);
                return (
                  <div key={c.id} className={'qb-zettel' + (istVerborgen(c.meta) ? ' qb-verborgen' : '')}>
                    <span className="qb-nadel" />
                    <span className="qb-zettel-titel">{c.meta.titel}</span>
                    {(wer.length > 0 || ort.length > 0) && (
                      <span className="qb-zettel-zeile">
                        {wer.length > 0 && <span>👤 {wer.join(', ')}</span>}
                        {ort.length > 0 && <span>📍 {ort.join(', ')}</span>}
                      </span>
                    )}
                    {lohn && <span className="qb-zettel-zeile qb-lohn">💰 {lohn}</span>}
                    <span className="qb-zettel-fuss">
                      <Fortschritt meta={c.meta} />
                      {istVerborgen(c.meta) && <span className="qb-marke">🔒 verborgen</span>}
                    </span>
                  </div>
                );
              })}
              {spalten[s].length > MAX && <div className="qb-mehr">+ {spalten[s].length - MAX} weitere</div>}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

// ----------------------------------------------------------------

const VORSCHAUEN: Record<Dokument['art'], (p: VorschauProps) => ReactNode | null> = {
  beziehungsbaum: BaumVorschau,
  zeitstrahl: ZeitstrahlVorschau,
  bildkarte: BildkartenVorschau,
  leinwand: LeinwandVorschau,
  kartenmaler: KartenmalerVorschau,
  gefechtskarte: GefechtskartenVorschau,
  notizen: NotizenVorschau,
  charakterbogen5e: CharakterbogenVorschau,
  wertblock5e: WertblockVorschau,
  zufallstabelle: ZufallstabellenVorschau,
  gruppenkasse: GruppenkassenVorschau,
  questboard: QuestboardVorschau,
};

/** Grafische Werkzeuge bekommen eine feste Höhe, Text-Werkzeuge wachsen mit dem Inhalt. */
export const GRAFISCH = new Set<Dokument['art']>(['beziehungsbaum', 'zeitstrahl', 'bildkarte', 'leinwand', 'kartenmaler', 'gefechtskarte']);

export default function DokVorschau(p: VorschauProps) {
  const V = VORSCHAUEN[p.dok.art];
  if (!V) return <Leer>Für diese Art von Dokument gibt es keine Vorschau.</Leer>;
  return <V {...p} />;
}
