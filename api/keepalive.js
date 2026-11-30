// GET /api/keepalive : called once a day by Vercel (see vercel.json) so the
// free database is never paused for being idle. Returns no data.
import { handle, send } from './_lib/http.js';
import { ping } from './_lib/db.js';

export default handle(['GET'], async (req, res) => {
  await ping();
  send(res, 200, { ok: true });
});
