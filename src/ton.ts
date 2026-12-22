// Ton der Spielleitung übertragen (P14). Die Spielleitung teilt den Ton eines Browser-Tabs (getDisplayMedia mit
// Tab-Audio, das Bild wird sofort verworfen); `TonSender` hält je Spieler eine RTCPeerConnection, `TonEmpfaenger`
// spielt beim Spieler ab. Verbindungsaufbau über server/ton.mjs: Spieler meldet „bereit“, die Spielleitung schickt ein
// Angebot, der Spieler eine Antwort – gezielt an genau einen Tab (Live-Ereignis „tonsignal“). ICE ohne Trickle: die
// Kandidaten stecken im Angebot/der Antwort. Ohne STUN/TURN gibt es nur lokale Kandidaten – gedacht fürs eigene Netz.
import { api } from './api';
import type { LiveEreignis } from './live';
import type { LokalTon } from './musik';

/**
 * Ohne Einstellung keine fremden Server: nur Kandidaten im lokalen Netz. Über das Internet (P18) trägt die Spielleitung
 * eigene STUN/TURN-Server im Assistenten ein; der Server liefert sie mit GET …/ton aus (`iceSetzen`).
 */
let RTC: RTCConfiguration = { iceServers: [] };
export function iceSetzen(liste: RTCIceServer[] | undefined) {
  RTC = { iceServers: Array.isArray(liste) ? liste : [] };
}
/** Sind STUN/TURN-Server eingetragen? (Hinweis, wenn die direkte Verbindung scheitert) */
export const mitIce = () => (RTC.iceServers?.length ?? 0) > 0;
/** Höchste Bitrate je Spieler (Opus, Stereo) */
const BITRATE = 160000;

/** Opus für Musik statt Sprache: Stereo und höhere Bitrate im SDP verlangen */
export function opusMusik(sdp: string): string {
  const m = /a=rtpmap:(\d+) opus\/48000\/2/i.exec(sdp);
  if (!m) return sdp;
  const pt = m[1];
  const extra = ['stereo=1', 'sprop-stereo=1', `maxaveragebitrate=${BITRATE}`, 'useinbandfec=1'];
  const fmtp = new RegExp(`a=fmtp:${pt} ([^\\r\\n]*)`);
  if (fmtp.test(sdp))
    return sdp.replace(fmtp, (_, p: string) => {
      const rest = p.split(';').filter((x) => x && !/^(stereo|sprop-stereo|maxaveragebitrate|useinbandfec)=/.test(x.trim()));
      return `a=fmtp:${pt} ${[...rest, ...extra].join(';')}`;
    });
  return sdp.replace(m[0], `${m[0]}\r\na=fmtp:${pt} ${extra.join(';')}`);
}

/**
 * Wartet auf die ICE-Kandidaten: bis das Sammeln fertig ist oder 300 ms nach dem letzten Kandidaten nichts mehr kam
 * (ohne STUN gibt es nur lokale, die sofort da sind; „fertig“ meldet Chrome oft erst nach Sekunden), höchstens 3 s.
 * Vor setLocalDescription aufrufen.
 */
function kandidatenAbwarten(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((fertig) => {
    // Mit STUN/TURN (P18) kommen Kandidaten über das Netz nach – länger warten
    const ice = mitIce();
    const hoechstens = window.setTimeout(ende, ice ? 5000 : 3000);
    let ruhe = 0;
    function ende() {
      window.clearTimeout(hoechstens);
      window.clearTimeout(ruhe);
      pc.removeEventListener('icegatheringstatechange', pruefen);
      pc.removeEventListener('icecandidate', kandidat);
      fertig();
    }
    function pruefen() {
      if (pc.iceGatheringState === 'complete') ende();
    }
    function kandidat(e: RTCPeerConnectionIceEvent) {
      if (!e.candidate) return ende();
      window.clearTimeout(ruhe);
      ruhe = window.setTimeout(ende, ice ? 1000 : 300);
    }
    pc.addEventListener('icegatheringstatechange', pruefen);
    pc.addEventListener('icecandidate', kandidat);
  });
}

/** Ton eines Browser-Tabs holen: Bildschirmfreigabe mit Tab-Audio, Videospur sofort beenden. */
export async function tabTonHolen(): Promise<{ stream: MediaStream; quelle: string }> {
  if (!navigator.mediaDevices?.getDisplayMedia) throw new Error('Dieser Browser kann keinen Tab-Ton freigeben (Chrome oder Edge nutzen; ohne HTTPS nur über localhost).');
  const optionen = {
    video: true, // ohne Video verweigern Chrome/Edge die Auswahl; das Bild wird gleich verworfen
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    preferCurrentTab: false,
    selfBrowserSurface: 'exclude',
    surfaceSwitching: 'include',
    systemAudio: 'exclude',
  } as DisplayMediaStreamOptions;
  const roh = await navigator.mediaDevices.getDisplayMedia(optionen);
  for (const v of roh.getVideoTracks()) v.stop();
  const ton = roh.getAudioTracks();
  if (!ton.length) throw new Error('Kein Ton freigegeben – beim Auswählen „Tab-Audio teilen“ anhaken (geht nur bei Tabs in Chrome/Edge).');
  for (const t of ton) t.contentHint = 'music';
  return { stream: new MediaStream(ton), quelle: ton[0].label || 'Browser-Tab' };
}

/** Probeton aus WebAudio (A-Dur-Dreiklang, auf und ab): prüft den Übertragungsweg ohne fremden Tab */
export function probeTon(): { stream: MediaStream; stoppen: () => void } {
  const ctx = new AudioContext();
  const ziel = ctx.createMediaStreamDestination();
  const lautst = ctx.createGain();
  lautst.gain.value = 0.15;
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  const toene = [440, 554.37, 659.25, 880, 659.25, 554.37];
  const t0 = ctx.currentTime;
  for (let i = 0; i < 240; i++) osc.frequency.setValueAtTime(toene[i % toene.length], t0 + i * 0.5); // 2 Minuten
  osc.connect(lautst).connect(ziel);
  osc.start();
  return {
    stream: ziel.stream,
    stoppen: () => {
      osc.stop();
      void ctx.close();
    },
  };
}

export type HoererZustand = 'verbindet' | 'verbunden' | 'getrennt';
export type Hoerer = { tab: string; name: string; zustand: HoererZustand; pc: RTCPeerConnection };

/** Teilende Seite (Spielleitung): eine Verbindung je Spieler-Tab */
export class TonSender {
  hoerer = new Map<string, Hoerer>();
  /** Kennung der laufenden Freigabe (vom Server) */
  id: string | null = null;
  quelle = '';
  private stream: MediaStream | null = null;
  private aufraeumen: (() => void) | null = null;
  onAenderung: () => void = () => {};
  /** Freigabe endete von selbst (Browser-Leiste „Freigabe beenden“, Tab geschlossen) */
  onEnde: () => void = () => {};

  constructor(private welt: string) {}

  get aktiv() {
    return !!this.id;
  }

  async starten(stream: MediaStream, quelle: string, aufraeumen?: () => void) {
    this.lokalBeenden();
    this.stream = stream;
    this.quelle = quelle;
    this.aufraeumen = aufraeumen ?? null;
    for (const t of stream.getAudioTracks()) t.addEventListener('ended', () => this.stream === stream && this.onEnde());
    try {
      const s = await api.tonAktion(this.welt, { aktion: 'start' });
      if (this.stream !== stream) return;
      this.id = 'id' in s && s.id ? s.id : null;
    } catch (e) {
      this.lokalBeenden();
      throw e;
    }
    this.onAenderung();
  }

  /** Ereignis „tonsignal“ auswerten (nur Nachrichten an diesen Tab kommen an) */
  signal(e: LiveEreignis) {
    if (!this.id || e.id !== this.id || !e.von) return;
    if (e.typ === 'bereit') void this.verbinden(e.von, e.name || 'Spieler');
    else if (e.typ === 'antwort' && e.sdp) {
      const h = this.hoerer.get(e.von);
      if (h && h.pc.signalingState === 'have-local-offer')
        h.pc.setRemoteDescription({ type: 'answer', sdp: e.sdp }).catch(() => this.trennen(e.von!));
    } else if (e.typ === 'weg') this.trennen(e.von);
  }

  /** Freigabe beenden: alle Verbindungen zu, Spur aus, Server benachrichtigen (`melden`) */
  async beenden(melden = true) {
    this.lokalBeenden();
    this.onAenderung();
    if (melden) await api.tonAktion(this.welt, { aktion: 'stopp' });
  }

  /** Nur hier beenden (z. B. ein anderer Tab hat übernommen) */
  lokalBeenden() {
    for (const tab of [...this.hoerer.keys()]) this.trennen(tab, false);
    for (const t of this.stream?.getTracks() ?? []) t.stop();
    this.aufraeumen?.();
    this.aufraeumen = null;
    this.stream = null;
    this.id = null;
    this.quelle = '';
  }

  private async verbinden(tab: string, name: string) {
    const stream = this.stream;
    const id = this.id;
    if (!stream || !id) return;
    this.trennen(tab, false); // neuer Versuch desselben Spielers ersetzt die alte Verbindung
    const pc = new RTCPeerConnection(RTC);
    const h: Hoerer = { tab, name, zustand: 'verbindet', pc };
    this.hoerer.set(tab, h);
    this.onAenderung();
    pc.onconnectionstatechange = () => {
      if (this.hoerer.get(tab) !== h) return;
      const z = pc.connectionState;
      h.zustand = z === 'connected' ? 'verbunden' : z === 'failed' || z === 'closed' || z === 'disconnected' ? 'getrennt' : 'verbindet';
      this.onAenderung();
    };
    try {
      for (const t of stream.getAudioTracks()) pc.addTrack(t, stream);
      const angebot = await pc.createOffer();
      const kandidaten = kandidatenAbwarten(pc); // vor setLocalDescription horchen, sonst fehlen frühe Kandidaten
      await pc.setLocalDescription({ type: 'offer', sdp: opusMusik(angebot.sdp ?? '') });
      await kandidaten;
      if (this.hoerer.get(tab) !== h || this.id !== id) return;
      for (const s of pc.getSenders()) {
        const p = s.getParameters();
        if (!p.encodings?.length) continue;
        p.encodings[0].maxBitrate = BITRATE;
        await s.setParameters(p).catch(() => {});
      }
      await api.tonAktion(this.welt, { aktion: 'signal', id, an: tab, daten: { typ: 'angebot', sdp: pc.localDescription?.sdp ?? '' } });
    } catch {
      if (this.hoerer.get(tab) === h) {
        h.zustand = 'getrennt';
        this.onAenderung();
      }
    }
  }

  private trennen(tab: string, melden = true) {
    const h = this.hoerer.get(tab);
    if (!h) return;
    this.hoerer.delete(tab);
    h.pc.onconnectionstatechange = null;
    h.pc.close();
    if (melden) this.onAenderung();
  }
}

export type EmpfangZustand = 'aus' | 'verbindet' | 'verbunden' | 'getrennt';

/** Hörende Seite (Spieler): eine Verbindung zum teilenden Tab, Neuverbindung bei Abbruch */
export class TonEmpfaenger {
  zustand: EmpfangZustand = 'aus';
  gesperrt = false;
  private id: string | null = null;
  private pc: RTCPeerConnection | null = null;
  private el = new Audio();
  private uhr = 0;
  private versuche = 0;
  onAenderung: () => void = () => {};

  constructor(
    private welt: string,
    lokal: LokalTon,
  ) {
    this.el.autoplay = true;
    this.setLokal(lokal);
  }

  /** Stand vom Server: läuft eine Freigabe (id) oder nicht (null)? */
  setFreigabe(id: string | null) {
    if (id === this.id) {
      if (id && this.zustand === 'getrennt') this.bereit(); // z. B. nach Neuverbinden des Live-Kanals
      return;
    }
    this.verbindungZu();
    this.id = id;
    this.versuche = 0;
    if (id) this.bereit();
    else this.setZustand('aus');
  }

  /** Ereignis „tonsignal“: Angebot der Spielleitung annehmen und antworten */
  async signal(e: LiveEreignis) {
    if (!this.id || e.id !== this.id || e.typ !== 'angebot' || !e.sdp || !e.von) return;
    const id = this.id;
    this.verbindungZu();
    const pc = new RTCPeerConnection(RTC);
    this.pc = pc;
    pc.ontrack = (ev) => {
      if (this.pc !== pc) return;
      this.el.srcObject = ev.streams[0] ?? new MediaStream([ev.track]);
      this.abspielen();
    };
    pc.onconnectionstatechange = () => {
      if (this.pc !== pc) return;
      const z = pc.connectionState;
      if (z === 'connected') {
        window.clearTimeout(this.uhr);
        this.versuche = 0;
        this.setZustand('verbunden');
      } else if (z === 'failed' || z === 'closed') {
        this.setZustand('getrennt');
        this.spaeter(1500);
      } else if (z === 'disconnected') {
        // Kurze Aussetzer heilen oft von selbst; sonst neu verbinden
        this.setZustand('getrennt');
        this.spaeter(3000);
      }
    };
    try {
      await pc.setRemoteDescription({ type: 'offer', sdp: e.sdp });
      const antwort = await pc.createAnswer();
      const kandidaten = kandidatenAbwarten(pc);
      await pc.setLocalDescription({ type: 'answer', sdp: opusMusik(antwort.sdp ?? '') });
      await kandidaten;
      if (this.pc !== pc || this.id !== id) return;
      await api.tonAktion(this.welt, { aktion: 'signal', id, an: e.von, daten: { typ: 'antwort', sdp: pc.localDescription?.sdp ?? '' } });
    } catch {
      if (this.pc === pc) {
        this.setZustand('getrennt');
        this.spaeter(2000);
      }
    }
  }

  /** Aus einem Klick heraus: gesperrtes Abspielen nachholen */
  freischalten() {
    this.gesperrt = false;
    if (this.el.srcObject) this.abspielen();
    this.onAenderung();
  }

  setLokal(t: LokalTon) {
    this.el.volume = Math.min(1, Math.max(0, t.lautstaerke));
    this.el.muted = t.stumm;
  }

  /** Empfangspegel 0–1 (aus den WebRTC-Statistiken, braucht keinen AudioContext) */
  async pegel(): Promise<number> {
    const pc = this.pc;
    if (!pc || this.zustand !== 'verbunden') return 0;
    let p = 0;
    (await pc.getStats()).forEach((s: { type?: string; kind?: string; audioLevel?: number }) => {
      if (s.type === 'inbound-rtp' && s.kind === 'audio' && typeof s.audioLevel === 'number') p = Math.max(p, s.audioLevel);
    });
    return p;
  }

  zerstoeren() {
    this.verbindungZu();
    this.id = null;
    this.el.srcObject = null;
    this.onAenderung = () => {};
  }

  // ---------- intern ----------

  private bereit() {
    window.clearTimeout(this.uhr);
    const id = this.id;
    if (!id) return;
    this.setZustand('verbindet');
    // Kommt kein Angebot oder klappt die Verbindung nicht: erneut, mit wachsendem Abstand (4 s … 30 s)
    const warte = Math.min(30000, 4000 * 2 ** Math.min(this.versuche, 3));
    this.versuche++;
    api.tonAktion(this.welt, { aktion: 'bereit', id }).then(
      () => this.spaeter(warte),
      () => this.spaeter(1500), // z. B. Live-Kanal noch nicht verbunden
    );
  }

  private spaeter(ms: number) {
    window.clearTimeout(this.uhr);
    this.uhr = window.setTimeout(() => this.id && this.zustand !== 'verbunden' && this.bereit(), ms);
  }

  private abspielen() {
    this.el.play().then(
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

  private verbindungZu() {
    window.clearTimeout(this.uhr);
    if (this.pc) {
      this.pc.onconnectionstatechange = null;
      this.pc.ontrack = null;
      this.pc.close();
      this.pc = null;
    }
    this.el.pause();
    this.el.srcObject = null;
    this.gesperrt = false;
  }

  private setZustand(z: EmpfangZustand) {
    if (this.zustand === z) return;
    this.zustand = z;
    this.onAenderung();
  }
}
