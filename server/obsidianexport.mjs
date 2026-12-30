// Export für Obsidian (P33): eine Welt als Vault-ZIP. Karten werden Notizen mit Frontmatter, Links und Medien zeigen auf Dateien
// im Vault, Hinweiskästen werden Callouts. Was Obsidian nicht kennt, steht im Feld `yggdrasil` (JSON); damit stellt der Import
// (obsidian.mjs) Karten vollständig wieder her. Werkzeuge bekommen eine Ersatznotiz mit ihrem Inhalt als Text.
import fs from 'node:fs/promises';
import path from 'node:path';
import YAML from 'yaml';
import { BILD_MIME, MEDIEN_MIME, listTypes, loadWorld, worldDir } from './store.mjs';
import { ANGABEN_DATEI, EIGEN, EIGENE_FELDER, MARKE_ANFANG, MARKE_ENDE, MARKE_MEDIEN, codeTeile, klein, linkText, ohneInlineCode } from './obsidian.mjs';
import { weltFuerSpieler } from './kartensicht.mjs';
import { geheimPruefer, gmListe, namensIndex, zerlege } from '../src/sichtbarkeit.mjs';
import { questSpuren, questZiele } from '../src/quests.mjs';
import { formelLesen, formelText, tabelleBereiche, tabellenDaten } from '../src/zufall.mjs';
import { muenzText } from '../src/gruppe.mjs';
import { ATTRIBUTE, FERTIGKEITEN, blockWerte, bogenWerte, charakterbogen, wertblock } from '../src/dnd5e.ts';
import { datumText, eintragZeitText, vergleiche, zeitstrahlDaten } from '../src/zeitstrahl.ts';
import { zerlegeBloecke } from '../src/bloecke.ts';
import { WIKILINK } from '../src/wikilinks.ts';

const MEDIEN = 'Medien';
const HINWEIS_DATEI = 'Über diesen Export';
const WERKZEUG = {
  beziehungsbaum: 'Beziehungsbaum',
  zeitstrahl: 'Zeitstrahl',
  bildkarte: 'Bildkarte',
  leinwand: 'Leinwand',
  notizen: 'Notizen',
  charakterbogen5e: '5e Charakterbogen',
  wertblock5e: '5e Wertblock',
  kartenmaler: 'Kartenmaler',
  gefechtskarte: 'Gefechtskarte',
  zufallstabelle: 'Zufallstabelle',
  gruppenkasse: 'Gruppenkasse',
  questboard: 'Questboard',
};

// ---------- Dateinamen ----------

/** Unter Windows vergeben, auch mit Endung („con.md“) */
const RESERVIERT = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])$/i;

/** Name, den Windows, macOS, Linux und Obsidian-Links vertragen */
export function sichererName(roh, sonst = 'Ohne Titel') {
  let s = String(roh ?? '')
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '')
    .replace(/[\\/:*?"<>|#^[\]%]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[. ]+/, '');
  s = [...s].slice(0, 100).join('');
  while (/[. ]$/.test(s)) s = s.slice(0, -1);
  s = s.trim() || sonst;
  const stamm = s.split('.')[0].trim();
  return RESERVIERT.test(stamm) ? `_${s}` : s;
}

/** Vergibt Namen, die sich auch ohne Beachtung von Groß- und Kleinschreibung unterscheiden */
function namensVergabe() {
  const belegt = new Set();
  return (ordner, name) => {
    let frei = name;
    for (let n = 2; belegt.has(klein(`${ordner}/${frei}`)); n++) frei = `${name} (${n})`;
    belegt.add(klein(`${ordner}/${frei}`));
    return frei;
  };
}

/** Schlagwort, wie Obsidian es erlaubt: ohne Leerzeichen und Satzzeichen, nicht nur Ziffern */
function sicheresTag(t) {
  const s = String(t).trim().replace(/\s+/g, '-').replace(/[^\p{L}\p{N}_/-]/gu, '');
  return s && !/^[\d/_-]+$/.test(s) ? s : s ? `_${s}` : '';
}

const einzeilig = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const liste = (x) => (Array.isArray(x) ? x.filter((e) => e && typeof e === 'object') : []);
const objekt = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
const text = (x) => (typeof x === 'string' ? x : typeof x === 'number' ? String(x) : '');
const vz = (n) => (n < 0 ? `−${-n}` : `+${n}`);

// ---------- Welt in Notizen übersetzen ----------

/**
 * Baut den Vault. `umfang`: 'alles' oder 'spieler' (nur, was Spieler sehen). `bilder` = Dateinamen in .bilder.
 * → { karten, werkzeuge, medien: [Dateiname], eintraege: Generator für zipSenden (ohne Mediendateien) }
 */
export function vaultBauen(roh, { umfang, name, typen = [], bilder = [], datum }) {
  const spieler = umfang === 'spieler';
  const { ordner, cards, dokumente } = spieler ? weltFuerSpieler(roh, '') : roh;
  const geheim = spieler ? geheimPruefer(roh.cards) : () => false;
  const alle = namensIndex(roh.cards);
  const vergeben = namensVergabe();
  vergeben('', HINWEIS_DATEI);

  const ordnerName = new Map([['', '']]);
  const ordnerVergeben = namensVergabe();
  const pfadFuer = (o) => {
    if (ordnerName.has(o)) return ordnerName.get(o);
    const i = o.lastIndexOf('/');
    const eltern = pfadFuer(i < 0 ? '' : o.slice(0, i));
    const neu = ordnerVergeben(eltern, sichererName(o.slice(i + 1), 'Ordner'));
    ordnerName.set(o, eltern ? `${eltern}/${neu}` : neu);
    return ordnerName.get(o);
  };
  for (const o of ordner) pfadFuer(o);

  const datei = (o, titel) => {
    const pfad = pfadFuer(o);
    const n = vergeben(pfad, sichererName(titel));
    return { pfad: pfad ? `${pfad}/${n}` : n, name: n };
  };
  const zuKarte = new Map(cards.map((c) => [c.id, datei(c.ordner, c.meta.titel)]));
  const zuDok = new Map(dokumente.map((d) => [d.id, datei(d.ordner, `${d.titel} (${WERKZEUG[d.art] ?? 'Werkzeug'})`)]));
  const anzahl = new Map();
  for (const d of [...zuKarte.values(), ...zuDok.values()]) anzahl.set(klein(d.name), (anzahl.get(klein(d.name)) ?? 0) + 1);
  /** Linkziel: der Name, bei mehreren gleichen der ganze Pfad */
  const zielText = (d) => (anzahl.get(klein(d.name)) > 1 ? d.pfad : d.name);

  const medienDa = new Map(bilder.map((b) => [b, b]));
  const benutzt = new Set();
  const medium = (n) => {
    const s = String(n);
    if (medienDa.has(s)) benutzt.add(s);
    return s;
  };

  /** Link auf eine Karte. Verborgene Karten bleiben im Spieler-Export reiner Text. */
  const link = (roherName, anzeige, tabelle = false) => {
    const n = String(roherName ?? '').trim();
    const zeige = anzeige === undefined ? undefined : linkText(anzeige);
    if (geheim(n)) return zeige ?? n;
    const c = alle(n);
    const d = c && zuKarte.get(c.id);
    const strich = tabelle ? '\\|' : '|';
    if (!d) return `[[${n}${zeige ? strich + zeige : ''}]]`;
    const z = zielText(d);
    const t = zeige || linkText(n);
    return t === z ? `[[${z}]]` : `[[${z}${strich}${t}]]`;
  };

  // ---------- Kartentext ----------

  const BILD_ADRESSE = /\/api\/welten\/[^/\s"'()<>]+\/bilder\/([^\s"'()<>?#]+)/g;
  function zeileUmsetzen(z) {
    WIKILINK.lastIndex = 0;
    const tabelle = z.includes('|') && z.replace(WIKILINK, '').includes('|');
    return ohneInlineCode(z, (t) =>
      t
        .split('%%')
        .join('%\\%')
        .replace(BILD_ADRESSE, (_g, n) => {
          let klar = n;
          try {
            klar = decodeURIComponent(n);
          } catch {
            /* kein kodierter Name */
          }
          medium(klar);
          return `${MEDIEN}/${n}`;
        })
        .replace(WIKILINK, (_g, n, anzeige) => link(n, anzeige, tabelle)),
    );
  }
  const textTeil = (t) => {
    const teile = codeTeile(t);
    // Ein offener Zaun gilt in Yggdrasil bis zum Ende als Code
    return teile
      .map((zeilen, i) => {
        if (i % 2) return zeilen.join('\n');
        if (!zeilen.length) return null;
        const offen = i === teile.length - 1 ? zeilen.findIndex((z) => /^\s*(```|~~~)/.test(z)) : -1;
        return zeilen.map((z, k) => (offen >= 0 && k >= offen ? z : zeileUmsetzen(z))).join('\n');
      })
      .filter((x) => x !== null)
      .join('\n');
  };
  const CALLOUT = { notiz: 'note', tipp: 'tip', warnung: 'warning', zitat: 'quote', spoiler: 'spoiler' };

  function einbettung(id) {
    const d = zuDok.get(id);
    if (d) return `![[${zielText(d)}]]`;
    return spieler ? '*Hier steht in Yggdrasil ein Werkzeug, das nicht zum Export gehört.*' : `{{dok:${id}}}`;
  }
  function medienZeile(quelle, beschriftung) {
    const t = linkText(beschriftung).replace(/[{}]/g, '');
    if (/^https?:\/\//i.test(quelle)) return `![${t}](${quelle}) ${MARKE_MEDIEN}`;
    return `![[${medium(quelle)}${t ? '|' + t : ''}]]`;
  }

  /** Kartentext → Markdown für Obsidian */
  function textFuerObsidian(md) {
    const teile = zerlegeBloecke(md).map((t) => {
      if (t.art === 'text') return textTeil(t.text);
      if (t.art === 'dok') return einbettung(t.id);
      if (t.art === 'medien') return medienZeile(t.quelle, t.text);
      const art = t.art === 'spoiler' ? 'spoiler' : t.stil;
      const titel = t.titel ? ` ${zeileUmsetzen(t.titel)}` : '';
      const innen = t.text ? textFuerObsidian(t.text) : '';
      return [`> [!${CALLOUT[art]}]${art === 'spoiler' ? '-' : ''}${titel}`, ...(innen ? innen.split('\n').map((z) => (z ? `> ${z}` : '>')) : [])].join('\n');
    });
    return teile.join('\n\n');
  }

  // ---------- Frontmatter ----------

  const kopf = (felder) => `---\n${YAML.stringify(Object.fromEntries(Object.entries(felder).filter(([, v]) => v !== undefined)), { lineWidth: 0 })}---\n\n`;
  const verweisFeld = (n) => {
    const s = String(n ?? '').trim();
    return geheim(s) ? null : link(s);
  };
  const verweise = (l) => (Array.isArray(l) ? l : []).map(verweisFeld).filter(Boolean);

  function karteNotiz(c) {
    const { titel, typ, untertyp, tags, aliase, bild, verborgen, gm: _gm, eigenschaften, verknuepfungen, beziehungen, ...rest } = c.meta;
    const d = zuKarte.get(c.id);
    const info = { v: 1, datei: d.name };
    const gm = zerlege(c.text).map((a) => a.titel).filter((t) => t && gmListe(c.meta).includes(t));

    const tagPaare = (Array.isArray(tags) ? tags : []).map((t) => [sicheresTag(t), String(t)]).filter(([s]) => s);
    if (tagPaare.some(([s, t]) => s !== t)) info.tags = tagPaare.filter(([s, t]) => s !== t);

    const felder = {};
    const eig = [];
    const vergebeneFelder = new Set();
    for (const e of liste(eigenschaften)) {
      if (typeof e.name !== 'string') continue;
      const { name: n, art, wert, ...mehr } = e;
      const basis = !n.trim() || EIGENE_FELDER.has(n.trim().toLowerCase()) || n === '__proto__' ? `Eigenschaft ${n}`.trim() : n;
      let k = basis;
      for (let i = 2; vergebeneFelder.has(k.toLowerCase()); i++) k = `${basis} (${i})`;
      vergebeneFelder.add(k.toLowerCase());
      const w = Array.isArray(wert) ? wert.join(', ') : text(wert);
      felder[k] =
        art === 'verweis'
          ? verweise(Array.isArray(wert) ? wert : w ? [w] : [])
          : art === 'zahl' && w && String(Number(w)) === w
            ? Number(w)
            : w.replace(WIKILINK, (_g, x, y) => link(x, y));
      eig.push({ n, ...(k !== n ? { k } : {}), a: art, ...mehr });
    }
    if (eig.length) info.eig = eig;
    if (Object.keys(rest).length) info.rest = rest;

    const zusatz = [];
    if (typeof bild === 'string' && bild) zusatz.push(`![[${medium(bild)}]]`);
    const ziele = questZiele(c.meta);
    const spuren = questSpuren(c.meta);
    if (ziele.length) zusatz.push(`**Ziele**\n\n${ziele.map((z) => `- [${z.erledigt ? 'x' : ' '}] ${einzeilig(z.text)}`).join('\n')}`);
    if (spuren.length) zusatz.push(`**Hinweise und Spuren**\n\n${spuren.map((s) => `- ${[einzeilig(s.text), s.karten.map((k) => link(k)).join(', ')].filter(Boolean).join(' ')}`).join('\n')}`);

    const nichtLeer = (l) => (l.length ? l : undefined);
    const feste = {
      titel: d.name === titel ? undefined : titel,
      typ,
      untertyp: untertyp || undefined,
      tags: nichtLeer(tagPaare.map(([s]) => s)),
      aliases: nichtLeer(Array.isArray(aliase) ? aliase.map(String) : []),
      bild: typeof bild === 'string' && bild ? `[[${bild}]]` : undefined,
      verborgen: verborgen === true || undefined,
      'nur Spielleitung': nichtLeer(gm),
      verknuepfungen: nichtLeer(verweise(verknuepfungen)),
      beziehungen: nichtLeer(liste(beziehungen).flatMap((b) => (verweisFeld(b.zu) ? [`${einzeilig(b.art)} ${verweisFeld(b.zu)}`.trim()] : []))),
    };
    return (
      kopf({ ...feste, ...felder, [EIGEN]: JSON.stringify(info) }) +
      [zusatz.length ? `${MARKE_ANFANG}\n${zusatz.join('\n\n')}\n${MARKE_ENDE}` : '', textFuerObsidian(c.text)].filter(Boolean).join('\n\n') +
      '\n'
    );
  }

  // ---------- Werkzeuge als Text ----------

  const ziel = (id) => {
    const d = typeof id === 'string' && zuDok.get(id);
    return d ? ` → [[${zielText(d)}]]` : '';
  };
  const punkt = (name, karte, mehr = '') => {
    const n = einzeilig(name);
    const k = einzeilig(karte);
    if (!n && !k && !mehr) return null;
    const l = k ? link(k) : '';
    return `- ${n && k && klein(n) !== klein(k) ? `${n}: ${l}` : l || n || 'Ohne Namen'}${mehr}`;
  };
  const block = (titel, zeilen) => {
    const z = zeilen.filter(Boolean);
    return z.length ? `## ${titel}\n\n${z.join('\n')}` : '';
  };
  const absatz = (titel, t) => (text(t).trim() ? `## ${titel}\n\n${textFuerObsidian(text(t))}` : '');
  const zelle = (s) => textTeil(einzeilig(s)).replace(/(?<!\\)\|/g, '\\|');
  const tabelle = (koepfe, zeilen) => (zeilen.length ? [`| ${koepfe.join(' | ')} |`, `| ${koepfe.map(() => '---').join(' | ')} |`, ...zeilen.map((z) => `| ${z.map(zelle).join(' | ')} |`)].join('\n') : '');
  const attribute = (a, mod) => tabelle(ATTRIBUTE.map((x) => x.kurz), [ATTRIBUTE.map((x) => `${a[x.id]} (${vz(mod[x.id])})`)]);
  const eintraegeText = (l) => l.map((e) => `**${einzeilig(e.name) || 'Ohne Namen'}.** ${einzeilig(e.text)}`).join('\n\n');

  const WERKZEUG_TEXT = {
    beziehungsbaum(d) {
      const arten = new Map(liste(d.arten).map((a) => [a.id, text(a.name)]));
      return liste(d.blaetter).map((b) => {
        const wer = new Map(liste(b.knoten).map((k) => [k.id, k.karte ? link(k.karte) : einzeilig(k.name ?? k.text)]));
        const verbunden = new Set(liste(b.kanten).flatMap((k) => [k.von, k.zu]));
        return block(einzeilig(b.name) || 'Beziehungen', [
          ...liste(b.kanten).map((k) => `- ${wer.get(k.von) || '?'} – *${[arten.get(k.art), einzeilig(k.beschriftung)].filter(Boolean).join(', ') || 'verbunden mit'}* – ${wer.get(k.zu) || '?'}`),
          ...liste(b.knoten).filter((k) => !verbunden.has(k.id) && wer.get(k.id)).map((k) => `- ${wer.get(k.id)}`),
        ]);
      });
    },
    zeitstrahl(roh) {
      const d = zeitstrahlDaten(roh);
      const mitDatum = (e) => e.start && Number.isFinite(e.start.j);
      const eintraege = d.eintraege.filter((e) => e && mitDatum(e)).sort((a, b) => vergleiche(d.kalender, a.start, b.start));
      return [
        block('Zeitabschnitte', liste(d.baender).filter((b) => Number.isFinite(b.von?.j) && Number.isFinite(b.bis?.j)).map((b) => `- **${datumText(d.kalender, b.von)} – ${datumText(d.kalender, b.bis)}**: ${einzeilig(b.name)}`)),
        block('Ereignisse', eintraege.map((e) => `- **${eintragZeitText(d.kalender, e)}**: ${(punkt(e.titel, e.karte) ?? '- Ohne Namen').slice(2)}${e.beschreibung ? ` – ${einzeilig(textTeil(text(e.beschreibung)))}` : ''}`)),
      ];
    },
    bildkarte: (d) => [
      text(d.bild) ? `![[${medium(d.bild)}]]` : '',
      block('Orte auf der Karte', [...liste(d.pins), ...liste(d.zonen)].map((p) => punkt(p.beschriftung, p.karte, ziel(p.ziel)))),
    ],
    kartenmaler: (d) => [
      block('Orte auf der Karte', liste(d.pins).map((p) => punkt(p.name, p.karte, ziel(p.ziel)))),
      block('Regionen', liste(d.regionen).map((p) => punkt(p.name, p.karte, ziel(p.ziel)))),
      block('Flüsse und Wege', liste(d.linien).map((l) => (l.name ? punkt(l.name, '') : null))),
      block('Beschriftungen', liste(d.beschriftungen).map((b) => punkt(b.text, ''))),
    ],
    gefechtskarte: (d) => (spieler ? [] : [block('Figuren', liste(d.figuren).map((f) => punkt(f.name, f.karte)))]),
    leinwand: (d) => [
      ...liste(d.objekte).map((o) => {
        if (o.art === 'karte') return text(o.karte) ? link(o.karte) : '';
        if (o.art === 'bild') return text(o.datei) ? `![[${medium(o.datei)}]]` : '';
        if (o.art === 'rahmen') return einzeilig(o.titel) ? `**${einzeilig(o.titel)}**` : '';
        return text(o.text).trim() ? textTeil(text(o.text).trim()) : '';
      }),
    ],
    notizen: (d) => liste(d.zettel).flatMap((z, i) => [i ? '---' : '', textFuerObsidian(text(z.text))]),
    zufallstabelle(roh) {
      const d = tabellenDaten(roh);
      const { formel, bereiche } = tabelleBereiche(d);
      const f = d.formel ? formelLesen(d.formel) : formel;
      const wurf = typeof f === 'string' ? f : f ? formelText(f) : 'Wurf';
      return [tabelle([wurf.toUpperCase() || 'Wurf', 'Ergebnis'], d.eintraege.map((e, i) => {
        const b = bereiche?.[i];
        return [Array.isArray(b) ? (b[0] === b[1] ? `${b[0]}` : `${b[0]}–${b[1]}`) : '–', [e.text, e.tabelle ? `(weiter mit: ${e.tabelle})` : ''].filter(Boolean).join(' ')];
      }))];
    },
    gruppenkasse: (d) => [
      `**Kasse:** ${muenzText(objekt(d.kasse)) || 'leer'}`,
      tabelle(['Gegenstand', 'Menge', 'Trägt', 'Notiz'], liste(d.inventar).map((g) => [text(g.name), text(g.menge), text(g.traeger), text(g.notiz)])),
    ],
    questboard: () => [block('Quests', cards.filter((c) => questZiele(c.meta).length || klein(String(c.meta.untertyp ?? '')) === 'quest').map((c) => `- ${link(c.meta.titel)}`))],
    charakterbogen5e(roh) {
      const b = charakterbogen(roh);
      const w = bogenWerte(b);
      return [
        [b.karte && `Karte: ${link(b.karte)}`, [b.volk, b.klasse && `${b.klasse} (Stufe ${b.stufe})`, b.hintergrund, b.gesinnung].map(einzeilig).filter(Boolean).join(', ')].filter(Boolean).join('\n\n'),
        `**RK** ${b.rk} · **TP** ${b.tpAktuell}/${b.tpMax} · **Initiative** ${vz(w.initiative)} · **Bewegung** ${einzeilig(b.bewegung)} · **Übungsbonus** ${vz(w.ub)}`,
        attribute(b.attribute, w.mod),
        block('Fertigkeiten', FERTIGKEITEN.filter((f) => b.fertigkeiten[f.id]).map((f) => `- ${f.name} ${vz(w.fertigkeit[f.id])}`)),
        block('Angriffe', b.angriffe.map((a) => `- **${einzeilig(a.name)}**: ${vz(w.angriff(a).treffer)}, ${einzeilig(w.angriff(a).schaden)}${a.notiz ? ` – ${einzeilig(a.notiz)}` : ''}`)),
        block('Zauber', [...b.zauber].sort((x, y) => x.grad - y.grad).map((z) => `- ${einzeilig(z.name)} (${z.grad ? `Grad ${z.grad}` : 'Zaubertrick'})${z.notiz ? ` – ${einzeilig(z.notiz)}` : ''}`)),
        block('Ausrüstung', [...b.ausruestung.map((g) => `- ${g.anzahl}× ${einzeilig(g.name)}${g.notiz ? ` – ${einzeilig(g.notiz)}` : ''}`), muenzText(b.muenzen) && `- Münzen: ${muenzText(b.muenzen)}`]),
        absatz('Übungen und Sprachen', b.uebungenSprachen),
        absatz('Merkmale', b.merkmale),
        absatz('Notizen', b.notizen),
      ];
    },
    wertblock5e(roh) {
      const b = wertblock(roh);
      const w = blockWerte(b);
      const zeile = (n, t) => (einzeilig(t) ? `**${n}:** ${einzeilig(t)}` : '');
      const gruppe = (n, l) => (l.length ? `## ${n}\n\n${eintraegeText(l)}` : '');
      return [
        [b.karte && `Karte: ${link(b.karte)}`, `*${[b.groesse, b.kreaturtyp, b.gesinnung].map(einzeilig).filter(Boolean).join(', ')}*`].filter(Boolean).join('\n\n'),
        `**RK** ${b.rk}${b.rkText ? ` (${einzeilig(b.rkText)})` : ''} · **TP** ${w.tp} (${einzeilig(b.tpFormel)}) · **Bewegung** ${einzeilig(b.bewegung)} · **HG** ${einzeilig(b.hg)}`,
        attribute(b.attribute, w.mod),
        [
          zeile('Rettungswürfe', w.rettung.map((r) => `${r.kurz} ${vz(r.wert)}`).join(', ')),
          zeile('Fertigkeiten', w.fertigkeiten.map((f) => `${f.name} ${vz(f.wert)}`).join(', ')),
          zeile('Anfälligkeiten', b.anfaelligkeiten),
          zeile('Resistenzen', b.resistenzen),
          zeile('Immunitäten', [b.immunitaeten, b.zustandsimmunitaeten].filter(Boolean).join('; ')),
          zeile('Sinne', b.sinne),
          zeile('Sprachen', b.sprachen),
        ].filter(Boolean).join('\n\n'),
        gruppe('Merkmale', b.merkmale),
        gruppe('Aktionen', b.aktionen),
        gruppe('Bonusaktionen', b.bonusaktionen),
        gruppe('Reaktionen', b.reaktionen),
        gruppe('Legendäre Aktionen', b.legendaer),
        absatz('Beschreibung', b.beschreibung),
      ];
    },
  };
  /** Was in der Textfassung fehlt */
  const FEHLT = {
    gefechtskarte: 'Eine Gefechtskarte lässt sich nur in Yggdrasil anzeigen und bespielen.',
    kartenmaler: 'Die gemalte Karte selbst gibt es nur in Yggdrasil. Hier stehen die Namen darauf.',
    bildkarte: 'Hier stehen das Bild und eine Liste der Orte. Ihre Lage auf dem Bild gibt es nur in Yggdrasil.',
    leinwand: 'Hier stehen die Texte und Bilder untereinander. Anordnung, Pfeile und Zeichnungen gibt es nur in Yggdrasil.',
  };

  function werkzeugNotiz(d) {
    let teile;
    try {
      teile = (WERKZEUG_TEXT[d.art]?.(objekt(d.daten)) ?? []).flat().filter(Boolean);
    } catch {
      teile = ['*Der Inhalt dieses Werkzeugs lässt sich nicht als Text darstellen.*'];
    }
    const n = zuDok.get(d.id);
    return (
      kopf({ typ: 'notiz', verborgen: d.verborgen === true || undefined, [EIGEN]: JSON.stringify({ v: 1, datei: n.name, dok: d.id, art: d.art }) }) +
      [`> [!info] ${WERKZEUG[d.art] ?? 'Werkzeug'} aus Yggdrasil\n> ${FEHLT[d.art] ?? 'Dies ist eine Textfassung. Bearbeiten lässt sich das Werkzeug nur in Yggdrasil.'}`, ...(teile.length || d.art === 'gefechtskarte' ? teile : ['*Noch leer.*'])].join('\n\n') +
      '\n'
    );
  }

  function hinweisNotiz() {
    return (
      kopf({ [EIGEN]: JSON.stringify({ v: 1, hinweis: true }) }) +
      `Dieser Vault kommt aus der Welt „${einzeilig(name)}“ in Yggdrasil, Stand ${datum}.\n\n` +
      (spieler
        ? '> [!note] Nur für Spieler Sichtbares\n> Verborgene Karten und Werkzeuge, Abschnitte der Spielleitung und nicht freigegebene Quest-Ziele fehlen.\n\n'
        : '> [!warning] Enthält alles\n> Auch verborgene Karten und die Abschnitte der Spielleitung stehen hier offen. Nicht an Mitspieler weitergeben.\n\n') +
      '## Was anders ist\n\n' +
      '- Jede Karte ist eine Notiz. Ihre Angaben stehen oben unter den Eigenschaften.\n' +
      '- Das Feld `yggdrasil` merkt sich, was Obsidian nicht kennt. Lass es stehen, dann kommt beim Import nach Yggdrasil alles wieder an.\n' +
      '- Werkzeuge wie Karten, Zeitstrahlen und 5e-Bögen sind Textfassungen. Ein Import macht daraus einfache Notizen, wenn es das Werkzeug in der Welt nicht mehr gibt.\n' +
      `- Bilder, Videos und Töne aus Karten liegen im Ordner \`${MEDIEN}\`.\n` +
      '- Musik, Spieler, Würfe, Vorlagen, frühere Fassungen und der Papierkorb sind nicht dabei. Eine vollständige Sicherung ist das ZIP der ganzen Welt.\n'
    );
  }

  // Erst alles übersetzen, dann ist auch klar, welche Medien gebraucht werden
  function* eintraege() {
    yield { name: `${HINWEIS_DATEI}.md`, text: hinweisNotiz() };
    yield { name: ANGABEN_DATEI, text: JSON.stringify({ fassung: 1, umfang, name, typen }, null, 2) + '\n' };
    for (const c of cards) yield { name: `${zuKarte.get(c.id).pfad}.md`, text: karteNotiz(c) };
    for (const d of dokumente) yield { name: `${zuDok.get(d.id).pfad}.md`, text: werkzeugNotiz(d) };
    const gefuellt = new Set([...cards, ...dokumente].map((x) => x.ordner));
    for (const o of ordner) if (![...gefuellt].some((g) => g === o || g.startsWith(`${o}/`))) yield { name: `${ordnerName.get(o)}/`, text: '' };
  }
  return { karten: cards.length, werkzeuge: dokumente.length, eintraege, /** nach `eintraege` vollständig */ medien: () => (spieler ? [...benutzt] : bilder), wurzel: sichererName(name, 'Welt') };
}

/** Einträge des ZIP für eine Welt der Datenablage */
export async function* vaultDateien(world, { umfang, name }) {
  const [welt, typen, dateien] = await Promise.all([loadWorld(world), listTypes(world), fs.readdir(path.join(worldDir(world), '.bilder')).catch(() => [])]);
  const bilder = dateien.filter((d) => BILD_MIME[path.extname(d).slice(1).toLowerCase()] || MEDIEN_MIME[path.extname(d).slice(1).toLowerCase()]).filter((d) => !d.startsWith('.'));
  const v = vaultBauen(welt, { umfang, name, typen, bilder, datum: new Date().toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' }) });
  let n = 0;
  for (const e of v.eintraege()) {
    if (++n % 50 === 0) await new Promise((r) => setImmediate(r));
    yield { ...e, name: `${v.wurzel}/${e.name}` };
  }
  for (const b of v.medien()) yield { name: `${v.wurzel}/${MEDIEN}/${b}`, pfad: path.join(worldDir(world), '.bilder', b) };
}
