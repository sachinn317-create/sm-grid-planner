// Sign-in: Google proves who the person is, then we keep a signed cookie.
// Only emails listed in ALLOWED_EMAILS get in.
import crypto from 'node:crypto';
import { HttpError, isMock } from './http.js';

const COOKIE = 'gp_session';
const MAX_AGE = 60 * 60 * 24 * 14; // two weeks

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) {
    throw new HttpError(500, 'SESSION_SECRET is missing or shorter than 16 characters. Add it in Vercel, then redeploy.');
  }
  return s;
}

function mac(text) {
  return crypto.createHmac('sha256', secret()).update(text).digest('base64url');
}

export function sign(payload) {
  const text = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return text + '.' + mac(text);
}

export function verify(token) {
  if (!token || typeof token !== 'string') return null;
  const [text, sig] = token.split('.');
  if (!text || !sig) return null;
  const a = Buffer.from(sig);
  const b = Buffer.from(mac(text));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(text, 'base64url').toString('utf8'));
    if (!p.exp || p.exp < Date.now() / 1000) return null;
    return p;
  } catch {
    return null;
  }
}

export function allowed() {
  return (process.env.ALLOWED_EMAILS || '')
    .split(/[,;\s]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

function cookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i > -1) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}

export function getUser(req) {
  if (isMock()) return { email: 'demo@example.com', name: 'Demo user', picture: '' };
  const p = verify(cookies(req)[COOKIE]);
  if (!p || !p.email) return null;
  // Checked on every request, so removing an email from the list locks that person out at once.
  if (!allowed().includes(p.email)) return null;
  return { email: p.email, name: p.name || p.email, picture: p.picture || '' };
}

export function requireUser(req) {
  const u = getUser(req);
  if (!u) throw new HttpError(401, 'Please sign in.');
  return u;
}

export function setSession(res, user) {
  const token = sign({ ...user, exp: Math.floor(Date.now() / 1000) + MAX_AGE });
  res.setHeader('Set-Cookie', `${COOKIE}=${encodeURIComponent(token)}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Lax`);
}

export function clearSession(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`);
}
