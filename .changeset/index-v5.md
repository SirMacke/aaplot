---
"aaplot": minor
---

Adapt to Artificial Analysis' Intelligence Index v5. The Coding and Agentic indexes are retired (the API returns `null` for every model), and index costs are now reported per task, so several columns were empty or showed `0`.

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
