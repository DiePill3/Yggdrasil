// Pins im Kartenmaler bündeln (P31): Was auf dem Bildschirm zu nah beieinander liegt, wird zu einer Zahl.
// Gezählt wird nur, was hineingegeben wird. Spieler bekommen verborgene Pins gar nicht erst (sichtbarkeit.mjs),
// ausgeblendete Ebenen lässt der Aufrufer weg. Prüffälle: `npm run pruefen:kartenfein`.

export interface BuendelPunkt {
  id: string;
  x: number;
  y: number;
}
export interface Buendel<P extends BuendelPunkt> {
  /** Mitte aller Pins des Bündels */
  x: number;
  y: number;
  pins: P[];
}

/** Größte Vergrößerung im Kartenmaler; dort liegt jeder Pin einzeln, auch wenn zwei auf derselben Stelle stehen */
export const MAX_ZOOM = 8;
/** So nah (Bildpunkte) dürfen sich zwei Pins kommen, bevor sie zusammenfallen */
const MIN_PX = 24;

/** Größenfaktor der Ortsgrafiken: wächst mit dem Zoom, aber gebremst (Wurzel) */
export const pinFaktorBei = (k: number) => Math.max(0.45, Math.min(2.5, 1 / Math.sqrt(k)));

/** Bündelabstand in Zellen bei Zoom `k` (`zelle` = Bildpunkte je Zelle bei Zoom 1); 0 = nichts bündeln */
export function buendelAbstand(k: number, zelle: number): number {
  if (k >= MAX_ZOOM * 0.98) return 0;
  return Math.max(MIN_PX * pinFaktorBei(k), MIN_PX / k) / zelle;
}

/** Ein Durchgang: Jede Gruppe kommt zur nächsten, deren erste Mitte höchstens `abstand` entfernt ist, sonst beginnt sie eine neue */
function durchgang<P extends BuendelPunkt>(gruppen: Buendel<P>[], abstand: number): Buendel<P>[] {
  const aus: (Buendel<P> & { ax: number; ay: number })[] = [];
  const gitter = new Map<string, typeof aus>();
  for (const g of gruppen) {
    const gx = Math.floor(g.x / abstand);
    const gy = Math.floor(g.y / abstand);
    let bestes: (typeof aus)[number] | undefined;
    let weite = abstand;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const b of gitter.get(`${gx + i},${gy + j}`) ?? []) {
          const d = Math.hypot(b.ax - g.x, b.ay - g.y);
          if (d <= weite) {
            weite = d;
            bestes = b;
          }
        }
    if (bestes) {
      const n = bestes.pins.length;
      const m = g.pins.length;
      bestes.x = (bestes.x * n + g.x * m) / (n + m);
      bestes.y = (bestes.y * n + g.y * m) / (n + m);
      bestes.pins.push(...g.pins);
      continue;
    }
    const neu = { x: g.x, y: g.y, pins: [...g.pins], ax: g.x, ay: g.y };
    aus.push(neu);
    const k = `${gx},${gy}`;
    const l = gitter.get(k);
    if (l) l.push(neu);
    else gitter.set(k, [neu]);
  }
  return aus.map(({ x, y, pins }) => ({ x, y, pins }));
}

/**
 * Pins gruppieren, bis keine zwei Mitten näher als etwa `abstand` beieinander liegen – so überdeckt keine Zahl einen
 * einzelnen Pin. Verschieben der Ansicht ändert nichts, nur der Zoom. `allein` = Pins, die immer einzeln bleiben (Auswahl).
 */
export function pinsBuendeln<P extends BuendelPunkt>(pins: P[], abstand: number, allein?: (p: P) => boolean): Buendel<P>[] {
  const einzeln = (p: P): Buendel<P> => ({ x: p.x, y: p.y, pins: [p] });
  if (!(abstand > 0)) return pins.map(einzeln);
  let gruppen = pins.filter((p) => !allein?.(p)).map(einzeln);
  for (let i = 0; i < 8; i++) {
    const n = gruppen.length;
    gruppen = durchgang(gruppen, abstand);
    if (gruppen.length === n) break;
  }
  return allein ? [...gruppen, ...pins.filter(allein).map(einzeln)] : gruppen;
}

/** Zoom, bei dem das Bündel in mindestens zwei Teile zerfällt; immer ein spürbarer Schritt hinein */
export function zoomZumAufloesen(pins: BuendelPunkt[], k: number, zelle: number): number {
  let n = Math.min(MAX_ZOOM, k * 1.5);
  while (n < MAX_ZOOM && pinsBuendeln(pins, buendelAbstand(n, zelle)).length < 2) n = Math.min(MAX_ZOOM, n * 1.15);
  return n;
}
