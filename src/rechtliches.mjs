// Impressum, Datenschutz und Nutzungsregeln (P29): Gliederung, Prüfung auf Lücken und Texte, die Browser und Server gleich
// brauchen. Yggdrasil liefert keine Rechtstexte. Die Gliederung besteht nur aus Überschriften und Fragen an den Betreiber.

export const SEITEN = ['impressum', 'datenschutz', 'regeln'];
export const SEITEN_NAMEN = { impressum: 'Impressum', datenschutz: 'Datenschutz', regeln: 'Nutzungsregeln' };
/** Längster Text einer Seite in Zeichen */
export const TEXT_MAX = 100_000;

const frage = (t) => `[AUSFÜLLEN: ${t}]`;
export const GLIEDERUNG = {
  impressum: `## Wer betreibt diese Seite?

${frage('Welche Person oder Organisation ist verantwortlich, und welche Anschrift muss hier stehen?')}

## Kontakt

${frage('Wie erreicht man dich schnell? Welche Kontaktwege sind vorgeschrieben?')}

## Weitere Pflichtangaben

${frage('Welche Angaben brauchst du außerdem, zum Beispiel Vertretung, Register, Steuernummer oder Verantwortliche für Inhalte? Wenn keine nötig ist, diesen Abschnitt löschen.')}
`,
  datenschutz: `## Verantwortliche Stelle

${frage('Wer entscheidet über die Verarbeitung der Daten, und wie erreicht man diese Person?')}

## Welche Daten verarbeitet werden

${frage('Welche Daten fallen an, wofür, auf welcher Rechtsgrundlage und wie lange? Die Datenliste in der Verwaltung nennt, was Yggdrasil speichert.')}

## Cookies und Speicher im Browser

${frage('Was wird im Browser gespeichert, und ist es für den Betrieb nötig?')}

## Wer Daten noch zu sehen bekommt

${frage('Wer ist außer dir beteiligt, zum Beispiel ein Tunnel- oder Proxy-Anbieter, ein Rechenzentrum oder ein Speicherort für Sicherungen? Werden Daten in andere Länder übertragen?')}

## Sicherungen und Löschen

${frage('Wie lange liegen gelöschte Daten noch in Sicherungen, auch in Kopien, die du selbst anlegst?')}

## Rechte der Nutzer

${frage('Welche Rechte haben die Nutzer, wie machen sie davon Gebrauch, und welche Aufsichtsbehörde ist zuständig?')}
`,
  regeln: `## Wer darf mitmachen?

${frage('Für wen ist das Angebot, und ab welchem Alter? Kostet es etwas?')}

## Was ist erlaubt, was nicht?

${frage('Welche Inhalte und welches Verhalten sind verboten? Was gilt für fremde Bilder, Texte und Musik?')}

## Melden und Folgen

${frage('Wie meldet man Inhalte, wer entscheidet darüber, was kann folgen, und wie kann man widersprechen?')}

## Verfügbarkeit und Ende

${frage('Was versprichst du bei Ausfällen und Datenverlust, und was nicht? Wie kündigst du Änderungen oder das Ende an?')}
`,
};

const ohneCode = (t) => t.replace(/<!--[\s\S]*?(-->|$)/g, ' ').replace(/[\p{Cf}\u00a0]/gu, ' ');

/** Stellen, die nach einem Platzhalter aussehen, höchstens zehn und gekürzt */
export function platzhalter(text) {
  const t = ohneCode(String(text ?? ''));
  const aus = [];
  const nimm = (s) => {
    const kurz = s.replace(/\s+/g, ' ').trim();
    if (!aus.includes(kurz)) aus.push(kurz.length > 90 ? `${kurz.slice(0, 89)}…` : kurz);
  };
  // Verweise des Textes: [Text](Ziel), [Text][Name] und [Name]: Ziel sind keine Platzhalter
  const ziele = new Set([...t.matchAll(/^ {0,3}\[([^\]\n]{1,200})\]:\s{0,5}\S/gm)].map((m) => m[1].trim().toLowerCase()));
  for (const m of t.matchAll(/(\]?)\[([^[\]]{1,500})\](\(|\[|:)?/gu)) {
    const ausfuellen = /^\s*ausf(ü|ue|u)llen/iu.test(m[2].normalize('NFC'));
    if (!/\p{L}/u.test(m[2])) continue;
    if (!ausfuellen && (m[1] || m[3] || ziele.has(m[2].trim().toLowerCase()) || /^x$/i.test(m[2].trim()))) continue;
    nimm(`[${m[2]}]`);
  }
  for (const re of [/\{\{[^{}]{0,200}\}\}/g, /<<[^<>]{0,200}>>/g, /<(?:name|vorname|nachname|anschrift|adresse|straße|strasse|ort|plz|e-?mail|telefon|firma|datum)[^<>]{0,200}>/giu, /\b(?:TODO|TBD|FIXME)\b/g, /\bXXX+\b/gi, /lorem ipsum/gi, /\b(?:Max|Erika) Mustermann\b/gi, /\bMuster(?:stra(?:ß|ss)e|stadt|firma)\b/giu, /(?<![\w.+-])[\w.+-]{0,64}@(?:example|beispiel|muster)\.(?:com|org|net|de)\b/gi, /\b(?:example|beispiel|muster)\.(?:com|org|net|de)\b/gi, /(?<=[^\s_*-][ \t]{0,3})_{3,}|_{3,}(?=[ \t]{0,3}[^\s_])/g, /\.{4,}|…{2,}/g])
    for (const m of t.matchAll(re)) nimm(m[0]);
  return aus.slice(0, 10);
}

/** Warum eine Seite noch nicht fertig ist: '' = fertig, sonst ein Satzteil für den Admin */
export function seiteFehlt(text) {
  const p = platzhalter(text);
  const inhalt = ohneCode(String(text ?? ''))
    .split('\n')
    .filter((z) => !/^\s{0,3}#{1,6}(\s|$)/.test(z))
    .join(' ')
    .replace(/<[^<>]{0,300}>/g, ' ')
    .replace(/[^\p{L}\p{N}]/gu, '');
  if (inhalt.length < 20) return 'ist noch leer';
  if (p.length) return `enthält noch ${p.length === 1 ? 'einen Platzhalter' : `${p.length} Platzhalter`}: ${p.slice(0, 3).join(', ')}`;
  return '';
}

/** Wie lange Gelöschtes noch in Sicherungen liegt, nach der tatsächlichen Einstellung; `a` = aufbewahrung() aus server/sicherung.mjs */
export function aufbewahrungText(a) {
  if (!a) return 'Wie lange Gelöschtes noch in Sicherungen liegt, ließ sich gerade nicht feststellen.';
  const eigene = 'Kopien, die der Betreiber selbst angelegt hat, kennt Yggdrasil nicht.';
  const { tage, wochen, monate } = a;
  if (!a.ziele) return `Yggdrasil legt hier keine Sicherungen an. ${eigene}`;
  const stufen = [`täglich ${tage}`, wochen && `wöchentlich ${wochen}`, monate && `monatlich ${monate}`].filter(Boolean).join(', ');
  if (!a.an) return `Die automatische Sicherung ist ausgeschaltet. ${a.vorhanden ? 'Vorhandene Sicherungen enthalten deine Daten weiter, bis der Betreiber wieder sichert oder sie entfernt.' : 'Es gibt noch keine Sicherungen.'} ${eigene}`;
  return `In den Sicherungen bleiben die Daten nach der jetzigen Einstellung noch etwa ${dauerText(a.dauer)} liegen (aufgehobene Stände: ${stufen}). Fallen Sicherungen aus, kann es länger dauern. ${eigene}`;
}
export function dauerText(tage) {
  if (tage >= 60) return `${Math.round(tage / 30.5)} Monate`;
  if (tage >= 21) return `${Math.round(tage / 7)} Wochen`;
  return tage === 1 ? 'einen Tag' : `${tage} Tage`;
}

/** Worum es bei einer Meldung geht */
export const MELDE_GRUENDE = {
  rechte: 'Verletzt Urheber- oder andere Rechte',
  person: 'Private Angaben über eine Person',
  verboten: 'Rechtswidriger Inhalt',
  belaestigung: 'Beleidigung, Bedrohung oder Belästigung',
  jugend: 'Für Kinder oder Jugendliche ungeeignet',
  anderes: 'Etwas anderes',
};
export const MELDE_STATUS = { neu: 'Neu', pruefung: 'In Prüfung', erledigt: 'Erledigt' };
export const MELDE_ENTSCHEIDUNG = {
  keine: 'Kein Verstoß',
  hinweis: 'Besitzer angesprochen',
  entfernt: 'Inhalt entfernt',
  gesperrt: 'Welt oder Konto gesperrt',
  weiteres: 'Anders gelöst',
};
/** Längen der Eingaben in Zeichen */
export const MELDUNG_MAX = { text: 4000, adresse: 500, kontakt: 200, notiz: 4000 };
/** Tage: Kontaktangabe nach Abschluss, Kontaktangabe höchstens, ganze Meldung nach Abschluss */
export const MELDUNG_FRISTEN = { kontaktNachAbschluss: 30, kontaktHoechstens: 180, nachAbschluss: 365 };
export const SPERRGRUND_MAX = 1000;
export const STELLUNGNAHME_MAX = 4000;
export const STELLUNGNAHMEN_MAX = 10;
