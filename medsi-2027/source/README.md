# MEDSI 2027 catalog · V4.0

Static Russian-language catalog and approval interface. The public entry point is `../index.html`; all 37 product cards and pictures remain available before JavaScript runs. No build dependencies or third-party frontend scripts are required.

## Build and verify

From the repository root:

```bash
node medsi-2027/source/build-catalog.cjs
node medsi-2027/source/verify-logic.cjs
```

The builder writes `medsi-2027/index.html` and the five revised concept SVGs. The other source album images in `medsi-2027/images` are retained unchanged. To build into another existing catalog directory, set `MEDSI_OUTPUT_DIR` to its absolute path.

## Source files

- `catalog-data.json`: the original 37 product records, stable numeric IDs and SKUs, published prices and descriptions.
- `build-catalog.cjs`: static HTML and product metadata; includes CSS and application scripts in the final HTML.
- `catalog-app.js`: quantities, decisions, partial budgets, draft storage, imports/exports, form handoff and printing.
- `catalog-compare.js`: comparison of two or three products at the same published quantity tier.
- `catalog.css`: desktop, mobile and print layouts.
- `concept-art.cjs`: SVG overrides for MD-01, MD-03, MD-06, MD-11 and MD-12.
- `verify-logic.cjs`: regression checks executing the real application functions in isolated VM contexts.

## Data and calculation rules

The product array fields are name, technology, collection, unused cost field, price at 100, dimensions, description, image key, SKU, and optional price tiers `[sample,25,100,300]`. Keep the 37 array positions, names and SKUs stable: older drafts and JSON backups reference them. The UI can sort cards without reordering this data.

Main collection prices exist only at the published quantities 25, 100 and 300. Experimental prices are preliminary references at 100. Additional collection prices remain unknown until entered. Unknown costs must not be replaced with zero or interpolated. A partial budget includes every known amount for approved items and reports the remaining unknown portions. The prices in the source were preserved in V4.0; no supplier quote or price refresh is implied.

MD-16 and A08 are sets of three items. Their prices and quantities refer to complete sets. Sample prices can be overridden independently. All monetary arithmetic uses integer kopecks and validates the safe numeric range.

## Drafts and sending

The legacy `medsi2027-v1` storage is retained for compatibility. V4 stores changes independently by SKU and field group, with atomic manual-price/price pairs. Importing a backup replaces the draft through one generation snapshot. Two tabs merge unrelated fields; the last saved change wins for the same field. This is local browser storage, not account-based cloud synchronization.

The send button opens the existing Google Form with reviewer name and summary prefilled. The recipient record is created only after the reviewer presses Send in Google Forms and receives its confirmation. Long summaries use the copy/paste fallback. The catalog does not submit responses silently.

JSON v3 backups remain supported; new exports are v4. CSV uses UTF-8 BOM and semicolon separators, preserves kopecks, identifies set units and guards text against spreadsheet formula interpretation.

## Verification performed for V4.0

- 16 regression groups: reference prices, cents, partial budgets, sets, legacy data, strict import, concurrent tabs/fields, atomic import, storage failure recovery and CSV behavior.
- Browser checks on desktop and a 375 px viewport: quantities, sample overrides, invalid input, filtering/sorting, comparison, undo, grouped review and dock visibility.
- Live two-tab synchronization of quantity and comment, preserving both.
- Exact equality of the catalog summary and both prefilled Google Form fields. No test response submitted.
- Print selection preserves the on-screen filter and card visibility.

GitHub Pages publishes the repository through its existing deploy workflow. Commit generated HTML and changed images together with source changes.
