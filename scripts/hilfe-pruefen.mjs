// Prüffälle für Einführung und Hilfe (P34): Ziele der Führung, Lage der Erklärkarte, Tastenkürzel gegen den Code, gemerkter Stand,
// „Erste Schritte“, Beispielwelt. Aufruf: `npm run pruefen:hilfe`.
import fs from 'node:fs';
import path from 'node:path';

const wurzel = path.dirname(import.meta.dirname);
const lies = (p) => fs.readFileSync(path.join(wurzel, p), 'utf8');
const quellen = fs.readdirSync(path.join(wurzel, 'src'), { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => [f.replaceAll('\\', '/'), lies('src/' + f)]);

let fehler = 0;
let anzahl = 0;
const ok = (b, text, mehr) => {
  anzahl++;
  if (!b) fehler++;
  console.log((b ? 'OK   ' : 'FEHL ') + text + (b || mehr === undefined ? '' : `\n       ${JSON.stringify(mehr)}`));
};

const { SCHRITTE, geltenderSchritt, lageNeben, KUERZEL, kuerzelFuer } = await import('../src/fuehrung.ts');
const { ausloeserFinden } = await import('../src/schreiben.ts');

// ---------- 1. Schritte und ihre Ziele ----------
const ziele = Object.values(SCHRITTE).flat().flatMap((s) => s.ziele.map((z) => z.ziel));
const alles = quellen.map(([, t]) => t).join('\n');
// Als Attribut (auch bedingt) oder als Feld `hilfe` eines mobilen Reiters
const imCode = (z) => new RegExp(`data-hilfe=(?:"${z}"|\\{[^}\\n]*'${z}')|\\bhilfe: (?:\\w+ \\? )?'${z}'`).test(alles);
ok(ziele.every(imCode), 'Jedes Ziel der Führung gibt es in der Oberfläche', ziele.filter((z) => !imCode(z)));
const genutzt = [...alles.matchAll(/data-hilfe="([\w-]+)"/g)].map((m) => m[1]);
ok(genutzt.every((z) => ziele.includes(z)), 'Keine verwaisten Ziele im Code', genutzt.filter((z) => !ziele.includes(z)));
ok(SCHRITTE.leitung.length >= 6 && SCHRITTE.leitung.length <= 8, 'Spielleitung: 6 bis 8 Schritte');
ok(SCHRITTE.spieler.length >= 3 && SCHRITTE.spieler.length <= 5, 'Spieler: 3 bis 5 Schritte');
for (const [rolle, liste] of Object.entries(SCHRITTE)) {
  ok(new Set(liste.map((s) => s.id)).size === liste.length, `${rolle}: Kennungen eindeutig`);
  const texte = liste.flatMap((s) => [s.text, s.finger, ...s.ziele.map((z) => z.text)]).filter(Boolean);
  const zuLang = texte.filter((t) => t.length > 170 || (t.match(/[.!?](\s|$)/g) ?? []).length > 3);
  ok(!zuLang.length, `${rolle}: Texte bleiben kurz`, zuLang);
}
{
  const l = SCHRITTE.leitung;
  const ids = l.map((s) => s.id);
  ok(geltenderSchritt(l, ids, 'suchen') === 'suchen', 'Gemerkter Schritt gilt, wenn er da ist');
  ok(geltenderSchritt(l, ids.filter((x) => x !== 'suchen'), 'suchen') === 'werkzeuge', 'Fehlt er, kommt der nächste');
  ok(geltenderSchritt(l, ['welt', 'karten'], 'hilfe') === 'karten', 'Fehlen alle späteren, gilt der letzte davor');
  ok(geltenderSchritt(l, [], 'welt') === undefined, 'Ohne sichtbares Ziel wird nichts hervorgehoben');
  ok(geltenderSchritt(l, ids, 'gibtsnicht') === 'welt', 'Unbekannter Schritt: von vorn');
}

// ---------- 2. Lage der Erklärkarte ----------
{
  let draussen = 0;
  let verdeckt = 0;
  let faelle = 0;
  for (const [b, h, kb] of [[375, 667, 340], [375, 812, 340], [812, 375, 340], [768, 1024, 340], [1366, 768, 340], [1920, 1080, 340]])
    for (const kh of [170, 230, 280])
      for (let x = 0; x < b; x += 41)
        for (let y = 0; y < h; y += 37)
          for (const [zb, zh] of [[40, 40], [160, 44], [b - 40, 200], [b, h]]) {
            const z = { x, y, b: Math.min(zb, b - x), h: Math.min(zh, h - y) };
            const p = lageNeben(z, { b: kb, h: kh }, { b, h });
            faelle++;
            if (p.x < 0 || p.y < 0 || p.x + kb > b || p.y + kh > h) draussen++;
            const ueber = p.x < z.x + z.b && p.x + kb > z.x && p.y < z.y + z.h && p.y + kh > z.y;
            const platz = z.y + z.h + 22 + kh <= h || z.y - 22 - kh >= 0 || z.x + z.b + 22 + kb <= b || z.x - 22 - kb >= 0;
            if (ueber && platz) verdeckt++;
          }
  ok(!draussen, `Erklärkarte immer ganz im Fenster (${faelle} Lagen)`, draussen);
  ok(!verdeckt, 'Erklärkarte verdeckt ihr Ziel nie, wenn daneben Platz ist', verdeckt);
}

// ---------- 3. Tastenkürzel gegen den Code ----------
{
  const K = 'src/components/';
  const taste = (k) => new RegExp(`(?:e\\.)?key === '${k}'`);
  const strg = (k) => new RegExp(`(?:strg|metaKey\\)?) && (?:e\\.key\\.toLowerCase\\(\\)|key) === '${k}'`);
  const kurz = (k) => new RegExp(`[{,] ?${k}: (?:'|\\()`);
  const app = { N: ['src/App.tsx', taste('n')], E: ['src/App.tsx', taste('e')], F2: ['src/App.tsx', taste('F2')], Entf: ['src/App.tsx', taste('Delete')] };
  const gemeinsam = { Entf: taste('Delete'), Esc: taste('Escape'), 'Strg+Z': strg('z'), 'Strg+Y': strg('y'), 'Strg+D': strg('d') };
  const CODE = {
    leer: app,
    card: app,
    bearbeiten: { 'Strg+S': [K + 'CardEditor.tsx', strg('s')], Esc: [K + 'CardEditor.tsx', taste('Escape')], '@': () => ausloeserFinden('Bei @', 5)?.art === 'karte', '/': () => ausloeserFinden('/', 1)?.art === 'block' },
    beziehungsbaum: { datei: 'Beziehungsbaum', ...gemeinsam, V: kurz('v'), H: kurz('h'), P: kurz('p'), C: kurz('c') },
    zeitstrahl: { datei: 'Zeitstrahl', ...gemeinsam, V: kurz('v'), H: kurz('h') },
    bildkarte: { datei: 'Bildkarte', ...gemeinsam, V: kurz('v'), H: kurz('h'), P: kurz('p'), Z: kurz('z'), Enter: /'Enter' && werkzeug === 'zone'/ },
    leinwand: { datei: 'Leinwand', ...gemeinsam, tabelle: true, I: taste('i'), K: taste('k') },
    notizen: { datei: 'Notizen', 'Strg+Enter': /'Enter' && \(e\.ctrlKey/ },
    kartenmaler: { datei: 'Kartenmaler', ...gemeinsam, tabelle: true, '[ / ]': /'\[' \|\| e\.key === '\]'/ },
    gefechtskarte: { datei: 'Gefechtskarte', ...gemeinsam, ...Object.fromEntries([...'VHMFWBR'].map((t) => [t, taste(t)])), '+ / -': /=== '\+'[^]*=== '-'/, 'Bild↑ / Bild↓': /'PageUp' \|\| e\.key === 'PageDown'/ },
    graph: { Esc: [K + 'WeltGraph.tsx', /'Escape' && fokus/], N: app.N },
    tischGefecht: { datei: 'Gefechtskarte', 'Bild↑ / Bild↓': /'PageUp' \|\| e\.key === 'PageDown'/, Leertaste: /=== ' '\) wegpunktSetzen/, Esc: /'Escape'\) setLineal\(null\)/ },
    tischBuch: { datei: 'Rueckblicke', '→ / ←': /'ArrowRight'[^]*'ArrowLeft'/ },
  };
  const falsch = [];
  for (const [ansicht, { liste }] of Object.entries(KUERZEL)) {
    const c = CODE[ansicht];
    if (!c) {
      falsch.push(`${ansicht}: nicht geprüft`);
      continue;
    }
    const text = c.datei ? lies(`${K}${c.datei}.tsx`) : '';
    const tabelle = c.tabelle ? [...text.matchAll(/taste: '(\w)'/g)].map((m) => m[1].toUpperCase()) : [];
    for (const { tasten } of liste) {
      const m = c[tasten];
      const da = tabelle.includes(tasten) || (Array.isArray(m) ? m[1].test(lies(m[0])) : m instanceof RegExp ? m.test(text) : !!m?.());
      if (!da) falsch.push(`${ansicht}: ${tasten}`);
    }
    for (const t of tabelle) if (!liste.some((k) => k.tasten === t)) falsch.push(`${ansicht}: ${t} fehlt in der Hilfe`);
    if (new Set(liste.map((k) => k.tasten)).size !== liste.length) falsch.push(`${ansicht}: doppelt`);
  }
  ok(!falsch.length, 'Jedes Kürzel der Hilfe steht im Code, die Werkzeugtasten sind vollständig', falsch);
  const arten = [...lies('src/types.ts').matchAll(/^ {2}(\w+): \{ label: '[^']+', icon: '[^']+' \},$/gm)].map((m) => m[1]);
  ok(arten.includes('kartenmaler') && ['beziehungsbaum', 'zeitstrahl', 'bildkarte', 'leinwand', 'notizen', 'kartenmaler', 'gefechtskarte'].every((a) => KUERZEL[a]), 'Werkzeuge mit Kürzeln haben eine Liste');
  ok(kuerzelFuer('gibtsnicht').hier === null && kuerzelFuer('leer').ueberall[0].tasten === 'Strg+K' && /toLowerCase\(\) !== 'k'/.test(lies('src/befehle.ts')), 'Überall gilt Strg+K, unbekannte Ansicht ohne eigene Liste');
}

// ---------- 4. Gemerkter Stand ----------
const speicher = new Map();
let gesperrt = true;
globalThis.localStorage = {
  getItem: (k) => {
    if (gesperrt) throw new Error('gesperrt');
    return speicher.get(k) ?? null;
  },
  setItem: (k, v) => {
    if (gesperrt) throw new Error('gesperrt');
    speicher.set(k, v);
  },
};
globalThis.window = new EventTarget();
const h = await import('../src/hilfe.ts');
{
  const leer = JSON.stringify(h.standAus(null));
  ok(['', '{', 'null', '3', '[]', '"x"', '{"leitung":5,"listen":"x"}', '{"listen":{"A":1}}'].every((r) => JSON.stringify(h.standAus(r)) === leer), 'Beschädigter Stand zählt wie „noch nichts gesehen“');
  ok(h.hilfeStand().leitung === undefined, 'Gesperrter Speicher: Lesen ohne Fehler');
  h.hilfeMerken({ leitung: h.FERTIG });
  h.listeMerken('w1', 'aus');
  ok(h.hilfeStand().leitung === h.FERTIG && h.hilfeStand().listen.w1 === 'aus', 'Gesperrter Speicher: Stand gilt bis zum Neuladen');
  gesperrt = false;
  h.hilfeMerken({ spieler: 'figur' });
  const s = h.standAus(speicher.get('yggdrasil:hilfe'));
  ok(s.leitung === h.FERTIG && s.spieler === 'figur' && s.listen.w1 === 'aus', 'Rollen und Listen überschreiben sich nicht', s);
  const belegt = quellen.filter(([, t]) => t.includes("'yggdrasil:hilfe'")).map(([f]) => f);
  ok(belegt.join() === 'hilfe.ts' && lies('server/datenliste.mjs').includes('yggdrasil:hilfe:'), 'Gespeichert nur an einer Stelle, in der Datenliste eingetragen', belegt);
}

// ---------- 5. Erste Schritte ----------
{
  const c = { meta: { titel: 'A' } };
  const f = (cards, dokumente, v, s) => Object.values(h.fortschritt({ cards, dokumente }, v, s)).map(Number).join('');
  ok(f([], [], false, 0) === '0000', 'Leere Welt: nichts abgehakt');
  ok(f([c], [{ art: 'notizen' }], false, 0) === '1000', 'Karte zählt, Notizen sind keine Landkarte');
  ok(f([c], [{ art: 'bildkarte' }], true, 0) === '1110' && f([c], [{ art: 'kartenmaler' }], true, 2) === '1111', 'Link, Landkarte und Spieler zählen');
  ok(f([], [], false, 1) === '0001', 'Reihenfolge ist egal');
}

// ---------- 6. Beispielwelt ----------
{
  const b = await import('../src/beispielwelt.ts');
  const karten = b.beispielKarten('Orte/insel-grauklipp');
  const titel = karten.map((k) => k.meta.titel);
  const links = karten.flatMap((k) => [...k.text.matchAll(/\[\[([^\]|]+)/g)].map((m) => m[1]));
  const daten = b.beispielKarte();
  const pins = daten.pins.map((p) => p.karte);
  ok([...links, ...pins].every((l) => titel.includes(l)), 'Alle Links und Pins führen zu vorhandenen Karten', [...links, ...pins].filter((l) => !titel.includes(l)));
  ok(karten.some((k) => k.meta.verborgen) && karten.some((k) => /^## .*\(GM\)$/m.test(k.text)), 'Zeigt verborgene Karte und GM-Abschnitt');
  ok(karten.length <= 6 && JSON.stringify([karten, daten]).length < 20000, 'Bleibt klein', JSON.stringify([karten, daten]).length);
  ok(h.istBeispielwelt(h.BEISPIEL_NAME, { cards: karten }) && !h.istBeispielwelt('Meine Welt', { cards: karten }) && !h.istBeispielwelt(h.BEISPIEL_NAME, { cards: [] }), 'Erkannt an Name und Kennzeichen zusammen');
  const lauf = async (kaputt) => {
    const rufe = [];
    const wege = {
      weltAnlegen: async (name) => (rufe.push('welt'), { id: 'w', name }),
      dokumentSpeichern: async () => (rufe.push('dok'), { id: 'd' }),
      speichern: async () => {
        rufe.push('karte');
        if (kaputt && rufe.length === 5) throw new Error('voll');
      },
      weltLoeschen: async (id, name) => rufe.push(`weg ${id} ${name}`),
    };
    return [await b.beispielweltAnlegen(wege).catch((e) => e.message), rufe];
  };
  const [gut, rufe] = await lauf(false);
  ok(gut === 'w' && rufe.join() === ['welt', 'dok', ...karten.map(() => 'karte')].join(), 'Anlegen über die üblichen Wege', rufe);
  const [schlecht, danach] = await lauf(true);
  ok(schlecht === 'voll' && danach.at(-1) === `weg w ${h.BEISPIEL_NAME}`, 'Misslingt es unterwegs, bleibt keine halbe Welt zurück', danach);
}

console.log(`\n${anzahl - fehler} von ${anzahl} Prüfungen bestanden`);
process.exit(fehler ? 1 : 0);
