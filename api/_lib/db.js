// Where the plan lives: captions, dates, order, approvals and custom covers.
// One row per post, so two people editing different posts never overwrite each other.
import { createClient } from '@supabase/supabase-js';
import { HttpError, isMock } from './http.js';
import { mockDb } from './mock.js';

const TABLE = 'gp_posts';
const BUCKET = 'gp-covers';
let client;

function db() {
  if (client) return client;
  const url = (process.env.SUPABASE_URL || '').trim().replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '');
  const key = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !key) throw new HttpError(500, 'SUPABASE_URL or SUPABASE_SECRET_KEY is not set in Vercel. Add both, then redeploy.');
  client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

function fail(what, error) {
  const msg = error.message || String(error);
  if (/relation .* does not exist|Could not find the table/i.test(msg)) {
    return new HttpError(500, 'The database table is missing. Run supabase.sql in the Supabase SQL Editor, then refresh.');
  }
  if (/Bucket not found/i.test(msg)) {
    return new HttpError(500, 'The storage bucket is missing. Run supabase.sql in the Supabase SQL Editor, then try again.');
  }
  return new HttpError(500, what + ': ' + msg);
}

export async function getRows() {
  if (isMock()) return mockDb.rows();
  const { data, error } = await db().from(TABLE).select('*');
  if (error) throw fail('Could not read the plan', error);
  return data || [];
}

// Each row carries only the fields that changed. Rows are grouped by which
// fields they carry, because one bulk save must have the same fields in every row.
export async function upsertRows(rows) {
  if (!rows.length) return;
  if (isMock()) return mockDb.upsert(rows);
  const groups = new Map();
  for (const r of rows) {
    const sig = Object.keys(r).sort().join(',');
    if (!groups.has(sig)) groups.set(sig, []);
    groups.get(sig).push(r);
  }
  for (const group of groups.values()) {
    const { error } = await db().from(TABLE).upsert(group, { onConflict: 'id' });
    if (error) throw fail('Could not save', error);
  }
}

// Only placeholder rows can be deleted. Rows for Drive files are hidden instead.
export async function deleteRows(ids) {
  if (!ids.length) return;
  if (isMock()) return mockDb.remove(ids);
  const { error } = await db().from(TABLE).delete().in('id', ids).eq('placeholder', true);
  if (error) throw fail('Could not delete', error);
}

export async function uploadCover(id, buffer) {
  if (isMock()) return mockDb.cover(id, buffer);
  const path = id.replace(/[^A-Za-z0-9_-]/g, '') + '/' + Date.now() + '.jpg';
  const store = db().storage.from(BUCKET);
  const { error } = await store.upload(path, buffer, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: true });
  if (error) throw fail('Could not save the cover', error);
  return store.getPublicUrl(path).data.publicUrl;
}

export async function ping() {
  if (isMock()) return true;
  const { error } = await db().from(TABLE).select('id').limit(1);
  if (error) throw fail('Database check failed', error);
  return true;
}
