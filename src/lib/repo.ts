import * as Crypto from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';
import { BUILT_IN, Hemisphere, isAway, schedule } from './care';
import { addDays, daysBetween, today } from './dates';
import { columnsOf, getDb, getMeta, SyncTable, write } from './db';
import { notifyChanged } from './events';
import { currentUser, LOCAL_USER_ID } from './session';
import { currentSettings } from './settings';
import type { CareEvent, EventKind, Holiday, HolidayAdvice, InboxItem, OwnType, Plant, PlantPhoto, PlantType, PlantView, Room } from './types';

export const newId = () => Crypto.randomUUID();
export const nowIso = () => new Date().toISOString();

type Value = string | number | null;
type Row = Record<string, unknown> & { id: string };

async function put(db: SQLiteDatabase, table: SyncTable, patch: Record<string, unknown> & { id?: string }): Promise<Row> {
  const id = patch.id ?? newId();
  const now = nowIso();
  const existing = await db.getFirstAsync<Row>(`SELECT * FROM ${table} WHERE id = ?`, id);
  const row: Row = { ...(existing ?? { created_at: now, owner_id: currentUser().id }), ...patch, id, updated_at: now };
  // Only the given columns are written, so a new row keeps the table's defaults.
  const cols = columnsOf(table).filter((c) => row[c] !== undefined);
  await db.runAsync(
    `INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})
     ON CONFLICT(id) DO UPDATE SET ${cols.filter((c) => c !== 'id').map((c) => `${c} = excluded.${c}`).join(', ')}`,
    cols.map((c) => (typeof row[c] === 'boolean' ? Number(row[c]) : (row[c] as Value))),
  );
  await db.runAsync('INSERT INTO outbox (tbl, row_id) VALUES (?, ?)', table, id);
  return row;
}

/** Inserts or updates one row, stamps it and queues it for sync. The patch may be partial for an existing row. */
export async function save<T>(table: SyncTable, patch: Partial<T> & { id?: string }): Promise<T> {
  const row = await write((db) => put(db, table, patch as Record<string, unknown>));
  notifyChanged();
  return row as T;
}

/** Saves many rows in one go: all of them, or none when something fails. */
export async function saveAll(rows: { table: SyncTable; row: Record<string, unknown> & { id: string } }[]): Promise<void> {
  await write(async (db) => {
    for (const { table, row } of rows) await put(db, table, row);
  });
  notifyChanged();
}

async function all<T>(sql: string, ...params: Value[]): Promise<T[]> {
  return (await getDb()).getAllAsync<T>(sql, params);
}
async function one<T>(sql: string, ...params: Value[]): Promise<T | null> {
  return (await getDb()).getFirstAsync<T>(sql, params);
}
const LIVE = 'owner_id = ? AND deleted_at IS NULL';
const me = () => currentUser().id;

// ---------- Rooms ----------

export const listRooms = () =>
  all<Room & { plants: number }>(
    `SELECT r.*, (SELECT COUNT(*) FROM plants p WHERE p.room_id = r.id AND p.deleted_at IS NULL) AS plants
     FROM rooms r WHERE r.${LIVE} ORDER BY r.name COLLATE NOCASE`,
    me(),
  );

export async function addRoom(name: string): Promise<Room> {
  const existing = await one<Room>(`SELECT * FROM rooms WHERE ${LIVE} AND name = ? COLLATE NOCASE`, me(), name.trim());
  return existing ?? save<Room>('rooms', { name: name.trim() });
}

export async function deleteRoom(id: string): Promise<void> {
  await write(async (db) => {
    const used = await db.getAllAsync<{ id: string }>('SELECT id FROM plants WHERE room_id = ? AND deleted_at IS NULL', id);
    for (const p of used) await put(db, 'plants', { id: p.id, room_id: null });
    await put(db, 'rooms', { id, deleted_at: nowIso() });
  });
  notifyChanged();
}

// ---------- Plant types ----------

const BUILT_IN_TYPES: PlantType[] = BUILT_IN.map((t) => ({ ...t, source: 'builtin', ai_confidence: null, needs_review: 0 }));

export async function listTypes(): Promise<PlantType[]> {
  const own = await all<OwnType>(`SELECT * FROM plant_types WHERE ${LIVE}`, me());
  return [...own, ...BUILT_IN_TYPES].sort((a, b) => a.name.localeCompare(b.name));
}

export async function plantsPerType(): Promise<Record<string, number>> {
  const rows = await all<{ type_id: string; n: number }>(`SELECT type_id, COUNT(*) AS n FROM plants WHERE ${LIVE} GROUP BY type_id`, me());
  return Object.fromEntries(rows.map((r) => [r.type_id, r.n]));
}

/** Copies a built-in type so it can be edited, and moves the user's plants of that type to the copy. */
export async function copyType(t: PlantType): Promise<string> {
  const id = await write(async (db) => {
    const row = await put(db, 'plant_types', {
      name: t.name, scientific_name: t.scientific_name, water_days: t.water_days, feed_days: t.feed_days, feed_in_winter: t.feed_in_winter,
      sunlight: t.sunlight, care_tip: t.care_tip, source: 'user', needs_review: 0,
    });
    const plants = await db.getAllAsync<{ id: string }>(`SELECT id FROM plants WHERE ${LIVE} AND type_id = ?`, me(), t.id);
    for (const p of plants) await put(db, 'plants', { id: p.id, type_id: row.id });
    return row.id;
  });
  notifyChanged();
  return id;
}

// ---------- Plants ----------

function view(p: Plant, types: Map<string, PlantType>, rooms: Map<string, string>): PlantView {
  const type = types.get(p.type_id) ?? types.get('builtin:other')!;
  return { ...p, type, room: p.room_id ? rooms.get(p.room_id) ?? null : null, plan: schedule(p, type, today(), currentSettings().hemisphere) };
}

export async function listPlants(opts: { archived?: boolean } = {}): Promise<PlantView[]> {
  const [plants, types, rooms] = await Promise.all([
    all<Plant>(`SELECT * FROM plants WHERE ${LIVE} AND archived = ?`, me(), opts.archived ? 1 : 0),
    listTypes(),
    listRooms(),
  ]);
  const t = new Map(types.map((x) => [x.id, x]));
  const r = new Map(rooms.map((x) => [x.id, x.name]));
  return plants.map((p) => view(p, t, r)).sort(byNextWater);
}

export const byNextWater = (a: PlantView, b: PlantView) => a.plan.nextWater.localeCompare(b.plan.nextWater) || a.name.localeCompare(b.name);

export async function getPlant(id: string): Promise<PlantView | null> {
  const p = await one<Plant>(`SELECT * FROM plants WHERE id = ? AND ${LIVE}`, id, me());
  if (!p) return null;
  const [types, rooms] = await Promise.all([listTypes(), listRooms()]);
  return view(p, new Map(types.map((x) => [x.id, x])), new Map(rooms.map((x) => [x.id, x.name])));
}

export async function deletePlant(id: string): Promise<void> {
  await write(async (db) => {
    for (const table of ['plant_photos', 'care_events', 'holiday_advice'] as const) {
      for (const r of await db.getAllAsync<{ id: string }>(`SELECT id FROM ${table} WHERE plant_id = ? AND deleted_at IS NULL`, id)) {
        await put(db, table, { id: r.id, deleted_at: nowIso() });
      }
    }
    await db.runAsync('DELETE FROM inbox WHERE plant_id = ?', id);
    await put(db, 'plants', { id, deleted_at: nowIso() });
  });
  notifyChanged();
}

/** Saves a plant from the form. Holiday advice based on the old conditions is dropped, so it is written again. */
export async function savePlant(patch: Partial<Plant> & { id?: string }): Promise<Plant> {
  const row = await write(async (db) => {
    const before = patch.id ? await db.getFirstAsync<Row>('SELECT * FROM plants WHERE id = ?', patch.id) : null;
    const saved = await put(db, 'plants', patch as Record<string, unknown>);
    const affects = ['type_id', 'size', 'room_id', 'position', 'near_heat', 'ai_water_days', 'care_suggestions'];
    if (before && affects.some((c) => (before[c] ?? null) !== (saved[c] ?? null))) await dropAdvice(db, 'plant_id', saved.id);
    return saved;
  });
  notifyChanged();
  return row as unknown as Plant;
}

export async function logCare(plantId: string, kind: EventKind, opts: { date?: string; notes?: string } = {}): Promise<void> {
  const date = opts.date ?? today();
  await write(async (db) => {
    await put(db, 'care_events', { plant_id: plantId, kind, event_date: date, notes: opts.notes?.trim() || null });
    const p = await db.getFirstAsync<Plant>('SELECT * FROM plants WHERE id = ?', plantId);
    if (!p) return;
    if (kind === 'watered' && date >= p.last_watered) await put(db, 'plants', { id: plantId, last_watered: date, needs_soil_check: 0 });
    if (kind === 'fed' && date >= (p.last_fed ?? '')) await put(db, 'plants', { id: plantId, last_fed: date });
    if (kind === 'moist') await put(db, 'plants', { id: plantId, moist_on: date, needs_soil_check: 0 });
    if (kind === 'watered' || kind === 'moist') await db.runAsync('UPDATE inbox SET is_read = 1 WHERE plant_id = ?', plantId);
  });
  notifyChanged();
}

export const listEvents = (plantId: string) =>
  all<CareEvent>(`SELECT * FROM care_events WHERE plant_id = ? AND deleted_at IS NULL ORDER BY event_date DESC, created_at DESC`, plantId);

export const listPhotos = (plantId: string) =>
  all<PlantPhoto>(`SELECT * FROM plant_photos WHERE plant_id = ? AND deleted_at IS NULL ORDER BY taken_at DESC`, plantId);

// ---------- Holidays ----------

async function dropAdvice(db: SQLiteDatabase, column: 'plant_id' | 'holiday_id', id: string): Promise<void> {
  // Past holidays keep their advice.
  const rows = await db.getAllAsync<{ id: string }>(
    `SELECT a.id FROM holiday_advice a JOIN holidays h ON h.id = a.holiday_id
     WHERE a.${column} = ? AND a.deleted_at IS NULL AND h.active = 1 AND h.end_date >= ?`, id, today());
  for (const r of rows) await put(db, 'holiday_advice', { id: r.id, deleted_at: nowIso() });
}

/** The upcoming or current holiday, if there is one. */
export const currentHoliday = () =>
  one<Holiday>(`SELECT * FROM holidays WHERE ${LIVE} AND active = 1 AND end_date >= ? ORDER BY start_date LIMIT 1`, me(), today());

export const pastHolidays = () =>
  all<Holiday>(`SELECT * FROM holidays WHERE ${LIVE} AND (active = 0 OR end_date < ?) ORDER BY start_date DESC`, me(), today());

export async function saveHoliday(input: Pick<Holiday, 'start_date' | 'end_date' | 'sitter_name' | 'notes'> & { id?: string }): Promise<void> {
  if (input.end_date < input.start_date) throw new Error('The end date must be on or after the start date.');
  if (input.end_date < today()) throw new Error('The end date must be today or later.');
  await write(async (db) => {
    const before = input.id ? await db.getFirstAsync<Holiday>('SELECT * FROM holidays WHERE id = ?', input.id) : null;
    await put(db, 'holidays', { active: 1, ...input });
    if (before && (before.start_date !== input.start_date || before.end_date !== input.end_date || (before.sitter_name ?? '') !== (input.sitter_name ?? ''))) {
      await dropAdvice(db, 'holiday_id', before.id);
    }
  });
  notifyChanged();
}

export async function cancelHoliday(id: string): Promise<void> {
  await write(async (db) => {
    await dropAdvice(db, 'holiday_id', id);
    await put(db, 'holidays', { id, active: 0, deleted_at: nowIso() });
  });
  notifyChanged();
}

export const deletePastHoliday = (id: string) => save<Holiday>('holidays', { id, deleted_at: nowIso() });

/** Ends a holiday: plants that needed water while the user was away ask for a soil check. */
export async function endHoliday(h: Holiday): Promise<void> {
  const back = h.end_date < today() ? addDays(h.end_date, 1) : today();
  const due = (await listPlants()).filter((p) => p.plan.nextWater < back);
  await write(async (db) => {
    await put(db, 'holidays', { id: h.id, active: 0, end_date: back <= h.start_date ? h.start_date : addDays(back, -1) });
    for (const p of due) await put(db, 'plants', { id: p.id, needs_soil_check: 1 });
    if (due.length > 0) {
      await db.runAsync('INSERT INTO inbox (id, title, message, created_at) VALUES (?, ?, ?, ?)', newId(),
        'Welcome back! Check these plants first', due.map((p) => p.name).join(', '), nowIso());
    }
  });
  notifyChanged();
}

export async function endFinishedHolidays(): Promise<void> {
  const done = await all<Holiday>(`SELECT * FROM holidays WHERE ${LIVE} AND active = 1 AND end_date < ?`, me(), today());
  for (const h of done) await endHoliday(h);
}

export const listAdvice = (holidayId: string) =>
  all<HolidayAdvice>('SELECT * FROM holiday_advice WHERE holiday_id = ? AND deleted_at IS NULL', holidayId);

// ---------- Notifications in the app ----------

/** Adds one entry per watering that became due. An overdue plant is not repeated every day. */
export async function fillInbox(): Promise<void> {
  const h = await currentHoliday();
  if (h && isAway(h, today())) return;
  const due = (await listPlants()).filter((p) => p.plan.nextWater <= today());
  if (due.length === 0) return;
  const hidden = new Set(JSON.parse((await getMeta('inbox_hidden')) ?? '[]') as string[]);
  const added = await write(async (db) => {
    let n = 0;
    for (const p of due.filter((x) => !hidden.has(`${x.id}:${x.plan.nextWater}`))) {
      const r = await db.runAsync('INSERT OR IGNORE INTO inbox (id, plant_id, title, message, created_at) VALUES (?, ?, ?, ?, ?)',
        `${p.id}:${p.plan.nextWater}`, p.id, `Time to water ${p.name}`, [p.room, p.type.name].filter(Boolean).join(' · '), nowIso());
      n += r.changes;
    }
    return n;
  });
  if (added > 0) notifyChanged();
}

export const listInbox = () => all<InboxItem>('SELECT * FROM inbox ORDER BY created_at DESC');
export async function unreadCount(): Promise<number> {
  return (await one<{ n: number }>('SELECT COUNT(*) AS n FROM inbox WHERE is_read = 0'))?.n ?? 0;
}
export async function markRead(id?: string): Promise<void> {
  await write((db) => (id ? db.runAsync('UPDATE inbox SET is_read = 1 WHERE id = ?', id) : db.runAsync('UPDATE inbox SET is_read = 1')));
  notifyChanged();
}
export async function clearInbox(): Promise<void> {
  // Entries of plants that are still due stay hidden instead of coming back on the next start.
  const due = new Set((await listPlants()).filter((p) => p.plan.nextWater <= today()).map((p) => `${p.id}:${p.plan.nextWater}`));
  await write(async (db) => {
    const keep = (await db.getAllAsync<{ id: string }>('SELECT id FROM inbox')).filter((r) => due.has(r.id)).map((r) => r.id);
    await db.runAsync('DELETE FROM inbox');
    await db.runAsync('INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', 'inbox_hidden', JSON.stringify(keep));
  });
  notifyChanged();
}

export async function pendingCount(): Promise<number> {
  return (await one<{ n: number }>('SELECT COUNT(DISTINCT tbl || row_id) AS n FROM outbox'))?.n ?? 0;
}

/** Plants from before accounts existed: they move to the first account that signs in on this device. */
export async function countLocalPlants(): Promise<number> {
  return (await one<{ n: number }>('SELECT COUNT(*) AS n FROM plants WHERE owner_id = ? AND deleted_at IS NULL', LOCAL_USER_ID))?.n ?? 0;
}

// ---------- Preferences that follow the account ----------

export async function savedHemisphere(): Promise<Hemisphere | null> {
  return (await one<{ hemisphere: Hemisphere }>(`SELECT hemisphere FROM preferences WHERE id = ? AND ${LIVE}`, me(), me()))?.hemisphere ?? null;
}
export async function saveHemisphere(hemisphere: Hemisphere): Promise<void> {
  if (me() !== LOCAL_USER_ID) await save('preferences', { id: me(), hemisphere });
}

export const overdueDays = (p: PlantView) => daysBetween(p.plan.nextWater, today());
