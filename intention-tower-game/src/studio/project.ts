import type { Documents } from './documents';

export type Project = { files: Documents; revision: string };

export async function request<T>(id = '', method = 'GET', data?: unknown): Promise<T> {
  const res = await fetch(`/__studio${id ? `/${id}` : ''}`, {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  });
  const result = await res.json();
  if (!res.ok) throw new Error(result.error);
  return result;
}

// A history entry shares all unchanged documents with the previous one.
export interface History {
  past: Documents[];
  present: Documents;
  future: Documents[];
}

export function edit(h: History, file: string, value: unknown): History {
  return { past: [...h.past.slice(-79), h.present], present: { ...h.present, [file]: value }, future: [] };
}
