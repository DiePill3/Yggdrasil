// Zusätze der 3D-Ansicht (P21): Licht nach Tageszeit, bewegtes Wasser, Bäume und Felsen als instanzierte Modelle.
// Nur in den 3D-Chunk geladen (Kartenmaler3D.tsx); alles aus dem Raster berechnet, nichts gespeichert.
import * as THREE from 'three';
import { GELAENDE, ZELLE } from '../kartenmaler';
import type { Bruecke } from '../kartenmaler';
import type { Belegt } from '../kartenstil';
import { hoeheBei } from '../hoehenfeld';
import type { GrafikStufe } from '../grafik';

const idx = (name: string) => GELAENDE.findIndex((g) => g.name === name);
const WALD = idx('Wald');
const NADEL = idx('Nadelwald');
const DSCHUNGEL = idx('Dschungel');
const BERG = idx('Gebirge');
const OEDLAND = idx('Ödland');
const TUNDRA = idx('Tundra');

const hash = (x: number, y: number) => {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const klemmen = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const glatt = (a: number, b: number, v: number) => {
  const t = klemmen((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const farbe = (a: string, b: string, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), klemmen(t));

// ---------- Tageszeit ----------

export interface Tageslicht {
  /** Richtung zur Sonne (bzw. zum Mond), Länge 1 */
  richtung: THREE.Vector3;
  sonne: THREE.Color;
  sonnenStaerke: number;
  himmel: THREE.Color;
  hemiOben: THREE.Color;
  hemiUnten: THREE.Color;
  hemiStaerke: number;
}

/**
 * Licht für eine Uhrzeit (0–24): Sonne geht im Osten (+x) auf, steht mittags im Süden (+z, unten auf der Karte),
 * geht im Westen unter; nachts bläuliches Mondlicht von schräg oben.
 */
export function tageslicht(stunde: number): Tageslicht {
  const h = ((stunde % 24) + 24) % 24;
  const a = (Math.PI * (h - 6)) / 12;
  const hoehe = Math.sin(a); // > 0 am Tag
  const tag = glatt(-0.08, 0.25, hoehe);
  const daemmer = glatt(-0.15, 0.05, hoehe) * (1 - glatt(0.05, 0.45, hoehe));
  if (hoehe > -0.05) {
    const elev = Math.max(0.08, hoehe) * 1.15;
    const richtung = new THREE.Vector3(Math.cos(a), elev, Math.sin(a) * 0.75 + 0.25).normalize();
    return {
      richtung,
      sonne: farbe('#ffb37a', '#fff6e6', glatt(0.05, 0.5, hoehe)),
      sonnenStaerke: 0.4 + 2.0 * tag,
      himmel: farbe('#e9b08a', '#cfdde6', glatt(0.02, 0.4, hoehe)).lerp(new THREE.Color('#3a4560'), 1 - tag),
      hemiOben: farbe('#f3d2c0', '#eef4ff', glatt(0.05, 0.4, hoehe)),
      hemiUnten: new THREE.Color('#5d5140'),
      hemiStaerke: 0.45 + 0.95 * tag + daemmer * 0.2,
    };
  }
  // Nacht: Mond gegenüber
  const richtung = new THREE.Vector3(-Math.cos(a) * 0.6, 0.8, 0.35).normalize();
  return {
    richtung,
    sonne: new THREE.Color('#9fb6e8'),
    sonnenStaerke: 0.55,
    himmel: new THREE.Color('#141b2b'),
    hemiOben: new THREE.Color('#5a6d96'),
    hemiUnten: new THREE.Color('#1c1a22'),
    hemiStaerke: 0.45,
  };
}

// ---------- Wasser ----------

/** Normalenkarte für kleine Wellen (kachelbar, einmal erzeugt) */
let wellenTextur: THREE.CanvasTexture | null = null;
export function wellenNormalen(): THREE.CanvasTexture {
  if (wellenTextur) return wellenTextur;
  const N = 128;
  const hoehe = new Float32Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let v = 0;
      // Summe kachelbarer Sinuswellen in mehreren Richtungen
      for (const [fx, fy, amp, ph] of [
        [3, 1, 1, 0.3],
        [-2, 3, 0.8, 1.7],
        [5, -2, 0.5, 2.4],
        [1, 6, 0.35, 0.9],
        [-7, -3, 0.25, 4.1],
      ])
        v += amp * Math.sin(((x * fx + y * fy) / N) * Math.PI * 2 + ph);
      hoehe[y * N + x] = v + (hash(x, y) - 0.5) * 0.15;
    }
  const c = document.createElement('canvas');
  c.width = N;
  c.height = N;
  const ctx = c.getContext('2d')!;
  const bild = ctx.createImageData(N, N);
  const h = (x: number, y: number) => hoehe[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * 0.6;
      const dy = (h(x, y + 1) - h(x, y - 1)) * 0.6;
      const n = new THREE.Vector3(-dx, -dy, 1).normalize();
      const i = (y * N + x) * 4;
      bild.data[i] = (n.x * 0.5 + 0.5) * 255;
      bild.data[i + 1] = (n.y * 0.5 + 0.5) * 255;
      bild.data[i + 2] = (n.z * 0.5 + 0.5) * 255;
      bild.data[i + 3] = 255;
    }
  ctx.putImageData(bild, 0, 0);
  wellenTextur = new THREE.CanvasTexture(c);
  wellenTextur.wrapS = wellenTextur.wrapT = THREE.RepeatWrapping;
  return wellenTextur;
}

/** Wasserfläche: halb durchsichtig, spiegelnd, Wellen wandern mit der Zeit (`bewegen(t)` je Bild) */
export function wasserFlaeche(B: number, H: number) {
  const basis = wellenNormalen();
  const a = basis.clone();
  a.repeat.set(B / 6, H / 6);
  const mat = new THREE.MeshStandardMaterial({
    color: '#3d6d96',
    transparent: true,
    opacity: 0.72,
    roughness: 0.18,
    metalness: 0.05,
    normalMap: a,
    normalScale: new THREE.Vector2(0.35, 0.35),
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(B, H), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 1;
  mesh.receiveShadow = true;
  return {
    mesh,
    bewegen(t: number) {
      a.offset.set((t * 0.012) % 1, (t * 0.007) % 1);
    },
  };
}

// ---------- Bäume und Felsen ----------

interface Ding {
  x: number;
  y: number;
  s: number;
  dreh: number;
}

/** Wie viele je Zelle (Stufe mittel / hoch) und Obergrenze */
const DICHTE: Record<Exclude<GrafikStufe, 'niedrig'>, { baum: number; fels: number; max: number }> = {
  mittel: { baum: 0.55, fels: 0.3, max: 14000 },
  hoch: { baum: 1.4, fels: 0.7, max: 45000 },
};

function streuen(raster: Uint8Array, B: number, H: number, arten: number[], dichte: number, saat: number, max: number, belegt?: Belegt): Ding[] {
  const aus: Ding[] = [];
  const set = new Set(arten);
  for (let y = 0; y < H && aus.length < max; y++)
    for (let x = 0; x < B && aus.length < max; x++) {
      if (!set.has(raster[y * B + x])) continue;
      // Zellen am Waldrand etwas lichter
      const n = dichte * (0.7 + hash(x + saat, y) * 0.6);
      const ganz = Math.floor(n) + (hash(x * 3 - saat, y * 7) < n - Math.floor(n) ? 1 : 0);
      for (let k = 0; k < ganz; k++) {
        const px = x + 0.12 + hash(x * 13 + k, y * 5 + saat) * 0.76;
        const py = y + 0.12 + hash(x * 7 - saat, y * 11 + k) * 0.76;
        // Flüsse und Wege bleiben frei (P32)
        if (belegt && (belegt(px, py) || belegt(px - 0.15, py) || belegt(px + 0.15, py) || belegt(px, py - 0.15) || belegt(px, py + 0.15))) continue;
        aus.push({
          x: px,
          y: py,
          s: 0.75 + hash(x + k * 17, y - saat) * 0.5,
          dreh: hash(x - k, y + saat * 3) * Math.PI * 2,
        });
      }
    }
  return aus;
}

interface Teil {
  mesh: THREE.InstancedMesh;
  dinge: Ding[];
  /** Lage des Teils über dem Fußpunkt (Weltgröße 1 = Zelle) und Streckung */
  dy: number;
  sy?: number;
}

/**
 * Bäume (Laub-, Nadel-, Dschungelbaum) und Felsen auf den passenden Geländezellen.
 * `setzen(feld, U)` stellt sie auf das Gelände (bei Überhöhungs-Änderung erneut aufrufen).
 */
export function baeumeUndFelsen(raster: Uint8Array, B: number, H: number, stufe: Exclude<GrafikStufe, 'niedrig'>, belegt?: Belegt) {
  const d = DICHTE[stufe];
  const gruppe = new THREE.Group();
  const teile: Teil[] = [];
  const stamm = new THREE.CylinderGeometry(0.025, 0.035, 0.16, 5);
  const stammMat = new THREE.MeshStandardMaterial({ color: '#5b4128', roughness: 1 });
  const laubMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, flatShading: true });
  const felsMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, flatShading: true });

  const teil = (geo: THREE.BufferGeometry, mat: THREE.Material, dinge: Ding[], dy: number, farben?: [string, string], sy?: number) => {
    if (!dinge.length) return;
    const mesh = new THREE.InstancedMesh(geo, mat, dinge.length);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (farben) {
      const a = new THREE.Color(farben[0]);
      const b = new THREE.Color(farben[1]);
      dinge.forEach((x, i) => mesh.setColorAt(i, a.clone().lerp(b, hash(Math.round(x.x * 31), Math.round(x.y * 17)))));
    }
    gruppe.add(mesh);
    teile.push({ mesh, dinge, dy, sy });
  };

  const laub = streuen(raster, B, H, [WALD], d.baum, 3, d.max, belegt);
  const nadel = streuen(raster, B, H, [NADEL], d.baum * 1.1, 5, d.max, belegt);
  const dschungel = streuen(raster, B, H, [DSCHUNGEL], d.baum * 0.9, 7, d.max, belegt);
  const fels = streuen(raster, B, H, [BERG, OEDLAND, TUNDRA].filter((i) => i >= 0), d.fels, 11, d.max, belegt).map((f) => ({
    ...f,
    s: f.s * (raster[Math.floor(f.y) * B + Math.floor(f.x)] === BERG ? 1.3 : 0.7),
  }));

  teil(stamm, stammMat, [...laub, ...nadel, ...dschungel], 0.08);
  teil(new THREE.IcosahedronGeometry(0.16, 0), laubMat, laub, 0.26, ['#3f6b2a', '#6d8f35'], 0.9);
  teil(new THREE.ConeGeometry(0.13, 0.42, 6), laubMat.clone(), nadel, 0.33, ['#244a32', '#3d6340']);
  teil(new THREE.IcosahedronGeometry(0.21, 0), laubMat.clone(), dschungel, 0.28, ['#2f6a2a', '#4f8a2c'], 0.75);
  teil(new THREE.DodecahedronGeometry(0.11, 0), felsMat, fels, 0.03, ['#77706a', '#a39b8f'], 0.6);

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const achse = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const sk = new THREE.Vector3();
  return {
    gruppe,
    anzahl: laub.length + nadel.length + dschungel.length + fels.length,
    setzen(feld: Float32Array, U: number) {
      for (const t of teile) {
        t.dinge.forEach((x, i) => {
          const boden = Math.max(0, hoeheBei(feld, B, H, x.x, x.y)) * U;
          q.setFromAxisAngle(achse, x.dreh);
          sk.set(x.s, x.s * (t.sy ?? 1), x.s);
          pos.set(x.x - B / 2, boden + t.dy * x.s, x.y - H / 2);
          m.compose(pos, q, sk);
          t.mesh.setMatrixAt(i, m);
        });
        t.mesh.instanceMatrix.needsUpdate = true;
        t.mesh.computeBoundingSphere();
      }
    },
  };
}

/**
 * Brücken und Fähren (N9) als einfache Modelle: Fahrbahn mit zwei Geländern bzw. Reihe kurzer Bohlen auf dem Wasser.
 * Liegen auf dem höheren der beiden Ufer; `dm` = halb durchsichtig wie in 2D.
 */
export function brueckenModelle(liste: Bruecke[], B: number, H: number, dm: (b: Bruecke) => boolean) {
  const gruppe = new THREE.Group();
  const wuerfel = new THREE.BoxGeometry(1, 1, 1);
  const stoff = (color: string, zart: boolean) => new THREE.MeshLambertMaterial({ color, transparent: zart, opacity: zart ? 0.55 : 1 });
  const mat = [false, true].map((z) => ({ holz: stoff('#b98f5e', z), kante: stoff('#6b4526', z) }));
  const teile: { o: THREE.Object3D; b: Bruecke }[] = [];
  const balken = (o: THREE.Object3D, m: THREE.Material, x: number, y: number, z: number, l: number, h: number, w: number) => {
    const k = new THREE.Mesh(wuerfel, m);
    k.position.set(x, y, z);
    k.scale.set(l, h, w);
    k.castShadow = k.receiveShadow = true;
    o.add(k);
  };
  for (const b of liste) {
    const { holz, kante } = mat[dm(b) ? 1 : 0];
    const o = new THREE.Group();
    if (b.faehre) {
      const q = b.punkte ?? [];
      let s = 0;
      for (let i = 2; i < q.length; i += 2) {
        const l = Math.hypot(q[i] - q[i - 2], q[i + 1] - q[i - 1]);
        s += l;
        if (s < 0.9) continue;
        s = 0;
        const strich = new THREE.Group();
        strich.position.set(q[i] - B / 2, 0.04, q[i + 1] - H / 2);
        strich.rotation.y = -Math.atan2(q[i + 1] - q[i - 1], q[i] - q[i - 2]);
        balken(strich, holz, 0, 0, 0, 0.45, 0.02, 0.1);
        gruppe.add(strich);
      }
      continue;
    }
    const w = b.breite / ZELLE;
    balken(o, holz, 0, 0, 0, b.laenge, 0.05, w);
    for (const seite of [-1, 1]) {
      balken(o, kante, 0, 0.13, (seite * w) / 2, b.laenge, 0.03, 0.04);
      for (const x of [-0.5, 0, 0.5]) balken(o, kante, x * (b.laenge - 0.05), 0.06, (seite * w) / 2, 0.05, 0.16, 0.05);
    }
    o.rotation.y = -b.winkel;
    gruppe.add(o);
    teile.push({ o, b });
  }
  return {
    gruppe,
    setzen(feld: Float32Array, U: number) {
      for (const { o, b } of teile) {
        const dx = (Math.cos(b.winkel) * b.laenge) / 2;
        const dy = (Math.sin(b.winkel) * b.laenge) / 2;
        const h = Math.max(0.02, hoeheBei(feld, B, H, b.x - dx, b.y - dy), hoeheBei(feld, B, H, b.x + dx, b.y + dy), hoeheBei(feld, B, H, b.x, b.y));
        o.position.set(b.x - B / 2, h * U + 0.05, b.y - H / 2);
      }
    },
  };
}

/** Feine Körnung für die Geländetextur (multipliziert, kachelbar) */
export function koernungZeichnen(ctx: CanvasRenderingContext2D, w: number, h: number, S: number) {
  const N = 64;
  const c = document.createElement('canvas');
  c.width = N;
  c.height = N;
  const k = c.getContext('2d')!;
  const bild = k.createImageData(N, N);
  for (let i = 0; i < N * N; i++) {
    const v = 255 - hash(i % N, (i / N) | 0) * 34;
    bild.data[i * 4] = v;
    bild.data[i * 4 + 1] = v;
    bild.data[i * 4 + 2] = v;
    bild.data[i * 4 + 3] = 255;
  }
  k.putImageData(bild, 0, 0);
  const muster = ctx.createPattern(c, 'repeat');
  if (!muster) return;
  muster.setTransform(new DOMMatrix([S / 16, 0, 0, S / 16, 0, 0]));
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = muster;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}
