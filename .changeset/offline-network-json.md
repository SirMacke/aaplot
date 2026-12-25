---
"aaplot": patch
---

Offline mode, network errors and exact costs.

- **`--offline` without a key.** It only reads cached data, so it no longer asks for an API key, in the TUI and in the one-shot modes.
- **Connection cut during a response.** This printed `aaplot: terminated` after one try. It is now retried like other network errors and reported as one.
- **A key that cannot be sent.** A key with a character such as a long dash was reported as "no network". The message now says the key is the problem, and the TUI asks for the key again.
- **Costs in `--json`.** `median_x` in `plot --json` and the cost and price metrics in `compare --json` are no longer rounded to 4 decimals. The same model could show `0.00516` in one place and `0.0052` in another.
