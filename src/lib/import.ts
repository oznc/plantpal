import { File } from 'expo-file-system';
import { ImportData, ImportRow, parseImport } from './importFile';
import { photoFile, storeImported } from './photos';
import { nowIso, saveAll } from './repo';

/** Lets the user choose an export file. Returns null when cancelled. */
export async function pickImport(): Promise<ImportData | null> {
  const r = await File.pickFileAsync({ mimeTypes: ['application/json', 'text/plain', 'application/octet-stream'] });
  if (r.canceled) return null;
  const data = parseImport(await r.result.text(), nowIso());
  if (data.plants.length === 0) throw new Error('There are no plants in this file.');
  return data;
}

/** Stores everything from the file. Returns the number of photos that couldn't be read. */
export async function importPlants(data: ImportData): Promise<number> {
  const bad = new Set<string>();
  const added: string[] = [];
  for (const p of data.photos) {
    if (!photoFile(p.row.id).exists) added.push(p.row.id);
    try {
      await storeImported(p.row.id, p.image);
    } catch {
      bad.add(p.row.id);
    }
  }
  const photos = data.photos.filter((p) => !bad.has(p.row.id)).map((p): ImportRow => ({ ...p.row, uploaded: 0 }));
  const cover = (plantId: string, id: unknown) => (id && !bad.has(String(id)) ? id : photos.find((p) => p.plant_id === plantId)?.id ?? null);
  const plants = data.plants.map((p) => ({ ...p, cover_photo_id: cover(p.id, p.cover_photo_id) }));
  const rows = [
    ...data.rooms.map((row) => ({ table: 'rooms' as const, row })),
    ...data.types.map((row) => ({ table: 'plant_types' as const, row })),
    ...plants.map((row) => ({ table: 'plants' as const, row })),
    ...photos.map((row) => ({ table: 'plant_photos' as const, row })),
    ...data.events.map((row) => ({ table: 'care_events' as const, row })),
    ...data.holidays.map((row) => ({ table: 'holidays' as const, row })),
    ...data.advice.map((row) => ({ table: 'holiday_advice' as const, row })),
  ];
  try {
    await saveAll(rows.map(({ table, row }) => ({ table, row: { ...row, deleted_at: null } })));
  } catch (e) {
    for (const id of added) if (photoFile(id).exists) photoFile(id).delete();
    throw e;
  }
  return bad.size;
}
