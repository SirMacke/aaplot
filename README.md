# aaplot

Unofficial terminal dashboard for [Artificial Analysis](https://artificialanalysis.ai) model data — cost vs intelligence quadrant charts, rankings, side-by-side compares, and media arena ELOs. Not affiliated with Artificial Analysis.

Requires **Node.js 22+** (Node 20 reached end of life in April 2026).

## Install

```
npm i -g aaplot
aaplot
```

Or run without installing:

```
npx aaplot
```

Preview without an API key:

```
aaplot --demo
```

## API key

Every live request needs a free key from [artificialanalysis.ai/data-api](https://artificialanalysis.ai/data-api) (100 requests/day, shared per organisation).

Set `AA_API_KEY`, or paste the key on first run. aaplot stores it as plaintext JSON in the user config directory (`env-paths` name `aaplot`): `%APPDATA%\aaplot-nodejs\Config` on Windows, `~/.config/aaplot-nodejs` on Linux, `~/Library/Preferences/aaplot-nodejs` on macOS. POSIX files are mode `0600`. On Windows there is no extra ACL step — the file inherits your user-profile permissions. Keys are free and revocable.

## Usage

```
aaplot                 # TUI
aaplot --demo          # synthetic data, no key, no quota
aaplot --ascii         # ASCII plot markers (no braille)
aaplot --offline       # cached data only, no key needed
aaplot --creator openai --min-quality 40 --cheap
aaplot --help
aaplot --version       # or -v
```

Filters, for the TUI and for `models` / `plot`:

- `--creator <name>`: models from this creator.
- `--min-quality <n>`: Intelligence Index of at least `n`. Index v5 scores run lower than v4: the top model is around 65.
- `--max-cost <n>`: cost per task of at most `n` USD.
- `--cheap`: cost per task at or below the median, the "cheap" half of the plot.

Models the API gives no cost per task for are left out by `--max-cost` and `--cheap`. A free model that Artificial Analysis reports a $0 cost for passes both; a free model without a reported cost is left out like any other. The median is taken over the costs above $0, so it is the plot's median line.

In the TUI: `1`–`4` jump Models / Plot / Compare / Media, `?` keybindings, `r` refresh (quota-aware; bypasses a fresh cache), `q` or `ctrl+c` quit. Models sorts with `i e v $ s d` (intel, eng, value, $/task, speed, date); Plot switches Y with `i e t` (intel, engineering, speed) and X with `$ o` (cost per task, output price).

Pin models on Models (`p` / space) to drive both the Plot pin set and the Compare table. Compare marks the winner of each metric with ★.

Braille plots need a VT-capable terminal. **Windows Terminal** and **VS Code** use braille automatically. Other Windows consoles and `TERM=dumb` fall back to ASCII; `--ascii` forces that everywhere.

## What the numbers mean

aaplot shows Artificial Analysis' Intelligence Index v5 and the data published with it.

- **Intel** is the Intelligence Index. **Eng** is the Engineering Index, one of the six Capability Indexes published with v5. The other five (Finance, Legal, Health, Strategy, Econ) are in Compare, in the Models detail card and in `--json`. Artificial Analysis no longer publishes a Coding or an Agentic Index, so aaplot no longer shows them.
- **$/task** is the cost of one Intelligence Index task in USD, the "Cost per Task" on the Artificial Analysis leaderboard. A full index run costs hundreds to thousands of dollars; that total is `index_run_cost` in `--json` and "index run" in the detail card.
- **free** in a price column (`out$/1M`, Compare's `In $/1M` and `Out $/1M`, the detail card) is a token price of exactly $0; a missing price is `—`. **$/task** and the index run cost read **free** only when Artificial Analysis reports that cost as $0 for a free model. Most free models have no reported cost, and theirs is `—` like any other missing cost. `--json` keeps the number `0`. A model with a $0 cost sorts first on cost, but it has no value (intelligence ÷ $0 is not a number), and the plot leaves it out: its cost axis is logarithmic, so `n=` counts it in the total only.
- **Value** is intelligence ÷ $/task. Only models in the upper half by intelligence get one: those at or above the median Intelligence Index of all models with a cost above $0. The rest show `—` and sort last. Without that floor the ranking is led by weak models that cost a fraction of a cent per task. The floor comes from the whole dataset, so filters do not change a model's value.

## Scripting (one-shot modes)

Print and exit instead of opening the TUI. Each mode prints a plain-text view by default and JSON with `--json`. They share the TUI's cache and key, so a cached dataset costs no quota.

```
aaplot models [--sort intel|eng|value|cost|speed|release] [--top n] [--json]
aaplot plot [--y intelligence|engineering|speed] [--x task-cost|output-price]
            [--sort intelligence|engineering|speed|value] [--top n]
            [--width n] [--height n] [--ascii] [--json]
aaplot compare <slug> <slug>... [--json]
```

`--offline` and `--demo` work with every mode. The filters `--creator`, `--min-quality`, `--max-cost` and `--cheap` apply to `models` and `plot`; `compare` ignores them and always shows exactly the slugs you name. Examples:

```
aaplot models --demo --top 5
aaplot models --creator openai --json | jq '.models[].slug'
aaplot plot --y engineering --x output-price
aaplot compare gpt-5 claude-opus-4-7 --json
```

- `models` defaults to value sort (intelligence ÷ cost per task, upper half by intelligence; see above), all rows. `--sort cost` sorts by cost per task.
- `plot` prints the quadrant chart with its full legend (default top 25 by intelligence): one row per plotted point. With a `--height` shorter than the legend, the rows run on below the chart in the same column. Each point has a one-character marker: `A`–`Z`, `a`–`z`, then `1`–`9`; from the 62nd point on, points share `*`, and so do points crowded onto one cell with no free cell beside it. Every point in the legend is on the chart. The line under the chart starts with `n=plotted/total`: the points drawn, out of the models left after the filters. X is cost per task (`task-cost`, the default) or output price; Y is the Intelligence Index, the Engineering Index or speed. Colour is used only on a TTY and never when `NO_COLOR` is set. `--json` returns the plotted points, medians and each point's quadrant instead of the chart: `quadrant` is the display label, which follows the Y axis (`cheap + smart`, `cheap + fast`, …), and `quadrant_id` is a stable key for scripts, one of `cheap_high`, `pricey_high`, `cheap_low`, `pricey_low` (cheap = x at or below the median, high = y at or above it).
- `compare` shows the Intelligence Index and all six Capability Indexes, and marks the best model per metric with ★; `--json` lists each metric's values and `winners`. An unknown slug exits 1 and suggests up to three close slugs: `unknown model slug: claude-opus (did you mean claude-opus-5, …?)`.
- JSON fields are flat snake_case: `intelligence_index`, the six capability indexes (`engineering_index`, `finance_and_accounting_index`, `legal_index`, `healthcare_and_medical_index`, `strategy_and_ops_index`, `economics_index`), `value`, `cost_per_task`, `index_run_cost`, `price_1m_output_tokens`, …. `value` is `null` below the value floor and for a free model. `cost_per_task` and `index_run_cost` are `0` when the API reports $0 for a free model (both token prices $0) and `null` when the API has no cost, as it does for most free models. Speed and latency are `mean_output_tokens_per_second` and `mean_time_to_first_token_seconds` (Artificial Analysis' 5-day means). Missing values are `null`, never 0: a `0` is a real $0. Every JSON document carries `attribution`, `source` (`demo` / `live` / `cache`), `index_version`, `updated_at` and `stale`.
- When a refresh fails or the daily quota is used up, the last cached data is printed, with exit code 0, `"stale": true` and a one-line reason on stderr. If the cache cannot be written, the fetched data is printed, with a warning on stderr.
- Exit codes: 0 success, 1 data or lookup error (no key, offline with no cache, unknown slug), 2 usage error.

## Data and attribution

Data: [Artificial Analysis](https://artificialanalysis.ai). Licensed under their [API terms](https://artificialanalysis.ai/data-api/docs). Footer on every screen credits them.

`--demo` and tests use synthetic fixtures only. aaplot does not scrape the website or ship Artificial Analysis datasets.

## License

MIT
