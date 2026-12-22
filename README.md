# Inlay

What would it cost to recreate a room you love? Give Inlay a photo, click a piece of furniture and compare similar items across stores. Choose an alternative or skip something you already own to see how the room total changes.

[![A white grid reveals furniture prices. A cursor clicks the sofa to compare three alternatives.](demo/Preview.gif)](https://github.com/Lukietoo/inlay/raw/refs/heads/main/demo/Inlay-Three-Rooms.mp4)

[Watch all three rooms in 30 seconds](https://github.com/Lukietoo/inlay/raw/refs/heads/main/demo/Inlay-Three-Rooms.mp4) · [Product brief](PRD.md)

The film uses three staged interiors with hand-drawn outlines. The comparison frames show selected alternatives at December 2026 US prices, before tax and shipping. They illustrate possible substitutes for the furniture pictured.

## Try it locally

Use Node.js 22 or newer. The app includes the model weights and runtime. It needs no package installation or API keys for the default experience.

```sh
git clone https://github.com/Lukietoo/inlay.git
cd inlay
node server/local.mjs
```

Open [localhost on port 8000](http://127.0.0.1:8000). Choose **Photo** and **Try a sample photo** to see the real recognition pipeline, or pick your own room. The model download is about 20 MB on the first scan. Use the **＋** control to add a missed piece, or select a tag and choose **Edit tag** to correct its category.

The original three scenes also support **Room** and **Prices**. Their starting budgets are illustrative. Select an item, open the listing at a retailer or choose **Use price** to replace its estimate. Exclude things you already own. The left and right keys switch rooms, **P** toggles prices and **Escape** closes the current panel.

## How it works

1. **Segment locally.** A Web Worker runs SegFormer B0 with ONNX Runtime Web. Connected components become contours. Each price line starts well inside a detected mask to reduce confusion when objects overlap. The automatic pass selects up to six pieces. You can tag up to eight.
2. **Find similar items.** MobileNetV4 produces a visual signature for each masked crop. The app compares it with precomputed signatures using cosine similarity and color distance. It ranks candidates within one of 23 categories, collapses variants of the same listing and keeps up to six alternatives.
3. **Check the price.** A snapshot covers 229 variants from 12 stores. The app queries [Shopify Storefront](https://shopify.dev/docs/api/storefront) for the corresponding variant IDs, filters for available USD offers and lists lower prices first among close matches. A store outage leaves its dated prices marked as saved. Confirmed unavailable variants are removed.
4. **Build an estimate.** The quoted item price counts once. Choosing a different product or excluding a piece updates the sum. Shipping and tax are separate. A visual match can differ in size, materials or style. The lowest price applies only to the returned alternatives.

Photos and feature vectors stay in the browser tab. Store requests send public variant IDs. Retailer thumbnails load from the merchant CDN when you open a comparison. Following an external search link sends the product category and a color hint to that marketplace.

## Marketplace access

**eBay and Amazon** have price-sorted search links. The default build does not pull their prices into the budget.

For an approved [eBay Browse API](https://developer.ebay.com/api-docs/buy/browse/overview.html) application, set `EBAY_CLIENT_ID` and `EBAY_CLIENT_SECRET` as local environment variables before starting the Node server. The optional adapter uses an application token, searches US fixed-price listings and displays those keyword results separately. It has been tested with simulated API responses. No production credentials are included. The static build never reads secrets.

The local server listens only on loopback. Any static host can serve `dist/` over HTTPS with JavaScript module and WebAssembly MIME types. Static hosting uses the direct store checks and marketplace links.

## Verification

```sh
node --test tests/*.test.mjs
```

Tests cover contour placement, manual tags, nearest-product filtering, stock, currency, missing data, offer and room totals, marketplace links and the optional eBay adapter.

## Rebuilding the film

This optional path requires FFmpeg, Python with NumPy and SciPy, and the Node package `@napi-rs/canvas`. It retrieves retailer thumbnails for the edit. Images and product availability can change.

```sh
npm install --no-save @napi-rs/canvas@0.1.100
node tools/download-photos.mjs
node tools/lookbook.mjs
python3 tools/score.py
node tools/film.cjs
```

The renderer uses the same room geometry as the interactive app. Each comparison shows three selected examples from the indexed catalog. To rebuild visual signatures, supply the reviewed listings and their corresponding thumbnails to [the indexer](tools/index-catalog.mjs).

## Scope and credits

This is a noncommercial research and evaluation prototype. The bundled SegFormer weights have a research and evaluation restriction. See [model, font and asset credits](THIRD_PARTY.md) before reusing them. The staged rooms are AI-generated. Personal photos use automatic segmentation, which can confuse similar furniture types or miss partially hidden objects.
