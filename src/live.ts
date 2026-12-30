// Live-Abgleich (P1): eine Server-Sent-Events-Verbindung je Welt (GET /api/welten/:w/ereignisse, server/ereignisse.mjs).
// Ereignisse sind nur Anstöße – die Inhalte holen die Komponenten wie bisher über die (für Spieler gefilterten) APIs.
// Bricht die Verbindung ab, verbindet sich der Dienst mit wachsendem Abstand neu; solange er nicht verbunden ist,
// fragt `useLiveAbfrage` wie früher alle 3 s nach.
import { useEffect, useRef } from 'react';

export type LiveArt = 'hallo' | 'tisch' | 'wurf' | 'figur' | 'karte' | 'dokument' | 'welt' | 'musik' | 'messung' | 'ton' | 'tonsignal' | 'quests' | 'zeigen' | 'herholen' | 'spieler';

export type LiveEreignis = {
  art: LiveArt;
  /** Tab, der die Änderung ausgelöst hat (Kopf X-Tab) */
  quelle?: string;
  /** karte/dokument: ID nachher (fehlt beim Löschen) und vorher (nur wenn anders) */
  id?: string;
  alt?: string;
  /** dokument: Werkzeug-Art */
  typ?: string;
  // spieler (P35, nur Spielleitung): Spielerliste geändert
  /** quests (P17): Notiz/Stern eines Spielers geändert (dessen Kennung) – jeder holt die eigenen neu */
  spieler?: string;
  /** messung (Lineal, P4): Wegpunkte [q, r] (null = beendet), Anzeigename, mitgezogene Figur */
  punkte?: [number, number][] | null;
  wer?: string;
  figur?: string;
  /** zeigen/herholen (P5): Stelle in Weltkoordinaten des Werkzeugs, Zoomstufe (nur herholen), Farbe des Absenders */
  x?: number;
  y?: number;
  k?: number;
  farbe?: string;
  /** figur, messung: Dok-ID der Gefechtskarte; zeigen/herholen: Dok-ID der Karte */
  dok?: string;
  /** tisch (nur Spielleitung): gezeigte Dok-ID */
  gezeigt?: string | null;
  /** wurf: neuer Wurf bzw. Protokoll geleert */
  wurf?: unknown;
  geleert?: boolean;
  /** ton (P14): Freigabe läuft (Kennung in `id`) oder ist beendet */
  aktiv?: boolean;
  /** tonsignal (P14, nur an einen Tab): `typ` bereit/angebot/antwort/weg, `id` der Freigabe, Absender-Tab, SDP, Name */
  von?: string;
  sdp?: string;
  name?: string;
};

/** Kennung dieses Tabs; geht als Kopf X-Tab mit jeder Anfrage (src/api.ts), damit eigene Änderungen nicht zurückkommen. */
export const TAB_ID = Math.random().toString(36).slice(2, 12);

/** Rückfall-Abfrage, solange keine Live-Verbindung steht */
export const ABFRAGE_MS = 3000;
const BACKOFF_MS = [1000, 2000, 4000, 8000, 15000, 30000];

type Hoerer = (e: LiveEreignis | null) => void; // null = Verbindungszustand geändert

class Verbindung {
  hoerer = new Set<Hoerer>();
  live = false;
  private es: EventSource | null = null;
  private versuche = 0;
  private uhr = 0;
  constructor(private welt: string) {}

  start() {
    window.clearTimeout(this.uhr);
    this.es?.close();
    const es = new EventSource(`/api/welten/${encodeURIComponent(this.welt)}/ereignisse?tab=${TAB_ID}`);
    this.es = es;
    es.onmessage = (m) => {
      let e: LiveEreignis;
      try {
        e = JSON.parse(m.data);
      } catch {
        return;
      }
      if (e.art === 'hallo') {
        this.versuche = 0;
        this.zustand(true); // nach (Wieder-)Verbinden holen alle einmal nach, was sie verpasst haben
        return;
      }
      for (const h of [...this.hoerer]) h(e);
    };
    es.onerror = () => {
      // Eigenes Wiederverbinden mit Backoff statt des festen Takts von EventSource
      es.close();
      if (this.es !== es) return;
      this.es = null;
      this.zustand(false);
      const warte = BACKOFF_MS[Math.min(this.versuche++, BACKOFF_MS.length - 1)];
      this.uhr = window.setTimeout(() => this.hoerer.size && this.start(), warte);
    };
  }

  stop() {
    window.clearTimeout(this.uhr);
    this.es?.close();
    this.es = null;
    this.live = false;
  }

  private zustand(live: boolean) {
    this.live = live;
    for (const h of [...this.hoerer]) h(null);
  }
}

const verbindungen = new Map<string, Verbindung>();

/** Meldet sich für Ereignisse einer Welt an; die Verbindung besteht, solange jemand zuhört. */
export function liveAbonnieren(welt: string, hoerer: Hoerer): { abmelden: () => void; live: () => boolean } {
  let v = verbindungen.get(welt);
  if (!v) {
    v = new Verbindung(welt);
    verbindungen.set(welt, v);
    v.start();
  }
  const vb = v;
  vb.hoerer.add(hoerer);
  return {
    live: () => vb.live,
    abmelden: () => {
      vb.hoerer.delete(hoerer);
      if (!vb.hoerer.size) {
        vb.stop();
        verbindungen.delete(welt);
      }
    },
  };
}

/** Ereignisse einer Welt empfangen (ohne die eigenen dieses Tabs). */
export function useLive(welt: string | undefined, auf: (e: LiveEreignis) => void) {
  const ref = useRef(auf);
  ref.current = auf;
  useEffect(() => {
    if (!welt) return;
    const abo = liveAbonnieren(welt, (e) => e && e.quelle !== TAB_ID && ref.current(e));
    return abo.abmelden;
  }, [welt]);
}

/**
 * Hält Daten aktuell: `holen` läuft beim Start, bei passenden Ereignissen, nach dem (Wieder-)Verbinden und wenn der
 * Tab sichtbar wird; ohne Live-Verbindung alle 3 s (nur bei sichtbarem Tab). Läuft `holen` noch, folgt genau ein
 * weiterer Durchgang. `aktiv: false` schaltet alles ab, `sofort: false` spart den ersten Aufruf, `nurLive: true`
 * verzichtet auf die 3-s-Abfrage und das Holen beim Sichtbarwerden (für teure Abfragen wie die ganze Welt).
 */
export function useLiveAbfrage(
  welt: string | undefined,
  holen: () => unknown,
  passt: (e: LiveEreignis) => boolean,
  { aktiv = true, sofort = true, nurLive = false }: { aktiv?: boolean; sofort?: boolean; nurLive?: boolean } = {},
) {
  const ref = useRef({ holen, passt });
  ref.current = { holen, passt };
  useEffect(() => {
    if (!welt || !aktiv) return;
    let aus = false;
    let laeuft = false;
    let nochmal = false;
    let uhr = 0;
    const los = async () => {
      if (aus) return;
      if (laeuft) {
        nochmal = true;
        return;
      }
      laeuft = true;
      try {
        await ref.current.holen();
      } catch {
        /* nächstes Ereignis oder nächster Takt */
      } finally {
        laeuft = false;
      }
      if (nochmal) {
        nochmal = false;
        void los();
      }
    };
    const takt = () => {
      window.clearTimeout(uhr);
      if (aus || nurLive || abo.live()) return;
      if (document.visibilityState === 'visible') void los();
      uhr = window.setTimeout(takt, ABFRAGE_MS);
    };
    const abo = liveAbonnieren(welt, (e) => {
      if (e === null) {
        if (abo.live()) void los();
        takt(); // ohne Verbindung: zurück zur Abfrage
      } else if (e.quelle !== TAB_ID && ref.current.passt(e)) void los();
    });
    if (sofort) void los();
    uhr = window.setTimeout(takt, ABFRAGE_MS);
    const sichtbar = () => !nurLive && document.visibilityState === 'visible' && void los();
    document.addEventListener('visibilitychange', sichtbar);
    return () => {
      aus = true;
      window.clearTimeout(uhr);
      abo.abmelden();
      document.removeEventListener('visibilitychange', sichtbar);
    };
  }, [welt, aktiv, sofort, nurLive]);
}
