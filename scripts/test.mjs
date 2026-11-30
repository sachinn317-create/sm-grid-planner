// Checks of the parts that can run without Google or a database:  npm test
import assert from 'node:assert/strict';

function fakeRes() {
  const res = { statusCode: 200, headers: {}, body: null, headersSent: false };
  res.setHeader = (k, v) => { res.headers[k.toLowerCase()] = v; };
  res.end = (b) => { res.body = b; res.headersSent = true; };
  res.json = () => JSON.parse(res.body);
  return res;
}
async function call(file, req) {
  const mod = await import('../api/' + file + '.js');
  const res = fakeRes();
  await mod.default({ method: 'GET', headers: { host: 'planner.test' }, ...req }, res);
  return res;
}
let passed = 0;
async function test(name, fn) { await fn(); passed++; console.log('ok  ' + name); }

// ---------- plan logic ----------
const { nextSlot, merge, addDays } = await import('../api/_lib/plan.js');
await test('slots fall on Tuesdays and Fridays', () => {
  assert.equal(nextSlot('2026-11-29'), '2026-12-01'); // Sun -> Tue
  assert.equal(nextSlot('2026-12-01'), '2026-12-04'); // Tue -> Fri
  assert.equal(nextSlot('2026-12-04'), '2026-12-08'); // Fri -> Tue
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});
await test('new Drive files get the next free slots, saved rows are kept', () => {
  const tree = {
    planned: [{ id: 'aaaaa1', title: '01 A', kind: 'reel', coverId: 'c1', coverVersion: 'v' }, { id: 'aaaaa2', title: '02 B', kind: 'photo' }, { id: 'aaaaa3', title: '03 C', kind: 'reel' }],
    live: [{ id: 'lllll1', title: '01 L', kind: 'reel' }],
  };
  const rows = [{ id: 'aaaaa1', publish_date: '2026-12-08', seq: 4, caption: 'kept', kind: 'carousel', approved_by: 'm@x.com' }];
  const { posts, fresh } = merge(tree, rows, '2026-11-30');
  assert.deepEqual(fresh.map((f) => [f.id, f.publish_date, f.seq]), [['aaaaa2', '2026-12-11', 5], ['aaaaa3', '2026-12-15', 6]]);
  const a = posts.find((p) => p.id === 'aaaaa1');
  assert.equal(a.caption, 'kept'); assert.equal(a.kind, 'carousel'); assert.equal(a.date, '2026-12-08'); assert.equal(a.approvedBy, 'm@x.com');
  assert.match(a.cover, /^\/api\/img\?id=c1&v=v$/);
  const l = posts.find((p) => p.id === 'lllll1');
  assert.equal(l.live, true); assert.equal(l.source, 'live'); assert.equal(l.order, 0);
});

// ---------- Drive folder reading ----------
const { toPosts } = await import('../api/_lib/drive.js');
await test('videos become reels, "-cover" images attach to their video, order is by name', async () => {
  const files = [
    { id: 'v2', name: '02 Rig day.mp4', mimeType: 'video/mp4', modifiedTime: 't2', size: '900' },
    { id: 'i1', name: '01 Interview.JPG', mimeType: 'image/jpeg', modifiedTime: 't1' },
    { id: 'c2', name: '02 Rig day-cover.png', mimeType: 'image/png', modifiedTime: 't3' },
    { id: 'c9', name: 'Orphan_cover.jpg', mimeType: 'image/jpeg', modifiedTime: 't4' },
    { id: 'd1', name: 'notes.docx', mimeType: 'application/msword' },
  ];
  const posts = await toPosts(files, true);
  assert.deepEqual(posts.map((p) => p.id), ['i1', 'v2', 'c9']);
  const reel = posts.find((p) => p.id === 'v2');
  assert.equal(reel.kind, 'reel'); assert.equal(reel.coverId, 'c2'); assert.equal(reel.videoId, 'v2'); assert.equal(reel.videoSize, 900);
  assert.equal(posts.find((p) => p.id === 'i1').kind, 'photo');
});

// ---------- sign-in ----------
delete process.env.PLANNER_MOCK;
process.env.SESSION_SECRET = 'a-long-test-secret-value';
process.env.ALLOWED_EMAILS = 'kanika@example.com, Manny@Example.com';
process.env.GOOGLE_CLIENT_ID = 'client-123';
const auth = await import('../api/_lib/auth.js');
const cookieFor = (email, extra = {}) => 'gp_session=' + encodeURIComponent(auth.sign({ email, name: 'N', exp: Math.floor(Date.now() / 1000) + 600, ...extra }));

await test('signed cookies verify, tampered or expired ones do not', () => {
  const t = auth.sign({ email: 'kanika@example.com', exp: Math.floor(Date.now() / 1000) + 60 });
  assert.equal(auth.verify(t).email, 'kanika@example.com');
  assert.equal(auth.verify(t.slice(0, -2) + 'xx'), null);
  const [body] = t.split('.');
  const forged = Buffer.from(JSON.stringify({ email: 'evil@example.com', exp: 9999999999 })).toString('base64url') + '.' + t.split('.')[1];
  assert.equal(auth.verify(forged), null);
  assert.equal(auth.verify(auth.sign({ email: 'kanika@example.com', exp: 1 })), null);
  assert.equal(auth.verify(body), null);
});
await test('allow-list is case-insensitive and checked on every request', () => {
  assert.deepEqual(auth.allowed(), ['kanika@example.com', 'manny@example.com']);
  assert.equal(auth.getUser({ headers: { cookie: cookieFor('manny@example.com') } }).email, 'manny@example.com');
  assert.equal(auth.getUser({ headers: { cookie: cookieFor('stranger@example.com') } }), null);
  assert.equal(auth.getUser({ headers: {} }), null);
});
await test('signed-out visitors get 401 and the Google client id, nothing else', async () => {
  const res = await call('state', {});
  assert.equal(res.statusCode, 401);
  assert.deepEqual(Object.keys(res.json()).sort(), ['clientId', 'error']);
  assert.equal(res.json().clientId, 'client-123');
});
await test('every data route refuses signed-out and off-list visitors', async () => {
  for (const [file, method] of [['posts', 'POST'], ['cover', 'POST'], ['img', 'GET'], ['token', 'GET']]) {
    for (const cookie of [undefined, cookieFor('stranger@example.com')]) {
      const res = await call(file, { method, headers: { host: 'planner.test', cookie }, body: { patches: [{ id: 'abcdef', caption: 'x' }], id: 'abcdef' }, query: { id: 'abcdef' } });
      assert.equal(res.statusCode, 401, file + ' should refuse');
    }
  }
});
await test('writes from another website are refused', async () => {
  const res = await call('posts', { method: 'POST', headers: { host: 'planner.test', origin: 'https://evil.example', cookie: cookieFor('kanika@example.com') }, body: { patches: [{ id: 'abcdef', caption: 'x' }] } });
  assert.equal(res.statusCode, 403);
});
await test('login rejects a made-up Google credential', async () => {
  const res = await call('login', { method: 'POST', headers: { host: 'planner.test' }, body: { credential: 'not-a-real-token' } });
  assert.equal(res.statusCode, 401);
  assert.equal(res.headers['set-cookie'], undefined);
});
await test('missing settings produce a plain-language message', async () => {
  const res = await call('state', { headers: { host: 'planner.test', cookie: cookieFor('kanika@example.com') } });
  assert.equal(res.statusCode, 500);
  assert.match(res.json().error, /GOOGLE_SERVICE_ACCOUNT_JSON|DRIVE_FOLDER_ID|SUPABASE/);
});

// ---------- saving (demo store) ----------
process.env.PLANNER_MOCK = '1';
await test('demo: state loads, slots are assigned once and stay put', async () => {
  const a = (await call('state', {})).json();
  assert.equal(a.posts.filter((p) => p.source === 'planned').length, 12);
  assert.equal(a.posts.filter((p) => p.source === 'live').length, 18);
  const b = (await call('state', {})).json();
  assert.deepEqual(a.posts.map((p) => p.date), b.posts.map((p) => p.date));
  const dates = a.posts.filter((p) => p.source === 'planned').map((p) => p.date);
  assert.equal(new Set(dates).size, 12);
});
await test('demo: captions, order, approval and hiding are saved and read back', async () => {
  const post = (file, body) => call(file, { method: 'POST', headers: { host: 'planner.test', origin: 'https://planner.test' }, body });
  let r = await post('posts', { patches: [{ id: 'mockPlanned01', caption: 'Hello' }, { id: 'mockPlanned02', publish_date: '2027-01-05', seq: 40 }, { id: 'mockPlanned03', approved: true }, { id: 'mockPlanned04', hidden: true }] });
  assert.equal(r.statusCode, 200);
  let s = (await call('state', {})).json();
  const get = (id) => s.posts.find((p) => p.id === id);
  assert.equal(get('mockPlanned01').caption, 'Hello');
  assert.equal(get('mockPlanned02').date, '2027-01-05');
  assert.equal(get('mockPlanned03').approvedBy, 'demo@example.com');
  assert.equal(get('mockPlanned04').hidden, true);
  // editing the caption of an approved post removes the approval
  await post('posts', { patches: [{ id: 'mockPlanned03', caption: 'Changed' }] });
  s = (await call('state', {})).json();
  assert.equal(get('mockPlanned03').approvedBy, null);
  assert.equal(get('mockPlanned03').caption, 'Changed');
});
await test('demo: bad input is refused', async () => {
  const post = (body) => call('posts', { method: 'POST', headers: { host: 'planner.test' }, body });
  for (const patches of [[], [{ id: '../x', caption: 'a' }], [{ id: 'abcdef' }], [{ id: 'abcdef', publish_date: 'tomorrow' }], [{ id: 'abcdef', kind: 'story' }], [{ id: 'abcdef', cover_url: 'https://evil.example/x.jpg' }], [{ id: 'abcdef', caption: 'x'.repeat(5001) }]]) {
    assert.equal((await post({ patches })).statusCode, 400);
  }
});
await test('demo: a cover upload must be a real JPEG', async () => {
  const post = (body) => call('cover', { method: 'POST', headers: { host: 'planner.test' }, body });
  assert.equal((await post({ id: 'mockPlanned01', dataUrl: 'data:text/html;base64,PGI+' })).statusCode, 400);
  assert.equal((await post({ id: 'mockPlanned01', dataUrl: 'data:image/jpeg;base64,' + Buffer.alloc(400, 1).toString('base64') })).statusCode, 400);
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(400, 7)]);
  const ok = await post({ id: 'mockPlanned01', dataUrl: 'data:image/jpeg;base64,' + jpeg.toString('base64') });
  assert.equal(ok.statusCode, 200);
  const s = (await call('state', {})).json();
  assert.equal(s.posts.find((p) => p.id === 'mockPlanned01').customCover, true);
});

await test('placeholders join the plan, take part in slot order, and only they can be deleted', async () => {
  const post = (body) => call('posts', { method: 'POST', headers: { host: 'planner.test' }, body });
  assert.equal((await post({ patches: [{ id: 'ph-abc123', placeholder: true, publish_date: '2027-02-02', seq: 99, kind: 'reel' }] })).statusCode, 200);
  assert.equal((await post({ patches: [{ id: 'ph-abc123', note: 'Post-release interview, phase 3' }] })).statusCode, 200);
  let s = (await call('state', {})).json();
  const ph = s.posts.find((p) => p.id === 'ph-abc123');
  assert.ok(ph && ph.placeholder && ph.source === 'planned' && ph.cover === null);
  assert.equal(ph.note, 'Post-release interview, phase 3');
  assert.equal(ph.date, '2027-02-02');
  // a Drive post cannot be turned into a placeholder or deleted
  assert.equal((await post({ patches: [{ id: 'mockPlanned05', placeholder: true }] })).statusCode, 400);
  assert.equal((await post({ patches: [{ id: 'mockPlanned05', remove: true }] })).statusCode, 400);
  assert.equal((await post({ patches: [{ id: 'ph-abc123', note: 'x'.repeat(501) }] })).statusCode, 400);
  // swap: a Drive post takes the slot, the placeholder goes
  assert.equal((await post({ patches: [{ id: 'mockPlanned06', publish_date: '2027-02-02', seq: 99 }, { id: 'ph-abc123', remove: true }] })).statusCode, 200);
  s = (await call('state', {})).json();
  assert.equal(s.posts.find((p) => p.id === 'ph-abc123'), undefined);
  assert.equal(s.posts.find((p) => p.id === 'mockPlanned06').date, '2027-02-02');
});
await test('a placeholder pushes the next new Drive file to a later slot', () => {
  const tree = { planned: [{ id: 'aaaaa1', title: 'A', kind: 'reel' }], live: [] };
  const rows = [{ id: 'ph-zzzzz', placeholder: true, publish_date: '2026-12-04', seq: 1, note: 'n' }];
  const { posts, fresh } = merge(tree, rows, '2026-11-30');
  assert.equal(fresh[0].publish_date, '2026-12-08');
  assert.equal(posts.filter((p) => p.placeholder).length, 1);
});

console.log('\n' + passed + ' checks passed');
