import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { getDb, write } from './db';
import { notifyChanged } from './events';
import { listPhotos, newId, nowIso, save } from './repo';
import type { Plant, PlantPhoto } from './types';

// Photos are JPEG files in the app's own folder, named after their row id.

const folder = new Directory(Paths.document, 'photos');

export function photoFile(id: string): File {
  if (!folder.exists) folder.create({ intermediates: true, idempotent: true });
  return new File(folder, `${id}.jpg`);
}

export const photoUri = (id: string | null) => (id ? photoFile(id).uri : null);

/** Opens the camera or the gallery. Returns a JPEG of at most 1280 px, or null when cancelled. */
export async function pickPhoto(from: 'camera' | 'library'): Promise<string | null> {
  if (from === 'camera') {
    const { granted } = await ImagePicker.requestCameraPermissionsAsync();
    if (!granted) throw new Error('PlantPal needs access to the camera. You can allow it in the phone settings.');
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
  const r = from === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (r.canceled) return null;
  const { uri, width, height } = r.assets[0];
  return shrink(uri, width, height);
}

async function shrink(uri: string, width: number, height: number): Promise<string> {
  const image = ImageManipulator.manipulate(uri);
  if (Math.max(width, height) > 1280) image.resize(width >= height ? { width: 1280 } : { height: 1280 });
  const rendered = await image.renderAsync();
  return (await rendered.saveAsync({ compress: 0.8, format: SaveFormat.JPEG })).uri;
}

/** Stores a photo from an export file under the given id. */
export async function storeImported(id: string, base64: string): Promise<void> {
  const temp = new File(Paths.cache, `import-${id}`);
  try {
    await temp.write(base64, { encoding: 'base64' });
    const size = await ImageManipulator.manipulate(temp.uri).renderAsync();
    const small = new File(await shrink(temp.uri, size.width, size.height));
    const target = photoFile(id);
    if (target.exists) target.delete();
    await small.move(target);
  } finally {
    if (temp.exists) temp.delete();
  }
}

/** Stores a picked photo with the plant and makes it the cover if asked, or if there is none yet. */
export async function addPhoto(plantId: string, uri: string, asCover: boolean): Promise<PlantPhoto> {
  const id = newId();
  await new File(uri).copy(photoFile(id));
  const row = await save<PlantPhoto>('plant_photos', { id, plant_id: plantId, taken_at: nowIso(), uploaded: 0 });
  const plant = await (await getDb()).getFirstAsync<Plant>('SELECT * FROM plants WHERE id = ?', plantId);
  if (asCover || !plant?.cover_photo_id) await save<Plant>('plants', { id: plantId, cover_photo_id: id });
  return row;
}

export async function deletePhoto(p: PlantPhoto, coverId: string | null): Promise<void> {
  await save<PlantPhoto>('plant_photos', { id: p.id, deleted_at: nowIso() });
  if (coverId === p.id) {
    const next = (await listPhotos(p.plant_id))[0];
    await save<Plant>('plants', { id: p.plant_id, cover_photo_id: next?.id ?? null });
  }
  const f = photoFile(p.id);
  if (f.exists) f.delete();
}

/** Removes files whose photo or plant was deleted. */
export async function cleanUpPhotos(): Promise<void> {
  const gone = await (await getDb()).getAllAsync<{ id: string }>('SELECT id FROM plant_photos WHERE deleted_at IS NOT NULL');
  for (const { id } of gone) {
    const f = photoFile(id);
    if (f.exists) f.delete();
  }
}

export async function markUploaded(id: string): Promise<void> {
  await write((db) => db.runAsync('UPDATE plant_photos SET uploaded = 1 WHERE id = ?', id));
  notifyChanged();
}
