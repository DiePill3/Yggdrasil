// Zufallstabelle (P10): Einträge mit Gewicht oder festem Bereich, eigene Würfelformel oder automatisch,
// Verweise auf andere Tabellen ([[Tabelle]] im Text oder „weiter auf“), Würfelausdrücke im Text, Import aus Text,
// Beispiele. Gewürfelt wird auf dem Server (über die Würfelleiste, damit der Wurf gleich im Protokoll steht).
import { Fragment, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { Dokument } from '../types';
import type { Resolve } from '../links';
import { api } from '../api';
import { tabelleAnfordern } from '../wuerfel';
import type { TabellenDaten, TabellenEintrag, TabellenErgebnis } from '../zufall.mjs';
import {
  BEISPIELE,
  MAX_ANZAHL,
  beispielVerweise,
  eintraegeAusText,
  formelText,
  neueEintragId,
  tabelleBereiche,
  tabellePruefen,
  tabellenDaten,
  tabellenFinder,
  wegText,
} from '../zufall.mjs';
import { statusText, useAutoSpeichern } from './useAutoSpeichern';
import '../styles/zufall.css';

interface Props {
  welt: string;
  dokument: Dokument;
  dokumente: Dokument[];
  resolve: Resolve;
  onSpeichern: (d: Dokument) => Promise<void>;
  onKarteOeffnen: (name: string) => void;
  onDokOeffnen: (id: string) => void;
  /** Beispiel mit Verweisen: fehlende Tabellen daneben anlegen */
  onNeueTabelle: (titel: string, daten: TabellenDaten) => Promise<void>;
  onLoeschen: () => void;
}

const LINK = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;

/** Text mit [[Links]]: vorhandene Karten als anklickbare Chips */
export function TextMitLinks({ text, resolve, onKarte }: { text: string; resolve?: Resolve; onKarte?: (name: string) => void }) {
  const teile: ReactNode[] = [];
  let pos = 0;
  for (const m of text.matchAll(LINK)) {
    teile.push(text.slice(pos, m.index));
    const ziel = m[1].trim();
    const anzeige = (m[2] ?? m[1]).trim();
    teile.push(
      resolve?.(ziel) && onKarte ? (
        <button key={m.index} className="zt-link" onClick={() => onKarte(ziel)}>
          {anzeige}
        </button>
      ) : (
        <b key={m.index}>{anzeige}</b>
      ),
    );
    pos = m.index + m[0].length;
  }
  teile.push(text.slice(pos));
  return <>{teile}</>;
}

/** Alle Beispiel-Tabellen, die ein Beispiel (auch über mehrere Stufen) braucht */
function benoetigt(daten: TabellenDaten) {
  const alle = new Map<string, (typeof BEISPIELE)[number]>();
  const offen = beispielVerweise(daten);
  while (offen.length) {
    const b = offen.shift()!;
    if (alle.has(b.titel)) continue;
    alle.set(b.titel, b);
    offen.push(...beispielVerweise(b.daten));
  }
  return [...alle.values()];
}

export default function Zufallstabelle(p: Props) {
  const [daten, setDaten] = useState<TabellenDaten>(() => tabellenDaten(p.dokument.daten));
  const [titel, setTitel] = useState(p.dokument.titel);
  const status = useAutoSpeichern(p.dokument, titel, daten, p.onSpeichern);
  const [anzahl, setAnzahl] = useState(1);
  const [ohneWiederholung, setOhneWiederholung] = useState(false);
  const [verdeckt, setVerdeckt] = useState(false);
  const [ergebnisse, setErgebnisse] = useState<TabellenErgebnis[]>([]);
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState('');
  const [importText, setImportText] = useState('');

  const { formel, automatisch, bereiche } = useMemo(() => tabelleBereiche(daten), [daten]);
  const hinweise = useMemo(() => tabellePruefen(daten), [daten]);
  const andere = p.dokumente.filter((d) => d.art === 'zufallstabelle' && d.id !== p.dokument.id).sort((a, b) => a.titel.localeCompare(b.titel, 'de'));
  const finde = useMemo(() => tabellenFinder(p.dokumente), [p.dokumente]);
  const getroffen = new Set(ergebnisse.map((e) => e.eintrag));

  const eintragAendern = (id: string, teil: Partial<TabellenEintrag>) =>
    setDaten((d) => ({ ...d, eintraege: d.eintraege.map((e) => (e.id === id ? { ...e, ...teil } : e)) }));
  const verschieben = (i: number, um: number) =>
    setDaten((d) => {
      const j = i + um;
      if (j < 0 || j >= d.eintraege.length) return d;
      const e = [...d.eintraege];
      [e[i], e[j]] = [e[j], e[i]];
      return { ...d, eintraege: e };
    });
  const hinzufuegen = () =>
    setDaten((d) => {
      const letzt = bereiche.reduce((m, b) => (b ? Math.max(m, b[1]) : m), 0);
      const neu: TabellenEintrag = { id: neueEintragId(), text: '', gewicht: 1, ...(d.bereiche ? { von: letzt + 1, bis: letzt + 1 } : {}) };
      return { ...d, eintraege: [...d.eintraege, neu] };
    });

  /** Umschalten Gewichte ↔ feste Bereiche, ohne dass sich die Verteilung ändert */
  const artWechseln = (fest: boolean) =>
    setDaten((d) => {
      if (fest === d.bereiche) return d;
      const b = tabelleBereiche(d).bereiche;
      const eintraege = d.eintraege.map((e, i) => {
        const r = b[i];
        if (fest) return r ? { ...e, von: r[0], bis: r[1] } : { ...e, von: undefined, bis: undefined };
        const { von: _v, bis: _b, ...rest } = e;
        return { ...rest, gewicht: r ? r[1] - r[0] + 1 : 0 };
      });
      return { ...d, bereiche: fest, eintraege };
    });

  const uebernehmen = (ersetzen: boolean) => {
    const imp = eintraegeAusText(importText);
    if (!imp.eintraege.length) return;
    setDaten((d) => {
      if (ersetzen || !d.eintraege.length) return { formel: imp.formel, bereiche: imp.bereiche, eintraege: imp.eintraege };
      // Anhängen: in die Art der Tabelle übertragen
      const letzt = tabelleBereiche(d).bereiche.reduce((m, b) => (b ? Math.max(m, b[1]) : m), 0);
      const dazu = imp.eintraege.map((e, i) =>
        d.bereiche
          ? { ...e, von: imp.bereiche ? e.von : letzt + i + 1, bis: imp.bereiche ? e.bis : letzt + i + 1 }
          : { id: e.id, text: e.text, gewicht: imp.bereiche && e.von !== undefined ? (e.bis ?? e.von) - e.von + 1 : 1 },
      );
      return { ...d, eintraege: [...d.eintraege, ...dazu] };
    });
    setImportText('');
  };

  const beispielLaden = async (titelBeispiel: string) => {
    const b = BEISPIELE.find((x) => x.titel === titelBeispiel);
    if (!b) return;
    if (daten.eintraege.some((e) => e.text.trim()) && !confirm(`Die Einträge durch das Beispiel „${b.titel}“ ersetzen?`)) return;
    setDaten(tabellenDaten(JSON.parse(JSON.stringify(b.daten))));
    if (/^Neue Zufallstabelle/.test(titel) || !titel.trim()) setTitel(b.titel);
    const fehlend = benoetigt(b.daten).filter((x) => !finde(x.titel) && x.titel !== b.titel);
    try {
      for (const x of fehlend) await p.onNeueTabelle(x.titel, x.daten);
    } catch (e) {
      setFehler(e instanceof Error ? e.message : String(e));
    }
  };

  const wuerfeln = () => {
    setFehler('');
    setLaeuft(true);
    const fertig = (r: TabellenErgebnis[]) => {
      setErgebnisse(r);
      setLaeuft(false);
    };
    const fehlerMelden = (m: string) => {
      setFehler(m);
      setLaeuft(false);
    };
    const wunsch = { dok: p.dokument.id, anzahl, ohneWiederholung, daten, verdeckt };
    // ohne Würfelleiste (sollte auf der Arbeitsfläche nicht vorkommen) direkt beim Server
    if (!tabelleAnfordern({ ...wunsch, fertig, fehler: fehlerMelden }))
      api.tabelleWuerfeln(p.welt, wunsch).then((r) => fertig(r.ergebnisse), (e) => fehlerMelden(e instanceof Error ? e.message : String(e)));
  };

  return (
    <div className="werkzeug zt">
      <div className="werkzeug-kopf">
        <span className="typ-badge">📜 Zufallstabelle</span>
        <input className="werkzeug-titel" value={titel} onChange={(e) => setTitel(e.target.value)} aria-label="Titel" />
        <span className={'speicher-status ' + status}>{statusText(status)}</span>
        <select
          className="zt-beispiel"
          value=""
          onChange={(e) => void beispielLaden(e.target.value)}
          title="Eigene Beispieltabellen als Ausgangspunkt (Tabellen, auf die sie verweisen, werden mit angelegt)"
        >
          <option value="">Beispiel laden …</option>
          {BEISPIELE.map((b) => (
            <option key={b.titel} value={b.titel}>
              {b.titel}
            </option>
          ))}
        </select>
        <button className="gefahr" onClick={p.onLoeschen} title="Zufallstabelle in den Papierkorb">
          🗑️
        </button>
      </div>

      <div className="zt-rumpf">
        <section className="zt-wurf" aria-label="Würfeln">
          <div className="zt-wurf-leiste">
            <button className="primaer zt-wuerfeln" onClick={wuerfeln} disabled={laeuft || !formel || !daten.eintraege.length}>
              🎲 Würfeln{formel ? ` (${formelText(formel)})` : ''}
            </button>
            <label title="Mehrfach würfeln">
              ×
              <input
                type="number"
                min={1}
                max={MAX_ANZAHL}
                value={anzahl}
                onChange={(e) => setAnzahl(Math.max(1, Math.min(MAX_ANZAHL, Math.round(Number(e.target.value)) || 1)))}
              />
            </label>
            <label title="Jeden Eintrag dieser Tabelle höchstens einmal">
              <input type="checkbox" checked={ohneWiederholung} onChange={(e) => setOhneWiederholung(e.target.checked)} /> ohne Wiederholung
            </label>
            <label title="Verdeckte Würfe sehen Spieler nicht im Protokoll">
              <input type="checkbox" checked={verdeckt} onChange={(e) => setVerdeckt(e.target.checked)} /> 🔒 verdeckt
            </label>
          </div>
          {fehler && <p className="zt-fehler">{fehler}</p>}
          {ergebnisse.length > 0 && (
            <ol className="zt-ergebnisse">
              {ergebnisse.map((e, i) => (
                <li key={i}>
                  <div className="zt-ergebnis">
                    <span className="zt-zahl">{e.wurf}</span>
                    <span>
                      <TextMitLinks text={e.text} resolve={p.resolve} onKarte={p.onKarteOeffnen} />
                    </span>
                  </div>
                  <div className="zt-weg" title="Wurfweg: welche Tabelle, welcher Wurf">
                    {wegText(e.weg)}
                    {e.gekappt && <span className="zt-warn"> · Verschachtelung abgeschnitten (Schleifenschutz)</span>}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="zt-einstellungen">
          <label>
            Würfel{' '}
            <input
              className="zt-formel"
              value={daten.formel}
              placeholder={automatisch && formel ? `automatisch: ${formelText(formel)}` : 'z. B. W6, 2W6, W100'}
              onChange={(e) => setDaten((d) => ({ ...d, formel: e.target.value }))}
              aria-label="Würfelformel der Tabelle"
            />
          </label>
          {formel && (
            <span className="leise">
              Würfe {formel.min}–{formel.max}
            </span>
          )}
          <span className="zt-umschalter" role="radiogroup" aria-label="Art der Einträge">
            <button role="radio" aria-checked={!daten.bereiche} className={!daten.bereiche ? 'aktiv' : ''} onClick={() => artWechseln(false)}>
              Gewichte
            </button>
            <button role="radio" aria-checked={daten.bereiche} className={daten.bereiche ? 'aktiv' : ''} onClick={() => artWechseln(true)}>
              Feste Bereiche
            </button>
          </span>
        </section>
        {hinweise.length > 0 && (
          <ul className="zt-hinweise">
            {hinweise.map((h) => (
              <li key={h}>⚠️ {h}</li>
            ))}
          </ul>
        )}

        <table className="zt-tabelle">
          <thead>
            <tr>
              <th>Bereich</th>
              <th>{daten.bereiche ? 'von – bis' : 'Gewicht'}</th>
              <th>Eintrag</th>
              <th title="Nach diesem Eintrag auf einer anderen Tabelle weiterwürfeln">weiter auf</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {daten.eintraege.map((e, i) => {
              const b = bereiche[i];
              return (
                <tr key={e.id} className={getroffen.has(i) ? 'getroffen' : undefined}>
                  <td className="zt-bereich">{b ? (b[0] === b[1] ? b[0] : `${b[0]}–${b[1]}`) : '–'}</td>
                  <td className="zt-zahlen">
                    {daten.bereiche ? (
                      <>
                        <input type="number" value={e.von ?? ''} onChange={(x) => eintragAendern(e.id, { von: x.target.value === '' ? undefined : Number(x.target.value) })} aria-label="von" />
                        <span>–</span>
                        <input type="number" value={e.bis ?? ''} onChange={(x) => eintragAendern(e.id, { bis: x.target.value === '' ? undefined : Number(x.target.value) })} aria-label="bis" />
                      </>
                    ) : (
                      <input type="number" min={0} value={e.gewicht} onChange={(x) => eintragAendern(e.id, { gewicht: Math.max(0, Math.round(Number(x.target.value)) || 0) })} aria-label="Gewicht" />
                    )}
                  </td>
                  <td>
                    <input
                      className="zt-text"
                      value={e.text}
                      placeholder="Text – [[Karte]] verlinkt, [[Tabelle]] würfelt weiter, 2W6 wird ausgerechnet"
                      onChange={(x) => eintragAendern(e.id, { text: x.target.value })}
                      aria-label={`Eintrag ${i + 1}`}
                    />
                  </td>
                  <td>
                    <select value={e.tabelle ?? ''} onChange={(x) => eintragAendern(e.id, { tabelle: x.target.value || undefined })} aria-label="weiter auf Tabelle">
                      <option value="">–</option>
                      {e.tabelle && !finde(e.tabelle) && <option value={e.tabelle}>{e.tabelle} (fehlt)</option>}
                      {andere.map((d) => (
                        <option key={d.id} value={d.titel}>
                          {d.titel}
                        </option>
                      ))}
                    </select>
                    {e.tabelle && finde(e.tabelle) && (
                      <button className="mini" onClick={() => p.onDokOeffnen(finde(e.tabelle!)!.id)} title="Tabelle öffnen">
                        ↗
                      </button>
                    )}
                  </td>
                  <td className="zt-aktionen">
                    <button className="mini" onClick={() => verschieben(i, -1)} disabled={i === 0} title="nach oben">
                      ↑
                    </button>
                    <button className="mini" onClick={() => verschieben(i, 1)} disabled={i === daten.eintraege.length - 1} title="nach unten">
                      ↓
                    </button>
                    <button className="mini" onClick={() => setDaten((d) => ({ ...d, eintraege: d.eintraege.filter((x) => x.id !== e.id) }))} title="Eintrag löschen">
                      ✕
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="zt-unten">
          <button onClick={hinzufuegen}>+ Eintrag</button>
          {!daten.eintraege.length && <span className="leise">Noch keine Einträge – oben ein Beispiel laden oder unten Text einfügen.</span>}
        </div>

        <details className="zt-import" open={!daten.eintraege.length || undefined}>
          <summary>Einträge aus Text übernehmen</summary>
          <textarea
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            rows={6}
            placeholder={'Eine Zeile je Eintrag, z. B.\nZum schiefen Kessel\nDie durstige Eule\n\noder mit Bereichen:\n01-05 1W4+1 Wölfe\n06-95 Nichts\n96-00 Ein Drache'}
          />
          <div className="zt-unten">
            <button className="primaer" onClick={() => uebernehmen(false)} disabled={!importText.trim()}>
              Anhängen
            </button>
            <button onClick={() => uebernehmen(true)} disabled={!importText.trim()}>
              Ersetzen
            </button>
            <span className="leise">
              {importText.trim() &&
                (() => {
                  const imp = eintraegeAusText(importText);
                  return (
                    <Fragment>
                      {imp.eintraege.length} Einträge{imp.bereiche ? ', mit Bereichen' : ''}
                      {imp.formel ? `, Würfel ${imp.formel}` : ''}
                    </Fragment>
                  );
                })()}
            </span>
          </div>
        </details>
      </div>
    </div>
  );
}
