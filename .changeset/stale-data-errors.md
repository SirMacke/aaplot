---
"aaplot": patch
---

Stop hiding errors behind cached data.

- **Quota.** After a fetch used the last request of the day, aaplot kept showing that data and never fetched again, even days later. It now fetches again once the quota has reset.
- **Hidden errors.** When a refresh fails and there is cached data, `aaplot models`, `plot` and `compare` still print the cached data and exit 0, but now say why on stderr: a rejected key, a changed API, no network, or a used-up quota.
- **Rejected `AA_API_KEY`.** A key from the environment that the API rejects no longer deletes the key saved on first run.
- **Cache that cannot be written.** With a read-only or full home folder the fetched data was thrown away. It is now used, and the one-shot modes print a warning on stderr.
