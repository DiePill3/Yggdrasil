// Aussehen der Flüsse und Wege im Kartenmaler (P32): macht aus den Verläufen (kartenlinien.ts) eine Liste flacher
// Schichten von unten nach oben. SVG (Editor, PNG, Vorschau, Export) und Leinwand (Geländetextur in 3D) zeichnen
// dieselbe Liste. Gleiche Schichten aller Linien liegen in einem Pfad – so verschmelzen Zuflüsse und Kreuzungen.
import { GELAENDE, ZELLE, hash } from './kartenmaler';
import type { GrafikStufe } from './grafik';
import { bandPfad, mittelPfad, saatVon } from './kartenlinien';
import type { Stueck, Verlauf } from './kartenlinien';
import { TINTE, mischen } from './kartenstil';

export interface Schicht {
  d: string;
  fuellung?: string;
  strich?: string;
  /** Strichstärke in Bildpunkten bei Zoom 1 */
  staerke?: number;
  strichelung?: number[];
  deckkraft?: number;
  /** Mündung: Farbe geht von (x0, y0) nach (x1, y1) in `farbe` über und läuft ins Durchsichtige aus */
  auslauf?: { x0: number; y0: number; x1: number; y1: number; farbe: string };
}

export interface LinienPalette {
  wasser: string;
  tiefe: string;
  /** Seichtes Wasser vor der Küste: darin löst sich die Mündung auf */
  seicht: string;
  glanz: string;
  /** Saum am Ufer je Geländeart: feuchter Boden, Kies, Eis … */
  aue: string[];
  ufer: string[];
  belag: string[];
  rand: string[];
  rille: string[];
}

const je = (namen: Record<string, string>, sonst: string) => [...GELAENDE.map((g) => namen[g.name] ?? sonst), sonst];
/** Untergrund „ohne Gelände“ steht am Ende der Listen */
const stelle = (art: number) => (art < GELAENDE.length ? art : GELAENDE.length);

const AUE = je(
  { Grasland: '#6f9150', Acker: '#8a9a50', Wüste: '#a3aa62', Ödland: '#87835c', Wald: '#4c6b42', Nadelwald: '#3d5c4c', Dschungel: '#3f6e3a', Sumpf: '#566a4e', Tundra: '#a9bcc2', Gebirge: '#75695e' },
  '#b7a67c',
);
const BELAG = je(
  { Grasland: '#cfb384', Acker: '#c9a76f', Wüste: '#d3b176', Ödland: '#c2b092', Wald: '#b39b70', Nadelwald: '#ab9a78', Dschungel: '#b08f5e', Sumpf: '#a2906d', Tundra: '#c0bcae', Gebirge: '#bdb09d' },
  '#cdb486',
);

/**
 * `karte` = gedämpfte Farben der gezeichneten Karte, `gelaende` = kräftige Farben der 3D-Textur,
 * `fern` = Übersicht großer Karten: mehr Kontrast, weil jede Linie nur ein, zwei Bildpunkte breit ist
 */
export const PALETTE: Record<'karte' | 'gelaende' | 'fern', LinienPalette> = {
  karte: {
    wasser: '#b3cdca',
    tiefe: '#8fb3b9',
    seicht: '#cfdbd2',
    glanz: '#f1f6ee',
    aue: AUE,
    ufer: AUE.map((f) => mischen(f, TINTE, 0.55)),
    belag: BELAG,
    rand: BELAG.map((f) => mischen(f, TINTE, 0.62)),
    rille: BELAG.map((f) => mischen(f, TINTE, 0.34)),
  },
  gelaende: {
    wasser: '#5d8fae',
    tiefe: '#3d6d96',
    seicht: '#6a98b4',
    glanz: '#c4dbe4',
    aue: AUE,
    ufer: AUE.map((f) => mischen(f, TINTE, 0.4)),
    belag: BELAG,
    rand: BELAG.map((f) => mischen(f, TINTE, 0.5)),
    rille: BELAG.map((f) => mischen(f, TINTE, 0.3)),
  },
  fern: {
    wasser: '#6fa0b2',
    tiefe: '#5f8fa3',
    seicht: '#b3cdca',
    glanz: '#f1f6ee',
    aue: AUE,
    ufer: AUE.map((f) => mischen(f, '#2f5f78', 0.75)),
    belag: BELAG.map((f) => mischen(f, '#fff3d2', 0.35)),
    rand: BELAG.map(() => '#6b4526'),
    rille: BELAG,
  },
};

/**
 * Mindestbreite (halbe, in Zellen) für einen Zoom `k`, damit Linien in der Übersicht großer Karten erkennbar bleiben;
 * 0 = nah genug, volle Grafik. In Stufen, damit beim Zoomen selten neu gerechnet wird.
 */
export const fernBreite = (k: number) => (k >= 0.6 ? 0 : k >= 0.35 ? 0.15 : k >= 0.2 ? 0.26 : k >= 0.12 ? 0.42 : 0.7);

/** Ab dieser Breite (Bildpunkte bei Zoom 1) ist ein Weg eine Straße mit Fahrrillen */
export const STRASSE_AB = 4.5;
const PFLASTER_AB = 7.5;

/** Abschnitte gleichen Untergrunds; kurze Fetzen gehören zum Abschnitt davor */
function abschnitte(s: Stueck): { art: number; von: number; bis: number }[] {
  const aus: { art: number; von: number; bis: number }[] = [];
  for (let i = s.von; i <= s.bis; i++) {
    const a = aus[aus.length - 1];
    if (a && a.art === s.grund[i]) a.bis = i;
    else aus.push({ art: s.grund[i], von: i, bis: i });
  }
  for (let k = 1; k < aus.length; k++)
    if (aus[k].bis - aus[k].von < 2 || aus[k].art === aus[k - 1].art) {
      aus[k - 1].bis = aus[k].bis;
      aus.splice(k--, 1);
    }
  return aus;
}

/** Sammelt Pfade gleicher Farbe zu einer Schicht */
class Sammler {
  private pfade = new Map<string, string>();
  dazu(farbe: string, d: string) {
    if (d) this.pfade.set(farbe, (this.pfade.get(farbe) ?? '') + d);
  }
  flaechen(deckkraft?: number): Schicht[] {
    return [...this.pfade].map(([fuellung, d]) => ({ d, fuellung, deckkraft }));
  }
  striche(staerke: number, deckkraft?: number, strichelung?: number[]): Schicht[] {
    return [...this.pfade].map(([strich, d]) => ({ d, strich, staerke, deckkraft, strichelung }));
  }
}

/** Band je Untergrund; die Abschnitte überlappen um einen Punkt, damit keine Naht bleibt */
function baender(ziel: Sammler, s: Stueck, farben: string[], halb: (i: number) => number, schritt = 1, ueberlappen = true) {
  const a = abschnitte(s);
  const uebergaenge: [string, string][] = [];
  a.forEach((x, k) => {
    const von = k && ueberlappen ? Math.max(s.von, x.von - 1) : k ? x.von - 1 : x.von;
    // an offenen Seiten gerade abschneiden: dort beginnt das Wasser
    ziel.dazu(farben[stelle(x.art)], bandPfad(s.p, halb, von, x.bis, k === 0 && s.von === 0, k === a.length - 1 && s.bis === s.halb.length - 1, schritt));
    // Übergang zwischen zwei Untergründen in Mischfarbe
    if (k && ueberlappen) uebergaenge.push([mischen(farben[stelle(a[k - 1].art)], farben[stelle(x.art)], 0.5), bandPfad(s.p, halb, Math.max(s.von, x.von - 2), Math.min(x.bis, x.von + 1), false, false)]);
  });
  for (const [farbe, d] of uebergaenge) ziel.dazu(farbe, d);
}

function fluesse(liste: Verlauf[], f: LinienPalette, fein: boolean): Schicht[] {
  const aue2 = new Sammler();
  const aue1 = new Sammler();
  const ufer = new Sammler();
  const wasser = new Sammler();
  const tiefe = new Sammler();
  const hell = new Sammler();
  const dunkel = new Sammler();
  const im = new Sammler();
  const muendungen: Schicht[] = [];
  for (const v of liste) {
    const saat = saatVon({ id: v.id, punkte: v.p });
    if (!v.stuecke.length) {
      // Ganz im Wasser gezeichnet: als Strömung erkennbar, damit die Linie nicht verschwindet
      im.dazu(f.tiefe, bandPfad(v.p, (i) => v.halb[i], 0, v.halb.length - 1, true, true));
      continue;
    }
    for (const s of v.stuecke) {
      const m = s.halb.length;
      const offenVon = s.von > 0;
      const offenBis = s.bis < m - 1;
      const kreis = (i: number, plus: number) => s.halb[i] + plus;
      if (fein) {
        baender(aue2, s, f.aue, (i) => kreis(i, 0.5), 2, false);
        baender(aue1, s, f.aue, (i) => kreis(i, 0.24), 2, false);
      }
      // Volles Wasser reicht, bis beide Ufer im Wasser liegen, dann läuft es aus; die Uferlinie wird bis dahin dünner
      const a = offenVon ? s.vollVon : 0;
      const b = offenBis ? s.vollBis : m - 1;
      const duenner = (i: number) => (i > s.bis ? (b - i) / (b - s.bis) : i < s.von ? (i - a) / (s.von - a) : 1);
      baender(ufer, { ...s, von: a, bis: b }, f.ufer, (i) => kreis(i, (0.045 + s.halb[i] * 0.1) * duenner(i)));
      wasser.dazu(f.wasser, bandPfad(s.p, (i) => s.halb[i], a, b, !offenVon, !offenBis));
      const auslauf = (kante: number, spitze: number, d: string) =>
        d && muendungen.push({ d, fuellung: f.wasser, auslauf: { x0: s.p[kante * 2] * ZELLE, y0: s.p[kante * 2 + 1] * ZELLE, x1: s.p[spitze * 2] * ZELLE, y1: s.p[spitze * 2 + 1] * ZELLE, farbe: f.seicht } });
      if (offenBis) auslauf(b, m - 1, bandPfad(s.p, (i) => s.halb[i], Math.max(0, b - 1), m - 1, false, true));
      if (offenVon) auslauf(a, 0, bandPfad(s.p, (i) => s.halb[i], 0, Math.min(m - 1, a + 1), true, false));
      if (!fein) continue;
      // Tiefe Rinne: in Kurven gleichmäßig, zur Mündung hin auslaufend
      const rinne = (i: number) => s.halb[i] * 0.56 * Math.min(1, offenBis ? Math.max(0.05, (b - 1 - i) / 5) : 1, offenVon ? Math.max(0.05, (i - a - 1) / 5) : 1);
      tiefe.dazu(f.tiefe, bandPfad(s.p, rinne, a, b, true, true));
      // Strömung: kurze Linien längs des Laufs, nur wo Platz ist
      for (let i = s.von + 1; i + 3 < s.bis; i += 3) {
        if (s.halb[i] < 0.13) continue;
        const r = hash(i, saat);
        if (r > 0.72) continue;
        const seite = (hash(i * 7, saat + 3) - 0.5) * 1.1;
        const n = r < 0.3 ? 3 : 2;
        const q: number[] = [];
        for (let k = i; k <= i + n; k++) {
          const dx = s.p[k * 2 + 2] - s.p[k * 2 - 2];
          const dy = s.p[k * 2 + 3] - s.p[k * 2 - 1];
          const l = Math.hypot(dx, dy) || 1;
          q.push(s.p[k * 2] - (dy / l) * s.halb[k] * seite, s.p[k * 2 + 1] + (dx / l) * s.halb[k] * seite);
        }
        (r < 0.45 ? hell : dunkel).dazu(r < 0.45 ? f.glanz : mischen(f.tiefe, TINTE, 0.35), mittelPfad(q));
      }
    }
  }
  return [
    ...im.flaechen(0.35),
    ...aue2.flaechen(0.16),
    ...aue1.flaechen(0.26),
    ...ufer.flaechen(fein ? undefined : 0.75),
    ...muendungen,
    ...wasser.flaechen(),
    ...tiefe.flaechen(0.75),
    ...dunkel.striche(0.35, 0.4),
    ...hell.striche(0.5, 0.75),
  ];
}

function wege(liste: Verlauf[], f: LinienPalette, fein: boolean, ueberWasser: boolean): Schicht[] {
  const saum = new Sammler();
  const rand = new Sammler();
  const belag = new Sammler();
  const mitte = new Sammler();
  const rillen = new Sammler();
  const steine = new Sammler();
  const furt = new Sammler();
  for (const v of liste) {
    const strasse = v.breite >= STRASSE_AB;
    const saat = saatVon({ id: v.id, punkte: v.p });
    if (ueberWasser || !v.stuecke.length) for (const w of v.wasser) furt.dazu(f.belag[1], mittelPfad(w));
    for (const s of v.stuecke) {
      if (fein) baender(saum, s, f.rille, (i) => s.halb[i] + (strasse ? 0.2 : 0.13), 2, false);
      baender(rand, s, f.rand, (i) => s.halb[i] + (strasse ? 0.07 : 0.04));
      baender(belag, s, f.belag, (i) => s.halb[i]);
      if (!fein) continue;
      const seitlich = (i: number, k: number) => {
        const a = Math.max(0, i - 1);
        const b = Math.min(s.halb.length - 1, i + 1);
        const dx = s.p[b * 2] - s.p[a * 2];
        const dy = s.p[b * 2 + 1] - s.p[a * 2 + 1];
        const l = Math.hypot(dx, dy) || 1;
        return [s.p[i * 2] - (dy / l) * s.halb[i] * k, s.p[i * 2 + 1] + (dx / l) * s.halb[i] * k];
      };
      if (!strasse) {
        // Pfad: hellere, ausgetretene Mitte
        for (const x of abschnitte(s)) mitte.dazu(mischen(f.belag[stelle(x.art)], '#fff6df', 0.4), bandPfad(s.p, (i) => s.halb[i] * 0.42, x.von, x.bis, true, true));
        continue;
      }
      for (const x of abschnitte(s))
        for (const seite of [-0.42, 0.42]) {
          const q: number[] = [];
          for (let i = x.von; i <= x.bis; i++) q.push(...seitlich(i, seite));
          rillen.dazu(f.rille[stelle(x.art)], mittelPfad(q));
        }
      if (v.breite >= PFLASTER_AB)
        // Breite Straße: einzelne Pflastersteine angedeutet
        for (let i = s.von; i < s.bis; i++)
          for (let k = 0; k < 3; k++) {
            if (hash(i * 3 + k, saat) > 0.5) continue;
            const [x, y] = seitlich(i, (hash(i, saat + k * 9) - 0.5) * 1.5);
            const w = Math.atan2(s.p[i * 2 + 3] - s.p[i * 2 + 1], s.p[i * 2 + 2] - s.p[i * 2]) + Math.PI / 2;
            const l = 0.07 + hash(k, i + saat) * 0.05;
            steine.dazu(f.rand[stelle(s.grund[i])], mittelPfad([x - Math.cos(w) * l, y - Math.sin(w) * l, x + Math.cos(w) * l, y + Math.sin(w) * l]));
          }
    }
  }
  return [
    ...furt.striche(1.6, 0.7, [3, 4]),
    ...saum.flaechen(0.3),
    ...rand.flaechen(fein ? undefined : 0.8),
    ...belag.flaechen(),
    ...mitte.flaechen(0.7),
    ...rillen.striche(0.7, 0.6),
    ...steine.striche(0.5, 0.5),
  ];
}

export interface LinienGruppe {
  /** „Nur DM“: halb durchsichtig und unter den übrigen Linien */
  dm: boolean;
  schichten: Schicht[];
}

/** Schichten aller Linien einer Ebene: Flüsse unter den Wegen. `ueberWasser`: Wege auch im Wasser zeigen (Brücken aus); `fern` = `fernBreite(k)` */
export function linienSchichten(verlauf: Verlauf[], stufe: GrafikStufe, palette: keyof typeof PALETTE = 'karte', ueberWasser = false, fern = 0): LinienGruppe[] {
  const f = PALETTE[palette];
  const fein = stufe !== 'niedrig' && !fern;
  const breiter = (h: number[]) => h.map((v) => Math.max(v, fern));
  const liste = fern ? verlauf.map((v) => ({ ...v, halb: breiter(v.halb), stuecke: v.stuecke.map((s) => ({ ...s, halb: breiter(s.halb) })) })) : verlauf;
  const aus: LinienGruppe[] = [];
  for (const art of ['fluss', 'weg'] as const)
    for (const dm of [true, false]) {
      const teil = liste.filter((v) => v.art === art && !!v.nurDm === dm);
      if (teil.length) aus.push({ dm, schichten: art === 'fluss' ? fluesse(teil, f, fein) : wege(teil, f, fein, ueberWasser) });
    }
  return aus;
}

/** Zeichnet die Schichten auf eine Leinwand (3D-Textur); `k` = Bildpunkte der Leinwand je Bildpunkt bei Zoom 1 */
export function schichtenMalen(ctx: CanvasRenderingContext2D, gruppen: LinienGruppe[], k: number, deckkraft = 1) {
  ctx.save();
  ctx.scale(k, k);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const g of gruppen)
    for (const s of g.schichten) {
      ctx.globalAlpha = (s.deckkraft ?? 1) * deckkraft * (g.dm ? 0.55 : 1);
      const pfad = new Path2D(s.d);
      if (s.fuellung) {
        if (s.auslauf) {
          const v = ctx.createLinearGradient(s.auslauf.x0, s.auslauf.y0, s.auslauf.x1, s.auslauf.y1);
          v.addColorStop(0, s.fuellung);
          v.addColorStop(0.4, s.auslauf.farbe + '78');
          v.addColorStop(1, s.auslauf.farbe + '00');
          ctx.fillStyle = v;
        } else ctx.fillStyle = s.fuellung;
        ctx.fill(pfad);
      }
      if (s.strich) {
        ctx.setLineDash(s.strichelung ?? []);
        ctx.strokeStyle = s.strich;
        ctx.lineWidth = s.staerke ?? 1;
        ctx.stroke(pfad);
      }
    }
  ctx.restore();
}
