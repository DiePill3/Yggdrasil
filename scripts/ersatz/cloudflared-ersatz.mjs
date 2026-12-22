// Ersatz für cloudflared in den Prüffällen (P18): kein Netz, nichts wird geöffnet. Gibt eine Versionszeile aus bzw. tut so,
// als liefe ein Schneller Tunnel, und schreibt dabei eine erfundene trycloudflare-Adresse auf stderr (wie das Original).
const args = process.argv.slice(2);
if (args.includes('--version')) {
  console.log('cloudflared version 0.0.0-ersatz (Prüffall)');
  process.exit(0);
}
if (args[0] === 'tunnel') {
  const ziel = args[args.indexOf('--url') + 1] ?? '?';
  console.error(`INF Ersatz-Tunnel für ${ziel}`);
  setTimeout(() => {
    console.error('INF +----------------------------------------------+');
    console.error('INF |  https://ersatz-probe-tunnel.trycloudflare.com |');
    console.error('INF +----------------------------------------------+');
  }, 300);
  setInterval(() => {}, 1000);
  process.on('SIGTERM', () => process.exit(0));
} else {
  process.exit(1);
}
