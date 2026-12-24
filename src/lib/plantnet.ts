import { File, UploadType } from 'expo-file-system';
import { getSecret } from './secrets';

export type PlantMatch = { scientific: string; common: string | null; score: number };
export type IdentifyResult = { ok: true; matches: PlantMatch[] } | { ok: false; message: string };

export function readMatches(body: string): PlantMatch[] {
  const j = JSON.parse(body) as { results?: { score: number; species: { scientificNameWithoutAuthor: string; commonNames?: string[] } }[] };
  return (j.results ?? []).slice(0, 3).map((r) => ({
    scientific: r.species.scientificNameWithoutAuthor, common: r.species.commonNames?.[0] ?? null, score: Math.round(r.score * 100),
  }));
}

/** Sends one JPEG to Pl@ntNet. Only called after the user allowed it and tapped Identify. */
export async function identifyPlant(uri: string): Promise<IdentifyResult> {
  const key = await getSecret('plantnet_key');
  if (!key) return { ok: false, message: 'Add your free Pl@ntNet key in Settings to identify plants.' };
  try {
    const r = await new File(uri).upload(
      `https://my-api.plantnet.org/v2/identify/all?nb-results=3&lang=en&api-key=${encodeURIComponent(key)}`,
      { httpMethod: 'POST', uploadType: UploadType.MULTIPART, fieldName: 'images', mimeType: 'image/jpeg', parameters: { organs: 'auto' } },
    );
    if (r.status === 200) {
      const matches = readMatches(r.body);
      if (matches.length > 0) return { ok: true, matches };
    }
    if (r.status === 200 || r.status === 404) return { ok: false, message: "Couldn't recognise a plant in this photo. Try a closer photo of the leaves." };
    if (r.status === 401 || r.status === 403) return { ok: false, message: "The Pl@ntNet key in Settings doesn't work. Check it and try again." };
    if (r.status === 429) return { ok: false, message: "Today's Pl@ntNet limit is reached. Try again tomorrow." };
    return { ok: false, message: 'Pl@ntNet is busy right now. Try again later.' };
  } catch {
    return { ok: false, message: "Couldn't reach Pl@ntNet. Check your internet connection." };
  }
}
