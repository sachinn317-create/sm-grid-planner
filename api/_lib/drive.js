// Reads the shared Google Drive folder through the tool's own "robot" Google
// account (a service account). It can only see what has been shared with it,
// and it only ever asks for read access.
import { JWT } from 'google-auth-library';
import { HttpError, isMock } from './http.js';
import { mockTree } from './mock.js';

const API = 'https://www.googleapis.com/drive/v3/';
const FOLDER = 'application/vnd.google-apps.folder';
const isImg = (m) => /^image\//.test(m || '');
const isVid = (m) => /^video\//.test(m || '');
const base = (name) => name.replace(/\.[^.]+$/, '');

let cachedToken = null;

function credentials() {
  let raw = (process.env.GOOGLE_SERVICE_ACCOUNT_JSON || '').trim();
  if (!raw) throw new HttpError(500, 'GOOGLE_SERVICE_ACCOUNT_JSON is not set in Vercel. Paste the whole key file there, then redeploy.');
  if (!raw.startsWith('{')) raw = Buffer.from(raw, 'base64').toString('utf8');
  let j;
  try { j = JSON.parse(raw); } catch {
    throw new HttpError(500, 'GOOGLE_SERVICE_ACCOUNT_JSON is not valid. Paste the whole contents of the key file, from the first { to the last }.');
  }
  if (!j.client_email || !j.private_key) {
    throw new HttpError(500, 'GOOGLE_SERVICE_ACCOUNT_JSON is missing client_email or private_key. Use the JSON key file of the service account.');
  }
  return { email: j.client_email, key: j.private_key.replace(/\\n/g, '\n') };
}

export function robotEmail() {
  try { return credentials().email; } catch { return ''; }
}

export async function accessToken() {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 120000) return cachedToken;
  const c = credentials();
  const jwt = new JWT({ email: c.email, key: c.key, scopes: ['https://www.googleapis.com/auth/drive.readonly'] });
  let cred;
  try { cred = await jwt.authorize(); } catch (e) {
    throw new HttpError(502, 'Google rejected the robot account key. Check GOOGLE_SERVICE_ACCOUNT_JSON. (' + (e.message || 'no detail') + ')');
  }
  cachedToken = { token: cred.access_token, expiresAt: cred.expiry_date || Date.now() + 55 * 60 * 1000 };
  return cachedToken;
}

export function folderId() {
  const raw = (process.env.DRIVE_FOLDER_ID || '').trim();
  if (!raw) throw new HttpError(500, 'DRIVE_FOLDER_ID is not set in Vercel. Paste the link of the shared Drive folder there, then redeploy.');
  const m = raw.match(/\/folders\/([A-Za-z0-9_-]+)/) || raw.match(/[?&]id=([A-Za-z0-9_-]+)/);
  return m ? m[1] : raw;
}

async function driveJson(path, params) {
  const { token } = await accessToken();
  const r = await fetch(API + path + '?' + new URLSearchParams(params), { headers: { Authorization: 'Bearer ' + token } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const detail = (j.error && j.error.message) || 'status ' + r.status;
    if (r.status === 404) {
      throw new HttpError(502, 'Google Drive could not find the folder. Check DRIVE_FOLDER_ID, and that the folder is shared with ' + robotEmail() + '.');
    }
    if (r.status === 403 && /has not been used|is disabled/i.test(detail)) {
      throw new HttpError(502, 'The Google Drive API is not switched on for the Google project. Enable it in the Google Cloud console, wait a minute, then refresh.');
    }
    throw new HttpError(502, 'Google Drive: ' + detail);
  }
  return j;
}

async function listChildren(id) {
  const files = [];
  let pageToken;
  do {
    const params = {
      q: `'${id}' in parents and trashed = false`,
      fields: 'nextPageToken, files(id, name, mimeType, modifiedTime, size)',
      orderBy: 'name',
      pageSize: '200',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    };
    if (pageToken) params.pageToken = pageToken;
    const j = await driveJson('files', params);
    files.push(...(j.files || []));
    pageToken = j.nextPageToken;
  } while (pageToken);
  return files;
}

// Turns a folder listing into posts.
//   video            -> a reel
//   image            -> a photo (or, in Live, the cover of a live post)
//   "name-cover.jpg" -> the designed cover for the video called "name"
//   subfolder        -> a carousel (Planned only), first file is the cover
export async function toPosts(files, planned) {
  const covers = new Map();
  const rest = [];
  for (const f of files) {
    if (isImg(f.mimeType)) {
      const m = base(f.name).toLowerCase().match(/^(.*?)[\s_-]+cover$/);
      if (m && m[1].trim()) { covers.set(m[1].trim(), f); continue; }
    }
    rest.push(f);
  }
  const out = [];
  for (const f of rest) {
    const title = base(f.name);
    const key = title.toLowerCase().trim();
    if (isVid(f.mimeType)) {
      const c = covers.get(key);
      if (c) covers.delete(key);
      out.push({ id: f.id, title, kind: 'reel', coverId: (c || f).id, coverVersion: (c || f).modifiedTime, hasDesignedCover: !!c, videoId: f.id, videoSize: Number(f.size) || 0, videoMime: f.mimeType });
    } else if (isImg(f.mimeType)) {
      out.push({ id: f.id, title, kind: planned ? 'photo' : 'reel', coverId: f.id, coverVersion: f.modifiedTime });
    } else if (f.mimeType === FOLDER && planned) {
      out.push({ folder: f });
    }
  }
  // A "-cover" image with no matching video is simply a post of its own.
  for (const f of covers.values()) {
    out.push({ id: f.id, title: base(f.name), kind: planned ? 'photo' : 'reel', coverId: f.id, coverVersion: f.modifiedTime });
  }
  await Promise.all(out.map(async (o, i) => {
    if (!o.folder) return;
    const kids = (await listChildren(o.folder.id)).filter((k) => isImg(k.mimeType) || isVid(k.mimeType));
    out[i] = kids.length
      ? { id: o.folder.id, title: o.folder.name, kind: 'carousel', coverId: kids[0].id, coverVersion: kids[0].modifiedTime, count: kids.length }
      : null;
  }));
  return out.filter(Boolean).sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }));
}

export async function listTree() {
  if (isMock()) return mockTree();
  const root = folderId();
  const top = await listChildren(root);
  const find = (name) => top.find((f) => f.mimeType === FOLDER && f.name.trim().toLowerCase() === name);
  const plannedFolder = find('planned');
  const liveFolder = find('live');
  const notes = [];
  let plannedFiles;
  if (plannedFolder) {
    plannedFiles = await listChildren(plannedFolder.id);
  } else {
    plannedFiles = top.filter((f) => f !== liveFolder);
    notes.push('No folder named "Planned" was found in Drive, so files in the main folder are treated as planned posts.');
  }
  let liveFiles = [];
  if (liveFolder) liveFiles = await listChildren(liveFolder.id);
  else notes.push('No folder named "Live" was found in Drive, so the grid shows planned posts only. Add a "Live" folder with the covers of the posts already on the profile.');
  const [planned, live] = await Promise.all([toPosts(plannedFiles, true), toPosts(liveFiles, false)]);
  return { planned, live, notes, folderUrl: 'https://drive.google.com/drive/folders/' + root };
}

// A resized picture of a Drive file (image or video), fetched with the robot's
// credentials so the folder never has to be made public.
export async function thumbnail(id, size) {
  if (isMock()) return null;
  const meta = await driveJson('files/' + encodeURIComponent(id), { fields: 'id, mimeType, size, thumbnailLink', supportsAllDrives: 'true' });
  const { token } = await accessToken();
  if (meta.thumbnailLink) {
    const url = meta.thumbnailLink.replace(/=s\d+(-[a-z0-9-]+)?$/i, '=s' + size);
    for (const headers of [{ Authorization: 'Bearer ' + token }, {}]) {
      const r = await fetch(url, { headers }).catch(() => null);
      if (r && r.ok && /^image\//.test(r.headers.get('content-type') || '')) {
        return { buffer: Buffer.from(await r.arrayBuffer()), type: r.headers.get('content-type') };
      }
    }
  }
  // No thumbnail yet (Drive is still processing the file): send the image itself if it is small enough.
  if (isImg(meta.mimeType) && Number(meta.size) <= 4 * 1024 * 1024) {
    const r = await fetch(API + 'files/' + encodeURIComponent(id) + '?alt=media&supportsAllDrives=true', { headers: { Authorization: 'Bearer ' + token } });
    if (r.ok) return { buffer: Buffer.from(await r.arrayBuffer()), type: meta.mimeType };
  }
  return null;
}
