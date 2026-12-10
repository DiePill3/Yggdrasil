// Spieler einer Welt (Datei .spieler.json) und was Spieler vom Server zu sehen bekommen.
// Die Sichtbarkeitsregeln sind dieselben wie im Wiki (src/wiki.ts): keine Karten mit meta.verborgen,
// keine GM-Abschnitte, keine Verweise auf verborgene Karten, keine vor dem Wiki verborgenen Dokumente.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { HttpError, worldDir, exists, loadWorld, listTypes, mediumInfo, tischLesen } from './store.mjs';

const DATEI = '.spieler.json';

// ---------- Spielerliste ----------

/** [{ id, name, schluessel, charakter? }] – fehlt die Datei, gibt es keine Spieler. */
export async function spielerListe(world) {
  try {
    const j = JSON.parse(await fs.readFile(path.join(worldDir(world), DATEI), 'utf8'));
    return Array.isArray(j) ? j.filter((s) => s && s.id && s.schluessel) : [];
  } catch {
    return [];
  }
}

async function schreiben(world, liste) {
  await fs.writeFile(path.join(worldDir(world), DATEI), JSON.stringify(liste, null, 2) + '\n', 'utf8');
}

const neuerSchluessel = () => crypto.randomBytes(24).toString('base64url');

/**
 * Legt einen Spieler an (ohne id) oder ändert Name/Charakter. `neuerSchluessel: true` macht den alten
 * Einladungslink ungültig und meldet den Spieler ab.
 */
export async function spielerSpeichern(world, eingabe) {
  const root = worldDir(world);
  if (!(await exists(root))) throw new HttpError(404, 'Welt nicht gefunden');
  const name = String(eingabe?.name ?? '').trim();
  if (!name) throw new HttpError(400, 'Name fehlt');
  const charakter = String(eingabe?.charakter ?? '').trim();
  const liste = await spielerListe(world);
  let s = eingabe.id ? liste.find((x) => x.id === eingabe.id) : null;
  if (eingabe.id && !s) throw new HttpError(404, 'Spieler nicht gefunden');
  if (!s) {
    let id;
    do id = crypto.randomBytes(6).toString('base64url');
    while (liste.some((x) => x.id === id));
    s = { id, name, schluessel: neuerSchluessel() };
    liste.push(s);
  }
  s.name = name;
  if (charakter) s.charakter = charakter;
  else delete s.charakter;
  if (eingabe.neuerSchluessel) s.schluessel = neuerSchluessel();
  await schreiben(world, liste);
  return s;
}

export async function spielerLoeschen(world, id) {
  const liste = await spielerListe(world);
  if (!liste.some((s) => s.id === id)) throw new HttpError(404, 'Spieler nicht gefunden');
  await schreiben(world, liste.filter((s) => s.id !== id));
}

const gleich = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};

/** Spieler zum Schlüssel aus dem Einladungslink, sonst null. */
export async function spielerZumSchluessel(world, schluessel) {
  if (typeof schluessel !== 'string' || !schluessel) return null;
  let liste;
  try {
    liste = await spielerListe(world);
  } catch {
    return null; // ungültiger Weltname
  }
  return liste.find((s) => gleich(s.schluessel, schluessel)) ?? null;
}

/** Kurzer Fingerabdruck des Schlüssels fürs Cookie: ein neuer Schlüssel macht alte Cookies ungültig. */
export const fingerabdruck = (schluessel) =>
  crypto.createHash('sha256').update('wb-spieler\0' + schluessel).digest('base64url').slice(0, 16);

// ---------- Was Spieler sehen ----------

const norm = (s) => String(s ?? '').trim().toLowerCase();

function index(cards) {
  const map = new Map();
  for (const c of cards) for (const a of Array.isArray(c.meta.aliase) ? c.meta.aliase : []) if (!map.has(norm(a))) map.set(norm(a), c);
  for (const c of cards) map.set(norm(c.meta.titel), c); // Titel gewinnt vor Alias
  return (name) => map.get(norm(name));
}

const GM_MARKE = /\[GM\]|\(GM\)\s*$/i;
const istGm = (meta, titel) => !!titel && ((Array.isArray(meta.gm) && meta.gm.includes(titel)) || GM_MARKE.test(titel));

function zerlege(md) {
  const out = [];
  let cur = { titel: '', text: '' };
  for (const zeile of String(md || '').split(/\r?\n/)) {
    const h = zeile.match(/^##\s+(.+?)\s*$/);
    if (h) {
      if (cur.titel || cur.text.trim()) out.push(cur);
      cur = { titel: h[1], text: '' };
    } else cur.text += zeile + '\n';
  }
  if (cur.titel || cur.text.trim()) out.push(cur);
  return out.map((a) => ({ ...a, text: a.text.trim() }));
}

const zusammen = (abschnitte) =>
  abschnitte
    .map((a) => [a.titel ? `## ${a.titel.trim()}` : '', a.text.trim()].filter(Boolean).join('\n\n'))
    .filter(Boolean)
    .join('\n\n');

/** Ersetzt in Werkzeug-Daten jeden Text, der genau eine verborgene Karte benennt, durch „…“ (wie die Wiki-Vorschauen). */
function schwaerzen(wert, geheim) {
  if (typeof wert === 'string') return wert.length <= 200 && geheim(wert) ? '…' : wert;
  if (Array.isArray(wert)) return wert.map((w) => schwaerzen(w, geheim));
  if (wert && typeof wert === 'object') return Object.fromEntries(Object.entries(wert).map(([k, w]) => [k, schwaerzen(w, geheim)]));
  return wert;
}

/** „Nur DM“ aus Bildkarte/Kartenmaler entfernen – gleiche Regel wie `ohneNurDm` in src/wiki.ts. */
function ohneNurDm(daten) {
  if (!daten || typeof daten !== 'object' || !Array.isArray(daten.ebenen) || !daten.ebenen.length) return daten;
  const ebenen = daten.ebenen;
  const ids = new Set(ebenen.map((e) => e?.id));
  const dm = new Set(ebenen.filter((e) => e?.nurDm === true).map((e) => e.id));
  const geheim = (o) => {
    if (!o || typeof o !== 'object') return false;
    if (o.nurDm === true) return true;
    if (!('ebene' in o)) return false;
    return dm.has(ids.has(o.ebene) ? o.ebene : ebenen[0]?.id);
  };
  return Object.fromEntries(
    Object.entries(daten).map(([k, v]) => [k, k === 'ebenen' ? ebenen.filter((e) => e?.nurDm !== true) : Array.isArray(v) ? v.filter((o) => !geheim(o)) : v]),
  );
}

/** Die Welt, wie Spieler sie sehen dürfen. */
export function weltFuerSpieler({ cards, dokumente }) {
  const alle = index(cards);
  const geheim = (name) => alle(name)?.meta.verborgen === true;
  const ohneGeheim = (liste) => (Array.isArray(liste) ? liste.filter((n) => !geheim(n)) : liste);
  const sichtbar = cards
    .filter((c) => c.meta.verborgen !== true)
    .map((c) => {
      const { gm: _gm, hinweise: _hinweise, ...meta } = c.meta;
      if (Array.isArray(meta.eigenschaften))
        meta.eigenschaften = meta.eigenschaften.map((e) =>
          e?.art === 'verweis' && Array.isArray(e.wert) ? { ...e, wert: ohneGeheim(e.wert) } : e,
        );
      if (Array.isArray(meta.beziehungen)) meta.beziehungen = meta.beziehungen.filter((b) => !geheim(b?.zu));
      if (Array.isArray(meta.verknuepfungen)) meta.verknuepfungen = ohneGeheim(meta.verknuepfungen);
      return { ...c, meta, text: zusammen(zerlege(c.text).filter((a) => !istGm(c.meta, a.titel))) };
    });
  const doks = dokumente.filter((d) => d.verborgen !== true).map((d) => ({ ...d, daten: schwaerzen(ohneNurDm(d.daten), geheim) }));
  // Nur Ordner, in denen etwas Sichtbares liegt – Ordnernamen können selbst etwas verraten.
  const ordner = new Set();
  for (const x of [...sichtbar, ...doks]) {
    const teile = x.ordner ? x.ordner.split('/') : [];
    for (let i = 1; i <= teile.length; i++) ordner.add(teile.slice(0, i).join('/'));
  }
  return { ordner: [...ordner].sort((a, b) => a.localeCompare(b, 'de')), cards: sichtbar, dokumente: doks };
}

// Kurzer Zwischenspeicher: eine Seite lädt die Welt und gleich danach mehrere Bilder.
const zwischen = new Map(); // welt -> { bis, welt, json }
async function gefilterteWelt(world) {
  const z = zwischen.get(world);
  if (z && z.bis > Date.now()) return z;
  const welt = weltFuerSpieler(await loadWorld(world));
  const neu = { bis: Date.now() + 3000, welt, json: JSON.stringify(welt) };
  zwischen.set(world, neu);
  return neu;
}

/**
 * Anfragen von Spielern: nur lesen, nur die eigene Welt. Bilder nur, wenn etwas Sichtbares sie benutzt.
 * Schreibrouten kommen erst mit N4 (eigener Charakterbogen) dazu.
 */
export async function spielerAnfrage(req, res, { world, sub, datei }, sitzung, { send, sendeMedium }) {
  const lesen = req.method === 'GET' || req.method === 'HEAD';
  if (!world && lesen) return send(res, 200, [sitzung.welt]);
  if (world !== sitzung.welt) throw new HttpError(403, 'Diese Welt ist für dich nicht freigegeben');
  if (lesen && !sub) return send(res, 200, (await gefilterteWelt(world)).welt);
  if (lesen && sub === 'typen') return send(res, 200, await listTypes(world));
  if (lesen && sub === 'tisch') {
    // Gezeigte Karte nur, wenn Spieler sie auch sonst sehen dürften – gefiltert wie der Rest der Welt
    const t = await tischLesen(world);
    const dokument = t.gezeigt ? ((await gefilterteWelt(world)).welt.dokumente.find((d) => d.id === t.gezeigt) ?? null) : null;
    return send(res, 200, dokument ? { ...t, dokument } : { gezeigt: null, dokument: null });
  }
  if (lesen && sub === 'bilder' && datei) {
    // Ganzer Dateiname, nicht nur ein Teil davon („karte.png“ steckt auch in „1702-karte.png“)
    const genau = new RegExp(`(^|[^\\w.-])${datei.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\w.-])`);
    if (!genau.test((await gefilterteWelt(world)).json)) throw new HttpError(404, 'Datei nicht gefunden');
    return sendeMedium(req, res, await mediumInfo(world, datei));
  }
  throw new HttpError(403, 'Nur die Spielleitung darf das');
}
