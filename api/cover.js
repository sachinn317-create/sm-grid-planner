// POST /api/cover : store a custom cover (an uploaded thumbnail or a frame picked from a reel).
// Body: { id, dataUrl } where dataUrl is a JPEG the page has already scaled down.
import { handle, send, body, HttpError } from './_lib/http.js';
import { requireUser } from './_lib/auth.js';
import { upsertRows, uploadCover } from './_lib/db.js';

export default handle(['POST'], async (req, res) => {
  const user = requireUser(req);
  const { id, dataUrl } = body(req);
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{5,120}$/.test(id)) throw new HttpError(400, 'The post id was not valid.');
  const prefix = 'data:image/jpeg;base64,';
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith(prefix)) throw new HttpError(400, 'The cover must be a JPEG image.');
  const buffer = Buffer.from(dataUrl.slice(prefix.length), 'base64');
  if (buffer.length < 200 || buffer.length > 3 * 1024 * 1024) throw new HttpError(400, 'The cover image is empty or larger than 3 MB.');
  if (buffer[0] !== 0xff || buffer[1] !== 0xd8) throw new HttpError(400, 'The cover is not a real JPEG image.');
  const url = await uploadCover(id, buffer);
  await upsertRows([{ id, cover_url: url, updated_by: user.email, updated_at: new Date().toISOString() }]);
  send(res, 200, { ok: true, cover: url });
});
