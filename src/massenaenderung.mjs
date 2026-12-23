// Mehrere Karten gemeinsam ändern (P30): eine Änderung an den Angaben einer Karte ausrechnen. Dieselbe Datei nutzt die Vorschau im
// Browser und der Server (server/massenaenderung.mjs), damit beide dasselbe tun. Reines JavaScript, Typen in massenaenderung.d.mts.
//
// Eine Änderung betrifft genau eine Stelle (`feldStand`). Der Server vergleicht nur diese Stelle mit dem, was die Spielleitung in der
// Vorschau gesehen hat, und schreibt sie in den neuesten Stand der Karte. Alles andere, was inzwischen jemand geändert hat, bleibt.

const norm = (s) => String(s ?? '').trim().toLowerCase();
const text = (s) => String(s ?? '').replace(/[\r\n\t]+/g, ' ').trim();

export const NAME_MAX = 100;
export const WERT_MAX = 2000;
const OPTIONEN_MAX = 100;
const ARTEN = ['text', 'zahl', 'auswahl', 'datum', 'verweis'];

const eigenschaften = (meta) => (Array.isArray(meta?.eigenschaften) ? meta.eigenschaften.filter((e) => e && typeof e === 'object') : []);
const texte = (w) => (Array.isArray(w) ? w : w === undefined || w === null || w === '' ? [] : [w]).map(String);
const mitKomma = (s) => s.split(',').map(text).filter(Boolean);

/** Prüft und bereinigt eine Änderung aus einer Anfrage; wirft bei Unsinn einen Error mit lesbarem Text. */
export function aenderungPruefen(a) {
  if (!a || typeof a !== 'object') throw new Error('Änderung fehlt');
  const kurz = (w, max, was, leerErlaubt = false) => {
    if (typeof w !== 'string') throw new Error(`${was} fehlt`);
    const t = text(w);
    if (!t && !leerErlaubt) throw new Error(`${was} fehlt`);
    if (t.length > max) throw new Error(`${was} ist zu lang (höchstens ${max} Zeichen)`);
    return t;
  };
  switch (a.art) {
    case 'eigenschaft': {
      const eig = ARTEN.includes(a.eig) ? a.eig : 'text';
      const wert = kurz(a.wert, WERT_MAX, 'Wert');
      if (eig === 'zahl' && !Number.isFinite(Number(wert.replace(',', '.')))) throw new Error('Der Wert ist keine Zahl');
      const optionen = Array.isArray(a.optionen) ? a.optionen.filter((o) => typeof o === 'string' && o.length <= NAME_MAX).slice(0, OPTIONEN_MAX) : [];
      return {
        art: 'eigenschaft',
        name: kurz(a.name, NAME_MAX, 'Name der Eigenschaft'),
        wert: eig === 'zahl' ? wert.replace(',', '.') : wert,
        eig,
        ...(eig === 'auswahl' && optionen.length ? { optionen } : {}),
        ...(eig === 'verweis' && typeof a.verweisTyp === 'string' && /^[a-z0-9-]{1,60}$/.test(a.verweisTyp) ? { verweisTyp: a.verweisTyp } : {}),
      };
    }
    case 'eigenschaft-leeren':
      return { art: a.art, name: kurz(a.name, NAME_MAX, 'Name der Eigenschaft') };
    case 'tag-dazu':
    case 'tag-weg': {
      const tag = kurz(a.tag, NAME_MAX, 'Tag').replace(/^#/, '');
      if (!tag || tag.includes(',')) throw new Error('Bitte genau einen Tag ohne Komma angeben');
      return { art: a.art, tag };
    }
    case 'untertyp':
      return { art: 'untertyp', wert: kurz(a.wert, NAME_MAX, 'Untertyp', true) };
    case 'verborgen':
      if (typeof a.wert !== 'boolean') throw new Error('Sichtbarkeit fehlt');
      return { art: 'verborgen', wert: a.wert };
    default:
      throw new Error('Unbekannte Änderung');
  }
}

/** Der jetzige Stand der Stelle, die eine Änderung trifft, als Text zum Vergleichen */
export function feldStand(meta, a) {
  switch (a.art) {
    case 'eigenschaft':
    case 'eigenschaft-leeren':
      return JSON.stringify(eigenschaften(meta).filter((e) => norm(e.name) === norm(a.name)).map((e) => texte(e.wert)));
    case 'tag-dazu':
    case 'tag-weg':
      return JSON.stringify(texte(meta?.tags).some((t) => norm(t) === norm(a.tag)));
    case 'untertyp':
      return JSON.stringify(text(meta?.untertyp));
    case 'verborgen':
      return JSON.stringify(meta?.verborgen === true);
    default:
      return '';
  }
}

/** Neue Angaben der Karte, oder null, wenn sich nichts ändert. `meta` selbst bleibt unberührt. */
export function aenderungAnwenden(meta, a) {
  switch (a.art) {
    case 'eigenschaft': {
      let da = false;
      let anders = false;
      const liste = eigenschaften(meta).map((e) => {
        if (da || norm(e.name) !== norm(a.name)) return e;
        da = true;
        const wert = e.art === 'verweis' ? mitKomma(a.wert) : a.wert;
        if (JSON.stringify(texte(e.wert)) === JSON.stringify(texte(wert))) return e;
        anders = true;
        return { ...e, wert };
      });
      if (da) return anders ? { ...meta, eigenschaften: liste } : null;
      const neu = { name: a.name, art: a.eig, wert: a.eig === 'verweis' ? mitKomma(a.wert) : a.wert, ...(a.optionen ? { optionen: a.optionen } : {}), ...(a.verweisTyp ? { verweisTyp: a.verweisTyp } : {}) };
      return { ...meta, eigenschaften: [...liste, neu] };
    }
    case 'eigenschaft-leeren': {
      let anders = false;
      const liste = eigenschaften(meta).map((e) => {
        if (norm(e.name) !== norm(a.name) || !texte(e.wert).some(Boolean)) return e;
        anders = true;
        return { ...e, wert: e.art === 'verweis' ? [] : '' };
      });
      return anders ? { ...meta, eigenschaften: liste } : null;
    }
    case 'tag-dazu':
      return texte(meta.tags).some((t) => norm(t) === norm(a.tag)) ? null : { ...meta, tags: [...texte(meta.tags), a.tag] };
    case 'tag-weg': {
      const tags = texte(meta.tags);
      const rest = tags.filter((t) => norm(t) !== norm(a.tag));
      return rest.length === tags.length ? null : { ...meta, tags: rest };
    }
    case 'untertyp':
      return text(meta.untertyp) === a.wert ? null : { ...meta, untertyp: a.wert || undefined };
    case 'verborgen':
      return (meta.verborgen === true) === a.wert ? null : { ...meta, verborgen: a.wert || undefined };
    default:
      return null;
  }
}
