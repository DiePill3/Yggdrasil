// Führt alle Prüfskripte (`pruefen:*` aus package.json) nacheinander aus und fasst sie zusammen.
// Aufruf: npm run pruefen [-- <name> …]   (ohne Namen: alle; Namen ohne „pruefen:“, z. B. „sicht mauern“)
// Exit-Code 0 nur, wenn jedes Skript mit 0 endet. Nacheinander, weil manche einen eigenen Testserver starten.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const wurzel = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const paket = JSON.parse(readFileSync(path.join(wurzel, 'package.json'), 'utf8'));
const alle = Object.keys(paket.scripts)
  .filter((n) => n.startsWith('pruefen:'))
  .map((n) => n.slice('pruefen:'.length));
const wunsch = process.argv.slice(2);
const unbekannt = wunsch.filter((n) => !alle.includes(n));
if (unbekannt.length) {
  console.error(`Unbekannte Prüfung: ${unbekannt.join(', ')}. Vorhanden: ${alle.join(', ')}`);
  process.exit(2);
}
const auswahl = wunsch.length ? wunsch : alle;
const ausfuehrlich = process.env.PRUEFEN_AUSFUEHRLICH === '1';

/** Führt ein Skript aus der package.json direkt mit node aus (ohne npm dazwischen, schneller und ohne Shell). */
function lauf(name) {
  const befehl = paket.scripts['pruefen:' + name];
  const teile = befehl.split(/\s+/);
  if (teile[0] !== 'node') throw new Error(`pruefen:${name} startet nicht mit node: ${befehl}`);
  return new Promise((fertig) => {
    const start = Date.now();
    const kind = spawn(process.execPath, teile.slice(1), { cwd: wurzel, env: process.env });
    let ausgabe = '';
    kind.stdout.on('data', (d) => (ausgabe += d));
    kind.stderr.on('data', (d) => (ausgabe += d));
    // Kein Skript braucht länger als ein paar Sekunden; 5 Minuten fangen hängende Server ab.
    const wecker = setTimeout(() => kind.kill(), 5 * 60_000);
    kind.on('close', (code) => {
      clearTimeout(wecker);
      fertig({ name, code: code ?? 1, ms: Date.now() - start, ausgabe });
    });
    kind.on('error', (err) => {
      clearTimeout(wecker);
      fertig({ name, code: 1, ms: Date.now() - start, ausgabe: String(err) });
    });
  });
}

const ergebnisse = [];
for (const name of auswahl) {
  const e = await lauf(name);
  ergebnisse.push(e);
  const letzte = e.ausgabe.trim().split('\n').filter(Boolean).pop() ?? '';
  const zeichen = e.code === 0 ? '✓' : '✗';
  console.log(`${zeichen} ${name.padEnd(11)} ${(e.ms / 1000).toFixed(1).padStart(5)} s  ${letzte.slice(0, 100)}`);
  if (e.code !== 0 || ausfuehrlich) console.log(e.ausgabe.replace(/^/gm, '    '));
}
const fehl = ergebnisse.filter((e) => e.code !== 0);
const gesamt = ergebnisse.reduce((s, e) => s + e.ms, 0);
console.log(
  `\n${ergebnisse.length - fehl.length} von ${ergebnisse.length} Prüfungen bestanden (${(gesamt / 1000).toFixed(1)} s)` +
    (fehl.length ? ` – fehlgeschlagen: ${fehl.map((e) => e.name).join(', ')}` : ''),
);
process.exit(fehl.length ? 1 : 0);
