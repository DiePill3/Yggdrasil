// Mobilansicht des Spieltischs (P19): Reiter unten (Karte · Bogen · Würfeln · Protokoll · Mehr) und das Blatt „Mehr“
// mit Suche, Einträgen und den übrigen Seiten (Musik, Gruppe, Quests, Rückblicke …). Würfeln, Protokoll, Musik und
// Gruppe zeichnen ihr Blatt selbst (Prop `blatt`), damit ihre Logik an einer Stelle bleibt.
import type { ReactNode } from 'react';

export type MobilBlattArt = 'wuerfeln' | 'protokoll' | 'musik' | 'gruppe' | 'mehr' | null;

export type MobilReiterEintrag = {
  id: string;
  icon: string;
  name: string;
  /** Seite (Adresse) statt Blatt */
  href?: string;
  aktiv: boolean;
  zahl?: number;
  onTippen?: () => void;
  /** Ziel der Einführung (P34) */
  hilfe?: string;
};

export function MobilReiter({ eintraege }: { eintraege: MobilReiterEintrag[] }) {
  return (
    <nav className="mobil-reiter" aria-label="Bereiche">
      {eintraege.map((e) => {
        const inhalt = (
          <>
            <span className="mobil-reiter-icon" aria-hidden>
              {e.icon}
              {!!e.zahl && <span className="mobil-reiter-zahl">{e.zahl > 9 ? '9+' : e.zahl}</span>}
            </span>
            <span className="mobil-reiter-name">{e.name}</span>
          </>
        );
        const cls = 'mobil-reiter-knopf' + (e.aktiv ? ' aktiv' : '');
        return e.href ? (
          <a key={e.id} data-hilfe={e.hilfe} className={cls} href={e.href} onClick={e.onTippen} aria-current={e.aktiv ? 'page' : undefined}>
            {inhalt}
          </a>
        ) : (
          <button key={e.id} data-hilfe={e.hilfe} type="button" className={cls} onClick={e.onTippen} aria-pressed={e.aktiv}>
            {inhalt}
          </button>
        );
      })}
    </nav>
  );
}

/** Blatt über den Reitern (Vollbild bis zur Reiterleiste) mit Kopfzeile und ✕ */
export function MobilBlatt({ titel, onZu, children }: { titel: string; onZu: () => void; children: ReactNode }) {
  return (
    <section className="mobil-blatt mobil-blatt-eigen" role="dialog" aria-label={titel}>
      <header className="mobil-blatt-kopf">
        <b>{titel}</b>
        <button type="button" className="mobil-zu" onClick={onZu} aria-label="Schließen">
          ✕
        </button>
      </header>
      <div className="mobil-blatt-rumpf">{children}</div>
    </section>
  );
}
