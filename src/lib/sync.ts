import { columnsOf, getDb, getMeta, setMeta, SyncTable, TABLE_ORDER, write } from './db';
import { notifyChanged } from './events';
import { downloadPhoto, hasPhoto, photoBytes, removePhoto } from './files';
import { cleanUpPhotos } from './photos';
import { pendingCount, save } from './repo';
import { currentUser, LOCAL_USER_ID } from './session';
import { supabase } from './supabase';

export type SyncState = 'idle' | 'syncing' | 'offline' | 'error' | 'local';
export type SyncStatus = { state: SyncState; pending: number; lastSyncedAt: string | null; error: string | null };

let status: SyncStatus = { state: 'idle', pending: 0, lastSyncedAt: null, error: null };
const listeners = new Set<(s: SyncStatus) => void>();

function setStatus(patch: Partial<SyncStatus>) {
  status = { ...status, ...patch };
  listeners.forEach((l) => l(status));
}

export function getSyncStatus(): SyncStatus {
  return status;
}

export function onSyncStatus(l: (s: SyncStatus) => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export async function refreshPending(): Promise<void> {
  const pending = await pendingCount();
  const lastSyncedAt = await getMeta('last_synced_at');
  setStatus({ pending, lastSyncedAt });
}

let running: Promise<void> | null = null;

/** Resolves when no sync is running. */
export const syncIdle = async (): Promise<void> => {
  await running;
};

/** Pushes the outbox, then pulls remote changes. Safe to call often. */
export function syncNow(opts: { online: boolean }): Promise<void> {
  if (running) return running;
  running = (async () => {
    try {
      const user = currentUser();
      if (!supabase || user.id === LOCAL_USER_ID) {
        await refreshPending();
        setStatus({ state: 'local' });
        return;
      }
      if (!opts.online) {
        await refreshPending();
        setStatus({ state: 'offline' });
        return;
      }
      setStatus({ state: 'syncing', error: null });
      await push();
      const changed = await pull();
      await downloadPhotos();
      const now = new Date().toISOString();
      await setMeta('last_synced_at', now);
      await refreshPending();
      setStatus({ state: 'idle', lastSyncedAt: now });
      if (changed) notifyChanged();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.warn('[sync]', msg);
      await refreshPending();
      setStatus({ state: 'error', error: msg });
    } finally {
      running = null;
    }
  })();
  return running;
}

async function push(): Promise<void> {
  const db = await getDb();
  await uploadPhotos();
  const queued = await db.getAllAsync<{ seq: number; tbl: string; row_id: string }>('SELECT seq, tbl, row_id FROM outbox ORDER BY seq');
  if (queued.length === 0) return;
  const maxSeq = queued[queued.length - 1].seq;
  for (const table of TABLE_ORDER) {
    const ids = [...new Set(queued.filter((q) => q.tbl === table).map((q) => q.row_id))];
    for (let i = 0; i < ids.length; i += 200) {
      // Rows of another account on this phone stay queued until that account signs in again.
      const rows = await db.getAllAsync<Record<string, unknown>>(
        `SELECT ${columnsOf(table).join(',')} FROM ${table} WHERE owner_id = ? AND id IN (${ids.slice(i, i + 200).map(() => '?').join(',')})`,
        [currentUser().id, ...ids.slice(i, i + 200)],
      );
      if (rows.length === 0) continue;
      const { error } = await supabase!.from(table).upsert(rows, { onConflict: 'owner_id,id' });
      if (error) throw new Error(`${table}: ${error.message}`);
      const sent = rows.map((r) => String(r.id));
      await write((d) => d.runAsync(`DELETE FROM outbox WHERE seq <= ? AND tbl = ? AND row_id IN (${sent.map(() => '?').join(',')})`, [maxSeq, table, ...sent]));
    }
  }
}

// ---------- Photos: files in a private storage bucket, one folder per user ----------

const remotePath = (id: string) => `${currentUser().id}/${id}.jpg`;

async function uploadPhotos(): Promise<void> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: string }>('SELECT id FROM plant_photos WHERE owner_id = ? AND uploaded = 0 AND deleted_at IS NULL', currentUser().id);
  for (const { id } of rows) {
    if (!hasPhoto(id)) continue;
    const { error } = await supabase!.storage.from('photos').upload(remotePath(id), await photoBytes(id), { contentType: 'image/jpeg', upsert: true });
    if (error) throw new Error(`photo: ${error.message}`);
    await save('plant_photos', { id, uploaded: 1 });
  }
  // A photo deleted here is removed from the server too.
  const gone = await db.getAllAsync<{ id: string }>('SELECT id FROM plant_photos WHERE owner_id = ? AND uploaded = 1 AND deleted_at IS NOT NULL', currentUser().id);
  for (let i = 0; i < gone.length; i += 100) {
    const ids = gone.slice(i, i + 100).map((g) => g.id);
    const { error } = await supabase!.storage.from('photos').remove(ids.map(remotePath));
    if (error) throw new Error(`photo: ${error.message}`);
    for (const id of ids) await save('plant_photos', { id, uploaded: 0 });
  }
}

async function downloadPhotos(): Promise<void> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: string }>('SELECT id FROM plant_photos WHERE owner_id = ? AND uploaded = 1 AND deleted_at IS NULL', currentUser().id);
  for (const { id } of rows) {
    if (hasPhoto(id)) continue;
    const { data, error } = await supabase!.storage.from('photos').createSignedUrl(remotePath(id), 300);
    if (error || !data) continue; // tried again on the next sync
    await downloadPhoto(id, data.signedUrl);
    notifyChanged();
  }
  await cleanUpPhotos();
}

async function pull(): Promise<boolean> {
  const db = await getDb();
  let changed = false;
  for (const table of TABLE_ORDER) {
    const key = `pull_cursor:${table}`;
    const last = await getMeta(key);
    // Starts a little earlier than the last row seen: another device's rows can become visible slightly out of order.
    let cursor = last ? new Date(Date.parse(last) - 60_000).toISOString() : '1970-01-01T00:00:00Z';
    for (;;) {
      const { data, error } = await supabase!
        .from(table)
        .select('*')
        .gt('server_updated_at', cursor)
        .order('server_updated_at', { ascending: true })
        .limit(500);
      if (error) throw new Error(`${table}: ${error.message}`);
      const rows = (data ?? []) as Record<string, unknown>[];
      for (const r of rows) {
        if (await applyRemote(table, r)) changed = true;
      }
      if (rows.length > 0) {
        cursor = String(rows[rows.length - 1].server_updated_at);
        await setMeta(key, cursor);
      }
      if (rows.length < 500) break;
    }
  }
  return changed;
}

const TIMESTAMP_COLS = ['created_at', 'updated_at', 'deleted_at'];

async function applyRemote(table: SyncTable, remote: Record<string, unknown>): Promise<boolean> {
  const db = await getDb();
  const id = String(remote.id);
  // Postgres returns '…+00:00' (and microseconds); store everything as JS ISO strings.
  for (const c of TIMESTAMP_COLS) {
    if (typeof remote[c] === 'string') remote[c] = new Date(remote[c] as string).toISOString();
  }
  const local = await db.getFirstAsync<{ updated_at: string | null }>(`SELECT updated_at FROM ${table} WHERE id = ?`, id);
  if (local) {
    const pending = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM outbox WHERE tbl = ? AND row_id = ?', table, id);
    const lt = local.updated_at ? Date.parse(local.updated_at) : 0;
    const rt = remote.updated_at ? Date.parse(String(remote.updated_at)) : 0;
    if ((pending?.n ?? 0) > 0 && lt > rt) return false; // our unsent edit wins; it is pushed next time
    if (lt === rt && (pending?.n ?? 0) === 0) return false;
  }
  const cols = columnsOf(table);
  const values = cols.map((c) => {
    const v = remote[c];
    if (v === undefined || v === null) return null;
    if (typeof v === 'boolean') return v ? 1 : 0;
    return v as string | number;
  });
  await write((d) => d.runAsync(
    `INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})
     ON CONFLICT(id) DO UPDATE SET ${cols.filter((c) => c !== 'id').map((c) => `${c} = excluded.${c}`).join(', ')}`,
    values,
  ));
  return true;
}

/** Forces the next pull to fetch everything again (after switching accounts). */
export async function resetPullCursors(): Promise<void> {
  await write((db) => db.runAsync("DELETE FROM meta WHERE key LIKE 'pull_cursor:%'"));
}

/**
 * Removes an account's data from this device after signing out, so the next person can't see it. Everything is on the
 * server by then. When something was never sent, all of it stays until that account signs in here again.
 */
export async function forgetAccount(userId: string): Promise<void> {
  const db = await getDb();
  const queued = await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(*) AS n FROM outbox o WHERE EXISTS (${TABLE_ORDER.map((t) => `SELECT 1 FROM ${t} WHERE id = o.row_id AND owner_id = ?`).join(' UNION ALL ')})`,
    TABLE_ORDER.map(() => userId));
  const photos = await db.getAllAsync<{ id: string; uploaded: number; deleted_at: string | null }>('SELECT id, uploaded, deleted_at FROM plant_photos WHERE owner_id = ?', userId);
  await write(async (d) => {
    await d.runAsync('DELETE FROM inbox');
    await d.runAsync("DELETE FROM meta WHERE key IN ('inbox_hidden', 'last_synced_at')");
  });
  if ((queued?.n ?? 0) > 0 || photos.some((p) => !p.uploaded && !p.deleted_at && hasPhoto(p.id))) return;
  await write(async (d) => {
    for (const table of TABLE_ORDER) await d.runAsync(`DELETE FROM ${table} WHERE owner_id = ?`, userId);
    await d.runAsync("DELETE FROM meta WHERE key LIKE 'pull_cursor:%'");
  });
  for (const p of photos) await removePhoto(p.id);
}

/** Plants added before signing in are moved to the account and queued for upload. */
export async function claimLocalData(userId: string): Promise<void> {
  const now = new Date().toISOString();
  await write(async (db) => {
    for (const table of TABLE_ORDER) {
      await db.runAsync('INSERT INTO outbox (tbl, row_id) SELECT ?, id FROM ' + table + ' WHERE owner_id = ?', table, LOCAL_USER_ID);
      await db.runAsync(`UPDATE ${table} SET owner_id = ?, updated_at = ? WHERE owner_id = ?`, userId, now, LOCAL_USER_ID);
    }
  });
}
