// Gruppenkasse und Gruppeninventar (P16): GET/POST /api/welten/:w/gruppe[?dok=<id>] für Spielleitung und Spieler.
// Gespeichert als Werkzeug-Dokument der Art „gruppenkasse“ (Versionsverlauf, Block {{dok:…}}, Papierkorb wie jedes
// Werkzeug). Den Inhalt ändert nur diese Route – Aktion für Aktion, nacheinander je Welt, mit Rechteprüfung und
// Verlaufseintrag mit Namen. Regeln (Münzen, Aufteilen, Rechte) in src/gruppe.mjs.
// Gegenstände an Figuren geben = Gegenstand-Karte mit „Besitzer“ wie bei der Bibliothek (P13), Münzen = Bogen.
import crypto from 'node:crypto';
import { HttpError, loadWorld, saveCard, saveDokument, deleteCard, medienNamen } from './store.mjs';
import { aenderungMelden } from './ereignisse.mjs';
import { spielerListe, bogenFuerSpieler } from './spieler.mjs';
import { besitzerName, gegenstaende, gegenstandAnlegen } from './bibliothek.mjs';
import { fuerSpielerVerborgen } from '../src/sichtbarkeit.mjs';
import { ORDNER, ausfuehrung, preisVon, eigenschaft } from '../src/bibliothek/gegenstandKarte.mjs';
import {
  MAX_INVENTAR,
  MAX_VERLAUF,
  MUENZ_NAME,
  aufteilen,
  bezahlen,
  darfAktion,
  eintragNormal,
  gewichtLesen,
  gewichtText,
  gruppeDaten,
  hinzufuegen,
  istLeer,
  kpText,
  leereGruppe,
  muenzText,
  muenzen,
  summe,
  umrechnen,
  wertLesen,
  zusammenfassen,
} from '../src/gruppe.mjs';

export const ART = 'gruppenkasse';
const neueId = () => crypto.randomBytes(5).toString('hex');
const norm = (s) => String(s ?? '').trim().toLowerCase();

// ---------- Hilfen ----------

/** Aktionen je Welt nacheinander, damit gleichzeitige Buchungen sich nicht überschreiben */
const ketten = new Map();
function nacheinander(world, fn) {
  const vorher = ketten.get(world) ?? Promise.resolve();
  const p = vorher.then(fn, fn);
  ketten.set(world, p.catch(() => {}));
  return p;
}

const gruppenVon = (welt, spieler) =>
  welt.dokumente.filter((d) => d.art === ART && !(spieler && d.verborgen)).sort((a, b) => a.id.localeCompare(b.id));

const anzahlVon = (card) => Math.max(1, Number(String(eigenschaft(card.meta, 'Anzahl') ?? '').replace(',', '.')) || 1);
const besitzerVon = (card) => {
  const b = eigenschaft(card.meta, 'Besitzer');
  return (Array.isArray(b) ? b : b ? [b] : []).map((x) => String(x).trim()).filter(Boolean);
};
const gehoert = (card, name) => card.meta?.typ === 'gegenstand' && besitzerVon(card).some((b) => norm(b) === norm(name));

/** Eigenschaft setzen (vorhandene ersetzen, sonst anhängen) */
function eigSetzen(card, name, art, wert) {
  const eig = [...(card.meta.eigenschaften ?? [])];
  const i = eig.findIndex((x) => norm(x?.name) === norm(name));
  const neu = { name, art, wert };
  if (i >= 0) eig[i] = { ...eig[i], ...neu };
  else eig.push(neu);
  return { ...card, meta: { ...card.meta, eigenschaften: eig } };
}

const anzeigeName = (wer) => (wer.rolle === 'dm' ? 'Spielleitung' : wer.spieler?.name || 'Spieler');

/** Bibliothekseintrag als Inventarzeile: Name, Gewicht und Wert aus dem Katalog (wie auf der Gegenstand-Karte) */
async function ausBibliothek(bib) {
  const katalog = await gegenstaende();
  const e = katalog.get(String(bib?.id ?? ''));
  if (!e) throw new HttpError(404, 'Diesen Gegenstand gibt es in der Bibliothek nicht');
  const variante = String(bib.variante || e.varianten?.[0]?.id || '');
  if (variante && !(e.varianten ?? []).some((v) => v.id === variante)) throw new HttpError(400, 'Unbekannte Ausführung');
  const basisId = String(bib.basis ?? '');
  if (basisId && !(e.basis ?? []).includes(basisId)) throw new HttpError(400, 'Dieser Grundgegenstand passt nicht');
  const basis = basisId ? (katalog.get(basisId) ?? null) : null;
  const g = ausfuehrung(e, variante);
  return {
    name: basis ? `${g.name} (${basis.name})` : g.name,
    bib: { id: e.id, ...(variante ? { variante } : {}), ...(basis ? { basis: basis.id } : {}) },
    gewicht: basis?.gewicht ?? g.gewicht ?? null,
    wert: preisVon(g, basis).kp,
  };
}

/** Schlüssel „srd:…“ einer Karte mit dem Katalog in id/variante/basis zerlegen (Basis ohne Variante ist möglich) */
async function bibAusKarte(card) {
  const s = String(eigenschaft(card.meta, 'Bibliothek') ?? '');
  const t = s.split(':');
  if (t[0] !== 'srd' || !t[1]) return null;
  const e = (await gegenstaende()).get(t[1]);
  if (!e) return null;
  const rest = t.slice(2);
  const variante = rest.find((x) => (e.varianten ?? []).some((v) => v.id === x));
  const basis = rest.find((x) => (e.basis ?? []).includes(x));
  return { id: e.id, ...(variante ? { variante } : {}), ...(basis ? { basis } : {}) };
}

// ---------- Stand ----------

/** Bögen der Gruppe: eingestellte Mitglieder, sonst die Bögen der eingeladenen Spieler; die eigene Figur immer */
async function figurenVon(world, welt, daten, eigeneId) {
  const boegen = welt.dokumente.filter((d) => d.art === 'charakterbogen5e');
  let ids = daten.mitglieder.filter((id) => boegen.some((b) => b.id === id));
  if (!daten.mitglieder.length) {
    ids = [];
    for (const s of await spielerListe(world)) {
      const b = bogenFuerSpieler(welt, s.charakter);
      if (b && !ids.includes(b.id)) ids.push(b.id);
    }
  }
  if (eigeneId && !ids.includes(eigeneId)) ids.push(eigeneId);
  return ids.map((id) => boegen.find((b) => b.id === id)).filter(Boolean);
}

async function standVon(world, wer, dokId) {
  const welt = await loadWorld(world);
  const spieler = wer.rolle === 'spieler';
  const gruppen = gruppenVon(welt, spieler);
  const dok = (dokId ? gruppen.find((g) => g.id === dokId) : gruppen[0]) ?? null;
  if (dokId && !dok) throw new HttpError(404, 'Diese Gruppenkasse gibt es nicht');
  const eigeneId = spieler ? (bogenFuerSpieler(welt, wer.spieler.charakter)?.id ?? null) : null;
  const daten = dok ? gruppeDaten(dok.daten) : null;
  const recht = spieler ? (daten?.rechte ?? 'ansehen') : 'alles';
  const figuren = [];
  if (daten) {
    const karten = welt.cards.filter((c) => c.meta?.typ === 'gegenstand' && (!spieler || !fuerSpielerVerborgen(c.meta)));
    for (const b of await figurenVon(world, welt, daten, eigeneId)) {
      const eigen = b.id === eigeneId;
      const name = besitzerName(welt, b.id) || b.titel;
      const voll = !spieler || eigen;
      figuren.push({
        id: b.id,
        name,
        eigen,
        ...(voll ? { muenzen: muenzen(b.daten?.muenzen) } : {}),
        ...(voll || recht === 'alles'
          ? {
              besitz: karten
                .filter((c) => gehoert(c, name))
                .map((c) => ({ id: c.id, titel: c.meta.titel, anzahl: anzahlVon(c), bib: !!eigenschaft(c.meta, 'Bibliothek') })),
            }
          : {}),
      });
    }
  }
  return {
    dok: dok ? { id: dok.id, titel: dok.titel, ...(dok.verborgen ? { verborgen: true } : {}) } : null,
    gruppen: gruppen.map((g) => ({ id: g.id, titel: g.titel })),
    daten,
    figuren,
    ...(spieler ? {} : { boegen: welt.dokumente.filter((d) => d.art === 'charakterbogen5e').map((d) => ({ id: d.id, titel: d.titel })) }),
    rolle: spieler ? 'spieler' : 'dm',
    recht,
    ich: anzeigeName(wer),
  };
}

// ---------- Aktionen ----------

const meldeDok = (req, world, d, alt) =>
  aenderungMelden(req, world, { art: 'dokument', alt: alt ?? d.id, neu: d.id, verborgen: d.verborgen === true, typ: d.art });
const meldeKarte = (req, world, card, alt) =>
  aenderungMelden(req, world, { art: 'karte', alt, neu: card?.id, verborgen: card ? fuerSpielerVerborgen(card.meta) : undefined });

async function bogenMuenzenSetzen(req, world, bogen, m) {
  const daten = bogen.daten && typeof bogen.daten === 'object' ? bogen.daten : {};
  const g = await saveDokument(world, { ...bogen, daten: { ...daten, muenzen: m } });
  await meldeDok(req, world, g);
  return g;
}

/** Namen von Bildern entfernen: Den Text schreiben auch Spieler, und eine Karte gibt genannte Bilder für alle frei (P28) */
const ohneBildnamen = (t) => String(t ?? '').replace(/[\p{L}\p{N}_.%-]+/gu, (w) => (medienNamen(w).size ? '…' : w));

/** Gegenstand-Karte aus einer freien Inventarzeile (Name, Wert, Gewicht, Notiz) */
function karteAusEintrag(e, besitzer, menge) {
  const eig = [
    { name: 'Besitzer', art: 'verweis', wert: besitzer ? [besitzer] : [] },
    { name: 'Anzahl', art: 'zahl', wert: String(menge) },
  ];
  if (e.wert !== null) eig.push({ name: 'Wert', art: 'text', wert: kpText(e.wert) });
  if (e.gewicht !== null) eig.push({ name: 'Gewicht', art: 'text', wert: gewichtText(e.gewicht) });
  return { ordner: ORDNER, meta: { titel: ohneBildnamen(e.name), typ: 'gegenstand', eigenschaften: eig }, text: ohneBildnamen(e.notiz) };
}

async function ausfuehren(req, world, wer, eingabe) {
  const op = String(eingabe?.op ?? '');
  const welt = await loadWorld(world);
  const spieler = wer.rolle === 'spieler';
  const ich = anzeigeName(wer);

  if (op === 'anlegen') {
    const grund = darfAktion(wer.rolle, 'ansehen', 'anlegen');
    if (grund) throw new HttpError(403, grund);
    const titel = String(eingabe.titel ?? '').trim().slice(0, 80) || 'Gruppenkasse';
    const g = await saveDokument(world, { art: ART, titel, ordner: '', daten: leereGruppe() });
    await meldeDok(req, world, g, null);
    return g.id;
  }

  const gruppen = gruppenVon(welt, spieler);
  const dok = eingabe.dok ? gruppen.find((g) => g.id === eingabe.dok) : gruppen[0];
  if (!dok) throw new HttpError(404, spieler ? 'Die Spielleitung hat noch keine Gruppenkasse angelegt' : 'Noch keine Gruppenkasse angelegt');
  const d = gruppeDaten(dok.daten);
  const recht = spieler ? d.rechte : 'alles';
  const eigeneId = spieler ? (bogenFuerSpieler(welt, wer.spieler.charakter)?.id ?? null) : null;
  const figuren = await figurenVon(world, welt, d, eigeneId);
  const figurHolen = (id) => {
    const b = figuren.find((f) => f.id === id);
    if (!b) throw new HttpError(404, 'Diese Figur gehört nicht zur Gruppe');
    return { bogen: b, name: besitzerName(welt, b.id) || b.titel, eigen: b.id === eigeneId };
  };
  const pruefen = (aktion, o) => {
    const grund = darfAktion(wer.rolle, recht, aktion, o);
    if (grund) throw new HttpError(403, grund);
  };
  const verlauf = (v) => d.verlauf.push({ id: neueId(), zeit: new Date().toISOString(), wer: ich, ...v });
  const zweck = (s, vorgabe) => String(s ?? '').trim().slice(0, 300) || vorgabe;
  const betragVon = (roh) => {
    const b = muenzen(roh);
    if (istLeer(b)) throw new HttpError(400, 'Betrag fehlt');
    return b;
  };
  const eintragHolen = (id) => {
    const e = d.inventar.find((x) => x.id === id);
    if (!e) throw new HttpError(404, 'Diesen Gegenstand gibt es im Gruppeninventar nicht (mehr)');
    return e;
  };
  const mengeVon = (roh, max) => {
    const n = roh === undefined ? max : Math.floor(Number(roh));
    if (!Number.isFinite(n) || n < 1) throw new HttpError(400, 'Ungültige Menge');
    if (n > max) throw new HttpError(400, `Es sind nur ${max} Stück da`);
    return n;
  };
  /** Neue Zeile. Mit einer Karte verknüpft nur der Server selbst („zurueck“), nie eine Angabe aus der Anfrage. */
  const aufnehmen = async (roh) => {
    const basis = roh?.bib ? { ...(await ausBibliothek(roh.bib)), menge: roh.menge } : roh;
    if (!String(basis?.name ?? '').trim()) throw new HttpError(400, 'Name fehlt');
    if (d.inventar.length >= MAX_INVENTAR) throw new HttpError(400, 'Das Gruppeninventar ist voll');
    const r = hinzufuegen(d.inventar, { ...roh, ...basis, id: undefined, karte: undefined }, neueId);
    d.inventar = r.inventar;
    return eintragNormal({ ...basis, id: 'x' });
  };

  switch (op) {
    case 'buchen': {
      pruefen('buchen');
      const art = eingabe.art === 'ausgabe' ? 'ausgabe' : 'einnahme';
      const b = betragVon(eingabe.betrag);
      if (art === 'ausgabe') {
        const neu = bezahlen(d.kasse, b);
        if (!neu) throw new HttpError(400, `Nicht genug Geld in der Kasse (da sind ${muenzText(d.kasse)})`);
        d.kasse = neu;
      } else d.kasse = summe(d.kasse, b);
      verlauf({ art, text: zweck(eingabe.text, art === 'ausgabe' ? 'Ausgabe' : 'Einnahme'), betrag: b, vorzeichen: art === 'ausgabe' ? -1 : 1 });
      break;
    }
    case 'umrechnen': {
      pruefen('umrechnen');
      const r = umrechnen(d.kasse, eingabe.von, eingabe.nach, eingabe.anzahl);
      if (r.fehler) throw new HttpError(400, r.fehler);
      d.kasse = r.kasse;
      verlauf({ art: 'umrechnen', text: `${r.verbraucht} ${MUENZ_NAME[eingabe.von]} in ${r.erhalten} ${MUENZ_NAME[eingabe.nach]} getauscht` });
      break;
    }
    case 'zusammenfassen': {
      pruefen('zusammenfassen');
      const vorher = muenzText(d.kasse);
      d.kasse = zusammenfassen(d.kasse);
      verlauf({ art: 'umrechnen', text: `In Gold umgerechnet: ${vorher} → ${muenzText(d.kasse)}` });
      break;
    }
    case 'aufteilen': {
      pruefen('aufteilen');
      const ids = [...new Set(Array.isArray(eingabe.figuren) ? eingabe.figuren : [])];
      if (!ids.length) throw new HttpError(400, 'Keine Figur ausgewählt');
      const ziele = ids.map(figurHolen);
      const art = eingabe.art === 'alle' ? 'alle' : 'gm';
      const { anteil, rest } = aufteilen(d.kasse, ziele.length, art);
      if (istLeer(anteil)) throw new HttpError(400, `Zu wenig ${art === 'gm' ? 'Gold' : 'Geld'} für ${ziele.length} Figuren`);
      for (const z of ziele) await bogenMuenzenSetzen(req, world, z.bogen, summe(muenzen(z.bogen.daten?.muenzen), anteil));
      const gesamt = muenzen(Object.fromEntries(Object.entries(anteil).map(([k, v]) => [k, v * ziele.length])));
      d.kasse = rest;
      verlauf({
        art: 'aufteilen',
        text: `${zweck(eingabe.text, 'Aufgeteilt')}: je ${muenzText(anteil)} an ${ziele.map((z) => z.name).join(', ')}${istLeer(rest) ? '' : ' – der Rest bleibt in der Kasse'}`,
        betrag: gesamt,
        vorzeichen: -1,
      });
      break;
    }
    case 'einzahlen':
    case 'auszahlen': {
      const f = figurHolen(eingabe.figur);
      pruefen(op, { eigen: f.eigen });
      const b = betragVon(eingabe.betrag);
      const imBogen = muenzen(f.bogen.daten?.muenzen);
      if (op === 'einzahlen') {
        const neu = bezahlen(imBogen, b);
        if (!neu) throw new HttpError(400, `${f.name} hat nicht genug Münzen (im Bogen: ${muenzText(imBogen)})`);
        await bogenMuenzenSetzen(req, world, f.bogen, neu);
        d.kasse = summe(d.kasse, b);
      } else {
        const neu = bezahlen(d.kasse, b);
        if (!neu) throw new HttpError(400, `Nicht genug Geld in der Kasse (da sind ${muenzText(d.kasse)})`);
        d.kasse = neu;
        await bogenMuenzenSetzen(req, world, f.bogen, summe(imBogen, b));
      }
      verlauf({
        art: op,
        text: zweck(eingabe.text, op === 'einzahlen' ? `${f.name} zahlt ein` : `An ${f.name} ausgezahlt`),
        betrag: b,
        vorzeichen: op === 'einzahlen' ? 1 : -1,
        figur: f.name,
      });
      break;
    }
    case 'hinzu': {
      pruefen('hinzu');
      const e = await aufnehmen(eingabe.eintrag ?? {});
      verlauf({ art: 'inventar', text: `${e.menge} × ${e.name} aufgenommen` });
      break;
    }
    case 'beute': {
      pruefen('beute');
      const liste = Array.isArray(eingabe.gegenstaende) ? eingabe.gegenstaende.slice(0, 100) : [];
      const m = muenzen(eingabe.muenzen);
      if (!liste.length && istLeer(m)) throw new HttpError(400, 'Keine Beute angegeben');
      const namen = [];
      for (const g of liste) {
        const e = await aufnehmen(g?.bib ? { bib: g.bib, menge: g.menge } : { name: g?.name, menge: g?.menge, gewicht: g?.gewicht, wert: g?.wert });
        namen.push(`${e.menge} × ${e.name}`);
      }
      d.kasse = summe(d.kasse, m);
      verlauf({
        art: 'beute',
        text: `${zweck(eingabe.text, 'Beute')}${namen.length ? ': ' + namen.join(', ') : ''}`,
        ...(istLeer(m) ? {} : { betrag: m, vorzeichen: 1 }),
      });
      break;
    }
    case 'aendern': {
      const e = eintragHolen(eingabe.id);
      const teil = eingabe.teil && typeof eingabe.teil === 'object' ? eingabe.teil : {};
      const erlaubt = ['name', 'menge', 'gewicht', 'wert', 'traeger', 'lagerort', 'notiz'];
      const neu = eintragNormal({ ...e, ...Object.fromEntries(Object.entries(teil).filter(([k]) => erlaubt.includes(k))) });
      const felder = erlaubt.filter((k) => neu[k] !== e[k]);
      if (!felder.length) return dok.id;
      pruefen('aendern', { felder });
      d.inventar = d.inventar.map((x) => (x.id === e.id ? neu : x));
      const was = felder.map((k) => ({ name: 'Name', menge: 'Menge', gewicht: 'Gewicht', wert: 'Wert', traeger: 'Träger', lagerort: 'Lagerort', notiz: 'Notiz' })[k]);
      verlauf({ art: 'inventar', text: `${neu.name}: ${was.join(', ')} geändert${felder.includes('traeger') ? ` (Träger: ${neu.traeger || 'niemand'})` : ''}` });
      break;
    }
    case 'entfernen': {
      pruefen('entfernen');
      const e = eintragHolen(eingabe.id);
      d.inventar = d.inventar.filter((x) => x.id !== e.id);
      verlauf({ art: 'inventar', text: `${e.menge} × ${e.name} aus dem Inventar entfernt` });
      break;
    }
    case 'geben': {
      const e = eintragHolen(eingabe.id);
      const f = figurHolen(eingabe.figur);
      pruefen('geben', { eigen: f.eigen });
      const menge = mengeVon(eingabe.menge, e.menge);
      const karte = e.karte ? welt.cards.find((c) => c.id === e.karte && c.meta?.typ === 'gegenstand') : null;
      if (karte && spieler && fuerSpielerVerborgen(karte.meta)) throw new HttpError(403, 'Diesen Gegenstand kann nur die Spielleitung vergeben');
      if (e.bib) {
        // Wie „Gegenstand aus der Bibliothek“ (P13): gleiche Karte beim selben Besitzer zählt hoch
        await gegenstandAnlegen(req, world, welt, { ...e.bib, anzahl: menge }, f.name, { fuerSpieler: spieler });
      } else if (karte && menge === e.menge) {
        const neu = await saveCard(world, eigSetzen(eigSetzen(karte, 'Besitzer', 'verweis', [f.name]), 'Anzahl', 'zahl', String(menge)));
        await meldeKarte(req, world, neu, karte.id);
      } else {
        const vorlage = karte
          ? { ordner: karte.ordner, meta: { ...karte.meta, angeheftet: undefined }, text: karte.text }
          : karteAusEintrag(e, f.name, menge);
        const neu = await saveCard(world, eigSetzen(eigSetzen(vorlage, 'Besitzer', 'verweis', [f.name]), 'Anzahl', 'zahl', String(menge)));
        await meldeKarte(req, world, neu, undefined);
        if (karte) {
          const rest = await saveCard(world, eigSetzen(karte, 'Anzahl', 'zahl', String(e.menge - menge)));
          await meldeKarte(req, world, rest, karte.id);
        }
      }
      d.inventar = menge === e.menge ? d.inventar.filter((x) => x.id !== e.id) : d.inventar.map((x) => (x.id === e.id ? { ...x, menge: x.menge - menge } : x));
      verlauf({ art: 'inventar', text: `${menge} × ${e.name} an ${f.name} gegeben`, figur: f.name });
      break;
    }
    case 'zurueck': {
      const f = figurHolen(eingabe.figur);
      pruefen('zurueck', { eigen: f.eigen });
      const karte = welt.cards.find((c) => c.id === eingabe.karte);
      if (!karte || !gehoert(karte, f.name) || (spieler && fuerSpielerVerborgen(karte.meta)))
        throw new HttpError(404, `Diese Karte gehört nicht ${f.name}`);
      const anzahl = anzahlVon(karte);
      const menge = mengeVon(eingabe.menge, anzahl);
      const bib = await bibAusKarte(karte);
      if (bib) {
        // Standard-Gegenstand: als Bibliothekszeile in die Gruppe, die Karte der Figur zählt herunter
        await aufnehmen({ bib, menge });
        if (menge === anzahl) {
          await deleteCard(world, karte.id); // in den Papierkorb
          await meldeKarte(req, world, null, karte.id);
        } else {
          const rest = await saveCard(world, eigSetzen(karte, 'Anzahl', 'zahl', String(anzahl - menge)));
          await meldeKarte(req, world, rest, karte.id);
        }
      } else {
        const werte = { name: karte.meta.titel, gewicht: gewichtLesen(eigenschaft(karte.meta, 'Gewicht')), wert: wertLesen(eigenschaft(karte.meta, 'Wert')) };
        if (menge === anzahl) {
          // Die Karte selbst gehört jetzt der Gruppe (Besitzer leer) und bleibt mit der Zeile verknüpft
          if (d.inventar.length >= MAX_INVENTAR) throw new HttpError(400, 'Das Gruppeninventar ist voll');
          const neu = await saveCard(world, eigSetzen(karte, 'Besitzer', 'verweis', []));
          await meldeKarte(req, world, neu, karte.id);
          d.inventar = [...d.inventar, eintragNormal({ ...werte, id: neueId(), karte: neu.id, menge })];
        } else {
          await aufnehmen({ ...werte, menge });
          const rest = await saveCard(world, eigSetzen(karte, 'Anzahl', 'zahl', String(anzahl - menge)));
          await meldeKarte(req, world, rest, karte.id);
        }
      }
      verlauf({ art: 'inventar', text: `${menge} × ${karte.meta.titel} von ${f.name} zurück in die Gruppe`, figur: f.name });
      break;
    }
    case 'einstellung': {
      pruefen('einstellung');
      const teile = [];
      if (eingabe.rechte !== undefined) {
        const r = ['ansehen', 'buchen', 'alles'].includes(eingabe.rechte) ? eingabe.rechte : null;
        if (!r) throw new HttpError(400, 'Unbekanntes Recht');
        if (r !== d.rechte) teile.push(`Spieler dürfen: ${{ ansehen: 'nur ansehen', buchen: 'buchen', alles: 'alles' }[r]}`);
        d.rechte = r;
      }
      if (eingabe.mitglieder !== undefined) {
        const boegen = new Set(welt.dokumente.filter((x) => x.art === 'charakterbogen5e').map((x) => x.id));
        const neu = [...new Set((Array.isArray(eingabe.mitglieder) ? eingabe.mitglieder : []).filter((id) => boegen.has(id)))];
        if (neu.join('|') !== d.mitglieder.join('|')) teile.push(neu.length ? `Mitglieder: ${neu.length} Bögen` : 'Mitglieder: Bögen der Spieler');
        d.mitglieder = neu;
      }
      if (!teile.length) return dok.id;
      verlauf({ art: 'einstellung', text: teile.join(' · ') });
      break;
    }
    default:
      throw new HttpError(400, 'Unbekannte Aktion');
  }

  d.verlauf = d.verlauf.slice(-MAX_VERLAUF);
  const g = await saveDokument(world, { ...dok, daten: d });
  await meldeDok(req, world, g);
  return g.id;
}

/** GET: Stand (Spieler: nur nicht verborgene Gruppen). POST: eine Aktion { op, dok?, … } → neuer Stand. */
export async function gruppeRoute(req, res, world, wer, { send, readBody }, url) {
  if (req.method === 'GET') return send(res, 200, await standVon(world, wer, url.searchParams.get('dok') || ''));
  if (req.method !== 'POST') throw new HttpError(405, 'Methode nicht erlaubt');
  const eingabe = await readBody(req);
  const id = await nacheinander(world, () => ausfuehren(req, world, wer, eingabe));
  return send(res, 200, await standVon(world, wer, id));
}

/**
 * Speichert die Spielleitung das Dokument über PUT …/dokumente (Titel, Ordner, Merker), bleibt der Inhalt der
 * gespeicherte: Kasse und Inventar ändert nur diese Route (sonst überschriebe ein offener Tab Buchungen der Spieler).
 */
export async function gruppeVorSpeichern(world, dokument) {
  if (dokument?.art !== ART || !dokument.id) return dokument;
  const alt = (await loadWorld(world)).dokumente.find((d) => d.id === dokument.id && d.art === ART);
  return alt ? { ...dokument, daten: alt.daten } : { ...dokument, daten: gruppeDaten(dokument.daten) };
}

