// Spielerfiguren auf der Gefechtskarte (P35): Jeder Spieler der Welt hat auf jeder Karte immer eine eigene Figur.
// Ergänzt wird nur auf dem Server (server/spielerfiguren.mjs), damit zwei Fenster keine doppelten setzen; der Editor
// nutzt von hier „abwesend“ und den freien Platz. Reines TypeScript mit löschbarer Typ-Syntax, Node lädt die Datei direkt.
// Prüffälle: `npm run pruefen:spielerfiguren`.
//
// Regeln:
//   – Wem eine Figur gehört, sagt `spieler`. Eine herrenlose Figur mit dem Bogen oder dem Namen des Charakters
//     gilt als seine und wird ihm zugeordnet, statt eine zweite daneben zu stellen.
//   – `auto` merkt sich, was automatisch eingetragen wurde. Nur solche Werte ziehen nach, wenn sich der Charakter ändert;
//     was die Spielleitung von Hand ändert, bleibt.
//   – Abwesende Figuren liegen in der Liste `abwesend` statt in `figuren`: Sicht, Licht, Kampf, Ziele und Spieler kennen
//     sie dadurch nicht. Ihr Platz in der Zugfolge steht so lange in `pause`.
//   – Wer gesperrt oder entfernt ist, bekommt keine Figur; seine vorhandene wird abwesend (`auto.weg`), nie gelöscht.
//   – Fehlt nichts, kommt dasselbe Objekt zurück: Dann wird auch nichts gespeichert.
import { hexSchluessel, hexZuPixel, imRaster, nachbarn, pixelZuHex, rasterFelder, umkreis, abstand } from './hex.ts';
import type { Hex, Punkt } from './hex.ts';
import { FELD_PX, FIGUR_FARBEN, LAYOUT, gefechtsDaten, grundGroesse, neueId, sperren } from './gefechtskarte.ts';
import type { GefechtsDaten, GkFigur } from './gefechtskarte.ts';
import { bodenArtAusFarbe } from './bodenkacheln.ts';
import { stempelArt } from './stempel.ts';
import { WandIndex } from './sicht.ts';
import { aufEbene, aufStock, stockListe, stockVon } from './stockwerke.ts';
import { teilnehmerWeg } from './kampf.ts';
import type { KampfDaten, KampfTeilnehmer } from './kampf.ts';

/** Ein Spieler, wie er auf der Karte erscheinen soll (berechnet server/spielerfiguren.mjs aus Spielerliste und Welt) */
export interface FigurSpieler {
  id: string;
  /** Name des Charakters, sonst der des Spielers */
  name: string;
  bild?: string;
  bogen?: string;
  /** Gesperrt oder gerade entfernt: keine Figur, die vorhandene wird abwesend */
  weg?: boolean;
}

/** Größter Radius des Startbereichs in Feldern */
export const START_RADIUS_MAX = 10;

type Roh = Record<string, unknown>;
const istObjekt = (v: unknown): v is Roh => !!v && typeof v === 'object' && !Array.isArray(v);
const figurenListe = (v: unknown): GkFigur[] => (Array.isArray(v) ? v.filter((f) => istObjekt(f) && typeof f.id === 'string') : []) as GkFigur[];
const gleicherName = (a: unknown, b: unknown) => typeof a === 'string' && typeof b === 'string' && !!a.trim() && a.trim().toLowerCase() === b.trim().toLowerCase();
const r1 = (v: number) => Math.round(v * 10) / 10;

// ---------- Freier Platz ----------

/** Felder einer Ebene: worauf man stehen kann und was davon frei ist */
function felderLage(d: GefechtsDaten, stock: string) {
  const v = aufStock(d, stock);
  const alle = rasterFelder(v.breite, v.hoehe);
  const grund = v.boden ? bodenArtAusFarbe(v.boden) : undefined;
  const idx = new WandIndex(sperren(v).bewegung);
  // Felder, durch deren Mitte eine Mauer läuft
  const inMauer = new Set<string>();
  for (const w of idx.waende) {
    const l = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
    const n = Math.min(4000, Math.max(1, Math.ceil(l / (FELD_PX / 4))));
    for (let i = 0; i <= n; i++) {
      const p = { x: w.a.x + ((w.b.x - w.a.x) * i) / n, y: w.a.y + ((w.b.y - w.a.y) * i) / n };
      const h = pixelZuHex(p, LAYOUT);
      const m = hexZuPixel(h, LAYOUT);
      if (Math.hypot(m.x - p.x, m.y - p.y) < FELD_PX * 0.32) inMauer.add(hexSchluessel(h));
    }
  }
  const belegt = new Set<string>();
  const belegen = (p: Punkt, groesse: number) => {
    for (const h of umkreis(pixelZuHex(p, LAYOUT), Math.min(12, Math.floor(groesse / 2)))) belegt.add(hexSchluessel(h));
  };
  for (const f of v.figuren) belegen(f, f.groesse);
  // Auch der Platz Abwesender bleibt frei: Sie kommen dorthin zurück
  for (const f of d.abwesend) if (stockVon(f, d.stockwerke) === v.stockAnsicht) belegen(f, f.groesse);
  const gegner: Hex[] = [];
  for (const s of v.stempel) {
    const art = stempelArt(s.art);
    if (art?.gruppe === 'blut' || art?.blockiert) continue;
    const g = grundGroesse(s, v.eigene);
    belegen(s, Math.max(g.b, g.h) * s.skala);
    if (art?.gruppe === 'gegner' && gegner.length < 300) gegner.push(pixelZuHex(s, LAYOUT));
  }
  for (const f of v.figuren) if (!f.spieler && gegner.length < 300) gegner.push(pixelZuHex(f, LAYOUT));
  const trocken = (k: string) => {
    const kachel = v.bodenKacheln[k];
    return kachel ? kachel !== 'wasser' : !!v.boden && grund !== 'wasser';
  };
  const begehbar = new Set(alle.map(hexSchluessel).filter((k) => !inMauer.has(k) && trocken(k)));
  return { v, alle, idx, belegt, begehbar, gegner };
}

/** Felder von `von` aus der Reihe nach (nächste zuerst), ohne durch Mauern oder über Unbegehbares zu gehen */
function ausbreiten(von: Hex, begehbar: ReadonlySet<string>, idx: WandIndex): Hex[] {
  const da = new Set([hexSchluessel(von)]);
  const aus = [von];
  for (let i = 0; i < aus.length; i++) {
    const m = hexZuPixel(aus[i], LAYOUT);
    for (const n of nachbarn(aus[i])) {
      const k = hexSchluessel(n);
      if (da.has(k) || !begehbar.has(k) || !idx.frei(m, hexZuPixel(n, LAYOUT))) continue;
      da.add(k);
      aus.push(n);
    }
  }
  return aus;
}

const nachAbstand = (felder: Hex[], von: Hex) => felder.map((h) => ({ h, d: abstand(h, von) })).sort((a, b) => a.d - b.d).map((x) => x.h);

/**
 * `n` freie Felder auf einer Ebene, möglichst beieinander: um `nahe`, im Startbereich, sonst im größten
 * zusammenhängenden Bereich mit Abstand zu Gegnern. Ist die Karte voll, zählt zuletzt nur noch das Raster.
 */
export function freieFelder(d: GefechtsDaten, stock: string, n: number, o: { nahe?: Punkt; radius?: number } = {}): Punkt[] {
  if (n < 1) return [];
  const { v, alle, idx, belegt, begehbar, gegner } = felderLage(d, stock);
  const mitte = pixelZuHex({ x: hexZuPixel(alle[alle.length - 1], LAYOUT).x / 2, y: hexZuPixel(alle[alle.length - 1], LAYOUT).y / 2 }, LAYOUT);
  const steht = alle.filter((h) => begehbar.has(hexSchluessel(h)));
  let start = o.nahe ? pixelZuHex(o.nahe, LAYOUT) : mitte;
  if (!o.nahe && steht.length) {
    // Größter zusammenhängender Bereich, darin weg von Gegnern und nah an der Kartenmitte
    const offen = new Set(steht.map(hexSchluessel));
    let bereich: Hex[] = [];
    for (const h of steht) {
      if (!offen.has(hexSchluessel(h))) continue;
      const teil = ausbreiten(h, begehbar, idx);
      for (const x of teil) offen.delete(hexSchluessel(x));
      if (teil.length > bereich.length) bereich = teil;
    }
    let best = -Infinity;
    for (const h of bereich) {
      if (belegt.has(hexSchluessel(h))) continue;
      let weit = 8;
      for (const g of gegner) weit = Math.min(weit, abstand(h, g));
      const wert = weit * 1000 - abstand(h, mitte);
      if (wert > best) [best, start] = [wert, h];
    }
  }
  const erstes = begehbar.has(hexSchluessel(start)) ? start : (nachAbstand(steht, start)[0] ?? start);
  const reihe: Hex[] = [];
  if (o.radius !== undefined) {
    const zone = new Set(umkreis(start, o.radius).map(hexSchluessel).filter((k) => begehbar.has(k)));
    if (zone.has(hexSchluessel(erstes))) reihe.push(...ausbreiten(erstes, zone, idx));
    reihe.push(...nachAbstand(steht.filter((h) => zone.has(hexSchluessel(h))), start));
  }
  if (begehbar.has(hexSchluessel(erstes))) reihe.push(...ausbreiten(erstes, begehbar, idx));
  reihe.push(...nachAbstand(steht, start));
  const voll = nachAbstand(alle, start);
  reihe.push(...voll);
  const aus: Hex[] = [];
  const genommen = new Set<string>();
  const nimm = (h: Hex) => {
    const k = hexSchluessel(h);
    if (aus.length >= n || genommen.has(k) || !imRaster(h, v.breite, v.hoehe)) return;
    genommen.add(k);
    aus.push(h);
  };
  for (const h of reihe) {
    if (aus.length >= n) break;
    if (!belegt.has(hexSchluessel(h))) nimm(h);
  }
  // Ganz volle Karte: lieber übereinander als gar nicht zu sehen
  while (aus.length < n) aus.push(voll[aus.length % voll.length]);
  return aus.map((h) => {
    const p = hexZuPixel(h, LAYOUT);
    return { x: r1(p.x), y: r1(p.y) };
  });
}

// ---------- Kampf und Abwesenheit ----------

/** Teilnehmer nach seiner Initiative wieder einreihen; der laufende Zug bleibt, wo er ist */
function einreihen(k: KampfDaten, t: KampfTeilnehmer): KampfDaten {
  if (!Array.isArray(k.teilnehmer) || k.teilnehmer.some((x) => x?.id === t.id)) return k;
  const i = t.ini === undefined ? -1 : k.teilnehmer.findIndex((x) => x.ini === undefined || x.ini < t.ini!);
  const teilnehmer = [...k.teilnehmer];
  teilnehmer.splice(i < 0 ? teilnehmer.length : i, 0, t);
  return { ...k, teilnehmer };
}

/** Teile der Kartendaten, an denen Abwesenheit etwas ändert (rohe wie bereinigte Daten) */
type MitFiguren = { figuren: GkFigur[]; abwesend: GkFigur[]; kampf?: KampfDaten };

/** Figur ausblenden: aus Sicht und Kampf, mit allem, was an ihr hängt */
export function abwesendSetzen<T extends MitFiguren>(d: T, id: string): T {
  const f = d.figuren.find((x) => x.id === id);
  if (!f) return d;
  const t = Array.isArray(d.kampf?.teilnehmer) ? d.kampf.teilnehmer.find((x) => x?.id === id) : undefined;
  const { pause: _p, ...rein } = f;
  return {
    ...d,
    figuren: d.figuren.filter((x) => x.id !== id),
    abwesend: [...d.abwesend.filter((x) => x.id !== id), { ...rein, ...(t ? { pause: t } : {}) }],
    ...(t ? { kampf: teilnehmerWeg(d.kampf!, id) } : {}),
  };
}

/** Figur zurückholen: an ihren alten Platz, ist er besetzt, aufs nächste freie Feld; in einen laufenden Kampf wieder hinein */
export function zurueckholen<T extends MitFiguren>(d: T, id: string, jetzt = Date.now()): T {
  const f = d.abwesend.find((x) => x.id === id);
  if (!f) return d;
  const { pause, ...rein } = f;
  const abwesend = d.abwesend.filter((x) => x.id !== id);
  const ganz = gefechtsDaten({ ...d, abwesend });
  const stock = stockVon(rein, ganz.stockwerke);
  const [platz] = freieFelder(ganz, stock, 1, { nahe: { x: Number(rein.x) || 0, y: Number(rein.y) || 0 } });
  const alt = hexSchluessel(pixelZuHex({ x: rein.x, y: rein.y }, LAYOUT));
  const lage = platz && hexSchluessel(pixelZuHex(platz, LAYOUT)) !== alt ? platz : { x: rein.x, y: rein.y };
  return {
    ...d,
    figuren: [...d.figuren, { ...rein, ...lage, t: jetzt }],
    abwesend,
    ...(pause && d.kampf ? { kampf: einreihen(d.kampf, pause) } : {}),
  };
}

// ---------- Ergänzen ----------

const AUTO = ['name', 'bild', 'bogen'] as const;

/** Eingetragene Werte nachziehen, solange sie niemand von Hand geändert hat */
function nachziehen(f: GkFigur, s: FigurSpieler): GkFigur {
  const auto = f.auto;
  if (!auto) return f;
  let neu = f;
  for (const k of AUTO) {
    if (typeof auto[k] !== 'string') continue;
    const soll = s[k] ?? '';
    if (auto[k] === soll || (f[k] ?? '') !== auto[k]) continue;
    neu = { ...neu, auto: { ...neu.auto, [k]: soll } };
    if (soll) neu[k] = soll;
    else delete neu[k];
  }
  return neu;
}

/**
 * Karte so ergänzen, dass jeder Spieler genau vertreten ist. `alt` = Stand auf dem Server, wenn die Spielleitung gerade
 * speichert: Eine gelöschte Figur kommt daraus wieder, mit Platz, Einstellungen und Zug im Kampf.
 */
export function figurenErgaenzen(roh: unknown, spieler: FigurSpieler[], { alt, jetzt = Date.now() }: { alt?: unknown; jetzt?: number } = {}): unknown {
  if (!istObjekt(roh)) return roh;
  let d = { ...roh, figuren: figurenListe(roh.figuren), abwesend: figurenListe(roh.abwesend) } as Roh & MitFiguren;
  const alle = () => [...d.figuren, ...d.abwesend];
  if (!spieler.length && !alle().some((f) => f.auto)) return roh;
  let geaendert = false;
  const setze = (n: typeof d) => {
    d = n;
    geaendert = true;
  };
  const ersetze = (id: string, fn: (f: GkFigur) => GkFigur) => {
    const je = (f: GkFigur) => (f.id === id ? fn(f) : f);
    setze({ ...d, figuren: d.figuren.map(je), abwesend: d.abwesend.map(je) });
  };
  const bekannt = new Set(spieler.map((s) => s.id));
  const aktive = spieler.filter((s) => !s.weg);
  const hat = (s: FigurSpieler) => alle().some((f) => f.spieler === s.id);
  const herrenlos = (f: GkFigur) => !f.spieler || !bekannt.has(f.spieler);

  // 1. Vorhandene erkennen: erst alle nach dem Bogen, dann nach dem Namen
  for (const passt of [(f: GkFigur, s: FigurSpieler) => !!s.bogen && f.bogen === s.bogen, (f: GkFigur, s: FigurSpieler) => !f.bogen && gleicherName(f.name, s.name)])
    for (const s of aktive) {
      if (hat(s)) continue;
      const f = alle().find((x) => herrenlos(x) && passt(x, s));
      if (f) ersetze(f.id, (x) => ({ ...x, spieler: s.id, auto: x.auto ?? {} }));
    }

  // 2. Gelöschte zurückbringen
  if (istObjekt(alt)) {
    const da = figurenListe(alt.figuren);
    const weg = figurenListe(alt.abwesend);
    for (const s of aktive) {
      if (hat(s)) continue;
      const ids = new Set(alle().map((f) => f.id));
      const f = [...da, ...weg].find((x) => x.spieler === s.id && !ids.has(x.id));
      if (!f) continue;
      const wieder = { ...f, auto: f.auto ?? {} };
      if (!da.includes(f)) {
        setze({ ...d, abwesend: [...d.abwesend, wieder] });
        continue;
      }
      const k = istObjekt(alt.kampf) && Array.isArray(alt.kampf.teilnehmer) ? (alt.kampf.teilnehmer as KampfTeilnehmer[]).find((t) => t?.id === f.id) : undefined;
      setze({ ...d, figuren: [...d.figuren, wieder], ...(k && d.kampf ? { kampf: einreihen(d.kampf, k) } : {}) });
    }
  }

  // 3. Gesperrte und Entfernte: abwesend statt gelöscht. `auto.weg` heißt „schon einmal ausgeblendet“ – holt die
  //    Spielleitung die Figur trotzdem zurück, bleibt sie stehen.
  const wegIds = new Set(spieler.filter((s) => s.weg).map((s) => s.id));
  for (const f of d.figuren) {
    if (!f.spieler || f.auto?.weg || !(wegIds.has(f.spieler) || (f.auto && !bekannt.has(f.spieler)))) continue;
    setze(abwesendSetzen({ ...d, figuren: d.figuren.map((x) => (x.id === f.id ? { ...x, auto: { ...x.auto, weg: true } } : x)) }, f.id));
  }
  // … und wieder da, wenn der Spieler zurück ist
  for (const f of alle()) {
    if (!f.auto?.weg || !aktive.some((s) => s.id === f.spieler)) continue;
    ersetze(f.id, (x) => {
      const { weg: _w, ...auto } = x.auto!;
      return { ...x, auto };
    });
    if (d.abwesend.some((x) => x.id === f.id)) setze(zurueckholen(d, f.id, jetzt));
  }

  // 4. Nachziehen
  for (const s of aktive)
    for (const f of alle()) {
      if (f.spieler !== s.id) continue;
      const neu = nachziehen(f, s);
      if (neu !== f) ersetze(f.id, () => neu);
    }

  // 5. Fehlende setzen
  const fehlt = aktive.filter((s) => !hat(s));
  if (fehlt.length) {
    const ganz = gefechtsDaten(d);
    const liste = stockListe(d);
    const gruppe = ganz.figuren.find((f) => f.spieler);
    const stock = stockVon(ganz.start ?? gruppe, liste);
    const plaetze = freieFelder(ganz, stock, fehlt.length, ganz.start ? { nahe: ganz.start, radius: ganz.start.r } : gruppe ? { nahe: gruppe } : {});
    const farben = new Set(alle().map((f) => f.farbe));
    const neue = fehlt.map((s, i): GkFigur => {
      const farbe = FIGUR_FARBEN.find((f) => !farben.has(f)) ?? FIGUR_FARBEN[(alle().length + i) % FIGUR_FARBEN.length];
      farben.add(farbe);
      return aufEbene(
        {
          id: neueId(),
          name: s.name,
          ...plaetze[i],
          groesse: 1,
          farbe,
          ...(s.bild ? { bild: s.bild } : {}),
          spieler: s.id,
          ...(s.bogen ? { bogen: s.bogen } : {}),
          t: jetzt,
          auto: { name: s.name, bild: s.bild ?? '', bogen: s.bogen ?? '' },
        },
        stock,
        liste,
      );
    });
    setze({ ...d, figuren: [...d.figuren, ...neue] });
  }
  if (!geaendert) return roh;
  const { abwesend, ...rest } = d;
  return abwesend.length || 'abwesend' in roh ? d : rest;
}

// ---------- Editor: Stand vom Server übernehmen ----------

/**
 * Figuren, die der Server ergänzt, ausgeblendet oder zurückgeholt hat, in den offenen Editor übernehmen; `lokal`
 * unverändert, wenn nichts fehlt. Nur vom Server verwaltete (`auto`), damit gerade Gelöschtes nicht wiederkommt.
 */
export function figurenVomServer(lokal: GefechtsDaten, server: Pick<GefechtsDaten, 'figuren' | 'abwesend' | 'kampf'>): GefechtsDaten {
  let d = lokal;
  const alle = () => [...d.figuren, ...d.abwesend];
  for (const [quelle, da] of [[server.figuren, true], [server.abwesend, false]] as const)
    for (const s of quelle) {
      if (!s.auto || !s.spieler) continue;
      const f = alle().find((x) => x.id === s.id);
      if (!f) {
        if (s.auto.weg || alle().some((x) => x.spieler === s.spieler)) continue;
        const t = da ? server.kampf?.teilnehmer.find((x) => x.id === s.id) : undefined;
        d = da
          ? { ...d, figuren: [...d.figuren, s], ...(t && d.kampf ? { kampf: einreihen(d.kampf, t) } : {}) }
          : { ...d, abwesend: [...d.abwesend, s] };
        continue;
      }
      let neu = f;
      if (JSON.stringify(f.auto) !== JSON.stringify(s.auto)) {
        neu = { ...f, auto: s.auto, spieler: s.spieler };
        // Nachgezogenes nur, wenn hier noch der alte automatische Wert steht
        for (const k of AUTO)
          if (typeof s.auto[k] === 'string' && f.auto?.[k] === (f[k] ?? '')) {
            if (s[k]) neu[k] = s[k];
            else delete neu[k];
          }
      }
      if (neu !== f) {
        const je = (x: GkFigur) => (x.id === f.id ? neu : x);
        d = { ...d, figuren: d.figuren.map(je), abwesend: d.abwesend.map(je) };
      }
      const hier = d.figuren.some((x) => x.id === s.id);
      if (hier && !da && s.auto.weg && !f.auto?.weg) d = abwesendSetzen(d, s.id);
      else if (!hier && da && f.auto?.weg && !s.auto.weg) d = zurueckholen(d, s.id, s.t);
    }
  return d;
}
