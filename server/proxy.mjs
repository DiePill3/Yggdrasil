// Vertrauenswürdige Proxys (P25): Von welchen Verbindungen gelten `X-Forwarded-*` und `CF-Connecting-IP`?
// Dieser Rechner (Loopback) zählt immer: Dort laufen cloudflared und `tailscale serve` (P18). Weitere Adressen oder Netze
// nennt YGGDRASIL_PROXY, z. B. „172.28.78.1, 10.0.0.0/24, fd00:1::/64“. Von allen anderen sind die Köpfe beliebig fälschbar.
// `CF-Connecting-IP` zählt nur mit YGGDRASIL_PROXY_CLOUDFLARE=1: Ein gewöhnlicher Reverse-Proxy reicht einen
// erfundenen Kopf des Besuchers unverändert durch.
import net from 'node:net';

/** Einheitliche Schreibweise: IPv4 in IPv6 (::ffff:1.2.3.4) als IPv4, ohne Zone (%eth0); keine Adresse → '' */
export function adresseNormal(roh) {
  const a = String(roh ?? '').trim().replace(/%.*$/, '').toLowerCase();
  const art = net.isIP(a);
  if (art === 4) return a;
  if (art !== 6) return '';
  const lang = new URL(`http://[${a}]/`).hostname.slice(1, -1); // gekürzte Standardform, IPv4-Teile als Hex
  const m = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(lang);
  if (!m) return lang;
  const [h, l] = [parseInt(m[1], 16), parseInt(m[2], 16)];
  return [h >> 8, h & 255, l >> 8, l & 255].join('.');
}

/** Ein Eintrag aus X-Forwarded-For: „1.2.3.4“, „1.2.3.4:5678“, „[2001:db8::1]:443“ → Adresse oder '' */
function stationLesen(roh) {
  const t = roh.trim().replace(/^"(.*)"$/, '$1');
  const m = /^\[([^\]]+)\](?::\d+)?$/.exec(t) ?? /^(\d+\.\d+\.\d+\.\d+):\d+$/.exec(t);
  return adresseNormal(m ? m[1] : t);
}

/** Liest die Liste aus YGGDRASIL_PROXY. Fehler nennen den Eintrag, damit der Server nicht mit halber Liste startet. */
export function proxyListe(text) {
  const liste = new net.BlockList();
  liste.addSubnet('127.0.0.0', 8, 'ipv4');
  liste.addAddress('::1', 'ipv6');
  const eintraege = String(text ?? '').split(/[\s,;]+/).filter(Boolean);
  for (const e of eintraege) {
    const [adresse, bits, zuviel] = e.split('/');
    const a = adresseNormal(adresse);
    const fehler = (grund) => new Error(`YGGDRASIL_PROXY: „${e}“ ${grund}. Erlaubt sind Adressen und Netze, z. B. 172.28.78.1 oder 10.0.0.0/24.`);
    if (!a || zuviel !== undefined) throw fehler('ist keine IP-Adresse und kein Netz');
    const v4 = net.isIP(a) === 4;
    const art = v4 ? 'ipv4' : 'ipv6';
    if (bits === undefined) {
      liste.addAddress(a, art);
      continue;
    }
    if (!/^\d{1,3}$/.test(bits)) throw fehler('hat keine gültige Netzgröße');
    const n = Number(bits) - (v4 && adresse.includes(':') ? 96 : 0); // ::ffff:10.0.0.0/104 = 10.0.0.0/8
    if (n > (v4 ? 32 : 128) || n < 0) throw fehler('hat keine gültige Netzgröße');
    if (n === 0) throw fehler('würde jedem vertrauen; damit könnte jeder Besucher seine Adresse fälschen');
    liste.addSubnet(a, n, art);
  }
  return { anzahl: eintraege.length, vertraut: (roh) => {
    const a = adresseNormal(roh);
    return !!a && liste.check(a, net.isIP(a) === 4 ? 'ipv4' : 'ipv6');
  } };
}

let proxys = proxyListe('');
let cloudflareKopf = false;

/** Beim Start aus der Umgebung lesen (index.mjs); wirft bei Tippfehlern. */
export function proxyEinrichten(umgebung = process.env) {
  proxys = proxyListe(umgebung.YGGDRASIL_PROXY);
  cloudflareKopf = /^(1|ja|true|an)$/i.test(String(umgebung.YGGDRASIL_PROXY_CLOUDFLARE ?? '').trim());
  return { anzahl: proxys.anzahl, cloudflareKopf };
}

export const istLoopback = (roh) => {
  const a = adresseNormal(roh);
  return a === '::1' || a.startsWith('127.');
};

/** Kommt die Verbindung von einem vertrauenswürdigen Proxy (oder von diesem Rechner)? */
export const vomProxy = (req) => proxys.vertraut(req.socket.remoteAddress);

/**
 * Adresse des Besuchers. Jeder Proxy hängt rechts an X-Forwarded-For an, von wem er die Anfrage bekam. Deshalb von
 * rechts lesen und nur vertrauenswürdige Stationen überspringen: Was der Besucher selbst mitschickt, steht weiter
 * links und zählt nicht. Bei einem unlesbaren Eintrag gilt die letzte sichere Station.
 */
export function besucherAdresse(req) {
  const direkt = adresseNormal(req.socket.remoteAddress) || '?';
  if (!vomProxy(req)) return direkt;
  if (cloudflareKopf) {
    const cf = adresseNormal(req.headers['cf-connecting-ip']);
    if (cf) return cf;
  }
  let letzte = direkt;
  const kette = String(req.headers['x-forwarded-for'] ?? '').split(',').reverse();
  for (const roh of kette) {
    const a = stationLesen(roh);
    if (!a) break;
    letzte = a;
    if (!proxys.vertraut(a)) break;
  }
  return letzte;
}

/** Erster Wert eines Weiterleitungs-Kopfes, nur vom vertrauenswürdigen Proxy, sonst '' */
export const proxyKopf = (req, name) => (vomProxy(req) ? String(req.headers[name] ?? '').split(',')[0].trim().toLowerCase() : '');
