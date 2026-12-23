// Prüffälle für das Docker-Image (P25) ohne Docker: stellt den Inhalt der zweiten Dockerfile-Stufe in einem temporären
// Ordner nach und startet ihn wie im Container. Fällt auf, sobald der Server eine Datei oder ein Paket braucht, das im
// Image fehlt, oder .dockerignore etwas Privates durchlässt. Aufruf: `npm run pruefen:docker` (Port 5197).
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = 5197;
const wurzel = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const image = await fs.mkdtemp(path.join(os.tmpdir(), 'yggdrasil-image-'));
let fehler = 0;
const ok = (b, text) => {
  console.log((b ? 'OK   ' : 'FEHL ') + text);
  if (!b) fehler++;
};
const lesen = async (f) => (await fs.readFile(path.join(wurzel, f), 'utf8')).replace(/\r\n/g, '\n');

/** Nächster node_modules-Ordner mit dem Paket (im Worktree liegt er weiter oben) */
async function paketOrt(name) {
  for (let d = wurzel; ; d = path.dirname(d)) {
    const p = path.join(d, 'node_modules', name);
    if (await fs.stat(p).catch(() => null)) return p;
    if (path.dirname(d) === d) throw new Error(`Paket ${name} fehlt – npm install`);
  }
}

async function kopieren(quelle, ziel) {
  const rel = quelle.replace(/^\/app\//, '');
  const nach = path.join(image, ziel);
  if (rel.startsWith('node_modules/')) return fs.cp(await paketOrt(rel.slice(13)), nach, { recursive: true });
  if (rel === 'dist' && !(await fs.stat(path.join(wurzel, 'dist')).catch(() => null))) {
    await fs.mkdir(nach, { recursive: true });
    return fs.writeFile(path.join(nach, 'index.html'), '<!doctype html>Ersatz'); // ohne Build genügt ein Platzhalter
  }
  const m = /^(.*)\/\*(\.\w+)$/.exec(rel);
  if (!m) return fs.cp(path.join(wurzel, rel), nach, { recursive: true });
  for (const n of await fs.readdir(path.join(wurzel, m[1]))) if (n.endsWith(m[2])) await fs.cp(path.join(wurzel, m[1], n), path.join(nach, n));
}

let kind = null;
/** Startet den Server aus dem nachgestellten Image → { code } bei Ende oder { laeuft: true } */
function starten(umgebung) {
  const env = { ...process.env, NODE_PATH: '', PORT: String(PORT), YGGDRASIL_CONTAINER: '1', YGGDRASIL_HOST: '127.0.0.1', YGGDRASIL_DATA: path.join(image, 'daten'), WELTENBUCH_PASSWORT: '', YGGDRASIL_PASSWORT: '', ...umgebung };
  kind = spawn(process.execPath, ['server/index.mjs'], { cwd: image, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const k = kind;
  let aus = '';
  return new Promise((r) => {
    const lies = (d) => {
      aus += d;
      if (aus.includes('läuft auf')) r({ laeuft: true, aus });
    };
    k.stdout.on('data', lies);
    k.stderr.on('data', lies);
    k.on('close', (code) => r({ code, aus }));
  });
}

try {
  // ---------- .dockerignore ----------
  const regeln = (await lesen('.dockerignore')).split('\n').map((z) => z.trim()).filter((z) => z && !z.startsWith('#'));
  ok(regeln[0] === '*', '.dockerignore ist eine Erlaubnisliste (beginnt mit *)');
  const erlaubt = regeln.filter((z) => z.startsWith('!')).map((z) => z.slice(1));
  ok(!erlaubt.some((z) => /welten|transkripte|sitzungen|daten|\.env|zugang|Kompendium|vvd|scripts|docs|\.git|\*/i.test(z)), '.dockerignore lässt keine privaten Ordner zu');

  // ---------- zweite Stufe nachstellen ----------
  const [stufe1, stufe2] = (await lesen('Dockerfile')).split(/^FROM /m).slice(1);
  const kopien1 = [...stufe1.matchAll(/^COPY (?!--from)(.+)$/gm)].flatMap((m) => m[1].split(/\s+/).slice(0, -1));
  ok(kopien1.every((q) => erlaubt.includes(q.replace(/^\.\//, ''))), 'alles, was der Build kopiert, steht in .dockerignore als erlaubt');
  for (const [, zeile] of stufe2.matchAll(/^COPY (?:--from=bau )?(.+)$/gm)) {
    const teile = zeile.trim().split(/\s+/);
    const ziel = teile.pop();
    for (const q of teile) await kopieren(q, ziel.endsWith('/') && !q.includes('*') ? ziel + path.basename(q) : ziel);
  }
  ok(/^USER node$/m.test(stufe2) && /^VOLUME \/daten$/m.test(stufe2) && /^HEALTHCHECK /m.test(stufe2), 'Image läuft ohne Root, mit Datenordner als Volume und Healthcheck');
  ok(!/^(ENV|ARG).*(PASSWORT|TOKEN)/m.test(stufe1 + stufe2), 'keine Geheimnisse im Image');

  // ---------- starten ----------
  const ohne = await starten({});
  ok(ohne.code === 1 && /Container.*kein Passwort/.test(ohne.aus), 'im Container startet der Server nie ohne Passwort, auch nicht auf 127.0.0.1');
  const mit = await starten({ YGGDRASIL_PASSWORT: 'nur-fuer-den-test' });
  ok(mit.laeuft === true, 'der Inhalt des Images reicht zum Starten' + (mit.laeuft ? '' : `: ${mit.aus}`));
  if (mit.laeuft) {
    const befehl = JSON.parse(/^HEALTHCHECK[\s\S]*?CMD (\[.*\])$/m.exec(stufe2)[1]);
    const gesund = await new Promise((r) => spawn(process.execPath, befehl.slice(1), { env: { ...process.env, PORT: String(PORT) } }).on('close', r));
    ok(gesund === 0, 'Befehl des Healthchecks meldet „gesund“');
    const B = `http://127.0.0.1:${PORT}`;
    const an = await fetch(`${B}/api/zugang`, { method: 'POST', body: JSON.stringify({ passwort: 'nur-fuer-den-test' }) });
    const kopf = { cookie: an.headers.get('set-cookie')?.split(';')[0] ?? '' };
    await fetch(`${B}/api/welten`, { method: 'POST', headers: kopf, body: JSON.stringify({ name: 'Image' }) });
    ok((await fetch(`${B}/api/welten/Image`, { headers: kopf })).status === 200, 'Welt anlegen und laden');
    ok((await fetch(`${B}/api/welten/Image/bibliothek`, { headers: kopf })).status === 200, 'Bibliothek (Daten aus src/bibliothek) antwortet');
    ok((await fetch(`${B}/`)).status === 200, 'Oberfläche wird ausgeliefert');
  }
} catch (err) {
  console.error(err);
  fehler++;
} finally {
  if (kind && kind.exitCode === null) await new Promise((r) => (kind.once('close', r), kind.kill()));
  await fs.rm(image, { recursive: true, force: true });
}
console.log(fehler ? `\n${fehler} Prüffall/-fälle fehlgeschlagen` : '\nAlle Prüffälle bestanden');
process.exit(fehler ? 1 : 0);
