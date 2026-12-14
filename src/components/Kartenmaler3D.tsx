// 3D-Ansicht des Kartenmalers (N8): Gelände aus dem Höhenfeld, schräg von oben, mit Flüssen, Wegen, Pins und Beschriftungen.
// Wird nur nachgeladen (Kartenmaler.tsx → lazy), damit three.js in einem eigenen Chunk bleibt.
// Die 2D-Darstellung bleibt unberührt; Flüsse, Wege und Regionen werden hier eigens auf die Geländetextur gemalt.
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { KarteDaten, Pin } from '../kartenmaler';
import { GELAENDE, MEER, ZELLE, dekodieren, glatterPfad, linienBreite, schwerpunkt } from '../kartenmaler';
import { ORT_GROESSE, ortMalen, pinArt } from '../ortsgrafiken';
import { hoeheBei, hoehenfeld } from '../hoehenfeld';
import '../styles/kartenmaler3d.css';

interface Props {
  /** Daten wie im 2D-Editor angezeigt (dort schon für Spieler gefiltert, wenn nötig) */
  daten: KarteDaten;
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
  bedarf: boolean;
  gehen: null | { yaw: number; pitch: number; zurueck: { pos: THREE.Vector3; ziel: THREE.Vector3 } };
  tasten: Set<string>;
  start: { pos: THREE.Vector3; ziel: THREE.Vector3 } | null;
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
function texturMalen(d: KarteDaten, raster: Uint8Array, feld: Float32Array) {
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
  const linien = d.linien.filter((l) => sichtbar.has(l.ebene) && l.punkte.length >= 4);
  for (const l of linien.filter((l) => l.art === 'fluss')) {
    ctx.globalAlpha = alpha(l);
    ctx.strokeStyle = '#3a6c9f';
    ctx.lineWidth = (linienBreite(l) / ZELLE) * S;
    ctx.stroke(new Path2D(glatterPfad(l.punkte, S)));
  }
  for (const l of linien.filter((l) => l.art === 'weg')) {
    const pfad = new Path2D(glatterPfad(l.punkte, S));
    const bw = (linienBreite(l) / ZELLE) * S;
    ctx.globalAlpha = alpha(l);
    ctx.setLineDash([]);
    ctx.strokeStyle = '#fffdf999';
    ctx.lineWidth = bw + S * 0.2;
    ctx.stroke(pfad);
    ctx.setLineDash([bw * 3, bw * 2]);
    ctx.strokeStyle = '#7a4f2a';
    ctx.lineWidth = bw;
    ctx.stroke(pfad);
  }
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
  return c;
}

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
    for (const s of w.schilder) s.sprite.position.set(s.x - B / 2, Math.max(0, hoeheBei(feld, B, H, s.x, s.y)) * U + s.ueber, s.y - H / 2);
    w.bedarf = true;
  };

  /** Schilder mit fester Bildschirmgröße an Fensterhöhe und Blickwinkel anpassen */
  const schilderSkalieren = (w: Welt) => {
    const hoehe = w.renderer.domElement.clientHeight || 1;
    const proPx = (2 * Math.tan(THREE.MathUtils.degToRad(w.kamera.fov / 2))) / hoehe;
    for (const s of w.schilder) if (s.px) s.sprite.scale.set(s.px[0] * proPx, s.px[1] * proPx, 1);
    w.bedarf = true;
  };

  const ansichtStart = (w: Welt) => {
    const D = Math.max(w.b, w.h);
    w.start = { pos: new THREE.Vector3(0, D * 0.62, D * 0.72), ziel: new THREE.Vector3(0, 0, 0) };
    w.kamera.position.copy(w.start.pos);
    w.steuerung.target.copy(w.start.ziel);
    w.steuerung.minDistance = 2;
    w.steuerung.maxDistance = D * 3;
    w.kamera.far = D * 12;
    w.kamera.updateProjectionMatrix();
    w.szene.fog = new THREE.Fog(HIMMEL, D * 1.4, D * 5);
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
    szene.add(new THREE.HemisphereLight('#eef4ff', '#5d5140', 1.4));
    const sonne = new THREE.DirectionalLight('#fff6e6', 2.2);
    sonne.position.set(-1, 1.6, -0.8);
    szene.add(sonne);
    const steuerung = new OrbitControls(kamera, renderer.domElement);
    steuerung.enableDamping = true;
    steuerung.dampingFactor = 0.12;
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
      pins: [],
      bedarf: true,
      gehen: null,
      tasten: new Set(),
      start: null,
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
    let raf = 0;
    const schleife = (t: number) => {
      raf = requestAnimationFrame(schleife);
      const dt = Math.min(0.1, (t - letzte) / 1000);
      letzte = t;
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
        renderer.render(szene, kamera);
        return;
      }
      if (steuerung.update() || w.bedarf) {
        w.bedarf = false;
        renderer.render(szene, kamera);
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
    const { breite: B, hoehe: H } = d;
    const raster = dekodieren(d.gelaende, B * H);
    const feld = hoehenfeld(raster, B, H);
    const neuesFormat = w.b !== B || w.h !== H || !w.start;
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
    const tex = new THREE.CanvasTexture(texturMalen(d, raster, feld));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = w.renderer.capabilities.getMaxAnisotropy();
    w.boden = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex }));
    inhalt.add(w.boden);
    w.rand = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ color: '#6e5c46', side: THREE.DoubleSide }));
    inhalt.add(w.rand);

    // Wasserspiegel
    const wasser = new THREE.Mesh(
      new THREE.PlaneGeometry(B, H),
      new THREE.MeshLambertMaterial({ color: '#3f6f9c', transparent: true, opacity: 0.55, depthWrite: false }),
    );
    wasser.rotation.x = -Math.PI / 2;
    wasser.renderOrder = 1;
    inhalt.add(wasser);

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
    if (w.gehen) for (const s of w.schilder) if (!s.px) s.sprite.visible = false;
    w.szene.add(inhalt);
    hoehenAnwenden(w);
    schilderSkalieren(w);
    if (neuesFormat) ansichtStart(w);
  }, [p.daten]);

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
    w.steuerung.enabled = true;
    w.kamera.lookAt(w.steuerung.target);
    w.steuerung.update();
    w.bedarf = true;
    setGehen(false);
  }
  const umsehen = useRef<{ x: number; y: number } | null>(null);

  // ---------- Pins treffen (Doppelklick öffnet, Zeiger zeigt Hand) ----------
  const pinBei = (cx: number, cy: number): Pin | undefined => {
    const w = welt.current;
    if (!w || w.gehen || !w.pins.length) return undefined;
    const r = w.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    const strahl = new THREE.Raycaster();
    strahl.setFromCamera(ndc, w.kamera);
    const treffer = strahl.intersectObjects(w.pins, false);
    // Sprites ohne Tiefentest: der vorderste (nächste) zählt
    const pin = treffer[0]?.object.userData.pin as Pin | undefined;
    return pin && props.current.kannOeffnen?.(pin) ? pin : undefined;
  };

  const oeffenbare = p.daten.pins.some((pi) => p.kannOeffnen?.(pi));

  return (
    <div
      ref={huelle}
      className={'km3d' + (zeigerHand ? ' km3d-hand' : '') + (gehen ? ' km3d-gehen' : '')}
      tabIndex={-1}
      onPointerDown={(e) => {
        e.stopPropagation();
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
        } else if (oeffenbare && e.buttons === 0) setZeigerHand(!!pinBei(e.clientX, e.clientY));
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
        umsehen.current = null;
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        const pin = pinBei(e.clientX, e.clientY);
        if (pin) props.current.onOeffnen?.(pin, e);
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div ref={buehne} className="km3d-buehne" />
      {fehler && <div className="km3d-fehler">{fehler}</div>}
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
        <button className={gehen ? 'aktiv' : ''} onClick={() => (gehen ? gehenEnde() : gehenStart())} title="Ich-Perspektive: über das Gelände gehen (Start in der Bildmitte)">
          🚶
        </button>
        <button
          onClick={() => {
            const w = welt.current;
            if (!w) return;
            if (w.gehen) gehenEnde();
            ansichtStart(w);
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
