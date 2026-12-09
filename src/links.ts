import { marked } from 'marked';
import DOMPurify from 'dompurify';
import type { Card } from './types';

const WIKILINK = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;

const norm = (s: string) => s.trim().toLowerCase();

/** Index aus Titeln und Aliasen, um Namen auf Cards aufzulösen. */
export function buildIndex(cards: Card[]) {
  const map = new Map<string, Card>();
  for (const c of cards) {
    for (const a of c.meta.aliase ?? []) if (!map.has(norm(a))) map.set(norm(a), c);
  }
  for (const c of cards) map.set(norm(c.meta.titel), c); // Titel gewinnt vor Alias
  return (name: string) => map.get(norm(name));
}

export type Resolve = ReturnType<typeof buildIndex>;

/** Alle Namen, auf die eine Card verweist. */
export function outgoing(card: Card): string[] {
  const names = new Set<string>();
  for (const v of card.meta.verknuepfungen ?? []) names.add(v);
  for (const b of card.meta.beziehungen ?? []) if (b?.zu) names.add(b.zu);
  for (const e of card.meta.eigenschaften ?? []) {
    if (e.art === 'verweis' && Array.isArray(e.wert)) for (const n of e.wert) if (n) names.add(n);
  }
  for (const m of card.text.matchAll(WIKILINK)) names.add(m[1].trim());
  return [...names];
}

/** Für jede Card: welche anderen Cards verweisen auf sie. */
export function buildBacklinks(cards: Card[], resolve: Resolve) {
  const back = new Map<string, Card[]>();
  for (const c of cards) {
    for (const name of outgoing(c)) {
      const target = resolve(name);
      if (!target || target.id === c.id) continue;
      const list = back.get(target.id) ?? [];
      if (!list.includes(c)) list.push(c);
      back.set(target.id, list);
    }
  }
  return back;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

/** Markdown in sicheres HTML; [[Name]] wird zu einem klickbaren Link. */
export function renderMarkdown(text: string, resolve: Resolve) {
  const pre = text.replace(WIKILINK, (_m, name: string, label?: string) => {
    const cls = resolve(name) ? 'wikilink' : 'wikilink fehlt';
    return `<a href="#" class="${cls}" data-link="${esc(name.trim())}">${esc((label ?? name).trim())}</a>`;
  });
  return DOMPurify.sanitize(marked.parse(pre, { async: false }) as string);
}
