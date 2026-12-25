---
"aaplot": patch
---

Plot output fixes.

- **X axis ticks.** On a narrow price range (one creator, a small `--top`) the X axis had no ticks, or a single one under the wrong value. It now has at least two, each under its own value; a tick outside the drawn range is left out instead of being moved onto the edge. A plot of a single point gets a label on both axes.
- **Legend names.** The legend cut model slugs at 15 characters, so variants with a long common start looked identical. `aaplot plot` now prints every slug in full. The dashboard widens the column as far as the terminal allows and ends a cut name with `…`.
- **Quadrant labels in colour.** The corner labels (`cheap + smart`, …) were missing whenever colour was on, which is the normal case. They are shown there too, faint, so the coloured markers stay in front.
