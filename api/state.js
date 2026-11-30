// GET /api/state : everything the page needs in one call.
import { handle, send, isMock } from './_lib/http.js';
import { getUser } from './_lib/auth.js';
import { listTree } from './_lib/drive.js';
import { getRows, upsertRows } from './_lib/db.js';
import { merge, todayIso } from './_lib/plan.js';

export default handle(['GET'], async (req, res) => {
  const user = getUser(req);
  if (!user) {
    // Not signed in. The page needs the Google client ID to show the sign-in button.
    return send(res, 401, { error: 'Please sign in.', clientId: process.env.GOOGLE_CLIENT_ID || '' });
  }
  const [tree, rows] = await Promise.all([listTree(), getRows()]);
  const today = todayIso();
  const { posts, fresh } = merge(tree, rows, today);
  if (fresh.length) {
    const stamp = new Date().toISOString();
    await upsertRows(fresh.map((r) => ({ ...r, updated_by: user.email, updated_at: stamp })));
  }
  send(res, 200, { user, posts, today, notes: tree.notes, folderUrl: tree.folderUrl, demo: isMock() });
});
