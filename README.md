# Inlay

**What would it cost to recreate a room you love?** Point your phone at a furnished room or open a photo from a model home, a saved interior or an AI-generated design. Inlay identifies furniture on your device, finds similar products across stores and fits the room to a budget.

[![A cursor clicks a sofa to compare three alternatives. As the budget drops from $5,000 to $1,500, the suggested products and total change.](demo/Preview.gif)](https://github.com/Lukietoo/inlay/raw/refs/heads/main/demo/Inlay-Three-Rooms.mp4)

[30-second film](https://github.com/Lukietoo/inlay/raw/refs/heads/main/demo/Inlay-Three-Rooms.mp4) · [Product brief](PRD.md) · [Backlog](TODO.md)

## Mobile scanner

The mobile web app opens directly to **Live camera** and **Choose a photo**. It skips the tour, sample rooms and budget controls. Tap an estimate to see similar pieces from stores in a bottom sheet. Use **Add tag** for missing pieces, **Edit tag** for corrections or **New scan** to clear the room. **List** turns the scan into a shopping list you can share.

Open the site over HTTPS on a phone. The scanner asks for permission when you choose the camera. Adding the scanner to your home screen gives it an Inlay icon. Use the `?scan=1` link to open the same experience on a larger screen. Rotating your phone keeps the current scan and selections.

## Try it locally

Use Node.js 22 or newer. The bundled app includes the model weights and runtime. No API keys or package installation are required for the default experience.

```sh
git clone https://github.com/Lukietoo/inlay.git
cd inlay
node server/local.mjs
```

Open [the room viewer](http://127.0.0.1:8000) on desktop or [the scanner](http://127.0.0.1:8000/?scan=1) at any size.

### Desktop controls

- **Start with the room.** Open **Budget** and drag the slider or type a dollar limit. The thumbnails change as different combinations become affordable. **Use prices** applies the preview. Cancel keeps your previous selections.
- **Lock a piece you want.** Choose a store price, then select **Lock** in that piece's panel. The budget keeps it and reworks everything else. If your locked pieces cost more than the limit, the panel shows by how much.
- **Scan in person.** Choose **Scan → Live camera** and hold the phone steady. Tap an estimate to freeze the view and compare that piece. **Freeze & compare** captures the whole view, including when recognition is still running. The camera needs HTTPS or localhost and browser permission.
- **Use a photo.** Choose **Scan → Choose a photo**, drag in an image or paste a screenshot. Use **＋ Tag** to add missed pieces or **Edit tag** to correct a category. **Scan → Remove my scan** clears the photo or frozen frame.
- **Try it without a camera.** Choose **Scan → Try a sample scan**. Switch rooms with **Next sample**. The live view loads about 20 MB of models and runtime. The first photo or frozen frame loads another 50 MB. The sample uses the same recognition pipeline as the camera.
- **Compare a piece.** In **Prices**, tap the furniture itself or its tag. Sort by appearance or price. Open a merchant listing to verify size, availability and final cost. The budget excludes tax and shipping.
- **Share a shopping list.** Choose **List** to see the chosen store products with quantities, links, price dates and availability. **Copy link** (**Share list** on phones) makes a link that opens the same list on another device and checks the stores again.
- **Use the keyboard.** Left and right switch rooms, **P** toggles prices, **B** opens Budget, and **Escape** cancels a preview or closes the current panel.

## How it works

1. **Choose a frame.** The [scanner](dist/scanner.mjs) checks a 24 × 18 grayscale sample for motion and sends one steady frame at a time to the local worker. Moving the camera clears old tags and invalidates pending results. Tapping a price keeps the exact analyzed frame and looks at it again with both segmentation models. A selected photo skips the motion check.
2. **Segment the image.** SegFormer B0 runs through ONNX Runtime Web in a worker. Connected components become object outlines with price anchors inside the masks. For photos and frozen frames, RF-DETR Seg Nano also outlines each chair, sofa, bed and table separately. D-FINE S names furniture by box, which helps with tables and missed lamps. The results are [combined](dist/segments.mjs). The live view uses SegFormer alone to stay fast. If either extra model cannot load within 30 seconds, the scan continues without it. The automatic pass selects up to 10 objects. Visitors can tag up to 12.
3. **Retrieve similar products.** MobileNetV4 maps each masked crop to a compact visual signature. The [ranking function](dist/features.mjs) combines cosine similarity with color distance. Within each of 23 categories, duplicate variants are collapsed and the six closest distinct listings form a shortlist. A scanned piece starts at the price of its closest match, with store-checked offers first. A color-only fallback is labeled.
4. **Check availability.** Camera tags show estimates from the local index of 229 variants from 12 stores. After a freeze or photo scan, Inlay checks public product IDs through [Shopify Storefront](https://shopify.dev/docs/api/storefront), excludes confirmed unavailable results and identifies dated prices when a store cannot be reached. Matches are suggestions and may differ in style, materials or dimensions.
5. **Optimize the room.** The [solver](dist/optimizer.mjs) treats the task as a multiple-choice knapsack. It chooses one product per included object to maximize summed visual similarity under an integer-cent limit. After processing each object, it removes any partial plan that costs more without improving similarity. A locked piece enters the solver as a single option at its latest known price. A binary search over the remaining plans handles slider changes. When even the cheapest complete room exceeds the limit, the editor shows the shortfall and disables Apply.

Inlay requests video only when you choose **Live camera**. It never records video or requests audio. Freezing, closing or leaving the tab stops the camera. Photos, camera frames and visual signatures stay in the browser tab. A local sheet of small catalog thumbnails lets the budget preview update without fetching every image. Price checks send public variant IDs to retailers. A shared list link holds product choices, quantities and dated prices after the `#`, which browsers do not send to the server. It never includes the photo. External searches pass the product category and a color hint to the selected marketplace.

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

### Recognition accuracy

The recognition check scores the scanner on 348 labeled room photos from the ADE20K validation split, which the model was not trained on. The labeling rules were tuned on 168 of them. These results are for the other 180.

| Version | Right label | Right label and a close outline | Visible furniture types found |
| --- | ---: | ---: | ---: |
| Original rules | 71.3% (533 of 748) | not measured | 61.5% (483 of 786) |
| Better rules | 77.6% (570 of 735) | 36.7% (270 of 735) | 65.6% (516 of 786) |
| Second model, 10 tags | 80.4% (732 of 910) | 49.9% (454 of 910) | 71.8% (564 of 786) |
| Third model | 81.5% (791 of 971) | 49.9% (485 of 971) | 74.3% (584 of 786) |

A close outline shares at least 70% of its combined area with the labeled object. Small tables and floor lamps are still often mislabeled. These scores cover photos and frozen frames. The live view is less accurate. The first command needs Python with pyarrow, NumPy and Pillow, and downloads about 470 MB.

```sh
python3 tools/eval-rooms.py /tmp/rooms
node tools/eval-recognition.mjs /tmp/rooms
```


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
