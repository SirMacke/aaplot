---
"aaplot": patch
---

Small fixes after 0.1.0.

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
