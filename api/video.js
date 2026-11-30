// GET /api/video?id=<drive file id> : plays a reel from the shared Drive folder.
// The browser asks for the video in byte ranges; each answer is kept under
// Vercel's response size limit, and the browser asks for the next piece itself.
import { handle, query, HttpError, isMock } from './_lib/http.js';
import { requireUser } from './_lib/auth.js';
import { accessToken } from './_lib/drive.js';

const CHUNK = 3 * 1024 * 1024; // 3 MB per answer

export default handle(['GET'], async (req, res) => {
  requireUser(req);
  if (isMock()) throw new HttpError(404, 'Demo mode has no Drive reels.');
  const id = String(query(req).id || '');
  if (!/^[A-Za-z0-9_-]{5,120}$/.test(id)) throw new HttpError(400, 'The file id was not valid.');

  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  let start = m && m[1] ? Number(m[1]) : 0;
  let end = m && m[2] ? Number(m[2]) : start + CHUNK - 1;
  if (m && !m[1] && m[2]) { start = -1; } // "last N bytes": let Drive work it out
  if (end - start + 1 > CHUNK) end = start + CHUNK - 1;
  const range = start === -1 ? 'bytes=-' + Math.min(Number(m[2]), CHUNK) : 'bytes=' + start + '-' + end;

  const { token } = await accessToken();
  const r = await fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id) + '?alt=media&supportsAllDrives=true', {
    headers: { Authorization: 'Bearer ' + token, Range: range },
  });
  if (r.status === 416) { res.statusCode = 416; res.setHeader('Content-Range', r.headers.get('content-range') || 'bytes */0'); return res.end(); }
  if (!r.ok) throw new HttpError(502, 'Google Drive could not send the video (status ' + r.status + ').');
  const buf = Buffer.from(await r.arrayBuffer());
  res.statusCode = r.status === 206 ? 206 : 200;
  res.setHeader('Content-Type', r.headers.get('content-type') || 'video/mp4');
  res.setHeader('Accept-Ranges', 'bytes');
  if (r.headers.get('content-range')) res.setHeader('Content-Range', r.headers.get('content-range'));
  res.setHeader('Content-Length', String(buf.length));
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.end(buf);
});
