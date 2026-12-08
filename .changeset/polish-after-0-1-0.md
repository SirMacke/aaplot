---
"aaplot": patch
---

Small fixes after 0.1.0.

- **`--version`.** `aaplot --version` and `aaplot -v` print the version and exit 0. They used to fail with "unknown option".
- **Plot corner labels.** A corner label keeps one blank cell from any marker instead of ending flush against it ("Lcheap + weaker"), the right label can no longer overwrite the left one, and no label covers the median line in the top or bottom row. Each label stays on its side of the median line; where that quadrant is narrower than the label, the label is left out.
- **Plot markers.** Past the 61 unique markers (`A`–`Z`, `a`–`z`, `1`–`9`) points share `*`. The old `10`, `11`, … were two characters in a one-cell slot and pushed their row a cell to the right.
- **Plot stats line.** `n=` shows points plotted out of the models they were picked from (`n=25/35`), the same `plotted` and `total` as `plot --json`. It used to print `n=25/25`. A model with a $0 price cannot sit on the log price axis, so `plot --x output-price --json` now counts it in `omitted` instead of `plotted`.
- **Models table.** In the TUI the Intel, Eng, Speed and Date headers are right-aligned over their right-aligned values.
- **Free models.** A token price of exactly $0 prints as `free` in the models table, in Compare and in the detail card, not as `$0`. A missing price is still `—`, and so is the cost per task of a free model. `--json` is unchanged.
- **Demo data.** `--demo` has one free model, `bramble-open`.
