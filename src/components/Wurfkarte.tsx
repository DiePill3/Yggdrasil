// Wurfkarten (P6): Wurf-Dialog (Ziele, Grad, Vorteil/Nachteil) und die Karte im Wurfprotokoll mit Rettungswürfen
// und „Schaden anwenden“. Beides lebt in der Würfelleiste (Wuerfel.tsx); gewürfelt und geprüft wird auf dem Server.
import { useEffect, useState } from 'react';
import { api } from '../api';
import type { ProtokollWurf, WurfkartenAktion } from '../api';
import type { KartenZiel, Modus, Wurfkarte, ZielKandidat } from '../wurfkarte.mjs';
import { MODUS_TEXT, WIRKUNG_TEXT, artName, attrName, darfAnwenden, darfRettung, standardModus } from '../wurfkarte.mjs';
import type { Wurfart } from '../wuerfel';
import type { WurfkartenVorlage } from '../wurfkarten';
import { markierteZiele, wurfkarteMitZielen } from '../wurfkarten';
import '../styles/wurfkarte.css';

const ART_NAME: Record<Wurfart, string> = { nachteil: 'Nachteil', normal: 'Normal', vorteil: 'Vorteil' };
const fehlerText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Zielauswahl aus der Kampfleiste bzw. den Figuren/Gegnern der (gezeigten) Gefechtskarte */
function ZielWahl(p: { welt: string; dok?: string; gewaehlt: string[]; onAendern: (ids: string[], dok?: string) => void }) {
  const [liste, setListe] = useState<{ dok: string | null; titel?: string; ziele: ZielKandidat[] } | null>(null);
  useEffect(() => {
    let aktiv = true;
    api.wurfkartenZiele(p.welt, p.dok).then(
      (l) => aktiv && setListe(l),
      () => aktiv && setListe({ dok: null, ziele: [] }),
    );
    return () => {
      aktiv = false;
    };
  }, [p.welt, p.dok]);
  if (!liste) return <p className="wkt-leise">Ziele werden geladen …</p>;
  if (!liste.dok) return <p className="wkt-leise">Keine Gefechtskarte auf dem Spieltisch – ohne Ziele würfeln.</p>;
  if (!liste.ziele.length) return <p className="wkt-leise">Auf „{liste.titel}“ gibt es keine Figuren oder Gegner.</p>;
  const umschalten = (id: string) =>
    p.onAendern(p.gewaehlt.includes(id) ? p.gewaehlt.filter((x) => x !== id) : [...p.gewaehlt, id], liste.dok ?? undefined);
  return (
    <fieldset className="wk-zielwahl">
      <legend>Ziele auf „{liste.titel}“</legend>
      {liste.ziele.map((z) => (
        <label key={z.id} className={z.art}>
          <input type="checkbox" checked={p.gewaehlt.includes(z.id)} onChange={() => umschalten(z.id)} />
          {z.art === 'gegner' ? '👹' : '🧝'} {z.name}
        </label>
      ))}
    </fieldset>
  );
}

/** Dialog vor dem Wurf: Grad (Hochstufen), Vorteil/Nachteil, Ziele, verdeckt */
export function WurfkarteDialog(p: { welt: string; dm: boolean; vorlage: WurfkartenVorlage; verdeckt: boolean; onFertig: (w?: ProtokollWurf) => void }) {
  const v = p.vorlage;
  const vorab = v.ziele ?? (p.dm ? (markierteZiele()?.ids ?? []) : []);
  const [ziele, setZiele] = useState<string[]>(vorab);
  const [dok, setDok] = useState<string | undefined>(v.dok ?? (p.dm && !v.ziele ? markierteZiele()?.dok : undefined));
  const [grad, setGrad] = useState(v.grundgrad ?? 0);
  const [art, setArt] = useState<Wurfart>(v.art ?? 'normal');
  const [verdeckt, setVerdeckt] = useState(p.verdeckt);
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState('');
  const mitGrad = v.grundgrad !== undefined && v.grundgrad > 0 && v.quelle.art === 'bogen' && 'zauber' in v.quelle;

  async function wuerfeln() {
    setLaeuft(true);
    setFehler('');
    try {
      const quelle = mitGrad && 'zauber' in v.quelle ? { ...v.quelle, grad } : v.quelle;
      const w = await wurfkarteMitZielen(p.welt, { quelle, art, ziele, ...(p.dm && dok ? { dok } : {}), ...(p.dm && verdeckt ? { verdeckt } : {}) });
      p.onFertig(w);
    } catch (e) {
      setFehler(fehlerText(e));
      setLaeuft(false);
    }
  }

  return (
    <div className="wk-dialog" role="dialog" aria-label={`${v.name} würfeln`}>
      <div className="wk-dialog-kopf">
        <b>🎲 {v.name}</b>
        <button className="mini" onClick={() => p.onFertig()} title="Abbrechen">
          ✕
        </button>
      </div>
      {mitGrad && (
        <label className="wkt-zeile">
          Zauberplatz
          <select value={grad} onChange={(e) => setGrad(Number(e.target.value))}>
            {Array.from({ length: 10 - (v.grundgrad ?? 1) }, (_, i) => (v.grundgrad ?? 1) + i).map((g) => (
              <option key={g} value={g}>
                Grad {g}
                {g > (v.grundgrad ?? 1) ? ' (hochgestuft)' : ''}
              </option>
            ))}
          </select>
        </label>
      )}
      {v.angriff !== false && (
        <div className="wf-art" role="radiogroup" aria-label="Vorteil oder Nachteil">
          {(['nachteil', 'normal', 'vorteil'] as const).map((a) => (
            <button key={a} role="radio" aria-checked={art === a} className={art === a ? 'aktiv' : ''} onClick={() => setArt(a)}>
              {ART_NAME[a]}
            </button>
          ))}
        </div>
      )}
      <ZielWahl welt={p.welt} dok={dok} gewaehlt={ziele} onAendern={(ids, d) => (setZiele(ids), setDok(d))} />
      {p.dm && (
        <label className="wkt-zeile wkt-leise">
          <input type="checkbox" checked={verdeckt} onChange={(e) => setVerdeckt(e.target.checked)} /> 🔒 verdeckt würfeln
        </label>
      )}
      {fehler && <p className="wf-fehler">{fehler}</p>}
      <button className="primaer wk-los" onClick={wuerfeln} disabled={laeuft}>
        {laeuft ? 'Würfelt …' : `Würfeln${ziele.length ? ` (${ziele.length} ${ziele.length === 1 ? 'Ziel' : 'Ziele'})` : ''}`}
      </button>
    </div>
  );
}

const bonusText = (n: number) => (n ? `${n > 0 ? '+' : '−'} ${Math.abs(n)}` : '');

/** Die Wurfkarte im Protokoll */
export function WurfkarteAnzeige(p: {
  welt: string;
  wurf: ProtokollWurf & { karte: Wurfkarte };
  dm: boolean;
  spielerId?: string;
  spielerGegner: boolean;
  onNeu: (w: ProtokollWurf) => void;
}) {
  const k = p.wurf.karte;
  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState('');
  const [zieleOffen, setZieleOffen] = useState(false);
  const [modi, setModi] = useState<Record<string, Modus>>({});
  const darfZiele = p.dm || (!!p.spielerId && k.von === p.spielerId);
  const gesamt = k.schaden.reduce((s, x) => s + x.summe, 0);

  async function aktion(a: WurfkartenAktion, schluessel: string) {
    setLaeuft(schluessel);
    setFehler('');
    try {
      p.onNeu(await api.wurfkartenAktion(p.welt, p.wurf.id, a));
    } catch (e) {
      setFehler(fehlerText(e));
    } finally {
      setLaeuft('');
    }
  }

  const zielZeile = (z: KartenZiel) => {
    const modus = modi[z.id] ?? standardModus(k, z);
    const rettungFehlt = !!k.rettung && !z.rettung;
    return (
      <li key={z.id} className={'wk-ziel ' + z.art}>
        <div className="wk-ziel-kopf">
          <span className="wk-ziel-name">
            {z.art === 'gegner' ? '👹' : '🧝'} {z.name}
          </span>
          {z.trifft !== undefined && <span className={'wk-marke ' + (z.trifft ? 'gut' : 'schlecht')}>{z.trifft ? 'Treffer' : 'verfehlt'}</span>}
          {z.rettung && (
            <span className={'wk-marke ' + (z.rettung.geschafft ? 'schlecht' : 'gut')} title={`gewürfelt von ${z.rettung.wer}`}>
              RW [{z.rettung.wurf}
              {z.rettung.verworfen !== undefined && <s> {z.rettung.verworfen}</s>}] {bonusText(z.rettung.bonus)} = {z.rettung.summe} ·{' '}
              {z.rettung.geschafft ? 'geschafft' : 'misslungen'}
            </span>
          )}
          {z.abwehr && p.dm && (
            <span className="wkt-leise" title="aus dem Wertblock">
              {[
                ...z.abwehr.resistenz.map((a) => `Res. ${artName(a)}`),
                ...z.abwehr.anfaellig.map((a) => `Anf. ${artName(a)}`),
                ...z.abwehr.immun.map((a) => `Imm. ${artName(a)}`),
              ].join(', ')}
            </span>
          )}
        </div>
        {rettungFehlt && darfRettung({ dm: p.dm, spielerId: p.spielerId }, z) && (
          <button className="mini wk-knopf" disabled={!!laeuft} onClick={(e) => aktion({ aktion: 'rettung', ziel: z.id, ...(e.shiftKey ? { art: 'vorteil' } : e.ctrlKey || e.altKey ? { art: 'nachteil' } : {}) }, 'r' + z.id)}>
            🎲 Rettungswurf würfeln ({attrName(k.rettung!.attr)})
          </button>
        )}
        {rettungFehlt && !darfRettung({ dm: p.dm, spielerId: p.spielerId }, z) && (
          <span className="wkt-leise">{z.art === 'gegner' ? 'Spielleitung würfelt den Rettungswurf' : 'Spieler würfelt den Rettungswurf'}</span>
        )}
        {z.angewendet ? (
          <div className="wk-angewendet">
            {z.angewendet.modus === 'heilung' ? `+${z.angewendet.menge} TP geheilt` : z.angewendet.menge > 0 ? `−${z.angewendet.menge} TP` : 'kein Schaden'}
            <span className="wkt-leise">
              {' '}
              ({MODUS_TEXT[z.angewendet.modus]}
              {z.angewendet.teile
                ?.filter((t) => t.wirkung)
                .map((t) => `, ${WIRKUNG_TEXT[t.wirkung as keyof typeof WIRKUNG_TEXT]} ${artName(t.art)}`)
                .join('')}
              , {z.angewendet.wer})
            </span>
            {z.angewendet.konzentrationSg && <span className="wk-marke warn">Konzentration: RW KO SG {z.angewendet.konzentrationSg}</span>}
            {darfAnwenden({ dm: p.dm, spielerGegner: p.spielerGegner }, z) && (
              <button className="mini" disabled={!!laeuft} onClick={() => aktion({ aktion: 'zuruecknehmen', ziel: z.id }, 'z' + z.id)} title="Zurücknehmen">
                ↺
              </button>
            )}
          </div>
        ) : (
          (gesamt > 0 || k.heilung) &&
          darfAnwenden({ dm: p.dm, spielerGegner: p.spielerGegner }, z) && (
            <div className="wk-anwenden">
              <select value={modus} onChange={(e) => setModi((m) => ({ ...m, [z.id]: e.target.value as Modus }))} aria-label="Wie anwenden">
                {(k.heilung ? (['heilung'] as Modus[]) : []).concat(gesamt > 0 ? (['voll', 'halb', 'doppelt', 'kein'] as Modus[]) : []).map((m) => (
                  <option key={m} value={m}>
                    {MODUS_TEXT[m]}
                  </option>
                ))}
              </select>
              <button className="mini wk-knopf" disabled={!!laeuft || rettungFehlt} title={rettungFehlt ? 'Erst den Rettungswurf würfeln' : undefined}
                onClick={() => aktion({ aktion: 'anwenden', ziel: z.id, modus }, 'a' + z.id)}>
                {modus === 'heilung' ? '💚 Heilung anwenden' : '💥 Schaden anwenden'}
              </button>
            </div>
          )
        )}
      </li>
    );
  };

  return (
    <div className="wk-karte">
      {k.angriff && (
        <div className="wkt-zeile">
          <span className="wk-was">Angriff</span>
          <span>
            [{k.angriff.wurf}
            {k.angriff.verworfen !== undefined && <s> {k.angriff.verworfen}</s>}] {bonusText(k.angriff.bonus)}
            {k.angriff.art !== 'normal' && <span className="wkt-leise"> ({ART_NAME[k.angriff.art]})</span>}
          </span>
          <strong className="wk-summe">{k.angriff.summe}</strong>
          {k.angriff.krit === 'erfolg' && <span className="wk-marke gut">Kritischer Treffer!</span>}
          {k.angriff.krit === 'patzer' && <span className="wk-marke schlecht">Patzer</span>}
        </div>
      )}
      {k.rettung && (
        <div className="wkt-zeile">
          <span className="wk-was">Rettungswurf</span>
          <span>
            {attrName(k.rettung.attr)} gegen SG <strong>{k.rettung.sg}</strong>
            {k.rettung.halb ? ' · bei Erfolg halber Schaden' : ''}
          </span>
        </div>
      )}
      {k.schaden.map((s, i) => (
        <div key={i} className="wkt-zeile">
          <span className="wk-was">{i ? '' : k.kritisch ? 'Schaden (krit.)' : 'Schaden'}</span>
          <span>
            {s.ausdruck} <span className="wkt-leise">{s.einzeln}</span>
          </span>
          <strong className="wk-summe">{s.summe}</strong>
          <span>{artName(s.art)}</span>
        </div>
      ))}
      {k.schaden.length > 1 && (
        <div className="wkt-zeile">
          <span className="wk-was">gesamt</span>
          <span />
          <strong className="wk-summe">{gesamt}</strong>
        </div>
      )}
      {k.heilung && (
        <div className="wkt-zeile">
          <span className="wk-was">Heilung</span>
          <span>
            {k.heilung.ausdruck} <span className="wkt-leise">{k.heilung.einzeln}</span>
          </span>
          <strong className="wk-summe">{k.heilung.summe}</strong>
        </div>
      )}
      {(k.hinweis || k.zieleMax) && (
        <p className="wkt-leise wk-hinweis">
          {k.zieleMax ? `Ziele laut Zauber: ${k.zieleMax}. ` : ''}
          {k.hinweis}
        </p>
      )}
      {k.ziele.length > 0 && <ul className="wk-ziele">{k.ziele.map(zielZeile)}</ul>}
      {darfZiele && !zieleOffen && (
        <button className="mini wk-zielknopf" onClick={() => setZieleOffen(true)}>
          🎯 {k.ziele.length ? 'Ziele ändern' : 'Ziele wählen'}
        </button>
      )}
      {zieleOffen && (
        <ZieleAendern
          welt={p.welt}
          dok={p.dm ? k.dok : undefined}
          start={k.ziele.map((z) => z.id)}
          onFertig={(ids) => {
            setZieleOffen(false);
            if (ids) void aktion({ aktion: 'ziele', ziele: ids }, 'ziele');
          }}
        />
      )}
      {fehler && <p className="wf-fehler">{fehler}</p>}
    </div>
  );
}

function ZieleAendern(p: { welt: string; dok?: string; start: string[]; onFertig: (ids?: string[]) => void }) {
  const [ids, setIds] = useState(p.start);
  return (
    <div className="wk-zielaendern">
      <ZielWahl welt={p.welt} dok={p.dok} gewaehlt={ids} onAendern={setIds} />
      <div className="wk-knoepfe">
        <button className="mini primaer" onClick={() => p.onFertig(ids)}>
          Übernehmen
        </button>
        <button className="mini" onClick={() => p.onFertig()}>
          Abbrechen
        </button>
      </div>
    </div>
  );
}
