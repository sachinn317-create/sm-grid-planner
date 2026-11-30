// POST /api/posts : save changes to one or more posts.
// Body: { patches: [ { id, caption?, note?, placeholder?, publish_date?, seq?, kind?, live?, pinned?, hidden?, approved?, cover_url?, remove? } ] }
// Placeholder ids start with "ph-". Only placeholders can be removed.
import { handle, send, body, HttpError } from './_lib/http.js';
import { requireUser } from './_lib/auth.js';
import { upsertRows, deleteRows } from './_lib/db.js';

const ID = /^[A-Za-z0-9_-]{5,120}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const KINDS = ['reel', 'photo', 'carousel'];

export default handle(['POST'], async (req, res) => {
  const user = requireUser(req);
  const { patches } = body(req);
  if (!Array.isArray(patches) || !patches.length || patches.length > 300) throw new HttpError(400, 'Nothing to save.');
  const stamp = new Date().toISOString();
  const removes = [];
  const rows = patches.map((p) => {
    if (!p || typeof p.id !== 'string' || !ID.test(p.id)) throw new HttpError(400, 'A post id was not valid.');
    const isPh = p.id.startsWith('ph-');
    if (p.remove) {
      if (!isPh) throw new HttpError(400, 'Only placeholders can be deleted. Hide a Drive post instead.');
      removes.push(p.id);
      return null;
    }
    const row = { id: p.id };
    if ('note' in p) {
      if (typeof p.note !== 'string' || p.note.length > 500) throw new HttpError(400, 'A placeholder note was too long.');
      row.note = p.note;
    }
    if ('placeholder' in p) {
      if (!isPh) throw new HttpError(400, 'Only placeholder ids can be marked as placeholders.');
      row.placeholder = !!p.placeholder;
    }
    if ('caption' in p) {
      if (typeof p.caption !== 'string' || p.caption.length > 5000) throw new HttpError(400, 'A caption was too long.');
      row.caption = p.caption;
      // An approval covers the caption as it was. Changing the caption removes it.
      if (!('approved' in p)) { row.approved_by = null; row.approved_at = null; }
    }
    if ('publish_date' in p) {
      if (typeof p.publish_date !== 'string' || !DATE.test(p.publish_date)) throw new HttpError(400, 'A date was not valid.');
      row.publish_date = p.publish_date;
    }
    if ('seq' in p) {
      if (typeof p.seq !== 'number' || !Number.isFinite(p.seq)) throw new HttpError(400, 'An order value was not valid.');
      row.seq = p.seq;
    }
    if ('kind' in p) {
      if (!KINDS.includes(p.kind)) throw new HttpError(400, 'A format was not valid.');
      row.kind = p.kind;
    }
    for (const flag of ['live', 'pinned', 'hidden']) {
      if (flag in p) row[flag] = !!p[flag];
    }
    if ('approved' in p) {
      row.approved_by = p.approved ? user.email : null;
      row.approved_at = p.approved ? stamp : null;
    }
    if ('cover_url' in p) {
      if (p.cover_url !== null) throw new HttpError(400, 'Covers are set by uploading them.');
      row.cover_url = null;
    }
    if (Object.keys(row).length === 1) throw new HttpError(400, 'A change had nothing in it.');
    row.updated_by = user.email;
    row.updated_at = stamp;
    return row;
  }).filter(Boolean);
  await upsertRows(rows);
  await deleteRows(removes);
  send(res, 200, { ok: true, saved: rows.length, removed: removes.length, by: user.email, at: stamp });
});
