# Parallel work plan

Several agents work on Inlay at the same time. Each one takes a track, stays inside its own files and opens small pull requests. Luke merges.

## Goal

A scan should outline the right shapes, name them correctly, suggest products that look like them and cover everything in the room. Today, on 180 labeled rooms, 81.5% of tags have the right label, 49.9% also have a close outline and 74.3% of visible furniture types are found. The catalog has 229 products, with only 4 dressers, 4 pillows and 5 cabinets, so many matches cannot be close.

## Tracks

| Track | Owner | Result | Owns |
| --- | --- | --- | --- |
| A. Recognition | Claude | Better outlines and labels, more pieces per scan | `dist/segments.mjs`, `dist/instances.mjs`, `dist/detections.mjs`, `dist/vision-worker.mjs`, `dist/limits.mjs`, `dist/photo.mjs`, `dist/models/seg.onnx`, `dist/models/pieces.onnx`, `dist/models/names.onnx`, `tools/eval-*`, `tools/check-vision.mjs` |
| B. Products | Astra | Closer matches from a larger catalog | `dist/catalog.json`, `dist/previews.webp`, `dist/market.mjs`, `dist/features.mjs`, `dist/studies.json`, `dist/models/mobile.onnx`, `tools/index-catalog.mjs`, `tools/download-photos.mjs`, `tools/previews.cjs` |
| C. App | Another Claude thread, or Astra after B | Shareable shopping list, room for more tags | `dist/main.js`, `dist/scene.js`, `dist/planner.mjs`, `dist/optimizer.mjs`, `dist/mobile.mjs`, `dist/scanner.mjs`, `dist/scan-model.mjs`, `dist/shopping.mjs`, `dist/list.mjs`, `dist/index.html`, `dist/*.css` |

Astra gets products because that work needs to reach the store sites, and Claude's cloud environment blocks them.

### A. Recognition

1. Add an outline score to the benchmark: overlap between each tag's mask and the labeled object.
2. Compare larger models on accuracy, download size and time per scan. Pick one with those numbers in the pull request.
3. Fix sofas tagged as chairs and missed floor lamps, the most visible mistakes.
4. Done: several of the same type can be tagged, with 10 automatic and 12 total tags.

Done when the held-out scores beat 81.5%, 49.9% and 74.3%.

### B. Products

1. Grow the catalog to about 1,000 products. Start with the thinnest types: dresser, pillow, cabinet, office chair, dining table, throw, mirror and stool. Aim for at least 25 of each of the 23 types, across styles, colors and prices.
2. Check that every photo shows one product on a plain background and that its `kind` is right.
3. Build a matching check: at least 50 furniture crops from real rooms, each with its top three matches side by side, scored for type, shape and color. Record the score before and after.
4. Use that score to tune `similarity`, or to replace the matching model if tuning is not enough.

Done when the matching score improves, every type has 25 products and `catalog.json` plus `previews.webp` stay under 5 MB together.

### C. App

1. Done: 12 tags fit without overlap in scans and the live camera, on phones and desktop, with the budget open or closed.
2. Done: the shopping list has quantities, store links, price dates and availability, with a link to share. Links hold the store, variant ID and product page, so they survive catalog changes.

Done when a shared list opens correctly on another device.

## Contracts between tracks

Change these only in a pull request of their own, and tell the other owners first.

- **Detected object** (A to C): `{ kind, box, ax, ay, path, count, certainty, feature }`. `box` is `[x0, y0, x1, y1]` from 0 to 1, `ax` and `ay` are the price anchor from 0 to 1, and `path` is an SVG path in photo pixels.
- **Mask** (A to B): `cutout` in `features.mjs` reads a 128 × 128 mask and a 512 × 512 image. Track A must keep giving it those sizes.
- **Feature** (B to A and C): `{ vector, tone }`, built by `describe` in `features.mjs`. Changing the matching model means rebuilding every vector in `catalog.json` and `studies.json` in the same pull request.
- **Product** (B to C): `{ kind, host, shop, id, price, name, variant, photo, url, tone, vector }`. `price` is integer cents. The order of `items` must match the tiles in `previews.webp`.
- **Types:** the 23 names in `market.mjs`. Adding one needs all three tracks.

## Rules

- Start each branch from the latest `main`, named `<agent>/<track>-<topic>`. Never push to `main` or to another agent's branch.
- Keep one topic per pull request. If you need a file you do not own, ask its owner through Luke, or make that edit a separate small pull request.
- Put new tests in your own file: `tests/recognition.test.mjs`, `tests/products.test.mjs` or `tests/app.test.mjs`. Edit an existing test only when your change alters what it checks.
- Run `node --test tests/*.test.mjs` before every push. Track A also runs the benchmark, and track B the matching check.
- Update from `main` after every merge. The agent whose pull request is still open resolves the conflict.
- Edit only the README lines about your own track.
- Keep money in integer cents, photos on the device and secrets out of `dist`.
- End each pull request with what changed, the numbers, what was not tested and what comes next, so another agent can continue from it.

## Order

A, B and C start together. Recheck the matching score after A changes its masks, because better masks also change the matches.
