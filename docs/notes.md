# Inlay notes

Controls, methods and measurements. Start with the [README](../README.md).

## Mobile scanner

The mobile web app opens directly to **Live camera** and **Choose a photo**. It skips the tour, sample rooms and budget controls. Tap an estimate to see similar pieces from stores in a bottom sheet. Use **Add tag** for missing pieces, **Edit tag** for corrections or **New scan** to clear the room. **List** turns the scan into a shopping list you can share.

Open the site over HTTPS on a phone. The scanner asks for permission when you choose the camera. Adding the scanner to your home screen gives it an Inlay icon. Use the `?scan=1` link to open the same experience on a larger screen. Rotating your phone keeps the current scan and selections.

## Desktop controls

- **Start with the room.** Open **Budget** and drag the slider or type a dollar limit. The thumbnails change as different combinations become affordable. **Use prices** applies the preview. Cancel keeps your previous selections.
- **Lock a piece you want.** Choose a store price, then select **Lock** in that piece's panel. The budget keeps it and reworks everything else. If your locked pieces cost more than the limit, the panel shows by how much.
- **Scan in person.** Choose **Scan → Live camera** and hold the phone steady. Tap an estimate to freeze the view and compare that piece. **Freeze & compare** captures the whole view, including when recognition is still running. The camera needs HTTPS or localhost and browser permission.
- **Use a photo.** Choose **Scan → Choose a photo**, drag in an image or paste a screenshot. Use **＋ Tag** to add missed pieces or **Edit tag** to correct a category. **Scan → Remove my scan** clears the photo or frozen frame.
- **Try it without a camera.** Choose **Scan → Try a sample scan**. Switch rooms with **Next sample**. The live view loads about 20 MB of models and runtime. The first photo or frozen frame loads another 50 MB. The sample uses the same recognition pipeline as the camera.
- **Compare a piece.** In **Prices**, tap the furniture itself or its tag. Sort by appearance or price. Open a merchant listing to verify size, availability and final cost. The budget excludes tax and shipping.
- **Share a shopping list.** Choose **List** to see the chosen store products with quantities, links, price dates and availability. **Copy link** (**Share list** on phones) makes a link that opens the same list on another device and checks the stores again.
- **Use the keyboard.** Left and right switch rooms, **P** toggles prices, **B** opens Budget, and **Escape** cancels a preview or closes the current panel.

## How it works

1. **Choose a frame.** The [scanner](../dist/scanner.mjs) checks a 24 × 18 grayscale sample for motion and sends one steady frame at a time to the local worker. Moving the camera clears old tags and invalidates pending results. Tapping a price keeps the exact analyzed frame and looks at it again with both segmentation models. A selected photo skips the motion check.
2. **Segment the image.** SegFormer B0 runs through ONNX Runtime Web in a worker. Connected components become object outlines with price anchors inside the masks. For photos and frozen frames, RF-DETR Seg Nano also outlines each chair, sofa, bed and table separately. D-FINE S names furniture by box, which helps with tables and missed lamps. The results are [combined](../dist/segments.mjs). The live view uses SegFormer alone to stay fast. If either extra model cannot load within 30 seconds, the scan continues without it. The automatic pass selects up to 10 objects. Visitors can tag up to 12.
3. **Retrieve similar products.** MobileNetV4 maps each masked crop to a compact visual signature. The [ranking function](../dist/features.mjs) weighs silhouette overlap at 40%, color at 40% and the visual signature at 20%. Tint counts up to twice as much on dark pieces, so dark brown is mistaken for black less often. Within each of 23 categories, duplicate variants are collapsed and the six closest distinct listings form a shortlist. A scanned piece starts at the price of its closest match, with store-checked offers first. A color-only fallback is labeled.
4. **Check availability.** Camera tags show estimates from the local index of 990 products from 10 stores. After a freeze or photo scan, Inlay checks public product IDs through [Shopify Storefront](https://shopify.dev/docs/api/storefront), excludes confirmed unavailable results and identifies dated prices when a store cannot be reached. Matches are suggestions and may differ in style, materials or dimensions.
5. **Optimize the room.** The [solver](../dist/optimizer.mjs) treats the task as a multiple-choice knapsack. It chooses one product per included object to maximize summed visual similarity under an integer-cent limit. Besides the six closest listings, it considers any listing cheaper than everything that looks closer, so a tight budget can still be met. The panel counts those as looser matches. After processing each object, it removes any partial plan that costs more without improving similarity. A locked piece enters the solver as a single option at its latest known price. A binary search over the remaining plans handles slider changes. When even the cheapest complete room exceeds the limit, the editor shows the shortfall and disables Apply.

Inlay requests video only when you choose **Live camera**. It never records video or requests audio. Freezing, closing or leaving the tab stops the camera. Photos, camera frames and visual signatures stay in the browser tab. A local sheet of small catalog thumbnails lets the budget preview update without fetching every image. Price checks send public variant IDs to retailers. A shared list link holds product choices, quantities and dated prices after the `#`, which browsers do not send to the server. It never includes the photo. External searches pass the product category and a color hint to the selected marketplace.

## Validation

```sh
node --test tests/*.test.mjs
```

The optimizer tests enumerate every combination in the three authored scenes and compare the solver with exhaustive search at every attainable price. The December 26, 2026 catalog and ranking produced these results.

| Scene | Combinations tested | Distinct optimal plans | Total under a $1,500 cap | Cheapest complete room |
| --- | ---: | ---: | ---: | ---: |
| Living room | 368,640 | 78 | $1,430.61 | $704.60 |
| Study | 326,592 | 73 | $1,107.09 | $322.55 |
| Bedroom | 211,680 | 71 | $1,274.72 | $306.54 |

Those 906,912 combinations test the optimizer. The three staged examples use manually drawn outlines and precomputed crop signatures. Their original prices are illustrative until a visitor chooses store offers or applies a plan. The film shows the earlier 229-product catalog, so its products and totals differ. Refreshed store prices and different masks can change the totals.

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

### Product matches

The matching check compares the top three products for 87 pieces from the held-out rooms with the cropped photo. Shape is silhouette overlap and color is average color closeness, so both favor a ranking built on them.

```sh
MATCH_ROOMS=/tmp/rooms node --test tests/products.test.mjs
```

| Ranking | Right type | Shape | Color |
| --- | ---: | ---: | ---: |
| Signature and color | 93.1% | 42.6% | 90.0% |
| Shape added | 93.1% | 53.7% | 89.0% |
| Tint counts more on dark pieces | 93.1% | 54.0% | 87.9% |

The last change lowers the color score, because plain RGB distance also treats dark brown and black as close. It cut gray and black suggestions for dark brown and other dark, tinted pieces from 33 to 27 of 93. In a blind look at the 24 shortlists that changed, 8 got better, 4 got worse and 12 were about the same.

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

When changing the catalog, rebuild [the visual index](../tools/index-catalog.mjs) and the thumbnail sheet in catalog order. The renderer checks that the showcased products still belong to the shortlists. Availability and images can change.
