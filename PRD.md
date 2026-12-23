# Inlay · Recreate a room within budget

Someone furnishing their first apartment has a model-home photo, a saved interior or an AI-generated inspiration image. They want to know which pieces they can actually buy together for a set amount. An exact version of the pictured furniture may never have existed.

## Mobile scanner

On a phone, open directly to **Live camera** and **Choose a photo**. Offer a direct scanner link that works on any screen. Keep the desktop room tour separate. No sample rooms, sample scans, room navigation or budget controls belong in the phone flow. Do not preload studio images or recognition models on the start screen.

- Ask for camera permission only when someone chooses the live camera. Offer a photo when camera access is blocked. Closing the camera, cancelling or returning from the background leaves both choices available.
- Show real scan results with the grid reveal, tappable estimates and an item count. Compare similar products in a bottom sheet, correct mistakes, add missing pieces and start a fresh scan without leaving the phone layout.
- Preserve the active scan when the phone rotates. Respect safe areas, reduced motion and keyboard access. Test small and large phones in both orientations and verify the desktop tour still works.

## Live camera

During a room tour, a visitor opens **Scan** and chooses the rear camera, an existing photo or a clearly labeled sample. Show estimated prices as the visitor points the camera at furniture. Let them freeze a frame to check store availability, compare alternatives and set a whole-room budget. Existing file selection, paste and drop remain available.

- Request video only after an explicit tap. Never ask for a microphone. Do recognition and visual search on the device. Do not record or upload the feed.
- Keep video playing while recognition runs. Allow one frame in flight. Suppress stale estimates when the phone moves, the orientation changes or the scanner closes.
- Stop every camera track on close, freeze, navigation, loss of visibility and error. Never restart a hidden camera automatically. Handle a late permission grant safely.
- Provide a usable photo fallback for denied access, unsupported browsers and missing hardware. Sample mode must use the real recognition pipeline and never request camera permission.
- Verify framing, cleanup, motion, empty detections and the transition from scanning to comparisons and budgeting.

## Room planning

1. Find the pieces. Accept a file, a dropped image, a pasted screenshot or the sample. Segment furnishings on the device. Show a grid and price tags on the photo. Let the visitor tap furniture directly, fix a label or add a missed object. Keep the image in memory and clear it on request.
2. Find similar products. Compare isolated pieces against the catalog by visual features and color. Show separate listings within a category, their retailer links, price provenance and a price sort. Mark color-only matches. Avoid claims of exact identification or the lowest price on the web.
3. Fit the room to a budget. Offer one Budget control in either view. The visitor enters a USD limit or drags a slider to see prices change in the room. Maximize summed visual similarity among the six closest distinct listings per included piece. Pick exactly one per piece, preserve existing exclusions and prefer a lower price on a tie. Use integer cents before shipping and tax.

## Acceptance

- Preview before applying. Cancel restores the previous view. Changes in a different room or a late store response must never affect the active choices.
- For an infeasible budget, show the minimum and shortfall. Never hide a piece to make the math work. Disable Apply on incomplete or over-budget plans.
- Distinguish dated catalog prices from refreshed prices. Drop confirmed unavailable items. Never turn a failed price check into a free item. External marketplace searches stay separate.
- Support keyboard and touch. Keep the room visible. Test the optimizer against exhaustive enumeration, ties, unavailable items and very low budgets.
- Evaluate automatic recognition separately from the three authored rooms.

## Film

Keep the 30-second, three-room edit. Pull back from the opening room. Use the white grid, cursor clicks and three comparable products per selection. Show a budget change and the computed room total. Keep room titles and navigation out. Use dated US prices.

## Later

Personalized shopping is deferred. See [the backlog](TODO.md).
