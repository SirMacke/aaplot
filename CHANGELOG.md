# aaplot

## 0.1.1

### Patch Changes

- 80c6663: Small fixes after 0.1.0.

  - **`--version`.** `aaplot --version` and `aaplot -v` print the version and exit 0. They used to fail with "unknown option".
  - **Plot corner labels.** A corner label keeps one blank cell from any marker instead of ending flush against it ("Lcheap + weaker"), the right label can no longer overwrite the left one, and no label covers either median line. Each label stays on its side of the vertical line; where that quadrant is narrower than the label, the label is left out. A top or bottom row that the horizontal line runs through carries no labels.
  - **Plot markers.** Past the 61 unique markers (`A`–`Z`, `a`–`z`, `1`–`9`) points share `*`. The old `10`, `11`, … were two characters in a one-cell slot and pushed their row a cell to the right. A point with no free cell on or around its position was listed in the legend but not drawn; it now shares its cell, and that cell and all its points show `*`, so every legend entry is on the chart.
  - **Plot frame.** The top border is as wide as the canvas and the bottom border (it was two cells wider), the bottom corners stay `└` and `┘` when an x tick lands on the first or last column (they turned into `┴`), and the legend header's `#` and `model` sit over the marker and model columns.
  - **Plot legend.** `aaplot plot` prints a legend row for every plotted point. With a `--height` shorter than the legend it used to stop at the canvas height with `… ↓13 more`; the rows now run on below the chart. The TUI legend still scrolls.
  - **Plot stats line.** `n=` shows points plotted out of the models they were picked from (`n=25/35`), the same `plotted` and `total` as `plot --json`. It used to print `n=25/25`. A model with a $0 price cannot sit on the log price axis, so `plot --x output-price --json` now counts it in `omitted` instead of `plotted`.
  - **Models table.** In the TUI the Intel, Eng, Speed and Date headers are right-aligned over their right-aligned values.
  - **Compare.** The column headers (slugs) and the Creator row are right-aligned over the right-aligned values, in the TUI and in `aaplot compare`.
  - **Free models.** A token price of exactly $0 prints as `free` in the models table, in Compare and in the detail card, not as `$0`. A missing price is still `—`. Where the API reports a $0.00 cost per task for a free model, that is a real $0, not a missing cost: it prints as `free`, sorts first on cost, passes `--max-cost` and `--cheap`, and wins the `$/task` row in Compare. `--json` now gives `cost_per_task` and `index_run_cost` as `0` for such a model, where 0.1.0 gave `null`. A free model the API reports no cost for still shows `—` and `null`. A model with a $0 cost has no value (intelligence ÷ $0) and is not on the plot's log cost axis. The value floor and the `--cheap` median are taken over costs above $0, so no other model's value or filter result changes.
  - **Demo data.** `--demo` has one free model, `bramble-open`.

## 0.1.0

### Minor Changes

- dcadadf: Require Node.js 22 or newer. Node 20 reached end of life in April 2026, and ink 7 already needed Node 22. CI now tests Node 22, 24 and 26. Minor and patch dependency bumps.
- 05bb7f3: Adapt to Artificial Analysis' Intelligence Index v5. The Coding and Agentic indexes are retired (the API returns `null` for every model), and index costs are now reported per task, so several columns were empty or showed `0`.

  - **Indexes.** The `code` column, the Code and Agentic compare rows and the detail-card figures are gone. Models shows `eng` (the Engineering Index) instead. Compare and the Models detail card show all six Capability Indexes: Eng, Finance, Legal, Health, Strategy, Econ.
  - **Cost.** The cost column is now cost per Intelligence Index task (`$/task`), the figure on the Artificial Analysis leaderboard, instead of the cost of the whole index run (`idx$`). A cost the API reports as exactly $0.00 is treated as missing. Costs below $0.10 print with two significant figures (`$0.0051`, not `$0.01`).
  - **Value.** Value is intelligence ÷ cost per task, and only models in the upper half by intelligence get one: those at or above the median Intelligence Index of all models that have a cost. The rest show `—` and sort last. Value prints with three significant figures, so it no longer rounds to `0`.
  - **Filters.** `--max-cost` is the highest cost per task in USD (was: index-run cost). `--cheap` keeps models at or below the median cost per task (was: median output price). `--min-quality` is unchanged, but v5 scores run lower: the top model is around 65.
  - **Plot.** Y is the Intelligence Index, the Engineering Index or speed; X is cost per task (default) or output price. The Coding and Agentic Y axes and the index-run cost X axis are gone.
  - **Keys.** In the TUI, `e` sorts Models by eng and selects the engineering Y axis on Plot. `c` and `a` no longer do anything.
  - **One-shot flags.** `aaplot models --sort` takes `intel|eng|value|cost|speed|release`. `aaplot plot --y` takes `intelligence|engineering|speed`, `--x` takes `task-cost` (default) or `output-price`, and `--sort` takes `intelligence|engineering|speed|value`.
  - **JSON.** Model records carry `intelligence_index`, `engineering_index`, `finance_and_accounting_index`, `legal_index`, `healthcare_and_medical_index`, `strategy_and_ops_index`, `economics_index`, `value`, `cost_per_task` and `index_run_cost` (the whole run). There is no `coding_index` or `agentic_index`. `value` is `null` below the floor. Compare metrics are `intel`, `engineering`, `finance`, `legal`, `healthcare`, `strategy`, `economics`, `speed`, `ttft`, `value`, `task_cost`, `input_price`, `output_price`, `release`. Plot JSON reports `"x": "task_cost"`.
  - **Compare.** An unknown slug still exits 1, and now suggests up to three close slugs: `unknown model slug: claude-opus (did you mean claude-opus-5, …?)`.
  - Plot presets saved by 0.0.3 keep working: a `coding` Y axis loads as engineering, `agentic` as intelligence, and an index-run cost X axis as cost per task.
  - Sorting by cost now puts the cheapest model first by default, matching its "lowest $/task" label.
  - `--demo` data is synthetic Index v5 data.

- 942588e: Add one-shot scripting modes: `aaplot models`, `aaplot plot` and `aaplot compare <slug>...` print a text view and exit, and `--json` prints machine-readable output. Plot JSON gives each point a display `quadrant` label and a stable `quadrant_id` (`cheap_high`, `pricey_high`, `cheap_low`, `pricey_low`). Unknown options and commands, and non-numeric `--min-quality` / `--max-cost` values, now exit with a usage error instead of being ignored. The filter flags apply to `models` and `plot`; `compare` shows exactly the slugs given.

### Patch Changes

- 41e29cb: Read speed and time to first token from the API's new `performance_v3` object. Artificial Analysis returns `null` for every field of the old `performance` object from December 10, 2026, which would have blanked the speed column, the speed plot axis and the Speed/TTFT compare rows. The numbers are now 5-day means instead of 72-hour medians. End-to-end response time has no free-tier replacement, so the E2E compare row and the `e2e` figure in the model detail view are gone. `--json` output renames `median_output_tokens_per_second` and `median_time_to_first_token_seconds` to `mean_output_tokens_per_second` and `mean_time_to_first_token_seconds`, and drops `median_end_to_end_response_time_seconds` and the `e2e` compare metric. Cached data from older versions is refetched once after upgrading.

## 0.0.3

### Patch Changes

- d04338c: Open Plot on intel vs index-run cost instead of restoring last session's axes.

## 0.0.2

### Patch Changes

- 1a99d46: Fix first-run quit, 429 hangs, Media refresh, typecheck, and README for the initial npm release.
