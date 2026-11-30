// POST /api/logout
import { handle, send } from './_lib/http.js';
import { clearSession } from './_lib/auth.js';

export default handle(['POST'], async (req, res) => {
  clearSession(res);
  send(res, 200, { ok: true });
});
