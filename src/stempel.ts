// Eigene, handgezeichnete SVG-Stempel für die Gefechtskarte (N7), nach Gruppen sortiert.
// Jeder Stempel ist SVG-Markup um den Mittelpunkt (0, 0); 100 Einheiten = 1 Feld = 5 ft.
// Leicht unregelmäßige Linien und runde Strichenden geben den Federzeichnungs-Eindruck,
// kräftige Umrisse halten die Stempel auch klein am Spieltisch lesbar.

export type StempelGruppe = 'wand' | 'tuer' | 'tisch' | 'stuhl' | 'kiste' | 'fass' | 'gegner' | 'blut';

export interface StempelOptionen {
  /** Füllfarbe (Gegner-Marker) */
  farbe?: string;
  /** Tür offen */
  offen?: boolean;
  /** Gegner-Marker mit Nummer in der Scheibe: Krallen-Zeichen weglassen, damit die Nummer lesbar bleibt */
  beschriftet?: boolean;
}

export interface StempelArt {
  id: string;
  name: string;
  gruppe: StempelGruppe;
  /** Grundgröße in Feldern (vor dem Skalieren), für Auswahlrahmen und Palette */
  b: number;
  h: number;
  /** Wohin der Stempel beim Einrasten springt: Feldmitte oder Feldkante (Wände, Türen) */
  einrasten: 'mitte' | 'kante';
  /** Für die Sicht der Spielfiguren (N10): versperrt die Sicht (Tür nur geschlossen) */
  blockiert?: 'wand' | 'tuer';
  /** Ebene, auf der neue Stempel landen */
  ebene: 'boden' | 'einrichtung' | 'gegner';
  svg: (o: StempelOptionen) => string;
}

export const GRUPPEN: { id: StempelGruppe; name: string }[] = [
  { id: 'wand', name: 'Wände' },
  { id: 'tuer', name: 'Türen' },
  { id: 'tisch', name: 'Tische' },
  { id: 'stuhl', name: 'Stühle & Bänke' },
  { id: 'kiste', name: 'Kisten & Truhen' },
  { id: 'fass', name: 'Fässer' },
  { id: 'gegner', name: 'Gegner-Marker' },
  { id: 'blut', name: 'Blutflecken' },
];

/** Tinte für Umrisse */
export const TINTE = '#2e261f';
const T = TINTE;
const strich = (w: number) => `stroke="${T}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;

export const GEGNER_FARBEN = ['#b23a2e', '#7a3fa0', '#2f6f9e', '#3f7a3a', '#c07a1c', '#4b4b4b'];

// Kantenlänge eines Feldes = Feldbreite / √3 ≈ 58 Einheiten; Wände sind etwas länger, damit Ecken schließen.
const KANTE = 62;
const k2 = KANTE / 2;

const steinwand = () => `
<path d="M${-k2},-8 L-14,-9.2 L3,-7.6 L17,-8.8 L${k2},-7.4 L${k2 + 0.6},7.8 L15,8.6 L-2,7.2 L-17,8.4 L${-k2 - 0.5},7.6 Z" fill="#9a9184" ${strich(2.6)}/>
<path d="M-17,-8.6 L-18,7.8 M2,-7.6 L1,7.4 M18,-8.6 L19,8.2 M${-k2 + 3},0.5 L-18,-0.4 M-17,0.6 L1,1 M2,-0.5 L18,0 M19,0.8 L${k2 - 3},0" fill="none" stroke="${T}" stroke-width="1.3" stroke-linecap="round"/>
<path d="M-26,-4 l4,-1 M-8,4 l5,0.6 M8,-4.5 l4,0.4 M24,4 l3,-0.6" stroke="#ffffff55" stroke-width="1.6" stroke-linecap="round"/>`;

const holzwand = () => `
<path d="M${-k2},-6.5 L${k2},-7.2 L${k2 + 0.4},6.6 L${-k2 - 0.3},7 Z" fill="#a8774a" ${strich(2.4)}/>
<path d="M${-k2 + 2},-0.3 L${k2 - 2},0.2 M-20,-6.8 L-21,6.8 M1,-7 L0,6.8 M21,-7.1 L22,6.7" fill="none" stroke="${T}" stroke-width="1.1" stroke-linecap="round"/>
<circle cx="-25" cy="-3.4" r="1.2" fill="${T}"/><circle cx="-6" cy="3.4" r="1.2" fill="${T}"/><circle cx="12" cy="-3.6" r="1.2" fill="${T}"/>`;

const hoehlenwand = () => `
<path d="M${-k2 - 2},-6 C-20,-13 -8,-5 2,-11 C12,-15 22,-6 ${k2 + 2},-9 L${k2 + 1},8 C20,12 10,5 -1,10 C-12,14 -22,6 ${-k2 - 1},9 Z" fill="#6f665c" ${strich(2.6)}/>
<path d="M-20,-2 c4,-2 7,1 10,-1 M6,1 c4,-3 8,0 12,-2 M-6,6 l4,-1" fill="none" stroke="${T}" stroke-width="1.2" stroke-linecap="round"/>`;

const tuerRahmen = () => `
<rect x="${-k2}" y="-8" width="9" height="16" rx="1.5" fill="#9a9184" ${strich(2.2)}/>
<rect x="${k2 - 9}" y="-8" width="9" height="16" rx="1.5" fill="#9a9184" ${strich(2.2)}/>`;

const holztuer = ({ offen }: StempelOptionen) =>
  tuerRahmen() +
  (offen
    ? `<path d="M${k2 - 9},0 A${KANTE - 18} ${KANTE - 18} 0 0 0 ${-k2 + 9},${-KANTE + 18}" fill="none" stroke="${T}" stroke-width="1.2" stroke-dasharray="3 3"/>
<path d="M${-k2 + 9},4 L${-k2 + 14},4.5 L${-k2 + 14.5},${-KANTE + 18} L${-k2 + 9.5},${-KANTE + 18.5} Z" fill="#b5834f" ${strich(2)}/>`
    : `<path d="M${-k2 + 9},-5 L${k2 - 9},-5.4 L${k2 - 9},5.2 L${-k2 + 9},5 Z" fill="#b5834f" ${strich(2.2)}/>
<path d="M-8,-5 L-8.5,5 M5,-5.3 L5.4,5.1" stroke="${T}" stroke-width="1" stroke-linecap="round"/>
<circle cx="13" cy="0" r="1.8" fill="${T}"/>`);

const gittertuer = ({ offen }: StempelOptionen) =>
  tuerRahmen() +
  (offen
    ? `<path d="M${-k2 + 9},3 L${-k2 + 11},${-KANTE + 22} M${-k2 + 13},3 L${-k2 + 15},${-KANTE + 22}" stroke="${T}" stroke-width="2" stroke-linecap="round"/>
<path d="M${-k2 + 9},-6 L${-k2 + 15},-6 M${-k2 + 9},-18 L${-k2 + 15},-18 M${-k2 + 10},-30 L${-k2 + 15},-30" stroke="${T}" stroke-width="1.4" stroke-linecap="round"/>`
    : `<path d="M${-k2 + 9},-3 L${k2 - 9},-3.3 M${-k2 + 9},3 L${k2 - 9},3.2" stroke="${T}" stroke-width="2" stroke-linecap="round"/>
<path d="M-12,-5 L-12,5 M-4,-5 L-4,5 M4,-5 L4,5 M12,-5 L12,5" stroke="${T}" stroke-width="1.6" stroke-linecap="round"/>`);

const geheimtuer = ({ offen }: StempelOptionen) =>
  steinwand() +
  (offen
    ? `<path d="M-14,-9 L14,-9 L14,9 L-14,9 Z" fill="#e9dfcc" ${strich(1.6)} stroke-dasharray="3 2"/>`
    : '') +
  `<text x="0" y="5.5" text-anchor="middle" font-family="Georgia, serif" font-weight="700" font-size="16" fill="${offen ? T : '#f4ead4'}" stroke="${offen ? 'none' : T}" stroke-width="0.6">G</text>`;

const runderTisch = () => `
<path d="M0,-40 C23,-41 41,-23 40,1 C41,23 22,41 -1,40 C-24,41 -41,22 -40,-1 C-41,-23 -23,-40 0,-40 Z" fill="#b98a55" ${strich(2.6)}/>
<path d="M-24,-20 C-14,-27 -2,-29 10,-26 M-30,4 C-26,18 -12,28 4,29 M18,-12 C24,-4 26,6 22,14" fill="none" stroke="#6e4a26" stroke-width="1.3" stroke-linecap="round"/>
<circle cx="0" cy="0" r="3" fill="none" stroke="#6e4a26" stroke-width="1.2"/>`;

const langerTisch = () => `
<path d="M-84,-31 L-30,-32.5 L30,-31 L84,-32 L85,31 L28,32.5 L-30,31 L-85,32 Z" fill="#b98a55" ${strich(2.6)}/>
<path d="M-82,-10 L82,-11 M-82,11 L82,10.5" stroke="${T}" stroke-width="1.2" stroke-linecap="round"/>
<path d="M-60,-24 c10,-3 20,2 30,-1 M10,-21 c12,2 22,-2 34,0 M-50,20 c14,2 24,-3 38,0 M30,19 c8,-2 16,1 24,0" fill="none" stroke="#6e4a26" stroke-width="1.1" stroke-linecap="round"/>`;

const stuhl = () => `
<path d="M-17,-14 L17,-15 L18,18 L-18,17 Z" fill="#a8774a" ${strich(2.3)}/>
<path d="M-20,-24 L20,-25 L21,-15 L-20,-14 Z" fill="#8a5d33" ${strich(2.3)}/>
<path d="M-10,-4 L10,-4.5 M-9,6 L9,6" stroke="#5a3a1c" stroke-width="1" stroke-linecap="round"/>`;

const hocker = () => `
<path d="M0,-17 C10,-18 18,-10 17,0 C18,10 10,18 0,17 C-10,18 -18,10 -17,0 C-18,-10 -10,-17 0,-17 Z" fill="#a8774a" ${strich(2.3)}/>
<path d="M-8,-6 C-3,-10 4,-10 8,-6" fill="none" stroke="#5a3a1c" stroke-width="1.1" stroke-linecap="round"/>`;

const bank = () => `
<path d="M-70,-12 L70,-13 L71,12 L-71,13 Z" fill="#a8774a" ${strich(2.4)}/>
<path d="M-68,0 L68,-0.5 M-40,-12 L-40.5,12.5 M30,-12.6 L30.5,12" stroke="#5a3a1c" stroke-width="1.1" stroke-linecap="round"/>`;

const kiste = () => `
<path d="M-34,-33 L33,-34 L34,33 L-33,34 Z" fill="#c39a63" ${strich(2.6)}/>
<path d="M-28,-28 L28,-29 L29,28 L-28,29 Z" fill="none" stroke="${T}" stroke-width="1.4"/>
<path d="M-27,-27 L28,28 M28,-28 L-27,28" stroke="${T}" stroke-width="2" stroke-linecap="round"/>
<circle cx="-30.5" cy="-30.5" r="1.4" fill="${T}"/><circle cx="30.5" cy="-31" r="1.4" fill="${T}"/><circle cx="31" cy="30.5" r="1.4" fill="${T}"/><circle cx="-30.5" cy="31" r="1.4" fill="${T}"/>`;

const truhe = () => `
<path d="M-40,-24 L40,-25 L41,24 L-40,25 Z" fill="#8f5f33" ${strich(2.6)}/>
<path d="M-40,-8 C-15,-12 15,-12 40,-9" fill="none" stroke="${T}" stroke-width="1.4"/>
<path d="M-26,-24.5 L-26,24.5 M26,-24.8 L26.4,24.2" stroke="#c9a54a" stroke-width="4"/>
<path d="M-26,-24.5 L-26,24.5 M26,-24.8 L26.4,24.2" stroke="${T}" stroke-width="0.9" stroke-dasharray="1 5"/>
<rect x="-5" y="-12" width="10" height="9" rx="1.5" fill="#c9a54a" ${strich(1.4)}/>`;

const fass = () => `
<path d="M0,-34 C19,-35 35,-19 34,0 C35,19 19,35 0,34 C-19,35 -35,19 -34,0 C-35,-19 -19,-34 0,-34 Z" fill="#a8743f" ${strich(2.6)}/>
<path d="M0,-27 C15,-28 28,-15 27,0 C28,15 15,28 0,27 C-15,28 -28,15 -27,0 C-28,-15 -15,-27 0,-27 Z" fill="none" stroke="${T}" stroke-width="2.2"/>
<path d="M-16,-21 L-17,21 M-6,-26 L-6,26 M5,-26 L5.5,26 M15,-22 L16,21" stroke="#6a4420" stroke-width="1.1" stroke-linecap="round"/>
<circle cx="0" cy="0" r="4" fill="#6a4420" ${strich(1.2)}/>`;

const fassLiegend = () => `
<path d="M-42,-22 C-30,-28 30,-28 42,-22 C45,-8 45,8 42,22 C30,28 -30,28 -42,22 C-45,8 -45,-8 -42,-22 Z" fill="#a8743f" ${strich(2.6)}/>
<path d="M-28,-26 C-30,-10 -30,10 -28,26 M28,-26 C30,-10 30,10 28,26" fill="none" stroke="${T}" stroke-width="2.4"/>
<path d="M-43,-8 C-15,-11 15,-11 43,-8 M-43,8 C-15,11 15,11 43,8" fill="none" stroke="#6a4420" stroke-width="1.1"/>`;

/** Gegner-Marker: Scheibe in Farbe mit Krallen-Zeichen; Nummer/Name zeichnet die Gefechtskarte darüber. */
/** Die Farbe kommt aus dem Dokument und landet in SVG-Text: nur echte Farben, sonst ließe sich damit Schadcode einschleusen (P28) */
const FARBE = /^(#[0-9a-f]{3,8}|[a-z]{3,30}|(rgb|hsl)a?\([\d\s.,%/]{1,40}\))$/i;
export const farbeOder = (farbe: unknown, sonst: string): string => (typeof farbe === 'string' && FARBE.test(farbe) ? farbe : sonst);

const gegner = (r: number) => ({ farbe, beschriftet }: StempelOptionen) => `
<circle cx="0" cy="0" r="${r}" fill="${farbeOder(farbe, GEGNER_FARBEN[0])}" ${strich(Math.max(2.6, r / 14))}/>
<circle cx="0" cy="0" r="${r * 0.8}" fill="none" stroke="#ffffffaa" stroke-width="${Math.max(1.2, r / 28)}" stroke-dasharray="${r / 6} ${r / 10}"/>
${beschriftet ? '' : `<path d="M${-r * 0.32},${-r * 0.55} C${-r * 0.42},${-r * 0.1} ${-r * 0.36},${r * 0.2} ${-r * 0.2},${r * 0.5} M0,${-r * 0.62} C${-r * 0.08},${-r * 0.15} ${-r * 0.05},${r * 0.2} ${r * 0.02},${r * 0.55} M${r * 0.32},${-r * 0.55} C${r * 0.36},${-r * 0.1} ${r * 0.3},${r * 0.2} ${r * 0.2},${r * 0.5}" fill="none" stroke="#ffffffcc" stroke-width="${Math.max(2, r / 9)}" stroke-linecap="round"/>`}`;

const blutfleck = () => `
<path d="M-4,-26 C8,-30 14,-18 22,-20 C32,-22 34,-8 26,-2 C20,3 30,12 22,20 C14,28 4,18 -4,24 C-14,31 -26,22 -24,12 C-22,4 -34,-2 -28,-12 C-22,-22 -14,-22 -4,-26 Z" fill="#8e1b14" fill-opacity="0.82" stroke="#5c0f0a" stroke-width="1.4" stroke-linejoin="round"/>
<path d="M-10,-12 C-4,-16 4,-14 6,-8" fill="none" stroke="#c0453a" stroke-width="2" stroke-linecap="round" stroke-opacity="0.7"/>
<circle cx="34" cy="-16" r="3.4" fill="#8e1b14" fill-opacity="0.85"/><circle cx="38" cy="8" r="2.2" fill="#8e1b14" fill-opacity="0.85"/>
<circle cx="-34" cy="18" r="2.8" fill="#8e1b14" fill-opacity="0.85"/><circle cx="-10" cy="34" r="2" fill="#8e1b14" fill-opacity="0.85"/>`;

const blutspur = () => `
<path d="M-56,6 C-50,0 -44,2 -40,-2 C-36,-6 -30,-2 -32,4 C-34,10 -44,12 -56,6 Z" fill="#8e1b14" fill-opacity="0.8"/>
<path d="M-22,-4 C-16,-10 -8,-6 -6,-2 C-4,4 -14,8 -20,4 Z" fill="#8e1b14" fill-opacity="0.75"/>
<path d="M8,0 C14,-6 20,-4 22,0 C24,6 16,8 10,5 Z" fill="#8e1b14" fill-opacity="0.7"/>
<circle cx="34" cy="-3" r="3" fill="#8e1b14" fill-opacity="0.65"/><circle cx="46" cy="1" r="2.2" fill="#8e1b14" fill-opacity="0.6"/><circle cx="56" cy="-2" r="1.6" fill="#8e1b14" fill-opacity="0.55"/>`;

const spritzer = () => `
<path d="M0,-10 C6,-12 10,-6 9,0 C10,7 4,10 -2,9 C-8,10 -11,4 -9,-2 C-8,-8 -5,-10 0,-10 Z" fill="#8e1b14" fill-opacity="0.85"/>
<path d="M8,-6 L26,-16 M10,4 L30,10 M-6,8 L-16,26 M-8,-6 L-24,-18 M2,-10 L4,-30" stroke="#8e1b14" stroke-opacity="0.8" stroke-width="2.4" stroke-linecap="round"/>
<circle cx="28" cy="-17" r="3" fill="#8e1b14"/><circle cx="32" cy="11" r="2.4" fill="#8e1b14"/><circle cx="-17" cy="28" r="2.8" fill="#8e1b14"/><circle cx="-26" cy="-19" r="2" fill="#8e1b14"/><circle cx="4" cy="-32" r="2.2" fill="#8e1b14"/>`;

/** Alle eingebauten Stempel in Paletten-Reihenfolge */
export const STEMPEL: StempelArt[] = [
  { id: 'wand-stein', name: 'Steinwand', gruppe: 'wand', b: 0.62, h: 0.18, einrasten: 'kante', blockiert: 'wand', ebene: 'einrichtung', svg: steinwand },
  { id: 'wand-holz', name: 'Holzwand', gruppe: 'wand', b: 0.62, h: 0.15, einrasten: 'kante', blockiert: 'wand', ebene: 'einrichtung', svg: holzwand },
  { id: 'wand-fels', name: 'Felswand', gruppe: 'wand', b: 0.66, h: 0.24, einrasten: 'kante', blockiert: 'wand', ebene: 'einrichtung', svg: hoehlenwand },
  { id: 'tuer-holz', name: 'Holztür', gruppe: 'tuer', b: 0.62, h: 0.18, einrasten: 'kante', blockiert: 'tuer', ebene: 'einrichtung', svg: holztuer },
  { id: 'tuer-gitter', name: 'Gittertor', gruppe: 'tuer', b: 0.62, h: 0.18, einrasten: 'kante', blockiert: 'tuer', ebene: 'einrichtung', svg: gittertuer },
  { id: 'tuer-geheim', name: 'Geheimtür', gruppe: 'tuer', b: 0.62, h: 0.18, einrasten: 'kante', blockiert: 'tuer', ebene: 'einrichtung', svg: geheimtuer },
  { id: 'tisch-rund', name: 'Runder Tisch', gruppe: 'tisch', b: 0.82, h: 0.82, einrasten: 'mitte', ebene: 'einrichtung', svg: runderTisch },
  { id: 'tisch-lang', name: 'Langer Tisch', gruppe: 'tisch', b: 1.72, h: 0.66, einrasten: 'mitte', ebene: 'einrichtung', svg: langerTisch },
  { id: 'stuhl', name: 'Stuhl', gruppe: 'stuhl', b: 0.42, h: 0.5, einrasten: 'mitte', ebene: 'einrichtung', svg: stuhl },
  { id: 'hocker', name: 'Hocker', gruppe: 'stuhl', b: 0.36, h: 0.36, einrasten: 'mitte', ebene: 'einrichtung', svg: hocker },
  { id: 'bank', name: 'Bank', gruppe: 'stuhl', b: 1.44, h: 0.27, einrasten: 'mitte', ebene: 'einrichtung', svg: bank },
  { id: 'kiste', name: 'Kiste', gruppe: 'kiste', b: 0.7, h: 0.7, einrasten: 'mitte', ebene: 'einrichtung', svg: kiste },
  { id: 'truhe', name: 'Truhe', gruppe: 'kiste', b: 0.84, h: 0.52, einrasten: 'mitte', ebene: 'einrichtung', svg: truhe },
  { id: 'fass', name: 'Fass', gruppe: 'fass', b: 0.7, h: 0.7, einrasten: 'mitte', ebene: 'einrichtung', svg: fass },
  { id: 'fass-liegend', name: 'Liegendes Fass', gruppe: 'fass', b: 0.9, h: 0.56, einrasten: 'mitte', ebene: 'einrichtung', svg: fassLiegend },
  { id: 'gegner', name: 'Gegner (mittel)', gruppe: 'gegner', b: 0.84, h: 0.84, einrasten: 'mitte', ebene: 'gegner', svg: gegner(42) },
  { id: 'gegner-gross', name: 'Gegner (groß)', gruppe: 'gegner', b: 1.8, h: 1.8, einrasten: 'mitte', ebene: 'gegner', svg: gegner(90) },
  { id: 'gegner-riesig', name: 'Gegner (riesig)', gruppe: 'gegner', b: 2.8, h: 2.8, einrasten: 'mitte', ebene: 'gegner', svg: gegner(140) },
  { id: 'blut-fleck', name: 'Blutlache', gruppe: 'blut', b: 0.8, h: 0.66, einrasten: 'mitte', ebene: 'boden', svg: blutfleck },
  { id: 'blut-spur', name: 'Blutspur', gruppe: 'blut', b: 1.2, h: 0.24, einrasten: 'mitte', ebene: 'boden', svg: blutspur },
  { id: 'blut-spritzer', name: 'Blutspritzer', gruppe: 'blut', b: 0.68, h: 0.66, einrasten: 'mitte', ebene: 'boden', svg: spritzer },
];

const NACH_ID = new Map(STEMPEL.map((s) => [s.id, s]));
export const stempelArt = (id: string): StempelArt | undefined => NACH_ID.get(id);

/** Kleines eigenständiges SVG (für Paletten-Knöpfe als Bild-URL) */
export function stempelBildUrl(s: StempelArt, o: StempelOptionen = {}): string {
  const rand = 6;
  const w = s.b * 100 + 2 * rand;
  const h = s.h * 100 + 2 * rand;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-w / 2} ${-h / 2} ${w} ${h}">${s.svg(o)}</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
