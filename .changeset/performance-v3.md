---
"aaplot": patch
---

Read speed and time to first token from the API's new `performance_v3` object. Artificial Analysis returns `null` for every field of the old `performance` object from December 10, 2026, which would have blanked the speed column, the speed plot axis and the Speed/TTFT compare rows. The numbers are now 5-day means instead of 72-hour medians. End-to-end response time has no free-tier replacement, so the E2E compare row and the `e2e` figure in the model detail view are gone. `--json` output renames `median_output_tokens_per_second` and `median_time_to_first_token_seconds` to `mean_output_tokens_per_second` and `mean_time_to_first_token_seconds`, and drops `median_end_to_end_response_time_seconds` and the `e2e` compare metric. Cached data from older versions is refetched once after upgrading.
