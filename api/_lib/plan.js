// Pure logic: joins what is in Drive with what is saved in the database,
// and gives every new planned post the next free publishing slot.

export function addDays(iso, n) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function todayIso(now = new Date()) {
  const tz = process.env.PLANNER_TIMEZONE || 'Europe/London';
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

// Two posts a week: the next Tuesday or Friday after the given day.
export function nextSlot(afterIso) {
  let d = afterIso;
  for (let i = 0; i < 8; i++) {
    d = addDays(d, 1);
    const day = new Date(d + 'T00:00:00Z').getUTCDay();
    if (day === 2 || day === 5) return d;
  }
  return addDays(afterIso, 3);
}

function shape(item, row, source) {
  const driveCover = item.coverId
    ? '/api/img?id=' + encodeURIComponent(item.coverId) + '&v=' + encodeURIComponent(item.coverVersion || '')
    : null;
  return {
    id: item.id,
    source,
    title: item.title,
    kind: row.kind || item.kind,
    live: source === 'live' ? true : !!row.live,
    pinned: !!row.pinned,
    hidden: !!row.hidden,
    caption: row.caption || '',
    date: row.publish_date || null,
    seq: Number(row.seq) || 0,
    cover: row.cover_url || driveCover,
    driveCover,
    customCover: !!row.cover_url,
    videoId: item.videoId || null,
    videoSize: item.videoSize || 0,
    videoMime: item.videoMime || null,
    count: item.count || 1,
    approvedBy: row.approved_by || null,
    placeholder: !!row.placeholder,
    note: row.note || '',
    approvedAt: row.approved_at || null,
  };
}

export function merge(tree, rows, today) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const planned = new Set(tree.planned.map((i) => i.id));
  // Placeholders are slots with no Drive file yet. They live only in the database.
  const placeholders = rows.filter((r) => r.placeholder && !planned.has(r.id));
  let last = addDays(today, -1);
  let maxSeq = 0;
  for (const r of rows) {
    if (!planned.has(r.id) && !r.placeholder) continue;
    maxSeq = Math.max(maxSeq, Number(r.seq) || 0);
    if (r.publish_date && !r.live && !r.hidden && r.publish_date > last) last = r.publish_date;
  }
  const fresh = [];
  for (const item of tree.planned) {
    const r = byId.get(item.id);
    if (r && r.publish_date) continue;
    last = nextSlot(last);
    maxSeq += 1;
    const created = { id: item.id, publish_date: last, seq: maxSeq };
    fresh.push(created);
    byId.set(item.id, { ...(r || {}), ...created });
  }
  const posts = [];
  for (const item of tree.planned) posts.push(shape(item, byId.get(item.id) || {}, 'planned'));
  for (const r of placeholders) posts.push(shape({ id: r.id, title: 'Placeholder', kind: 'reel' }, r, 'planned'));
  tree.live.forEach((item, i) => {
    const p = shape(item, byId.get(item.id) || {}, 'live');
    p.order = i;
    posts.push(p);
  });
  return { posts, fresh };
}
