// Stand-in data for running the planner without Google or a database:
//   PLANNER_MOCK=1 npm run dev
// Never active on Vercel unless that variable is set there on purpose.

const PLANNED = [
  ['USR 20 Dubai chapter', 'reel'], ['BTS Glastonbury rig day', 'reel'], ['Showreel 2027 teaser', 'reel'],
  ['Arora Gala 60 second cut', 'reel'], ['Frames from Cannes', 'carousel'], ['Interview setup two cameras', 'photo'],
  ['Kudos at the Natural History Museum', 'reel'], ['One Kind Act the room', 'carousel'], ['Colour grade before and after', 'carousel'],
  ['Magic AI brand film cut', 'reel'], ['How we light an interview', 'reel'], ['A year in frames', 'carousel'],
];
const LIVE = [
  'Showreel', 'USR 20 the night', 'USR 20 the invitation', 'Arora Gala Night', 'Avolites at Glastonbury', 'Anthony Joshua',
  'XFC Fight Night', 'Kudos Natural History Museum', 'One Kind Act Gala', 'Magic Mirror', 'Nathan Bendon Muay Thai',
  'ForNatasha at Eventim Apollo', 'Amir Khan San B', 'BTS crane day', 'Interview founder story', 'Frames Dubai', 'BTS sound check', 'Year one',
];

export function mockTree() {
  const pad = (n) => String(n).padStart(2, '0');
  return {
    planned: PLANNED.map(([title, kind], i) => ({ id: 'mockPlanned' + pad(i + 1), title: pad(i + 1) + ' ' + title, kind, coverId: null, videoId: null, count: kind === 'carousel' ? 4 : 1 })),
    live: LIVE.map((title, i) => ({ id: 'mockLive' + pad(i + 1), title: pad(i + 1) + ' ' + title, kind: 'reel', coverId: null })),
    notes: ['Demo mode: these posts are stand-ins, and nothing is saved after the server stops.'],
    folderUrl: 'https://drive.google.com/',
  };
}

const store = (globalThis.__gpMock ||= { rows: new Map(), covers: new Map() });

export const mockDb = {
  rows() { return [...store.rows.values()]; },
  upsert(rows) {
    for (const r of rows) {
      const defaults = { caption: '', publish_date: null, seq: 0, kind: null, live: false, pinned: false, hidden: false, cover_url: null, approved_by: null, approved_at: null, note: '', placeholder: false };
      store.rows.set(r.id, { ...defaults, ...(store.rows.get(r.id) || {}), ...r });
    }
  },
  remove(ids) {
    for (const id of ids) { const r = store.rows.get(id); if (r && r.placeholder) store.rows.delete(id); }
  },
  cover(id, buffer) {
    store.covers.set(id, buffer);
    return 'data:image/jpeg;base64,' + buffer.toString('base64');
  },
};
