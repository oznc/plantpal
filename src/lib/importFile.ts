import { BUILT_IN, matchType, Position, Size, Sunlight } from './care';
import { addDays } from './dates';
import type { EventKind } from './types';

// Reads the export file of the PlantPal web app. Pure: no database or files, so it can be tested.

type Json = Record<string, unknown>;
type Fields = Record<string, string | number | null>;
export type ImportRow = Fields & { id: string };
export type ImportPhoto = { row: ImportRow; image: string };
export type ImportData = {
  hemisphere: 'north' | 'south';
  rooms: ImportRow[]; types: ImportRow[]; plants: ImportRow[]; photos: ImportPhoto[];
  events: ImportRow[]; holidays: ImportRow[]; advice: ImportRow[];
};

const SIZE: Record<string, Size> = { Small: 'small', Medium: 'medium', Large: 'large', ExtraLarge: 'xlarge' };
const POSITION: Record<string, Position> = { OnWindowsill: 'windowsill', NearWindow: 'near_window', MiddleOfRoom: 'middle', FarFromWindow: 'far' };
const SUNLIGHT: Record<string, Sunlight> = { LowLight: 'low', BrightIndirect: 'bright_indirect', DirectSun: 'direct' };
const KIND: Record<string, EventKind> = { Watered: 'watered', Fed: 'fed', Repotted: 'repotted', Pruned: 'pruned', Misted: 'misted', Note: 'note' };

// The web app leaves out fields that are empty, false or 0, and writes "no date" as 1900-01-01.
const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const int = (v: unknown) => (Number(v) > 0 ? Math.round(Number(v)) : null);
const flag = (v: unknown) => (v === true ? 1 : 0);
const day = (v: unknown) => {
  const d = text(v)?.slice(0, 10);
  return d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d > '1900-01-01' ? d : null;
};
const moment = (v: unknown) => {
  if (!day(v)) return null;
  const t = new Date(String(v));
  return Number.isNaN(t.getTime()) ? null : t.toISOString();
};
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.filter((x): x is Json => typeof x === 'object' && x !== null) : []);

/** Ids are derived from the web app's ids, so importing twice updates the plants instead of doubling them. */
const KINDS_OF_ID = ['room', 'type', 'plant', 'photo', 'event', 'holiday', 'advice', 'notes'] as const;
const hex = (n: unknown, length: number) => Math.trunc(Number(n) || 0).toString(16).padStart(length, '0');
export const key = (table: (typeof KINDS_OF_ID)[number], id: unknown, second: unknown = 0) =>
  `${hex(second, 8)}-${hex(KINDS_OF_ID.indexOf(table) + 1, 4)}-4000-8000-${hex(id, 12)}`;

export function parseImport(raw: string, now: string): ImportData {
  let file: Json;
  try {
    file = JSON.parse(raw) as Json;
  } catch {
    throw new Error('This is not a PlantPal export file.');
  }
  if (file?.Format !== 'plantpal-export') throw new Error('This is not a PlantPal export file.');
  if (file.Version !== 1) throw new Error('This file is from a newer PlantPal. Update the app first.');

  const rooms = list(file.Rooms).map((r) => ({ id: key('room', r.Id), name: text(r.Name) ?? 'Room' }));
  const roomIds = new Set(rooms.map((r) => r.id));

  // Built-in types exist in both apps; a user's own types are copied.
  const typeIds = new Map<string, string>();
  const types: ImportRow[] = [];
  for (const t of list(file.PlantTypes)) {
    const name = text(t.Name) ?? 'Plant';
    if (t.Source === 'BuiltIn') {
      const same = BUILT_IN.find((x) => x.name.toLowerCase() === name.toLowerCase()) ?? matchType(BUILT_IN, text(t.ScientificName) ?? '', name);
      if (same && same.water_days === int(t.WaterDays) && same.feed_days === int(t.FeedDays) && same.feed_in_winter === flag(t.FeedInWinter)) {
        typeIds.set(String(t.Id), same.id);
        continue;
      }
    }
    const id = key('type', t.Id);
    typeIds.set(String(t.Id), id);
    types.push({
      id, name, scientific_name: text(t.ScientificName), water_days: int(t.WaterDays) ?? 7, feed_days: int(t.FeedDays) ?? 30,
      feed_in_winter: flag(t.FeedInWinter), sunlight: SUNLIGHT[String(t.Sunlight)] ?? null, care_tip: text(t.CareTip),
      source: t.Source === 'AISuggested' ? 'ai' : 'user', ai_confidence: text(t.AIConfidence), needs_review: flag(t.NeedsReview),
    });
  }

  const photos: ImportPhoto[] = list(file.Photos)
    .map((p) => ({ row: { id: key('photo', p.Id), plant_id: key('plant', p.PlantId), taken_at: moment(p.TakenOn) ?? now }, image: (text(p.Image) ?? '').replace(/^data:[^,]*,/, '') }))
    .filter((p) => p.image);
  const photoIds = new Set(photos.map((p) => p.row.id));

  const events: ImportRow[] = [];
  const plants = list(file.Plants).map((p): ImportRow => {
    const id = key('plant', p.Id);
    const created = moment(p.CreatedOn) ?? now;
    const watered = day(p.LastWateredOn) ?? created.slice(0, 10);
    const interval = int(p.WaterOverrideDays) ?? int(p.AIWaterDays);
    // "Still moist" moved the next watering in the web app. The phone counts from the day it was checked.
    const next = day(p.NextWaterDate);
    const every = int(p.WaterIntervalDays) ?? interval;
    const from = next && every ? addDays(next, -every) : null;
    const room = key('room', p.RoomId);
    const cover = key('photo', p.CoverPhotoId);
    const notes = text(p.Notes);
    if (notes) events.push({ id: key('notes', p.Id), plant_id: id, kind: 'note', event_date: created.slice(0, 10), notes });
    return {
      id, created_at: created, name: text(p.Name) ?? 'Plant', type_id: typeIds.get(String(p.PlantTypeId)) ?? 'builtin:other',
      size: SIZE[String(p.Size)] ?? 'medium', position: POSITION[String(p.Position)] ?? 'near_window', room_id: roomIds.has(room) ? room : null,
      near_heat: flag(p.NearHeatSource), last_watered: watered, last_fed: day(p.LastFedOn), moist_on: from && from > watered && from <= now.slice(0, 10) ? from : null,
      needs_soil_check: flag(p.NeedsSoilCheck), ai_water_days: interval, ai_feed_days: int(p.AIFeedDays),
      care_suggestions: text(p.CareSuggestions), care_suggestions_at: moment(p.CareSuggestionsOn),
      health_notes: text(p.HealthNotes), health_notes_at: moment(p.HealthNotesOn), health_from_ai: flag(p.HealthNotesFromAI),
      identified_as: text(p.IdentifiedAs), identification_score: Number(p.IdentificationScore) || null,
      cover_photo_id: photoIds.has(cover) ? cover : photos.find((x) => x.row.plant_id === id)?.row.id ?? null, archived: flag(p.IsArchived),
    };
  });
  const plantIds = new Set(plants.map((p) => p.id));

  for (const e of list(file.CareEvents)) {
    const kind = KIND[String(e.Kind)];
    const date = day(e.EventDate);
    if (kind && date) events.push({ id: key('event', e.Id), plant_id: key('plant', e.PlantId), kind, event_date: date, notes: text(e.Notes) });
  }
  const holidays = list(file.Holidays).flatMap((h): ImportRow[] => {
    const start = day(h.StartDate);
    const end = day(h.EndDate);
    return start && end
      ? [{ id: key('holiday', h.Id), start_date: start, end_date: end, active: flag(h.IsActive), sitter_name: text(h.PlantSitterName), notes: text(h.Notes), prep_done: flag(h.PrepChecklistDone) }]
      : [];
  });
  const holidayIds = new Set(holidays.map((h) => h.id));
  const advice = list(file.HolidayAdvice).flatMap((a): ImportRow[] => {
    const words = text(a.Advice);
    const holiday = key('holiday', a.HolidayPeriodId);
    return words && holidayIds.has(holiday) ? [{ id: key('advice', a.PlantId, a.HolidayPeriodId), holiday_id: holiday, plant_id: key('plant', a.PlantId), advice: words }] : [];
  });

  return {
    hemisphere: file.Hemisphere === 'South' ? 'south' : 'north', rooms, types, plants,
    photos: photos.filter((p) => plantIds.has(String(p.row.plant_id))),
    events: events.filter((e) => plantIds.has(String(e.plant_id))), holidays,
    advice: advice.filter((a) => plantIds.has(String(a.plant_id))),
  };
}
