// Local preview:  npm run dev   then open http://localhost:3000
// Runs in demo mode by default (stand-in posts, nothing saved after you stop it).
// To run against the real services, put the Vercel variables in your shell and set PLANNER_MOCK=0.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

process.env.PLANNER_MOCK ??= '1';
process.env.SESSION_SECRET ??= 'local-preview-secret-not-for-production';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT) || 3000;

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) {
    const name = url.pathname.slice(5).replace(/[^a-z0-9-]/gi, '');
    const file = path.join(root, 'api', name + '.js');
    if (!name || !fs.existsSync(file)) { res.statusCode = 404; return res.end('{"error":"No such route."}'); }
    req.query = Object.fromEntries(url.searchParams);
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString('utf8');
    if (raw) { try { req.body = JSON.parse(raw); } catch { req.body = raw; } }
    const mod = await import(pathToFileURL(file).href);
    return mod.default(req, res);
  }
  if (url.pathname === '/' || url.pathname === '/index.html') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.end(fs.readFileSync(path.join(root, 'index.html')));
  }
  res.statusCode = 404;
  res.end('Not found');
}).listen(port, () => console.log('Grid Planner preview on http://localhost:' + port + (process.env.PLANNER_MOCK === '1' ? '  (demo mode)' : '')));
