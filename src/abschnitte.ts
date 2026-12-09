// Der Kartentext ist Markdown. Jede Überschrift „## Titel“ beginnt einen Abschnitt.
// Text vor der ersten Überschrift ist ein Abschnitt ohne Titel (Einleitung).

export interface Abschnitt {
  titel: string;
  text: string;
}

export function zerlege(md: string): Abschnitt[] {
  const out: Abschnitt[] = [];
  let cur: Abschnitt = { titel: '', text: '' };
  for (const zeile of (md || '').split(/\r?\n/)) {
    const h = zeile.match(/^##\s+(.+?)\s*$/);
    if (h) {
      if (cur.titel || cur.text.trim()) out.push(cur);
      cur = { titel: h[1], text: '' };
    } else {
      cur.text += zeile + '\n';
    }
  }
  if (cur.titel || cur.text.trim()) out.push(cur);
  return out.map((a) => ({ ...a, text: a.text.trim() }));
}

export function zusammen(abschnitte: Abschnitt[]): string {
  return abschnitte
    .map((a) => [a.titel ? `## ${a.titel.trim()}` : '', a.text.trim()].filter(Boolean).join('\n\n'))
    .filter(Boolean)
    .join('\n\n');
}

/** Gruppiert Abschnitte für die Anzeige: halbe Abschnitte direkt hintereinander landen in einer Zeile. */
export function zeilen(abschnitte: Abschnitt[], halb: string[] = []): Abschnitt[][] {
  const out: Abschnitt[][] = [];
  for (const a of abschnitte) {
    const letzte = out[out.length - 1];
    const istHalb = !!a.titel && halb.includes(a.titel);
    if (istHalb && letzte && letzte.length === 1 && halb.includes(letzte[0].titel)) letzte.push(a);
    else out.push([a]);
  }
  return out;
}
