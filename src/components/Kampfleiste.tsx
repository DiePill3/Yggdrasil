// Kampfleiste der Gefechtskarte (P2): seitlich, einklappbar. Spielleitung: Teilnehmer aufnehmen, Initiative würfeln
// (alle / nur NSC), sortieren und per Ziehen umstellen, Runde und Zug vor/zurück, TP (Wert oder ±), verborgen.
// Spieler am Spieltisch: Reihenfolge, Runde und aktive Figur (vom Server gefiltert), eigene Initiative und TP.
// Datenmodell und Regeln: src/kampf.ts; Spieler-Filter: kampfFuerSpieler in src/sichtbarkeit.mjs.
import { Suspense, lazy, useState } from 'react';
import type { DragEvent } from 'react';
import type { Dokument } from '../types';
import { api } from '../api';
import { blockWerte, bogenWerte, charakterbogen, mitVorzeichen, wertblock } from '../dnd5e';
import { STUFEN_TEXT, istBesiegt, neuerKampf, ordnen, teilnehmerDazu, teilnehmerWeg, tpAenderung, tpStufe, verschieben, zugWechseln } from '../kampf';
import type { KampfDaten, KampfTeilnehmer } from '../kampf';
import type { GefechtsDaten } from '../gefechtskarte';
import { stempelArt } from '../stempel';
import { w20Mit, wurfAnfordern, wuerfeln, wurfText } from '../wuerfel';
import '../styles/kampf.css';
import { fehlerMelden } from '../meldungen';

// Beute in die Gruppenkasse (P16), erst beim Öffnen geladen
const BeuteDialog = lazy(() => import('./BeuteDialog'));

// ---------- Hilfen (auch für Gefechtskarte.tsx) ----------

const dokVon = (doks: Dokument[], id: string | undefined, art: Dokument['art']) => (id ? doks.find((d) => d.id === id && d.art === art) : undefined);

/** Gegner-Marker (Stempel der Gruppe „gegner“) */
export const istGegnerMarker = (art: string) => stempelArt(art)?.gruppe === 'gegner';

/** Anzeigename: Figur → ihr Name; Gegner → Beschriftung, kurze Beschriftungen („1“, „G2“) mit Wertblock-Namen davor. */
export function teilnehmerName(t: Pick<KampfTeilnehmer, 'id' | 'art' | 'name'>, d: GefechtsDaten, doks: Dokument[]): string {
  if (t.art === 'figur') return d.figuren.find((f) => f.id === t.id)?.name ?? t.name ?? 'Figur';
  const s = d.stempel.find((x) => x.id === t.id);
  if (!s) return t.name ?? 'Gegner';
  const wb = dokVon(doks, s.wertblock, 'wertblock5e');
  const wbName = wb ? wertblock(wb.daten).name.trim() || wb.titel : undefined;
  const n = s.name?.trim();
  if (n && !/^\w{1,3}$/.test(n)) return n;
  if (!wbName && !n) return t.name ?? 'Gegner';
  return [wbName ?? 'Gegner', n].filter(Boolean).join(' ');
}

/** Initiative-Bonus: aus dem 5e-Bogen (GE + Initiative-Bonus) bzw. Wertblock (GE), sonst von Hand. */
export function iniBonus(t: KampfTeilnehmer, d: GefechtsDaten, doks: Dokument[]): { wert: number; quelle: 'bogen' | 'wertblock' | 'hand' } {
  if (t.art === 'figur') {
    const b = dokVon(doks, d.figuren.find((f) => f.id === t.id)?.bogen, 'charakterbogen5e');
    if (b) return { wert: bogenWerte(charakterbogen(b.daten)).initiative, quelle: 'bogen' };
  } else {
    const w = dokVon(doks, d.stempel.find((s) => s.id === t.id)?.wertblock, 'wertblock5e');
    if (w) return { wert: blockWerte(wertblock(w.daten)).initiative, quelle: 'wertblock' };
  }
  return { wert: t.bonus ?? 0, quelle: 'hand' };
}

/** TP aus einem Wertblock (feste TP oder Durchschnitt der Formel) */
export function wertblockTp(doks: Dokument[], id: string | undefined): number | undefined {
  const w = dokVon(doks, id, 'wertblock5e');
  return w ? blockWerte(wertblock(w.daten)).tp : undefined;
}

/** Neuer Teilnehmer für eine Figur bzw. einen Gegner-Marker; Gegner mit Wertblock bringen ihre TP mit. */
export function teilnehmerFuer(x: { id: string; art: KampfTeilnehmer['art'] }, d: GefechtsDaten, doks: Dokument[]): Omit<KampfTeilnehmer, 'zufall'> {
  const name = teilnehmerName(x, d, doks);
  if (x.art === 'figur') return { id: x.id, art: x.art, name };
  const tp = wertblockTp(doks, d.stempel.find((s) => s.id === x.id)?.wertblock);
  return { id: x.id, art: x.art, name, ...(tp !== undefined ? { tp, tpMax: tp } : {}) };
}

/**
 * Initiative würfeln: über die Würfelleiste (landet im Wurfprotokoll, verdeckt nur bei der Spielleitung);
 * ist keine Würfelleiste offen, hier würfeln und selbst melden.
 */
function iniWurf(welt: string, name: string, bonus: number, verdeckt: boolean): number {
  const ausdruck = w20Mit(bonus);
  const titel = `Initiative – ${name}`;
  let summe: number | undefined;
  wurfAnfordern({ ausdruck, titel, art: 'normal', verdeckt, fertig: (s) => (summe = s) });
  if (summe !== undefined) return summe;
  const e = wuerfeln(ausdruck, 'normal')!;
  void api
    .wurfMelden(welt, { ausdruck: e.ausdruck, titel, einzeln: wurfText(e), art: e.art, summe: e.summe, ...(e.krit ? { krit: e.krit } : {}), ...(verdeckt ? { verdeckt } : {}) })
    .catch(fehlerMelden('Initiativewurf nicht ins Protokoll übernommen'));
  return e.summe;
}

// ---------- Komponente ----------

/** Änderung am Kampf: bekommt den aktuellen Stand (undefined = kein Kampf) und liefert den neuen */
export type KampfAenderung = (k: KampfDaten | undefined, d: GefechtsDaten) => KampfDaten | undefined;

interface Props {
  welt: string;
  daten: GefechtsDaten;
  dokumente: Dokument[];
  /** Spielleitung im Editor */
  dm: boolean;
  /** Spieler am Spieltisch (eigene Figuren) */
  spielerId?: string;
  offen: boolean;
  setOffen: (o: boolean) => void;
  /** Rechts ist ein Panel offen: die Leiste rückt daneben */
  neben?: boolean;
  zentrieren: boolean;
  setZentrieren: (z: boolean) => void;
  /** Spielleitung: Kampf ändern (mit Rückgängig-Schritt) */
  kampfAendern?: (f: KampfAenderung) => void;
  /** Spielleitung: Wertblock eines Gegner-Markers setzen */
  onWertblock?: (stempelId: string, wertblockId: string | undefined) => void;
  /** Spielleitung: TP einer Figur mit 5e-Bogen in den Bogen schreiben */
  onBogenTp?: (bogenId: string, tp: number) => void;
  /** Spieler: eigene Initiative/TP an den Server */
  onSpielerAktion?: (a: { id: string; ini?: number; tp?: number }) => void;
  /** Teilnehmer auf der Karte zeigen (zentrieren, im Editor auswählen) */
  onZeigen: (id: string) => void;
}

export default function Kampfleiste(p: Props) {
  const { daten: d, dokumente: doks } = p;
  const k = d.kampf;
  const [hinzu, setHinzu] = useState<Set<string> | null>(null);
  const [details, setDetails] = useState<string | null>(null);
  const [ziehen, setZiehen] = useState<{ id: string; ziel?: string; danach?: boolean } | null>(null);
  const [verdeckt, setVerdeckt] = useState(true);
  const [tpText, setTpText] = useState<{ id: string; text: string } | null>(null);
  const [beute, setBeute] = useState(false);

  if (!k && !p.dm) return null;

  const aendern = (f: KampfAenderung) => p.kampfAendern?.(f);
  const name = (t: KampfTeilnehmer) => (p.dm ? teilnehmerName(t, d, doks) : (t.art === 'figur' ? d.figuren.find((f) => f.id === t.id)?.name : undefined) ?? t.name ?? (t.art === 'figur' ? 'Figur' : 'Gegner'));
  const eigen = (t: KampfTeilnehmer) => !!p.spielerId && t.art === 'figur' && d.figuren.find((f) => f.id === t.id)?.spieler === p.spielerId;
  const aktiv = k?.teilnehmer.find((t) => t.id === k.aktiv);

  // ---------- eingeklappt ----------
  if (!p.offen) {
    return (
      <button className={'kl-zu' + (p.neben ? ' kl-neben' : '') + (k ? ' kl-laeuft' : '')} onClick={() => p.setOffen(true)} title="Kampfleiste öffnen">
        ⚔️ {k ? (k.runde ? `Runde ${k.runde}${aktiv ? ' · ' + name(aktiv) : ''}` : 'Kampf') : 'Kampf'}
      </button>
    );
  }

  // ---------- Spielleitung: Aktionen ----------
  const kandidaten = [
    ...d.figuren.map((f) => ({ id: f.id, art: 'figur' as const, name: f.name })),
    ...d.stempel.filter((s) => istGegnerMarker(s.art)).map((s) => ({ id: s.id, art: 'gegner' as const, name: teilnehmerName({ id: s.id, art: 'gegner' }, d, doks) })),
  ].filter((x) => !k?.teilnehmer.some((t) => t.id === x.id));

  const aufnehmen = (auswahl: Set<string>) => {
    aendern((alt, dd) =>
      teilnehmerDazu(
        alt ?? neuerKampf(),
        kandidaten.filter((x) => auswahl.has(x.id)).map((x) => teilnehmerFuer(x, dd, doks)),
      ),
    );
    setHinzu(null);
  };

  const wuerfelnFuer = (nurNsc: boolean) =>
    aendern((alt, dd) => {
      if (!alt) return alt;
      const jetzt = Date.now();
      const teilnehmer = alt.teilnehmer.map((t) => {
        if (nurNsc && t.art !== 'gegner') return t;
        const ini = iniWurf(p.welt, teilnehmerName(t, dd, doks), iniBonus(t, dd, doks).wert, t.art === 'gegner' && verdeckt);
        return { ...t, ini, t: jetzt };
      });
      return { ...alt, teilnehmer: ordnen(teilnehmer, (t) => iniBonus(t, dd, doks).wert) };
    });

  const sortieren = () => aendern((alt, dd) => alt && { ...alt, teilnehmer: ordnen(alt.teilnehmer, (t) => iniBonus(t, dd, doks).wert) });
  const zug = (r: 1 | -1) => aendern((alt) => alt && zugWechseln(alt, r));
  const tnAendern = (id: string, a: Partial<KampfTeilnehmer>, stempeln = false) =>
    aendern((alt) => alt && { ...alt, teilnehmer: alt.teilnehmer.map((t) => (t.id === id ? { ...t, ...a, ...(stempeln ? { t: Date.now() } : {}) } : t)) });
  const beenden = () => {
    if (!confirm('Kampf beenden? Reihenfolge, Initiative und Gegner-TP der Leiste werden entfernt.')) return;
    aendern(() => undefined);
    if (confirm('Beute in die Gruppenkasse legen?')) setBeute(true);
  };

  const tpSetzen = (t: KampfTeilnehmer, wert: string) => {
    const a = tpAenderung(t, wert);
    setTpText(null);
    if (!a) return;
    if (p.dm) {
      tnAendern(t.id, a, true);
      const bogen = t.art === 'figur' ? d.figuren.find((f) => f.id === t.id)?.bogen : undefined;
      if (bogen && dokVon(doks, bogen, 'charakterbogen5e')) p.onBogenTp?.(bogen, a.tp);
    } else if (eigen(t)) p.onSpielerAktion?.({ id: t.id, tp: a.tp });
  };

  const selbstWuerfeln = (t: KampfTeilnehmer) => {
    const ini = iniWurf(p.welt, name(t), iniBonus(t, d, doks).wert, false);
    p.onSpielerAktion?.({ id: t.id, ini });
  };

  // ---------- Ziehen ----------
  const ueber = (e: DragEvent<HTMLLIElement>, ziel: string) => {
    if (!ziehen) return;
    e.preventDefault();
    const r = e.currentTarget.getBoundingClientRect();
    const danach = e.clientY > r.top + r.height / 2;
    if (ziehen.ziel !== ziel || ziehen.danach !== danach) setZiehen({ ...ziehen, ziel, danach });
  };
  const ablegen = () => {
    if (ziehen?.ziel) {
      const { id, ziel, danach } = ziehen;
      aendern((alt) => alt && verschieben(alt, id, ziel, danach));
    }
    setZiehen(null);
  };

  // ---------- Zeilen ----------
  const tpZelle = (t: KampfTeilnehmer) => {
    const darf = p.dm || eigen(t);
    if (!p.dm && t.art === 'gegner') {
      const stufe = t.stufe ?? tpStufe(t.tp, t.tpMax);
      return <span className={'kl-stufe kl-stufe-' + (stufe ?? 'leer')}>{stufe ? STUFEN_TEXT[stufe] : '–'}</span>;
    }
    if (tpText?.id === t.id)
      return (
        <input
          className="kl-tp-eingabe"
          autoFocus
          value={tpText.text}
          placeholder="12, +5, −7"
          onChange={(e) => setTpText({ id: t.id, text: e.target.value })}
          onBlur={() => tpSetzen(t, tpText.text)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') tpSetzen(t, tpText.text);
            if (e.key === 'Escape') setTpText(null);
          }}
        />
      );
    const anteil = t.tp !== undefined && t.tpMax ? Math.max(0, Math.min(1, t.tp / t.tpMax)) : undefined;
    return (
      <button
        className="kl-tp"
        disabled={!darf}
        onClick={() => setTpText({ id: t.id, text: '' })}
        title={darf ? 'TP ändern: Zahl setzt, +5 heilt, −7 zieht ab' : 'Trefferpunkte'}
      >
        <span>
          {t.tp ?? '–'}
          <small>/{t.tpMax ?? '–'}</small>
        </span>
        {anteil !== undefined && (
          <i className="kl-tp-balken">
            <i style={{ width: `${anteil * 100}%` }} className={anteil > 0.5 ? '' : anteil > 0 ? 'kl-tp-mittel' : 'kl-tp-null'} />
          </i>
        )}
      </button>
    );
  };

  const iniZelle = (t: KampfTeilnehmer) => {
    if (p.dm)
      return (
        <input
          className="kl-ini"
          type="number"
          value={t.ini ?? ''}
          placeholder="–"
          title={`Initiative (Bonus ${mitVorzeichen(iniBonus(t, d, doks).wert)})`}
          onChange={(e) => tnAendern(t.id, { ini: e.target.value === '' ? undefined : Math.round(+e.target.value) }, true)}
        />
      );
    if (eigen(t) && t.ini === undefined && p.onSpielerAktion)
      return (
        <button className="kl-ini kl-selbst" onClick={() => selbstWuerfeln(t)} title={`Initiative würfeln (${w20Mit(iniBonus(t, d, doks).wert)})`}>
          🎲
        </button>
      );
    return <span className="kl-ini">{t.art === 'gegner' ? '' : (t.ini ?? '–')}</span>;
  };

  const zeile = (t: KampfTeilnehmer) => {
    const bonus = p.dm ? iniBonus(t, d, doks) : null;
    const stempel = t.art === 'gegner' ? d.stempel.find((s) => s.id === t.id) : undefined;
    const besiegt = istBesiegt(t);
    return (
      <li
        key={t.id}
        className={
          'kl-zeile' +
          (t.id === k?.aktiv ? ' kl-aktiv' : '') +
          (besiegt ? ' kl-besiegt' : '') +
          (t.verborgen ? ' kl-verborgen' : '') +
          (eigen(t) ? ' kl-eigen' : '') +
          (ziehen?.ziel === t.id ? (ziehen.danach ? ' kl-drop-nach' : ' kl-drop-vor') : '') +
          (ziehen?.id === t.id ? ' kl-gezogen' : '')
        }
        draggable={p.dm}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', t.id);
          setZiehen({ id: t.id });
        }}
        onDragOver={(e) => ueber(e, t.id)}
        onDrop={(e) => {
          e.preventDefault();
          ablegen();
        }}
        onDragEnd={() => setZiehen(null)}
      >
        <div className="kl-haupt">
          {p.dm && <span className="kl-griff" title="Ziehen, um die Reihenfolge zu ändern">⋮⋮</span>}
          {iniZelle(t)}
          <button className="kl-name" onClick={() => p.onZeigen(t.id)} title="Auf der Karte zeigen">
            <span className={'kl-art kl-art-' + t.art}>{t.art === 'gegner' ? '◆' : '●'}</span>
            {name(t)}
            {besiegt && (p.dm || t.art !== 'gegner') && <em className="kl-marke">besiegt</em>}
            {t.verborgen && p.dm && <em className="kl-marke">verborgen</em>}
          </button>
          {tpZelle(t)}
          {p.dm && (
            <button className={'kl-mehr' + (details === t.id ? ' aktiv' : '')} onClick={() => setDetails(details === t.id ? null : t.id)} title="Mehr: Bonus, Wertblock, verbergen, entfernen">
              ⋯
            </button>
          )}
        </div>
        {p.dm && details === t.id && bonus && (
          <div className="kl-details">
            <label title={bonus.quelle === 'hand' ? 'Bonus von Hand' : `Aus dem ${bonus.quelle === 'bogen' ? '5e-Bogen' : 'Wertblock'}`}>
              Bonus
              {bonus.quelle === 'hand' ? (
                <input type="number" value={t.bonus ?? ''} placeholder="0" onChange={(e) => tnAendern(t.id, { bonus: e.target.value === '' ? undefined : Math.round(+e.target.value) })} />
              ) : (
                <span className="kl-wert">
                  {mitVorzeichen(bonus.wert)} <small>({bonus.quelle === 'bogen' ? 'Bogen' : 'Wertblock'})</small>
                </span>
              )}
            </label>
            <label>
              TP max
              <input type="number" min={0} value={t.tpMax ?? ''} placeholder="–" onChange={(e) => tnAendern(t.id, { tpMax: e.target.value === '' ? undefined : Math.max(0, Math.round(+e.target.value)) }, true)} />
            </label>
            {stempel && (
              <label className="kl-breit">
                Wertblock
                <select
                  value={stempel.wertblock ?? ''}
                  onChange={(e) => {
                    const id = e.target.value || undefined;
                    p.onWertblock?.(stempel.id, id);
                    const tp = wertblockTp(doks, id);
                    if (tp !== undefined && t.tp === undefined) tnAendern(t.id, { tp, tpMax: tp }, true);
                  }}
                >
                  <option value="">– keiner –</option>
                  {doks
                    .filter((x) => x.art === 'wertblock5e')
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.titel}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <div className="kl-knoepfe kl-breit">
              <button onClick={() => tnAendern(t.id, { verborgen: t.verborgen ? undefined : true })} title="Verborgene Teilnehmer sehen Spieler nicht">
                {t.verborgen ? '👁 Zeigen' : '🙈 Verbergen'}
              </button>
              <button className="gefahr" onClick={() => aendern((alt) => alt && teilnehmerWeg(alt, t.id))}>
                Aus dem Kampf
              </button>
            </div>
          </div>
        )}
      </li>
    );
  };

  return (
    <aside className={'kl' + (p.neben ? ' kl-neben' : '')} aria-label="Kampfleiste">
      <header className="kl-kopf">
        <b>⚔️ Kampf</b>
        {k && <span className="kl-runde">{k.runde ? `Runde ${k.runde}` : 'nicht begonnen'}</span>}
        <button className="kl-klein" onClick={() => p.setOffen(false)} title="Einklappen">
          ⟩
        </button>
      </header>

      {!k && p.dm && (
        <div className="kl-leer">
          <p>Noch kein Kampf auf dieser Karte.</p>
          <button
            onClick={() => {
              aendern((alt) => alt ?? neuerKampf());
              setHinzu(new Set(kandidaten.map((x) => x.id)));
            }}
          >
            ⚔️ Kampf beginnen
          </button>
          <p className="leise">Tipp: Rechtsklick auf eine Figur oder einen Gegner-Marker nimmt ihn einzeln in den Kampf.</p>
          <button onClick={() => setBeute(true)} title="Gegenstände aus der Bibliothek und Münzen ins Gruppeninventar">
            💰 Beute in die Gruppe legen
          </button>
        </div>
      )}

      {k && (
        <>
          <div className="kl-zug">
            {p.dm && (
              <button onClick={() => zug(-1)} disabled={!k.runde} title="Zug zurück">
                ◀
              </button>
            )}
            <span className="kl-wer">{aktiv ? name(aktiv) : k.runde ? '–' : 'Bereit'}</span>
            {p.dm && (
              <button className="kl-weiter" onClick={() => zug(1)} disabled={!k.teilnehmer.length} title={k.runde ? 'Nächster Zug' : 'Kampf starten: Runde 1'}>
                {k.runde ? 'Weiter ▶' : 'Start ▶'}
              </button>
            )}
          </div>

          {p.dm && (
            <div className="kl-werkzeuge">
              <button onClick={() => wuerfelnFuer(false)} disabled={!k.teilnehmer.length} title="Initiative für alle würfeln und sortieren">
                🎲 Alle
              </button>
              <button onClick={() => wuerfelnFuer(true)} disabled={!k.teilnehmer.some((t) => t.art === 'gegner')} title="Initiative nur für Gegner (NSC) würfeln und sortieren">
                🎲 nur NSC
              </button>
              <button onClick={sortieren} title="Nach Initiative sortieren (Gleichstand: höherer Bonus, sonst Zufall)">
                ↧ Sortieren
              </button>
              <button onClick={() => setHinzu(hinzu ? null : new Set())} className={hinzu ? 'aktiv' : ''} disabled={!kandidaten.length && !hinzu} title="Figuren und Gegner aufnehmen">
                ＋
              </button>
            </div>
          )}

          {p.dm && hinzu && (
            <div className="kl-hinzu">
              <div className="kl-knoepfe">
                <button onClick={() => setHinzu(new Set(kandidaten.filter((x) => x.art === 'figur').map((x) => x.id)))}>Alle Figuren</button>
                <button onClick={() => setHinzu(new Set(kandidaten.filter((x) => x.art === 'gegner').map((x) => x.id)))}>Alle Gegner</button>
              </div>
              {kandidaten.length ? (
                <ul>
                  {kandidaten.map((x) => (
                    <li key={x.id}>
                      <label>
                        <input
                          type="checkbox"
                          checked={hinzu.has(x.id)}
                          onChange={(e) => {
                            const s = new Set(hinzu);
                            if (e.target.checked) s.add(x.id);
                            else s.delete(x.id);
                            setHinzu(s);
                          }}
                        />
                        <span className={'kl-art kl-art-' + x.art}>{x.art === 'gegner' ? '◆' : '●'}</span> {x.name}
                      </label>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="leise">Alle Figuren und Gegner-Marker sind schon im Kampf.</p>
              )}
              <div className="kl-knoepfe">
                <button onClick={() => setHinzu(null)}>Abbrechen</button>
                <button className="kl-weiter" disabled={!hinzu.size} onClick={() => aufnehmen(hinzu)}>
                  In den Kampf ({hinzu.size})
                </button>
              </div>
            </div>
          )}

          {k.teilnehmer.length ? (
            <ol className="kl-liste" onDragLeave={(e) => e.currentTarget === e.target && setZiehen((z) => z && { id: z.id })}>
              {k.teilnehmer.map(zeile)}
            </ol>
          ) : (
            <p className="kl-leer leise">{p.dm ? 'Noch niemand im Kampf – mit ＋ oder Rechtsklick auf der Karte aufnehmen.' : 'Noch niemand im Kampf.'}</p>
          )}

          <footer className="kl-fuss">
            <label title="Bei jedem Zugwechsel die Karte auf die Figur am Zug ausrichten">
              <input type="checkbox" checked={p.zentrieren} onChange={(e) => p.setZentrieren(e.target.checked)} /> Aktive zentrieren
            </label>
            {p.dm && (
              <>
                <label title="Teilnehmer mit 0 TP beim Weiterschalten auslassen">
                  <input type="checkbox" checked={k.ueberspringen} onChange={(e) => aendern((alt) => alt && { ...alt, ueberspringen: e.target.checked })} /> Besiegte überspringen
                </label>
                <label title="Initiative der Gegner verdeckt würfeln: Spieler sehen den Wurf nicht im Protokoll">
                  <input type="checkbox" checked={verdeckt} onChange={(e) => setVerdeckt(e.target.checked)} /> NSC verdeckt würfeln
                </label>
                <button onClick={() => setBeute(true)} title="Beute in die Gruppenkasse legen (Bibliothek und Münzen)">
                  💰 Beute
                </button>
                <button className="gefahr" onClick={beenden}>
                  Kampf beenden
                </button>
              </>
            )}
          </footer>
        </>
      )}
      {beute && (
        <Suspense fallback={null}>
          <BeuteDialog welt={p.welt} onSchliessen={() => setBeute(false)} />
        </Suspense>
      )}
    </aside>
  );
}
