import type { Card, Welt } from './types';

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.fehler || `Fehler ${res.status}`);
  return data as T;
}

const w = (welt: string) => `/api/welten/${encodeURIComponent(welt)}`;

export const api = {
  welten: () => call<string[]>('GET', '/api/welten'),
  weltAnlegen: (name: string) => call<{ name: string }>('POST', '/api/welten', { name }),
  welt: (welt: string) => call<Welt>('GET', w(welt)),
  ordnerAnlegen: (welt: string, pfad: string) => call<{ pfad: string }>('POST', `${w(welt)}/ordner`, { pfad }),
  speichern: (welt: string, card: Partial<Card>) => call<Card>('PUT', `${w(welt)}/cards`, { card }),
  loeschen: (welt: string, id: string) =>
    call<{ ok: true }>('DELETE', `${w(welt)}/cards?id=${encodeURIComponent(id)}`),
};
