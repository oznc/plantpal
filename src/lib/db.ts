import * as SQLite from 'expo-sqlite';
import { openPhotos } from './files';

// The device's own SQLite database (in a browser too) is the source of truth for every screen. The synced tables mirror the Supabase
// tables one to one; outbox, meta and inbox exist on the device only.

export const AUDIT_COLS = ['owner_id', 'created_at', 'updated_at', 'deleted_at'] as const;

/** Push order: parents before children. */
export const SYNC_TABLES = {
  rooms: ['name'],
  plant_types: ['name', 'scientific_name', 'water_days', 'feed_days', 'feed_in_winter', 'sunlight', 'care_tip', 'source', 'ai_confidence', 'needs_review'],
  plants: [
    'name', 'type_id', 'size', 'room_id', 'position', 'near_heat', 'last_watered', 'last_fed', 'moist_on', 'needs_soil_check',
    'cover_photo_id', 'identified_as', 'identification_score', 'ai_water_days', 'ai_feed_days', 'care_suggestions',
    'care_suggestions_at', 'health_notes', 'health_notes_at', 'health_from_ai', 'archived',
  ],
  plant_photos: ['plant_id', 'taken_at', 'uploaded'],
  care_events: ['plant_id', 'kind', 'event_date', 'notes'],
  holidays: ['start_date', 'end_date', 'active', 'sitter_name', 'notes', 'prep_done'],
  holiday_advice: ['holiday_id', 'plant_id', 'advice'],
  /** One row per account, with the account's own id. */
  preferences: ['hemisphere'],
} as const;

export type SyncTable = keyof typeof SYNC_TABLES;
export const TABLE_ORDER = Object.keys(SYNC_TABLES) as SyncTable[];

export function columnsOf(table: SyncTable): string[] {
  return ['id', ...SYNC_TABLES[table], ...AUDIT_COLS];
}

const AUDIT = 'owner_id TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT';

const SCHEMA = `
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS rooms (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, ${AUDIT});
CREATE TABLE IF NOT EXISTS plant_types (
  id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, scientific_name TEXT, water_days INTEGER NOT NULL, feed_days INTEGER NOT NULL,
  feed_in_winter INTEGER NOT NULL DEFAULT 0, sunlight TEXT, care_tip TEXT, source TEXT NOT NULL DEFAULT 'user', ai_confidence TEXT,
  needs_review INTEGER NOT NULL DEFAULT 0, ${AUDIT});
CREATE TABLE IF NOT EXISTS plants (
  id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, type_id TEXT NOT NULL, size TEXT NOT NULL, room_id TEXT, position TEXT NOT NULL,
  near_heat INTEGER NOT NULL DEFAULT 0, last_watered TEXT NOT NULL, last_fed TEXT, moist_on TEXT, needs_soil_check INTEGER NOT NULL DEFAULT 0,
  cover_photo_id TEXT, identified_as TEXT, identification_score REAL, ai_water_days INTEGER, ai_feed_days INTEGER,
  care_suggestions TEXT, care_suggestions_at TEXT, health_notes TEXT, health_notes_at TEXT, health_from_ai INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0, ${AUDIT});
CREATE TABLE IF NOT EXISTS plant_photos (
  id TEXT PRIMARY KEY NOT NULL, plant_id TEXT NOT NULL, taken_at TEXT NOT NULL, uploaded INTEGER NOT NULL DEFAULT 0, ${AUDIT});
CREATE TABLE IF NOT EXISTS care_events (
  id TEXT PRIMARY KEY NOT NULL, plant_id TEXT NOT NULL, kind TEXT NOT NULL, event_date TEXT NOT NULL, notes TEXT, ${AUDIT});
CREATE TABLE IF NOT EXISTS holidays (
  id TEXT PRIMARY KEY NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1,
  sitter_name TEXT, notes TEXT, prep_done INTEGER NOT NULL DEFAULT 0, ${AUDIT});
CREATE TABLE IF NOT EXISTS holiday_advice (
  id TEXT PRIMARY KEY NOT NULL, holiday_id TEXT NOT NULL, plant_id TEXT NOT NULL, advice TEXT NOT NULL, ${AUDIT});
CREATE TABLE IF NOT EXISTS preferences (id TEXT PRIMARY KEY NOT NULL, hemisphere TEXT NOT NULL, ${AUDIT});
CREATE INDEX IF NOT EXISTS ix_photos_plant ON plant_photos(plant_id);
CREATE INDEX IF NOT EXISTS ix_events_plant ON care_events(plant_id, event_date);
CREATE TABLE IF NOT EXISTS outbox (seq INTEGER PRIMARY KEY AUTOINCREMENT, tbl TEXT NOT NULL, row_id TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY NOT NULL, value TEXT);
CREATE TABLE IF NOT EXISTS inbox (
  id TEXT PRIMARY KEY NOT NULL, plant_id TEXT, title TEXT NOT NULL, message TEXT, created_at TEXT NOT NULL, is_read INTEGER NOT NULL DEFAULT 0);
`;

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export function getDb(): Promise<SQLite.SQLiteDatabase> {
  dbPromise ??= (async () => {
    const db = await SQLite.openDatabaseAsync('plantpal.db');
    await db.execAsync(SCHEMA);
    await openPhotos();
    return db;
  })();
  return dbPromise;
}

// Writes run one after another: transactions on a shared connection must not overlap.
let queue: Promise<unknown> = Promise.resolve();

export function write<T>(work: (db: SQLite.SQLiteDatabase) => Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const db = await getDb();
    let result!: T;
    await db.withTransactionAsync(async () => {
      result = await work(db);
    });
    return result;
  });
  queue = run.catch(() => {});
  return run;
}

export async function getMeta(key: string): Promise<string | null> {
  const row = await (await getDb()).getFirstAsync<{ value: string | null }>('SELECT value FROM meta WHERE key = ?', key);
  return row?.value ?? null;
}

export async function setMeta(key: string, value: string | null): Promise<void> {
  await write((db) => db.runAsync('INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value));
}
