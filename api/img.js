// GET /api/img?id=<drive file id>&w=<width> : a cover picture from Drive.
// The folder stays private; signed-in people get pictures through this route.
import { handle, query, HttpError } from './_lib/http.js';
import { requireUser } from './_lib/auth.js';
import { thumbnail } from './_lib/drive.js';

export default handle(['GET'], async (req, res) => {
  requireUser(req);
  const q = query(req);
  const id = String(q.id || '');
  if (!/^[A-Za-z0-9_-]{5,120}$/.test(id)) throw new HttpError(400, 'The file id was not valid.');
  const width = Math.min(1600, Math.max(200, parseInt(q.w, 10) || 800));
  const pic = await thumbnail(id, width);
  if (!pic) throw new HttpError(404, 'Drive has no preview for this file yet.');
  res.statusCode = 200;
  res.setHeader('Content-Type', pic.type || 'image/jpeg');
  res.setHeader('Cache-Control', 'private, max-age=86400');
  res.end(pic.buffer);
});
