// Geräuschquellen abspielen (P31): je Klang eine Schleife, gemischt über Web Audio – so gibt es sanfte Übergänge,
// und die Lautstärke wirkt auch dort, wo der Browser sie am <audio>-Element sperrt (iOS).
// Browser sperren Ton ohne Klick: dann ist `gesperrt` wahr, und der erste Klick oder Tastendruck schaltet frei.
import { lokalBeobachten, lokalLaden } from './musik';
import type { LokalTon } from './musik';
import type { Klang } from './geraeusche';

/** Zeitkonstante der Übergänge (s): nach etwa dem Dreifachen ist die neue Lautstärke erreicht */
const GLEITEN = 0.35;
const AUSKLINGEN_MS = 1800;
const FREIGABEN = ['pointerdown', 'click', 'keydown'] as const;

type Stimme = { el: HTMLAudioElement; gain: GainNode; quelle: MediaElementAudioSourceNode; ende: number };

export class Klangkulisse {
  private ctx: AudioContext | null = null;
  private haupt: GainNode | null = null;
  private stimmen = new Map<string, Stimme>();
  private lokal: LokalTon = lokalLaden();
  private abmelden: () => void;
  private uhr = 0;
  gesperrt = false;
  onAenderung: () => void = () => {};

  constructor(private url: (klang: string) => string) {
    this.abmelden = lokalBeobachten((t) => {
      this.lokal = t;
      this.gleiten(this.haupt, this.gesamt(), 0.05);
      this.pruefen();
    });
    for (const e of FREIGABEN) window.addEventListener(e, this.freischalten);
  }

  private gesamt = () => (this.lokal.stumm ? 0 : this.lokal.lautstaerke);

  private gleiten(g: GainNode | null, wert: number, zeit = GLEITEN) {
    if (g && this.ctx) g.gain.setTargetAtTime(wert, this.ctx.currentTime, zeit);
  }

  /** Was jetzt zu hören sein soll; Neues blendet ein, Fehlendes blendet aus */
  setzen(klaenge: Klang[]) {
    if (klaenge.length && !this.ctx) {
      this.ctx = new AudioContext();
      this.haupt = this.ctx.createGain();
      this.haupt.gain.value = this.gesamt();
      this.haupt.connect(this.ctx.destination);
      this.ctx.onstatechange = () => this.pruefen();
    }
    const da = new Set(klaenge.map((k) => k.klang));
    for (const [klang, s] of this.stimmen) {
      if (da.has(klang) || s.ende) continue;
      this.gleiten(s.gain, 0);
      s.ende = window.setTimeout(() => this.weg(klang), AUSKLINGEN_MS);
    }
    for (const { klang, laut } of klaenge) {
      const s = this.stimmen.get(klang) ?? this.neu(klang);
      window.clearTimeout(s.ende);
      s.ende = 0;
      this.gleiten(s.gain, laut);
      this.spielen(s);
    }
    this.pruefen();
  }

  private neu(klang: string): Stimme {
    const el = new Audio(this.url(klang));
    el.loop = true;
    const quelle = this.ctx!.createMediaElementSource(el);
    const gain = this.ctx!.createGain();
    gain.gain.value = 0;
    quelle.connect(gain).connect(this.haupt!);
    const s = { el, gain, quelle, ende: 0 };
    this.stimmen.set(klang, s);
    return s;
  }

  private spielen(s: Stimme) {
    // Abgelehnt: gesperrt (pruefen meldet es) oder Datei fehlt (bleibt stumm)
    if (s.el.paused) s.el.play().then(() => this.pruefen(), () => this.pruefen());
  }

  private weg(klang: string) {
    const s = this.stimmen.get(klang);
    if (!s) return;
    this.stimmen.delete(klang);
    window.clearTimeout(s.ende);
    s.el.pause();
    s.quelle.disconnect();
    s.gain.disconnect();
    s.el.removeAttribute('src');
    s.el.load();
    this.pruefen();
  }

  /** Sperre erst nach einem Moment melden: ein neuer AudioContext braucht kurz, bis er läuft */
  private pruefen() {
    window.clearTimeout(this.uhr);
    this.uhr = window.setTimeout(() => {
      const zu = !!this.ctx && !this.lokal.stumm && [...this.stimmen.values()].some((s) => !s.ende && !s.el.error && (this.ctx!.state !== 'running' || s.el.paused));
      if (zu === this.gesperrt) return;
      this.gesperrt = zu;
      this.onAenderung();
    }, 400);
  }

  /** Aus einem Klick oder Tastendruck heraus */
  freischalten = () => {
    if (!this.ctx) return;
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
    for (const s of this.stimmen.values()) if (!s.ende && !s.el.error) this.spielen(s);
  };

  zerstoeren() {
    for (const e of FREIGABEN) window.removeEventListener(e, this.freischalten);
    this.abmelden();
    this.onAenderung = () => {};
    for (const k of [...this.stimmen.keys()]) this.weg(k);
    window.clearTimeout(this.uhr);
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}
