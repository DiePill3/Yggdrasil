// Versionsverlauf (P11): Typen und ein einfacher zeilenweiser Vergleich zweier Fassungen.
// Die Ablage selbst macht der Server (server/versionen.mjs). Prüffälle: `npm run pruefen:versionen`.

export type VerlaufArt = 'karte' | 'dokument';

/** Eintrag der Versionsliste (neueste zuerst). */
export interface VersionInfo {
  /** Dateiname = Zeitstempel, z. B. 2026-12-15T10-11-12-345Z.md */
  name: string;
  /** ISO-Zeit, zu der die Fassung abgelegt wurde (= bis dahin galt sie) */
  zeit: string;
  groesse: number;
  titel: string | null;
}

export interface DiffZeile {
  art: 'gleich' | 'weg' | 'neu';
  text: string;
  /** Zeilennummer in der alten bzw. neuen Fassung (ab 1) */
  a?: number;
  b?: number;
}

/** Ab so vielen Zellen (Zeilen alt × Zeilen neu im geänderten Mittelteil) wird nicht mehr genau verglichen. */
export const DIFF_GRENZE = 4_000_000;

const zeilenVon = (s: string) => (s === '' ? [] : s.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n'));

/**
 * Zeilenweiser Vergleich (längste gemeinsame Teilfolge). Gemeinsamer Anfang und Schluss werden vorab
 * abgetrennt; ist der Rest zu groß (DIFF_GRENZE), gilt er als ganz entfernt und ganz neu.
 */
export function zeilenDiff(alt: string, neu: string): DiffZeile[] {
  const a = zeilenVon(alt);
  const b = zeilenVon(neu);
  let anfang = 0;
  while (anfang < a.length && anfang < b.length && a[anfang] === b[anfang]) anfang++;
  let ende = 0;
  while (ende < a.length - anfang && ende < b.length - anfang && a[a.length - 1 - ende] === b[b.length - 1 - ende]) ende++;

  const out: DiffZeile[] = [];
  for (let i = 0; i < anfang; i++) out.push({ art: 'gleich', text: a[i], a: i + 1, b: i + 1 });

  const am = a.slice(anfang, a.length - ende);
  const bm = b.slice(anfang, b.length - ende);
  const n = am.length;
  const m = bm.length;
  if (n * m > DIFF_GRENZE) {
    am.forEach((t, i) => out.push({ art: 'weg', text: t, a: anfang + i + 1 }));
    bm.forEach((t, j) => out.push({ art: 'neu', text: t, b: anfang + j + 1 }));
  } else {
    // L[i][j] = Länge der längsten gemeinsamen Teilfolge von am[i..] und bm[j..]
    const breite = m + 1;
    const L = new Uint32Array((n + 1) * breite);
    for (let i = n - 1; i >= 0; i--)
      for (let j = m - 1; j >= 0; j--)
        L[i * breite + j] = am[i] === bm[j] ? L[(i + 1) * breite + j + 1] + 1 : Math.max(L[(i + 1) * breite + j], L[i * breite + j + 1]);
    let i = 0;
    let j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && am[i] === bm[j]) {
        out.push({ art: 'gleich', text: am[i], a: anfang + i + 1, b: anfang + j + 1 });
        i++;
        j++;
      } else if (j >= m || (i < n && L[(i + 1) * breite + j] >= L[i * breite + j + 1])) {
        out.push({ art: 'weg', text: am[i], a: anfang + i + 1 });
        i++;
      } else {
        out.push({ art: 'neu', text: bm[j], b: anfang + j + 1 });
        j++;
      }
    }
  }

  for (let k = 0; k < ende; k++) {
    const ia = a.length - ende + k;
    const ib = b.length - ende + k;
    out.push({ art: 'gleich', text: a[ia], a: ia + 1, b: ib + 1 });
  }
  return out;
}

/** Anzahl entfernter und neuer Zeilen. */
export const diffZaehlen = (d: DiffZeile[]) => ({
  weg: d.filter((z) => z.art === 'weg').length,
  neu: d.filter((z) => z.art === 'neu').length,
});

export type DiffStueck = { art: 'zeile'; zeile: DiffZeile } | { art: 'ausgelassen'; anzahl: number };

/** Unveränderte Zeilen weiter als `kontext` von einer Änderung entfernt werden zu „… n Zeilen“ zusammengefasst. */
export function diffKuerzen(d: DiffZeile[], kontext = 3): DiffStueck[] {
  const naehe = new Array<boolean>(d.length).fill(false);
  d.forEach((z, i) => {
    if (z.art === 'gleich') return;
    for (let k = Math.max(0, i - kontext); k <= Math.min(d.length - 1, i + kontext); k++) naehe[k] = true;
  });
  const out: DiffStueck[] = [];
  let lauf = 0;
  d.forEach((z, i) => {
    if (naehe[i]) {
      if (lauf) out.push({ art: 'ausgelassen', anzahl: lauf });
      lauf = 0;
      out.push({ art: 'zeile', zeile: z });
    } else lauf++;
  });
  if (lauf) out.push({ art: 'ausgelassen', anzahl: lauf });
  return out;
}
