// Bestiarium und Zauber (P8): aus Bibliothekseinträgen werden 5e-Wertblöcke, Gegner-Marker, Karten (Homebrew-Kopien)
// und Zauber-Zeilen für den 5e-Bogen. Nur Browser; die Daten selbst lädt index.ts nach.
import type { Meta } from '../types';
import type { Wertblock, Zauber } from '../dnd5e';
import { neueId } from '../dnd5e';
import type { BibMonster, BibZauber, Groesse, MonsterEintrag } from './typen';
import { ATTR_LANG, GROESSEN, SCHADENSARTEN, ZAUBER_KLASSEN, zauberArt } from './index';
import { QUELLE_KURZ } from './gegenstandKarte.mjs';

/** Ordner für Wertblöcke und Karten aus dem Bestiarium bzw. für Zauberkarten */
export const ORDNER_BESTIARIUM = 'Bestiarium';
export const ORDNER_ZAUBER = 'Zauber';

/** Schlüssel der Eigenschaft „Bibliothek“ (bzw. `wertblock.bibliothek`); beginnt mit „srd“ → Quellenangabe im Fuß */
export const monsterSchluessel = (id: string) => `srd:monster:${id}`;
export const zauberSchluessel = (id: string) => `srd:zauber:${id}`;

/** HG als Zahl für Sortierung und Filter („1/4“ → 0,25) */
export function hgWert(hg: string): number {
  const b = /^(\d+)\/(\d+)$/.exec(hg.trim());
  return b ? Number(b[1]) / Number(b[2]) : Number(hg) || 0;
}

// ---------- Monster → Wertblock ----------

const mitIds = (l: MonsterEintrag[]) => l.map((e) => ({ id: neueId(), name: e.name, text: e.text, ...(e.angriff ? { angriff: e.angriff } : {}) }));

/** Daten eines 5e-Wertblock-Dokuments (Form von `wertblock()` in dnd5e.ts) */
export function wertblockAusMonster(m: BibMonster, karte = ''): Wertblock {
  const beschreibung = [
    m.ausruestung ? `**Ausrüstung:** ${m.ausruestung}` : '',
    m.text.trim(),
    `*Quelle: ${QUELLE_KURZ}, eigene Übersetzung – „${m.en}“.*`,
  ]
    .filter(Boolean)
    .join('\n\n');
  return {
    karte,
    name: m.name,
    groesse: m.groesse,
    kreaturtyp: m.kreaturtyp,
    gesinnung: m.gesinnung,
    rk: m.rk,
    rkText: m.rkText,
    tpFormel: m.tpFormel,
    tp: m.tp,
    bewegung: m.bewegung,
    initiative: m.initiative,
    attribute: { ...m.attribute },
    rettungswuerfe: [...m.rettungswuerfe],
    fertigkeiten: { ...m.fertigkeiten },
    anfaelligkeiten: m.anfaelligkeiten,
    resistenzen: m.resistenzen,
    immunitaeten: m.immunitaeten,
    zustandsimmunitaeten: m.zustandsimmunitaeten,
    sinne: m.sinne,
    sprachen: m.sprachen,
    hg: m.hg,
    merkmale: mitIds(m.merkmale),
    aktionen: mitIds(m.aktionen),
    bonusaktionen: mitIds(m.bonusaktionen),
    reaktionen: mitIds(m.reaktionen),
    legendaerAnzahl: m.legendaerAnzahl ?? 3,
    legendaerText: m.legendaerText ?? '',
    legendaer: mitIds(m.legendaer),
    beschreibung,
    bibliothek: monsterSchluessel(m.id),
  };
}

const GROESSEN_FOLGE: Groesse[] = ['winzig', 'klein', 'mittelgross', 'gross', 'riesig', 'gigantisch'];

/** Gegner-Marker passend zur größten Größe des Monsters: Stempel-Art und Faktor */
export function gegnerMarkerFuer(m: Pick<BibMonster, 'groessen'>): { art: string; skala: number } {
  const g = Math.max(...m.groessen.map((x) => GROESSEN_FOLGE.indexOf(x)));
  if (g >= 5) return { art: 'gegner-riesig', skala: 1.4 };
  if (g === 4) return { art: 'gegner-riesig', skala: 1 };
  if (g === 3) return { art: 'gegner-gross', skala: 1 };
  if (g === 0) return { art: 'gegner', skala: 0.75 };
  return { art: 'gegner', skala: 1 };
}

/** Homebrew-Kopie eines Monsters: Karte mit eingebettetem Wertblock (`wertblockId`) */
export function monsterKarte(m: BibMonster, wertblockId: string): { meta: Meta; text: string } {
  return {
    meta: {
      titel: m.name,
      typ: 'spezies',
      untertyp: m.tier ? 'Kreatur' : 'Monster',
      aliase: [m.en],
      tags: ['Bibliothek', 'Homebrew'],
      eigenschaften: [
        { name: 'Herausforderungsgrad', art: 'text', wert: m.hg },
        { name: 'Größe', art: 'text', wert: m.groesse },
        { name: 'Kreaturtyp', art: 'text', wert: m.kreaturtyp },
        { name: 'Bibliothek', art: 'text', wert: monsterSchluessel(m.id) },
      ],
    },
    text: [
      '## Wertblock',
      `{{dok:${wertblockId}}}`,
      '## Beschreibung',
      '',
      `*Kopie aus dem Bestiarium (${QUELLE_KURZ}, eigene Übersetzung – „${m.en}“). Wertblock und Text sind frei bearbeitbar.*`,
    ].join('\n\n'),
  };
}

// ---------- Zauber ----------

export function reichweiteText(z: Pick<BibZauber, 'reichweite'>): string {
  const r = z.reichweite;
  switch (r.art) {
    case 'ft':
      return `${r.ft} ft`;
    case 'selbst':
      return 'Selbst';
    case 'beruehrung':
      return 'Berührung';
    case 'sicht':
      return 'Sicht';
    case 'unbegrenzt':
      return 'Unbegrenzt';
    case 'meilen':
      return `${r.meilen} ${r.meilen === 1 ? 'Meile' : 'Meilen'}`;
    default:
      return 'Speziell';
  }
}

const FORM_NAME = { kegel: 'Kegel', kugel: 'Kugel', linie: 'Linie', wuerfel: 'Würfel', zylinder: 'Zylinder', ausstrahlung: 'Ausstrahlung' } as const;

export function flaecheText(z: Pick<BibZauber, 'flaeche'>): string {
  const f = z.flaeche;
  if (!f) return '';
  const masse =
    f.form === 'linie'
      ? `${f.groesse} × ${f.breite ?? 5} ft`
      : f.form === 'zylinder'
        ? `r ${f.groesse} ft, h ${f.hoehe ?? f.groesse} ft`
        : f.form === 'kugel' || f.form === 'ausstrahlung'
          ? `r ${f.groesse} ft`
          : `${f.groesse} ft`;
  return `${FORM_NAME[f.form]} ${masse}`;
}

export function komponentenText(z: Pick<BibZauber, 'komponenten'>): string {
  const k = z.komponenten;
  return [k.v && 'V', k.g && 'G', k.m && `M (${k.m})`].filter(Boolean).join(', ');
}

export function schadenText(z: Pick<BibZauber, 'schaden'>): string {
  const s = z.schaden ?? [];
  if (!s.length) return '';
  // Wahlweise Arten mit gleichem Würfel (Chromatische Kugel) zusammenfassen
  if (s.length > 2 && s.every((x) => x.wuerfel === s[0].wuerfel)) return `${s[0].wuerfel} (${s.map((x) => SCHADENSARTEN[x.art]).join('/')})`;
  return s.map((x) => `${x.wuerfel} ${SCHADENSARTEN[x.art]}`).join(' + ');
}

/** Knappe Zeile für den 5e-Bogen und Listen: „Aktion · 150 ft · Kugel r 20 ft · RW GE · 8W6 Feuer · K“ */
export function zauberKurz(z: BibZauber): string {
  return [
    z.zeit.split(',')[0],
    reichweiteText(z),
    flaecheText(z),
    z.ziele && z.ziele > 1 ? `${z.ziele} Ziele` : '',
    z.angriff ? (z.angriff === 'nah' ? 'Nahkampf-Zauberangriff' : 'Fernkampf-Zauberangriff') : '',
    z.rettungswurf ? `RW ${ATTR_LANG[z.rettungswurf].slice(0, 2).toUpperCase()}` : '',
    schadenText(z),
    z.heilung ? `Heilung ${z.heilung}` : '',
    z.konzentration ? 'Konzentration' : '',
    z.ritual ? 'Ritual' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Zauber-Eintrag für den 5e-Bogen (mit Verweis auf die Bibliothek für P15) */
export function bogenZauber(z: BibZauber): Zauber {
  return { id: neueId(), grad: z.grad, name: z.name, vorbereitet: false, notiz: zauberKurz(z), bibliothek: z.id };
}

/** Werte eines Zaubers als Tabelle (Vorschau und Karte) */
export function zauberWerte(z: BibZauber): [string, string][] {
  const w: [string, string][] = [
    ['Grad', z.grad === 0 ? 'Zaubertrick' : String(z.grad)],
    ['Schule', zauberArt(z)],
    ['Zeitaufwand', z.zeit + (z.ritual ? ' oder Ritual' : '')],
    ['Reichweite', reichweiteText(z)],
  ];
  if (z.flaeche) w.push(['Fläche', flaecheText(z) + (z.flaeche.ursprung === 'selbst' ? ' (ab dir)' : '')]);
  if (z.ziele) w.push(['Ziele', String(z.ziele)]);
  if (z.angriff) w.push(['Angriff', z.angriff === 'nah' ? 'Nahkampf-Zauberangriff' : 'Fernkampf-Zauberangriff']);
  if (z.rettungswurf) w.push(['Rettungswurf', ATTR_LANG[z.rettungswurf]]);
  if (z.schaden?.length) w.push(['Schaden', schadenText(z)]);
  if (z.heilung) w.push(['Heilung', z.heilung]);
  w.push(['Komponenten', komponentenText(z)]);
  w.push(['Wirkungsdauer', (z.konzentration ? 'Konzentration, ' : '') + z.dauer]);
  w.push(['Klassen', z.klassen.map((k) => ZAUBER_KLASSEN[k]).join(', ')]);
  return w;
}

/** Homebrew-Kopie eines Zaubers als Karte (Typ Überlieferung, Untertyp „Zauber“) */
export function zauberKarte(z: BibZauber): { meta: Meta; text: string } {
  const eig = zauberWerte(z).map(([name, wert]) => ({ name, art: 'text' as const, wert }));
  eig.push({ name: 'Bibliothek', art: 'text', wert: zauberSchluessel(z.id) });
  return {
    meta: { titel: z.name, typ: 'ueberlieferung', untertyp: 'Zauber', aliase: [z.en], tags: ['Bibliothek', 'Homebrew', 'Zauber'], eigenschaften: eig },
    text: ['## Beschreibung', z.text.trim(), `*Quelle: ${QUELLE_KURZ}, eigene Übersetzung – „${z.en}“.*`].join('\n\n'),
  };
}

export { GROESSEN };
