# Inlay

**What would it cost to recreate a room you love?** Start with a photo of a model home, a saved interior or an AI-generated room. Inlay identifies furniture on your device, finds similar products across stores and fits the whole room to a budget.

[![A cursor clicks a sofa to compare three alternatives. As the budget drops from $5,000 to $1,500, the suggested products and total change.](demo/Preview.gif)](https://github.com/Lukietoo/inlay/raw/refs/heads/main/demo/Inlay-Three-Rooms.mp4)

[30-second film](https://github.com/Lukietoo/inlay/raw/refs/heads/main/demo/Inlay-Three-Rooms.mp4) · [Product brief](PRD.md) · [Backlog](TODO.md)

## Try it locally

Use Node.js 22 or newer. The bundled app includes the model weights and runtime. No API keys or package installation are required for the default experience.

```sh
git clone https://github.com/Lukietoo/inlay.git
cd inlay
node server/local.mjs
```

Open [localhost on port 8000](http://127.0.0.1:8000).

- **Start with the room.** Open **Budget** and drag the slider or type a dollar limit. The thumbnails change as different combinations become affordable. **Use prices** applies the preview. Cancel keeps your previous selections.
- **Try recognition.** Drop or paste a room image, or choose **Photo → Try a sample photo**. The first scan loads about 20 MB of models and runtime. Select **＋** to add missed pieces, or **Edit tag** to correct a category.
- **Compare a piece.** In **Prices**, tap the furniture itself or its tag. Sort by appearance or price. Open a merchant listing to verify size, availability and final cost. The budget excludes tax and shipping.
- **Use the keyboard.** Left and right switch rooms, **P** toggles prices, **B** opens Budget, and **Escape** cancels a preview or closes the current panel.

## How it works

1. **Segment the photo.** SegFormer B0 runs through ONNX Runtime Web in a worker. Connected components become object outlines with price anchors inside the masks. The automatic pass selects up to six objects. Visitors can tag up to eight.
2. **Retrieve similar products.** MobileNetV4 maps each masked crop to a compact visual signature. The [ranking function](dist/features.mjs) combines cosine similarity with color distance. Within each of 23 categories, duplicate variants are collapsed and the six closest distinct listings form a shortlist. A color-only fallback is labeled.
3. **Check availability.** The index contains 229 variants from 12 stores. Inlay checks public product IDs through [Shopify Storefront](https://shopify.dev/docs/api/storefront), excludes confirmed unavailable results and identifies dated prices when a store cannot be reached. Matches are suggestions and may differ in style, materials or dimensions.
4. **Optimize the room.** The [solver](dist/optimizer.mjs) treats the task as a multiple-choice knapsack. It chooses one product per included object to maximize summed visual similarity under an integer-cent limit. After processing each object, it removes any partial plan that costs more without improving similarity. A binary search over the remaining plans handles slider changes. When even the cheapest complete room exceeds the limit, the editor shows the shortfall and disables Apply.

Photos and their visual signatures stay in the browser tab. A local sheet of small catalog thumbnails lets the budget preview update without fetching every image. Price checks send public variant IDs to retailers. External searches pass the product category and a color hint to the selected marketplace.

## Validation

```sh
node --test tests/*.test.mjs
```

The optimizer tests enumerate every combination in the three authored scenes and compare the solver with exhaustive search at every attainable price. The December 22, 2026 snapshot produced these results on Node.js 24.

| Scene | Combinations tested | Distinct optimal plans | Total under a $1,500 cap |
| --- | ---: | ---: | ---: |
| Living room | 46,656 | 20 | $1,371.26 |
| Study | 46,656 | 27 | $1,194.75 |
| Bedroom | 46,656 | 9 | $1,306.04 |

Those 139,968 combinations test the optimizer. The three staged examples use manually drawn outlines and precomputed crop signatures. Their original prices are illustrative until a visitor chooses store offers or applies a plan. The film renders the same solver with the saved catalog. Refreshed store prices and different masks can change the totals.

Run both models on unannotated images with the optional canvas dependency.

```sh
npm install --no-save @napi-rs/canvas@0.1.100
node tools/check-vision.mjs
node tools/check-scenes.mjs
node tools/check-vision.mjs /path/to/room.jpg
```

The default check processes three landscape images and three portrait compositions without loading the staged outlines. It prints detected categories, plan counts and totals. This is a pipeline check. It does not establish recognition accuracy on unseen rooms. Portrait images and partially hidden furniture can lead to missed or mistaken detections.

## Marketplace access

Amazon and eBay have separate price-sorted search links. Those searches do not feed the room optimizer. An optional eBay Browse API adapter for the local server accepts environment variables `EBAY_CLIENT_ID` and `EBAY_CLIENT_SECRET` for an approved application. It has been tested with simulated responses. The static build contains no secrets.

## Rebuilding the film

Install the optional canvas dependency above, FFmpeg and Python with NumPy and SciPy. The film uses an original score and three staged interiors. The comparison products are drawn from the corresponding shortlists.

```sh
node tools/download-photos.mjs
node tools/previews.cjs
node tools/lookbook.mjs
python3 tools/score.py
node tools/film.cjs
```

When changing the catalog, rebuild [the visual index](tools/index-catalog.mjs) and the thumbnail sheet in catalog order. The renderer checks that the showcased products still belong to the shortlists. Availability and images can change.

## Credits

This is a noncommercial research and evaluation project. The bundled SegFormer weights have a research and evaluation restriction. See [model, font and asset credits](THIRD_PARTY.md).
