# Memory Lane 📸

A printable photo album website. Friends can add pictures along with a
description and/or the favorite memory behind each one — then the whole
album can be printed to paper or saved as a PDF.

## Features

- **Add memories** — upload **one or many** pictures at once, with an
  optional title, your name, and the story behind the moment.
- **Circuit-board cover** — a lime-green cover with red, glowing traces
  that look like a printed circuit board.
- **Print / Save as PDF** — one click opens your browser's print dialog.
  Choose your printer, or "Save as PDF." Each memory lays out on its own
  page, and the lime/red backgrounds are preserved.
- **A closing dedication** — the album ends with a personal thank-you note.
- **Editable cover** — click the title or subtitle on the cover to change them.
- **Export / Import** — save the whole album (photos included) to a single
  `.json` file so you can back it up or hand it to someone else to add to.

## How it works

Everything runs in the browser — there is **no server**. Photos and text
are stored locally in your browser (`localStorage`), so your album stays
private on your device until you choose to print or export it. Large photos
are automatically scaled down so they fit in local storage.

Because it's a fully static site, you can open `index.html` directly, or
host it anywhere (e.g. GitHub Pages).

## Sharing the album with friends

Since there's no shared server, the easiest ways to collect everyone's
memories:

1. **One device / passed around** — open the site and let each friend add
   their own pictures and memories.
2. **Export & merge** — each person adds their memories, clicks **Export**,
   and sends you the `.json` file. You click **Import** and choose *merge*
   to combine everyone's contributions into one album, then print it.

## Running locally

Just open `index.html` in a browser. For the cleanest experience (and to
avoid any browser file restrictions), you can serve it:

```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

## Printing tips

- In the print dialog, enable **Background graphics** so the lime-green
  cover and red circuit lines show up.
- Choose **A4** or **Letter**, portrait.
- Pick **Save as PDF** as the destination to get a PDF instead of paper.
