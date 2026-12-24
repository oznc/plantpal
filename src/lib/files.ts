import { Directory, File, Paths, UploadType } from 'expo-file-system';

// Photo files on the phone: JPEGs in the app's own folder, named after their row id. The browser version is files.web.ts.

const folder = new Directory(Paths.document, 'photos');

function photoFile(id: string): File {
  if (!folder.exists) folder.create({ intermediates: true, idempotent: true });
  return new File(folder, `${id}.jpg`);
}

export async function openPhotos(): Promise<void> {}

export const hasPhoto = (id: string): boolean => photoFile(id).exists;
/** The address to show a photo with. */
export const photoUri = (id: string | null): string | null => (id ? photoFile(id).uri : null);
export const photoBytes = (id: string): Promise<ArrayBuffer> => photoFile(id).arrayBuffer();

export async function putPhoto(id: string, uri: string): Promise<void> {
  const target = photoFile(id);
  if (target.exists) target.delete();
  await new File(uri).copy(target);
}

export async function downloadPhoto(id: string, url: string): Promise<void> {
  await File.downloadFileAsync(url, photoFile(id));
}

export async function removePhoto(id: string): Promise<void> {
  const f = photoFile(id);
  if (f.exists) f.delete();
}

export const readBase64 = (uri: string): Promise<string> => new File(uri).base64();

/** Gives `use` an address for a base64 image, and cleans up afterwards. */
export async function withBase64<T>(base64: string, use: (uri: string) => Promise<T>): Promise<T> {
  const temp = new File(Paths.cache, `import-${Date.now()}-${Math.round(Math.random() * 1e6)}`);
  try {
    await temp.write(base64, { encoding: 'base64' });
    return await use(temp.uri);
  } finally {
    if (temp.exists) temp.delete();
  }
}

/** Lets the user choose a text file. Returns null when cancelled. */
export async function pickText(): Promise<string | null> {
  const r = await File.pickFileAsync({ mimeTypes: ['application/json', 'text/plain', 'application/octet-stream'] });
  return r.canceled ? null : r.result.text();
}

export async function uploadJpeg(url: string, uri: string, field: string, parameters: Record<string, string>): Promise<{ status: number; body: string }> {
  return new File(uri).upload(url, { httpMethod: 'POST', uploadType: UploadType.MULTIPART, fieldName: field, mimeType: 'image/jpeg', parameters });
}
