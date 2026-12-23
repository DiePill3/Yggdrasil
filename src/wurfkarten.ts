// Wurfkarten (P6) im Browser: Anfragen aus Bogen/Wertblock an die Würfelleiste und die Schnittstelle für P15.
// Gewürfelt wird auf dem Server (server/wurfkarten.mjs); die Regeln stehen in src/wurfkarte.mjs.
import { api } from './api';
import type { ProtokollWurf, WurfkartenQuelle, WurfkartenWunsch } from './api';
import type { Wurfart } from './wuerfel';

/** Würfelleiste öffnet den Wurf-Dialog (Ziele, Grad, Vorteil/Nachteil) */
export const WURFKARTE_VORBEREITEN = 'yggdrasil:wurfkarte-vorbereiten';
/** Neue Wurfkarte ist da: die Würfelleiste zeigt sie sofort (der eigene Tab bekommt kein Live-Ereignis) */
export const WURFKARTE_NEU = 'yggdrasil:wurfkarte-neu';

export interface WurfkartenVorlage {
  quelle: WurfkartenQuelle;
  /** Anzeige im Dialog, z. B. „Langschwert“ oder „Feuerball“ */
  name: string;
  /** Zauber mit Grad ≥ 1: Grundgrad, im Dialog bis Grad 9 hochstufbar */
  grundgrad?: number;
  /** Mit Angriffswurf: Vorteil/Nachteil wählbar (ohne Angabe: wählbar) */
  angriff?: boolean;
  /** Vorausgewählte Ziele (IDs von Figuren/Gegner-Markern) – P15 füllt sie aus dem Zielmodus */
  ziele?: string[];
  /** Gefechtskarte der Ziele (nur Spielleitung; sonst die gezeigte) */
  dok?: string;
  art?: Wurfart;
}

/** Öffnet den Wurf-Dialog der Würfelleiste. false, wenn keine Würfelleiste da ist (z. B. im Wiki). */
export function wurfkarteVorbereiten(v: WurfkartenVorlage): boolean {
  const detail = { ...v, angenommen: false };
  window.dispatchEvent(new CustomEvent(WURFKARTE_VORBEREITEN, { detail }));
  return detail.angenommen;
}

/**
 * Wurfkarte mit Zielen erzeugen – ohne Dialog (Schnittstelle für P15: Zielmodus auf der Gefechtskarte wählt die
 * Ziele und ruft dann diese Funktion). Der Server würfelt, prüft die Rechte und trägt die Karte ins Protokoll ein.
 */
export async function wurfkarteMitZielen(welt: string, wunsch: WurfkartenWunsch): Promise<ProtokollWurf> {
  const wurf = await api.wurfkarte(welt, wunsch);
  wurfZeigen(wurf);
  return wurf;
}

/** Eigenen, vom Server gewürfelten Wurf sofort in der Würfelleiste zeigen (falls eine da ist) */
export const wurfZeigen = (wurf: ProtokollWurf) => void window.dispatchEvent(new CustomEvent(WURFKARTE_NEU, { detail: wurf }));

// ---------- Markierte Figuren auf der Gefechtskarte (Spielleitung) ----------

let markiert: { dok: string; ids: string[] } | null = null;

/** Die Gefechtskarte meldet ihre Auswahl; der Wurf-Dialog wählt sie als Ziele vor. */
export function zieleMarkieren(dok: string, ids: string[]) {
  markiert = ids.length ? { dok, ids } : markiert?.dok === dok ? null : markiert;
}

export const markierteZiele = () => markiert;
