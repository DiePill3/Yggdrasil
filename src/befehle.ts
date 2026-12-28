// Befehle der Palette (P30, Strg+K): welche es gibt und wie sie heißen. Was sie tun, geben App, Spieltisch und Wiki hinein.
// Anzeige: components/Befehlspalette.tsx
import { useEffect, useState } from 'react';
import type { DokArt, Typ, Welt } from './types';
import { DOK_ARTEN, TYPEN } from './types';
import type { WeltInfo } from './api';

/** Für die Anzeige von Kürzeln: ⌘ statt Strg */
export const istMac = /Mac|iPhone|iPad/.test(navigator.userAgent);

export interface Befehl {
  id: string;
  icon: string;
  label: string;
  /** Weitere Wörter, über die man ihn findet */
  worte?: string;
  /** Tastenkürzel zur Anzeige */
  tastatur?: string;
  tu: () => void;
}

/**
 * Offen/zu samt Tastenkürzel Strg+K (Mac: Cmd+K). Ist schon ein Dialog offen, passiert nichts: Darunter die Ansicht zu wechseln
 * verlöre, was im Dialog steht.
 */
export function usePalette(aktiv = true): [boolean, (o: boolean) => void] {
  const [offen, setOffen] = useState(false);
  useEffect(() => {
    if (!aktiv) return setOffen(false);
    const taste = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k') return;
      e.preventDefault(); // im Browser sonst die Adresszeile
      if (e.repeat) return;
      setOffen((o) => !o && !document.querySelector('[aria-modal="true"]'));
    };
    window.addEventListener('keydown', taste);
    return () => window.removeEventListener('keydown', taste);
  }, [aktiv]);
  return [offen, setOffen];
}

interface Leitung {
  daten: Welt;
  welt: string;
  welten: WeltInfo[];
  karteOffen: boolean;
  verlaufDa: boolean;
  geteilt: boolean;
  zeige: (art: 'leer' | 'graph' | 'sitzungen' | 'papierkorb') => void;
  tabelle: (typ: Typ) => void;
  neueKarte: (typ: Typ, untertyp?: string) => void;
  neueKarteDialog: () => void;
  werkzeug: (art: DokArt) => void;
  neuerOrdner: () => void;
  bearbeiten: () => void;
  duplizieren: () => void;
  verlauf: () => void;
  seitenleiste: () => void;
  teilen: () => void;
  neuerTab: () => void;
  weltWechseln: (id: string) => void;
  austausch: (was: 'uebersicht' | 'import') => void;
  hilfe: (was: 'uebersicht' | 'fuehrung') => void;
}

/** Hilfe (P34), am Spieltisch genauso */
export const hilfeBefehle = (hilfe: Leitung['hilfe']): Befehl[] => [
  { id: 'hilfe', icon: '❓', label: 'Hilfe und Tasten', worte: 'Tastenkürzel Anleitung Erklärung', tu: () => hilfe('uebersicht') },
  { id: 'fuehrung', icon: '👋', label: 'Führung starten', worte: 'Tutorial Einführung Hilfe Anleitung', tu: () => hilfe('fuehrung') },
];

/** Alle Befehle der Spielleitung */
export function befehleLeitung(p: Leitung): Befehl[] {
  const typen = Object.entries(TYPEN) as [Typ, (typeof TYPEN)[Typ]][];
  const w = encodeURIComponent(p.welt);
  return [
    ...(p.karteOffen
      ? [
          { id: 'bearbeiten', icon: '✏️', label: 'Diese Karte bearbeiten', tastatur: 'E', tu: p.bearbeiten },
          { id: 'duplizieren', icon: '⧉', label: 'Diese Karte duplizieren', worte: 'kopieren', tu: p.duplizieren },
        ]
      : []),
    ...(p.verlaufDa ? [{ id: 'verlauf', icon: '🕘', label: 'Verlauf anzeigen', worte: 'frühere Fassung wiederherstellen Version', tu: p.verlauf }] : []),
    { id: 'neu', icon: '➕', label: 'Neue Karte …', worte: 'anlegen erstellen', tastatur: 'N', tu: p.neueKarteDialog },
    { id: 'start', icon: '🏠', label: 'Start', worte: 'Startseite Übersicht', tu: () => p.zeige('leer') },
    { id: 'graph', icon: '🕸️', label: 'Welt-Graph', worte: 'Verbindungen Netz', tu: () => p.zeige('graph') },
    { id: 'sitzungen', icon: '📅', label: 'Sitzungen', worte: 'planen Rückblick', tu: () => p.zeige('sitzungen') },
    { id: 'papierkorb', icon: '🗑️', label: 'Papierkorb', worte: 'gelöscht wiederherstellen', tu: () => p.zeige('papierkorb') },
    ...typen
      .filter(([t]) => p.daten.cards.some((c) => c.meta.typ === t))
      .map(([t, i]) => ({ id: 'tabelle-' + t, icon: '▦', label: `Tabelle: ${i.label}`, worte: 'Liste Karten gemeinsam ändern Massenbearbeitung', tu: () => p.tabelle(t) })),
    { id: 'neu-sitzung', icon: '📅', label: 'Neue Sitzung', worte: 'anlegen', tu: () => p.neueKarte('ereignis', 'Sitzung') },
    { id: 'neu-quest', icon: '🧭', label: 'Neue Quest', worte: 'anlegen Auftrag', tu: () => p.neueKarte('ereignis', 'Quest') },
    ...typen.map(([t, i]) => ({ id: 'neu-' + t, icon: i.icon, label: `Neue Karte: ${i.label}`, worte: 'anlegen erstellen', tu: () => p.neueKarte(t) })),
    ...(Object.keys(DOK_ARTEN) as DokArt[]).map((a) => ({
      id: 'werkzeug-' + a,
      icon: DOK_ARTEN[a].icon,
      label: `Neues Werkzeug: ${DOK_ARTEN[a].label}`,
      worte: 'anlegen erstellen',
      tu: () => p.werkzeug(a),
    })),
    { id: 'ordner', icon: '📁', label: 'Neuer Ordner …', worte: 'anlegen', tu: p.neuerOrdner },
    { id: 'tab', icon: '🗂️', label: 'Neuer Tab', tu: p.neuerTab },
    { id: 'teilen', icon: '◫', label: p.geteilt ? 'Geteilte Ansicht beenden' : 'Geteilte Ansicht', worte: 'nebeneinander zwei', tu: p.teilen },
    { id: 'seite', icon: '☰', label: 'Seitenleiste ein- oder ausklappen', tu: p.seitenleiste },
    { id: 'wiki', icon: '📖', label: 'Wiki öffnen', worte: 'Lesemodus neuer Tab', tu: () => void window.open(`#/wiki/${w}`, '_blank', 'noopener') },
    { id: 'import-obsidian', icon: '⇄', label: 'Aus Obsidian übernehmen …', worte: 'Import importieren Vault Markdown Notizen', tu: () => p.austausch('import') },
    { id: 'austausch', icon: '⇄', label: 'Import und Export …', worte: 'exportieren herunterladen Obsidian Vault Markdown Wiki-Seiten ZIP Sicherung', tu: () => p.austausch('uebersicht') },
    { id: 'spieltisch', icon: '🎲', label: 'Spieltisch-Vorschau öffnen', worte: 'Spieler Sicht neuer Tab', tu: () => void window.open(`#/spiel/${w}`, '_blank', 'noopener') },
    ...hilfeBefehle(p.hilfe),
    ...p.welten.filter((x) => x.id !== p.welt).map((x) => ({ id: 'welt-' + x.id, icon: '🌍', label: `Zur Welt „${x.name}“`, worte: 'wechseln', tu: () => p.weltWechseln(x.id) })),
  ];
}
