# Setting up the Grid Planner

About 30 minutes, once. You need: your GitHub (this repo), your Vercel, your Supabase, your Google account, and one Drive folder owned by Story & Motion.

Menu names in Google and Supabase change now and then. If a name below does not match what you see, look for the closest one, or ask.

Keep a note open as you go. You will collect **seven values** and paste them into Vercel in Part 4.

---

## Part 1 · Supabase (where captions and order are saved)

1. Go to supabase.com and create a **New project**. Name it `sm-grid-planner`. Pick the London region. Set a database password and keep it somewhere safe.
2. Open **SQL Editor** > **New query**. Paste everything from the file `supabase.sql` in this repo. Press **Run**. The result should say `Grid Planner database is ready`. The script is safe to run again, and some updates to the planner will ask you to.
3. Open **Project Settings** > **API Keys** (on some projects this is under **API**).
   - Copy the **Project URL**. It looks like `https://abcdefgh.supabase.co`. → value 1, `SUPABASE_URL`
   - Copy the **secret key**. It starts with `sb_secret_`. On older projects it is called `service_role`. → value 2, `SUPABASE_SECRET_KEY`

The secret key is a master key to this database. It only ever goes into Vercel. Do not put it in a chat, an email or this repo. Do not use the publishable or anon key here: it will not work.

---

## Part 2 · Google (sign-in, and the robot that reads Drive)

Go to console.cloud.google.com, signed in with **your own** Google account.

### 2a. A project
1. Top bar > project picker > **New project**. Name it `SM Grid Planner`. Create it and make sure it is selected.

### 2b. Switch on Drive
2. Menu > **APIs & Services** > **Library**. Search for **Google Drive API**. Open it and press **Enable**.

### 2c. The sign-in screen
3. Menu > **APIs & Services** > **OAuth consent screen**. (It may open as **Google Auth Platform** with a **Get started** button.)
4. App name: `Grid Planner`. Support email: yours. Audience: **External**. Contact email: yours. Finish.
5. Open **Audience**. Under **Test users** press **Add users**, then add your own Google email, Kanika's and Manny's. Save. While the app is in *Testing*, only the people listed here can sign in, which suits a tool for three people. Ignore the **Publish app** button. If it is greyed out, that changes nothing: publishing would only remove the need to list test users.

### 2d. The sign-in button
6. Open **Clients** (or **Credentials** > **Create credentials** > **OAuth client ID**). Type: **Web application**. Name: `Grid Planner web`.
7. Leave **Authorised JavaScript origins** empty for now. You add the Vercel address in Part 4.
8. Create it and copy the **Client ID**. It ends in `.apps.googleusercontent.com`. → value 3, `GOOGLE_CLIENT_ID`. You do not need the client secret.

### 2e. The robot account
9. Menu > **IAM & Admin** > **Service Accounts** > **Create service account**. Name: `grid-planner-drive`. Press **Create and continue**, skip the optional steps, press **Done**.
10. Copy the robot's email address. It looks like `grid-planner-drive@sm-grid-planner-123456.iam.gserviceaccount.com`. You need it in Part 3.
11. Click the robot > **Keys** > **Add key** > **Create new key** > **JSON** > **Create**. A file downloads.
12. Open that file in a text editor and copy **all** of it, from the first `{` to the last `}`. → value 4, `GOOGLE_SERVICE_ACCOUNT_JSON`

That file is the robot's password. After pasting it into Vercel, delete the downloaded copy. It can only read what is shared with the robot, which will be one folder.

---

## Part 3 · Drive (done from the Story & Motion Google account)

1. Create a folder, for example `Grid Planner`.
2. Inside it create two folders named exactly **Planned** and **Live**.
3. Right-click the `Grid Planner` folder > **Share**. Paste the robot's email from step 10. Set it to **Viewer**. Untick *Notify people*. Share.
4. Copy the link to the `Grid Planner` folder. → value 5, `DRIVE_FOLDER_ID` (the whole link is fine)

### What goes in the folders

| Put this in Drive | The planner shows |
|---|---|
| A video in **Planned** | A reel. Drive's own preview frame is the cover until you choose another. |
| An image in **Planned** | A photo post |
| An image named like the video plus `-cover`, for example `Dubai chapter.mp4` and `Dubai chapter-cover.jpg` | The designed cover for that reel |
| A folder of images inside **Planned** | A carousel. The first image is the cover. |
| Images in **Live**, named `01`, `02`, `03` … newest first | The posts already on the profile |

New files in **Planned** take the next free Tuesday or Friday. Drag them in the planner to change the order.

---

## Part 4 · Vercel

1. vercel.com > **Add New** > **Project** > import `sm-grid-planner`. Framework preset: **Other**. Leave the build settings alone.
2. Open **Environment Variables** and add these seven, each for *Production*:

| Name | Value |
|---|---|
| `SUPABASE_URL` | value 1 |
| `SUPABASE_SECRET_KEY` | value 2 |
| `GOOGLE_CLIENT_ID` | value 3 |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | value 4, the whole file contents |
| `DRIVE_FOLDER_ID` | value 5, the folder link |
| `ALLOWED_EMAILS` | value 6: the Google emails that may sign in, separated by commas. Yours, Kanika's and Manny's. |
| `SESSION_SECRET` | value 7: any long random text of 32 characters or more. Mash the keyboard. Nobody needs to remember it. |

3. Press **Deploy**. When it finishes, copy the site address, for example `https://sm-grid-planner.vercel.app`.
4. Back in Google (step 7): open the **Grid Planner web** client and add that address under **Authorised JavaScript origins**. No slash at the end. Save. Google can take a few minutes to accept it.

To let someone else in later: add their email to `ALLOWED_EMAILS` in Vercel and **Redeploy**, and add them under **Test users** in Google (Part 2, step 5). To remove someone, take them off `ALLOWED_EMAILS` and redeploy. Any change to these variables needs a redeploy to take effect.

---

## Part 5 · Check it works

1. Open the site address. You should see **Sign in with Google**.
2. Sign in with an email on the list. The profile appears.
3. Put one image in **Planned** and one in **Live** in Drive, then press **Refresh from Drive**. Both should appear with their pictures.
4. Click the planned post, type a caption, close it, reload the page. The caption should still be there.
5. Sign in from a private window with an email that is **not** on the list. It should be refused.

### If something goes wrong

The planner shows a message that names the problem. The common ones:

| Message mentions | Fix |
|---|---|
| `GOOGLE_CLIENT_ID is missing` | Add it in Vercel, redeploy |
| Google's own error "origin is not allowed" | Step 4 of Part 4: the address must match exactly, with `https://` and no trailing slash. Wait a few minutes. |
| `is not on the access list` | Add the email to `ALLOWED_EMAILS`, redeploy |
| Google's own screen "Access blocked" or "has not completed the Google verification process" | That person is not a test user yet. Add their email under **Test users** (Part 2, step 5). |
| `could not find the folder` | The folder is not shared with the robot's email, or `DRIVE_FOLDER_ID` is wrong |
| `Drive API is not switched on` | Part 2b |
| `database table is missing` | Run `supabase.sql` (Part 1, step 2) |
| Posts show a coloured tile with the file name instead of a picture | Drive has not made a preview yet. Wait a minute and refresh. For images over 4 MB that never get a preview, upload a smaller copy or use **Upload a thumbnail** on the post. |

---

## What is stored where

- **Story & Motion's Drive:** the videos and images. The planner only reads them.
- **Your Supabase:** captions, publishing dates, order, approvals, and any cover chosen inside the planner (a picked frame or an uploaded thumbnail).
- **Your Vercel:** the site and the seven settings above.
- **Nobody's browser:** nothing important. Only the view choices (phone or desktop, dates on or off).

Once a day Vercel calls `/api/keepalive`, so Supabase's free plan does not pause the database for being idle.
