// Photo files in the browser: kept in IndexedDB. Addresses are made once at the start, so showing a photo needs no waiting.

const uris = new Map<string, string>();
let opened: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opened ??= new Promise((resolve, reject) => {
    const r = indexedDB.open('plantpal-photos', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('photos');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  return opened;
}

async function store<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('photos', mode);
    const r = work(tx.objectStore('photos'));
    tx.oncomplete = () => resolve(r.result);
    tx.onerror = tx.onabort = () => reject(tx.error ?? r.error);
  });
}

function remember(id: string, blob: Blob): void {
  const old = uris.get(id);
  if (old) URL.revokeObjectURL(old);
  uris.set(id, URL.createObjectURL(blob));
}

export async function openPhotos(): Promise<void> {
  const [ids, blobs] = await Promise.all([store('readonly', (s) => s.getAllKeys()), store<Blob[]>('readonly', (s) => s.getAll())]);
  ids.forEach((id, i) => remember(String(id), blobs[i]));
}

export const hasPhoto = (id: string): boolean => uris.has(id);
export const photoUri = (id: string | null): string | null => (id ? uris.get(id) ?? null : null);
export async function photoBytes(id: string): Promise<ArrayBuffer> {
  return (await store<Blob>('readonly', (s) => s.get(id))).arrayBuffer();
}

async function keep(id: string, blob: Blob): Promise<void> {
  await store('readwrite', (s) => s.put(blob, id));
  remember(id, blob);
}

export async function putPhoto(id: string, uri: string): Promise<void> {
  await keep(id, await (await fetch(uri)).blob());
}

export async function downloadPhoto(id: string, url: string): Promise<void> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`photo: ${r.status}`);
  await keep(id, await r.blob());
}

export async function removePhoto(id: string): Promise<void> {
  if (!uris.has(id)) return;
  await store('readwrite', (s) => s.delete(id));
  URL.revokeObjectURL(uris.get(id)!);
  uris.delete(id);
}

export async function readBase64(uri: string): Promise<string> {
  const blob = await (await fetch(uri)).blob();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

export const withBase64 = <T,>(base64: string, use: (uri: string) => Promise<T>): Promise<T> => use(`data:image/jpeg;base64,${base64}`);

export function pickText(): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = () => {
      const f = input.files?.[0];
      if (f) f.text().then(resolve, reject);
      else resolve(null);
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}

export async function uploadJpeg(url: string, uri: string, field: string, parameters: Record<string, string>): Promise<{ status: number; body: string }> {
  const form = new FormData();
  form.append(field, await (await fetch(uri)).blob(), 'plant.jpg');
  for (const [k, v] of Object.entries(parameters)) form.append(k, v);
  const r = await fetch(url, { method: 'POST', body: form });
  return { status: r.status, body: await r.text() };
}
