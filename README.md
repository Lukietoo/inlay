# Inlay

Point your phone at a furnished room, or open a photo of one. Inlay picks out the furniture, finds similar pieces you can buy, and fits the room to a budget.

**[Try it](https://inlay-dist.vercel.app)**

[![Clicking a sofa to compare three alternatives, then dropping the budget from $5,000 to $1,500](demo/Preview.gif)](https://github.com/Lukietoo/inlay/raw/refs/heads/main/demo/Inlay-Three-Rooms.mp4)

The three rooms in the demo are AI-generated, and their furniture was outlined by hand. Your own photos go through the real recognition models.

Recognition runs in the browser, so photos never leave your device. Products come from a saved list of 990 items from 10 stores. The budget slider picks the set that looks closest to the room without going over. Budgets only work on desktop for now.

## Run it

You need Node.js 22 or newer. There is nothing to install and no API key.

```sh
git clone https://github.com/Lukietoo/inlay.git
cd inlay
node server/local.mjs
```

Open http://127.0.0.1:8000 for the desktop view, or http://127.0.0.1:8000/?scan=1 for the phone scanner. Tests run with `node --test tests/*.test.mjs`.

## What doesn't work well

- About one label in five is wrong on 180 test photos. Small tables and floor lamps are the worst.
- Outlines are rough. Only half of the tags had both the right label and a close outline.
- Matches are similar pieces, not the exact item in the photo, and size isn't checked.
- Saved prices go out of date when a store can't be reached.

How it works and how it was measured: [docs/notes.md](docs/notes.md). What's next: [TODO.md](TODO.md).

## Credits

Noncommercial use only, because of the license on the SegFormer weights. See [model, font and image credits](THIRD_PARTY.md).
