# Grid Planner

Plans the Instagram grid for **storyandmotion.commercial** six weeks ahead.

- The page shows the profile at Instagram's own sizes (phone: 3 across, desktop: 4 across).
- Drag a planned post to rearrange the grid. The posts swap publishing dates.
- Click a post to write its caption. It saves as you type.
- **Placeholders** hold a slot for content that does not exist yet, with a note for the team. On the Instagram view they are an empty space.
- The **third tab** (the repost icon) shows only the planned posts, in publishing order, next one first.
- Opened reels play, streamed from Drive through the planner, so the folder stays private.
- Covers and reels come from a shared Google Drive folder. Nothing is posted to Instagram: copy the caption across when it is time.

## How it is put together

| Part | Where | What it does |
|---|---|---|
| The page | `index.html` | Everything Kanika and Manny see |
| Sign-in | `api/login.js` | Sign in with Google, limited to the emails in `ALLOWED_EMAILS` |
| Drive | `api/_lib/drive.js` | Reads the shared folder through a read-only robot account |
| The plan | `api/_lib/db.js` | Captions, dates, order, approvals and custom covers, stored in Supabase |

Setting it up for the first time: see **[SETUP.md](SETUP.md)**.

## Trying it without any accounts

```
npm install
npm run dev      # opens a demo on http://localhost:3000 with stand-in posts
npm test         # checks sign-in, saving and the Drive folder rules
```
