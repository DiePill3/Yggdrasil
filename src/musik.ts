// Musik (P9): spielt den gemeinsamen Wiedergabe-Stand des Servers (server/musik.mjs) im Browser ab.
// Zwei <audio>-Elemente („Decks“) erlauben Überblenden. Die Stelle im Titel ergibt sich aus pos + vergangener Zeit
// seit `stand` (Uhr des Servers, Versatz zur eigenen Uhr wird bei jeder Abfrage gemessen) – so steigen Spieler beim
// Laden an der richtigen Stelle ein. Browser sperren Ton ohne Klick: dann meldet `gesperrt` und `freischalten()`
// (aus einem Klick heraus) holt das Abspielen nach.
import type { MusikStand, MusikWiedergabe } from './api';

/** Lautstärke dieses Browsers (localStorage), unabhängig von der Gesamtlautstärke der Spielleitung */
export type LokalTon = { lautstaerke: number; stumm: boolean };
const SPEICHER = 'yggdrasil:musik';

export function lokalLaden(): LokalTon {
  try {
    const j = JSON.parse(localStorage.getItem(SPEICHER) || '{}');
    const l = Number(j.lautstaerke);
    return { lautstaerke: Number.isFinite(l) ? Math.min(1, Math.max(0, l)) : 0.8, stumm: j.stumm === true };
  } catch {
    return { lautstaerke: 0.8, stumm: false };
  }
}
const beobachter = new Set<(t: LokalTon) => void>();
/** Änderungen der eigenen Lautstärke mithören (Geräusche der Gefechtskarte, P31); liefert das Abmelden */
export function lokalBeobachten(fn: (t: LokalTon) => void): () => void {
  beobachter.add(fn);
  return () => void beobachter.delete(fn);
}
export function lokalSpeichern(t: LokalTon) {
  for (const fn of beobachter) fn(t);
  try {
    localStorage.setItem(SPEICHER, JSON.stringify(t));
  } catch {
    /* privates Fenster o. Ä. */
  }
}

/** Ab dieser Abweichung (s) springt ein laufender Titel an die Stelle des Servers */
const ABWEICHUNG = 1.2;
const TAKT_MS = 50;

type Deck = { el: HTMLAudioElement; datei: string | null; blende: number; ziel: number; schritt: number };

export class Abspieler {
  private decks: Deck[];
  private aktiv = 0;
  private w: MusikWiedergabe | null = null;
  /** Uhr des Servers minus eigene Uhr (ms) */
  private versatz = 0;
  private besteLaufzeit = Infinity;
  private lokal = lokalLaden();
  private uhr = 0;
  private endeGemeldet = '';
  gesperrt = false;
  /** Zustand für die Oberfläche geändert (gesperrt, Titel geladen, Ende …) */
  onAenderung: () => void = () => {};
  /** Nur bei der Spielleitung: Titel ist zu Ende (beim Überblenden so viele Sekunden früher) */
  onEnde: ((stand: number, datei: string) => void) | null = null;

  constructor(private url: (datei: string) => string) {
    this.decks = [0, 1].map(() => {
      const el = new Audio();
      el.preload = 'auto';
      return { el, datei: null, blende: 0, ziel: 0, schritt: 0 };
    });
    for (const d of this.decks) {
      d.el.addEventListener('ended', () => d === this.decks[this.aktiv] && this.endePruefen(true));
      d.el.addEventListener('timeupdate', () => d === this.decks[this.aktiv] && this.endePruefen(false));
      d.el.addEventListener('loadedmetadata', () => this.onAenderung());
    }
  }

  /** Neuen Stand übernehmen; `t0`/`t1` = eigene Uhr vor und nach der Anfrage (für den Uhrenversatz). */
  anwenden(s: MusikStand, t0?: number, t1?: number) {
    if (t0 !== undefined && t1 !== undefined && t1 - t0 <= this.besteLaufzeit + 50) {
      this.besteLaufzeit = Math.min(this.besteLaufzeit, t1 - t0);
      this.versatz = s.jetzt - (t0 + t1) / 2;
    }
    const w = s.wiedergabe;
    const vorher = this.w;
    this.w = w;
    const datei = w.datei && s.titel ? w.datei : null;
    const deck = this.decks[this.aktiv];
    if (datei !== deck.datei) {
      const blende = vorher?.laeuft && deck.datei && !deck.el.paused ? w.ueberblenden : 0;
      this.wechseln(datei, blende);
    } else if (deck.datei) {
      deck.el.loop = w.wiederholen === 'titel';
      this.angleichen(deck);
    }
    this.lautstaerkenSetzen();
    this.onAenderung();
  }

  /** Aus einem Klick heraus: gesperrtes Abspielen nachholen */
  freischalten() {
    this.gesperrt = false;
    const deck = this.decks[this.aktiv];
    if (deck.datei) this.angleichen(deck, true);
    this.onAenderung();
  }

  setLokal(t: LokalTon) {
    this.lokal = t;
    lokalSpeichern(t);
    this.lautstaerkenSetzen();
  }
  getLokal() {
    return this.lokal;
  }

  /** Stelle und Länge des laufenden Titels (s) für die Anzeige */
  zeit(): { pos: number; dauer: number } {
    const deck = this.decks[this.aktiv];
    const dauer = Number.isFinite(deck.el.duration) ? deck.el.duration : 0;
    const pos = deck.datei && !deck.el.paused ? deck.el.currentTime : this.sollStelle(deck);
    return { pos, dauer };
  }

  zerstoeren() {
    window.clearInterval(this.uhr);
    for (const d of this.decks) {
      d.el.pause();
      d.el.removeAttribute('src');
      d.el.load();
    }
    this.onAenderung = () => {};
    this.onEnde = null;
  }

  // ---------- intern ----------

  /** Stelle (s), an der der Titel laut Server jetzt sein sollte */
  private sollStelle(deck: Deck) {
    const w = this.w;
    if (!w) return 0;
    let p = w.pos + (w.laeuft ? Math.max(0, Date.now() + this.versatz - w.stand) / 1000 : 0);
    const dauer = deck.el.duration;
    if (Number.isFinite(dauer) && dauer > 0 && w.wiederholen === 'titel') p %= dauer;
    return p;
  }

  private wechseln(datei: string | null, blende: number) {
    const alt = this.decks[this.aktiv];
    if (blende > 0 && alt.datei) this.blenden(alt, 0, blende);
    else this.leeren(alt);
    if (!datei) return;
    this.aktiv = 1 - this.aktiv;
    const neu = this.decks[this.aktiv];
    this.leeren(neu);
    neu.datei = datei;
    neu.el.loop = this.w?.wiederholen === 'titel';
    neu.el.src = this.url(datei);
    neu.blende = blende > 0 ? 0 : 1;
    if (blende > 0) this.blenden(neu, 1, blende);
    const los = () => neu.datei === datei && this.angleichen(neu, true);
    if (neu.el.readyState >= 1) los();
    else neu.el.addEventListener('loadedmetadata', los, { once: true });
  }

  private leeren(d: Deck) {
    d.el.pause();
    d.datei = null;
    d.schritt = 0;
    d.blende = 1;
    d.el.removeAttribute('src');
    d.el.load();
  }

  /** Laufenden Titel an den Stand des Servers angleichen (Pause, Abspielen, Springen) */
  private angleichen(deck: Deck, sofort = false) {
    const w = this.w;
    if (!w || deck.el.readyState < 1) return; // loadedmetadata ruft erneut
    const soll = this.sollStelle(deck);
    const dauer = deck.el.duration;
    if (!w.laeuft) {
      deck.el.pause();
      if (Math.abs(deck.el.currentTime - soll) > 0.05) deck.el.currentTime = Math.min(soll, Number.isFinite(dauer) ? dauer : soll);
      return;
    }
    if (Number.isFinite(dauer) && soll >= dauer && !deck.el.loop) {
      // Titel ist für diesen Stand schon zu Ende (z. B. Spielleitung nicht mehr da) – nichts abspielen
      deck.el.pause();
      this.endePruefen(true);
      return;
    }
    if (sofort || deck.el.paused || Math.abs(deck.el.currentTime - soll) > ABWEICHUNG) deck.el.currentTime = soll;
    if (deck.el.paused) {
      deck.el.play().then(
        () => {
          if (this.gesperrt) {
            this.gesperrt = false;
            this.onAenderung();
          }
        },
        (e: unknown) => {
          if (e instanceof DOMException && e.name === 'NotAllowedError' && !this.gesperrt) {
            this.gesperrt = true;
            this.onAenderung();
          }
        },
      );
    }
  }

  private endePruefen(zuEnde: boolean) {
    const w = this.w;
    const deck = this.decks[this.aktiv];
    if (!w || !w.laeuft || !w.datei || deck.datei !== w.datei || deck.el.loop) return;
    if (!zuEnde) {
      const rest = deck.el.duration - deck.el.currentTime;
      if (!(w.ueberblenden > 0 && Number.isFinite(rest) && rest <= w.ueberblenden)) return;
    }
    const schluessel = `${w.stand}|${w.datei}`;
    if (this.endeGemeldet === schluessel) return;
    this.endeGemeldet = schluessel;
    this.onEnde?.(w.stand, w.datei);
  }

  private blenden(d: Deck, ziel: number, sekunden: number) {
    d.ziel = ziel;
    d.schritt = Math.abs(ziel - d.blende) / Math.max(1, (sekunden * 1000) / TAKT_MS);
    if (!this.uhr) this.uhr = window.setInterval(() => this.takt(), TAKT_MS);
  }

  private takt() {
    let fertig = true;
    for (const d of this.decks) {
      if (!d.schritt) continue;
      d.blende = d.ziel > d.blende ? Math.min(d.ziel, d.blende + d.schritt) : Math.max(d.ziel, d.blende - d.schritt);
      if (d.blende === d.ziel) {
        d.schritt = 0;
        if (d.ziel === 0) this.leeren(d);
      } else fertig = false;
    }
    this.lautstaerkenSetzen();
    if (fertig) {
      window.clearInterval(this.uhr);
      this.uhr = 0;
    }
  }

  private lautstaerkenSetzen() {
    const gesamt = (this.w?.lautstaerke ?? 1) * (this.lokal.stumm ? 0 : this.lokal.lautstaerke);
    for (const d of this.decks) d.el.volume = Math.min(1, Math.max(0, gesamt * d.blende));
  }
}

/** „3:07“ */
export const zeitText = (s: number) => {
  const t = Math.max(0, Math.floor(s || 0));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};
