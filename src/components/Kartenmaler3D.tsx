// 3D-Ansicht des Kartenmalers (N8): Gelände aus dem Höhenfeld, schräg von oben, mit Flüssen, Wegen, Pins und Beschriftungen.
// Wird nur nachgeladen (Kartenmaler.tsx → lazy), damit three.js in einem eigenen Chunk bleibt.
// Die 2D-Darstellung bleibt unberührt; Flüsse, Wege und Regionen werden hier eigens auf die Geländetextur gemalt.
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { KarteDaten, Pin } from '../kartenmaler';
import { GELAENDE, MEER, ZELLE, dekodieren, glatterPfad, schwerpunkt } from '../kartenmaler';
import { belegt, bruecken, mitTaelern, verlaeufe } from '../kartenlinien';
import type { Verlauf } from '../kartenlinien';
import { linienSchichten, schichtenMalen } from '../linienstil';
import { ORT_GROESSE, ortMalen, pinArt } from '../ortsgrafiken';
import { hoeheBei, hoehenfeld } from '../hoehenfeld';
import { gemessen, useGrafikStufe, zeichenZeiten } from '../grafik';
import type { GrafikStufe } from '../grafik';
import { GrafikWahl } from './GrafikWahl';
import { baeumeUndFelsen, brueckenModelle, koernungZeichnen, tageslicht, wasserFlaeche } from './kartenmaler3dSzene';
import { pinsBuendeln } from '../pinbuendel';
import { gruppenName } from '../gruppenmarker';
import type { GruppenMarker } from '../gruppenmarker';
import { GRUPPE_HOCH, gruppeMalen } from '../gruppenzeichen';
import '../styles/kartenmaler3d.css';

interface Props {
  /** Daten wie im 2D-Editor angezeigt (dort schon für Spieler gefiltert, wenn nötig) */
  daten: KarteDaten;
  /** Gruppenmarker (P35), wenn er zu sehen ist, und wer dazugehört */
  gruppe?: GruppenMarker;
  gruppeNamen?: string[];
  /** Doppelklick auf einen Pin: lässt er sich öffnen? */
  kannOeffnen?: (pin: Pin) => boolean;
  onOeffnen?: (pin: Pin, e: { clientX: number; clientY: number }) => void;
  onZweiD: () => void;
}

const HIMMEL = '#cfdde6';
const BERG = GELAENDE.findIndex((g) => g.name === 'Gebirge');
/** Augenhöhe in der Ich-Perspektive (Zellbreiten über dem Boden) */
const AUGE = 0.35;
const UEBERHOEHUNG = 2.5;

/** Schild (Sprite) und wo es steht; `px` = feste Bildschirmgröße, sonst wächst es mit der Welt */
interface Schild {
  sprite: THREE.Sprite;
  x: number;
  y: number;
  ueber: number;
  px?: [number, number];
}

interface Welt {
  renderer: THREE.WebGLRenderer;
  szene: THREE.Scene;
  kamera: THREE.PerspectiveCamera;
  steuerung: OrbitControls;
  /** alles, was aus den Kartendaten entsteht; wird bei neuen Daten verworfen */
  inhalt: THREE.Group | null;
  boden: THREE.Mesh | null;
  rand: THREE.Mesh | null;
  feld: Float32Array;
  b: number;
  h: number;
  u: number;
  schilder: Schild[];
  pins: THREE.Sprite[];
  /** Gruppenmarker (P35): eigenes Schild, nie in einem Bündel */
  gruppe: THREE.Sprite | null;
  /** Bündel naher Pins (P31): Schilder mit Zahl, `stand` = Kameralage und Pins, für die sie gelten */
  buendel: THREE.Group;
  buendelStand: string;
  buendelAus: boolean;
  bedarf: boolean;
  gehen: null | { yaw: number; pitch: number; zurueck: { pos: THREE.Vector3; ziel: THREE.Vector3 } };
  tasten: Set<string>;
  start: { pos: THREE.Vector3; ziel: THREE.Vector3 } | null;
  // P21: Licht nach Tageszeit, Wasser, Bäume/Felsen, sanfte Kamerafahrt
  hemi: THREE.HemisphereLight;
  sonne: THREE.DirectionalLight;
  stufe: GrafikStufe;
  wasser: ReturnType<typeof wasserFlaeche> | null;
  deko: ReturnType<typeof baeumeUndFelsen> | null;
  bruecken: ReturnType<typeof brueckenModelle> | null;
  flug: { vonPos: THREE.Vector3; vonZiel: THREE.Vector3; nachPos: THREE.Vector3; nachZiel: THREE.Vector3; t0: number } | null;
}

const hash = (x: number, y: number) => {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
const mischen = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
const klemmen = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

/** Geländetextur: Farben je Zelle weich vergrößert, darauf Regionen, Flüsse und Wege */
function texturMalen(d: KarteDaten, raster: Uint8Array, feld: Float32Array, linien: Verlauf[], stufe: GrafikStufe) {
  const fein = stufe !== 'niedrig';
  const { breite: B, hoehe: H } = d;
  const S = Math.max(4, Math.min(16, Math.floor(4096 / Math.max(B, H))));
  const klein = document.createElement('canvas');
  klein.width = B;
  klein.height = H;
  const kc = klein.getContext('2d')!;
  const bild = kc.createImageData(B, H);
  const FLACH = [127, 170, 186];
  const TIEF = [40, 76, 112];
  const SCHNEE = [244, 246, 248];
  const farben = GELAENDE.map((g) => rgb(g.farbe));
  for (let y = 0; y < H; y++)
    for (let x = 0; x < B; x++) {
      const v = raster[y * B + x];
      const hh = hoeheBei(feld, B, H, x + 0.5, y + 0.5);
      let c: number[];
      if (v === MEER) c = mischen(FLACH, TIEF, klemmen(-hh / 0.8));
      else {
        c = farben[v].map((k) => k * (0.95 + hash(x, y) * 0.08));
        if (v === BERG) c = mischen(c, SCHNEE, klemmen((hh - 2.9) / 0.5));
      }
      const i = (y * B + x) * 4;
      bild.data[i] = c[0];
      bild.data[i + 1] = c[1];
      bild.data[i + 2] = c[2];
      bild.data[i + 3] = 255;
    }
  kc.putImageData(bild, 0, 0);

  const c = document.createElement('canvas');
  c.width = B * S;
  c.height = H * S;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(klein, 0, 0, B * S, H * S);
  // P21: feine Körnung, damit Flächen aus der Nähe nicht glatt wirken
  if (fein) koernungZeichnen(ctx, B * S, H * S, S);

  const sichtbar = new Set(d.ebenen.filter((e) => e.sichtbar).map((e) => e.id));
  const dm = new Set(d.ebenen.filter((e) => e.nurDm).map((e) => e.id));
  const alpha = (o: { ebene: string; nurDm?: boolean }) => (o.nurDm || dm.has(o.ebene) ? 0.55 : 1);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const r of d.regionen) {
    if (!sichtbar.has(r.ebene) || r.punkte.length < 6) continue;
    const pfad = new Path2D(glatterPfad(r.punkte, S, true));
    ctx.globalAlpha = alpha(r);
    ctx.fillStyle = r.farbe + '30';
    ctx.fill(pfad);
    ctx.setLineDash([S * 0.7, S * 0.4]);
    ctx.strokeStyle = r.farbe;
    ctx.lineWidth = S * 0.2;
    ctx.stroke(pfad);
  }
  ctx.setLineDash([]);
  for (const e of d.ebenen) {
    if (!e.sichtbar) continue;
    const gruppen = linienSchichten(linien.filter((l) => l.ebene === e.id), stufe, 'gelaende', d.brueckenAus);
    schichtenMalen(ctx, gruppen, S / ZELLE, e.nurDm ? 0.55 : 1);
  }
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
  return c;
}

const uhrzeit = (h: number) => `${Math.floor(h) % 24}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;

/** Leinwand für ein Schild; `R` = Auflösung je Bildschirmpunkt */
function leinwand(w: number, h: number, R: number) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * R);
  c.height = Math.ceil(h * R);
  const ctx = c.getContext('2d')!;
  ctx.scale(R, R);
  return { c, ctx };
}

function spriteAus(c: HTMLCanvasElement, feste: boolean, deckkraft: number) {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false, sizeAttenuation: !feste, opacity: deckkraft });
  const s = new THREE.Sprite(mat);
  s.renderOrder = 10;
  return s;
}

/** Pin mit Ortsgrafik (N12) und Name darüber; Unterkante der Grafik = Ort auf dem Gelände */
function ortSprite(pin: Pin, a: NonNullable<ReturnType<typeof pinArt>>, deckkraft: number): { sprite: THREE.Sprite; px: [number, number] } {
  const R = 2;
  const mass = 1.15 * ORT_GROESSE[a];
  const messen = leinwand(1, 1, 1).ctx;
  messen.font = 'bold 13px Georgia, serif';
  const tw = pin.name ? messen.measureText(pin.name).width : 0;
  const w = Math.max(34 * mass, tw + 10);
  const oben = pin.name ? 18 : 2;
  const h = oben + 31 * mass;
  const { c, ctx } = leinwand(w, h, R);
  const m = w / 2;
  if (pin.name) {
    ctx.font = 'bold 13px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#fbf4e2';
    ctx.lineWidth = 3.5;
    ctx.strokeText(pin.name, m, 9);
    ctx.fillStyle = '#2b2620';
    ctx.fillText(pin.name, m, 9);
  }
  ctx.translate(m, oben + 16.5 * mass);
  ortMalen(ctx, a, pin.farbe, mass);
  const sprite = spriteAus(c, true, deckkraft);
  sprite.center.set(0.5, 0);
  sprite.userData.pin = pin;
  return { sprite, px: [w, h] };
}

/** Pin als Stecknadel mit Symbol und Name; Spitze unten = Ort auf dem Gelände */
function pinSprite(pin: Pin, deckkraft: number): { sprite: THREE.Sprite; px: [number, number] } {
  const a = pinArt(pin);
  if (a) return ortSprite(pin, a, deckkraft);
  const R = 2;
  const messen = leinwand(1, 1, 1).ctx;
  messen.font = 'bold 13px Georgia, serif';
  const tw = pin.name ? messen.measureText(pin.name).width : 0;
  const w = Math.max(30, tw + 10);
  const h = 54;
  const { c, ctx } = leinwand(w, h, R);
  const m = w / 2;
  if (pin.name) {
    ctx.font = 'bold 13px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#fffdf9';
    ctx.lineWidth = 3.5;
    ctx.strokeText(pin.name, m, 9);
    ctx.fillStyle = '#2b2620';
    ctx.fillText(pin.name, m, 9);
  }
  ctx.fillStyle = pin.farbe;
  ctx.beginPath();
  ctx.moveTo(m - 6, 38);
  ctx.lineTo(m, h - 1);
  ctx.lineTo(m + 6, 38);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.arc(m, 31, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fffdf9';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.font = '12px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(pin.symbol, m, 32);
  const sprite = spriteAus(c, true, deckkraft);
  sprite.center.set(0.5, 0);
  sprite.userData.pin = pin;
  return { sprite, px: [w, h] };
}

/** Gruppenmarker (P35) neu setzen; Position und Größe folgen mit den übrigen Schildern */
function gruppeSetzen(w: Welt, g: GruppenMarker | undefined) {
  if (w.gruppe) {
    const alt = w.gruppe;
    w.schilder = w.schilder.filter((s) => s.sprite !== alt);
    alt.removeFromParent();
    freigeben(alt);
    w.gruppe = null;
  }
  if (!g || !w.inhalt) return;
  const name = gruppenName(g);
  const schrift = 'bold 14px Georgia, serif';
  const messen = leinwand(1, 1, 1).ctx;
  messen.font = schrift;
  const b = Math.max(44, messen.measureText(name).width + 10);
  const h = GRUPPE_HOCH + 24;
  const { c, ctx } = leinwand(b, h, 2);
  ctx.font = schrift;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#fff6e0';
  ctx.lineWidth = 4;
  ctx.strokeText(name, b / 2, 10);
  ctx.fillStyle = '#5c1420';
  ctx.fillText(name, b / 2, 10);
  ctx.translate(b / 2, h - 3);
  gruppeMalen(ctx);
  const sprite = spriteAus(c, true, g.nurDm ? 0.6 : 1);
  sprite.center.set(0.5, 0);
  sprite.renderOrder = 12;
  w.schilder.push({ sprite, x: g.x, y: g.y, ueber: 0.05, px: [b, h] });
  w.gruppe = sprite;
  w.inhalt.add(sprite);
}

/** Text, der mit der Welt wächst; `groesse` = Schrifthöhe in Zellen */
function textSprite(text: string, groesse: number, farbe: string, schrift: string, deckkraft: number, sperren = 0) {
  const F = 48;
  const messen = leinwand(1, 1, 1).ctx;
  messen.font = `${schrift} ${F}px Georgia, serif`;
  if ('letterSpacing' in messen) messen.letterSpacing = `${sperren * F}px`;
  const tw = messen.measureText(text).width;
  const pad = F * 0.3;
  const w = tw + pad * 2;
  const h = F * 1.5;
  const { c, ctx } = leinwand(w, h, 1);
  ctx.font = `${schrift} ${F}px Georgia, serif`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${sperren * F}px`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#fffdf9';
  ctx.lineWidth = F * 0.16;
  ctx.strokeText(text, w / 2, h / 2);
  ctx.fillStyle = farbe;
  ctx.fillText(text, w / 2, h / 2);
  const sprite = spriteAus(c, false, deckkraft);
  sprite.scale.set((w * groesse) / F, (h * groesse) / F, 1);
  return sprite;
}

/** Wände rund um die Karte bis unter den tiefsten Meeresboden (Blick von der Seite) */
function randGeometrie(feld: Float32Array, B: number, H: number, U: number) {
  const W = B + 1;
  const ring: [number, number][] = [];
  for (let i = 0; i <= B; i++) ring.push([i, 0]);
  for (let j = 1; j <= H; j++) ring.push([B, j]);
  for (let i = B - 1; i >= 0; i--) ring.push([i, H]);
  for (let j = H - 1; j >= 0; j--) ring.push([0, j]);
  const unten = -1.2 * U - 0.4;
  const pos: number[] = [];
  for (let k = 0; k < ring.length - 1; k++) {
    const [ai, aj] = ring[k];
    const [bi, bj] = ring[k + 1];
    const ay = feld[aj * W + ai] * U;
    const by = feld[bj * W + bi] * U;
    const ax = ai - B / 2;
    const az = aj - H / 2;
    const bx = bi - B / 2;
    const bz = bj - H / 2;
    pos.push(ax, ay, az, bx, unten, bz, bx, by, bz, ax, ay, az, ax, unten, az, bx, unten, bz);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** Bündel naher Pins: Scheibe mit Zahl in fester Bildschirmgröße */
const BUENDEL_PX = 40;
function buendelSprite(anzahl: number, deckkraft: number) {
  const F = 2;
  const c = document.createElement('canvas');
  c.width = c.height = BUENDEL_PX * F;
  const ctx = c.getContext('2d')!;
  ctx.scale(F, F);
  const m = BUENDEL_PX / 2;
  const kreis = (r: number, farbe: string) => {
    ctx.beginPath();
    ctx.arc(m, m, r, 0, Math.PI * 2);
    ctx.fillStyle = farbe;
    ctx.fill();
  };
  kreis(19.5, '#7a3f2373');
  kreis(17, '#fbf4e2');
  kreis(15, '#7a3f23');
  ctx.fillStyle = '#fff';
  ctx.font = `bold ${anzahl > 99 ? 11 : 14}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(anzahl), m, m + 1);
  const s = spriteAus(c, true, deckkraft);
  s.renderOrder = 6;
  return s;
}
/** So nah (Bildpunkte) dürfen sich zwei Ortsschilder kommen */
const BUENDEL_NAH = 30;
/** Näher als so viele Zellen heran wird nicht mehr gebündelt: Jeder Ort lässt sich erreichen */
const BUENDEL_ENDE = 6;

/** Pins, die auf dem Bildschirm zu nah beieinander stehen, durch eine Zahl ersetzen; rechnet nur, wenn sich die Kamera bewegt hat */
function pinsZusammenfassen(w: Welt) {
  const k = w.kamera;
  const { clientWidth: b, clientHeight: h } = w.renderer.domElement;
  const stand = [...k.position.toArray(), ...k.quaternion.toArray(), k.fov, b, h, w.u, !!w.gehen, w.buendelAus].join(' ');
  if (stand === w.buendelStand) return;
  w.buendelStand = stand;
  const aus = w.buendelAus || !!w.gehen || k.position.distanceTo(w.steuerung.target) < BUENDEL_ENDE;
  k.updateMatrixWorld();
  const v = new THREE.Vector3();
  const punkte = w.pins.flatMap((sprite) => {
    v.copy(sprite.position).project(k);
    return v.z > 1 ? [] : [{ id: sprite.uuid, x: ((v.x + 1) / 2) * b, y: ((1 - v.y) / 2) * h, sprite }];
  });
  const gruppen = aus ? [] : pinsBuendeln(punkte, BUENDEL_NAH).filter((g) => g.pins.length > 1);
  for (const s of w.pins) s.visible = true;
  freigeben(w.buendel);
  w.buendel.clear();
  const proPx = (2 * Math.tan(THREE.MathUtils.degToRad(k.fov / 2))) / (h || 1);
  for (const g of gruppen) {
    const mitte = new THREE.Vector3();
    for (const p of g.pins) {
      p.sprite.visible = false;
      mitte.add(p.sprite.position);
    }
    const s = buendelSprite(g.pins.length, g.pins.every((p) => (p.sprite.material as THREE.SpriteMaterial).opacity < 1) ? 0.55 : 1);
    s.position.copy(mitte.divideScalar(g.pins.length));
    s.scale.set(BUENDEL_PX * proPx, BUENDEL_PX * proPx, 1);
    w.buendel.add(s);
  }
}

/** Gibt Geometrien, Materialien und Texturen eines Teilbaums frei (Sprite-Geometrie ist geteilt und bleibt) */
function freigeben(o: THREE.Object3D) {
  o.traverse((k) => {
    const m = k as THREE.Mesh;
    if (!(k instanceof THREE.Sprite)) m.geometry?.dispose();
    const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
    for (const mat of mats) {
      (mat as THREE.MeshLambertMaterial).map?.dispose();
      mat.dispose();
    }
  });
}

export default function Kartenmaler3D(p: Props) {
  const huelle = useRef<HTMLDivElement>(null);
  const buehne = useRef<HTMLDivElement>(null);
  const welt = useRef<Welt | null>(null);
  const props = useRef(p);
  props.current = p;
  const [fehler, setFehler] = useState('');
  const [u, setU] = useState(UEBERHOEHUNG);
  const [gehen, setGehen] = useState(false);
  const [zeigerHand, setZeigerHand] = useState(false);
  const stufe = useGrafikStufe();
  /** Tageszeit (Stunden) und Dunst 0–1 – nur ab Grafikstufe mittel */
  const [stunde, setStunde] = useState(10);
  const [dunst, setDunst] = useState(0.3);
  const lichtStand = useRef({ stunde, dunst });
  lichtStand.current = { stunde, dunst };

  /** Licht, Himmel und Nebel setzen (niedrig: wie vor P21) */
  const lichtAnwenden = (w: Welt) => {
    const D = Math.max(w.b, w.h);
    if (w.stufe === 'niedrig') {
      w.hemi.color.set('#eef4ff');
      w.hemi.groundColor.set('#5d5140');
      w.hemi.intensity = 1.4;
      w.sonne.color.set('#fff6e6');
      w.sonne.intensity = 2.2;
      w.sonne.position.set(-1, 1.6, -0.8);
      w.sonne.castShadow = false;
      (w.szene.background as THREE.Color).set(HIMMEL);
      w.szene.fog = new THREE.Fog(HIMMEL, D * 1.4, D * 5);
    } else {
      const { stunde: h, dunst: n } = lichtStand.current;
      const l = tageslicht(h);
      w.hemi.color.copy(l.hemiOben);
      w.hemi.groundColor.copy(l.hemiUnten);
      w.hemi.intensity = l.hemiStaerke;
      w.sonne.color.copy(l.sonne);
      w.sonne.intensity = l.sonnenStaerke;
      w.sonne.position.copy(l.richtung).multiplyScalar(D * 1.5);
      w.sonne.castShadow = true;
      const k = w.sonne.shadow.camera;
      k.left = k.bottom = -D * 0.78;
      k.right = k.top = D * 0.78;
      k.near = 0.1;
      k.far = D * 4;
      k.updateProjectionMatrix();
      const groesse = w.stufe === 'hoch' ? 4096 : 2048;
      if (w.sonne.shadow.mapSize.x !== groesse) {
        w.sonne.shadow.mapSize.set(groesse, groesse);
        w.sonne.shadow.map?.dispose();
        w.sonne.shadow.map = null;
      }
      w.sonne.shadow.bias = -0.0006;
      w.sonne.shadow.normalBias = 0.02;
      (w.szene.background as THREE.Color).copy(l.himmel);
      // Dunst: Nebel rückt mit zunehmendem Dunst näher
      const dunstFarbe = l.himmel.clone().lerp(new THREE.Color('#d9dde2'), 0.25 * n);
      w.szene.fog = new THREE.Fog(dunstFarbe, D * (1.5 - n * 1.25), D * (5 - n * 3.9));
    }
    w.bedarf = true;
  };

  /** Höhen (Überhöhung) auf Gelände, Rand und Schilder anwenden */
  const hoehenAnwenden = (w: Welt) => {
    const { feld, b: B, h: H, u: U } = w;
    if (w.boden) {
      const pos = w.boden.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let k = 0; k < feld.length; k++) pos.setY(k, feld[k] * U);
      pos.needsUpdate = true;
      w.boden.geometry.computeVertexNormals();
      w.boden.geometry.computeBoundingSphere();
    }
    if (w.rand) {
      w.rand.geometry.dispose();
      w.rand.geometry = randGeometrie(feld, B, H, U);
    }
    schilderSetzen(w);
    w.deko?.setzen(feld, U);
    w.bruecken?.setzen(feld, U);
    w.bedarf = true;
  };

  /** Schilder mit fester Bildschirmgröße an Fensterhöhe und Blickwinkel anpassen */
  const schilderSetzen = (w: Welt) => {
    for (const s of w.schilder) s.sprite.position.set(s.x - w.b / 2, Math.max(0, hoeheBei(w.feld, w.b, w.h, s.x, s.y)) * w.u + s.ueber, s.y - w.h / 2);
  };
  const schilderSkalieren = (w: Welt) => {
    const hoehe = w.renderer.domElement.clientHeight || 1;
    const proPx = (2 * Math.tan(THREE.MathUtils.degToRad(w.kamera.fov / 2))) / hoehe;
    for (const s of w.schilder) if (s.px) s.sprite.scale.set(s.px[0] * proPx, s.px[1] * proPx, 1);
    w.bedarf = true;
  };

  const ansichtStart = (w: Welt, sanft = false) => {
    const D = Math.max(w.b, w.h);
    w.start = { pos: new THREE.Vector3(0, D * 0.62, D * 0.72), ziel: new THREE.Vector3(0, 0, 0) };
    // P21: Zurücksetzen als kurze Kamerafahrt (ab Stufe mittel)
    if (sanft && w.stufe !== 'niedrig') {
      w.flug = { vonPos: w.kamera.position.clone(), vonZiel: w.steuerung.target.clone(), nachPos: w.start.pos.clone(), nachZiel: w.start.ziel.clone(), t0: performance.now() };
    } else {
      w.kamera.position.copy(w.start.pos);
      w.steuerung.target.copy(w.start.ziel);
    }
    w.steuerung.minDistance = 2;
    w.steuerung.maxDistance = D * 3;
    w.kamera.far = D * 12;
    w.kamera.updateProjectionMatrix();
    lichtAnwenden(w);
    w.steuerung.update();
    w.bedarf = true;
  };

  // ---------- Bühne: Renderer, Kamera, Licht, Steuerung, Schleife ----------
  useEffect(() => {
    const el = buehne.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      setFehler('Dieser Browser kann kein WebGL – die 3D-Ansicht ist hier nicht verfügbar.');
      return;
    }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    el.appendChild(renderer.domElement);
    const szene = new THREE.Scene();
    szene.background = new THREE.Color(HIMMEL);
    const kamera = new THREE.PerspectiveCamera(45, 1, 0.02, 2000);
    const hemi = new THREE.HemisphereLight('#eef4ff', '#5d5140', 1.4);
    szene.add(hemi);
    const sonne = new THREE.DirectionalLight('#fff6e6', 2.2);
    sonne.position.set(-1, 1.6, -0.8);
    szene.add(sonne);
    szene.add(sonne.target);
    const buendel = new THREE.Group();
    szene.add(buendel);
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const steuerung = new OrbitControls(kamera, renderer.domElement);
    steuerung.enableDamping = true;
    // P21: weicher nachlaufen, zum Mauszeiger hin zoomen
    steuerung.dampingFactor = 0.07;
    steuerung.rotateSpeed = 0.7;
    steuerung.zoomSpeed = 0.9;
    steuerung.zoomToCursor = true;
    steuerung.screenSpacePanning = false;
    steuerung.maxPolarAngle = Math.PI * 0.48;
    const w: Welt = {
      renderer,
      szene,
      kamera,
      steuerung,
      inhalt: null,
      boden: null,
      rand: null,
      feld: new Float32Array(0),
      b: 1,
      h: 1,
      u: UEBERHOEHUNG,
      schilder: [],
      gruppe: null,
      pins: [],
      buendel,
      buendelStand: '',
      buendelAus: false,
      bedarf: true,
      gehen: null,
      tasten: new Set(),
      start: null,
      hemi,
      sonne,
      stufe: 'niedrig',
      wasser: null,
      deko: null,
      bruecken: null,
      flug: null,
    };
    welt.current = w;
    steuerung.addEventListener('change', () => (w.bedarf = true));

    const groesse = () => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      renderer.setSize(r.width, r.height);
      kamera.aspect = r.width / r.height;
      kamera.updateProjectionMatrix();
      schilderSkalieren(w);
    };
    const beobachter = new ResizeObserver(groesse);
    beobachter.observe(el);
    groesse();

    // Ich-Perspektive: Tasten merken (nur solange sie läuft)
    const runter = (e: KeyboardEvent) => {
      if (!w.gehen || (e.target as HTMLElement).closest?.('input, textarea, select')) return;
      const k = e.key.toLowerCase();
      if (k === 'escape') return gehenEnde();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) {
        e.preventDefault();
        w.tasten.add(k);
      }
    };
    const hoch = (e: KeyboardEvent) => w.tasten.delete(e.key.toLowerCase());
    const weg = () => w.tasten.clear();
    window.addEventListener('keydown', runter);
    window.addEventListener('keyup', hoch);
    window.addEventListener('blur', weg);

    let letzte = performance.now();
    let gemalt = 0;
    let raf = 0;
    const schleife = (t: number) => {
      raf = requestAnimationFrame(schleife);
      const dt = Math.min(0.1, (t - letzte) / 1000);
      letzte = t;
      // Wasser bewegt sich (höchstens ~30 Bilder je Sekunde, nur wenn die Ansicht zu sehen ist)
      if (w.wasser && t - gemalt > 33 && !document.hidden) {
        w.wasser.bewegen(t / 1000);
        w.bedarf = true;
      }
      // Sanfte Kamerafahrt (Zurücksetzen)
      if (w.flug) {
        const f = w.flug;
        const u = Math.min(1, (t - f.t0) / 650);
        const e = u * u * (3 - 2 * u);
        kamera.position.lerpVectors(f.vonPos, f.nachPos, e);
        steuerung.target.lerpVectors(f.vonZiel, f.nachZiel, e);
        if (u >= 1) w.flug = null;
        w.bedarf = true;
      }
      const g = w.gehen;
      if (g) {
        const has = (...k: string[]) => k.some((x) => w.tasten.has(x));
        const vor = (has('w', 'arrowup') ? 1 : 0) - (has('s', 'arrowdown') ? 1 : 0);
        const seit = (has('d', 'arrowright') ? 1 : 0) - (has('a', 'arrowleft') ? 1 : 0);
        const pos = kamera.position;
        if (vor || seit) {
          const v = (has('shift') ? 14 : 4) * dt;
          const sin = Math.sin(g.yaw);
          const cos = Math.cos(g.yaw);
          pos.x = klemmen(pos.x + (-sin * vor + cos * seit) * v, -w.b / 2, w.b / 2);
          pos.z = klemmen(pos.z + (-cos * vor - sin * seit) * v, -w.h / 2, w.h / 2);
        }
        pos.y = Math.max(0, hoeheBei(w.feld, w.b, w.h, pos.x + w.b / 2, pos.z + w.h / 2)) * w.u + AUGE;
        kamera.rotation.set(g.pitch, g.yaw, 0, 'YXZ');
        if (w.buendel.children.length) pinsZusammenfassen(w);
        renderer.render(szene, kamera);
        return;
      }
      if (steuerung.update() || w.bedarf) {
        w.bedarf = false;
        gemalt = t;
        pinsZusammenfassen(w);
        gemessen('3d-bild', () => renderer.render(szene, kamera));
      }
    };
    raf = requestAnimationFrame(schleife);

    return () => {
      cancelAnimationFrame(raf);
      beobachter.disconnect();
      window.removeEventListener('keydown', runter);
      window.removeEventListener('keyup', hoch);
      window.removeEventListener('blur', weg);
      steuerung.dispose();
      if (w.inhalt) freigeben(w.inhalt);
      freigeben(szene);
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      welt.current = null;
    };
  }, []);

  // Mausrad nicht an die 2D-Fläche darunter weitergeben
  useEffect(() => {
    const el = huelle.current!;
    const halt = (e: WheelEvent) => e.stopPropagation();
    el.addEventListener('wheel', halt);
    return () => el.removeEventListener('wheel', halt);
  }, []);

  // ---------- Inhalt aus den Kartendaten ----------
  useEffect(() => {
    const w = welt.current;
    if (!w) return;
    const d = p.daten;
    const t0 = performance.now();
    const { breite: B, hoehe: H } = d;
    const raster = dekodieren(d.gelaende, B * H);
    // Flüsse und Wege (P32): dieselben Verläufe wie in 2D; Flüsse graben sich ein Tal
    const linien = verlaeufe(d, raster);
    const feld = mitTaelern(hoehenfeld(raster, B, H), B, H, linien);
    const neuesFormat = w.b !== B || w.h !== H || !w.start;
    const fein = stufe !== 'niedrig';
    w.stufe = stufe;
    w.renderer.shadowMap.enabled = fein;
    if (w.inhalt) {
      w.szene.remove(w.inhalt);
      freigeben(w.inhalt);
    }
    const inhalt = new THREE.Group();
    w.inhalt = inhalt;
    w.feld = feld;
    w.b = B;
    w.h = H;
    w.schilder = [];
    w.pins = [];
    w.gruppe = null;
    w.buendelAus = !!d.buendelnAus;
    w.buendelStand = '';

    // Gelände: eine Ecke je Höhenwert
    const W = B + 1;
    const pos = new Float32Array(W * (H + 1) * 3);
    const uv = new Float32Array(W * (H + 1) * 2);
    for (let j = 0; j <= H; j++)
      for (let i = 0; i <= W - 1; i++) {
        const k = j * W + i;
        pos[k * 3] = i - B / 2;
        pos[k * 3 + 2] = j - H / 2;
        uv[k * 2] = i / B;
        uv[k * 2 + 1] = 1 - j / H;
      }
    const index: number[] = [];
    for (let j = 0; j < H; j++)
      for (let i = 0; i < B; i++) {
        const a = j * W + i;
        index.push(a, a + W, a + 1, a + 1, a + W, a + W + 1);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(index);
    const tex = new THREE.CanvasTexture(texturMalen(d, raster, feld, linien, stufe));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = w.renderer.capabilities.getMaxAnisotropy();
    w.boden = new THREE.Mesh(geo, fein ? new THREE.MeshStandardMaterial({ map: tex, roughness: 0.93, metalness: 0 }) : new THREE.MeshLambertMaterial({ map: tex }));
    w.boden.receiveShadow = fein;
    w.boden.castShadow = fein;
    inhalt.add(w.boden);
    w.rand = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ color: '#6e5c46', side: THREE.DoubleSide }));
    inhalt.add(w.rand);

    // Wasserspiegel (ab Stufe mittel mit wandernden Wellen und Glanz)
    w.wasser = null;
    if (fein) {
      w.wasser = wasserFlaeche(B, H);
      inhalt.add(w.wasser.mesh);
    } else {
      const wasser = new THREE.Mesh(
        new THREE.PlaneGeometry(B, H),
        new THREE.MeshLambertMaterial({ color: '#3f6f9c', transparent: true, opacity: 0.55, depthWrite: false }),
      );
      wasser.rotation.x = -Math.PI / 2;
      wasser.renderOrder = 1;
      inhalt.add(wasser);
    }
    // Bäume und Felsen als instanzierte Modelle
    w.deko = fein ? baeumeUndFelsen(raster, B, H, stufe, belegt(linien, B, H)) : null;
    if (w.deko) inhalt.add(w.deko.gruppe);
    const dmEbenen = new Set(d.ebenen.filter((e) => e.nurDm).map((e) => e.id));
    w.bruecken = brueckenModelle(bruecken(d, raster, linien), B, H, (b) => !!b.nurDm || dmEbenen.has(b.ebene));
    inhalt.add(w.bruecken.gruppe);

    // Schilder: Regionsnamen, Beschriftungen, Pins (in Ebenen-Reihenfolge, nur sichtbare Ebenen)
    const ebenen = d.ebenen.filter((e) => e.sichtbar);
    const dm = new Set(d.ebenen.filter((e) => e.nurDm).map((e) => e.id));
    const deck = (o: { ebene: string; nurDm?: boolean }) => (o.nurDm || dm.has(o.ebene) ? 0.55 : 1);
    for (const eb of ebenen) {
      for (const r of d.regionen.filter((r) => r.ebene === eb.id && r.name && r.punkte.length >= 6)) {
        const m = schwerpunkt(r.punkte);
        let fl = 0;
        const n = r.punkte.length / 2;
        for (let i = 0; i < n; i++) {
          const q = (i + 1) % n;
          fl += r.punkte[i * 2] * r.punkte[q * 2 + 1] - r.punkte[q * 2] * r.punkte[i * 2 + 1];
        }
        const gr = Math.max(11, Math.min(42, Math.sqrt(Math.abs(fl / 2)) * ZELLE * 0.12)) / ZELLE;
        const sprite = textSprite(r.name.toUpperCase(), gr, r.farbe, '', deck(r), 0.18);
        w.schilder.push({ sprite, x: m.x, y: m.y, ueber: 0.8 });
        inhalt.add(sprite);
      }
      for (const t of d.beschriftungen.filter((t) => t.ebene === eb.id && t.text)) {
        const sprite = textSprite(t.text, t.groesse, '#2b2620', 'italic', deck(t));
        w.schilder.push({ sprite, x: t.x, y: t.y, ueber: 0.6 + t.groesse * 0.3 });
        inhalt.add(sprite);
      }
      for (const pin of d.pins.filter((pi) => pi.ebene === eb.id)) {
        const { sprite, px } = pinSprite(pin, deck(pin));
        w.schilder.push({ sprite, x: pin.x, y: pin.y, ueber: 0.05, px });
        w.pins.push(sprite);
        inhalt.add(sprite);
      }
    }
    gruppeSetzen(w, props.current.gruppe);
    if (w.gehen) for (const s of w.schilder) if (!s.px) s.sprite.visible = false;
    w.szene.add(inhalt);
    hoehenAnwenden(w);
    schilderSkalieren(w);
    if (neuesFormat) ansichtStart(w);
    else lichtAnwenden(w);
    zeichenZeiten['3d-aufbau'] = Math.round((performance.now() - t0) * 10) / 10;
  }, [p.daten, stufe]);

  // Gruppenmarker (P35) bewegt oder umbenannt: nur sein Schild neu, nicht das Gelände
  useEffect(() => {
    const w = welt.current;
    if (!w?.inhalt) return;
    gruppeSetzen(w, p.gruppe);
    schilderSetzen(w);
    schilderSkalieren(w);
    w.bedarf = true;
  }, [p.gruppe?.x, p.gruppe?.y, p.gruppe?.name, p.gruppe?.nurDm]);

  // Tageszeit und Dunst
  useEffect(() => {
    const w = welt.current;
    if (w) lichtAnwenden(w);
  }, [stunde, dunst]);

  // Überhöhung
  useEffect(() => {
    const w = welt.current;
    if (!w || w.u === u) return;
    w.u = u;
    hoehenAnwenden(w);
  }, [u]);

  // ---------- Ich-Perspektive ----------
  const gehenStart = () => {
    const w = welt.current;
    if (!w || w.gehen) return;
    const ziel = w.steuerung.target.clone();
    ziel.x = klemmen(ziel.x, -w.b / 2, w.b / 2);
    ziel.z = klemmen(ziel.z, -w.h / 2, w.h / 2);
    const blick = ziel.clone().sub(w.kamera.position);
    w.gehen = {
      yaw: Math.atan2(-blick.x, -blick.z),
      pitch: 0,
      zurueck: { pos: w.kamera.position.clone(), ziel: w.steuerung.target.clone() },
    };
    w.steuerung.enabled = false;
    w.kamera.position.set(ziel.x, 0, ziel.z);
    // große Beschriftungen stünden aus der Nähe im Weg; Pins bleiben
    for (const s of w.schilder) if (!s.px) s.sprite.visible = false;
    w.tasten.clear();
    setGehen(true);
    huelle.current?.focus();
  };
  function gehenEnde() {
    const w = welt.current;
    if (!w?.gehen) return;
    w.kamera.position.copy(w.gehen.zurueck.pos);
    w.steuerung.target.copy(w.gehen.zurueck.ziel);
    w.gehen = null;
    w.tasten.clear();
    for (const s of w.schilder) s.sprite.visible = true;
    w.buendelStand = '';
    w.steuerung.enabled = true;
    w.kamera.lookAt(w.steuerung.target);
    w.steuerung.update();
    w.bedarf = true;
    setGehen(false);
  }
  const umsehen = useRef<{ x: number; y: number } | null>(null);

  // ---------- Pins treffen (Doppelklick öffnet, Zeiger zeigt Hand) ----------
  const trefferBei = (cx: number, cy: number): THREE.Object3D | undefined => {
    const w = welt.current;
    if (!w || w.gehen || !(w.pins.length || w.gruppe)) return undefined;
    const r = w.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    const strahl = new THREE.Raycaster();
    strahl.setFromCamera(ndc, w.kamera);
    // Sprites ohne Tiefentest: der vorderste (nächste) zählt; Pins in einem Bündel (P31) sind nicht zu greifen
    return strahl.intersectObjects([...(w.gruppe ? [w.gruppe] : []), ...w.buendel.children, ...w.pins.filter((s) => s.visible)], false)[0]?.object;
  };
  const pinBei = (cx: number, cy: number): Pin | undefined => {
    const pin = trefferBei(cx, cy)?.userData.pin as Pin | undefined;
    return pin && props.current.kannOeffnen?.(pin) ? pin : undefined;
  };
  const buendelBei = (cx: number, cy: number): THREE.Object3D | undefined => {
    const o = trefferBei(cx, cy);
    return o && o.parent === welt.current?.buendel ? o : undefined;
  };
  /** Klick auf ein Bündel: mit gleichem Blickwinkel näher heran */
  const heranfliegen = (o: THREE.Object3D) => {
    const w = welt.current;
    if (!w) return;
    const richtung = w.kamera.position.clone().sub(w.steuerung.target);
    const nachZiel = o.position.clone();
    const nachPos = nachZiel.clone().add(richtung.setLength(Math.max(BUENDEL_ENDE * 0.8, richtung.length() * 0.5)));
    w.flug = { vonPos: w.kamera.position.clone(), vonZiel: w.steuerung.target.clone(), nachPos, nachZiel, t0: performance.now() };
  };
  /** Namen der Gruppe (P35) beim Draufzeigen oder Antippen, Stelle in der Ansicht */
  const [namenBei, setNamenBei] = useState<{ x: number; y: number } | null>(null);
  const gruppeBei = (cx: number, cy: number) => {
    const o = trefferBei(cx, cy);
    return !!o && o === welt.current?.gruppe;
  };
  const namenZeigen = (e: { clientX: number; clientY: number }) => {
    const r = huelle.current!.getBoundingClientRect();
    setNamenBei(gruppeBei(e.clientX, e.clientY) ? { x: e.clientX - r.left, y: e.clientY - r.top } : null);
  };
  const klick = useRef<{ x: number; y: number; o: THREE.Object3D } | null>(null);
  const herangeflogen = useRef(0);

  const oeffenbare = p.daten.pins.some((pi) => p.kannOeffnen?.(pi));

  return (
    <div
      ref={huelle}
      className={'km3d' + (zeigerHand ? ' km3d-hand' : '') + (gehen ? ' km3d-gehen' : '')}
      tabIndex={-1}
      onPointerDown={(e) => {
        e.stopPropagation();
        const o = e.button === 0 && (e.target as HTMLElement).tagName === 'CANVAS' ? buendelBei(e.clientX, e.clientY) : undefined;
        klick.current = o ? { x: e.clientX, y: e.clientY, o } : null;
        if (gehen && e.button === 0) {
          umsehen.current = { x: e.clientX, y: e.clientY };
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
        }
      }}
      onPointerMove={(e) => {
        e.stopPropagation();
        const w = welt.current;
        if (gehen && umsehen.current && w?.gehen) {
          w.gehen.yaw -= (e.clientX - umsehen.current.x) * 0.004;
          w.gehen.pitch = klemmen(w.gehen.pitch - (e.clientY - umsehen.current.y) * 0.004, -1.3, 1.3);
          umsehen.current = { x: e.clientX, y: e.clientY };
        } else if (e.buttons === 0) {
          if (e.pointerType === 'mouse') namenZeigen(e);
          setZeigerHand(!!buendelBei(e.clientX, e.clientY) || (oeffenbare && !!pinBei(e.clientX, e.clientY)));
        }
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
        if (e.pointerType !== 'mouse' && (e.target as HTMLElement).tagName === 'CANVAS') namenZeigen(e);
        umsehen.current = null;
        const kl = klick.current;
        klick.current = null;
        if (kl && Math.hypot(e.clientX - kl.x, e.clientY - kl.y) < 5) {
          herangeflogen.current = Date.now();
          heranfliegen(kl.o);
        }
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (Date.now() - herangeflogen.current < 600) return;
        const pin = pinBei(e.clientX, e.clientY);
        if (pin) props.current.onOeffnen?.(pin, e);
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div ref={buehne} className="km3d-buehne" />
      {fehler && <div className="km3d-fehler">{fehler}</div>}
      {namenBei && !gehen && !!p.gruppeNamen?.length && (
        <div className="km3d-namen" style={{ left: namenBei.x, top: namenBei.y }}>
          {p.gruppeNamen.join(', ')}
        </div>
      )}
      <div className="km3d-tipp">
        {gehen
          ? 'W A S D / Pfeile: gehen · Umschalt: schneller · Ziehen: umsehen · Esc: zurück'
          : `Ziehen: drehen · Rechts ziehen: verschieben · Rad: zoomen${oeffenbare ? ' · Doppelklick auf Ort: öffnen' : ''}`}
      </div>
      <div className="km3d-leiste" onPointerDown={(e) => e.stopPropagation()}>
        <label title="Überhöhung: wie stark die Höhen betont werden">
          ⛰️
          <input type="range" min={0.5} max={6} step={0.25} value={u} onChange={(e) => setU(Number(e.target.value))} />
          <span>×{u.toLocaleString('de-DE')}</span>
        </label>
        {stufe !== 'niedrig' && (
          <>
            <label title="Tageszeit: Sonnenstand, Licht und Schatten">
              {stunde < 6 || stunde >= 20 ? '🌙' : '☀️'}
              <input type="range" min={0} max={24} step={0.25} value={stunde} onChange={(e) => setStunde(Number(e.target.value))} />
              <span>{uhrzeit(stunde)}</span>
            </label>
            <label title="Dunst: wie weit man sieht">
              Dunst
              <input type="range" min={0} max={1} step={0.05} value={dunst} onChange={(e) => setDunst(Number(e.target.value))} />
            </label>
          </>
        )}
        <GrafikWahl kurz />
        <button className={gehen ? 'aktiv' : ''} onClick={() => (gehen ? gehenEnde() : gehenStart())} title="Ich-Perspektive: über das Gelände gehen (Start in der Bildmitte)">
          🚶
        </button>
        <button
          onClick={() => {
            const w = welt.current;
            if (!w) return;
            if (w.gehen) gehenEnde();
            ansichtStart(w, true);
          }}
          title="Ansicht zurücksetzen"
          disabled={!!fehler}
        >
          ⤢
        </button>
        <button onClick={p.onZweiD} title="Zurück zur 2D-Karte">
          2D
        </button>
      </div>
    </div>
  );
}
