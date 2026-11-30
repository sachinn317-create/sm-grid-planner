// GET /api/token : a short-lived, read-only Drive pass for the frame picker.
// A reel is too large to pass through this server, so the browser downloads it
// straight from Drive. The pass only reaches what is shared with the robot
// account, lasts about an hour, and is only given to signed-in people.
import { handle, send, HttpError, isMock } from './_lib/http.js';
import { requireUser } from './_lib/auth.js';
import { accessToken } from './_lib/drive.js';

export default handle(['GET'], async (req, res) => {
  requireUser(req);
  if (isMock()) throw new HttpError(404, 'Demo mode has no Drive reels. Choose a video from this computer instead.');
  const t = await accessToken();
  send(res, 200, { token: t.token, expiresAt: t.expiresAt });
});
