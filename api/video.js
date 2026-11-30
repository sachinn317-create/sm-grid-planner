// GET /api/video?id=<drive file id> : plays a reel from the shared Drive folder.
// The browser asks for the video in byte ranges. The first answer is small so
// playback starts quickly; later answers are bigger. Each answer is passed on
// as it arrives from Drive instead of being collected first, and stays under
// Vercel's response size limit.
// ?warm=1 only wakes the function and the Drive login, so the first real request is quick.
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { handle, query, send, HttpError, isMock } from './_lib/http.js';
import { requireUser } from './_lib/auth.js';
import { accessToken } from './_lib/drive.js';

const FIRST = 1 * 1024 * 1024; // 1 MB: enough for the first frames
const CHUNK = 4 * 1024 * 1024; // 4 MB afterwards, under Vercel's 4.5 MB limit

export default handle(['GET'], async (req, res) => {
  requireUser(req);
  const q = query(req);
  if (q.warm) {
    if (!isMock()) await accessToken();
    return send(res, 200, { ok: true });
  }
  if (isMock()) throw new HttpError(404, 'Demo mode has no Drive reels.');
  const id = String(q.id || '');
  if (!/^[A-Za-z0-9_-]{5,120}$/.test(id)) throw new HttpError(400, 'The file id was not valid.');

  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  let range;
  if (m && !m[1] && m[2]) {
    range = 'bytes=-' + Math.min(Number(m[2]), CHUNK); // the last N bytes
  } else {
    const start = m && m[1] ? Number(m[1]) : 0;
    const size = start === 0 ? FIRST : CHUNK;
    let end = m && m[2] ? Number(m[2]) : start + size - 1;
    if (end - start + 1 > size) end = start + size - 1;
    range = 'bytes=' + start + '-' + end;
  }

  const { token } = await accessToken();
  const r = await fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id) + '?alt=media&supportsAllDrives=true', {
    headers: { Authorization: 'Bearer ' + token, Range: range },
  });
  if (r.status === 416) {
    res.statusCode = 416;
    res.setHeader('Content-Range', r.headers.get('content-range') || 'bytes */0');
    return res.end();
  }
  if (!r.ok || !r.body) throw new HttpError(502, 'Google Drive could not send the video (status ' + r.status + ').');
  res.statusCode = r.status === 206 ? 206 : 200;
  res.setHeader('Content-Type', r.headers.get('content-type') || 'video/mp4');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  for (const hname of ['content-range', 'content-length']) {
    const v = r.headers.get(hname);
    if (v) res.setHeader(hname, v);
  }
  await pipeline(Readable.fromWeb(r.body), res);
});
