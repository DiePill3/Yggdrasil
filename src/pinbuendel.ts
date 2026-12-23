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

/**
 * Pins gruppieren: Jeder kommt zum nächsten Bündel, dessen erster Pin höchstens `abstand` entfernt ist, sonst beginnt er
 * ein neues. Verschieben der Ansicht ändert nichts, nur der Zoom. `allein` = Pins, die immer einzeln bleiben (Auswahl).
 */
export function pinsBuendeln<P extends BuendelPunkt>(pins: P[], abstand: number, allein?: (p: P) => boolean): Buendel<P>[] {
  const aus: Buendel<P>[] = [];
  const gitter = new Map<string, Buendel<P>[]>();
  for (const p of pins) {
    const neu = { x: p.x, y: p.y, pins: [p] };
    if (!(abstand > 0) || allein?.(p)) {
      aus.push(neu);
      continue;
    }
    const gx = Math.floor(p.x / abstand);
    const gy = Math.floor(p.y / abstand);
    let bestes: Buendel<P> | undefined;
    let weite = abstand;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const b of gitter.get(`${gx + i},${gy + j}`) ?? []) {
          const d = Math.hypot(b.pins[0].x - p.x, b.pins[0].y - p.y);
          if (d <= weite) {
            weite = d;
            bestes = b;
          }
        }
    if (bestes) bestes.pins.push(p);
    else {
      aus.push(neu);
      const k = `${gx},${gy}`;
      const l = gitter.get(k);
      if (l) l.push(neu);
      else gitter.set(k, [neu]);
    }
  }
  for (const b of aus) {
    b.x = b.pins.reduce((s, p) => s + p.x, 0) / b.pins.length;
    b.y = b.pins.reduce((s, p) => s + p.y, 0) / b.pins.length;
  }
  return aus;
}

/** Zoom, bei dem das Bündel in mindestens zwei Teile zerfällt; immer ein spürbarer Schritt hinein */
export function zoomZumAufloesen(pins: BuendelPunkt[], k: number, zelle: number): number {
  let n = Math.min(MAX_ZOOM, k * 1.5);
  while (n < MAX_ZOOM && pinsBuendeln(pins, buendelAbstand(n, zelle)).length < 2) n = Math.min(MAX_ZOOM, n * 1.15);
  return n;
}
