import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import type { Beziehung, Card, Dokument, Eigenschaft, EigenschaftArt, Meta, Typ } from '../types';
import BlockEinfuegen from './BlockEinfuegen';
import type { BlockDialog } from './BlockEinfuegen';
import Schreibfeld from './Schreibfeld';
import type { BlockEintrag } from './Schreibfeld';
import AlsKarteDialog from './AlsKarteDialog';
import type { HinweisStil } from '../bloecke';
import { HINWEIS_STILE, hinweisBlock } from '../bloecke';
import type { Ausloeser, Ersatz, Markierung } from '../schreiben';
import { blockErsatz, blockStattAusloeser, gmMitnehmen, inSpoiler, linkText, markierungErsetzen, markierungGrund, markierungVon } from '../schreiben';
import { ersetzeImFeld } from '../textfeld';
import { buildIndex } from '../links';
import { melden } from '../meldungen';
import { fuerSpielerVerborgen, istGmAbschnitt } from '../sichtbarkeit.mjs';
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
  /** Neue Karte aus markiertem Text speichern (P30); wirft, wenn es nicht klappt */
  onKarteAnlegen: (card: Partial<Card>) => Promise<Card>;
  /** Meldet sich an, damit die Befehlspalette vor dem Verlassen nach ungespeicherten Änderungen fragen kann */
  ungespeichert?: (geaendert: (() => boolean) | undefined) => void;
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

/** Einträge des „/“-Menüs (P30). Zeilenanfänge ersetzen das „/wort“, alles andere wird ein eigener Absatz. */
const ZEILEN: Record<string, { icon: string; label: string; worte: string; text: string }> = {
  ueberschrift: { icon: 'H', label: 'Zwischenüberschrift', worte: 'Titel h3', text: '### ' },
  liste: { icon: '•', label: 'Aufzählung', worte: 'Liste Punkte', text: '- ' },
  nummern: { icon: '1.', label: 'Nummerierte Liste', worte: 'Aufzählung', text: '1. ' },
};
const TABELLE = '| Spalte | Spalte |\n| --- | --- |\n| … |  |';
const BLOECKE: BlockEintrag[] = [
  ...(Object.keys(HINWEIS_STILE) as HinweisStil[]).map((s) => ({ id: s, icon: HINWEIS_STILE[s].icon, label: HINWEIS_STILE[s].label, worte: 'Kasten Hinweis' })),
  { id: 'dok', icon: '🧰', label: 'Werkzeug einbetten', worte: 'Zeitstrahl Bildkarte Dokument Vorschau' },
  { id: 'medien', icon: '🖼️', label: 'Medien', worte: 'Bild Video Ton Musik hochladen' },
  { id: 'spoiler', icon: '🫣', label: 'Spoiler', worte: 'verdecken' },
  ...Object.entries(ZEILEN).map(([id, z]) => ({ id, icon: z.icon, label: z.label, worte: z.worte })),
  { id: 'tabelle', icon: '▦', label: 'Tabelle', worte: 'Spalten' },
  { id: 'trennlinie', icon: '―', label: 'Trennlinie', worte: 'Strich' },
];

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
  const feldFokussieren = (i: number) =>
    // erst nach dem Neuzeichnen: der Dialog ist dann weg
    requestAnimationFrame(() => felder.current[i]?.focus({ preventScroll: true }));

  // ---------- Schreibhilfen (P30) ----------
  /** Markierter Text und in welchem Abschnitt */
  const [markiert, setMarkiert] = useState<{ i: number; von: number; bis: number } | null>(null);
  const [alsKarte, setAlsKarte] = useState<{ i: number; m: Markierung; geheim: string | null } | null>(null);
  /** „/werkzeug“, „/medien“, „/spoiler“ öffnen den Dialog der Knopfleiste darunter */
  const [blockDialog, setBlockDialog] = useState<{ i: number; dialog: BlockDialog } | null>(null);
  const resolve = useMemo(() => buildIndex(p.alleCards), [p.alleCards]);

  /** Block einsetzen; ein Platzhalter „…“ darin ist danach markiert und lässt sich gleich überschreiben */
  const blockEinsetzen = (i: number, block: string, ersatz: (text: string) => Ersatz) => {
    const el = felder.current[i];
    if (!el) return;
    const e = ersatz(el.value);
    const luecke = block.startsWith('{{') ? -1 : block.lastIndexOf('…');
    const marke = luecke < 0 ? e.marke : e.marke - block.length + luecke;
    ersetzeImFeld(el, { ...e, marke }, luecke < 0 ? marke : marke + 1);
  };

  const blockGewaehlt = (i: number, id: string, a: Ausloeser) => {
    const el = felder.current[i];
    if (!el) return;
    if (id === 'dok' || id === 'medien' || id === 'spoiler') {
      ersetzeImFeld(el, { von: a.von, bis: a.von + 1 + a.suche.length, text: '', marke: a.von });
      cursor.current[i] = a.von;
      return setBlockDialog({ i, dialog: id });
    }
    if (id in ZEILEN) {
      const vorn = el.value.slice(el.value.lastIndexOf('\n', a.von - 1) + 1, a.von).trim();
      const text = (vorn ? '\n\n' : '') + ZEILEN[id].text;
      return ersetzeImFeld(el, { von: a.von, bis: a.von + 1 + a.suche.length, text, marke: a.von + text.length });
    }
    const block = id === 'tabelle' ? TABELLE : id === 'trennlinie' ? '---' : hinweisBlock(id as HinweisStil, '', id === 'zitat' ? '„…“' : '…');
    blockEinsetzen(i, block, (text) => blockStattAusloeser(text, a, block));
  };

  const alsKarteOeffnen = () => {
    const el = markiert && felder.current[markiert.i];
    // Die Markierung aus dem Feld selbst: Sie stimmt auch, wenn Abschnitte inzwischen verschoben wurden
    const m = el && markierungVon(el.value, el.selectionStart, el.selectionEnd);
    if (!m) return setMarkiert(null);
    const grund = markierungGrund(el.value, m);
    if (grund) return melden(grund);
    const titel = abschnitte[markiert.i].titel;
    setAlsKarte({
      i: markiert.i,
      m,
      geheim: fuerSpielerVerborgen(ergebnis().meta)
        ? 'Diese Karte ist für Spieler verborgen.'
        : titel && istGmAbschnitt(meta, titel)
          ? 'Der Abschnitt ist nur für die Spielleitung.'
          : inSpoiler(el.value, m)
            ? 'Der Text steht in einem Spoiler.'
            : null,
    });
  };

  const karteAnlegen = async (k: { titel: string; typ: Typ; ordner: string; verborgen: boolean }) => {
    if (!alsKarte) return;
    const { i, m } = alsKarte;
    // Kurze Stellen mitten im Satz behalten ihren Wortlaut: [[Titel|markierter Text]]
    const link = linkText(k.titel, m.text.length <= 60 ? m.text : undefined);
    const el = felder.current[i];
    if (!el || !markierungErsetzen(el.value, m, link)) throw new Error('Der markierte Text hat sich inzwischen geändert. Bitte neu markieren.');
    const geheim = gmMitnehmen(m.text, gm);
    await p.onKarteAnlegen({
      ordner: k.ordner,
      meta: { titel: k.titel, typ: k.typ, ...(k.verborgen ? { verborgen: true } : {}), ...(geheim.length ? { gm: geheim } : {}) },
      text: m.text === k.titel ? '' : m.text,
    });
    setAlsKarte(null);
    setMarkiert(null);
    const e = markierungErsetzen(el.value, m, link);
    if (!e) return melden(`Die Karte „${k.titel}“ ist angelegt, der Text hier ließ sich aber nicht ersetzen.`);
    ersetzeImFeld(el, e);
    melden(`Karte „${k.titel}“ angelegt.`);
  };

  // Für die Rückfrage der Befehlspalette: Stand der Felder beim Öffnen gegen jetzt
  const stand = () => JSON.stringify([meta, abschnitte, ordner, tags, aliase, verk, bez]);
  const standRef = useRef(stand);
  standRef.current = stand;
  const { ungespeichert } = p;
  const anmelden = useCallback((f: (() => boolean) | undefined) => ungespeichert?.(f), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const anfang = standRef.current();
    anmelden(() => standRef.current() !== anfang);
    return () => anmelden(undefined);
  }, [anmelden]);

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
    <>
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
            <Schreibfeld
              value={a.text}
              label={a.titel ? `Text: ${a.titel}` : 'Text der Einleitung'}
              placeholder={meta.hinweise?.[a.titel] ?? 'Text … („/“ für Blöcke, „@“ verlinkt eine Karte)'}
              onChange={(t) => setAbschnitte((alle) => alle.map((x, j) => (j === i ? { ...x, text: t } : x)))}
              onAuswahl={(von, bis) => {
                cursor.current[i] = bis;
                setMarkiert((alt) => (von === bis ? (alt?.i === i ? null : alt) : { i, von, bis }));
              }}
              feldRef={feldMerken(i)}
              cards={p.alleCards}
              resolve={resolve}
              bloecke={BLOECKE}
              onBlock={(id, aus) => blockGewaehlt(i, id, aus)}
            />
            {markiert?.i === i && (
              <div className="markiert-leiste">
                {/* Fokus und Markierung bleiben im Text */}
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={alsKarteOeffnen} title="Der markierte Text wird zu einer eigenen Karte, hier bleibt ein Link stehen">
                  📇 Markierten Text als Karte anlegen …
                </button>
              </div>
            )}
            <BlockEinfuegen
              welt={p.welt}
              dokumente={p.dokumente ?? []}
              text={a.text}
              onFehler={p.onFehler}
              wunsch={blockDialog?.i === i ? blockDialog.dialog : null}
              onEinfuegen={(block) => blockEinsetzen(i, block, (text) => blockErsatz(text, block, cursor.current[i]))}
              onFertig={() => {
                setBlockDialog(null);
                feldFokussieren(i);
              }}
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
    {alsKarte && (
      <AlsKarteDialog
        text={alsKarte.m.text}
        ordner={ordner}
        ordnerListe={p.ordner}
        alleCards={p.alleCards}
        eigenerTitel={meta.titel}
        geheim={alsKarte.geheim}
        onAnlegen={karteAnlegen}
        onSchliessen={() => {
          const { i } = alsKarte;
          setAlsKarte(null);
          feldFokussieren(i);
        }}
      />
    )}
    </>
  );
}
