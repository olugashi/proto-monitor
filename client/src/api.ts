import type { AboutInfo, CatalogEntry, IcdSchemaNode, MessageEnvelope, TypeStat } from './types';

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return (await res.json()) as T;
}

/** POST a single file as multipart/form-data. Lets the browser set the boundary Content-Type. */
async function postFile(url: string, field: string, file: File): Promise<void> {
  const form = new FormData();
  form.append(field, file);
  const res = await fetch(url, { method: 'POST', body: form });
  if (!res.ok) {
    // Surface the server's error message when it sends one.
    let detail = `${res.status} ${res.statusText}`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body?.error) detail = body.error;
    } catch {
      /* non-JSON error body */
    }
    throw new Error(detail);
  }
}

export const api = {
  about: () => getJson<AboutInfo>('/api/about'),
  catalog: () => getJson<CatalogEntry[]>('/api/catalog'),
  stats: () => getJson<TypeStat[]>('/api/stats'),
  schema: (msgType: string) => getJson<IcdSchemaNode>(`/api/schema/${encodeURIComponent(msgType)}`),
  latest: (msgType: string) => getJson<MessageEnvelope>(`/api/messages/${encodeURIComponent(msgType)}/latest`),
  history: (msgType: string, take = 200) =>
    getJson<MessageEnvelope[]>(`/api/messages/${encodeURIComponent(msgType)}/history?take=${take}`),
  uploadIcd: (file: File) => postFile('/api/icd', 'file', file),
  health: async (): Promise<boolean> => {
    try {
      const res = await fetch('/health');
      return res.ok;
    } catch {
      return false;
    }
  },
};
