// Figuren-Schnellmenü (P3): Namen, kurze Hinweise und eigene Symbole der Zustände.
// Symbole: SVG-Inhalt in einem Feld von −10 bis 10, weiß auf farbiger Scheibe gezeichnet (Strichstärke 2).
import type { Haltung, ZustandId } from './marken.mjs';

export interface ZustandInfo {
  id: ZustandId | 'erschoepft';
  name: string;
  hinweis: string;
  farbe: string;
  /** SVG-Inhalt; `fill="#fff"` für Flächen, sonst nur Striche */
  svg: string;
}

const strich = (d: string) => `<path d="${d}" fill="none"/>`;
const flaeche = (d: string) => `<path d="${d}" fill="#fff" stroke="none"/>`;

export const ZUSTAENDE: ZustandInfo[] = [
  { id: 'blind', name: 'Blind', hinweis: 'Sieht nichts; Angriffe gegen die Figur sind im Vorteil.', farbe: '#4b4b4b', svg: strich('M-8 0Q0-7 8 0Q0 7-8 0Z') + '<circle r="2.2" fill="#fff" stroke="none"/>' + strich('M-7 7L7-7') },
  { id: 'bezaubert', name: 'Bezaubert', hinweis: 'Greift den Bezauberer nicht an; der hat bei ihr Vorteil im Umgang.', farbe: '#b0457a', svg: flaeche('M0 7C-9 0-7-8 0-3.5C7-8 9 0 0 7Z') },
  { id: 'taub', name: 'Taub', hinweis: 'Hört nichts.', farbe: '#5a6b7a', svg: strich('M-3 7C-3 3-6.5 2-6.5-2.5A5.5 5.5 0 0 1 4.5-2.5C4.5 1 1 2 1 5') + strich('M-7 7L7-7') },
  { id: 'veraengstigt', name: 'Verängstigt', hinweis: 'Nachteil, solange die Quelle der Angst zu sehen ist; geht nicht freiwillig darauf zu.', farbe: '#6b3fa0', svg: '<circle r="7.5" fill="none"/><circle cx="-2.8" cy="-2" r="1.2" fill="#fff" stroke="none"/><circle cx="2.8" cy="-2" r="1.2" fill="#fff" stroke="none"/><ellipse cy="3.3" rx="2" ry="2.4" fill="none" stroke-width="1.6"/>' },
  { id: 'gepackt', name: 'Gepackt', hinweis: 'Bewegungsrate 0, solange der Griff hält.', farbe: '#8a6a1f', svg: strich('M-1-3.5H-6A3.5 3.5 0 0 0-6 3.5H-1') + strich('M1 3.5H6A3.5 3.5 0 0 0 6-3.5H1') + strich('M-3 0H3') },
  { id: 'kampfunfaehig', name: 'Kampfunfähig', hinweis: 'Keine Aktionen und Reaktionen.', farbe: '#7a2f2a', svg: strich('M-6-6L6 6M6-6L-6 6') },
  { id: 'unsichtbar', name: 'Unsichtbar', hinweis: 'Ohne besondere Sinne nicht zu sehen; eigene Angriffe im Vorteil.', farbe: '#3d7f9e', svg: '<circle r="7" fill="none" stroke-dasharray="3 2.4"/>' },
  { id: 'gelaehmt', name: 'Gelähmt', hinweis: 'Kann sich nicht bewegen oder handeln; Treffer aus der Nähe sind kritisch.', farbe: '#a36a00', svg: flaeche('M2-9L-5.5 1.5H-0.5L-2.5 9L5.5-1.5H0.5Z') },
  { id: 'versteinert', name: 'Versteinert', hinweis: 'Zu Stein geworden, handelt nicht und altert nicht.', farbe: '#6e6a62', svg: flaeche('M-8 5L-6-3L-1-7L5-5L8 2L4 7L-5 7Z') + '<path d="M-1-7L0-1L-4 3M0-1L4 2" fill="none" stroke="#6e6a62" stroke-width="1.4"/>' },
  { id: 'vergiftet', name: 'Vergiftet', hinweis: 'Nachteil auf Angriffe und Attributswürfe.', farbe: '#3f7a3a', svg: flaeche('M0-9C4-3 7 0 7 3A7 7 0 0 1-7 3C-7 0-4-3 0-9Z') },
  { id: 'liegend', name: 'Liegend', hinweis: 'Am Boden; Aufstehen kostet Bewegung, Nahangriffe gegen sie im Vorteil.', farbe: '#9a5b2e', svg: '<circle cx="-6.5" cy="0" r="2.4" fill="#fff" stroke="none"/>' + strich('M-3.5 0H7M2 0L5-3.5M2 0L5 3.5M-9 5.5H9') },
  { id: 'festgesetzt', name: 'Festgesetzt', hinweis: 'Bewegungsrate 0; eigene Angriffe im Nachteil, Angriffe gegen sie im Vorteil.', farbe: '#5b4a8a', svg: strich('M-3.5-8V8M3.5-8V8M-8-3.5H8M-8 3.5H8') },
  { id: 'betaeubt', name: 'Betäubt', hinweis: 'Handelt nicht, bewegt sich kaum, verliert Stärke- und Geschicklichkeitsrettungen.', farbe: '#b0791a', svg: strich('M0 0A1.8 1.8 0 1 1 1.8 1.8A3.8 3.8 0 1 1-2 -2A6 6 0 1 1 6 4') },
  { id: 'bewusstlos', name: 'Bewusstlos', hinweis: 'Ohne Bewusstsein, liegt am Boden und lässt fallen, was sie hält.', farbe: '#2f3f66', svg: strich('M-8-6H-1L-8 1H-1M1 0H7L1 7H7') },
  { id: 'konzentriert', name: 'Konzentriert', hinweis: 'Hält einen Zauber aufrecht; Schaden kann die Konzentration brechen.', farbe: '#2f6f9e', svg: '<circle r="7" fill="none"/><circle r="3.5" fill="none"/><circle r="1.2" fill="#fff" stroke="none"/>' },
];

export const ERSCHOEPFT: ZustandInfo = {
  id: 'erschoepft',
  name: 'Erschöpft',
  hinweis: 'Stufe 1–6: jede Stufe macht Würfe schwerer und die Figur langsamer; Stufe 6 ist tödlich.',
  farbe: '#7a5a3a',
  svg: '<rect x="-8" y="-4.5" width="14" height="9" rx="1.5" fill="none"/><path d="M8-2V2" fill="none"/>' + flaeche('M-6-2.5H-3V2.5H-6Z'),
};

export const zustandInfo = (id: string): ZustandInfo | undefined => (id === 'erschoepft' ? ERSCHOEPFT : ZUSTAENDE.find((z) => z.id === id));

export const HALTUNG_INFO: Record<Haltung, { name: string; farbe: string }> = {
  freundlich: { name: 'Freundlich', farbe: '#2f9a4a' },
  neutral: { name: 'Neutral', farbe: '#d4a017' },
  feindlich: { name: 'Feindlich', farbe: '#c4372b' },
};
