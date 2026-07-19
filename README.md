# Memory Lane 📸

A printable, shareable photo album. Friends can add pictures along with a
description and/or the favorite memory behind each one — then the whole
album can be printed to paper or saved as a PDF. The cover is a Tron-style
scene: a lime-green neon light-grid with glowing red circuitry.

## Two ways to run

Memory Lane detects its environment automatically at startup — a small badge
in the toolbar shows which mode you're in:

- **☁ Shared album** — when the serverless backend is deployed, *everyone*
  who opens the site sees and adds to **one shared album**. Friends upload
  from their own phones; photos live in cloud storage. This is the mode you
  want for collecting memories from a group.
- **🔒 This device** — when there's no backend (you opened `index.html`
  directly, or hosted it as a plain static site), everything is saved
  privately in that browser via `localStorage`. Nothing leaves the device
  until you print or export.

The two modes share the exact same interface, so you can develop/preview
locally in "This device" mode and deploy for real sharing.

## Features

- **Add memories** — upload **one or many** pictures at once, with an
  optional title, your name, and the story behind the moment.
- **Tron cover** — a neon lime perspective grid, glowing red circuitry with
  travelling data pulses, an Orbitron title and a "Since 2022" data-plate.
- **Print / Save as PDF** — one click opens the print dialog. Each memory
  lays out on its own page and the neon backgrounds are preserved.
- **A closing dedication** — the album ends with a personal thank-you note.
- **Editable cover** — click the title or subtitle to change them (shared
  with everyone in cloud mode).
- **Export / Import** — save the whole album (photos inlined) to a single
  portable `.json` file for backup or to move it between devices/modes.

---

## Deploying the shared album (serverless + storage)

The backend is **Netlify Functions + Netlify Blobs** — no database or
bucket to configure, and it hosts the static site too.

```
netlify/functions/
  memories.mjs   GET/POST /api/memories, PUT/DELETE /api/memories/:id
  photo.mjs      POST /api/photo (upload), GET /api/photo/:id (serve)
  settings.mjs   GET/PUT /api/settings (shared cover title & subtitle)
  _lib.mjs       shared helpers (Blob store, passcode/admin checks)
netlify.toml     build + functions config
```

### One-time setup

1. Install the CLI and log in:
   ```bash
   npm install -g netlify-cli
   netlify login
   ```
2. From the project folder, create the site and deploy:
   ```bash
   npm install          # pulls in @netlify/blobs
   netlify init         # create/link a Netlify site (first time)
   netlify deploy --prod
   ```
   Netlify Blobs storage is enabled automatically — there's nothing else to
   provision. Your site (with the shared album) is live at the URL Netlify
   prints. Share that link with your friends.

### Run it locally with the backend

```bash
npm install
netlify dev          # serves the site AND the functions at http://localhost:8888
```
Opened this way the toolbar shows **☁ Shared album**, backed by local Blob
emulation.

### Optional protection (environment variables)

Set these in the Netlify UI (**Site settings → Environment variables**) — no
code changes needed:

| Variable         | Effect                                                                 |
|------------------|------------------------------------------------------------------------|
| `ALBUM_PASSCODE` | Requires this passcode to add/edit/delete. Friends are prompted once; it's remembered in their browser. Great for a private friends album. |
| `ADMIN_TOKEN`    | Restricts **deletes** to whoever holds this token (sent as the `x-admin-token` header). If unset, the passcode governs deletes. |

Leave both unset and anyone with the link can contribute freely.

### How the API stores data

- Each memory is a JSON blob keyed `entry:<id>`; each photo is a binary blob
  keyed `photo:<id>` (with its content-type in metadata).
- Photos are downscaled in the browser (max 1600px, JPEG) before upload, so
  they stay well under function/body limits and load fast.
- `GET /api/memories` returns all entries oldest-first (album timeline);
  images are fetched lazily from `GET /api/photo/:id`.

---

## Running the static-only version

No backend required — just open `index.html`, or serve it:

```bash
python3 -m http.server 8000     # then visit http://localhost:8000
```
This runs in **🔒 This device** mode. To collect memories from several
people without a backend, each person can **Export** their `.json` and you
**Import** them together, then print.

You can host this static version anywhere (GitHub Pages, etc.). To get the
shared album, use the Netlify deploy above instead.

## Printing tips

- In the print dialog, enable **Background graphics** so the neon cover
  prints.
- Choose **A4** or **Letter**, portrait; pick **Save as PDF** for a PDF.
