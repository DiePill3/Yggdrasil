// Für Prüfskripte (P29): Ohne die drei Rechtstexte ist die Registrierung zu. Veröffentlicht erfundene Texte und liefert die
// Zustimmung, die jede Registrierung mitschicken muss. `ruf(cookie, methode, pfad, body)` → { status, d, text }
export const PROBETEXT = '## Nur ein Test\n\nDieser Text ist erfunden und dient allein der automatischen Prüfung.\n';
export async function rechtstexteAusfuellen(ruf, admin) {
  for (const seite of ['impressum', 'datenschutz', 'regeln']) {
    const r = await ruf(admin, 'POST', '/verwaltung/rechtliches', { seite, text: PROBETEXT, veroeffentlichen: true });
    if (r.status !== 200) throw new Error(`Rechtstext ${seite}: ${r.status} ${r.text}`);
  }
  return (await ruf(null, 'GET', '/rechtliches')).d.fassungen;
}
