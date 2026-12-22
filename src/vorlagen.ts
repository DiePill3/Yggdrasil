import type { Eigenschaft, Meta, Typ } from './types';
import { zerlege, zusammen } from './abschnitte';

export interface VorlagenAbschnitt {
  titel: string;
  hinweis?: string;
  halb?: boolean;
  /** Nur für die Spielleitung (landet in `meta.gm`) */
  gm?: boolean;
}

export interface Vorlage {
  id: string;
  name: string;
  typ: Typ;
  untertyp?: string;
  beschreibung?: string;
  eigenschaften: Eigenschaft[];
  abschnitte: VorlagenAbschnitt[];
  /** true bei Vorlagen, die in der Welt gespeichert sind */
  eigene?: boolean;
}

const v = (name: string, art: Eigenschaft['art'] = 'text', extra: Partial<Eigenschaft> = {}): Eigenschaft => ({
  name,
  art,
  ...extra,
});
const a = (titel: string, hinweis: string, halb = false, gm = false): VorlagenAbschnitt => ({ titel, hinweis, halb, ...(gm ? { gm } : {}) });

const STATUS = v('Status', 'auswahl', { optionen: ['Lebendig', 'Tot', 'Verschollen', 'Untot', 'Unbekannt'] });

export const EINGEBAUTE_VORLAGEN: Vorlage[] = [
  {
    id: 'charakter',
    name: 'Charakter',
    typ: 'charakter',
    beschreibung: 'Für Hauptfiguren: was sie antreibt und was sie bremst.',
    eigenschaften: [
      v('Herkunft', 'verweis', { verweisTyp: 'ort' }),
      v('Zugehörigkeit', 'verweis', { verweisTyp: 'fraktion' }),
      v('Rolle', 'auswahl', { optionen: ['Spielercharakter', 'Verbündeter', 'Gegenspieler', 'Nebenfigur', 'Auftraggeber'] }),
      v('Alter', 'zahl'),
      STATUS,
    ],
    abschnitte: [
      a('Kurz gesagt', 'Zwei, drei Sätze, mit denen du die Figur am Tisch vorstellst.'),
      a('Antrieb', 'Was will die Figur gerade mehr als alles andere?', true),
      a('Angst', 'Was würde sie um jeden Preis vermeiden?', true),
      a('Schwäche', 'Ihre schlechteste Angewohnheit – und wann sie zum Vorschein kommt.'),
      a('Auftreten', 'Aussehen, Stimme, Gesten: das, woran man sich erinnert.'),
      a('Vorgeschichte', 'Die wenigen Momente, die sie geprägt haben.'),
    ],
  },
  {
    id: 'nsc',
    name: 'NSC (kurz)',
    typ: 'charakter',
    untertyp: 'Bürger',
    beschreibung: 'Schnell am Spieltisch: alles, was man für eine Szene braucht.',
    eigenschaften: [v('Wohnort', 'verweis', { verweisTyp: 'ort' }), v('Beruf'), STATUS],
    abschnitte: [
      a('Erster Eindruck', 'Ein Satz zum Vorlesen.'),
      a('Will', 'Was will die Person von den Spielern?', true),
      a('Weiß', 'Was kann sie verraten – und zu welchem Preis?', true),
      a('Sprechweise', 'Eine Eigenart, die sich leicht spielen lässt.'),
    ],
  },
  {
    id: 'boesewicht',
    name: 'Bösewicht',
    typ: 'charakter',
    untertyp: 'Bösewicht',
    beschreibung: 'Gegenspieler mit Plan und Werkzeugen.',
    eigenschaften: [
      v('Versteck', 'verweis', { verweisTyp: 'ort' }),
      v('Handlanger', 'verweis', { verweisTyp: 'charakter' }),
      v('Bedrohung', 'auswahl', { optionen: ['Lokal', 'Regional', 'Weltweit'] }),
      STATUS,
    ],
    abschnitte: [
      a('Das Ziel', 'Was will er erreichen – und warum hält er es für richtig?'),
      a('Der Plan', 'Die nächsten Schritte, wenn niemand eingreift.', true),
      a('Mittel', 'Macht, Geld, Magie, Verbündete.', true),
      a('Schwachstelle', 'Womit man ihn zu Fall bringen kann.'),
      a('Spuren', 'Hinweise, die die Spieler finden können.'),
    ],
  },
  {
    id: 'gottheit',
    name: 'Gottheit',
    typ: 'charakter',
    untertyp: 'Gottheit',
    eigenschaften: [
      v('Bereiche'),
      v('Symbol'),
      v('Gesinnung', 'auswahl', { optionen: ['Gut', 'Neutral', 'Böse', 'Unbekannt'] }),
      v('Heiligtümer', 'verweis', { verweisTyp: 'ort' }),
    ],
    abschnitte: [
      a('Wesen', 'Wie zeigt sich die Gottheit, wie wird sie dargestellt?'),
      a('Lehre', 'Was verlangt sie von den Gläubigen?', true),
      a('Feinde', 'Wen oder was bekämpft sie?', true),
      a('Gläubige', 'Wer betet zu ihr, und wie sehen die Rituale aus?'),
    ],
  },
  {
    id: 'ort',
    name: 'Ort',
    typ: 'ort',
    beschreibung: 'Ein Ort, den die Gruppe betreten kann.',
    eigenschaften: [
      v('Liegt in', 'verweis', { verweisTyp: 'ort' }),
      v('Herrscher', 'verweis'),
      v('Art'),
      v('Einwohner', 'zahl'),
    ],
    abschnitte: [
      a('Ankunft', 'Was man beim Betreten bemerkt, bevor jemand ein Wort sagt.'),
      a('Wer das Sagen hat', 'Offiziell – und in Wirklichkeit.', true),
      a('Wovon er lebt', 'Was hier hergestellt, verkauft oder geraubt wird.', true),
      a('Sehenswert', '- eine Taverne\n- ein Heiligtum\n- ein Ort, an den niemand geht'),
      a('Ärger', 'Worüber gerade alle reden.'),
    ],
  },
  {
    id: 'stadt',
    name: 'Stadt',
    typ: 'ort',
    untertyp: 'Stadt',
    eigenschaften: [
      v('Liegt in', 'verweis', { verweisTyp: 'ort' }),
      v('Herrscher', 'verweis'),
      v('Einwohner', 'zahl'),
      v('Größe', 'auswahl', { optionen: ['Dorf', 'Kleinstadt', 'Stadt', 'Großstadt', 'Metropole'] }),
    ],
    abschnitte: [
      a('Eindruck', 'Geräusche, Gerüche, Stimmung am Stadttor.'),
      a('Viertel', 'Die wichtigsten Teile der Stadt und wer dort lebt.'),
      a('Mächte', 'Wer zieht im Hintergrund die Fäden?', true),
      a('Handel', 'Was gibt es hier, was nirgendwo sonst?', true),
      a('Gesetze und Bräuche', 'Was Fremde wissen sollten.'),
      a('Gerüchte', '- \n- \n- '),
    ],
  },
  {
    id: 'taverne',
    name: 'Taverne',
    typ: 'ort',
    untertyp: 'Taverne',
    eigenschaften: [v('Liegt in', 'verweis', { verweisTyp: 'ort' }), v('Wirt', 'verweis', { verweisTyp: 'charakter' }), v('Preis pro Nacht')],
    abschnitte: [
      a('Schankraum', 'Wie es aussieht und wer heute Abend da ist.'),
      a('Speisekarte', '- \n- ', true),
      a('Stammgäste', '- \n- ', true),
      a('Was hier passiert', 'Ein Aufhänger für eine Szene.'),
    ],
  },
  {
    id: 'fraktion',
    name: 'Fraktion',
    typ: 'fraktion',
    eigenschaften: [
      v('Anführer', 'verweis', { verweisTyp: 'charakter' }),
      v('Sitz', 'verweis', { verweisTyp: 'ort' }),
      v('Verbündete', 'verweis', { verweisTyp: 'fraktion' }),
      v('Feinde', 'verweis', { verweisTyp: 'fraktion' }),
      v('Haltung zur Gruppe', 'auswahl', { optionen: ['Freundlich', 'Neutral', 'Misstrauisch', 'Feindlich'] }),
    ],
    abschnitte: [
      a('Ziel', 'Das dringendste Vorhaben zuerst.'),
      a('Mitglieder', 'Wie man beitritt und wie man aufsteigt.', true),
      a('Besitz', 'Was ihnen gehört – und wer ihnen etwas schuldet.', true),
      a('Aktuell', 'Der laufende Plan und wie weit er ist.'),
      a('Geheimnis', 'Was die Führung weiß und die einfachen Mitglieder nicht.'),
    ],
  },
  {
    id: 'religion',
    name: 'Religion',
    typ: 'ueberlieferung',
    untertyp: 'Religion',
    eigenschaften: [v('Gottheiten', 'verweis', { verweisTyp: 'charakter' }), v('Verbreitung', 'verweis', { verweisTyp: 'ort' }), v('Oberhaupt', 'verweis')],
    abschnitte: [
      a('Glaube', 'Woran die Anhänger glauben.'),
      a('Rituale', 'Feste, Gebete, Opfer.', true),
      a('Gebote', 'Was erlaubt ist und was nicht.', true),
      a('Spaltungen', 'Ketzer, Sekten, Streit um die wahre Lehre.'),
    ],
  },
  {
    id: 'kreatur',
    name: 'Kreatur',
    typ: 'spezies',
    untertyp: 'Kreatur',
    eigenschaften: [
      v('Lebensraum', 'verweis', { verweisTyp: 'ort' }),
      v('Größe', 'auswahl', { optionen: ['Winzig', 'Klein', 'Mittel', 'Groß', 'Riesig', 'Gigantisch'] }),
      v('Gefahr', 'auswahl', { optionen: ['Harmlos', 'Gering', 'Mittel', 'Hoch', 'Tödlich'] }),
    ],
    abschnitte: [
      a('Aussehen', 'Woran man sie erkennt.'),
      a('Verhalten', 'Jagd, Rudel, Revier.', true),
      a('Schwächen', 'Was gegen sie hilft.', true),
      a('Begegnung', 'Wie ein Treffen typischerweise beginnt.'),
    ],
  },
  {
    id: 'volk',
    name: 'Volk / Spezies',
    typ: 'spezies',
    untertyp: 'Volk',
    eigenschaften: [v('Heimat', 'verweis', { verweisTyp: 'ort' }), v('Lebensdauer'), v('Sprache')],
    abschnitte: [
      a('Überblick', 'Was jeder über dieses Volk zu wissen glaubt.'),
      a('Körper', 'Besonderheiten im Aussehen.', true),
      a('Kultur', 'Werte, Bräuche, Kunst.', true),
      a('Gesellschaft', 'Wie sie zusammenleben und wer führt.'),
      a('Beziehungen', 'Wie sie zu anderen Völkern stehen.'),
    ],
  },
  {
    id: 'gegenstand',
    name: 'Gegenstand',
    typ: 'gegenstand',
    eigenschaften: [
      v('Besitzer', 'verweis'),
      v('Fundort', 'verweis', { verweisTyp: 'ort' }),
      v('Seltenheit', 'auswahl', { optionen: ['Gewöhnlich', 'Ungewöhnlich', 'Selten', 'Sehr selten', 'Legendär', 'Artefakt'] }),
      v('Wert'),
    ],
    abschnitte: [
      a('Beschreibung', 'Wie er aussieht und sich anfühlt.'),
      a('Wirkung', 'Was er kann – Regeln und Einschränkungen.'),
      a('Herkunft', 'Wer ihn gemacht hat und warum.'),
    ],
  },
  {
    id: 'magiesystem',
    name: 'Magiesystem',
    typ: 'ueberlieferung',
    untertyp: 'Magie',
    eigenschaften: [v('Quelle'), v('Seltenheit', 'auswahl', { optionen: ['Alltäglich', 'Selten', 'Verboten', 'Vergessen'] })],
    abschnitte: [
      a('Grundprinzip', 'Woher die Kraft kommt.'),
      a('Kosten', 'Was es den Anwender kostet.', true),
      a('Grenzen', 'Was unmöglich ist.', true),
      a('Wer sie nutzt', 'Schulen, Orden, Einzelgänger.'),
      a('Ansehen', 'Wie die Gesellschaft dazu steht.'),
    ],
  },
  {
    id: 'kultur',
    name: 'Kultur',
    typ: 'ueberlieferung',
    eigenschaften: [v('Verbreitung', 'verweis', { verweisTyp: 'ort' }), v('Sprache')],
    abschnitte: [
      a('Werte', 'Was als ehrenhaft gilt und was als Schande.'),
      a('Feste', '- \n- ', true),
      a('Essen und Kleidung', 'Typisches für den Alltag.', true),
      a('Kunst und Musik', 'Lieder, Geschichten, Handwerk.'),
    ],
  },
  {
    id: 'ereignis',
    name: 'Historisches Ereignis',
    typ: 'ereignis',
    eigenschaften: [
      v('Datum', 'datum'),
      v('Ende', 'datum'),
      v('Ort', 'verweis', { verweisTyp: 'ort' }),
      v('Beteiligte', 'verweis'),
    ],
    abschnitte: [
      a('Was geschah', 'Der Ablauf in wenigen Sätzen.'),
      a('Ursachen', 'Wie es dazu kam.', true),
      a('Folgen', 'Was sich danach änderte.', true),
      a('Wie man sich erinnert', 'Lieder, Denkmäler, Lügen.'),
    ],
  },
  {
    id: 'quest',
    name: 'Quest',
    typ: 'ereignis',
    untertyp: 'Quest',
    beschreibung:
      'Auftrag für das Questboard: Ziele zum Abhaken und Spuren gibst du einzeln frei (in der Kartenansicht). Die Wahrheit und die Enden bleiben bei dir.',
    eigenschaften: [
      v('Auftraggeber', 'verweis', { verweisTyp: 'charakter' }),
      v('Ort', 'verweis', { verweisTyp: 'ort' }),
      v('Belohnung'),
      v('Status', 'auswahl', { optionen: ['Gerücht', 'Angenommen', 'Erledigt', 'Gescheitert'] }),
      v('Priorität', 'auswahl', { optionen: ['Hoch', 'Normal', 'Niedrig'] }),
      v('Angenommen in', 'verweis', { verweisTyp: 'ereignis' }),
      v('Erledigt in', 'verweis', { verweisTyp: 'ereignis' }),
    ],
    abschnitte: [
      a('Auftrag', 'Was die Gruppe tun soll – so, wie es ihr gesagt wird.'),
      a('Die Wahrheit', 'Was wirklich dahintersteckt.', false, true),
      a('Hindernisse', '- \n- ', true, true),
      a('Mögliche Enden', 'Was bei Erfolg, Scheitern oder Verrat passiert.', false, true),
    ],
  },
  {
    id: 'sitzung',
    name: 'Sitzung',
    typ: 'ereignis',
    untertyp: 'Sitzung',
    beschreibung: 'Spielabend planen, danach den Rückblick für die Gruppe schreiben. Geplante Sitzungen sehen Spieler nicht.',
    eigenschaften: [
      v('Nummer', 'zahl'),
      v('Datum', 'datum'),
      v('Datum im Spiel', 'datum'),
      v('Status', 'auswahl', { optionen: ['Geplant', 'Gespielt'] }),
      v('Anwesend', 'verweis', { verweisTyp: 'charakter' }),
      v('Orte', 'verweis', { verweisTyp: 'ort' }),
      v('Enthüllt', 'verweis'),
    ],
    abschnitte: [
      a('Planung', 'Worum es heute gehen soll, offene Fäden, was die Gruppe zuletzt vorhatte.', false, true),
      a('Vorbereitete Szenen', '- Szene: [[Ort oder Figur]] – was passieren kann\n- Begegnung: [[Gegner]], Gefechtskarte über „Block einfügen“', false, true),
      a('Rückblick', 'Was die Gruppe erlebt hat – so geschrieben, dass die Spieler es lesen dürfen.'),
    ],
  },
  {
    id: 'beziehung',
    name: 'Beziehung',
    typ: 'notiz',
    eigenschaften: [v('Person A', 'verweis', { verweisTyp: 'charakter' }), v('Person B', 'verweis', { verweisTyp: 'charakter' }), v('Art')],
    abschnitte: [
      a('Wie es begann', 'Die erste Begegnung.'),
      a('A über B', 'Was A wirklich denkt.', true),
      a('B über A', 'Was B wirklich denkt.', true),
      a('Spannung', 'Was zwischen ihnen steht.'),
    ],
  },
  {
    id: 'entwicklung',
    name: 'Charakter-Entwicklung',
    typ: 'notiz',
    eigenschaften: [v('Figur', 'verweis', { verweisTyp: 'charakter' })],
    abschnitte: [
      a('Am Anfang', 'Wer die Figur zu Beginn ist.'),
      a('Wendepunkte', '- \n- '),
      a('Am Ende', 'Wer sie werden könnte.'),
    ],
  },
];

/** Wendet eine Vorlage an: fehlende Eigenschaften und Abschnitte kommen dazu, vorhandene bleiben. */
export function vorlageAnwenden(meta: Meta, text: string, vorlage: Vorlage): { meta: Meta; text: string } {
  const eig = [...(meta.eigenschaften ?? [])];
  for (const e of vorlage.eigenschaften) {
    if (!eig.some((x) => x.name === e.name)) eig.push({ ...e, wert: e.art === 'verweis' ? [] : '' });
  }
  const abschnitte = zerlege(text);
  const halb = new Set(meta.halb ?? []);
  const hinweise = { ...(meta.hinweise ?? {}) };
  const gm = new Set(Array.isArray(meta.gm) ? (meta.gm as string[]) : []);
  for (const ab of vorlage.abschnitte) {
    if (!abschnitte.some((x) => x.titel === ab.titel)) abschnitte.push({ titel: ab.titel, text: '' });
    if (ab.halb) halb.add(ab.titel);
    if (ab.hinweis) hinweise[ab.titel] = ab.hinweis;
    if (ab.gm) gm.add(ab.titel);
  }
  return {
    meta: {
      ...meta,
      typ: meta.typ === 'notiz' && vorlage.typ !== 'notiz' ? vorlage.typ : meta.typ,
      untertyp: meta.untertyp || vorlage.untertyp,
      eigenschaften: eig,
      halb: [...halb],
      hinweise,
      ...(gm.size ? { gm: [...gm] } : {}),
    },
    text: zusammen(abschnitte),
  };
}

/** Macht aus einer Karte eine Vorlage (Struktur ohne Inhalte). */
export function alsVorlage(meta: Meta, text: string, name: string): Omit<Vorlage, 'id'> {
  const halb = meta.halb ?? [];
  const gm = Array.isArray(meta.gm) ? (meta.gm as string[]) : [];
  return {
    name,
    typ: meta.typ,
    untertyp: meta.untertyp,
    eigenschaften: (meta.eigenschaften ?? []).map(({ wert: _w, ...rest }) => rest),
    abschnitte: zerlege(text)
      .filter((x) => x.titel)
      .map((x) => ({ titel: x.titel, hinweis: meta.hinweise?.[x.titel], halb: halb.includes(x.titel), ...(gm.includes(x.titel) ? { gm: true } : {}) })),
  };
}
