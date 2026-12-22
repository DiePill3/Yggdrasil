import { useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import type { Beziehung, Card, Dokument, Eigenschaft, EigenschaftArt, Meta, Typ } from '../types';
import BlockEinfuegen from './BlockEinfuegen';
import { EIGENSCHAFT_ARTEN, TYPEN, typInfo } from '../types';
import type { Abschnitt } from '../abschnitte';
import { zerlege, zusammen } from '../abschnitte';
import type { Vorlage } from '../vorlagen';
import { gmListe } from '../wiki';
import { vorlageAnwenden } from '../vorlagen';
import { sitzungVorbelegen } from '../sitzungen';
import { alsDataUrl, api } from '../api';

interface Props {
  welt: string;
  card: Partial<Card>;
  ordner: string[];
  alleCards: Card[];
  vorlagen: Vorlage[];
  onSpeichern: (card: Partial<Card>) => void;
  onAbbrechen: () => void;
  onVorlagenOeffnen: (anwenden: (v: Vorlage) => void) => void;
  onAlsVorlage: (meta: Meta, text: string) => void;
  onFehler: (e: unknown) => void;
  /** Werkzeug-Dokumente der Welt (für „+ Block: Werkzeug“) */
  dokumente?: Dokument[];
}

const liste = (s: string) =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

const BEZ = '→';
const bezZuText = (b: Beziehung[] = []) => b.map((x) => `${x.art} ${BEZ} ${x.zu}`).join('\n');
const textZuBez = (s: string): Beziehung[] =>
  s
    .split('\n')
    .map((z) => z.split(/→|->/))
    .filter((t) => t.length === 2 && t[0].trim() && t[1].trim())
    .map(([art, zu]) => ({ art: art.trim(), zu: zu.trim() }));

/** Textfeld, das mit dem Inhalt mitwächst. */
function AutoText(props: {
  value: string;
  placeholder?: string;
  onChange: (v: string) => void;
  minRows?: number;
  /** Meldet die Schreibmarke (zum Einfügen von Blöcken an dieser Stelle) */
  onCursor?: (pos: number) => void;
  /** Gibt das Textfeld nach außen (z. B. um nach einem Block-Dialog den Fokus zurückzugeben) */
  feldRef?: (el: HTMLTextAreaElement | null) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const { feldRef } = props;
  useEffect(() => {
    feldRef?.(ref.current);
    return () => feldRef?.(null);
  }, [feldRef]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = el.scrollHeight + 2 + 'px';
  }, [props.value]);
  return (
    <textarea
      ref={ref}
      rows={props.minRows ?? 3}
      value={props.value}
      placeholder={props.placeholder}
      onChange={(e) => props.onChange(e.target.value)}
      onSelect={(e) => props.onCursor?.(e.currentTarget.selectionEnd)}
    />
  );
}

/** Setzt einen Block als eigenen Absatz hinter die Zeile mit der Schreibmarke (ohne Marke: ans Ende). */
function blockEinsetzen(text: string, block: string, pos?: number) {
  const ende = pos === undefined ? text.length : text.indexOf('\n', pos) < 0 ? text.length : text.indexOf('\n', pos);
  const vor = text.slice(0, ende).trimEnd();
  const nach = text.slice(ende).trimStart();
  return [vor, block, nach].filter(Boolean).join('\n\n');
}

/** Schreibmarke direkt hinter dem eingesetzten Block (passend zu blockEinsetzen). */
function markeNachBlock(text: string, block: string, pos?: number) {
  const ende = pos === undefined ? text.length : text.indexOf('\n', pos) < 0 ? text.length : text.indexOf('\n', pos);
  const vor = text.slice(0, ende).trimEnd();
  return (vor ? vor.length + 2 : 0) + block.length;
}

function EigenschaftZeile({
  e,
  titelListe,
  onAendern,
  onEntfernen,
  onHoch,
}: {
  e: Eigenschaft;
  titelListe: (t?: Typ | '') => string[];
  onAendern: (e: Eigenschaft) => void;
  onEntfernen: () => void;
  onHoch?: () => void;
}) {
  const [einstellungen, setEinstellungen] = useState(false);
  const listId = `vorschlag-${e.name.replace(/\W/g, '_')}-${e.verweisTyp || 'alle'}`;
  const wertText = Array.isArray(e.wert) ? e.wert.join(', ') : (e.wert ?? '');

  let feld;
  if (e.art === 'verweis') {
    feld = (
      <>
        <input
          list={listId}
          value={wertText}
          placeholder="Name(n), mit Komma getrennt"
          onChange={(x) => onAendern({ ...e, wert: x.target.value.split(',').map((s) => s.trimStart()) })}
          onBlur={() => onAendern({ ...e, wert: liste(wertText) })}
        />
        <datalist id={listId}>
          {titelListe(e.verweisTyp).map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
      </>
    );
  } else if (e.art === 'auswahl') {
    feld = (
      <select value={wertText} onChange={(x) => onAendern({ ...e, wert: x.target.value })}>
        <option value="">–</option>
        {(e.optionen ?? []).map((o) => (
          <option key={o}>{o}</option>
        ))}
        {wertText && !(e.optionen ?? []).includes(wertText) && <option>{wertText}</option>}
      </select>
    );
  } else {
    feld = (
      <input
        type={e.art === 'zahl' ? 'number' : 'text'}
        value={wertText}
        placeholder={e.art === 'datum' ? 'z. B. 07.07.2026 oder „Jahr 1204“' : ''}
        onChange={(x) => onAendern({ ...e, wert: x.target.value })}
      />
    );
  }

  return (
    <div className="eig-zeile">
      <input className="eig-name" value={e.name} onChange={(x) => onAendern({ ...e, name: x.target.value })} />
      <div className="eig-wert">{feld}</div>
      <button type="button" className="mini" title="Art der Eigenschaft" onClick={() => setEinstellungen(!einstellungen)}>
        {EIGENSCHAFT_ARTEN[e.art]?.icon ?? '?'}
      </button>
      {onHoch && (
        <button type="button" className="mini" title="Nach oben" onClick={onHoch}>
          ↑
        </button>
      )}
      <button type="button" className="mini" title="Entfernen" onClick={onEntfernen}>
        ✕
      </button>
      {einstellungen && (
        <div className="eig-einstellungen">
          <label>
            Art
            <select
              value={e.art}
              onChange={(x) => {
                const art = x.target.value as EigenschaftArt;
                onAendern({ ...e, art, wert: art === 'verweis' ? liste(wertText) : wertText });
              }}
            >
              {Object.entries(EIGENSCHAFT_ARTEN).map(([k, a]) => (
                <option key={k} value={k}>
                  {a.label}
                </option>
              ))}
            </select>
          </label>
          {e.art === 'verweis' && (
            <label>
              Nur Karten vom Typ
              <select value={e.verweisTyp ?? ''} onChange={(x) => onAendern({ ...e, verweisTyp: x.target.value as Typ | '' })}>
                <option value="">Alle Karten</option>
                {Object.entries(TYPEN).map(([k, t]) => (
                  <option key={k} value={k}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {e.art === 'auswahl' && (
            <label>
              Optionen (mit Komma trennen)
              <input
                defaultValue={(e.optionen ?? []).join(', ')}
                onBlur={(x) => onAendern({ ...e, optionen: liste(x.target.value) })}
              />
            </label>
          )}
        </div>
      )}
    </div>
  );
}

export default function CardEditor(p: Props) {
  const start = p.card.meta ?? ({ titel: '', typ: 'charakter' } as Meta);
  const [meta, setMeta] = useState<Meta>({ ...start, eigenschaften: start.eigenschaften ?? [] });
  const [abschnitte, setAbschnitte] = useState<Abschnitt[]>(() => {
    const z = zerlege(p.card.text ?? '');
    return z.length ? z : [{ titel: '', text: '' }];
  });
  const [ordner, setOrdner] = useState(p.card.ordner ?? '');
  const [tags, setTags] = useState((start.tags ?? []).join(', '));
  const [aliase, setAliase] = useState((start.aliase ?? []).join(', '));
  const [verk, setVerk] = useState((start.verknuepfungen ?? []).join(', '));
  const [bez, setBez] = useState(bezZuText(start.beziehungen));
  const [mehr, setMehr] = useState(!!(start.verknuepfungen?.length || start.beziehungen?.length));
  const dateiRef = useRef<HTMLInputElement>(null);
  /** letzte Schreibmarke je Abschnitt */
  const cursor = useRef<(number | undefined)[]>([]);
  // Textfelder der Abschnitte: nach einem Block-Dialog bekommt das Feld den Fokus zurück,
  // damit Strg+S (hängt am Formular) sofort wieder greift.
  const felder = useRef<(HTMLTextAreaElement | null)[]>([]);
  const feldMerker = useRef<((el: HTMLTextAreaElement | null) => void)[]>([]);
  const feldMerken = (i: number) => (feldMerker.current[i] ??= (el) => (felder.current[i] = el));
  const feldFokussieren = (i: number, marke?: number) =>
    // erst nach dem Neuzeichnen: der Dialog ist dann weg und der neue Text steht im Feld
    requestAnimationFrame(() => {
      const el = felder.current[i];
      if (!el) return;
      el.focus({ preventScroll: true });
      if (marke !== undefined) el.setSelectionRange(marke, marke);
    });

  const typ = typInfo(meta.typ);
  const eig = meta.eigenschaften ?? [];
  const halb = meta.halb ?? [];
  const gm = gmListe(meta);
  const leer = eig.length === 0 && abschnitte.every((a) => !a.titel && !a.text.trim());

  const titelListe = (t?: Typ | '') =>
    p.alleCards.filter((c) => !t || c.meta.typ === t).map((c) => c.meta.titel).sort((a, b) => a.localeCompare(b, 'de'));

  const setEig = (neu: Eigenschaft[]) => setMeta({ ...meta, eigenschaften: neu });
  const setAb = (i: number, a: Partial<Abschnitt>) =>
    setAbschnitte(abschnitte.map((x, j) => (i === j ? { ...x, ...a } : x)));
  const verschiebe = <T,>(arr: T[], i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= arr.length) return arr;
    const neu = [...arr];
    [neu[i], neu[j]] = [neu[j], neu[i]];
    return neu;
  };

  const anwenden = (v: Vorlage) => {
    const r = vorlageAnwenden({ ...meta, eigenschaften: eig }, zusammen(abschnitte), v);
    // Neue Sitzung (P7): nächste Nummer, Datum, Status „Geplant“, Anwesende der letzten Sitzung
    setMeta(v.id === 'sitzung' && !p.card.id ? sitzungVorbelegen(r.meta, p.alleCards) : r.meta);
    const z = zerlege(r.text);
    setAbschnitte(z.length ? z : [{ titel: '', text: '' }]);
  };

  /**
   * Ziele und Spuren einer Quest ändert nur das Questboard (P17). Hat der Editor sie nicht angefasst, gilt der
   * neueste Stand der Karte, nicht der beim Öffnen – sonst schriebe das Speichern alte Haken zurück (P20).
   */
  const questListen = () => {
    const frisch = p.card.id ? p.alleCards.find((c) => c.id === p.card.id)?.meta : undefined;
    if (!frisch) return {};
    const neu: Record<string, unknown> = {};
    for (const k of ['ziele', 'spuren'] as const) {
      if (JSON.stringify(meta[k]) === JSON.stringify(p.card.meta?.[k])) neu[k] = frisch[k];
    }
    return neu;
  };

  const ergebnis = (): Partial<Card> => ({
    id: p.card.id,
    ordner: ordner.trim(),
    text: zusammen(abschnitte),
    meta: {
      ...meta,
      ...questListen(),
      titel: meta.titel.trim(),
      tags: liste(tags),
      aliase: liste(aliase),
      verknuepfungen: liste(verk),
      beziehungen: textZuBez(bez),
      eigenschaften: eig
        .filter((e) => e.name.trim())
        .map((e) => ({ ...e, name: e.name.trim(), wert: e.art === 'verweis' ? liste(Array.isArray(e.wert) ? e.wert.join(',') : e.wert ?? '') : e.wert })),
      halb: halb.filter((h) => abschnitte.some((a) => a.titel === h)),
      gm: gm.filter((h) => abschnitte.some((a) => a.titel === h)),
    },
  });

  const speichern = (e?: FormEvent) => {
    e?.preventDefault();
    if (!meta.titel.trim()) return p.onFehler(new Error('Bitte einen Titel eingeben'));
    p.onSpeichern(ergebnis());
  };

  const tasten = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      speichern();
    }
    if (e.key === 'Escape') p.onAbbrechen();
  };

  const bildWaehlen = async (datei?: File) => {
    if (!datei) return;
    try {
      const { datei: name } = await api.bildHochladen(p.welt, datei.name, await alsDataUrl(datei));
      setMeta({ ...meta, bild: name });
    } catch (err) {
      p.onFehler(err);
    }
  };

  const passendeVorlagen = p.vorlagen
    .filter((v) => v.typ === meta.typ)
    .sort((a, b) => Number(b.untertyp === meta.untertyp) - Number(a.untertyp === meta.untertyp))
    .slice(0, 4);

  return (
    <form className="card editor" onSubmit={speichern} onKeyDown={tasten}>
      <div className="card-oben">
        <div className="card-links">
          <input
            className="titel-eingabe"
            required
            autoFocus={!p.card.id}
            placeholder={`Neue Karte: ${meta.untertyp || typ.label}`}
            value={meta.titel}
            onChange={(e) => setMeta({ ...meta, titel: e.target.value })}
          />

          <div className="reihe">
            <select value={meta.typ} onChange={(e) => setMeta({ ...meta, typ: e.target.value as Typ, untertyp: '' })}>
              {Object.entries(TYPEN).map(([k, t]) => (
                <option key={k} value={k}>
                  {t.icon} {t.label}
                </option>
              ))}
            </select>
            <input
              list="untertypen"
              placeholder="Untertyp"
              value={meta.untertyp ?? ''}
              onChange={(e) => setMeta({ ...meta, untertyp: e.target.value })}
            />
            <datalist id="untertypen">
              {typ.untertypen.map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
            <input list="ordner-liste" placeholder="Ordner" value={ordner} onChange={(e) => setOrdner(e.target.value)} />
            <datalist id="ordner-liste">
              {p.ordner.map((o) => (
                <option key={o} value={o} />
              ))}
            </datalist>
          </div>

          <div className="reihe">
            <input placeholder="Andere Namen (mit Komma)" value={aliase} onChange={(e) => setAliase(e.target.value)} />
            <input placeholder="Tags (mit Komma)" value={tags} onChange={(e) => setTags(e.target.value)} />
          </div>

          <div className="eigenschaften-editor">
            {eig.map((e, i) => (
              <EigenschaftZeile
                key={i}
                e={e}
                titelListe={titelListe}
                onAendern={(neu) => setEig(eig.map((x, j) => (i === j ? neu : x)))}
                onEntfernen={() => setEig(eig.filter((_, j) => j !== i))}
                onHoch={i > 0 ? () => setEig(verschiebe(eig, i, -1)) : undefined}
              />
            ))}
            <div className="eig-neu">
              <span className="leise">+ Eigenschaft:</span>
              {Object.entries(EIGENSCHAFT_ARTEN).map(([k, a]) => (
                <button
                  type="button"
                  key={k}
                  className="chip"
                  onClick={() =>
                    setEig([...eig, { name: k === 'verweis' ? 'Verknüpft mit' : a.label, art: k as EigenschaftArt, wert: k === 'verweis' ? [] : '' }])
                  }
                >
                  {a.icon} {a.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="bild-bereich">
          {meta.bild ? (
            <img className="titelbild" src={api.bildUrl(p.welt, meta.bild)} alt="" />
          ) : (
            <div className="titelbild leer" onClick={() => dateiRef.current?.click()}>
              🖼️
              <br />
              Titelbild
            </div>
          )}
          <div className="knoepfe">
            <button type="button" onClick={() => dateiRef.current?.click()}>
              {meta.bild ? 'Ändern' : 'Bild wählen'}
            </button>
            {meta.bild && (
              <button type="button" onClick={() => setMeta({ ...meta, bild: undefined })}>
                Entfernen
              </button>
            )}
          </div>
          <input
            ref={dateiRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            hidden
            onChange={(e) => bildWaehlen(e.target.files?.[0])}
          />
        </div>
      </div>

      {leer && (
        <div className="loslegen">
          <span className="leise">Loslegen mit:</span>
          {passendeVorlagen.map((v) => (
            <button type="button" key={v.id} className="chip" onClick={() => anwenden(v)}>
              📋 {v.name}
            </button>
          ))}
          <button type="button" className="chip" onClick={() => p.onVorlagenOeffnen(anwenden)}>
            Alle Vorlagen …
          </button>
        </div>
      )}

      <div className="abschnitte-editor">
        {abschnitte.map((a, i) => (
          <div key={i} className="abschnitt-edit">
            <div className="abschnitt-kopf">
              <input
                className="abschnitt-titel"
                placeholder={i === 0 ? 'Einleitung (ohne Überschrift)' : 'Überschrift'}
                value={a.titel}
                onChange={(e) => {
                  const alt = a.titel;
                  setAb(i, { titel: e.target.value });
                  const umbenannt = (l: string[]) => l.map((h) => (h === alt ? e.target.value : h));
                  if (halb.includes(alt) || gm.includes(alt)) setMeta({ ...meta, halb: umbenannt(halb), gm: umbenannt(gm) });
                }}
              />
              {a.titel && (
                <label className="mini-check" title="Halbe Breite: steht neben dem nächsten halben Abschnitt">
                  <input
                    type="checkbox"
                    checked={halb.includes(a.titel)}
                    onChange={(e) =>
                      setMeta({ ...meta, halb: e.target.checked ? [...halb, a.titel] : halb.filter((h) => h !== a.titel) })
                    }
                  />
                  ½
                </label>
              )}
              {a.titel && (
                <label className="mini-check" title="Nur für die Spielleitung: im Wiki und im Export verborgen">
                  <input
                    type="checkbox"
                    checked={gm.includes(a.titel)}
                    onChange={(e) => setMeta({ ...meta, gm: e.target.checked ? [...gm, a.titel] : gm.filter((h) => h !== a.titel) })}
                  />
                  GM
                </label>
              )}
              <button type="button" className="mini" title="Nach oben" onClick={() => setAbschnitte(verschiebe(abschnitte, i, -1))}>
                ↑
              </button>
              <button type="button" className="mini" title="Nach unten" onClick={() => setAbschnitte(verschiebe(abschnitte, i, 1))}>
                ↓
              </button>
              <button
                type="button"
                className="mini"
                title="Abschnitt löschen"
                onClick={() => setAbschnitte(abschnitte.length > 1 ? abschnitte.filter((_, j) => j !== i) : [{ titel: '', text: '' }])}
              >
                ✕
              </button>
            </div>
            <AutoText
              value={a.text}
              placeholder={meta.hinweise?.[a.titel] ?? 'Text … (Markdown, mit [[Name]] verlinken)'}
              onChange={(t) => setAb(i, { text: t })}
              onCursor={(pos) => (cursor.current[i] = pos)}
              feldRef={feldMerken(i)}
            />
            <BlockEinfuegen
              welt={p.welt}
              dokumente={p.dokumente ?? []}
              text={a.text}
              onFehler={p.onFehler}
              onEinfuegen={(block) => {
                const marke = markeNachBlock(a.text, block, cursor.current[i]);
                setAbschnitte((alle) => alle.map((x, j) => (j === i ? { ...x, text: blockEinsetzen(x.text, block, cursor.current[i]) } : x)));
                cursor.current[i] = undefined;
                feldFokussieren(i, marke);
              }}
              onFertig={() => feldFokussieren(i)}
            />
          </div>
        ))}
        <div className="knoepfe">
          <button type="button" onClick={() => setAbschnitte([...abschnitte, { titel: 'Neuer Abschnitt', text: '' }])}>
            + Abschnitt
          </button>
          <button type="button" onClick={() => p.onVorlagenOeffnen(anwenden)}>
            📋 Vorlage anwenden
          </button>
          <button type="button" onClick={() => p.onAlsVorlage(ergebnis().meta as Meta, zusammen(abschnitte))}>
            💾 Als Vorlage speichern
          </button>
          <button type="button" onClick={() => setMehr(!mehr)}>
            {mehr ? '▾' : '▸'} Verknüpfungen & Beziehungen
          </button>
        </div>
      </div>

      {mehr && (
        <div className="mehr-felder">
          <label>
            Verknüpfungen <small>(Namen anderer Karten, mit Komma trennen)</small>
            <input value={verk} onChange={(e) => setVerk(e.target.value)} />
          </label>
          <label>
            Beziehungen <small>(eine pro Zeile: „verheiratet mit → Astrid Falkenstieg“)</small>
            <textarea rows={4} value={bez} onChange={(e) => setBez(e.target.value)} />
          </label>
        </div>
      )}

      <div className="knoepfe leiste-unten">
        <button type="submit" className="primaer">
          Speichern <small>(Strg+S)</small>
        </button>
        <button type="button" onClick={p.onAbbrechen}>
          Abbrechen
        </button>
      </div>
    </form>
  );
}
