// Zufallstabellen (P10): Datenmodell, Bereiche, Würfeln mit Verschachtelung, Import aus Text, Beispiele.
// Reines JavaScript (Typen in zufall.d.mts), damit Browser und Server (server/zufall.mjs) dieselben Regeln nutzen.
// Gewürfelt wird auf dem Server; `zufall` ist austauschbar (Prüffälle: scripts/zufall-pruefen.mjs).

export const MAX_EINTRAEGE = 500;
/** Wie tief Tabellen einander aufrufen dürfen (Schutz gegen Endlosschleifen) */
export const MAX_TIEFE = 6;
/** Höchstens so viele Unterwürfe (Tabellen und Würfelausdrücke im Text) je Ergebnis */
export const MAX_SCHRITTE = 60;
/** Mehrfach würfeln: höchstens so oft auf einmal */
export const MAX_ANZAHL = 20;

let zaehler = 0;
export const neueEintragId = () => 'e' + Date.now().toString(36) + (++zaehler).toString(36);

const ganzzahl = (v) => {
  if (v === '' || v === null || v === undefined || typeof v === 'boolean') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : undefined;
};

/** Bereinigt die Daten einer Zufallstabelle. */
export function tabellenDaten(roh) {
  const d = roh && typeof roh === 'object' && !Array.isArray(roh) ? roh : {};
  const eintraege = (Array.isArray(d.eintraege) ? d.eintraege : [])
    .filter((e) => e && typeof e === 'object')
    .slice(0, MAX_EINTRAEGE)
    .map((e, i) => {
      const von = ganzzahl(e.von);
      const bis = ganzzahl(e.bis);
      const tabelle = typeof e.tabelle === 'string' ? e.tabelle.trim().slice(0, 200) : '';
      return {
        id: typeof e.id === 'string' && e.id ? e.id.slice(0, 40) : 'e' + i,
        text: typeof e.text === 'string' ? e.text.slice(0, 2000) : String(e.text ?? ''),
        gewicht: Math.max(0, Math.min(1000, ganzzahl(e.gewicht) ?? 1)),
        ...(von !== undefined ? { von } : {}),
        ...(bis !== undefined ? { bis } : {}),
        ...(tabelle ? { tabelle } : {}),
      };
    });
  return {
    formel: typeof d.formel === 'string' ? d.formel.trim().slice(0, 40) : '',
    bereiche: d.bereiche === true,
    eintraege,
  };
}

// ---------------------------------------------------------------- Würfelformeln

const TEIL = /([+-]?)(?:(\d*)[wd](\d+|%)|(\d+))/iy;

/** Liest „W6“, „1w20“, „2W6+1“, „d100“, „w%“; null, wenn es nicht passt. */
export function formelLesen(text) {
  const s = String(text ?? '')
    .trim()
    .replace(/[−–]/g, '-')
    .replace(/\s*([+-])\s*/g, '$1');
  if (!s || /\s/.test(s)) return null;
  const teile = [];
  let pos = 0;
  while (pos < s.length) {
    TEIL.lastIndex = pos;
    const m = TEIL.exec(s);
    if (!m || (pos > 0 && !m[1])) return null;
    pos = TEIL.lastIndex;
    const vz = m[1] === '-' ? -1 : 1;
    if (m[4] !== undefined) teile.push({ vz, wert: Number(m[4]) });
    else {
      const anzahl = m[2] === '' ? 1 : Number(m[2]);
      const seiten = m[3] === '%' ? 100 : Number(m[3]);
      if (anzahl < 1 || anzahl > 100 || seiten < 2 || seiten > 1000) return null;
      teile.push({ vz, anzahl, seiten });
    }
    if (teile.length > 10) return null;
  }
  return mitGrenzen(teile);
}

function mitGrenzen(teile) {
  let min = 0;
  let max = 0;
  for (const t of teile) {
    const [a, b] = 'wert' in t ? [t.wert, t.wert] : [t.anzahl, t.anzahl * t.seiten];
    if (t.vz > 0) {
      min += a;
      max += b;
    } else {
      min -= b;
      max -= a;
    }
  }
  return { teile, min, max };
}

/** Einheitliche Schreibweise: „2w6+1“ */
export function formelText(f) {
  return f.teile
    .map((t, i) => (t.vz < 0 ? '-' : i ? '+' : '') + ('wert' in t ? t.wert : `${t.anzahl}w${t.seiten}`))
    .join('');
}

/** Würfelt eine gelesene Formel: Summe und Einzelwürfe als Text („[3 · 5] + 1“). */
export function formelWuerfeln(f, zufall = Math.random) {
  let summe = 0;
  const teile = f.teile.map((t, i) => {
    const vz = t.vz < 0 ? ' − ' : i ? ' + ' : '';
    if ('wert' in t) {
      summe += t.vz * t.wert;
      return vz + t.wert;
    }
    const w = Array.from({ length: t.anzahl }, () => 1 + Math.min(t.seiten - 1, Math.floor(zufall() * t.seiten)));
    summe += t.vz * w.reduce((a, b) => a + b, 0);
    return `${vz}[${w.join(' · ')}]`;
  });
  return { summe, einzeln: teile.join('') };
}

// ---------------------------------------------------------------- Bereiche

/**
 * Formel und Bereich je Eintrag. Mit „festen Bereichen“ gelten von/bis der Einträge (z. B. W100 01–05),
 * sonst ergeben sich die Bereiche aus den Gewichten, fortlaufend ab dem kleinsten Wurf der Formel.
 * Ohne Formel: automatisch 1wN mit N = Summe der Gewichte bzw. größtem „bis“.
 */
export function tabelleBereiche(roh) {
  const d = tabellenDaten(roh);
  const eigene = d.formel ? formelLesen(d.formel) : null;
  const bereiche = [];
  if (d.bereiche) {
    for (const e of d.eintraege) {
      if (e.von === undefined && e.bis === undefined) bereiche.push(null);
      else {
        const a = e.von ?? e.bis;
        const b = e.bis ?? e.von;
        bereiche.push([Math.min(a, b), Math.max(a, b)]);
      }
    }
  } else {
    let start = eigene ? eigene.min : 1;
    for (const e of d.eintraege) {
      if (e.gewicht <= 0) bereiche.push(null);
      else {
        bereiche.push([start, start + e.gewicht - 1]);
        start += e.gewicht;
      }
    }
  }
  const hoechst = Math.max(0, ...bereiche.map((b) => (b ? b[1] : 0)));
  const formel = eigene ?? (hoechst >= 1 ? mitGrenzen([{ vz: 1, anzahl: 1, seiten: hoechst }]) : null);
  return { formel, automatisch: !eigene, ungueltig: !!d.formel && !eigene, bereiche };
}

/** Hinweise zur Tabelle: Lücken, Überschneidungen, Bereiche außerhalb der Formel. */
export function tabellePruefen(roh) {
  const d = tabellenDaten(roh);
  const { formel, ungueltig, bereiche } = tabelleBereiche(d);
  const hinweise = [];
  if (ungueltig) hinweise.push(`Die Formel „${d.formel}“ verstehe ich nicht – z. B. W6, 1W20, 2W6, W100.`);
  if (!formel) return hinweise;
  const belegt = new Map();
  bereiche.forEach((b, i) => {
    if (!b) return;
    let gemeldet = false;
    for (let w = Math.max(b[0], formel.min); w <= Math.min(b[1], formel.max); w++) {
      if (!belegt.has(w)) belegt.set(w, i);
      else if (!gemeldet) {
        hinweise.push(`Wurf ${w} passt zu Zeile ${belegt.get(w) + 1} und ${i + 1} – es gilt die erste.`);
        gemeldet = true;
      }
    }
  });
  if (bereiche.some((b) => b && (b[1] < formel.min || b[0] > formel.max)))
    hinweise.push(`Manche Bereiche liegen außerhalb von ${formelText(formel)} (${formel.min}–${formel.max}).`);
  const luecken = [];
  for (let w = formel.min; w <= formel.max && luecken.length < 6; w++) if (!belegt.has(w)) luecken.push(w);
  if (luecken.length)
    hinweise.push(`Kein Eintrag für ${luecken.slice(0, 5).join(', ')}${luecken.length > 5 ? ' …' : ''} (${formelText(formel)}).`);
  return hinweise;
}

// ---------------------------------------------------------------- Würfeln

const WIKILINK = /\[\[([^\]|]{1,300})(?:\|([^\]]{1,300}))?\]\]/g;
// Würfelausdruck im Fließtext: „2W6“, „1w4+1“, „W%“; nicht mitten in Wörtern
const TEXT_WURF = /(?<![\p{L}\p{N}_])(\d*[wWdD](?:\d+|%)(?:\s*[+\-−]\s*\d+(?![\p{L}\p{N}_]|[wWdD]))*)(?![\p{L}\p{N}_])/gu;

/** Schritte des Wurfwegs als Text: „Kleine Beute 1w10 → 7 › Schmuck 1w6 → 2 · 2w6 → 9“ */
export function wegText(weg) {
  return weg
    .map((s, i) => {
      const pfeil = i === 0 ? '' : s.tabelle ? (s.tiefe > 0 ? ' › ' : ' · ') : ' · ';
      return pfeil + (s.tabelle ? `${s.tabelle} ` : '') + `${s.formel} → ${s.wurf}`;
    })
    .join('');
}

function auswaehlen(bereiche, summe) {
  return bereiche.findIndex((b) => b && summe >= b[0] && summe <= b[1]);
}

function einmal(dok, ctx, tiefe, ausschluss) {
  const d = tabellenDaten(dok.daten);
  const { formel, bereiche } = tabelleBereiche(d);
  if (!formel || !d.eintraege.length) return { text: `(${dok.titel}: keine Einträge)`, wurf: 0, eintrag: -1, formel: '' };
  let w = formelWuerfeln(formel, ctx.zufall);
  let idx = auswaehlen(bereiche, w.summe);
  if (ausschluss) {
    // „ohne Wiederholung“: neu würfeln; klappt es nach 50 Versuchen nicht, gewichtet unter den übrigen ziehen
    for (let v = 0; v < 50 && idx >= 0 && ausschluss.has(idx); v++) {
      w = formelWuerfeln(formel, ctx.zufall);
      idx = auswaehlen(bereiche, w.summe);
    }
    if (idx < 0 || ausschluss.has(idx)) {
      const frei = bereiche.map((b, i) => (b && !ausschluss.has(i) ? i : -1)).filter((i) => i >= 0);
      const gesamt = frei.reduce((s, i) => s + bereiche[i][1] - bereiche[i][0] + 1, 0);
      let z = Math.floor(ctx.zufall() * gesamt);
      for (const i of frei) {
        const groesse = bereiche[i][1] - bereiche[i][0] + 1;
        if (z < groesse) {
          idx = i;
          w = { summe: bereiche[i][0] + z, einzeln: 'neu gezogen' };
          break;
        }
        z -= groesse;
      }
    }
  }
  const ft = formelText(formel);
  ctx.weg.push({ tiefe, tabelle: dok.titel, formel: ft, wurf: w.summe, einzeln: w.einzeln, eintrag: idx });
  if (idx < 0) return { text: `(${dok.titel}: kein Eintrag für ${w.summe})`, wurf: w.summe, eintrag: -1, formel: ft };
  const e = d.eintraege[idx];
  let text = textAuswerten(e.text, ctx, tiefe);
  if (e.tabelle) {
    const unter = verweis(e.tabelle, ctx, tiefe);
    text = text.trim() ? `${text.trim()} ${unter}` : unter;
  }
  return { text, wurf: w.summe, eintrag: idx, formel: ft };
}

function verweis(name, ctx, tiefe) {
  const ziel = ctx.finde(name);
  if (!ziel) return `[${name}: Tabelle nicht gefunden]`;
  if (tiefe + 1 > MAX_TIEFE || ctx.schritte >= MAX_SCHRITTE) {
    ctx.gekappt = true;
    return `[${ziel.titel}: zu tief verschachtelt]`;
  }
  ctx.schritte++;
  return einmal(ziel, ctx, tiefe + 1, null).text;
}

/** Wertet einen Eintragstext aus: [[Tabelle]] würfelt dort weiter, Würfelausdrücke werden ausgerechnet. */
function textAuswerten(text, ctx, tiefe) {
  let aus = '';
  let pos = 0;
  for (const m of text.matchAll(WIKILINK)) {
    aus += wuerfeImText(text.slice(pos, m.index), ctx, tiefe);
    pos = m.index + m[0].length;
    aus += ctx.finde(m[1].trim()) ? verweis(m[1].trim(), ctx, tiefe) : m[0]; // sonst bleibt es ein Kartenlink
  }
  return aus + wuerfeImText(text.slice(pos), ctx, tiefe);
}

function wuerfeImText(text, ctx, tiefe) {
  return text.replace(TEXT_WURF, (ganz, ausdruck) => {
    const f = formelLesen(ausdruck);
    if (!f) return ganz;
    if (ctx.schritte >= MAX_SCHRITTE) {
      ctx.gekappt = true;
      return ganz;
    }
    ctx.schritte++;
    const w = formelWuerfeln(f, ctx.zufall);
    ctx.weg.push({ tiefe, formel: formelText(f), wurf: w.summe, einzeln: w.einzeln });
    return String(w.summe);
  });
}

/**
 * Würfelt auf einer Tabelle. `finde(name)` liefert eine andere Zufallstabelle (für Verweise) oder nichts.
 * Mehrfach würfeln mit `anzahl`; `ohneWiederholung` nimmt jeden Eintrag der obersten Tabelle höchstens einmal.
 */
export function tabelleWuerfeln(dok, { finde = () => undefined, zufall = Math.random, anzahl = 1, ohneWiederholung = false } = {}) {
  let n = Math.max(1, Math.min(MAX_ANZAHL, Math.round(Number(anzahl)) || 1));
  const { bereiche } = tabelleBereiche(dok.daten);
  if (ohneWiederholung) n = Math.min(n, Math.max(1, bereiche.filter(Boolean).length));
  const aus = ohneWiederholung ? new Set() : null;
  const ergebnisse = [];
  for (let i = 0; i < n; i++) {
    const ctx = { finde, zufall, weg: [], schritte: 0, gekappt: false };
    const r = einmal(dok, ctx, 0, aus);
    if (aus && r.eintrag >= 0) aus.add(r.eintrag);
    ergebnisse.push({
      text: r.text.replace(/\s+/g, ' ').trim(),
      formel: r.formel,
      wurf: r.wurf,
      eintrag: r.eintrag,
      weg: ctx.weg,
      ...(ctx.gekappt ? { gekappt: true } : {}),
    });
  }
  return ergebnisse;
}

/** Sucht eine Zufallstabelle nach ID, Titel oder letztem Teil der ID (Groß/klein egal). */
export function tabellenFinder(dokumente) {
  const tabellen = dokumente.filter((d) => d.art === 'zufallstabelle');
  const klein = (s) => String(s).trim().toLowerCase();
  return (name) => {
    const n = klein(name);
    if (!n) return undefined;
    return (
      tabellen.find((d) => klein(d.id) === n) ??
      tabellen.find((d) => klein(d.titel) === n) ??
      tabellen.find((d) => klein(d.id.split('/').pop()) === n)
    );
  };
}

// ---------------------------------------------------------------- Import aus Text

const ZEILE_NR = /^(\d{1,4})(?:\s*[-–—]\s*(\d{1,4}))?\s*[.:)|\t]?\s+(.+)$/;
const AUFZAEHLUNG = /^\s*(?:[-*•]\s+)/;

/**
 * Einträge aus eingefügtem Text, eine Zeile je Eintrag. Beginnen alle Zeilen mit einer Zahl oder einem Bereich
 * („01-05 Text“, „6 Text“, „96–00 Text“), gelten feste Bereiche (00 = 100); sonst Gewicht 1 je Zeile.
 */
export function eintraegeAusText(text) {
  const zeilen = String(text ?? '')
    .split(/\r?\n/)
    .map((z) => z.replace(AUFZAEHLUNG, '').trim())
    .filter(Boolean)
    .slice(0, MAX_EINTRAEGE);
  const nummern = zeilen.map((z) => z.match(ZEILE_NR));
  const mitBereich = zeilen.length > 0 && nummern.every(Boolean);
  const hundert = (s, bezug) => {
    const n = Number(s);
    return n === 0 && /^0+$/.test(s) && bezug !== 0 ? 100 : n;
  };
  const eintraege = zeilen.map((z, i) => {
    const m = nummern[i];
    if (!mitBereich) return { id: neueEintragId(), text: z, gewicht: 1 };
    const von = hundert(m[1], 1);
    const bis = m[2] !== undefined ? hundert(m[2], von) : von;
    return { id: neueEintragId(), text: m[3].trim(), gewicht: 1, von, bis };
  });
  let formel = '';
  if (mitBereich) {
    const hoechst = Math.max(...eintraege.map((e) => e.bis ?? 0));
    const kleinst = Math.min(...eintraege.map((e) => e.von ?? 0));
    if (hoechst === 12 && kleinst === 2) formel = '2W6';
    else if (hoechst === 18 && kleinst === 3) formel = '3W6';
    else if ([4, 6, 8, 10, 12, 20, 100].includes(hoechst) && kleinst >= 1) formel = `1W${hoechst}`;
  }
  return { eintraege, bereiche: mitBereich, formel };
}

// ---------------------------------------------------------------- Beispiele (eigene Texte)

const zeilen = (liste) =>
  liste.map(([a, b, text, extra], i) =>
    typeof a === 'string'
      ? { id: 'b' + i, text: a, gewicht: typeof b === 'number' ? b : 1, ...(typeof b === 'string' ? { tabelle: b } : {}) }
      : { id: 'b' + i, text, gewicht: 1, von: a, bis: b, ...(extra ? { tabelle: extra } : {}) },
  );

export const BEISPIELE = [
  {
    titel: 'Tavernennamen',
    daten: {
      formel: '',
      bereiche: false,
      eintraege: zeilen([
        ['Zum schiefen Kessel'],
        ['Die durstige Eule'],
        ['Zum goldenen Hufeisen'],
        ['Der singende Kürbis'],
        ['Zur letzten Laterne'],
        ['Das rostige Ankertau'],
        ['Zum zahmen Greif'],
        ['Die drei Fässer'],
        ['Zum schlafenden Riesen'],
        ['Der grüne Bottich'],
        ['Zur krummen Gabel'],
        ['Das warme Nest'],
      ]),
    },
  },
  {
    titel: 'Wetter',
    daten: {
      formel: '2W6',
      bereiche: true,
      eintraege: zeilen([
        [2, 2, 'Gewitter mit Hagel – wer draußen ist, sucht Schutz.'],
        [3, 4, 'Dauerregen, Sicht kaum weiter als ein Steinwurf.'],
        [5, 6, 'Bewölkt und kühl, ab und zu Nieselregen.'],
        [7, 8, 'Mild mit leichter Brise.'],
        [9, 10, 'Sonnig und warm.'],
        [11, 11, 'Dichter Nebel bis zum Mittag.'],
        [12, 12, 'Drückende Hitze – ohne Rast im Schatten droht Erschöpfung.'],
      ]),
    },
  },
  {
    titel: 'Zufallsbegegnung Wald',
    daten: {
      formel: '1W100',
      bereiche: true,
      eintraege: zeilen([
        [1, 20, 'Nichts – nur Vogelstimmen und knackende Äste.'],
        [21, 35, '1W4+1 Wölfe auf der Jagd.'],
        [36, 45, 'Ein Köhler mit seinem Karren, der Holzkohle gegen Neuigkeiten tauscht.'],
        [46, 55, '2W4 Wegelagerer lauern an einer umgestürzten Eiche.'],
        [56, 65, 'Ein verletztes Reh bricht aus dem Unterholz – etwas hat es gehetzt.'],
        [66, 75, 'Ein Pilzkreis, in dem es leise summt.'],
        [76, 85, 'Ein Wanderhändler bietet an:', 'Kleine Beute'],
        [86, 95, 'Ein Braunbär plündert einen Bienenstock.'],
        [96, 100, 'Eine Dryade beobachtet die Gruppe aus einer alten Buche.'],
      ]),
    },
  },
  {
    titel: 'Kleine Beute',
    daten: {
      formel: '',
      bereiche: false,
      eintraege: zeilen([
        ['2W6 Kupferstücke', 3],
        ['1W6 Silberstücke', 3],
        ['1W4 Goldstücke', 2],
        ['[[Schmuckstücke]]', 1],
        ['Ein Heiltrank in einer gesprungenen Flasche', 1],
        ['Eine Karte mit einem eingekreisten Ort', 1],
      ]),
    },
  },
  {
    titel: 'Schmuckstücke',
    daten: {
      formel: 'W6',
      bereiche: false,
      eintraege: zeilen([
        ['Ein Silberring mit kleinem Mondstein'],
        ['Eine Kette aus Bernsteinperlen'],
        ['Eine Brosche in Form eines springenden Hirschs'],
        ['Ein Ohrring aus Rotgold'],
        ['Ein Armreif mit eingeritzten Runen'],
        ['Eine Taschenuhr, die rückwärts läuft'],
      ]),
    },
  },
];

/** Tabellen, auf die ein Beispiel verweist (über [[…]] oder das Feld „Tabelle“) */
export function beispielVerweise(daten) {
  const namen = new Set();
  for (const e of tabellenDaten(daten).eintraege) {
    if (e.tabelle) namen.add(e.tabelle);
    for (const m of e.text.matchAll(WIKILINK)) namen.add(m[1].trim());
  }
  return BEISPIELE.filter((b) => namen.has(b.titel));
}
